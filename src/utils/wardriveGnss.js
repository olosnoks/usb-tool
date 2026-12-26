/**
 * GNSS receiver model for the GPS & Wardrive Suite (receive side only).
 *
 * Pure functions: a byte-stream splitter (NMEA lines and UBX frames), NMEA checksum
 * and GSV/GSA parsing, UBX decoding, the wardrive log (strongest-signal position)
 * and GPX/KML track writers.
 */

import { parseNmeaSentence, parseWardriveLine } from './nmeaParser';
import { isValidFix } from './wardrivingExporter';
import { calculateUbxChecksum } from './ubxProtocol';

export const MAX_APS = 5000;
export const MAX_TRACK = 5000;
export const MAX_CONSOLE = 500;
export const MAX_UBX = 200;
export const FRESH_MS = 5000;
export const STAMP_MAX_AGE_MS = 10000;

/* ---------------------------------------------------------------- stream */

/** Split raw serial bytes into text lines and UBX frames, across chunk boundaries. */
export function createGnssSplitter() {
  let buf = [];
  let line = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  return {
    push(chunk) {
      const bytes = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
      for (const b of bytes) buf.push(b);
      const out = [];
      const endLine = () => {
        if (line.length) out.push({ kind: 'line', text: decoder.decode(new Uint8Array(line)) });
        line = [];
      };
      let i = 0;
      while (i < buf.length) {
        const b = buf[i];
        if (b === 0xB5) {
          if (i + 1 >= buf.length) break;
          if (buf[i + 1] === 0x62) {
            if (i + 6 > buf.length) break;
            const len = buf[i + 4] | (buf[i + 5] << 8);
            if (len <= 2048) {
              if (i + 8 + len > buf.length) break;
              out.push(decodeFrame(Uint8Array.from(buf.slice(i, i + 8 + len))));
              i += 8 + len;
              continue;
            }
          }
        }
        if (b === 0x0A || b === 0x0D) endLine();
        else {
          line.push(b);
          if (line.length >= 1024) endLine();
        }
        i += 1;
      }
      buf = buf.slice(i);
      return out;
    },
    reset() { buf = []; line = []; }
  };
}

/* ---------------------------------------------------------------- NMEA */

/** 'ok' | 'bad' | 'none' for one sentence starting with "$". */
export function nmeaChecksum(sentence) {
  const s = String(sentence).trim();
  const star = s.lastIndexOf('*');
  if (star === -1) return 'none';
  let sum = 0;
  for (let i = 1; i < star; i++) sum ^= s.charCodeAt(i);
  const given = s.slice(star + 1);
  return /^[0-9A-Fa-f]{2}$/.test(given) && parseInt(given, 16) === sum ? 'ok' : 'bad';
}

/** Append "$", "*" and the checksum to a sentence body. */
export function withChecksum(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum ^= body.charCodeAt(i);
  return `$${body}*${sum.toString(16).toUpperCase().padStart(2, '0')}`;
}

export const CONSTELLATIONS = {
  GPS: { letter: 'G', label: 'GPS' },
  GLONASS: { letter: 'R', label: 'GLONASS' },
  Galileo: { letter: 'E', label: 'Galileo' },
  BeiDou: { letter: 'C', label: 'BeiDou' },
  QZSS: { letter: 'J', label: 'QZSS' },
  SBAS: { letter: 'S', label: 'SBAS' },
  Other: { letter: 'X', label: 'Other' }
};

const TALKERS = { GP: 'GPS', GL: 'GLONASS', GA: 'Galileo', GB: 'BeiDou', BD: 'BeiDou', GQ: 'QZSS', QZ: 'QZSS' };
const NMEA_SYSTEM = { 1: 'GPS', 2: 'GLONASS', 3: 'Galileo', 4: 'BeiDou', 5: 'QZSS' };

