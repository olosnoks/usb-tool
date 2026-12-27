/**
 * Pure helpers behind the Firmware Converter's memory map, hex view, search and compare.
 * They work on the image model of firmwareConvert.js and never expand address gaps.
 */
import { FirmwareError } from './firmwareConvert.js';

export const ROW_BYTES = 16;

/** Index of the last segment that starts at or below `address`, or -1. */
function segmentBefore(segments, address) {
  let lo = 0;
  let hi = segments.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].address <= address) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

export function byteAt(image, address) {
  const i = segmentBefore(image.segments, address);
  if (i < 0) return null;
  const s = image.segments[i];
  return address - s.address < s.data.length ? s.data[address - s.address] : null;
}

/**
 * The 16-byte rows that hold data. `total` rows; `rows(first, count)` returns
 * [{ address, cells: (number|null)[16], skipped }] where `skipped` marks a jump over empty rows.
 */
export function hexRowModel(image) {
  const runs = [];
  for (const s of image.segments) {
    const a = Math.floor(s.address / ROW_BYTES);
    const b = Math.floor((s.address + s.data.length - 1) / ROW_BYTES);
    const last = runs[runs.length - 1];
    if (last && a <= last.b + 1) last.b = Math.max(last.b, b);
    else runs.push({ a, b });
  }
  let total = 0;
  for (const r of runs) { r.index = total; total += r.b - r.a + 1; }

  const rows = (first, count) => {
    const out = [];
    for (let i = Math.max(0, first); i < Math.min(total, first + count); i++) {
      let k = runs.length - 1;
      while (runs[k].index > i) k--;
      const address = (runs[k].a + (i - runs[k].index)) * ROW_BYTES;
      const cells = Array.from({ length: ROW_BYTES }, (_, c) => byteAt(image, address + c));
      out.push({ address, cells, skipped: k > 0 && i === runs[k].index });
    }
    return out;
  };

  /** Row holding `address`, or the first row after it; the last row when past the end. */
  const rowOf = (address) => {
    const n = Math.floor(address / ROW_BYTES);
    for (const r of runs) if (n <= r.b) return r.index + Math.max(0, n - r.a);
    return Math.max(0, total - 1);
  };
  return { total, rows, rowOf };
}

/** "DE AD BE EF" / "0xdeadbeef" in hex mode, or the literal characters in text mode. */
export function parsePattern(text, mode = 'hex') {
  if (mode === 'text') {
    if (!text) throw new FirmwareError('Type some text to find');
    return new TextEncoder().encode(text);
  }
  const s = String(text).replace(/0x/gi, '').replace(/[\s,:-]/g, '');
  if (!s) throw new FirmwareError('Type hex bytes to find, such as DE AD BE EF');
  if (!/^[0-9a-f]+$/i.test(s) || s.length % 2) throw new FirmwareError('Hex search needs whole bytes (pairs of 0-9, A-F)');
  return Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));
}

/**
 * First match at or after `from`, wrapping to the start. Matches lie inside one segment.
 * @returns {{address:number, wrapped:boolean}|null}
 */
export function findBytes(image, pattern, from = 0) {
  const scan = (min, max) => {
    for (const s of image.segments) {
      const end = s.data.length - pattern.length;
      for (let i = Math.max(0, min - s.address); i <= end; i++) {
        if (s.address + i >= max) return null;
        let k = 0;
        while (k < pattern.length && s.data[i + k] === pattern[k]) k++;
        if (k === pattern.length) return s.address + i;
      }
    }
    return null;
  };
  if (!pattern.length) return null;
  const hit = scan(from, Infinity);
  if (hit !== null) return { address: hit, wrapped: false };
  const again = scan(0, from);
  return again === null ? null : { address: again, wrapped: true };
}

/**
 * Differences between two images as address runs.
 * kind: 'changed' (both have the byte, values differ), 'onlyA', 'onlyB'.
 * Counts are complete; `ranges` stops at `limit`.
 */
export function compareImages(a, b, limit = 500) {
  const edges = new Set();
  for (const img of [a, b]) for (const s of img.segments) { edges.add(s.address); edges.add(s.address + s.data.length); }
  const points = [...edges].sort((x, y) => x - y);
  const counts = { changed: 0, onlyA: 0, onlyB: 0, same: 0 };
  const ranges = [];
  let cur = null;
  let runs = 0;
  const add = (kind, start, length) => {
    counts[kind] += length;
    if (cur && cur.kind === kind && cur.start + cur.length === start) { cur.length += length; return; }
    cur = { kind, start, length };
    runs++;
    if (ranges.length < limit) ranges.push(cur);
  };
  for (let p = 0; p < points.length - 1; p++) {
    const lo = points[p];
    const len = points[p + 1] - lo;
    const sa = a.segments[segmentBefore(a.segments, lo)];
    const sb = b.segments[segmentBefore(b.segments, lo)];
    const inA = sa && lo < sa.address + sa.data.length;
    const inB = sb && lo < sb.address + sb.data.length;
    if (inA && inB) {
      for (let i = 0; i < len; i++) {
        if (sa.data[lo - sa.address + i] !== sb.data[lo - sb.address + i]) add('changed', lo + i, 1);
        else counts.same++;
      }
    } else if (inA) add('onlyA', lo, len);
    else if (inB) add('onlyB', lo, len);
  }
  return { ranges, runs, ...counts, identical: runs === 0 };
}
