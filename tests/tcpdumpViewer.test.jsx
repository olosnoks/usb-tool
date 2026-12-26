import React from 'react';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import TcpdumpViewerWorkbench, { filterForField } from '../src/components/tools/TcpdumpViewerWorkbench';
import { fieldAtOffset, fmtEndpoint } from '../src/components/tools/TcpdumpViewerViews';
import {
  parsePcap, decodePacketDetail, compileFilter, checkFilter, conversations, conversationFilter, endpoints,
  protocolTree, timeHistogram, packetsToJson,
} from '../src/utils/pcap';
import { buildSampleCapture } from '../src/data/samples/tcpdump-viewerSample';

const render = (props) => renderToString(<TcpdumpViewerWorkbench {...props} />).replace(/<!-- -->/g, '');
const res = parsePcap(buildSampleCapture());
const pk = res.packets;
const find = (re) => pk.find((p) => re.test(p.info));
const count = (f) => pk.filter(compileFilter(f)).length;

describe('PCAP viewer rendering', () => {
  it('opens empty, says what to load and shows no data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No capture loaded');
    expect(html).toContain('PCAP-VIEW');
    expect(html).toContain('Load example capture');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain('192.0.2.');
  });
  it('labels the example capture and shows the three panes', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Simulated data');
    expect(html).toContain('aria-label="Packet list"');
    expect(html).toContain('aria-label="Packet details"');
    expect(html).toContain('aria-label="Packet bytes"');
    expect(html).toContain('cut short by the snaplen');
  });
  it('renders the statistics tab', () => {
    const html = render({ initialSample: true, initialView: 'statistics' });
    expect(html).toContain('Protocol hierarchy');
    expect(html).toContain('Packets over time');
    expect(html).toContain('conversations');
  });
});

describe('sample capture', () => {
  it('uses only documentation and local addresses', () => {
    const ok = /^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|2001:db8:|0\.0\.0\.0$|255\.255\.255\.255$)/;
    for (const p of pk) {
      if (p.src) expect(p.src).toMatch(ok);
      if (p.dst) expect(p.dst).toMatch(ok);
    }
  });
  it('decodes DHCP, the snaplen cuts and the TCP diagnostics', () => {
    expect(res).toMatchObject({ format: 'pcapng', snaplen: 400, warnings: [], truncated: false });
    expect(pk[0].info).toMatch(/^Discover 02:00:5E:10:00:11/);
    expect(res.slicedCount).toBe(pk.filter((p) => p.caplen < p.origlen).length);
    expect(res.slicedCount).toBeGreaterThan(0);
    expect(count('retransmission')).toBe(2); // the repeated data segment and the repeated SYN
    expect(count('rst')).toBe(2);
    expect(count('zerowindow')).toBe(1);
    expect(count('anomaly')).toBe(5);
    expect(count('truncated')).toBe(res.slicedCount);
  });
  it('reports the on-wire payload length of a cut segment and the HTTP Host', () => {
    expect(pk.find((p) => p.caplen < p.origlen && p.l4 === 'TCP' && /^ACK Len=/.test(p.info)).info).toBe('ACK Len=1460');
    expect(find(/^GET /).http.host).toBe('files.example.org');
  });
});

describe('filter and summaries', () => {
  it('negates terms', () => {
    expect(count('not tcp') + count('tcp')).toBe(pk.length);
    expect(count('!arp')).toBe(pk.length - count('arp'));
  });
  it('explains malformed filters with a position', () => {
    expect(checkFilter('tcp port https')).toBe('"port" at character 5 needs a number from 0 to 65535.');
    expect(checkFilter('host')).toContain('character 1');
    expect(checkFilter('udp ip.addr==192.0.2.1')).toContain('character 5');
    expect(checkFilter('tcp or udp')).toContain('not supported');
    expect(checkFilter('tcp not')).toContain('needs a term');
    expect(checkFilter('tcp port 443 and not host 192.0.2.10')).toBeNull();
  });
  it('a conversation row becomes a filter that selects its packets', () => {
    for (const c of conversations(pk).filter((x) => x.hostA && x.portA)) {
      expect(count(conversationFilter(c))).toBeGreaterThanOrEqual(c.packets);
    }
    const tls = conversations(pk).find((c) => c.a === '192.0.2.10:49822');
    expect(count(conversationFilter(tls))).toBe(tls.packets);
  });
  it('totals endpoints, protocol tree and time slices', () => {
    const total = pk.reduce((n, p) => n + p.origlen, 0);
    const ends = endpoints(pk);
    expect(ends.reduce((n, e) => n + e.txBytes, 0)).toBe(total);
    expect(protocolTree(pk).filter((n) => n.depth === 0).map((n) => n.packets)).toEqual([pk.length]);
    const h = timeHistogram(pk, 60);
    expect(h.bins).toHaveLength(60);
    expect(h.bins.reduce((n, b) => n + b.packets, 0)).toBe(pk.length);
    expect(timeHistogram([pk[0]]).bins).toEqual([{ packets: 1, bytes: pk[0].origlen }]);
  });
  it('exports JSON with one row per packet', () => {
    const rows = JSON.parse(packetsToJson(pk));
    expect(rows).toHaveLength(pk.length);
    expect(rows[0]).toMatchObject({ no: 1, protocol: 'DHCP', destinationPort: 67 });
  });
});

describe('tree and hex linking', () => {
  const hello = find(/SNI=www\.example\.com/);
  const layers = decodePacketDetail(hello);
  const text = ([o, n]) => String.fromCharCode(...hello.data.subarray(o, o + n));
  it('points each field at its bytes', () => {
    const sni = layers.find((l) => l.name === 'TLS').fields.find(([k]) => k === 'SNI');
    expect(text(sni[2])).toBe('www.example.com');
    const ip = layers.find((l) => l.name === 'IPv4').fields.find(([k]) => k === 'Source');
    expect([...hello.data.subarray(ip[2][0], ip[2][0] + 4)]).toEqual([192, 0, 2, 10]);
    expect(fieldAtOffset(layers, ip[2][0])).toMatchObject({ layer: 'IPv4', field: 'Source' });
    expect(fieldAtOffset(layers, 9999)).toBeNull();
  });
  it('offers a filter for address, port and name fields', () => {
    expect(filterForField({ layer: 'IPv4', field: 'Source', value: '192.0.2.10' })).toBe('host 192.0.2.10');
    expect(filterForField({ layer: 'TCP', field: 'Destination port', value: 443 })).toBe('port 443');
    expect(filterForField({ layer: 'TCP', field: 'Seq', value: 1 })).toBe('');
    expect(fmtEndpoint('2001:db8::1', 53)).toBe('[2001:db8::1]:53');
  });
  it('rejects the text fixture with a message and reads the cut pcap fixture', () => {
    const load = (n) => new Uint8Array(readFileSync(`tests/fixtures/tcpdump-viewer/${n}`));
    expect(() => parsePcap(load('not-a-capture.pcap'))).toThrow(/Not a pcap/);
    const web = parsePcap(load('web-session.pcap'));
    expect(web.packetCount).toBe(30);
    expect(web.slicedCount).toBeGreaterThan(0);
  });
});
