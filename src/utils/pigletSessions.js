// Session figures for the Warhog/Piglet log browser. Pure functions over the rows
// from parseWigle(). A WiGLE log holds one row per first sighting, not a GPS
// track, so duration and distance are estimates from those rows.
import { hasFix, mergeWigleLogs } from './pigletGeo';

const JITTER_M = 15;       // smaller moves are treated as GPS noise
const MAX_SPEED_MS = 100;  // faster legs are treated as a GPS glitch

export function parseSeen(seen) {
  const m = String(seen || '').match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

export function haversine(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function sessionStats(rows) {
  const list = rows || [];
  const timed = list.map((r) => ({ r, t: parseSeen(r.seen) })).filter((x) => x.t != null).sort((a, b) => a.t - b.t);
  let distanceM = 0, anchor = null;
  for (const { r, t } of timed) {
    if (!hasFix(r)) continue;
    if (!anchor) { anchor = { lat: r.lat, lon: r.lon, t }; continue; }
    const d = haversine(anchor, r);
    if (d < JITTER_M) continue;
    if (d / Math.max(1, (t - anchor.t) / 1000) > MAX_SPEED_MS) continue;
    distanceM += d;
    anchor = { lat: r.lat, lon: r.lon, t };
  }
  return {
    networks: new Set(list.map((r) => r.mac)).size,
    withFix: new Set(list.filter(hasFix).map((r) => r.mac)).size,
    start: timed.length ? timed[0].t : null,
    durationMs: timed.length ? timed[timed.length - 1].t - timed[0].t : null,
    distanceM: list.some(hasFix) && timed.length ? distanceM : null
  };
}

export function fmtDuration(ms) {
  if (ms == null) return '--';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

export function fmtDistance(m) {
  if (m == null) return '--';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/** Merge sessions into one: networks deduped by MAC, duration and distance summed. */
export function mergeSessions(sessions) {
  const rows = mergeWigleLogs(sessions.map((s) => s.rows));
  const each = sessions.map((s) => s.stats || sessionStats(s.rows));
  const sum = (k) => (each.some((e) => e[k] != null) ? each.reduce((t, e) => t + (e[k] || 0), 0) : null);
  const starts = each.map((e) => e.start).filter((v) => v != null);
  return {
    rows,
    bad: sessions.reduce((t, s) => t + (s.bad || 0), 0),
    preHeader: (sessions.find((s) => s.preHeader) || {}).preHeader || '',
    stats: { ...sessionStats(rows), durationMs: sum('durationMs'), distanceM: sum('distanceM'), start: starts.length ? Math.min(...starts) : null }
  };
}

export const BANDS = ['ALL', '2.4GHz', '5GHz', 'BLE', 'OPEN'];

export function bandOf(r) {
  if (r.type === 'BLE') return 'BLE';
  return (r.freq || 0) >= 4900 || (r.ch || 0) > 14 ? '5GHz' : '2.4GHz';
}

export function securityLabel(r) {
  if (r.type === 'BLE') return '';
  const sec = String(r.auth || '').replace(/\[ESS\]/ig, '').replace(/^\[|\]$/g, '').trim();
  return !sec || /^open$/i.test(sec) ? 'OPEN' : sec.replace(/\]\[/g, ' ');
}

export function inBand(r, band) {
  if (band === 'ALL') return true;
  if (band === 'OPEN') return securityLabel(r).includes('OPEN');
  return bandOf(r) === band;
}