/** Constellation of an NMEA satellite number under a talker id. */
export function constellationOf(talker, prn) {
  const sys = TALKERS[talker];
  if (sys && sys !== 'GPS') return sys;
  if (prn >= 193 && prn <= 202) return 'QZSS';
  if ((prn >= 33 && prn <= 64) || (prn >= 120 && prn <= 158)) return 'SBAS';
  if (prn >= 65 && prn <= 96) return 'GLONASS';
  if (prn >= 1 && prn <= 32) return 'GPS';
  return 'Other';
}

export const satId = (system, prn) => `${CONSTELLATIONS[system]?.letter || 'X'}${String(prn).padStart(2, '0')}`;

const intOrNull = (v) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));

function fieldsOf(sentence) {
  const star = sentence.lastIndexOf('*');
  return sentence.slice(1, star === -1 ? undefined : star).split(',');
}

/** One $xxGSV message: { talker, total, num, signal, sats }. */
export function parseGsv(sentence) {
  const f = fieldsOf(sentence);
  const talker = f[0].slice(0, 2);
  const total = intOrNull(f[1]);
  const num = intOrNull(f[2]);
  if (!total || !num) return null;
  let rest = f.slice(4);
  let signal = '';
  if (rest.length % 4 === 1) signal = rest.pop();
  const sats = [];
  for (let i = 0; i + 3 < rest.length; i += 4) {
    const prn = intOrNull(rest[i]);
    if (prn === null) continue;
    const system = constellationOf(talker, prn);
    sats.push({ id: satId(system, prn), system, prn, el: intOrNull(rest[i + 1]), az: intOrNull(rest[i + 2]), snr: intOrNull(rest[i + 3]) });
  }
  return { talker, total, num, signal, sats };
}

/** One $xxGSA message: fix mode, DOPs and the satellites used. */
export function parseGsa(sentence) {
  const f = fieldsOf(sentence);
  const talker = f[0].slice(0, 2);
  const mode = intOrNull(f[2]);
  const system = NMEA_SYSTEM[intOrNull(f[18])];
  const used = [];
  for (let i = 3; i <= 14; i++) {
    const prn = intOrNull(f[i]);
    if (prn === null) continue;
    used.push(satId(system && !(system === 'GPS' && prn > 32) ? system : constellationOf(talker, prn), prn));
  }
  const dop = (v) => (v === undefined || v === '' ? null : Number(v));
  return { key: system || (talker === 'GN' && used[0] ? used[0][0] : talker), mode, used, pdop: dop(f[15]), hdop: dop(f[16]), vdop: dop(f[17]) };
}

/* ---------------------------------------------------------------- UBX */

const UBX_NAMES = {
  '01-07': 'NAV-PVT', '01-35': 'NAV-SAT', '01-04': 'NAV-DOP', '01-03': 'NAV-STATUS',
  '05-00': 'ACK-NAK', '05-01': 'ACK-ACK',
  '06-00': 'CFG-PRT', '06-01': 'CFG-MSG', '06-08': 'CFG-RATE', '06-09': 'CFG-CFG', '06-24': 'CFG-NAV5',
  '0A-04': 'MON-VER', '0A-09': 'MON-HW'
};

const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
export const ubxName = (cls, id) => UBX_NAMES[`${hex2(cls)}-${hex2(id)}`] || `0x${hex2(cls)} 0x${hex2(id)}`;
export const toHex = (bytes) => Array.from(bytes, hex2).join(' ');

const UBX_GNSS = ['GPS', 'SBAS', 'Galileo', 'BeiDou', 'Other', 'QZSS', 'GLONASS'];

