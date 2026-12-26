import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import TerminalTab, { framing, applyLineSettings } from '../src/components/tabs/TerminalTab';
import { findHexMatches } from '../src/components/terminal/HexPane';
import { hexDumpRows } from '../src/utils/consoleTools';
import { SAMPLE_ENTRIES, SAMPLE_BYTES, SAMPLE_HUNT, SAMPLE_STATS } from '../src/data/samples/terminalSample';

const serial = vi.hoisted(() => ({ value: null }));
vi.mock('../src/context/SerialContext', () => ({
  useSerial: () => serial.value,
  useOptionalSerial: () => serial.value,
  useConsolePause: () => [false, () => {}],
}));

const base = () => ({
  isConnected: false, isConnecting: false, entries: [], hexByteStream: [], baudRate: 115200,
  serialConfig: { dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' },
  transportType: 'serial', stats: { rxBytes: 0, txBytes: 0 }, hardwareSignals: {},
  activeBoardId: 'board-1', subscribeRx: () => () => {},
});
beforeEach(() => { serial.value = base(); });

const html = (el) => renderToString(el).replace(/<!-- -->/g, '');
const button = (h, label) => [...h.matchAll(/<button[^>]*>.*?<\/button>/gs)].map((m) => m[0]).find((b) => b.includes(label));

describe('TerminalTab', () => {
  it('shows an empty state and an offline lamp with no port', () => {
    const h = html(<TerminalTab />);
    expect(h).toContain('data-empty-state');
    expect(h).toContain('No serial data yet');
    expect(h).toContain('data-state="offline"');
    expect(h).toContain('TTY-1');
    expect(button(h, 'SEND')).toContain('disabled');
  });

  it('follows the connection: ready while connected, offline after it drops', () => {
    serial.value = { ...base(), isConnected: true, stats: { rxBytes: 42, txBytes: 7 } };
    const on = html(<TerminalTab />);
    expect(on).toContain('data-state="ready"');
    expect(on).toContain('Connected 115200 8N1');
    expect(on).toContain('Disconnect port');
    expect(button(on, 'Replay sample log')).toContain('disabled');
    serial.value = base();
    expect(html(<TerminalTab />)).toContain('data-state="offline"');
  });

  it('labels the sample log and blocks everything that would talk to hardware', () => {
    const h = html(<TerminalTab initialSample />);
    expect(h).toContain('Simulated data.');
    expect(h).toContain('SAMPLE');
    expect(h).not.toContain('data-state="ready"');
    expect(h).toContain('demo-firmware 1.4.0');
    for (const label of ['SEND', 'Ctrl-C', 'Capture to file', 'Break', 'Interactive']) {
      expect(button(h, label)).toContain('disabled');
    }
  });

  it('never shows sample rows over a live port', () => {
    serial.value = { ...base(), isConnected: true };
    const h = html(<TerminalTab initialSample />);
    expect(h).not.toContain('demo-firmware');
    expect(h).not.toContain('Simulated data.');
  });
});

describe('terminal helpers', () => {
  it('reopens a live port for a new baud rate, and only stores it while offline', async () => {
    const calls = [];
    const api = {
      serialConfig: { parity: 'none' },
      setBaudRate: (b) => calls.push(['baud', b]),
      setSerialConfig: (c) => calls.push(['config', c]),
      reconfigureActivePort: async (c) => calls.push(['reopen', c]),
    };
    await applyLineSettings({ ...api, isConnected: true }, { baudRate: 9600 });
    await applyLineSettings({ ...api, isConnected: false }, { baudRate: 9600 });
    await applyLineSettings({ ...api, isConnected: false }, { parity: 'even' });
    expect(calls).toEqual([['reopen', { baudRate: 9600 }], ['baud', 9600], ['config', { parity: 'even' }]]);
  });

  it('formats framing', () => {
    expect(framing({ dataBits: 7, parity: 'even', stopBits: 2 })).toBe('7E2');
  });
  it('builds a hex dump with per-direction offsets and skips system rows', () => {
    const enc = new TextEncoder();
    const rows = hexDumpRows([
      { id: 'a', type: 'sys', text: 'x' },
      { id: 'b', type: 'rx', text: 'abcde', rawBytes: enc.encode('abcde'), timestamp: 't1' },
      { id: 'c', type: 'tx', text: 'q\r\n', rawBytes: enc.encode('q\r\n'), timestamp: 't2' },
      { id: 'd', type: 'rx', text: 'f' },
    ], 4);
    expect(rows.map((r) => [r.type, r.offset, r.hex, r.ascii])).toEqual([
      ['rx', 0, '61 62 63 64', 'abcd'],
      ['rx', 4, '65', 'e'],
      ['tx', 0, '71 0D 0A', 'q..'],
      ['rx', 5, '66', 'f'],
    ]);
  });
  it('finds hex only on byte boundaries', () => {
    const bytes = [0x15, 0x5a, 0xa0, 0x55, 0xaa].map((byte, offset) => ({ byte, offset }));
    expect([...findHexMatches(bytes, '55 AA')]).toEqual([3, 4]);
    expect(findHexMatches(bytes, '').size).toBe(0);
  });
});

describe('sample data', () => {
  it('is self-consistent', () => {
    expect(SAMPLE_BYTES.length).toBe(SAMPLE_STATS.rxBytes + SAMPLE_STATS.txBytes);
    expect(SAMPLE_ENTRIES.every((e, i, a) => !i || e.rawTime >= a[i - 1].rawTime)).toBe(true);
    const best = [...SAMPLE_HUNT].sort((a, b) => b.confidence - a.confidence)[0];
    expect(best.baud).toBe(115200);
    expect(SAMPLE_HUNT.filter((r) => r.confidence > 50)).toHaveLength(1);
  });
});
