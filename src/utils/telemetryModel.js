/**
 * Pure helpers for the Telemetry dashboard: turn parsed lines into channel state.
 * Channels start empty; nothing is invented before data arrives.
 */
import { parseTelemetryLine } from './rxLines.js';

export const HISTORY_OPTIONS = [20, 100, 500];

export function cleanChannelKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9_]/g, '');
}

/** Map a parseTelemetryLine result to [key, value] pairs (`ch_1..` for unnamed columns). */
export function samplePairs(parsed) {
  if (!parsed) return [];
  const pairs = [];
  parsed.values.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const raw = parsed.labels ? parsed.labels[i] : `ch_${i + 1}`;
    const key = cleanChannelKey(raw);
    if (key) pairs.push([key, v]);
  });
  return pairs;
}

/**
 * Apply a batch of samples (each an array of [key, value]) to the channel map.
 * Returns a new map; `history` is capped at `historyLen`.
 */
export function applySamples(channels, samples, historyLen = 20) {
  const next = { ...channels };
  for (const pairs of samples) {
    for (const [key, num] of pairs) {
      const cur = next[key];
      if (!cur) {
        next[key] = { value: num, min: num, max: num, history: [num] };
      } else {
        const history = cur.history.length >= historyLen
          ? [...cur.history.slice(cur.history.length - historyLen + 1), num]
          : [...cur.history, num];
        next[key] = { value: num, min: Math.min(cur.min, num), max: Math.max(cur.max, num), history };
      }
    }
  }
  return next;
}

export function trimHistory(channels, historyLen) {
  const next = {};
  for (const [k, c] of Object.entries(channels)) next[k] = { ...c, history: c.history.slice(-historyLen) };
  return next;
}

export function resetChannelStats(channels) {
  const next = {};
  for (const [k, c] of Object.entries(channels)) next[k] = { ...c, min: c.value, max: c.value, history: [c.value] };
  return next;
}

/**
 * CSV of the sample log: `samples` = [{ t, n, pairs: [[key, value]...] }].
 * Live samples carry a time `t`. Lines read from a file or the sample stream have no
 * time of their own, so they are numbered (`n`) instead of being given a made-up one.
 */
