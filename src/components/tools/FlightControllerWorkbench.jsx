import React, { useState, useRef, useEffect } from 'react';
import {
  Activity, AlertTriangle, Cable, Cpu, Download, Fan, FlaskConical, LogOut, Pause, Plane, Play,
  Radio, Send, Terminal, Unplug, Usb,
} from 'lucide-react';
import { ProductShell, ToolbarButton, ToolbarSeparator, ACCENTS } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { useOptionalSerial } from '../../context/SerialContext';
import { record, useSessionError } from '../../utils/sessionLog';
import {
  MSP,
  MSP_BAUD_RATE,
  MspClient,
  MspRejectedError,
  MspTimeoutError,
  decodeApiVersion,
  decodeFcVariant,
  decodeFcVersion,
  decodeBoardInfo,
  decodeBuildInfo,
  CLI_ENTER_BYTES,
  cliLineBytes,
  endsWithCliPrompt,
} from '../../utils/mspProtocol';
import { EMPTY_DATA, applyFrame, riskOfCliCommand } from '../../utils/flightControllerView';
import { SAMPLE_BACKUP, SAMPLE_CAPTURE, SAMPLE_CLI, SAMPLE_DATA } from '../../data/samples/fc-configuratorSample';
import {
  StatusStrip, SetupView, ReceiverView, SensorsView, MotorsView, PortsView, CompareView, FileButton,
} from './flightController/views';

const TABS = [
  { id: 'setup', label: 'Setup', icon: Plane },
  { id: 'receiver', label: 'Receiver', icon: Radio },
  { id: 'sensors', label: 'Sensors', icon: Activity },
  { id: 'motors', label: 'Motors', icon: Fan },
  { id: 'ports', label: 'Ports', icon: Cable },
  { id: 'cli', label: 'CLI', icon: Terminal },
];

// Read-only MSP commands polled while a tab is on screen (the status strip needs the last two).
// Nothing else is ever requested.
const STRIP = [MSP.STATUS_EX, MSP.ANALOG];
const POLL_BY_TAB = {
  setup: [MSP.ATTITUDE, ...STRIP],
  receiver: [MSP.RC, ...STRIP],
  sensors: [MSP.RAW_IMU, ...STRIP],
  motors: [MSP.MOTOR, ...STRIP],
  ports: STRIP,
  cli: [],
};

const IDENTIFY_STEPS = [
  { key: 'api', cmd: MSP.API_VERSION, decode: decodeApiVersion },
  { key: 'variant', cmd: MSP.FC_VARIANT, decode: decodeFcVariant },
  { key: 'version', cmd: MSP.FC_VERSION, decode: decodeFcVersion },
  { key: 'board', cmd: MSP.BOARD_INFO, decode: decodeBoardInfo },
  { key: 'build', cmd: MSP.BUILD_INFO, decode: decodeBuildInfo },
];

const ZERO_STATS = { requests: 0, responses: 0, timeouts: 0, rejected: 0, stray: 0, corrupt: 0 };
const CLI_MAX_CHARS = 400000;
const FILE_MAX_BYTES = 1000000;
const HISTORY_MAX = 50;
const CAPTURE_TIMEOUT_MS = 90000;
const CAPTURE_IDLE_MS = 500;
const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function describeMspError(err) {
  if (err instanceof MspTimeoutError) return 'no reply (timeout)';
  if (err instanceof MspRejectedError) return 'not supported by this firmware';
  return err && err.message ? err.message : String(err);
}

