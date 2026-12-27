import React, { useState, useRef, useEffect, useReducer, useCallback } from 'react';
import { Keyboard, Usb, Power, ShieldAlert, RotateCcw, Play, Square, RefreshCw, Download, FlaskConical, Upload } from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useSessionError } from '../../utils/sessionLog';
import {
  VIA_USAGE_PAGE, VIA_USAGE, ViaClient, decodeKeycode, parseKeycodeText, parseViaDefinition
} from '../../utils/keyboardVia';
import {
  buildKeyboardLayout, layoutKeyCodes, applyKeyEvent, createTesterState, releaseHeld, keyCoverage,
  parseChatterMs, rolloverVerdict, DEFAULT_CHATTER_MS
} from '../../utils/keyboardVia/keyTester';
import { parseViaLayout, keymapExport } from '../../utils/keyboardVia/definition';
import {
  SAMPLE_TESTER_STATE, SAMPLE_DEFINITION, SAMPLE_VIA, sampleMatrix
} from '../../data/samples/keyboard-testerSample';
import {
  TestBoard, EventLog, KeymapBoard, KeycodePicker, MatrixGrid, Segmented, FIELD, BUTTON, PRIMARY, hex4
} from './KeyboardTesterViews';

const SAMPLE_REASON = 'Sample device: exit the sample to use a keyboard.';

