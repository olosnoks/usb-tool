// Cuts a byte stream into frames (Packet Lab framer and "follow serial stream").
import { cobsDecode, slipDecode } from './packetDissect.js';

export const FRAME_MODES = [
  ['startEnd', 'Start / End Byte'],
  ['fixedLen', 'Fixed Length'],
  ['slip', 'SLIP (0xC0)'],
  ['cobs', 'COBS (0x00)'],
  ['line', 'Lines (LF)'],
];

export const MAX_FRAME_BYTES = 4096;

const byteValue = (v, fallback) => {
  const n = parseInt(String(v).replace(/^0x/i, ''), 16);
  return n >= 0 && n <= 255 ? n : fallback;
};

/**
 * Cut as many whole frames as `buffer` holds.
 * Returns { frames: Uint8Array[], rest: number[] } with `rest` to be prefixed to the next chunk.
 */
export function cutFrames(buffer, mode, { start = 'AA', end = '55', length = 16, maxBytes = MAX_FRAME_BYTES } = {}) {
  const frames = [];
  const take = (from, to) => frames.push(Uint8Array.from(buffer.slice(from, to)));
  let done = 0; // bytes of the buffer that are used up
  if (mode === 'fixedLen') {
    const len = Math.min(maxBytes, Math.max(1, Math.floor(Number(length)) || 16));
    for (; done + len <= buffer.length; done += len) take(done, done + len);
  } else if (mode === 'startEnd') {
    const s = byteValue(start, 0xaa);
    const e = byteValue(end, 0x55);
    let open = -1;
    for (let i = 0; i < buffer.length; i++) {
      if (open < 0) {
        if (buffer[i] === s) open = i;
        else done = i + 1; // noise between frames
      } else if (buffer[i] === e) {
        take(open, i + 1);
        done = i + 1;
        open = -1;
      }
    }
  } else {
    const mark = mode === 'slip' ? 0xc0 : mode === 'cobs' ? 0x00 : 0x0a;
    for (let i = 0; i < buffer.length; i++) {
      if (buffer[i] !== mark) continue;
      if (mode === 'slip') {
        if (i > done && !(i === done + 1 && buffer[done] === mark)) take(done, i + 1);
        else { done = i; continue; } // back-to-back END bytes: keep the last as the next opener
      } else if (i > done || mode === 'line') take(done, i + 1);
      done = i + 1;
    }
  }
  let rest = buffer.slice(done);
  // A delimiter that never arrives must not grow the buffer without bound.
  while (rest.length >= maxBytes) {
    frames.push(Uint8Array.from(rest.slice(0, maxBytes)));
    rest = rest.slice(maxBytes);
  }
  return { frames, rest };
}

/** The un-stuffed payload of a SLIP or COBS frame; null for other modes or bad input. */
export function unstuff(bytes, mode) {
  try {
    if (mode === 'slip') return slipDecode(bytes).data;
    if (mode === 'cobs') return cobsDecode(bytes).data;
  } catch { return null; }
  return null;
}
