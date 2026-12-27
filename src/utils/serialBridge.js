/**
 * Logic of the serial tap (MitM Serial Bridge): relay with fault-injection rules,
 * idle-gap frame grouping, statistics, payload parsing and capture export/import.
 * No React and no hardware access here: the relay is handed its send function.
 */
import { createPcapGlobalHeader, createPcapPacketHeader } from './livePcapWriter';

export const LOG_LIMIT = 2000;
export const AB = 'A->B';
export const BA = 'B->A';
/** LINKTYPE_USER0: each packet is one direction byte (0 = A to B, 1 = B to A) and the data. */
export const BRIDGE_PCAP_LINKTYPE = 147;

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
const decoder = new TextDecoder();
/** Text with control characters replaced by '.', as the JSON export has always written it. */
export const plainText = (bytes) => decoder.decode(Uint8Array.from(bytes)).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '.');
/** Text with control characters shown as escapes, for the timeline. */
export const visibleText = (bytes) => decoder.decode(Uint8Array.from(bytes)).replace(/[\x00-\x1f\x7f]/g, (c) => {
  if (c === '\r') return '\\r';
  if (c === '\n') return '\\n';
  if (c === '\t') return '\\t';
  return `\\x${c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()}`;
});

export function clockTime(t) {
  const d = new Date(t);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

// ---------------------------------------------------------------- payload parsing

/** "41 54 0d", "0x41,0x54" -> bytes. Throws with the position of the first bad input. */
export function parseHexBytes(input) {
  const src = String(input ?? '');
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (/[\s,:;-]/.test(src[i])) { i += 1; continue; }
    if (src.slice(i, i + 2).toLowerCase() === '0x') { i += 2; continue; }
    const pair = src.slice(i, i + 2);
    const bad = [...pair].findIndex((c) => !/[0-9a-fA-F]/.test(c) && !/[\s,:;-]/.test(c));
    if (bad >= 0) throw new Error(`Invalid hex at position ${i + bad + 1}: "${pair[bad]}"`);
    if (pair.length < 2 || !/^[0-9a-fA-F]{2}$/.test(pair)) throw new Error(`Incomplete byte at position ${i + 1}: hex needs two digits per byte`);
    out.push(parseInt(pair, 16));
    i += 2;
  }
  return Uint8Array.from(out);
}

/** Text with \r \n \t \0 \\ and \xNN escapes -> UTF-8 bytes. */
export function parseTextBytes(input) {
  const src = String(input ?? '');
  const enc = new TextEncoder();
  const out = [];
  let run = '';
  const flush = () => { if (run) { out.push(...enc.encode(run)); run = ''; } };
  for (let i = 0; i < src.length; i++) {
    if (src[i] !== '\\') { run += src[i]; continue; }
    const c = src[i + 1];
    const simple = { r: 13, n: 10, t: 9, 0: 0, '\\': 92 }[c];
    flush();
    if (simple !== undefined) { out.push(simple); i += 1; continue; }
    if (c === 'x' && /^[0-9a-fA-F]{2}$/.test(src.slice(i + 2, i + 4))) {
      out.push(parseInt(src.slice(i + 2, i + 4), 16));
      i += 3;
      continue;
    }
    throw new Error(`Unknown escape at position ${i + 1}: use \\r \\n \\t \\0 \\\\ or \\xNN`);
  }
  flush();
  return Uint8Array.from(out);
}

export const parsePayload = (mode, value) => (mode === 'hex' ? parseHexBytes(value) : parseTextBytes(value));

// ---------------------------------------------------------------- rules

