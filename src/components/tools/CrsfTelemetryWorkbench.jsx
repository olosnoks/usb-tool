import React, { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, Download, FlaskConical, ListTree, Play, Radio, RotateCcw, Search, ShieldAlert, Square, Terminal, Trash2, Unplug, Usb } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useOptionalSerial } from '../../context/SerialContext';
import { confirmAction } from '../../utils/sessionLog';
import {
  CRSF_BAUD_RATES, CRSF_DEFAULT_BAUD, CRSF_SYNC, FRAME_TYPE, ADDRESS_NAMES, PARAM_TYPE,
  createCrsfParser, createParamClient, buildDevicePing, encodeParamValue,
} from '../../utils/crsfProtocol';
import {
  DEFAULT_ALARMS, LOG_LIMIT, emptyStore, applyFrame, logFrame, snapshotOf, alarmsFor, crsfLamp,
  frameName, frameLogText, telemetryCsv, paramTree, paramBackup, activeRssi,
} from '../../utils/crsfTelemetry';
import { loadSample } from '../../data/samples/elrs-crsfSample';
import { Cell, Gauge, Stat, Horizon, ChannelMonitor, LinkTrend, ParamTree, FrameLog, hex2 } from './CrsfViews';

const SYNC_OPTIONS = [
  [CRSF_SYNC.TX_MODULE, 'TX module (0xEE)'],
  [CRSF_SYNC.FLIGHT_CONTROLLER, 'Flight controller (0xC8)'],
  [CRSF_SYNC.RECEIVER, 'Receiver (0xEC)'],
];
const TABS = [['live', 'Live telemetry', Activity], ['params', 'Device parameters', ListTree], ['log', 'Raw frames', Terminal]];
const FLUSH_MS = 150;
const SAMPLE_REASON = 'Sample device: nothing is transmitted. Exit the sample to use hardware.';
const EMPTY_SNAP = snapshotOf(emptyStore(), null);
const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100 disabled:opacity-50';
const LABEL = 'flex items-center gap-1.5 text-xs text-slate-300';

function save(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const show = (v, digits = 0) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '--');

