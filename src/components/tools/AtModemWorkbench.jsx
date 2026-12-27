import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Radio, Plug, Power, FlaskConical, RefreshCw, FileText } from 'lucide-react';
import { useOptionalSerial } from '../../context/SerialContext';
import { ProductShell, SplitPane, ToolbarButton, ToolbarSeparator, Toolbar } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction, record } from '../../utils/sessionLog';
import {
  createAtEngine, firstValue, detectFamily, parseImei, parseImsi, parseIccid, parseCpin,
  parseCsq, parseCesq, parseCellLine, parseRegistration, isRegistrationReply, parseCops, parseCgdcont,
  parseCgatt, parseCgact, parseCgpaddr, buildCgdcont, parseCmgl, parseCmgr, parseCmti, parseCmgs,
  validateSmsNumber, validateSmsText, smsPartCount, parseCgpsinfo, parseQgpsloc, riskyReason,
  maskSecrets, parseQuickCommandText, QUECTEL_GNSS_ERRORS,
} from '../../utils/atModem.js';
import { signalCsv, diagnosticReport } from '../../utils/atModemReport.js';
import { sampleState } from '../../data/samples/at-modemSample.js';
import { FIELD, StatusBand, ModulePane, SignalPane, NetworkPane, ApnPane, SmsPane, GnssPane, CommandsPane, ConsoleDock } from './AtModemViews';

/**
 * AT Modem diagnostic console for cellular modules (SIMCom SIM7600/SIM800, Quectel EC25/BG96,
 * u-blox SARA) over the shared serial port. Every value shown is the modem's reply to a command
 * this tool sent, except in the clearly labelled sample mode.
 * SMS text, phone numbers and SIM PINs are never written to the Session Log.
 */

const TOOL = 'AT Modem';
const TABS = [
  ['module', 'Module'], ['signal', 'Signal'], ['network', 'Network'], ['apn', 'APN / PDP'],
  ['sms', 'SMS'], ['gnss', 'GNSS'], ['commands', 'Commands'],
];
const VENDORS = [['simcom', 'SIMCom'], ['quectel', 'Quectel'], ['other', 'Other / u-blox']];
const POLL_OPTIONS = [2, 5, 10, 30];
const CUSTOM_KEY = 'atModem.quickCommands';
const DEFAULT_CUSTOM = 'AT+CSQ\nAT+COPS?\nAT+CREG?';
const SAMPLE_REASON = 'Sample data: exit the sample to use a modem.';
const NO_FORM = { cid: 1, type: 'IP', apn: '' };
const NO_SMS = { index: '', to: '', body: '' };

/** Text describing why a command did not succeed; empty for success. */
function describeResult(r) {
  if (!r) return '';
  if (r.timedOut) return 'No response from the modem (timeout).';
  if (r.error) {
    if (r.error.code !== null && r.error.code !== undefined) return `${r.error.type} ERROR ${r.error.code}: ${r.error.text}`;
    return r.error.text;
  }
  return '';
}

const pick = (lines, prefix) => (lines || []).find((l) => l.toUpperCase().startsWith(prefix.toUpperCase()));

/** What localStorage may keep of the command list: no PINs or passwords. */
export const storableCommands = (text) => String(text).split('\n')
  .map((l) => (maskSecrets(l) === l ? l : '# (a line with a PIN or password was not saved)')).join('\n');

