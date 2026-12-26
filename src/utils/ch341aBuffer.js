/**
 * Buffer work for the CH341A programmer: loading image files (raw or Intel HEX),
 * checksums, searching, numbers typed by the user and the chip-map summary.
 */
import { crc32 } from './hashSuite';
import { MultiHasher } from './streamHash';

export const MAX_IMAGE = 64 * 1024 * 1024;

export const hexStr = (v, width = 2) => v.toString(16).toUpperCase().padStart(width, '0');
export const addrStr = (v) => `0x${hexStr(v, v > 0xffffff ? 8 : 6)}`;

export function formatSize(n) {
  if (n === null || n === undefined) return 'unknown';
  if (n >= 1048576 && n % 1048576 === 0) return `${n / 1048576} MB`;
  if (n >= 1024) return `${Number((n / 1024).toFixed(1))} KB`;
  return `${n} B`;
}

/**
 * Strict Intel HEX to binary. Data is placed at its own address with FF before
 * and between records, so the buffer offset is the chip address.
 */
export function parseHexImage(text) {
  const chunks = [];
  let base = 0;
  let end = 0;
  let eof = false;
  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length && !eof; n++) {
    const line = lines[n].trim();
    if (!line) continue;
    const fail = (why) => { throw new Error(`Intel HEX line ${n + 1}: ${why}`); };
    if (line[0] !== ':') fail('does not start with ":".');
    const body = line.slice(1);
    if (body.length < 10 || body.length % 2 || /[^0-9a-fA-F]/.test(body)) fail('is not a whole number of hex bytes.');
    const rec = Uint8Array.from(body.match(/../g), (h) => parseInt(h, 16));
    if (rec.length !== rec[0] + 5) fail(`says ${rec[0]} data bytes but holds ${rec.length - 5}.`);
    if (rec.reduce((a, b) => a + b, 0) & 0xff) fail('has a wrong checksum.');
    const data = rec.subarray(4, -1);
    const type = rec[3];
    if (type === 0) {
      const at = base + ((rec[1] << 8) | rec[2]);
      if (at + data.length > MAX_IMAGE) fail(`address ${addrStr(at)} is beyond any SPI flash. Convert the file to a .bin that starts at chip address 0.`);
      chunks.push({ at, data });
      end = Math.max(end, at + data.length);
    } else if (type === 1) eof = true;
    else if (type === 2 || type === 4) {
      if (data.length !== 2) fail('has a malformed address record.');
      base = ((data[0] << 8) | data[1]) * (type === 2 ? 16 : 65536);
    } else if (type !== 3 && type !== 5) fail(`has unknown record type ${type}.`);
  }
  if (!eof) throw new Error('Intel HEX: the end-of-file record is missing, so the file is cut short.');
  if (!end) throw new Error('Intel HEX: the file holds no data.');
  const out = new Uint8Array(end).fill(0xff);
  chunks.forEach((c) => out.set(c.data, c.at));
  return out;
}

/** Turn a chosen file into buffer bytes. Text formats are converted, never written raw. */
export function loadImage(name, bytes) {
  if (!bytes.length) throw new Error(`${name} is empty.`);
  if (/\.(hex|ihx|eep)$/i.test(name)) {
    const data = parseHexImage(new TextDecoder().decode(bytes));
    return { data, note: `Intel HEX converted to ${formatSize(data.length)} of binary.` };
  }
  if (bytes.length > MAX_IMAGE) throw new Error(`${name} is ${formatSize(bytes.length)}; the limit is ${formatSize(MAX_IMAGE)}.`);
  return { data: bytes, note: `${formatSize(bytes.length)} loaded as raw bytes.` };
}

export function checksums(data) {
  let sum = 0;
  let blank = 0;
  for (let i = 0; i < data.length; i++) {
    sum = (sum + data[i]) >>> 0;
    if (data[i] === 0xff) blank++;
  }
  return {
    crc32: hexStr(crc32(data), 8),
    sum16: hexStr(sum & 0xffff, 4),
    ...new MultiHasher().update(data).hex(),
    blankPercent: data.length ? Math.floor((blank / data.length) * 100) : 0
  };
}

export function checksumReport({ name, chip, data, sums }) {
  return [
    `Image: ${name}`,
    chip ? `Chip: ${chip.manufacturer} ${chip.model}` : null,
    `Size: ${data.length} bytes`,
    `CRC-32: ${sums.crc32}`,
    `SUM-16: ${sums.sum16}`,
    `MD5: ${sums.md5}`,
    `SHA-1: ${sums.sha1}`,
    `SHA-256: ${sums.sha256}`,
    ''
  ].filter((l) => l !== null).join('\n');
}

/** Decimal, 0x hex, or a K/M suffix. Blank gives `fallback`. */
export function parseNumber(text, label, fallback = null) {
  const t = String(text).trim();
  if (!t) return fallback;
  const m = /^(0x[0-9a-f]+|\d+)\s*([km])?$/i.exec(t);
  if (!m) throw new Error(`${label}: "${t}" is not a number. Use 4096, 0x1000 or 64K.`);
  return Number(m[1]) * ({ k: 1024, m: 1048576 }[m[2]?.toLowerCase()] || 1);
}

export function parseByte(text, label = 'Value') {
  const t = String(text).trim().replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,2}$/i.test(t)) throw new Error(`${label}: "${text}" is not one hex byte (00 to FF).`);
  return parseInt(t, 16);
}

export function parsePattern(query, mode) {
  if (mode === 'text') {
    if (!query) throw new Error('Type the text to find.');
    return new TextEncoder().encode(query);
  }
  const clean = query.replace(/\s+/g, '');
  const bad = clean.search(/[^0-9a-f]/i);
  if (bad >= 0) throw new Error(`Hex search: "${clean[bad]}" at position ${bad + 1} is not a hex digit.`);
  if (!clean || clean.length % 2) throw new Error('Hex search needs whole bytes, for example 55 AA.');
  return Uint8Array.from(clean.match(/../g), (h) => parseInt(h, 16));
}

/** First match at or after `from`, wrapping round to the start; -1 if none. */
export function findBytes(data, pattern, from = 0) {
  const n = data.length - pattern.length + 1;
  if (n <= 0) return -1;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    let j = 0;
    while (j < pattern.length && data[i + j] === pattern[j]) j++;
    if (j === pattern.length) return i;
  }
  return -1;
}

/** Split the buffer into `count` cells: 'blank' (all FF), 'data', or 'diff' against `ref`. */
export function chipMap(data, ref = null, count = 96) {
  const size = Math.max(1, Math.ceil(data.length / count));
  const cells = [];
  for (let start = 0; start < data.length; start += size) {
    const end = Math.min(data.length, start + size);
    let kind = 'blank';
    for (let i = start; i < end; i++) {
      if (ref && data[i] !== ref[i]) { kind = 'diff'; break; }
      if (data[i] !== 0xff) { kind = 'data'; if (!ref) break; }
    }
    cells.push({ start, end, kind });
  }
  return cells;
}
