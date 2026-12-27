/**
 * Pure view helpers for the MQTT Client workbench: topic tree, payload previews, numeric
 * history, password scrubbing and the log export. No DOM, no network.
 */

import { bytesToBase64, payloadToText, safeBrokerUrl } from './mqttClient.js';

export function looksBinary(bytes) {
  const n = Math.min(bytes.length, 256);
  let ctrl = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b < 0x09 || (b > 0x0d && b < 0x20) || b === 0x7f) ctrl++;
  }
  return n > 0 && ctrl / n > 0.1;
}

export function previewText(bytes) {
  if (bytes.length === 0) return '(empty payload)';
  if (looksBinary(bytes)) return `<binary, ${bytes.length} bytes>`;
  return payloadToText(bytes.subarray(0, 300)).replace(/\s+/g, ' ').slice(0, 160);
}

/** Folds a batch of messages into the per-topic map. Only incoming messages count. */
export function foldTopics(prev, batch, maxTopics = 5000) {
  let next = null;
  let size = prev.size;
  for (const m of batch) {
    if (m.direction !== 'in') continue;
    const cur = (next ?? prev).get(m.topic);
    if (!cur && size >= maxTopics) continue;
    if (!next) next = new Map(prev);
    if (!cur) size++;
    next.set(m.topic, { topic: m.topic, count: (cur?.count ?? 0) + 1, last: m, firstSeen: cur?.firstSeen ?? m.time });
  }
  return next ?? prev;
}

/**
 * Flattens topic entries into tree rows. A level may be empty ("/a" or "a//b"), so each path is
 * the real topic prefix. Rows below a path in `collapsed` are left out.
 * Row: { path, name, depth, entry, hasChildren, topics, messages }.
 */
export function buildTopicRows(entries, collapsed = new Set()) {
  const node = (name, path) => ({ name, path, children: new Map(), entry: null, topics: 0, messages: 0 });
  const root = node('', null);
  for (const e of entries) {
    let cur = root;
    const parts = e.topic.split('/');
    for (let i = 0; i < parts.length; i++) {
      if (!cur.children.has(parts[i])) cur.children.set(parts[i], node(parts[i], parts.slice(0, i + 1).join('/')));
      cur = cur.children.get(parts[i]);
      cur.topics += 1;
      cur.messages += e.count;
    }
    cur.entry = e;
  }
  const rows = [];
  const walk = (parent, depth) => {
    for (const k of [...parent.children.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      const hasChildren = k.children.size > 0;
      rows.push({ path: k.path, name: k.name, depth, entry: k.entry, hasChildren, topics: k.topics, messages: k.messages });
      if (hasChildren && !collapsed.has(k.path)) walk(k, depth + 1);
    }
  };
  walk(root, 0);
  return rows;
}

/** Every path that has something under it (for "collapse all"). */
export function branchPaths(topics) {
  const out = new Set();
  for (const topic of topics) {
    const parts = topic.split('/');
    for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join('/'));
  }
  return out;
}

const MAX_FIELDS = 24;

/**
 * The numbers in one payload, keyed by field. A bare number is under ''. A JSON object gives its
 * numeric members, one level of nesting deep ("energy.total").
 */
export function numericFields(bytes) {
  if (!bytes.length || bytes.length > 20000) return {};
  const text = payloadToText(bytes).trim();
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(text)) {
    const n = Number(text);
    return Number.isFinite(n) ? { '': n } : {};
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return {};
  }
  const out = {};
  const add = (value, key, deeper) => {
    if (Object.keys(out).length >= MAX_FIELDS) return;
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (deeper && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) add(v, key ? `${key}.${k}` : k, false);
    }
  };
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) add(v, k, true);
  }
  return out;
}

/** Field names that have a number somewhere in this history, and the points of one of them. */
export function numericSeries(history, field) {
  const parsed = history.map((m) => ({ time: m.time, values: numericFields(m.payload) }));
  const fields = [...new Set(parsed.flatMap((p) => Object.keys(p.values)))];
  const chosen = fields.includes(field) ? field : fields[0];
  const points = chosen === undefined
    ? []
    : parsed.filter((p) => Object.hasOwn(p.values, chosen)).map((p) => ({ time: p.time, value: p.values[chosen] }));
  return { fields, field: chosen, points };
}

/** Removes the typed password from any text bound for the screen or a log (a broker may echo it). */
export function scrubSecret(text, password) {
  const s = String(text ?? '');
  return password && password.length >= 3 ? s.split(password).join('********') : s;
}

/** The JSON log export. It carries no credentials; `sample` marks the built-in example. */
export function buildLogExport({ broker, messages, sample = false, now = new Date() }) {
  return {
    exportedAt: now.toISOString(),
    broker: safeBrokerUrl(broker),
    ...(sample ? { sample: true } : {}),
    note: sample
      ? 'Made-up example session. Nothing in this file came from a broker.'
      : 'Passwords are never included. Only messages currently in the log are exported.',
    messages: messages.map((m) => ({
      time: new Date(m.time).toISOString(),
      direction: m.direction,
      topic: m.topic,
      qos: m.qos,
      retain: !!m.retain,
      text: payloadToText(m.payload),
      base64: bytesToBase64(m.payload),
    })),
  };
}