const findAt = (hay, needle, from) => {
  outer: for (let i = from; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
};

/** Build a rule from the form fields. Throws on bad or empty input. */
export function makeRule({ dir = 'both', action = 'drop', mode = 'text', match = '', replace = '' }) {
  const m = parsePayload(mode, match);
  if (!m.length) throw new Error('A rule needs something to match.');
  return { dir, action, mode, match: m, replace: action === 'replace' ? parsePayload(mode, replace) : new Uint8Array(0) };
}

/**
 * Apply the enabled rules to one received chunk. Matching is per chunk: a pattern
 * split across two chunks is not seen. -> { out: bytes|null (dropped), flag, hits }
 */
export function applyRules(bytes, dir, rules = []) {
  let out = bytes;
  let hits = 0;
  for (const r of rules) {
    if (r.enabled === false || (r.dir !== 'both' && r.dir !== dir)) continue;
    if (findAt(out, r.match, 0) < 0) continue;
    hits += 1;
    if (r.action === 'drop') return { out: null, flag: 'dropped', hits };
    const next = [];
    let from = 0;
    for (let at = findAt(out, r.match, 0); at >= 0; at = findAt(out, r.match, from)) {
      for (let i = from; i < at; i++) next.push(out[i]);
      next.push(...r.replace);
      from = at + r.match.length;
    }
    for (let i = from; i < out.length; i++) next.push(out[i]);
    out = Uint8Array.from(next);
  }
  return { out, flag: hits ? 'modified' : null, hits };
}

// ---------------------------------------------------------------- relay

const wallNow = () => (typeof performance !== 'undefined' && performance.timeOrigin
  ? performance.timeOrigin + performance.now()
  : Date.now());

/**
 * Forwards chunks between boards idA and idB and reports each one.
 *  send(toId, bytes) -> Promise     canSend(toId) -> boolean
 *  getConfig() -> { rules, delayAB, delayBA }
 *  onEntry(entry)                   onFail(entryId, message)
 */
export function createBridgeRelay({ idA, idB, send, canSend = () => true, getConfig = () => ({}), onEntry, onFail, now = wallNow }) {
  let seq = 0;
  let stopped = false;
  const chains = { [AB]: Promise.resolve(), [BA]: Promise.resolve() };
  const pending = { [AB]: 0, [BA]: 0 };
  const timers = new Set();

  const write = (dir, bytes, id) => {
    const toId = dir === AB ? idB : idA;
    return Promise.resolve(send(toId, bytes)).catch((e) => onFail?.(id, e?.message || String(e)));
  };

  const forward = (dir, bytes, id, arrived, delay) => {
    if (!delay && !pending[dir]) { write(dir, bytes, id); return; }
    pending[dir] += 1;
    chains[dir] = chains[dir].then(async () => {
      const wait = arrived + delay - now();
      if (wait > 0) await new Promise((res) => { const t = setTimeout(res, wait); timers.add(t); });
      if (!stopped) await write(dir, bytes, id);
      pending[dir] -= 1;
    });
  };

  const emit = (dir, received, out, flag, delay = 0) => {
    const t = now();
    const id = `${Math.round(t)}-${seq += 1}`;
    const entry = { id, t, dir, bytes: received, sent: flag === 'modified' ? out : null, flag };
    const open = canSend(dir === AB ? idB : idA);
    if (out && out.length && !open) entry.flag = 'failed';
    onEntry(entry);
    if (out && out.length && open) forward(dir, out, id, t, delay);
  };

  return {
    onRx(chunk, fromId) {
      if (stopped || (fromId !== idA && fromId !== idB)) return;
      const dir = fromId === idA ? AB : BA;
      const { rules, delayAB = 0, delayBA = 0 } = getConfig();
      const bytes = Uint8Array.from(chunk);
      const { out, flag } = applyRules(bytes, dir, rules);
      emit(dir, bytes, out, flag, dir === AB ? delayAB : delayBA);
    },
    /** Send our own bytes towards one side. Rules and delays do not apply. */
    inject(dir, bytes) {
      if (stopped || !bytes.length) return;
      emit(dir, bytes, bytes, 'injected');
    },
    stop() {
      stopped = true;
      timers.forEach(clearTimeout);
      timers.clear();
    }
  };
}

/** Calls onLost(side) when the browser reports a selected port as unplugged. */
export function watchPortLoss(ports, onLost) {
  const offs = Object.entries(ports).map(([side, port]) => {
    if (!port?.addEventListener) return null;
    const fn = () => onLost(side, port);
    port.addEventListener('disconnect', fn);
    return () => port.removeEventListener?.('disconnect', fn);
  });
  return () => offs.forEach((off) => off?.());
}

/** The status lamp, from real state only. */
export function bridgeLamp({ sample, file, lost, active, failed, connecting, boards = [] }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'PORT LOST' };
  if (active) return failed ? { state: 'error', label: 'FORWARD FAILED' } : { state: 'busy', label: 'TAPPING' };
  if (connecting) return { state: 'busy', label: 'CONNECTING' };
  if (boards.length === 2 && boards.every((b) => b?.isConnected)) return { state: 'ready', label: 'ARMED' };
  if (file) return { state: 'idle', label: 'FILE REVIEW' };
  return { state: 'offline', label: 'NOT ARMED' };
}

// ---------------------------------------------------------------- frames and statistics

/**
 * Join consecutive chunks of one direction whose idle gap is at most gapMs
 * (0 = one frame per chunk). deltaMs is the idle time since the previous frame.
 */
export function groupFrames(entries, gapMs = 0) {
  const frames = [];
  for (const e of entries) {
    const last = frames[frames.length - 1];
    if (last && gapMs > 0 && last.dir === e.dir && e.t - last.end <= gapMs
      && e.flag !== 'injected' && last.flag !== 'injected') {
      if (e.flag || last.flag) {
        last.sent = [...(last.sent ?? (last.flag === 'dropped' ? [] : last.bytes)), ...(e.sent ?? (e.flag === 'dropped' ? [] : e.bytes))];
        const rank = [null, 'modified', 'dropped', 'failed'];
        if (rank.indexOf(e.flag) > rank.indexOf(last.flag)) last.flag = e.flag;
      }
      last.bytes = [...last.bytes, ...e.bytes];
      last.end = e.t;
      last.chunks += 1;
      continue;
    }
    frames.push({
      id: e.id, n: frames.length + 1, t: e.t, end: e.t, dir: e.dir, chunks: 1, flag: e.flag || null,
      bytes: Array.from(e.bytes), sent: e.sent ? Array.from(e.sent) : null,
      deltaMs: last ? Math.max(0, e.t - last.end) : null
    });
  }
  return frames;
}

