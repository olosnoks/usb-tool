// Pure view helpers for the Wi-Fi Monitor: status lamp, sorting and filtering,
// signal history, channel occupancy, beacon element decoding and table CSV.
import { escapeCsv, channelToFrequency, toEpochMs } from './wardrivingExporter';

export function alfaLamp({ sample, lost, replaying, connected, monitoring, paused }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'Adapter unplugged' };
  if (replaying) return { state: 'busy', label: 'Replaying capture' };
  if (monitoring) return paused ? { state: 'idle', label: 'Paused' } : { state: 'busy', label: 'Surveying' };
  if (connected) return { state: 'ready', label: 'Adapter ready' };
  return { state: 'offline', label: 'No adapter' };
}

/** True when a USB disconnect event is about the adapter behind `radio`. */
export function isSameUsbDevice(radio, gone) {
  if (!radio || !gone) return false;
  if (radio.device) return radio.device === gone;
  const vid = radio.vendorId;
  return vid != null && vid === gone.vendorId && radio.productId === gone.productId;
}

export const bandOf = (channel) => {
  const ch = Number(channel);
  if (!ch) return '';
  return ch <= 14 ? '2.4' : '5';
};

export const securityLabel = (ap) => ap?.security || '—';

/** 0..100 bar width for an RSSI between -95 and -30 dBm. */
export const signalPercent = (rssi) =>
  Number.isFinite(rssi) ? Math.round(Math.max(0, Math.min(1, (rssi + 95) / 65)) * 100) : 0;

export function clockTime(value) {
  if (typeof value === 'number' && value > 0) {
    const d = new Date(value);
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return typeof value === 'string' && value ? value.split('.')[0] : '—';
}

/* ---------- sorting and filtering ---------- */

const text = (v) => String(v || '').toLowerCase();
const SORT_KEYS = {
  rssi: (d) => d.rssi ?? -200,
  ssid: (d) => text(d.ssid),
  bssid: (d) => text(d.bssid),
  vendor: (d) => text(d.vendor),
  channel: (d) => Number(d.channel) || 0,
  security: (d) => text(d.security),
  beacons: (d) => d.beaconCount || 0,
  packets: (d) => d.packetCount || 0,
  snr: (d) => d.snr ?? -200,
  first: (d) => d.firstSeenTimestamp || 0,
  seen: (d) => d.lastSeenTimestamp || toEpochMs(d.lastSeen) || 0
};

/** Sort a copy of `list` by "<key>-asc" or "<key>-desc". */
export function sortNetworks(list, sortBy = 'rssi-desc') {
  const [key, dir] = String(sortBy).split('-');
  const get = SORT_KEYS[key] || SORT_KEYS.rssi;
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (x < y) return -sign;
    if (x > y) return sign;
    return text(a.bssid || a.clientMac).localeCompare(text(b.bssid || b.clientMac));
  });
}

/** Header click: same column flips; a new column starts descending for numbers, ascending for text. */
export function nextSort(current, key) {
  const [k, dir] = String(current).split('-');
  if (k === key) return `${key}-${dir === 'asc' ? 'desc' : 'asc'}`;
  return `${key}-${['ssid', 'bssid', 'vendor', 'security', 'channel'].includes(key) ? 'asc' : 'desc'}`;
}

export const SECURITY_FILTERS = [
  ['all', 'Any security'],
  ['open', 'Open'],
  ['wep', 'WEP'],
  ['wpa2', 'WPA / WPA2'],
  ['wpa3', 'WPA3']
];

export function matchesFilters(ap, { band = 'all', security = 'all' } = {}) {
  if (band !== 'all' && bandOf(ap.channel) !== band) return false;
  const s = ap.security || '';
  if (security === 'open') return s === 'Open';
  if (security === 'wep') return s === 'WEP';
  if (security === 'wpa3') return /WPA3/.test(s);
  if (security === 'wpa2') return /^WPA(2|$)|WPA2/.test(s);
  return true;
}

/* ---------- what a frame may change on an AP record ---------- */

export const isDescriptorFrame = (frame) => frame?.type === 'Beacon' || frame?.type === 'Probe Resp';

/**
 * Fields only a beacon or probe response may set. Data, authentication and
 * association frames carry no security elements, so they must not overwrite
 * what a beacon advertised.
 */
