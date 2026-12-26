// Built-in EXAMPLE data for the Packet & Protocol Lab. Nothing here was captured:
// the frames are assembled below with correct lengths and checksums, using
// locally administered MACs, documentation IP ranges and example.com names.
import { crc16Modbus, crc32, internetChecksum } from '../../utils/packetDissect.js';

const flat = (a) => a.flatMap((x) => (typeof x === 'number' ? [x] : flat([...x])));
const bytes = (...a) => Uint8Array.from(flat(a));
const text = (s) => [...new TextEncoder().encode(s)];
const be16 = (v) => [(v >> 8) & 255, v & 255];
const be32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const le16 = (v) => [v & 255, (v >> 8) & 255];
const le32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

const AP = [0x02, 0x00, 0x5e, 0x10, 0x00, 0x01];
const STA = [0x02, 0x00, 0x5e, 0x10, 0x00, 0x42];
const ALL = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const HOST = [192, 0, 2, 10];
const SERVER = [198, 51, 100, 7];
const RESOLVER = [192, 0, 2, 53];

/** Radiotap (flags: FCS included, rate, channel, signal) + 802.11 body + FCS. */
function air(rssi, body) {
  const frame = flat([body]);
  return bytes(0, 0, 15, 0, le32(0x2e), 0x10, 2, le16(2437), le16(0x00a0), rssi & 255, frame, le32(crc32(frame)));
}
const header = (fc0, fc1, a1, a2, a3, seq) => [fc0, fc1, 0x3a, 0x01, ...a1, ...a2, ...a3, ...le16(seq << 4)];
const ie = (id, body) => [id, body.length, ...body];
const RSN = ie(48, flat([le16(1), 0, 0x0f, 0xac, 4, le16(1), 0, 0x0f, 0xac, 4, le16(1), 0, 0x0f, 0xac, 2, le16(0x0080)]));
const RATES = ie(1, [0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24]);
const SSID = ie(0, text('Example-Lab'));

const beacon = air(-48, [header(0x80, 0, ALL, AP, AP, 100), le32(0x0012d687), le32(0), le16(100), le16(0x0411), SSID, RATES, ie(3, [6]), RSN]);
const probeReq = air(-61, [header(0x40, 0, ALL, STA, ALL, 7), ie(0, []), RATES]);
const probeResp = air(-49, [header(0x50, 0, STA, AP, AP, 101), le32(0x0012d9f0), le32(0), le16(100), le16(0x0411), SSID, RATES, ie(3, [6]), RSN]);

const filler = (seed, n) => Array.from({ length: n }, (_, i) => (seed + i * 7) & 255);
function eapol(n, keyInfo, nonce, mic, data = []) {
  const body = flat([2, be16(keyInfo), be16(n === 1 || n === 3 ? 16 : 0), 0, 0, 0, 0, 0, 0, 0, n < 3 ? 1 : 2,
    nonce, new Array(16).fill(0), new Array(8).fill(0), new Array(8).fill(0), mic, be16(data.length), data]);
  return flat([0xaa, 0xaa, 3, 0, 0, 0, 0x88, 0x8e, 2, 3, be16(body.length), body]);
}
const ZERO16 = new Array(16).fill(0);
const toSta = (seq, body) => [header(0x08, 0x02, STA, AP, AP, seq), body];
const toAp = (seq, body) => [header(0x08, 0x01, AP, STA, AP, seq), body];
const m1 = air(-50, toSta(102, eapol(1, 0x008a, filler(0x11, 32), ZERO16)));
const m2 = air(-58, toAp(8, eapol(2, 0x010a, filler(0x5a, 32), filler(0x31, 16), RSN)));
const m3 = air(-50, toSta(103, eapol(3, 0x13ca, filler(0x11, 32), filler(0x77, 16), filler(0x90, 24))));
const m4 = air(-57, toAp(9, eapol(4, 0x030a, new Array(32).fill(0), filler(0x3c, 16))));

/** Ethernet + IPv4 + payload with correct header and transport checksums. */
function ip(src, dst, proto, segment, csumAt, fromHost = true, id = 1) {
  const seg = [...segment];
  const pseudo = proto === 1 ? [] : [...src, ...dst, 0, proto, ...be16(seg.length)];
  const c = internetChecksum(pseudo, seg);
  seg[csumAt] = c >> 8;
  seg[csumAt + 1] = c & 255;
  const head = [0x45, 0, ...be16(20 + seg.length), ...be16(id), 0x40, 0, 64, proto, 0, 0, ...src, ...dst];
  const hc = internetChecksum(head);
  head[10] = hc >> 8;
  head[11] = hc & 255;
  return bytes(fromHost ? AP : STA, fromHost ? STA : AP, 0x08, 0x00, head, seg);
}

const udp = (sport, dport, data) => [...be16(sport), ...be16(dport), ...be16(8 + data.length), 0, 0, ...data];
const tcp = (sport, dport, seq, ack, flags, data = [], opts = []) => [...be16(sport), ...be16(dport), ...be32(seq), ...be32(ack), (5 + opts.length / 4) << 4, flags, ...be16(64240), 0, 0, 0, 0, ...opts, ...data];
const qname = (name) => [...name.split('.').flatMap((l) => [l.length, ...text(l)]), 0];

