// Sample survey for the Wi-Fi Monitor. Every network is made up: SSIDs are
// "Example-…", MAC addresses are locally administered (02:…) and the positions
// are an arbitrary point. Beacons are built as real 802.11 bytes and decoded by
// the same parser the live survey uses. Deterministic: no clocks, no randomness.
import { parse80211Frame } from '../../utils/wifiParser';
import { apDescriptorFields, appendSignal } from '../../utils/alfaView';

export const SAMPLE_START = Date.UTC(2026, 0, 15, 14, 0, 0);
export const SAMPLE_SECONDS = 180;
const VENDOR = 'Locally administered';

const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));
const el = (id, data) => [id, data.length, ...data];
const macBytes = (mac) => mac.split(':').map((h) => parseInt(h, 16));
const rsnSuite = (type) => [0x00, 0x0f, 0xac, type];
const rsn = (akms, mfp = 0) => el(48, [1, 0, ...rsnSuite(4), 1, 0, ...rsnSuite(4), akms.length, 0, ...akms.flatMap(rsnSuite), mfp, 0]);
const SECURITY = {
  open: [],
  wep: [],
  wpa2: rsn([2]),
  eap: rsn([1], 0x40),
  mixed: rsn([2, 8], 0x40),
  wpa3: rsn([8], 0xc0),
  wpa: el(221, [0x00, 0x50, 0xf2, 0x01, 0x01, 0x00, 0x00, 0x50, 0xf2, 0x02])
};

/** A radiotap-wrapped beacon for one sample network. */
export function sampleBeacon(n) {
  const five = n.channel > 14;
  const privacy = n.sec === 'open' ? 0 : 0x10;
  const body = [
    ...el(0, n.ssid ? ascii(n.ssid) : []),
    ...el(1, five ? [0x8c, 0x12, 0x98, 0x24, 0xb0, 0x48, 0x60, 0x6c] : [0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24]),
    ...(five ? [] : el(3, [n.channel])),
    ...el(5, [0, n.dtim || 1, 0, 0]),
    ...el(7, [...ascii('US'), 0x20, five ? 36 : 1, five ? 4 : 11, 23]),
    ...(n.load ? el(11, [n.load[0], 0, n.load[1], 0, 0]) : []),
    ...SECURITY[n.sec],
    ...el(45, [0x2e, 0x00, ...Array(24).fill(0)]),
    ...el(61, [n.channel, five ? 0x05 : 0x00, ...Array(20).fill(0)]),
    ...(n.roam ? [...el(54, [0x1a, 0x2b, 0x00]), ...el(70, [0x72, 0x00, 0x00, 0x00, 0x00]), ...el(127, [0x04, 0x00, 0x08, 0x02])] : []),
    ...(five ? el(192, [1, n.channel + 6, 0, 0, 0]) : []),
    ...(n.ax ? [...el(255, [35, ...Array(17).fill(0)]), ...el(255, [36, 0, 0, 0, n.colour || 7, 0, 0])] : []),
    ...el(221, [0x00, 0x50, 0xf2, 0x02, 0x01, 0x01, 0x00])
  ];
  const freq = n.channel === 14 ? 2484 : five ? 5000 + n.channel * 5 : 2407 + n.channel * 5;
  const radiotap = [0, 0, 14, 0, 0x68, 0, 0, 0, freq & 255, freq >> 8, 0, 0, 256 + n.rssi, 256 - 95];
  const header = [0x80, 0, 0, 0, ...Array(6).fill(255), ...macBytes(n.bssid), ...macBytes(n.bssid), 0x10, 0];
  return Uint8Array.from([...radiotap, ...header, ...Array(8).fill(0), 0x64, 0x00, 0x01 | privacy, 0x04, ...body]);
}

export const SAMPLE_NETWORKS = [
  { bssid: '02:00:5E:1A:00:01', ssid: 'Example-Cafe', channel: 6, rssi: -46, sec: 'wpa2', pkts: 2140, ax: true, load: [9, 96], at: [0, 0] },
  { bssid: '02:00:5E:2B:00:02', ssid: 'Example-Guest', channel: 1, rssi: -58, sec: 'open', pkts: 610, load: [3, 41], at: [2, 1] },
  { bssid: '02:00:5E:3C:00:03', ssid: 'Example-Home', channel: 11, rssi: -67, sec: 'mixed', pkts: 388, roam: true, at: [4, 3] },
  { bssid: '02:00:5E:4D:00:04', ssid: 'Example-Office', channel: 36, rssi: -52, sec: 'wpa3', pkts: 1720, ax: true, roam: true, colour: 12, at: [1, 4] },
  { bssid: '02:00:5E:4D:00:05', ssid: 'Example-Office', channel: 44, rssi: -71, sec: 'wpa3', pkts: 455, ax: true, roam: true, colour: 23, at: [3, 6] },
  { bssid: '02:00:5E:5E:00:06', ssid: 'Example-Printer', channel: 6, rssi: -74, sec: 'wpa2', pkts: 97, at: [5, 2] },
  { bssid: '02:00:5E:6F:00:07', ssid: '', channel: 3, rssi: -79, sec: 'wpa2', pkts: 64, at: [6, 5] },
  { bssid: '02:00:5E:71:00:08', ssid: 'Example-Lab', channel: 149, rssi: -63, sec: 'eap', pkts: 240, ax: true, at: [2, 7] },
  { bssid: '02:00:5E:82:00:09', ssid: 'Example-Legacy', channel: 11, rssi: -82, sec: 'wpa', pkts: 41, at: null },
  { bssid: '02:00:5E:93:00:0A', ssid: 'Example-Warehouse', channel: 1, rssi: -86, sec: 'wep', pkts: 23, at: [7, 7] }
];