export function buildTelemetryCsv(samples, config = {}) {
  const keys = [];
  for (const s of samples) for (const [k] of s.pairs) if (!keys.includes(k)) keys.push(k);
  const timed = samples.every((s) => Number.isFinite(s.t));
  const head = [timed ? 'timestamp' : 'line', ...keys.map((k) => {
    const c = config[k] || {};
    const name = c.label || k;
    return c.unit ? `${name} (${c.unit})` : name;
  })];
  const rows = samples.map((s) => {
    const m = new Map(s.pairs);
    const when = timed ? new Date(s.t).toISOString() : s.n;
    return [when, ...keys.map((k) => (m.has(k) ? m.get(k) : ''))].join(',');
  });
  return [head.map((h) => (/[",\n]/.test(h) ? `"${h.replace(/"/g, '""')}"` : h)).join(','), ...rows].join('\n');
}

// --- Gauges, thresholds and the alarm log ------------------------------------------------

export const GAUGE_TYPES = [['dial', 'Dial'], ['bar', 'Bar'], ['number', 'Digits'], ['off', 'Hidden']];
export const LAYOUTS = [['cluster', 'Cluster'], ['dial', 'Dials'], ['bar', 'Bars'], ['number', 'Digits']];
export const LIMIT_FIELDS = ['min', 'max', 'alarmLow', 'warnLow', 'warnHigh', 'alarmHigh'];
export const SAMPLE_LOG_LIMIT = 5000;
const EVENT_LIMIT = 200;
const RAW_LIMIT = 200;

/** 'alarm' | 'warn' | 'ok' for a value against the channel's thresholds (inclusive). */
export function levelOf(value, cfg = {}) {
  if (!Number.isFinite(value)) return 'ok';
  const over = (hi, lo) => (Number.isFinite(cfg[hi]) && value >= cfg[hi]) || (Number.isFinite(cfg[lo]) && value <= cfg[lo]);
  if (over('alarmHigh', 'alarmLow')) return 'alarm';
  return over('warnHigh', 'warnLow') ? 'warn' : 'ok';
}

const niceStep = (raw) => {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const tidy = (n) => Number(n.toPrecision(12));

/**
 * Gauge range: the configured min / max where set, else a rounded range around the
 * values seen. null when there is neither, so the gauge prints no numbers.
 */
export function scaleOf(channel, cfg = {}) {
  const hasMin = Number.isFinite(cfg.min);
  const hasMax = Number.isFinite(cfg.max);
  if (!channel && !(hasMin && hasMax)) return null;
  let lo = hasMin ? cfg.min : Math.min(0, channel ? channel.min : 0);
  let hi = hasMax ? cfg.max : (channel ? channel.max : lo + 100);
  if (hi <= lo) hi = lo + (Math.abs(lo) || 1);
  if (!hasMin || !hasMax) {
    const step = niceStep((hi - lo) / 5);
    if (!hasMin) lo = tidy(Math.floor(lo / step) * step);
    if (!hasMax) hi = tidy(Math.ceil(hi / step) * step);
  }
  return { min: lo, max: hi };
}

/** Position of `v` on a scale, clamped to 0..1. */
export const fractionOf = (v, scale) => Math.min(1, Math.max(0, (v - scale.min) / (scale.max - scale.min)));

/** Short text for a reading: at most two decimals, no float noise. */
export function formatValue(v) {
  if (!Number.isFinite(v)) return '--';
  if (Math.abs(v) < 1e-9) return '0'; // float noise from averaging
  if (Math.abs(v) >= 1e7 || (v !== 0 && Math.abs(v) < 0.001)) return v.toExponential(2);
  return String(Math.round(v * 100) / 100);
}

/** The widget a channel is drawn with: the layout preset wins over the per-channel choice. */
export function gaugeTypeOf(key, index, cfg = {}, layout = 'cluster') {
  if (cfg.gauge === 'off') return 'off';
  if (layout !== 'cluster') return layout;
  if (cfg.gauge) return cfg.gauge;
  if (key === 'pitch' || key === 'roll') return 'off'; // the horizon draws these
  return index < 4 ? 'dial' : index < 8 ? 'bar' : 'number';
}

/** Data keys in arrival order; configured keys that have no data yet come after. */
export function channelKeysOf(channels, config) {
  const keys = Object.keys(channels);
  return [...keys, ...Object.keys(config).filter((k) => !channels[k])];
}

export const emptyStore = () => ({ channels: {}, events: [], raw: [], lines: 0, log: [] });

/**
 * Fold assembled lines ([{ text, t }]) into the store: channels, the alarm log (one entry
 * each time a channel changes level), the last raw lines and the CSV sample log.
 */
export function ingestLines(store, lines, { config = {}, historyLen = 20 } = {}) {
  if (!lines.length) return store;
  let { channels, events, raw, log, lines: n } = store;
  events = events.slice();
  raw = raw.slice();
  log = log.slice();
  for (const { text, t } of lines) {
    n += 1;
    const pairs = samplePairs(parseTelemetryLine(text));
    raw.push({ n, t, text, count: pairs.length });
    if (!pairs.length) continue;
    for (const [key, value] of pairs) {
      const prev = channels[key] ? levelOf(channels[key].value, config[key]) : 'ok';
      const level = levelOf(value, config[key]);
      if (level !== prev) events.push({ id: `${n}-${key}-${events.length}`, n, t, key, value, from: prev, level });
      channels = applySamples(channels, [[[key, value]]], historyLen);
    }
    log.push({ t, n, pairs });
  }
  return {
    channels,
    lines: n,
    events: events.slice(-EVENT_LIMIT),
    raw: raw.slice(-RAW_LIMIT),
    log: log.slice(-SAMPLE_LOG_LIMIT),
  };
}

// --- Layout files ------------------------------------------------------------------------

export const serializeLayout = ({ config, layout, historyLen }) =>
  JSON.stringify({ app: 'telemetry-layout', version: 1, layout, historyLen, channels: config }, null, 2);

/** Read a layout file. Returns { ok, config, layout, historyLen } or { ok: false, error }. */
export function parseLayout(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${e.message}` };
  }
  if (data?.app !== 'telemetry-layout' || !data.channels || typeof data.channels !== 'object') {
    return { ok: false, error: 'Not a telemetry layout file (expected "app": "telemetry-layout" and "channels").' };
  }
  const config = {};
  for (const [rawKey, entry] of Object.entries(data.channels)) {
    const key = cleanChannelKey(rawKey);
    if (!key || !entry || typeof entry !== 'object') return { ok: false, error: `Channel "${rawKey}": expected an object.` };
    const out = {};
    for (const f of ['label', 'unit']) if (typeof entry[f] === 'string') out[f] = entry[f].slice(0, 32);
    if (GAUGE_TYPES.some(([g]) => g === entry.gauge)) out.gauge = entry.gauge;
    for (const f of LIMIT_FIELDS) {
      if (entry[f] === undefined || entry[f] === null) continue;
      if (!Number.isFinite(entry[f])) return { ok: false, error: `Channel "${rawKey}", field "${f}": expected a number.` };
      out[f] = entry[f];
    }
    config[key] = out;
  }
  return {
    ok: true,
    config,
    layout: LAYOUTS.some(([l]) => l === data.layout) ? data.layout : 'cluster',
    historyLen: HISTORY_OPTIONS.includes(data.historyLen) ? data.historyLen : 20,
  };
}
