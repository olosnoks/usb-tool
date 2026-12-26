// Protocol dissector for the Packet & Protocol Lab. Pure functions, no browser APIs.
// Every tree node points at the bytes it was read from (off/len), so the UI can highlight
// them. Nothing is inferred beyond what the bytes say; short input is reported as truncated.
import { fmtIPv6 } from './pcap.js';

export const LINKS = [
  ['auto', 'Auto detect'],
  ['ethernet', 'Ethernet II'],
  ['radiotap', 'Radiotap + 802.11'],
  ['ieee80211', '802.11 (no radiotap)'],
  ['ip', 'Raw IPv4 / IPv6'],
  ['sll', 'Linux cooked (SLL)'],
  ['null', 'BSD loopback'],
  ['slip', 'SLIP frame'],
  ['cobs', 'COBS frame'],
  ['modbus', 'Modbus RTU'],
  ['nmea', 'NMEA 0183'],
  ['raw', 'Raw bytes'],
];

export const PCAP_LINKTYPE = { null: 0, ethernet: 1, ip: 101, ieee80211: 105, sll: 113, radiotap: 127 };
export const LINK_OF_PCAP = { 0: 'null', 1: 'ethernet', 101: 'ip', 105: 'ieee80211', 113: 'sll', 127: 'radiotap', 228: 'ip', 229: 'ip' };

export const hexByte = (b) => (b & 0xff).toString(16).padStart(2, '0').toUpperCase();
const hx = (v, w = 4) => `0x${(v >>> 0).toString(16).padStart(w, '0').toUpperCase()}`;
export const macStr = (b, o) => Array.from(b.subarray(o, o + 6), hexByte).join(':');
const ipStr = (b, o) => `${b[o]}.${b[o + 1]}.${b[o + 2]}.${b[o + 3]}`;
const be16 = (b, o) => (b[o] << 8) | b[o + 1];
const le16 = (b, o) => b[o] | (b[o + 1] << 8);
const be32 = (b, o) => ((b[o] * 0x1000000) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
const le32 = (b, o) => (b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + b[o + 3] * 0x1000000);
const le64 = (b, o) => (BigInt(le32(b, o + 4)) << 32n) | BigInt(le32(b, o));
const ascii = (b) => Array.from(b, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '.')).join('');
const utf8 = (b) => new TextDecoder('utf-8', { fatal: false }).decode(b);

// ---------------------------------------------------------------- checksums

export function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function crc16Modbus(b) {
  let c = 0xffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
  }
  return c & 0xffff;
}

/** RFC 1071 one's complement sum of 16-bit words, returned as the checksum to store. */
export function internetChecksum(...parts) {
  let sum = 0;
  let odd = null;
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) {
      if (odd === null) odd = p[i];
      else { sum += (odd << 8) | p[i]; odd = null; }
    }
  }
  if (odd !== null) sum += odd << 8;
  while (sum > 0xffff) sum = (sum & 0xffff) + Math.floor(sum / 0x10000);
  return ~sum & 0xffff;
}

// ---------------------------------------------------------------- tree building

class Truncated extends Error {}

function makeContext(bytes) {
  const ctx = {
    b: bytes,
    tree: [],
    checks: [],
    fields: {},
    protos: new Set(),
    s: { protocol: 'Data', source: '', dest: '', bssid: 'N/A', addr1: '', addr2: '', addr3: '', ssid: '', info: '', type: 'Raw', subtype: 'Raw', channel: 0, rssi: 0 },
    need(off, n, end = bytes.length) {
      if (off < 0 || off + n > end) throw new Truncated(`truncated at offset ${off}: ${n} byte(s) needed, ${Math.max(0, end - off)} available`);
    },
    add(key, value) { (this.fields[key] ||= []).push(value); },
    layer(name, off, len, value = '') {
      const node = { name, value, off, len: Math.max(0, Math.min(len, bytes.length - off)), children: [] };
      this.tree.push(node);
      return node;
    },
  };
  return ctx;
}

function field(parent, name, off, len, value, extra) {
  const node = { name, value: String(value), off, len, children: [], ...extra };
  parent.children.push(node);
  return node;
}

function bitField(parent, name, off, len, raw, mask, label) {
  const width = len * 8;
  let pattern = '';
  for (let i = width - 1; i >= 0; i--) {
    pattern += mask & (1 << i) ? ((raw >>> i) & 1 ? '1' : '0') : '.';
    if (i % 4 === 0 && i) pattern += ' ';
  }
  return field(parent, name, off, len, label, { bits: pattern });
}

function addCheck(ctx, name, off, len, found, expected, width, note) {
  const status = expected === null ? 'skip' : found === expected ? 'ok' : 'bad';
  const check = { name, off, len, status, found: hx(found, width), expected: expected === null ? '-' : hx(expected, width), note: note || '' };
  ctx.checks.push(check);
  return check;
}

const checkText = (c) => (c.status === 'ok' ? `${c.found} [correct]` : c.status === 'bad' ? `${c.found} [incorrect, should be ${c.expected}]` : `${c.found} [not verified${c.note ? `: ${c.note}` : ''}]`);

function payload(ctx, off, end, name = 'Payload') {
  if (end <= off) return;
  const n = ctx.layer(name, off, end - off, `${end - off} bytes`);
  const slice = ctx.b.subarray(off, end);
  field(n, 'Text', off, end - off, `${ascii(slice.subarray(0, 80))}${slice.length > 80 ? '...' : ''}`);
}

// ---------------------------------------------------------------- application layer

function dnsName(b, o, base, end) {
  const labels = [];
  let p = o;
  let next = 0;
  let jumps = 0;
  for (;;) {
    if (p >= end) throw new Truncated('truncated DNS name');
    const n = b[p];
    if (n === 0) { p += 1; break; }
    if ((n & 0xc0) === 0xc0) {
      if (p + 1 >= end) throw new Truncated('truncated DNS pointer');
      if (!next) next = p + 2;
      p = base + (((n & 0x3f) << 8) | b[p + 1]);
      if (++jumps > 16) throw new Truncated('DNS compression loop');
      continue;
    }
    if (p + 1 + n > end) throw new Truncated('truncated DNS label');
    labels.push(ascii(b.subarray(p + 1, p + 1 + n)));
    p += 1 + n;
    if (labels.length > 127) throw new Truncated('DNS name too long');
  }
  return [labels.join('.') || '<root>', next || p];
}

const DNS_TYPES = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 41: 'OPT', 65: 'HTTPS', 255: 'ANY' };

function dns(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('DNS', o, end - o);
  ctx.protos.add('dns');
  ctx.s.protocol = 'DNS';
  ctx.need(o, 12, end);
  const flags = be16(b, o + 2);
  const resp = (flags & 0x8000) !== 0;
  field(n, 'Transaction ID', o, 2, hx(be16(b, o)));
  const fl = field(n, 'Flags', o + 2, 2, hx(flags));
  bitField(fl, 'Response', o + 2, 2, flags, 0x8000, resp ? 'Response' : 'Query');
  bitField(fl, 'Recursion desired', o + 2, 2, flags, 0x0100, flags & 0x0100 ? 'Yes' : 'No');
  bitField(fl, 'Reply code', o + 2, 2, flags, 0x000f, String(flags & 0xf));
  const qd = be16(b, o + 4);
  const an = be16(b, o + 6);
  field(n, 'Questions', o + 4, 2, qd);
  field(n, 'Answer records', o + 6, 2, an);
  field(n, 'Authority records', o + 8, 2, be16(b, o + 8));
  field(n, 'Additional records', o + 10, 2, be16(b, o + 10));
  let p = o + 12;
  const parts = [];
  for (let i = 0; i < qd && i < 16; i++) {
    const [name, after] = dnsName(b, p, o, end);
    ctx.need(after, 4, end);
    const t = DNS_TYPES[be16(b, after)] || be16(b, after);
    field(n, 'Query', p, after + 4 - p, `${name} (${t})`);
    ctx.add('dns.qry.name', name);
    parts.push(`${t} ${name}`);
    p = after + 4;
  }
  for (let i = 0; i < an && i < 32; i++) {
    const [name, after] = dnsName(b, p, o, end);
    ctx.need(after, 10, end);
    const t = be16(b, after);
    const len = be16(b, after + 8);
    ctx.need(after + 10, len, end);
    let data = `${len} bytes`;
    if (t === 1 && len === 4) data = ipStr(b, after + 10);
    else if (t === 28 && len === 16) data = fmtIPv6(b, after + 10);
    else if (t === 5 || t === 12 || t === 2) [data] = dnsName(b, after + 10, o, end);
    field(n, 'Answer', p, after + 10 + len - p, `${name} ${DNS_TYPES[t] || t} ${data}, TTL ${be32(b, after + 4)}`);
    parts.push(data);
    p = after + 10 + len;
  }
  n.value = `${resp ? 'response' : 'query'} ${parts.join(' ')}`.trim();
  ctx.s.info = `DNS ${n.value}`;
}

