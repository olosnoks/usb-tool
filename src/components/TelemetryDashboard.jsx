import React, { useState, useEffect, useRef } from 'react';
import {
  Activity, BellRing, Download, FileText, FlaskConical, Gauge, Pause, Play, RotateCcw, Save, Upload, Volume2, VolumeX, X
} from 'lucide-react';
import { useSerial } from '../context/SerialContext';
import { DataTable, EmptyState, ProductShell, Toolbar, ToolbarButton, ToolbarSeparator } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import { createLineAssembler } from '../utils/rxLineAssembler';
import { alertSynth } from '../utils/audioAlert';
import { SAMPLE_CONFIG, buildSampleLines } from '../data/samples/telemetrySample';
import {
  HISTORY_OPTIONS, LAYOUTS, buildTelemetryCsv, channelKeysOf, cleanChannelKey, emptyStore, formatValue,
  gaugeTypeOf, ingestLines, levelOf, parseLayout, resetChannelStats, serializeLayout, trimHistory
} from '../utils/telemetryModel';
import { BarGauge, DialGauge, Horizon, LABEL, MappingEditor, NumberTile, Sparkline } from './TelemetryViews';

const STORAGE_KEY = 'telemetry.layout.v1';
const STALE_MS = 3000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const TABS = [['channels', 'Channels'], ['alarms', 'Alarm log'], ['lines', 'Serial lines']];

