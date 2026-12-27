import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import BtHciLogWorkbench, { openCapture } from '../src/components/tools/BtHciLogWorkbench.jsx';
import { HexPane, packetLayers, revealFields, startsOpen, topLayer, infoText } from '../src/components/tools/BtHciLogViews.jsx';
import { analyzeCapture, parseCapture, toHex } from '../src/utils/btsnoop.js';
import { buildSampleCapture, SAMPLE_LABEL, SAMPLE_LTK } from '../src/data/samples/bt-hci-logSample.js';

const source = { bytes: buildSampleCapture(), label: SAMPLE_LABEL, sample: true };
const analysis = analyzeCapture(parseCapture(source.bytes));
const render = (props) => renderToString(<BtHciLogWorkbench {...props} />);
const ltk = toHex(SAMPLE_LTK);

describe('BtHciLogWorkbench', () => {
  it('renders the idle state', () => {
    const html = render();
    expect(html).toContain('Bluetooth HCI Log Viewer');
    expect(html).toContain('Open capture file');
    expect(html).toContain('Load example');
    expect(html).toContain('nothing is uploaded');
    expect(html).toContain('btsnoop_hci.log');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('HCI-TRACE');
    expect(html).toContain('No capture');
  });

  it('labels the example as sample data, never as a live capture', () => {
    const html = render({ initialSource: source });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('Capture loaded');
    expect(html).toContain('Example Sensor');
    expect(html).toContain('HCI_CMD');
  });

  it('shows a loaded user file as loaded, without the sample banner', () => {
    const html = render({ initialSource: { bytes: source.bytes, label: 'my.log' } });
    expect(html).toContain('Capture loaded');
    expect(html).not.toContain('Simulated data.');
  });

  it('reports a file that is not a capture', () => {
    const html = render({ initialSource: { bytes: new TextEncoder().encode('not a capture at all'), label: 'x.log' } });
    expect(html).toContain('Cannot read file');
    expect(html).toContain('Not a btsnoop, pcap or pcapng file');
    expect(openCapture(new Uint8Array(3), 'x').analysis).toBeNull();
  });

  it('masks key material in the detail tree and hex pane', () => {
    const pk = analysis.packets.find((p) => p.smp?.name === 'Encryption Information');
    const html = render({ initialSource: source, initialSelected: pk.no });
    expect(html).toContain('Reveal keys');
    expect(html).toContain('masked');
    expect(html).toContain('••');
    expect(html).not.toContain(ltk);
    expect(html).not.toContain('>a0<!-- --> <');
  });

  it('shows the bytes only when reveal is asked for', () => {
    const pk = analysis.packets.find((p) => p.smp?.name === 'Encryption Information');
    const smp = packetLayers(pk).find((l) => l.key === 'smp');
    expect(revealFields(smp.fields, pk.sduSecrets, pk.l2capPayload)).toContainEqual(['Long term key (LTK)', ltk]);
    expect(renderToString(<HexPane bytes={pk.h4} secrets={pk.secrets} />)).not.toContain('>a0<!-- --> <');
    expect(renderToString(<HexPane bytes={pk.h4} secrets={pk.secrets} reveal />)).toContain('>a0<!-- --> <');
  });

  it('builds the layer tree with byte ranges, and folds the lower layers', () => {
    const read = analysis.packets.find((p) => p.att?.name === 'Read Response');
    const layers = packetLayers(read);
    expect(layers.map((l) => l.key)).toEqual(['h4', 'acl', 'l2cap', 'att']);
    expect(layers.map((l) => [l.start, l.end])).toEqual([[0, 1], [1, 5], [5, 9], [9, read.h4.length]]);
    expect(layers.map((l) => startsOpen(l.key, layers))).toEqual([false, false, false, true]);
    expect(topLayer(read)).toBe('att');
    expect(infoText(read)).toBe('Read Response (14 bytes)');
  });

  it('points a reassembled ATT layer at the reassembled payload', () => {
    const pk = analysis.packets.find((p) => p.l2cap?.fragments === 2);
    const att = packetLayers(pk).find((l) => l.key === 'att');
    expect(att).toMatchObject({ buf: 'sdu', start: 0, end: pk.l2capPayload.length });
    expect(infoText(pk)).toContain('(2 fragments)');
  });

  it('renders the GATT, connection, device and warning views', () => {
    const gatt = render({ initialSource: source, initialTab: 'gatt' });
    expect(gatt).toContain('Heart Rate Measurement');
    expect(gatt).toContain('Notify');
    expect(render({ initialSource: source, initialTab: 'conns' })).toContain('Follow packets');
    expect(render({ initialSource: source, initialTab: 'devices' })).toContain('Nordic Semiconductor ASA');
    expect(render({ initialSource: source, initialTab: 'warnings' })).toContain('No parser warnings');
  });

  it('says why a display filter is not applied', () => {
    const html = render({ initialSource: source, initialFilter: 'handle = 0x40' });
    expect(html).toContain('Filter not applied');
    expect(html).toContain('Use == to compare');
  });
});
