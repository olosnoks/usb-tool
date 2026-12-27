/**
 * Sample receiver for the GPS & Wardrive Suite. Everything here is made up: a short
 * NMEA track in the empty South Pacific (near Point Nemo), invented satellites,
 * invented networks with locally administered addresses. Deterministic.
 */
import { createGnssSplitter, ingest, createReceiver, withChecksum } from '../../utils/wardriveGnss';
import { buildUbxPacket } from '../../utils/ubxProtocol';

export const SAMPLE_EPOCHS = 60;
export const SAMPLE_PRIMED = 45;
export const SAMPLE_START_MS = Date.UTC(2026, 0, 15, 12, 0, 0);

const LAT0 = -48.876;
const LON0 = -123.393;

const two = (n) => String(n).padStart(2, '0');
function ddmm(value, degDigits) {
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  return `${String(deg).padStart(degDigits, '0')}${((abs - deg) * 60).toFixed(4).padStart(7, '0')}`;
}

/** [number, elevation, azimuth, C/N0, used] per talker. */
const SKY = {
  GP: [[5, 71, 42, 46, 1], [13, 54, 298, 43, 1], [15, 33, 121, 38, 1], [18, 22, 205, 31, 1], [23, 47, 164, 41, 1], [24, 12, 333, 24, 0], [29, 8, 78, 0, 0]],
  GL: [[66, 63, 251, 40, 1], [75, 29, 34, 35, 1], [76, 41, 98, 37, 1], [82, 9, 188, 19, 0]],
  GA: [[3, 58, 210, 44, 1], [8, 37, 312, 39, 1], [13, 18, 61, 28, 0]],
  GB: [[7, 45, 140, 36, 1], [10, 26, 265, 30, 0]]
};

const NETWORKS = [
  [1, 'Example-Lighthouse', -48, 6, 'WPA2'], [2, 'Demo Harbor Guest', -67, 1, 'OPEN'], [3, 'sample-buoy-04', -71, 11, 'WPA2'],
  [4, 'Placeholder-5G', -58, 36, 'WPA3'], [5, 'Kelp Research (demo)', -80, 149, 'WPA2'], [6, 'example-vessel', -63, 44, 'WPA2'],
  [7, 'Test Net, "quoted"', -74, 6, 'WPA'], [8, 'Demo-Weather-Station', -55, 11, 'WPA2']
];

function gsvLines(talker, sats, epoch) {
  const total = Math.ceil(sats.length / 4);
  const lines = [];
  for (let m = 0; m < total; m++) {
    const body = sats.slice(m * 4, m * 4 + 4)
      .map(([prn, el, az, snr], i) => `${two(prn)},${two(el)},${String(az).padStart(3, '0')},${snr ? two(snr + ((epoch + i + m) % 3) - 1) : ''}`)
      .join(',');
    lines.push(withChecksum(`${talker}GSV,${total},${m + 1},${two(sats.length)},${body}`));
  }
  return lines;
}

/** The NMEA sentences of one second of the sample drive. */
export function sampleEpoch(i) {
  const lat = LAT0 + i * 0.00012 + Math.sin(i / 9) * 0.0006;
  const lon = LON0 + i * 0.00021;
  const t = new Date(SAMPLE_START_MS + i * 1000);
  const time = `${two(t.getUTCHours())}${two(t.getUTCMinutes())}${two(t.getUTCSeconds())}.00`;
  const pos = `${ddmm(lat, 2)},S,${ddmm(lon, 3)},W`;
  const speed = (11.4 + Math.sin(i / 5) * 1.3).toFixed(1);
  const course = (48 + Math.cos(i / 9) * 14).toFixed(1);
  const used = (talker) => SKY[talker].filter((s) => s[4]).map((s) => two(s[0]));
  const gsa = (talker, system) => {
    const ids = used(talker);
    while (ids.length < 12) ids.push('');
    return withChecksum(`GNGSA,A,3,${ids.join(',')},1.6,0.9,1.3,${system}`);
  };
  const lines = [
    withChecksum(`GNRMC,${time},A,${pos},${speed},${course},150126,,,A`),
    withChecksum(`GNGGA,${time},${pos},1,${two(Object.values(SKY).flat().filter((s) => s[4]).length)},0.9,${(3.2 + Math.sin(i / 7)).toFixed(1)},M,0.0,M,,`),
    gsa('GP', 1), gsa('GL', 2), gsa('GA', 3), gsa('GB', 4),
    ...Object.entries(SKY).flatMap(([talker, sats]) => gsvLines(talker, sats, i))
  ];
  // A damaged sentence every so often, so the checksum column has something to show.
  if (i % 20 === 7) lines.push(lines[1].replace(/\*..$/, '*00'));
  // Invented networks heard along the way.
  if (i % 4 === 1) {
    const n = NETWORKS[((i - 1) / 4) % NETWORKS.length];
    lines.push(JSON.stringify({ bssid: `02:00:5E:00:00:${two(n[0])}`, ssid: n[1], rssi: n[2], channel: n[3], auth: n[4], src: 'piglet', time }));
  }
  return lines;
}

function monVer() {
  const field = (s, n) => Array.from({ length: n }, (_, i) => s.charCodeAt(i) || 0);
  return buildUbxPacket(0x0A, 0x04, [...field('SAMPLE FW 0.00', 30), ...field('00000000', 10), ...field('PROTVER=00.00', 30), ...field('MOD=SAMPLE-RECEIVER', 30)]);
}

function ack(cls, id) {
  return buildUbxPacket(0x05, 0x01, [cls, id]);
}

/** Receiver state after replaying one epoch on top of `rx`. */
export function replaySample(rx, i) {
  const splitter = createGnssSplitter();
  const items = splitter.push(sampleEpoch(i).join('\r\n') + '\r\n');
  if (i === 0) items.unshift(...splitter.push(monVer()), ...splitter.push(ack(0x06, 0x08)), ...splitter.push(ack(0x06, 0x01)));
  return ingest(rx, items, { now: SAMPLE_START_MS + i * 1000 });
}

/** The sample state with the first `epochs` seconds already received. */
export function sampleReceiver(epochs = SAMPLE_PRIMED) {
  let rx = createReceiver();
  for (let i = 0; i < epochs; i++) rx = replaySample(rx, i);
  return rx;
}
