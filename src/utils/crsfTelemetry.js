/**
 * Telemetry state for the ELRS / CRSF tool: the store that decoded frames land in,
 * warning thresholds, minimum/maximum tracking, CSV and parameter exports, and the
 * parameter folder tree. No browser APIs.
 */
import { decodeTelemetry, toHex, FRAME_TYPE, FRAME_TYPE_NAMES, PARAM_TYPE } from './crsfProtocol';

export const LOG_LIMIT = 300;
/** RC channel frames arrive hundreds of times a second, so they get their own small buffer. */
export const RC_LOG_LIMIT = 60;
export const HIST_LIMIT = 120;
export const CSV_LIMIT = 7200;
export const CSV_INTERVAL_MS = 500;
export const STALE_MS = 2000;

export const DEFAULT_ALARMS = Object.freeze({ lq: 70, rssi: -100, cellV: 3.5, cells: 0 });

export function emptyStore() {
  return {
    link: null, linkHist: [], rc: null, battery: null, gps: null, attitude: null, flightMode: null,
    devices: new Map(), counts: {}, log: [], rcLog: [], extremes: {}, csv: [],
    seq: 0, lastLinkAt: 0, lastRxAt: 0, lastCsvAt: -Infinity, cellsSeen: 0, dirty: false,
  };
}

export function logFrame(store, dir, bytes, type, at = Date.now()) {
  store.seq += 1;
  const isRc = type === FRAME_TYPE.RC_CHANNELS_PACKED;
  const list = isRc ? store.rcLog : store.log;
  const limit = isRc ? RC_LOG_LIMIT : LOG_LIMIT;
  list.push({ id: store.seq, at, dir, type, len: bytes.length, hex: toHex(bytes) });
  if (list.length > limit) list.splice(0, list.length - limit);
  store.dirty = true;
}

/** RSSI of the antenna the receiver says it is using. */
export const activeRssi = (link) => (link.antenna === 1 ? link.upRssi2 : link.upRssi1);

function track(extremes, key, value, pick) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return;
  extremes[key] = key in extremes ? pick(extremes[key], value) : value;
}

/** Apply one received, CRC-valid frame to the store. */
export function applyFrame(store, frame, at = Date.now()) {
  store.counts[frame.type] = (store.counts[frame.type] || 0) + 1;
  store.lastRxAt = at;
  logFrame(store, 'rx', frame.raw, frame.type, at);
  const t = decodeTelemetry(frame);
  if (!t || t.data === null || t.data === undefined) return;
  const d = t.data;
  const x = store.extremes;
  switch (t.kind) {
    case 'rc': store.rc = d; break;
    case 'link':
      store.link = d;
      store.lastLinkAt = at;
      store.linkHist.push({ lq: d.upLq, rssi: activeRssi(d) });
      if (store.linkHist.length > HIST_LIMIT) store.linkHist.splice(0, store.linkHist.length - HIST_LIMIT);
      track(x, 'lqMin', d.upLq, Math.min);
      track(x, 'rssiMin', activeRssi(d), Math.min);
      track(x, 'snrMin', d.upSnr, Math.min);
      track(x, 'downLqMin', d.downLq, Math.min);
      track(x, 'powerMax', d.upPowerMw, Math.max);
      if (at - store.lastCsvAt >= CSV_INTERVAL_MS) {
        store.lastCsvAt = at;
        store.csv.push(csvRow(store, at));
        if (store.csv.length > CSV_LIMIT) store.csv.splice(0, store.csv.length - CSV_LIMIT);
      }
      break;
    case 'battery':
      store.battery = d;
      // Highest estimate seen, so a sagging pack does not lose a cell.
      store.cellsSeen = Math.max(store.cellsSeen, estimateCells(d.voltageV));
      if (d.voltageV > 0) track(x, 'voltMin', d.voltageV, Math.min);
      track(x, 'currentMax', d.currentA, Math.max);
      break;
    case 'gps':
      store.gps = d;
      track(x, 'altMax', d.altitudeM, Math.max);
      track(x, 'speedMax', d.groundspeedKmh, Math.max);
      break;
    case 'attitude': store.attitude = d; break;
    case 'flightMode': store.flightMode = d; break;
    case 'device': store.devices.set(d.address, { ...d, seen: at }); break;
    default: break;
  }
}

/** A plain copy for React to render. */
export function snapshotOf(store, parser) {
  return {
    link: store.link,
    linkHist: store.linkHist.slice(),
    rc: store.rc,
    battery: store.battery,
    gps: store.gps,
    attitude: store.attitude,
    flightMode: store.flightMode,
    devices: new Map(store.devices),
    counts: { ...store.counts },
    log: [...store.log, ...store.rcLog].sort((a, b) => a.id - b.id),
    extremes: { ...store.extremes },
    csv: store.csv.slice(),
    cellsSeen: store.cellsSeen,
    lastLinkAt: store.lastLinkAt,
    lastRxAt: store.lastRxAt,
    parser: parser ? parser.stats : { frames: 0, badCrc: 0, skipped: 0 },
  };
}

/** Cell count guessed from pack voltage (LiPo, at most 4.35 V a cell). 0 when unknown. */
export function estimateCells(voltageV) {
  return voltageV > 2.5 ? Math.ceil(voltageV / 4.35) : 0;
}

