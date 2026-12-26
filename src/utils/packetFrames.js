// Frame model for the Packet & Protocol Lab: bytes -> list rows, display filter,
// WLAN summary and CSV / .pcap export. No React, no browser APIs.
import { dissect, wlanSubtype, hexByte, LINK_OF_PCAP, PCAP_LINKTYPE } from './packetDissect.js';
import { generatePcapBuffer } from './pcapExporter.js';
import { writePcap } from './pcap.js';

export { freqToChannel } from './packetDissect.js';

const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');

/** Length of the radiotap header (0 when the buffer is not radiotap). */
export function radiotapLength(buf) {
  if (!buf || buf.length < 8 || buf[0] !== 0) return 0;
  const len = buf[2] | (buf[3] << 8);
  return len >= 8 && len <= buf.length ? len : 0;
}

/**
 * Classify an 802.11 MAC frame starting at `off`.
 * Returns { type, subtype, protocol, isQoS, isProtected, eapol } or null when too short.
 * eapol is 1..4 for the four-way handshake message number, 0 for other EAPOL, null otherwise.
 */
export function classifyFrame(buf, off = 0) {
  if (!buf || buf.length < off + 10) return null;
  const d = dissect(buf.subarray(off), 'ieee80211');
  const type = (buf[off] >> 2) & 3;
  const st = buf[off] >> 4;
  return {
    type: d.summary.type,
    subtype: d.summary.subtype || wlanSubtype(type, st),
    protocol: d.summary.protocol,
    isQoS: type === 2 && (st & 8) !== 0,
    isProtected: (buf[off + 1] & 0x40) !== 0,
    eapol: d.summary.subtype?.startsWith('EAPOL') ? d.summary.eapol || 0 : null,
  };
}

export function fmtClock(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
}

/**
 * One row of the frame list, from user-supplied bytes.
 * origin: 'pcap' | 'paste' | 'serial' | 'demo'. link: a LINKS id or 'auto'.
 */
export function makeFrame(bytes, { id, origin, link = 'auto', timeMs = 0, t0Ms = timeMs, origLen }) {
  const d = dissect(bytes, link);
  return {
    ...d.summary,
    id,
    origin,
    demo: origin === 'demo',
    link: d.link,
    time: fmtClock((timeMs - t0Ms) / 1000),
    timeMs,
    raw: bytes,
    length: origLen ?? bytes.length,
    hex: hex(bytes),
    fields: d.fields,
    protos: d.protos,
    bad: d.checks.some((c) => c.status === 'bad'),
    error: d.error,
  };
}

/** Convert one record from pcapReader.parsePcap().packetRecords (radiotap) into a frame. */
export function recordToFrame(record, id, t0Ms = record.timestamp.timeMs) {
  return makeFrame(record.data, { id, origin: 'pcap', link: 'radiotap', timeMs: record.timestamp.timeMs, t0Ms, origLen: record.origLen });
}

/** Convert the packets of utils/pcap.js parsePcap() (pcap or pcapng, any link type). */
export function captureToFrames(packets, origin = 'pcap') {
  const t0 = (packets[0]?.ts || 0) * 1000;
  return packets.map((p, i) => makeFrame(p.data, { id: i + 1, origin, link: LINK_OF_PCAP[p.linktype] || 'raw', timeMs: p.ts * 1000, t0Ms: t0, origLen: p.origlen }));
}

/** Wrap one frame cut from the serial stream (usually a line). */
export function serialToFrame(bytes, id, timeMs, t0Ms = timeMs, link = 'auto') {
  const f = makeFrame(bytes, { id, origin: 'serial', link, timeMs, t0Ms });
  if (f.link !== 'raw') return { ...f, type: 'Serial', source: f.source || 'UART RX', dest: f.dest || 'Serial Host' };
  let text = '';
  for (const b of bytes) text += b >= 32 && b < 127 ? String.fromCharCode(b) : (b === 9 ? ' ' : '');
  return { ...f, protocol: 'Serial', type: 'Serial', subtype: 'Raw', source: 'UART RX', dest: 'Serial Host', ssid: '', info: text };
}

export const CSV_HEADER = ['No', 'Time', 'Protocol', 'Type', 'Subtype', 'Source', 'Destination', 'BSSID', 'SSID/Info', 'Channel', 'RSSI (dBm)', 'Length', 'Hex'];

