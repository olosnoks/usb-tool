import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import UsbReaWorkbench, { open_capture } from '../../src/components/tools/UsbReaWorkbench.jsx';
import PacketBrowser from '../../src/components/tools/usbrea/PacketBrowser.jsx';
import { loadUsbReaSample } from '../../src/data/samples/usb-reaSample.js';
import { run_job } from '../../src/utils/usbrea/worker.js';
import { find_descriptors } from '../../src/utils/usbrea/setupDecode.js';
import { detail_tree, frame_notes, hex_filter_error, markers_error, packet_bytes, to_csv } from '../../src/utils/usbrea/analyserView.js';

async function analysed() {
  const s = loadUsbReaSample();
  const capture = open_capture(s.name, s.bytes);
  const msgs = [];
  await run_job({ id: 1, bytes: s.bytes, name: s.name, markers: s.markersText }, (m) => msgs.push(m));
  return { s, capture, outputs: msgs[msgs.length - 1].outputs };
}
const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children || [])]);

describe('example capture', () => {
  it('is a clean, generic capture that analyses into three commands with replies', async () => {
    const { capture, outputs } = await analysed();
    expect(capture.truncated).toBeNull();
    expect(capture.devices).toEqual([{ device: 5, packets: capture.transfers.length, id: '1234:abcd' }]);
    expect(outputs.annotations.commands.map((c) => c.name).sort()).toEqual(['color', 'fan', 'mode']);
    expect(outputs.annotations.replies.length).toBeGreaterThan(0);
    expect(find_descriptors(capture.transfers).map((d) => d.kind)).toEqual(['DEVICE', 'CONFIGURATION', 'STRING', 'STRING']);
  });
});

describe('detail tree', () => {
  it('names inferred fields and their byte ranges', async () => {
    const { capture, outputs } = await analysed();
    const notes = frame_notes(outputs.annotations);
    const fan = outputs.annotations.commands.find((c) => c.name === 'fan');
    const t = capture.transfers.find((x) => x.frame === fan.frames[0]);
    const tree = flat(detail_tree(t, { note: notes.get(t.frame) }));
    expect(tree.find((n) => n.id === 'cmd').label).toBe('Inferred command: fan');
    expect(tree.find((n) => n.kind === 'value').range).toEqual([3, 5]);
    expect(tree.find((n) => n.kind === 'checksum').value).toContain('crc16_modbus');
  });

  it('decodes a setup packet and a configuration descriptor', async () => {
    const { capture } = await analysed();
    const config = find_descriptors(capture.transfers)[1];
    const reply = capture.transfers.find((t) => t.frame === config.frame);
    const tree = flat(detail_tree(reply, { descriptor: config }));
    expect(tree.filter((n) => n.label === 'Endpoint descriptor')).toHaveLength(2);
    expect(tree.find((n) => n.label === 'bMaxPower').value).toBe('100 mA');
    const request = capture.transfers.find((t) => t.setup);
    expect(flat(detail_tree(request)).find((n) => n.label === 'wLength').range).toEqual([6, 8]);
    expect(packet_bytes(request)).toHaveLength(8);
  });
});

describe('malformed input', () => {
  it('says where the hex filter goes wrong', () => {
    expect(hex_filter_error('aa 01:ff')).toBe('');
    expect(hex_filter_error('aa zz')).toContain('position 4');
  });

  it('says where the actions JSON goes wrong', () => {
    expect(markers_error('[{"label":"a","start":1}]')).toBe('');
    expect(markers_error('[\n {"label": "a" "start": 1}]')).toMatch(/line 2|not valid/);
    expect(markers_error('[{"label":"a","start":1},{"label":"b"}]')).toContain('Entry 2');
    expect(markers_error('{}')).toContain('list');
  });

  it('rejects a file that is not a capture without crashing', () => {
    expect(() => open_capture('a.txt', new TextEncoder().encode('hello world'))).toThrow(/not a pcap/);
    expect(() => open_capture('a.pcap', new Uint8Array(0))).toThrow(/empty/);
  });
});

describe('CSV export', () => {
  it('writes one row per packet and defuses formula cells', async () => {
    const { capture } = await analysed();
    const rows = capture.transfers.slice(0, 3);
    const csv = to_csv(rows, new Map([[rows[0].frame, { action: '=1+1' }]]), rows[0].ts).trim().split('\n');
    expect(csv).toHaveLength(4);
    expect(csv[1]).toContain("'=1+1");
  });
});

describe('screens', () => {
  it('starts on an empty state with one primary action', () => {
    const html = renderToString(<UsbReaWorkbench />);
    expect(html).toContain('Open a USB capture');
    expect(html).toContain('Load example');
    expect(html).toContain('No capture');
    expect(html).toContain('PROTO-RE');
    expect(html.match(/bg-indigo-400 px-3\.5/g)).toHaveLength(1);
  });

  it('lists packets with the inferred command in the info column', async () => {
    const { capture, outputs } = await analysed();
    const first = outputs.annotations.commands[0].frames[0];
    const html = renderToString(<PacketBrowser transfers={capture.transfers} ids={capture.ids} notes={outputs.annotations} selected={first} />);
    expect(html).toContain('Packet details');
    expect(html).toContain('Inferred command: ');
    expect(html).toContain('data-testid="hex-pane"');
  });
});