/** Decode one complete UBX frame (sync to checksum). Bad checksums are never decoded. */
export function decodeFrame(frame) {
  const cls = frame[2];
  const id = frame[3];
  const { ckA, ckB } = calculateUbxChecksum(frame.subarray(2, frame.length - 2));
  const ok = ckA === frame[frame.length - 2] && ckB === frame[frame.length - 1];
  const p = frame.subarray(6, frame.length - 2);
  const item = { kind: 'ubx', cls, id, name: ubxName(cls, id), length: p.length, ok, hex: toHex(frame), summary: '', data: null };
  if (!ok) { item.summary = 'checksum error, ignored'; return item; }
  const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
  if (cls === 0x05 && p.length >= 2) {
    item.data = { ack: id === 0x01, of: ubxName(p[0], p[1]) };
    item.summary = `${id === 0x01 ? 'accepted' : 'rejected'} ${item.data.of}`;
  } else if (cls === 0x0A && id === 0x04 && p.length >= 40) {
    const text = (a, n) => String.fromCharCode(...p.subarray(a, a + n)).replace(/\0.*$/, '');
    const ext = [];
    for (let o = 40; o + 30 <= p.length; o += 30) ext.push(text(o, 30));
    item.data = { software: text(0, 30), hardware: text(30, 10), extensions: ext };
    item.summary = `SW ${item.data.software}, HW ${item.data.hardware}`;
  } else if (cls === 0x01 && id === 0x07 && p.length >= 84) {
    const fixType = p[20];
    const fixOk = (p[21] & 1) === 1;
    const two = (n) => String(n).padStart(2, '0');
    item.data = {
      valid: fixOk && (fixType === 2 || fixType === 3 || fixType === 4),
      mode: fixType === 2 ? 2 : fixType === 3 || fixType === 4 ? 3 : 1,
      satsUsed: p[23],
      lon: v.getInt32(24, true) / 1e7,
      lat: v.getInt32(28, true) / 1e7,
      altitude: Math.round(v.getInt32(36, true) / 100) / 10,
      accuracy: v.getUint32(40, true) / 1000,
      speedKmh: Math.round(v.getInt32(60, true) * 0.036) / 10,
      heading: Math.round(v.getInt32(64, true) / 1e5),
      time: (p[11] & 2) ? `${two(p[8])}:${two(p[9])}:${two(p[10])} UTC` : '',
      epochMs: (p[11] & 3) === 3 ? Date.UTC(v.getUint16(4, true), p[6] - 1, p[7], p[8], p[9], p[10]) : null,
      pdop: p.length >= 78 ? v.getUint16(76, true) / 100 : null
    };
    item.summary = item.data.valid
      ? `${item.data.mode}D ${item.data.lat.toFixed(5)}, ${item.data.lon.toFixed(5)} ±${item.data.accuracy.toFixed(1)} m, ${p[23]} SV`
      : `no fix, ${p[23]} SV`;
  } else if (cls === 0x01 && id === 0x35 && p.length >= 8) {
    const sats = [];
    for (let i = 0; i < p[5] && 8 + 12 * i + 12 <= p.length; i++) {
      const o = 8 + 12 * i;
      const system = UBX_GNSS[p[o]] || 'Other';
      sats.push({
        id: satId(system, p[o + 1]), system, prn: p[o + 1], snr: p[o + 2] || null,
        el: v.getInt8(o + 3), az: v.getInt16(o + 4, true), used: (p[o + 8] & 0x08) !== 0
      });
    }
    item.data = { sats };
    item.summary = `${sats.length} satellites, ${sats.filter((s) => s.used).length} used`;
  }
  return item;
}

/* ---------------------------------------------------------------- state */

export const emptyFix = () => ({
  valid: false, mode: null, quality: '', lat: null, lon: null, altitude: null, speedKmh: null,
  heading: null, hdop: null, pdop: null, accuracy: null, satsUsed: null, time: '', epochMs: null,
  date: '', at: 0, fromFile: false
});

export function createReceiver() {
  return {
    fix: emptyFix(), gsv: {}, satBuf: {}, gsa: {}, navSat: null, track: [], aps: [],
    nmea: [], ubx: [], counts: { sentences: 0, bad: 0, frames: 0, lines: 0 }, seq: 0, lastAt: 0, heldByGate: 0
  };
}

/** Does the fix pass the logging gate? Unknown HDOP / satellite count does not block. */
export function passesGate(fix, gate = {}) {
  if (gate.maxHdop && fix.hdop !== null && fix.hdop > gate.maxHdop) return false;
  if (gate.minSats && fix.satsUsed !== null && fix.satsUsed < gate.minSats) return false;
  return true;
}

