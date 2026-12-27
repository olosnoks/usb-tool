import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Activity, Download, FileCode, FlaskConical, Gauge, OctagonX, Play, Power, ScrollText, Square, Terminal, Usb } from 'lucide-react';
import { UsbTmcDevice, requestUsbTmcDevice, watchUnplug } from '../../utils/usbtmcDriver';
import {
  detectProfile, presetsFor, fetchWaveform, waveformStats, waveformCsv, fetchScreenshot, parseNumber, drainErrors,
  readScopeSettings, SCOPE_ACQUIRE, psuCommands, turnsOutputOn
} from '../../utils/scpiTools';
import { allCommands, completeCommand } from '../../utils/usbtmcCommandTree';
import { confirmAction, record } from '../../utils/sessionLog';
import {
  SAMPLE_INSTRUMENTS, SAMPLE_ERRORS, SAMPLE_PSU_READBACK, SAMPLE_SCOPE_SETTINGS, SAMPLE_STB,
  createSampleInstrument, sampleExchanges, sampleReadings, sampleScreen, sampleWaveforms
} from '../../data/samples/usbtmcSample';
import { DemoBanner } from '../common/DemoNotice';
import { EmptyState, ProductShell, SplitPane, ToolbarButton } from '../common/product';
import { CommandTree, FIELD, KEY, LABEL, SECTION, Transcript, TransferLog } from './usbtmc/views';
import ScopePage from './usbtmc/ScopePage';
import MeterPage from './usbtmc/MeterPage';

const TABS = [['console', 'Console', Terminal], ['scope', 'Scope', Activity], ['logger', 'DMM / PSU', Gauge], ['script', 'Script', FileCode], ['log', 'Transfer log', ScrollText]];
const STB_BITS = [[0x04, 'EAV', 'Error queue has an entry'], [0x10, 'MAV', 'A reply is waiting'], [0x20, 'ESB', 'Standard event summary'], [0x40, 'RQS', 'Service request / master summary']];
const DEFAULT_SCRIPT = '# One command per line. "wait 500" pauses 500 ms.\n*IDN?\n*CLS\nSYST:ERR?\n';

const download = (data, name, type) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const hex2 = (v) => `0x${v.toString(16).padStart(2, '0')}`;

/** What the title-strip status lamp says for a given session state. */
export function instrumentStatus({ sample, connected, connecting, busy, logging, lost, failed }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (connecting) return { state: 'busy', label: 'CONNECTING' };
  if (connected) {
    if (logging) return { state: 'busy', label: 'LOGGING' };
    return busy ? { state: 'busy', label: 'BUSY' } : { state: 'ready', label: 'CONNECTED' };
  }
  if (lost) return { state: 'offline', label: 'UNPLUGGED' };
  if (failed) return { state: 'error', label: 'CONNECT FAILED' };
  return { state: 'offline', label: 'NO INSTRUMENT' };
}

let logId = 0;
const entry = (dir, text, ms) => {
  const full = String(text);
  return {
    id: ++logId,
    ts: new Date().toLocaleTimeString([], { hour12: false }),
    dir,
    bytes: full.length,
    ms,
    // Binary replies typed into the console would otherwise flood the log.
    text: full.length > 2000 ? `${full.slice(0, 2000)} … (${full.length} characters)` : full
  };
};

/** Everything a freshly loaded sample instrument shows. */
function sampleState(kind) {
  const idn = SAMPLE_INSTRUMENTS[kind].idn;
  return {
    kind,
    inst: createSampleInstrument(kind),
    idn,
    profile: detectProfile(idn),
    log: sampleExchanges(kind).map((e) => entry(e.dir, e.text, e.ms)),
    waves: kind === 'scope'
      ? Object.fromEntries(Object.entries(sampleWaveforms()).map(([ch, wf]) => [ch, { ...wf, stats: waveformStats(wf.volts, wf.xinc) }]))
      : {},
    settings: kind === 'scope' ? SAMPLE_SCOPE_SETTINGS : null,
    shot: kind === 'scope' ? sampleScreen() : null,
    samples: kind === 'scope' ? [] : sampleReadings(kind)
  };
}

