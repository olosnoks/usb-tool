import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Router, Usb, Power, Flame, Home, Target, Play, Pause, Square, Upload, Fan, RotateCcw, Unlock, Send, Activity, Wrench, OctagonX, FlaskConical, Snowflake, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { useOptionalSerial } from '../../context/SerialContext';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, EmptyState, DataTable } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { GCODE_SAMPLES } from '../../data/samples/gcode-senderSample';
import { AxisReadout, ConsoleLines, INPUT, KEY, KEY_PRIMARY, Pane, ProgramList, TempChart, Toolpath } from './GcodeSenderViews';
import {
  REALTIME, prepareGcodeLines, classifyLine, createLineSplitter, buildJog, homeLines, zeroLines,
  hotendLines, bedLines, fanLines, autoReportLines, extrudeLines, feedOverrideLines, normalizeConsoleLine, makeTempSample,
  appendTempSample, estimateRemainingMs, utf8Length, parsePosition, mergeGrblStatus, stopCommand, startBlocker, GcodeStreamer,
} from '../../utils/gcodeSender';

const enc = new TextEncoder();
const JOG_STEPS = [0.1, 1, 10, 100];
const SAMPLE_REASON = 'Sample mode: nothing is sent. Leave the sample to use a machine.';

/** The status lamp for the current state. SAMPLE only ever applies with nothing connected. */
export function gcodeLamp({ sample, connected, firmware, jobState, percent = 0, machine, baudRate }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!connected) return { state: 'offline', label: 'NOT CONNECTED' };
  if (machine === 'Alarm') return { state: 'error', label: 'ALARM' };
  if (jobState === 'halted') return { state: 'error', label: 'Job halted' };
  if (jobState === 'running') return { state: 'busy', label: `Running ${Math.floor(percent)}%` };
  if (jobState === 'paused') return { state: 'busy', label: 'Job paused' };
  if (!firmware) return { state: 'idle', label: 'No firmware yet' };
  if (firmware === 'grbl' && machine) return { state: machine === 'Idle' ? 'ready' : 'busy', label: machine };
  return { state: 'ready', label: `Connected ${baudRate ?? ''}`.trim() };
}

/** Walk the console history. index null means "not browsing". */
export function stepHistory(history, index, delta) {
  if (!history.length) return { index: null, text: '' };
  const next = (index ?? history.length) + delta;
  if (next >= history.length) return { index: null, text: '' };
  const i = Math.max(0, next);
  return { index: i, text: history[i] };
}

