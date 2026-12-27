/**
 * Studio helpers for the Demo Wardrive Generator: parameters, statistics, art
 * (SVG), geodata (KML / GeoJSON) and recipe files.
 *
 * Everything here describes GENERATED data. Every exporter writes the SYNTHETIC
 * marker into the file itself, and none of them takes an option to leave it out.
 */
import { generateDemoAps, SYNTHETIC_LABEL, SYNTHETIC_NOTICE } from './wardriveDemoGenerator.js';

/** Above this estimate the preview stops regenerating on every change. */
export const LIVE_LIMIT = 60000;
/** Above this estimate the browser tab would likely run out of memory. */
export const HARD_LIMIT = 1500000;
/** Networks drawn in SVG / PNG art (evenly sampled above this). */
export const ART_POINT_LIMIT = 6000;

export const WATERMARK = 'SYNTHETIC DEMO DATA · NOT A REAL SURVEY';

// Concrete colours: the same values draw the preview and the exported art, so a
// file looks like what was on screen whatever app theme was active.
export const PALETTES = {
  violet: { label: 'Ultraviolet', bg: '#0b0716', grid: '#2a2144', text: '#e9e3ff', route: '#8b5cf6', strong: '#c4b5fd', medium: '#a78bfa', weak: '#7c3aed', heat: '#8b5cf6' },
  signal: { label: 'Signal strength', bg: '#08111f', grid: '#1e293b', text: '#e2e8f0', route: '#38bdf8', strong: '#34d399', medium: '#fbbf24', weak: '#fb7185', heat: '#22d3ee' },
  blueprint: { label: 'Blueprint', bg: '#0b2447', grid: '#1d4278', text: '#dbeafe', route: '#bfdbfe', strong: '#ffffff', medium: '#bfdbfe', weak: '#60a5fa', heat: '#93c5fd' },
  ink: { label: 'Ink on paper', bg: '#f5f1e8', grid: '#ddd6c6', text: '#1f2937', route: '#6b7280', strong: '#111827', medium: '#4b5563', weak: '#9ca3af', heat: '#b45309' },
};

export const paletteFor = (id) => PALETTES[id] || PALETTES.violet;

/** Signal tiers used by the map, the art and the statistics alike. */
export function rssiTier(rssi) {
  if (rssi < -85) return 'weak';
  if (rssi < -75) return 'medium';
  return 'strong';
}

export function securityClass(auth = '') {
  if (auth.includes('EAP')) return 'Enterprise';
  const psk = auth.includes('PSK');
  const sae = auth.includes('SAE');
  if (psk && sae) return 'WPA2/WPA3';
  if (sae) return 'WPA3';
  if (psk) return 'WPA2';
  return 'Open';
}

export const SECURITY_CLASSES = ['WPA2', 'WPA2/WPA3', 'WPA3', 'Enterprise', 'Open'];

export function summarizeAps(aps = []) {
  const security = Object.fromEntries(SECURITY_CLASSES.map((k) => [k, 0]));
  const band = { '2.4 GHz': 0, '5 GHz': 0 };
  const signal = { strong: 0, medium: 0, weak: 0 };
  const channels = new Map();
  const ssids = new Set();
  for (const ap of aps) {
    security[securityClass(ap.auth)] += 1;
    band[ap.channel > 14 ? '5 GHz' : '2.4 GHz'] += 1;
    signal[rssiTier(ap.rssi)] += 1;
    channels.set(ap.channel, (channels.get(ap.channel) || 0) + 1);
    ssids.add(ap.ssid);
  }
  return {
    total: aps.length,
    uniqueSsids: ssids.size,
    security,
    band,
    signal,
    channels: [...channels.entries()].sort((a, b) => a[0] - b[0]),
  };
}

/** Evenly spaced sample that keeps the order, at most `max` items. */
export function sampleEvenly(items, max) {
  if (items.length <= max) return items;
  const out = new Array(max);
  for (let i = 0; i < max; i++) out[i] = items[Math.floor((i * items.length) / max)];
  return out;
}

