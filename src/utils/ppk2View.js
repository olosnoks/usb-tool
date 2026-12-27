/** View maths and formatting for the Power Profiler tool (no React, no browser APIs). */
import { SAMPLE_RATE_HZ } from './ppk2';

export const WINDOWS_S = [0.01, 0.1, 1, 2, 5, 10, 30, 60];
export const MIN_SPAN = 100; // 1 ms
export const MAX_SPAN = 60 * SAMPLE_RATE_HZ;
/** Bottom of the logarithmic current axis, µA. */
export const LOG_FLOOR_UA = 0.1;

const DASH = '—';

export function fmtCurrent(uA) {
  if (uA == null || !Number.isFinite(uA)) return DASH;
  const a = Math.abs(uA);
  if (a >= 1e6) return `${(uA / 1e6).toFixed(3)} A`;
  if (a >= 1000) return `${(uA / 1000).toFixed(3)} mA`;
  return `${uA.toFixed(2)} µA`;
}

export function fmtCharge(uc) {
  if (uc == null || !Number.isFinite(uc)) return DASH;
  const a = Math.abs(uc);
  if (a >= 1e6) return `${(uc / 1e6).toFixed(3)} C`;
  if (a >= 1000) return `${(uc / 1000).toFixed(3)} mC`;
  return `${uc.toFixed(3)} µC`;
}

export function fmtEnergy(uj) {
  if (uj == null || !Number.isFinite(uj)) return DASH;
  const a = Math.abs(uj);
  if (a >= 1e6) return `${(uj / 1e6).toFixed(3)} J`;
  if (a >= 1000) return `${(uj / 1000).toFixed(3)} mJ`;
  return `${uj.toFixed(3)} µJ`;
}

export function fmtTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return DASH;
  const a = Math.abs(seconds);
  if (a === 0) return '0 s';
  if (a < 1) return `${Number((seconds * 1000).toFixed(2))} ms`;
  return `${Number(seconds.toFixed(3))} s`;
}

/** Hours as a readable battery life. */
export function fmtLife(hours) {
  if (hours == null || !Number.isFinite(hours)) return DASH;
  if (hours < 1) return `${(hours * 60).toFixed(1)} min`;
  if (hours < 48) return `${hours.toFixed(1)} h`;
  const days = hours / 24;
  if (days < 730) return `${days.toFixed(1)} days`;
  return `${(days / 365.25).toFixed(1)} years`;
}

/** Runtime in hours for a cell of `capacityMah`, of which `usablePct` can be drawn. */
export function batteryLifeHours(capacityMah, usablePct, avgUa) {
  const c = Number(capacityMah);
  const u = Number(usablePct);
  if (!(c > 0) || !(u > 0) || u > 100 || !(avgUa > 0)) return null;
  return (c * 1000 * (u / 100)) / avgUa;
}

/** The samples on screen. `view.end` null means "follow the newest sample". */
export function viewRange(view, oldest, total) {
  const held = total - oldest;
  const span = Math.min(view.span, held);
  const end = view.end == null ? total : Math.min(total, Math.max(oldest + span, view.end));
  return { from: end - span, to: end };
}

const clampSpan = (n) => Math.round(Math.min(MAX_SPAN, Math.max(MIN_SPAN, n)));

/** Zoom by `factor` (< 1 zooms in), keeping the sample at `anchor` (0..1) in place. */
export function zoomView(view, factor, anchor, oldest, total, live) {
  const { from, to } = viewRange(view, oldest, total);
  // Zoom from what is visible, so the first step on a short capture does something.
  const shown = to - from || view.span;
  const span = clampSpan(shown * factor);
  if (view.end == null && live) return { span, end: null };
  const at = from + anchor * shown;
  const end = Math.round(at + (1 - anchor) * Math.min(span, total - oldest));
  return { span, end: end >= total ? null : Math.max(oldest, end) };
}

/** Shift by a fraction of the window (negative is back in time). */
export function panView(view, fraction, oldest, total) {
  const { from, to } = viewRange(view, oldest, total);
  const end = Math.round(to + (to - from) * fraction);
  if (end >= total) return { span: view.span, end: null };
  return { span: view.span, end: Math.max(oldest + (to - from), end) };
}