/** The status lamp for the current state. SAMPLE wins over everything. */
export function keyboardLamp({ sample, mode, listening, linked, lost, busy, polling, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (mode === 'test') return listening ? { state: 'ready', label: 'Listening' } : { state: 'idle', label: 'Click to test' };
  if (lost) return { state: 'offline', label: 'Keyboard unplugged' };
  if (busy) return { state: 'busy', label: busy };
  if (error) return { state: 'error', label: 'VIA error' };
  if (!linked) return { state: 'offline', label: 'No keyboard' };
  return polling ? { state: 'busy', label: 'Polling matrix' } : { state: 'ready', label: 'VIA linked' };
}

function testerReducer(state, action) {
  switch (action.type) {
    case 'event': return applyKeyEvent(state, action.evt);
    case 'release': return releaseHeld(state);
    case 'reset': return createTesterState(state.chatterMs);
    case 'chatterMs': return { ...state, chatterMs: action.value };
    default: return state;
  }
}

function Stat({ label, value, tone = 'text-slate-100', hint }) {
  return (
    <div className="min-w-0 px-3 py-1.5" title={hint}>
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{label}</div>
      <div className={`font-display text-2xl font-bold tabular-nums leading-tight ${tone}`}>{value}</div>
    </div>
  );
}

const Heading = ({ children }) => <h3 className="border-b border-slate-700 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">{children}</h3>;

/** initialSample / initialMode exist for tests and deep links. */
export default function KeyboardTesterWorkbench({ onLogMessage, initialSample = false, initialMode = 'test' }) {
  const [mode, setMode] = useState(initialMode);
  const [sample, setSample] = useState(initialSample);

  // ---- key test -----------------------------------------------------------
  const [liveState, dispatch] = useReducer(testerReducer, undefined, () => createTesterState(DEFAULT_CHATTER_MS));
  const [size, setSize] = useState(initialSample ? '60' : 'full');
  const [iso, setIso] = useState(false);
  const [listening, setListening] = useState(false);
  const [chatterDraft, setChatterDraft] = useState(null);
  const areaRef = useRef(null);

  const st = sample ? SAMPLE_TESTER_STATE : liveState;
  const layout = buildKeyboardLayout({ size, iso });
  const coverage = keyCoverage(st, layout);
  const allKeys = layoutKeyCodes(buildKeyboardLayout({ iso }));
  const keyName = (code) => {
    const k = allKeys.find((it) => it.c === code);
    if (!k) return code;
    if (/Left$/.test(code) && !/Arrow|Bracket/.test(code)) return `L ${k.l}`;
    if (/Right$/.test(code) && !/Arrow|Bracket/.test(code)) return `R ${k.l}`;
    return code.startsWith('Numpad') ? `Num ${k.l}` : k.l;
  };
  const held = Object.keys(st.down);
  const verdict = rolloverVerdict(st.maxSimultaneous);
  const chatterKeys = Object.entries(st.chatter);
  const chatterTotal = chatterKeys.reduce((a, [, n]) => a + n, 0);

  const onKey = (type) => (e) => {
    // Keep the keys inside the test: no page scrolling, Tab moving or app shortcuts.
    e.preventDefault();
    e.stopPropagation();
    dispatch({ type: 'event', evt: { type, code: e.code, key: e.key, location: e.location, repeat: e.repeat, timeStamp: e.timeStamp } });
  };
  const onBlur = () => { setListening(false); dispatch({ type: 'release' }); };

  const typeChatter = (text) => {
    setChatterDraft(text);
    const n = parseChatterMs(text);
    if (n !== null) dispatch({ type: 'chatterMs', value: n });
  };

  // ---- VIA ----------------------------------------------------------------
  const [error, setError] = useSessionError('VIA');
  const [device, setDevice] = useState(null);
  const [lost, setLost] = useState(false);
  const [liveInfo, setInfo] = useState(null); // { protocol, layers, uptimeMs, layoutOptions }
  const [liveRows, setRows] = useState(4);
  const [liveCols, setCols] = useState(12);
  const [liveDef, setDef] = useState({ name: '', text: '' });
  const [defText, setDefText] = useState('');
  const [liveKeymap, setKeymap] = useState(null);
  const [layer, setLayer] = useState(0);
  const [sel, setSel] = useState(initialSample ? { row: 2, col: 0 } : null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(null);
  const [newCode, setNewCode] = useState('');
  const [confirmWrite, setConfirmWrite] = useState(false);
  const [readBack, setReadBack] = useState(null);
  const [matrixOn, setMatrixOn] = useState(false);
  const [liveMatrix, setMatrix] = useState(null);
  const [liveSeen, setSeen] = useState(null);

  const clientRef = useRef(null);
  const deviceRef = useRef(null);
  const handlerRef = useRef(null);
  const matrixTimer = useRef(null);
  const matrixBusy = useRef(false);

  const info = sample ? SAMPLE_VIA.info : liveInfo;
  const rows = sample ? SAMPLE_VIA.rows : liveRows;
  const cols = sample ? SAMPLE_VIA.cols : liveCols;
  const def = sample ? { name: 'Sample 60% board', text: SAMPLE_DEFINITION } : liveDef;
  const keymap = sample ? SAMPLE_VIA.keymap : liveKeymap;
  const matrix = sample ? sampleMatrix(SAMPLE_VIA.pressed) : liveMatrix;
  const seen = sample ? sampleMatrix([...SAMPLE_VIA.seen, ...SAMPLE_VIA.pressed]) : liveSeen;
  const linked = sample || !!device;
  const geometry = def.text ? parseViaLayout(def.text) : null;

  const webHidAvailable = typeof navigator !== 'undefined' && !!navigator.hid;
  const log = useCallback((t, l) => { if (onLogMessage) onLogMessage(t, l); }, [onLogMessage]);

  const stopMatrix = useCallback(() => {
    if (matrixTimer.current) clearInterval(matrixTimer.current);
    matrixTimer.current = null;
    setMatrixOn(false);
  }, []);

  const clearSelection = () => { setSel(null); setReadBack(null); setConfirmWrite(false); setNewCode(''); };

  const teardown = useCallback(async () => {
    stopMatrix();
    const dev = deviceRef.current;
    clientRef.current?.close();
    clientRef.current = null;
    deviceRef.current = null;
    if (dev && handlerRef.current) {
      try { dev.removeEventListener('inputreport', handlerRef.current); } catch (e) { /* ignore */ }
    }
    handlerRef.current = null;
    if (dev) { try { await dev.close(); } catch (e) { /* ignore */ } }
    setDevice(null);
    setBusy('');
    setProgress(null);
  }, [stopMatrix]);

  const forgetReadings = useCallback(() => {
    setInfo(null);
    setKeymap(null);
    setMatrix(null);
    setSeen(null);
    setSel(null);
    setReadBack(null);
    setConfirmWrite(false);
  }, []);

  useEffect(() => () => { teardown(); }, [teardown]);

  // Unplugging the keyboard closes it and says so.
  useEffect(() => {
    const hid = typeof navigator !== 'undefined' ? navigator.hid : null;
    if (!hid?.addEventListener) return undefined;
    const onGone = (e) => {
      if (!deviceRef.current || e.device !== deviceRef.current) return;
      setLost(true);
      teardown();
      forgetReadings();
      log('VIA keyboard unplugged', 'warn');
    };
    hid.addEventListener('disconnect', onGone);
    return () => hid.removeEventListener('disconnect', onGone);
  }, [teardown, forgetReadings, log]);

  const connect = async () => {
    setError('');
    setLost(false);
    if (!webHidAvailable) { setError('WebHID is not available here. Use Chrome or Edge over HTTPS or localhost.'); return; }
    try {
      const [dev] = await navigator.hid.requestDevice({ filters: [{ usagePage: VIA_USAGE_PAGE, usage: VIA_USAGE }] });
      if (!dev) return;
      if (!dev.opened) await dev.open();
      const client = new ViaClient({ send: (packet) => dev.sendReport(0, packet), timeoutMs: 1000 });
      const handler = (e) => {
        client.handleInput(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
      };
      dev.addEventListener('inputreport', handler);
      deviceRef.current = dev;
      handlerRef.current = handler;
      clientRef.current = client;
      setDevice(dev);
      setBusy('Reading keyboard');
      const protocol = await client.protocolVersion();
      const layers = await client.layerCount();
      const uptimeMs = await client.uptimeMs();
      const layoutOptions = await client.layoutOptions();
      setInfo({ protocol, layers, uptimeMs, layoutOptions });
      setBusy('');
      log(`VIA protocol ${protocol}, ${layers} layer(s) on ${dev.productName || 'keyboard'}`, 'ok');
    } catch (err) {
      // An unplug or CLOSE during the first reads has already been reported.
      if (/Keyboard closed/.test(err.message)) return;
      setError(err.message);
      await teardown();
    }
  };

  const disconnect = async () => {
    await teardown();
    forgetReadings();
    setError('');
  };

  const withBusy = async (label, fn) => {
    const client = clientRef.current;
    if (!client || sample) return;
    setBusy(label);
    setError('');
    try { await fn(client); } catch (err) { if (!client.closed) setError(err.message); } finally { setBusy(''); }
  };

  const refreshUptime = () => withBusy('Reading uptime', async (c) => {
    const uptimeMs = await c.uptimeMs();
    setInfo((i) => i && { ...i, uptimeMs });
  });

  // A keymap or matrix read for one size does not fit another.
  const resize = (r, c) => {
    if (r === liveRows && c === liveCols) return;
    stopMatrix();
    setRows(r);
    setCols(c);
    setKeymap(null);
    setMatrix(null);
    setSeen(null);
    clearSelection();
  };

  const useDefinition = (text) => {
    try {
      const d = parseViaDefinition(text);
      resize(d.rows, d.cols);
      setDef({ name: d.name, text });
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const loadDefinitionFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_000_000) { setError('That file is larger than 1 MB; it is not a VIA definition.'); return; }
    const text = await file.text();
    setDefText(text);
    useDefinition(text);
  };

  const readKeymap = () => withBusy('Reading keymap', async (c) => {
    const layers = info?.layers || 0;
    if (!layers) throw new Error('Layer count unknown. Reconnect the keyboard.');
    if (rows < 1 || cols < 1) throw new Error('Set rows and columns first.');
    setProgress({ done: 0, total: layers * rows * cols * 2 });
    try {
      const map = await c.readKeymap(layers, rows, cols, (done, total) => setProgress({ done, total }));
      if (c.closed) return;
      setKeymap(map);
      setLayer(0);
      clearSelection();
      log(`Read keymap: ${layers} layer(s), ${rows}x${cols}`, 'ok');
    } finally {
      setProgress(null);
    }
  });

  const patchKey = (l, at, code) => setKeymap((km) => {
    if (!km?.[l]?.[at.row]) return km;
    const copy = km.map((x) => x.map((r) => r.slice()));
    copy[l][at.row][at.col] = code;
    return copy;
  });

  const readSelected = () => withBusy('Reading key', async (c) => {
    const code = await c.getKeycode(layer, sel.row, sel.col);
    setReadBack(code);
    patchKey(layer, sel, code);
  });

  const writeSelected = () => withBusy('Writing key', async (c) => {
    const code = parseKeycodeText(newCode);
    if (code === null) throw new Error('Not a keycode: use hex (0x0004), a KC_ name such as KC_A, or MO(n) / TG(n) / LT(n, KC_A).');
    await c.setKeycode(layer, sel.row, sel.col, code);
    // The set reply only echoes what was sent, so read the key back to confirm the write.
    const back = await c.getKeycode(layer, sel.row, sel.col);
    setReadBack(back);
    patchKey(layer, sel, back);
    setConfirmWrite(false);
    setNewCode('');
    if (back !== code) setError(`Wrote ${hex4(code)} but the keyboard reports ${hex4(back)}.`);
    log(`Wrote ${hex4(code)} to layer ${layer} row ${sel.row} col ${sel.col}; keyboard reported ${hex4(back)}`, back === code ? 'ok' : 'warn');
  });

  const startMatrix = () => {
    const client = clientRef.current;
    if (!client || sample || matrixTimer.current) return;
    setMatrix(null);
    setSeen(null);
    setError('');
    setMatrixOn(true);
    const poll = async () => {
      if (matrixBusy.current) return;
      matrixBusy.current = true;
      try {
        const m = await client.readMatrix(rows, cols);
        if (client.closed) return;
        setMatrix(m);
        setSeen((prev) => m.map((r, ri) => r.map((v, ci) => v || !!prev?.[ri]?.[ci])));
      } catch (err) {
        if (!client.closed) setError(err.message);
        stopMatrix();
      } finally {
        matrixBusy.current = false;
      }
    };
    matrixTimer.current = setInterval(poll, 150);
    poll();
  };

  const saveKeymap = () => {
    const name = sample ? def.name : def.name || device?.productName || '';
    const url = URL.createObjectURL(new Blob([keymapExport({ name, rows, cols, keymap, sample })], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = sample ? 'sample-keymap.json' : 'via-keymap.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const changeMode = (next) => {
    stopMatrix();
    setConfirmWrite(false);
    setMode(next);
  };

  const toggleSample = () => {
    const next = !sample;
    setSample(next);
    setError('');
    setLost(false);
    setLayer(0);
    clearSelection();
    if (next) { setSize('60'); setSel({ row: 2, col: 0 }); } else setSize('full');
  };

  const selCode = sel ? keymap?.[layer]?.[sel.row]?.[sel.col] : undefined;
  const selDecoded = selCode !== undefined ? decodeKeycode(selCode) : null;
  const parsedNew = newCode ? parseKeycodeText(newCode) : null;
  const status = keyboardLamp({ sample, mode, listening, linked: !!device, lost, busy, polling: matrixOn, error: !!error });

  // ---- chrome -------------------------------------------------------------
  let primary = null;
  if (mode === 'test') {
    primary = listening
      // preventDefault keeps focus until the click, so the button does not flip back under the pointer.
      ? <span onMouseDown={(e) => e.preventDefault()}><ToolbarButton variant="primary" icon={Square} label="Stop" onClick={() => areaRef.current?.blur()} /></span>
      : <ToolbarButton variant="primary" icon={Play} label="Start test" disabled={sample} title={sample ? SAMPLE_REASON : undefined} onClick={() => areaRef.current?.focus()} />;
  } else if (!device) {
    primary = <ToolbarButton variant="primary" icon={Usb} label="Open VIA keyboard" disabled={sample || !webHidAvailable} title={sample ? SAMPLE_REASON : undefined} onClick={connect} />;
  }

  const actions = (
    <>
      {primary}
      {device && !sample && <ToolbarButton variant="danger" icon={Power} label="Close" onClick={disconnect} />}
      <ToolbarButton
        icon={FlaskConical}
        label={sample ? 'Exit sample' : 'Sample device'}
        active={sample}
        disabled={!sample && !!device}
        title={!sample && device ? 'Close the keyboard first.' : undefined}
        onClick={toggleSample}
      />
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Segmented label="View" value={mode} onChange={changeMode} options={[['test', 'Key test'], ['keymap', 'Keymap'], ['matrix', 'Matrix']]} />
      {mode === 'test' && (
        <>
          <ToolbarSeparator />
          <Segmented label="Board size" value={size} onChange={setSize} options={[['full', 'Full'], ['tkl', 'TKL'], ['60', '60%']]} />
          <Segmented label="Board standard" value={iso ? 'iso' : 'ansi'} onChange={(v) => setIso(v === 'iso')} options={[['ansi', 'ANSI'], ['iso', 'ISO']]} />
          <label className="flex items-center gap-1.5 text-xs text-slate-300" title="A key pressed again within this time of its own release is flagged.">
            Chatter
            <input
              aria-label="Chatter window in milliseconds"
              inputMode="numeric"
              value={chatterDraft ?? String(st.chatterMs)}
              disabled={sample}
              onChange={(e) => typeChatter(e.target.value)}
              onBlur={() => setChatterDraft(null)}
              className={`${FIELD} w-14 text-right`}
            />
            ms
          </label>
          <ToolbarButton icon={RotateCcw} label="Reset" disabled={sample} onClick={() => dispatch({ type: 'reset' })} />
        </>
      )}
    </div>
  );

  const footer = mode === 'test' ? (
    <>
      <span>Keys are read only while the test area has focus, and are not saved.</span>
      <span className="text-slate-400">Some OS shortcuts (Alt+F4, Ctrl+W) never reach the page.</span>
    </>
  ) : (
    <>
      <span>Protocol <b className="text-slate-100">{info ? info.protocol : '--'}</b></span>
      <span>Layers <b className="text-slate-100">{info ? info.layers : '--'}</b></span>
      <span>Uptime <b className="text-slate-100">{info ? `${Math.round(info.uptimeMs / 1000)} s` : '--'}</b></span>
      <span>Layout options <b className="text-slate-100">{info && info.layoutOptions !== null ? hex4(info.layoutOptions) : '--'}</b></span>
      <span>Definition <b className="text-slate-100">{def.name || (def.text ? 'unnamed' : 'none')}</b></span>
      {device && (
        <button type="button" onClick={refreshUptime} disabled={!!busy} className="inline-flex items-center gap-1 text-pink-300 underline disabled:opacity-40">
          <RefreshCw className="h-3 w-3" /> refresh uptime
        </button>
      )}
    </>
  );

  const sizeRow = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-xs text-slate-300">Rows
        <input type="number" min={1} max={64} value={rows} disabled={sample || !!busy} onChange={(e) => resize(Math.max(0, Math.min(64, Math.floor(Number(e.target.value)) || 0)), liveCols)} className={`${FIELD} w-16`} />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-slate-300">Columns
        <input type="number" min={1} max={32} value={cols} disabled={sample || !!busy} onChange={(e) => resize(liveRows, Math.max(0, Math.min(32, Math.floor(Number(e.target.value)) || 0)))} className={`${FIELD} w-16`} />
      </label>
      <label className={`${BUTTON} cursor-pointer ${sample ? 'pointer-events-none opacity-40' : ''}`}>
        <Upload className="h-3.5 w-3.5" /> Load definition
        <input type="file" accept=".json,application/json" className="sr-only" disabled={sample || !!busy} onChange={loadDefinitionFile} data-testid="via-definition-file" />
      </label>
    </div>
  );

  const pasteDefinition = !sample && (
    <details className="text-xs text-slate-300">
      <summary className="cursor-pointer text-slate-200">Paste a VIA definition JSON instead</summary>
      <div className="mt-1.5 space-y-1.5">
        <textarea value={defText} onChange={(e) => setDefText(e.target.value)} rows={4} aria-label="VIA definition JSON" placeholder='{"name":"...","matrix":{"rows":4,"cols":12},"layouts":{"keymap":[...]}}' className={`${FIELD} w-full`} />
        <button type="button" onClick={() => useDefinition(defText)} disabled={!!busy || !defText.trim()} className={BUTTON}>Use definition</button>
        <p className="text-slate-400">Rows, columns and physical key shapes are read from it. Nothing is sent to the keyboard.</p>
      </div>
    </details>
  );

  const connectPrompt = (what) => (
    <EmptyState
      icon={Usb}
      title="No VIA keyboard open"
      body={`Plug in a keyboard with VIA-enabled firmware and press Open VIA keyboard to ${what}. No hardware? Turn on Sample device.`}
    />
  );

  return (
    <ProductShell
      title="Keyboard Tester & VIA"
      subtitle="Key test bench and VIA keymap configurator"
      icon={Keyboard}
      accent="pink"
      surface="brushed"
      brand="KEY-TEST"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      {sample && (
        <DemoBanner className="shrink-0">A made-up 60% keyboard: the key presses, keymap and switch matrix are sample data. Writing and polling are off.</DemoBanner>
      )}
      {mode !== 'test' && !webHidAvailable && !sample && (
        <p className="flex items-start gap-2 text-xs text-amber-200"><ShieldAlert className="h-4 w-4 shrink-0" /> WebHID needs Chrome or Edge over HTTPS or localhost.</p>
      )}
      {mode !== 'test' && error && (
        <p role="alert" className="flex items-start gap-2 break-words border-l-2 border-rose-400 bg-rose-500/10 px-2 py-1.5 text-xs font-bold text-rose-200"><ShieldAlert className="h-4 w-4 shrink-0" /> {error}</p>
      )}

      {mode === 'test' && (
        <>
          <div
            ref={areaRef}
            tabIndex={sample ? -1 : 0}
            role="application"
            aria-label="Key test area"
            data-testid="key-test-area"
            onKeyDown={sample ? undefined : onKey('down')}
            onKeyUp={sample ? undefined : onKey('up')}
            onFocus={() => setListening(!sample)}
            onBlur={onBlur}
            className={`shrink-0 rounded-xl border-2 bg-slate-950/80 p-2 outline-none ${listening ? 'border-pink-400 shadow-[0_0_24px_-8px] shadow-pink-500/70' : 'border-slate-700'}`}
          >
            <TestBoard layout={layout} state={st} />
            <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-300">
              <span>{listening ? 'Listening: every key stays in the test (Tab too). Click outside to stop.' : sample ? 'Sample presses shown.' : 'Click the keyboard or press Start test, then press keys.'}</span>
              <span className="flex gap-3">
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-pink-400" />held</span>
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/60" />tested</span>
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-500/70" />chatter</span>
              </span>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-2 divide-slate-800 border-y border-slate-800 bg-slate-950/70 @md:grid-cols-4 @md:divide-x">
            <Stat label="Keys tested" value={`${coverage.tested}/${coverage.total}`} tone="text-emerald-300" />
            <Stat label="Held now" value={held.length} tone="text-pink-300" />
            <Stat label="Most at once" value={st.maxSimultaneous} hint={verdict.text} />
            <Stat label="Chatter flags" value={chatterTotal} tone={chatterTotal ? 'text-amber-300' : 'text-slate-100'} />
          </div>
          <p className={`shrink-0 text-xs ${verdict.level === 'nkro' ? 'text-emerald-300' : verdict.level === 'short' ? 'text-amber-300' : 'text-slate-300'}`}>Rollover: {verdict.text}</p>

          <div className="grid shrink-0 gap-3 @lg:grid-cols-[minmax(0,1fr)_14rem]">
            <section className="min-w-0">
              <Heading>Event log: {st.events} events, newest first</Heading>
              <EventLog state={st} />
            </section>
            <aside className="min-w-0 space-y-3">
              <section>
                <Heading>Held now</Heading>
                <p className="break-words pt-1 text-xs text-pink-200">{held.map(keyName).join(' + ') || 'Nothing held'}</p>
              </section>
              <section>
                <Heading>Chattering keys</Heading>
                <p className="break-words pt-1 text-xs text-amber-200">
                  {chatterKeys.map(([c, n]) => `${keyName(c)} x${n}`).join(', ') || <span className="text-slate-300">None flagged</span>}
                </p>
              </section>
              <section>
                <Heading>Not yet tested ({coverage.untested.length})</Heading>
                <div data-testid="untested-keys" className="max-h-32 overflow-auto break-words pt-1 text-xs text-slate-200">
                  {coverage.untested.length === 0 ? 'Every key on this board has registered.'
                    : coverage.tested === 0 ? 'Every key on the board.'
                      : coverage.untested.map((k) => <span key={k.c} className="mb-1 mr-1 inline-block rounded border border-slate-700 px-1">{keyName(k.c)}</span>)}
                </div>
              </section>
              {coverage.extra.length > 0 && (
                <section>
                  <Heading>Also seen (not drawn)</Heading>
                  <p className="break-words pt-1 text-xs text-slate-200">{coverage.extra.join(', ')}</p>
                </section>
              )}
            </aside>
          </div>
        </>
      )}

      {mode === 'keymap' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            {sizeRow}
            {linked && (
              <div className="flex flex-wrap items-center gap-2">
                {progress && <span className="text-xs text-amber-300">{progress.done}/{progress.total} bytes</span>}
                <button type="button" onClick={readKeymap} disabled={sample || !!busy || rows < 1 || cols < 1 || !info?.layers} title={sample ? SAMPLE_REASON : undefined} className={keymap ? BUTTON : PRIMARY}>
                  <RefreshCw className="h-3.5 w-3.5" /> Read keymap
                </button>
                <button type="button" onClick={saveKeymap} disabled={!keymap} title="Save every layer as a JSON file" className={BUTTON}>
                  <Download className="h-3.5 w-3.5" /> Save keymap
                </button>
              </div>
            )}
          </div>
          {pasteDefinition}
          {!linked && connectPrompt('read its keymap')}
          {linked && !keymap && (
            <EmptyState icon={Keyboard} title="Keymap not read yet" body="Set rows and columns, or load the keyboard's VIA definition to draw its real shape, then press Read keymap." />
          )}
          {linked && keymap && (
            <>
              <div className="flex shrink-0 flex-col gap-2 @md:flex-row">
                <div role="group" aria-label="Layer" className="flex shrink-0 flex-wrap items-center gap-1 @md:flex-col @md:justify-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Layer</span>
                  {keymap.map((_, li) => (
                    <button
                      key={li} type="button" aria-label={`Layer ${li}`} aria-pressed={li === layer}
                      onClick={() => { setLayer(li); setReadBack(null); setConfirmWrite(false); }}
                      className={`h-8 w-9 rounded border text-sm font-bold ${li === layer ? 'border-pink-200 bg-pink-400 text-slate-950' : 'border-slate-600 bg-slate-900 text-slate-200 hover:border-pink-400'}`}
                    >
                      {li}
                    </button>
                  ))}
                </div>
                <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-700 bg-slate-950/80 p-2">
                  <KeymapBoard layer={keymap[layer]} geometry={geometry} selected={sel} onSelect={(at) => { setSel(at); setReadBack(null); setConfirmWrite(false); setNewCode(''); }} />
                </div>
              </div>

              <div data-testid="key-inspector" className="shrink-0 space-y-1.5 border-l-2 border-pink-400 bg-slate-950/70 px-3 py-2 text-xs">
                {selDecoded ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-300">Layer {layer}, row {sel.row}, col {sel.col}: <b className="font-display text-lg text-pink-200">{selDecoded.label}</b> <span className="text-slate-300">{hex4(selCode)} ({selDecoded.kind})</span></span>
                      <span className="flex flex-wrap items-center gap-2">
                        {readBack !== null && <span className="text-slate-300">last reply: {hex4(readBack)}</span>}
                        <button type="button" onClick={readSelected} disabled={sample || !!busy} title={sample ? SAMPLE_REASON : undefined} className={BUTTON}>Read this key</button>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input value={newCode} onChange={(e) => { setNewCode(e.target.value); setConfirmWrite(false); }} aria-label="New keycode" placeholder="Pick below, or type KC_A, 0x0004, MO(1)" className={`${FIELD} w-64 max-w-full`} />
                      {newCode && parsedNew === null && <span className="font-bold text-rose-300">not a keycode</span>}
                      {newCode && parsedNew !== null && <span className="text-slate-200">= {decodeKeycode(parsedNew).label} {hex4(parsedNew)}</span>}
                      {!confirmWrite && (
                        <button type="button" onClick={() => setConfirmWrite(true)} disabled={!!busy || parsedNew === null} className={PRIMARY}>Write to keyboard...</button>
                      )}
                    </div>
                    {confirmWrite && parsedNew !== null && (
                      <div role="alertdialog" aria-label="Confirm keymap write" className="flex flex-wrap items-center gap-2 rounded border border-amber-500/50 bg-amber-500/10 p-2 text-amber-100">
                        <span>Write {hex4(parsedNew)} to layer {layer}, row {sel.row}, col {sel.col}? This changes the keyboard&apos;s saved keymap.</span>
                        <button type="button" onClick={writeSelected} disabled={sample || !!busy} title={sample ? SAMPLE_REASON : undefined} className={PRIMARY}>Confirm write</button>
                        <button type="button" onClick={() => setConfirmWrite(false)} className={BUTTON}>Cancel</button>
                        {sample && <span className="w-full">{SAMPLE_REASON}</span>}
                      </div>
                    )}
                  </>
                ) : <span className="text-slate-300">Click a key on the board to inspect or change it.</span>}
              </div>

              <div className="shrink-0">
                <KeycodePicker layers={keymap.length} value={newCode} onPick={(v) => { setNewCode(v); setConfirmWrite(false); }} />
              </div>
            </>
          )}
        </>
      )}

      {mode === 'matrix' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            {sizeRow}
            {linked && (
              <div className="flex flex-wrap items-center gap-2">
                {!matrixOn ? (
                  <button type="button" onClick={startMatrix} disabled={sample || !!busy || rows < 1 || cols < 1} title={sample ? SAMPLE_REASON : undefined} className={PRIMARY}><Play className="h-3.5 w-3.5" /> Start polling</button>
                ) : (
                  <button type="button" onClick={stopMatrix} className={PRIMARY}><Square className="h-3.5 w-3.5" /> Stop polling</button>
                )}
                <button type="button" onClick={() => setSeen(null)} disabled={sample} className={BUTTON}>Clear seen</button>
              </div>
            )}
          </div>
          {!linked && connectPrompt('test its switch matrix')}
          {linked && rows > 0 && cols > 0 && (
            <div className="shrink-0 rounded-xl border border-slate-700 bg-slate-950/80 p-3">
              <MatrixGrid rows={rows} cols={cols} matrix={matrix} seen={seen} />
            </div>
          )}
          {linked && (
            <p className="shrink-0 text-xs text-slate-300">
              Pink is pressed now, green was pressed since the last clear. Positions are matrix rows and columns, read about every 150 ms.
              A keyboard that has locked its matrix readout reports nothing pressed, so a silent matrix is not proof of a dead switch.
            </p>
          )}
        </>
      )}
    </ProductShell>
  );
}