function downloadTextFile(name, text) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** initialSample / initialTab exist for tests and deep links. */
export default function FlightControllerWorkbench({ onLogMessage, initialSample = false, initialTab = 'setup' }) {
  const serial = useOptionalSerial();
  const serialRef = useRef(serial);
  useEffect(() => { serialRef.current = serial; });
  const connected = Boolean(serial && serial.isConnected);
  const [error, setError] = useSessionError('FC');

  const boardId = serial ? serial.activeBoardId : undefined;
  const [sampleOn, setSample] = useState(initialSample);
  // A real connection always wins over the sample.
  const sample = sampleOn && !connected;

  const [tab, setTab] = useState(initialTab);
  const tabRef = useRef(tab);
  useEffect(() => { tabRef.current = tab; }, [tab]);

  // 'msp' = binary MSP traffic, 'entering' = '#' is being sent (MSP replies still decoded), 'cli' = text CLI.
  const [mode, setMode] = useState('msp');
  const modeRef = useRef('msp');

  const [polling, setPolling] = useState(true);
  const [data, setData] = useState(EMPTY_DATA);
  const [stats, setStats] = useState(ZERO_STATS);
  const [identifying, setIdentifying] = useState(false);

  const [cliText, setCliText] = useState('');
  const [cliInput, setCliInput] = useState('');
  const [pending, setPending] = useState(null); // CLI line waiting for a confirmation
  const [capture, setCapture] = useState(null); // { label, variant, text, running, incomplete, chars }
  const [files, setFiles] = useState({ a: null, b: null }); // saved diff / dump files
  const [cliView, setCliView] = useState('terminal');
  const historyRef = useRef({ list: [], at: 0 });
  const sessionRef = useRef(0); // bumped when the port or board changes: older async work gives up
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);
  const exitTimerRef = useRef(null);
  const outputRef = useRef(null);

  const clientRef = useRef(null);
  const cliDecoderRef = useRef(null);
  const captureRef = useRef(null); // { label, text, timer, timeout }

  const getClient = () => {
    if (!clientRef.current) {
      clientRef.current = new MspClient({
        timeoutMs: 400,
        send: (bytes) => {
          const s = serialRef.current;
          if (!s || !s.isConnected) throw new Error('serial port is not connected');
          return s.sendRawBytes(bytes);
        },
      });
    }
    return clientRef.current;
  };

  const setModeBoth = (next) => {
    modeRef.current = next;
    setMode(next);
  };

  // ---- CLI capture (diff all / dump) -------------------------------------
  const finishCapture = (incomplete) => {
    const cap = captureRef.current;
    if (!cap) return;
    clearTimeout(cap.timer);
    clearTimeout(cap.timeout);
    captureRef.current = null;
    setCapture({ label: cap.label, variant: cap.variant, text: cap.text, running: false, incomplete, chars: cap.text.length });
    if (onLogMessage) onLogMessage(`${cap.label} captured (${cap.text.length} chars${incomplete ? ', incomplete' : ''}).`, incomplete ? 'warn' : 'info');
  };

  const checkCapture = () => {
    const cap = captureRef.current;
    if (cap && endsWithCliPrompt(cap.text)) finishCapture(false);
  };

  // Received text while in CLI mode: transcript for the terminal view, plus any running capture.
  const appendCli = (text) => {
    setCliText((prev) => {
      const next = prev + text;
      return next.length > CLI_MAX_CHARS ? next.slice(next.length - CLI_MAX_CHARS) : next;
    });
    const cap = captureRef.current;
    if (cap) {
      cap.text += text;
      clearTimeout(cap.timer);
      cap.timer = setTimeout(checkCapture, CAPTURE_IDLE_MS);
      setCapture((c) => (c && c.running ? { ...c, chars: cap.text.length } : c));
    }
  };

  // ---- RX routing -----------------------------------------------------------
  useEffect(() => {
    if (!serial || !serial.subscribeRx) return undefined;
    return serial.subscribeRx((bytes, boardId) => {
      const s = serialRef.current;
      if (s && boardId !== undefined && boardId !== s.activeBoardId) return;
      if (modeRef.current === 'cli') {
        if (!cliDecoderRef.current) cliDecoderRef.current = new TextDecoder('utf-8', { fatal: false });
        const text = cliDecoderRef.current.decode(bytes, { stream: true });
        if (text) appendCli(text);
        return;
      }
      clientRef.current?.feed(bytes);
    });
    // appendCli only touches refs and stable setters, so the first closure stays valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serial && serial.subscribeRx]);

  // ---- Poll loop: one read at a time, only for the visible tab --------------
  useEffect(() => {
    if (!connected || !polling) return undefined;
    let cancelled = false;
    const run = async () => {
      while (!cancelled) {
        const list = POLL_BY_TAB[tabRef.current] || [];
        if (modeRef.current !== 'msp' || list.length === 0) {
          await sleep(150);
          continue;
        }
        for (const cmd of list) {
          if (cancelled || modeRef.current !== 'msp') break;
          const client = getClient();
          try {
            const frame = await client.request(cmd);
            if (!cancelled) setData((d) => applyFrame(d, cmd, frame.payload));
          } catch (err) {
            if (cancelled) break;
            const msg = describeMspError(err);
            setData((d) => ({ ...d, cmdErrors: { ...d.cmdErrors, [cmd]: msg } }));
          }
          if (!cancelled && clientRef.current) setStats({ ...clientRef.current.counts });
        }
      }
    };
    run();
    return () => { cancelled = true; };
    // getClient only closes over refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, polling]);

  // Drop everything that belonged to the board when the port goes away or another board is selected,
  // so a second flight controller never inherits the first one's identity or readings.
  useEffect(() => {
    if (connected) setSample(false);
    return () => {
      if (!connected) return;
      sessionRef.current += 1;
      clearTimeout(exitTimerRef.current);
      if (clientRef.current) clientRef.current.close();
      clientRef.current = null;
      cliDecoderRef.current = null;
      modeRef.current = 'msp';
      setMode('msp');
      setPending(null);
      setData(EMPTY_DATA);
      setStats(ZERO_STATS);
      setIdentifying(false);
      if (captureRef.current) finishCapture(true);
    };
    // finishCapture only uses refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, boardId]);

  useEffect(() => () => {
    clearTimeout(exitTimerRef.current);
    const cap = captureRef.current;
    if (cap) { clearTimeout(cap.timer); clearTimeout(cap.timeout); captureRef.current = null; }
  }, []);

  // Keep the newest CLI output in view.
  useEffect(() => {
    const el = outputRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [cliText, tab, cliView, sample]);

  // ---- Actions --------------------------------------------------------------
  const onConnect = async () => {
    setError('');
    try {
      await serial.connect();
      if (onLogMessage) onLogMessage(`Flight controller port opened at ${serial.baudRate} bps.`, 'info');
    } catch (err) {
      setError(`Connect failed: ${err && err.message ? err.message : err}`);
    }
  };

  const runIdentify = async () => {
    if (!connected || modeRef.current !== 'msp' || identifying) return;
    const session = sessionRef.current;
    setIdentifying(true);
    const client = getClient();
    const found = {};
    const errs = {};
    for (const step of IDENTIFY_STEPS) {
      try {
        const frame = await client.request(step.cmd);
        const v = step.decode(frame.payload);
        if (v) found[step.key] = v;
        else errs[step.key] = `short payload (${frame.payload.length} bytes)`;
      } catch (err) {
        errs[step.key] = describeMspError(err);
      }
      if (session !== sessionRef.current) return;
    }
    setData((d) => ({ ...d, identify: found, identifyErr: errs }));
    setStats({ ...client.counts });
    setIdentifying(false);
    if (onLogMessage) {
      const name = found.variant ? found.variant.name : 'unknown firmware';
      onLogMessage(`MSP identify finished: ${name}${found.version ? ` ${found.version.version}` : ''}.`, found.api ? 'info' : 'warn');
    }
  };

  const enterCli = async () => {
    if (!connected || identifying || modeRef.current !== 'msp') return;
    const session = sessionRef.current;
    setError('');
    setPending(null);
    setCliText('');
    setCliView('terminal');
    setModeBoth('entering');
    // Let any in-flight MSP reply finish (it is still decoded: the mode is not 'cli' yet) before sending '#'.
    await sleep(450);
    if (session !== sessionRef.current) return;
    try {
      setModeBoth('cli');
      await serialRef.current.sendRawBytes(CLI_ENTER_BYTES);
      if (onLogMessage) onLogMessage('Sent # to enter the CLI. MSP polling is paused.', 'info');
    } catch (err) {
      setError(`CLI entry failed: ${err && err.message ? err.message : err}`);
      setModeBoth('msp');
    }
  };

  const sendCliLine = async (line) => {
    if (!connected || modeRef.current !== 'cli') return false;
    try {
      await serialRef.current.sendRawBytes(cliLineBytes(line));
      return true;
    } catch (err) {
      setError(`CLI send failed: ${err && err.message ? err.message : err}`);
      return false;
    }
  };

  const remember = (line) => {
    const h = historyRef.current;
    if (h.list[h.list.length - 1] !== line) h.list = [...h.list.slice(-(HISTORY_MAX - 1)), line];
    h.at = h.list.length;
  };

  const onHistoryKey = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const h = historyRef.current;
    if (!h.list.length) return;
    e.preventDefault();
    h.at = Math.max(0, Math.min(h.list.length, h.at + (e.key === 'ArrowUp' ? -1 : 1)));
    setCliInput(h.list[h.at] || '');
  };

  const submitCliInput = () => {
    const line = cliInput.trim();
    if (!line || modeRef.current !== 'cli' || captureRef.current) return;
    const risk = riskOfCliCommand(line);
    if (risk) {
      setPending({ line, ...risk });
      return;
    }
    remember(line);
    sendCliLine(line);
    setCliInput('');
  };

  const confirmPending = async () => {
    const { line, reboots } = pending;
    setPending(null);
    record('FC', 'action', `Confirmed CLI command: ${line}`);
    remember(line);
    setCliInput('');
    if (!(await sendCliLine(line)) || !reboots) return;
    if (onLogMessage) onLogMessage(`Sent ${line}: the flight controller reboots.`, 'warn');
    // Leave CLI mode after the reboot is requested; the MSP poll resumes if the FC answers again.
    const session = sessionRef.current;
    exitTimerRef.current = setTimeout(() => { if (session === sessionRef.current) setModeBoth('msp'); }, 500);
  };

  const startCapture = async (label, command) => {
    if (!connected || modeRef.current !== 'cli' || captureRef.current) return;
    const variant = dataRef.current.identify.variant?.name || 'flight-controller';
    const cap = { label, variant, text: '', timer: null, timeout: null };
    captureRef.current = cap;
    cap.timeout = setTimeout(() => finishCapture(true), CAPTURE_TIMEOUT_MS);
    setPending(null);
    setCliView('terminal');
    setCapture({ label, variant, text: '', running: true, incomplete: false, chars: 0 });
    if (!(await sendCliLine(command))) finishCapture(true);
  };

  const loadFile = async (slot, file) => {
    if (file.size > FILE_MAX_BYTES) {
      setError(`${file.name} is ${file.size} bytes. A diff or dump is well under ${FILE_MAX_BYTES} bytes.`);
      return;
    }
    try {
      const text = await file.text();
      setError('');
      setFiles((f) => ({ ...f, [slot]: { name: file.name, text } }));
    } catch (err) {
      setError(`Could not read ${file.name}: ${err.message}`);
    }
  };

  // ---- Render ---------------------------------------------------------------
  if (!serial) {
    return (
      <div className="p-4 text-xs font-mono text-slate-300">
        The flight controller tools need the app's serial context. Open this tool from the main app.
      </div>
    );
  }

  const a = ACCENTS.orange;
  const webSerialMissing = serial.hasWebSerialSupport === false;
  const baudMismatch = Number(serial.baudRate) !== MSP_BAUD_RATE;
  const hasNoReplies = connected && mode === 'msp' && stats.requests >= 3 && stats.responses === 0;
  const identified = Boolean(data.identify.variant || data.identify.api);
  const capturing = Boolean(capture && capture.running);
  const view = sample ? SAMPLE_DATA : data;
  const shownCapture = sample ? SAMPLE_CAPTURE : capture;
  const shownFiles = sample ? { a: SAMPLE_BACKUP, b: null } : files;
  const captureSource = shownCapture && !shownCapture.running && shownCapture.text
    ? { name: `${sample ? 'sample ' : ''}${shownCapture.label} capture`, text: shownCapture.text }
    : null;
  const sideB = shownFiles.b || captureSource;
  const portSource = captureSource || shownFiles.b || shownFiles.a;
  const cliMode = sample ? 'cli' : mode;

  let lamp = { state: 'offline', label: 'DISCONNECTED' };
  if (sample) lamp = { state: 'idle', label: 'SAMPLE' };
  else if (connected) {
    if (identifying) lamp = { state: 'busy', label: 'READING IDENTITY' };
    else if (capturing) lamp = { state: 'busy', label: 'CAPTURING' };
    else if (mode !== 'msp') lamp = { state: 'ready', label: mode === 'cli' ? 'CONNECTED CLI' : 'ENTERING CLI' };
    else if (hasNoReplies) lamp = { state: 'error', label: 'NO MSP REPLY' };
    else lamp = { state: 'ready', label: `CONNECTED ${serial.baudRate} bps` };
  }

  // Exactly one primary action per state; on the CLI tab it lives in the CLI bar.
  const primary = (when) => (when ? 'primary' : 'ghost');
  const onCli = tab === 'cli';
  const actions = (
    <>
      {!connected && <ToolbarButton variant={primary(!sample)} icon={Usb} label="Connect serial port" onClick={onConnect} disabled={webSerialMissing || sample} title={sample ? SAMPLE_REASON : 'Choose the flight controller USB port'} />}
      {!connected && <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={() => { setSample(!sample); setPending(null); }} active={sample} />}
      <ToolbarButton
        variant={primary(connected && !identified && !onCli)}
        icon={Cpu}
        label={identifying ? 'Reading...' : 'Read identity'}
        onClick={runIdentify}
        disabled={!connected || mode !== 'msp' || identifying}
        title={sample ? SAMPLE_REASON : 'Five read-only requests; nothing is written'}
      />
      {connected && !onCli && (
        <ToolbarButton variant={primary(identified)} icon={polling ? Pause : Play} label={polling ? 'Pause polling' : 'Resume polling'} onClick={() => setPolling((p) => !p)} disabled={mode !== 'msp'} />
      )}
      {connected && (
        <>
          <ToolbarSeparator />
          <ToolbarButton icon={Unplug} label="Disconnect" onClick={() => serial.disconnect()} />
        </>
      )}
    </>
  );

  const fileControls = (slots) => slots.map(([slot, label]) => (
    <FileButton key={slot} label={label} onFile={(f) => loadFile(slot, f)} disabled={sample} title={sample ? SAMPLE_REASON : 'A saved diff or dump text file'} />
  ));

  const downloadCapture = () => {
    const cap = shownCapture;
    const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '');
    const name = `${sample ? 'sample' : cap.variant.replace(/\s+/g, '-').toLowerCase()}-${cap.label.replace(/\s+/g, '-')}-${stamp}.txt`;
    downloadTextFile(name, cap.text);
  };

  const cliPanel = (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {cliMode === 'msp' || cliMode === 'entering' ? (
          <ToolbarButton variant={primary(connected)} icon={Terminal} label="Enter CLI (#)" onClick={enterCli} disabled={!connected || identifying || mode !== 'msp'} />
        ) : (
          <>
            <ToolbarButton variant={primary(!sample)} icon={Download} label="Capture diff all" onClick={() => startCapture('diff all', 'diff all')} disabled={sample || capturing} title={sample ? SAMPLE_REASON : undefined} />
            <ToolbarButton label="Capture dump" onClick={() => startCapture('dump', 'dump')} disabled={sample || capturing} title={sample ? SAMPLE_REASON : undefined} />
            <ToolbarButton icon={LogOut} label="Exit CLI" onClick={() => setPending({ line: 'exit', ...riskOfCliCommand('exit') })} disabled={sample || capturing} title={sample ? SAMPLE_REASON : undefined} />
          </>
        )}
        {captureSource && (
          <ToolbarButton icon={Download} label={`Save ${shownCapture.label} (${shownCapture.chars} chars)`} onClick={downloadCapture} active />
        )}
        <span className="flex-1" />
        <div role="tablist" aria-label="CLI views" className="flex gap-1">
          {[['terminal', 'Terminal'], ['compare', 'Compare']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={cliView === id} onClick={() => setCliView(id)} className={`rounded-md border px-2.5 py-1 text-xs font-bold uppercase ${cliView === id ? `${a.border} ${a.bg} ${a.text}` : 'border-transparent text-slate-300 hover:bg-slate-800'}`}>{label}</button>
          ))}
        </div>
      </div>

      {capturing && <p className="text-xs text-orange-300">Capturing "{capture.label}"... {capture.chars} chars so far. Finishes when the # prompt returns.</p>}
      {!sample && capture && !capture.running && capture.incomplete && (
        <p className="text-xs text-amber-300">Capture of "{capture.label}" stopped before the # prompt returned. The file may be incomplete.</p>
      )}

      {pending && (
        <div role="alertdialog" aria-label="Confirm CLI command" className="space-y-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
          <p className="flex items-center gap-2 font-bold text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />{pending.title}</p>
          <p className="text-slate-200">{pending.body}</p>
          <div className="flex flex-wrap gap-2">
            <ToolbarButton variant="danger" label={pending.button} onClick={confirmPending} />
            <ToolbarButton label="Cancel" onClick={() => setPending(null)} />
          </div>
        </div>
      )}

      {cliView === 'terminal' ? (
        <>
          <pre ref={outputRef} className="min-h-[16rem] flex-1 basis-0 overflow-auto whitespace-pre-wrap break-all rounded-md border border-slate-800 bg-slate-950 p-2 text-xs text-slate-100" aria-label="CLI output">
            {sample ? SAMPLE_CLI : cliText || (mode === 'cli' ? '' : 'CLI output appears here after you enter the CLI.')}
          </pre>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submitCliInput(); }}>
            <input
              value={cliInput}
              onChange={(e) => setCliInput(e.target.value)}
              onKeyDown={onHistoryKey}
              disabled={sample || mode !== 'cli' || capturing}
              placeholder={sample ? SAMPLE_REASON : mode === 'cli' ? 'CLI command (status, get, set ...). Up/Down recalls.' : 'Enter the CLI first'}
              className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-orange-400 disabled:opacity-60"
              aria-label="CLI command"
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" disabled={sample || mode !== 'cli' || capturing || !cliInput.trim()} className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1 text-xs font-bold uppercase text-slate-200 hover:bg-slate-800 disabled:opacity-40">
              <Send className="h-3.5 w-3.5" />Send
            </button>
          </form>
          <p className="text-xs text-slate-400">
            Commands are sent only when you type them or press a capture button. exit, save, defaults, bl, motor and ESC commands ask first.
          </p>
        </>
      ) : (
        <CompareView a={shownFiles.a} b={sideB} fileControls={fileControls([['a', 'Load A'], ['b', 'Load B']])} />
      )}
    </div>
  );

  return (
    <ProductShell
      title="Flight Controller Configurator"
      subtitle="Betaflight / INAV over MSP and CLI"
      icon={Plane}
      accent="orange"
      surface="carbon"
      brand="FC-TUNE"
      status={lamp}
      actions={actions}
      toolbar={<StatusStrip data={view} mode={sample && !onCli ? 'msp' : cliMode} />}
      footer={sample ? <span>Sample device: no requests are sent.</span> : (
        <>
          <span>requests {stats.requests}</span>
          <span>replies {stats.responses}</span>
          <span>timeouts {stats.timeouts}</span>
          <span>not supported {stats.rejected}</span>
          <span>bad frames {stats.corrupt}</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample flight controller: every value, port and CLI line below is made up. No hardware is used.</DemoBanner>}
      {webSerialMissing && !sample && (
        <p className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-300">
          Web Serial is not available in this browser. Use Chrome, Edge or Opera on desktop or Android.
        </p>
      )}
      {baudMismatch && !sample && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-300">
          <AlertTriangle className="h-4 w-4" />
          <span>The port is set to {serial.baudRate} bps. MSP and CLI on this tool use {MSP_BAUD_RATE} bps.</span>
          {connected
            ? <span>Disconnect to change it.</span>
            : <ToolbarButton label={`Set ${MSP_BAUD_RATE}`} onClick={() => serial.setBaudRate(MSP_BAUD_RATE)} />}
        </div>
      )}
      {error && <p role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-300">{error}</p>}
      {hasNoReplies && (
        <p className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-300">
          No MSP replies after {stats.requests} requests. Check that the flight controller is powered, this is its USB serial port,
          the port is at {MSP_BAUD_RATE} bps, and the board is not sitting in the CLI (unplug it, plug it back in and connect again).
        </p>
      )}
      {!connected && !sample && (
        <p className="shrink-0 rounded-md border border-dashed border-slate-700 bg-slate-950/60 p-2 text-xs text-slate-300">
          Plug in the flight controller (Betaflight or INAV) and press Connect serial port; it is read at {MSP_BAUD_RATE} bps.
          Nothing is shown until the flight controller answers. Without a board, try Sample device.
        </p>
      )}

      <div className={`flex min-h-0 flex-col gap-3 @md:flex-row ${onCli ? 'flex-1' : ''}`}>
        <nav role="tablist" aria-label="Flight controller views" className="flex shrink-0 gap-1 overflow-x-auto @md:w-36 @md:flex-col @md:self-start @md:overflow-visible">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-bold uppercase tracking-wide @md:border-b-0 @md:border-l-4 ${tab === t.id ? `${a.bg} ${a.text} border-orange-400` : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`}
            >
              <t.icon className="h-4 w-4 shrink-0" aria-hidden="true" />{t.label}
            </button>
          ))}
        </nav>
        <div role="tabpanel" className="flex min-h-0 min-w-0 flex-1 flex-col">
          {tab === 'setup' && <SetupView data={view} />}
          {tab === 'receiver' && <ReceiverView data={view} onResetRange={() => setData((d) => ({ ...d, rcRange: [] }))} />}
          {tab === 'sensors' && <SensorsView data={view} />}
          {tab === 'motors' && <MotorsView data={view} />}
          {tab === 'ports' && <PortsView source={portSource} fileControls={fileControls([['b', 'Load diff or dump']])} />}
          {tab === 'cli' && cliPanel}
        </div>
      </div>
    </ProductShell>
  );
}
