import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import CanBusWorkbench, { canLamp } from '../src/components/tools/CanBusWorkbench';

const render = (props) => renderToString(<SerialProvider><CanBusWorkbench {...props} /></SerialProvider>).replace(/<!-- -->/g, '');

describe('CanBusWorkbench', () => {
  it('opens with an empty state, an offline lamp and no data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No CAN adapter');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('CAN-SCAN');
    expect(html).not.toContain('Simulated data');
  });
  it('sample mode is labelled, never connected, and shows decoded frames', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>Bus on<');
    expect(html).toContain('ENGINE');
    expect(html).toContain('EngineSpeed=');
  });
  it('keeps transmit and diagnostics disabled with a reason on the sample', () => {
    const tx = render({ initialSample: true, initialMode: 'transmit' });
    expect(tx).toContain('Transmit is off:');
    expect(tx).toMatch(/disabled="" title="the sample vehicle is loaded[^"]*"[^>]*>(?:(?!<\/button>).)*Send/);
    const uds = render({ initialSample: true, initialMode: 'uds' });
    expect(uds).toContain('Requests are off:');
    expect(uds).toContain('never computes, guesses or brute-forces keys');
    expect(render({ initialSample: true, initialMode: 'log' })).toMatch(/disabled="" title="the sample vehicle[^"]*"[^>]*>(?:(?!<\/button>).)*Replay onto bus/);
  });
  it('shows the sample vehicle on the OBD, J1939, signal and by-ID pages', () => {
    const obd = render({ initialSample: true, initialMode: 'obd2' });
    expect(obd).toContain('SAMPLEVIN00000000');
    expect(obd).toContain('P0420');
    expect(obd).toContain('Catalyst System Efficiency');
    expect(obd).toContain('Pending');
    expect(render({ initialSample: true, initialMode: 'j1939' })).toContain('Multi-packet messages');
    expect(render({ initialSample: true, initialMode: 'signals' })).toContain('SteeringAngle');
    expect(render({ initialSample: true, initialMode: 'sniffer' })).toContain('data-testid="can-inspector"');
  });
  it('lamp goes offline when the adapter is unplugged, and SAMPLE wins', () => {
    expect(canLamp({ connected: false, lost: true, capturing: true, transmitting: true })).toEqual({ state: 'offline', label: 'Adapter lost' });
    expect(canLamp({ connected: false }).state).toBe('offline');
    expect(canLamp({ connected: true }).state).toBe('idle');
    expect(canLamp({ connected: true, capturing: true }).state).toBe('ready');
    expect(canLamp({ connected: true, capturing: true, transmitting: true }).state).toBe('busy');
    expect(canLamp({ connected: true, fault: true }).state).toBe('error');
    expect(canLamp({ sample: true, connected: true, capturing: true }).label).toBe('SAMPLE');
  });
});
