/**
 * logicAnalyzerView.js — pure helpers behind the Logic Analyzer's screen: the
 * per-channel trigger settings, a software trigger for boards without one,
 * pulse measurement under the mouse and the waveform path builder.
 *
 * `triggers` is { [channel]: 'rising' | 'falling' | 'high' | 'low' }. At most
 * one channel holds an edge (SUMP can only program one).
 */

export const TRIGGER_KINDS = ['none', 'rising', 'falling', 'high', 'low'];
const isEdge = (kind) => kind === 'rising' || kind === 'falling';

/** Set one channel's trigger; a new edge replaces any other edge. */
export function setChannelTrigger(triggers, channel, kind) {
  const next = {};
  for (const [ch, k] of Object.entries(triggers)) {
    if (Number(ch) === channel || (isEdge(kind) && isEdge(k))) continue;
    next[ch] = k;
  }
  if (kind !== 'none') next[channel] = kind;
  return next;
}

export const nextTriggerKind = (kind = 'none') => TRIGGER_KINDS[(TRIGGER_KINDS.indexOf(kind) + 1) % TRIGGER_KINDS.length];

export function describeTriggers(triggers, names = []) {
  const parts = Object.entries(triggers).map(([ch, k]) => `${names[ch] || `D${ch}`} ${k}`);
  return parts.length ? parts.join(' + ') : 'none (start at once)';
}

/** The arguments SumpAnalyzer.capture takes: level mask/value plus one edge. */
export function sumpTriggerFrom(triggers, channelCount = 32) {
  let triggerMask = 0;
  let triggerValue = 0;
  let edge = null;
  for (const [ch, kind] of Object.entries(triggers)) {
    const c = Number(ch);
    if (c >= channelCount) continue;
    if (isEdge(kind)) edge = { channel: c, kind };
    else {
      triggerMask = (triggerMask | (1 << c)) >>> 0;
      if (kind === 'high') triggerValue = (triggerValue | (1 << c)) >>> 0;
    }
  }
  return { triggerMask, triggerValue, edge };
}

/** First sample at or after `from` that meets every condition, or -1. */
export function findSoftwareTrigger(samples, triggers, from = 0) {
  const entries = Object.entries(triggers).map(([ch, kind]) => [Number(ch), kind]);
  if (!entries.length) return -1;
  const hasEdge = entries.some(([, k]) => isEdge(k));
  const start = Math.max(hasEdge ? 1 : 0, from);
  for (let i = start; i < samples.length; i++) {
    const ok = entries.every(([ch, kind]) => {
      const now = (samples[i] >>> ch) & 1;
      if (kind === 'high') return now === 1;
      if (kind === 'low') return now === 0;
      const before = (samples[i - 1] >>> ch) & 1;
      return kind === 'rising' ? !before && now === 1 : before === 1 && !now;
    });
    if (ok) return i;
  }
  return -1;
}

/**
 * Cut a `length`-sample window out of a longer capture so that `preTrigger`
 * (0 to 0.9) of it lies before the trigger. When nothing matches, the first
 * `length` samples come back with triggerIndex null.
 */
export function applySoftwareTrigger(samples, triggers, { length = samples.length, preTrigger = 0 } = {}) {
  const pre = Math.floor(length * Math.min(0.9, Math.max(0, preTrigger)));
  let hit = findSoftwareTrigger(samples, triggers, pre);
  if (hit < 0) hit = findSoftwareTrigger(samples, triggers, 0);
  if (hit < 0) return { samples: samples.slice(0, length), triggerIndex: null };
  const start = Math.max(0, hit - pre);
  return { samples: samples.slice(start, start + length), triggerIndex: hit - start };
}

/**
 * The pulse on `channel` that covers sample `index`: its level and width, and
 * with the pulse after it the period, frequency and duty cycle. A pulse cut off
 * by the start or end of the capture has no width.
 */
export function pulseAt(samples, channel, index) {
  if (index < 0 || index >= samples.length) return null;
  const bit = (i) => (samples[i] >>> channel) & 1;
  const level = bit(index);
  let start = index;
  while (start > 0 && bit(start - 1) === level) start--;
  let end = index + 1;
  while (end < samples.length && bit(end) === level) end++;
  const whole = start > 0 && end < samples.length;
  const out = { level, start, end, width: whole ? end - start : null, period: null, duty: null };
  if (whole) {
    let next = end + 1;
    while (next < samples.length && bit(next) !== level) next++;
    if (next < samples.length) {
      out.period = next - start;
      out.duty = ((level ? end - start : next - end) / out.period) * 100;
    }
  }
  return out;
}

/** SVG path of one channel: a vertical bar wherever a pixel holds both levels. */
export function wavePath(samples, channel, offset, visible, width, high, low) {
  const perPixel = visible / width;
  let d = '';
  let last = null;
  let x = 0;
  for (; x < width; x++) {
    const from = Math.floor(offset + x * perPixel);
    if (from >= samples.length) break;
    const to = Math.min(samples.length, Math.max(from + 1, Math.floor(offset + (x + 1) * perPixel)));
    let any1 = false;
    let any0 = false;
    for (let i = from; i < to && !(any1 && any0); i++) {
      if ((samples[i] >>> channel) & 1) any1 = true; else any0 = true;
    }
    const first = (samples[from] >>> channel) & 1;
    const end = (samples[to - 1] >>> channel) & 1;
    if (last === null) d = `M0 ${first ? high : low}`;
    const lastY = last === null ? (first ? high : low) : (last ? high : low);
    const endY = end ? high : low;
    if (any1 && any0) d += `L${x} ${lastY}V${high}V${low}V${endY}`;
    else {
      const y = any1 ? high : low;
      if (y !== lastY) d += `L${x} ${lastY}V${y}`;
    }
    last = end;
  }
  if (last !== null) d += `L${x} ${last ? high : low}`;
  return d;
}

/** Round-number tick positions (in seconds) across [start, end]. */
export function rulerTicks(start, end, count = 8) {
  const raw = (end - start) / count;
  if (!(raw > 0)) return [];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let k = Math.ceil(start / step); k * step <= end; k++) out.push(k * step);
  return out;
}

/** The status lamp. SAMPLE is never shown as a connection. */
export function logicLamp({ capturing, unplugged, sample, source, needsFirmware, error, file }) {
  if (capturing) return { state: 'busy', label: 'CAPTURING' };
  if (unplugged) return { state: 'offline', label: 'UNPLUGGED' };
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (source) return { state: 'ready', label: source === 'sump' ? 'SUMP READY' : 'FX2 READY' };
  if (needsFirmware) return { state: 'busy', label: 'NEEDS FIRMWARE' };
  if (error) return { state: 'error', label: 'ERROR' };
  if (file) return { state: 'idle', label: 'FILE' };
  return { state: 'offline', label: 'NO DEVICE' };
}

/** Whether a USB or serial `disconnect` event target is the analyzer in use. */
export const isAnalyzerGone = (target, { fx2, sump }) =>
  !!target && ((!!fx2 && fx2.device === target) || (!!sump && sump.link.port === target));
