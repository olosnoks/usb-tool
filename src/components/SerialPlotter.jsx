import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Activity, Code, Crosshair, Download, FileUp, FlaskConical, FolderOpen, Image as ImageIcon,
  Pause, Play, Save, Trash2, Undo2, Wand2, Zap
} from 'lucide-react';
import { useSerial } from '../context/SerialContext';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import {
  MAX_POINTS, WINDOW_SIZES, createPlotterEngine, parseColumns, visibleRange, decimateMinMax,
  applyChannelScale, movingAverage, measure, verticalAxis, autosetPlan, captureFrom, spectrum,
  dominantBin, estimateSampleRate, buildPlotCsv, parsePlotCsv, serializePlotConfig, parsePlotConfig
} from '../utils/plotterCore';
import { SAMPLE_CHANNEL_CFG, SAMPLE_NAMES, SAMPLE_POINTS } from '../data/samples/plotterSample';
import ScopeScreen, { SCREEN_H, SCREEN_W } from './plotter/ScopeScreen';
import { ChannelStrip, FIELD, Knob, Knobs, Measurements } from './plotter/ScopePanels';
import SketchDialog from './plotter/SketchDialog';
import { TRACE_COLORS, colorIndex, fmtHz, fmtNum, fmtSeconds } from './plotter/scopeColors';
import { scopePng } from './plotter/exportPng';

const DEFAULT_TRIGGER = { enabled: false, channel: 0, level: 0, edge: 'rising', pre: 50, post: 100, single: false };
const SAMPLE_WINDOW = 300;

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const sampleRecording = () => ({ kind: 'sample', name: 'Sample signal', points: SAMPLE_POINTS, names: SAMPLE_NAMES });