export default function UsbTmcWorkbench({ initialTab = 'console', initialSample = null }) {
  const [start] = useState(() => (initialSample ? sampleState(initialSample) : null));
  const [inst, setInst] = useState(start?.inst ?? null);
  const [sample, setSample] = useState(start?.kind ?? null); // 'scope' | 'dmm' | 'psu' | null
  const [connecting, setConnecting] = useState(false);
  const [problem, setProblem] = useState(null); // { lost?, text }
  const [idn, setIdn] = useState(start?.idn ?? '');
  const [profile, setProfile] = useState(start?.profile ?? null);
  const [caps, setCaps] = useState(null);
  const [tab, setTab] = useState(initialTab);
  const [cmd, setCmd] = useState('*IDN?');
  const [filter, setFilter] = useState('');
  const [history, setHistory] = useState([]);
  const [histPos, setHistPos] = useState(-1);
  const completion = useRef(null);
  const [checkErrors, setCheckErrors] = useState(false);
  const [errors, setErrors] = useState(start ? SAMPLE_ERRORS : []);
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [stb, setStb] = useState(start ? { value: SAMPLE_STB } : null); // { value } or { error }
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState(start?.log ?? []);
  const busyRef = useRef(false);
  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;

  // Scope
  const [channels, setChannels] = useState(start?.kind === 'scope' ? [1, 2] : [1]);
  const [points, setPoints] = useState(1000);
  const [waves, setWaves] = useState(start?.waves ?? {}); // ch -> waveform
  const [settings, setSettings] = useState(start?.settings ?? null);
  const [shot, setShot] = useState(start?.shot ?? null); // { url, mime, data }
  const [view, setView] = useState('wave');

  // Logger and supply
  const [dmmFn, setDmmFn] = useState('VOLT:DC');
  const [customQuery, setCustomQuery] = useState('');
  const [interval, setIntervalMs] = useState(500);
  const [limits, setLimits] = useState({ low: '', high: '' });
  const [logging, setLogging] = useState(false);
  const [samples, setSamples] = useState(start?.samples ?? []); // [{ t, v, at }]
  const loggingRef = useRef(false);
  const [psu, setPsu] = useState({ channel: '1', volts: '3.3', amps: '0.5' });
  const [readback, setReadback] = useState(start?.kind === 'psu' ? SAMPLE_PSU_READBACK : null);
  const [psuError, setPsuError] = useState('');

  // Script
  const [script, setScript] = useState(DEFAULT_SCRIPT);
  const [scriptRunning, setScriptRunning] = useState(false);
  const stopScript = useRef(false);

  const addLog = useCallback((dir, text, ms) => {
    record('USBTMC', dir === 'err' ? 'error' : 'info', dir === 'out' ? `> ${text}` : String(text).slice(0, 2000));
    const item = entry(dir, text, ms); // outside the updater, which React may run twice
    setLog((prev) => [...prev.slice(-499), item]);
  }, []);

  /** One instrument action at a time (the logger shares the instrument with the console). */
  const exclusive = async (fn) => {
    while (busyRef.current) await new Promise((r) => setTimeout(r, 10));
    busyRef.current = true;
    setBusy(true);
    try { return await fn(); } finally { busyRef.current = false; setBusy(false); }
  };

  useEffect(() => {
    if (inst && !sample) inst.timeoutMs = Math.max(100, Number(timeoutMs) || 5000);
  }, [inst, sample, timeoutMs]);

  /** Forget everything that came from the current (or sample) instrument. */
  const reset = () => {
    loggingRef.current = false;
    stopScript.current = true;
    setLogging(false);
    setInst(null); setSample(null); setStb(null); setIdn(''); setProfile(null); setCaps(null); setErrors([]);
    setWaves({}); setSettings(null); setView('wave'); setSamples([]); setReadback(null); setPsuError(''); setLog([]);
    setShot((s) => { if (s?.data) URL.revokeObjectURL(s.url); return null; });
  };

  const loadSample = (kind) => {
    reset();
    const s = sampleState(kind);
    setProblem(null);
    setSample(kind); setInst(s.inst); setIdn(s.idn); setProfile(s.profile); setLog(s.log);
    setWaves(s.waves); setSettings(s.settings); setShot(s.shot); setSamples(s.samples);
    setStb({ value: SAMPLE_STB }); setErrors(SAMPLE_ERRORS); setChannels(kind === 'scope' ? [1, 2] : [1]);
    setCustomQuery(''); setDmmFn('VOLT:DC');
    if (kind === 'psu') setReadback(SAMPLE_PSU_READBACK);
    setTab((t) => (t === 'scope' && kind !== 'scope') || (t === 'logger' && kind === 'scope') ? 'console' : t);
  };

  const connect = async () => {
    setConnecting(true);
    setProblem(null);
    let d = null;
    try {
      const transport = await requestUsbTmcDevice();
      d = new UsbTmcDevice(transport, { timeoutMs: Math.max(100, Number(timeoutMs) || 5000) });
      await d.open();
      const id = await d.identify();
      const p = detectProfile(id);
      let c = null;
      try { c = await d.getCapabilities(); } catch (e) { /* optional request */ }
      reset();
      stopScript.current = false;
      setInst(d); setIdn(id); setProfile(p); setCaps(c);
      if (p.kind === 'scope' && initialTab === 'console') setTab('scope');
      else if ((p.kind === 'dmm' || p.kind === 'psu') && initialTab === 'console') setTab('logger');
      setCustomQuery(p.kind === 'psu' ? psuCommands(p.family, 1).volts : '');
      addLog('out', '*IDN?');
      addLog('in', id);
    } catch (err) {
      try { await d?.close({ unlock: false }); } catch (e) { /* already gone */ }
      // Closing the browser's device chooser is not a failure.
      if (err.name !== 'NotFoundError') { setProblem({ text: err.message }); record('USBTMC', 'error', err.message); }
    } finally { setConnecting(false); }
  };

  const disconnect = async () => {
    const current = sample ? null : inst;
    reset();
    try { await current?.close(); } catch (e) { /* ignore */ }
  };

  // Unplugged while open: go offline instead of failing on the next command.
  useEffect(() => {
    if (!inst || sample) return undefined;
    return watchUnplug(navigator.usb, inst.transport?.device, () => {
      record('USBTMC', 'error', 'Instrument unplugged.');
      reset();
      setProblem({ lost: true, text: 'The instrument was unplugged or switched off.' });
    });
  }, [inst, sample]);

  // Release the instrument (and unlock its front panel) when the tool closes.
  const live = useRef(null);
  live.current = sample ? null : inst;
  useEffect(() => () => {
    loggingRef.current = false;
    stopScript.current = true;
    live.current?.close().catch(() => {});
  }, []);

  /** Write commands in order, logging each. The sample instrument is never written to. */
  const writeAll = async (commands) => {
    for (const c of commands) {
      addLog('out', c);
      if (sample) addLog('err', 'Not sent: the sample instrument cannot be changed.');
      else await inst.write(c);
    }
  };

  const readErrors = async () => {
    const list = await drainErrors(inst);
    setErrors((prev) => [...prev, ...list].slice(-50));
    for (const e of list) addLog('err', `Instrument error: ${e}`);
    return list;
  };

  const send = async (command) => {
    if (command.includes('?')) {
      addLog('out', command);
      const t0 = Date.now();
      const reply = await inst.query(command);
      addLog('in', reply, Date.now() - t0);
    } else await writeAll([command]);
    if (checkErrors && !sample && !/ERR/i.test(command)) await readErrors();
  };

  /** Abort the stuck transfer and clear the instrument's USBTMC state (does not wait for the busy queue). */
  const abortClear = async () => {
    if (!inst) return;
    addLog('out', 'abort / clear');
    try {
      const ok = await inst.abortAndClear();
      addLog(ok ? 'in' : 'err', ok ? 'Abort/clear confirmed by the instrument.' : 'Abort/clear was not confirmed; reconnect if it still does not answer.');
    } catch (err) { addLog('err', `Abort/clear failed: ${err.message}`); }
  };

  /** A logged, exclusive instrument action. */
  const action = async (label, fn) => {
    try { await exclusive(fn); } catch (err) { addLog('err', label ? `${label}: ${err.message}` : err.message); }
  };

  const readStb = () => action(null, async () => {
    try {
      const v = await inst.readStatusByte();
      setStb({ value: v });
      addLog('in', `STB = ${hex2(v)} (${STB_BITS.filter(([m]) => v & m).map(([, n]) => n).join(', ') || 'none set'})`);
    } catch (err) { setStb({ error: err.message }); addLog('err', `Status byte: ${err.message}`); }
  });

  const run = async (command) => {
    const c = command.trim();
    if (!inst || !c) return;
    if (!sample && turnsOutputOn(c) && !confirmAction(`Switch the source output on?\n\n${c}\n\nCheck the voltage, current limit and wiring first.`, 'USBTMC')) return;
    setHistory((h) => [c, ...h.filter((x) => x !== c)].slice(0, 50));
    setHistPos(-1);
    await action(null, () => send(c));
  };

  /** A command picked from the tree: queries run at once, settings wait on the command line. */
  const pick = (c) => {
    setCmd(c);
    if (c.includes('?')) run(c);
    else document.getElementById('usbtmc-cmd')?.focus();
  };

  const onCmdKey = (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      const state = completion.current && completion.current.shown === cmd ? completion.current : { stem: cmd, index: -1 };
      const index = state.index + 1;
      const hit = completeCommand(state.stem, [...allCommands(profile), ...history], index);
      if (hit && !(hit === cmd && state.index < 0)) {
        e.preventDefault();
        completion.current = { stem: state.stem, index, shown: hit };
        setCmd(hit);
      }
    } else if (e.key === 'Enter') run(cmd);
    else if (e.key === 'ArrowUp' && history.length) {
      const p = Math.min(history.length - 1, histPos + 1);
      setHistPos(p); setCmd(history[p]); e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      const p = histPos - 1;
      setHistPos(Math.max(-1, p)); setCmd(p < 0 ? '' : history[p]); e.preventDefault();
    }
  };

  // --- Scope ------------------------------------------------------------------

  const fetchWaves = async () => {
    setView('wave');
    if (sample) {
      const all = sampleState('scope').waves;
      setWaves(Object.fromEntries(channels.filter((c) => all[c]).map((c) => [c, all[c]])));
      addLog('in', 'Sample waveform reloaded (computed, not captured).');
      return;
    }
    await action(null, async () => {
      const next = {};
      for (const ch of channels) {
        try {
          addLog('out', `fetch waveform channel ${ch}`);
          const t0 = Date.now();
          const wf = await fetchWaveform(inst, profile, ch, { points: Number(points) || 1000 });
          next[ch] = { ...wf, stats: waveformStats(wf.volts, wf.xinc) };
          addLog('in', `${wf.points} points from ${wf.source}, scaled as ${wf.formula}`, Date.now() - t0);
        } catch (err) {
          addLog('err', `Channel ${ch}: ${err.message}`);
        }
      }
      setWaves(next);
      // Only ask for settings after a successful capture, so a wrong dialect is not timed out twice.
      if (Object.keys(next).length) {
        const s = await readScopeSettings(inst, profile, Object.keys(next).map(Number));
        setSettings(s);
        if (s.error) addLog('err', `Channel settings: ${s.error}`);
      }
    });
  };

  const grabScreen = () => action(null, async () => {
    addLog('out', 'screenshot');
    const t0 = Date.now();
    const s = await fetchScreenshot(inst, profile);
    setShot((old) => { if (old?.data) URL.revokeObjectURL(old.url); return { ...s, url: URL.createObjectURL(new Blob([s.data], { type: s.mime })) }; });
    setView('screen');
    addLog('in', `${s.mime}, ${s.data.length} bytes`, Date.now() - t0);
  });

  const acquire = (key) => action(null, () => writeAll((SCOPE_ACQUIRE[profile.family] || SCOPE_ACQUIRE.generic)[key]));

  // --- Supply -------------------------------------------------------------------

  /** Validated setpoints, or null with a message under the panel. */
  const setpoint = () => {
    const channel = Number(psu.channel);
    const volts = Number(psu.volts);
    const amps = Number(psu.amps);
    const bad = !Number.isInteger(channel) || channel < 1 ? 'Channel must be a whole number from 1.'
      : String(psu.volts).trim() === '' || !(volts >= 0) ? 'Set V must be a number, 0 or more.'
        : String(psu.amps).trim() === '' || !(amps >= 0) ? 'Limit A must be a number, 0 or more.' : '';
    setPsuError(bad);
    return bad ? null : { channel, volts, amps };
  };

  const applySetpoint = () => {
    const s = setpoint();
    if (!s || !confirmAction(`Set channel ${s.channel} to ${s.volts} V with a ${s.amps} A limit?\n\nIf the output is already on, this changes it immediately.`, 'USBTMC')) return;
    action('Apply', () => writeAll(psuCommands(profile.family, s.channel, s).set));
  };

  const setOutput = (on) => {
    const s = setpoint();
    if (!s) return;
    if (on && !confirmAction(`Switch the channel ${s.channel} output on?\n\nIt puts out the setpoint stored in the supply. Check it and the wiring first.`, 'USBTMC')) return;
    action('Output', () => writeAll(psuCommands(profile.family, s.channel, s)[on ? 'on' : 'off']));
  };

  const readSupply = () => {
    const s = setpoint();
    if (!s) return;
    const c = psuCommands(profile.family, s.channel, s);
    action('Read back', async () => {
      if (c.select) await writeAll([c.select]);
      const read = async (q) => { addLog('out', q); const r = await inst.query(q); addLog('in', r); return parseNumber(r); };
      setReadback({ volts: await read(c.volts), amps: await read(c.amps) });
    });
  };

  // --- Logger -------------------------------------------------------------------

  useEffect(() => {
    if (!logging || !inst || sample) return undefined;
    let alive = true; // a stop-then-start must not leave the old loop running
    loggingRef.current = true;
    const t0 = Date.now();
    let timer = null;
    const tick = async () => {
      if (!alive || !loggingRef.current) return;
      try {
        const q = customQuery.trim() || `MEAS:${dmmFn}?`;
        const v = await exclusive(async () => parseNumber(await inst.query(q)));
        if (!alive) return;
        setSamples((prev) => [...prev.slice(-9999), { t: (Date.now() - t0) / 1000, v, at: new Date().toISOString() }]);
      } catch (err) {
        if (!alive) return;
        addLog('err', `Logger stopped: ${err.message}`);
        loggingRef.current = false;
        setLogging(false);
        return;
      }
      timer = setTimeout(tick, Math.max(50, Number(interval) || 500));
    };
    tick();
    return () => { alive = false; loggingRef.current = false; clearTimeout(timer); };
  }, [logging, inst]);

  // --- Script -------------------------------------------------------------------

  const runScript = async () => {
    stopScript.current = false;
    setScriptRunning(true);
    try {
      for (const raw of script.split('\n')) {
        if (stopScript.current) { addLog('err', 'Script stopped.'); break; }
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const wait = line.match(/^wait\s+(\d+)$/i);
        if (wait) { await new Promise((r) => setTimeout(r, Number(wait[1]))); continue; }
        try { await exclusive(() => send(line)); } catch (err) { addLog('err', `${line}: ${err.message}`); break; }
      }
    } finally {
      setScriptRunning(false);
    }
  };

  const saveLog = () => download(log.map((e) => `${e.ts} ${e.dir} ${e.text}`).join('\n') + '\n', `scpi-${stamp()}.txt`, 'text/plain');
  const clearErrors = () => { setErrors([]); };
  const presets = profile ? presetsFor(profile) : [];
  const hw = !inst || !!sample; // controls that need real hardware
  const why = sample ? 'Sample instrument: nothing is connected' : undefined;
  const status = instrumentStatus({ sample, connected: !!inst && !sample, connecting, busy, logging, lost: problem?.lost, failed: !!problem });
  const lastEntry = log[log.length - 1];

  const headerActions = (
    <>
      {sample ? (
        <>
          <select value={sample} onChange={(e) => loadSample(e.target.value)} aria-label="Sample instrument" className={FIELD}>
            {Object.entries(SAMPLE_INSTRUMENTS).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
          </select>
          <ToolbarButton icon={Power} label="Exit sample" onClick={disconnect} />
        </>
      ) : <ToolbarButton icon={FlaskConical} label="Sample device" onClick={() => loadSample('scope')} disabled={!!inst || connecting} title={inst ? 'Disconnect first' : 'Explore the tool without hardware'} />}
      {inst && !sample
        ? <ToolbarButton icon={Power} label="Disconnect" variant="danger" onClick={disconnect} />
        : <ToolbarButton icon={Usb} label="Connect instrument" variant={sample ? 'ghost' : 'primary'} onClick={connect} disabled={!webUsbAvailable || connecting} title={webUsbAvailable ? 'Pick a USBTMC instrument' : 'WebUSB needs Chrome or Edge over HTTPS'} />}
    </>
  );

  const tabs = inst ? (
    <div role="tablist" className="flex flex-wrap items-center gap-1">
      {TABS.map(([id, label, Icon]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex items-center gap-1.5 rounded-t border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-amber-400 bg-amber-500/10 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
        </button>
      ))}
    </div>
  ) : null;

  const footer = inst ? (
    <>
      <span>{log.length} transfers</span>
      <span>{profile.kind === 'unknown' ? 'instrument' : profile.kind} · {profile.family === 'generic' ? 'generic SCPI' : `${profile.family} commands`}</span>
      {lastEntry && <span className="min-w-0 flex-1 truncate">last: {lastEntry.dir === 'out' ? '»' : lastEntry.dir === 'err' ? '✗' : '«'} {lastEntry.text}</span>}
    </>
  ) : <span>USBTMC (class FE, subclass 03) over WebUSB · SCPI / IEEE 488.2</span>;

  return (
    <ProductShell
      title="USBTMC Instrument"
      subtitle="SCPI bench control for scopes, meters, supplies and generators"
      icon={Gauge}
      accent="amber"
      surface="scanline"
      brand="BENCH-TMC"
      status={status}
      actions={headerActions}
      toolbar={tabs}
      footer={footer}
    >
      {!webUsbAvailable && !inst && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">WebUSB needs a Chromium browser (Chrome or Edge) over HTTPS or localhost.</div>
      )}
      {problem && (!inst || sample) && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200">{problem.text}</div>}
      {sample && <DemoBanner className="shrink-0 !py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Sample instrument: invented identity, canned replies and computed traces. No hardware is involved.</DemoBanner>}

      {!inst ? (
        <EmptyState
          icon={Gauge}
          title="Plug in an instrument"
          body={<>Connect an oscilloscope, multimeter, power supply or signal generator to this computer with a USB cable, switch it on, then press <b className="text-slate-100">Connect instrument</b> and pick it in the browser&apos;s list. On Windows the instrument needs the WinUSB driver.</>}
          action={<ToolbarButton icon={FlaskConical} label="Try the sample instrument" onClick={() => loadSample('scope')} />}
        />
      ) : (
        <>
          {/* Identity card and lamps */}
          <div className="flex shrink-0 flex-col gap-px overflow-hidden rounded-lg border border-slate-700 bg-slate-800" data-testid="usbtmc-identity">
            <div className="grid grid-cols-2 gap-px @3xl:grid-cols-4">
              {[['Maker', profile.maker], ['Model', profile.model], ['Serial', profile.serial], ['Firmware', profile.firmware]].map(([k, v]) => (
                <div key={k} className="min-w-0 bg-slate-950 px-2 py-0.5" title={idn}>
                  <div className={LABEL}>{k}</div>
                  <div className="truncate text-sm font-bold text-slate-100">{v || '--'}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-slate-950 px-2 py-1">
              <span className={LABEL} title={stb?.error}>STB {stb?.value != null ? hex2(stb.value) : stb?.error ? 'n/a' : '--'}</span>
              {STB_BITS.map(([mask, name, help]) => {
                const on = !!(stb?.value & mask);
                return (
                  <span key={name} title={help} data-on={on} className={`flex items-center gap-1 text-xs font-bold ${on ? 'text-amber-300' : 'text-slate-400'}`}>
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${on ? 'bg-amber-400 shadow-[0_0_8px_1px] shadow-amber-400/70' : 'border border-slate-500'}`} />{name}
                  </span>
                );
              })}
              <button type="button" onClick={() => setTab('console')} className={`flex items-center gap-1 text-xs font-bold ${errors.length ? 'text-rose-300' : 'text-slate-400'}`} title="Errors read from the instrument's queue">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${errors.length ? 'bg-rose-400 shadow-[0_0_8px_1px] shadow-rose-400/70' : 'border border-slate-500'}`} />ERR {errors.length}
              </button>
              {caps && <span className="text-xs text-slate-300">USBTMC {caps.bcdUSBTMC}{caps.usb488.is488_2 ? ' · USB488.2' : ''}{caps.usb488.scpi ? ' · SCPI' : ''}</span>}
              <span className="ml-auto flex flex-wrap items-center gap-1">
                <button type="button" onClick={readStb} disabled={hw || busy} title={why || 'USB488 READ_STATUS_BYTE'} className={KEY}>STB?</button>
                <button type="button" onClick={abortClear} disabled={hw} title={why || "Abort the current bulk transfer and clear the instrument's USBTMC buffers"} className={KEY}><OctagonX className="h-3.5 w-3.5" aria-hidden="true" /> Abort / clear</button>
                {caps?.usb488.trigger && <button type="button" onClick={() => action('Trigger', async () => { addLog('out', 'USB488 TRIGGER'); await inst.trigger(); })} disabled={hw || busy} className={KEY}>Trigger</button>}
                {caps?.indicatorPulse && <button type="button" onClick={() => action('Identify', async () => { addLog('out', 'indicator pulse'); await inst.indicatorPulse(); })} disabled={hw || busy} title="Blink the instrument's indicator" className={KEY}>Blink</button>}
                {(sample || caps?.usb488.remoteLocal) && <button type="button" onClick={() => action('Go to local', async () => { addLog('out', 'go to local'); await inst.goToLocal(); })} disabled={hw || busy} title={why || 'Hand control back to the front panel'} className={KEY}>Local</button>}
                <label className="flex items-center gap-1">
                  <span className={LABEL}>Timeout</span>
                  <input type="number" min="100" step="100" value={timeoutMs} onChange={(e) => setTimeoutMs(e.target.value)} disabled={hw} aria-label="Timeout in milliseconds" className={`${FIELD} w-20`} />
                  <span className="text-slate-300">ms</span>
                </label>
              </span>
            </div>
          </div>

          {tab === 'console' && (
            <SplitPane
              initial={0.27}
              min={200}
              left={<CommandTree profile={profile} filter={filter} onFilter={setFilter} onPick={pick} />}
              right={
                <div className="flex min-h-[320px] flex-1 flex-col gap-2">
                  <Transcript log={log} />
                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    {presets.map((q) => <button key={q} type="button" onClick={() => { setCmd(q); run(q); }} disabled={busy} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs text-slate-200 hover:border-amber-400 disabled:opacity-40">{q}</button>)}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 rounded-lg border-2 border-slate-700 bg-slate-950 py-1 pl-2 pr-1 focus-within:border-amber-400">
                    <label htmlFor="usbtmc-cmd" className="font-bold text-amber-300">SCPI&gt;</label>
                    <input id="usbtmc-cmd" value={cmd} onChange={(e) => setCmd(e.target.value)} onKeyDown={onCmdKey} placeholder="Tab completes, Up/Down recall" spellCheck={false} autoComplete="off" className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-400" />
                    <ToolbarButton variant="primary" icon={Play} label="Send" onClick={() => run(cmd)} disabled={busy || !cmd.trim()} />
                  </div>
                  <label className="flex shrink-0 items-center gap-1.5 text-slate-300">
                    <input type="checkbox" checked={checkErrors} onChange={(e) => setCheckErrors(e.target.checked)} disabled={!!sample} className="accent-amber-500" /> drain SYST:ERR? after each command
                  </label>
                  <div className="shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-950" data-testid="usbtmc-errors">
                    <div className={`${SECTION} flex flex-wrap items-center gap-2`}>
                      <span>Error queue ({errors.length})</span>
                      <span className="ml-auto flex gap-1">
                        <button type="button" onClick={() => action('Read errors', async () => { if (!(await readErrors()).length) addLog('in', 'Error queue is empty.'); })} disabled={hw || busy} title={why} className={KEY}>Read errors</button>
                        <button type="button" onClick={clearErrors} disabled={!errors.length} className={KEY}>Clear list</button>
                      </span>
                    </div>
                    <div className="max-h-16 overflow-auto px-2 py-1">
                      {errors.length ? errors.map((e, i) => <div key={i} className="break-all text-rose-300">{e}</div>) : <span className="text-slate-300">No errors read.</span>}
                    </div>
                  </div>
                </div>
              }
            />
          )}

          {tab === 'scope' && (
            <ScopePage
              isScope={profile.kind === 'scope'} family={profile.family} sample={!!sample} busy={busy}
              channels={channels} onChannels={setChannels} points={points} onPoints={setPoints}
              waves={waves} settings={settings} shot={shot} view={view} onView={setView}
              onFetch={fetchWaves} onScreenshot={grabScreen} onAcquire={acquire}
              onCsv={() => Object.entries(waves).forEach(([ch, wf]) => download(waveformCsv(wf), `CH${ch}-${stamp()}.csv`, 'text/csv'))}
              onSaveImage={() => {
                if (shot.data) download(shot.data, `screen-${stamp()}.${shot.mime.split('/')[1]}`, shot.mime);
                else download(decodeURIComponent(shot.url.slice(shot.url.indexOf(',') + 1)), 'sample-screen.svg', shot.mime);
              }}
            />
          )}

          {tab === 'logger' && (
            <MeterPage
              isSupply={profile.kind === 'psu'}
              supply={{ psu, onPsu: setPsu, onApply: applySetpoint, onOutput: setOutput, onRead: readSupply, readback, sample: !!sample, busy, error: psuError }}
              fn={dmmFn} onFn={setDmmFn} query={customQuery} onQuery={setCustomQuery}
              interval={interval} onInterval={setIntervalMs} limits={limits} onLimits={setLimits}
              logging={logging} samples={samples} sample={!!sample}
              onStart={() => setLogging(true)}
              onStop={() => { loggingRef.current = false; setLogging(false); }}
              onClear={() => setSamples([])}
              onCsv={() => download(['time_iso,elapsed_s,value', ...samples.map((s) => `${s.at},${s.t.toFixed(3)},${s.v}`)].join('\n') + '\n', `log-${stamp()}.csv`, 'text/csv')}
            />
          )}

          {tab === 'script' && (
            <div className="flex min-h-[260px] flex-1 flex-col gap-2">
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {scriptRunning
                  ? <ToolbarButton variant="primary" icon={Square} label="Stop" onClick={() => { stopScript.current = true; }} />
                  : <ToolbarButton variant="primary" icon={Play} label="Run script" onClick={runScript} />}
                <span className="text-slate-300">Stops at the first command that fails. Instrument errors are collected, not fatal.</span>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-2 @md:flex-row">
                <textarea value={script} onChange={(e) => setScript(e.target.value)} spellCheck={false} aria-label="SCPI script" className={`${FIELD} min-h-[140px] flex-1 resize-none text-sm`} />
                <div className="flex min-h-[140px] flex-1 flex-col"><Transcript log={log} /></div>
              </div>
            </div>
          )}

          {tab === 'log' && (
            <div className="flex min-h-[260px] flex-1 flex-col gap-2">
              <div className="flex shrink-0 gap-1">
                <button type="button" onClick={saveLog} disabled={!log.length} className={KEY}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Save .txt</button>
                <button type="button" onClick={() => setLog([])} disabled={!log.length} className={KEY}>Clear</button>
              </div>
              <TransferLog log={log} />
            </div>
          )}
        </>
      )}
    </ProductShell>
  );
}
