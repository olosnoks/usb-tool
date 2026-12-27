/**
 * canBusAnalysis.js: what the CAN-SCAN views compute from frames. Pure functions:
 * by-ID accumulation, bus load, SLCAN status flags, signal history, J1939
 * multi-packet reassembly (receive only) and strict hex input.
 *
 * Frames are { id, isExtended, dlc, data: Uint8Array, t (ms) }.
 */
import { decodeFrame, decodeJ1939Id } from './canTools';

export const hexId = (f) => (f.id ?? 0).toString(16).toUpperCase().padStart(f.isExtended ? 8 : 3, '0');
export const hexByte = (b) => (b ?? 0).toString(16).toUpperCase().padStart(2, '0');
export const hexBytes = (b) => Array.from(b || []).map(hexByte).join(' ');
export const frameKey = (f) => (f.isExtended ? 'x' : '') + f.id;

/**
 * "11 22 33", "11,22" or "112233" to bytes. Anything else throws and names the
 * position, so a typo is never silently dropped from a frame.
 */
export function parseHexBytes(text) {
  const out = [];
  const tokens = String(text || '').split(/[\s,]+/).filter(Boolean);
  tokens.forEach((token, i) => {
    const t = token.replace(/^0x/i, '');
    if (!/^[0-9a-f]+$/i.test(t) || (t.length > 2 && t.length % 2)) {
      throw new Error(`Byte ${out.length + 1} ("${token}", word ${i + 1}) is not a hex byte.`);
    }
    for (let j = 0; j < t.length; j += 2) out.push(parseInt(t.slice(j, j + 2), 16));
  });
  return out;
}

export function parseCanId(text) {
  const t = String(text ?? '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,8}$/i.test(t) || parseInt(t, 16) > 0x1fffffff) throw new Error(`"${text}" is not a hex CAN ID.`);
  return parseInt(t, 16);
}

/** One transmit-list row to a frame. Throws with a message for bad input. */
export function txFrame(row, { fdRate = '' } = {}) {
  const id = parseCanId(row.id);
  const isExtended = !!row.ext || id > 0x7ff;
  const rtr = !!row.rtr;
  const fd = !!row.fd && !rtr;
  const data = Uint8Array.from(rtr ? [] : parseHexBytes(row.data));
  if (fd && !fdRate) throw new Error('Pick a CAN FD data rate on the adapter strip before the channel is opened to send FD frames.');
  const frame = { id, isExtended, data, rtr, fd, brs: fd && !!row.brs };
  if (rtr) frame.dlc = Math.max(0, Math.min(8, Number(row.rtrDlc) || 0));
  return frame;
}

/**
 * Fold frames into the by-ID table. Returns a new map:
 * key -> { ...last frame, t, count, deltaMs, periodMs, hot: [time each byte last changed], lastChange }.
 */
export function accumulateById(prev, frames) {
  const next = { ...prev };
  for (const f of frames) {
    const key = frameKey(f);
    const old = next[key];
    const hot = old ? old.hot.slice(0, f.data.length) : [];
    let changed = !old;
    if (old) {
      for (let i = 0; i < f.data.length; i++) {
        if (old.data[i] !== f.data[i]) { hot[i] = f.t; changed = true; }
      }
    }
    const deltaMs = old ? Math.max(0, f.t - old.t) : 0;
    let periodMs = 0;
    if (old) periodMs = old.periodMs ? old.periodMs * 0.8 + deltaMs * 0.2 : deltaMs;
    next[key] = {
      id: f.id, isExtended: f.isExtended, dlc: f.dlc, data: f.data, rtr: !!f.rtr, fd: !!f.fd, brs: !!f.brs,
      hwMs: f.hwMs ?? null, t: f.t, count: (old?.count || 0) + 1, deltaMs, periodMs, hot,
      lastChange: changed ? f.t : old.lastChange
    };
  }
  return next;
}

/**
 * Time one frame occupies the wire, in seconds. Counts the fixed fields and the
 * data, not stuff bits, so real load is somewhat higher than this estimate.
 */
export function frameSeconds(f, bitrate, fdBitrate) {
  const bytes = f.rtr ? 0 : f.data.length;
  if (!f.fd) return ((f.isExtended ? 67 : 47) + 8 * bytes) / bitrate;
  const arbitration = f.isExtended ? 48 : 29;
  const payload = 8 * bytes + 30;
  return arbitration / bitrate + payload / (f.brs && fdBitrate ? fdBitrate : bitrate);
}

/** Frames per second and estimated bus load (0..100 %) over the last window. */
export function busStats(frames, { bitrate, fdBitrate, windowMs = 1000, now } = {}) {
  const end = now ?? frames[frames.length - 1]?.t ?? 0;
  let count = 0;
  let seconds = 0;
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (f.t > end) continue;
    if (f.t <= end - windowMs) break;
    count++;
    if (bitrate) seconds += frameSeconds(f, bitrate, fdBitrate);
  }
  return { fps: Math.round((count * 1000) / windowMs), load: Math.min(100, (seconds / (windowMs / 1000)) * 100) };
}

