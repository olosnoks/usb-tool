import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import ArduinoUploaderWorkbench, { arduinoLamp } from '../src/components/tools/ArduinoUploaderWorkbench.jsx';

// Server render of the idle tool: proves the module loads without a browser
// (no navigator.serial at import or render time) and shows the empty state.
describe('ArduinoUploaderWorkbench', () => {
  it('renders the idle state with no firmware loaded and nothing written', () => {
    const html = renderToString(<ArduinoUploaderWorkbench />);
    expect(html).toContain('Arduino Bootloader Uploader');
    expect(html).toContain('No file loaded');
    expect(html).toContain('Write and verify sketch');
    expect(html).toContain('Read flash back');
    expect(html).toContain('Arduino Uno (ATmega328P, Optiboot)');
    expect(html).toContain('No activity yet.');
  });

  it('says plainly that Web Serial is missing when the browser has no navigator.serial', () => {
    const html = renderToString(<ArduinoUploaderWorkbench />);
    expect(html).toContain('Web Serial is not available here');
  });

  it('opens on an empty state with the lamp and one primary action', () => {
    const html = renderToString(<ArduinoUploaderWorkbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('AVR-BOOT');
    expect(html).toContain('No Web Serial');
    expect(html).toContain('Program board');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample board and disables hardware actions', () => {
    for (const action of ['program', 'verify', 'read']) {
      const html = renderToString(<ArduinoUploaderWorkbench initialSample initialAction={action} />);
      expect(html).toContain('Simulated data');
      expect(html).toContain('>SAMPLE<');
      expect(html).toContain('Sample result');
      expect(html).toMatch(/disabled="" title="Sample board: exit the sample to use hardware\."/);
    }
  });

  it('shows an unplugged board as offline and reports each result on the lamp', () => {
    const base = { hasSerial: true, image: {} };
    expect(arduinoLamp({ ...base, lost: true, busy: true })).toEqual({ state: 'offline', label: 'Board unplugged' });
    expect(arduinoLamp({ ...base, busy: true, progress: { phase: 'write', done: 1, total: 4 } }).label).toBe('Writing 25%');
    expect(arduinoLamp({ ...base, status: { kind: 'err', lamp: 'Mismatch' } })).toEqual({ state: 'error', label: 'Mismatch' });
    expect(arduinoLamp({ ...base, sample: true, lost: true }).label).toBe('SAMPLE');
    expect(arduinoLamp(base).label).toBe('Sketch ready');
  });
});