function readStored(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* storage full or blocked: the list just is not kept */
  }
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** initialSample / initialTab exist for tests and deep links. */
export default function AtModemWorkbench({ onLogMessage, initialSample = false, initialTab = 'module' }) {
  const serial = useOptionalSerial();
  const connected = !!serial?.isConnected;
  const boardId = serial?.activeBoardId;

  // Refs the long-lived engine and async handlers read, so they never see stale closures.
  const serialRef = useRef(serial);
  serialRef.current = serial;
  const onLogRef = useRef(onLogMessage);
  onLogRef.current = onLogMessage;
  const onLineRef = useRef(null);
  const signalRef = useRef(null);
  const pollInFlight = useRef(false);
  const logIdRef = useRef(0);
  const logEndRef = useRef(null);

  const [engine] = useState(() => createAtEngine({
    write: (bytes) => {
      const s = serialRef.current;
      if (!s || typeof s.sendRawBytes !== 'function') return undefined;
      return s.sendRawBytes(bytes);
    },
    onLine: (line, isUrc) => onLineRef.current?.(line, isUrc),
    timeoutMs: 5000,
  }));

  const [init] = useState(() => (initialSample ? sampleState() : null));
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [vendor, setVendor] = useState('simcom');
  const [notice, setNotice] = useState('');
  const [log, setLog] = useState(init?.log ?? []);
  const [busy, setBusy] = useState(0);
  const [silent, setSilent] = useState(false); // the last command got no reply
  const [stale, setStale] = useState(false);

  const [identity, setIdentity] = useState(init?.identity ?? null);
  const [signal, setSignal] = useState(init?.signal ?? null);
  const [history, setHistory] = useState(init?.history ?? []);
  const [polling, setPolling] = useState(false);
  const [pollSec, setPollSec] = useState(5);
  const [reg, setReg] = useState(init?.reg ?? {});
  const [operator, setOperator] = useState(init?.operator ?? null);
  const [contexts, setContexts] = useState(init?.contexts ?? null);
  const [attached, setAttached] = useState(init?.attached ?? null);
  const [apnForm, setApnForm] = useState(NO_FORM);
  const [apnMsg, setApnMsg] = useState('');
  const [messages, setMessages] = useState(init?.messages ?? null);
  const [smsRead, setSmsRead] = useState(init?.messages?.[1] ?? null);
  const [smsForm, setSmsForm] = useState(NO_SMS);
  const [smsStatus, setSmsStatus] = useState('');
  const [newSms, setNewSms] = useState(init?.newSms ?? null);
  const [gnss, setGnss] = useState(init?.gnss ?? null);
  const [gnssStatus, setGnssStatus] = useState('');
  const [lastQuick, setLastQuick] = useState(null);
  const [customText, setCustomText] = useState(() => readStored(CUSTOM_KEY, DEFAULT_CUSTOM));
  const [consoleInput, setConsoleInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState([]);
  const [histPos, setHistPos] = useState(-1);
  const [includeIds, setIncludeIds] = useState(false);

  const addLog = useCallback((dir, text) => {
    const id = ++logIdRef.current;
    const ts = new Date().toLocaleTimeString();
    setLog((prev) => [...prev.slice(-499), { id, ts, dir, text: maskSecrets(text) }]);
  }, []);

  /** Put every reading (and message) back to "nothing read", or to the sample. */
  const loadState = (s) => {
    setIdentity(s?.identity ?? null);
    setSignal(s?.signal ?? null);
    setHistory(s?.history ?? []);
    setReg(s?.reg ?? {});
    setOperator(s?.operator ?? null);
    setContexts(s?.contexts ?? null);
    setAttached(s?.attached ?? null);
    setMessages(s?.messages ?? null);
    setSmsRead(s?.messages?.[1] ?? null);
    setNewSms(s?.newSms ?? null);
    setGnss(s?.gnss ?? null);
    setLog(s?.log ?? []);
    setSmsForm(NO_SMS);
    setApnForm(NO_FORM);
    setApnMsg(''); setSmsStatus(''); setGnssStatus(''); setNotice(''); setLastQuick(null);
    setSilent(false); setStale(false); setPolling(false);
  };

  const exitSample = () => { setSample(false); loadState(null); };
  const enterSample = () => { setSample(true); setVendor('simcom'); loadState(sampleState()); };

  /** Send one command through the engine. Failures are also written to the console log. */
  const run = (cmd, opts) => {
    if (sample || !serialRef.current?.isConnected) {
      const r = { cmd, ok: false, final: null, error: { type: 'LOCAL', code: null, text: sample ? SAMPLE_REASON : 'Not connected. Connect a port first.' }, lines: [], timedOut: false };
      addLog('sys', r.error.text);
      return Promise.resolve(r);
    }
    addLog('tx', cmd);
    setBusy((n) => n + 1);
    return engine.send(cmd, opts).then((r) => {
      setBusy((n) => Math.max(0, n - 1));
      if (r.error?.type !== 'ABORT') setSilent(r.timedOut);
      if (r.timedOut || (r.error && r.error.type !== 'AT')) addLog('sys', `${maskSecrets(cmd)}: ${describeResult(r)}`);
      return r;
    });
  };

  // Every line from the modem: reply lines and unsolicited ones.
  onLineRef.current = (line, isUrc) => {
    addLog(isUrc ? 'urc' : 'rx', line);
    const r = parseRegistration(line, { query: !isUrc && isRegistrationReply(line) });
    if (r) setReg((prev) => ({ ...prev, [r.kind]: r }));
    const sms = isUrc ? parseCmti(line) : null;
    if (sms) setNewSms(sms);
  };

  // Feed bytes from the shared port into the engine (only the board this tool is attached to).
  useEffect(() => {
    if (!serial?.subscribeRx) return undefined;
    return serial.subscribeRx((bytes, from) => {
      if (from !== serialRef.current?.activeBoardId) return;
      engine.feed(bytes);
    });
  }, [serial?.subscribeRx, engine]);

  // Port opened, closed or another board selected: fail what is waiting and do not carry
  // one module's readings over to another.
  const linkRef = useRef({ connected, boardId });
  useEffect(() => {
    const was = linkRef.current;
    linkRef.current = { connected, boardId };
    if (was.connected === connected && was.boardId === boardId) return;
    engine.abort('Port disconnected');
    setPolling(false);
    if (connected) { setSample(false); loadState(null); }
    else if (was.connected) setStale(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, boardId, engine]);

  useEffect(() => () => engine.abort('Closed'), [engine]);

  useEffect(() => {
    if (logEndRef.current) logEndRef.current.scrollTop = logEndRef.current.scrollHeight;
  }, [log.length]);

  useEffect(() => writeStored(CUSTOM_KEY, storableCommands(customText)), [customText]);

  const cellCommand = vendor === 'quectel' ? 'AT+QENG="servingcell"' : vendor === 'simcom' ? 'AT+CPSI?' : '';

  // ---- Identify ----------------------------------------------------------
  const identify = async () => {
    setNotice('');
    setStale(false);
    const ati = await run('ATI');
    const mi = await run('AT+CGMI', { prefixes: [] });
    const mm = await run('AT+CGMM', { prefixes: [] });
    const mr = await run('AT+CGMR', { prefixes: [] });
    const sn = await run('AT+CGSN', { prefixes: [] });
    const im = await run('AT+CIMI', { prefixes: [] });
    let ic = await run('AT+CCID', { prefixes: [] });
    if (!parseIccid(ic.lines)) ic = await run('AT+QCCID', { prefixes: [] });
    if (!parseIccid(ic.lines)) ic = await run('AT+CICCID', { prefixes: [] }); // SIM7600
    const cp = await run('AT+CPIN?', { prefixes: ['+CPIN:'] });
    const manufacturer = mi.ok ? firstValue(mi.lines) : '';
    const model = mm.ok ? firstValue(mm.lines) : '';
    if (!serialRef.current?.isConnected) return; // port closed mid-read: keep the last values
    const family = detectFamily(manufacturer, model);
    setIdentity({
      ati: ati.lines || [],
      atiError: ati.ok ? '' : describeResult(ati),
      manufacturer,
      model,
      revision: mr.ok ? firstValue(mr.lines) : '',
      imei: sn.ok ? parseImei(sn.lines) : null,
      imsi: im.ok ? parseImsi(im.lines) : null,
      iccid: ic.ok ? parseIccid(ic.lines) : null,
      sim: cp.ok ? parseCpin(cp.lines) : null,
      simError: cp.ok ? '' : describeResult(cp),
      family,
    });
    if (family === 'simcom' || family === 'quectel') setVendor(family);
    else if (family === 'ublox') setVendor('other');
    if (manufacturer || model) onLogRef.current?.(`AT modem: ${manufacturer} ${model}`.trim(), 'info');
  };

  const initModem = async () => {
    const e = await run('ATE0');
    if (!e.ok) { setNotice(`ATE0 failed: ${describeResult(e)}`); return !e.timedOut; }
    await run('ATV1');
    const c = await run('AT+CMEE=1');
    setNotice(c.ok ? 'Echo off, verbose results, numeric errors (CMEE=1) set.' : `AT+CMEE=1 failed: ${describeResult(c)}`);
    return true;
  };

  // ---- Signal ------------------------------------------------------------
  const readSignal = async () => {
    if (!serialRef.current?.isConnected) { setNotice('Connect a port in the header to read signal.'); return; }
    const csqR = await run('AT+CSQ', { prefixes: ['+CSQ:'] });
    const csq = csqR.ok ? parseCsq(pick(csqR.lines, '+CSQ:')) : null;
    const cesqR = await run('AT+CESQ', { prefixes: ['+CESQ:'] });
    const cesq = cesqR.ok ? parseCesq(pick(cesqR.lines, '+CESQ:')) : null;
    let cellR = null;
    if (vendor !== 'other') {
      const cellPrefix = vendor === 'quectel' ? '+QENG:' : '+CPSI:';
      cellR = await run(cellCommand, { prefixes: [cellPrefix] });
    }
    const cell = cellR?.ok ? (cellR.lines.map(parseCellLine).find(Boolean) ?? null) : null;
    // The port closed mid-read: keep the last values instead of replacing them with abort errors.
    if (!serialRef.current?.isConnected) return;
    setSignal({
      at: new Date().toLocaleTimeString(),
      csq, csqError: csqR.ok ? '' : describeResult(csqR),
      cesq, cesqError: cesqR.ok ? (cesq ? '' : 'Reply not recognised') : describeResult(cesqR),
      cell, cellError: !cellR ? '' : cellR.ok ? (cell ? '' : 'Reply not recognised') : describeResult(cellR),
    });
    const rssi = csq?.dbm ?? null;
    const rsrp = cesq?.rsrpDbm ?? cell?.rsrp ?? null;
    if (rssi !== null || rsrp !== null) {
      const point = {
        time: new Date().toISOString(), rssi, rsrp, rsrq: cesq?.rsrqDb ?? cell?.rsrq ?? null,
        sinr: cell?.sinr ?? null, band: cell?.band ?? null, cellId: cell?.cellId ?? null,
      };
      setHistory((h) => [...h.slice(-999), point]);
    }
  };
  signalRef.current = readSignal;

  useEffect(() => {
    if (!polling || !connected) return undefined;
    const id = setInterval(() => {
      if (pollInFlight.current) return;
      pollInFlight.current = true;
      Promise.resolve(signalRef.current?.()).finally(() => { pollInFlight.current = false; });
    }, Math.max(1, pollSec) * 1000);
    return () => clearInterval(id);
  }, [polling, connected, pollSec]);

  // ---- Network -----------------------------------------------------------
  const readNetwork = async () => {
    const next = {};
    for (const kind of ['CREG', 'CGREG', 'CEREG']) {
      const r = await run(`AT+${kind}?`, { prefixes: [`+${kind}:`] });
      const line = r.ok ? pick(r.lines, `+${kind}:`) : undefined;
      const parsed = line && isRegistrationReply(line) ? parseRegistration(line, { query: true }) : null;
      next[kind] = parsed || { kind, error: r.ok ? 'Reply not recognised' : describeResult(r) };
    }
    if (!serialRef.current?.isConnected) return; // port closed mid-read: keep the last values
    setReg(next);
    const op = await run('AT+COPS?', { prefixes: ['+COPS:'] });
    setOperator(op.ok ? parseCops(pick(op.lines, '+COPS:')) : { error: describeResult(op) });
  };

  // ---- APN / PDP ---------------------------------------------------------
  const readContexts = async () => {
    const r = await run('AT+CGDCONT?', { prefixes: ['+CGDCONT:'] });
    if (!r.ok) { setContexts({ error: describeResult(r) }); return; }
    const list = parseCgdcont(r.lines);
    const att = await run('AT+CGATT?', { prefixes: ['+CGATT:'] });
    const act = await run('AT+CGACT?', { prefixes: ['+CGACT:'] });
    const adr = await run('AT+CGPADDR', { prefixes: ['+CGPADDR:'] });
    const active = act.ok ? parseCgact(act.lines) : {};
    const ips = adr.ok ? parseCgpaddr(adr.lines) : {};
    if (!serialRef.current?.isConnected) return; // port closed mid-read: keep the last values
    setAttached(att.ok ? parseCgatt(att.lines) : null);
    setContexts(list.map((c) => ({ ...c, active: active[c.cid], ip: ips[c.cid] })));
  };

  const setContext = async () => {
    const built = buildCgdcont(apnForm.cid, apnForm.type, apnForm.apn);
    if (built.error) { setApnMsg(built.error); return; }
    if (!apnForm.apn.trim()) { setApnMsg('Enter the APN name.'); return; }
    const r = await run(built.cmd);
    if (!r.ok) { setApnMsg(describeResult(r)); return; }
    setApnMsg(`Context ${apnForm.cid} saved. Reading the list back.`);
    await readContexts();
  };

  // ---- SMS ---------------------------------------------------------------
  const loadSms = async () => {
    const f = await run('AT+CMGF=1');
    if (!f.ok) { setSmsStatus(describeResult(f)); return; }
    const r = await run('AT+CMGL="ALL"', { prefixes: ['+CMGL:'], timeoutMs: 20000 });
    if (!r.ok) { setSmsStatus(describeResult(r)); return; }
    const list = parseCmgl(r.lines);
    setMessages(list);
    setSmsStatus(`${list.length} message(s) in storage.`);
  };

  const smsIndexOf = (idx) => (/^\d+$/.test(String(idx).trim()) ? Number(idx) : null);

  const readSms = async (idx) => {
    const n = smsIndexOf(idx);
    if (n === null) { setSmsStatus('Enter a message index (0 or more).'); return; }
    const f = await run('AT+CMGF=1');
    if (!f.ok) { setSmsStatus(describeResult(f)); return; }
    const r = await run(`AT+CMGR=${n}`, { prefixes: ['+CMGR:'], timeoutMs: 15000 });
    if (!r.ok) { setSmsStatus(describeResult(r)); return; }
    const msg = parseCmgr(r.lines);
    if (!msg) { setSmsStatus(`No message at index ${n}.`); setSmsRead(null); return; }
    setSmsRead({ ...msg, index: n });
    // Reading marks the message read on the modem; show the same in the list.
    setMessages((list) => list && list.map((m) => (m.index === n && m.status === 'REC UNREAD' ? { ...m, status: 'REC READ' } : m)));
    setNewSms((cur) => (cur?.index === n ? null : cur));
    setSmsStatus(`Read index ${n}.`);
  };

  const deleteSms = async (input) => {
    const idx = smsIndexOf(input);
    if (idx === null) { setSmsStatus('Enter a message index (0 or more).'); return; }
    if (!confirmAction(`Delete the SMS at index ${idx}? This cannot be undone.`, TOOL)) return;
    const r = await run(`AT+CMGD=${idx}`);
    if (!r.ok) { setSmsStatus(describeResult(r)); return; }
    setSmsRead((cur) => (cur && cur.index === idx ? null : cur));
    setSmsStatus(`Deleted index ${idx}.`);
    await loadSms();
  };

  const sendSms = async () => {
    const problem = validateSmsNumber(smsForm.to) || validateSmsText(smsForm.body);
    if (problem) { setSmsStatus(problem); return; }
    const f = await run('AT+CMGF=1');
    if (!f.ok) { setSmsStatus(describeResult(f)); return; }
    const to = smsForm.to.trim();
    const body = smsForm.body.replace(/\r?\n/g, '\r');
    const parts = smsPartCount(smsForm.body);
    addLog('sys', `message text sent after the prompt (${parts} part(s), not shown)`);
    setSmsStatus('Sending...');
    const r = await run(`AT+CMGS="${to}"`, { prompt: body, prefixes: ['+CMGS:'], timeoutMs: 60000 });
    record(TOOL, 'action', r.ok ? `SMS sent (${parts} part(s))` : `SMS not sent: ${describeResult(r)}`);
    if (r.ok) {
      const ref = parseCmgs(r.lines);
      setSmsStatus(`Sent${ref !== null ? `, message reference ${ref}` : ''}.`);
      setSmsForm((cur) => ({ ...cur, body: '' }));
    } else {
      setSmsStatus(`Not sent: ${describeResult(r)}`);
    }
  };

  // ---- GNSS --------------------------------------------------------------
  const gnssCmds = vendor === 'quectel'
    ? { start: 'AT+QGPS=1', stop: 'AT+QGPSEND', read: 'AT+QGPSLOC=2', prefix: '+QGPSLOC:', parse: parseQgpsloc }
    : { start: 'AT+CGPS=1', stop: 'AT+CGPS=0', read: 'AT+CGPSINFO', prefix: '+CGPSINFO:', parse: parseCgpsinfo };

  const gnssStart = async () => {
    const r = await run(gnssCmds.start);
    setGnssStatus(r.ok ? 'GNSS started. Wait for a fix (outdoors, a minute or more), then read the fix.' : `Start failed: ${describeResult(r)}`);
  };
  const gnssStop = async () => {
    const r = await run(gnssCmds.stop);
    setGnssStatus(r.ok ? 'GNSS stopped.' : `Stop failed: ${describeResult(r)}`);
  };
  const gnssRead = async () => {
    const r = await run(gnssCmds.read, { prefixes: [gnssCmds.prefix] });
    if (!r.ok) {
      const code = vendor === 'quectel' && r.error?.type === 'CME' ? r.error.code : null;
      setGnssStatus(QUECTEL_GNSS_ERRORS[code] || describeResult(r));
      setGnss(code === 516 ? { fix: false } : null);
      return;
    }
    const line = pick(r.lines, gnssCmds.prefix);
    const parsed = line ? gnssCmds.parse(line) : null;
    if (!parsed) { setGnssStatus('Reply not recognised.'); setGnss(null); return; }
    setGnss({ ...parsed, raw: line });
    setGnssStatus(parsed.fix ? 'Fix received.' : 'No fix yet.');
  };

  // ---- Quick commands and console ----------------------------------------
  const allowed = (cmd, question) => {
    const why = riskyReason(cmd);
    return !why || confirmAction(`${maskSecrets(cmd)} ${why}. ${question}`, TOOL);
  };

  const runQuick = async (cmd) => {
    if (!allowed(cmd, 'Send it?')) return;
    const r = await run(cmd);
    setLastQuick({ cmd: maskSecrets(cmd), lines: r.lines.map(maskSecrets), ok: r.ok, error: describeResult(r) });
  };

  const runCustomList = async () => {
    const cmds = parseQuickCommandText(customText);
    for (const cmd of cmds) {
      if (!allowed(cmd, 'Send it and continue the list?')) {
        addLog('sys', `List stopped before ${cmd}.`);
        return;
      }
      const r = await run(cmd);
      if (!r.ok) { addLog('sys', `List stopped at ${cmd}.`); return; }
    }
    addLog('sys', `List finished (${cmds.length} command(s)).`);
  };

  const sendConsole = async () => {
    const cmd = consoleInput.trim();
    if (!cmd) return;
    if (!allowed(cmd, 'Send it?')) return;
    if (maskSecrets(cmd) === cmd) setCmdHistory((h) => [cmd, ...h.filter((c) => c !== cmd)].slice(0, 50));
    setHistPos(-1);
    setConsoleInput('');
    await run(cmd);
  };

  const onConsoleKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendConsole(); return; }
    if (e.key === 'ArrowUp' && cmdHistory.length) {
      e.preventDefault();
      const next = Math.min(histPos + 1, cmdHistory.length - 1);
      setHistPos(next);
      setConsoleInput(cmdHistory[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.max(-1, histPos - 1);
      setHistPos(next);
      setConsoleInput(next < 0 ? '' : cmdHistory[next]);
    }
  };

  const copy = (text) => navigator.clipboard?.writeText(text);

  /** The one-click overview: everything read-only, one group after another. */
  const readModem = async () => {
    // A silent port would otherwise time out on every one of the commands below.
    if (!(await initModem())) return;
    await identify();
    await readSignal();
    await readNetwork();
    await readContexts();
  };

  // ---- Render ------------------------------------------------------------
  const webSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
  const noContext = !serial;
  const off = sample ? SAMPLE_REASON : !connected ? 'Connect a port first.' : '';
  const status = sample ? { state: 'idle', label: 'SAMPLE' }
    : !connected ? { state: 'offline', label: 'NOT CONNECTED' }
      : busy > 0 ? { state: 'busy', label: 'Waiting for reply' }
        : silent ? { state: 'error', label: 'No reply' }
          : { state: 'ready', label: `Port open ${serial?.baudRate ?? ''}` };
  const hasReadings = !!(identity || signal || operator || Object.keys(reg).length || Array.isArray(contexts));

  const saveReport = () => download(
    `modem-report${sample ? '-SAMPLE' : ''}-${Date.now()}.txt`,
    diagnosticReport({ identity, signal, reg, operator, contexts, history }, { includeIds, sample, when: new Date().toISOString() }),
    'text/plain',
  );

  const actions = (
    <>
      {sample && <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={exitSample} />}
      {!sample && !connected && (
        <ToolbarButton variant="primary" icon={Plug} label="Connect port" onClick={() => serial?.connect()} disabled={noContext || !webSerial} title="Pick the modem's AT port" />
      )}
      {!sample && !connected && <ToolbarButton icon={FlaskConical} label="Load sample" onClick={enterSample} />}
      {!sample && connected && <ToolbarButton variant="primary" icon={RefreshCw} label="Read modem" onClick={readModem} disabled={busy > 0} title="Init, identify, signal, network and PDP contexts" />}
      {!sample && connected && <ToolbarButton icon={Power} label="Disconnect" onClick={() => serial.disconnect()} />}
    </>
  );

  const toolbar = (
    <Toolbar>
      <label className="flex items-center gap-1.5 text-slate-300">Vendor
        <select className={FIELD} value={vendor} onChange={(e) => setVendor(e.target.value)} title="Chooses the cell-info and GNSS commands">
          {VENDORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      <ToolbarButton label="Init modem" onClick={initModem} disabled={!!off} title={off || 'Sends ATE0, ATV1, AT+CMEE=1'} />
      <label className="flex items-center gap-1.5 text-slate-300" title={off}>
        <input type="checkbox" checked={polling} onChange={(e) => setPolling(e.target.checked)} disabled={!!off} />
        Poll signal every
        <select className={FIELD} aria-label="Poll interval" value={pollSec} onChange={(e) => setPollSec(Number(e.target.value))}>
          {POLL_OPTIONS.map((s) => <option key={s} value={s}>{s} s</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      <ToolbarButton icon={FileText} label="Save report" onClick={saveReport} disabled={!hasReadings} title={hasReadings ? 'Text file of what has been read. No SMS or phone numbers.' : 'Read something first'} />
      <label className="flex items-center gap-1.5 text-slate-300">
        <input type="checkbox" checked={includeIds} onChange={(e) => setIncludeIds(e.target.checked)} />
        IDs in report
      </label>
    </Toolbar>
  );

  const panes = {
    module: <ModulePane identity={identity} off={off} onIdentify={identify} />,
    signal: (
      <SignalPane
        signal={signal} history={history} off={off} cellCommand={cellCommand}
        onRead={readSignal} onClear={() => setHistory([])}
        onCsv={() => download(`modem-signal${sample ? '-SAMPLE' : ''}-${Date.now()}.csv`, signalCsv(history), 'text/csv')}
      />
    ),
    network: <NetworkPane reg={reg} operator={operator} off={off} onRead={readNetwork} />,
    apn: <ApnPane contexts={contexts} attached={attached} form={apnForm} onForm={setApnForm} message={apnMsg} off={off} onRead={readContexts} onSet={setContext} />,
    sms: (
      <SmsPane
        messages={messages} open={smsRead} newSms={newSms} form={smsForm} status={smsStatus} off={off}
        onForm={setSmsForm} onLoad={loadSms} onSend={sendSms} onDelete={deleteSms} onDismiss={() => setNewSms(null)}
        onReadIndex={readSms}
        onOpen={(m) => { setSmsForm((f) => ({ ...f, index: String(m.index) })); if (sample) setSmsRead(m); else readSms(m.index); }}
      />
    ),
    gnss: <GnssPane gnss={gnss} status={gnssStatus} off={off} vendor={vendor} onStart={gnssStart} onRead={gnssRead} onStop={gnssStop} onCopy={() => copy(`${gnss.lat}, ${gnss.lon}`)} />,
    commands: <CommandsPane off={off} last={lastQuick} lastError={lastQuick?.error} custom={customText} onCustom={setCustomText} onQuick={runQuick} onRunList={runCustomList} />,
  };
  // The receiver commands are vendor specific.
  if (vendor === 'other') panes.gnss = <p className="rounded-lg border border-slate-800 p-3 text-slate-300">GNSS buttons are wired for SIMCom and Quectel only. Change Vendor, or type your module's commands in the console.</p>;

  return (
    <ProductShell
      title="AT Modem Console"
      subtitle="Cellular module diagnostics: identity, signal, network, APN, SMS, GNSS"
      icon={Radio}
      accent="emerald"
      surface="brushed"
      brand="CELL-AT"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span>{sample ? 'Sample modem, no port used' : connected ? `Serial ${serial?.baudRate ?? ''} bps` : 'No port open'}</span>
          <span>{log.length} console lines</span>
          <span className="ml-auto">SMS text, phone numbers and PINs are never written to the Session Log</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0 !py-1.5">Invented modem, network and messages. Nothing is sent to a port.</DemoBanner>}
      {noContext && <p className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-amber-200">This view has no serial context. Open the app and use the header to connect a port.</p>}
      {!noContext && !webSerial && !sample && <p className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-amber-200">Web Serial is not available in this browser. Use Chrome, Edge or Opera on desktop or Android.</p>}
      {stale && !connected && <p role="alert" className="shrink-0 rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-rose-200">Port closed. The values below are the last ones read, not live.</p>}
      {notice && <p role="status" className="shrink-0 text-emerald-200">{notice}</p>}

      <StatusBand identity={identity} signal={signal} operator={operator} reg={reg} />

      <SplitPane
        initial={0.62}
        min={300}
        left={(
          <>
            <nav aria-label="AT modem sections" className="sticky top-0 z-20 flex shrink-0 flex-wrap border-b border-slate-700 bg-cyber-dark">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={tab === id} data-testid={`at-tab-${id}`} onClick={() => setTab(id)} className={`border-b-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                  {label}{id === 'sms' && newSms ? ' •' : ''}
                </button>
              ))}
            </nav>
            <div className="flex shrink-0 flex-col gap-3">{panes[tab] ?? panes.module}</div>
          </>
        )}
        right={(
          <ConsoleDock
            log={log} logRef={logEndRef} off={off} input={consoleInput} onInput={setConsoleInput} onKey={onConsoleKey} onSend={sendConsole}
            onCopy={() => copy(log.map((e) => `${sample ? 'SAMPLE ' : ''}${e.ts} ${e.dir.toUpperCase()} ${e.text}`).join('\n'))}
            onClear={() => setLog([])}
          />
        )}
      />
    </ProductShell>
  );
}