/**
 * Merge a new observation of a network. The stored position is the one seen with
 * the strongest signal (closest to the access point); the first-seen time is kept.
 */
export function mergeAp(old, next) {
  const nextFix = isValidFix(next.lat, next.lon);
  if (!old) return { ...next, bestRssi: nextFix ? next.rssi ?? null : null };
  const oldFix = isValidFix(old.lat, old.lon);
  const better = nextFix && (!oldFix || (next.rssi ?? -Infinity) >= (old.bestRssi ?? -Infinity));
  const from = better ? next : old;
  return {
    ...old,
    ...next,
    rssi: next.rssi ?? old.rssi,
    channel: next.channel ?? old.channel,
    auth: next.auth ?? old.auth,
    firstSeenTimestamp: old.firstSeenTimestamp ?? next.firstSeenTimestamp,
    lat: from.lat,
    lon: from.lon,
    altitude: from.altitude,
    accuracy: from.accuracy,
    bestRssi: better ? next.rssi ?? null : old.bestRssi ?? null
  };
}

export function mergeAps(list, incoming) {
  const map = new Map(list.map((a) => [a.bssid, a]));
  for (const ap of incoming) map.set(ap.bssid, mergeAp(map.get(ap.bssid), ap));
  return Array.from(map.values()).slice(-MAX_APS);
}

/** Append a track point when it moved at least about 5 m. */
export function addTrackPoint(track, point) {
  const last = track[track.length - 1];
  if (last && Math.abs(last.lat - point.lat) <= 0.00005 && Math.abs(last.lon - point.lon) <= 0.00005) return track;
  const next = track.length >= MAX_TRACK ? track.slice(1) : track.slice();
  next.push(point);
  return next;
}

function logPosition(rx, gate) {
  const f = rx.fix;
  if (!f.valid || !isValidFix(f.lat, f.lon)) return;
  if (!passesGate(f, gate)) { rx.heldByGate += 1; return; }
  rx.track = addTrackPoint(rx.track, { lat: f.lat, lon: f.lon, altitude: f.altitude, time: f.epochMs ?? (f.fromFile ? null : f.at) });
}

/** UTC epoch from an RMC date (ddmmyy) and "hh:mm:ss UTC". */
function epochFrom(date, time) {
  const d = /^(\d{2})(\d{2})(\d{2})$/.exec(date || '');
  const t = /^(\d{2}):(\d{2}):(\d{2})/.exec(time || '');
  return d && t ? Date.UTC(2000 + Number(d[3]), Number(d[2]) - 1, Number(d[1]), Number(t[1]), Number(t[2]), Number(t[3])) : null;
}

function applyNmea(rx, sentence, ctx) {
  const check = nmeaChecksum(sentence);
  const type = fieldsOf(sentence)[0].toUpperCase();
  rx.seq += 1;
  rx.counts.sentences += 1;
  if (check === 'bad') rx.counts.bad += 1;
  rx.nmea.push({ n: rx.seq, type, check, text: sentence });
  if (check === 'bad') return; // corrupted on the wire: shown, never applied
  const kind = type.slice(2);
  const base = { at: ctx.now, fromFile: !!ctx.fromFile };
  if (kind === 'GSV') {
    const g = parseGsv(sentence);
    if (!g) return;
    const key = `${g.talker}:${g.signal}`;
    const held = g.num === 1 ? [] : rx.satBuf[key] || [];
    const sats = held.concat(g.sats);
    if (g.num >= g.total) rx.gsv = { ...rx.gsv, [key]: sats };
    else rx.satBuf = { ...rx.satBuf, [key]: sats };
    return;
  }
  if (kind === 'GSA') {
    const g = parseGsa(sentence);
    rx.gsa = { ...rx.gsa, [g.key]: g.used };
    rx.fix = { ...rx.fix, mode: g.mode, pdop: g.pdop, hdop: g.hdop ?? rx.fix.hdop };
    return;
  }
  const p = parseNmeaSentence(sentence);
  if (!p) return;
  if (p.type === 'GGA') {
    rx.fix = {
      ...rx.fix, ...base, valid: p.valid, quality: p.fixLabel, satsUsed: p.satellites, hdop: p.hdop,
      lat: p.valid ? p.lat : null, lon: p.valid ? p.lon : null, altitude: p.valid ? p.altitude : null,
      time: p.time || rx.fix.time, accuracy: null, mode: p.valid ? rx.fix.mode : 1
    };
    rx.fix.epochMs = epochFrom(rx.fix.date, rx.fix.time);
    logPosition(rx, ctx.gate);
  } else {
    rx.fix = {
      ...rx.fix, ...base, valid: p.valid,
      lat: p.valid ? p.lat : null, lon: p.valid ? p.lon : null,
      speedKmh: p.valid ? p.speedKmh : null, heading: p.valid ? p.heading : null,
      date: p.date || rx.fix.date, time: p.time || rx.fix.time, accuracy: null
    };
    rx.fix.epochMs = epochFrom(rx.fix.date, rx.fix.time);
    logPosition(rx, ctx.gate);
  }
}

