import React, { useMemo, useRef, useState } from 'react';
import {
  Activity, Download, FileSpreadsheet, FlaskConical, Maximize, RadioTower, Upload, ZoomIn, ZoomOut
} from 'lucide-react';
import { ProductShell, Panel, Readout, DataTable, EmptyState, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  analyzeIqBuffer, analyzeBurst, exportableAnalysis, formatFromFilename, parseRtl433Filename, splitBursts,
  readingOf, readingsCsv, SENSOR_DECODERS, ISM_FORMATS, ISM_MAX_BYTES, ISM_DEVICES,
} from '../../utils/ismDecoder.js';
import { buildIsmSample, ISM_SAMPLE_NAME } from '../../data/samples/ism-decoderSample.js';
import { Overview, Waveform, WidthHistogram, clampView, zoomView, fmtMs, fmtUs, fmtDb } from './IsmDecoderViews';

/**
 * 433 / 868 / 915 MHz ISM analysis bench for offline IQ recordings.
 * Loads a file, shows the amplitude (and FM discriminator) with bursts and pulses,
 * runs the pulse analyzer and the device decoders, and exports the results.
 * It only reads files: nothing here talks to a radio.
 */

const RATE_PRESETS = [250000, 2048000];
const BURST_CAP = 500;
const FIELD = 'min-h-[28px] rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100';
const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-300';
const DEFAULTS = { format: 'cu8', rate: '250000', mode: 'ook', sens: 0.5, minPulse: '30' };
const MOD_SHORT = { pwm: 'PWM', ppm: 'PPM', manchester: 'Manchester', 'fsk-pcm': 'FSK PCM', unknown: 'unknown' };

const fmtRate = (r) => (r >= 1e6 ? `${(r / 1e6).toFixed(3)} MS/s` : `${(r / 1e3).toFixed(1)} kS/s`);
const settingsKey = (s) => [s.format, Number(s.rate), s.mode, s.sens, Math.max(1, Number(s.minPulse) || 1)].join('|');
const bytesOfBits = (bin) => bin.match(/.{1,8}/g)?.join(' ') || '';

function runAnalysis(buffer, s) {
  return {
    ...analyzeIqBuffer(buffer, {
      format: s.format, sampleRate: Number(s.rate), mode: s.mode, sens: s.sens,
      minPulseUs: Math.max(1, Number(s.minPulse) || 1),
    }),
    key: settingsKey(s),
  };
}

const exampleState = () => {
  const buffer = buildIsmSample();
  const meta = parseRtl433Filename(ISM_SAMPLE_NAME);
  return {
    file: { name: ISM_SAMPLE_NAME, size: buffer.byteLength, buffer, freqHz: meta.centerFreqHz, sample: true },
    result: runAnalysis(buffer, DEFAULTS),
  };
};

function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Info({ label, value, warn }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className={`truncate text-xs ${warn ? 'text-amber-300' : 'text-slate-100'}`} title={String(value)}>{value}</dd>
    </div>
  );
}

