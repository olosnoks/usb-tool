import React, { useState, useEffect, useRef, useMemo } from 'react';
import { FileText, FlaskConical, Gauge as GaugeIcon, Play, Plug, Search, Square, Trash2, Wand2, X } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useSerial } from '../../context/SerialContext';
import {
  CAN_BAUD_RATES,
  CAN_FD_DATA_RATES,
  parseSlcanFrame,
  buildSlcanFrame,
  buildSlcanOpenSequence,
  createSlcanClock,
  autoDetectBitrate,
  isSlcanError,
  SlcanLineReader,
  ObdOverSlcan
} from '../../utils/canBusDriver';
import {
  parseDbc,
  compileIdFilter,
  toCandumpLog,
  parseCandumpLog,
  toCsv,
  replayFrames,
  IsoTpChannel,
  UdsClient,
  UDS_DIDS,
  UdsDeclinedError,
  formatDidValue,
  OBD_PID_TABLE,
  buildJ1939Request
} from '../../utils/canTools';
import {
  hexBytes, frameKey, parseHexBytes, txFrame, accumulateById, busStats, parseSlcanStatus,
  SLCAN_STATUS_BITS, signalSeries, reassembleJ1939
} from '../../utils/canBusAnalysis';
import {
  SAMPLE_BITRATE_CODE, SAMPLE_DBC, SAMPLE_DBC_NAME, SAMPLE_OBD, SAMPLE_UDS_LOG, sampleFrames
} from '../../data/samples/can-busSample';
import { confirmAction } from '../../utils/sessionLog';
import { Check, FIELD, KEY, LABEL } from './canBus/shared';
import { TraceView, ByIdView, Inspector, SignalsView } from './canBus/monitorViews';
import { TransmitView, LogView, J1939View } from './canBus/panels';
import { ObdView, UdsView } from './canBus/diagViews';

const MAX_LOG = 200000;
const TRACE_CAP = 5000;
const TRACE_SHOWN = 300;
const download = (text, name, type = 'text/plain') => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const TABS = [
  ['trace', 'Trace'],
  ['sniffer', 'By ID'],
  ['signals', 'Signals'],
  ['transmit', 'Transmit'],
  ['log', 'Log & replay'],
  ['obd2', 'OBD-II'],
  ['uds', 'UDS'],
  ['j1939', 'J1939']
];
const SAMPLE_REASON = 'the sample vehicle is loaded. Exit the sample to use hardware.';
const EMPTY_OBD = { rpm: null, speed: null, temp: null, load: null, throttle: null, voltage: null };
const UDS_FIELDS = {
  tx: '7E0', rx: '7E8', extended: false, testerPresent: false, did: 'F190', raw: '22 F1 90',
  routineId: 'FF00', routineType: 1, routineOpt: '', writeDid: 'F190', writeData: '',
  secLevel: '01', seed: '', key: '', memAddr: '', memSize: '16', commType: '00', dtcSetting: '02'
};
const newTxRow = (key, over = {}) => ({ key, id: '123', ext: false, rtr: false, rtrDlc: 0, fd: false, brs: true, data: '11 22 33 44 55 66 77 88', interval: 100, ...over });
const OBD_POLL = [
  ['rpm', 0x0c, (b) => Math.round(((b[0] * 256) + b[1]) / 4)],
  ['speed', 0x0d, (b) => b[0]],
  ['temp', 0x05, (b) => b[0] - 40],
  ['load', 0x04, (b) => Number(((b[0] * 100) / 255).toFixed(1))],
  ['throttle', 0x11, (b) => Number(((b[0] * 100) / 255).toFixed(1))],
  ['voltage', 0x42, (b) => Number((((b[0] * 256) + b[1]) / 1000).toFixed(2))]
];

/** The status lamp for the current state. SAMPLE wins over everything. */
export function canLamp({ sample, lost, connected, detecting, transmitting, capturing, listenOnly, fault }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!connected) return { state: 'offline', label: lost ? 'Adapter lost' : 'No adapter' };
  if (detecting) return { state: 'busy', label: 'Detecting rate' };
  if (fault) return { state: 'error', label: 'Bus errors' };
  if (transmitting) return { state: 'busy', label: 'Transmitting' };
  if (capturing) return { state: 'ready', label: listenOnly ? 'Listen-only' : 'Bus on' };
  return { state: 'idle', label: 'Channel closed' };
}

/** Everything the sample vehicle puts on screen. */
function sampleState() {
  const trace = sampleFrames().map((f, seq) => ({ ...f, seq }));
  return { trace, messages: accumulateById({}, trace), dbc: parseDbc(SAMPLE_DBC) };
}

function Lamp({ label, on, unknown }) {
  return (
    <span className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-300" data-lamp={label} data-on={on || undefined}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${on ? 'bg-rose-400 shadow-[0_0_8px_2px] shadow-rose-400/70' : unknown ? 'border border-slate-500' : 'bg-emerald-500/60'}`} />
      {label}
    </span>
  );
}