const DHCP_TYPES = { 1: 'Discover', 2: 'Offer', 3: 'Request', 4: 'Decline', 5: 'ACK', 6: 'NAK', 7: 'Release', 8: 'Inform' };

function dhcp(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('DHCP', o, end - o);
  ctx.protos.add('dhcp');
  ctx.s.protocol = 'DHCP';
  ctx.need(o, 240, end);
  field(n, 'Message op', o, 1, b[o] === 1 ? 'Boot request' : b[o] === 2 ? 'Boot reply' : b[o]);
  field(n, 'Transaction ID', o + 4, 4, hx(be32(b, o + 4), 8));
  field(n, 'Client IP', o + 12, 4, ipStr(b, o + 12));
  field(n, 'Your IP', o + 16, 4, ipStr(b, o + 16));
  field(n, 'Server IP', o + 20, 4, ipStr(b, o + 20));
  field(n, 'Client MAC', o + 28, 6, macStr(b, o + 28));
  field(n, 'Magic cookie', o + 236, 4, hx(be32(b, o + 236), 8));
  let p = o + 240;
  let kind = '';
  while (p < end && b[p] !== 255) {
    if (b[p] === 0) { p++; continue; }
    ctx.need(p, 2, end);
    const code = b[p];
    const len = b[p + 1];
    ctx.need(p + 2, len, end);
    let value = `${len} bytes`;
    if (code === 53 && len === 1) { kind = DHCP_TYPES[b[p + 2]] || `type ${b[p + 2]}`; value = `Message type: ${kind}`; }
    else if (code === 12) { const h = utf8(b.subarray(p + 2, p + 2 + len)); value = `Host name: ${h}`; ctx.add('dhcp.hostname', h); }
    else if (code === 50 && len === 4) value = `Requested IP: ${ipStr(b, p + 2)}`;
    else if (code === 51 && len === 4) value = `Lease time: ${be32(b, p + 2)} s`;
    else if (code === 54 && len === 4) value = `Server ID: ${ipStr(b, p + 2)}`;
    field(n, `Option ${code}`, p, len + 2, value);
    p += len + 2;
  }
  n.value = kind || 'BOOTP';
  ctx.s.info = `DHCP ${n.value}`;
}

