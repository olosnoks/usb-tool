import { describe, it, expect, vi } from 'vitest';
vi.mock('leaflet', () => ({ default: {} }));
import React from 'react';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import PacketAnalyzerWorkbench, { framesFromFile } from '../src/components/tools/PacketAnalyzerWorkbench';
import ProtocolPacketLab from '../src/components/tools/ProtocolPacketLab';
import { generatePcapBuffer } from '../src/utils/pcapExporter';
import { SAMPLE_PACKETS } from '../src/data/samples/packet-analyzerSample';

const wrap = (el) => renderToString(<SerialProvider>{el}</SerialProvider>);

describe('PacketAnalyzerWorkbench initial state', () => {
  const html = wrap(<PacketAnalyzerWorkbench />);
  it('starts empty, without sample data or a LIVE claim', () => {
    expect(html).not.toContain('LIVE MONITORING');
    expect(html).not.toContain('Built-in example frames');
    expect(html).not.toContain('Example-Lab');
    expect(html).toContain('No frames loaded');
    expect(html).toContain('data-empty-state');
  });
  it('offers paste, open, serial follow (disabled without a port) and a labelled sample', () => {
    expect(html).toContain('Decode bytes');
    expect(html).toContain('Open capture');
    expect(html).toContain('Load sample capture');
    expect(html).toContain('No serial port: connect one in the header.');
    expect(html).toMatch(/type="checkbox" disabled=""/);
  });
});

describe('ProtocolPacketLab shell', () => {
  it('shows the model plate and an idle lamp', () => {
    const html = wrap(<ProtocolPacketLab />);
    expect(html).toContain('data-product-shell');
    expect(html).toContain('PKT-LAB');
    expect(html).toContain('data-state="idle"');
  });
  it('opens the view named by the tool id', () => {
    expect(wrap(<ProtocolPacketLab initialTab="hex" />)).toContain('No bytes yet');
    expect(wrap(<ProtocolPacketLab initialTab="packets" />)).toContain('No frames yet');
    expect(wrap(<ProtocolPacketLab initialTab="kismet" />)).toContain('Connect Kismet');
  });
});

describe('framesFromFile', () => {
  const pcap = generatePcapBuffer(SAMPLE_PACKETS.filter((p) => p.link === 'radiotap').map((p) => ({ data: p.bytes, timestamp: p.timeMs })));
  it('opens a radiotap capture', () => {
    const r = framesFromFile('a.pcap', pcap);
    expect(r.frames).toHaveLength(7);
    expect(r.frames[0]).toMatchObject({ subtype: 'Beacon', ssid: 'Example-Lab', origin: 'pcap' });
  });
  it('rejects a .pcap that is not a capture', () => {
    expect(() => framesFromFile('x.pcap', new Uint8Array(64))).toThrow(/magic/i);
  });
  it('reads hex text and single binary files', () => {
    expect(framesFromFile('a.txt', new TextEncoder().encode('01 02\n\n03 04')).frames).toHaveLength(2);
    expect(framesFromFile('a.bin', Uint8Array.from([0, 1, 2, 250])).frames).toHaveLength(1);
  });
});