/** initialMode picks the tab; initialSample exists for tests and deep links. */
export default function CanBusWorkbench({ initialMode = 'trace', initialSample = false }) {
  const { isConnected, sendString, addLog, subscribeRx, connect } = useSerial();

  const [boot] = useState(() => (initialSample ? sampleState() : null));
  const [sample, setSample] = useState(initialSample);
  const sampleRef = useRef(sample);
  sampleRef.current = sample;

  const [mode, setMode] = useState(initialMode);
  const [canBaud, setCanBaud] = useState('S6'); // 500 kbps (standard automotive)
  const [isSniffing, setIsSniffing] = useState(false);
  const [notice, setNotice] = useState('');
  const [lost, setLost] = useState(false);

  // Capture: a rolling trace and the by-ID table.
  const [trace, setTrace] = useState(boot?.trace || []);
  const [messages, setMessages] = useState(boot?.messages || {});
  const [source, setSource] = useState(initialSample ? 'sample' : 'live');
  const [selected, setSelected] = useState(initialSample ? '192' : null);
  const [signalKey, setSignalKey] = useState(null);
  const [follow, setFollow] = useState(true);
  const [idFilter, setIdFilter] = useState('');
  const [changedOnly, setChangedOnly] = useState(false);
  const [dbc, setDbc] = useState(boot?.dbc || null);
  const [dbcName, setDbcName] = useState(initialSample ? SAMPLE_DBC_NAME : '');
  const userDbcRef = useRef({ dbc: null, name: '' });
  const dbcInput = useRef(null);
  const seqRef = useRef(100000);

  // Transmit list
  const [txRows, setTxRows] = useState(() => [newTxRow(1)]);
  const [cyclic, setCyclic] = useState({}); // row key -> true
  const [sent, setSent] = useState({});
  const txKeyRef = useRef(1);
  const txRowsRef = useRef(txRows);
  txRowsRef.current = txRows;

  // Channel options: listen-only never transmits or ACKs; FD and timestamps need adapter firmware support.
  const [listenOnly, setListenOnly] = useState(false);
  const [fdRate, setFdRate] = useState('');           // '' = classic CAN only
  // Adapter firmware dialect. Lawicel / CANable 1.x slcan: listen-only is 'L', timestamps 'Z1', no FD.
  // CANable 2.0 (canable2-fw): listen-only is 'M1' (silent), no 'L'/'Z1', FD via 'Y2'/'Y5'.
  const [adapter, setAdapter] = useState('lawicel');
  const isCanable2 = adapter === 'canable2';
  const [hwTimestamps, setHwTimestamps] = useState(false);
  const [pollStatus, setPollStatus] = useState(false);
  const [statusFlags, setStatusFlags] = useState(null); // null = the adapter has not reported
  const [errors, setErrors] = useState({ rejected: 0, bad: 0 });
  const [detecting, setDetecting] = useState(false);
  const detectRef = useRef(null);                     // { frames, errors } while auto-detecting
  const clockRef = useRef(createSlcanClock());
  const anchorRef = useRef(null);                     // wall time of adapter timestamp 0
  const listenOnlyRef = useRef(false);
  listenOnlyRef.current = listenOnly;

  // J1939
  const [j1939Pgn, setJ1939Pgn] = useState('65262');
  const [j1939Da, setJ1939Da] = useState('FF');
  const [j1939Sa, setJ1939Sa] = useState('F9');

  // OBD-II. null = not read yet, 'n/a' = the car doesn't support that PID.
  const [obdValues, setObdValues] = useState(initialSample ? SAMPLE_OBD.values : EMPTY_OBD);
  const [obdLive, setObdLive] = useState(false);
  const [dtcs, setDtcs] = useState(initialSample ? SAMPLE_OBD.dtcs : []);
  const [isScanningDtcs, setIsScanningDtcs] = useState(false);
  const [dtcStatus, setDtcStatus] = useState(initialSample ? SAMPLE_OBD.dtcStatus : null);
  const [vin, setVin] = useState(initialSample ? SAMPLE_OBD.vin : null);
  const [ecus, setEcus] = useState(initialSample ? SAMPLE_OBD.ecus : null);
  const [pidTable, setPidTable] = useState(initialSample ? SAMPLE_OBD.pids : null); // [{ pid, name, value, unit }]
  const [obdBusy, setObdBusy] = useState('');

  // Recording / replay
  const [recording, setRecording] = useState(false);
  const [logCount, setLogCount] = useState(0);
  const [replay, setReplay] = useState(null); // { done, total }
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayLoop, setReplayLoop] = useState(false);
  const [loadedLog, setLoadedLog] = useState(null); // { name, frames }
  const logRef = useRef([]);
  const recordingRef = useRef(false);
  recordingRef.current = recording;
  const replayStopRef = useRef(null);
  const logInput = useRef(null);

  // UDS
  const [uds, setUds] = useState(UDS_FIELDS);
  const setUdsField = (field, value) => setUds((prev) => ({ ...prev, [field]: value }));
  const [udsLog, setUdsLog] = useState(initialSample ? SAMPLE_UDS_LOG : []);
  const [udsBusy, setUdsBusy] = useState('');
  const udsBusyRef = useRef('');
  udsBusyRef.current = udsBusy;
  const udsRef = useRef(null); // { tp, uds, key }

  const sendRef = useRef(sendString);
  sendRef.current = sendString;
  const sniffingRef = useRef(false);
  sniffingRef.current = isSniffing;
  const pendingFramesRef = useRef([]);
  const slcanReaderRef = useRef(new SlcanLineReader());

  // Every frame, received or sent by us, goes through ingest().
  const ingest = (frames, { tx = false } = {}) => {
    for (const f of frames) {
      const frame = { ...f, t: f.t ?? Date.now(), tx, seq: seqRef.current++ };
      if (recordingRef.current && logRef.current.length < MAX_LOG) logRef.current.push(frame);
      if (!tx) {
        obdRef.current.onFrame(f);
        udsRef.current?.tp.onFrame(f);
      }
      if (sniffingRef.current) pendingFramesRef.current.push(frame);
    }
  };

  // One CAN frame onto the bus.
  const sendFrame = (f) => {
    if (sampleRef.current) throw new Error(`Nothing is sent while ${SAMPLE_REASON}`);
    if (listenOnlyRef.current) throw new Error('The channel is open listen-only, so nothing can be sent. Turn listen-only off and restart the capture.');
    const frame = { ...f, dlc: f.rtr ? (f.dlc ?? 0) : f.data.length, t: Date.now() };
    const line = buildSlcanFrame(frame.id, frame.data, frame.isExtended, { rtr: !!f.rtr, fd: !!f.fd, brs: !!f.brs, dlc: frame.dlc });
    sendRef.current(line, '');
    ingest([frame], { tx: true });
    return line.trim();
  };

  const obdRef = useRef(null);
  if (!obdRef.current) obdRef.current = new ObdOverSlcan((line) => sendFrame(parseSlcanFrame(line)));

  const clearCapture = () => {
    pendingFramesRef.current = [];
    setTrace([]);
    setMessages({});
    setErrors({ rejected: 0, bad: 0 });
    setStatusFlags(null);
  };

  // Table updates are batched every 100 ms.
  useEffect(() => {
    const flush = setInterval(() => {
      const batch = pendingFramesRef.current;
      if (batch.length) {
        pendingFramesRef.current = [];
        setTrace((prev) => prev.concat(batch).slice(-TRACE_CAP));
        const rx = batch.filter((f) => !f.tx);
        if (rx.length) setMessages((prev) => accumulateById(prev, rx));
      }
      if (recordingRef.current) setLogCount(logRef.current.length);
    }, 100);
    return () => clearInterval(flush);
  }, []);

  // Real adapter: SLCAN lines from the serial stream.
  useEffect(() => {
    if (!isConnected || !subscribeRx) return undefined;
    const reader = slcanReaderRef.current;
    const dec = new TextDecoder();
    const unsub = subscribeRx((bytes) => {
      if (sampleRef.current) return;
      const frames = [];
      let rejected = 0;
      let bad = 0;
      for (const line of reader.push(dec.decode(bytes, { stream: true }))) {
        const f = parseSlcanFrame(line);
        if (detectRef.current) {                      // bit-rate probe: only count what the bus gives us
          if (f) detectRef.current.frames++; else if (line.trim()) detectRef.current.errors++;
          continue;
        }
        if (f) {
          const hwMs = clockRef.current(f.timestamp);
          const now = Date.now();
          if (hwMs != null && anchorRef.current === null) anchorRef.current = now - hwMs;
          frames.push({ ...f, hwMs, t: hwMs != null ? anchorRef.current + hwMs : now });
          continue;
        }
        const flags = parseSlcanStatus(line);
        if (flags !== null) setStatusFlags(flags);
        else if (isSlcanError(line)) rejected++;
        else if (sniffingRef.current && /^[tTrRdDbB]/.test(line)) bad++;
      }
      if (rejected || bad) setErrors((prev) => ({ rejected: prev.rejected + rejected, bad: prev.bad + bad }));
      if (frames.length) ingest(frames);
    });
    return () => { unsub(); pendingFramesRef.current = []; };
  }, [isConnected, subscribeRx]);

  const stopAllTransmit = () => {
    setCyclic({});
    replayStopRef.current?.();
    replayStopRef.current = null;
    setReplay(null);
    setUdsField('testerPresent', false);
  };

  // Adapter unplugged or disconnected: stop everything that talks to it.
  const wasConnected = useRef(isConnected);
  useEffect(() => {
    if (wasConnected.current && !isConnected) {
      setLost(true);
      setIsSniffing(false);
      sniffingRef.current = false;
      setObdLive(false);
      setRecording(false);
      setDetecting(false);
      stopAllTransmit();
    }
    if (isConnected) setLost(false);
    wasConnected.current = isConnected;
  }, [isConnected]);

  // Lawicel "F": ask the adapter for its error flags once a second.
  useEffect(() => {
    if (!pollStatus || isCanable2 || !isSniffing || !isConnected) return undefined;
    const t = setInterval(() => { sendRef.current('F', '\r'); }, 1000);
    return () => clearInterval(t);
  }, [pollStatus, isCanable2, isSniffing, isConnected]);

  // Live gauges: poll mode 01 PIDs one after another while enabled.
  useEffect(() => {
    if (!obdLive || !isConnected || mode !== 'obd2') return undefined;
    let stopped = false;
    (async () => {
      if (!sniffingRef.current) await startSniffing();
      while (!stopped) {
        for (const [key, pid, parse] of OBD_POLL) {
          if (stopped) return;
          let v;
          try { const b = await obdRef.current.readPid(pid); v = b ? parse(b) : 'n/a'; } catch (e) { v = 'n/a'; }
          if (!stopped) setObdValues((prev) => ({ ...prev, [key]: v }));
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    })();
    return () => { stopped = true; };
  }, [obdLive, isConnected, mode]);

  // Cyclic transmit: one timer per running row; the row is read at each tick so edits apply.
  const cyclicPlan = txRows.filter((r) => cyclic[r.key]).map((r) => `${r.key}:${Math.max(5, Number(r.interval) || 100)}`).join(',');
  useEffect(() => {
    if (!cyclicPlan) return undefined;
    const timers = cyclicPlan.split(',').map((entry) => {
      const [key, ms] = entry.split(':').map(Number);
      return setInterval(() => {
        const row = txRowsRef.current.find((r) => r.key === key);
        if (row && !transmit(row)) setCyclic((prev) => { const next = { ...prev }; delete next[key]; return next; });
      }, ms);
    });
    return () => timers.forEach(clearInterval);
  }, [cyclicPlan, fdRate]);

  // UDS TesterPresent keep-alive (every 2 s) so non-default sessions don't time out.
  useEffect(() => {
    if (!uds.testerPresent || !isConnected) return undefined;
    const t = setInterval(() => {
      if (udsBusyRef.current) return;
      udsChannel().tp.sendMessage([0x3e, 0x80]).catch(() => {}); // suppress-positive-response bit
    }, 2000);
    return () => clearInterval(t);
  }, [uds.testerPresent, uds.tx, uds.rx, uds.extended, isConnected]);

  useEffect(() => () => replayStopRef.current?.(), []);

  // SLCAN: close, set bitrate, open (listen + transmit).
  const openChannel = async () => {
    clockRef.current = createSlcanClock();
    anchorRef.current = null;
    const seq = buildSlcanOpenSequence({ baudCode: canBaud, mode: listenOnly ? (isCanable2 ? 'silent' : 'listen') : 'normal', timestamps: hwTimestamps && !isCanable2, fdRateCode: isCanable2 ? (fdRate || null) : null });
    for (const cmd of seq) await sendString(cmd, '\r');
    return seq;
  };

  const startSniffing = async () => {
    if (sampleRef.current) return false;
    if (!isConnected) { setNotice('Connect the SLCAN adapter (CANable / Candlelight) over serial first.'); return false; }
    const seq = await openChannel();
    const rate = (CAN_BAUD_RATES.find((r) => r.code === canBaud) || {}).label || canBaud;
    addLog(`[CAN BUS] SLCAN channel opened at ${rate} (${seq.join(' ')}).`, 'sys');
    if (source !== 'live') { clearCapture(); setSource('live'); }
    setStatusFlags(null);
    setIsSniffing(true);
    sniffingRef.current = true;
    return true;
  };

  const ensureBus = async () => {
    if (sniffingRef.current) return true;
    return startSniffing();
  };

  // Listen-only sweep over the common bit rates; nothing is transmitted.
  const handleAutoDetect = async () => {
    if (!isConnected) { setNotice('Connect the SLCAN adapter first.'); return; }
    setDetecting(true);
    setNotice('Listening at each bit rate (listen-only, nothing is sent)...');
    try {
      if (sniffingRef.current) { setIsSniffing(false); sniffingRef.current = false; }
      const probe = async (code) => {
        detectRef.current = { frames: 0, errors: 0 };
        await sendString('C', '\r');
        await sendString(code, '\r');
        // silent open in this adapter's dialect: CANable 2.0 uses M1 + O, Lawicel uses L
        if (isCanable2) { await sendString('M1', '\r'); await sendString('O', '\r'); }
        else await sendString('L', '\r');
        await new Promise((r) => setTimeout(r, 700));
        const res = detectRef.current;
        detectRef.current = null;
        await sendString('C', '\r');
        return res;
      };
      const r = await autoDetectBitrate(probe);
      if (r.code) {
        setCanBaud(r.code);
        const label = (CAN_BAUD_RATES.find((b) => b.code === r.code) || {}).label || r.code;
        setNotice(`Heard clean frames at ${label}. Bit rate set; press Start capture.`);
        addLog(`[CAN BUS] Auto-detect: ${label} (${r.code}).`, 'sys');
      } else {
        setNotice('No frames heard at 500/250/1000/125/100 kbps. Check the wiring, termination and that something is transmitting on the bus.');
      }
    } catch (e) {
      setNotice(`Auto-detect failed: ${e.message}`);
    } finally {
      detectRef.current = null;
      setDetecting(false);
    }
  };

  const stopSniffing = async () => {
    setIsSniffing(false);
    sniffingRef.current = false;
    setObdLive(false);
    stopAllTransmit();
    if (isConnected) {
      await sendString('C', '\r');
      addLog('[CAN BUS] SLCAN channel closed (C).', 'sys');
    }
  };

  // --- Transmit ---------------------------------------------------------------

  const txBlocked = sample ? SAMPLE_REASON
    : !isConnected ? 'no adapter is connected.'
      : listenOnly ? 'the channel is set to listen-only.'
        : !isSniffing ? 'the channel is closed. Start the capture first.' : '';

  const transmit = (row) => {
    try {
      if (!sniffingRef.current) throw new Error('The channel is closed. Start the capture first.');
      const line = sendFrame(txFrame(row, { fdRate })); // throws for payloads the frame type cannot carry
      setSent((prev) => ({ ...prev, [row.key]: (prev[row.key] || 0) + 1 }));
      return line;
    } catch (e) {
      setNotice(e.message);
      return null;
    }
  };

  const sendOnce = (row) => {
    const line = transmit(row);
    if (line) { addLog(`[CAN TX] ${line}`, 'tx'); setNotice(''); }
  };

  const toggleCyclic = (row) => {
    if (cyclic[row.key]) { setCyclic((prev) => { const next = { ...prev }; delete next[row.key]; return next; }); return; }
    if (transmit(row)) setCyclic((prev) => ({ ...prev, [row.key]: true }));
  };

  // --- OBD-II ---------------------------------------------------------------

  const obdRun = async (busy, fn) => {
    if (sample) return;
    setObdBusy(busy);
    try {
      if (!(await ensureBus())) return;
      await fn();
    } catch (e) {
      setNotice(e.message);
    } finally {
      setObdBusy('');
    }
  };

  const toggleLive = () => {
    if (sample) return;
    if (!isConnected) { setNotice('Connect the SLCAN adapter over serial first.'); return; }
    setObdLive((v) => !v);
  };

  const handleReadDtcs = async () => {
    if (sample) return;
    setIsScanningDtcs(true);
    try {
      if (!(await ensureBus())) return;
      const rows = [];
      const answered = new Set();
      for (const [service, status] of [[0x03, 'Stored'], [0x07, 'Pending'], [0x0a, 'Permanent']]) {
        const r = await obdRef.current.readDtcs(service);
        r.ecus.forEach((e) => answered.add(e));
        rows.push(...r.dtcs.map((code) => ({ code, status })));
      }
      setDtcs(rows);
      const ids = [...answered];
      setDtcStatus(ids.length
        ? `${ids.length} ECU${ids.length === 1 ? '' : 's'} answered (${ids.map((e) => '0x' + e.toString(16).toUpperCase()).join(', ')}).`
        : 'No ECU answered. Check the ignition, the CAN bitrate and the OBD-II wiring.');
      addLog(`[OBD-II] Modes 03/07/0A: ${ids.length} ECU(s), ${rows.length} code(s)`, 'sys');
    } catch (e) {
      setDtcStatus(`Read failed: ${e.message}`);
    } finally {
      setIsScanningDtcs(false);
    }
  };

  const handleClearDtcs = async () => {
    if (sample) return;
    if (!confirmAction('Send OBD-II mode 04 to clear stored trouble codes and freeze-frame data on this vehicle?')) return;
    setIsScanningDtcs(true);
    try {
      const { confirmed, refused } = await obdRef.current.clearDtcs();
      const hex = (ids) => ids.map((e) => '0x' + e.toString(16).toUpperCase()).join(', ');
      if (confirmed.length) setDtcs((prev) => prev.filter((d) => d.status === 'Permanent'));
      const msg = confirmed.length
        ? `Cleared by ${hex(confirmed)}${refused.length ? `; refused by ${hex(refused)} (engine running or not supported)` : ''}.`
        : refused.length ? `Refused by ${hex(refused)} (usually: turn the engine off, ignition on).` : 'No ECU answered the clear request.';
      setDtcStatus(msg);
      addLog(`[OBD-II] Mode 04: ${msg}`, 'sys');
    } catch (e) {
      setDtcStatus(`Clear failed: ${e.message}`);
    } finally {
      setIsScanningDtcs(false);
    }
  };

  const handleReadInfo = () => obdRun('info', async () => {
    setVin((await obdRef.current.readVin()) || 'not reported');
    setEcus(await obdRef.current.readEcuInfo());
  });

  const handleScanPids = () => obdRun('pids', async () => {
    const pids = await obdRef.current.supportedPids();
    const rows = [];
    for (const pid of pids) {
      const def = OBD_PID_TABLE[pid];
      if (!def) { rows.push({ pid, name: `PID 0x${pid.toString(16).toUpperCase()}`, value: 'supported', unit: '' }); continue; }
      let value;
      try { const b = await obdRef.current.readPid(pid); value = b ? def[2](b) : 'no answer'; } catch (e) { value = 'error'; }
      rows.push({ pid, name: def[0], value, unit: def[1] });
      setPidTable([...rows]);
    }
    setPidTable(rows);
    if (!pids.length) setNotice('No ECU answered the supported-PID request.');
  });

  // --- UDS ------------------------------------------------------------------

  const udsChannel = () => {
    const key = `${uds.tx}/${uds.rx}/${uds.extended}`;
    if (udsRef.current?.key !== key) {
      const tp = new IsoTpChannel((f) => sendFrame(f), { txId: parseInt(uds.tx, 16), rxId: parseInt(uds.rx, 16), extended: uds.extended, timeoutMs: 1500 });
      udsRef.current = { key, tp, uds: new UdsClient(tp, { confirm: (m) => confirmAction(m, 'CAN Bus') }) };
    }
    return udsRef.current;
  };

  const logUds = (dir, text, kind = 'info') => setUdsLog((prev) => [...prev.slice(-300), { dir, text, kind, time: new Date().toLocaleTimeString() }]);

  const runUds = async (label, fn) => {
    if (sample) return;
    if (!isConnected) { setNotice('Connect the SLCAN adapter first.'); return; }
    if (Number.isNaN(parseInt(uds.tx, 16)) || Number.isNaN(parseInt(uds.rx, 16))) { setNotice('Enter hex request and response IDs.'); return; }
    setUdsBusy(label);
    try {
      if (!(await ensureBus())) return;
      await fn(udsChannel().uds);
    } catch (e) {
      logUds('!', e.message, e instanceof UdsDeclinedError ? 'info' : 'error');
    } finally {
      setUdsBusy('');
    }
  };

  const needHex = (text, what) => {
    const b = parseHexBytes(text);
    if (!b.length) throw new Error(`Enter ${what} as hex bytes.`);
    return b;
  };
  const word = (text, message) => {
    const v = parseInt(text, 16);
    if (!/^[0-9a-f]{1,4}$/i.test(String(text).trim())) throw new Error(message);
    return v;
  };

  // Services that change the ECU ask for confirmation inside UdsClient; clear and reset ask here.
  const udsActions = {
    session: (type, name) => runUds('session', async (client) => {
      const r = await client.sessionControl(type);
      logUds('<', `${name} session active${r.p2Ms !== undefined ? ` (P2 ${r.p2Ms} ms, P2* ${r.p2StarMs} ms)` : ''}`, 'ok');
    }),
    ident: () => runUds('ident', async (client) => {
      logUds('>', 'Reading identification DIDs (F186-F19E)...');
      const rows = await client.readIdentification();
      if (!rows.length) logUds('<', 'The ECU refused every identification DID.', 'error');
      for (const r of rows) logUds('<', `${r.name} (0x${r.did.toString(16).toUpperCase()}): ${r.value}`, 'ok');
    }),
    readDid: () => runUds('did', async (client) => {
      const did = word(uds.did, 'A DID is 4 hex digits, e.g. F190.');
      const v = await client.readDid(did);
      logUds('<', `DID 0x${did.toString(16).toUpperCase()}${UDS_DIDS[did] ? ` (${UDS_DIDS[did]})` : ''}: ${formatDidValue(v)}  [${hexBytes(v)}]`, 'ok');
    }),
    dtcs: () => runUds('dtc', async (client) => {
      const r = await client.readDtcs(0xff);
      if (!r.dtcs.length) logUds('<', 'No DTCs stored.', 'ok');
      for (const d of r.dtcs) logUds('<', `${d.code} status 0x${d.status.toString(16).toUpperCase()} [${d.flags.join(', ') || 'none'}]`, 'ok');
    }),
    clear: () => {
      if (!confirmAction('Send UDS ClearDiagnosticInformation (0x14 FFFFFF) to this ECU?')) return;
      runUds('clear', async (client) => { await client.clearDtcs(); logUds('<', 'DTCs cleared.', 'ok'); });
    },
    reset: () => {
      if (!confirmAction('Send UDS ECUReset (hard reset) to this ECU? It restarts immediately.')) return;
      runUds('reset', async (client) => { await client.ecuReset(0x01); logUds('<', 'ECU accepted the hard reset.', 'ok'); });
    },
    raw: () => runUds('raw', async (client) => {
      const bytes = needHex(uds.raw, 'the request (e.g. 22 F1 90)');
      logUds('>', hexBytes(bytes));
      const r = await client.request(bytes);
      logUds('<', `${hexBytes(r)}${r.length > 3 ? `  "${formatDidValue(r.slice(3))}"` : ''}`, 'ok');
    }),
    routine: () => runUds('routine', async (client) => {
      const id = word(uds.routineId, 'A routine ID is 4 hex digits, e.g. FF00.');
      const type = Number(uds.routineType);
      const r = await client.routineControl(type, id, parseHexBytes(uds.routineOpt));
      logUds('<', `Routine 0x${id.toString(16).toUpperCase().padStart(4, '0')} ${['', 'started', 'stopped', 'results'][type]}${r.status.length ? `: ${hexBytes(r.status)}` : ''}`, 'ok');
    }),
    write: () => runUds('write', async (client) => {
      const did = word(uds.writeDid, 'A DID is 4 hex digits, e.g. F190.');
      const data = needHex(uds.writeData, 'the data to write');
      await client.writeDid(did, data);
      logUds('<', `DID 0x${did.toString(16).toUpperCase()} written (${data.length} bytes).`, 'ok');
    }),
    seed: () => runUds('seed', async (client) => {
      const level = parseInt(uds.secLevel, 16);
      const r = await client.requestSeed(level);
      setUdsField('seed', hexBytes(r.seed));
      logUds('<', r.unlocked ? `Level 0x${level.toString(16)} is already unlocked (seed is all zero).` : `Seed for level 0x${level.toString(16).toUpperCase()}: ${hexBytes(r.seed)}`, 'ok');
    }),
    sendKey: () => runUds('key', async (client) => {
      const level = parseInt(uds.secLevel, 16);
      const r = await client.sendKey(level, needHex(uds.key, 'the key you computed for this seed'));
      logUds('<', r.accepted ? `Security level 0x${level.toString(16).toUpperCase()} unlocked.` : 'The ECU did not accept the key.', r.accepted ? 'ok' : 'error');
    }),
    memRead: () => runUds('mem', async (client) => {
      const address = parseInt(uds.memAddr, 16);
      const size = parseInt(uds.memSize, 10);
      if (Number.isNaN(address)) throw new Error('Enter the start address in hex.');
      const bytes = await client.readMemory(address, size, { addressBytes: address > 0xffffffff ? 5 : 4 });
      logUds('<', `0x${address.toString(16).toUpperCase()} (${bytes.length} bytes): ${hexBytes(bytes)}`, 'ok');
    }),
    comm: (control) => runUds('comm', async (client) => {
      await client.communicationControl(control, parseInt(uds.commType, 16) || 0x01);
      logUds('<', `CommunicationControl ${control.toString(16).padStart(2, '0')} accepted.`, 'ok');
    }),
    dtcSetting: () => runUds('dtcset', async (client) => {
      const setting = parseInt(uds.dtcSetting, 16);
      await client.controlDtcSetting(setting);
      logUds('<', `DTC setting ${setting === 1 ? 'on' : setting === 2 ? 'off' : `0x${setting.toString(16)}`} accepted.`, 'ok');
    }),
    clearLog: () => setUdsLog([])
  };

  // --- J1939 ----------------------------------------------------------------

  const handleJ1939Request = async () => {
    try {
      const t = String(j1939Pgn).trim();
      const pgn = /^0x/i.test(t) ? parseInt(t, 16) : parseInt(t, 10);
      const da = parseInt(j1939Da, 16);
      const sa = parseInt(j1939Sa, 16);
      if (Number.isNaN(pgn)) throw new Error('Enter the PGN as a number (65262) or hex (0xFEEE).');
      if (Number.isNaN(da) || da > 0xff || Number.isNaN(sa) || sa > 0xff) throw new Error('Addresses are hex bytes, e.g. FF (all) and F9 (diagnostic tool).');
      if (!isConnected) throw new Error('Connect the SLCAN adapter first.');
      if (!(await ensureBus())) return;
      sendFrame(buildJ1939Request(pgn, { da, sa }));
      setNotice(`Requested PGN ${pgn} from ${da === 0xff ? 'all nodes' : `address ${da.toString(16).toUpperCase()}`}.`);
    } catch (e) {
      setNotice(e.message);
    }
  };

  // --- Logs -------------------------------------------------------------------

  const startRecording = async () => {
    if (!(await ensureBus())) return;
    logRef.current = [];
    setLogCount(0);
    setRecording(true);
    recordingRef.current = true;
  };

  const currentLogFrames = () => {
    if (sample) return trace;
    return loadedLog && !logRef.current.length ? loadedLog.frames : logRef.current;
  };

  const exportLog = (kind) => {
    const frames = currentLogFrames();
    if (!frames.length) { setNotice('Nothing recorded yet.'); return; }
    const stamp = `${sample ? 'SAMPLE-' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}`;
    if (kind === 'csv') download(toCsv(frames, dbc), `can-${stamp}.csv`, 'text/csv');
    else download(toCandumpLog(frames.filter((f) => !f.tx)), `can-${stamp}.log`);
  };

  const onLogFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const frames = parseCandumpLog(await file.text());
      if (sampleRef.current) exitSample();
      logRef.current = [];
      setLoadedLog({ name: file.name, frames });
      setNotice(`Loaded ${frames.length} frames from ${file.name}.`);
      // Opened from the empty state or another page: show it straight away.
      if (mode !== 'log' && !sniffingRef.current) showFrames(frames);
    } catch (err) {
      setNotice(`Could not read ${file.name}: ${err.message}`);
    }
  };

  const showFrames = (list) => {
    const frames = list.map((f) => ({ ...f, seq: f.seq ?? seqRef.current++ }));
    clearCapture();
    setTrace(frames.slice(-TRACE_CAP));
    setMessages(accumulateById({}, frames.filter((f) => !f.tx)));
    setSource('log');
    setMode('trace');
  };

  const viewLogInTrace = () => {
    if (sample) setMode('trace');
    else showFrames(currentLogFrames());
  };

  const startReplay = () => {
    const frames = currentLogFrames().filter((f) => !f.tx);
    if (!frames.length) { setNotice('Record or load a log first.'); return; }
    if (sample || !isConnected) { setNotice('Connect the SLCAN adapter to replay onto a bus.'); return; }
    if (listenOnly) { setNotice('Listen-only is on, so nothing can be replayed. Turn it off and restart the capture.'); return; }
    if (!confirmAction(`Transmit ${frames.length} recorded frames onto the CAN bus? Replaying traffic into a vehicle can trigger real actions.`)) return;
    ensureBus().then((ok) => {
      if (!ok) return;
      setReplay({ done: 0, total: frames.length });
      let failed = false;
      replayStopRef.current = replayFrames(frames, (f) => {
        if (failed) return;
        try {
          sendFrame({ id: f.id, isExtended: f.isExtended, data: f.data, rtr: f.rtr, fd: f.fd, brs: f.brs, dlc: f.dlc });
        } catch (e) {
          failed = true;
          setNotice(`Replay stopped: ${e.message}`);
          setTimeout(stopReplay, 0);
        }
      }, {
        speed: Number(replaySpeed) || 1,
        loop: replayLoop,
        onProgress: (done, total) => { if (done % 20 === 0 || done === total) setReplay({ done, total }); },
        onDone: () => { setReplay(null); replayStopRef.current = null; }
      });
    });
  };

  const stopReplay = () => { replayStopRef.current?.(); replayStopRef.current = null; setReplay(null); };

  const onDbcFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseDbc(await file.text());
      if (!parsed.messages.size) throw new Error('no BO_ messages found');
      setDbc(parsed);
      setDbcName(file.name);
      setNotice('');
    } catch (err) {
      setNotice(`Could not read ${file.name}: ${err.message}`);
    }
  };

  // --- Sample vehicle -----------------------------------------------------------

  const resetDiagnostics = (from) => {
    setObdValues(from ? from.values : EMPTY_OBD);
    setDtcs(from ? from.dtcs : []);
    setDtcStatus(from ? from.dtcStatus : null);
    setVin(from ? from.vin : null);
    setEcus(from ? from.ecus : null);
    setPidTable(from ? from.pids : null);
  };

  const enterSample = () => {
    const s = sampleState();
    userDbcRef.current = { dbc, name: dbcName };
    setRecording(false);
    sampleRef.current = true;
    clearCapture();
    setSample(true);
    setSource('sample');
    setTrace(s.trace);
    setMessages(s.messages);
    setDbc(s.dbc);
    setDbcName(SAMPLE_DBC_NAME);
    setCanBaud(SAMPLE_BITRATE_CODE);
    setSelected('192');
    resetDiagnostics(SAMPLE_OBD);
    setUdsLog(SAMPLE_UDS_LOG);
    setNotice('');
  };

  const exitSample = () => {
    sampleRef.current = false;
    setSample(false);
    setSource('live');
    clearCapture();
    setSelected(null);
    setDbc(userDbcRef.current.dbc);
    setDbcName(userDbcRef.current.name);
    resetDiagnostics(null);
    setUdsLog([]);
    setNotice('');
  };

  // --- Derived ------------------------------------------------------------------

  const filterFn = useMemo(() => {
    try { return { fn: compileIdFilter(idFilter), error: '' }; } catch (e) { return { fn: () => true, error: e.message }; }
  }, [idFilter]);

  // A live capture is measured against the clock; a sample or a log against its last frame.
  const lastT = trace.length ? trace[trace.length - 1].t : 0;
  const now = source === 'live' && isSniffing ? Date.now() : lastT;
  const byId = Object.values(messages)
    .filter((m) => filterFn.fn(m.id) && (!changedOnly || now - (m.lastChange || 0) < 2000))
    .sort((a, b) => Number(a.isExtended) - Number(b.isExtended) || a.id - b.id);
  const visibleTrace = trace.filter((f) => filterFn.fn(f.id)).slice(-TRACE_SHOWN);
  const rate = CAN_BAUD_RATES.find((r) => r.code === canBaud);
  const stats = busStats(trace, { bitrate: rate?.baud, fdBitrate: CAN_FD_DATA_RATES.find((r) => r.code === fdRate)?.baud, now });
  const series = useMemo(() => (mode === 'signals' ? signalSeries(trace, dbc) : []), [mode, trace, dbc]);
  const transfers = useMemo(() => (mode === 'j1939' ? reassembleJ1939(trace) : []), [mode, trace]);

  const hasData = trace.length > 0;
  const busBlocked = sample ? SAMPLE_REASON : !isConnected ? 'no adapter is connected.' : '';
  const logFrames = currentLogFrames();
  const lamp = canLamp({
    sample, lost, connected: isConnected, detecting,
    transmitting: !!replay || !!cyclicPlan, capturing: isSniffing, listenOnly,
    fault: statusFlags !== null && (statusFlags & 0xac) !== 0
  });
  const monitorTab = ['trace', 'sniffer', 'signals'].includes(mode);

  const actions = (
    <>
      {sample
        ? <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={exitSample} />
        : (
          <>
            <ToolbarButton
              variant={isConnected ? 'ghost' : 'primary'} icon={FlaskConical} label="Sample capture" onClick={enterSample}
              disabled={isSniffing} title={isSniffing ? 'Stop the capture first' : 'Explore with a made-up vehicle; nothing is sent'}
            />
            {isSniffing
              ? <ToolbarButton variant="primary" icon={Square} label="Stop capture" onClick={stopSniffing} />
              : <ToolbarButton variant={isConnected ? 'primary' : 'ghost'} icon={Play} label="Start capture" onClick={startSniffing} disabled={!isConnected || detecting} title={isConnected ? 'Open the CAN channel' : 'Connect the adapter first (Connect, top bar)'} />}
          </>
        )}
    </>
  );

  const locked = sample || isSniffing;
  const toolbar = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5" role="toolbar" aria-label="Adapter">
      <label className="flex items-center gap-1.5"><span className={LABEL}>Adapter</span>
        <select value={adapter} disabled={locked} onChange={(e) => { setAdapter(e.target.value); if (e.target.value !== 'canable2') setFdRate(''); }} className={FIELD} title="Adapter firmware: the two speak different SLCAN dialects">
          <option value="lawicel">SLCAN (Lawicel / CANable 1.x)</option>
          <option value="canable2">CANable 2.0 (FD firmware)</option>
        </select>
      </label>
      <label className="flex items-center gap-1.5"><span className={LABEL}>Bitrate</span>
        <select value={canBaud} disabled={locked} onChange={(e) => setCanBaud(e.target.value)} className={`${FIELD} font-bold !text-pink-300`}>
          {CAN_BAUD_RATES.map((b) => <option key={b.code} value={b.code} title={b.label}>{b.label.split(' (')[0]}</option>)}
        </select>
      </label>
      {isCanable2 && (
        <select aria-label="CAN FD data rate" value={fdRate} disabled={locked} onChange={(e) => setFdRate(e.target.value)} className={FIELD} title="CAN FD data-phase rate (Y2 / Y5 in canable2-fw)">
          <option value="">Classic CAN</option>
          {CAN_FD_DATA_RATES.map((r) => <option key={r.code} value={r.code}>FD: {r.label}</option>)}
        </select>
      )}
      <button type="button" className={KEY} onClick={handleAutoDetect} disabled={detecting || locked || !isConnected} title="Listen-only sweep over 500/250/1000/125/100 kbps">
        <Wand2 className="h-3.5 w-3.5" /> {detecting ? 'Listening...' : 'Auto-detect'}
      </button>
      <ToolbarSeparator />
      <Check label="listen-only" checked={listenOnly} disabled={locked} onChange={setListenOnly} title={isCanable2 ? 'Open in silent mode (M1): the adapter never transmits or ACKs' : 'Open with L: the adapter never transmits or ACKs, so it cannot disturb the bus'} />
      {!isCanable2 && (
        <>
          <Check label="HW timestamps" checked={hwTimestamps} disabled={locked} onChange={setHwTimestamps} title="Z1: the adapter appends a millisecond timestamp to each received frame" />
          <Check label="status flags" checked={pollStatus} disabled={sample} onChange={setPollStatus} title="Ask the adapter for its error flags (F) once a second. Not every firmware answers." />
        </>
      )}
    </div>
  );

  const footer = (
    <>
      <span>{rate?.label.split(' (')[0]}{fdRate ? ` / FD ${CAN_FD_DATA_RATES.find((r) => r.code === fdRate)?.baud / 1e6} Mbps` : ''}</span>
      <span>{trace.length} frames in trace{source === 'log' ? ` from ${loadedLog?.name || 'log'}` : source === 'sample' ? ' (sample)' : ''}</span>
      <span>DBC: {dbcName || 'none'}</span>
      {recording && <span className="font-bold text-rose-300">REC {logCount}</span>}
    </>
  );

  const emptyText = isSniffing ? 'Channel open. Waiting for frames.' : 'No frames match the filter.';
  const needData = monitorTab && !hasData && !isSniffing;

  return (
    <ProductShell
      title="CAN Scanner" subtitle="CAN analyzer and OBD-II / UDS scan tool for SLCAN adapters"
      icon={GaugeIcon} accent="pink" surface="grid" brand="CAN-SCAN"
      status={lamp} actions={actions} toolbar={toolbar} footer={footer}
    >
      {sample && (
        <DemoBanner className="shrink-0 !py-1.5">Sample capture from a made-up vehicle. Nothing comes from a bus, and nothing can be sent.</DemoBanner>
      )}
      {notice && (
        <div role="alert" className="flex shrink-0 items-start justify-between gap-2 rounded border border-pink-500/40 bg-pink-500/10 px-2 py-1 text-xs text-slate-100">
          <span>{notice}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded border border-slate-800 bg-slate-950 px-3 py-1.5" data-testid="can-meters">
        <span className="flex items-center gap-2" title="Estimated from frame lengths over the last second; stuff bits are not counted">
          <span className={LABEL}>Bus load</span>
          <span aria-hidden="true" className="h-2.5 w-28 overflow-hidden rounded-sm bg-slate-800">
            <span className={`block h-full ${stats.load > 70 ? 'bg-rose-400' : 'bg-pink-400'}`} style={{ width: `${stats.load}%` }} />
          </span>
          <b className="w-12 text-right text-sm tabular-nums text-slate-100">{stats.load.toFixed(1)}%</b>
        </span>
        <span className="flex items-baseline gap-1.5"><b className="text-sm tabular-nums text-slate-100">{stats.fps}</b><span className="text-xs text-slate-300">frames/s</span></span>
        <span className="flex items-baseline gap-1.5"><b className="text-sm tabular-nums text-slate-100">{Object.keys(messages).length}</b><span className="text-xs text-slate-300">IDs</span></span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {SLCAN_STATUS_BITS.filter(([bit]) => [2, 3, 5, 7].includes(bit)).map(([bit, label]) => (
            <Lamp key={bit} label={label} unknown={statusFlags === null} on={statusFlags !== null && !!(statusFlags & (1 << bit))} />
          ))}
          <span className={`text-xs ${errors.rejected ? 'font-bold text-rose-300' : 'text-slate-300'}`}>Rejected {errors.rejected}</span>
          <span className={`text-xs ${errors.bad ? 'font-bold text-rose-300' : 'text-slate-300'}`}>Bad lines {errors.bad}</span>
        </span>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700">
        <div role="tablist" className="flex flex-wrap">
          {TABS.map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
              className={`-mb-px border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wide ${mode === id ? 'border-pink-400 text-pink-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {monitorTab && (
            <label className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
              <input aria-label="ID filter" placeholder="IDs: 0C0, 200-2FF, !7DF" value={idFilter} onChange={(e) => setIdFilter(e.target.value)} title={filterFn.error || 'Comma-separated hex IDs or ranges; prefix ! to hide'} className={`${FIELD} w-52 !pl-7 ${filterFn.error ? '!border-rose-500' : ''}`} />
            </label>
          )}
          {mode === 'trace' && <Check label="follow" checked={follow} onChange={setFollow} />}
          {mode === 'sniffer' && <Check label="changing only" checked={changedOnly} onChange={setChangedOnly} />}
          <button type="button" className={KEY} onClick={() => dbcInput.current?.click()} disabled={sample} title={sample ? 'The sample uses its own DBC' : 'Load a .dbc file to decode signals'}>
            <FileText className="h-3.5 w-3.5" /> {dbcName || 'Load DBC'}
          </button>
          {dbc && !sample && <button type="button" className={KEY} aria-label="Unload DBC" title="Unload DBC" onClick={() => { setDbc(null); setDbcName(''); }}><X className="h-3.5 w-3.5" /></button>}
          {monitorTab && <button type="button" className={KEY} disabled={sample || !hasData} onClick={clearCapture} aria-label="Clear capture" title="Clear capture"><Trash2 className="h-3.5 w-3.5" /></button>}
          <input ref={dbcInput} type="file" accept=".dbc" className="hidden" onChange={onDbcFile} data-testid="can-dbc-file" />
          <input ref={logInput} type="file" accept=".log,.txt" className="hidden" onChange={onLogFile} data-testid="can-log-file" />
        </div>
      </div>
      {filterFn.error && monitorTab && <p className="shrink-0 text-xs text-rose-300">{filterFn.error}</p>}

      {needData && (
        <EmptyState
          icon={Plug}
          title={isConnected ? 'Channel closed' : lost ? 'Adapter disconnected' : 'No CAN adapter'}
          body={isConnected
            ? 'Set the bitrate (or Auto-detect it), then press Start capture. Turn listen-only on to watch a bus without touching it.'
            : 'Plug a CANable or other SLCAN USB-CAN adapter into the bus (OBD-II pins 6 and 14 on most cars), then press Connect in the top bar. No hardware? Open the sample capture, or a candump log from Log & replay.'}
          action={(
            <>
              {!isConnected && connect && <button type="button" className={KEY} onClick={() => connect()}>Connect adapter</button>}
              <button type="button" className={KEY} onClick={() => logInput.current?.click()}>Open candump log</button>
              <button type="button" className={KEY} onClick={enterSample}>Load sample</button>
            </>
          )}
        />
      )}

      {!needData && (mode === 'trace' || mode === 'sniffer') && (
        <SplitPane
          initial={0.72} min={220}
          left={mode === 'trace'
            ? <TraceView rows={visibleTrace} dbc={dbc} t0={trace[0]?.t ?? 0} follow={follow} onSelect={setSelected} empty={emptyText} />
            : <ByIdView rows={byId} dbc={dbc} now={now} selected={selected} onSelect={setSelected} empty={emptyText} />}
          right={<Inspector message={messages[selected]} dbc={dbc} now={now} />}
        />
      )}

      {!needData && mode === 'signals' && (dbc
        ? <SignalsView series={series} selected={signalKey} onSelect={setSignalKey} />
        : <EmptyState icon={FileText} title="No DBC loaded" body="A DBC file names the messages and scales their bytes into signals. Load the one for your vehicle or device." action={<button type="button" className={KEY} onClick={() => dbcInput.current?.click()}>Load DBC</button>} />
      )}

      {mode === 'transmit' && (
        <TransmitView
          rows={txRows} cyclic={cyclic} sent={sent} blocked={txBlocked}
          onChange={(key, patch) => setTxRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))}
          onAdd={() => { txKeyRef.current += 1; setTxRows((prev) => [...prev, newTxRow(txKeyRef.current)]); }}
          onRemove={(key) => { setTxRows((prev) => prev.filter((r) => r.key !== key)); setCyclic((prev) => { const next = { ...prev }; delete next[key]; return next; }); }}
          onSend={sendOnce} onToggle={toggleCyclic} onStopAll={() => setCyclic({})}
        />
      )}

      {mode === 'log' && (
        <LogView
          recording={recording} logCount={logCount} dbc={dbc} hasFrames={logFrames.length > 0}
          summary={sample ? `Sample capture: ${trace.length} frames. Exports are named SAMPLE.`
            : logRef.current.length ? `Recorded: ${logRef.current.length} frames (sent frames are in the CSV, left out of candump).`
              : loadedLog ? `Loaded ${loadedLog.name}: ${loadedLog.frames.length} frames.` : 'Nothing recorded or loaded yet.'}
          onRecord={startRecording} recordBlocked={busBlocked}
          onStopRecord={() => { setRecording(false); setLogCount(logRef.current.length); }}
          onExport={exportLog} onOpen={() => logInput.current?.click()} onView={viewLogInTrace} viewBlocked={isSniffing ? 'Stop the capture to view a log.' : ''}
          replay={replay} speed={replaySpeed} setSpeed={setReplaySpeed} loop={replayLoop} setLoop={setReplayLoop}
          onReplay={startReplay} onStopReplay={stopReplay}
          blocked={busBlocked || (listenOnly ? 'the channel is set to listen-only.' : '')}
        />
      )}

      {mode === 'obd2' && (
        <ObdView
          values={obdValues} live={obdLive} onLive={toggleLive} busy={obdBusy} blocked={busBlocked || (listenOnly ? 'the channel is set to listen-only.' : '')}
          onReadInfo={handleReadInfo} onScanPids={handleScanPids} onReadDtcs={handleReadDtcs} onClearDtcs={handleClearDtcs}
          vin={vin} ecus={ecus} pids={pidTable} dtcs={dtcs} dtcStatus={dtcStatus} scanning={isScanningDtcs}
        />
      )}

      {mode === 'uds' && (
        <UdsView u={uds} set={setUdsField} act={udsActions} busy={udsBusy} log={udsLog} blocked={busBlocked || (listenOnly ? 'the channel is set to listen-only.' : '')} />
      )}

      {mode === 'j1939' && (
        <J1939View
          messages={Object.values(messages)} transfers={transfers} blocked={busBlocked || (listenOnly ? 'the channel is set to listen-only.' : '')}
          pgn={j1939Pgn} setPgn={setJ1939Pgn} da={j1939Da} setDa={setJ1939Da} sa={j1939Sa} setSa={setJ1939Sa}
          onRequest={handleJ1939Request}
        />
      )}
    </ProductShell>
  );
}