/** initialSample exists for tests and deep links. */
export default function IsmDecoderWorkbench({ onLogMessage, initialSample = false }) {
  const [initial] = useState(() => (initialSample ? exampleState() : null));
  const [file, setFile] = useState(initial?.file || null);
  const [settings, setSettings] = useState(DEFAULTS);
  const [result, setResult] = useState(initial?.result || null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [burstNo, setBurstNo] = useState(1);
  const [decodeKey, setDecodeKey] = useState(null);
  const [view, setView] = useState(() => (initial ? { start: 0, span: initial.result.samples } : { start: 0, span: 1 }));
  const [cursors, setCursors] = useState(null);
  const [tab, setTab] = useState('timing');
  const [scope, setScope] = useState('burst');
  const picker = useRef(null);
  const job = useRef(0); // a newer load or run makes older pending ones void

  const set = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const stale = Boolean(result && result.key !== settingsKey(settings));
  const sample = Boolean(file?.sample);

  const show = (r) => {
    setResult(r);
    setView({ start: 0, span: r.samples });
    setCursors(null);
    setBurstNo(1);
    setDecodeKey(null);
  };

  const analyze = (target, cfg) => {
    if (!target?.buffer) return;
    if (!(Number(cfg.rate) > 0)) { setError('Enter a sample rate in samples per second, for example 250000.'); return; }
    const id = ++job.current;
    setBusy(true);
    setError('');
    // Let the "decoding" state paint before the synchronous analysis runs.
    setTimeout(() => {
      if (id !== job.current) return;
      try {
        const r = runAnalysis(target.buffer, cfg);
        show(r);
        onLogMessage?.(`ISM decoder: ${r.pulseCount} pulses, ${r.decodes.length} decoded message(s)${target.sample ? ' (example recording)' : ''}`, 'info');
      } catch (err) {
        setResult(null);
        setError(err.message);
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const clear = () => {
    job.current += 1;
    setBusy(false);
    setResult(null);
    setError('');
    setNotice('');
  };

  const loadExample = () => {
    clear();
    const ex = exampleState();
    setSettings(DEFAULTS);
    setFile(ex.file);
    show(ex.result);
  };

  const onPickFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = ''; // so choosing the same file again loads it again
    if (!f) return;
    clear();
    const id = job.current;
    const parsed = parseRtl433Filename(f.name);
    const format = parsed.format || formatFromFilename(f.name);
    set({ format: format || 'cu8', ...(parsed.sampleRate ? { rate: String(parsed.sampleRate) } : {}) });
    const missing = [
      !parsed.sampleRate && 'The file name gives no sample rate: check the rate before you analyze.',
      !format && 'Unknown extension: the format was set to .cu8, change it if that is wrong.',
    ].filter(Boolean);
    setNotice(missing.join(' '));
    const meta = { name: f.name, size: f.size, freqHz: parsed.centerFreqHz, sample: false };
    if (f.size > ISM_MAX_BYTES) {
      setFile({ ...meta, buffer: null });
      setError(`File is ${(f.size / 1048576).toFixed(1)} MiB; the limit is ${ISM_MAX_BYTES / 1048576} MiB. Trim the capture or use a shorter recording.`);
      return;
    }
    try {
      const buffer = await f.arrayBuffer();
      if (id !== job.current) return;
      setFile({ ...meta, buffer });
      onLogMessage?.(`ISM decoder: loaded ${f.name}`, 'info');
    } catch (err) {
      setError(`Could not read the file: ${err.message}`);
    }
  };

  const bursts = useMemo(() => {
    if (!result) return [];
    return splitBursts(result.segments).slice(0, BURST_CAP).map((b) => {
      const names = result.decodes.filter((d) => d.times.some((t) => t >= b.startUs && t <= b.endUs)).map((d) => d.deviceName);
      return { ...b, ...analyzeBurst(b, result.mode), decoded: [...new Set(names)] };
    });
  }, [result]);
  const burst = bursts.find((b) => b.n === burstNo) || null;
  const decodes = result ? result.decodes.map((d, i) => ({ ...d, key: `${d.deviceId}-${i}`, ...readingOf(d) })) : [];
  const decode = decodes.find((d) => d.key === decodeKey) || decodes[0] || null;
  const readings = decodes.filter((d) => SENSOR_DECODERS.includes(d.deviceId));

  const total = result?.samples || 1;
  const samplesOf = (us) => (us * result.sampleRate) / 1e6;
  const selectBurst = (n) => {
    const b = bursts.find((x) => x.n === n);
    if (!b) return;
    setBurstNo(n);
    setScope('burst');
    setCursors(null);
    const len = samplesOf(b.endUs - b.startUs);
    setView(clampView({ start: samplesOf(b.startUs) - len * 0.05, span: len * 1.1 }, total));
  };
  const selectDecode = (row) => {
    setDecodeKey(row.key);
    const b = bursts.find((x) => row.startUs >= x.startUs && row.startUs <= x.endUs);
    if (b) selectBurst(b.n);
  };

  const timing = scope === 'file' || !burst ? result?.analysis : burst.analysis;
  const rows = scope === 'file' || !burst ? result?.analyzerRows || [] : burst.rows;
  const segs = result ? (scope === 'file' || !burst ? result.segments : burst.segs.slice(0, -1)) : [];
  const marks = scope === 'burst' && burst ? burst.segs.map((s) => s.markUs) : segs.map((s) => s.markUs);
  const gaps = segs.map((s) => s.gapUs).filter((g) => g > 0 && g < 20000);
  const axis = (values) => {
    const top = values.reduce((m, v) => Math.max(m, v), 0);
    return Math.max(100, Math.ceil((top * 1.15) / 100) * 100);
  };

  const status = sample && !busy && !error
    ? { state: 'idle', label: 'SAMPLE' }
    : busy ? { state: 'busy', label: 'Decoding' }
      : error ? { state: 'error', label: 'Error' }
        : stale ? { state: 'idle', label: 'Settings changed' }
          : result ? { state: 'ready', label: 'Analyzed' }
            : file ? { state: 'idle', label: 'Loaded' }
              : { state: 'offline', label: 'No recording' };

  const needsRun = Boolean(file?.buffer) && (!result || stale);
  const base = (file?.name || 'ism').replace(/\.[^.]+$/, '');
  const cur = cursors && result ? {
    dtUs: (Math.abs(cursors.b - cursors.a) / result.sampleRate) * 1e6,
    levels: [cursors.a, cursors.b].map((s) => {
      const v = result.amp[Math.min(result.samples - 1, Math.max(0, s))];
      return v > 0 ? 20 * Math.log10(v) : null;
    }),
  } : null;

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={Upload} label="Load IQ recording" onClick={() => picker.current?.click()} />
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
      <ToolbarButton icon={Activity} label={busy ? 'Decoding...' : 'Analyze'} variant={needsRun ? 'primary' : 'ghost'} disabled={!file?.buffer || busy} onClick={() => analyze(file, settings)} />
      <ToolbarSeparator />
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Format</span>
        <select className={FIELD} value={settings.format} onChange={(e) => set({ format: e.target.value })} aria-label="Sample format">
          {Object.entries(ISM_FORMATS).map(([k, v]) => <option key={k} value={k} title={v.label}>.{k}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Rate</span>
        <input className={`${FIELD} w-24`} value={settings.rate} onChange={(e) => set({ rate: e.target.value })} inputMode="numeric" aria-label="Sample rate in samples per second" />
      </label>
      {RATE_PRESETS.map((r) => (
        <ToolbarButton key={r} label={fmtRate(r)} active={Number(settings.rate) === r} onClick={() => set({ rate: String(r) })} />
      ))}
      <ToolbarSeparator />
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Demod</span>
        <select className={FIELD} value={settings.mode} onChange={(e) => set({ mode: e.target.value })} aria-label="Demodulation">
          <option value="ook">AM / OOK</option>
          <option value="fsk">FSK</option>
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Threshold</span>
        <input type="range" min={0.1} max={0.9} step={0.05} value={settings.sens} onChange={(e) => set({ sens: Number(e.target.value) })} className="w-24" aria-label="Threshold position" />
        <span className="w-8 text-xs text-slate-100">{settings.sens.toFixed(2)}</span>
      </label>
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Min pulse</span>
        <input className={`${FIELD} w-16`} type="number" min={1} value={settings.minPulse} onChange={(e) => set({ minPulse: e.target.value })} aria-label="Minimum pulse in microseconds" />
        <span className="text-xs text-slate-300">us</span>
      </label>
    </Toolbar>
  );

  return (
    <ProductShell
      title="ISM Signal Decoder"
      subtitle="Offline 433 / 868 / 915 MHz recording analysis bench"
      icon={RadioTower}
      accent="amber"
      surface="scanline"
      brand="ISM-DEC"
      status={status}
      toolbar={toolbar}
      actions={result && (
        <>
          <ToolbarButton icon={FileSpreadsheet} label="Readings CSV" disabled={!readings.length || stale} onClick={() => download(readingsCsv(result.decodes), `${base}-readings.csv`, 'text/csv')} />
          <ToolbarButton
            icon={Download}
            label="Export JSON"
            variant={needsRun ? 'ghost' : 'primary'}
            onClick={() => download(JSON.stringify(exportableAnalysis(result), null, 2), `${base}-analysis.json`, 'application/json')}
          />
        </>
      )}
      footer={result && (
        <>
          <span>Window {fmtMs((view.start / result.sampleRate) * 1e6)} to {fmtMs(((view.start + view.span) / result.sampleRate) * 1e6)} of {fmtMs(result.durationS * 1e6)}</span>
          <span>{result.pulseCount} pulses</span>
          <span>{result.decodes.length} decoded message(s)</span>
          {result.truncated && <span className="text-amber-300">Pulse list capped: only the first {result.pulseCount} are analyzed</span>}
        </>
      )}
    >
      <input ref={picker} type="file" accept=".cu8,.cs8,.cs16,.complex16u,.cf32" onChange={onPickFile} className="hidden" aria-label="IQ recording file" />

      {sample && (
        <DemoBanner className="shrink-0">
          Example recording: a synthesized IQ file with made-up weather sensors. It was not received by a radio.
        </DemoBanner>
      )}
      {error && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
      {notice && !error && <div className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{notice}</div>}
      {stale && <div className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">The settings changed after this analysis. Click Analyze to update the results.</div>}

      {file && (
        <dl data-testid="ism-info" className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-1.5 rounded-md border border-slate-800 bg-slate-950 px-3 py-2 @md:grid-cols-6">
          <div className="col-span-2"><Info label="File" value={file.name} /></div>
          <Info label="Size" value={`${(file.size / 1024).toFixed(0)} KiB`} />
          <Info label="Centre (from name)" value={file.freqHz ? `${(file.freqHz / 1e6).toFixed(3)} MHz` : 'unknown'} />
          <Info label="Sample rate" value={result ? fmtRate(result.sampleRate) : Number(settings.rate) > 0 ? fmtRate(Number(settings.rate)) : 'enter a rate'} />
          <Info label="Format" value={`.${result?.format || settings.format}`} />
          {result && (
            <>
              <Info label="Duration" value={fmtMs(result.durationS * 1e6)} />
              <Info label="Samples" value={result.samples.toLocaleString('en-US')} />
              <Info label="Peak" value={fmtDb(result.levels.peakDb)} />
              <Info label="Noise floor" value={fmtDb(result.levels.noiseDb)} />
              <Info label="SNR" value={result.levels.snrDb === null ? '--' : `${result.levels.snrDb.toFixed(1)} dB`} />
              <Info label="Clipped" value={`${(result.clipped * 100).toFixed(result.clipped >= 0.001 ? 1 : 0)} %`} warn={result.clipped >= 0.01} />
            </>
          )}
        </dl>
      )}

      {!result && (
        <EmptyState
          icon={RadioTower}
          title={file ? 'Recording loaded' : 'No recording'}
          body={file
            ? 'Check the format and sample rate above, then analyze.'
            : 'Load an IQ recording to analyze (.cu8, .cs8, .cs16, .complex16u or .cf32, up to 64 MiB). A name like g001_433.92M_250k.cu8 fills in the frequency and rate. The file is read on this page and is not uploaded.'}
          action={file
            ? <ToolbarButton icon={Activity} label="Analyze now" disabled={!file.buffer || busy} onClick={() => analyze(file, settings)} />
            : (
              <>
                <ToolbarButton icon={Upload} label="Open a recording" variant="primary" onClick={() => picker.current?.click()} />
                <ToolbarButton icon={FlaskConical} label="Try the example" onClick={loadExample} />
              </>
            )}
        />
      )}

      {result && (
        <>
          <Panel
            title="Waveform"
            icon={Activity}
            className="shrink-0"
            actions={(
              <>
                <ToolbarButton icon={ZoomIn} title="Zoom in" onClick={() => setView((v) => zoomView(v, 0.5, total))} />
                <ToolbarButton icon={ZoomOut} title="Zoom out" onClick={() => setView((v) => zoomView(v, 2, total))} />
                <ToolbarButton icon={Maximize} label="Fit" onClick={() => setView({ start: 0, span: total })} />
              </>
            )}
          >
            <div className="flex flex-col gap-1.5">
              <Overview result={result} bursts={bursts} selected={burst?.n} view={view} onPan={(s) => setView(clampView({ ...view, start: s - view.span / 2 }, total))} />
              <Waveform result={result} bursts={bursts} selected={burst?.n} view={view} onView={setView} cursors={cursors} onCursors={setCursors} onSelectBurst={selectBurst} />
              <div data-testid="ism-cursors" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                {cur ? (
                  <>
                    <span>A to B <b className="text-sm text-amber-300">{fmtUs(cur.dtUs)}</b></span>
                    <span>as a rate <b className="text-slate-100">{cur.dtUs > 0 ? `${Math.round(1e6 / cur.dtUs).toLocaleString('en-US')} Hz` : '--'}</b></span>
                    <span>level at A <b className="text-slate-100">{fmtDb(cur.levels[0])}</b></span>
                    <span>level at B <b className="text-slate-100">{fmtDb(cur.levels[1])}</b></span>
                    <button type="button" className="text-amber-300 underline" onClick={() => setCursors(null)}>clear cursors</button>
                  </>
                ) : <span>Drag across the waveform to measure between two cursors. The wheel zooms. Numbered flags are bursts; green ticks are detected pulses.</span>}
              </div>
            </div>
          </Panel>

          {/* The body scrolls, so the split pane keeps its content height instead of being squeezed. */}
          <div className="shrink-0">
            <SplitPane
              initial={0.48}
              min={300}
              left={(
                <Panel title={`Bursts (${bursts.length})`} padded={false} className="shrink-0">
                  <DataTable
                    dense
                    maxHeight={300}
                    rows={bursts}
                    rowKey="n"
                    selectedKey={burst?.n}
                    onRowClick={(b) => selectBurst(b.n)}
                    empty="No pulses above the noise. Lower the threshold or check the format and rate."
                    columns={[
                      { key: 'n', label: '#', width: '2.5rem' },
                      { key: 'startUs', label: 'Start', align: 'right', render: (b) => <span className="whitespace-nowrap">{fmtMs(b.startUs)}</span> },
                      { key: 'len', label: 'Length', align: 'right', render: (b) => <span className="whitespace-nowrap">{fmtMs(b.endUs - b.startUs)}</span> },
                      { key: 'pulses', label: 'Pulses', align: 'right' },
                      { key: 'mod', label: 'Coding', render: (b) => MOD_SHORT[b.analysis.guess.modulation] },
                      { key: 'decoded', label: 'Decoded as', render: (b) => (b.decoded.length ? <span className="text-emerald-300">{b.decoded.join(', ')}</span> : <span className="text-slate-400">no match</span>) },
                    ]}
                  />
                </Panel>
              )}
              right={(
                <Panel
                  title={scope === 'file' || !burst ? 'Whole recording' : `Burst ${burst.n}`}
                  className="shrink-0"
                  actions={(
                    <>
                      <ToolbarButton label="Timing" active={tab === 'timing'} onClick={() => setTab('timing')} />
                      <ToolbarButton label="Bits" active={tab === 'bits'} onClick={() => setTab('bits')} />
                      <ToolbarSeparator />
                      <ToolbarButton label="Burst" active={scope === 'burst'} onClick={() => setScope('burst')} />
                      <ToolbarButton label="All" active={scope === 'file'} onClick={() => setScope('file')} />
                    </>
                  )}
                >
                  {tab === 'timing' && timing && (
                    <div className="flex flex-col gap-2">
                      <div className="text-xs text-slate-300">Detected coding: <b className="text-sm text-amber-300">{timing.guess.label}</b></div>
                      <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
                        <Readout size="sm" label="Short" value={timing.guess.shortUs ? Math.round(timing.guess.shortUs) : null} unit="us" />
                        <Readout size="sm" label="Long" value={timing.guess.longUs ? Math.round(timing.guess.longUs) : null} unit="us" />
                        <Readout size="sm" label="Threshold" value={timing.guess.thresholdUs} unit="us" />
                        <Readout size="sm" label="Half-bit" value={timing.guess.halfBitUs ? Math.round(timing.guess.halfBitUs) : null} unit="us" />
                        <Readout size="sm" label="Reset gap" value={timing.guess.resetUs} unit="us" />
                        <Readout size="sm" label="Pulses" value={marks.length} />
                      </div>
                      <WidthHistogram title="Pulse widths" values={marks} max={axis(marks)} threshold={timing.guess.modulation === 'pwm' ? timing.guess.thresholdUs : null} />
                      <WidthHistogram title="Gap widths" values={gaps} max={axis(gaps)} tone="text-sky-300" threshold={timing.guess.modulation === 'ppm' ? timing.guess.thresholdUs : null} />
                      <div className="overflow-x-auto text-xs text-slate-100">
                        {[['Pulse', timing.clusters.marks], ['Gap', timing.clusters.gaps], ['Period', timing.clusters.periods]].map(([name, list]) => (
                          <div key={name} className="flex gap-2 border-t border-slate-800 py-0.5">
                            <span className="w-14 shrink-0 text-slate-300">{name}</span>
                            <span>{list.length ? list.slice(0, 8).map((c) => `${Math.round(c.mean)} us x${c.count}`).join(' · ') : 'none'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {tab === 'bits' && (
                    <DataTable
                      dense
                      maxHeight={330}
                      rows={rows}
                      rowKey={(r, i) => i}
                      empty="No bit rows: the coding could not be guessed. Read the pulse and gap widths on the Timing tab."
                      columns={[
                        { key: 'startUs', label: 'At', align: 'right', render: (r) => <span className="whitespace-nowrap">{fmtMs(r.startUs)}</span> },
                        { key: 'bits', label: 'Bits', align: 'right' },
                        { key: 'hex', label: 'Hex', render: (r) => <span className="break-all text-amber-300">{r.hex}</span> },
                        { key: 'bin', label: 'Demodulated bits', render: (r) => <span className="break-words">{bytesOfBits(r.bin)}</span> },
                      ]}
                    />
                  )}
                </Panel>
              )}
            />
          </div>

          <Panel title="Decoded messages" padded={false} className="shrink-0">
            {decodes.length === 0 ? (
              <div className="px-3 py-4 text-xs text-slate-300">
                No frame passed a decoder&apos;s checks. The decoders cover: {ISM_DEVICES.map((d) => d.name).join(', ')}. Try the threshold slider or check the sample rate and format.
              </div>
            ) : (
              <>
                <DataTable
                  dense
                  rows={decodes}
                  rowKey="key"
                  selectedKey={decode.key}
                  onRowClick={selectDecode}
                  columns={[
                    { key: 'startUs', label: 'Time', align: 'right', render: (d) => fmtMs(d.startUs) },
                    { key: 'deviceName', label: 'Protocol' },
                    { key: 'id', label: 'ID', align: 'right', render: (d) => d.id ?? (d.deviceId === 'ev1527' ? d.fields[0].v : '--') },
                    { key: 'channel', label: 'Ch', align: 'right', render: (d) => d.channel ?? '--' },
                    { key: 'battery', label: 'Battery', render: (d) => d.battery ?? '--' },
                    { key: 'tempC', label: 'Temp C', align: 'right', render: (d) => (d.tempC === null ? '--' : d.tempC.toFixed(1)) },
                    { key: 'humidity', label: 'Hum %', align: 'right', render: (d) => d.humidity ?? '--' },
                    { key: 'repeats', label: 'Repeats', align: 'right' },
                    { key: 'ok', label: 'Checks', render: (d) => <span className={d.ok ? 'text-emerald-300' : 'text-amber-300'}>{d.ok ? 'pass' : 'failed'}</span> },
                  ]}
                />
                <div data-testid="ism-detail" className="grid gap-x-6 gap-y-2 border-t border-slate-700 bg-slate-950 px-3 py-2 text-xs @md:grid-cols-2">
                  <dl>
                    <div className="mb-1 font-bold text-slate-100">{decode.deviceName}</div>
                    {decode.fields.map((f) => (
                      <div key={f.k} className="flex justify-between gap-3 border-b border-slate-800 py-0.5">
                        <dt className="text-slate-300">{f.k}</dt>
                        <dd className="break-all text-right text-slate-100">{String(f.v)}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="min-w-0">
                    <div className="mb-1 font-bold text-slate-100">Checksum: {decode.checksum}</div>
                    {decode.checks.map((c) => (
                      <div key={c.name} className={c.pass ? 'text-emerald-300' : 'text-amber-300'}>{c.pass ? 'PASS' : 'FAIL'} {c.name}: {c.detail}</div>
                    ))}
                    <div className="mt-1 break-all text-slate-300">Row {decode.rowBits} bits, alignment {decode.alignment}: <span className="text-slate-100">{decode.rowHex}</span></div>
                    <div className="text-slate-300">Seen at {(decode.times || []).map((t) => fmtMs(t)).join(', ')}</div>
                  </div>
                </div>
              </>
            )}
          </Panel>
        </>
      )}

      <details className="shrink-0 rounded-md border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
        <summary className="cursor-pointer font-bold uppercase tracking-wide text-slate-200">Scope and limits</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>Reads recording files only. It does not control a radio.</li>
          <li>Decoders: {ISM_DEVICES.length} layouts. Acurite 592TXR/Tower, Ambient F007TH, Fine Offset WH2, Nexus/Rubicson temperature, Prologue, and a generic EV1527/PT2262 24-bit remote.</li>
          <li>Not implemented: LaCrosse TX141x, Oregon Scientific v2.1, Rubicson/EMOS CRC variants, tyre-pressure sensors and FSK frame decoders. FSK mode shows the discriminator and bit runs only.</li>
          <li>Nexus, Prologue and EV1527 have no checksum in the protocol; their results are structural or unverified.</li>
          <li>Decoders were tested on synthesized frames built from the same layouts, not on captures from real sensors.</li>
          <li>The pulse analyzer is an estimate. Check the histogram and the rows before trusting a guessed coding.</li>
        </ul>
      </details>
    </ProductShell>
  );
}
