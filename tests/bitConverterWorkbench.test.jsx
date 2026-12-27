import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import BitConverterWorkbench from '../src/components/tools/BitConverterWorkbench.jsx';

// Server render of the idle tool: proves the module loads without a browser and shows the
// offline intro, the tab strip and the default Number view.
describe('BitConverterWorkbench', () => {
  it('renders the idle Number tab without a browser', () => {
    const html = renderToString(<BitConverterWorkbench />);
    expect(html).toContain('Bits &amp; Numbers Converter');
    expect(html).toContain('Offline.');
    expect(html).toContain('Number');
    expect(html).toContain('Bits &amp; fields');
    expect(html).toContain('Fixed-point');
    expect(html).toContain('0xDEADBEEF');
  });
});

describe('BitConverterWorkbench product UI', () => {
  it('shows the calculator display, bit grid and switches', () => {
    const html = renderToString(<BitConverterWorkbench />);
    expect(html).toContain('PROG-CALC');
    for (const id of ['bc-hex', 'bc-dec', 'bc-oct', 'bc-bin', 'bc-grid']) expect(html).toContain(`data-testid="${id}"`);
    expect(html).toContain('aria-label="bit 31"');
    expect(html).toContain('aria-label="Register width"');
    expect(html).toContain('Load example');
    expect(html).not.toContain('Simulated data.');
    expect(html).not.toContain('SAMPLE');
  });

  it('labels the loaded example and lays out its register fields', () => {
    const html = renderToString(<BitConverterWorkbench initialSample initialTab="bits" />);
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Simulated data.');
    expect(html).toContain('UART_BAUDDIV_MASK');
    expect(html).toContain('data-testid="bc-layout"');
    expect(html).not.toContain('Cannot parse');
    expect(html).not.toContain('overlaps');
  });

  it('renders every view with the example input and no errors', () => {
    for (const tab of ['number', 'bits', 'float', 'fixed', 'data', 'bitwise']) {
      const html = renderToString(<BitConverterWorkbench initialSample initialTab={tab} />);
      expect(html, tab).not.toContain('role="alert"');
    }
  });
});
