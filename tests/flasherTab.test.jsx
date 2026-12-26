import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';

const serial = vi.hoisted(() => ({ value: {} }));
vi.mock('../src/context/SerialContext', () => ({ useSerial: () => serial.value }));

import FlasherTab from '../src/components/tabs/FlasherTab';

const startButton = (html) => html.match(/<button[^>]*title="[^"]*"[^>]*>(?:(?!<\/button>).)*?Start<\/button>/)[0];

beforeEach(() => {
  serial.value = { isConnected: false, port: null, addLog: () => {}, activeBoard: { baudRate: 115200 } };
});

describe('FlasherTab', () => {
  it('first open: empty state, offline lamp, start disabled, no sample notice', () => {
    const html = renderToString(<FlasherTab />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No firmware loaded');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('FLASH-PRO');
    expect(html).not.toContain('Simulated data');
    expect(startButton(html)).toContain('disabled=""');
  });

  it('a connected port reads ready; a disconnect reads offline', () => {
    serial.value = { ...serial.value, isConnected: true, port: { getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }) } };
    expect(renderToString(<FlasherTab />)).toContain('data-state="ready"');
    expect(renderToString(<FlasherTab />)).toContain('USB 303a:1001');
    serial.value = { ...serial.value, isConnected: false, port: null };
    expect(renderToString(<FlasherTab />)).toContain('data-state="offline"');
  });

  it('sample mode: labelled, lamp says SAMPLE, flashing and reading disabled even with a port', () => {
    serial.value = { ...serial.value, isConnected: true, port: {} };
    const html = renderToString(<FlasherTab initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE</span>');
    expect(html).not.toContain('data-state="ready"');
    expect(html).toContain('data-testid="flash-map"');
    expect(html).toContain('flashing is disabled');
    expect(startButton(html)).toContain('disabled=""');
    expect(html).toContain('Disabled in sample mode');
  });
});
