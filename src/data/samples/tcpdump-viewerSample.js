// Synthetic capture for the PCAP viewer's "Load example capture". Every packet is made up: hosts are in the
// documentation ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, 2001:db8::/32), names are under
// example.com/.net/.org and the hardware addresses are locally administered. Checksums are left at zero.

export const SAMPLE_NAME = 'example-office.pcapng';
export const SAMPLE_SNAPLEN = 400;
const BASE_SECONDS = 1768478400; // 2026-01-15 12:00:00 UTC

const flat = (a, out = []) => {
  for (const x of a) {
    if (Array.isArray(x) || ArrayBuffer.isView(x)) flat(x, out);
    else out.push(x);
  }
  return out;
};
const B = (...a) => Uint8Array.from(flat(a));
const be16 = (n) => [(n >> 8) & 255, n & 255];
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n) => [n & 255, (n >> 8) & 255];
const le32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const text = (s) => [...s].map((c) => c.charCodeAt(0));
const zeros = (n) => new Array(n).fill(0);
const ip4 = (s) => s.split('.').map(Number);

const mac = (n) => [0x02, 0, 0x5e, 0x10, 0, n];
const BROADCAST = [255, 255, 255, 255, 255, 255];
const GW = { mac: mac(1), ip: '192.0.2.1' };
const PC = { mac: mac(0x10), ip: '192.0.2.10' };
const LAPTOP = { mac: mac(0x11), ip: '192.0.2.23' };
const DNS = { mac: mac(0x35), ip: '192.0.2.53' };
const WEB = { mac: GW.mac, ip: '198.51.100.20' };
const API = { mac: GW.mac, ip: '203.0.113.5' };
const FILES = { mac: GW.mac, ip: '203.0.113.80' };

const eth = (from, to, type, payload) => B(to, from, be16(type), payload);
function ipv4(from, to, proto, payload) {
  return eth(from.mac, to.mac, 0x0800, B(0x45, 0, be16(20 + payload.length), 0, 1, 0x40, 0, 64, proto, 0, 0, ip4(from.ip), ip4(to.ip), payload));
}
const udpSeg = (sp, dp, payload) => B(be16(sp), be16(dp), be16(8 + payload.length), 0, 0, payload);
const udp = (from, to, sp, dp, payload) => ipv4(from, to, 17, udpSeg(sp, dp, payload));

const qname = (name) => B(name.split('.').map((l) => [l.length, ...text(l)]), 0);
function dns(id, name, { response = false, type = 1, rcode = 0, address } = {}) {
  const answer = address ? B(0xc0, 12, be16(1), be16(1), be32(300), be16(4), ip4(address)) : [];
  return B(be16(id), be16(response ? 0x8180 | rcode : 0x0100), be16(1), be16(address ? 1 : 0), be16(0), be16(0), qname(name), be16(type), be16(1), answer);
}

function clientHello(sni) {
  const host = text(sni);
  const ext = B(be16(0), be16(host.length + 5), be16(host.length + 3), 0, be16(host.length), host, be16(43), be16(3), 2, 3, 4);
  const body = B(3, 3, zeros(32).map((_, i) => (i * 37 + 11) & 255), 0, be16(2), be16(0x1301), 1, 0, be16(ext.length), ext);
  const handshake = B(1, 0, be16(body.length), body);
  return B(0x16, 3, 1, be16(handshake.length), handshake);
}
const tlsData = (n) => B(0x17, 3, 3, be16(n), zeros(n).map((_, i) => (i * 73 + 29) & 255));

function dhcp(type, { yiaddr = '0.0.0.0', reply = false, host = '' } = {}) {
  const options = B(53, 1, type, host ? [12, host.length, ...text(host)] : [], 255);
  return B(reply ? 2 : 1, 1, 6, 0, be32(0x3903f326), zeros(8), ip4(yiaddr), zeros(8), LAPTOP.mac, zeros(10), zeros(192), 0x63, 0x82, 0x53, 0x63, options);
}

const arp = (op, from, to, targetMac) => eth(from.mac, op === 1 ? BROADCAST : to.mac, 0x0806,
  B(be16(1), be16(0x0800), 6, 4, be16(op), from.mac, ip4(from.ip), targetMac, ip4(to.ip)));

