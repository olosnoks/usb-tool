import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import EspBacktraceWorkbench, { espLamp } from '../src/components/tools/EspBacktraceWorkbench.jsx';

// Server render (no DOM, no serial provider).
describe('EspBacktraceWorkbench', () => {
  it('renders the idle state without a browser or serial context', () => {
    const html = renderToString(<EspBacktraceWorkbench />);
    expect(html).toContain('ESP Backtrace Decoder');
    expect(html).toContain('TRACE-DEC');
    expect(html).toContain('Choose .elf file');
    expect(html).toContain('No ELF loaded');
    expect(html).toContain('Use latest from serial');
    expect(html).toContain('Connect the serial port in the taskbar');
    expect(html).toContain('Paste crash text');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No crash loaded');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example and decodes it: latest crash, names and lines', () => {
    const html = renderToString(<EspBacktraceWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Exit example');
    expect(html).toContain('data-testid="esp-threads"');
    expect(html).toContain('LoadProhibited');
    expect(html).toContain('sensor::Store::push');
    expect(html).toContain('NULL pointer');
    // serial is off while the example is on
    expect(html).toContain('exit the example to use the serial port');
  });

  it('shows the registers tab', () => {
    const html = renderToString(<EspBacktraceWorkbench initialSample initialTab="registers" />);
    expect(html).toContain('EXCVADDR');
    expect(html).toContain('return address');
  });

  it('status lamp follows the state', () => {
    const ok = { notes: [] };
    expect(espLamp({ sample: true, result: ok, recognised: true, hasElf: true }).label).toBe('SAMPLE');
    expect(espLamp({ busy: true }).state).toBe('busy');
    expect(espLamp({ elfError: 'x' }).state).toBe('error');
    expect(espLamp({ result: null, hasElf: true }).label).toBe('ELF ready');
    expect(espLamp({ result: ok, recognised: false }).label).toBe('Not a crash dump');
    expect(espLamp({ result: { notes: ['the symbols will not match'] }, recognised: true, hasElf: true }).label).toBe('Wrong ELF');
    expect(espLamp({ result: ok, recognised: true, hasElf: false }).label).toBe('Addresses only');
    expect(espLamp({ result: ok, recognised: true, hasElf: true }).state).toBe('ready');
  });
});
