import React, { useState, useEffect, useRef } from 'react';
import {
  Activity, Cable, Download, FlaskConical, Play, Plug, RefreshCw, Search, Square, Trash2, Unplug, Upload, Wand2
} from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  ModbusClient, createRxTransceive, createAsciiTransceive, detectLineSettings, lineCombos
} from '../../utils/modbusDriver';
import {
  READ_TABLES, DATA_TYPES, WORD_ORDERS, EXAMPLE_SOLAR_INVERTER_MAP, buildRegisterRows, typeWordCount,
  parseRegisterMap, serializeRegisterMap, normalizeRange, modiconNumber, pollLogToCsv,
  upsertRange, loadSavedMaps, saveMap, deleteMap
} from '../../utils/modbusTypes';
import {
  SAMPLE_MAP, SAMPLE_SLAVE_ID, SAMPLE_SECOND_ID, createSampleTransceive, sampleRead
} from '../../data/samples/modbus-rtuSample';
import { useSerial } from '../../context/SerialContext';
import { record } from '../../utils/sessionLog';
import { FIELD, LABEL, Field, RegisterGrid, BitGrid, TrafficLog, RegisterDetail, WriteDialog, hexBytes } from './ModbusViews';

export function formatWriteFeedback(result, addr, val) {
  if (result && result.ok) return `Wrote ${val} to ${40001 + addr} successfully.`;
  return `Write to ${40001 + addr} FAILED: ${(result && result.message) || 'unknown error'}`;
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function modbusLamp({ sample, lost, portOpen, linked, working, polling, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'Adapter lost' };
  if (!linked) return portOpen ? { state: 'idle', label: 'Port open' } : { state: 'offline', label: 'No port' };
  if (working) return { state: 'busy', label: working };
  if (error) return { state: 'error', label: 'No valid reply' };
  if (polling) return { state: 'busy', label: 'Polling' };
  return { state: 'ready', label: 'Linked' };
}

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400];
const CSV_CAP = 5000;
const TRAFFIC_CAP = 200;
const HISTORY_CAP = 120;
const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';
const EMPTY_MAP = { name: 'Untitled map', ranges: [] };
const READ_KEYS = [['coils', '01', 'Coils'], ['discrete', '02', 'Inputs'], ['holding', '03', 'Holding'], ['input', '04', 'Input reg']];
const WRITE_KEYS = [[5, '05'], [6, '06'], [15, '15'], [16, '16']];
const TABS = [['traffic', 'Traffic'], ['detail', 'Trend & bits'], ['maps', 'Maps'], ['bus', 'Bus tools']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const parityLetter = (p) => ({ none: 'N', even: 'E', odd: 'O' }[p]);

/** The sample's first read, so sample mode opens populated. */
const sampleData = () => ({ table: 'holding', addr: 0, ...sampleRead('holding', 0, 16, 0), at: 0 });

/** initialSample / initialTab exist for tests and deep links. */
export default function ModbusWorkbench({ initialSample = false, initialTab = 'traffic' }) {
  const {
    isConnected: portConnected, activeBoardId, transceive, sendRawBytes, subscribeRx,
    reconfigureActivePort, connect: connectPort, addLog
  } = useSerial();

  // The live terminal gets the live driver's frame log; the sample never writes there.
  const loggerRef = useRef(addLog);
  const sendRef = useRef(sendRawBytes);
  useEffect(() => { loggerRef.current = addLog; sendRef.current = sendRawBytes; });

  const [client] = useState(() => new ModbusClient((msg) => loggerRef.current?.(msg, 'sys')));
  const [sampleClient] = useState(() => new ModbusClient(() => {}));

  const [sample, setSample] = useState(initialSample);
  const [linkedBoard, setLinkedBoard] = useState(null);
  const [lost, setLost] = useState('');
  const isLinked = linkedBoard !== null;
  const ready = sample || isLinked;
  const active = sample ? sampleClient : client;

  // Line / bus settings
  const [slaveId, setSlaveId] = useState(1);
  const [baudRate, setBaudRate] = useState(9600);
  const [parity, setParity] = useState('none');
  const [stopBits, setStopBits] = useState(1);
  const [framing, setFraming] = useState('rtu');
  const [dataBits, setDataBits] = useState(7); // ASCII only; RTU is always 8
  const [timeoutMs, setTimeoutMs] = useState(800);
  const [retries, setRetries] = useState(0);
  const [pollMs, setPollMs] = useState(1000);
  const ascii = framing === 'ascii';
  const bits = ascii ? dataBits : 8;
  const lineText = `${baudRate} ${bits}-${parityLetter(parity)}-${stopBits}`;

  // What to read and what came back
  const [table, setTable] = useState('holding');
  const [startAddr, setStartAddr] = useState(0);
  const [quantity, setQuantity] = useState(initialSample ? 16 : 8);
  const [data, setData] = useState(() => (initialSample ? sampleData() : null));
  const [history, setHistory] = useState({});
  const [changed, setChanged] = useState(() => new Set());
  const [selected, setSelected] = useState(initialSample ? 0 : null);
  const [polling, setPolling] = useState(false);
  const [working, setWorking] = useState(''); // '' | 'Scanning' | 'Detecting'
  const [pollError, setPollError] = useState('');
  const [notice, setNotice] = useState('');
  const [, setStatsTick] = useState(0);
  const [traffic, setTraffic] = useState([]);
  const trafficSeq = useRef(0);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [tab, setTab] = useState(initialTab);

  // Register map (user-defined; empty = generic rows)
  const [map, setMap] = useState(initialSample ? SAMPLE_MAP : EMPTY_MAP);
  const [savedMaps, setSavedMaps] = useState(() => loadSavedMaps());
  const [mapJson, setMapJson] = useState('');
  const [mapError, setMapError] = useState('');

  // CSV log
  const [logging, setLogging] = useState(false);
  const logRef = useRef([]);
  const [logCount, setLogCount] = useState(0);

  // Writes, device info, scan
  const [dialog, setDialog] = useState(null);
  const [writeFeedback, setWriteFeedback] = useState('');
  const [info, setInfo] = useState('');
  const [scanFrom, setScanFrom] = useState(1);
  const [scanTo, setScanTo] = useState(247);
  const [scanProgress, setScanProgress] = useState('');
  const [scanFound, setScanFound] = useState([]);
  const [detectText, setDetectText] = useState('');
  const signal = useRef({ aborted: false });

  // Only ranges that validate are applied (live edits may be partial).
  const viewMap = {
    ...map,
    ranges: map.ranges.flatMap((r) => { try { return [normalizeRange(r)]; } catch { return []; } })
  };
  const withOrder = (rows) => rows.map((r) => ({ ...r, wordOrder: (r.mapped && viewMap.ranges.find((x) => x.start === r.address)?.wordOrder) || 'ABCD' }));
  const dataInfo = data ? READ_TABLES[data.table] : null;
  const rows = data?.words ? withOrder(buildRegisterRows(data.addr, data.words, viewMap, data.table)) : [];
  const selectedRow = rows.find((r) => r.address === selected) || null;

  // Latest settings for the poll loop, which outlives the render that started it.
  const cfgRef = useRef({});
  cfgRef.current = { client: active, table, startAddr, quantity, map: viewMap, logging, slaveId };

  const prevRef = useRef(null);
  const resetData = () => {
    setData(null); setHistory({}); setChanged(new Set()); setSelected(null); setPollError('');
    prevRef.current = null;
  };

  useEffect(() => {
    for (const c of [client, sampleClient]) {
      c.onTransaction = (t) => {
        trafficSeq.current += 1;
        const n = trafficSeq.current;
        setTraffic((list) => [{ ...t, n }, ...list].slice(0, TRAFFIC_CAP));
      };
    }
    return () => { client.onTransaction = null; sampleClient.onTransaction = null; };
  }, [client, sampleClient]);

  useEffect(() => {
    client.timeoutMs = timeoutMs;
    client.retries = retries;
  }, [client, timeoutMs, retries]);

  useEffect(() => { active.slaveId = slaveId; }, [active, slaveId]);

  // A sample opened from the start still needs its client bound.
  useEffect(() => {
    if (initialSample) sampleClient.connectLive(createSampleTransceive(), SAMPLE_SLAVE_ID, 9600);
  }, [initialSample, sampleClient]);

  const stopWork = () => { signal.current.aborted = true; setPolling(false); };

  const unlink = () => {
    stopWork();
    client.disconnect();
    setLinkedBoard(null);
    setDialog(null);
    resetData();
  };

  // The port went away (unplugged, closed) or another board was selected.
  useEffect(() => {
    if (linkedBoard === null) return;
    if (!portConnected || (activeBoardId && activeBoardId !== linkedBoard)) {
      unlink();
      setLost(!portConnected ? 'The serial port closed. Plug the adapter back in, open the port and connect again.' : 'Another board became active. Select the adapter again and reconnect.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portConnected, activeBoardId, linkedBoard]);

  useEffect(() => () => { signal.current.aborted = true; }, []);

  const pollOnce = async () => {
    const c = cfgRef.current;
    const t = READ_TABLES[c.table];
    const qty = Math.max(1, Math.min(t.max, Math.floor(Number(c.quantity) || 1)));
    const addr = Math.max(0, Math.min(65535, Math.floor(Number(c.startAddr) || 0)));
    const res = await c.client.request(t.fc, addr, qty);
    setStatsTick((n) => n + 1);
    if (!c.client.isConnected) return res;
    if (!res.ok) {
      setPollError(`FC${String(t.fc).padStart(2, '0')} @ ${addr}: ${res.message}`);
      return res;
    }
    setPollError('');
    const now = cfgRef.current;
    if (now.table !== c.table || now.startAddr !== c.startAddr) return res; // the question changed meanwhile
    const next = { table: c.table, addr, words: res.words, bits: res.bits, at: Date.now() };
    const stamp = new Date().toISOString();
    const logRows = [];
    if (t.bits) {
      res.bits.forEach((on, i) => logRows.push({ t: stamp, slaveId: c.slaveId, fc: t.fc, address: addr + i, label: `${c.table === 'coils' ? 'Coil' : 'Input'} ${addr + i}`, value: on ? 1 : 0, unit: '', hex: '' }));
    } else {
      const fresh = buildRegisterRows(addr, res.words, c.map, c.table);
      const before = prevRef.current;
      const diff = new Set();
      if (before && before.table === c.table && before.addr === addr) {
        fresh.forEach((r) => {
          if (r.words.some((w, i) => before.words[r.address - addr + i] !== w)) diff.add(r.address);
        });
      }
      setChanged(diff);
      setHistory((h) => {
        const out = { ...h };
        fresh.forEach((r) => {
          if (typeof r.value === 'number' && Number.isFinite(r.value)) out[r.address] = [...(out[r.address] || []), r.value].slice(-HISTORY_CAP);
        });
        return out;
      });
      fresh.forEach((r) => logRows.push({ t: stamp, slaveId: c.slaveId, fc: t.fc, address: r.address, label: r.label, value: r.value, unit: r.unit, hex: r.hex }));
    }
    prevRef.current = next;
    setData(next);
    if (c.logging) {
      logRef.current.push(...logRows);
      if (logRef.current.length > CSV_CAP) logRef.current.splice(0, logRef.current.length - CSV_CAP);
      setLogCount(logRef.current.length);
    }
    return res;
  };

  // Non-overlapping poll loop: the next request starts only after the previous
  // finished (response or timeout) plus the interval.
  useEffect(() => {
    if (!ready || !polling) return undefined;
    let cancelled = false;
    (async () => {
      while (!cancelled) {
        await pollOnce();
        if (cancelled) break;
        await sleep(Math.max(sample ? 250 : 0, pollMs));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, polling, pollMs, sample]);

  const makeTransport = () => {
    const io = { send: (b) => sendRef.current(b), subscribeRx, boardId: activeBoardId };
    if (ascii) return createAsciiTransceive(io);
    // Prefer the subscribeRx transport (ends on a complete or exception frame);
    // fall back to the context's length/quiet-gap transceive.
    return (subscribeRx && sendRawBytes) ? createRxTransceive(io) : transceive;
  };

  const bind = () => {
    client.timeoutMs = timeoutMs;
    client.retries = retries;
    client.connectLive(makeTransport(), slaveId, baudRate, { parity, stopBits });
    cfgRef.current.client = client;
  };

  const handleConnectLive = async () => {
    setLost('');
    setNotice('');
    try {
      // Reopen the already-open serial port with the chosen framing
      await reconfigureActivePort({ baudRate, dataBits: bits, stopBits, parity });
    } catch (err) {
      setNotice(`Could not reconfigure the port: ${err.message}`);
      addLog?.(`[MODBUS] Could not reconfigure port: ${err.message}`, 'sys');
      return;
    }
    bind();
    resetData();
    setLinkedBoard(activeBoardId || 'board-1');
    await pollOnce();
  };

  const toggleSample = () => {
    stopWork();
    resetData();
    setLost('');
    setNotice('');
    setTraffic([]);
    setScanFound([]);
    setScanProgress('');
    setInfo('');
    setDialog(null);
    logRef.current = [];
    setLogCount(0);
    sampleClient.resetStats();
    if (sample) {
      setSample(false);
      sampleClient.disconnect();
      setMap(EMPTY_MAP);
      setQuantity(8);
      return;
    }
    sampleClient.connectLive(createSampleTransceive(), SAMPLE_SLAVE_ID, 9600);
    setSample(true);
    setSlaveId(SAMPLE_SLAVE_ID);
    setMap(SAMPLE_MAP);
    setTable('holding');
    setStartAddr(0);
    setQuantity(16);
    setSelected(0);
    cfgRef.current = { ...cfgRef.current, client: sampleClient, table: 'holding', startAddr: 0, quantity: 16, map: SAMPLE_MAP, slaveId: SAMPLE_SLAVE_ID };
    sampleClient.slaveId = SAMPLE_SLAVE_ID;
    pollOnce();
  };

  const handleManualPoll = async () => {
    if (!cfgRef.current.client.isConnected) return;
    cfgRef.current.client.slaveId = slaveId;
    await pollOnce();
  };

  const pickTable = (key) => {
    setTable(key);
    resetData();
    setQuantity((q) => Math.min(q, READ_TABLES[key].max));
  };

  // ---- Writes ----
  const openWrite = (fc, address = startAddr, value = fc === 15 ? '1 0 1' : '0', extra = {}) => {
    setWriteFeedback('');
    setDialog({ fc, address: String(address), value: String(value), ...extra });
  };
  const writeRow = (r) => {
    if (data.table === 'coils') openWrite(5, r.address, r.on ? '0' : '1');
    else if (r.words.length === 1) openWrite(6, r.address, r.type === 'i16' ? r.int16 : r.rawUint16);
    else if (r.type !== 'ascii') {
      // The decoded value before scale and offset is what the device stores.
      const range = viewMap.ranges.find((x) => x.start === r.address);
      const [plain] = buildRegisterRows(r.address, r.words, { ranges: [{ ...range, scale: 1, offset: 0 }] });
      openWrite(16, r.address, plain.value, { type: r.type, order: r.wordOrder });
    }
  };

  const sendWrite = async (fc, { addr, arg }, form) => {
    if (sample || !isLinked) return;
    client.slaveId = slaveId;
    const result = await client.request(fc, addr, arg);
    const what = { 5: `coil ${addr} = ${arg === true ? 'ON' : 'OFF'}`, 15: `${arg.length} coils at ${addr}`, 16: `${arg.length} registers at ${addr}` }[fc];
    setWriteFeedback(fc === 6
      ? formatWriteFeedback(result, addr, form.value)
      : result.ok ? `Wrote ${what}.` : `Write ${what} FAILED: ${result.message}`);
    record('Modbus', 'action', `FC${String(fc).padStart(2, '0')} write to slave ${slaveId} at ${addr}: ${result.ok ? 'acknowledged' : result.message}`);
    setStatsTick((n) => n + 1);
    if (result.ok) handleManualPoll();
  };

  // ---- Bus tools ----
  const readDeviceInfo = async (which) => {
    if (!ready) return;
    active.slaveId = slaveId;
    const r = which === 'fc17' ? await active.reportServerId() : which === 'fc08' ? await active.loopback() : await active.readDeviceId(1, 0);
    setStatsTick((n) => n + 1);
    const name = { fc17: 'FC17', fc08: 'FC08', fc2b: 'FC43/14' }[which];
    if (!r.ok) { setInfo(`${name} failed: ${r.message}`); return; }
    if (which === 'fc08') setInfo(`FC08 loopback echoed correctly in ${r.ms.toFixed(0)} ms.`);
    else if (which === 'fc17') setInfo(`Server ID ${r.serverId}${r.running === null ? '' : r.running ? ', running' : ', stopped'}${r.text ? `, "${r.text}"` : ''}`);
    else setInfo(r.objects.map((o) => `${o.name}: ${o.value}`).join(' | ') || 'No objects returned.');
  };

  const startScan = async () => {
    if (!ready || working) return;
    setPolling(false);
    signal.current = { aborted: false };
    setWorking('Scanning');
    setScanFound([]);
    const from = Math.max(1, Math.min(247, Number(scanFrom) || 1));
    const to = Math.max(from, Math.min(247, Number(scanTo) || 247));
    try {
      const found = await active.scan({
        from,
        to,
        timeoutMs: Math.min(timeoutMs, 300),
        signal: signal.current,
        probe: { fc: READ_TABLES[table].fc, addr: Math.max(0, Number(startAddr) || 0), qty: 1 },
        onProgress: (p) => {
          setScanProgress(`Probing slave ${p.slaveId} of ${p.to}...`);
          setScanFound(p.found);
        }
      });
      setScanFound(found);
      setScanProgress(signal.current.aborted ? 'Scan cancelled.' : `Scan finished: ${found.length} responding.`);
    } finally {
      setWorking('');
      setStatsTick((n) => n + 1);
    }
  };

  const autoDetect = async () => {
    if (!isLinked || sample || working) return;
    setPolling(false);
    signal.current = { aborted: false };
    setWorking('Detecting');
    // ASCII devices are tried at the chosen data bits, RTU always at 8.
    const combos = lineCombos();
    try {
      const found = await detectLineSettings({
        combos,
        signal: signal.current,
        apply: (c) => reconfigureActivePort({ ...c, dataBits: bits }),
        probe: () => client.request(READ_TABLES[table].fc, Math.max(0, Number(startAddr) || 0), 1, { slaveId, timeoutMs: Math.min(timeoutMs, 300), retries: 0, quiet: true }),
        onProgress: (p) => setDetectText(`Trying ${p.combo.baudRate} ${bits}-${parityLetter(p.combo.parity)}-${p.combo.stopBits} (${p.index} of ${p.total})`)
      });
      if (found) {
        setBaudRate(found.baudRate); setParity(found.parity); setStopBits(found.stopBits);
        setDetectText(`Slave ${slaveId} answered at ${found.baudRate} ${bits}-${parityLetter(found.parity)}-${found.stopBits}.`);
      } else {
        await reconfigureActivePort({ baudRate, dataBits: bits, stopBits, parity });
        setDetectText(signal.current.aborted ? 'Detection cancelled; settings restored.' : `Slave ${slaveId} did not answer on any setting; settings restored.`);
      }
    } catch (err) {
      setDetectText(`Detection stopped: ${err.message}`);
    } finally {
      setWorking('');
    }
  };

  // ---- Register map ----
  const formatRegister = (address, patch) => setMap((m) => upsertRange(m, address, patch));
  const updateRange = (i, patch) => setMap((m) => ({ ...m, ranges: m.ranges.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));
  const loadMap = (next) => { setMap(next); setMapError(''); setHistory({}); };
  const importMap = (text) => {
    try { loadMap(parseRegisterMap(text)); } catch (err) { setMapError(err.message); }
  };
  const storeMap = () => {
    try { setSavedMaps(saveMap(viewMap)); setMapError(''); } catch (err) { setMapError(`Could not save: ${err.message}`); }
  };

  const download = (name, text, type) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const downloadTraffic = () => download(`modbus-traffic-${Date.now()}.txt`, [...traffic].reverse().map((e) => (
    `${new Date(e.at).toISOString()} id=${e.slaveId} fc=${e.fc} ${e.reason}\n  TX ${hexBytes(e.tx)}\n  RX ${e.rx ? hexBytes(e.rx) : '(none)'}`
  )).join('\n'), 'text/plain');

  const stats = active.stats;
  const errorCount = stats.sent - stats.ok;
  const fmtMs = (v) => (v === null || v === undefined ? '-' : `${v.toFixed(0)} ms`);
  const status = modbusLamp({ sample, lost: !!lost, portOpen: portConnected, linked: isLinked, working, polling, error: !!pollError });
  const writableTable = data?.table === 'holding' || data?.table === 'coils';
  const shownTraffic = errorsOnly ? traffic.filter((e) => !e.ok) : traffic;
  const serialReason = sample ? SAMPLE_REASON : '';
  const lineLocked = isLinked || sample;

  const actions = (
    <>
      {!ready && !portConnected && <ToolbarButton variant="primary" icon={Cable} label="Open serial port" onClick={() => { setLost(''); connectPort(); }} title="Pick the USB-RS485 adapter" />}
      {!ready && portConnected && <ToolbarButton variant="primary" icon={Plug} label="Connect" onClick={handleConnectLive} title="Reopen the port with these line settings and poll the slave" />}
      {ready && !polling && <ToolbarButton variant="primary" icon={Play} label="Start polling" onClick={() => setPolling(true)} disabled={!!working} />}
      {ready && polling && <ToolbarButton variant="primary" icon={Square} label="Stop polling" onClick={() => setPolling(false)} />}
      {isLinked && !sample && <ToolbarButton icon={Unplug} label="Disconnect" onClick={unlink} />}
      {sample && <ToolbarButton icon={Cable} label="Connect" disabled title={SAMPLE_REASON} />}
      {!isLinked && <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} />}
    </>
  );

  const toolbar = (
    <div role="group" aria-label="Connection" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Field label="Slave ID">
        <input type="number" min="1" max="247" value={slaveId} onChange={(e) => setSlaveId(Number(e.target.value))} data-testid="mb-slave" className={`${FIELD} w-16 font-bold`} />
      </Field>
      <ToolbarSeparator />
      <Field label="Baud">
        <select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))} disabled={lineLocked} title={serialReason} className={FIELD}>
          {BAUDS.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </Field>
      <Field label="Parity:">
        <select value={parity} onChange={(e) => setParity(e.target.value)} disabled={lineLocked} title={serialReason} className={FIELD}>
          <option value="none">None</option>
          <option value="even">Even</option>
          <option value="odd">Odd</option>
        </select>
      </Field>
      <Field label="Stop">
        <select value={stopBits} onChange={(e) => setStopBits(Number(e.target.value))} disabled={lineLocked} title={serialReason} className={FIELD}>
          <option value={1}>1</option>
          <option value={2}>2</option>
        </select>
      </Field>
      <Field label="Framing">
        <select value={framing} onChange={(e) => setFraming(e.target.value)} disabled={lineLocked} title={serialReason} className={FIELD}>
          <option value="rtu">RTU</option>
          <option value="ascii">ASCII</option>
        </select>
      </Field>
      {ascii && (
        <Field label="Data bits">
          <select value={dataBits} onChange={(e) => setDataBits(Number(e.target.value))} disabled={lineLocked} className={FIELD}>
            <option value={7}>7</option>
            <option value={8}>8</option>
          </select>
        </Field>
      )}
      <ToolbarSeparator />
      <Field label="Timeout ms">
        <input type="number" min="50" max="10000" step="50" value={timeoutMs} onChange={(e) => setTimeoutMs(Number(e.target.value))} disabled={sample} title={serialReason} className={`${FIELD} w-20`} />
      </Field>
      <Field label="Retries">
        <input type="number" min="0" max="5" value={retries} onChange={(e) => setRetries(Number(e.target.value))} disabled={sample} title={serialReason} className={`${FIELD} w-14`} />
      </Field>
    </div>
  );

  const functionKey = (on) => `rounded-md border px-2 py-1 text-xs font-bold ${on ? 'border-indigo-400 bg-indigo-500/25 text-slate-50' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-slate-50'}`;

  return (
    <ProductShell
      title="Modbus Master"
      subtitle="RTU and ASCII poll station for coils, discrete inputs, holding and input registers"
      icon={Activity}
      accent="indigo"
      surface="brushed"
      brand="MB-MASTER"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span data-testid="mb-counters" className="tabular-nums">
            Tx <b className="text-slate-100">{stats.sent}</b> · OK <b className="text-emerald-300">{stats.ok}</b> · Err <b className={errorCount ? 'text-rose-300' : 'text-slate-100'}>{errorCount}</b>
            {' '}(timeout {stats.timeouts}, CRC {stats.crcErrors}, exception {stats.exceptions}, ID/FC {stats.mismatches})
          </span>
          <span className="tabular-nums">Reply {fmtMs(stats.lastMs)} · min/avg/max {fmtMs(stats.minMs)} / {fmtMs(stats.avgMs)} / {fmtMs(stats.maxMs)}</span>
          <button type="button" onClick={() => { active.resetStats(); setStatsTick((n) => n + 1); }} className="rounded border border-slate-700 px-1.5 hover:bg-slate-800">Reset counters</button>
          <span className="ml-auto">{sample ? 'Sample bus' : isLinked ? lineText : `${lineText} (not linked)`} · {framing.toUpperCase()}</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0 !py-1.5">Sample slave with invented registers. No serial port is used; writes and line settings are off.</DemoBanner>
      )}
      {(lost || notice) && <div role="alert" className="shrink-0 rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">{lost || notice}</div>}

      {/* Function, address, quantity, scan rate */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5">
        <div role="group" aria-label="Function" className="flex flex-wrap items-center gap-1">
          <span className={`${LABEL} mr-1`}>Read</span>
          {READ_KEYS.map(([key, code, name]) => (
            <button key={key} type="button" data-testid={`mb-fc${code}`} aria-pressed={table === key} title={READ_TABLES[key].label} onClick={() => pickTable(key)} className={functionKey(table === key)}>
              <span className="text-indigo-300">{code}</span> {name}
            </button>
          ))}
          <span className={`${LABEL} ml-2 mr-1`}>Write</span>
          {WRITE_KEYS.map(([fc, code]) => (
            <button key={fc} type="button" data-testid={`mb-fc${code}`} title={`Open the FC${code} write dialog`} disabled={!ready} onClick={() => openWrite(fc)} className={`${functionKey(false)} disabled:opacity-50`}>
              {code}
            </button>
          ))}
        </div>
        <Field label="Addr">
          <input type="number" min="0" max="65535" value={startAddr} onChange={(e) => { setStartAddr(Number(e.target.value)); resetData(); }} data-testid="mb-address" className={`${FIELD} w-20 font-bold`} />
        </Field>
        <Field label="Qty">
          <input type="number" min="1" max={READ_TABLES[table].max} value={quantity} onChange={(e) => setQuantity(Math.max(1, Math.min(READ_TABLES[table].max, Math.floor(Number(e.target.value)) || 1)))} data-testid="mb-quantity" title={`1 to ${READ_TABLES[table].max}`} className={`${FIELD} w-20 font-bold`} />
        </Field>
        <Field label="Every ms">
          <input type="number" min="0" max="60000" step="100" value={pollMs} onChange={(e) => setPollMs(Number(e.target.value))} className={`${FIELD} w-20`} />
        </Field>
        <ToolbarButton icon={RefreshCw} label="Poll once" onClick={handleManualPoll} disabled={!ready || !!working || polling} title={ready ? 'Send one read' : 'Connect or load the sample first'} />
      </div>

      <SplitPane
        initial={0.62}
        min={280}
        left={(
          <section aria-label="Register grid" className="flex min-h-[20rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60">
            <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 bg-slate-900 px-2 py-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{READ_TABLES[table].label}</h3>
              <span className="tabular-nums text-slate-400">{modiconNumber(table, startAddr || 0)}-{modiconNumber(table, (startAddr || 0) + quantity - 1)}</span>
              <span className="text-slate-400">Map: <b className="text-slate-200">{map.ranges.length ? map.name : 'none (generic)'}</b></span>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-slate-300">
                  <input type="checkbox" checked={logging} onChange={(e) => setLogging(e.target.checked)} />
                  Log CSV ({logCount})
                </label>
                <ToolbarButton icon={Download} title="Download CSV log" onClick={() => download(`modbus-log-${Date.now()}.csv`, pollLogToCsv(logRef.current), 'text/csv')} disabled={!logCount} />
                <ToolbarButton icon={Trash2} title="Clear CSV log" onClick={() => { logRef.current = []; setLogCount(0); }} disabled={!logCount} />
              </span>
            </header>
            {pollError && <div role="alert" className="shrink-0 border-b border-rose-500/40 bg-rose-500/10 px-2 py-1 font-bold text-rose-200">{pollError}{data ? ' (grid shows the last good reply)' : ''}</div>}
            <div className="flex min-h-0 flex-1 flex-col overflow-auto">
              {!data && !ready && (
                <EmptyState
                  icon={Cable}
                  title="No slave on the line"
                  body={portConnected
                    ? 'The serial port is open. Set the slave ID and line settings to match the device, then press Connect.'
                    : 'Plug in a USB-to-RS485 adapter, wire A, B and ground to the device, then open its serial port. Or explore with the sample slave.'}
                />
              )}
              {!data && ready && !pollError && <p className="p-4 text-slate-300">Press Poll once or Start polling to read {quantity} from address {startAddr}.</p>}
              {data?.words && <RegisterGrid rows={rows} history={history} changed={changed} selected={selected} onSelect={(a) => { setSelected(a); }} onFormat={formatRegister} onWrite={writableTable && data.table === 'holding' ? writeRow : null} />}
              {data?.bits && <BitGrid start={data.addr} bits={data.bits} numberOf={(a) => modiconNumber(data.table, a)} selected={selected} onSelect={setSelected} onWrite={data.table === 'coils' ? writeRow : null} />}
            </div>
            {data && <div className="shrink-0 border-t border-slate-800 px-2 py-1 text-slate-400">{dataInfo.bits ? data.table === 'coils' ? 'Double-click a coil to write it.' : 'Discrete inputs are read-only.' : data.table === 'holding' ? 'Choose type and byte order per row. Double-click a value to write it.' : 'Choose type and byte order per row. Input registers are read-only.'}</div>}
          </section>
        )}
        right={(
          <section aria-label="Inspector" className="flex min-h-[20rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60">
            <div role="tablist" aria-label="Inspector panes" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-indigo-400 text-indigo-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="min-h-0 flex-1 overflow-auto">
              {tab === 'traffic' && (
                <>
                  <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950 px-2 py-1">
                    <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} /> Errors only</label>
                    <span className="ml-auto" />
                    <ToolbarButton icon={Download} label="Save log" onClick={downloadTraffic} disabled={!traffic.length} />
                    <ToolbarButton icon={Trash2} label="Clear" onClick={() => setTraffic([])} disabled={!traffic.length} />
                  </div>
                  <TrafficLog entries={shownTraffic} ascii={ascii && !sample} />
                </>
              )}
              {tab === 'detail' && <RegisterDetail row={selectedRow} series={selectedRow ? history[selectedRow.address] : null} />}
              {tab === 'maps' && (
                <div className="space-y-3 p-2">
                  <div>
                    <div className={LABEL}>This map</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <input value={map.name} onChange={(e) => setMap((m) => ({ ...m, name: e.target.value }))} aria-label="Map name" className={`${FIELD} w-44`} />
                      <ToolbarButton label="Save map" onClick={storeMap} disabled={!map.ranges.length} title={map.ranges.length ? 'Keep in this browser' : 'Name or type a register first'} />
                      <ToolbarButton label="+ range" onClick={() => setMap((m) => ({ ...m, ranges: [...m.ranges, { start: Number(startAddr) || 0, type: 'u16', wordOrder: 'ABCD', scale: 1, offset: 0, unit: '', label: '' }] }))} />
                      <ToolbarButton label="Clear map" onClick={() => loadMap(EMPTY_MAP)} disabled={!map.ranges.length} />
                    </div>
                  </div>
                  {map.ranges.length > 0 && (
                    <table className="w-full border-collapse" data-testid="mb-ranges">
                      <thead>
                        <tr className="text-left text-slate-300">
                          {['Start', 'Type', 'Order', 'Scale', 'Offset', 'Unit', ''].map((h, i) => <th key={i} className="px-0.5 font-bold">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {map.ranges.map((r, i) => (
                          <tr key={i} className="border-t border-slate-800">
                            <td className="p-0.5"><input type="number" min="0" max="65535" value={r.start} onChange={(e) => updateRange(i, { start: Number(e.target.value) })} aria-label="start address" className={`${FIELD} w-16`} /></td>
                            <td className="p-0.5"><select value={r.type || 'u16'} onChange={(e) => updateRange(i, { type: e.target.value })} aria-label="type" className={FIELD}>{DATA_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></td>
                            <td className="p-0.5"><select value={r.wordOrder || 'ABCD'} onChange={(e) => updateRange(i, { wordOrder: e.target.value })} aria-label="word order" className={FIELD}>{WORD_ORDERS.map((o) => <option key={o} value={o}>{o}</option>)}</select></td>
                            <td className="p-0.5"><input type="number" step="any" value={r.scale ?? 1} onChange={(e) => updateRange(i, { scale: e.target.value })} aria-label="scale" className={`${FIELD} w-16`} /></td>
                            <td className="p-0.5"><input type="number" step="any" value={r.offset ?? 0} onChange={(e) => updateRange(i, { offset: e.target.value })} aria-label="offset" className={`${FIELD} w-14`} /></td>
                            <td className="p-0.5">
                              {r.type === 'ascii'
                                ? <input type="number" min="1" max="125" value={r.words || 1} onChange={(e) => updateRange(i, { words: Number(e.target.value) })} aria-label="registers of text" title="registers of text" className={`${FIELD} w-14`} />
                                : <input value={r.unit || ''} onChange={(e) => updateRange(i, { unit: e.target.value })} aria-label="unit" className={`${FIELD} w-14`} />}
                            </td>
                            <td className="p-0.5 text-right">
                              <ToolbarButton icon={Trash2} title={`Remove range at ${r.start}`} onClick={() => setMap((m) => ({ ...m, ranges: m.ranges.filter((_, idx) => idx !== i) }))} />
                              <span className="sr-only">{typeWordCount(r.type || 'u16', r.words)} registers</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <div>
                    <div className={LABEL}>Saved maps</div>
                    {savedMaps.length === 0 && <p className="text-slate-400">None saved in this browser yet.</p>}
                    <ul className="mt-1 divide-y divide-slate-800">
                      {savedMaps.map((m) => (
                        <li key={m.name} className="flex items-center gap-2 py-0.5">
                          <span className="min-w-0 flex-1 truncate text-slate-100">{m.name} <span className="text-slate-400">({m.ranges.length})</span></span>
                          <ToolbarButton label="Load" onClick={() => loadMap(m)} />
                          <ToolbarButton icon={Trash2} title={`Delete ${m.name}`} onClick={() => setSavedMaps(deleteMap(m.name))} />
                        </li>
                      ))}
                    </ul>
                    <ToolbarButton label="Load example: solar inverter" onClick={() => { loadMap(EXAMPLE_SOLAR_INVERTER_MAP); setStartAddr(0); setQuantity(8); pickTable('holding'); }} />
                  </div>
                  <div>
                    <div className={LABEL}>Map file (JSON)</div>
                    <div className="my-1 flex flex-wrap items-center gap-1.5">
                      <ToolbarButton label="Export JSON" onClick={() => setMapJson(serializeRegisterMap(viewMap))} />
                      <ToolbarButton label="Import JSON" onClick={() => importMap(mapJson)} disabled={!mapJson.trim()} />
                      <ToolbarButton icon={Download} label="File" title="Download this map" onClick={() => download('modbus-map.json', serializeRegisterMap(viewMap), 'application/json')} />
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-700 px-2 py-1 font-bold uppercase text-slate-300 hover:bg-slate-800">
                        <Upload className="h-3.5 w-3.5" /> Open file
                        <input type="file" accept=".json,application/json" data-testid="mb-map-file" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { const text = await f.text(); setMapJson(text); importMap(text); } }} />
                      </label>
                    </div>
                    <textarea value={mapJson} onChange={(e) => setMapJson(e.target.value)} rows={4} aria-label="Register map JSON" placeholder='{"name":"My meter","ranges":[{"start":0,"type":"f32","wordOrder":"CDAB","unit":"V","label":"Voltage"}]}' className={`${FIELD} w-full`} />
                    {mapError && <p role="alert" className="font-bold text-rose-300">{mapError}</p>}
                  </div>
                </div>
              )}
              {tab === 'bus' && (
                <div className="space-y-4 p-2">
                  <div className="space-y-1.5">
                    <div className={LABEL}>Slave ID scan</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Field label="From"><input type="number" min="1" max="247" value={scanFrom} onChange={(e) => setScanFrom(Number(e.target.value))} disabled={!!working} className={`${FIELD} w-16`} /></Field>
                      <Field label="to"><input type="number" min="1" max="247" value={scanTo} onChange={(e) => setScanTo(Number(e.target.value))} disabled={!!working} className={`${FIELD} w-16`} /></Field>
                      {working === 'Scanning'
                        ? <ToolbarButton variant="danger" icon={Square} label="Stop scan" onClick={() => { signal.current.aborted = true; }} />
                        : <ToolbarButton icon={Search} label="Scan slave IDs" onClick={startScan} disabled={!ready || !!working} title={ready ? 'Probe each ID once' : 'Connect or load the sample first'} />}
                    </div>
                    <p className="text-slate-300">{scanProgress}</p>
                    {scanFound.length > 0 && (
                      <ul className="divide-y divide-slate-800" data-testid="mb-found">
                        {scanFound.map((f) => (
                          <li key={f.slaveId} className="flex items-center gap-2 py-0.5">
                            <b className="text-emerald-300">Slave {f.slaveId}</b>
                            <span className="flex-1 text-slate-300">{f.kind === 'ok' ? 'replied' : `answered with an exception (${f.message})`}</span>
                            <ToolbarButton label="Use" onClick={() => { setSlaveId(f.slaveId); resetData(); }} />
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-slate-400">One-item read of the selected table at the address above; an exception reply also counts. Each silent ID waits up to 300 ms, so 1-247 can take over a minute.</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className={LABEL}>Line-setting detection</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {working === 'Detecting'
                        ? <ToolbarButton variant="danger" icon={Square} label="Stop detection" onClick={() => { signal.current.aborted = true; }} />
                        : <ToolbarButton icon={Wand2} label="Detect baud and parity" onClick={autoDetect} disabled={!isLinked || !!working} title={sample ? SAMPLE_REASON : isLinked ? 'Try each setting against this slave ID' : 'Connect to a port first'} />}
                    </div>
                    <p className="text-slate-300">{detectText || (sample ? SAMPLE_REASON : 'Connect first. Tries 36 baud / parity / stop-bit settings against the slave ID above.')}</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className={LABEL}>Device identification and link test</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ToolbarButton label="Report server ID (17)" onClick={() => readDeviceInfo('fc17')} disabled={!ready || !!working} />
                      <ToolbarButton label="Device ID (43/14)" onClick={() => readDeviceInfo('fc2b')} disabled={!ready || !!working} />
                      <ToolbarButton label="Loopback (08)" onClick={() => readDeviceInfo('fc08')} disabled={!ready || !!working} />
                    </div>
                    {info && <p data-testid="mb-info" className="break-words text-slate-100">{info}</p>}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      />

      {dialog && (
        <WriteDialog
          initial={dialog}
          slaveId={Math.max(0, Math.min(255, Math.floor(slaveId) || 0))}
          ascii={ascii && !sample}
          blocked={sample ? 'Sample device: nothing is written. The frame shown is a preview only.' : isLinked ? (working ? `${working}.` : '') : 'Connect to a slave first.'}
          feedback={writeFeedback}
          onSend={sendWrite}
          onClose={() => setDialog(null)}
        />
      )}
    </ProductShell>
  );
}
