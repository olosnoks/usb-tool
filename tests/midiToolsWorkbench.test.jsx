import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import MidiMonitorWorkbench, { midiLamp } from '../src/components/tools/MidiMonitorWorkbench.jsx';

// Server render of the idle (no MIDI access yet) tool: proves the module loads without
// navigator.requestMIDIAccess and shows the permission explanation before anything is requested.
describe('MidiMonitorWorkbench', () => {
  it('renders the idle state with the Enable MIDI control and permission note', () => {
    const html = renderToString(<MidiMonitorWorkbench />);
    expect(html).toContain('MIDI Monitor');
    expect(html).toContain('Enable MIDI');
    expect(html).toContain('SysEx');
    expect(html).toContain('Monitor');
    expect(html).toContain('SysEx Library');
    expect(html).toContain('Latency');
  });
});

describe('MidiMonitorWorkbench sample device and lamp', () => {
  it('labels the sample, shows its messages, lights its held notes and disables sending', () => {
    const html = renderToString(<MidiMonitorWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('Sample Keys 49');
    expect(html).toContain('Channel Volume');
    expect(html).toContain('C3  C4  E4  G4');
    expect(html).not.toContain('No MIDI yet');
    const send = renderToString(<MidiMonitorWorkbench initialSample initialTab="send" />);
    expect(send).toContain('Sample device: exit the sample to use real MIDI ports.');
  });

  it('renders the sample library and latency figures', () => {
    expect(renderToString(<MidiMonitorWorkbench initialSample initialTab="sysex" />)).toContain('Glass Pad');
    expect(renderToString(<MidiMonitorWorkbench initialSample initialTab="latency" />)).toContain('Median');
  });

  it('shows an empty state with no device', () => {
    const html = renderToString(<MidiMonitorWorkbench />);
    expect(html).toContain('No MIDI yet');
    expect(html).not.toContain('Simulated data');
  });

  it('turns the lamp offline when the selected port is unplugged', () => {
    const base = { sample: false, supported: true, enabled: true, ports: 2 };
    expect(midiLamp(base)).toEqual({ state: 'ready', label: 'Listening' });
    expect(midiLamp({ ...base, lost: true })).toEqual({ state: 'offline', label: 'Port lost' });
    expect(midiLamp({ ...base, ports: 0 }).state).toBe('offline');
    expect(midiLamp({ ...base, sample: true, lost: true }).label).toBe('SAMPLE');
  });
});

describe('midiLamp before access', () => {
  it('reports a failed access only when access failed, not for other errors', () => {
    const base = { sample: false, supported: true, enabled: false, ports: 0, error: true };
    expect(midiLamp(base).label).toBe('Not enabled');
    expect(midiLamp({ ...base, accessFailed: true }).label).toBe('Access failed');
  });
});
