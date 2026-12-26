import { describe, it, expect } from 'vitest';
import { dissect, detectLink, nodeAt, crc32, internetChecksum, cobsDecode, slipDecode } from '../src/utils/packetDissect';
import { parseInput, interpret, checksumTable, applyTemplate } from '../src/utils/packetInput';
import { cutFrames } from '../src/utils/packetFraming';
import { makeFrame, compileDisplayFilter, wlanSummary, framesToPcap, serialToFrame } from '../src/utils/packetFrames';
import { parsePcap } from '../src/utils/pcap';
import { SAMPLE_PACKETS, SAMPLE_STREAM } from '../src/data/samples/packet-analyzerSample';

const frames = SAMPLE_PACKETS.map((p, i) => makeFrame(p.bytes, { id: i + 1, origin: 'demo', link: p.link, timeMs: p.timeMs, t0Ms: SAMPLE_PACKETS[0].timeMs }));
const byProto = (name) => frames.find((f) => f.protocol === name);
const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children)]);
const named = (d, name) => flatten(d.tree).find((n) => n.name === name);

describe('sample capture', () => {
  it('every frame decodes fully and every checksum in it is correct', () => {
    for (const p of SAMPLE_PACKETS) {
      const d = dissect(p.bytes, p.link);
      expect(d.error).toBe('');
      expect(d.checks.filter((c) => c.status !== 'ok')).toEqual([]);
    }
  });
  it('auto detection agrees with the declared link type', () => {
    for (const p of SAMPLE_PACKETS) expect(detectLink(p.bytes)).toBe(p.link);
  });
  it('labels frames by what their bytes say', () => {
    expect(frames.map((f) => f.protocol)).toEqual([
      '802.11 Beacon', '802.11 Probe Req', '802.11 Probe Resp', 'EAPOL 4-Way #1', 'EAPOL 4-Way #2', 'EAPOL 4-Way #3', 'EAPOL 4-Way #4',
      'ARP', 'ICMP', 'DNS', 'DNS', 'TCP', 'HTTP', 'TLS', 'Modbus RTU', 'Modbus RTU', 'NMEA 0183',
    ]);
  });
});

describe('layer tree', () => {
  it('beacon: radiotap, frame control, SSID, RSN and FCS with byte positions', () => {
    const p = SAMPLE_PACKETS[0].bytes;
    const d = dissect(p, 'radiotap');
    expect(d.tree.map((n) => n.name)).toEqual(['Radiotap', '802.11', 'Fixed parameters', 'Tagged parameters', 'Frame check sequence']);
    const ssid = named(d, 'SSID');
    expect(ssid.value).toBe('Example-Lab');
    expect(new TextDecoder().decode(p.subarray(ssid.off + 2, ssid.off + ssid.len))).toBe('Example-Lab');
    expect(named(d, 'AKM suite').value).toBe('PSK');
    expect(d.summary).toMatchObject({ channel: 6, rssi: -48, security: 'WPA2', bssid: '02:00:5E:10:00:01' });
  });
  it('TCP/IP: fields, DNS answer, HTTP host and TLS SNI', () => {
    expect(byProto('DNS').fields['dns.qry.name']).toEqual(['www.example.com']);
    expect(frames[10].info).toContain('198.51.100.7');
    expect(byProto('HTTP').fields['http.host']).toEqual(['www.example.com']);
    expect(byProto('TLS').fields['tls.sni']).toEqual(['www.example.com']);
  });
  it('nodeAt picks the deepest field covering a byte', () => {
    const d = dissect(SAMPLE_PACKETS[8].bytes, 'ethernet');
    expect(nodeAt(d.tree, 26).name).toBe('Source address');
  });
  it('flags a wrong checksum', () => {
    const bad = Uint8Array.from(SAMPLE_PACKETS[8].bytes);
    bad[24] ^= 0xff;
    const d = dissect(bad, 'ethernet');
    expect(d.checks.find((c) => c.name === 'IPv4 header checksum').status).toBe('bad');
    const air = Uint8Array.from(SAMPLE_PACKETS[0].bytes);
    air[40] ^= 1;
    expect(dissect(air, 'radiotap').checks[0].status).toBe('bad');
  });
  it('never throws on truncated, random or mislabelled input', () => {
    const links = ['ethernet', 'radiotap', 'ieee80211', 'ip', 'sll', 'null', 'modbus', 'nmea', 'slip', 'cobs', 'raw', 'auto'];
    for (const p of SAMPLE_PACKETS) {
      for (let n = 0; n <= p.bytes.length; n += 3) expect(() => dissect(p.bytes.subarray(0, n), p.link)).not.toThrow();
      for (const l of links) expect(() => dissect(p.bytes, l)).not.toThrow();
    }
    let seed = 1;
    for (let i = 0; i < 500; i++) {
      const junk = Uint8Array.from({ length: i % 90 }, () => { seed = (seed * 48271) % 2147483647; return seed & 255; });
      for (const l of links) expect(() => dissect(junk, l)).not.toThrow();
    }
  });
  it('says where a short frame stops', () => {
    expect(dissect(SAMPLE_PACKETS[8].bytes.subarray(0, 20), 'ethernet').error).toMatch(/truncated at offset 14/);
  });
  it('decodes SLIP and keeps byte positions in the escaped input', () => {
    const d = dissect(Uint8Array.from([0xc0, 0x45, 0xdb, 0xdc, 0xc0]), 'slip');
    expect(Array.from(slipDecode(Uint8Array.from([0xc0, 0x45, 0xdb, 0xdc, 0xc0])).data)).toEqual([0x45, 0xc0]);
    expect(d.tree[0].name).toBe('SLIP framing');
  });
  it('decodes COBS', () => {
    expect(Array.from(cobsDecode(Uint8Array.from([3, 0x11, 0x22, 2, 0x33, 0])).data)).toEqual([0x11, 0x22, 0, 0x33]);
  });
  it('known checksum vectors', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(internetChecksum(Uint8Array.from([0, 1, 0xf2, 3, 0xf4, 0xf5, 0xf6, 0xf7]))).toBe(0x220d);
  });
});

