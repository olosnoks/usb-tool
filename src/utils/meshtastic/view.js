/** Display helpers for the Meshtastic workbench: geometry, labels, conversations, exports. */
import { BROADCAST_NUM, nodeIdFromNum } from '../meshtastic.js';
import { REGION_CODE, MODEM_PRESET } from './enums.js';

const EARTH_M = 6371000;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres and initial bearing in degrees from a to b. */
export function rangeBearing(a, b) {
  if (!a || !b) return null;
  const p1 = rad(a.lat);
  const p2 = rad(b.lat);
  const dp = p2 - p1;
  const dl = rad(b.lon - a.lon);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const metres = 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const bearing = (Math.atan2(y, x) * 180) / Math.PI;
  return { metres, bearing: (bearing + 360) % 360 };
}

export function formatDistance(metres) {
  if (metres === null || metres === undefined) return '—';
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 2 : 1)} km`;
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compassPoint = (deg) => POINTS[Math.round(deg / 45) % 8];

/** Largest 1/2/5 step that does not exceed `metres`. */
export function niceStep(metres) {
  const base = 10 ** Math.floor(Math.log10(Math.max(1, metres)));
  return [5, 2, 1].map((k) => k * base).find((v) => v <= metres) || base;
}

/**
 * Flat projection of positioned nodes into a width x height box, north up, the same scale
 * on both axes. Longitudes are unwrapped around the first node so a mesh that straddles
 * the 180 degree line stays together.
 */
export function projectNodes(nodes, width, height, pad = 48) {
  if (nodes.length === 0) return { points: [], metresPerPixel: null };
  const ref = nodes[0].position;
  const k = (Math.PI / 180) * EARTH_M;
  const cos = Math.max(0.05, Math.cos(rad(ref.lat)));
  const flat = nodes.map((n) => {
    const dLon = ((((n.position.lon - ref.lon) % 360) + 540) % 360) - 180;
    return { node: n, x: dLon * cos * k, y: (n.position.lat - ref.lat) * k };
  });
  const xs = flat.map((p) => p.x);
  const ys = flat.map((p) => p.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const metresPerPixel = Math.max(
    (Math.max(...xs) - Math.min(...xs)) / Math.max(1, width - 2 * pad),
    (Math.max(...ys) - Math.min(...ys)) / Math.max(1, height - 2 * pad),
    500 / Math.max(1, Math.min(width, height) - 2 * pad),
  );
  return {
    metresPerPixel,
    points: flat.map((p) => ({
      node: p.node,
      x: width / 2 + (p.x - midX) / metresPerPixel,
      y: height / 2 - (p.y - midY) / metresPerPixel,
    })),
  };
}

/** Filter by name, short name or id, then sort. Unknown values always sort last. */
export function filterSortNodes(rows, query, sort) {
  const q = query.trim().toLowerCase();
  const hit = q ? rows.filter((n) => `${n.longName} ${n.shortName} ${n.id} ${n.hwName} ${n.role}`.toLowerCase().includes(q)) : [...rows];
  const value = {
    heard: (n) => (n.lastHeard ? -n.lastHeard : null),
    name: (n) => (n.longName || n.id).toLowerCase(),
    snr: (n) => (n.snr === null || n.snr === undefined ? null : -n.snr),
    hops: (n) => n.hopsAway,
    battery: (n) => n.battery,
    distance: (n) => n.distance,
  }[sort] || (() => null);
  return hit.sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
    if (y === null || y === undefined) return -1;
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** "LONG_FAST" -> "LongFast", the name the firmware gives an unnamed primary channel. */
export function presetChannelName(lora) {
  if (!lora || lora.use_preset === false) return '';
  const name = enumName(MODEM_PRESET, lora.modem_preset ?? 0);
  return name.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
}

export function enumName(table, value) {
  return Object.keys(table).find((k) => table[k] === value) || `UNKNOWN_${value}`;
}

/** LoRa region and modem preset as names (unset enum fields are zero on the wire). */
export function loraSummary(lora) {
  if (!lora) return { region: '', preset: '' };
  return {
    region: enumName(REGION_CODE, lora.region ?? 0),
    preset: lora.use_preset === false ? 'CUSTOM' : enumName(MODEM_PRESET, lora.modem_preset ?? 0),
  };
}

/** A masked description of a channel key. Only the length is ever known here. */
export function keyLabel(bytes) {
  if (!bytes) return 'no key';
  if (bytes === 1) return '•• preset key (1 byte, not private)';
  if (bytes === 16) return '•••••••• AES-128';
  if (bytes === 32) return '•••••••• AES-256';
  return `•••••••• ${bytes} bytes`;
}

export const conversationKey = (m) => (m.direct
  ? `n${m.direction === 'out' ? m.to : m.from}`
  : `c${m.channel}`);

/** Channel threads (every enabled channel) followed by direct threads. */
export function listConversations(messages, channels, extraPeer = null) {
  const byKey = new Map();
  const ensure = (key) => {
    if (!byKey.has(key)) {
      byKey.set(key, { key, direct: key[0] === 'n', ref: Number(key.slice(1)), count: 0, unread: 0, last: null });
    }
    return byKey.get(key);
  };
  const enabled = channels.filter((c) => c.role !== 0);
  (enabled.length ? enabled : [{ index: 0 }]).forEach((c) => ensure(`c${c.index}`));
  for (const m of messages) {
    const t = ensure(conversationKey(m));
    t.count++;
    if (m.unread) t.unread++;
    t.last = m;
  }
  if (extraPeer !== null && extraPeer !== BROADCAST_NUM) ensure(`n${extraPeer}`);
  return [...byKey.values()].sort((a, b) => (a.direct - b.direct) || (a.direct ? (b.last?.time || 0) - (a.last?.time || 0) : a.ref - b.ref));
}

function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  // Node names come from other radios: keep a spreadsheet from running them as formulas.
  if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?(, -?\d+(\.\d+)?)?$/.test(s))) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Packet log as CSV. Rows carry no payload bytes, message text or keys. */
export function packetsToCsv(packets) {
  const head = ['n', 'time', 'from', 'to', 'channel', 'port', 'snr_db', 'rssi_dbm', 'hops', 'bytes', 'info'];
  const rows = packets.map((p) => [
    p.n, new Date(p.time).toISOString(), nodeIdFromNum(p.from), p.to === BROADCAST_NUM ? 'broadcast' : nodeIdFromNum(p.to),
    p.channel, p.port, p.snr === null ? '' : Number(p.snr.toFixed(2)), p.rssi, p.hops, p.bytes, p.info,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}