export function apDescriptorFields(existing, frame) {
  const beaconCount = (existing?.beaconCount || 0) + (frame?.type === 'Beacon' ? 1 : 0);
  if (!isDescriptorFrame(frame)) {
    return {
      security: existing?.security ?? null,
      beaconCount,
      elements: existing?.elements || null,
      beaconInterval: existing?.beaconInterval ?? null,
      capInfo: existing?.capInfo ?? null
    };
  }
  return {
    security: frame.security || existing?.security || null,
    beaconCount,
    elements: frame.elements?.length ? frame.elements : existing?.elements || null,
    beaconInterval: frame.beaconInterval ?? existing?.beaconInterval ?? null,
    capInfo: frame.capInfo ?? existing?.capInfo ?? null
  };
}

/** Whether the access point itself sent the frame (its signal is only then the AP's). */
export const transmittedByAp = (frame) => !frame?.sourceMac || frame.sourceMac === frame.bssid;

/* ---------- signal over time ---------- */

export const SIGNAL_POINTS = 300;

/** Append [time, rssi] at most once a second (keeping the strongest of that second). */
export function appendSignal(series, time, rssi) {
  const list = series || [];
  if (!Number.isFinite(rssi) || !Number.isFinite(time)) return list;
  const last = list[list.length - 1];
  if (last && time - last[0] < 1000) {
    return rssi > last[1] ? [...list.slice(0, -1), [last[0], rssi]] : list;
  }
  return [...list, [time, rssi]].slice(-SIGNAL_POINTS);
}

/* ---------- channel occupancy ---------- */

/** APs of one band that have a channel and a signal, weakest first (drawn back to front). */
export function occupancy(devices, band) {
  return Object.values(devices || {})
    .filter((d) => bandOf(d.channel) === band && Number.isFinite(d.rssi))
    .sort((a, b) => a.rssi - b.rssi);
}

/** AP count per channel. */
export function apsPerChannel(devices) {
  const out = {};
  for (const d of Object.values(devices || {})) {
    if (d.channel) out[d.channel] = (out[d.channel] || 0) + 1;
  }
  return out;
}

/* ---------- beacon element decoding ---------- */

const bytesOf = (hex) => (hex.match(/../g) || []).map((h) => parseInt(h, 16));
const ascii = (bytes) => bytes.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
const le16 = (b, i) => (b[i] || 0) | ((b[i + 1] || 0) << 8);

const CIPHERS = { 1: 'WEP-40', 2: 'TKIP', 4: 'CCMP-128', 5: 'WEP-104', 6: 'BIP', 8: 'GCMP-128', 9: 'GCMP-256', 10: 'CCMP-256' };
const AKMS = { 1: '802.1X', 2: 'PSK', 3: 'FT-802.1X', 4: 'FT-PSK', 5: '802.1X-SHA256', 6: 'PSK-SHA256', 8: 'SAE', 9: 'FT-SAE', 12: 'Suite-B-192', 18: 'OWE' };

function decodeRsn(b) {
  if (b.length < 8) return 'Truncated';
  const parts = [`group ${CIPHERS[b[5]] || b[5]}`];
  let p = 6;
  const suites = (names) => {
    const n = le16(b, p);
    p += 2;
    const out = [];
    for (let i = 0; i < n && p + 4 <= b.length; i += 1, p += 4) out.push(names[b[p + 3]] || `type ${b[p + 3]}`);
    return out.join(' + ');
  };
  parts.push(`pairwise ${suites(CIPHERS)}`);
  if (p + 2 <= b.length) parts.push(`AKM ${suites(AKMS)}`);
  if (p + 2 <= b.length) {
    const cap = le16(b, p);
    parts.push(cap & 0x80 ? 'MFP required' : cap & 0x40 ? 'MFP capable' : 'no MFP');
  }
  return parts.join(', ');
}

function decodeVendor(b) {
  const oui = b.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join(':').toUpperCase();
  if (oui === '00:50:F2') {
    const kind = { 1: 'WPA (version 1)', 2: 'WMM / WME (QoS)', 4: 'Wi-Fi Protected Setup advertised' }[b[3]];
    if (kind) return kind;
  }
  if (oui === '50:6F:9A') return 'Wi-Fi Alliance';
  return `OUI ${oui}${b.length > 3 ? ` type ${b[3]}` : ''}`;
}

const rates = (b) => b.map((r) => `${(r & 0x7f) / 2}${r & 0x80 ? '*' : ''}`).join(' ') + ' Mb/s';