function cell(v) {
  let s = v === undefined || v === null ? '' : String(v);
  if (/^[=+@\-\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`; // SSIDs and payloads are attacker-controlled; keep spreadsheets from evaluating them
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function frameToCsvRow(f) {
  return [f.id, f.time, f.protocol, f.type, f.subtype, f.source, f.dest, f.bssid, f.ssid || f.info, f.channel || '', f.rssi || '', f.length, f.hex];
}

export function framesToCsv(frames) {
  return [CSV_HEADER, ...frames.map(frameToCsvRow)].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/**
 * .pcap bytes of the frames that have a capture link type. A pcap file holds one link
 * type, so the most common one is written; `skipped` counts the rest (serial protocols,
 * raw bytes, other link types).
 */
export function framesToPcap(frames) {
  const tally = new Map();
  for (const f of frames) {
    const lt = PCAP_LINKTYPE[f.link];
    if (lt !== undefined) tally.set(lt, (tally.get(lt) || 0) + 1);
  }
  const linktype = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
  const use = frames.filter((f) => PCAP_LINKTYPE[f.link] === linktype && linktype !== undefined);
  const bytes = linktype === 127 || linktype === undefined
    ? generatePcapBuffer(use.map((f) => ({ data: f.raw, timestamp: Math.round(f.timeMs) })))
    : writePcap(use.map((f) => ({ data: f.raw, ts: f.timeMs / 1000, caplen: f.raw.length, origlen: f.length, linktype }))).bytes;
  return { bytes, count: use.length, skipped: frames.length - use.length, linktype };
}

// ---------------------------------------------------------------- display filter

const TOKEN = /\s*(?:(&&|\|\||==|!=|>=|<=|[!()<>])|"((?:[^"\\]|\\.)*)"|([^\s!()<>=&|"]+))/y;

function tokenize(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const start = TOKEN.lastIndex;
    if (!text.slice(start).trim()) break;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`Filter: cannot read position ${start + 1}`);
    const at = TOKEN.lastIndex - m[0].trimStart().length + 1;
    if (m[1]) out.push({ op: m[1], at });
    else if (m[2] !== undefined) out.push({ word: m[2].replace(/\\(.)/g, '$1'), quoted: true, at });
    else out.push({ word: m[3], at });
  }
  return out;
}

const FIELD_PREFIX = /^(wlan|eth|ip|ipv6|tcp|udp|vlan|arp|dns|dhcp|http|tls|eapol|modbus|radiotap|frame)\./;
const COMPARE = new Set(['==', '!=', '>', '<', '>=', '<=', 'contains']);

function fieldValues(f, name) {
  if (name === 'frame.len') return [f.length];
  if (name === 'frame.number') return [f.id];
  return f.fields[name] || [];
}

function compare(a, op, b) {
  if (op === 'contains') return String(a).toLowerCase().includes(b.toLowerCase());
  const numeric = typeof a === 'number' && b.trim() !== '' && !Number.isNaN(Number(b));
  const x = numeric ? a : String(a).toLowerCase();
  const y = numeric ? Number(b) : b.toLowerCase();
  if (op === '==' || op === '!=') return x === y;
  if (op === '>') return x > y;
  if (op === '<') return x < y;
  return op === '>=' ? x >= y : x <= y;
}

/**
 * Wireshark-like display filter: protocol names (eapol, tcp), field comparisons
 * (wlan.ssid == "x", tcp.port == 80, frame.len > 100), contains, && || ! and ( ).
 * Any other word is a text search. Throws an Error naming the position.
 */
export function compileDisplayFilter(text) {
  const tokens = tokenize(text || '');
  if (!tokens.length) return () => true;
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (t, ...ops) => !!t && (t.op ? ops.includes(t.op) : !t.quoted && ops.includes(t.word.toLowerCase()));

  const or = () => {
    let left = and();
    while (isOp(peek(), '||', 'or')) { i++; const l = left; const r = and(); left = (f) => l(f) || r(f); }
    return left;
  };
  const and = () => {
    let left = unary();
    while (peek() && !isOp(peek(), '||', 'or', ')')) {
      if (isOp(peek(), '&&', 'and')) i++;
      const l = left; const r = unary(); left = (f) => l(f) && r(f);
    }
    return left;
  };
  const unary = () => {
    const t = tokens[i++];
    if (!t) throw new Error('Filter: expression ends too early');
    if (isOp(t, '!', 'not')) { const r = unary(); return (f) => !r(f); }
    if (t.op === '(') {
      const inner = or();
      if (!isOp(peek(), ')')) throw new Error(`Filter: missing ) for ( at position ${t.at}`);
      i++;
      return inner;
    }
    if (t.op) throw new Error(`Filter: unexpected ${t.op} at position ${t.at}`);
    const name = t.word.toLowerCase();
    const next = peek();
    if (next && COMPARE.has(next.op || (next.quoted ? '' : next.word.toLowerCase()))) {
      const op = next.op || next.word.toLowerCase();
      if (!FIELD_PREFIX.test(name)) throw new Error(`Filter: unknown field "${t.word}" at position ${t.at}`);
      i++;
      const v = tokens[i++];
      if (!v || v.op) throw new Error(`Filter: ${op} at position ${next.at} needs a value`);
      return (f) => {
        const values = fieldValues(f, name);
        if (op === '!=') return values.length > 0 && !values.some((a) => compare(a, '==', v.word));
        return values.some((a) => compare(a, op, v.word));
      };
    }
    if (!t.quoted && FIELD_PREFIX.test(name)) return (f) => fieldValues(f, name).length > 0;
    return (f) => (!t.quoted && f.protos.has(name))
      || [f.protocol, f.source, f.dest, f.ssid, f.info, f.bssid].some((v) => String(v || '').toLowerCase().includes(name));
  };

  const test = or();
  if (i < tokens.length) throw new Error(`Filter: unexpected ${tokens[i].op || tokens[i].word} at position ${tokens[i].at}`);
  return test;
}

// ---------------------------------------------------------------- summaries

export function protocolCounts(frames) {
  const map = new Map();
  for (const f of frames) {
    const row = map.get(f.protocol) || { protocol: f.protocol, frames: 0, bytes: 0 };
    row.frames++;
    row.bytes += f.length;
    map.set(f.protocol, row);
  }
  return [...map.values()].sort((a, b) => b.frames - a.frames);
}

const isUnicast = (m) => m && !(parseInt(m.slice(0, 2), 16) & 1);

/** Per-network view of the 802.11 frames that are loaded: what they show, nothing more. */
export function wlanSummary(frames) {
  const aps = new Map();
  const probes = new Map();
  const get = (bssid) => {
    if (!aps.has(bssid)) aps.set(bssid, { bssid, ssid: '', channel: 0, security: '', beacons: 0, frames: 0, rssi: 0, clients: new Set(), handshake: new Map() });
    return aps.get(bssid);
  };
  for (const f of frames) {
    if (!f.protos.has('wlan')) continue;
    if (f.subtype === 'Probe Request') {
      const p = probes.get(f.addr2) || { station: f.addr2, count: 0, ssids: new Set() };
      p.count++;
      if (f.ssid) p.ssids.add(f.ssid);
      probes.set(f.addr2, p);
      continue;
    }
    if (!isUnicast(f.bssid)) continue;
    const ap = get(f.bssid);
    ap.frames++;
    if (f.subtype === 'Beacon' || f.subtype === 'Probe Response') {
      if (f.subtype === 'Beacon') ap.beacons++;
      if (f.ssid) ap.ssid = f.ssid;
      if (f.channel) ap.channel = f.channel;
      if (f.security) ap.security = f.security;
      if (f.rssi) ap.rssi = f.rssi;
    }
    const station = f.addr1 === f.bssid ? f.addr2 : f.addr2 === f.bssid ? f.addr1 : '';
    if (station && station !== f.bssid && isUnicast(station)) {
      ap.clients.add(station);
      if (f.eapol) {
        if (!ap.handshake.has(station)) ap.handshake.set(station, new Set());
        ap.handshake.get(station).add(f.eapol);
      }
    }
  }
  return {
    networks: [...aps.values()].map((a) => ({
      ...a,
      clients: [...a.clients],
      handshake: [...a.handshake].map(([station, msgs]) => ({ station, messages: [...msgs].sort(), complete: msgs.size === 4 })),
    })),
    probes: [...probes.values()].map((p) => ({ ...p, ssids: [...p.ssids] })),
  };
}

export { hexByte };