const RIG_LABEL = { 'warhog-cyd': 'Warhog CYD GPS', piglet: 'Piglet GPS' };

/** Stamp a network with the current fix when it has no position of its own. */
export function stampAp(ap, fix, now, gate) {
  const out = { firstSeenTimestamp: now, ...ap };
  if (!isValidFix(out.lat, out.lon) && fix.valid && !fix.fromFile && now - fix.at <= STAMP_MAX_AGE_MS
    && isValidFix(fix.lat, fix.lon) && passesGate(fix, gate)) {
    out.lat = fix.lat;
    out.lon = fix.lon;
    out.altitude = fix.altitude;
    out.accuracy = fix.accuracy;
  }
  return out;
}

/**
 * Apply splitter items (and { kind: 'ap' } observations) to a receiver state.
 * Returns a new state. ctx: { now, gate, fromFile }.
 */
export function ingest(state, items, ctx = {}) {
  if (!items.length) return state;
  const now = ctx.now ?? Date.now();
  const c = { ...ctx, now };
  const rx = { ...state, nmea: state.nmea.slice(), ubx: state.ubx.slice(), counts: { ...state.counts } };
  const aps = new Map();
  const addAp = (ap) => aps.set(ap.bssid, mergeAp(aps.get(ap.bssid), stampAp(ap, rx.fix, now, c.gate)));
  for (const item of items) {
    if (item.kind === 'ubx') {
      rx.seq += 1;
      rx.counts.frames += 1;
      rx.lastAt = now;
      rx.ubx.push({ ...item, n: rx.seq });
      if (!item.ok || !item.data) continue;
      if (item.name === 'NAV-SAT') rx.navSat = item.data.sats;
      if (item.name === 'NAV-PVT') {
        const { valid, lat, lon, altitude, ...d } = item.data;
        rx.fix = {
          ...rx.fix, ...d, valid, at: now, fromFile: !!c.fromFile, quality: 'UBX NAV-PVT',
          lat: valid ? lat : null, lon: valid ? lon : null, altitude: valid ? altitude : null,
          accuracy: valid ? d.accuracy : null, hdop: rx.fix.hdop
        };
        logPosition(rx, c.gate);
      }
    } else if (item.kind === 'ap') {
      rx.lastAt = now;
      addAp(item.ap);
    } else {
      const text = item.text;
      const dollar = text.indexOf('$');
      if (dollar !== -1 && /^\$G[A-Z][A-Z]{3},|^\$BD[A-Z]{3},|^\$P[A-Z]+,/.test(text.slice(dollar))) {
        rx.lastAt = now;
        applyNmea(rx, text.slice(dollar).trim(), c);
        continue;
      }
      const ap = parseWardriveLine(text);
      if (!ap) continue;
      rx.lastAt = now;
      rx.counts.lines += 1;
      // A rig line that carries its own GPS position also moves the receiver.
      if (isValidFix(ap.lat, ap.lon)) {
        rx.fix = {
          ...rx.fix, valid: true, at: now, fromFile: !!c.fromFile, lat: ap.lat, lon: ap.lon,
          altitude: ap.altitude ?? rx.fix.altitude, quality: RIG_LABEL[ap.sourceDevice] || 'Wardriver GPS'
        };
        logPosition(rx, c.gate);
      }
      // WiGLE rows carry their own first-seen time; other rig lines are heard now.
      addAp(/^(wigle|warhog-piglet-v16)/.test(ap.sourceDevice || '') ? ap : { ...ap, firstSeenTimestamp: now });
    }
  }
  if (aps.size) rx.aps = mergeAps(rx.aps, [...aps.values()]);
  if (rx.nmea.length > MAX_CONSOLE) rx.nmea = rx.nmea.slice(-MAX_CONSOLE);
  if (rx.ubx.length > MAX_UBX) rx.ubx = rx.ubx.slice(-MAX_UBX);
  return rx;
}