const arpReq = bytes(ALL, STA, 0x08, 0x06, 0, 1, 8, 0, 6, 4, 0, 1, STA, HOST, new Array(6).fill(0), RESOLVER);
const ping = ip(HOST, SERVER, 1, [8, 0, 0, 0, 0x12, 0x34, 0, 1, ...text('abcdefghijklmnop')], 2);
const dnsQuery = ip(HOST, RESOLVER, 17, udp(49160, 53, [0xbe, 0xef, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, ...qname('www.example.com'), 0, 1, 0, 1]), 6);
const dnsAnswer = ip(RESOLVER, HOST, 17, udp(53, 49160, [0xbe, 0xef, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0, ...qname('www.example.com'), 0, 1, 0, 1, 0xc0, 12, 0, 1, 0, 1, ...be32(300), 0, 4, ...SERVER]), 6, false);
const syn = ip(HOST, SERVER, 6, tcp(50522, 80, 1000, 0, 0x02, [], [2, 4, 5, 0xb4, 1, 3, 3, 7]), 16);
const get = ip(HOST, SERVER, 6, tcp(50522, 80, 1001, 5001, 0x18, text('GET /status HTTP/1.1\r\nHost: www.example.com\r\nUser-Agent: example-client\r\n\r\n')), 16, true, 2);

const sni = text('www.example.com');
const ext = [0, 0, ...be16(sni.length + 5), ...be16(sni.length + 3), 0, ...be16(sni.length), ...sni];
const helloBody = [3, 3, ...filler(0xc3, 32), 0, 0, 4, 0x13, 0x01, 0xc0, 0x2f, 1, 0, ...be16(ext.length), ...ext];
const hello = [1, 0, ...be16(helloBody.length), ...helloBody];
const tlsHello = ip(HOST, SERVER, 6, tcp(50530, 443, 2000, 7001, 0x18, [22, 3, 1, ...be16(hello.length), ...hello]), 16, true, 3);

const withCrc = (...a) => { const b = flat(a); return bytes(b, le16(crc16Modbus(b))); };
const mbRequest = withCrc(0x11, 0x03, 0x00, 0x6b, 0x00, 0x03);
const mbResponse = withCrc(0x11, 0x03, 0x06, be16(235), be16(1204), be16(0));
const nmeaLine = (body) => { const x = text(body).reduce((a, b) => a ^ b, 0); return bytes(text(`$${body}*${x.toString(16).toUpperCase().padStart(2, '0')}`)); };

const T0 = Date.UTC(2025, 0, 1, 12, 0, 0);

/** [milliseconds after the first frame, link type, bytes] */
const LIST = [
  [0, 'radiotap', beacon], [41, 'radiotap', probeReq], [44, 'radiotap', probeResp],
  [120, 'radiotap', m1], [126, 'radiotap', m2], [131, 'radiotap', m3], [134, 'radiotap', m4],
  [310, 'ethernet', arpReq], [355, 'ethernet', ping], [402, 'ethernet', dnsQuery], [419, 'ethernet', dnsAnswer],
  [425, 'ethernet', syn], [462, 'ethernet', get], [540, 'ethernet', tlsHello],
  [900, 'modbus', mbRequest], [948, 'modbus', mbResponse],
  [1000, 'nmea', nmeaLine('GPGGA,120001.00,0000.0000,N,00000.0000,E,1,08,0.9,12.0,M,0.0,M,,')],
];

export const SAMPLE_PACKETS = LIST.map(([ms, link, data]) => ({ timeMs: T0 + ms, link, bytes: data }));

/** Byte stream for the Stream view and the Framer: noise, then SLIP-framed packets. */
const slip = (b) => bytes(0xc0, [...b].flatMap((x) => (x === 0xc0 ? [0xdb, 0xdc] : x === 0xdb ? [0xdb, 0xdd] : [x])), 0xc0);
const tagged = (op, value) => bytes(0xaa, op, value, 0x55);
export const SAMPLE_STREAM = bytes(
  text('boot ok\r\n'), tagged(0x01, [0x00, 0x2a]), tagged(0x02, [0x10, 0x20, 0x30]), slip(dnsQuery.subarray(14)),
  tagged(0x01, [0x00, 0x2b]), slip(ping.subarray(14)), text('temp=23.5\r\n'), tagged(0x03, [0xde, 0xad]),
);

/** Kismet view: example device list, never presented as a survey. */
const dev = (n, ssid, type, channel, signal, crypto, packets, clientList = []) => ({
  bssid: `02:00:5E:10:00:${n}`, ssid, type, kismetType: type === 'AP' ? 'Wi-Fi AP' : 'Wi-Fi Client', channel,
  band: channel > 14 ? '5GHz' : '2.4GHz', frequency: channel > 14 ? `${(5 + channel * 0.005).toFixed(3)} GHz` : `${(2.407 + channel * 0.005).toFixed(3)} GHz`,
  signal, signalQuality: Math.max(0, Math.min(100, 2 * (signal + 100))), crypto, manufacturer: 'Example (locally administered)',
  packets, clients: clientList.length, clientList, firstSeenTs: null, firstSeen: 'sample', lastSeen: 'sample',
});
export const SAMPLE_KISMET_DEVICES = [
  dev('01', 'Example-Lab', 'AP', 6, -48, 'WPA2-PSK', 1842, ['02:00:5E:10:00:42', '02:00:5E:10:00:43']),
  dev('02', 'Example-Guest', 'AP', 1, -66, 'Open', 421),
  dev('03', 'Example-Lab-5G', 'AP', 36, -57, 'WPA3-SAE', 960, ['02:00:5E:10:00:44']),
  dev('04', 'Example-Printer', 'AP', 11, -79, 'WPA2-PSK', 88),
  dev('42', '', 'STA', 6, -58, 'WPA2-PSK', 310),
  dev('43', '', 'STA', 6, -71, 'WPA2-PSK', 97),
];
export const SAMPLE_KISMET_ALERTS = [
  { id: 'sample-1', type: 'PROBENOJOIN', severity: 'INFO', target: '02:00:5E:10:00:43', desc: 'Example alert text: a client probed repeatedly and did not join.', channel: 6, time: 'sample' },
];
