import React, { useEffect, useRef, useState } from 'react';
import { Binary, CircuitBoard, FileCode, FlaskConical, Pencil, Play, Power, RotateCcw, Search, Square, Unplug, Upload, Usb } from 'lucide-react';
import { DataTable, ProductShell, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { JtagClient, tapLabel, validateSvf } from '../../utils/jtagDriver';
import { parseBsdl, opcodeValue, extestVector } from '../../utils/bsdl';
import { confirmAction, record, useSessionError } from '../../utils/sessionLog';
import { SAMPLE_BSDL, SAMPLE_CELLS, SAMPLE_CHAIN, SAMPLE_PINS, SAMPLE_PROBE, SAMPLE_SVF, SAMPLE_SVF_NAME } from '../../data/samples/jtag-programmerSample';
import { AdapterCard, BoundaryResult, BTN, ChainDiagram, FIELD, IdcodeCheck, mhz, MismatchTable, PRIMARY, SvfListing, TapStrip, lampFor, watchUnplug } from './JtagViews';

const TABS = [['svf', 'SVF player', FileCode], ['boundary', 'Boundary scan', CircuitBoard], ['shift', 'Shift register', Binary], ['log', 'Log', Pencil]];
const CLOCKS = [100e3, 500e3, 1e6, 4e6, 10e6];
const SAMPLE_REASON = 'Sample device: nothing is sent to hardware.';
const EDIT_LIMIT = 200000;
const LABEL = 'flex min-w-0 flex-col gap-0.5 text-xs text-slate-300';

/** initialSample / initialTab / client exist for tests and deep links. */
export default function JtagWorkbench({ initialSample = false, initialTab = 'svf', client: injected }) {
  const [log, setLog] = useState([]);
  const [client] = useState(() => {
    const c = injected || new JtagClient();
    c.logger = (m) => {
      record('JTAG', 'info', m);
      setLog((l) => [...l.slice(-199), { t: new Date().toLocaleTimeString(), m: m.replace(/^\[JTAG\] /, '') }]);
    };
    return c;
  });
  const [error, setError] = useSessionError('JTAG');
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [probe, setProbe] = useState(null);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState('');
  const [clock, setClock] = useState(1e6);
  const [devices, setDevices] = useState([]);
  const [target, setTarget] = useState(0);
  const [pins, setPins] = useState(null);

  const [script, setScript] = useState(initialSample ? { name: SAMPLE_SVF_NAME, text: SAMPLE_SVF } : { name: '', text: '' });
  const [info, setInfo] = useState(null);
  const [editing, setEditing] = useState(false);
  const [stopOnError, setStopOnError] = useState(true);
  const [progress, setProgress] = useState(null);
  const [run, setRun] = useState(null); // { ok, text, mismatches, played }
  const abortRef = useRef(false);

  const [bsIrLens, setBsIrLens] = useState('');
  const [bsOpcode, setBsOpcode] = useState('0x01');
  const [bsLength, setBsLength] = useState('');
  const [bsCells, setBsCells] = useState(null);
  const [bsdl, setBsdl] = useState(null);
  const [bsLive, setBsLive] = useState(false);
  const [drive, setDrive] = useState({});
  const [extestOk, setExtestOk] = useState(false);

  const [shift, setShift] = useState({ reg: 'DR', length: '32', tdi: '00000000' });
  const [scans, setScans] = useState([]);

  const svfInput = useRef(null);
  const bsdlInput = useRef(null);
  const [sampleBsdl] = useState(() => parseBsdl(SAMPLE_BSDL));

  const connected = !!probe;
  // What the panes show: the sample set, or what came from the probe and the user's files.
  const view = sample
    ? { probe: SAMPLE_PROBE, devices: SAMPLE_CHAIN, pins: SAMPLE_PINS, bsdl: sampleBsdl, cells: SAMPLE_CELLS, tap: 'IDLE', irLens: '4, 6', opcode: '0x1', length: '16', target: 1 }
    : { probe, devices, pins, bsdl, cells: bsCells, tap: connected ? client.engine?.state : null, irLens: bsIrLens, opcode: bsOpcode, length: bsLength, target };
  const scanned = view.devices.length > 0;
  const idle = connected && !busy;
  const hwReason = sample ? SAMPLE_REASON : !connected ? 'Connect a probe first.' : busy ? 'Wait for the current operation.' : undefined;

  const resetHardwareState = () => {
    setProbe(null);
    setDevices([]);
    setPins(null);
    setBsCells(null);
    setBsLive(false);
    setDrive({});
    setExtestOk(false);
    setProgress(null);
    setRun(null);
    setScans([]);
    setBusy('');
  };

  useEffect(() => () => { if (client.isConnected) client.disconnect(); }, [client]);

  // A probe pulled out of the port: go offline at once.
  useEffect(() => {
    if (!connected) return undefined;
    return watchUnplug([navigator.usb, navigator.hid], client.probe?.transport?.device, () => {
      abortRef.current = true;
      client.disconnect();
      resetHardwareState();
      setLost(true);
      setError('Probe unplugged.');
    });
  }, [connected, client, setError]);

  useEffect(() => {
    let stale = false;
    if (!script.text.trim()) { setInfo(null); return undefined; }
    validateSvf(script.text).then((r) => { if (!stale) setInfo(r); });
    return () => { stale = true; };
  }, [script.text]);

  const guard = async (label, fn) => {
    setBusy(label);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message);
      return undefined;
    } finally {
      setBusy('');
    }
  };

  const connect = (kind) => guard('Connecting', async () => {
    setLost(false);
    const i = await client.connectHardware({ kind, clockHz: clock });
    resetHardwareState();
    setProbe({ ...i });
  });

  const disconnect = async () => {
    abortRef.current = true;
    await client.disconnect();
    resetHardwareState();
    setError('');
  };

  const changeClock = (hz) => {
    setClock(hz);
    if (connected) guard('Setting clock', () => client.setClock(hz));
  };

  const scanChain = () => guard('Scanning', async () => {
    setDevices([]);
    setBsCells(null);
    setRun(null);
    setProgress(null);
    const found = await client.scanChain();
    setDevices([...found]);
    setTarget(0);
    setBsIrLens(found.map((d) => d.irlen ?? '?').join(', '));
  });

  const readPins = () => guard('Reading pins', async () => setPins(await client.readProbePins()));
  const resetTap = () => guard('Resetting', async () => { await client.resetTap(); setDrive({}); setBsLive(false); });
  const gotoState = (s) => guard('Moving TAP', async () => { await client.gotoState(s); if (s === 'RESET') setDrive({}); });

  const loadScript = (name, text) => {
    setScript({ name, text });
    setRun(null);
    setProgress(null);
    setEditing(false);
  };

  const typeScript = (text) => {
    setScript((s) => ({ name: s.name, text }));
    setRun(null);
    setProgress(null);
    setEditing(true);
  };

  const onSvfFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { loadScript(file.name, await file.text()); } catch (err) { setError(`${file.name}: ${err.message}`); }
  };

  const runScript = () => {
    if (!idle || !info?.ok) return;
    if (!confirmAction(`Play ${script.name || 'this SVF script'} on the chain?\n\nAn SVF script can erase and reprogram devices. Run only files made for this board.`)) return;
    abortRef.current = false;
    setRun(null);
    setProgress({ current: 0, total: info.statements.length, percent: 0 });
    setBusy('Playing SVF');
    setError('');
    client.playSvf(script.text, setProgress, { stopOnError, shouldAbort: () => abortRef.current })
      .then((r) => {
        const passed = r.checks - r.mismatches.length;
        const ok = !r.aborted && !r.mismatches.length;
        const text = r.aborted
          ? `Stopped after ${r.played} of ${r.statements} statements. The device may be partly programmed.`
          : ok
            ? `SUCCESS: ${r.statements} statements played, ${r.checks} TDO check(s) matched.`
            : `FAILED: ${r.mismatches.length} of ${r.checks} TDO check(s) mismatched; ${passed} matched.`;
        setRun({ ok, text, mismatches: r.mismatches, played: r.played });
      })
      .catch((err) => {
        const at = err.svfIndex ?? -1;
        if (at >= 0) setProgress({ current: at + 1, total: info.statements.length, line: err.svfLine, percent: Math.round(((at + 1) / info.statements.length) * 100) });
        setRun({ ok: false, text: `ERROR: ${err.message}`, mismatches: err.mismatch ? [err.mismatch] : [], played: Math.max(0, at), line: err.svfLine });
      })
      .finally(() => setBusy(''));
  };

  const chainIrLengths = () => {
    const irLengths = bsIrLens.split(/[\s,]+/).filter(Boolean).map(Number);
    if (irLengths.length !== devices.length || irLengths.some((n) => !Number.isInteger(n) || n < 2)) {
      throw new Error(`Enter one IR length per device in the chain (${devices.length}), from the device's BSDL file.`);
    }
    return irLengths;
  };

  const sampleBoundary = () => guard('Sampling', async () => {
    try {
      const irLengths = chainIrLengths();
      const opcode = parseInt(bsOpcode.replace(/^0x/i, ''), 16);
      const bsrLength = Number(bsLength);
      if (!/^(0x)?[0-9a-f]+$/i.test(bsOpcode.trim())) throw new Error('SAMPLE opcode must be hex.');
      if (!Number.isInteger(bsrLength) || bsrLength < 1 || bsrLength > 4096) throw new Error('Boundary register length must be 1-4096 (BOUNDARY_LENGTH in the BSDL file).');
      setBsCells(await client.sampleBoundary({ target: Number(target), irLengths, opcode, bsrLength }));
    } catch (e) {
      setBsLive(false);
      throw e;
    }
  });

  // Live view: re-sample while nothing else is using the probe.
  const sampleRef = useRef(sampleBoundary);
  sampleRef.current = sampleBoundary;
  useEffect(() => {
    if (!bsLive || busy || !connected) return undefined;
    const t = setTimeout(() => sampleRef.current(), 700);
    return () => clearTimeout(t);
  }, [bsLive, busy, connected, bsCells]);

  const onBsdlFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const b = parseBsdl(await file.text());
      setBsdl(b);
      const op = opcodeValue(b, 'SAMPLE') ?? opcodeValue(b, 'SAMPLE/PRELOAD');
      if (op !== null) setBsOpcode(`0x${op.toString(16).toUpperCase()}`);
      setBsLength(String(b.bsrLength));
      if (devices.length) {
        const old = bsIrLens.split(/[\s,]+/).filter(Boolean);
        const list = devices.map((d, i) => old[i] || '?');
        list[Number(target)] = String(b.irLength);
        setBsIrLens(list.join(', '));
      }
      setBsCells(null);
      setDrive({});
    } catch (err) {
      setError(`${file.name}: ${err.message}`);
    }
  };

  const extest = (port, level) => {
    if (!extestOk && !confirmAction('EXTEST takes the pins away from the chip\'s own logic and drives them from here.\n\nDriving a pin that something else also drives can damage hardware. Only drive pins you know are free (LEDs, test points). Reset TAP returns the chip to normal.')) return;
    setExtestOk(true);
    const next = { ...drive };
    if (level === null) delete next[port]; else next[port] = level;
    setBsLive(false);
    guard('Driving pins', async () => {
      const extestOp = opcodeValue(bsdl, 'EXTEST');
      const preloadOp = opcodeValue(bsdl, 'SAMPLE') ?? opcodeValue(bsdl, 'PRELOAD');
      if (extestOp === null || preloadOp === null) throw new Error('The BSDL file lists no EXTEST or SAMPLE/PRELOAD opcode.');
      setBsCells(await client.extest({ target: Number(target), irLengths: chainIrLengths(), preloadOp, extestOp, vector: extestVector(bsdl, next) }));
      setDrive(next);
    });
  };

  const shiftNow = () => {
    if (shift.reg === 'IR' && !confirmAction('Shift this instruction into the chain?\n\nSome instructions (EXTEST, vendor program or erase) change pins or flash at once.')) return;
    guard('Shifting', async () => {
      const tdo = await client.shiftRegister(shift.reg, shift.tdi, shift.length);
      setScans((s) => [{ n: s.length + 1, ...shift, tdo }, ...s].slice(0, 50));
    });
  };

  const toggleSample = () => {
    setError('');
    setLost(false);
    setRun(null);
    setProgress(null);
    if (sample) {
      setSample(false);
      if (script.text === SAMPLE_SVF) loadScript('', '');
    } else {
      setSample(true);
      if (!script.text.trim()) loadScript(SAMPLE_SVF_NAME, SAMPLE_SVF);
    }
  };

  const status = lampFor({ sample, busy, lost, error: error || (run && !run.ok), mismatch: !!run?.mismatches.length, connected, count: devices.length });

  // Exactly one primary action: connect, then scan, then the job on the open tab.
  const primary = sample ? 'open' : !connected ? 'connect' : !scanned ? 'scan' : tab === 'svf' ? (info?.ok ? 'run' : 'open') : tab;
  const cls = (name) => (primary === name ? PRIMARY : BTN);

  const irTotal = view.devices.reduce((n, d) => (n === null || !d.irlen ? null : n + d.irlen), 0);
  const failedLines = run ? [...new Set([...run.mismatches.map((m) => m.line), run.line].filter(Boolean))] : info && !info.ok && info.line ? [info.line] : [];
  const playing = busy === 'Playing SVF';

  return (
    <ProductShell
      title="JTAG Programmer"
      subtitle="Scan chain, SVF player and boundary scan through a CMSIS-DAP probe"
      icon={CircuitBoard}
      accent="indigo"
      surface="carbon"
      brand="JTAG-CHAIN"
      status={status}
      actions={(
        <>
          <button type="button" className={BTN} onClick={toggleSample} disabled={connected || !!busy} title={connected ? 'Disconnect the probe first.' : undefined} aria-pressed={sample}>
            <FlaskConical className="h-3.5 w-3.5" /> {sample ? 'Exit sample' : 'Sample device'}
          </button>
          {connected ? (
            <button type="button" className={BTN} onClick={disconnect}><Unplug className="h-3.5 w-3.5" /> Disconnect</button>
          ) : (
            <button type="button" className={cls('connect')} onClick={() => connect('usb')} disabled={sample || !!busy} title={sample ? SAMPLE_REASON : 'CMSIS-DAP v2 probe over WebUSB'}>
              <Usb className="h-3.5 w-3.5" /> Connect probe
            </button>
          )}
        </>
      )}
      toolbar={(
        <Toolbar>
          {!connected && <ToolbarButton icon={Power} label="HID probe" title={sample ? SAMPLE_REASON : 'CMSIS-DAP v1 probe over WebHID'} disabled={sample || !!busy} onClick={() => connect('hid')} />}
          <ToolbarButton icon={Search} label="Scan chain" variant={primary === 'scan' ? 'primary' : 'ghost'} disabled={!idle} title={hwReason || 'Reset the TAPs and read every IDCODE'} onClick={scanChain} />
          <ToolbarButton icon={RotateCcw} label="Reset TAP" disabled={!idle} title={hwReason || 'Test-Logic-Reset, then Run-Test/Idle'} onClick={resetTap} />
          <ToolbarButton icon={Binary} label="Read pins" disabled={!idle} title={hwReason || 'Read the levels on the probe pins'} onClick={readPins} />
          <ToolbarSeparator />
          <label className="flex items-center gap-1.5 text-xs text-slate-300">TCK
            <select aria-label="TCK frequency" value={clock} onChange={(e) => changeClock(Number(e.target.value))} disabled={sample || !!busy} className={FIELD}>
              {CLOCKS.map((c) => <option key={c} value={c}>{mhz(c)}</option>)}
            </select>
          </label>
        </Toolbar>
      )}
      footer={(
        <>
          <span>TAP: <strong className="text-indigo-300" data-testid="jtag-tap-label">{view.tap ? tapLabel(view.tap) : 'unknown'}</strong></span>
          <span>{view.devices.length} device(s){irTotal ? `, ${irTotal} IR bits` : ''}</span>
          {!sample && !connected && <span className="text-slate-400">Needs Chrome or Edge and a CMSIS-DAP probe with JTAG.</span>}
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample device: a made-up two-device chain. Nothing here was read from hardware, and hardware actions are disabled.</DemoBanner>}
      {error && <div role="alert" className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300">{error}</div>}

      <div className="flex shrink-0 flex-col gap-3 @3xl:flex-row">
        <AdapterCard probe={view.probe} tck={sample ? 1e6 : clock} pins={view.pins} />
        {scanned ? (
          <ChainDiagram devices={view.devices} selected={view.target} onSelect={(i) => { if (!sample) { setTarget(i); setBsCells(null); setDrive({}); } }} />
        ) : (
          <div data-empty-state className="flex min-w-0 flex-1 flex-col items-center justify-center rounded border border-dashed border-slate-700 px-4 py-3 text-center">
            <h3 className="text-sm font-bold text-slate-100">No scan chain yet</h3>
            <p className="max-w-lg text-xs text-slate-300">
              {connected ? 'Press Scan chain to read every IDCODE between TDI and TDO.' : 'Plug in a CMSIS-DAP probe, wire TCK, TMS, TDI, TDO and GND to a powered target, then press Connect probe. Or press Sample device to look around.'}
            </p>
          </div>
        )}
      </div>

      <div className="shrink-0"><TapStrip state={view.tap} onGoto={idle && !sample ? gotoState : undefined} /></div>

      <div role="tablist" className="flex shrink-0 flex-wrap gap-1 border-b border-slate-800">
        {TABS.map(([id, name, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-1 text-xs font-bold ${tab === id ? 'border-indigo-400 text-indigo-300' : 'border-transparent text-slate-300 hover:text-slate-100'}`}>
            <Icon aria-hidden="true" className="h-3.5 w-3.5" /> {name}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="min-w-0 shrink-0 space-y-2">
        {tab === 'svf' && (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <input ref={svfInput} data-testid="jtag-svf-file" type="file" accept=".svf" className="hidden" onChange={onSvfFile} />
              <button type="button" className={cls('open')} disabled={playing} onClick={() => svfInput.current?.click()}><Upload className="h-3.5 w-3.5" /> Open .svf</button>
              <button type="button" className={BTN} disabled={playing} onClick={() => loadScript(SAMPLE_SVF_NAME, SAMPLE_SVF)}>Load example</button>
              <button type="button" className={BTN} disabled={playing || script.text.length > EDIT_LIMIT} aria-pressed={editing} onClick={() => setEditing((v) => !v)}><Pencil className="h-3.5 w-3.5" /> {editing ? 'Show listing' : 'Edit'}</button>
              <span className="mx-1 h-5 w-px bg-slate-700" aria-hidden="true" />
              <button type="button" className={cls('run')} disabled={!idle || sample || !info?.ok} title={hwReason || (!info?.ok ? 'Load a script that validates first.' : undefined)} onClick={runScript}><Play className="h-3.5 w-3.5" /> Run SVF</button>
              {playing && <button type="button" className={BTN} onClick={() => { abortRef.current = true; }}><Square className="h-3.5 w-3.5" /> Stop</button>}
              <label className="flex items-center gap-1.5 text-xs text-slate-200"><input type="checkbox" className="accent-indigo-500" checked={stopOnError} disabled={playing} onChange={(e) => setStopOnError(e.target.checked)} /> Stop on first mismatch</label>
            </div>

            {info && (
              <dl data-testid="jtag-svf-info" className="flex flex-wrap gap-x-4 gap-y-0.5 border-y border-slate-800 py-1 text-xs">
                {[
                  ['File', script.name || 'typed script'],
                  ['Size', `${script.text.length.toLocaleString()} chars`],
                  ['Statements', info.statements.length],
                  ...(info.ok ? [['SIR / SDR', `${info.SIR} / ${info.SDR}`], ['Scan bits', info.bits.toLocaleString()], ['TDO checks', info.checks], ['Idle clocks', info.clocks.toLocaleString()], ['Wait', `${info.seconds} s`], ['FREQUENCY', info.hz ? mhz(Math.min(info.hz, 10e6)) : 'not set']] : [])
                ].map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-slate-400">{k}</dt><dd className="text-slate-100">{v}</dd></div>)}
                <div className={`font-bold ${info.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{info.ok ? 'Syntax OK' : info.error}</div>
              </dl>
            )}

            {progress && (
              <div>
                <div className="flex justify-between text-xs text-slate-300"><span>Statement {progress.current} of {progress.total}{progress.line ? `, line ${progress.line}` : ''}</span><span>{progress.percent}%</span></div>
                <div role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded bg-slate-800"><div className="h-full bg-indigo-400" style={{ width: `${progress.percent}%` }} /></div>
              </div>
            )}
            {run && <div data-testid="jtag-result" className={`rounded border px-3 py-1.5 text-xs font-bold ${run.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300'}`}>{run.text}</div>}
            {run?.mismatches.length > 0 && <MismatchTable mismatches={run.mismatches} />}

            {editing || (!script.text.trim()) ? (
              <textarea aria-label="SVF script" value={script.text} onChange={(e) => typeScript(e.target.value)} rows={10} spellCheck={false} placeholder="Open an .svf file, load the example, or type SVF statements here." className={`w-full resize-y ${FIELD}`} />
            ) : (
              <SvfListing statements={info?.statements || []} currentLine={playing ? progress?.line : null} played={run ? run.played : playing ? progress?.current || 0 : 0} failedLines={failedLines} />
            )}
          </>
        )}

        {tab === 'boundary' && (
          <div className="flex flex-col gap-3 @3xl:flex-row">
            <div className="shrink-0 space-y-2 @3xl:w-64">
              <div className="grid grid-cols-2 gap-2">
                <label className={LABEL}>Device
                  <select value={view.target} disabled={sample || !scanned} onChange={(e) => { setTarget(Number(e.target.value)); setBsCells(null); setDrive({}); }} className={FIELD}>
                    {view.devices.map((d) => <option key={d.index} value={d.index}>#{d.index} {d.part}</option>)}
                  </select>
                </label>
                <label className={LABEL}>IR lengths (TDO first)<input value={view.irLens} disabled={sample} onChange={(e) => setBsIrLens(e.target.value)} placeholder="6, 4" className={FIELD} /></label>
                <label className={LABEL}>SAMPLE opcode<input value={view.opcode} disabled={sample} onChange={(e) => setBsOpcode(e.target.value)} className={FIELD} /></label>
                <label className={LABEL}>Boundary cells<input value={view.length} disabled={sample} onChange={(e) => setBsLength(e.target.value)} placeholder="from BSDL" className={FIELD} /></label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input ref={bsdlInput} data-testid="jtag-bsdl-file" type="file" accept=".bsd,.bsdl,.bsm,.txt" className="hidden" onChange={onBsdlFile} />
                <button type="button" className={BTN} disabled={sample} onClick={() => bsdlInput.current?.click()}>{view.bsdl ? `BSDL: ${view.bsdl.entity}` : 'Load BSDL file'}</button>
                <button type="button" className={cls('boundary')} disabled={!idle || !scanned} title={hwReason || (!scanned ? 'Scan the chain first.' : undefined)} onClick={sampleBoundary}>Sample boundary</button>
                <label className="flex items-center gap-1.5 text-xs text-slate-200"><input type="checkbox" className="accent-indigo-500" checked={bsLive} disabled={!connected || !bsCells} onChange={(e) => setBsLive(e.target.checked)} /> Live</label>
              </div>
              <IdcodeCheck bsdl={view.bsdl} device={view.devices.find((d) => d.index === Number(view.target))} />
              {Object.keys(drive).length > 0 && <p className="text-xs font-bold text-amber-300">EXTEST active: {Object.keys(drive).length} pin(s) driven. Reset TAP to release.</p>}
              <p className="text-xs text-slate-400">SAMPLE reads the pins without disturbing the chip. The Drive buttons use EXTEST, which takes over the pins.</p>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <BoundaryResult bsdl={view.bsdl} cells={view.cells} drive={drive} onDrive={extest} driveDisabled={!idle || sample} driveReason={hwReason} />
            </div>
          </div>
        )}

        {tab === 'shift' && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <label className={LABEL}>Register
                <select value={shift.reg} onChange={(e) => setShift({ ...shift, reg: e.target.value })} className={FIELD}><option>DR</option><option>IR</option></select>
              </label>
              <label className={`w-20 ${LABEL}`}>Bits<input inputMode="numeric" value={shift.length} onChange={(e) => setShift({ ...shift, length: e.target.value })} className={FIELD} /></label>
              <label className={`flex-1 basis-40 ${LABEL}`}>TDI (hex)<input value={shift.tdi} onChange={(e) => setShift({ ...shift, tdi: e.target.value })} className={FIELD} /></label>
              <button type="button" className={cls('shift')} disabled={!idle} title={hwReason} onClick={shiftNow}>Shift</button>
            </div>
            <p className="text-xs text-slate-400">
              Shifts through the whole chain and returns what came out of TDO, then stops in Run-Test/Idle. The last hex digit goes first.
              {irTotal ? ` The IR of this chain is ${irTotal} bits.` : ''}
            </p>
            <DataTable
              dense
              maxHeight={220}
              rows={scans}
              rowKey="n"
              empty={sample ? 'No scans: the sample device does not answer shifts.' : 'No scans yet.'}
              columns={[
                { key: 'n', label: '#', align: 'right' },
                { key: 'reg', label: 'Reg' },
                { key: 'length', label: 'Bits', align: 'right' },
                { key: 'tdi', label: 'TDI', render: (r) => <span className="break-all">{r.tdi.toUpperCase()}</span> },
                { key: 'tdo', label: 'TDO', render: (r) => <span className="break-all font-bold text-indigo-300">{r.tdo}</span> }
              ]}
            />
          </>
        )}

        {tab === 'log' && (
          <div data-testid="jtag-log" className="max-h-64 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 text-xs">
            {log.length ? log.map((l, i) => <div key={i}><span className="text-slate-400">{l.t}</span> <span className="text-slate-100">{l.m}</span></div>) : <p className="text-slate-300">Nothing logged yet. Connect, scan and playback messages appear here.</p>}
          </div>
        )}
      </div>
    </ProductShell>
  );
}