/** Warnings like a handset's telemetry alarms. `now` is null for data that is not live. */
export function alarmsFor(snap, thresholds, now = null) {
  const out = [];
  const { link, battery } = snap;
  if (now !== null && link && now - snap.lastLinkAt > STALE_MS) {
    out.push({ id: 'lost', text: `Telemetry lost: no link statistics for ${Math.round((now - snap.lastLinkAt) / 1000)} s` });
    return out;
  }
  if (link) {
    if (link.upLq < thresholds.lq) out.push({ id: 'lq', text: `Link quality ${link.upLq}% is below ${thresholds.lq}%` });
    const rssi = activeRssi(link);
    if (rssi < thresholds.rssi) out.push({ id: 'rssi', text: `RSSI ${rssi} dBm is below ${thresholds.rssi} dBm` });
  }
  const cells = thresholds.cells || snap.cellsSeen;
  if (battery && battery.voltageV > 0 && cells > 0) {
    const perCell = battery.voltageV / cells;
    if (perCell < thresholds.cellV) out.push({ id: 'battery', text: `Battery ${perCell.toFixed(2)} V a cell (${cells}S) is below ${thresholds.cellV} V` });
  }
  return out;
}

/** The status lamp. SAMPLE wins over everything. */
export function crsfLamp({ sample, connected, baud, reading, snap, alarms = [] }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!connected) return { state: 'offline', label: 'NOT CONNECTED' };
  if (reading) return { state: 'busy', label: 'Reading parameters' };
  if (alarms.some((a) => a.id === 'lost')) return { state: 'error', label: 'Telemetry lost' };
  if (alarms.length) return { state: 'error', label: 'Link alarm' };
  if (!snap.lastRxAt) return { state: 'idle', label: `Listening @ ${baud}` };
  return { state: 'ready', label: `Connected @ ${baud}` };
}

export function formatTime(at) {
  const d = new Date(at);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

export function frameName(type) {
  return FRAME_TYPE_NAMES[type] || `0x${Number(type).toString(16).padStart(2, '0').toUpperCase()}`;
}

export function frameLogText(log) {
  return log.map((e) => `${formatTime(e.at)}\t${e.dir.toUpperCase()}\t${frameName(e.type)}\t${e.hex}`).join('\n');
}

const CSV_COLUMNS = ['time', 'up_lq_pct', 'up_rssi_dbm', 'up_snr_db', 'down_lq_pct', 'down_rssi_dbm', 'tx_power_mw',
  'battery_v', 'current_a', 'used_mah', 'lat', 'lon', 'alt_m', 'speed_kmh', 'satellites', 'flight_mode'];

function csvRow(store, at) {
  const { link: l, battery: b, gps: g } = store;
  return [new Date(at).toISOString(), l.upLq, activeRssi(l), l.upSnr, l.downLq, l.downRssi, l.upPowerMw,
    b?.voltageV, b?.currentA, b?.capacityMah, g?.lat, g?.lon, g?.altitudeM, g?.groundspeedKmh, g?.satellites, store.flightMode];
}

// Flight mode text comes over the radio: stop a spreadsheet from reading it as a formula.
function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function telemetryCsv(rows, { sample = false } = {}) {
  const lines = [CSV_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  if (sample) lines.unshift('# SAMPLE DATA - not from a device');
  return `${lines.join('\n')}\n`;
}

/**
 * Parameters in folder order. Returns [{ param, depth }]. Children of a collapsed folder
 * are left out; so are hidden entries (and what is inside them) unless showHidden.
 */
export function paramTree(params, { showHidden = false, collapsed = new Set() } = {}) {
  const list = Array.from(params.values()).sort((a, b) => a.paramNum - b.paramNum);
  const folders = new Set(list.filter((p) => p.type === PARAM_TYPE.FOLDER).map((p) => p.paramNum));
  const kids = new Map();
  for (const p of list) {
    const parent = folders.has(p.parent) && p.parent !== p.paramNum ? p.parent : 0;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(p);
  }
  const out = [];
  const seen = new Set();
  const walk = (parent, depth) => {
    for (const p of kids.get(parent) || []) {
      if (seen.has(p.paramNum) || (p.hidden && !showHidden)) continue;
      seen.add(p.paramNum);
      out.push({ param: p, depth });
      if (p.type === PARAM_TYPE.FOLDER && !collapsed.has(p.paramNum)) walk(p.paramNum, depth + 1);
    }
  };
  walk(0, 0);
  return out;
}

/** A record of what was read from a device, for noting settings before changing them. */
export function paramBackup(device, params, { sample = false, exported = new Date().toISOString() } = {}) {
  const list = Array.from(params.values()).sort((a, b) => a.paramNum - b.paramNum);
  const names = new Map(list.map((p) => [p.paramNum, p.name]));
  return {
    ...(sample ? { sample: true } : {}),
    exported,
    device: { name: device.name, address: device.address, firmwareId: device.firmwareId, paramCount: device.paramCount },
    complete: list.length >= device.paramCount,
    parameters: list.map((p) => ({
      number: p.paramNum,
      name: p.name,
      folder: p.parent ? (names.get(p.parent) ?? `#${p.parent}`) : null,
      type: p.typeName,
      hidden: p.hidden,
      ...(p.value !== undefined ? { value: p.value } : {}),
      ...(p.type === PARAM_TYPE.TEXT_SELECTION ? { label: p.options[p.value] ?? null, options: p.options } : {}),
      ...(p.min !== undefined ? { min: p.min, max: p.max } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
    })),
  };
}
