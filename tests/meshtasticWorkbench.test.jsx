import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import MeshtasticWorkbench from '../src/components/tools/MeshtasticWorkbench.jsx';
import { SerialProvider } from '../src/context/SerialContext.jsx';
import { buildSampleSession, SAMPLE_CENTRE } from '../src/data/samples/meshtasticSample.js';
import { summarizeNodes } from '../src/utils/meshtastic.js';

// Server render: proves the module loads without a browser (no navigator/serial access at
// import or render time) and shows the idle state, both with and without the shared port.
describe('MeshtasticWorkbench', () => {
  it('renders the idle state inside the serial provider', () => {
    const html = renderToString(
      <SerialProvider>
        <MeshtasticWorkbench />
      </SerialProvider>,
    );
    expect(html).toContain('Meshtastic Client');
    expect(html).toContain('CONNECT &amp; SYNC');
    expect(html).toContain('NOT CONNECTED');
    expect(html).toContain('No nodes yet');
  });

  it('explains the shared port requirement when no provider is mounted', () => {
    const html = renderToString(<MeshtasticWorkbench />);
    expect(html).toContain('shared serial port');
  });
});

const NOW = 1800000000000;
const render = (props) => renderToString(
  <SerialProvider>
    <MeshtasticWorkbench {...props} />
  </SerialProvider>,
).replace(/<!-- -->/g, '');

describe('sample device', () => {
  it('is labelled, reads SAMPLE and cannot connect', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Sample Ridge Relay');
    expect(html).not.toContain('NOT CONNECTED');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="Sample device/);
  });

  it('offers Plot and Map, and keeps the sample on Plot', () => {
    const button = (html, label) => html.slice(html.indexOf('aria-label="Map mode"')).match(new RegExp(`<button[^>]*>(?:(?!</button>).)*<span>${label}</span></button>`))?.[0];
    const sample = render({ initialSample: true, initialTab: 'map' });
    expect(button(sample, 'Plot')).toContain('aria-pressed="true"');
    expect(button(sample, 'Map')).toContain('disabled=""');
    expect(sample).toContain('sends the viewed area');
    const idle = render({ initialTab: 'map' });
    expect(button(idle, 'Plot')).toContain('aria-pressed="true"');
    expect(button(idle, 'Map')).not.toContain('disabled=""');
  });

  it.each(['messages', 'map', 'channels', 'telemetry', 'config', 'packets', 'log'])('populates the %s view', (tab) => {
    const html = render({ initialSample: true, initialTab: tab });
    expect(html).not.toMatch(/data-empty-state/);
    expect(html).not.toContain('leaflet-container');
    expect(html).not.toContain('not-a-real-password');
  });

  it('keeps Send disabled and says why', () => {
    expect(render({ initialSample: true, initialTab: 'messages' })).toContain('nothing is transmitted');
  });

  it('uses an open-ocean position and builds every kind of data', () => {
    const state = buildSampleSession(NOW);
    expect(state.phase).toBe('ready');
    const rows = summarizeNodes(state, NOW / 1000);
    expect(rows).toHaveLength(7);
    for (const n of rows.filter((r) => r.position)) {
      expect(Math.abs(n.position.lat - SAMPLE_CENTRE.lat)).toBeLessThan(0.1);
      expect(Math.abs(n.position.lon - SAMPLE_CENTRE.lon)).toBeLessThan(0.1);
    }
    expect(state.messages.map((m) => m.status)).toEqual(expect.arrayContaining(['received', 'acked', 'failed']));
    expect(state.counters.encrypted).toBe(1);
    expect(state.counters.decodeErrors).toBe(0);
  });
});
