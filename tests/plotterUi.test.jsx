import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { makeFakeSerial } from './helpers/runEffects.js';
import { SAMPLE_NAMES, SAMPLE_POINTS, SAMPLE_RATE_HZ } from '../src/data/samples/plotterSample.js';
import { estimateSampleRate, measure } from '../src/utils/plotterCore.js';

const serial = { current: makeFakeSerial() };
vi.mock('../src/context/SerialContext', () => ({ useSerial: () => serial.current }));

const { default: SerialPlotter } = await import('../src/components/SerialPlotter.jsx');
const render = (props) => renderToString(<SerialPlotter {...props} />).replace(/<!-- -->/g, '');

describe('Oscilloscope Plotter UI', () => {
  it('shows what to connect or load when there is no data', () => {
    const html = render({ isConnected: false });
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Press CONNECT');
    expect(html).toContain('Load sample');
    expect(html).not.toContain('data-trace=');
    expect(html).not.toContain('Simulated data.');
  });

  it('reports offline without a port and waiting once a port is open', () => {
    expect(render({ isConnected: false })).toContain('data-state="offline"');
    const open = render({ isConnected: true });
    expect(open).toContain('data-state="busy"');
    expect(open).toContain('Waiting for data');
  });

  it('labels the sample signal and draws one trace per sample channel', () => {
    const html = render({ isConnected: false, initialSample: true });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('data-state="ready"');
    expect(html.match(/data-trace="/g)).toHaveLength(SAMPLE_NAMES.length);
    expect(html).toContain('Exit sample');
    expect(html).toContain('2,000 / 50,000 samples');
    for (const name of SAMPLE_NAMES) expect(html).toContain(`aria-label="Toggle ${name}"`);
  });

  it('has a static sample recording with the advertised rate and frequencies', () => {
    expect(SAMPLE_POINTS).toHaveLength(2000);
    expect(estimateSampleRate(SAMPLE_POINTS)).toBeCloseTo(SAMPLE_RATE_HZ);
    const freq = (ch) => measure(SAMPLE_POINTS.map((p) => p.values[ch]), SAMPLE_RATE_HZ).freq;
    expect(freq(0)).toBeCloseTo(20, 1);
    expect(freq(1)).toBeCloseTo(10, 1);
    expect(freq(3)).toBeCloseTo(5, 0);
  });
});