describe('parseInput', () => {
  const want = [0x80, 0x00, 0xff, 0x01];
  it.each([
    ['80 00 ff 01', 'hex'],
    ['80:00:ff:01', 'hex'],
    ['\\x80\\x00\\xff\\x01', 'hex'],
    ['uint8_t d[] = { 0x80, 0x00, 0xff, 0x01 };', 'c-array'],
    ['gAD/AQ==', 'base64'],
    ['0000   80 00 ff 01                                       ....', 'hexdump'],
    ['00000000: 8000 ff01                                ....', 'hexdump'],
    ['00000000  80 00 ff 01                                       |....|', 'hexdump'],
    ['\t0x0000:  8000 ff01', 'hexdump'],
  ])('reads %s', (text, format) => {
    const r = parseInput(text);
    expect(r.format).toBe(format);
    expect(Array.from(r.frames[0])).toEqual(want);
  });
  it('does not take the ASCII column of a dump as bytes', () => {
    const r = parseInput('00000000: 6162 6364 6566 6768 696a 6b6c 6d6e 6f70  abcdefghijklmnop\n00000010: 6162  ab');
    expect(r.frames[0]).toHaveLength(18);
  });
  it('splits frames at blank lines and reports the position of bad input', () => {
    expect(parseInput('01 02\n\n03').frames).toHaveLength(2);
    expect(() => parseInput('01 02\n03 zz')).toThrow(/line 2, column 4/);
    expect(() => parseInput('0102030')).toThrow(/Odd number/);
    expect(() => parseInput('   ')).toThrow(/Nothing/);
  });
  it('recognises a pasted capture file', () => {
    const { bytes } = framesToPcap(frames);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
    expect(parseInput(hex).format).toBe('capture');
  });
});

describe('byte toolbox', () => {
  const b = Uint8Array.from([0x11, 0x03, 0x00, 0x6b, 0x00, 0x03, 0x76, 0x87]);
  it('reads both byte orders', () => {
    const row = interpret(b, 2, 2).find((r) => r.label === 'uint16');
    expect([row.be, row.le]).toEqual(['107', '27392']);
  });
  it('finds the CRC that follows a range', () => {
    expect(checksumTable(b, 0, 6).find((r) => r.id === 'modbus').match).toBe('little-endian');
  });
  it('applies a struct template and reports errors by field', () => {
    const rows = applyTemplate('u8 unit; u8 fn; u16be addr; u16be count; u16le crc; u32be past', b);
    expect(rows.map((r) => r.value).slice(0, 4)).toEqual(['17', '3', '107', '3']);
    expect(rows.at(-1).value).toMatch(/past the end/);
    expect(() => applyTemplate('u8 a; nope b', b)).toThrow(/field 2/);
  });
});

