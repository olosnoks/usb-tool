import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import BleExplorer, { bleLamp } from '../src/components/tools/BleExplorer';

const render = (props) => renderToString(<SerialProvider><BleExplorer {...props} /></SerialProvider>).replace(/<!-- -->/g, '');
const ALERT = '00001802-0000-1000-8000-00805f9b34fb|00002a06-0000-1000-8000-00805f9b34fb';

describe('BleExplorer', () => {
  it('opens with an empty state, an offline lamp and no data', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No peripheral connected');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('GATT-SCOPE');
    expect(html).not.toContain('Simulated data');
  });

  it('sample mode is labelled, never connected, and shows tree, detail and history', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>Connected<');
    expect(html).not.toContain('Scan &amp; Connect');
    expect(html).toContain('Demo Sensor Tag');
    expect(html).toContain('Heart Rate Measurement');
    expect(html).toContain('1.0 /s');
    expect(html).toMatch(/disabled="" title="Sample device[^"]*"[^>]*>(?:(?!<\/button>).)*Subscribe/);
  });

  it('keeps write disabled with a reason on the sample', () => {
    const html = render({ initialSample: true, initialSelected: ALERT });
    expect(html).toContain('WRITE TO Alert Level');
    expect(html).toContain('nothing can be sent');
    expect(html).toMatch(/<button disabled="" title="Sample device[^>]*>(?:(?!<\/button>).)*WRITE<\/button>/);
  });

  it('lamp: a dropped link is offline and the sample never reads as connected', () => {
    expect(bleLamp({ source: 'live', status: 'offline' })).toEqual({ state: 'offline', label: 'Offline' });
    expect(bleLamp({ source: 'live', status: 'online' }).label).toBe('Connected');
    expect(bleLamp({ source: 'sample', status: 'online' }).label).toBe('SAMPLE');
    expect(bleLamp({ source: 'file', status: 'offline' }).label).toBe('File');
    expect(bleLamp({ source: 'file', status: 'warning' }).state).toBe('error');
  });
});