const NAMES = {
  0: 'SSID', 1: 'Supported rates', 3: 'DS parameter set', 5: 'Traffic indication map', 7: 'Country',
  11: 'BSS load', 32: 'Power constraint', 35: 'TPC report', 42: 'ERP information', 45: 'HT capabilities',
  48: 'RSN (WPA2/WPA3)', 50: 'Extended rates', 54: 'Mobility domain', 61: 'HT operation',
  70: 'RM capabilities', 127: 'Extended capabilities', 191: 'VHT capabilities', 192: 'VHT operation',
  221: 'Vendor specific', 255: 'Extension'
};

/** One element ({ id, data: hex }) as { id, name, value, hex }. Never throws. */
export function decodeElement(el) {
  const hex = typeof el?.data === 'string' ? el.data : '';
  const b = bytesOf(hex);
  const id = el?.id;
  let name = NAMES[id] || `Element ${id}`;
  let value = '';
  if (id === 0) value = !b.length || b.every((x) => x === 0) ? 'Hidden (empty)' : new TextDecoder().decode(Uint8Array.from(b));
  else if (id === 1 || id === 50) value = rates(b);
  else if (id === 3) value = `Channel ${b[0]}`;
  else if (id === 5) value = b.length >= 2 ? `DTIM count ${b[0]}, period ${b[1]}` : '';
  else if (id === 7) value = `${ascii(b.slice(0, 2))}${b.length >= 6 ? `, from ch ${b[3]}, ${b[4]} channels, max ${b[5]} dBm` : ''}`;
  else if (id === 11 && b.length >= 5) value = `${le16(b, 0)} stations, channel ${Math.round((b[2] / 255) * 100)}% busy`;
  else if (id === 32) value = `${b[0]} dB`;
  else if (id === 45) value = `802.11n, ${b[0] & 0x02 ? '20/40 MHz' : '20 MHz only'}`;
  else if (id === 48) value = decodeRsn(b);
  else if (id === 54) value = `802.11r, MDID ${hex.slice(0, 4)}`;
  else if (id === 61) value = `Primary channel ${b[0]}${b[1] & 0x03 ? `, secondary ${(b[1] & 0x03) === 1 ? 'above' : 'below'}` : ''}`;
  else if (id === 70) value = '802.11k radio measurement';
  else if (id === 127) value = b[2] & 0x08 ? '802.11v BSS transition' : `${b.length} octets`;
  else if (id === 191) value = '802.11ac';
  else if (id === 192) value = `Width ${['20/40', '80', '160', '80+80'][b[0]] || b[0]} MHz`;
  else if (id === 221) value = decodeVendor(b);
  else if (id === 255) {
    if (b[0] === 35) { name = 'HE capabilities'; value = '802.11ax'; }
    else if (b[0] === 36) { name = 'HE operation'; value = `BSS colour ${b.length > 4 ? b[4] & 0x3f : '?'}`; }
    else value = `Extension ${b[0]}`;
  }
  return { id, name, value: value || `${b.length} octet(s)`, hex };
}

export function capabilityText(capInfo) {
  if (capInfo == null) return '—';
  const flags = [capInfo & 1 ? 'ESS' : capInfo & 2 ? 'IBSS' : null, capInfo & 0x10 ? 'Privacy' : null, capInfo & 0x400 ? 'Short slot' : null];
  return `0x${capInfo.toString(16).padStart(4, '0')} ${flags.filter(Boolean).join(', ')}`.trim();
}

/* ---------- network table CSV ---------- */

const iso = (ms) => (ms ? new Date(ms).toISOString() : '');

export function buildNetworkCsv(list) {
  const head = 'SSID,BSSID,Vendor,Channel,Frequency_MHz,Band_GHz,Security,RSSI_dBm,SNR_dB,Beacons,Packets,FirstSeen_UTC,LastSeen_UTC,Latitude,Longitude';
  const rows = (list || []).map((d) => [
    escapeCsv(d.ssid || '', { neutralize: true }),
    escapeCsv(d.bssid),
    escapeCsv(d.vendor || '', { neutralize: true }),
    d.channel || '',
    channelToFrequency(d.channel) || '',
    bandOf(d.channel),
    escapeCsv(d.security || ''),
    d.rssi ?? '',
    d.snr ?? '',
    d.beaconCount ?? '',
    d.packetCount ?? '',
    iso(d.firstSeenTimestamp),
    iso(d.lastSeenTimestamp),
    d.latitude ?? '',
    d.longitude ?? ''
  ].join(','));
  return [head, ...rows].join('\r\n') + '\r\n';
}