/** Satellites in view: NAV-SAT when the receiver sends it, else GSV + GSA. */
export function satellites(rx) {
  if (rx.navSat) return rx.navSat;
  const used = new Set(Object.values(rx.gsa).flat());
  const map = new Map();
  for (const list of Object.values(rx.gsv)) {
    for (const s of list) {
      const prev = map.get(s.id);
      if (!prev || (s.snr ?? -1) > (prev.snr ?? -1)) map.set(s.id, { ...s, used: used.has(s.id) });
    }
  }
  const order = Object.keys(CONSTELLATIONS);
  return [...map.values()].sort((a, b) => order.indexOf(a.system) - order.indexOf(b.system) || a.prn - b.prn);
}

/** Sky position to plot coordinates: north up, zenith in the centre. */
export function skyXY(el, az, radius) {
  const r = ((90 - Math.max(0, Math.min(90, el))) / 90) * radius;
  const a = (az * Math.PI) / 180;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}

/** Status lamp for the shell. `linked` means some live source is attached. */
export function lampStatus({ sample, lost, linked, rx, now }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'LINK LOST' };
  if (!linked && rx.fix.fromFile) return { state: 'idle', label: 'LOG FILE' };
  const fresh = rx.lastAt > 0 && now - rx.lastAt <= FRESH_MS;
  if (!fresh) return linked ? { state: 'busy', label: 'WAITING FOR DATA' } : { state: 'offline', label: 'NO RECEIVER' };
  if (!rx.fix.valid) return { state: 'busy', label: 'NO FIX' };
  return { state: 'ready', label: fixName(rx.fix) };
}

export function fixName(fix) {
  if (!fix.valid) return 'NO FIX';
  const base = fix.mode === 3 ? '3D FIX' : fix.mode === 2 ? '2D FIX' : 'FIX';
  const extra = /DGPS|RTK|PPS|Dead/.exec(fix.quality || '');
  return extra ? `${base} ${extra[0].toUpperCase()}` : base;
}

/* ---------------------------------------------------------------- track export */

const c7 = (n) => Number(n).toFixed(7);

export function trackToGpx(track) {
  const pts = track.map((p) => {
    const ele = Number.isFinite(p.altitude) ? `<ele>${p.altitude}</ele>` : '';
    const time = p.time ? `<time>${new Date(p.time).toISOString()}</time>` : '';
    return `<trkpt lat="${c7(p.lat)}" lon="${c7(p.lon)}">${ele}${time}</trkpt>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="SkonUsbTool" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>GNSS track</name><trkseg>
${pts.join('\n')}
</trkseg></trk>
</gpx>
`;
}

export function trackToKml(track) {
  const coords = track.map((p) => `${c7(p.lon)},${c7(p.lat)},${Number.isFinite(p.altitude) ? p.altitude : 0}`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document><Placemark><name>GNSS track</name><LineString><coordinates>
${coords.join('\n')}
</coordinates></LineString></Placemark></Document>
</kml>
`;
}
