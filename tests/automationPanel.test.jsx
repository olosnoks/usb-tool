import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import ScriptRunner from '../src/components/ScriptRunner';

const render = (props) => renderToString(<SerialProvider><ScriptRunner {...props} /></SerialProvider>).replace(/<!-- -->/g, '');

describe('Test Runner window', () => {
  it('with no port: empty state, offline lamp and the dry-run button', () => {
    const html = render({ isConnected: false });
    for (const s of ['RUNBOOK', 'data-empty-state', 'data-state="offline"', 'NO PORT', 'Dry run against sample device']) expect(html).toContain(s);
    expect(html).toContain('AT\\r\\n');
  });
  it('in sample mode: notice shown and the lamp reads SAMPLE', () => {
    const html = render({ isConnected: true, initialSample: true });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('Sample: modem bring-up');
    expect(html).not.toContain('>READY<');
  });
});