const fmtClock = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** initialSample ('grbl' | 'marlin') exists for tests. */
export default function GcodeSenderWorkbench({ initialSample = null }) {
  const serial = useOptionalSerial();
  const connected = !!serial?.isConnected;

  // Latest serial context for callbacks that outlive a render.
  const serialRef = useRef(serial);
  serialRef.current = serial;

  const [detected, setDetected] = useState(null);      // { firmware, version } from a real reply
  const [fwChoice, setFwChoice] = useState('auto');    // 'auto' | 'marlin' | 'grbl'
  const liveFw = fwChoice === 'auto' ? (detected?.firmware ?? null) : fwChoice;
  // Sample data is a display overlay only: it never enters the live state below,
  // so a sample file or reading can never be sent to (or shown as) a machine.
  const [sampleKind, setSampleKind] = useState(initialSample);
  const sample = !connected && sampleKind ? GCODE_SAMPLES[sampleKind] : null;
  const fw = sample ? sample.firmware : liveFw;
  const [position, setPosition] = useState(null);      // Marlin M114 reply
  const outstandingRef = useRef({ n: 0, at: 0 });      // manual lines not yet answered
  const stoppedAtRef = useRef(0);                      // GRBL: controller may still hold job lines
  const [heldLines, setHeldLines] = useState(false);
  const historyRef = useRef([]);
  const historyAtRef = useRef(null);
  const detectedRef = useRef(detected);
  detectedRef.current = detected;

  const [log, setLog] = useState([]);
  const [consoleText, setConsoleText] = useState('');
  const t0Ref = useRef(Date.now());

  // Marlin temperatures
  const [tempHistory, setTempHistory] = useState([]);
  const [lastTemps, setLastTemps] = useState(null);
  const [hotendSet, setHotendSet] = useState('210');
  const [bedSet, setBedSet] = useState('60');
  const [autoSec, setAutoSec] = useState('2');
  const [fanValue, setFanValue] = useState(255);
  const [override, setOverride] = useState(100);
  const [extrudeMm, setExtrudeMm] = useState('5');
  const [extrudeFeed, setExtrudeFeed] = useState('300');
  const pendingReadRef = useRef(0);

  // GRBL status and settings
  const [grblStatus, setGrblStatus] = useState(null);
  const [polling, setPolling] = useState(true);
  const grblRef = useRef(null);
  const [settings, setSettings] = useState(null);
  const collectSettingsRef = useRef(false);

  // Jog
  const [step, setStep] = useState(1);
  const [feed, setFeed] = useState('1000');

  // File streaming
  const [fileName, setFileName] = useState('');
  const [commands, setCommands] = useState([]);
  const [skipped, setSkipped] = useState(0);
  const [loadError, setLoadError] = useState('');
  const streamerRef = useRef(null);
  const streamStartRef = useRef(0);
  const [streamProg, setStreamProg] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const streaming = !!streamProg && (streamProg.state === 'running' || streamProg.state === 'paused');
  const streamingRef = useRef(false);
  streamingRef.current = streaming;

  const addLog = useCallback((dir, text) => {
    setLog((prev) => [...prev.slice(-399), { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, dir, text }]);
  }, []);

  const writeBytes = useCallback((bytes) => {
    const s = serialRef.current;
    if (!s?.isConnected) {
      addLog('err', 'Not connected. Connect the serial port first.');
      return false;
    }
    Promise.resolve(s.sendRawBytes(bytes)).catch((err) => addLog('err', `Write failed: ${err.message}`));
    return true;
  }, [addLog]);

  const sendLine = useCallback((text) => {
    const t = normalizeConsoleLine(text);
    if (!t) return false;
    if (streamingRef.current) {
      addLog('err', 'A file is streaming. Manual commands are disabled until it finishes or stops.');
      return false;
    }
    if (!writeBytes(enc.encode(`${t}\n`))) return false;
    addLog('tx', t);
    outstandingRef.current = { n: outstandingRef.current.n + 1, at: Date.now() };
    // A motion command makes the last M114 position out of date.
    if (/^(G0|G1|G28|G92)(\s|$)/i.test(t)) setPosition(null);
    return true;
  }, [addLog, writeBytes]);

  const sendLines = (lines) => {
    for (const l of lines) if (!sendLine(l)) return;
  };

  // --- Receive path -------------------------------------------------------------

  const refreshProgress = () => {
    const s = streamerRef.current;
    if (!s) return;
    setStreamProg(s.progress());
  };

  const pumpStream = () => {
    const s = streamerRef.current;
    if (!s) return;
    for (const text of s.pump()) {
      writeBytes(enc.encode(text));
      addLog('tx', text.trim());
    }
    refreshProgress();
  };

  const handleLine = (line) => {
    const c = classifyLine(line);
    const streamingNow = streamingRef.current;

    const waiting = outstandingRef.current;
    if (!streamingNow && waiting.n > 0) {
      if (c.type === 'ok' || c.type === 'grbl-error') outstandingRef.current = { n: waiting.n - 1, at: Date.now() };
      else if (c.type === 'busy') outstandingRef.current = { ...waiting, at: Date.now() };
    }

    // A reset banner means the controller dropped everything it had queued.
    if (/^(Grbl\s|start$)/i.test(line.trim())) {
      outstandingRef.current = { n: 0, at: 0 };
      stoppedAtRef.current = 0;
      setHeldLines(false);
      grblRef.current = null;
      if (streamingNow) abandonStream('The controller restarted during the job.');
    }

    const pos = parsePosition(line);
    if (pos) setPosition(pos);

    switch (c.type) {
      case 'grbl-status': {
        const next = { ...mergeGrblStatus(grblRef.current, c.status), at: Date.now() };
        grblRef.current = next;
        setGrblStatus(next);
        // Idle some time after a stop means nothing is left in the controller.
        if (next.state === 'Idle' && stoppedAtRef.current && Date.now() - stoppedAtRef.current > 500) {
          stoppedAtRef.current = 0;
          setHeldLines(false);
        }
        if (!detectedRef.current) setDetected({ firmware: 'grbl', version: null });
        return;
      }
      case 'grbl-version':
        setDetected({ firmware: 'grbl', version: c.version });
        addLog('rx', line);
        return;
      case 'marlin-firmware':
        setDetected({ firmware: 'marlin', version: c.info.version });
        addLog('rx', line);
        return;
      case 'grbl-setting':
        if (collectSettingsRef.current) setSettings((prev) => [...(prev || []), { id: c.id, value: c.value, comment: c.comment }]);
        return;
      default:
        break;
    }

    if (c.type !== 'ok' || !streamingNow) addLog('rx', line);

    const temps = c.type === 'temp' ? c.temps : c.type === 'ok' ? c.temp : null;
    if (temps) {
      pendingReadRef.current = 0;
      setLastTemps(temps);
      setTempHistory((h) => appendTempSample(h, makeTempSample((Date.now() - t0Ref.current) / 1000, temps)));
    }

    if (c.type === 'ok' && collectSettingsRef.current) collectSettingsRef.current = false;

    const s = streamerRef.current;
    if (s && ['ok', 'resend', 'grbl-error', 'grbl-alarm', 'marlin-error'].includes(c.type)) {
      const before = s.state;
      const events = s.receive(c);
      for (const e of events) {
        if (e.type === 'resend') addLog('err', `Printer asked for line ${e.lineNumber}; resending from there.`);
        if (e.type === 'warning') addLog('err', `Warning (Marlin will resend): ${e.message}`);
        if (e.type === 'error') addLog('err', e.message);
      }
      if (s.state !== before && s.state === 'done') addLog('sys', 'Stream finished.');
      if (s.state !== before && s.state === 'halted') addLog('err', `Stream halted: ${s.reason}`);
      pumpStream();
    }
  };
  const handleLineRef = useRef(handleLine);
  handleLineRef.current = handleLine;

  useEffect(() => {
    if (!serial?.subscribeRx) return undefined;
    const splitter = createLineSplitter();
    return serial.subscribeRx((bytes, boardId) => {
      // Other boards' replies must not be counted as this machine's acknowledgements.
      const active = serialRef.current?.activeBoardId;
      if (boardId && active && boardId !== active) return;
      for (const line of splitter.push(bytes)) handleLineRef.current?.(line);
    });
  }, [serial?.subscribeRx]);

  // --- Connection lifecycle ----------------------------------------------------------

  const detect = useCallback(() => {
    if (streamingRef.current) return;
    addLog('sys', 'Detecting firmware: sending $I (GRBL) and M115 (Marlin).');
    sendLine('$I');
    sendLine('M115');
  }, [addLog, sendLine]);

  /** Forget everything the machine told us; it no longer describes what is connected. */
  const forgetMachine = () => {
    setDetected(null);
    setGrblStatus(null);
    grblRef.current = null;
    setLastTemps(null);
    setTempHistory([]);
    setPosition(null);
    setSettings(null);
    collectSettingsRef.current = false;
    outstandingRef.current = { n: 0, at: 0 };
    pendingReadRef.current = 0;
    stoppedAtRef.current = 0;
    setHeldLines(false);
  };

  /** End a job without writing anything (the link it was using has gone). */
  const abandonStream = (reason) => {
    const s = streamerRef.current;
    if (!s || (s.state !== 'running' && s.state !== 'paused')) return;
    s.stop();
    streamingRef.current = false;
    refreshProgress();
    addLog('err', reason);
  };

  // Another board became active: writes would now go to a different device.
  const boardId = serial?.activeBoardId;
  const boardRef = useRef(boardId);
  useEffect(() => {
    if (boardRef.current === boardId) return;
    boardRef.current = boardId;
    abandonStream('The active serial board changed, so the job was abandoned. Check the machine.');
    forgetMachine();
  }, [boardId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (connected) {
      // Leaving sample mode for good: a real machine is here.
      setSampleKind(null);
      const id = setTimeout(() => detect(), 400);
      return () => clearTimeout(id);
    }
    abandonStream('The connection was lost during the job. Check the machine.');
    forgetMachine();
    return undefined;
  }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps

  // GRBL status polling (realtime '?', not queued and never counted as an ok).
  useEffect(() => {
    if (!connected || fw !== 'grbl' || !polling) return undefined;
    const id = setInterval(() => writeBytes(Uint8Array.of(REALTIME.STATUS)), 250);
    return () => clearInterval(id);
  }, [connected, fw, polling, writeBytes]);

  // Clock for elapsed time and ETA while a stream runs.
  useEffect(() => {
    if (!streaming) return undefined;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [streaming]);

  // --- Actions ----------------------------------------------------------------------

  const realtime = (byte, label) => {
    if (!writeBytes(Uint8Array.of(byte))) return;
    addLog('tx', label);
  };

  const readTemps = () => {
    pendingReadRef.current = Date.now();
    sendLine('M105');
  };

  const setAuto = (seconds) => {
    try { sendLines(autoReportLines(seconds)); } catch (e) { addLog('err', e.message); }
  };

  const doJog = (axis, dir) => {
    if (!fw || sample) return;
    try {
      const lines = buildJog(fw, { axis, distance: dir * step, feed: Number(feed) });
      sendLines(lines);
    } catch (e) { addLog('err', e.message); }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (streamingRef.current) return;
    setSampleKind(null);
    setLoadError('');
    try {
      const text = await file.text();
      const { commands: cmds, skipped: sk } = prepareGcodeLines(text);
      if (!cmds.length) setLoadError(`${file.name} contains no G-code commands.`);
      setFileName(file.name);
      setCommands(cmds);
      setSkipped(sk);
      streamerRef.current = null;
      setStreamProg(null);
      addLog('sys', `Loaded ${file.name}: ${cmds.length} commands, ${sk} blank/comment lines skipped.`);
    } catch (err) {
      setLoadError(`Could not read the file: ${err.message}`);
    }
  };

  const startStream = () => {
    const blocker = startBlocker({
      connected, firmware: fw, count: commands.length, streaming: streamingRef.current,
      machineState: grblRef.current?.state, heldLines: stoppedAtRef.current > 0,
    });
    if (blocker) { addLog('err', blocker); return; }
    // Its ok would be counted as the first line of the file.
    const waiting = outstandingRef.current;
    if (waiting.n > 0 && Date.now() - waiting.at < 10000) {
      addLog('err', 'The machine has not answered the last command yet. Wait for its ok, then press Start.');
      return;
    }
    if (pendingReadRef.current && Date.now() - pendingReadRef.current < 2000) {
      addLog('err', 'Wait for the temperature reply before starting a file.');
      return;
    }
    let s;
    try {
      s = new GcodeStreamer({ firmware: fw, commands });
    } catch (err) {
      addLog('err', err.message);
      return;
    }
    streamerRef.current = s;
    setPosition(null);
    outstandingRef.current = { n: 0, at: 0 };
    streamStartRef.current = Date.now();
    setNow(Date.now());
    addLog('sys', `Streaming ${commands.length} commands (${fw === 'marlin' ? 'one line at a time, numbered, with checksums' : 'character-counted 127-byte buffer'}).`);
    for (const text of s.start()) {
      writeBytes(enc.encode(text));
      addLog('tx', text.trim());
    }
    refreshProgress();
  };

  const pauseStream = () => {
    const s = streamerRef.current;
    if (!s) return;
    s.pause();
    if (s.firmware === 'grbl') realtime(REALTIME.FEED_HOLD, 'feed hold (!)');
    refreshProgress();
    addLog('sys', 'Paused: no new lines are sent.');
  };

  const resumeStream = () => {
    const s = streamerRef.current;
    if (!s) return;
    if (s.firmware === 'grbl') realtime(REALTIME.CYCLE_START, 'cycle start (~)');
    for (const text of s.resume()) {
      writeBytes(enc.encode(text));
      addLog('tx', text.trim());
    }
    refreshProgress();
  };

  /** Stop sending and remember what the machine may still be holding. */
  const endStream = (s) => {
    const active = s.state === 'running' || s.state === 'paused';
    const unanswered = s.inflight.length;
    s.stop();
    streamingRef.current = false;
    if (s.firmware === 'grbl') {
      if (unanswered) { stoppedAtRef.current = Date.now(); setHeldLines(true); }
    } else if (unanswered) {
      outstandingRef.current = { n: outstandingRef.current.n + unanswered, at: Date.now() };
    }
    refreshProgress();
    return active;
  };

  const stopStream = () => {
    const s = streamerRef.current;
    if (!s) return;
    if (s.firmware === 'grbl') realtime(REALTIME.FEED_HOLD, 'feed hold (!)');
    endStream(s);
    addLog('sys', s.firmware === 'grbl'
      ? 'Stopped. Feed hold sent; use Soft reset to flush the controller buffer.'
      : 'Stopped. Lines already sent to the printer will still finish.');
  };

  /** The header STOP: works in every connected state, with or without a job or known firmware. */
  const stopAll = () => {
    const s = streamerRef.current;
    const firmware = s && streamingRef.current ? s.firmware : fw;
    const command = stopCommand(firmware);
    if (!writeBytes(enc.encode(command))) return;
    addLog('tx', firmware === 'grbl' ? 'feed hold (!)' : command.trim().replace(/\n/g, ' '));
    if (s) endStream(s);
    if (firmware === 'marlin') outstandingRef.current = { n: outstandingRef.current.n + 1, at: Date.now() };
    setPosition(null);
    addLog('sys', firmware === 'grbl'
      ? 'STOP: feed hold sent and no more lines will be sent. Soft reset discards what the controller still holds.'
      : 'STOP: M410 quickstop sent and no more lines will be sent. Heaters are unchanged, and the position may be lost.');
  };

  const softReset = () => {
    const s = streamerRef.current;
    realtime(REALTIME.SOFT_RESET, 'soft reset (Ctrl-X)');
    if (s) endStream(s);
    stoppedAtRef.current = 0;
    setHeldLines(false);
    outstandingRef.current = { n: 0, at: 0 };
  };

  /** Feed hold / resume also pause and resume a running job, so the display matches the machine. */
  const feedHold = () => {
    if (streamerRef.current?.state === 'running') pauseStream();
    else realtime(REALTIME.FEED_HOLD, 'feed hold (!)');
  };
  const cycleStart = () => {
    if (streamerRef.current?.state === 'paused') resumeStream();
    else realtime(REALTIME.CYCLE_START, 'cycle start (~)');
  };

  const run = (build) => { try { sendLines(build()); } catch (e) { addLog('err', e.message); } };

  const readSettings = () => {
    collectSettingsRef.current = true;
    setSettings([]);
    sendLine('$$');
  };

  const submitConsole = () => {
    const t = normalizeConsoleLine(consoleText);
    if (!sendLine(t)) return;
    if (historyRef.current[historyRef.current.length - 1] !== t) historyRef.current = [...historyRef.current.slice(-49), t];
    historyAtRef.current = null;
    setConsoleText('');
  };

  const onConsoleKey = (e) => {
    if (e.key === 'Enter') { submitConsole(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const next = stepHistory(historyRef.current, historyAtRef.current, e.key === 'ArrowUp' ? -1 : 1);
    historyAtRef.current = next.index;
    setConsoleText(next.text);
  };

  // --- Derived values --------------------------------------------------------------

  const view = sample
    ? {
      version: sample.version, status: sample.status ?? null, temps: sample.temps ?? null,
      tempHistory: sample.tempHistory ?? [], position: sample.position ?? null, settings: sample.settings ?? null,
      fileName: sample.fileName, commands: sample.commands, skipped: sample.skipped,
      prog: sample.progress, log: sample.log, elapsedMs: sample.elapsedMs,
    }
    : {
      version: detected?.version, status: grblStatus, temps: lastTemps, tempHistory, position, settings,
      fileName, commands, skipped, prog: streamProg, log, elapsedMs: streaming ? now - streamStartRef.current : 0,
    };
  const prog = view.prog;
  const jobState = prog?.state ?? null;
  const active = jobState === 'running' || jobState === 'paused';
  const eta = active ? estimateRemainingMs({ done: prog.done, total: prog.total, elapsedMs: view.elapsedMs }) : null;
  const tooLong = fw === 'grbl' ? view.commands.filter((c) => utf8Length(c) + 1 > 127).length : 0;

  const why = sample ? SAMPLE_REASON
    : !connected ? 'Not connected'
      : !fw ? 'Firmware not detected yet'
        : streaming ? 'Disabled while a file streams' : '';
  const locked = !!why;
  // Realtime bytes are allowed during a job; only a live connection is needed.
  const offline = !connected;
  const offlineWhy = sample ? SAMPLE_REASON : offline ? 'Not connected' : undefined;
  const startWhy = sample ? SAMPLE_REASON : startBlocker({
    connected, firmware: fw, count: commands.length, streaming,
    machineState: grblStatus?.state, heldLines,
  });

  const lamp = gcodeLamp({ sample: !!sample, connected, firmware: fw, jobState, percent: prog?.percent, machine: view.status?.state, baudRate: serial?.baudRate });
  const grbl = fw === 'grbl';
  const marlin = fw === 'marlin';
  const fwLabel = marlin ? `MARLIN ${view.version ?? ''}`.trim() : grbl ? `GRBL ${view.version ?? '1.1'}` : 'not detected';
  const work = grbl ? view.status?.wpos : view.position;
  const machine = grbl ? view.status?.mpos : null;
  const ov = view.status?.overrides;
  const toolAt = grbl ? view.status?.wpos : view.position;

  const loadButton = (primary) => (
    <label className={`${primary ? KEY_PRIMARY : KEY} cursor-pointer ${streaming ? 'pointer-events-none opacity-40' : ''}`}>
      <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Load file
      <input data-testid="gcode-file" type="file" accept=".gcode,.gc,.nc,.ngc,.tap,.txt" className="hidden" onChange={onFile} disabled={streaming} />
    </label>
  );

  const sampleButtons = Object.entries(GCODE_SAMPLES).map(([kind, s]) => (
    <ToolbarButton
      key={kind}
      icon={FlaskConical}
      label={s.label}
      active={!!sample && sampleKind === kind}
      disabled={connected}
      title={connected ? 'Disconnect before opening a sample' : sample && sampleKind === kind ? 'Leave sample mode' : 'Fill the tool with static sample data'}
      onClick={() => setSampleKind(sample && sampleKind === kind ? null : kind)}
    />
  ));

  const actions = (
    <>
      {!connected && (
        <button type="button" className={sample ? KEY : KEY_PRIMARY} onClick={() => serial?.connect?.()} disabled={!serial || !!sample} title={sample ? SAMPLE_REASON : 'Connect the shared serial port'}>
          <Usb className="h-3.5 w-3.5" aria-hidden="true" /> Connect serial
        </button>
      )}
      {/* Never disabled while connected, whatever else the tool is doing. */}
      <button
        type="button"
        data-testid="gcode-stop"
        onClick={stopAll}
        disabled={!connected}
        title={connected ? (grbl ? 'Feed hold and stop sending' : 'Quickstop and stop sending') : 'Nothing connected to stop'}
        className="inline-flex min-h-[36px] items-center gap-2 rounded-md border-2 border-rose-300 bg-rose-600 px-5 py-1 text-sm font-bold uppercase tracking-widest text-slate-50 shadow-lg shadow-rose-900/60 hover:bg-rose-500 active:scale-95 disabled:border-rose-500/40 disabled:bg-rose-500/10 disabled:text-rose-300 disabled:shadow-none"
      >
        <OctagonX className="h-5 w-5" aria-hidden="true" /> Stop
      </button>
    </>
  );

  const toolbar = (
    <Toolbar>
      <label className="flex items-center gap-1.5 text-xs text-slate-300">
        Firmware
        <select
          className={INPUT}
          value={sample ? sample.firmware : fwChoice}
          onChange={(e) => setFwChoice(e.target.value)}
          disabled={!!sample || streaming}
          aria-label="Firmware"
        >
          <option value="auto">Auto-detect</option>
          <option value="marlin">Marlin</option>
          <option value="grbl">GRBL 1.1</option>
        </select>
      </label>
      <ToolbarButton icon={Activity} label="Detect" onClick={detect} disabled={offline || streaming} title={offlineWhy ?? 'Send $I and M115'} />
      <ToolbarSeparator />
      {sampleButtons}
    </Toolbar>
  );

  const zeroKey = (ax) => (
    <button type="button" className={KEY} disabled={locked} title={why || `Make this position ${ax}0`} onClick={() => run(() => zeroLines(fw, [ax]))}>
      <Target className="h-3.5 w-3.5" aria-hidden="true" /> Zero {ax}
    </button>
  );

  const jogKey = (ax, dir, Icon, place) => (
    <button type="button" className={`${KEY} h-11 flex-col !gap-0 ${place}`} disabled={locked} title={why || undefined} onClick={() => doJog(ax, dir)} aria-label={`Jog ${ax} ${dir > 0 ? 'plus' : 'minus'}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {ax}{dir > 0 ? '+' : '-'}
    </button>
  );

  const stat = (label, value) => (
    <div className="flex justify-between gap-2"><dt className="text-slate-300">{label}</dt><dd className="tabular-nums text-slate-100">{value}</dd></div>
  );

  return (
    <ProductShell
      title="G-CODE SENDER"
      subtitle="Marlin 3D printers and GRBL 1.1 CNC over the shared serial port"
      icon={Router}
      accent="teal"
      surface="brushed"
      brand="CNC-SEND"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={<span className="flex items-center gap-1.5"><Power className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" /> Motion and heater commands are sent only when you click. STOP is not a hardware emergency stop.</span>}
    >
      {sample && (
        <DemoBanner>
          {sample.label}: the positions, temperatures, job and console below are invented. Nothing is sent, and the machine controls are off.
        </DemoBanner>
      )}
      {!serial && <p className="text-xs text-amber-300">The serial context is not available here, so this tool cannot talk to a device.</p>}
      {connected && !fw && (
        <p className="text-xs text-amber-300">
          No firmware reply yet. Marlin answers M115 and GRBL answers $I. If nothing comes back, check the baud rate and that the
          controller is not open in another program, then press Detect.
        </p>
      )}

      {/* Digital readout strip */}
      <div className="grid shrink-0 grid-cols-1 gap-2 @md:grid-cols-3 @lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.1fr)]">
        {['X', 'Y', 'Z'].map((ax, i) => <AxisReadout key={ax} axis={ax} value={work?.[i]} machine={machine?.[i]} action={zeroKey(ax)} />)}
        <dl className="grid content-center rounded-md border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs @md:col-span-3 @lg:col-span-1">
          {stat('Firmware', fwLabel)}
          {grbl && stat('State', view.status ? `${view.status.state}${view.status.substate ? `:${view.status.substate}` : ''}` : 'no report')}
          {grbl && stat('Feed / spindle', `${view.status?.feed ?? '—'} / ${view.status?.speed ?? '—'}`)}
          {marlin && stat('Position', view.position ? 'from M114' : 'not read')}
          {!fw && stat('Position', 'no machine')}
        </dl>
      </div>

      {grbl && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button type="button" className={KEY} disabled={offline} title={offlineWhy} onClick={feedHold}><Pause className="h-3.5 w-3.5" />Feed hold</button>
          <button type="button" className={KEY} disabled={offline} title={offlineWhy} onClick={cycleStart}><Play className="h-3.5 w-3.5" />Cycle start</button>
          <button type="button" className={KEY} disabled={offline} title={offlineWhy} onClick={softReset}><RotateCcw className="h-3.5 w-3.5" />Soft reset</button>
          <button type="button" className={KEY} disabled={offline || streaming} title={offlineWhy} onClick={() => sendLine('$X')}><Unlock className="h-3.5 w-3.5" />Unlock ($X)</button>
          <button type="button" className={KEY} disabled={offline} title={offlineWhy} onClick={() => realtime(REALTIME.JOG_CANCEL, 'jog cancel')}>Jog cancel</button>
          <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" checked={polling} onChange={(e) => setPolling(e.target.checked)} disabled={!!sample} /> poll status every 250 ms
          </label>
        </div>
      )}

      <div className="grid min-w-0 shrink-0 grid-cols-1 gap-3 @lg:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Left: preview, program and console */}
        <div className="flex min-w-0 flex-col gap-3">
          {marlin && (
            <div className="grid min-w-0 grid-cols-1 gap-3 @lg:grid-cols-2">
              <Pane title="Temperature" extra={<button type="button" className={KEY} disabled={locked} title={why || 'M104 S0, M140 S0 and fan off'} onClick={() => run(() => [...hotendLines(0), ...bedLines(0), ...fanLines(0)])}><Snowflake className="h-3.5 w-3.5" />Heaters off</button>}>
                <div className="flex flex-col gap-2 p-2">
                  <table className="w-full text-xs">
                    <thead><tr className="text-slate-300"><th className="text-left font-bold">Heater</th><th className="text-right font-bold">Actual</th><th className="text-right font-bold">Target</th><th className="pl-2 text-left font-bold">Set °C</th></tr></thead>
                    <tbody>
                      {[
                        ['Hotend', view.temps?.hotends[0], hotendSet, setHotendSet, hotendLines, 'text-orange-300'],
                        ['Bed', view.temps?.bed, bedSet, setBedSet, bedLines, 'text-sky-300'],
                      ].map(([name, t, value, setValue, lines, colour]) => (
                        <tr key={name} className="border-t border-slate-800">
                          <th className="py-1 text-left font-bold text-slate-100">{name}</th>
                          <td className={`text-right text-xl font-bold tabular-nums ${colour}`}>{t ? t.actual.toFixed(1) : '—'}</td>
                          <td className="text-right tabular-nums text-slate-100">{t?.target ?? '—'}</td>
                          <td className="pl-2">
                            <span className="flex gap-1">
                              <input className={`${INPUT} w-14`} value={value} onChange={(e) => setValue(e.target.value)} aria-label={`${name} target`} />
                              <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => lines(value))} aria-label={`Set ${name.toLowerCase()} temperature`}><Flame className="h-3.5 w-3.5" />Set</button>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <TempChart history={view.tempHistory} />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" className={KEY} disabled={locked} title={why || 'M105'} onClick={readTemps}>Read</button>
                    <button type="button" className={KEY} disabled={locked} title={why || 'M155'} onClick={() => setAuto(autoSec)}>Auto</button>
                    <input className={`${INPUT} w-12`} value={autoSec} onChange={(e) => setAutoSec(e.target.value)} aria-label="Auto-report seconds" />
                    <span className="text-xs text-slate-300">s</span>
                    <button type="button" className={KEY} disabled={locked} title={why || 'M155 S0'} onClick={() => setAuto(0)}>Auto off</button>
                    <button type="button" className={KEY} disabled={locked} title={why || 'M114'} onClick={() => sendLine('M114')}>Read position</button>
                  </div>
                </div>
              </Pane>
              <Pane title="Fan and extruder">
                <div className="flex flex-col gap-2 p-2">
                  <div className="flex items-center gap-1.5">
                    <input type="range" min="0" max="255" value={fanValue} onChange={(e) => setFanValue(Number(e.target.value))} className="min-w-0 flex-1" aria-label="Fan speed" />
                    <span className="w-14 text-right text-xs tabular-nums text-slate-100">{fanValue}/255</span>
                    <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => fanLines(fanValue))}><Fan className="h-3.5 w-3.5" />Set</button>
                    <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => fanLines(0))}>Off</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
                    <input className={`${INPUT} w-14`} value={extrudeMm} onChange={(e) => setExtrudeMm(e.target.value)} aria-label="Extrude mm" /> mm
                    <input className={`${INPUT} w-16`} value={extrudeFeed} onChange={(e) => setExtrudeFeed(e.target.value)} aria-label="Extrude feed" /> mm/min
                    <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => extrudeLines(Math.abs(Number(extrudeMm)), Number(extrudeFeed)))}>Extrude</button>
                    <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => extrudeLines(-Math.abs(Number(extrudeMm)), Number(extrudeFeed)))}>Retract</button>
                  </div>
                </div>
              </Pane>
            </div>
          )}
          <Pane title="Toolpath" extra={<><span className="truncate">{view.fileName || 'no file loaded'}</span>{view.commands.length > 0 && <span>{view.commands.length} commands, {view.skipped} skipped</span>}</>}>
            {view.commands.length > 0 ? (
              <Toolpath commands={view.commands} done={prog?.done ?? 0} tool={toolAt} />
            ) : (
              <EmptyState
                icon={Router}
                title="Load a G-code file"
                body="The file is drawn here before anything is sent. To run it, connect a Marlin printer or GRBL controller (115200 baud is typical; some Marlin boards use 250000, set in the taskbar before connecting). No machine at hand? Open a sample."
                action={<>{loadButton(connected)}{!connected && sampleButtons}</>}
              />
            )}
          </Pane>
          <div className="grid min-w-0 grid-cols-1 gap-3 @lg:grid-cols-2">
            <Pane title="Program">
              <ProgramList commands={view.commands} done={prog?.done ?? 0} running={active} />
            </Pane>
            <Pane title="Console" extra={<button type="button" className={KEY} onClick={() => setLog([])} disabled={!!sample}>Clear</button>}>
              <ConsoleLines log={view.log} />
              <div className="flex gap-1.5 p-1.5">
                <input
                  className={`${INPUT} flex-1`}
                  placeholder={sample ? 'Off in sample mode' : streaming ? 'Disabled while a file streams' : grbl ? 'e.g. $$, G0 X10 (up arrow: history)' : marlin ? 'e.g. M105 (up arrow: history)' : 'Send a line (connect first)'}
                  value={consoleText}
                  onChange={(e) => setConsoleText(e.target.value)}
                  onKeyDown={onConsoleKey}
                  disabled={locked}
                  aria-label="Console input"
                />
                <button type="button" className={KEY} disabled={locked || !consoleText.trim()} title={why || undefined} onClick={submitConsole}><Send className="h-3.5 w-3.5" />Send</button>
              </div>
            </Pane>
          </div>
          {grbl && (
            <Pane title="Controller settings" extra={<><span>{view.settings ? `${view.settings.length} settings` : 'not read'}</span><button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={readSettings}><Wrench className="h-3.5 w-3.5" />Read ($$)</button></>}>
              {view.settings?.length > 0 && (
                <DataTable
                  dense
                  maxHeight="12rem"
                  rowKey="id"
                  columns={[
                    { key: 'id', label: 'Setting', width: '5rem', render: (r) => `$${r.id}` },
                    { key: 'value', label: 'Value', align: 'right', width: '7rem' },
                    { key: 'comment', label: 'Description' },
                  ]}
                  rows={view.settings}
                />
              )}
            </Pane>
          )}
        </div>

        {/* Right: job, jog and machine-specific controls */}
        <div className="flex min-w-0 flex-col gap-3">
          <Pane title="Job" extra={jobState && <span className="uppercase">{jobState}</span>}>
            <div className="flex flex-col gap-2 p-2">
              <div className="grid grid-cols-2 gap-1.5">
                {loadButton(connected && !view.commands.length)}
                <button type="button" className={connected && view.commands.length && !active ? KEY_PRIMARY : KEY} disabled={!!startWhy} title={startWhy || 'Start sending the file'} onClick={startStream}><Play className="h-3.5 w-3.5" />Start job</button>
                {jobState === 'paused'
                  ? <button type="button" className={sample ? KEY : KEY_PRIMARY} disabled={!!sample} title={sample ? SAMPLE_REASON : undefined} onClick={resumeStream}><Play className="h-3.5 w-3.5" />Resume</button>
                  : <button type="button" className={KEY} disabled={!!sample || jobState !== 'running'} title={sample ? SAMPLE_REASON : undefined} onClick={pauseStream}><Pause className="h-3.5 w-3.5" />Pause</button>}
                <button type="button" className={KEY} disabled={!!sample || !active} title={sample ? SAMPLE_REASON : undefined} onClick={stopStream}><Square className="h-3.5 w-3.5" />Stop job</button>
              </div>
              <div className="h-3 overflow-hidden rounded-sm border border-slate-700 bg-slate-950" role="progressbar" aria-valuenow={Math.round(prog?.percent ?? 0)} aria-valuemin={0} aria-valuemax={100} aria-label="Job progress">
                <div className="h-full bg-teal-400" style={{ width: `${Math.min(100, prog?.percent ?? 0).toFixed(1)}%` }} />
              </div>
              <dl className="grid grid-cols-2 gap-x-4 text-xs">
                {stat('Lines', prog ? `${prog.done} / ${prog.total}` : '—')}
                {stat('Done', prog ? `${prog.percent.toFixed(1)}%` : '—')}
                {stat('Elapsed', active ? fmtClock(view.elapsedMs) : '—')}
                {stat('Left', active ? (eta === null ? 'estimating' : fmtClock(eta)) : '—')}
                {stat('Resends', prog?.resends ?? '—')}
                {stat('Errors', prog?.errors ?? '—')}
              </dl>
              {prog?.reason && <p className="text-xs text-rose-300">{prog.reason}</p>}
              {loadError && <p className="text-xs text-rose-300">{loadError}</p>}
              {tooLong > 0 && <p className="text-xs text-amber-300">{tooLong} line(s) are longer than the GRBL 127-byte buffer and will be refused at start.</p>}
              {connected && view.commands.length > 0 && startWhy && !active && <p className="text-xs text-amber-300">{startWhy}</p>}
            </div>
          </Pane>

          <Pane title="Jog" extra={<label className="flex items-center gap-1.5">Feed <input className={`${INPUT} w-20`} value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Jog feed" /> mm/min</label>}>
            <div className="flex flex-col gap-2 p-2">
              <div className="flex items-center gap-1" role="group" aria-label="Jog step in millimetres">
                <span className="mr-1 text-xs text-slate-300">Step mm</span>
                {JOG_STEPS.map((s) => (
                  <button key={s} type="button" aria-pressed={step === s} onClick={() => setStep(s)} className={`${KEY} flex-1 ${step === s ? '!border-teal-400 !bg-teal-500/20 !text-teal-200' : ''}`}>{s}</button>
                ))}
              </div>
              <div className="grid grid-cols-[repeat(3,1fr)_0.4rem_1fr] gap-1">
                {jogKey('Y', 1, ArrowUp, 'col-start-2 row-start-1')}
                {jogKey('X', -1, ArrowLeft, 'col-start-1 row-start-2')}
                <button type="button" className={`${KEY} col-start-2 row-start-2 h-11 flex-col !gap-0`} disabled={locked} title={why || 'Home all axes'} onClick={() => sendLines(homeLines(fw))}><Home className="h-4 w-4" />Home</button>
                {jogKey('X', 1, ArrowRight, 'col-start-3 row-start-2')}
                {jogKey('Y', -1, ArrowDown, 'col-start-2 row-start-3')}
                {jogKey('Z', 1, ArrowUp, 'col-start-5 row-start-1')}
                {jogKey('Z', -1, ArrowDown, 'col-start-5 row-start-3')}
              </div>
              <button type="button" className={KEY} disabled={locked} title={why || undefined} onClick={() => run(() => zeroLines(fw, ['X', 'Y', 'Z']))}><Target className="h-3.5 w-3.5" />Zero all axes</button>
              <p className="text-xs text-slate-300">
                {grbl ? 'Jog uses $J, Home is $H (homing must be enabled), Zero sets the G54 work offset.'
                  : marlin ? 'Jog is a relative G1, Home is G28, Zero is G92 (lost at the next home).'
                    : 'Detect or choose the firmware to enable these.'}
              </p>
            </div>
          </Pane>

          {fw && (
            <Pane title="Feed override" extra={grbl && <span className="tabular-nums">{ov ? `feed ${ov.feed}% · rapid ${ov.rapid}% · spindle ${ov.spindle}%` : 'no report'}</span>}>
              <div className="flex flex-wrap items-center gap-1.5 p-2">
                {grbl ? (
                  [['-10', REALTIME.FEED_OV_MINUS10], ['-1', REALTIME.FEED_OV_MINUS1], ['100%', REALTIME.FEED_OV_RESET], ['+1', REALTIME.FEED_OV_PLUS1], ['+10', REALTIME.FEED_OV_PLUS10]].map(([label, byte]) => (
                    <button key={label} type="button" className={`${KEY} flex-1`} disabled={offline} title={offlineWhy} onClick={() => realtime(byte, `feed override ${label}`)}>{label}</button>
                  ))
                ) : (
                  <>
                    <input type="range" min="10" max="300" step="5" value={override} onChange={(e) => setOverride(Number(e.target.value))} className="min-w-0 flex-1" aria-label="Feed override percent" />
                    <span className="w-12 text-right tabular-nums text-slate-100">{override}%</span>
                    <button type="button" className={KEY} disabled={locked} title={why || 'M220'} onClick={() => run(() => feedOverrideLines(override))}>Apply</button>
                  </>
                )}
              </div>
            </Pane>
          )}

        </div>
      </div>
    </ProductShell>
  );
}
