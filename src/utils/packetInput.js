// What the user pasted -> frames of bytes, plus the byte toolbox of the Packet Lab
// (value interpretations, checksums, struct template). Pure functions.
import { crc16Modbus, crc32, internetChecksum, hexByte, macStr } from './packetDissect.js';
import { fmtIPv6 } from './pcap.js';

function position(text, index) {
  const before = text.slice(0, index).split('\n');
  return `line ${before.length}, column ${before.at(-1).length + 1}`;
}

const isCaptureMagic = (b) => b.length >= 24 && [0xa1b2c3d4, 0xd4c3b2a1, 0xa1b23c4d, 0x4d3cb2a1, 0x0a0d0d0a].includes(((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0);

const DUMP_LINE = /^\s*(?:0x)?([0-9a-fA-F]{4,8})(?::|\s\s|\t)\s*(?=[0-9a-fA-F]{2})/;

function parseDump(lines) {
  const rows = [];
  for (const line of lines) {
    const m = DUMP_LINE.exec(line);
    if (m) rows.push({ offset: parseInt(m[1], 16), rest: line.slice(m[0].length).split('|')[0] });
  }
  const frames = [];
  let current = [];
  rows.forEach((row, i) => {
    if (row.offset === 0 && current.length) { frames.push(current); current = []; }
    const next = rows[i + 1];
    const limit = next && next.offset > row.offset ? next.offset - row.offset : 16;
    let taken = 0;
    // xxd writes 2-byte groups and puts two spaces before its ASCII column; other
    // dumps (Wireshark, tcpdump) use three or more, hexdump -C a | (cut above).
    const column = /^[0-9a-fA-F]{4}(?:\s|$)/.test(row.rest) ? / {2,}/ : / {3,}/;
    for (const tok of row.rest.split(column)[0].trim().split(/\s+/)) {
      if (!/^(?:[0-9a-fA-F]{2})+$/.test(tok)) break;
      for (let j = 0; j < tok.length && taken < limit; j += 2, taken++) current.push(parseInt(tok.slice(j, j + 2), 16));
      if (taken >= limit) break;
    }
  });
  if (current.length) frames.push(current);
  return frames.map((f) => Uint8Array.from(f));
}

function parseHexBlock(block, whole, base) {
  const clean = block.replace(/0x|\\x/gi, '  ');
  const bad = /[^0-9a-fA-F\s,;:\-_{}[\]]/.exec(clean);
  if (bad) throw new Error(`Not a hex digit "${bad[0]}" at ${position(whole, base + bad.index)}`);
  const tokens = clean.match(/[0-9a-fA-F]+/g) || [];
  let digits;
  if (tokens.every((t) => t.length <= 2)) digits = tokens.map((t) => t.padStart(2, '0')).join('');
  else {
    digits = tokens.join('');
    if (digits.length % 2) throw new Error(`Odd number of hex digits (${digits.length}) in the block at ${position(whole, base)}`);
  }
  const out = new Uint8Array(digits.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(digits.substr(i * 2, 2), 16);
  return out;
}

/**
 * Parse pasted text. Blank lines separate frames.
 * Returns { format, label, frames: Uint8Array[], capture: Uint8Array|null }.
 * Throws an Error that says where the input stops making sense.
 */
export function parseInput(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n');
  const trimmed = src.trim();
  if (!trimmed) throw new Error('Nothing to decode: paste some bytes first');
  const lines = src.split('\n');
  const result = (format, label, frames) => {
    const list = frames.filter((f) => f.length);
    if (!list.length) throw new Error('No bytes found in the input');
    if (list.length === 1 && isCaptureMagic(list[0])) return { format: 'capture', label: `capture file as ${label}`, frames: [], capture: list[0] };
    return { format, label, frames: list, capture: null };
  };

  if (/^[$!][A-Z]{5},/.test(trimmed)) {
    const enc = new TextEncoder();
    return result('nmea', 'NMEA sentences', trimmed.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => enc.encode(l)));
  }
  if (lines.some((l) => DUMP_LINE.test(l))) return result('hexdump', 'hex dump with offsets', parseDump(lines));
  if (/[{]|0x[0-9a-f]{1,2}\s*,/i.test(trimmed)) {
    const braces = [...src.matchAll(/\{([^{}]*)\}/g)];
    const blocks = braces.length ? braces.map((m) => [m[1], m.index + 1]) : [[src, 0]];
    return result('c-array', 'C array', blocks.map(([b, at]) => parseHexBlock(b, src, at)));
  }
  const compact = trimmed.replace(/\s+/g, '');
  const hexish = /^(?:0x|\\x|[0-9a-f,;:\-_[\]])+$/i.test(compact);
  if (!hexish && trimmed.split('\n').every((l) => !/\s/.test(l.trim())) && compact.length >= 8 && compact.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && /[g-zG-Z+/=]/.test(compact)) {
    const bin = atob(compact);
    return result('base64', 'Base64', [Uint8Array.from(bin, (c) => c.charCodeAt(0))]);
  }
  const frames = [];
  const re = /(?:[^\n]*\S[^\n]*(?:\n|$))+/g;
  for (const m of src.matchAll(re)) frames.push(parseHexBlock(m[0], src, m.index));
  return result('hex', 'plain hex', frames);
}

// ---------------------------------------------------------------- value interpretations

/** Readings of the bytes starting at `start`; `len` is the selected length. */
export function interpret(bytes, start, len) {
  const rows = [];
  const left = bytes.length - start;
  if (left <= 0) return rows;
  const dv = new DataView(bytes.buffer, bytes.byteOffset + start, left);
  const add = (label, be, le) => rows.push({ label, be: String(be), le: le === undefined ? String(be) : String(le) });
  add('uint8', dv.getUint8(0));
  add('int8', dv.getInt8(0));
  if (left >= 2) { add('uint16', dv.getUint16(0), dv.getUint16(0, true)); add('int16', dv.getInt16(0), dv.getInt16(0, true)); }
  if (left >= 4) {
    add('uint32', dv.getUint32(0), dv.getUint32(0, true));
    add('int32', dv.getInt32(0), dv.getInt32(0, true));
    add('float32', Number(dv.getFloat32(0).toPrecision(7)), Number(dv.getFloat32(0, true).toPrecision(7)));
    const t = (s) => (s > 0 ? new Date(s * 1000).toISOString().replace('.000Z', 'Z') : '-');
    add('Unix time', t(dv.getUint32(0)), t(dv.getUint32(0, true)));
  }
  if (left >= 8) {
    add('uint64', dv.getBigUint64(0), dv.getBigUint64(0, true));
    add('float64', dv.getFloat64(0), dv.getFloat64(0, true));
  }
  const sel = bytes.subarray(start, start + Math.max(1, len));
  if (len === 4) add('IPv4', sel.join('.'), [...sel].reverse().join('.'));
  if (len === 6) add('MAC', macStr(sel, 0), macStr(Uint8Array.from(sel).reverse(), 0));
  if (len === 16) add('IPv6', fmtIPv6(sel, 0));
  add('ASCII', Array.from(sel.subarray(0, 64), (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '.')).join(''));
  return rows;
}

// ---------------------------------------------------------------- checksums

const crc = (b, width, poly, init) => {
  let c = init;
  const top = 1 << (width - 1);
  const mask = (1 << width) - 1;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i] << (width - 8);
    for (let k = 0; k < 8; k++) c = (c & top ? (c << 1) ^ poly : c << 1) & mask;
  }
  return c;
};

export const ALGORITHMS = [
  { id: 'modbus', name: 'CRC-16/Modbus', width: 2, fn: crc16Modbus },
  { id: 'xmodem', name: 'CRC-16/XMODEM', width: 2, fn: (b) => crc(b, 16, 0x1021, 0) },
  { id: 'ccitt', name: 'CRC-16/CCITT-FALSE', width: 2, fn: (b) => crc(b, 16, 0x1021, 0xffff) },
  { id: 'crc32', name: 'CRC-32 (Ethernet, FCS)', width: 4, fn: crc32 },
  { id: 'crc8', name: 'CRC-8 (poly 0x07)', width: 1, fn: (b) => crc(b, 8, 0x07, 0) },
  { id: 'inet', name: 'Internet checksum (RFC 1071)', width: 2, fn: (b) => internetChecksum(b) },
  { id: 'sum8', name: 'Sum-8', width: 1, fn: (b) => b.reduce((s, x) => (s + x) & 255, 0) },
  { id: 'lrc', name: "Two's complement Sum-8", width: 1, fn: (b) => (256 - b.reduce((s, x) => (s + x) & 255, 0)) & 255 },
  { id: 'xor', name: 'XOR-8', width: 1, fn: (b) => b.reduce((s, x) => s ^ x, 0) },
];

const bytesOf = (value, width, little) => {
  const out = [];
  for (let i = 0; i < width; i++) out.push((value >>> (8 * (little ? i : width - 1 - i))) & 255);
  return out.map(hexByte).join(' ');
};

/**
 * Every algorithm over bytes[start, end). `match` says whether the bytes that follow
 * the range hold that value, and in which byte order.
 */
export function checksumTable(bytes, start, end) {
  const range = bytes.subarray(start, end);
  return ALGORITHMS.map(({ id, name, width, fn }) => {
    const value = fn(range) >>> 0;
    const be = bytesOf(value, width, false);
    const le = bytesOf(value, width, true);
    const after = end + width <= bytes.length ? Array.from(bytes.subarray(end, end + width), hexByte).join(' ') : null;
    const match = after === null ? '' : after === be ? (width > 1 ? 'big-endian' : 'yes') : after === le ? 'little-endian' : '';
    return { id, name, hex: `0x${value.toString(16).toUpperCase().padStart(width * 2, '0')}`, be, le, match };
  });
}

// ---------------------------------------------------------------- struct template

const TYPES = {
  u8: [1, (d, o) => d.getUint8(o)], i8: [1, (d, o) => d.getInt8(o)],
  u16: [2, (d, o, le) => d.getUint16(o, le)], i16: [2, (d, o, le) => d.getInt16(o, le)],
  u32: [4, (d, o, le) => d.getUint32(o, le)], i32: [4, (d, o, le) => d.getInt32(o, le)],
  u64: [8, (d, o, le) => d.getBigUint64(o, le)], i64: [8, (d, o, le) => d.getBigInt64(o, le)],
  f32: [4, (d, o, le) => d.getFloat32(o, le)], f64: [8, (d, o, le) => d.getFloat64(o, le)],
};

/**
 * Lay a field list such as "u8 unit; u16be address; char[4] tag; u16le crc" over the
 * bytes from `start`. Returns rows { name, type, off, len, value }.
 */
export function applyTemplate(template, bytes, start = 0) {
  const parts = String(template || '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Template is empty. Example: u8 type; u16be length');
  const rows = [];
  let off = start;
  parts.forEach((part, i) => {
    const m = /^(?:(u8|i8)|(u16|i16|u32|i32|u64|i64|f32|f64)(be|le)?|(char|bytes)\[(\d+)\]|(mac|ipv4))\s+([A-Za-z_]\w*)$/i.exec(part);
    if (!m) throw new Error(`Template field ${i + 1} "${part}" is not "type name"`);
    const [, small, wide, order, arr, count, addr, name] = m;
    const len = small ? 1 : wide ? TYPES[wide.toLowerCase()][0] : arr ? Number(count) : addr.toLowerCase() === 'mac' ? 6 : 4;
    if (len < 1) throw new Error(`Template field ${i + 1} "${part}" has no size`);
    const type = part.slice(0, part.lastIndexOf(name)).trim();
    if (off + len > bytes.length) {
      rows.push({ name, type, off, len, value: `past the end (${Math.max(0, bytes.length - off)} of ${len} bytes)` });
    } else {
      const slice = bytes.subarray(off, off + len);
      const dv = new DataView(bytes.buffer, bytes.byteOffset + off, len);
      let value;
      if (small || wide) value = TYPES[(small || wide).toLowerCase()][1](dv, 0, order?.toLowerCase() === 'le');
      else if (arr?.toLowerCase() === 'char') value = Array.from(slice, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '.')).join('');
      else if (arr) value = Array.from(slice, hexByte).join(' ');
      else value = addr.toLowerCase() === 'mac' ? macStr(slice, 0) : slice.join('.');
      rows.push({ name, type, off, len, value: String(value) });
    }
    off += len;
  });
  return rows;
}

/** Copy formats for a run of bytes. */
export function formatBytes(bytes, format) {
  const list = Array.from(bytes);
  if (format === 'c') return `const uint8_t data[] = {\n  ${list.map((b) => `0x${hexByte(b)}`).join(', ')}\n};`;
  if (format === 'ascii') return list.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
  if (format === 'base64') return btoa(list.map((b) => String.fromCharCode(b)).join(''));
  return list.map(hexByte).join(' ');
}