/** SVG path through [{ x, y }]. */
const pathOf = (pts) => pts.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/** initialSample exists for tests and deep links. */
export default function SerialPlotter({
  isConnected,
  initialSample = false,
  engineRef // optional: receives the ingestion engine (tests / integrations)
}) {
  const serial = useSerial();
  const { subscribeRx } = serial;
  const connected = isConnected ?? serial.isConnected;

  const [version, setVersion] = useState(0); // bumps when the engine has new data
  // A loaded recording (sample signal or CSV file) shown instead of the live buffer.
  const [recording, setRecording] = useState(() => (initialSample ? sampleRecording() : null));
  const [hidden, setHidden] = useState({});
  const [channelCfg, setChannelCfg] = useState(initialSample ? SAMPLE_CHANNEL_CFG : {}); // { [ch]: { name, color, scale, offset, unit, vdiv, pos, avg } }
  const [windowSize, setWindowSize] = useState(initialSample ? SAMPLE_WINDOW : 150);
  const [isPaused, setIsPaused] = useState(false);
  const [autoScale, setAutoScale] = useState(true);
  const [customMinY, setCustomMinY] = useState(-50);
  const [customMaxY, setCustomMaxY] = useState(150);
  const [view, setView] = useState('time'); // time | fft | xy
  const [delimiter, setDelimiter] = useState('');
  const [columnsText, setColumnsText] = useState('');
  const [sampleRateInput, setSampleRateInput] = useState(0);
  const [fftChannel, setFftChannel] = useState(0);
  const [xyX, setXyX] = useState(0);
  const [xyY, setXyY] = useState(1);
  const [trigCfg, setTrigCfg] = useState(DEFAULT_TRIGGER);
  const [trigStatus, setTrigStatus] = useState('off'); // off | armed | capturing | captured
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(0); // samples back from newest
  const [hoverIdx, setHoverIdx] = useState(null); // index into the visible slice
  const [cursorsOn, setCursorsOn] = useState(false);
  const [cursors, setCursors] = useState({ a: 0.25, b: 0.75 }); // fraction of the window
  const [tab, setTab] = useState('channels');
  const [message, setMessage] = useState(null); // { text, error }
  const [showSketches, setShowSketches] = useState(false);

  const screenRef = useRef(null);
  const configInputRef = useRef(null);
  const csvInputRef = useRef(null);
  const engine = useMemo(() => createPlotterEngine({ cap: MAX_POINTS }), []);
  const frozenRef = useRef(null);   // snapshot while paused
  const liveSetupRef = useRef(null); // live channel setup, restored when a recording is closed
  const geomRef = useRef({ n: 0 });
  const dragRef = useRef(null);
  const flushTimerRef = useRef(null);
  const pausedRef = useRef(false);
  pausedRef.current = isPaused;
  if (engineRef) engineRef.current = engine;

  // Engine config follows the UI.
  useEffect(() => {
    engine.setConfig({ delimiter, columns: parseColumns(columnsText) });
  }, [engine, delimiter, columnsText]);
  useEffect(() => {
    const wasEnabled = engine.trigger.cfg.enabled;
    engine.trigger.configure(trigCfg);
    if (trigCfg.enabled && !wasEnabled) { engine.trigger.arm(); setTrigStatus('armed'); }
  }, [engine, trigCfg]);

  const scheduleFlush = useCallback(() => {
    if (flushTimerRef.current) return;
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      if (!pausedRef.current) setVersion((v) => v + 1);
      const t = engine.trigger;
      setTrigStatus(!t.cfg.enabled ? 'off' : t.collecting ? 'capturing' : t.armed ? 'armed' : t.capture ? 'captured' : 'off');
    }, 50);
  }, [engine]);

  // Every received chunk goes through the shared line assembler; each line is one sample.
  useEffect(() => {
    if (!subscribeRx) return undefined;
    const off = subscribeRx((bytes) => {
      if (engine.push(bytes, Date.now()) > 0) scheduleFlush();
    });
    return () => {
      off();
      if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
    };
  }, [subscribeRx, engine, scheduleFlush]);

  const resetView = () => { setZoom(1); setPan(0); setHoverIdx(null); };

  const openRecording = (rec, cfg, size) => {
    if (!recording) liveSetupRef.current = { channelCfg, hidden, windowSize };
    setRecording(rec);
    setChannelCfg(cfg);
    setHidden({});
    if (size) setWindowSize(size);
    setMessage(null);
    resetView();
  };
  const closeRecording = () => {
    const s = liveSetupRef.current || { channelCfg: {}, hidden: {}, windowSize: 150 };
    setRecording(null);
    setChannelCfg(s.channelCfg);
    setHidden(s.hidden);
    setWindowSize(s.windowSize);
    setMessage(null);
    resetView();
  };

  const togglePause = () => {
    if (!isPaused) frozenRef.current = engine.points.slice();
    else { frozenRef.current = null; setVersion((v) => v + 1); }
    setIsPaused(!isPaused);
  };

  const clearAll = () => {
    engine.clear();
    frozenRef.current = isPaused ? [] : null;
    resetView();
    setTrigStatus('off');
    setVersion((v) => v + 1);
  };

  const armTrigger = (patch = {}) => {
    const next = { ...trigCfg, enabled: true, ...patch };
    setTrigCfg(next);
    engine.trigger.configure(next);
    engine.trigger.arm();
    setTrigStatus('armed');
    setVersion((v) => v + 1);
  };

  // Source of the displayed points: recording or live buffer, frozen while paused, or a trigger capture.
  const capture = useMemo(
    () => (recording && trigCfg.enabled ? captureFrom(recording.points, trigCfg) : null),
    [recording, trigCfg]
  );
  const captureShown = !trigCfg.enabled ? null : recording ? capture : engine.trigger.capture;
  const basePoints = recording ? recording.points : (isPaused && frozenRef.current ? frozenRef.current : engine.points);
  const sourcePoints = captureShown ? captureShown.points : basePoints;
  const total = sourcePoints.length;
  const range = visibleRange(total, windowSize, zoom, captureShown ? 0 : pan);
  const slice = useMemo(
    () => sourcePoints.slice(range.start, range.end),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourcePoints, range.start, range.end, version]
  );
  const n = slice.length;
  geomRef.current = { n };
  const sourceNames = recording ? recording.names : engine.names;
  const channelCount = recording ? recording.names.length : engine.labels().length;
  const defaultLabel = (ch) => sourceNames[ch] || `CH ${ch}`;
  const labelOf = (ch) => channelCfg[ch]?.name || defaultLabel(ch);

  const measuredRate = useMemo(() => estimateSampleRate(slice), [slice]);
  const sampleRate = sampleRateInput > 0 ? sampleRateInput : measuredRate;

  // Scaled and filtered series per channel for the visible slice.
  const series = useMemo(() => {
    const out = [];
    for (let ch = 0; ch < channelCount; ch++) {
      const cfg = channelCfg[ch];
      const lead = Math.min(range.start, Math.max(0, (cfg?.avg || 1) - 1));
      const raw = lead ? sourcePoints.slice(range.start - lead, range.start).concat(slice) : slice;
      out.push(movingAverage(raw.map((p) => applyChannelScale(p.values[ch], cfg)), cfg?.avg).slice(lead));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slice, channelCount, channelCfg]);

  const channels = series.map((values, ch) => ({
    ch,
    label: labelOf(ch),
    defaultLabel: defaultLabel(ch),
    cfg: channelCfg[ch] || {},
    color: colorIndex(ch, channelCfg[ch]),
    shown: !hidden[ch],
    m: measure(values, sampleRate)
  }));
  const shown = channels.filter((c) => c.shown);

  // ---- what goes on the screen ----
  const axis = verticalAxis(shown.filter((c) => !c.cfg.vdiv).map((c) => series[c.ch]), { auto: autoScale, min: customMinY, max: customMaxY });
  const divOf = (c, v) => (c.cfg.vdiv ? v / c.cfg.vdiv : (v - axis.center) / axis.perDiv) + (c.cfg.pos || 0);
  const yOf = (c, v) => SCREEN_H / 2 - divOf(c, v) * 100;
  const xOf = (i) => (n > 1 ? (i / (n - 1)) * SCREEN_W : SCREEN_W / 2);

  const traces = [];
  const vLines = [];
  const markers = [];
  const yLabels = [];
  const xLabels = [];
  let viewNote = '';

  if (n && view === 'time') {
    for (const c of shown) {
      const pts = decimateMinMax(series[c.ch], SCREEN_W).map((p) => ({ x: xOf(p.i), y: yOf(c, p.v) }));
      if (pts.length) traces.push({ key: c.ch, color: c.color, d: pts.length === 1 ? `M${pts[0].x - 3} ${pts[0].y}h6` : pathOf(pts) });
      if (c.cfg.vdiv) markers.push({ key: `g${c.ch}`, y: 0.5 - (c.cfg.pos || 0) / 8, text: `${c.ch}▸`, className: TRACE_COLORS[c.color].text });
    }
    if (shown.some((c) => !c.cfg.vdiv)) {
      for (const d of [3, 1, -1, -3]) yLabels.push({ at: 0.5 - d / 8, text: fmtNum(Number((axis.center + d * axis.perDiv).toPrecision(10))) });
    }
    const tLast = slice[n - 1].t;
    for (let c = 0; c <= 4; c++) {
      const i = Math.round(((n - 1) * c) / 4);
      const dt = sampleRate ? (i - (n - 1)) / sampleRate : (slice[i].t - tLast) / 1000;
      xLabels.push({ at: c / 4, text: c === 4 ? (captureShown ? 'end' : recording ? 'last' : 'now') : fmtSeconds(dt) });
    }
    if (captureShown) {
      const i = captureShown.triggerIndex - range.start;
      if (i >= 0 && i < n) vLines.push({ key: 'trig', x: xOf(i), label: 'T', className: 'text-rose-300', dash: '4 4' });
    }
    const source = trigCfg.enabled ? channels[trigCfg.channel] : null;
    if (source?.shown) {
      const y = yOf(source, applyChannelScale(trigCfg.level, source.cfg)) / SCREEN_H;
      if (y >= 0 && y <= 1) markers.push({ key: 'level', y, side: 'right', text: '◂ T', className: TRACE_COLORS[source.color].text });
    }
  } else if (n && view === 'fft') {
    const sp = spectrum(series[fftChannel] || [], sampleRate || 0);
    if (!sp.n) viewNote = sampleRate ? 'Need at least 8 samples for an FFT.' : 'Sample rate unknown: set Rate Hz.';
    else {
      const max = Math.max(...sp.mags, 1e-12);
      const bins = sp.mags.length;
      const nyq = sp.freqs[bins - 1];
      const pts = decimateMinMax(sp.mags, SCREEN_W).map((p) => ({ x: (p.i / Math.max(1, bins - 1)) * SCREEN_W, y: SCREEN_H - (p.v / max) * 700 }));
      traces.push({ key: fftChannel, color: channels[fftChannel]?.color ?? 0, d: pathOf(pts) });
      const pk = dominantBin(sp.mags);
      viewNote = `Peak ${sp.freqs[pk].toFixed(2)} Hz  amp ${fmtNum(sp.mags[pk])}  (N=${sp.n}, ${sp.binHz.toFixed(3)} Hz/bin)`;
      vLines.push({ key: 'peak', x: (pk / Math.max(1, bins - 1)) * SCREEN_W, label: fmtHz(sp.freqs[pk]), className: 'text-slate-400', dash: '2 4' });
      for (let c = 0; c <= 4; c++) xLabels.push({ at: c / 4, text: fmtHz(Number(((nyq * c) / 4).toFixed(nyq < 10 ? 2 : 0))) });
    }
  } else if (n && view === 'xy') {
    const xs = series[xyX] || [];
    const ys = series[xyY] || [];
    const ax = verticalAxis([xs], { divs: 10 });
    const ay = verticalAxis([ys]);
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
      pts.push({ x: SCREEN_W / 2 + ((xs[i] - ax.center) / ax.perDiv) * 100, y: SCREEN_H / 2 - ((ys[i] - ay.center) / ay.perDiv) * 100 });
    }
    if (pts.length) traces.push({ key: xyY, color: channels[xyY]?.color ?? 0, d: pathOf(pts) });
    viewNote = `X: ${labelOf(xyX)} ${fmtNum(ax.perDiv)}/div   Y: ${labelOf(xyY)} ${fmtNum(ay.perDiv)}/div`;
  }

  // Cursors (time view only)
  const cursorsActive = cursorsOn && view === 'time' && n > 1;
  const ia = Math.round(cursors.a * (n - 1));
  const ib = Math.round(cursors.b * (n - 1));
  const dtCursor = cursorsActive && sampleRate ? (ib - ia) / sampleRate : null;
  if (cursorsActive) {
    vLines.push({ key: 'A', x: xOf(ia), label: 'A', className: 'text-slate-100' });
    vLines.push({ key: 'B', x: xOf(ib), label: 'B', className: 'text-slate-300', dash: '6 4' });
  }

  // ---- pointer: cursors, pan, hover ----
  const fraction = (e) => {
    const r = screenRef.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1)));
  };
  const onPointerDown = (e) => {
    if (e.button !== 0 || view !== 'time' || !n) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (cursorsOn) {
      const f = fraction(e);
      const which = Math.abs(f - cursors.a) <= Math.abs(f - cursors.b) ? 'a' : 'b';
      dragRef.current = { cursor: which };
      setCursors((c) => ({ ...c, [which]: f }));
    } else dragRef.current = { x: e.clientX, pan };
  };
  const onPointerMove = (e) => {
    const drag = dragRef.current;
    if (drag?.cursor) { const f = fraction(e); setCursors((c) => ({ ...c, [drag.cursor]: f })); return; }
    if (drag && !captureShown) {
      const w = screenRef.current.getBoundingClientRect().width || 1;
      setPan(Math.max(0, drag.pan + Math.round(((e.clientX - drag.x) / w) * geomRef.current.n)));
      return;
    }
    if (view !== 'time' || !geomRef.current.n) { setHoverIdx(null); return; }
    setHoverIdx(Math.round(fraction(e) * (geomRef.current.n - 1)));
  };
  const onPointerUp = () => { dragRef.current = null; };

  // Wheel zoom needs a non-passive listener so the page does not scroll.
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      setZoom((z) => Math.min(50, Math.max(0.1, e.deltaY < 0 ? z * 1.25 : z / 1.25)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- actions ----
  const updateChannel = (ch, patch) => setChannelCfg((prev) => ({ ...prev, [ch]: { ...prev[ch], ...patch } }));
  const toggleChannel = (ch) => setHidden((prev) => ({ ...prev, [ch]: !prev[ch] }));
  const setTrig = (patch) => setTrigCfg((prev) => ({ ...prev, ...patch }));

  const autoset = () => {
    const plan = autosetPlan(basePoints.slice(-5000), channelCount);
    setHidden({});
    setAutoScale(true);
    setChannelCfg((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { ...v, vdiv: undefined, pos: undefined }])));
    resetView();
    if (!plan) { setMessage({ text: 'Autoset: no repeating signal found; vertical scale reset.' }); return; }
    setWindowSize(plan.windowSize);
    setTrig({ channel: plan.channel, level: plan.level });
    setMessage({ text: `Autoset: ${plan.windowSize} samples, trigger on ${labelOf(plan.channel)} at ${plan.level}.` });
  };

  const stem = recording?.kind === 'sample' ? 'sample-signal' : 'serial-plot';
  const exportCsv = () => {
    if (!basePoints.length) return;
    const names = Array.from({ length: channelCount }, (_, i) => labelOf(i));
    download(new Blob([buildPlotCsv(basePoints, names)], { type: 'text/csv' }), `${stem}-${Date.now()}.csv`);
  };
  const exportPng = async () => {
    const svg = screenRef.current?.querySelector('[data-scope-graticule]');
    if (!svg) return;
    try {
      const horizontal = view === 'time' && sampleRate ? `${fmtSeconds(n / sampleRate / 10)}/div` : view.toUpperCase();
      const vertical = view === 'time' ? `, shared ${fmtNum(axis.perDiv)}/div` : '';
      const blob = await scopePng(svg, {
        title: `${recording?.kind === 'sample' ? 'SAMPLE DATA - ' : ''}${horizontal}${vertical}`,
        legend: (view === 'time' ? shown : channels.filter((c) => c.ch === (view === 'fft' ? fftChannel : xyY)))
          .map((c) => ({ key: c.ch, text: `${c.label}${c.cfg.vdiv ? ` ${fmtNum(c.cfg.vdiv)}/div` : ''}` }))
      });
      download(blob, `${stem}-${Date.now()}.png`);
    } catch (err) {
      setMessage({ text: `Could not export PNG: ${err.message}`, error: true });
    }
  };

  const openCsv = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = parsePlotCsv(await file.text());
      openRecording({ kind: 'file', name: file.name, ...data }, {});
      setMessage({ text: `Opened ${file.name}: ${data.points.length.toLocaleString()} samples.` });
    } catch (err) {
      setMessage({ text: `Could not open CSV: ${err.message}`, error: true });
    }
  };

  const saveSetup = () => {
    const text = serializePlotConfig({
      windowSize, autoScale, customMinY, customMaxY, delimiter, columnsText,
      sampleRate: sampleRateInput, view, channelCfg,
      hiddenChannels: Object.keys(hidden).filter((k) => hidden[k]).map(Number), trigger: trigCfg
    });
    download(new Blob([text], { type: 'application/json' }), 'plotter-config.json');
    setMessage({ text: 'Setup saved as plotter-config.json.' });
  };
  const loadSetup = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const c = parsePlotConfig(await file.text());
      setWindowSize(c.windowSize); setAutoScale(c.autoScale); setCustomMinY(c.customMinY); setCustomMaxY(c.customMaxY);
      setDelimiter(c.delimiter); setColumnsText(c.columnsText); setSampleRateInput(c.sampleRate); setView(c.view);
      setChannelCfg(c.channelCfg);
      setHidden(Object.fromEntries(c.hiddenChannels.map((k) => [k, true])));
      setTrigCfg(c.trigger);
      setMessage({ text: 'Setup loaded.' });
    } catch (err) {
      setMessage({ text: `Could not load setup: ${err.message}`, error: true });
    }
  };

  // ---- state ----
  const trigState = !trigCfg.enabled ? 'off' : recording ? (capture ? 'captured' : 'no edge') : trigStatus;
  let status;
  if (recording) status = { state: 'idle', label: recording.kind === 'sample' ? 'SAMPLE' : 'FILE' };
  else if (!connected) status = { state: 'offline', label: 'No port' };
  else if (isPaused) status = { state: 'idle', label: 'Stopped' };
  else if (trigState === 'capturing') status = { state: 'busy', label: "Trig'd" };
  else if (trigState === 'armed') status = { state: 'busy', label: 'Armed' };
  else if (trigState === 'captured') status = { state: 'ready', label: 'Captured' };
  else if (!engine.points.length) status = { state: 'busy', label: 'Waiting for data' };
  else status = { state: 'ready', label: 'Run' };

  const hasLive = engine.points.length > 0;
  const actions = recording ? (
    <ToolbarButton variant="primary" icon={Undo2} label={recording.kind === 'sample' ? 'Exit sample' : 'Back to live'} onClick={closeRecording} />
  ) : (
    <>
      <ToolbarButton variant={hasLive ? 'ghost' : 'primary'} icon={FlaskConical} label="Load sample" onClick={() => openRecording(sampleRecording(), SAMPLE_CHANNEL_CFG, SAMPLE_WINDOW)} />
      <ToolbarButton
        variant={hasLive ? 'primary' : 'ghost'} icon={isPaused ? Play : Pause} label={isPaused ? 'Run' : 'Stop'} onClick={togglePause}
        disabled={!hasLive && !isPaused} title={isPaused ? 'Resume (display catches up)' : 'Freeze the display (samples keep recording)'}
      />
    </>
  );

  const toolbar = (
    <Toolbar>
      <div className="flex items-center gap-1" role="group" aria-label="View mode">
        {['time', 'fft', 'xy'].map((m) => <ToolbarButton key={m} label={m} active={view === m} onClick={() => setView(m)} />)}
      </div>
      <ToolbarSeparator />
      <ToolbarButton icon={Zap} label="Single" onClick={() => armTrigger({ single: true })} title="Capture one triggered sweep" />
      <ToolbarButton icon={Wand2} label="Autoset" onClick={autoset} disabled={!n} />
      <ToolbarButton icon={Crosshair} label="Cursors" active={cursorsOn} onClick={() => setCursorsOn((v) => !v)} />
      <ToolbarSeparator />
      <ToolbarButton icon={FileUp} label="Open CSV" onClick={() => csvInputRef.current?.click()} />
      <ToolbarButton icon={Download} label="CSV" title="Export CSV (raw values, per-sample timestamps)" onClick={exportCsv} disabled={!basePoints.length} />
      <ToolbarButton icon={ImageIcon} label="PNG" title="Export the plot as PNG" onClick={exportPng} disabled={!traces.length} />
      <ToolbarSeparator />
      <ToolbarButton icon={Save} title="Save setup" onClick={saveSetup} />
      <ToolbarButton icon={FolderOpen} title="Load setup" onClick={() => configInputRef.current?.click()} />
      <ToolbarButton icon={Trash2} title="Clear waveform data" onClick={clearAll} disabled={!!recording || !hasLive} />
      <ToolbarButton icon={Code} label="Sketches" title="Firmware sketches" onClick={() => setShowSketches(true)} />
      <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={openCsv} className="hidden" aria-label="Open CSV recording" />
      <input ref={configInputRef} type="file" accept="application/json,.json" onChange={loadSetup} className="hidden" aria-label="Load plot config file" />
    </Toolbar>
  );

  const footer = (
    <>
      <span className="tabular-nums">{`${basePoints.length.toLocaleString('en-US')} / ${MAX_POINTS.toLocaleString('en-US')} samples`}</span>
      <span>{sampleRate ? `${fmtHz(Number(sampleRate.toPrecision(4)))} ${sampleRateInput > 0 ? 'set' : 'measured'}` : 'Rate unknown'}</span>
      <span className="text-slate-400">Listens to the shared serial port; sends nothing.</span>
      {message && <span role={message.error ? 'alert' : 'status'} className={message.error ? 'text-rose-300' : 'text-teal-300'}>{message.text}</span>}
    </>
  );

  const header = (
    <>
      <span className="font-bold uppercase tracking-widest text-teal-300">{recording ? status.label : isPaused ? 'Stop' : 'Run'}</span>
      {view === 'time' && <span>H <b className="text-slate-100">{sampleRate && n ? fmtSeconds(n / sampleRate / 10) : '--'}</b>/div</span>}
      {view === 'time' && <span>V <b className="text-slate-100">{n ? fmtNum(axis.perDiv) : '--'}</b>/div</span>}
      <span>Trig <b className="text-slate-100">{trigCfg.enabled ? `${labelOf(trigCfg.channel)} ${trigCfg.edge} ${fmtNum(trigCfg.level)}` : 'off'}</b>{trigCfg.enabled ? ` · ${trigState}` : ''}</span>
      {zoom !== 1 || pan !== 0 ? (
        <button type="button" onClick={resetView} className="rounded border border-slate-700 px-1.5 text-slate-100">Reset view ({zoom.toFixed(2)}x)</button>
      ) : null}
      {viewNote && <span className="text-slate-100">{viewNote}</span>}
    </>
  );

  const badges = channels.length ? channels.map((c) => (
    <button key={c.ch} type="button" onClick={() => toggleChannel(c.ch)} aria-pressed={c.shown} title={c.shown ? 'Hide trace' : 'Show trace'}
      className={`flex items-center gap-1.5 ${c.shown ? TRACE_COLORS[c.color].text : 'text-slate-400 line-through'}`}>
      <span className={`h-2.5 w-2.5 rounded-sm ${c.shown ? TRACE_COLORS[c.color].bg : 'bg-slate-700'}`} />
      <b>{c.label}</b>
      <span className="tabular-nums text-slate-300">{c.cfg.vdiv ? `${fmtNum(c.cfg.vdiv)}${c.cfg.unit || ''}/div` : `${fmtNum(c.m?.last)}${c.cfg.unit ? ` ${c.cfg.unit}` : ''}`}</span>
    </button>
  )) : <span className="text-slate-400">No channels yet</span>;

  const readout = cursorsActive ? (
    <table className="tabular-nums">
      <tbody>
        <tr><td className="pr-3 text-slate-400">dt</td><td colSpan={3} className="font-bold text-slate-50">{dtCursor === null ? '--' : fmtSeconds(dtCursor)}</td></tr>
        <tr><td className="pr-3 text-slate-400">1/dt</td><td colSpan={3} className="font-bold text-slate-50">{dtCursor ? fmtHz(1 / Math.abs(dtCursor)) : '--'}</td></tr>
        <tr className="text-slate-400"><td /><td className="pr-2">A</td><td className="pr-2">B</td><td>B-A</td></tr>
        {shown.map((c) => {
          const a = series[c.ch][ia];
          const b = series[c.ch][ib];
          return (
            <tr key={c.ch}>
              <td className={`pr-3 font-bold ${TRACE_COLORS[c.color].text}`}>{c.label}</td>
              <td className="pr-2">{fmtNum(a)}</td>
              <td className="pr-2">{fmtNum(b)}</td>
              <td className="font-bold text-slate-50">{fmtNum(b - a)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  ) : null;

  const hoverPoint = !cursorsOn && view === 'time' && hoverIdx !== null ? slice[hoverIdx] : null;
  const hover = hoverPoint ? (
    <>
      <div className="text-slate-400">{new Date(hoverPoint.t).toISOString().slice(11, 23)}</div>
      {shown.map((c) => <div key={c.ch} className={TRACE_COLORS[c.color].text}>{c.label}: {fmtNum(series[c.ch][hoverIdx])}{c.cfg.unit ? ` ${c.cfg.unit}` : ''}</div>)}
    </>
  ) : null;

  const empty = n ? null : (
    <div data-empty-state className="max-w-md text-center">
      <Activity className="mx-auto mb-2 h-10 w-10 text-teal-300" aria-hidden="true" />
      <h3 className="font-display text-xl font-bold tracking-wide text-slate-100">No active numeric channels detected</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-300">
        {connected
          ? 'The port is open. Print one line of numbers per sample, for example "25.4,102.1" or "temp:25.4 volt:3.3".'
          : 'Press CONNECT in the top bar and print one line of numbers per sample, or use Load sample or Open CSV to explore without hardware.'}
      </p>
    </div>
  );

  const chOptions = channels.length
    ? channels.map((c) => <option key={c.ch} value={c.ch}>{c.label}</option>)
    : <option value={0}>CH 0</option>;

  return (
    <ProductShell
      title="Oscilloscope"
      subtitle="Serial plotter for numeric UART data"
      icon={Activity}
      accent="teal"
      surface="grid"
      brand="SCOPE-4"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      {recording?.kind === 'sample' && (
        <DemoBanner className="shrink-0 !py-1">Sample signal: an invented, static 2 s recording at 1 kHz, not from any port.</DemoBanner>
      )}
      {recording?.kind === 'file' && (
        <p className="shrink-0 rounded border border-teal-500/40 bg-teal-500/10 px-2 py-1 text-xs text-slate-100">Showing the file <b>{recording.name}</b>. Press Back to live for the serial port.</p>
      )}

      <div className="flex min-h-0 shrink-0 flex-col gap-3 @md:flex-1 @md:flex-row">
        <div className="flex min-w-0 flex-col gap-2 @md:min-h-0 @md:flex-1">
          <ScopeScreen
            ref={screenRef}
            header={header} traces={traces} vLines={vLines} markers={markers} yLabels={yLabels} xLabels={xLabels}
            badges={badges} readout={readout} hover={hover} empty={empty}
            cursorClass={cursorsOn ? 'cursor-col-resize' : 'cursor-crosshair'}
            handlers={{ onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave: () => setHoverIdx(null), onDoubleClick: resetView }}
          />
          <div className="shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80">
            <div role="tablist" aria-label="Channel tables" className="flex border-b border-slate-800">
              {[['channels', 'Channels'], ['measure', 'Measurements']].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={`border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-teal-400 text-teal-300' : 'border-transparent text-slate-300'}`}>{label}</button>
              ))}
            </div>
            <div role="tabpanel" className="h-[8.75rem] overflow-auto">
              {!channels.length ? <p className="p-3 text-xs text-slate-300">Channels appear here when numbers arrive.</p>
                : tab === 'channels' ? <ChannelStrip channels={channels} onToggle={toggleChannel} onChange={updateChannel} />
                  : <Measurements channels={channels} />}
            </div>
          </div>
        </div>

        <aside aria-label="Scope controls" className="shrink-0 rounded-lg border border-slate-800 bg-slate-900/80 @md:min-h-0 @md:w-60 @md:overflow-auto">
          <Knobs title="Horizontal" aside={sampleRate && n ? `${fmtSeconds(n / sampleRate / 10)}/div` : ''}>
            <Knob label="Window (samples)">
              <select value={windowSize} onChange={(e) => setWindowSize(Number(e.target.value))} aria-label="Window size" className={FIELD}>
                {[...new Set([...WINDOW_SIZES, windowSize])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Knob>
            <Knob label="Rate Hz">
              <input type="number" min={0} value={sampleRateInput || ''} onChange={(e) => setSampleRateInput(Number(e.target.value) || 0)}
                placeholder={measuredRate ? measuredRate.toFixed(1) : 'auto'} aria-label="Sample rate in Hz" className={FIELD} />
            </Knob>
            {view === 'fft' && (
              <Knob label="FFT channel" wide>
                <select value={fftChannel} onChange={(e) => setFftChannel(Number(e.target.value))} aria-label="FFT channel" className={FIELD}>{chOptions}</select>
              </Knob>
            )}
            {view === 'xy' && (
              <>
                <Knob label="X channel"><select value={xyX} onChange={(e) => setXyX(Number(e.target.value))} aria-label="XY X channel" className={FIELD}>{chOptions}</select></Knob>
                <Knob label="Y channel"><select value={xyY} onChange={(e) => setXyY(Number(e.target.value))} aria-label="XY Y channel" className={FIELD}>{chOptions}</select></Knob>
              </>
            )}
          </Knobs>

          <Knobs title="Trigger" aside={trigState}>
            <label className="col-span-2 flex items-center gap-2 text-xs text-slate-100">
              <input type="checkbox" checked={trigCfg.enabled} onChange={(e) => setTrig({ enabled: e.target.checked })} aria-label="Enable trigger" />
              Edge trigger
              <span className="ml-auto flex items-center gap-1.5">
                <input type="checkbox" checked={trigCfg.single} onChange={(e) => setTrig({ single: e.target.checked })} aria-label="Single shot" />
                single
              </span>
            </label>
            <Knob label="Source"><select value={trigCfg.channel} onChange={(e) => setTrig({ channel: Number(e.target.value) })} aria-label="Trigger channel" className={FIELD}>{chOptions}</select></Knob>
            <Knob label="Slope">
              <select value={trigCfg.edge} onChange={(e) => setTrig({ edge: e.target.value })} aria-label="Trigger edge" className={FIELD}>
                <option value="rising">rising</option><option value="falling">falling</option><option value="either">either</option>
              </select>
            </Knob>
            <Knob label="Level (raw)" wide><input type="number" step="any" value={trigCfg.level} onChange={(e) => setTrig({ level: Number(e.target.value) })} aria-label="Trigger level" className={FIELD} /></Knob>
            <Knob label="Pre samples"><input type="number" min={0} value={trigCfg.pre} onChange={(e) => setTrig({ pre: Math.max(0, Number(e.target.value) || 0) })} aria-label="Pre-trigger samples" className={FIELD} /></Knob>
            <Knob label="Post samples"><input type="number" min={0} value={trigCfg.post} onChange={(e) => setTrig({ post: Math.max(0, Number(e.target.value) || 0) })} aria-label="Post-trigger samples" className={FIELD} /></Knob>
            <div className="col-span-2">
              <ToolbarButton label="Arm" onClick={() => armTrigger()} active={trigState === 'armed'} disabled={!!recording} title={recording ? 'A recording is searched as soon as the trigger is on' : 'Wait for the next edge'} />
            </div>
          </Knobs>

          <Knobs title="Vertical">
            <label className="col-span-2 flex items-center gap-2 text-xs text-slate-100">
              <input type="checkbox" checked={autoScale} onChange={(e) => setAutoScale(e.target.checked)} aria-label="Auto-scale Y axis" />
              Auto-scale shared axis
            </label>
            <Knob label="Y min"><input type="number" value={customMinY} disabled={autoScale} onChange={(e) => setCustomMinY(Number(e.target.value))} aria-label="Y axis minimum" className={FIELD} /></Knob>
            <Knob label="Y max"><input type="number" value={customMaxY} disabled={autoScale} onChange={(e) => setCustomMaxY(Number(e.target.value))} aria-label="Y axis maximum" className={FIELD} /></Knob>
          </Knobs>

          {cursorsOn && (
            <Knobs title="Cursors" aside={view === 'time' ? '' : 'time view only'}>
              {['a', 'b'].map((k) => (
                <Knob key={k} label={`Cursor ${k.toUpperCase()}`} wide>
                  <input type="range" min={0} max={1000} value={Math.round(cursors[k] * 1000)} onChange={(e) => setCursors((c) => ({ ...c, [k]: Number(e.target.value) / 1000 }))} aria-label={`Cursor ${k.toUpperCase()} position`} className="w-full accent-teal-400" />
                </Knob>
              ))}
            </Knobs>
          )}

          <Knobs title="Input">
            <Knob label="Delimiter"><input value={delimiter} onChange={(e) => setDelimiter(e.target.value)} placeholder="auto" aria-label="Custom delimiter" className={FIELD} /></Knob>
            <Knob label="Columns"><input value={columnsText} onChange={(e) => setColumnsText(e.target.value)} placeholder="all (0,2,3)" aria-label="Column mapping" className={FIELD} /></Knob>
          </Knobs>
        </aside>
      </div>

      {showSketches && <SketchDialog onClose={() => setShowSketches(false)} />}
    </ProductShell>
  );
}