/** A TCP connection that keeps its own sequence numbers. */
function connection(client, server, sport, dport, isn) {
  const next = { c: isn, s: isn + 70000 };
  return (dir, flags, payload = [], { window = 64240, again = false } = {}) => {
    const mine = dir === 'c' ? 'c' : 's';
    const other = mine === 'c' ? 's' : 'c';
    const seq = again ? next[mine] - payload.length - (flags & 0x03 ? 1 : 0) : next[mine];
    const seg = B(be16(mine === 'c' ? sport : dport), be16(mine === 'c' ? dport : sport), be32(seq), be32(flags & 0x10 ? next[other] : 0),
      0x50, flags, be16(window), 0, 0, 0, 0, payload);
    if (!again) next[mine] += payload.length + (flags & 0x03 ? 1 : 0);
    return mine === 'c' ? ipv4(client, server, 6, seg) : ipv4(server, client, 6, seg);
  };
}
const SYN = 0x02;
const ACK = 0x10;
const PSH = 0x18;
const FIN = 0x11;
const RST = 0x14;

const v6 = (last) => B(0x20, 0x01, 0x0d, 0xb8, zeros(11), last);
const icmp6 = (from, to, type) => eth(from.mac, to.mac, 0x86dd, B(0x60, 0, 0, 0, be16(16), 58, 64, v6(from.ip === PC.ip ? 0x10 : 0x01), v6(from.ip === PC.ip ? 0x01 : 0x10), type, 0, 0, 0, 0, 7, 0, 1, text('pingpong')));
const vlan = (frame, id) => B(frame.subarray(0, 12), 0x81, 0, be16(id), frame.subarray(12));

/** [[milliseconds since the start, frame bytes], ...] in time order. */
export function sampleFrames() {
  const out = [];
  let t = 0;
  const at = (gap, frame) => { t += gap; out.push([t, frame]); };

  const everyone = { mac: BROADCAST, ip: '255.255.255.255' };
  at(0, udp({ mac: LAPTOP.mac, ip: '0.0.0.0' }, everyone, 68, 67, dhcp(1, { host: 'lab-laptop' })));
  at(12, udp(GW, LAPTOP, 67, 68, dhcp(2, { reply: true, yiaddr: LAPTOP.ip })));
  at(9, udp(LAPTOP, GW, 68, 67, dhcp(3, { host: 'lab-laptop' })));
  at(14, udp(GW, LAPTOP, 67, 68, dhcp(5, { reply: true, yiaddr: LAPTOP.ip })));
  at(300, arp(1, PC, GW, zeros(6)));
  at(1, arp(2, GW, PC, PC.mac));
  at(400, arp(1, PC, DNS, zeros(6)));
  at(1, arp(2, DNS, PC, PC.mac));

  at(240, udp(PC, DNS, 51514, 53, dns(0x1a01, 'www.example.com')));
  at(18, udp(DNS, PC, 53, 51514, dns(0x1a01, 'www.example.com', { response: true, address: WEB.ip })));
  const tls = connection(PC, WEB, 49822, 443, 1000);
  at(2, tls('c', SYN));
  at(31, tls('s', SYN | ACK));
  at(1, tls('c', ACK));
  at(2, tls('c', PSH, clientHello('www.example.com')));
  at(33, tls('s', ACK));
  at(4, tls('s', PSH, tlsData(1400)));
  at(1, tls('s', PSH, tlsData(1400)));
  at(2, tls('c', ACK));
  at(40, tls('c', PSH, tlsData(120)));
  at(35, tls('s', PSH, tlsData(900)));
  at(1, tls('c', ACK));

  at(900, udp(PC, DNS, 51515, 53, dns(0x1a02, 'files.example.org')));
  at(22, udp(DNS, PC, 53, 51515, dns(0x1a02, 'files.example.org', { response: true, address: FILES.ip })));
  const http = connection(PC, FILES, 49901, 80, 4000);
  at(3, http('c', SYN));
  at(48, http('s', SYN | ACK));
  at(1, http('c', ACK));
  at(2, http('c', PSH, text('GET /downloads/manual.pdf HTTP/1.1\r\nHost: files.example.org\r\nUser-Agent: example-client/1.0\r\n\r\n')));
  at(52, http('s', ACK));
  at(6, http('s', PSH, B(text('HTTP/1.1 200 OK\r\nContent-Type: application/pdf\r\nContent-Length: 58000\r\n\r\n'), zeros(1200))));
  for (let i = 0; i < 14; i++) {
    const chunk = zeros(1460).map((_, k) => (k + i * 7) & 255);
    at(5, http('s', ACK, chunk));
    if (i === 6) at(210, http('s', ACK, chunk, { again: true }));
    if (i % 3 === 2) at(2, http('c', ACK, [], { window: Math.max(0, 40000 - i * 3400) }));
  }
  at(3, http('c', ACK, [], { window: 0 }));
  at(420, http('c', ACK, [], { window: 32000 }));
  at(8, http('s', FIN));
  at(2, http('c', FIN));
  at(46, http('s', ACK));

  at(700, icmp6(PC, GW, 128));
  at(2, icmp6(GW, PC, 129));
  at(350, ipv4(PC, WEB, 1, B(8, 0, 0, 0, 0, 1, 0, 1, text('abcdefghijklmnop'))));
  at(29, ipv4(WEB, PC, 1, B(0, 0, 0, 0, 0, 1, 0, 1, text('abcdefghijklmnop'))));

  at(800, udp(LAPTOP, DNS, 55001, 53, dns(0x2b01, 'old-intranet.example.net')));
  at(25, udp(DNS, LAPTOP, 53, 55001, dns(0x2b01, 'old-intranet.example.net', { response: true, rcode: 3 })));
  at(150, udp(LAPTOP, DNS, 55002, 53, dns(0x2b02, 'api.example.net')));
  at(19, udp(DNS, LAPTOP, 53, 55002, dns(0x2b02, 'api.example.net', { response: true, address: API.ip })));
  const blocked = connection(LAPTOP, API, 52000, 8443, 9000);
  at(4, blocked('c', SYN));
  at(1000, blocked('c', SYN, [], { again: true }));
  at(38, blocked('s', RST));
  const api = connection(LAPTOP, API, 52001, 443, 12000);
  at(500, api('c', SYN));
  at(41, api('s', SYN | ACK));
  at(1, api('c', ACK));
  at(2, api('c', PSH, clientHello('api.example.net')));
  at(44, api('s', PSH, tlsData(1200)));
  at(1, api('c', ACK));
  for (let i = 0; i < 5; i++) {
    at(600, api('c', PSH, tlsData(90)));
    at(43, api('s', PSH, tlsData(210)));
  }
  at(300, api('s', RST));

  at(250, vlan(udp(PC, DNS, 51516, 53, dns(0x1a03, 'printer.example.com')), 20));
  at(16, vlan(udp(DNS, PC, 53, 51516, dns(0x1a03, 'printer.example.com', { response: true, address: '192.0.2.40' })), 20));
  return out;
}