/** Lawicel "F" status byte (CAN232 manual). Bit 4 is unused. */
export const SLCAN_STATUS_BITS = [
  [0, 'RX FIFO full'], [1, 'TX FIFO full'], [2, 'Error warning'], [3, 'Data overrun'],
  [5, 'Error passive'], [6, 'Arbitration lost'], [7, 'Bus error']
];

/** "F84" -> 0x84; null for any other line. */
export function parseSlcanStatus(line) {
  const m = /^F([0-9A-Fa-f]{2})$/.exec(String(line || '').trim());
  return m ? parseInt(m[1], 16) : null;
}

/**
 * History of every DBC signal seen in the frames: one entry per signal with the
 * last value, min, max and up to `points` samples for plotting.
 */
export function signalSeries(frames, dbc, { points = 160 } = {}) {
  if (!dbc) return [];
  const out = new Map();
  for (const f of frames) {
    if (f.rtr) continue;
    const dec = decodeFrame(dbc, f);
    if (!dec) continue;
    for (const s of dec.signals) {
      const key = `${frameKey(f)}.${s.name}`;
      let e = out.get(key);
      if (!e) {
        e = { key, message: dec.name, id: f.id, isExtended: f.isExtended, name: s.name, unit: s.unit, min: s.value, max: s.value, series: [] };
        out.set(key, e);
      }
      e.value = s.value;
      e.text = s.text;
      e.min = Math.min(e.min, s.value);
      e.max = Math.max(e.max, s.value);
      e.series.push(s.value);
    }
  }
  for (const e of out.values()) {
    if (e.series.length > points) {
      const step = (e.series.length - 1) / (points - 1);
      e.series = Array.from({ length: points }, (_, i) => e.series[Math.round(i * step)]);
    }
  }
  return [...out.values()].sort((a, b) => a.id - b.id);
}

/**
 * J1939-21 transport protocol, listening only: follows TP.CM (BAM or RTS) and
 * TP.DT and returns the whole message once every packet has arrived. It never
 * sends CTS or acknowledgements, so RTS/CTS transfers are only seen when the two
 * nodes on the bus complete them themselves.
 */
export function createJ1939Reassembler() {
  const open = new Map(); // "sa>da" -> session
  return {
    push(f) {
      if (!f.isExtended || f.rtr || f.data.length < 8) return null;
      const { pgn, sa, da } = decodeJ1939Id(f.id);
      const d = f.data;
      const key = `${sa}>${da}`;
      if (pgn === 60416) {
        if (d[0] === 32 || d[0] === 16) {
          const size = d[1] | (d[2] << 8);
          open.set(key, { pgn: d[5] | (d[6] << 8) | (d[7] << 16), size, packets: d[3], bam: d[0] === 32, got: new Map() });
        } else if (d[0] === 255) open.delete(key);
        return null;
      }
      if (pgn !== 60160) return null;
      const s = open.get(key);
      if (!s || d[0] < 1 || d[0] > s.packets) return null;
      s.got.set(d[0], d.slice(1, 8));
      if (s.got.size < s.packets) return null;
      open.delete(key);
      const all = [];
      for (let i = 1; i <= s.packets; i++) all.push(...s.got.get(i));
      if (all.length < s.size) return null;
      return { pgn: s.pgn, sa, da, bam: s.bam, packets: s.packets, t: f.t, data: Uint8Array.from(all.slice(0, s.size)) };
    }
  };
}

/** The latest complete multi-packet message per (PGN, source) in a capture. */
export function reassembleJ1939(frames) {
  const r = createJ1939Reassembler();
  const out = new Map();
  for (const f of frames) {
    const m = r.push(f);
    if (!m) continue;
    const key = `${m.pgn}/${m.sa}`;
    out.set(key, { ...m, key, count: (out.get(key)?.count || 0) + 1 });
  }
  return [...out.values()].sort((a, b) => a.pgn - b.pgn || a.sa - b.sa);
}
