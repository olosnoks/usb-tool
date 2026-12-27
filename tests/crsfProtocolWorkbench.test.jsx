import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import CrsfTelemetryWorkbench from '../src/components/tools/CrsfTelemetryWorkbench.jsx';

// Server renders (no port, no browser APIs): the empty state and the sample device.
const render = (props) => renderToString(<CrsfTelemetryWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('CrsfTelemetryWorkbench', () => {
  it('renders the empty state without a serial provider or browser APIs', () => {
    const html = render();
    expect(html).toContain('ELRS / CRSF');
    expect(html).toContain('LINK-TLM');
    expect(html).toContain('NOT CONNECTED');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('Live telemetry');
    expect(html).toContain('Device parameters');
    expect(html).toContain('Raw frames');
    expect(html).toContain('No link yet');
    expect(html).toContain('Sample device');
    expect(html).toContain('shared serial port is not available');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample device and never reads as connected', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toMatch(/Connected @/);
    expect(html).toContain('Channel monitor');
    expect(html).toContain('Flight mode ACRO');
  });

  it('shows the sample parameter tree with transmit controls disabled', () => {
    const html = render({ initialSample: true, initialTab: 'params' });
    expect(html).toContain('Packet Rate');
    expect(html).toContain('TX Power');
    expect(html).not.toContain('Fan Threshold'); // hidden until asked for
    const writes = html.match(/<button[^>]*>(?:(?!<\/button>).)*(?:WRITE|RUN)<\/button>/g);
    expect(writes.length).toBeGreaterThan(5);
    for (const b of writes) expect(b).toContain('disabled=""');
    expect(html).toContain('nothing is transmitted');
  });

  it('lists the sample frames', () => {
    const html = render({ initialSample: true, initialTab: 'log' });
    expect(html).toContain('Link statistics');
    expect(html).toContain('Download .txt');
  });
});
