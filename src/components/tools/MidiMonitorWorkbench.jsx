import React, { useEffect, useRef, useState } from 'react';
import {
  Music, Send, Download, Upload, Trash2, Timer, Square, Pause, Play, RefreshCw, Plug, FlaskConical, OctagonX, Binary, Search, FilePlus2,
} from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, Readout, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog';
import {
  describeMessage, createDecodeState, noteName, MESSAGE_CATEGORIES, OCTAVE_CONVENTIONS,
  parseHexBytes, parseStream, splitSyx, buildSyx, noteOnBytes, noteOffBytes, controlChangeBytes, ccName,
  programChangeBytes, identityRequestBytes, latencyStats, keyboardOffset, toHex,
  createLiveState, applyToLive, clearLive, panicMessages, addToLibrary, sanitizeLibrary,
} from '../../utils/midiTools.js';
import { SAMPLE_IN, SAMPLE_OUT, SAMPLE_EVENTS, SAMPLE_DUMPS, SAMPLE_LATENCY } from '../../data/samples/midi-monitorSample.js';
import {
  FIELD, LABEL, HEAD, TYPE_STYLE, EventTable, PianoStrip, PlayKeyboard, ControllerBars, Inspector, HexDump,
} from './MidiMonitorViews';

/**
 * Web MIDI monitor, sender, SysEx librarian and loopback latency test.
 * Everything here reads or writes real MIDI ports the browser exposes, except the
 * labelled sample device, which only fills the panels and can send nothing.
 */

const LOG_LIMIT = 3000;
const SHOW_LIMIT = 400;
const LIB_KEY = 'skon-usb-tool.midi.sysexLibrary.v1';
const LIB_MAX = 200;
const TEST_CHANNEL = 16;
const TEST_NOTE = 60;
const TABS = [['monitor', 'Monitor'], ['send', 'Send'], ['sysex', 'SysEx Library'], ['latency', 'Latency']];
const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1);
const SAMPLE_REASON = 'Sample device: exit the sample to use real MIDI ports.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isMidiSupported = () => typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
const fmtMs = (v) => (Number.isFinite(v) ? v.toFixed(2) : null);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

/** The status lamp for the current state. SAMPLE wins over everything. */
export function midiLamp({ sample, supported, enabled, lost, ports, busy, error, paused, accessFailed }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!supported) return { state: 'offline', label: 'No Web MIDI' };
  if (!enabled) return accessFailed ? { state: 'error', label: 'Access failed' } : { state: 'idle', label: 'Not enabled' };
  if (lost) return { state: 'offline', label: 'Port lost' };
  if (!ports) return { state: 'offline', label: 'No ports' };
  if (busy) return { state: 'busy', label: busy };
  if (error) return { state: 'error', label: 'Error' };
  if (paused) return { state: 'idle', label: 'Paused' };
  return { state: 'ready', label: 'Listening' };
}

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function portInfo(p) {
  return { id: p.id, name: p.name || '(unnamed)', manufacturer: p.manufacturer || '', state: p.state, connection: p.connection };
}