/** Width × height in km of a generated dataset. */
export function footprintKm(bounds) {
  if (!bounds) return null;
  const mid = ((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180);
  return {
    width: (bounds.maxLon - bounds.minLon) * 111 * Math.cos(mid),
    height: (bounds.maxLat - bounds.minLat) * 111,
  };
}

/* ------------------------------------------------------------- parameters -- */

export const DEFAULT_PARAMS = {
  mode: 'text',
  text: 'KEPLER',
  ssidMode: 'isp_mix',
  latCenter: 32.25,
  lonCenter: -90.13,
  waypoints: [
    { lat: 36.095, lon: -115.176, label: 'Mandalay Bay' },
    { lat: 36.1147, lon: -115.1728, label: 'Bellagio' },
    { lat: 36.125, lon: -115.165, label: 'Venetian' },
    { lat: 36.1475, lon: -115.1555, label: 'Stratosphere' },
  ],
  snapToRoads: true,
  svgStrokes: [],
  svgName: null,
  rotationDeg: 0,
  svgScale: 1,
  flipH: false,
  flipV: false,
  densityUnit: 'km',
  apsPerUnit: 100,
  letterScale: 1,
  letterW: 0.04,
  letterH: 0.06,
  gap: 0.02,
  speedKmh: 50,
  startTime: '',
  useFixedSeed: true,
  seed: 42,
};

/**
 * The generator options for a parameter set. The preview, the Python exporter
 * and recipe files all go through here so they describe the same dataset.
 */
export function toGeneratorOptions(p, routeCoordinates = [], seed = p.seed) {
  const route = p.mode === 'route';
  const coords = routeCoordinates.length >= 2 ? routeCoordinates : p.waypoints.map((w) => [w.lon, w.lat]);
  const first = route && p.waypoints.length > 0 ? p.waypoints[0] : null;
  return {
    text: route ? p.text || 'ROUTE' : p.text,
    mode: p.mode,
    routeCoordinates: route ? coords : null,
    svgStrokes: p.mode === 'svg' ? p.svgStrokes : null,
    latCenter: first ? first.lat : Number(p.latCenter),
    lonCenter: first ? first.lon : Number(p.lonCenter),
    letterW: Number(p.letterW),
    letterH: Number(p.letterH),
    letterScale: Number(p.letterScale),
    gap: Number(p.gap),
    densityUnit: p.densityUnit,
    apsPerUnit: Number(p.apsPerUnit) || 100,
    speedKmh: Number(p.speedKmh),
    rotationDeg: Number(p.rotationDeg) || 0,
    svgScale: Number(p.svgScale) || 1,
    flipH: p.flipH,
    flipV: p.flipV,
    ssidMode: p.ssidMode,
    seed,
    ...(p.startTime ? { startTime: new Date(p.startTime) } : {}),
  };
}

/** Why the parameters cannot make a dataset yet, or '' when they can. */
export function missingInput(p) {
  if (p.mode === 'text' && !String(p.text).trim()) return 'Type a word to draw.';
  if (p.mode === 'svg' && p.svgStrokes.length === 0) return 'Load an SVG drawing to trace.';
  if (p.mode === 'route' && p.waypoints.length < 2) return 'Plot at least 2 waypoints on the map.';
  return '';
}

/**
 * Geometry only (no networks): the path the drive follows, its length and the
 * number of networks the density would produce. Cheap enough to run on every
 * keystroke.
 */
export function planDrive(p, routeCoordinates = []) {
  if (missingInput(p)) return { masterPath: [], lengthKm: 0, estimate: 0 };
  const res = generateDemoAps({ ...toGeneratorOptions(p, routeCoordinates), apsPerUnit: 0.0000001 });
  const perKm = (Number(p.apsPerUnit) || 100) / (p.densityUnit === 'mile' ? 1.609344 : 1);
  return {
    masterPath: res.masterPath,
    lengthKm: res.totalPathLengthKm,
    estimate: Math.round(res.totalPathLengthKm * perKm),
  };
}

/* ------------------------------------------------------------------ recipe -- */

export const RECIPE_KIND = 'synth-map-recipe';

/** A recipe holds parameters (not rows): loading it rebuilds the same dataset. */
export function serializeRecipe(p, { seed = p.seed, routeCoordinates = [] } = {}) {
  const params = { ...p, seed, useFixedSeed: true };
  return JSON.stringify({
    kind: RECIPE_KIND,
    version: 1,
    synthetic: true,
    notice: SYNTHETIC_NOTICE,
    params,
    routeCoordinates: p.mode === 'route' ? routeCoordinates : [],
  }, null, 2);
}

const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n));

