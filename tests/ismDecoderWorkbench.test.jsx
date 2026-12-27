import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import IsmDecoderWorkbench from '../src/components/tools/IsmDecoderWorkbench.jsx';

// Server render of the idle state: the module loads without a browser and shows
// only the empty state (no recording loaded, so no results).
describe('IsmDecoderWorkbench', () => {
  it('renders the idle state with no results', () => {
    const html = renderToString(<IsmDecoderWorkbench />);
    expect(html).toContain('Load IQ recording');
    expect(html).toContain('Load an IQ recording to analyze');
    expect(html).toContain('250.0 kS/s');
    expect(html).toContain('2.048 MS/s');
    expect(html).not.toContain('device decode');
  });
});

describe('IsmDecoderWorkbench with the example recording', () => {
  const html = renderToString(<IsmDecoderWorkbench initialSample />);

  it('is labelled as an example, never as a live result', () => {
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Simulated data');
    expect(html).toContain('not received by a radio');
  });

  it('shows the bursts, the timing readouts and the decoded sensors', () => {
    expect(html).toContain('example_433.92M_250k.cu8');
    expect(html).toContain('433.920 MHz');
    expect(html).toContain('Bursts (4)');
    expect(html).toContain('Fine Offset WH2 / WH2A');
    expect(html).toContain('Readings CSV');
    expect(html).toContain('>ISM-DEC</span>');
  });

  it('shows an empty state before anything is loaded', () => {
    const idle = renderToString(<IsmDecoderWorkbench />);
    expect(idle).toContain('data-empty-state');
    expect(idle).toContain('No recording');
    expect(idle).not.toContain('Simulated data');
  });
});