/** Frames matching the direction filter and a text or hex search. */
export function filterFrames(frames, { dir = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  const hexQ = /^([0-9a-f]{2}\s*)+$/.test(q) ? q.replace(/\s+/g, ' ').replace(/([0-9a-f]{2})(?=[0-9a-f])/g, '$1 ') : null;
  return frames.filter((f) => (dir === 'all' || f.dir === dir)
    && (!q || visibleText(f.bytes).toLowerCase().includes(q) || (hexQ && toHex(f.bytes).toLowerCase().includes(hexQ))));
}

const spread = (list) => (list.length
  ? { count: list.length, min: Math.min(...list), max: Math.max(...list), avg: list.reduce((a, b) => a + b, 0) / list.length }
  : { count: 0, min: null, max: null, avg: null });

/**
 * Per-direction totals, byte rate over the last second before `now`, and the
 * turnaround time: how long one side took to start answering the other.
 */
export function bridgeStats(entries, frames, now) {
  const side = (dir) => {
    const mine = entries.filter((e) => e.dir === dir);
    return {
      chunks: mine.length,
      frames: frames.filter((f) => f.dir === dir).length,
      bytes: mine.reduce((n, e) => n + e.bytes.length, 0),
      rate: mine.reduce((n, e) => (now - e.t < 1000 ? n + e.bytes.length : n), 0)
    };
  };
  const answers = { [AB]: [], [BA]: [] };
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const f = frames[i];
    if (f.dir !== prev.dir && f.flag !== 'injected') answers[f.dir].push(Math.max(0, f.t - prev.end));
  }
  return { [AB]: side(AB), [BA]: side(BA), turnaround: { [AB]: spread(answers[AB]), [BA]: spread(answers[BA]) } };
}

// ---------------------------------------------------------------- export and import

export function toCaptureJson(entries) {
  return JSON.stringify(entries.map((e, i) => ({
    id: e.id,
    time: clockTime(e.t),
    t: e.t,
    dir: e.dir,
    deltaMs: i ? Math.round(e.t - entries[i - 1].t) : 0,
    hex: toHex(e.bytes),
    text: plainText(e.bytes),
    ...(e.flag ? { flag: e.flag } : {}),
    ...(e.sent ? { sentHex: toHex(e.sent) } : {})
  })), null, 2);
}

// Quoted, and never a spreadsheet formula (a modem's "+CSQ" or a leading "=").
const cell = (v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

export function toCaptureCsv(entries) {
  const rows = entries.map((e, i) => [
    i + 1, new Date(e.t).toISOString(), i ? (e.t - entries[i - 1].t).toFixed(3) : '0.000', e.dir, e.bytes.length,
    toHex(e.bytes), visibleText(e.bytes), e.flag || '', e.sent ? toHex(e.sent) : ''
  ]);
  return [['n', 'time', 'delta_ms', 'direction', 'length', 'hex', 'ascii', 'flag', 'sent_hex'], ...rows]
    .map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Classic pcap (link type USER0) as a list of Uint8Array parts for a Blob. */
export function toCapturePcap(entries) {
  const head = createPcapGlobalHeader();
  new DataView(head.buffer).setUint32(20, BRIDGE_PCAP_LINKTYPE, true);
  const parts = [head];
  for (const e of entries) {
    const body = new Uint8Array(e.bytes.length + 1);
    body[0] = e.dir === AB ? 0 : 1;
    body.set(e.bytes, 1);
    parts.push(createPcapPacketHeader(body.length, body.length, e.t), body);
  }
  return parts;
}

/** Read a JSON capture written by this tool (old exports without `t` too). */
export function parseCapture(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`Not a JSON capture: ${e.message}`); }
  if (!Array.isArray(data) || !data.length) throw new Error('Not a bridge capture: expected a non-empty list of entries.');
  let t = 0;
  return data.slice(-LOG_LIMIT).map((row, i) => {
    if (!row || (row.dir !== AB && row.dir !== BA)) throw new Error(`Entry ${i + 1}: "dir" must be "A->B" or "B->A".`);
    if (typeof row.hex !== 'string') throw new Error(`Entry ${i + 1}: "hex" is missing.`);
    const hex = (value) => {
      try { return parseHexBytes(value); } catch (e) { throw new Error(`Entry ${i + 1}: ${e.message}`); }
    };
    t = Number.isFinite(row.t) ? row.t : t + (Number(row.deltaMs) || 0);
    return {
      id: `file-${i + 1}`, t, dir: row.dir, bytes: hex(row.hex),
      sent: typeof row.sentHex === 'string' ? hex(row.sentHex) : null,
      flag: ['modified', 'dropped', 'injected', 'failed'].includes(row.flag) ? row.flag : null
    };
  });
}