const RULES = {
  mode: (v) => ['text', 'route', 'svg'].includes(v),
  text: (v) => typeof v === 'string' && v.length <= 200,
  ssidMode: (v) => ['isp_mix', 'xfinity', 'att', 'spectrum', 'prefix'].includes(v),
  latCenter: (v) => isNum(v, -85, 85),
  lonCenter: (v) => isNum(v, -180, 180),
  waypoints: (v) => Array.isArray(v) && v.length <= 200 && v.every((w) => w && isNum(w.lat, -85, 85) && isNum(w.lon, -180, 180)),
  snapToRoads: (v) => typeof v === 'boolean',
  svgStrokes: (v) => Array.isArray(v) && v.length <= 20000 && v.every((s) => Array.isArray(s) && s.every(isPair)),
  svgName: (v) => v === null || (typeof v === 'string' && v.length <= 200),
  rotationDeg: (v) => isNum(v, -360, 360),
  svgScale: (v) => isNum(v, 0.05, 50),
  flipH: (v) => typeof v === 'boolean',
  flipV: (v) => typeof v === 'boolean',
  densityUnit: (v) => v === 'km' || v === 'mile',
  apsPerUnit: (v) => isNum(v, 1, 100000),
  letterScale: (v) => isNum(v, 0.05, 200),
  letterW: (v) => isNum(v, 0.0001, 5),
  letterH: (v) => isNum(v, 0.0001, 5),
  gap: (v) => isNum(v, 0, 5),
  speedKmh: (v) => isNum(v, 0.1, 2000),
  startTime: (v) => typeof v === 'string' && (v === '' || !Number.isNaN(new Date(v).getTime())),
  useFixedSeed: (v) => typeof v === 'boolean',
  seed: (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff,
};

/** Returns { params, routeCoordinates } or throws an Error that says where it is wrong. */
export function parseRecipe(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (e) {
    throw new Error(`Not valid JSON: ${e.message}`);
  }
  if (data?.kind !== RECIPE_KIND || !data.params || typeof data.params !== 'object') {
    throw new Error(`Not a recipe file: expected "kind": "${RECIPE_KIND}" with a "params" object.`);
  }
  const params = { ...DEFAULT_PARAMS };
  for (const [key, ok] of Object.entries(RULES)) {
    if (data.params[key] === undefined) continue;
    if (!ok(data.params[key])) throw new Error(`Recipe field "params.${key}" is out of range or the wrong type.`);
    params[key] = data.params[key];
  }
  const coords = data.routeCoordinates ?? [];
  if (!Array.isArray(coords) || coords.length > 100000 || !coords.every(isPair)) {
    throw new Error('Recipe field "routeCoordinates" must be a list of [lon, lat] pairs.');
  }
  return { params, routeCoordinates: coords };
}

/* ----------------------------------------------------------------- geodata -- */

const lineOf = (path) => sampleEvenly(path, 20000).map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);

export function buildGeoJson(result) {
  const features = result.aps.map((ap) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [ap.lon, ap.lat] },
    properties: {
      synthetic: true,
      marker: SYNTHETIC_LABEL,
      ssid: ap.ssid,
      mac: ap.mac,
      auth: ap.auth,
      channel: ap.channel,
      rssi: ap.rssi,
      first_seen: ap.first_seen,
    },
  }));
  if (result.masterPath.length > 1) {
    features.unshift({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: lineOf(result.masterPath) },
      properties: { synthetic: true, marker: SYNTHETIC_LABEL, name: 'SYNTHETIC drive track' },
    });
  }
  return JSON.stringify({ type: 'FeatureCollection', name: 'SYNTHETIC demo data', synthetic: true, notice: SYNTHETIC_NOTICE, features });
}

export const escapeXml = (v) => String(v)
  // Control characters are not allowed in XML 1.0 at all.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export function buildKml(result) {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    '<Document>',
    '<name>SYNTHETIC demo data</name>',
    `<description>${escapeXml(SYNTHETIC_NOTICE)}</description>`,
  ];
  if (result.masterPath.length > 1) {
    const coords = lineOf(result.masterPath).map(([lon, lat]) => `${lon},${lat},0`).join(' ');
    out.push(`<Placemark><name>SYNTHETIC drive track</name><LineString><coordinates>${coords}</coordinates></LineString></Placemark>`);
  }
  for (const ap of result.aps) {
    out.push(
      `<Placemark><name>${escapeXml(ap.ssid)} [SYNTHETIC]</name>`
      + `<description>SYNTHETIC ${escapeXml(`${ap.mac} ${ap.auth} ch ${ap.channel} ${ap.rssi} dBm ${ap.first_seen}`)}</description>`
      + `<Point><coordinates>${ap.lon},${ap.lat},0</coordinates></Point></Placemark>`
    );
  }
  out.push('</Document>', '</kml>');
  return out.join('\n');
}