/** Current axis: maps µA to 0 (top) .. 1 (bottom), with labelled grid lines. */
export function currentAxis(maxUa, log) {
  const top = Math.max(maxUa || 0, 1);
  if (log) {
    const lo = Math.log10(LOG_FLOOR_UA);
    const hi = Math.ceil(Math.log10(top * 1.05));
    const yOf = (v) => 1 - (Math.log10(Math.max(v, LOG_FLOOR_UA)) - lo) / (hi - lo);
    const ticks = [];
    for (let d = lo; d <= hi; d++) ticks.push(10 ** d);
    return { yOf: (v) => Math.min(1, Math.max(0, yOf(v))), ticks };
  }
  // Round grid steps: 1, 2, 2.5 or 5 times a power of ten.
  const raw = (top * 1.05) / 4;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = unit * [1, 2, 2.5, 5, 10].find((m) => m * unit >= raw);
  const count = Math.ceil((top * 1.05) / step);
  const yMax = step * count;
  return {
    yOf: (v) => 1 - Math.min(1, Math.max(0, v / yMax)),
    ticks: Array.from({ length: count + 1 }, (_, i) => step * i),
  };
}

const n1 = (v) => Math.round(v * 10) / 10;

/** SVG path data for the min/max band and the average line, in a w by h box. */
export function tracePaths(env, axis, w, h) {
  const n = env.valid.length;
  if (!n) return { band: '', avg: '' };
  const step = w / n;
  const top = [];
  const bottom = [];
  const avg = [];
  for (let b = 0; b < n; b++) {
    if (!env.valid[b]) continue;
    const x0 = n1(b * step);
    const x1 = n1((b + 1) * step);
    const yMax = n1(axis.yOf(env.max[b]) * h);
    // At least one unit thick, so a flat signal is still drawn.
    const yMin = n1(Math.max(axis.yOf(env.min[b]) * h, yMax + 1));
    top.push(`${x0},${yMax}`, `${x1},${yMax}`);
    bottom.push(`${x1},${yMin}`, `${x0},${yMin}`);
    avg.push(`${n1((b + 0.5) * step)},${n1(axis.yOf(env.avg[b]) * h)}`);
  }
  if (!avg.length) return { band: '', avg: '' };
  return { band: `M${top.join('L')}L${bottom.reverse().join('L')}Z`, avg: `M${avg.join('L')}` };
}

/** One digital lane: `line` for steady high/low, `busy` for columns where it toggled. */
export function lanePaths(env, lane, w, h) {
  const n = env.valid.length;
  const step = n ? w / n : 0;
  const bit = 1 << lane;
  let line = '';
  let busy = '';
  let prev = null;
  for (let b = 0; b < n; b++) {
    if (!env.valid[b]) { prev = null; continue; }
    const x0 = n1(b * step);
    const x1 = n1((b + 1) * step);
    let level = null;
    if (env.andBits[b] & bit) level = 2;
    else if (env.orBits[b] & bit) busy += `M${x0},2H${x1}V${h - 2}H${x0}Z`;
    else level = h - 2;
    if (level == null) { prev = null; continue; }
    if (prev == null) line += `M${x0},${level}`;
    else if (prev !== level) line += `V${level}`;
    line += `H${x1}`;
    prev = level;
  }
  return { line, busy };
}

const volts = (mv) => `${(mv / 1000).toFixed(3)} V`;

export function outputOnMessage(mode, mv) {
  return mode === 'source'
    ? `Turn the PPK2 output ON at ${volts(mv)}?\n\nThis powers the connected board from the PPK2. Check that the board accepts ${volts(mv)}.`
    : `Turn the PPK2 output ON and pass your external supply (entered as ${volts(mv)}) to the board?\n\nThe PPK2 does not set this voltage. Check the supply itself before continuing.`;
}

export function raiseVoltageMessage(fromMv, toMv, outputOn) {
  return `Raise the PPK2 supply from ${volts(fromMv)} to ${volts(toMv)}?\n\n${outputOn
    ? 'The output is ON: the connected board receives the new voltage immediately.'
    : 'The output is OFF now. The new voltage reaches the board when you enable it.'}`;
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function profilerLamp({ sample, lost, connected, connecting, measuring, paused, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'DEVICE LOST' };
  if (connecting) return { state: 'busy', label: 'CONNECTING' };
  if (!connected) return error ? { state: 'error', label: 'DISCONNECTED' } : { state: 'offline', label: 'DISCONNECTED' };
  if (error) return { state: 'error', label: 'CHECK MESSAGE' };
  if (measuring) return { state: 'busy', label: paused ? 'MEASURING (VIEW HELD)' : 'MEASURING' };
  return { state: 'ready', label: 'CONNECTED' };
}