function loadLibrary() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LIB_KEY) : null;
    return sanitizeLibrary(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

function saveLibrary(list) {
  try {
    localStorage.setItem(LIB_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const newEntry = (name, bytes, source, complete = true) => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  name, hex: toHex(bytes, ''), length: bytes.length, source, complete, created: new Date().toISOString(),
});

/** The sample messages decoded exactly as live ones are, plus the controller picture they leave. */
function buildSample(convention = 'C4') {
  const state = createDecodeState();
  const live = createLiveState();
  const log = SAMPLE_EVENTS.map((m, i) => {
    const ev = describeMessage(m.bytes, { t: m.t, state, noteConvention: convention });
    const port = m.dir === 'out' ? { to: SAMPLE_OUT.name } : { from: SAMPLE_IN.name };
    applyToLive(live, ev, m.dir === 'out' ? SAMPLE_OUT.id : SAMPLE_IN.id, m.dir);
    return { id: -(SAMPLE_EVENTS.length - i), dir: m.dir, ...port, ...ev };
  });
  return { log, live };
}

/** initialSample / initialTab exist for tests and deep links. */
export default function MidiMonitorWorkbench({ onLogMessage, initialSample = false, initialTab = 'monitor' }) {
  const [tab, setTab] = useState(initialTab);
  const [access, setAccess] = useState(null);
  const [ports, setPorts] = useState({ inputs: [], outputs: [] });
  const [disabledIds, setDisabledIds] = useState(() => new Set());
  const [status, setStatus] = useState(null);
  const [lost, setLost] = useState(false);
  const [accessFailed, setAccessFailed] = useState(false);
  const [outId, setOutId] = useState('');
  const [convention, setConvention] = useState('C4');
  const [paused, setPaused] = useState(false);
  const [channelFilter, setChannelFilter] = useState('all');
  const [hiddenCats, setHiddenCats] = useState(() => new Set());
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(() => (initialSample ? buildSample().log.at(-6).id : null));
  const [, setTick] = useState(0);
  const [sample, setSample] = useState(initialSample);
  const [sampleData, setSampleData] = useState(() => (initialSample ? buildSample() : null));
  const [userLibrary, setUserLibrary] = useState(loadLibrary);
  const [sampleLibrary, setSampleLibrary] = useState(SAMPLE_DUMPS);
  const [focusDump, setFocusDump] = useState(null);
  const [captureOn, setCaptureOn] = useState(true);
  const [decodeOpen, setDecodeOpen] = useState(false);
  const [hexInput, setHexInput] = useState('');
  const [decoded, setDecoded] = useState(null);
  const [decodeError, setDecodeError] = useState('');
  const [rawHex, setRawHex] = useState('');
  const [ccNum, setCcNum] = useState(7);
  const [ccVal, setCcVal] = useState(100);
  const [pcNum, setPcNum] = useState(0);
  const [channel, setChannel] = useState(1);
  const [baseNote, setBaseNote] = useState(48);
  const [velocity, setVelocity] = useState(100);
  const [sendDelay, setSendDelay] = useState(50);
  const [selected, setSelected] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [latIn, setLatIn] = useState('');
  const [latTrials, setLatTrials] = useState(20);
  const [latRunning, setLatRunning] = useState(false);
  const [latSamples, setLatSamples] = useState([]);
  const [latTimeouts, setLatTimeouts] = useState(0);
  const [latProgress, setLatProgress] = useState('');

  // Refs read by long-lived listeners (Web MIDI handlers, window key handlers, async loops).
  const logRef = useRef([]);
  const liveRef = useRef(createLiveState());
  const seqRef = useRef(0);
  const dirtyRef = useRef(false);
  const decodersRef = useRef(new Map());
  const accessRef = useRef(null);
  const outIdRef = useRef('');
  const latInRef = useRef('');
  const convRef = useRef(convention);
  const pausedRef = useRef(paused);
  const captureRef = useRef(captureOn);
  const sampleRef = useRef(sample);
  const tabRef = useRef(tab);
  const channelRef = useRef(channel);
  const baseRef = useRef(baseNote);
  const velRef = useRef(velocity);
  const sendAbortRef = useRef(false);
  const latAbortRef = useRef(false);
  const latWaitRef = useRef(null);
  const soundingRef = useRef(new Map());
  const keyHeldRef = useRef(new Set());
  accessRef.current = access;
  outIdRef.current = outId;
  latInRef.current = latIn;
  convRef.current = convention;
  pausedRef.current = paused;
  captureRef.current = captureOn;
  sampleRef.current = sample;
  tabRef.current = tab;
  channelRef.current = channel;
  baseRef.current = baseNote;
  velRef.current = velocity;

  const onLogRef = useRef(onLogMessage);
  onLogRef.current = onLogMessage;
  const say = (text, level = 'info') => {
    setStatus({ text, level });
    if (onLogRef.current && !sampleRef.current) onLogRef.current(text, level);
  };

  const redraw = () => setTick((n) => n + 1);

  const pushLog = (entry) => {
    const arr = logRef.current;
    arr.push({ id: ++seqRef.current, ...entry });
    if (arr.length > LOG_LIMIT) arr.splice(0, arr.length - LOG_LIMIT);
    dirtyRef.current = true;
  };

  const library = sample ? sampleLibrary : userLibrary;
  const setLibrary = sample ? setSampleLibrary : setUserLibrary;

  const refreshPorts = (acc) => {
    const next = {
      inputs: [...acc.inputs.values()].map(portInfo),
      outputs: [...acc.outputs.values()].map(portInfo),
    };
    setPorts(next);
    const up = (list, id) => list.some((p) => p.id === id && p.state !== 'disconnected');
    // Notes held on a port that vanished will never get their Note Off.
    clearLive(liveRef.current, (n) => !up(n.dir === 'out' ? next.outputs : next.inputs, n.source));
    const gone = [];
    if (outIdRef.current && !up(next.outputs, outIdRef.current)) { setOutId(''); gone.push('output'); }
    if (latInRef.current && !up(next.inputs, latInRef.current)) { setLatIn(''); gone.push('latency input'); }
    if (gone.length) {
      sendAbortRef.current = true;
      latAbortRef.current = true;
      setLost(true);
      say(`The selected ${gone.join(' and ')} was disconnected. Plug it in again and pick it.`, 'error');
    }
  };

  async function enableMidi() {
    if (!isMidiSupported()) {
      say('Web MIDI is not available here. Use a Chromium-based browser (Chrome, Edge, Opera) on https or localhost.', 'error');
      return;
    }
    try {
      // Triggers the browser's MIDI permission prompt. sysex:true also asks for SysEx access.
      const acc = await navigator.requestMIDIAccess({ sysex: true });
      setAccess(acc);
      setAccessFailed(false);
      refreshPorts(acc);
      say(`MIDI access granted: ${acc.inputs.size} input(s), ${acc.outputs.size} output(s), SysEx enabled.`);
    } catch (e) {
      setAccessFailed(true);
      say(`MIDI access failed (${e.name || 'error'}): ${e.message || e}. If you denied the prompt, allow MIDI for this site in the address bar's site settings and try again.`, 'error');
    }
  }

  // Keep the port list current when devices are plugged in or removed.
  useEffect(() => {
    if (!access) return undefined;
    access.onstatechange = () => refreshPorts(access);
    return () => { access.onstatechange = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access]);

  // Flush buffered log entries to the screen at a fixed rate (clock messages arrive at ~50/s).
  useEffect(() => {
    const id = setInterval(() => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        redraw();
      }
    }, 150);
    return () => clearInterval(id);
  }, []);

  // Persist the sysex library (never the sample one).
  useEffect(() => {
    if (!saveLibrary(userLibrary)) say('Could not save the SysEx library to localStorage (storage full?). Export .syx files to keep them.', 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLibrary]);

  // Listen to every enabled input, decoding each message with per-input state.
  useEffect(() => {
    if (!access) return undefined;
    const attached = [];
    for (const input of access.inputs.values()) {
      if (disabledIds.has(input.id)) continue;
      const handler = (e) => {
        if (sampleRef.current) return; // the sample device is showing: keep real traffic out of it
        const t = e.timeStamp || performance.now();
        const bytes = new Uint8Array(e.data);
        let st = decodersRef.current.get(input.id);
        if (!st) {
          st = createDecodeState();
          decodersRef.current.set(input.id, st);
        }
        const ev = describeMessage(bytes, { t, state: st, noteConvention: convRef.current });
        if (!ev) return;
        if (ev.type === 'sysex' && captureRef.current) {
          const name = `Captured from ${input.name || 'input'} ${new Date().toLocaleTimeString()}`;
          setUserLibrary((prev) => addToLibrary(prev, [newEntry(name, bytes, 'captured', ev.complete)], LIB_MAX).list);
        }
        applyToLive(liveRef.current, ev, input.id, 'in');
        dirtyRef.current = true;
        if (pausedRef.current) return;
        pushLog({ dir: 'in', from: input.name || 'input', ...ev });
      };
      input.addEventListener('midimessage', handler);
      attached.push([input, handler]);
    }
    return () => attached.forEach(([input, handler]) => input.removeEventListener('midimessage', handler));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access, disabledIds, ports]);

  const outPort = (id = outIdRef.current) => (!sampleRef.current && accessRef.current && id ? accessRef.current.outputs.get(id) : null);

  // Sending helpers. Outgoing messages are echoed into the monitor log as "sent".
  function sendBytes(bytes, id = outIdRef.current) {
    const out = outPort(id);
    if (!out) {
      say(sampleRef.current ? SAMPLE_REASON : 'Select an output port first (toolbar).', 'error');
      return false;
    }
    try {
      out.send(bytes);
    } catch (e) {
      say(`Send failed: ${e.message}`, 'error');
      return false;
    }
    // One log row per message, even when the bytes hold several.
    for (const m of parseStream(bytes)) {
      const ev = describeMessage(m.bytes, { t: performance.now(), noteConvention: convRef.current });
      applyToLive(liveRef.current, ev, id, 'out');
      pushLog({ dir: 'out', to: out.name || 'output', ...ev });
    }
    return true;
  }

  // Note Off goes to the channel and port the Note On used, even if either was changed since.
  function pressNote(token, note) {
    if (soundingRef.current.has(token)) return;
    if (note < 0 || note > 127) return;
    const held = { note, channel: channelRef.current, port: outIdRef.current };
    if (sendBytes(noteOnBytes(held.channel, note, velRef.current))) soundingRef.current.set(token, held);
  }

  function releaseNote(token) {
    const held = soundingRef.current.get(token);
    if (!held) return;
    soundingRef.current.delete(token);
    if (outPort(held.port)) sendBytes(noteOffBytes(held.channel, held.note, 0), held.port);
  }

  const releaseAll = () => {
    keyHeldRef.current.clear();
    for (const token of [...soundingRef.current.keys()]) releaseNote(token);
  };

  function panic() {
    const out = outPort();
    if (!out) { say('Select an output port first (toolbar).', 'error'); return; }
    sendAbortRef.current = true;
    releaseAll();
    try {
      for (const m of panicMessages()) out.send(m);
    } catch (e) {
      say(`Panic failed: ${e.message}`, 'error');
      return;
    }
    clearLive(liveRef.current);
    pushLog({ dir: 'out', to: out.name || 'output', type: 'panic', category: 'system', t: performance.now(), raw: '', text: 'Panic: sustain off, All Sound Off and All Notes Off on channels 1-16' });
    say(`Panic sent to ${out.name || 'output'}: all sound and notes off on 16 channels.`);
  }

  // Computer keyboard piano (only while the Send tab is open and no text field has focus).
  useEffect(() => {
    const typing = (el) => !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
      || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(el.type)));
    const down = (e) => {
      if (tabRef.current !== 'send' || typing(document.activeElement) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const off = keyboardOffset(e.code);
      if (off === null || keyHeldRef.current.has(e.code)) return;
      const note = baseRef.current + off;
      if (note > 127) return;
      keyHeldRef.current.add(e.code);
      pressNote(`key-${e.code}`, note);
    };
    const up = (e) => {
      if (!keyHeldRef.current.delete(e.code)) return;
      releaseNote(`key-${e.code}`);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', releaseAll); // a key released in another window sends no keyup
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', releaseAll);
      releaseAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stop any running .syx send or latency test when leaving the page.
  useEffect(() => () => { sendAbortRef.current = true; latAbortRef.current = true; }, []);

  function toggleSample() {
    releaseAll();
    sendAbortRef.current = true;
    latAbortRef.current = true;
    const next = !sample;
    sampleRef.current = next;
    setSample(next);
    const data = next ? buildSample(convention) : null;
    setSampleData(data);
    if (next) setSampleLibrary(SAMPLE_DUMPS);
    setSelectedId(next ? data.log.at(-6).id : null);
    setSelected(new Set());
    setFocusDump(null);
    setStatus(null);
  }

  function toggleSet(setter, key) {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function toggleInput(id) {
    if (!disabledIds.has(id)) clearLive(liveRef.current, (n) => n.dir === 'in' && n.source === id);
    toggleSet(setDisabledIds, id);
  }

  const log = sample ? sampleData.log : logRef.current;
  const live = sample ? sampleData.live : liveRef.current;
  const needle = search.trim().toLowerCase();

  const visible = [];
  for (let i = log.length - 1; i >= 0 && visible.length < SHOW_LIMIT; i--) {
    const e = log[i];
    if (channelFilter !== 'all' && e.channel !== undefined && e.channel !== channelFilter) continue;
    if (hiddenCats.has(e.category)) continue;
    if (needle && !`${e.text} ${e.raw} ${e.from || e.to}`.toLowerCase().includes(needle)) continue;
    visible.push(e);
  }
  const selectedEvent = log.find((e) => e.id === selectedId) || null;

  const clearAll = () => {
    if (sample) setSampleData({ log: [], live: createLiveState() });
    else { logRef.current = []; liveRef.current = createLiveState(); }
    setSelectedId(null);
    redraw();
  };

  const exportLogJson = () => {
    const rows = log.map(({ id, ...rest }) => rest);
    downloadBlob(new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }), `${sample ? 'sample-' : ''}midi-log-${Date.now()}.json`);
  };

  // ---- Decode pasted raw bytes (running status handled, no timing) ----
  function decodePasted() {
    try {
      const bytes = parseHexBytes(hexInput);
      const msgs = parseStream(bytes, 0);
      const st = createDecodeState();
      const rows = msgs.map((m, i) => {
        const ev = describeMessage(m.bytes, { t: null, state: st, noteConvention: convention });
        return { id: i, dir: 'in', from: 'pasted bytes', ...ev, complete: m.complete };
      });
      setDecodeError('');
      setDecoded({ rows, count: bytes.length });
      say(`Decoded ${msgs.length} message(s) from ${bytes.length} byte(s). Clock BPM is not estimated here (no timing in pasted data).`);
    } catch (e) {
      setDecoded(null);
      setDecodeError(`Hex error: ${e.message}`);
    }
  }

  // ---- Send tab helpers ----
  function sendRawHex() {
    try {
      const bytes = parseHexBytes(rawHex);
      if (bytes.length === 0) { say('Enter some hex bytes first.', 'error'); return; }
      if (bytes[0] < 0x80) { say('The first byte must be a status byte (0x80 or higher).', 'error'); return; }
      if (sendBytes(bytes)) say(`Sent ${bytes.length} byte(s).`);
    } catch (e) {
      say(`Hex error: ${e.message}`, 'error');
    }
  }

  // ---- SysEx library ----
  function addDumps(items) {
    const { dropped } = addToLibrary(library, items, LIB_MAX);
    setLibrary((prev) => addToLibrary(prev, items, LIB_MAX).list);
    return dropped;
  }

  async function importSyx(file) {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const msgs = splitSyx(bytes);
      if (msgs.length === 0) { say(`${file.name}: no SysEx messages (F0...F7) found.`, 'error'); return; }
      const items = msgs.map((m, i) => newEntry(`${file.name} [${i + 1}/${msgs.length}]`, m.bytes, 'file', m.complete));
      const dropped = addDumps(items);
      setFocusDump(items[0].id);
      const bad = msgs.filter((m) => !m.complete).length;
      say(`Imported ${msgs.length} SysEx message(s) from ${file.name}${bad ? ` (${bad} truncated: no F7 end byte)` : ''}${dropped ? `. The library holds ${LIB_MAX}; ${dropped} of the oldest were removed` : ''}.`, bad || dropped ? 'error' : 'info');
    } catch (e) {
      say(`Import failed: ${e.message}`, 'error');
    }
  }

  function exportEntries(entries, name) {
    if (entries.length === 0) return;
    downloadBlob(new Blob([buildSyx(entries.map((en) => parseHexBytes(en.hex)))], { type: 'application/octet-stream' }), `${sample ? 'sample-' : ''}${name}`);
  }

  async function sendEntries(entries) {
    if (sending) return;
    const messages = entries.map((en) => parseHexBytes(en.hex));
    if (messages.length === 0) return;
    sendAbortRef.current = false;
    setSending(true);
    let sent = 0;
    try {
      for (let i = 0; i < messages.length; i++) {
        if (sendAbortRef.current) break;
        if (!sendBytes(messages[i])) break;
        sent++;
        if (i < messages.length - 1 && sendDelay > 0) await sleep(sendDelay);
      }
      say(sendAbortRef.current ? `Stopped after ${sent} of ${messages.length} message(s).` : `Sent ${sent} SysEx message(s).`);
    } finally {
      setSending(false);
    }
  }

  function deleteDumps(ids, question) {
    if (!sample && !confirmAction(question, 'midi-monitor')) return;
    setLibrary((prev) => prev.filter((x) => !ids.includes(x.id)));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
  }

  // ---- Latency loopback test ----
  function waitForEcho(timeoutMs) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { latWaitRef.current = null; resolve(null); }, timeoutMs);
      latWaitRef.current = (ts) => { clearTimeout(timer); latWaitRef.current = null; resolve(ts); };
    });
  }

  async function runLatency() {
    const out = outPort();
    const inp = accessRef.current && latIn ? accessRef.current.inputs.get(latIn) : null;
    if (!out || !inp) { say('Pick an output and the input it is cabled (or routed) back to.', 'error'); return; }
    const trials = Math.max(1, Math.min(200, Number(latTrials) || 20));
    latAbortRef.current = false;
    setLatRunning(true);
    setLatSamples([]);
    setLatTimeouts(0);
    const samples = [];
    let timeouts = 0;
    const onMsg = (e) => {
      const b = e.data;
      if (b[0] === (0x90 | (TEST_CHANNEL - 1)) && b[1] === TEST_NOTE && b[2] > 0 && latWaitRef.current) {
        latWaitRef.current(e.timeStamp || performance.now());
      }
    };
    inp.addEventListener('midimessage', onMsg);
    try {
      for (let i = 0; i < trials && !latAbortRef.current; i++) {
        setLatProgress(`Trial ${i + 1} of ${trials}`);
        const sendT = performance.now();
        const echo = waitForEcho(1000);
        out.send(noteOnBytes(TEST_CHANNEL, TEST_NOTE, 100));
        const recvT = await echo;
        out.send(noteOffBytes(TEST_CHANNEL, TEST_NOTE, 0));
        if (recvT === null) timeouts++;
        else samples.push(recvT - sendT);
        setLatSamples([...samples]);
        setLatTimeouts(timeouts);
        await sleep(100);
      }
    } catch (e) {
      say(`Latency test stopped: ${e.message}`, 'error');
    } finally {
      inp.removeEventListener('midimessage', onMsg);
      latWaitRef.current = null;
      setLatRunning(false);
      setLatProgress(latAbortRef.current ? 'Stopped' : 'Done');
    }
  }

  const supported = isMidiSupported();
  const inList = sample ? [SAMPLE_IN] : ports.inputs;
  const outList = sample ? [SAMPLE_OUT] : ports.outputs;
  const connected = [...ports.inputs, ...ports.outputs].filter((p) => p.state !== 'disconnected').length;
  const lamp = midiLamp({
    sample, supported, enabled: !!access, lost: lost && !outId, ports: connected,
    busy: sending ? 'Sending' : latRunning ? 'Testing' : '', error: status?.level === 'error', paused, accessFailed,
  });
  const canSend = !sample && !!access && !!outId;
  const whyNoSend = sample ? SAMPLE_REASON : !access ? 'Press Enable MIDI, then choose an output in the toolbar.' : !outId ? 'Choose an output in the toolbar.' : '';
  const latValues = sample ? SAMPLE_LATENCY : latSamples;
  const stats = latencyStats(latValues);
  const libSelected = library.filter((en) => selected.has(en.id));
  const dump = library.find((en) => en.id === focusDump) || library[0] || null;
  const dumpBytes = dump ? parseHexBytes(dump.hex) : null;
  const empty = !sample && !access && log.length === 0;

  const actions = (
    <>
      {sample ? null : access ? (
        <ToolbarButton variant="primary" icon={paused ? Play : Pause} label={paused ? 'Resume' : 'Pause'} onClick={() => setPaused((p) => !p)} title="Freeze the event list (held notes and controllers keep tracking)" />
      ) : (
        <ToolbarButton variant="primary" icon={Plug} label="Enable MIDI" onClick={enableMidi} disabled={!supported} title="Ask the browser for MIDI and SysEx access" />
      )}
      <ToolbarButton variant="danger" icon={OctagonX} label="Panic" onClick={panic} disabled={!canSend} title={whyNoSend || 'All notes and all sound off on all 16 channels'} />
      <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} />
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Input ports">
        <span className={LABEL}>In</span>
        {inList.length === 0 && <span className="text-xs text-slate-400">{access ? 'no inputs' : 'not enabled'}</span>}
        {inList.map((p) => {
          const on = !disabledIds.has(p.id);
          return (
            <button key={p.id} type="button" aria-pressed={on} aria-label={`Listen to ${p.name}`} onClick={() => toggleInput(p.id)} disabled={sample}
              title={`${p.name}${p.manufacturer ? `, ${p.manufacturer}` : ''} (${p.state})`}
              className={`inline-flex max-w-[14rem] items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-bold ${on ? 'border-violet-500/50 bg-violet-500/15 text-violet-200' : 'border-slate-700 text-slate-400'}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${p.state === 'disconnected' ? 'bg-rose-400' : on ? 'bg-emerald-400' : 'bg-slate-600'}`} />
              <span className="truncate">{p.name}</span>
            </button>
          );
        })}
      </div>
      <label className="flex min-w-0 items-center gap-1.5">
        <span className={LABEL}>Out</span>
        <select className={`${FIELD} max-w-[14rem]`} value={sample ? SAMPLE_OUT.id : outId} disabled={sample || !access}
          onChange={(e) => { releaseAll(); setOutId(e.target.value); setLost(false); setStatus(null); }}>
          <option value="">(choose output)</option>
          {outList.map((p) => <option key={p.id} value={p.id}>{p.name}{p.state === 'disconnected' ? ' (disconnected)' : ''}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className={LABEL}>Middle C</span>
        <select className={FIELD} value={convention} onChange={(e) => setConvention(e.target.value)} aria-label="Note names">
          {Object.values(OCTAVE_CONVENTIONS).map((c) => <option key={c.id} value={c.id} title={c.label}>{c.id} = 60</option>)}
        </select>
      </label>
      {access && !sample && <ToolbarButton icon={RefreshCw} label="Refresh ports" onClick={() => refreshPorts(access)} />}
    </div>
  );

  return (
    <ProductShell
      title="MIDI Monitor" subtitle="Monitor, sender and SysEx librarian" icon={Music}
      accent="violet" surface="carbon" brand="MIDI-MON" status={lamp} actions={actions} toolbar={toolbar}
      footer={(
        <>
          <span>{log.length} stored, {visible.length} shown</span>
          <span>{inList.length} in / {outList.length} out</span>
          <span>{library.length} SysEx dump(s)</span>
          {status && <span data-testid="midi-status" className={`min-w-0 flex-1 basis-60 ${status.level === 'error' ? 'text-rose-300' : 'text-slate-200'}`}>{status.text}</span>}
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0 !py-1.5">Invented keyboard, synth, messages, dumps and latency figures. No MIDI port is used; sending is off.</DemoBanner>}
      {!supported && !sample && (
        <div className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          Web MIDI is not available in this browser or context. Use Chrome, Edge or Opera on https:// or localhost.
        </div>
      )}

      <div role="tablist" aria-label="MIDI Monitor views" className="flex shrink-0 flex-wrap gap-1 border-b border-slate-800">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-violet-400 text-violet-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'monitor' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-1" role="group" aria-label="Message types">
            {MESSAGE_CATEGORIES.map(([cat, label]) => {
              const on = !hiddenCats.has(cat);
              return (
                <button key={cat} type="button" aria-pressed={on} onClick={() => toggleSet(setHiddenCats, cat)}
                  className={`rounded border px-1.5 py-0.5 text-[11px] font-bold ${on ? TYPE_STYLE[cat] : 'border-slate-800 text-slate-400 line-through'}`}>
                  {label}
                </button>
              );
            })}
            <ToolbarSeparator />
            <ToolbarButton label="Hide clock + sensing" onClick={() => setHiddenCats(new Set(['clock', 'sensing']))} />
            <ToolbarButton label="Show all" onClick={() => { setHiddenCats(new Set()); setChannelFilter('all'); setSearch(''); }} />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Channel filter">
              <span className={`mr-1 ${LABEL}`}>Ch</span>
              {['all', ...CHANNELS].map((c) => {
                const on = channelFilter === c;
                const active = c !== 'all' && live.count[c] > 0;
                return (
                  <button key={c} type="button" aria-pressed={on} onClick={() => setChannelFilter(on ? 'all' : c)}
                    aria-label={c === 'all' ? 'All channels' : `Channel ${c}`}
                    title={c === 'all' ? 'All channels' : `${live.count[c]} message(s) on channel ${c}`}
                    className={`min-w-[1.6rem] rounded border px-1 py-0.5 text-[11px] font-bold tabular-nums ${on ? 'border-violet-400 bg-violet-500/30 text-slate-50' : active ? 'border-violet-500/40 text-violet-300' : 'border-slate-800 text-slate-400'}`}>
                    {c === 'all' ? 'All' : c}
                  </button>
                );
              })}
            </div>
            <label className="ml-auto flex min-w-0 items-center gap-1">
              <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <input className={`${FIELD} w-36`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find text or hex" aria-label="Find in messages" />
            </label>
            <ToolbarButton icon={Binary} label="Decode raw bytes" onClick={() => setDecodeOpen((o) => !o)} active={decodeOpen} />
            <ToolbarButton icon={Download} label="Export JSON" onClick={exportLogJson} disabled={log.length === 0} />
            <ToolbarButton icon={Trash2} label="Clear" onClick={clearAll} disabled={log.length === 0} />
          </div>

          {decodeOpen && (
            <div className="shrink-0 rounded-md border border-slate-800 bg-slate-950 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <input className={`${FIELD} min-w-0 flex-1 basis-60`} value={hexInput} onChange={(e) => setHexInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') decodePasted(); }}
                  placeholder="90 3C 64 3E 64 F8 F0 7E 7F 06 01 F7" aria-label="Hex byte stream" />
                <ToolbarButton icon={Binary} label="Decode" onClick={decodePasted} disabled={!hexInput.trim()} />
                {decoded && <span className="text-xs text-slate-300">{decoded.rows.length} message(s) from {decoded.count} byte(s)</span>}
              </div>
              {decodeError && <p role="alert" className="mt-1 text-xs text-rose-300">{decodeError}</p>}
              {decoded && <div data-testid="midi-decoded" className="mt-1.5 max-h-44 overflow-auto"><EventTable rows={decoded.rows} convention={convention} /></div>}
            </div>
          )}

          <div className="flex shrink-0 flex-col @md:min-h-[13rem] @md:flex-1">
            <SplitPane
              initial={0.66}
              left={(
                <div className="flex h-72 min-h-0 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950 @md:h-auto @md:flex-1">
                  {empty ? (
                    <EmptyState icon={Music} title="No MIDI yet"
                      body="Plug in a keyboard, controller or interface and press Enable MIDI. The browser asks for permission, including SysEx. Nothing is read before you allow it."
                      action={<ToolbarButton icon={FlaskConical} label="Load sample" onClick={toggleSample} />} />
                  ) : (
                    <div className="min-h-0 flex-1 overflow-auto">
                      <EventTable rows={visible} convention={convention} selectedId={selectedId} onSelect={setSelectedId} />
                      {visible.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-400">{log.length ? 'No message matches the filters.' : 'Listening. Play a note or move a control.'}</p>}
                    </div>
                  )}
                </div>
              )}
              right={(
                <div className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950 @md:flex-1">
                  <div className={HEAD}>Controllers</div>
                  <div className="max-h-56 min-h-0 overflow-auto @md:max-h-none @md:flex-[2] @md:basis-0"><ControllerBars live={live} channelFilter={channelFilter} /></div>
                  <div className={`border-t ${HEAD}`}>Inspector</div>
                  <div className="max-h-72 min-h-0 overflow-auto @md:max-h-none @md:flex-[3] @md:basis-0">
                  <Inspector event={selectedEvent} convention={convention}>
                    {selectedEvent?.raw ? (
                      <>
                        <ToolbarButton icon={Send} label="To send box" onClick={() => { setRawHex(selectedEvent.raw); setTab('send'); }} />
                        {selectedEvent.type === 'sysex' && (
                          <ToolbarButton icon={FilePlus2} label="Save to library" onClick={() => {
                            const item = newEntry(`Saved from monitor ${new Date().toLocaleTimeString()}`, parseHexBytes(selectedEvent.raw), 'captured', selectedEvent.complete);
                            addDumps([item]);
                            setFocusDump(item.id);
                            say('SysEx saved to the library.');
                          }} />
                        )}
                      </>
                    ) : null}
                  </Inspector>
                  </div>
                </div>
              )}
            />
          </div>

          <PianoStrip notes={[...live.notes.values()].filter((n) => channelFilter === 'all' || n.channel === channelFilter)} convention={convention} />
        </>
      )}

      {tab === 'send' && (
        <div className="shrink-0 rounded-md border border-slate-800 bg-slate-950">
          {whyNoSend && <p data-testid="midi-send-reason" className="border-b border-slate-800 px-3 py-1.5 text-xs text-amber-300">{whyNoSend}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 px-3 py-2">
            <label className="flex items-center gap-1.5"><span className={LABEL}>Channel</span>
              <select className={FIELD} value={channel} onChange={(e) => setChannel(Number(e.target.value))}>
                {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5"><span className={LABEL}>Velocity</span>
              <input type="range" style={{ accentColor: 'currentColor' }} min={1} max={127} value={velocity} onChange={(e) => setVelocity(Number(e.target.value))} aria-label="Velocity" className="text-violet-400" />
              <span className="w-8 text-right font-bold tabular-nums text-slate-100">{velocity}</span>
            </label>
            <label className="flex items-center gap-1.5"><span className={LABEL}>Lowest key</span>
              <input type="number" min={0} max={127} className={`${FIELD} w-16`} value={baseNote} onChange={(e) => setBaseNote(clamp(e.target.value, 0, 127))} />
              <span className="font-bold text-violet-300">{noteName(baseNote, convention)}</span>
            </label>
            <ToolbarButton label="Octave -" onClick={() => setBaseNote((n) => clamp(n - 12, 0, 127))} />
            <ToolbarButton label="Octave +" onClick={() => setBaseNote((n) => (n + 12 > 127 ? n : n + 12))} />
          </div>
          <div className="border-b border-slate-800 px-3 py-2">
            <PlayKeyboard base={baseNote} convention={convention} disabled={!canSend} onPress={(n) => pressNote(`ptr-${n}`, n)} onRelease={(n) => releaseNote(`ptr-${n}`)} />
            <p className="mt-1.5 text-xs text-slate-300">Computer keys A W S E D F T G Y H U J K O L P ; play from the lowest key while no text box has focus. Release sends Note Off.</p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 px-3 py-2.5 @3xl:grid-cols-[auto_1fr]">
            <span className={`${LABEL} self-center`}>Control change</span>
            <div className="flex flex-wrap items-center gap-2">
              <input type="number" min={0} max={127} className={`${FIELD} w-16`} value={ccNum} onChange={(e) => setCcNum(clamp(e.target.value, 0, 127))} aria-label="CC number" />
              <span className="w-44 truncate text-xs text-slate-200">{ccName(ccNum)}</span>
              <input type="range" style={{ accentColor: 'currentColor' }} min={0} max={127} value={ccVal} disabled={!canSend} className="min-w-0 flex-1 basis-40 text-violet-400" aria-label="CC value"
                onChange={(e) => { const v = Number(e.target.value); setCcVal(v); sendBytes(controlChangeBytes(channel, ccNum, v)); }} />
              <span className="w-8 text-right font-bold tabular-nums text-slate-100">{ccVal}</span>
              <ToolbarButton icon={Send} label="Send CC" onClick={() => sendBytes(controlChangeBytes(channel, ccNum, ccVal))} disabled={!canSend} title={whyNoSend} />
            </div>
            <span className={`${LABEL} self-center`}>Program change</span>
            <div className="flex flex-wrap items-center gap-2">
              <input type="number" min={0} max={127} className={`${FIELD} w-16`} value={pcNum} onChange={(e) => setPcNum(clamp(e.target.value, 0, 127))} aria-label="Program number" />
              <ToolbarButton icon={Send} label="Send program change" onClick={() => sendBytes(programChangeBytes(channel, pcNum))} disabled={!canSend} title={whyNoSend} />
            </div>
            <span className={`${LABEL} self-center`}>SysEx / raw hex</span>
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${FIELD} min-w-0 flex-1 basis-60`} value={rawHex} onChange={(e) => setRawHex(e.target.value)} placeholder="90 3C 7F   or   F0 7E 7F 06 01 F7" aria-label="Raw hex message" />
              <ToolbarButton icon={Send} label="Send hex" onClick={sendRawHex} disabled={!canSend || !rawHex.trim()} title={whyNoSend} />
              <ToolbarButton icon={Send} label="Identity Request" onClick={() => sendBytes(identityRequestBytes(0x7F))} disabled={!canSend} title={whyNoSend || 'F0 7E 7F 06 01 F7'} />
            </div>
          </div>
        </div>
      )}

      {tab === 'sysex' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <label title={sample ? 'Exit the sample to import into your library.' : 'Add the dumps in a .syx file'}
              className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 ${sample ? 'opacity-40' : 'cursor-pointer hover:bg-slate-800'}`}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Import .syx
              <input type="file" accept=".syx,application/octet-stream" className="sr-only" disabled={sample} onChange={(e) => { importSyx(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <ToolbarButton icon={Download} label={`Export selected (${libSelected.length})`} onClick={() => exportEntries(libSelected, `midi-sysex-${Date.now()}.syx`)} disabled={libSelected.length === 0} />
            <ToolbarButton label="Select all" onClick={() => setSelected(new Set(library.map((en) => en.id)))} disabled={library.length === 0} />
            <ToolbarButton label="Clear selection" onClick={() => setSelected(new Set())} disabled={libSelected.length === 0} />
            <ToolbarButton variant="danger" icon={Trash2} label="Delete all" onClick={() => deleteDumps(library.map((x) => x.id), `Delete all ${library.length} SysEx dumps from this browser?`)} disabled={library.length === 0} />
            <ToolbarSeparator />
            <ToolbarButton icon={Send} label="Send selected to output" onClick={() => sendEntries(libSelected)} disabled={!canSend || sending || libSelected.length === 0} title={whyNoSend} />
            {sending && <ToolbarButton variant="danger" icon={Square} label="Stop" onClick={() => { sendAbortRef.current = true; }} />}
            <label className="flex items-center gap-1.5"><span className={LABEL}>Delay</span>
              <input type="number" min={0} max={5000} className={`${FIELD} w-16`} value={sendDelay} onChange={(e) => setSendDelay(clamp(e.target.value, 0, 5000))} aria-label="Delay between messages in ms" />
              <span className="text-slate-400">ms</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-200">
              <input type="checkbox" checked={captureOn} onChange={(e) => setCaptureOn(e.target.checked)} disabled={sample} />
              Capture incoming SysEx
            </label>
          </div>
          <div className="flex shrink-0 flex-col @md:min-h-[16rem] @md:flex-1">
            <SplitPane
              initial={0.62}
              left={(
                <div className="flex min-h-0 flex-col overflow-auto rounded-md border border-slate-800 bg-slate-950 @md:flex-1">
                  {library.length === 0 ? (
                    <EmptyState icon={Upload} title="No dumps" body="Import a .syx file, or leave capture on and start a dump from the device's own menu. The library is kept in this browser." />
                  ) : library.map((en) => {
                    const info = describeMessage(parseHexBytes(en.hex));
                    const maker = info?.manufacturer || info?.text || '';
                    return (
                      <div key={en.id} className={`flex flex-wrap items-center gap-2 border-b border-slate-800/70 px-2 py-1.5 ${dump?.id === en.id ? 'bg-violet-500/15' : ''}`} onClick={() => setFocusDump(en.id)}>
                        <input type="checkbox" checked={selected.has(en.id)} onChange={() => toggleSet(setSelected, en.id)} aria-label={`Select ${en.name}`} />
                        <input className={`${FIELD} min-w-0 flex-1 basis-40`} value={en.name} onFocus={() => setFocusDump(en.id)} onChange={(e) => { const name = e.target.value; setLibrary((prev) => prev.map((x) => (x.id === en.id ? { ...x, name } : x))); }} aria-label="Dump name" />
                        <span className="tabular-nums text-slate-200">{en.length} B</span>
                        <span className="text-[10px] uppercase text-slate-300">{en.source}</span>
                        {!en.complete && <span className="text-[10px] font-bold uppercase text-amber-300">truncated</span>}
                        <span className="max-w-[12rem] truncate text-slate-300" title={maker}>{maker}</span>
                        <span className="ml-auto flex items-center gap-1">
                          <ToolbarButton icon={Send} title={whyNoSend || 'Send this dump'} onClick={() => sendEntries([en])} disabled={!canSend || sending} />
                          <ToolbarButton icon={Download} title="Save as .syx" onClick={() => exportEntries([en], `${en.name.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'dump'}.syx`)} />
                          <ToolbarButton icon={Trash2} title="Delete dump" onClick={() => deleteDumps([en.id], `Delete the SysEx dump "${en.name}"?`)} />
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              right={(
                <div className="flex min-h-0 flex-col overflow-auto rounded-md border border-slate-800 bg-slate-950 @md:flex-1">
                  <div className={HEAD}>Dump contents</div>
                  {dumpBytes ? (
                    <>
                      <p className="break-words px-3 pt-2 text-xs font-bold text-slate-100">{describeMessage(dumpBytes).text}</p>
                      <HexDump bytes={dumpBytes} />
                    </>
                  ) : <p className="px-3 py-2 text-xs text-slate-400">Choose a dump to see its bytes.</p>}
                </div>
              )}
            />
          </div>
        </>
      )}

      {tab === 'latency' && (
        <div className="shrink-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-300">Sends on <b className="text-slate-100">{outList.find((p) => p.id === (sample ? SAMPLE_OUT.id : outId))?.name || '(toolbar output)'}</b>, listens on</span>
            <select className={`${FIELD} max-w-[14rem]`} value={sample ? SAMPLE_IN.id : latIn} disabled={sample || !access} onChange={(e) => { setLatIn(e.target.value); setLost(false); }} aria-label="Latency input">
              <option value="">(choose input)</option>
              {inList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <label className="flex items-center gap-1.5"><span className={LABEL}>Trials</span>
              <input type="number" min={1} max={200} className={`${FIELD} w-16`} value={latTrials} onChange={(e) => setLatTrials(Number(e.target.value) || 1)} disabled={sample} />
            </label>
            {!latRunning
              ? <ToolbarButton icon={Timer} label="Run loopback test" onClick={runLatency} disabled={!canSend || !latIn} title={whyNoSend || (!latIn ? 'Choose the input that the output is looped back to.' : '')} />
              : <ToolbarButton variant="danger" icon={Square} label="Stop" onClick={() => { latAbortRef.current = true; }} />}
            {latProgress && !sample && <span className="text-xs text-slate-200">{latProgress}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-4">
            <Readout label="Median" value={fmtMs(stats.median)} unit="ms" size="lg" />
            <Readout label="Min" value={fmtMs(stats.min)} unit="ms" />
            <Readout label="Max" value={fmtMs(stats.max)} unit="ms" />
            <Readout label="Mean" value={fmtMs(stats.mean)} unit="ms" />
            <Readout label="Std dev" value={fmtMs(stats.stdev)} unit="ms" size="sm" />
            <Readout label="Samples" value={stats.count} size="sm" />
            <Readout label="Timeouts" value={sample ? 0 : latTimeouts} size="sm" />
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950">
            <div className={HEAD}>Round trip per trial (ms)</div>
            {latValues.length === 0 ? <p className="px-3 py-6 text-center text-xs text-slate-400">No trials yet.</p> : (
              <div className="flex h-32 items-end gap-px px-3 pt-2">
                {latValues.map((v, i) => (
                  <div key={i} title={`Trial ${i + 1}: ${v.toFixed(2)} ms`} className="min-w-0 flex-1 bg-violet-400" style={{ height: `${Math.max(2, (v / stats.max) * 100)}%` }} />
                ))}
              </div>
            )}
            <p className="break-words px-3 py-2 text-xs tabular-nums text-slate-300">{latValues.map((v) => v.toFixed(2)).join('  ')}</p>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Route the output back into the input first (a MIDI cable from OUT to IN, or a virtual loopback port). Each trial sends Note On {TEST_NOTE} on channel {TEST_CHANNEL}, waits up to 1 s for it to return, then sends Note Off.
            The figure is measured in the browser, so it includes driver, USB and scheduling delay. Without a loopback every trial times out.
          </p>
        </div>
      )}
    </ProductShell>
  );
}