const SAMPLE_STATIONS = [
  { mac: '02:00:5E:C0:00:01', ap: 0, rssi: -51, pkts: 640, probes: ['Example-Cafe'] },
  { mac: '02:00:5E:C0:00:02', ap: 0, rssi: -69, pkts: 118, probes: ['Example-Cafe', 'Example-Home'] },
  { mac: '02:00:5E:C0:00:03', ap: 3, rssi: -57, pkts: 905, probes: ['Example-Office'] },
  { mac: '02:00:5E:C0:00:04', ap: null, rssi: -77, pkts: 9, probes: ['Example-Airport'] }
];

/** A repeatable wobble of a few dB around `base`. */
const wobble = (base, seed, t) => Math.round(base + 4 * Math.sin((t + seed * 13) / 11) + 2 * Math.sin((t + seed * 7) / 3));

function series(base, seed, from = 0) {
  let out = [];
  for (let t = from; t <= SAMPLE_SECONDS; t += 2) out = appendSignal(out, SAMPLE_START + t * 1000, wobble(base, seed, t));
  return out;
}

const clock = (ms) => new Date(ms).toISOString().slice(11, 23);
const gps = (at) => (at ? { latitude: 10.0005 + at[0] * 0.00021, longitude: -140.001 + at[1] * 0.00027, accuracy: 6, altitude: 12 } : { latitude: null, longitude: null, accuracy: null, altitude: null });

/** The whole sample survey: { devices, clients, channelStats, frames, hexLog }. */
export function createSampleSurvey() {
  const devices = {};
  const frames = [];
  const channelStats = {};
  SAMPLE_NETWORKS.forEach((n, i) => {
    const frame = parse80211Frame(sampleBeacon(n));
    const signalSeries = series(n.rssi, i, i * 3);
    const last = signalSeries[signalSeries.length - 1];
    const first = SAMPLE_START + i * 3000;
    const rssi = last[1];
    devices[n.bssid] = {
      bssid: n.bssid,
      ssid: frame.ssid,
      ...apDescriptorFields(null, frame),
      beaconCount: Math.round(n.pkts * 0.7),
      isMixedMode: frame.isMixedMode,
      isWifi6: frame.isWifi6,
      heCapabilities: frame.heCapabilities,
      bssColor: frame.bssColor,
      bssColorDisabled: frame.bssColorDisabled,
      roaming: frame.roaming,
      mfp: frame.mfp,
      isMfpCapable: frame.isMfpCapable,
      isMfpRequired: frame.isMfpRequired,
      originalHidden: !n.ssid,
      channel: frame.channel,
      rssi,
      noiseFloor: -95,
      snr: rssi + 95,
      rssiHistory: signalSeries.slice(-15).map((p) => p[1]),
      signalSeries,
      bestRssi: n.at ? Math.max(...signalSeries.map((p) => p[1])) : null,
      ...gps(n.at),
      packetCount: n.pkts,
      vendor: VENDOR,
      type: 'Beacon',
      firstSeen: clock(first),
      firstSeenTimestamp: first,
      lastSeen: clock(last[0]),
      lastSeenTimestamp: last[0],
      ipAddress: null
    };
    channelStats[frame.channel] = (channelStats[frame.channel] || 0) + n.pkts;
    frames.push({ ...frame, vendor: VENDOR, timestamp: clock(last[0]), lastSeen: clock(last[0]), rssi });
  });

  const clients = {};
  SAMPLE_STATIONS.forEach((c, i) => {
    const signalSeries = series(c.rssi, i + 11, 10 + i * 9);
    const last = signalSeries[signalSeries.length - 1];
    const first = SAMPLE_START + (10 + i * 9) * 1000;
    clients[c.mac] = {
      clientMac: c.mac,
      bssid: c.ap == null ? 'Probing / Unassociated' : SAMPLE_NETWORKS[c.ap].bssid,
      rssi: last[1],
      noiseFloor: -95,
      snr: last[1] + 95,
      rssiHistory: signalSeries.slice(-15).map((p) => p[1]),
      signalSeries,
      channel: c.ap == null ? 1 : SAMPLE_NETWORKS[c.ap].channel,
      packetCount: c.pkts,
      vendor: VENDOR,
      probedSsid: c.probes[0],
      probedSsids: c.probes,
      isProbing: true,
      tagSequence: [],
      signature: null,
      firstSeen: clock(first),
      firstSeenTimestamp: first,
      lastSeen: clock(last[0]),
      lastSeenTimestamp: last[0]
    };
  });

  const hexLog = frames.map((f) => `[${f.timestamp}] CH ${f.channel} | ${f.type} | RSSI: ${f.rssi}dBm | BSSID: ${f.bssid}`);
  return { devices, clients, channelStats, frames, hexLog };
}