function http(ctx, o, end) {
  const { b } = ctx;
  const text = ascii(b.subarray(o, Math.min(end, o + 8)));
  if (!/^(GET|POST|PUT|HEAD|DELETE|OPTIONS|PATCH|HTTP\/)/.test(text)) return false;
  const n = ctx.layer('HTTP', o, end - o);
  ctx.protos.add('http');
  ctx.s.protocol = 'HTTP';
  let p = o;
  let first = true;
  while (p < end) {
    let q = p;
    while (q < end && b[q] !== 10) q++;
    const line = utf8(b.subarray(p, q)).replace(/\r$/, '');
    const next = Math.min(end, q + 1);
    if (!line) { payload(ctx, next, end, 'HTTP body'); n.len = next - o; break; }
    if (first) {
      field(n, /^HTTP\//.test(line) ? 'Status line' : 'Request line', p, next - p, line);
      n.value = line;
      ctx.s.info = line;
      first = false;
    } else {
      const i = line.indexOf(':');
      const name = i > 0 ? line.slice(0, i) : 'Line';
      const value = i > 0 ? line.slice(i + 1).trim() : line;
      field(n, name, p, next - p, value);
      if (name.toLowerCase() === 'host') ctx.add('http.host', value);
    }
    p = next;
  }
  return true;
}

const TLS_REC = { 20: 'ChangeCipherSpec', 21: 'Alert', 22: 'Handshake', 23: 'Application data' };
const TLS_HS = { 1: 'ClientHello', 2: 'ServerHello', 11: 'Certificate', 12: 'ServerKeyExchange', 14: 'ServerHelloDone', 16: 'ClientKeyExchange' };
const tlsVersion = (v) => ({ 0x0301: 'TLS 1.0', 0x0302: 'TLS 1.1', 0x0303: 'TLS 1.2', 0x0304: 'TLS 1.3' }[v] || hx(v));

function tls(ctx, o, end) {
  const { b } = ctx;
  if (end - o < 5 || !TLS_REC[b[o]] || b[o + 1] !== 3) return false;
  const n = ctx.layer('TLS', o, end - o);
  ctx.protos.add('tls');
  ctx.s.protocol = 'TLS';
  field(n, 'Content type', o, 1, TLS_REC[b[o]]);
  field(n, 'Record version', o + 1, 2, tlsVersion(be16(b, o + 1)));
  field(n, 'Record length', o + 3, 2, be16(b, o + 3));
  n.value = TLS_REC[b[o]];
  ctx.s.info = `TLS ${n.value}`;
  if (b[o] !== 22 || end - o < 9) return true;
  const type = b[o + 5];
  const name = TLS_HS[type] || `type ${type}`;
  field(n, 'Handshake type', o + 5, 1, name);
  field(n, 'Handshake length', o + 6, 3, (b[o + 6] << 16) | be16(b, o + 7));
  n.value = name;
  ctx.s.info = `TLS ${name}`;
  if (type !== 1) return true;
  let p = o + 9;
  ctx.need(p, 35, end);
  field(n, 'Client version', p, 2, tlsVersion(be16(b, p)));
  field(n, 'Random', p + 2, 32, `${Array.from(b.subarray(p + 2, p + 10), hexByte).join('')}...`);
  p += 34;
  p += 1 + b[p];
  ctx.need(p, 2, end);
  const cs = be16(b, p);
  ctx.need(p + 2, cs, end);
  field(n, 'Cipher suites', p, cs + 2, `${cs / 2} offered`);
  p += 2 + cs;
  ctx.need(p, 1, end);
  p += 1 + b[p];
  if (p + 2 > end) return true;
  const extEnd = Math.min(end, p + 2 + be16(b, p));
  p += 2;
  while (p + 4 <= extEnd) {
    const et = be16(b, p);
    const el = be16(b, p + 2);
    ctx.need(p + 4, el, extEnd);
    if (et === 0 && el >= 5) {
      const host = utf8(b.subarray(p + 9, p + 9 + be16(b, p + 7)));
      field(n, 'Server name (SNI)', p, el + 4, host);
      ctx.add('tls.sni', host);
      ctx.s.info = `TLS ClientHello ${host}`;
      n.value = `ClientHello ${host}`;
    } else field(n, `Extension ${et}`, p, el + 4, `${el} bytes`);
    p += 4 + el;
  }
  return true;
}

// ---------------------------------------------------------------- transport

const TCP_FLAGS = [[0x80, 'CWR'], [0x40, 'ECE'], [0x20, 'URG'], [0x10, 'ACK'], [0x08, 'PSH'], [0x04, 'RST'], [0x02, 'SYN'], [0x01, 'FIN']];

function l4Check(ctx, label, o, end, csumOff, pseudo, complete) {
  const found = be16(ctx.b, csumOff);
  if (!complete) return addCheck(ctx, label, csumOff, 2, found, null, 4, 'segment is cut short or fragmented');
  const seg = ctx.b.slice(o, end);
  seg[csumOff - o] = 0;
  seg[csumOff - o + 1] = 0;
  let expected = internetChecksum(pseudo(seg.length), seg);
  if (label.startsWith('UDP') && expected === 0) expected = 0xffff;
  return addCheck(ctx, label, csumOff, 2, found, expected, 4);
}

function tcp(ctx, o, end, pseudo, complete) {
  const { b } = ctx;
  const n = ctx.layer('TCP', o, 20);
  ctx.protos.add('tcp');
  ctx.s.protocol = 'TCP';
  ctx.need(o, 20, end);
  const sport = be16(b, o);
  const dport = be16(b, o + 2);
  const hlen = (b[o + 12] >> 4) * 4;
  field(n, 'Source port', o, 2, sport);
  field(n, 'Destination port', o + 2, 2, dport);
  ctx.add('tcp.srcport', sport); ctx.add('tcp.dstport', dport); ctx.add('tcp.port', sport); ctx.add('tcp.port', dport);
  field(n, 'Sequence number', o + 4, 4, be32(b, o + 4));
  field(n, 'Acknowledgment number', o + 8, 4, be32(b, o + 8));
  field(n, 'Header length', o + 12, 1, `${hlen} bytes`);
  const flags = b[o + 13];
  const names = TCP_FLAGS.filter(([m]) => flags & m).map(([, t]) => t);
  const fl = field(n, 'Flags', o + 13, 1, `${hx(flags, 2)} (${names.join(', ') || 'none'})`);
  for (const [m, t] of TCP_FLAGS) {
    bitField(fl, t, o + 13, 1, flags, m, flags & m ? 'Set' : 'Not set');
    ctx.add(`tcp.flags.${t.toLowerCase()}`, flags & m ? 1 : 0);
  }
  field(n, 'Window', o + 14, 2, be16(b, o + 14));
  const csum = field(n, 'Checksum', o + 16, 2, '');
  csum.value = checkText(l4Check(ctx, 'TCP checksum', o, end, o + 16, pseudo, complete));
  csum.status = ctx.checks.at(-1).status;
  field(n, 'Urgent pointer', o + 18, 2, be16(b, o + 18));
  if (hlen < 20) throw new Truncated('TCP header length is below 20 bytes');
  ctx.need(o, hlen, end);
  n.len = hlen;
  for (let p = o + 20; p < o + hlen;) {
    const kind = b[p];
    if (kind === 0) break;
    if (kind === 1) { p++; continue; }
    const len = b[p + 1];
    if (!len || p + len > o + hlen) break;
    let text = `${len} bytes`;
    if (kind === 2 && len === 4) text = `Maximum segment size: ${be16(b, p + 2)}`;
    else if (kind === 3 && len === 3) text = `Window scale: ${b[p + 2]}`;
    else if (kind === 4) text = 'SACK permitted';
    else if (kind === 8 && len === 10) text = `Timestamps: ${be32(b, p + 2)} / ${be32(b, p + 6)}`;
    field(n, `Option ${kind}`, p, len, text);
    p += len;
  }
  const data = end - o - hlen;
  n.value = `${sport} -> ${dport} [${names.join(', ')}] len ${data}`;
  ctx.s.info = n.value;
  if (data > 0) {
    if (!tls(ctx, o + hlen, end) && !http(ctx, o + hlen, end)) payload(ctx, o + hlen, end);
  }
}

function udp(ctx, o, end, pseudo, complete) {
  const { b } = ctx;
  const n = ctx.layer('UDP', o, 8);
  ctx.protos.add('udp');
  ctx.s.protocol = 'UDP';
  ctx.need(o, 8, end);
  const sport = be16(b, o);
  const dport = be16(b, o + 2);
  const len = be16(b, o + 4);
  field(n, 'Source port', o, 2, sport);
  field(n, 'Destination port', o + 2, 2, dport);
  field(n, 'Length', o + 4, 2, len);
  ctx.add('udp.srcport', sport); ctx.add('udp.dstport', dport); ctx.add('udp.port', sport); ctx.add('udp.port', dport);
  const dend = Math.min(end, o + Math.max(8, len));
  const csum = field(n, 'Checksum', o + 6, 2, '');
  if (be16(b, o + 6) === 0) csum.value = '0x0000 (not used)';
  else {
    csum.value = checkText(l4Check(ctx, 'UDP checksum', o, dend, o + 6, pseudo, complete && o + len <= end));
    csum.status = ctx.checks.at(-1).status;
  }
  n.value = `${sport} -> ${dport} len ${len - 8}`;
  ctx.s.info = n.value;
  const d = o + 8;
  if (dend <= d) return;
  if (sport === 53 || dport === 53 || sport === 5353 || dport === 5353) dns(ctx, d, dend);
  else if ((sport === 67 && dport === 68) || (sport === 68 && dport === 67)) dhcp(ctx, d, dend);
  else payload(ctx, d, dend);
}

const ICMP_TYPES = { 0: 'Echo reply', 3: 'Destination unreachable', 5: 'Redirect', 8: 'Echo request', 11: 'Time exceeded' };
const ICMP6_TYPES = { 1: 'Destination unreachable', 3: 'Time exceeded', 128: 'Echo request', 129: 'Echo reply', 133: 'Router solicitation', 134: 'Router advertisement', 135: 'Neighbor solicitation', 136: 'Neighbor advertisement' };

function icmp(ctx, o, end, v6, pseudo, complete) {
  const { b } = ctx;
  const name = v6 ? 'ICMPv6' : 'ICMP';
  const n = ctx.layer(name, o, end - o);
  ctx.protos.add(name.toLowerCase());
  ctx.s.protocol = name;
  ctx.need(o, 4, end);
  const type = b[o];
  const text = (v6 ? ICMP6_TYPES : ICMP_TYPES)[type] || `Type ${type}`;
  field(n, 'Type', o, 1, `${type} (${text})`);
  field(n, 'Code', o + 1, 1, b[o + 1]);
  const csum = field(n, 'Checksum', o + 2, 2, '');
  csum.value = checkText(l4Check(ctx, `${name} checksum`, o, end, o + 2, v6 ? pseudo : () => [], complete));
  csum.status = ctx.checks.at(-1).status;
  const echo = v6 ? type === 128 || type === 129 : type === 8 || type === 0;
  if (echo && end - o >= 8) {
    field(n, 'Identifier', o + 4, 2, be16(b, o + 4));
    field(n, 'Sequence', o + 6, 2, be16(b, o + 6));
    if (end > o + 8) field(n, 'Data', o + 8, end - o - 8, `${end - o - 8} bytes`);
  } else if (end > o + 4) field(n, 'Body', o + 4, end - o - 4, `${end - o - 4} bytes`);
  n.value = text;
  ctx.s.info = text;
}

// ---------------------------------------------------------------- network

const IP_PROTO = { 1: 'ICMP', 2: 'IGMP', 6: 'TCP', 17: 'UDP', 47: 'GRE', 50: 'ESP', 58: 'ICMPv6', 89: 'OSPF', 132: 'SCTP' };

function transport(ctx, proto, o, end, pseudoBase, complete, v6) {
  const pseudo = (len) => pseudoBase(proto, len);
  if (proto === 6) tcp(ctx, o, end, pseudo, complete);
  else if (proto === 17) udp(ctx, o, end, pseudo, complete);
  else if (proto === 1 && !v6) icmp(ctx, o, end, false, pseudo, complete);
  else if (proto === 58 && v6) icmp(ctx, o, end, true, pseudo, complete);
  else payload(ctx, o, end, `IP protocol ${IP_PROTO[proto] || proto}`);
}

function addresses(ctx, key, src, dst) {
  ctx.s.source = src;
  ctx.s.dest = dst;
  ctx.add(`${key}.src`, src); ctx.add(`${key}.dst`, dst); ctx.add(`${key}.addr`, src); ctx.add(`${key}.addr`, dst);
}

function ipv4(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('IPv4', o, 20);
  ctx.protos.add('ip'); ctx.protos.add('ipv4');
  ctx.s.protocol = 'IPv4';
  ctx.need(o, 20, end);
  const ihl = (b[o] & 0x0f) * 4;
  if (b[o] >> 4 !== 4 || ihl < 20) throw new Truncated('not a valid IPv4 header');
  ctx.need(o, ihl, end);
  n.len = ihl;
  const total = be16(b, o + 2);
  const frag = be16(b, o + 6);
  const proto = b[o + 9];
  const src = ipStr(b, o + 12);
  const dst = ipStr(b, o + 16);
  addresses(ctx, 'ip', src, dst);
  ctx.add('ip.ttl', b[o + 8]); ctx.add('ip.proto', proto);
  field(n, 'Version', o, 1, 4);
  field(n, 'Header length', o, 1, `${ihl} bytes`);
  field(n, 'DSCP / ECN', o + 1, 1, hx(b[o + 1], 2));
  field(n, 'Total length', o + 2, 2, total);
  field(n, 'Identification', o + 4, 2, hx(be16(b, o + 4)));
  const fl = field(n, 'Flags / fragment offset', o + 6, 2, hx(frag));
  bitField(fl, "Don't fragment", o + 6, 2, frag, 0x4000, frag & 0x4000 ? 'Set' : 'Not set');
  bitField(fl, 'More fragments', o + 6, 2, frag, 0x2000, frag & 0x2000 ? 'Set' : 'Not set');
  bitField(fl, 'Fragment offset', o + 6, 2, frag, 0x1fff, `${(frag & 0x1fff) * 8} bytes`);
  field(n, 'Time to live', o + 8, 1, b[o + 8]);
  field(n, 'Protocol', o + 9, 1, `${proto} (${IP_PROTO[proto] || 'other'})`);
  const head = b.slice(o, o + ihl);
  head[10] = 0; head[11] = 0;
  const c = addCheck(ctx, 'IPv4 header checksum', o + 10, 2, be16(b, o + 10), internetChecksum(head), 4);
  field(n, 'Header checksum', o + 10, 2, checkText(c), { status: c.status });
  field(n, 'Source address', o + 12, 4, src);
  field(n, 'Destination address', o + 16, 4, dst);
  if (ihl > 20) field(n, 'Options', o + 20, ihl - 20, `${ihl - 20} bytes`);
  n.value = `${src} -> ${dst}`;
  ctx.s.info = `${IP_PROTO[proto] || `protocol ${proto}`}`;
  const dend = total >= ihl ? Math.min(end, o + total) : end;
  if (frag & 0x1fff) { payload(ctx, o + ihl, dend, 'IP fragment'); return; }
  const complete = o + total <= end && !(frag & 0x2000);
  const ips = b.slice(o + 12, o + 20);
  transport(ctx, proto, o + ihl, dend, (p, len) => [...ips, 0, p, len >> 8, len & 255], complete, false);
  if (dend < end) payload(ctx, dend, end, 'Trailer / padding');
}

function ipv6(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('IPv6', o, 40);
  ctx.protos.add('ip'); ctx.protos.add('ipv6');
  ctx.s.protocol = 'IPv6';
  ctx.need(o, 40, end);
  const plen = be16(b, o + 4);
  let next = b[o + 6];
  const src = fmtIPv6(b, o + 8);
  const dst = fmtIPv6(b, o + 24);
  addresses(ctx, 'ipv6', src, dst);
  field(n, 'Version', o, 1, b[o] >> 4);
  field(n, 'Traffic class / flow label', o, 4, hx(be32(b, o) & 0x0fffffff, 7));
  field(n, 'Payload length', o + 4, 2, plen);
  field(n, 'Next header', o + 6, 1, `${next} (${IP_PROTO[next] || 'extension or other'})`);
  field(n, 'Hop limit', o + 7, 1, b[o + 7]);
  field(n, 'Source address', o + 8, 16, src);
  field(n, 'Destination address', o + 24, 16, dst);
  n.value = `${src} -> ${dst}`;
  const dend = Math.min(end, o + 40 + plen);
  let p = o + 40;
  let fragmented = false;
  while ([0, 43, 44, 60, 51].includes(next)) {
    ctx.need(p, 8, dend);
    const len = next === 44 ? 8 : next === 51 ? (b[p + 1] + 2) * 4 : (b[p + 1] + 1) * 8;
    ctx.need(p, len, dend);
    const ext = ctx.layer(`IPv6 extension ${next}`, p, len);
    field(ext, 'Next header', p, 1, b[p]);
    if (next === 44) { fragmented = true; if (be16(b, p + 2) & 0xfff8) { payload(ctx, p + 8, dend, 'IP fragment'); return; } }
    next = b[p];
    p += len;
  }
  const ips = b.slice(o + 8, o + 40);
  transport(ctx, next, p, dend, (nh, len) => [...ips, 0, 0, len >> 8, len & 255, 0, 0, 0, nh], !fragmented && o + 40 + plen <= end, true);
}

function ipAny(ctx, o, end) {
  ctx.need(o, 1, end);
  if (ctx.b[o] >> 4 === 6) ipv6(ctx, o, end);
  else ipv4(ctx, o, end);
}

function arp(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('ARP', o, 28);
  ctx.protos.add('arp');
  ctx.s.protocol = 'ARP';
  ctx.need(o, 28, end);
  const op = be16(b, o + 6);
  field(n, 'Hardware type', o, 2, be16(b, o));
  field(n, 'Protocol type', o + 2, 2, hx(be16(b, o + 2)));
  field(n, 'Address lengths', o + 4, 2, `${b[o + 4]} / ${b[o + 5]}`);
  field(n, 'Operation', o + 6, 2, op === 1 ? 'Request (1)' : op === 2 ? 'Reply (2)' : op);
  field(n, 'Sender MAC', o + 8, 6, macStr(b, o + 8));
  field(n, 'Sender IP', o + 14, 4, ipStr(b, o + 14));
  field(n, 'Target MAC', o + 18, 6, macStr(b, o + 18));
  field(n, 'Target IP', o + 24, 4, ipStr(b, o + 24));
  ctx.add('arp.ip', ipStr(b, o + 14)); ctx.add('arp.ip', ipStr(b, o + 24));
  n.value = op === 1 ? `Who has ${ipStr(b, o + 24)}? Tell ${ipStr(b, o + 14)}` : `${ipStr(b, o + 14)} is at ${macStr(b, o + 8)}`;
  ctx.s.info = n.value;
}

// ---------------------------------------------------------------- EAPOL

function eapol(ctx, o, end) {
  const { b } = ctx;
  const n = ctx.layer('EAPOL', o, end - o);
  ctx.protos.add('eapol');
  ctx.s.protocol = 'EAPOL';
  ctx.s.subtype = 'EAPOL';
  ctx.need(o, 4, end);
  const type = b[o + 1];
  field(n, 'Version', o, 1, b[o]);
  field(n, 'Packet type', o + 1, 1, type === 3 ? 'Key (3)' : type === 0 ? 'EAP packet (0)' : type === 1 ? 'Start (1)' : type);
  field(n, 'Body length', o + 2, 2, be16(b, o + 2));
  if (type !== 3) return;
  ctx.s.subtype = 'EAPOL Key';
  ctx.s.protocol = 'EAPOL Key';
  ctx.need(o + 4, 3, end);
  field(n, 'Key descriptor', o + 4, 1, b[o + 4] === 2 ? 'RSN (2)' : b[o + 4]);
  const ki = be16(b, o + 5);
  const ack = ki & 0x80; const mic = ki & 0x100; const inst = ki & 0x40; const sec = ki & 0x200;
  let msg = 0;
  if (ack && !mic) msg = 1;
  else if (ack && mic && inst) msg = 3;
  else if (mic && !ack && sec) msg = 4;
  else if (mic && !ack) msg = 2;
  const k = field(n, 'Key information', o + 5, 2, hx(ki));
  bitField(k, 'Descriptor version', o + 5, 2, ki, 0x0007, ki & 7);
  for (const [m, t] of [[0x0008, 'Pairwise'], [0x0040, 'Install'], [0x0080, 'Key ACK'], [0x0100, 'Key MIC'], [0x0200, 'Secure'], [0x1000, 'Encrypted key data']]) bitField(k, t, o + 5, 2, ki, m, ki & m ? 'Set' : 'Not set');
  ctx.s.eapol = msg;
  if (msg) { ctx.s.protocol = `EAPOL 4-Way #${msg}`; ctx.add('eapol.msg', msg); }
  n.value = msg ? `Message ${msg} of 4` : 'Key';
  ctx.s.info = msg ? `Key (message ${msg} of 4)` : 'Key';
  // The remaining fixed fields are optional in short or cut captures.
  const rest = [[7, 2, 'Key length'], [9, 8, 'Replay counter'], [17, 32, 'Key nonce'], [49, 16, 'Key IV'], [65, 8, 'Key RSC'], [73, 8, 'Reserved'], [81, 16, 'Key MIC'], [97, 2, 'Key data length']];
  for (const [rel, len, name] of rest) {
    ctx.need(o + rel, len, end);
    const slice = b.subarray(o + rel, o + rel + len);
    field(n, name, o + rel, len, len === 2 ? be16(b, o + rel) : len === 8 && name === 'Replay counter' ? BigInt(`0x${Array.from(slice, hexByte).join('')}`).toString() : Array.from(slice, hexByte).join(''));
  }
  const dl = be16(b, o + 97);
  if (dl) { ctx.need(o + 99, dl, end); field(n, 'Key data', o + 99, dl, `${dl} bytes`); }
}

function ethertype(ctx, type, o, end) {
  if (type === 0x0800) ipv4(ctx, o, end);
  else if (type === 0x86dd) ipv6(ctx, o, end);
  else if (type === 0x0806) arp(ctx, o, end);
  else if (type === 0x888e) eapol(ctx, o, end);
  else payload(ctx, o, end, `EtherType ${hx(type)}`);
}

// ---------------------------------------------------------------- link layer

function ethernet(ctx) {
  const { b } = ctx;
  const n = ctx.layer('Ethernet II', 0, 14);
  ctx.protos.add('eth'); ctx.protos.add('ethernet');
  ctx.s.protocol = 'Ethernet'; ctx.s.type = 'Ethernet';
  ctx.need(0, 14);
  const dst = macStr(b, 0);
  const src = macStr(b, 6);
  addresses(ctx, 'eth', src, dst);
  field(n, 'Destination', 0, 6, dst);
  field(n, 'Source', 6, 6, src);
  let off = 12;
  let type = be16(b, off);
  while (type === 0x8100 || type === 0x88a8) {
    ctx.need(off, 6);
    const tci = be16(b, off + 2);
    const v = ctx.layer('802.1Q VLAN', off, 4, `ID ${tci & 0x0fff}`);
    ctx.protos.add('vlan');
    field(v, 'TPID', off, 2, hx(type));
    field(v, 'Priority', off + 2, 2, tci >> 13);
    field(v, 'VLAN ID', off + 2, 2, tci & 0x0fff);
    ctx.add('vlan.id', tci & 0x0fff);
    off += 4;
    type = be16(b, off);
  }
  field(n, 'EtherType', off, 2, type <= 1500 ? `${type} (802.3 length)` : hx(type));
  ctx.add('eth.type', type);
  n.value = `${src} -> ${dst}`;
  ctx.s.subtype = `EtherType ${hx(type)}`;
  if (type <= 1500) payload(ctx, off + 2, b.length, '802.3 payload');
  else ethertype(ctx, type, off + 2, b.length);
}

function sll(ctx) {
  const { b } = ctx;
  const n = ctx.layer('Linux cooked', 0, 16);
  ctx.protos.add('sll');
  ctx.s.protocol = 'SLL'; ctx.s.type = 'Ethernet';
  ctx.need(0, 16);
  field(n, 'Packet type', 0, 2, be16(b, 0));
  field(n, 'ARPHRD type', 2, 2, be16(b, 2));
  field(n, 'Address length', 4, 2, be16(b, 4));
  if (be16(b, 4) === 6) { field(n, 'Source address', 6, 6, macStr(b, 6)); ctx.s.source = macStr(b, 6); }
  field(n, 'Protocol', 14, 2, hx(be16(b, 14)));
  ethertype(ctx, be16(b, 14), 16, b.length);
}

const RT_FIELDS = [
  [0, 8, 8, 'TSFT'], [1, 1, 1, 'Flags'], [2, 1, 1, 'Data rate'], [3, 4, 2, 'Channel'], [4, 2, 2, 'FHSS'],
  [5, 1, 1, 'Antenna signal'], [6, 1, 1, 'Antenna noise'], [7, 2, 2, 'Lock quality'], [8, 2, 2, 'TX attenuation'],
  [9, 2, 2, 'TX attenuation (dB)'], [10, 1, 1, 'TX power'], [11, 1, 1, 'Antenna'], [12, 1, 1, 'Signal (dB)'],
  [13, 1, 1, 'Noise (dB)'], [14, 2, 2, 'RX flags'], [19, 3, 1, 'MCS'], [20, 8, 4, 'A-MPDU status'], [21, 12, 2, 'VHT'],
];

const i8 = (v) => (v << 24) >> 24;

export function freqToChannel(f) {
  if (!f) return 0;
  if (f === 2484) return 14;
  if (f >= 2412 && f <= 2472) return (f - 2407) / 5;
  if (f >= 5000 && f <= 5900) return (f - 5000) / 5;
  if (f >= 5955 && f <= 7115) return (f - 5950) / 5;
  return 0;
}

function radiotap(ctx) {
  const { b } = ctx;
  const n = ctx.layer('Radiotap', 0, 8);
  ctx.protos.add('radiotap');
  ctx.s.protocol = 'Radiotap';
  ctx.need(0, 8);
  const len = le16(b, 2);
  if (b[0] !== 0 || len < 8 || len > b.length) throw new Truncated('not a valid radiotap header');
  n.len = len;
  field(n, 'Version', 0, 1, b[0]);
  field(n, 'Header length', 2, 2, len);
  const present = le32(b, 4);
  field(n, 'Present flags', 4, 4, hx(present, 8));
  let o = 8;
  let word = present;
  while (word >= 0x80000000 && o + 4 <= len) { word = le32(b, o); field(n, 'Present flags (extended)', o, 4, hx(word, 8)); o += 4; }
  let fcs = false;
  for (const [bit, size, align, name] of RT_FIELDS) {
    if (!(Math.floor(present / 2 ** bit) % 2)) continue;
    o = Math.ceil(o / align) * align;
    if (o + size > len) break;
    let value;
    if (bit === 0) value = `${le64(b, o)} us`;
    else if (bit === 1) { fcs = (b[o] & 0x10) !== 0; value = `${hx(b[o], 2)}${fcs ? ' (FCS included)' : ''}`; }
    else if (bit === 2) value = `${b[o] / 2} Mb/s`;
    else if (bit === 3) {
      const freq = le16(b, o);
      ctx.s.channel = freqToChannel(freq);
      value = `${freq} MHz (channel ${ctx.s.channel || '?'}), flags ${hx(le16(b, o + 2))}`;
    } else if (bit === 5) { ctx.s.rssi = i8(b[o]); value = `${ctx.s.rssi} dBm`; ctx.add('radiotap.rssi', ctx.s.rssi); }
    else if (bit === 6 || bit === 10) value = `${i8(b[o])} dBm`;
    else if (size === 1) value = b[o];
    else if (size === 2) value = le16(b, o);
    else value = Array.from(b.subarray(o, o + size), hexByte).join(' ');
    field(n, name, o, size, value);
    o += size;
  }
  n.value = [ctx.s.channel ? `channel ${ctx.s.channel}` : '', ctx.s.rssi ? `${ctx.s.rssi} dBm` : ''].filter(Boolean).join(', ') || `${len} bytes`;
  wlan(ctx, len, fcs);
}

const MGMT = { 0: 'Association Request', 1: 'Association Response', 2: 'Reassociation Request', 3: 'Reassociation Response', 4: 'Probe Request', 5: 'Probe Response', 8: 'Beacon', 9: 'ATIM', 10: 'Disassociation', 11: 'Authentication', 12: 'Deauthentication', 13: 'Action' };
const CTRL = { 7: 'Control Wrapper', 8: 'Block Ack Request', 9: 'Block Ack', 10: 'PS-Poll', 11: 'RTS', 12: 'CTS', 13: 'ACK', 14: 'CF-End', 15: 'CF-End + CF-Ack' };
const DATA = { 0: 'Data', 1: 'Data + CF-Ack', 2: 'Data + CF-Poll', 3: 'Data + CF-Ack + CF-Poll', 4: 'Null', 8: 'QoS Data', 12: 'QoS Null' };
const SHORT = { 'Association Request': 'Assoc Req', 'Association Response': 'Assoc Resp', 'Reassociation Request': 'Reassoc Req', 'Reassociation Response': 'Reassoc Resp', 'Probe Request': 'Probe Req', 'Probe Response': 'Probe Resp', Disassociation: 'Disassoc', Authentication: 'Auth', Deauthentication: 'Deauth' };

export function wlanSubtype(type, st) {
  if (type === 0) return MGMT[st] || `Management ${st}`;
  if (type === 1) return CTRL[st] || `Control ${st}`;
  if (type === 2) return DATA[st] || `Data ${st}`;
  return `Extension ${st}`;
}

const CIPHERS = { 1: 'WEP-40', 2: 'TKIP', 4: 'CCMP-128', 5: 'WEP-104', 6: 'BIP-CMAC-128', 8: 'GCMP-128', 9: 'GCMP-256', 10: 'CCMP-256' };
const AKMS = { 1: '802.1X', 2: 'PSK', 3: 'FT-802.1X', 4: 'FT-PSK', 5: '802.1X-SHA256', 6: 'PSK-SHA256', 8: 'SAE', 9: 'FT-SAE', 12: '802.1X Suite B 192', 18: 'OWE' };

function suite(b, o, table) {
  const oui = Array.from(b.subarray(o, o + 3), hexByte).join(':');
  return oui === '00:0F:AC' ? table[b[o + 3]] || `suite ${b[o + 3]}` : `${oui}:${b[o + 3]}`;
}

function rsn(ctx, node, o, len) {
  const { b } = ctx;
  const end = o + len;
  if (len < 2) return;
  field(node, 'Version', o, 2, le16(b, o));
  let p = o + 2;
  const akms = [];
  if (p + 4 <= end) { field(node, 'Group cipher', p, 4, suite(b, p, CIPHERS)); p += 4; }
  for (const [label, table] of [['Pairwise cipher', CIPHERS], ['AKM suite', AKMS]]) {
    if (p + 2 > end) break;
    const count = le16(b, p);
    p += 2;
    for (let i = 0; i < count && p + 4 <= end; i++, p += 4) {
      const name = suite(b, p, table);
      field(node, label, p, 4, name);
      if (table === AKMS) akms.push(name);
    }
  }
  if (p + 2 <= end) {
    const caps = le16(b, p);
    const c = field(node, 'RSN capabilities', p, 2, hx(caps));
    bitField(c, 'MFP required', p, 2, caps, 0x0040, caps & 0x40 ? 'Yes' : 'No');
    bitField(c, 'MFP capable', p, 2, caps, 0x0080, caps & 0x80 ? 'Yes' : 'No');
  }
  ctx.s.security = akms.some((a) => a.includes('SAE')) ? 'WPA3' : akms.includes('OWE') ? 'OWE' : 'WPA2';
}

const rateList = (b, o, len) => Array.from(b.subarray(o, o + len), (r) => `${(r & 0x7f) / 2}${r & 0x80 ? '*' : ''}`).join(', ') + ' Mb/s';

function elements(ctx, start, end, isProbeReq) {
  const { b } = ctx;
  if (start >= end) return;
  const n = ctx.layer('Tagged parameters', start, end - start);
  let o = start;
  let seenSsid = false;
  while (o + 2 <= end) {
    const id = b[o];
    const len = b[o + 1];
    if (o + 2 + len > end) { field(n, `Element ${id}`, o, end - o, 'truncated', { status: 'bad' }); break; }
    const d = o + 2;
    const slice = b.subarray(d, d + len);
    let name = `Element ${id}`;
    let value = `${len} bytes`;
    let node = null;
    if (id === 0) {
      name = 'SSID';
      value = len && slice.some((c) => c) ? utf8(slice) : isProbeReq ? 'Broadcast (Wildcard)' : '(hidden)';
      if (!seenSsid) { ctx.s.ssid = value; ctx.add('wlan.ssid', len ? utf8(slice) : ''); seenSsid = true; }
    } else if (id === 1 || id === 50) { name = id === 1 ? 'Supported rates' : 'Extended rates'; value = rateList(b, d, len); }
    else if (id === 3 && len >= 1) { name = 'DS parameter (channel)'; value = b[d]; if (!ctx.s.channel) ctx.s.channel = b[d]; }
    else if (id === 5 && len >= 3) { name = 'TIM'; value = `DTIM count ${b[d]}, period ${b[d + 1]}`; }
    else if (id === 7 && len >= 2) { name = 'Country'; value = ascii(slice.subarray(0, 2)); }
    else if (id === 48) { name = 'RSN'; node = field(n, name, o, len + 2, ''); rsn(ctx, node, d, len); node.value = ctx.s.security || `${len} bytes`; }
    else if (id === 45) name = 'HT capabilities';
    else if (id === 61) name = 'HT operation';
    else if (id === 191) name = 'VHT capabilities';
    else if (id === 255) name = 'Extension element';
    else if (id === 221 && len >= 4) {
      name = 'Vendor specific';
      const oui = Array.from(slice.subarray(0, 3), hexByte).join(':');
      value = `OUI ${oui} type ${b[d + 3]}${oui === '00:50:F2' && b[d + 3] === 1 ? ' (WPA)' : oui === '00:50:F2' && b[d + 3] === 4 ? ' (WPS)' : ''}`;
      if (oui === '00:50:F2' && b[d + 3] === 1 && !ctx.s.security) ctx.s.security = 'WPA';
    }
    if (!node) field(n, name, o, len + 2, value);
    o += len + 2;
  }
  if (isProbeReq && !seenSsid) ctx.s.ssid = 'Broadcast (Wildcard)';
}

function wlan(ctx, start, hasFcs) {
  const { b } = ctx;
  let end = b.length;
  const n = ctx.layer('802.11', start, 10);
  ctx.protos.add('wlan'); ctx.protos.add('802.11');
  ctx.need(start, 10);
  const fc0 = b[start];
  const fc1 = b[start + 1];
  const type = (fc0 >> 2) & 3;
  const st = fc0 >> 4;
  const sub = wlanSubtype(type, st);
  const typeName = ['Management', 'Control', 'Data', 'Extension'][type];
  const isProtected = (fc1 & 0x40) !== 0;
  ctx.s.type = typeName;
  ctx.s.subtype = sub;
  ctx.s.protocol = `802.11 ${type === 0 ? SHORT[sub] || sub : type === 2 && isProtected ? 'Data (protected)' : type === 3 ? '' : sub}`.trim();
  ctx.s.info = sub;
  ctx.add('wlan.type', type);
  ctx.add('wlan.subtype', st);

  if (hasFcs && end - start >= 14) {
    end -= 4;
    const c = addCheck(ctx, '802.11 FCS (CRC-32)', end, 4, le32(b, end), crc32(b.subarray(start, end)), 8);
    ctx.fcs = { c, off: end };
  }

  const fc = field(n, 'Frame control', start, 2, `${typeName} / ${sub}`);
  bitField(fc, 'Version', start, 1, fc0, 0x03, fc0 & 3);
  bitField(fc, 'Type', start, 1, fc0, 0x0c, `${typeName} (${type})`);
  bitField(fc, 'Subtype', start, 1, fc0, 0xf0, `${sub} (${st})`);
  for (const [m, t] of [[0x01, 'To DS'], [0x02, 'From DS'], [0x04, 'More fragments'], [0x08, 'Retry'], [0x10, 'Power management'], [0x20, 'More data'], [0x40, 'Protected'], [0x80, 'Order']]) bitField(fc, t, start + 1, 1, fc1, m, fc1 & m ? 'Set' : 'Not set');
  field(n, type === 1 && st === 10 ? 'Association ID' : 'Duration', start + 2, 2, le16(b, start + 2));

  const a1 = macStr(b, start + 4);
  ctx.s.addr1 = a1;
  ctx.s.dest = a1;
  field(n, 'Address 1 (receiver)', start + 4, 6, a1);
  ctx.add('wlan.addr', a1);
  const done = () => { n.value = sub; addFcs(ctx); };
  if (end - start < 16) { ctx.s.source = a1; done(); return; }
  const a2 = macStr(b, start + 10);
  ctx.s.addr2 = a2;
  ctx.s.source = a2;
  field(n, 'Address 2 (transmitter)', start + 10, 6, a2);
  ctx.add('wlan.addr', a2);
  ctx.add('wlan.sa', a2); ctx.add('wlan.da', a1);
  n.len = 16;
  if (type === 1 || type === 3) { done(); return; }
  ctx.need(start, 24, end);
  const a3 = macStr(b, start + 16);
  ctx.s.addr3 = a3;
  field(n, 'Address 3', start + 16, 6, a3);
  ctx.add('wlan.addr', a3);
  const ds = fc1 & 3;
  const bssid = ds === 0 ? a3 : ds === 1 ? a1 : ds === 2 ? a2 : '';
  if (bssid) { ctx.s.bssid = bssid; ctx.add('wlan.bssid', bssid); }
  const seq = le16(b, start + 22);
  field(n, 'Sequence / fragment', start + 22, 2, `${seq >> 4} / ${seq & 15}`);
  let p = start + 24;
  if (ds === 3) { ctx.need(p, 6, end); field(n, 'Address 4', p, 6, macStr(b, p)); p += 6; }
  if (type === 2 && st & 8) { ctx.need(p, 2, end); field(n, 'QoS control', p, 2, hx(le16(b, p))); p += 2; }
  if (fc1 & 0x80 && (type === 0 || st & 8)) { ctx.need(p, 4, end); field(n, 'HT control', p, 4, hx(le32(b, p), 8)); p += 4; }
  n.len = p - start;
  n.value = sub;

  if (isProtected) { payload(ctx, p, end, 'Encrypted body (not decrypted)'); ctx.s.info = `${sub}, encrypted`; }
  else if (type === 0) wlanMgmt(ctx, st, p, end);
  else if (type === 2 && p < end) {
    if (end - p >= 8 && b[p] === 0xaa && b[p + 1] === 0xaa && b[p + 2] === 0x03) {
      const llc = ctx.layer('LLC / SNAP', p, 8);
      field(llc, 'DSAP / SSAP / control', p, 3, 'AA AA 03');
      field(llc, 'OUI', p + 3, 3, Array.from(b.subarray(p + 3, p + 6), hexByte).join(':'));
      field(llc, 'EtherType', p + 6, 2, hx(be16(b, p + 6)));
      const keepSource = ctx.s.source;
      const keepDest = ctx.s.dest;
      ethertype(ctx, be16(b, p + 6), p + 8, end);
      if (ctx.s.protocol.startsWith('EAPOL')) { ctx.s.source = keepSource; ctx.s.dest = keepDest; }
    } else payload(ctx, p, end);
  }
  addFcs(ctx);
}

function addFcs(ctx) {
  if (!ctx.fcs) return;
  const { c, off } = ctx.fcs;
  const n = ctx.layer('Frame check sequence', off, 4, checkText(c));
  n.status = c.status;
  ctx.fcs = null;
}

function wlanMgmt(ctx, st, o, end) {
  const { b } = ctx;
  const fixed = [];
  if (st === 8 || st === 5) fixed.push(['Timestamp', 8], ['Beacon interval', 2], ['Capabilities', 2]);
  else if (st === 0) fixed.push(['Capabilities', 2], ['Listen interval', 2]);
  else if (st === 2) fixed.push(['Capabilities', 2], ['Listen interval', 2], ['Current AP', 6]);
  else if (st === 1 || st === 3) fixed.push(['Capabilities', 2], ['Status code', 2], ['Association ID', 2]);
  else if (st === 11) fixed.push(['Authentication algorithm', 2], ['Authentication sequence', 2], ['Status code', 2]);
  else if (st === 10 || st === 12) fixed.push(['Reason code', 2]);
  else if (st !== 4) { payload(ctx, o, end, 'Management body'); return; }
  let p = o;
  if (fixed.length) {
    const n = ctx.layer('Fixed parameters', o, fixed.reduce((t, [, l]) => t + l, 0));
    for (const [name, len] of fixed) {
      ctx.need(p, len, end);
      let value;
      if (len === 8) value = `${le64(b, p)} us`;
      else if (len === 6) value = macStr(b, p);
      else value = le16(b, p);
      if (name === 'Beacon interval') value = `${value} TU`;
      if (name === 'Capabilities') {
        const caps = le16(b, p);
        const c = field(n, name, p, 2, hx(caps));
        bitField(c, 'ESS', p, 2, caps, 0x0001, caps & 1 ? 'Yes' : 'No');
        bitField(c, 'IBSS', p, 2, caps, 0x0002, caps & 2 ? 'Yes' : 'No');
        bitField(c, 'Privacy', p, 2, caps, 0x0010, caps & 16 ? 'Yes' : 'No');
        ctx.s.privacy = (caps & 16) !== 0;
      } else field(n, name, p, len, value);
      if (name === 'Reason code') ctx.s.info = `${ctx.s.subtype}, reason ${value}`;
      p += len;
    }
  }
  if ([0, 1, 2, 3, 4, 5, 8, 11].includes(st)) elements(ctx, p, end, st === 4);
  if (ctx.s.ssid) ctx.s.info = `${ctx.s.subtype}, SSID ${ctx.s.ssid}`;
  if ((st === 8 || st === 5) && !ctx.s.security) ctx.s.security = ctx.s.privacy ? 'WEP' : 'Open';
}

// ---------------------------------------------------------------- serial protocols

const MODBUS_FN = { 1: 'Read coils', 2: 'Read discrete inputs', 3: 'Read holding registers', 4: 'Read input registers', 5: 'Write single coil', 6: 'Write single register', 15: 'Write multiple coils', 16: 'Write multiple registers', 17: 'Report server ID', 43: 'Encapsulated interface' };

function modbus(ctx) {
  const { b } = ctx;
  const n = ctx.layer('Modbus RTU', 0, b.length);
  ctx.protos.add('modbus');
  ctx.s.protocol = 'Modbus RTU'; ctx.s.type = 'Serial';
  ctx.need(0, 4);
  const slave = b[0];
  const fn = b[1];
  const base = fn & 0x7f;
  const name = MODBUS_FN[base] || `Function ${base}`;
  const end = b.length - 2;
  field(n, 'Unit (slave) address', 0, 1, slave);
  field(n, 'Function code', 1, 1, `${fn} (${name}${fn & 0x80 ? ', exception' : ''})`);
  ctx.add('modbus.slave', slave); ctx.add('modbus.func', base);
  let kind = '';
  if (fn & 0x80) { field(n, 'Exception code', 2, 1, b[2]); kind = `exception ${b[2]}`; }
  else if (base >= 1 && base <= 4 && b[2] === end - 3) {
    kind = 'response';
    field(n, 'Byte count', 2, 1, b[2]);
    if (base >= 3 && b[2] % 2 === 0) for (let o = 3, i = 0; o + 1 < end; o += 2, i++) field(n, `Register +${i}`, o, 2, `${be16(b, o)} (${hx(be16(b, o))})`);
    else if (end > 3) field(n, 'Bits', 3, end - 3, Array.from(b.subarray(3, end), (x) => x.toString(2).padStart(8, '0')).join(' '));
  } else if (base >= 1 && base <= 6 && b.length === 8) {
    kind = base <= 4 ? 'request' : 'request or echo';
    field(n, 'Start address', 2, 2, be16(b, 2));
    field(n, base <= 4 ? 'Quantity' : 'Value', 4, 2, be16(b, 4));
  } else if ((base === 15 || base === 16) && end >= 6) {
    field(n, 'Start address', 2, 2, be16(b, 2));
    field(n, 'Quantity', 4, 2, be16(b, 4));
    kind = end === 6 ? 'response' : 'request';
    if (end > 7) field(n, 'Data', 7, end - 7, `${b[6]} bytes`);
  } else if (end > 2) field(n, 'Data', 2, end - 2, `${end - 2} bytes`);
  const c = addCheck(ctx, 'Modbus CRC-16', end, 2, le16(b, end), crc16Modbus(b.subarray(0, end)), 4);
  field(n, 'CRC-16 (low byte first)', end, 2, checkText(c), { status: c.status });
  n.value = `unit ${slave}, ${name}${kind ? `, ${kind}` : ''}`;
  ctx.s.source = `unit ${slave}`;
  ctx.s.subtype = kind || name;
  ctx.s.info = n.value;
}

const NMEA_NAMES = {
  GGA: ['UTC time', 'Latitude', 'N/S', 'Longitude', 'E/W', 'Fix quality', 'Satellites used', 'HDOP', 'Altitude', 'Altitude unit', 'Geoid separation', 'Separation unit', 'DGPS age', 'DGPS station'],
  RMC: ['UTC time', 'Status', 'Latitude', 'N/S', 'Longitude', 'E/W', 'Speed (knots)', 'Course', 'Date', 'Magnetic variation', 'Variation E/W', 'Mode'],
};

function nmea(ctx) {
  const { b } = ctx;
  const n = ctx.layer('NMEA 0183', 0, b.length);
  ctx.protos.add('nmea');
  ctx.s.protocol = 'NMEA 0183'; ctx.s.type = 'Serial';
  let end = b.length;
  while (end && (b[end - 1] === 10 || b[end - 1] === 13)) end--;
  if (!end || (b[0] !== 0x24 && b[0] !== 0x21)) throw new Truncated('an NMEA sentence starts with $ or !');
  const star = b.lastIndexOf(0x2a, end - 1);
  const bodyEnd = star > 0 ? star : end;
  const parts = ascii(b.subarray(1, bodyEnd)).split(',');
  const kind = parts[0].slice(2);
  field(n, 'Talker', 1, Math.min(2, parts[0].length), parts[0].slice(0, 2));
  field(n, 'Sentence', 3, Math.max(0, parts[0].length - 2), kind);
  let o = 1 + parts[0].length + 1;
  parts.slice(1).forEach((p, i) => {
    field(n, NMEA_NAMES[kind]?.[i] || `Field ${i + 1}`, o, p.length, p || '(empty)');
    o += p.length + 1;
  });
  if (star > 0 && end - star >= 3) {
    let x = 0;
    for (let i = 1; i < star; i++) x ^= b[i];
    const found = parseInt(ascii(b.subarray(star + 1, star + 3)), 16);
    const c = addCheck(ctx, 'NMEA checksum (XOR)', star + 1, 2, Number.isNaN(found) ? 0 : found, x, 2);
    field(n, 'Checksum', star, 3, checkText(c), { status: c.status });
  }
  ctx.s.source = parts[0];
  ctx.s.subtype = kind || 'sentence';
  n.value = ascii(b.subarray(0, end));
  ctx.s.info = n.value;
}

// ---------------------------------------------------------------- byte-stuffed frames

/** Unescape one SLIP frame. map[i] is the position of decoded byte i in the input. */
export function slipDecode(b) {
  const out = [];
  const map = [];
  for (let i = 0; i < b.length; i++) {
    if (b[i] === 0xc0) continue;
    map.push(i);
    if (b[i] === 0xdb && (b[i + 1] === 0xdc || b[i + 1] === 0xdd)) out.push(b[++i] === 0xdc ? 0xc0 : 0xdb);
    else out.push(b[i]);
  }
  return { data: Uint8Array.from(out), map };
}

/** Decode one COBS frame (with or without its trailing zero delimiter). */
export function cobsDecode(b) {
  const out = [];
  const map = [];
  const end = b[b.length - 1] === 0 ? b.length - 1 : b.length;
  let i = 0;
  while (i < end) {
    const code = b[i];
    if (code === 0) throw new Truncated(`COBS: zero byte inside the frame at offset ${i}`);
    if (i + code > end) throw new Truncated(`COBS: block at offset ${i} runs past the end`);
    for (let j = 1; j < code; j++) { out.push(b[i + j]); map.push(i + j); }
    i += code;
    if (code < 0xff && i < end) { out.push(0); map.push(i); }
  }
  return { data: Uint8Array.from(out), map };
}

function remap(node, map, last) {
  const first = map[node.off] ?? last;
  const final = node.len ? map[node.off + node.len - 1] ?? last : first - 1;
  return { ...node, off: first, len: final - first + 1, children: node.children.map((c) => remap(c, map, last)) };
}

function stuffed(ctx, label, decode) {
  const { b } = ctx;
  const n = ctx.layer(`${label} framing`, 0, b.length);
  ctx.protos.add(label.toLowerCase());
  ctx.s.protocol = label; ctx.s.type = 'Serial';
  const { data, map } = decode(b);
  n.value = `${b.length} bytes on the wire, ${data.length} decoded`;
  ctx.s.info = n.value;
  if (!data.length) return;
  const inner = dissect(data, detectLink(data, true));
  const last = b.length - 1;
  field(n, 'Decoded bytes', map[0], map.at(-1) - map[0] + 1, Array.from(data.subarray(0, 32), hexByte).join(' ') + (data.length > 32 ? ' ...' : ''));
  ctx.tree.push(...inner.tree.map((t) => remap(t, map, last)));
  ctx.checks.push(...inner.checks.map((c) => ({ ...c, off: map[c.off] ?? last })));
  for (const [k, v] of Object.entries(inner.fields)) (ctx.fields[k] ||= []).push(...v);
  inner.protos.forEach((p) => ctx.protos.add(p));
  if (inner.link !== 'raw') Object.assign(ctx.s, inner.summary, { type: 'Serial', protocol: `${label} / ${inner.summary.protocol}` });
}

// ---------------------------------------------------------------- entry points

const ETHERTYPES = new Set([0x0800, 0x0806, 0x86dd, 0x8100, 0x88a8, 0x888e, 0x88cc]);

function looks80211(b, o) {
  if (b.length - o < 10 || (b[o] & 3) !== 0) return false;
  const type = (b[o] >> 2) & 3;
  const st = b[o] >> 4;
  if (type === 0) return (MGMT[st] !== undefined) && b.length - o >= 24;
  if (type === 2) return (DATA[st] !== undefined) && b.length - o >= 24 && (b[o + 1] & 3) !== 0;
  return type === 1 && st >= 10 && st <= 13 && b.length - o <= 24 && (b[o + 1] & 0xfb) === 0;
}

/** Best guess of what the first byte is. Returns a LINKS id; 'raw' when nothing fits. */
export function detectLink(b, inner = false) {
  if (!b.length) return 'raw';
  if (b.length >= 8 && b[0] === 0 && b[1] === 0) {
    const len = le16(b, 2);
    if (len >= 8 && len < b.length && looks80211(b, len)) return 'radiotap';
  }
  if (b.length >= 9 && b[0] === 0x24 && b.subarray(1, 6).every((c) => c >= 0x41 && c <= 0x5a)) return 'nmea';
  if (!inner && b.length > 2 && b[0] === 0xc0 && b[b.length - 1] === 0xc0) return 'slip';
  if (b.length >= 20 && (b[0] >> 4) === 4 && (b[0] & 15) >= 5 && be16(b, 2) >= 20 && be16(b, 2) <= b.length) {
    const ihl = (b[0] & 15) * 4;
    if (ihl <= b.length && internetChecksum(b.subarray(0, ihl)) === 0) return 'ip';
  }
  if (b.length >= 40 && (b[0] >> 4) === 6 && be16(b, 4) + 40 === b.length) return 'ip';
  if (b.length >= 14 && ETHERTYPES.has(be16(b, 12))) return 'ethernet';
  if (b.length >= 4 && b.length <= 256 && crc16Modbus(b.subarray(0, b.length - 2)) === le16(b, b.length - 2)) return 'modbus';
  if (looks80211(b, 0)) return 'ieee80211';
  return 'raw';
}

/**
 * Dissect one frame. link is a LINKS id ('auto' guesses).
 * Returns { link, detected, tree, checks, fields, protos, summary, error }.
 */
export function dissect(bytes, link = 'auto') {
  const detected = link === 'auto';
  const use = detected ? detectLink(bytes) : link;
  const ctx = makeContext(bytes);
  let error = '';
  try {
    if (!bytes.length) throw new Truncated('no bytes');
    if (use === 'ethernet') ethernet(ctx);
    else if (use === 'radiotap') radiotap(ctx);
    else if (use === 'ieee80211') wlan(ctx, 0, false);
    else if (use === 'ip') { ctx.s.type = 'IP'; ipAny(ctx, 0, bytes.length); }
    else if (use === 'sll') sll(ctx);
    else if (use === 'null') { ctx.need(0, 4); field(ctx.layer('BSD loopback', 0, 4), 'Address family', 0, 4, hx(be32(bytes, 0), 8)); ctx.s.type = 'IP'; ipAny(ctx, 4, bytes.length); }
    else if (use === 'modbus') modbus(ctx);
    else if (use === 'nmea') nmea(ctx);
    else if (use === 'slip') stuffed(ctx, 'SLIP', slipDecode);
    else if (use === 'cobs') stuffed(ctx, 'COBS', cobsDecode);
    else { payload(ctx, 0, bytes.length, 'Raw data'); ctx.s.info = ascii(bytes.subarray(0, 64)); }
  } catch (e) {
    // Anything a malformed frame can provoke ends up here: keep what was decoded.
    error = e.message;
    const at = ctx.tree.at(-1);
    if (at) field(at, 'Decode stopped', at.off, at.len, error, { status: 'bad' });
    else ctx.layer('Malformed', 0, bytes.length, error).status = 'bad';
    ctx.s.info = ctx.s.info ? `${ctx.s.info} [${error}]` : `[${error}]`;
    addFcs(ctx);
  }
  let id = 0;
  const number = (nodes) => nodes.forEach((x) => { x.id = ++id; number(x.children); });
  number(ctx.tree);
  return { link: use, detected, tree: ctx.tree, checks: ctx.checks, fields: ctx.fields, protos: ctx.protos, summary: ctx.s, error };
}

/** The deepest tree node whose bytes include `offset`. */
export function nodeAt(tree, offset) {
  let best = null;
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      if (offset < n.off || offset >= n.off + n.len) continue;
      if (!best || depth > best.depth || (depth === best.depth && n.len < best.node.len)) best = { node: n, depth };
      walk(n.children, depth + 1);
    }
  };
  walk(tree, 0);
  return best?.node || null;
}