/** initialSample / initialTab exist for tests and deep links. */
export default function CrsfTelemetryWorkbench({ onLogMessage, initialSample = false, initialTab = 'live' }) {
  const serial = useOptionalSerial();
  const isConnected = !!serial?.isConnected;
  const activeBoardId = serial?.activeBoardId;
  const [tab, setTab] = useState(initialTab);
  const [liveSnap, setSnap] = useState(EMPTY_SNAP);
  const [sample, setSample] = useState(() => (initialSample ? loadSample() : null));
  const [sampleAddr, setSampleAddr] = useState(CRSF_SYNC.TX_MODULE);
  const [syncByte, setSyncByte] = useState(CRSF_SYNC.TX_MODULE);
  const [selectedAddr, setSelectedAddr] = useState(null);
  const [liveParams, setParams] = useState(new Map());
  const [paramErrors, setParamErrors] = useState(new Map());
  const [showHidden, setShowHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [drafts, setDrafts] = useState({});
  const [reading, setReading] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const [writeMsg, setWriteMsg] = useState('');
  const [hideRc, setHideRc] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [pingCount, setPingCount] = useState(0);
  const [alarmCfg, setAlarmCfg] = useState(DEFAULT_ALARMS);
  const [now, setNow] = useState(0);
  // Baud shown and used when connecting. Starts at the ELRS default; while connected the port's rate is shown.
  const [baudPref, setBaudPref] = useState(CRSF_DEFAULT_BAUD);
  const [connectPending, setConnectPending] = useState(false);

  const storeRef = useRef(emptyStore());
  const parserRef = useRef(null);
  const clientRef = useRef(null);
  const serialRef = useRef(serial);
  const cancelReadRef = useRef(false);
  const generationRef = useRef(0); // bumps when the device or port changes, so a late read is dropped
  serialRef.current = serial;

  const notify = (text, level = 'sys') => { if (typeof onLogMessage === 'function') onLogMessage(text, level); };

  const sendFrame = (bytes, type) => {
    const s = serialRef.current;
    if (!s?.isConnected) throw new Error('Port is not connected.');
    logFrame(storeRef.current, 'tx', bytes, type);
    const r = s.sendRawBytes(bytes);
    if (r && typeof r.catch === 'function') r.catch((err) => notify(`CRSF send failed: ${err.message}`, 'err'));
  };

  // Periodic UI flush so a 400 Hz RC stream does not re-render React 400 times a second.
  useEffect(() => {
    const id = setInterval(() => {
      const s = storeRef.current;
      if (serialRef.current?.isConnected && s.lastRxAt) setNow(Math.floor(Date.now() / 500) * 500);
      if (!s.dirty) return;
      s.dirty = false;
      setSnap(snapshotOf(s, parserRef.current));
    }, FLUSH_MS);
    return () => clearInterval(id);
  }, []);

  const dropDevice = () => {
    generationRef.current += 1;
    cancelReadRef.current = true;
    clientRef.current?.reset('Device changed.');
    clientRef.current = null;
    setReading(false);
    setParams(new Map());
    setParamErrors(new Map());
    setDrafts({});
    setWriteMsg('');
    setSelectedAddr(null);
  };

  // Subscribe to the shared port while connected. A fresh parser and store per connection.
  useEffect(() => {
    if (!isConnected || !serial?.subscribeRx) return undefined;
    setSample(null);
    storeRef.current = emptyStore();
    const parser = createCrsfParser();
    parserRef.current = parser;
    setSnap(snapshotOf(storeRef.current, parser));
    const unsub = serial.subscribeRx((bytes, boardId) => {
      // Every board's bytes arrive here; only the active board is this tool's link.
      if (boardId && activeBoardId && boardId !== activeBoardId) return;
      for (const frame of parser.push(bytes)) {
        applyFrame(storeRef.current, frame);
        clientRef.current?.feed(frame);
      }
    });
    return () => {
      unsub();
      // Keep the last telemetry and the log for export; the devices can no longer be reached.
      storeRef.current.devices.clear();
      setSnap(snapshotOf(storeRef.current, parser));
      parser.reset();
      parserRef.current = null;
      dropDevice();
    };
    // The callbacks only touch refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, serial?.subscribeRx, activeBoardId]);

  // connect() reads the baud rate from the render it came from, so wait for the new rate first.
  useEffect(() => {
    if (!connectPending || !serial || serial.baudRate !== baudPref) return;
    setConnectPending(false);
    Promise.resolve(serial.connect()).catch((err) => notify(`Connect failed: ${err.message}`, 'err'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectPending, serial?.baudRate]);

  const snap = sample ? sample.snap : liveSnap;
  const addr = sample ? sampleAddr : selectedAddr;
  const devices = Array.from(snap.devices.values());
  const selected = addr !== null ? snap.devices.get(addr) : null;
  const params = sample ? sample.params.get(addr) || new Map() : liveParams;
  const selectedBaud = isConnected ? serial.baudRate : baudPref;
  const alarms = alarmsFor(snap, alarmCfg, !sample && isConnected ? now : null);
  const lamp = crsfLamp({ sample: !!sample, connected: isConnected, baud: selectedBaud, reading, snap, alarms });
  const hasData = snap.parser.frames > 0 || snap.log.length > 0;
  const apiMissing = typeof navigator !== 'undefined' && !('serial' in navigator);

  const makeClient = (dest, sync) => createParamClient({ send: (bytes) => sendFrame(bytes, FRAME_TYPE.PARAMETER_READ), dest, sync });

  const selectDevice = (a) => {
    if (sample) { setSampleAddr(a); return; }
    if (a === selectedAddr) return;
    dropDevice();
    setSelectedAddr(a);
    clientRef.current = makeClient(a, syncByte);
  };

  const onSyncChange = (e) => {
    const next = Number(e.target.value);
    setSyncByte(next);
    if (selectedAddr !== null) {
      clientRef.current?.reset('Host sync changed.');
      clientRef.current = makeClient(selectedAddr, next);
    }
  };

  const ping = () => {
    try {
      sendFrame(buildDevicePing(syncByte), FRAME_TYPE.DEVICE_PING);
      setPingCount((n) => n + 1);
      setTab('params');
    } catch (err) { notify(err.message, 'err'); }
  };

  const onBaudChange = async (e) => {
    const next = Number(e.target.value);
    setBaudPref(next);
    if (!serial) return;
    if (serial.isConnected) {
      try { await serial.reconfigureActivePort({ baudRate: next }); } catch (err) { notify(`Baud change failed: ${err.message}`, 'err'); }
    } else {
      serial.setBaudRate(next);
    }
  };

  const connect = async () => {
    if (!serial) return;
    if (!serial.hasWebSerialSupport) {
      notify('Web Serial is not available in this browser. Use Chrome, Edge or Opera on desktop.', 'err');
      return;
    }
    setSample(null);
    if (serial.baudRate !== baudPref) {
      serial.setBaudRate(baudPref);
      setConnectPending(true);
      return;
    }
    try { await serial.connect(); } catch (err) { notify(`Connect failed: ${err.message}`, 'err'); }
  };

  const enterSample = () => { dropDevice(); setSample(loadSample()); setSampleAddr(CRSF_SYNC.TX_MODULE); };

  // Sequential read of every parameter the device advertised in its device info.
  const readAll = async () => {
    const client = clientRef.current;
    if (!client || !selected) return;
    const count = selected.paramCount;
    if (!count) { setWriteMsg('This device reports 0 parameters.'); return; }
    const generation = generationRef.current;
    const stale = () => generation !== generationRef.current;
    cancelReadRef.current = false;
    setReading(true);
    setDrafts({});
    setWriteMsg('');
    setParamErrors(new Map());
    const collected = new Map();
    const errors = new Map();
    for (let n = 1; n <= count && !cancelReadRef.current; n++) {
      setReadProgress(n);
      try {
        collected.set(n, await (clientRef.current || client).readParam(n));
      } catch (err) {
        errors.set(n, err.message);
      }
      if (stale()) return;
      if (n % 5 === 0 || n === count) {
        setParams(new Map(collected));
        setParamErrors(new Map(errors));
      }
    }
    setParams(new Map(collected));
    setParamErrors(new Map(errors));
    setReading(false);
    if (cancelReadRef.current) setWriteMsg('Read stopped.');
  };

  const writeParam = async (p) => {
    const client = clientRef.current;
    if (!client || sample) return;
    const raw = p.type === PARAM_TYPE.COMMAND ? null : drafts[p.paramNum] ?? String(p.value);
    // An emptied field must not be sent as 0.
    const value = p.type === PARAM_TYPE.COMMAND ? 1 : raw.trim() === '' ? NaN : Number(raw);
    try {
      encodeParamValue(p, value);
    } catch (err) {
      setWriteMsg(`Parameter ${p.paramNum} (${p.name}): ${err.message}`);
      return;
    }
    const shown = p.type === PARAM_TYPE.COMMAND ? 'run command' : `${p.type === PARAM_TYPE.TEXT_SELECTION ? p.options[value] : value}${p.unit ? ` ${p.unit}` : ''}`;
    const ok = confirmAction(
      `Write ${shown} to parameter ${p.paramNum} "${p.name}" on device ${hex2(selected.address)}?\n\nThis changes the device's configuration and can affect the link.`,
      'elrs-crsf'
    );
    if (!ok) return;
    try {
      const rb = await client.writeParam(p, value);
      setParams((prev) => new Map(prev).set(p.paramNum, rb));
      // Show what the device reports, not what was typed.
      setDrafts((d) => { const next = { ...d }; delete next[p.paramNum]; return next; });
      setWriteMsg(`Parameter ${p.paramNum} written. Device reports: ${rb.type === PARAM_TYPE.TEXT_SELECTION ? rb.options[rb.value] : rb.value}${rb.unit ? ` ${rb.unit}` : ''}`);
      notify(`CRSF parameter ${p.paramNum} "${p.name}" written and read back.`, 'sys');
    } catch (err) {
      setWriteMsg(`Write failed for parameter ${p.paramNum}: ${err.message}`);
    }
  };

  const prefix = sample ? 'sample-' : '';
  const exportLog = () => save(`${prefix}crsf-frames-${Date.now()}.txt`, `${sample ? '# SAMPLE DATA - not from a device\n' : ''}${frameLogText(snap.log)}\n`, 'text/plain');
  const exportCsv = () => save(`${prefix}crsf-telemetry-${Date.now()}.csv`, telemetryCsv(snap.csv, { sample: !!sample }), 'text/csv');
  const exportParams = () => save(`${prefix}crsf-parameters-${hex2(selected.address)}-${Date.now()}.json`, JSON.stringify(paramBackup(selected, params, { sample: !!sample }), null, 2), 'application/json');
  const resetExtremes = () => {
    storeRef.current.extremes = {};
    storeRef.current.dirty = true;
    if (sample) setSample({ ...sample, snap: { ...sample.snap, extremes: {} } });
  };
  const clearLog = () => {
    storeRef.current.log = [];
    storeRef.current.rcLog = [];
    storeRef.current.dirty = true;
    if (sample) setSample({ ...sample, snap: { ...sample.snap, log: [] } });
  };

  const exitSampleButton = (variant) => <ToolbarButton icon={Unplug} label="Exit sample" variant={variant} onClick={() => setSample(null)} />;
  const connectButton = <ToolbarButton icon={Usb} label="Connect port" variant="primary" onClick={connect} disabled={!serial || connectPending} />;
  const sampleButton = <ToolbarButton icon={FlaskConical} label="Sample device" onClick={enterSample} disabled={isConnected} title={isConnected ? 'Disconnect the port first.' : 'Fill the tool with made-up data'} />;

  // One primary action per state.
  let primary;
  if (sample) primary = exitSampleButton('primary');
  else if (!isConnected) primary = connectButton;
  else if (reading) primary = <ToolbarButton icon={Square} label="Stop" variant="primary" onClick={() => { cancelReadRef.current = true; }} />;
  else if (selected && params.size === 0) primary = <ToolbarButton icon={Play} label="Read all parameters" variant="primary" onClick={readAll} />;
  else primary = <ToolbarButton icon={Search} label="Ping devices" variant="primary" onClick={ping} />;

  const actions = (
    <>
      {primary}
      {isConnected && <ToolbarButton icon={Unplug} label="Disconnect" onClick={() => serial.disconnect()} />}
      {!sample && !isConnected && sampleButton}
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div role="tablist" aria-label="Views" className="flex flex-wrap gap-1">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-pink-500/40 bg-pink-500/10 text-pink-300' : 'border-transparent text-slate-300 hover:bg-slate-800'}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      <ToolbarSeparator />
      <label className={LABEL}>Baud
        <select value={selectedBaud} onChange={onBaudChange} disabled={!serial || !!sample} className={FIELD}>
          {CRSF_BAUD_RATES.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </label>
      <label className={LABEL}>Host sync
        <select value={syncByte} onChange={onSyncChange} disabled={!!sample || reading} className={FIELD}>
          {SYNC_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </label>
    </div>
  );

  const footer = (
    <>
      <span>Frames <b className="text-slate-100">{snap.parser.frames}</b></span>
      <span>Bad CRC <b className={snap.parser.badCrc ? 'text-rose-300' : 'text-slate-100'}>{snap.parser.badCrc}</b></span>
      <span>Skipped bytes <b className="text-slate-100">{snap.parser.skipped}</b></span>
      {Object.entries(snap.counts).map(([t, n]) => <span key={t}>{frameName(Number(t))} <b className="text-pink-300">{n}</b></span>)}
      <span className="ml-auto">{sample ? 'Sample data. Nothing is transmitted.' : 'Nothing is sent unless you press a button.'}</span>
    </>
  );

  const link = snap.link;
  const bat = snap.battery;
  const gps = snap.gps;
  const att = snap.attitude;
  const x = snap.extremes;
  const rssi = link ? activeRssi(link) : null;
  const cells = alarmCfg.cells || snap.cellsSeen;
  const alarmed = (id) => alarms.some((a) => a.id === id);
  const setAlarm = (key) => (e) => {
    const n = Number(e.target.value);
    if (e.target.value !== '' && Number.isFinite(n)) setAlarmCfg((c) => ({ ...c, [key]: n }));
  };

  const emptyState = (
    <EmptyState
      icon={Radio}
      title={isConnected ? 'Listening for CRSF frames' : 'No link yet'}
      body={isConnected
        ? `The port is open at ${selectedBaud} bps. Power the device. If nothing arrives, check wiring (RX to TX, shared GND) and the baud rate.`
        : 'Wire a USB-UART to an ELRS TX module, a receiver or a flight controller CRSF UART, then press Connect port. Or explore every panel with the sample device.'}
      action={!isConnected && sampleButton}
    />
  );

  return (
    <ProductShell title="ELRS / CRSF" subtitle="Radio link telemetry and device configurator" icon={Radio} accent="pink" surface="carbon" brand="LINK-TLM"
      status={lamp} actions={actions} toolbar={toolbar} footer={footer}>
      {sample && <DemoBanner className="shrink-0">Sample device: made-up telemetry and parameters. Nothing is read from or sent to hardware.</DemoBanner>}
      {(!serial || apiMissing) && !sample && (
        <p className="flex shrink-0 items-center gap-2 text-xs text-amber-300">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!serial ? 'The shared serial port is not available in this view, so nothing can be connected here.' : 'Web Serial is not available in this browser. Use Chrome, Edge or Opera on desktop.'}
        </p>
      )}
      {!sample && !isConnected && hasData && <p className="shrink-0 text-xs text-amber-300">Port closed: the values shown are the last ones received.</p>}
      {alarms.length > 0 && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {alarms.map((a) => <span key={a.id}>{a.text}</span>)}
        </div>
      )}

      {tab === 'live' && (!hasData ? emptyState : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
            <b className="uppercase tracking-wider text-slate-100">Alarms</b>
            <label className={LABEL}>LQ below <input type="number" aria-label="LQ alarm percent" defaultValue={alarmCfg.lq} onChange={setAlarm('lq')} className={`w-16 ${FIELD}`} />%</label>
            <label className={LABEL}>RSSI below <input type="number" aria-label="RSSI alarm dBm" defaultValue={alarmCfg.rssi} onChange={setAlarm('rssi')} className={`w-16 ${FIELD}`} />dBm</label>
            <label className={LABEL}>Cell below <input type="number" step="0.1" aria-label="Cell voltage alarm" defaultValue={alarmCfg.cellV} onChange={setAlarm('cellV')} className={`w-16 ${FIELD}`} />V</label>
            <label className={LABEL}>Cells
              <select aria-label="Battery cell count" value={alarmCfg.cells} onChange={setAlarm('cells')} className={FIELD}>
                <option value={0}>Auto{snap.cellsSeen ? ` (${snap.cellsSeen}S)` : ''}</option>
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}S</option>)}
              </select>
            </label>
            <span className="ml-auto flex flex-wrap gap-1.5">
              <ToolbarButton icon={RotateCcw} label="Reset min/max" onClick={resetExtremes} />
              <ToolbarButton icon={Download} label={`Telemetry CSV (${snap.csv.length})`} onClick={exportCsv} disabled={!snap.csv.length} />
            </span>
          </div>
          <div className="grid shrink-0 gap-px border border-slate-800 bg-slate-800 @md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Cell title="Link" aside={link ? `RF mode ${link.rfMode} · antenna ${link.antenna + 1}` : 'no link statistics'}>
              <div className="grid grid-cols-3 gap-1">
                <Gauge label="Uplink LQ" value={link?.upLq ?? null} unit="%" frac={(link?.upLq ?? 0) / 100} warnAt={alarmCfg.lq / 100} alarm={alarmed('lq')} note={`min ${show(x.lqMin)}`} />
                <Gauge label="Uplink RSSI" value={rssi} unit="dBm" frac={link ? (rssi + 120) / 120 : 0} warnAt={(alarmCfg.rssi + 120) / 120} alarm={alarmed('rssi')} note={link ? `ant 1 ${link.upRssi1} · ant 2 ${link.upRssi2}` : 'min --'} />
                <Gauge label="Downlink LQ" value={link?.downLq ?? null} unit="%" frac={(link?.downLq ?? 0) / 100} note={link ? `RSSI ${link.downRssi} dBm` : ''} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2 @md:grid-cols-4">
                <Stat label="Uplink SNR" value={link ? `${link.upSnr} dB` : '--'} sub={`min ${show(x.snrMin)} dB`} />
                <Stat label="Downlink SNR" value={link ? `${link.downSnr} dB` : '--'} sub={`LQ min ${show(x.downLqMin)}%`} />
                <Stat label="TX power" value={link?.upPowerMw != null ? `${link.upPowerMw} mW` : '--'} sub={`max ${show(x.powerMax)} mW`} />
                <Stat label="RSSI min" value={`${show(x.rssiMin)} dBm`} sub="active antenna" />
              </div>
            </Cell>
            <Cell title="Aircraft" aside={snap.flightMode ? `Flight mode ${snap.flightMode}` : 'no flight mode'}>
              <div className="flex flex-wrap items-center gap-3">
                <Horizon attitude={att} />
                <div className="grid min-w-0 flex-1 basis-40 grid-cols-2 gap-x-3 gap-y-2">
                  <Stat label="Battery" alarm={alarmed('battery')} value={bat ? `${bat.voltageV.toFixed(1)} V` : '--'} sub={bat && cells ? `${(bat.voltageV / cells).toFixed(2)} V × ${cells}S` : ''} />
                  <Stat label="Current" value={bat ? `${bat.currentA.toFixed(1)} A` : '--'} sub={`max ${show(x.currentMax, 1)} A`} />
                  <Stat label="Used" value={bat ? `${bat.capacityMah} mAh` : '--'} sub={bat ? `${bat.remainingPct}% left` : ''} />
                  <Stat label="Attitude" value={att ? `${att.pitchDeg.toFixed(0)}° / ${att.rollDeg.toFixed(0)}°` : '--'} sub={att ? `yaw ${att.yawDeg.toFixed(0)}°` : 'pitch / roll'} />
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2">
                <Stat label="GPS position" value={gps ? `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}` : '--'} sub={gps ? `${gps.satellites} sats · heading ${gps.headingDeg.toFixed(0)}°` : ''} />
                <Stat label="Altitude / speed" value={gps ? `${gps.altitudeM} m · ${gps.groundspeedKmh.toFixed(1)} km/h` : '--'} sub={gps ? `max ${show(x.altMax)} m · ${show(x.speedMax, 1)} km/h` : ''} />
              </div>
            </Cell>
            <Cell title="Channel monitor" aside={snap.rc ? 'microseconds, centre 1500' : 'no RC frames'}><ChannelMonitor us={snap.rc?.us} /></Cell>
            <Cell title="Link trend"><LinkTrend hist={snap.linkHist} /></Cell>
          </div>
        </>
      ))}

      {tab === 'params' && (
        <SplitPane initial={0.24} min={200}
          left={(
            <div className="flex min-h-0 flex-col border border-slate-800 bg-slate-950 @md:flex-1">
              <h3 className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <span>Devices ({devices.length})</span>
                <ToolbarButton icon={Search} label="Ping" onClick={ping} disabled={!isConnected || reading || !!sample} title={sample ? SAMPLE_REASON : 'Send a device ping'} />
              </h3>
              <ul>
                {devices.map((d) => (
                  <li key={d.address}>
                    <button type="button" onClick={() => selectDevice(d.address)} disabled={reading} aria-pressed={d.address === addr}
                      className={`block w-full border-b border-l-2 border-b-slate-800 px-2 py-1.5 text-left disabled:opacity-60 ${d.address === addr ? 'border-l-pink-400 bg-pink-500/10' : 'border-l-transparent hover:bg-slate-900'}`}>
                      <span className="block truncate text-sm font-bold text-slate-50">{d.name || 'Unnamed device'}</span>
                      <span className="block text-xs text-slate-300">{hex2(d.address)} {ADDRESS_NAMES[d.address] || 'unknown'}</span>
                      <span className="block text-xs text-slate-300">{d.paramCount} params · v{d.paramVersion} · fw {d.firmwareId.toString(16)}</span>
                      <span className="block text-xs text-slate-300">serial {d.serial} · hw {d.hardwareId.toString(16)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {devices.length === 0 && (
                <p className="p-2 text-xs leading-relaxed text-slate-300">
                  {pingCount ? `${pingCount} ping(s) sent, no answer yet. ` : ''}Devices answer a ping with a device info frame (0x29). Connect the port, then press Ping.
                </p>
              )}
            </div>
          )}
          right={(
            <div className="flex min-h-[18rem] flex-1 flex-col border border-slate-800 bg-slate-950">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-2 py-1">
                <b className="text-xs uppercase tracking-wider text-slate-100">{selected ? selected.name || 'Unnamed device' : 'Parameters'}</b>
                {reading && <span className="text-xs font-bold text-amber-300">reading {readProgress} / {selected?.paramCount}</span>}
                <span className="ml-auto flex flex-wrap items-center gap-1.5">
                  <label className={LABEL}><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> show hidden</label>
                  <ToolbarButton icon={RotateCcw} label="Re-read" onClick={readAll} disabled={!selected || !params.size || reading || !isConnected || !!sample} title={sample ? SAMPLE_REASON : 'Read every parameter again'} />
                  <ToolbarButton icon={Download} label="Save JSON" onClick={exportParams} disabled={!selected || !params.size || reading} title="Record of the values read" />
                </span>
              </div>
              {writeMsg && <p role="status" className="border-b border-slate-800 px-2 py-1 text-xs text-amber-300">{writeMsg}</p>}
              <div className="min-h-0 flex-1 overflow-auto">
                {params.size === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-300">
                    {selected ? 'Press Read all parameters to list them here.' : 'Ping devices and select one to browse its parameters.'}
                  </p>
                ) : (
                  <ParamTree
                    rows={paramTree(params, { showHidden, collapsed })}
                    collapsed={collapsed}
                    onToggle={(n) => setCollapsed((c) => { const next = new Set(c); if (!next.delete(n)) next.add(n); return next; })}
                    drafts={drafts}
                    onDraft={(n, v) => setDrafts((d) => ({ ...d, [n]: v }))}
                    onWrite={writeParam}
                    disabled={reading || !!sample || !isConnected}
                    reason={sample ? SAMPLE_REASON : ''}
                  />
                )}
              </div>
              {paramErrors.size > 0 && !sample && (
                <div className="max-h-24 overflow-auto border-t border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs text-rose-300">
                  {Array.from(paramErrors.entries()).map(([n, msg]) => <div key={n}>parameter {n}: {msg}</div>)}
                </div>
              )}
              <p className="border-t border-slate-800 px-2 py-1 text-xs text-slate-300">
                Read one at a time with a timeout and retries. Writes ask for confirmation, then read the value back.
              </p>
            </div>
          )}
        />
      )}

      {tab === 'log' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <label className={LABEL}><input type="checkbox" checked={hideRc} onChange={(e) => setHideRc(e.target.checked)} /> hide RC channel frames</label>
            <label className={LABEL}>Type
              <select aria-label="Frame type filter" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={FIELD}>
                <option value="">All</option>
                {Array.from(new Set(snap.log.map((e) => e.type))).sort((a, b) => a - b).map((t) => <option key={t} value={t}>{frameName(t)}</option>)}
              </select>
            </label>
            <span className="text-xs text-slate-300">{snap.log.length} kept (last {LOG_LIMIT}, plus the newest RC frames)</span>
            <span className="ml-auto flex gap-1.5">
              <ToolbarButton icon={Trash2} label="Clear" onClick={clearLog} />
              <ToolbarButton icon={Download} label="Download .txt" onClick={exportLog} disabled={snap.log.length === 0} />
            </span>
          </div>
          <FrameLog log={snap.log} hideRc={hideRc} typeFilter={typeFilter} />
          <p className="shrink-0 text-xs text-slate-300">Received frames are listed after the CRC check; bad ones are only counted. TX rows are frames this tool sent.</p>
        </>
      )}
    </ProductShell>
  );
}
