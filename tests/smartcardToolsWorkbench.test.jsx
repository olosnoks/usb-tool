import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import SmartCardWorkbench from '../src/components/tools/SmartCardWorkbench.jsx';

// Server render: the component loads without a browser and states up front that it
// cannot drive a reader, so nothing reads as live hardware.
describe('SmartCardWorkbench', () => {
  it('opens empty: no card, an empty state, and the reader limit stated', () => {
    const html = renderToString(<SmartCardWorkbench />);
    expect(html).toContain('Smart Card toolkit');
    expect(html).toContain('cannot drive a smart-card reader');
    expect(html).toContain('WebUSB');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No card');
    expect(html).toContain('CARD-APDU');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain('Historical bytes');
  });

  it('sample card: labelled, lamp reads SAMPLE, ATR decoded byte by byte', () => {
    const html = renderToString(<SmartCardWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Convention (TS)');
    expect(html).toContain('Historical bytes');
    expect(html).toContain('XOR check passed');
    expect(html).toContain('Current');
    expect(html).toContain('3 left');
  });

  it('sample console renders the builder, command and response panes', () => {
    const html = renderToString(<SmartCardWorkbench initialSample initialTab="console" />);
    expect(html).toContain('Command builder');
    expect(html).toContain('Response APDU');
    expect(html).toContain('>Send<');
  });
});
