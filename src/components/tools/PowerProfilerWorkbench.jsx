import React, { useState, useRef, useEffect } from 'react';
import {
  Zap, Plug, Unplug, Play, Square, Pause, Download, Trash2, FlaskConical,
  ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Scan, Radio,
} from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog';
import {
  MODE_AMPERE, MODE_SOURCE, SAMPLE_RATE_HZ, VDD_MIN_MV, VDD_MAX_MV, CSV_HEADER,
  SampleRing, createSampleDecoder, decodeWords, convertWords, rangeStats, captureStats,
  recentAverageUa, csvRows, parseMetadata, requestPpk2Port, Ppk2Device,
} from '../../utils/ppk2';
import {
  WINDOWS_S, fmtCurrent, fmtTime, fmtLife, batteryLifeHours, viewRange, zoomView, panView,
  outputOnMessage, raiseVoltageMessage, profilerLamp,
} from '../../utils/ppk2View';
import { createSampleCapture, SAMPLE_VOLTAGE_MV } from '../../data/samples/power-profilerSample';
import { Trace, Overview, StatsTable, OutputSwitch, Section, FIELD, KEY_ON, KEY_OFF } from './PowerProfilerViews';

export { fmtCurrent };

const CAPTURE_S = 60; // ring buffer length: 60 s of raw samples (about 30 MB)
const EXPORT_CHUNK = 100000;
const TOOL = 'Power Profiler';
const PRESETS_MV = [1800, 3000, 3300, 3700, 5000];
const ALL_LANES = [0, 1, 2, 3, 4, 5, 6, 7];
const SAMPLE_REASON = 'Sample device: exit the sample to use a PPK2.';
const DEFAULT_VIEW = { span: 5 * SAMPLE_RATE_HZ, end: null };

const inRange = (mv) => Number.isFinite(mv) && mv >= VDD_MIN_MV && mv <= VDD_MAX_MV;
const rangeText = `Voltage must be between ${VDD_MIN_MV} and ${VDD_MAX_MV} mV.`;

