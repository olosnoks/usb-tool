import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gauge, Bluetooth, Usb, Download, RotateCcw, Plug, Unplug, FlaskConical, Pause, Play, ZoomIn, ZoomOut, Bell,
} from 'lucide-react';
import { ProductShell, ToolbarButton, ToolbarSeparator, EmptyState, DataTable } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  createSessionStats, addSessionSample, breakIntegration, sessionAverage, samplesToCsv, ruiDengSample, windowStats,
  lowerBound, formatElapsed, createAlarmState, checkAlarms, scanAlarms, QUANTITIES, ALARM_RULES, FNIRSI_DEVICES,
} from '../../utils/usbPowerMeter';
import {
  webSerialAvailable, webHidAvailable, connectRuiDengPort, RuiDengPoller, requestFnirsiDevice, fnirsiModelFor,
  FnirsiStream, watchUnplug,
} from '../../utils/usbPowerMeter/driver';
import { buildPowerMeterSample, sampleGroups } from '../../data/samples/usb-power-meterSample';
import { confirmAction } from '../../utils/sessionLog';
import { MeterFace, TraceChart, TRACE, fmt } from './UsbPowerMeterViews';

export const MAX_ROWS = 200000;
const TRIM_CHUNK = 10000;
const FLUSH_MS = 150;
const TOOL = 'USB Power Meter';
const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';
const NO_LIMITS = { overV: '', underV: '', overA: '', overW: '', overT: '' };
const FAMILIES = {
  ruideng: { label: 'RuiDeng UM24C / UM25C / UM34C', sub: 'Bluetooth serial port, Web Serial at 9600 baud', icon: Bluetooth },
  fnirsi: { label: 'FNIRSI FNB48 / FNB58 / C1', sub: 'USB HID, WebHID with 64-byte reports', icon: Usb },
};
// Window lengths in ms; 0 is the whole recording.
export const WINDOWS = [[5000, '5 s'], [10000, '10 s'], [30000, '30 s'], [60000, '1 min'], [300000, '5 min'], [900000, '15 min'], [0, 'All']];
const TABS = [['stats', 'Statistics'], ['alarms', 'Alarms'], ['rows', 'Data'], ['meter', 'Meter']];
const FIELD = 'w-28 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-rose-400';
const TH = 'px-2 py-0.5 text-right text-xs font-bold uppercase tracking-wide text-slate-300';

/** The status lamp for the current state. SAMPLE wins over everything. */
export function powerMeterLamp({ sample, lost, connected, busy, error, hasData, alarm }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'Meter lost' };
  if (busy) return { state: 'busy', label: 'Connecting' };
  if (!connected) return error ? { state: 'error', label: 'Not connected' } : { state: 'offline', label: 'Not connected' };
  if (error) return { state: 'error', label: 'Read error' };
  if (alarm) return { state: 'error', label: 'Alarm' };
  return hasData ? { state: 'ready', label: 'Receiving' } : { state: 'busy', label: 'Waiting' };
}

/** Add a reading set to a recording: totals, rows (newest MAX_ROWS kept) and alarms. */
export function recordSamples(store, samples, limits, maxRows = MAX_ROWS) {
  const started = [];
  for (const sample of samples) {
    const row = { ...sample, ...addSessionSample(store.stats, sample) };
    if (store.startMs === null) store.startMs = row.tMs;
    store.rows.push(row);
    started.push(...checkAlarms(store.alarms, row, limits));
  }
  if (store.rows.length > maxRows) {
    const cut = Math.min(store.rows.length, store.rows.length - maxRows + Math.min(TRIM_CHUNK, maxRows >> 3));
    store.rows.splice(0, cut);
    store.dropped += cut;
  }
  return started;
}

const newStore = () => ({ stats: createSessionStats(), rows: [], alarms: createAlarmState(), startMs: null, dropped: 0 });

function sampleStore(limits = NO_LIMITS) {
  const store = newStore();
  recordSamples(store, buildPowerMeterSample(), limits);
  return store;
}