/* --------------------------------------------------------------------- art -- */

/**
 * Vector art of the dataset with the chosen layers and palette. The watermark is
 * drawn into the picture, so PNG renders of it carry the label too.
 */
export function buildArtSvg(result, { layers = { route: true, networks: true }, palette = 'violet' } = {}) {
  const c = paletteFor(palette);
  const path = sampleEvenly(result.masterPath || [], 20000);
  const points = sampleEvenly(result.aps || [], ART_POINT_LIMIT);
  const all = path.length ? path : points.map((a) => [a.lon, a.lat]);

  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (const [x, y] of all) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) { minX = 0; maxX = 1; minY = 0; maxY = 1; }

  const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180) || 1;
  const spanX = Math.max((maxX - minX) * kx, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const W = 1600;
  const pad = 110;
  const H = Math.round(Math.min(1600, Math.max(640, ((W - 2 * pad) * spanY) / spanX + 2 * pad)));
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const ox = (W - spanX * scale) / 2;
  const oy = (H - spanY * scale) / 2;
  const px = (lon) => (ox + (lon - minX) * kx * scale).toFixed(1);
  const py = (lat) => (oy + (maxY - lat) * scale).toFixed(1);

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-synthetic="true" font-family="monospace">`,
    `<title>SYNTHETIC demo data map art</title>`,
    `<desc>${escapeXml(SYNTHETIC_NOTICE)}</desc>`,
    `<rect width="${W}" height="${H}" fill="${c.bg}"/>`,
  ];
  const grid = [];
  for (let x = 80; x < W; x += 80) grid.push(`M${x} 0V${H}`);
  for (let y = 80; y < H; y += 80) grid.push(`M0 ${y}H${W}`);
  out.push(`<path d="${grid.join('')}" stroke="${c.grid}" stroke-width="1" fill="none"/>`);

  if (layers.heat) {
    out.push(`<g data-layer="heat" fill="${c.heat}" fill-opacity="0.05">`);
    for (const a of sampleEvenly(points, 1500)) out.push(`<circle cx="${px(a.lon)}" cy="${py(a.lat)}" r="34"/>`);
    out.push('</g>');
  }
  if (layers.route && path.length > 1) {
    out.push(`<polyline data-layer="route" points="${path.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')}" fill="none" stroke="${c.route}" stroke-width="3" stroke-opacity="0.65" stroke-linejoin="round" stroke-linecap="round"/>`);
  }
  if (layers.networks) {
    out.push('<g data-layer="networks">');
    for (const a of points) out.push(`<circle cx="${px(a.lon)}" cy="${py(a.lat)}" r="4" fill="${c[rssiTier(a.rssi)]}"/>`);
    out.push('</g>');
  }
  if (layers.labels) {
    out.push(`<g data-layer="labels" fill="${c.text}" font-size="16">`);
    for (const a of sampleEvenly(points, 24)) out.push(`<text x="${Number(px(a.lon)) + 8}" y="${Number(py(a.lat)) - 8}">${escapeXml(a.ssid)}</text>`);
    out.push('</g>');
  }

  out.push(
    `<text x="${W / 2}" y="${H / 2}" fill="${c.text}" fill-opacity="0.09" font-size="190" font-weight="bold" text-anchor="middle" dominant-baseline="middle" transform="rotate(-16 ${W / 2} ${H / 2})">${SYNTHETIC_LABEL}</text>`,
    `<g fill="${c.text}" font-size="22" font-weight="bold">`,
    `<text x="32" y="44">${WATERMARK}</text>`,
    `<text x="${W - 32}" y="${H - 28}" text-anchor="end">${(result.aps || []).length.toLocaleString('en-US')} generated networks · ${(result.totalPathLengthKm || 0).toFixed(1)} km</text>`,
    '</g>',
    '</svg>',
  );
  return out.join('\n');
}