function exportCsv(ring, from, to, label) {
  if (!ring || to <= from || typeof document === 'undefined') return;
  const parts = [`${CSV_HEADER}\n`];
  for (let s = from; s < to; s += EXPORT_CHUNK) {
    parts.push(`${csvRows(ring, s, Math.min(to, s + EXPORT_CHUNK))}\n`);
  }
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `ppk2-${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** initialSample exists for tests and deep links. */
export default function PowerProfilerWorkbench({ onLogMessage, initialSample = false }) {
  const [sample, setSample] = useState(initialSample);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [lost, setLost] = useState(false);
  const [info, setInfo] = useState(null); // parseMetadata() result
  const [mode, setMode] = useState(MODE_SOURCE);
  const [setMv, setSetMv] = useState(initialSample ? SAMPLE_VOLTAGE_MV : 3300); // the applied source voltage
  const [voltageInput, setVoltageInput] = useState(String(initialSample ? SAMPLE_VOLTAGE_MV : 3300));
  const [externalInput, setExternalInput] = useState('3300'); // ampere mode: the user's supply
  const [dutOn, setDutOn] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [view, setView] = useState(DEFAULT_VIEW);
  const [log, setLog] = useState(true);
  const [lanes, setLanes] = useState(initialSample ? [0, 1, 2, 3] : ALL_LANES);
  const [selection, setSelection] = useState(null); // { a, b } absolute sample indices
  const [error, setError] = useState('');
  const [rateKs, setRateKs] = useState(null);
  const [cellMah, setCellMah] = useState('220');
  const [usablePct, setUsablePct] = useState('80');
  const [, setTick] = useState(0);

  const deviceRef = useRef(null);
  const infoRef = useRef(null);
  const ringRef = useRef(null);
  if (initialSample && ringRef.current === null) ringRef.current = createSampleCapture();
  const decRef = useRef(null);
  const calRef = useRef(null); // { cal, vdd }
  const countRef = useRef(0);
  const outputRef = useRef(false);

  const say = (text, level = 'info') => { if (onLogMessage) onLogMessage(text, level); };
  const setOutput = (on) => { outputRef.current = on; setDutOn(on); };

  // Leaving the tool switches the output off and closes the port.
  useEffect(() => () => {
    const dev = deviceRef.current;
    deviceRef.current = null;
    if (!dev) return;
    const off = outputRef.current ? dev.setDutPower(false) : Promise.resolve();
    off.catch(() => {}).then(() => dev.close()).catch(() => {});
  }, []);

  // Redraw and measure throughput while capturing.
  useEffect(() => {
    if (!measuring) { setRateKs(null); return undefined; }
    let last = Date.now();
    countRef.current = 0;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      const now = Date.now();
      if (now - last >= 1000) {
        setRateKs(countRef.current / (now - last));
        countRef.current = 0;
        last = now;
      }
    }, 150);
    return () => clearInterval(id);
  }, [measuring]);

  const onSamples = (bytes) => {
    const ring = ringRef.current;
    const dec = decRef.current;
    const c = calRef.current;
    if (!ring || !dec || !c) return;
    const words = decodeWords(dec, bytes);
    if (!words.length) return;
    const { uA, bits } = convertWords(words, c.cal, c.vdd);
    ring.push(uA, bits);
    countRef.current += words.length;
  };

  const forgetDevice = () => {
    deviceRef.current = null;
    infoRef.current = null;
    decRef.current = null;
    setConnected(false);
    setMeasuring(false);
    setOutput(false);
    setInfo(null);
  };

  const handleDisconnect = (err) => {
    forgetDevice();
    setLost(true);
    setError(`PPK2 disconnected${err ? `: ${err.message || err}` : ''}. Plug it back in and connect again. The capture is kept.`);
    say('PPK2 disconnected', 'warn');
  };

  // Bytes were dropped, so the 4-byte sample framing can no longer be trusted.
  const handleDataLoss = () => {
    decRef.current = null;
    deviceRef.current?.stopAverage().catch(() => {});
    setMeasuring(false);
    setError('The computer could not keep up and samples were lost, so capture stopped. Press Start to capture again.');
    say('PPK2 serial overrun', 'warn');
  };

  const connect = async () => {
    if (connecting || sample) return;
    setError('');
    setLost(false);
    setConnecting(true);
    let dev = null;
    try {
      const port = await requestPpk2Port();
      dev = new Ppk2Device(port);
      dev.onSamples = onSamples;
      dev.onDisconnect = handleDisconnect;
      dev.onDataLoss = handleDataLoss;
      await dev.open();
      // A capture left running (page reload) would corrupt the metadata text.
      await dev.stopAverage();
      await new Promise((r) => setTimeout(r, 100));
      const parsed = parseMetadata(await dev.readMetadata());
      // Start from a known state: output off, voltage as the device reports it.
      await dev.setDutPower(false);
      const vdd = inRange(parsed.meta.vdd) ? Math.round(parsed.meta.vdd) : VDD_MIN_MV;
      setSetMv(vdd);
      setVoltageInput(String(vdd));
      setOutput(false);
      deviceRef.current = dev;
      infoRef.current = parsed;
      calRef.current = null;
      decRef.current = null;
      setInfo(parsed);
      setConnected(true);
      if (!parsed.complete) {
        setError(`Calibration metadata is incomplete (missing ${parsed.missing.join(', ')}). Currents are not shown and measuring is disabled.`);
      }
      say(`PPK2 connected (HW ${parsed.meta.hw ?? '?'}, VDD ${parsed.meta.vdd ?? '?'} mV), output off`, 'success');
    } catch (e) {
      if (e?.name !== 'NotFoundError') setError(e?.message || String(e));
      if (dev) { try { await dev.close(); } catch { /* ignore */ } }
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    const dev = deviceRef.current;
    const wasOn = outputRef.current;
    forgetDevice();
    setError('');
    if (dev) {
      try { await dev.stopAverage(); } catch { /* not measuring */ }
      if (wasOn) { try { await dev.setDutPower(false); } catch { setError('Could not switch the output off. Unplug the PPK2.'); } }
      try { await dev.close(); } catch { /* ignore */ }
    }
    say('PPK2 disconnected, output off', 'info');
  };

  const externalMv = Number(externalInput);
  const voltageV = mode === MODE_SOURCE ? setMv / 1000 : (externalMv > 0 ? externalMv / 1000 : null);
  const typedMv = Math.round(Number(voltageInput));

  const applyVoltage = async () => {
    if (sample) return;
    if (!inRange(typedMv)) { setError(rangeText); return; }
    if (typedMv > setMv && !confirmAction(raiseVoltageMessage(setMv, typedMv, outputRef.current), TOOL)) {
      setVoltageInput(String(setMv));
      return;
    }
    setError('');
    const dev = deviceRef.current;
    try {
      if (dev) await dev.setVoltageMv(typedMv);
      if (calRef.current) calRef.current = { ...calRef.current, vdd: typedMv };
      setSetMv(typedMv);
      setVoltageInput(String(typedMv));
    } catch (e) { setError(e.message); }
  };

  const toggleOutput = async () => {
    const dev = deviceRef.current;
    if (!dev || sample) return;
    try {
      if (outputRef.current) {
        await dev.setDutPower(false);
        setOutput(false);
      } else {
        if (!confirmAction(outputOnMessage(mode, mode === MODE_SOURCE ? setMv : externalMv || 0), TOOL)) return;
        await dev.setPowerMode(mode);
        if (mode === MODE_SOURCE) await dev.setVoltageMv(setMv);
        await dev.setDutPower(true);
        setOutput(true);
      }
      setError('');
    } catch (e) {
      setError(`${e.message}. If the board is still powered, unplug the PPK2.`);
    }
  };

  const changeMode = async (next) => {
    if (measuring || next === mode) return;
    const dev = deviceRef.current;
    if (dev && outputRef.current) {
      try { await dev.setDutPower(false); setOutput(false); } catch (e) { setError(e.message); return; }
    }
    setMode(next);
  };

  const start = async () => {
    const dev = deviceRef.current;
    const parsed = infoRef.current;
    if (!dev || !parsed?.complete || sample) return;
    setError('');
    try {
      await dev.setPowerMode(mode);
      if (mode === MODE_SOURCE) await dev.setVoltageMv(setMv);
      // Fresh capture for every Start.
      ringRef.current = new SampleRing(CAPTURE_S * SAMPLE_RATE_HZ);
      decRef.current = createSampleDecoder();
      calRef.current = { cal: parsed.calibration, vdd: mode === MODE_SOURCE ? setMv : externalMv || setMv };
      setSelection(null);
      setView((v) => ({ ...v, end: null }));
      await dev.startAverage();
      setMeasuring(true);
      say(`PPK2 measuring in ${mode === MODE_SOURCE ? `source meter at ${setMv} mV` : 'ampere meter'} mode`, 'info');
    } catch (e) {
      setError(e.message || String(e));
    }
  };

  const stop = async () => {
    const dev = deviceRef.current;
    if (!dev) return;
    try { await dev.stopAverage(); } catch (e) { setError(e.message); }
    setMeasuring(false);
  };

  const dropCapture = () => {
    ringRef.current = null;
    setSelection(null);
    setView(DEFAULT_VIEW);
  };

  const enterSample = () => {
    if (connected || connecting) return;
    if (ringRef.current?.total && !confirmAction('Discard the current capture and load the sample device?', TOOL)) return;
    dropCapture();
    ringRef.current = createSampleCapture();
    setSample(true);
    setLost(false);
    setError('');
    setMode(MODE_SOURCE);
    setSetMv(SAMPLE_VOLTAGE_MV);
    setVoltageInput(String(SAMPLE_VOLTAGE_MV));
    setLanes([0, 1, 2, 3]);
  };

  const exitSample = () => {
    dropCapture();
    setSample(false);
    setSetMv(3300);
    setVoltageInput('3300');
    setLanes(ALL_LANES);
  };

  const clearCapture = () => {
    if (measuring || sample || !ringRef.current) return;
    if (!confirmAction('Clear the capture? It has not been saved unless you exported it.', TOOL)) return;
    dropCapture();
  };

  const ring = ringRef.current;
  const hasData = !!ring && ring.total > 0;
  const { from, to } = hasData ? viewRange(view, ring.oldest, ring.total) : { from: 0, to: 0 };
  const held = view.end != null;
  const selected = hasData && selection
    ? { a: Math.max(ring.oldest, Math.min(selection.a, ring.total)), b: Math.max(ring.oldest, Math.min(selection.b, ring.total)) }
    : null;
  const hasSelection = !!selected && selected.b > selected.a;
  const windowStats = hasData ? rangeStats(ring, from, to, voltageV) : null;
  const selStats = hasSelection ? rangeStats(ring, selected.a, selected.b, voltageV) : null;
  const allStats = hasData ? captureStats(ring, voltageV) : null;
  const nowUa = hasData ? recentAverageUa(ring, to, 200) : null;
  const basis = selStats || allStats;
  const life = batteryLifeHours(cellMah, usablePct, basis?.avgUa);
  const exportRows = hasSelection ? selected.b - selected.a : hasData ? ring.total - ring.oldest : 0;

  const doExport = () => {
    if (!hasData) return;
    const label = `${sample ? 'sample-' : ''}${hasSelection ? 'selection' : 'capture'}`;
    if (hasSelection) exportCsv(ring, selected.a, selected.b, label);
    else exportCsv(ring, ring.oldest, ring.total, label);
  };

  const zoom = (factor, anchor = 0.5) => {
    const r = ringRef.current;
    if (r?.total) setView((v) => zoomView(v, factor, anchor, r.oldest, r.total, measuring));
  };
  const pan = (fraction) => { if (hasData) setView((v) => panView(v, fraction, ring.oldest, ring.total)); };
  const centre = (at) => {
    const span = to - from;
    const end = Math.round(at + span / 2);
    setView((v) => ({ span: v.span, end: end >= ring.total ? null : Math.max(ring.oldest + span, end) }));
  };
  const zoomSelection = () => { if (hasSelection) setView({ span: selected.b - selected.a, end: selected.b }); };
  const toggleLane = (l) => setLanes((list) => (list.includes(l) ? list.filter((x) => x !== l) : [...list, l].sort()));

  const webSerial = typeof navigator !== 'undefined' && !!navigator.serial;
  const canMeasure = connected && !!info?.complete;
  const status = profilerLamp({ sample, lost, connected, connecting, measuring, paused: held, error });

  const button = (props) => <ToolbarButton {...props} />;
  const actions = (
    <>
      {sample && button({ icon: Download, label: 'Export CSV', variant: 'primary', onClick: doExport, disabled: !hasData })}
      {!sample && !connected && button({ icon: Plug, label: 'Connect PPK2', variant: 'primary', onClick: connect, disabled: !webSerial || connecting, title: webSerial ? 'Choose the PPK2 serial port' : 'Web Serial needs Chrome or Edge on desktop' })}
      {!sample && connected && !measuring && button({ icon: Play, label: 'Start', variant: 'primary', onClick: start, disabled: !canMeasure })}
      {!sample && measuring && button({ icon: Square, label: 'Stop', variant: 'primary', onClick: stop })}
      {!sample && connected && button({ icon: Unplug, label: 'Disconnect', onClick: disconnect })}
      {sample
        ? button({ icon: FlaskConical, label: 'Exit sample', onClick: exitSample })
        : !connected && button({ icon: FlaskConical, label: 'Sample device', onClick: enterSample, disabled: connecting })}
    </>
  );

  const toolbar = (
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Window</span>
      {WINDOWS_S.map((s) => (
        <button key={s} type="button" aria-pressed={view.span === s * SAMPLE_RATE_HZ} onClick={() => setView((v) => ({ ...v, span: Math.round(s * SAMPLE_RATE_HZ) }))} className={view.span === Math.round(s * SAMPLE_RATE_HZ) ? KEY_ON : KEY_OFF}>
          {fmtTime(s)}
        </button>
      ))}
      <ToolbarSeparator />
      <ToolbarButton icon={ZoomIn} title="Zoom in" onClick={() => zoom(0.5)} disabled={!hasData} />
      <ToolbarButton icon={ZoomOut} title="Zoom out" onClick={() => zoom(2)} disabled={!hasData} />
      <ToolbarButton icon={ChevronLeft} title="Earlier" onClick={() => pan(-0.5)} disabled={!hasData} />
      <ToolbarButton icon={ChevronRight} title="Later" onClick={() => pan(0.5)} disabled={!hasData} />
      <ToolbarButton icon={Scan} label="To selection" title="Zoom to the selection" onClick={zoomSelection} disabled={!hasSelection} />
      <ToolbarButton
        icon={held ? Radio : Pause}
        label={held ? 'Latest' : 'Pause view'}
        active={held}
        onClick={() => setView((v) => ({ ...v, end: v.end == null ? ring.total : null }))}
        disabled={!hasData}
        title={held ? 'Follow the newest samples again' : 'Hold the view still; capture continues'}
      />
      <ToolbarSeparator />
      <button type="button" aria-pressed={log} onClick={() => setLog(true)} className={log ? KEY_ON : KEY_OFF}>Log</button>
      <button type="button" aria-pressed={!log} onClick={() => setLog(false)} className={log ? KEY_OFF : KEY_ON}>Linear</button>
      <ToolbarSeparator />
      {!sample && <ToolbarButton icon={Download} label="Export CSV" onClick={doExport} disabled={!hasData} />}
      {!sample && <ToolbarButton icon={Trash2} title="Clear the capture" onClick={clearCapture} disabled={measuring || !ring} />}
    </div>
  );

  const footer = (
    <>
      <span>Captured <b className="text-slate-100">{(ring?.total || 0).toLocaleString('en-US')}</b> samples ({fmtTime((ring?.total || 0) / SAMPLE_RATE_HZ)})</span>
      <span>Rate <b className="text-slate-100">{rateKs != null ? `${rateKs.toFixed(1)} kS/s` : '—'}</b> of {SAMPLE_RATE_HZ / 1000} kS/s</span>
      <span>CSV: {hasSelection ? 'selection' : 'whole buffer'}, {exportRows.toLocaleString('en-US')} rows</span>
      <span className="ml-auto">Buffer holds the last {CAPTURE_S} s</span>
    </>
  );

  const sourceMode = mode === MODE_SOURCE;
  const outputReason = sample ? SAMPLE_REASON : !connected ? 'Connect a PPK2 first' : '';

  return (
    <ProductShell
      title="Power Profiler (PPK2)"
      subtitle="Source meter and ampere meter with a 100 kS/s current trace and eight logic channels"
      icon={Zap}
      accent="orange"
      surface="scanline"
      brand="PWR-PROF"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      {sample && (
        <DemoBanner className="shrink-0">
          Sample device: an invented sensor node computed by the tool. No PPK2 is used and nothing is powered.
        </DemoBanner>
      )}
      {!webSerial && !sample && (
        <div className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Web Serial is not available in this browser. Use Chrome or Edge on desktop, or load the sample device.
        </div>
      )}
      {error && (
        <div role="alert" className="shrink-0 break-words rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>
      )}

      <div className="flex flex-col gap-3 @3xl:min-h-0 @3xl:flex-1 @3xl:flex-row">
        <aside className="shrink-0 divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-900/60 @3xl:w-60 @3xl:overflow-auto">
          <Section title="Mode">
            <div className="grid grid-cols-2 gap-1">
              {[[MODE_SOURCE, 'Source meter'], [MODE_AMPERE, 'Ampere meter']].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={mode === id} onClick={() => changeMode(id)} disabled={measuring} className={`${mode === id ? KEY_ON : KEY_OFF} px-1`}>
                  {label}
                </button>
              ))}
            </div>
          </Section>
          <Section title={sourceMode ? 'Supply voltage' : 'External supply'}>
            {sourceMode ? (
              <>
                <div className="flex items-baseline gap-1.5">
                  <span data-testid="ppk2-setpoint" className="text-3xl font-bold tabular-nums text-orange-300">{(setMv / 1000).toFixed(3)}</span>
                  <span className="text-sm font-bold text-slate-300">V set</span>
                </div>
                <label className="block text-slate-300" htmlFor="ppk2-voltage">New value, mV ({VDD_MIN_MV}-{VDD_MAX_MV})</label>
                <div className="flex gap-1">
                  <input id="ppk2-voltage" type="number" min={VDD_MIN_MV} max={VDD_MAX_MV} step={100} value={voltageInput} disabled={sample} title={sample ? SAMPLE_REASON : undefined}
                    onChange={(e) => setVoltageInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') applyVoltage(); }} className={FIELD} />
                  <button type="button" onClick={applyVoltage} disabled={sample || !connected || typedMv === setMv} title={sample ? SAMPLE_REASON : !connected ? 'Connect a PPK2 first' : 'Raising the voltage asks first'} className={KEY_OFF}>Set</button>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {PRESETS_MV.map((mv) => (
                    <button key={mv} type="button" disabled={sample} title={sample ? SAMPLE_REASON : `Put ${mv} mV in the field`} onClick={() => setVoltageInput(String(mv))} className={`${KEY_OFF} px-0`}>{(mv / 1000).toFixed(1)}</button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <label className="block text-slate-300" htmlFor="ppk2-external">Your supply, mV (used for energy)</label>
                <input id="ppk2-external" type="number" min={0} step={100} value={externalInput} disabled={measuring} onChange={(e) => setExternalInput(e.target.value)} className={FIELD} />
                <p className="leading-snug text-slate-300">Supply in on VIN, board on VOUT. The switch below passes the supply through.</p>
              </>
            )}
            <OutputSwitch on={dutOn} disabled={!dutOn && !!outputReason} reason={dutOn ? '' : outputReason} onToggle={toggleOutput} />
            {measuring && !dutOn && <p className="text-amber-300">The output is off, so no current flows to the board.</p>}
          </Section>
          <Section title="Battery life estimate">
            <div className="grid grid-cols-2 gap-1">
              <label className="text-slate-300">Cell, mAh
                <input type="number" min={0} value={cellMah} onChange={(e) => setCellMah(e.target.value)} data-testid="ppk2-cell" className={FIELD} />
              </label>
              <label className="text-slate-300">Usable, %
                <input type="number" min={1} max={100} value={usablePct} onChange={(e) => setUsablePct(e.target.value)} data-testid="ppk2-usable" className={FIELD} />
              </label>
            </div>
            <div data-testid="ppk2-battery" className="text-2xl font-bold tabular-nums text-slate-50">{fmtLife(life)}</div>
            <p className="leading-snug text-slate-300">
              {life != null ? `At ${fmtCurrent(basis.avgUa)}, the ${selStats ? 'selection' : 'capture'} average.` : 'Needs a capture, a capacity and 1-100 % usable.'}
            </p>
          </Section>
          <Section title="Digital channels">
            <div className="grid grid-cols-4 gap-1">
              {ALL_LANES.map((l) => (
                <button key={l} type="button" aria-pressed={lanes.includes(l)} onClick={() => toggleLane(l)} className={lanes.includes(l) ? KEY_ON : KEY_OFF}>D{l}</button>
              ))}
            </div>
          </Section>
          {info && (
            <Section title="Device">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-slate-300">
                <dt>HW</dt><dd className="text-slate-100">{info.meta.hw ?? '—'}</dd>
                <dt>VDD at connect</dt><dd className="text-slate-100">{info.meta.vdd != null ? `${info.meta.vdd} mV` : '—'}</dd>
                <dt>Calibration</dt><dd className={info.complete ? 'text-emerald-300' : 'text-rose-300'}>{info.complete ? 'complete' : `INCOMPLETE (${info.missing.length} keys)`}</dd>
              </dl>
              {info.warnings.map((w) => <p key={w} className="text-amber-300">{w}</p>)}
            </Section>
          )}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-2 @3xl:overflow-auto">
          {hasData ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{held || !measuring ? 'At right edge' : 'Now'}</span>
                <span data-testid="ppk2-now" className="text-2xl font-bold tabular-nums text-orange-300">{fmtCurrent(nowUa)}</span>
                <span className="text-slate-300">2 ms mean</span>
                <span className="ml-auto text-slate-300">Drag on the chart to select, wheel to zoom</span>
              </div>
              <Trace ring={ring} from={from} to={to} log={log} lanes={lanes} selection={selected} onSelect={setSelection} onZoom={zoom} />
              <Overview ring={ring} from={from} to={to} onCentre={centre} />
              <StatsTable
                columns={[
                  { id: 'window', title: 'Window', stats: windowStats },
                  {
                    id: 'selection',
                    title: hasSelection ? (
                      <button type="button" onClick={() => setSelection(null)} className="uppercase underline decoration-dotted" title="Clear the selection">Selection (clear)</button>
                    ) : 'Selection',
                    stats: selStats,
                  },
                  { id: 'capture', title: 'Whole capture', stats: allStats },
                ]}
              />
            </>
          ) : (
            <EmptyState
              icon={Zap}
              title={measuring ? 'Waiting for samples' : connected ? 'Ready to capture' : 'No current trace yet'}
              body={connected
                ? 'Pick the mode, set the voltage, switch the output on and press Start. Drag on the chart to select a range once samples arrive.'
                : 'Plug in a Nordic PPK2 and press Connect PPK2, or load the sample device to look around. Drag on the chart to select a range once there is a capture.'}
            />
          )}
        </div>
      </div>
    </ProductShell>
  );
}