/** A little-endian pcapng with one Ethernet interface; frames longer than `snaplen` are cut. */
export function toPcapng(frames, { snaplen = SAMPLE_SNAPLEN, baseSeconds = BASE_SECONDS } = {}) {
  const block = (type, body) => {
    const len = body.length + 12;
    return B(le32(type), le32(len), body, le32(len));
  };
  const parts = [
    block(0x0a0d0d0a, B(le32(0x1a2b3c4d), le16(1), le16(0), le32(0xffffffff), le32(0xffffffff))),
    block(1, B(le16(1), le16(0), le32(snaplen))),
  ];
  for (const [ms, frame] of frames) {
    const micros = baseSeconds * 1e6 + ms * 1000;
    const data = frame.subarray(0, snaplen);
    parts.push(block(6, B(le32(0), le32(Math.floor(micros / 4294967296)), le32(micros % 4294967296), le32(data.length), le32(frame.length), data, zeros((4 - (data.length % 4)) % 4))));
  }
  return B(parts);
}

/** A classic little-endian microsecond pcap of the same frames. */
export function toPcap(frames, { snaplen = 262144, baseSeconds = BASE_SECONDS } = {}) {
  const parts = [B(le32(0xa1b2c3d4), le16(2), le16(4), le32(0), le32(0), le32(snaplen), le32(1))];
  for (const [ms, frame] of frames) {
    const data = frame.subarray(0, snaplen);
    parts.push(B(le32(baseSeconds + Math.floor(ms / 1000)), le32((ms % 1000) * 1000), le32(data.length), le32(frame.length), data));
  }
  return B(parts);
}

export const buildSampleCapture = () => toPcapng(sampleFrames());