function loadSaved() {
  try {
    const parsed = parseLayout(globalThis.localStorage.getItem(STORAGE_KEY));
    if (parsed.ok) return parsed;
  } catch { /* no storage, or nothing saved */ }
  return { config: {}, layout: 'cluster', historyLen: 20 };
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** The sample stream folded through the same ingest path as serial data. */
function sampleStore(historyLen) {
  const lines = buildSampleLines().map((text) => ({ text }));
  return ingestLines(emptyStore(), lines, { config: SAMPLE_CONFIG, historyLen });
}

const when = (row) => (Number.isFinite(row.t) ? new Date(row.t).toTimeString().slice(0, 8) : `line ${row.n}`);

/** initialSample / initialTab exist for tests and deep links. */
export default function TelemetryDashboard({ initialSample = false, initialTab = 'channels' }) {
  const { subscribeRx, isConnected, activeBoardId } = useSerial();

  const [saved] = useState(loadSaved);
  const [userConfig, setUserConfig] = useState(saved.config);
  const [sampleConfig, setSampleConfig] = useState(SAMPLE_CONFIG);
  const [layout, setLayout] = useState(saved.layout);
  const [historyLen, setHistoryLen] = useState(saved.historyLen);
  const [source, setSource] = useState(initialSample ? 'sample' : 'live'); // live | sample | file
  const [store, setStore] = useState(() => (initialSample ? sampleStore(saved.historyLen) : emptyStore()));
  const [fileName, setFileName] = useState('');
  const [held, setHeld] = useState(null); // frozen copy of the channels while on hold
  const [selected, setSelected] = useState('');
  const [newKey, setNewKey] = useState('');
  const [tab, setTab] = useState(initialTab);
  const [tone, setTone] = useState(false);
  const [error, setError] = useState('');
  const [lastRxAt, setLastRxAt] = useState(0);
  const [now, setNow] = useState(0);

  const config = source === 'sample' ? sampleConfig : userConfig;

  // The RX listener is subscribed once, so it reads current settings through a ref.
  const live = useRef({});
  live.current = { config, historyLen, source, activeBoardId, tone };
  const rx = useRef(null);
  if (!rx.current) rx.current = { decoder: new TextDecoder(), assembler: createLineAssembler() };
  const lastAlarm = useRef(null);
  const resetRx = () => { rx.current.decoder = new TextDecoder(); rx.current.assembler.reset(); };

  // Every received chunk: bytes -> text -> whole lines -> samples.
  useEffect(() => {
    if (!subscribeRx) return undefined;
    return subscribeRx((bytes, boardId) => {
      const { source: src, activeBoardId: active, config: cfg, historyLen: len } = live.current;
      if (src !== 'live' || (active && boardId && boardId !== active)) return;
      const t = Date.now();
      const lines = rx.current.assembler.push(rx.current.decoder.decode(bytes, { stream: true })).map((text) => ({ text, t }));
      if (!lines.length) return;
      setStore((s) => ingestLines(s, lines, { config: cfg, historyLen: len }));
      setLastRxAt(t);
    });
  }, [subscribeRx]);

  // A closed port must not leave half a line to be glued to the next session's first one.
  useEffect(() => {
    if (!isConnected) resetRx();
  }, [isConnected]);

  // Another board's readings are not this board's: start again when the board changes.
  const boardRef = useRef(activeBoardId);
  useEffect(() => {
    if (boardRef.current === activeBoardId) return;
    boardRef.current = activeBoardId;
    resetRx();
    if (live.current.source === 'live') { setStore(emptyStore()); setHeld(null); }
  }, [activeBoardId]);

  const receiving = source === 'live' && !!isConnected && lastRxAt > 0;
  useEffect(() => {
    if (!receiving) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [receiving]);

  // Optional tone when a channel newly enters alarm on live data.
  useEffect(() => {
    const last = [...store.events].reverse().find((e) => e.level === 'alarm');
    if (!last || last.id === lastAlarm.current) return;
    lastAlarm.current = last.id;
    if (live.current.tone && live.current.source === 'live') alertSynth.playWarningChirp();
  }, [store.events]);

  useEffect(() => {
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, serializeLayout({ config: userConfig, layout, historyLen }));
    } catch { /* storage unavailable: the layout lasts for this session */ }
  }, [userConfig, layout, historyLen]);

  const channels = held || store.channels;
  const keys = channelKeysOf(store.channels, config);
  const dataKeys = Object.keys(store.channels);
  const hasData = dataKeys.length > 0;
  const current = keys.includes(selected) ? selected : keys[0] || '';
  const stale = source === 'live' && hasData && (!isConnected || now - lastRxAt > STALE_MS);
  const levels = keys.map((k) => (channels[k] ? levelOf(channels[k].value, config[k]) : 'ok'));
  const alarms = levels.filter((l) => l === 'alarm').length;
  const warns = levels.filter((l) => l === 'warn').length;

  let status;
  if (source === 'sample') status = { state: 'idle', label: 'SAMPLE' };
  else if (source === 'file') status = { state: 'idle', label: 'LOG FILE' };
  else if (!isConnected) status = { state: 'offline', label: hasData ? 'PORT CLOSED' : 'NO PORT' };
  else if (held) status = { state: 'busy', label: 'ON HOLD' };
  else if (!hasData) status = { state: 'idle', label: 'WAITING' };
  else status = stale ? { state: 'busy', label: 'STALE' } : { state: 'ready', label: 'LIVE' };

  const startOver = (next, nextStore = emptyStore()) => {
    resetRx();
    lastAlarm.current = null;
    setSource(next);
    setStore(nextStore);
    setHeld(null);
    setSelected('');
    setError('');
    setLastRxAt(0);
  };
  const loadSample = () => {
    setSampleConfig(SAMPLE_CONFIG);
    startOver('sample', sampleStore(historyLen));
  };

  const openLog = async (file) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`); return; }
    const assembler = createLineAssembler();
    const lines = [...assembler.push(await file.text()), ...assembler.flush()].map((text) => ({ text }));
    const next = ingestLines(emptyStore(), lines, { config: userConfig, historyLen });
    if (!Object.keys(next.channels).length) {
      setError(`No numbers found in ${file.name} (${lines.length} lines). Expected key=value, JSON or comma-separated rows.`);
      return;
    }
    startOver('file', next);
    setFileName(file.name);
  };

  const openLayout = async (file) => {
    if (!file) return;
    const parsed = parseLayout(await file.text());
    if (!parsed.ok) { setError(`${file.name}: ${parsed.error}`); return; }
    setError('');
    if (source === 'sample') setSampleConfig(parsed.config);
    else setUserConfig(parsed.config);
    setLayout(parsed.layout);
    changeHistory(parsed.historyLen);
  };

  const setConfig = source === 'sample' ? setSampleConfig : setUserConfig;
  const changeConfig = (patch) => setConfig((prev) => ({ ...prev, [current]: { ...prev[current], ...patch } }));
  const removeConfig = () => setConfig((prev) => {
    const next = { ...prev };
    delete next[current];
    return next;
  });
  const addKey = () => {
    const key = cleanChannelKey(newKey);
    if (!key) { setError('A channel key needs letters, digits or underscores.'); return; }
    setConfig((prev) => ({ ...prev, [key]: { gauge: 'dial', ...prev[key] } }));
    setSelected(key);
    setNewKey('');
  };

  const changeHistory = (n) => {
    setHistoryLen(n);
    setStore((s) => ({ ...s, channels: trimHistory(s.channels, n) }));
  };
  const resetPeaks = () => {
    setStore((s) => ({ ...s, channels: resetChannelStats(s.channels) }));
    setHeld((h) => (h ? resetChannelStats(h) : h));
  };
  const exportCsv = () => download(`telemetry-${source === 'sample' ? 'sample-' : ''}${Date.now()}.csv`, buildTelemetryCsv(store.log, config), 'text/csv');
  const exportLayout = () => download('telemetry-layout.json', serializeLayout({ config, layout, historyLen }), 'application/json');

  const nameOf = (k) => config[k]?.label || k;
  const unitOf = (k) => config[k]?.unit || '';
  const widgets = { dial: [], bar: [], number: [] };
  keys.forEach((k, i) => {
    const type = gaugeTypeOf(k, i, config[k], layout);
    if (widgets[type]) widgets[type].push(k);
  });
  const gaugeProps = (k) => ({
    name: nameOf(k), unit: unitOf(k), channel: channels[k], cfg: config[k],
    selected: k === current, stale, onSelect: () => setSelected(k)
  });
  const showHorizon = layout === 'cluster' && (channels.pitch || channels.roll);

  const fileButton = (icon, label, accept, onFile, testid) => (
    <label className="inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-slate-50 focus-within:border-amber-500">
      {React.createElement(icon, { className: 'h-3.5 w-3.5', 'aria-hidden': true })}
      {label}
      <input type="file" accept={accept} data-testid={testid} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );

  return (
    <ProductShell
      title="Telemetry Gauges"
      subtitle="Instrument cluster for the numbers your firmware prints over serial"
      icon={Gauge}
      accent="amber"
      surface="carbon"
      brand="DASH-6"
      status={status}
      actions={(
        <>
          {source === 'live' && !hasData && <ToolbarButton variant="primary" icon={FlaskConical} label="Load sample" onClick={loadSample} />}
          {source === 'live' && hasData && (
            <>
              <ToolbarButton variant="primary" icon={held ? Play : Pause} label={held ? 'Resume' : 'Hold'} onClick={() => setHeld(held ? null : store.channels)} title="Freeze the gauges; data keeps recording" />
              <ToolbarButton icon={FlaskConical} label="Load sample" onClick={loadSample} />
              <ToolbarButton icon={X} label="Clear" onClick={() => startOver('live')} />
            </>
          )}
          {source !== 'live' && <ToolbarButton variant="primary" icon={X} label={source === 'sample' ? 'Exit sample' : 'Close log'} onClick={() => startOver('live')} />}
        </>
      )}
      toolbar={(
        <Toolbar>
          <div role="group" aria-label="Layout preset" className="flex overflow-hidden rounded-md border border-slate-700">
            {LAYOUTS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={layout === id} onClick={() => setLayout(id)}
                className={`px-2.5 py-1 text-xs font-bold uppercase ${layout === id ? 'bg-amber-500/20 text-amber-200' : 'text-slate-300 hover:bg-slate-800'}`}>
                {label}
              </button>
            ))}
          </div>
          <select value={historyLen} onChange={(e) => changeHistory(Number(e.target.value))} aria-label="History length" className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200">
            {HISTORY_OPTIONS.map((n) => <option key={n} value={n}>{n} samples</option>)}
          </select>
          <ToolbarSeparator />
          <ToolbarButton icon={RotateCcw} label="Reset peaks" onClick={resetPeaks} disabled={!hasData} />
          <ToolbarButton icon={tone ? Volume2 : VolumeX} label="Alarm tone" active={tone} onClick={() => { if (!tone) alertSynth.playWarningChirp(); setTone(!tone); }} />
          <ToolbarSeparator />
          {fileButton(FileText, 'Open log', '.log,.txt,.csv,.jsonl,text/plain', openLog, 'telemetry-log-file')}
          <ToolbarButton icon={Download} label="CSV" onClick={exportCsv} disabled={!store.log.length} title="Export every sample as CSV" />
          {fileButton(Upload, 'Load layout', '.json,application/json', openLayout, 'telemetry-layout-file')}
          <ToolbarButton icon={Save} label="Save layout" onClick={exportLayout} disabled={!Object.keys(config).length} />
        </Toolbar>
      )}
      footer={(
        <>
          <span>{store.lines} lines read</span>
          <span>{dataKeys.length} channels with data</span>
          <span className={alarms ? 'font-bold text-rose-300' : ''}>{alarms} in alarm</span>
          <span className={warns ? 'font-bold text-amber-300' : ''}>{warns} in warning</span>
          {held && <span className="font-bold text-amber-300">Display on hold: recording continues</span>}
          {stale && <span className="font-bold text-amber-300">Gauges show the last values received</span>}
        </>
      )}
    >
      {source === 'sample' && (
        <DemoBanner className="shrink-0">Sample stream: invented lines, parsed like serial data. Nothing comes from a device, and serial input is ignored until you exit.</DemoBanner>
      )}
      {source === 'file' && (
        <div role="note" className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200">
          Showing <b>{fileName}</b>: {store.lines} lines. Serial input is ignored until you close the log.
        </div>
      )}
      {error && <div role="alert" className="shrink-0 rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{error}</div>}

      {/* Instrument cluster */}
      <section aria-label="Instrument cluster" className="shrink-0 overflow-hidden rounded-2xl border-2 border-slate-700 bg-slate-950/90 shadow-lg shadow-black/60">
        {!keys.length ? (
          <>
            <div className="mx-auto grid max-w-xl grid-cols-3 gap-2 p-2">
              {['Channel 1', 'Channel 2', 'Channel 3'].map((n) => <DialGauge key={n} name={n} unit="" />)}
            </div>
            <EmptyState
              icon={Activity}
              title="Waiting for data"
              body={<>Connect the port with the header button, then have your firmware print lines such as <code className="text-slate-100">rpm=3200 temp=24.5</code>, a JSON object, or <code className="text-slate-100">$TAG,1,2,3</code>. No port? Load the sample stream or open a saved log.</>}
            />
          </>
        ) : (
          <>
            {(widgets.dial.length > 0 || showHorizon) && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] justify-items-stretch gap-1 p-2">
                {widgets.dial.map((k) => <DialGauge key={k} {...gaugeProps(k)} />)}
                {showHorizon && <Horizon pitch={channels.pitch} roll={channels.roll} stale={stale} />}
              </div>
            )}
            {widgets.bar.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-px border-t border-slate-800 bg-slate-800">
                {widgets.bar.map((k) => <BarGauge key={k} {...gaugeProps(k)} />)}
              </div>
            )}
            {widgets.number.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px border-t border-slate-800 bg-slate-800">
                {widgets.number.map((k) => <NumberTile key={k} {...gaugeProps(k)} />)}
              </div>
            )}
          </>
        )}
      </section>

      {/* Data panes and mapping editor */}
      <div className="grid shrink-0 grid-cols-1 overflow-hidden rounded-lg border border-slate-800 bg-cyber-card @3xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col">
          <div role="tablist" aria-label="Data panes" className="flex flex-wrap items-center gap-x-1 border-b border-slate-800 bg-slate-900 px-2">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                {label}{id === 'alarms' && store.events.length > 0 ? ` (${store.events.length})` : ''}
              </button>
            ))}
            <span className={`ml-auto py-1.5 ${LABEL}`}>Live telemetry feeds ({dataKeys.length})</span>
          </div>
          <div role="tabpanel" className="h-72 overflow-auto">
            {tab === 'channels' && (
              <DataTable
                dense
                rows={keys.map((k) => ({ k, c: channels[k] }))}
                rowKey="k"
                selectedKey={current}
                onRowClick={(row) => setSelected(row.k)}
                empty="No channels yet."
                columns={[
                  { key: 'name', label: 'Channel', render: ({ k }) => <span className="font-bold text-slate-100">{nameOf(k)}{nameOf(k) !== k && <span className="ml-1 font-normal text-slate-400">{k}</span>}</span> },
                  { key: 'value', label: 'Value', align: 'right', render: ({ k, c }) => <span className={c && levelOf(c.value, config[k]) === 'alarm' ? 'font-bold text-rose-300' : 'font-bold text-slate-50'}>{formatValue(c?.value)}</span> },
                  { key: 'unit', label: 'Unit', render: ({ k }) => unitOf(k) },
                  { key: 'min', label: 'Min', align: 'right', render: ({ c }) => formatValue(c?.min) },
                  { key: 'max', label: 'Peak', align: 'right', render: ({ c }) => formatValue(c?.max) },
                  { key: 'avg', label: 'Avg', align: 'right', render: ({ c }) => formatValue(c ? c.history.reduce((a, b) => a + b, 0) / c.history.length : NaN) },
                  { key: 'hist', label: 'History', render: ({ c }) => <Sparkline history={c?.history} /> }
                ]}
              />
            )}
            {tab === 'alarms' && (
              <DataTable
                dense
                rows={[...store.events].reverse()}
                rowKey="id"
                empty={<span className="inline-flex items-center gap-2"><BellRing className="h-4 w-4" aria-hidden="true" />No threshold crossed. Set warn or alarm limits in the mapping editor.</span>}
                columns={[
                  { key: 'when', label: 'When', render: when },
                  { key: 'ch', label: 'Channel', render: (e) => nameOf(e.key) },
                  { key: 'level', label: 'Level', render: (e) => <span className={`font-bold uppercase ${e.level === 'alarm' ? 'text-rose-300' : e.level === 'warn' ? 'text-amber-300' : 'text-emerald-300'}`}>{e.level === 'ok' ? 'cleared' : e.level}</span> },
                  { key: 'value', label: 'Value', align: 'right', render: (e) => `${formatValue(e.value)} ${unitOf(e.key)}` }
                ]}
              />
            )}
            {tab === 'lines' && (
              <DataTable
                dense
                rows={[...store.raw].reverse()}
                rowKey="n"
                empty="No lines received."
                columns={[
                  { key: 'when', label: 'When', width: '6rem', render: when },
                  { key: 'count', label: 'Values', align: 'right', width: '4rem', render: (r) => (r.count || <span className="text-amber-300">ignored</span>) },
                  { key: 'text', label: 'Line', render: (r) => <span className="break-all">{r.text}</span> }
                ]}
              />
            )}
          </div>
        </div>
        <div className="min-w-0 border-t border-slate-800 bg-slate-900/60 @3xl:border-l @3xl:border-t-0">
          <MappingEditor
            keys={keys}
            selected={current}
            cfg={config[current] || {}}
            onSelect={setSelected}
            onChange={changeConfig}
            onRemove={removeConfig}
            newKey={newKey}
            onNewKey={setNewKey}
            onAdd={addKey}
          />
        </div>
      </div>
    </ProductShell>
  );
}