describe('framer', () => {
  it('cuts start/end, SLIP, COBS, line and fixed frames and keeps the rest', () => {
    expect(cutFrames([9, 0xaa, 1, 0x55, 0xaa, 2], 'startEnd')).toMatchObject({ frames: [Uint8Array.from([0xaa, 1, 0x55])], rest: [0xaa, 2] });
    expect(cutFrames([0xc0, 1, 0xc0, 0xc0, 2, 0xc0], 'slip').frames.map((f) => Array.from(f))).toEqual([[0xc0, 1, 0xc0], [0xc0, 2, 0xc0]]);
    expect(cutFrames([2, 1, 0, 2, 2, 0], 'cobs').frames).toHaveLength(2);
    expect(cutFrames([65, 10, 66], 'line')).toMatchObject({ rest: [66] });
    expect(cutFrames([1, 2, 3, 4, 5], 'fixedLen', { length: 2 })).toMatchObject({ rest: [5] });
    expect(cutFrames(new Array(10).fill(7), 'line', { maxBytes: 4 }).frames).toHaveLength(2);
  });
  it('finds the frames of the sample stream', () => {
    expect(cutFrames(Array.from(SAMPLE_STREAM), 'startEnd').frames).toHaveLength(4);
    expect(cutFrames(Array.from(SAMPLE_STREAM), 'slip').frames.length).toBeGreaterThanOrEqual(2);
  });
  it('serial lines are dissected or shown as text', () => {
    expect(serialToFrame(new TextEncoder().encode('hello\r\n'), 1, 0)).toMatchObject({ protocol: 'Serial', info: 'hello' });
  });
});

describe('display filter', () => {
  const run = (q) => frames.filter(compileDisplayFilter(q)).map((f) => f.id);
  it.each([
    ['eapol', [4, 5, 6, 7]],
    ['eapol.msg == 3', [6]],
    ['wlan.ssid == "Example-Lab"', [1, 3]],
    ['tcp.port == 80', [12, 13]],
    ['ip.addr == 198.51.100.7 && !tcp', [9]],
    ['dns || arp', [8, 10, 11]],
    ['(udp or icmp) and ip.src == 192.0.2.10', [9, 10]],
    ['tls.sni contains example', [14]],
    ['radiotap.rssi < -55', [2, 5, 7]],
    ['gpgga', [17]],
  ])('%s', (q, ids) => expect(run(q)).toEqual(ids));
  it('reports errors', () => {
    expect(() => compileDisplayFilter('(tcp')).toThrow(/position 1/);
    expect(() => compileDisplayFilter('nope.x == 1')).toThrow(/unknown field/);
    expect(() => compileDisplayFilter('tcp.port ==')).toThrow(/needs a value/);
  });
});

describe('summaries and export', () => {
  it('summarises the network: stations and which EAPOL messages are present', () => {
    const { networks, probes } = wlanSummary(frames);
    expect(networks).toHaveLength(1);
    expect(networks[0]).toMatchObject({ ssid: 'Example-Lab', channel: 6, security: 'WPA2', beacons: 1, clients: ['02:00:5E:10:00:42'] });
    expect(networks[0].handshake[0]).toMatchObject({ messages: [1, 2, 3, 4], complete: true });
    expect(probes[0].ssids).toEqual(['Broadcast (Wildcard)']);
  });
  it('writes a pcap of one link type and counts the rest', () => {
    const r = framesToPcap(frames);
    expect(r).toMatchObject({ count: 7, skipped: 10 });
    expect(parsePcap(r.bytes).packets).toHaveLength(r.count);
  });
  it('writes Ethernet packets with their own link type', () => {
    const r = framesToPcap(frames.slice(7, 14));
    const back = parsePcap(r.bytes);
    expect(back.linktype).toBe(1);
    expect(back.packets).toHaveLength(7);
  });
});