/** initialSample / initialTab exist for tests. */
export default function UsbPowerMeterWorkbench({ onLogMessage, initialSample = false, initialTab = 'stats' }) {
  const logRef = useRef(onLogMessage);
  logRef.current = onLogMessage;
  const log = useCallback((text, level) => logRef.current?.(text, level), []);

  const [family, setFamily] = useState('ruideng');
  const [sample, setSample] = useState(initialSample);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [, setVersion] = useState(0);
  const [streamStats, setStreamStats] = useState({ packets: 0, rejected: 0 });
  const [groups, setGroups] = useState(null);
  const [limits, setLimits] = useState(NO_LIMITS);
  const [tab, setTab] = useState(initialTab);
  const [windowMs, setWindowMs] = useState(0);
  const [pausedAt, setPausedAt] = useState(null);
  const [shown, setShown] = useState({ volts: true, amps: true, watts: true, tempC: false });
  const [cursor, setCursor] = useState(null);
  const [pinned, setPinned] = useState(false);

  const storeRef = useRef(null);
  if (storeRef.current === null) storeRef.current = initialSample ? sampleStore() : newStore();
  if (initialSample && groups === null) setGroups(sampleGroups(storeRef.current.rows));
  const limitsRef = useRef(limits);
  limitsRef.current = limits;
  const deviceRef = useRef(null); // { kind, stop(), unwatch() }
  const flushRef = useRef(null);
  const aliveRef = useRef(true);

  const refresh = () => setVersion((v) => v + 1);
  // Fast meters deliver 25 packets a second: redraw at most every FLUSH_MS.
  const scheduleFlush = useCallback(() => {
    if (flushRef.current) return;
    flushRef.current = setTimeout(() => { flushRef.current = null; setVersion((v) => v + 1); }, FLUSH_MS);
  }, []);

  const ingest = useCallback((samples) => {
    if (!samples.length) return;
    for (const e of recordSamples(storeRef.current, samples, limitsRef.current)) {
      log(`USB power meter alarm: ${e.label}, ${e.worst.toFixed(3)} ${e.unit} against a limit of ${e.limit} ${e.unit}`, 'error');
    }
    setError('');
    scheduleFlush();
  }, [log, scheduleFlush]);

  const teardown = useCallback(async () => {
    const d = deviceRef.current;
    deviceRef.current = null;
    if (!d) return;
    d.unwatch?.();
    await d.stop();
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearTimeout(flushRef.current);
      flushRef.current = null;
      teardown();
    };
  }, [teardown]);

  const handleLost = useCallback(async () => {
    if (!deviceRef.current) return;
    await teardown();
    setConnected(false);
    setLost(true);
    setError('');
    log('USB power meter: the meter went away', 'error');
  }, [teardown, log]);

  const connect = async () => {
    setError('');
    setNote('');
    setLost(false);
    setBusy(true);
    try {
      if (family === 'ruideng') {
        const link = await connectRuiDengPort({ onRelease: async () => { await teardown(); setConnected(false); } });
        const poller = new RuiDengPoller(link, {
          onDump: (dump, tMs) => { setGroups(dump.groups); ingest([ruiDengSample(dump, tMs)]); },
          onError: (e) => setError(e.message),
          onLost: () => handleLost(),
        });
        const stop = async () => {
          await poller.stop();
          try { await link.close(); } catch (e) { /* port already gone */ }
        };
        deviceRef.current = { kind: 'ruideng', stop, unwatch: watchUnplug(navigator.serial, link.port, handleLost) };
        breakIntegration(storeRef.current.stats);
        poller.start();
        log('USB power meter: RuiDeng port opened at 9600 baud, polling 0xF0', 'info');
      } else {
        const device = await requestFnirsiDevice();
        if (!device) { setNote('No device chosen.'); return; }
        const model = fnirsiModelFor(device);
        if (!model) throw new Error('That HID device is not a FNIRSI model this tool knows.');
        const stream = new FnirsiStream(device, model, {
          onSamples: ingest,
          onStats: setStreamStats,
          onError: (e) => setError(e.message),
        });
        deviceRef.current = { kind: 'fnirsi', stream, stop: () => stream.stop(), unwatch: watchUnplug(navigator.hid, device, handleLost) };
        breakIntegration(storeRef.current.stats);
        setGroups(null);
        await stream.start();
        log(`USB power meter: ${model.name} opened over WebHID`, 'info');
      }
      if (!aliveRef.current) { await teardown(); return; }
      setConnected(true);
    } catch (e) {
      await teardown();
      setConnected(false);
      // Closing the browser's chooser is not a fault.
      if (e?.name === 'NotFoundError') setNote('No port chosen.');
      else {
        setError(e.message || String(e));
        log(`USB power meter: ${e.message || e}`, 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    await teardown();
    setConnected(false);
    setError('');
    setBusy(false);
    log('USB power meter: disconnected', 'info');
  };

  const resetView = () => { setPausedAt(null); setCursor(null); setPinned(false); };

  const resetSession = () => {
    if (!sample && storeRef.current.rows.length && !confirmAction(`Reset the session? ${storeRef.current.rows.length} recorded rows that you have not exported will be lost.`, TOOL)) return;
    storeRef.current = newStore();
    deviceRef.current?.stream?.resetStats();
    setStreamStats({ packets: 0, rejected: 0 });
    if (sample) setGroups(null);
    resetView();
    refresh();
  };

  const toggleSample = () => {
    if (!sample && storeRef.current.rows.length && !confirmAction('Load the sample? The recorded session will be discarded.', TOOL)) return;
    resetView();
    setError('');
    setNote('');
    setLost(false);
    setStreamStats({ packets: 0, rejected: 0 });
    if (sample) {
      storeRef.current = newStore();
      setGroups(null);
      setSample(false);
    } else {
      storeRef.current = sampleStore(limits);
      setGroups(sampleGroups(storeRef.current.rows));
      setSample(true);
    }
    refresh();
  };

  const reloadSample = () => {
    storeRef.current = sampleStore(limits);
    setGroups(sampleGroups(storeRef.current.rows));
    refresh();
  };

  const changeLimit = (id, value) => {
    const next = { ...limits, [id]: value };
    setLimits(next);
    limitsRef.current = next;
    storeRef.current.alarms = scanAlarms(storeRef.current.rows, next);
  };

  const exportCsv = () => {
    const { rows, startMs } = storeRef.current;
    if (!rows.length) return;
    const blob = new Blob([samplesToCsv(rows, startMs ?? rows[0].tMs)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    a.href = url;
    a.download = `usb-power-${sample ? 'sample' : family}-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const store = storeRef.current;
  const { rows, stats } = store;
  const rowCount = rows.length;
  const latest = rowCount ? rows[rowCount - 1] : null;
  const summary = stats.count ? stats : null;
  const startMs = store.startMs ?? 0;
  const firstT = rowCount ? rows[0].tMs : 0;
  const lastT = latest ? latest.tMs : 0;
  const end = pausedAt === null ? lastT : Math.min(lastT, Math.max(pausedAt, firstT));
  const t0 = windowMs ? Math.max(firstT, end - windowMs) : firstT;
  const t1 = windowMs ? Math.max(end, t0 + Math.min(windowMs, lastT - firstT)) : end;
  const view = windowStats(rows, lowerBound(rows, t0), lowerBound(rows, t1 + 1));
  const alarmEvents = store.alarms.events;
  const activeAlarms = store.alarms.active;
  const activeList = Object.values(activeAlarms);
  const traces = QUANTITIES.filter((q) => shown[q.key]);
  const apiMissing = family === 'ruideng' ? !webSerialAvailable() : !webHidAvailable();
  const status = powerMeterLamp({ sample, lost, connected, busy, error, hasData: !!latest, alarm: activeList.length > 0 });
  const zoom = (dir) => {
    const i = WINDOWS.findIndex(([ms]) => ms === windowMs);
    setWindowMs(WINDOWS[Math.min(WINDOWS.length - 1, Math.max(0, i + dir))][0]);
  };

  const connectReason = sample ? SAMPLE_REASON : apiMissing ? 'This browser lacks the API this meter family needs.' : 'Opens the browser device chooser';
  const actions = (
    <>
      {connected
        ? <ToolbarButton icon={Unplug} label="Disconnect" variant="danger" onClick={disconnect} disabled={busy} />
        : <ToolbarButton icon={Plug} label="Connect" variant={sample ? 'ghost' : 'primary'} onClick={connect} disabled={sample || busy || apiMissing} title={connectReason} />}
      <ToolbarButton icon={Download} label="Export CSV" variant={connected || sample ? 'primary' : 'ghost'} onClick={exportCsv} disabled={!rowCount} />
      {!connected && <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} disabled={busy} />}
    </>
  );

  const toolbar = (
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      <div role="group" aria-label="Meter family" className="flex flex-wrap items-center gap-1">
        {Object.entries(FAMILIES).map(([key, f]) => (
          <ToolbarButton key={key} icon={f.icon} label={f.label} title={f.sub} active={family === key} disabled={connected || busy || sample} onClick={() => { setFamily(key); setError(''); setNote(''); }} />
        ))}
      </div>
      <ToolbarSeparator />
      <ToolbarButton icon={pausedAt === null ? Pause : Play} label={pausedAt === null ? 'Pause' : 'Resume'} active={pausedAt !== null} disabled={!rowCount} title="Freeze the chart; recording carries on" onClick={() => setPausedAt(pausedAt === null ? lastT : null)} />
      <ToolbarButton icon={ZoomIn} title="Zoom in" onClick={() => zoom(-1)} disabled={!rowCount || windowMs === WINDOWS[0][0]} />
      <ToolbarButton icon={ZoomOut} title="Zoom out" onClick={() => zoom(1)} disabled={!rowCount || windowMs === 0} />
      <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-300">
        Window
        <select data-testid="upm-window" value={windowMs} onChange={(e) => setWindowMs(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100">
          {WINDOWS.map(([ms, label]) => <option key={ms} value={ms}>{label}</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      <ToolbarButton icon={RotateCcw} label="Reset session" onClick={resetSession} disabled={!rowCount} title="Zero mAh, mWh, elapsed time, statistics and the recording" />
    </div>
  );

  const statRows = QUANTITIES.map((q) => ({ ...q, win: view[q.key], all: { min: stats.min[q.key], max: stats.max[q.key], avg: sessionAverage(stats, q.key) } }));
  const statCells = (data, q) => ['min', 'avg', 'max'].map((k) => <td key={k} className="px-2 py-0.5 text-right tabular-nums text-slate-100">{fmt(data[k], q.digits)}</td>);

  const tabBody = {
    stats: (
      <table data-testid="upm-stats" className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-800">
            <th className={`${TH} !text-left`} rowSpan={2}>Quantity</th>
            <th className={`${TH} !text-center`} colSpan={3}>Visible window</th>
            <th className={`${TH} !text-center border-l border-slate-800`} colSpan={3}>Whole session</th>
          </tr>
          <tr className="border-b border-slate-700">
            {['w', 's'].flatMap((g) => ['Min', 'Avg', 'Max'].map((h) => <th key={g + h} className={TH}>{h}</th>))}
          </tr>
        </thead>
        <tbody>
          {statRows.map((q) => (
            <tr key={q.key} className="border-b border-slate-800/70">
              <td className={`px-2 py-0.5 font-bold ${TRACE[q.key].text}`}>{q.label} ({q.unit})</td>
              {statCells(q.win, q)}
              {statCells(q.all, q)}
            </tr>
          ))}
        </tbody>
      </table>
    ),
    alarms: (
      <div className="flex flex-col gap-2 p-2">
        <div role="group" aria-label="Alarm limits" className="flex flex-wrap items-end gap-x-3 gap-y-2">
          {ALARM_RULES.map((r) => (
            <label key={r.id} className="flex flex-col gap-0.5">
              <span className="text-xs font-bold text-slate-300">{r.label} {r.unit}</span>
              <input data-testid={`upm-limit-${r.id}`} type="number" step="any" value={limits[r.id]} placeholder="off" onChange={(e) => changeLimit(r.id, e.target.value)} className={`${FIELD} ${activeAlarms[r.id] ? 'border-rose-400' : ''}`} />
            </label>
          ))}
        </div>
        <DataTable
          dense
          rows={[...alarmEvents].reverse()}
          rowKey="id"
          empty="No alarms. Set a limit above; past readings are checked too."
          columns={[
            { key: 'label', label: 'Alarm', render: (e) => <span className="font-bold text-rose-300">{e.label}</span> },
            { key: 'start', label: 'At', render: (e) => formatElapsed(e.startMs - startMs) },
            { key: 'dur', label: 'For', render: (e) => (e.endMs === null ? 'still active' : `${((e.endMs - e.startMs) / 1000).toFixed(1)} s`) },
            { key: 'limit', label: 'Limit', align: 'right', render: (e) => `${e.limit} ${e.unit}` },
            { key: 'worst', label: 'Worst', align: 'right', render: (e) => `${e.worst.toFixed(3)} ${e.unit}` },
          ]}
        />
      </div>
    ),
    rows: (
      <DataTable
        dense
        rows={rows.slice(-100).reverse()}
        rowKey="tMs"
        empty="No readings yet."
        columns={[
          { key: 't', label: 'Elapsed s', render: (r) => ((r.tMs - startMs) / 1000).toFixed(2) },
          ...QUANTITIES.map((q) => ({ key: q.key, label: { volts: 'Volts', amps: 'Amps', watts: 'Watts', tempC: 'Temp °C' }[q.key], align: 'right', render: (r) => fmt(r[q.key], q.digits) })),
          { key: 'mah', label: 'mAh', align: 'right', render: (r) => fmt(r.computedMah, 3) },
          { key: 'mwh', label: 'mWh', align: 'right', render: (r) => fmt(r.computedMwh, 3) },
        ]}
      />
    ),
    meter: (
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2 p-2 text-xs">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          <dt className="text-slate-300">Model</dt><dd className="text-slate-100">{latest?.model || (latest ? 'FNIRSI' : '--')}</dd>
          <dt className="text-slate-300">Packets</dt><dd className="tabular-nums text-slate-100">{streamStats.packets}</dd>
          <dt className="text-slate-300">CRC rejected</dt><dd className="tabular-nums text-slate-100">{streamStats.rejected}</dd>
          <dt className="text-slate-300">Gaps skipped</dt><dd className="tabular-nums text-slate-100">{stats.gaps}</dd>
          <dt className="text-slate-300">FNIRSI models</dt><dd className="text-slate-100">{FNIRSI_DEVICES.map((d) => d.name.replace('FNIRSI ', '')).join(', ')}</dd>
        </dl>
        {groups ? (
          <div className="min-w-[14rem] flex-1">
            <DataTable
              dense
              rows={groups}
              rowKey="index"
              columns={[
                { key: 'index', label: 'Meter data group' },
                { key: 'mAh', label: 'mAh', align: 'right', render: (g) => g.mAh.toFixed(3) },
                { key: 'mWh', label: 'mWh', align: 'right', render: (g) => g.mWh.toFixed(3) },
              ]}
            />
          </div>
        ) : <p className="max-w-xs text-slate-400">Stored data groups are listed for RuiDeng meters. The verified FNIRSI packet has no mAh or mWh totals.</p>}
      </div>
    ),
  };

  return (
    <ProductShell
      title="USB Power Meter"
      subtitle="Volts, amps, watts, data lines and charge from an inline USB tester"
      icon={Gauge}
      accent="rose"
      surface="carbon"
      brand="USB-METER"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span className="tabular-nums">Samples: <b className="text-slate-100">{stats.count}</b></span>
          <span className="tabular-nums">Recorded rows: <b className="text-slate-100">{rowCount}</b></span>
          {store.dropped > 0 && <span className="text-amber-300">Buffer full: {store.dropped} oldest rows dropped, export soon</span>}
          {family === 'fnirsi' && !sample && <span className="tabular-nums">packets: {streamStats.packets} · CRC rejected: {streamStats.rejected}</span>}
          {stats.gaps > 0 && <span>gaps: {stats.gaps}</span>}
          <span className="ml-auto">{sample ? 'Sample meter' : FAMILIES[family].sub}</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0 !py-1.5">Sample meter: an invented ten-minute phone charge. No device is opened.</DemoBanner>}
      {apiMissing && !sample && (
        <div className="shrink-0 rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-200">
          {family === 'ruideng' ? 'Web Serial' : 'WebHID'} is not available here. Use Chrome or Edge over HTTPS (or localhost).
        </div>
      )}
      {lost && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">The meter went away. The recording is kept: plug it back in and press Connect.</div>}
      {error && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{error}</div>}
      {note && <div role="status" className="shrink-0 text-xs text-slate-300">{note}</div>}
      {activeList.length > 0 && (
        <div role="alert" data-testid="upm-alarm" className="flex shrink-0 items-center gap-2 rounded-md border border-rose-400 bg-rose-500/20 px-2 py-1 text-xs font-bold text-rose-100">
          <Bell className="h-4 w-4 shrink-0" />
          {activeList.map((e) => `${e.label} (limit ${e.limit} ${e.unit})`).join(' · ')}
        </div>
      )}

      <div className="flex flex-col gap-3 @3xl:min-h-0 @3xl:flex-1 @3xl:flex-row">
        <div className="shrink-0 @3xl:w-72 @3xl:overflow-auto">
          <MeterFace latest={latest} summary={summary} elapsedMs={latest ? lastT - startMs : 0} activeAlarms={activeAlarms} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2 @3xl:min-h-0 @3xl:overflow-auto">
          {!rowCount && sample ? (
            <EmptyState
              icon={Gauge}
              title="Session reset"
              body="Totals, elapsed time, statistics and the recording are all back to zero."
              action={<ToolbarButton icon={FlaskConical} label="Reload sample readings" onClick={reloadSample} />}
            />
          ) : !rowCount ? (
            <EmptyState
              icon={Gauge}
              title={connected ? 'Waiting for the first reading' : 'Put a meter inline and connect'}
              body={connected
                ? 'Check that the meter is switched on. FNIRSI packets with a bad CRC are dropped and counted in the status bar.'
                : 'Pick the meter family in the toolbar, then press Connect. Pair a RuiDeng meter in your Bluetooth settings first; plug a FNIRSI meter\'s PC port into this computer. Only real readings from the meter are shown, unless you load the labelled sample device.'}
            />
          ) : (
            <>
              <div role="group" aria-label="Traces" className="flex shrink-0 flex-wrap items-center gap-1">
                {QUANTITIES.map((q) => (
                  <button key={q.key} type="button" aria-pressed={shown[q.key]} onClick={() => setShown((s) => ({ ...s, [q.key]: !s[q.key] }))} className={`rounded border px-2 py-0.5 text-xs font-bold uppercase ${shown[q.key] ? TRACE[q.key].on : 'border-slate-700 bg-slate-950 text-slate-300'}`}>
                    {q.label}
                  </button>
                ))}
                {pausedAt !== null && (
                  <label className="ml-2 flex min-w-[10rem] flex-1 items-center gap-2 text-xs font-bold text-amber-300">
                    Paused
                    <input data-testid="upm-pan" aria-label="Scroll through the recording" type="range" min={Math.min(lastT, firstT + (windowMs || lastT - firstT))} max={lastT} value={end} onChange={(e) => setPausedAt(Number(e.target.value))} className="min-w-0 flex-1" />
                  </label>
                )}
              </div>
              <TraceChart
                rows={rows} traces={traces} t0={t0} t1={t1} originMs={startMs} limits={limits} cursor={cursor} pinned={pinned}
                onCursor={setCursor}
                onPin={(t) => { setPinned(!pinned); setCursor(t); }}
              />
            </>
          )}
          <section className="flex h-56 shrink-0 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950/80">
            <div role="tablist" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900">
              {TABS.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wide ${tab === key ? 'border-rose-400 text-slate-50' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                  {label}{key === 'alarms' && alarmEvents.length ? ` (${alarmEvents.length})` : ''}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-auto">{tabBody[tab]}</div>
          </section>
        </div>
      </div>
    </ProductShell>
  );
}
