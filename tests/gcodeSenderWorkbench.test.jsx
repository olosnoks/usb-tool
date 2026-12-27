import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';

const serialMock = vi.hoisted(() => ({ value: null }));
vi.mock('../src/context/SerialContext', () => ({ useOptionalSerial: () => serialMock.value }));

import GcodeSenderWorkbench, { gcodeLamp, stepHistory } from '../src/components/tools/GcodeSenderWorkbench.jsx';
import { GCODE_SAMPLES, SAMPLE_PLATE_GCODE } from '../src/data/samples/gcode-senderSample';
import { classifyLine, prepareGcodeLines, mergeGrblStatus, parseGrblStatus } from '../src/utils/gcodeSender';
import { parseToolpath } from '../src/utils/gcodeSenderToolpath';

const html = (props, serial = null) => {
  serialMock.value = serial;
  return renderToString(<GcodeSenderWorkbench {...props} />);
};
const stopTag = (markup) => /<button[^>]*data-testid="gcode-stop"[^>]*>/.exec(markup)[0];
const connectedSerial = { isConnected: true, baudRate: 115200, subscribeRx: () => () => {}, sendRawBytes: async () => {} };

// Server renders: the module loads without a browser and invents nothing while idle.
describe('GcodeSenderWorkbench', () => {
  it('renders the idle state without a serial context', () => {
    const out = html();
    expect(out).toContain('G-CODE SENDER');
    expect(out).toContain('CNC-SEND');
    expect(out).toContain('NOT CONNECTED');
    expect(out).toContain('not detected');
    expect(out).toContain('The serial context is not available here');
    expect(out).toContain('Nothing yet. Replies from the device');
    expect(out).toContain('no file loaded');
    expect(out).toContain('data-empty-state');
  });

  it('shows no device readings before a device has replied', () => {
    const out = html();
    expect(out).not.toContain('Hotend');
    expect(out).not.toContain('Temperature');
    expect(out).not.toContain('MPos');
    expect(out).toContain('---.---');
  });

  it('keeps STOP enabled whenever a machine is connected, even if a sample was asked for', () => {
    for (const initialSample of [null, 'grbl', 'marlin']) {
      const out = html({ initialSample }, connectedSerial);
      expect(stopTag(out)).not.toMatch(/\sdisabled=/);
      expect(out).not.toContain('>SAMPLE<');
      expect(out).not.toContain('Simulated data');
      expect(out).not.toContain('sample-mounting-plate');
    }
  });

  it.each(['grbl', 'marlin'])('labels the %s sample and disables everything that would send', (kind) => {
    const out = html({ initialSample: kind }, { isConnected: false, subscribeRx: () => () => {} });
    expect(out).toContain('Simulated data');
    expect(out).toContain('>SAMPLE<');
    expect(out).toContain(GCODE_SAMPLES[kind].fileName);
    for (const label of ['Jog X plus', 'Console input']) {
      expect(new RegExp(`<(button|input)[^>]*disabled=""[^>]*aria-label="${label}"`).test(out)).toBe(true);
    }
    expect(stopTag(out)).toMatch(/\sdisabled=/); // nothing is connected
    expect(out).toContain(kind === 'grbl' ? 'MPos' : 'Hotend');
  });
});

describe('lamp and history', () => {
  it('always tells the state', () => {
    expect(gcodeLamp({ connected: false }).state).toBe('offline');
    expect(gcodeLamp({ connected: true, firmware: 'grbl', machine: 'Alarm' })).toEqual({ state: 'error', label: 'ALARM' });
    expect(gcodeLamp({ connected: true, firmware: 'marlin', jobState: 'running', percent: 41.9 }).label).toBe('Running 41%');
    expect(gcodeLamp({ connected: true, firmware: 'grbl', machine: 'Idle' }).state).toBe('ready');
    expect(gcodeLamp({ sample: true, connected: false }).label).toBe('SAMPLE');
  });

  it('walks the console history and returns to an empty line', () => {
    const h = ['$$', 'G0 X1'];
    expect(stepHistory(h, null, -1)).toEqual({ index: 1, text: 'G0 X1' });
    expect(stepHistory(h, 1, -1)).toEqual({ index: 0, text: '$$' });
    expect(stepHistory(h, 0, -1)).toEqual({ index: 0, text: '$$' });
    expect(stepHistory(h, 1, 1)).toEqual({ index: null, text: '' });
    expect(stepHistory([], null, -1)).toEqual({ index: null, text: '' });
  });
});

describe('sample data', () => {
  it('is a drawable 100 x 60 mm plate that fits the GRBL buffer', () => {
    const { commands } = prepareGcodeLines(SAMPLE_PLATE_GCODE);
    expect(commands).toEqual(GCODE_SAMPLES.grbl.commands);
    const { bounds } = parseToolpath(commands);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(100, 1);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(60, 1);
    expect(commands.every((c) => c.length < 127)).toBe(true);
    expect(GCODE_SAMPLES.grbl.progress.done).toBeLessThan(commands.length);
  });

  it('has a status shaped like a parsed GRBL report', () => {
    const parsed = parseGrblStatus('<Run|MPos:-226,-128.343,-21.5|WCO:-290,-160,-20|Ov:100,100,100>');
    expect(mergeGrblStatus(null, parsed).wpos[0]).toBeCloseTo(GCODE_SAMPLES.grbl.status.wpos[0]);
    expect(classifyLine(GCODE_SAMPLES.grbl.log[1].text).type).toBe('grbl-version');
  });
});

describe('printer layout', () => {
  it('renders no stray JSX punctuation', () => {
    const out = html({ initialSample: 'marlin' });
    expect(out).not.toContain(')}');
  });
});
