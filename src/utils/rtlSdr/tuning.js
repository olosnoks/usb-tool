/**
 * tuning.js — pure helpers behind the RTL-SDR Receiver UI: where the hardware
 * centre and the software channel marker go, the digit readout, the signal
 * estimate and the bookmark list. No DOM, no hardware.
 */

export const MIN_HZ = 24e6;
export const MAX_HZ = 1766e6;
/** The marker stays on the current centre while it is within this share of the span. */
export const USABLE_HALF_SPAN = 0.4;
export const FREQ_DIGITS = 10;

export const clampHz = (hz) => Math.min(MAX_HZ, Math.max(MIN_HZ, Math.round(hz)));

/** Typed MHz text -> Hz, or null when it is not a number in the tuner's range. */
export function parseMHz(text) {
  const s = String(text ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const hz = Math.round(Number(s) * 1e6);
  return hz >= MIN_HZ && hz <= MAX_HZ ? hz : null;
}

/** Keep the hardware centre if the target is well inside the span; else retune to it. */
export function planTune(targetHz, centerHz, sampleRate) {
  const hz = clampHz(targetHz);
  const offset = hz - centerHz;
  if (Math.abs(offset) <= sampleRate * USABLE_HALF_SPAN) return { centerHz, offsetHz: offset };
  return { centerHz: hz, offsetHz: 0 };
}

/** Position across the display (0..1) -> frequency, rounded to 1 kHz. */
export function fracToHz(frac, centerHz, sampleRate) {
  const f = Math.min(1, Math.max(0, frac));
  return clampHz(Math.round((centerHz - sampleRate / 2 + f * sampleRate) / 1000) * 1000);
}

/** The readout digits, most significant first, each with its step in Hz. */
export function freqDigits(hz) {
  const s = String(Math.round(hz)).padStart(FREQ_DIGITS, '0');
  const first = s.search(/[1-9]/);
  return s.split('').map((d, i) => ({ digit: d, step: 10 ** (FREQ_DIGITS - 1 - i), leading: first < 0 || i < first }));
}

/** Strongest spectrum bin inside the channel filter, in dBFS (null without data). */
export function passbandPeakDb(spec, sampleRate, offsetHz, bandwidthHz) {
  if (!spec || !spec.length) return null;
  const n = spec.length;
  const bin = (hz) => Math.floor(((hz + sampleRate / 2) / sampleRate) * n);
  const lo = Math.max(0, Math.min(n - 1, bin(offsetHz - bandwidthHz / 2)));
  const hi = Math.max(lo, Math.min(n - 1, bin(offsetHz + bandwidthHz / 2)));
  let peak = -Infinity;
  for (let i = lo; i <= hi; i++) if (spec[i] > peak) peak = spec[i];
  return peak;
}

// ---- bookmarks ----

export const BOOKMARK_KEY = 'rtl-sdr.bookmarks';
const BOOKMARK_MODES = ['WFM', 'NFM', 'AM'];

/** Generic broadcast-band examples only. */
export const DEFAULT_BOOKMARKS = Object.freeze([
  { name: 'FM band, low', hz: 88100000, mode: 'WFM' },
  { name: 'FM band, mid', hz: 98000000, mode: 'WFM' },
  { name: 'FM band, high', hz: 107900000, mode: 'WFM' },
]);

const validBookmark = (b) => b && typeof b.name === 'string' && b.name && Number.isFinite(b.hz)
  && b.hz >= MIN_HZ && b.hz <= MAX_HZ && BOOKMARK_MODES.includes(b.mode);

/** Stored list, or the examples when nothing usable is stored. An emptied list stays empty. */
export function loadBookmarks(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(BOOKMARK_KEY);
    if (raw == null) return [...DEFAULT_BOOKMARKS];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(validBookmark) : [...DEFAULT_BOOKMARKS];
  } catch {
    return [...DEFAULT_BOOKMARKS];
  }
}

export function storeBookmarks(list, storage = globalThis.localStorage) {
  try { storage?.setItem(BOOKMARK_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

/** Add or rename: one bookmark per frequency and mode, sorted by frequency. */
export function addBookmark(list, { name, hz, mode }) {
  const entry = { name: String(name || '').trim().slice(0, 40) || `${(hz / 1e6).toFixed(3)} MHz`, hz: Math.round(hz), mode };
  if (!validBookmark(entry)) return list;
  return [...list.filter((b) => !(b.hz === entry.hz && b.mode === entry.mode)), entry].sort((a, b) => a.hz - b.hz);
}
