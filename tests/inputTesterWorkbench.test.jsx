import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import InputTesterWorkbench from '../src/components/tools/InputTesterWorkbench.jsx';
import { sampleGamepad, sampleMouse, sampleSonyReport } from '../src/data/samples/input-testerSample.js';
import {
  buildTestReport, decodeSonyReport, movementGaps, parseThreshold, sonyUndecodedReason,
  steadyRate, updateRateFromTimestamps, wheelReversals,
} from '../src/utils/inputTester.js';

const html = (props) => renderToString(<InputTesterWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('InputTesterWorkbench', () => {
  it('renders the idle gamepad tab without a browser', () => {
    const out = html();
    expect(out).toContain('Gamepad &amp; Mouse Tester');
    expect(out).toContain('PAD-TEST');
    expect(out).toContain('Gamepad');
    expect(out).toContain('Mouse');
    expect(out).toContain('The Gamepad API is not available in this browser or context.');
    expect(out).toContain('data-empty-state');
    expect(out).not.toContain('Simulated data');
  });

  it('labels the sample device, reads SAMPLE and disables hardware actions', () => {
    const out = html({ initialSample: true, initialPane: 'vibration' });
    expect(out).toContain('Simulated data.');
    expect(out).toMatch(/role="status"[^>]*>.*?Sample<\/span>/);
    expect(out).not.toContain('Pad live');
    expect(out).toContain('Vibration is off in sample mode');
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Test both motors/);
    expect(out).toContain('Controller diagram');
    expect(out).toContain('data-lit');
    const hid = html({ initialSample: true, initialPane: 'hid' });
    expect(hid).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Connect Sony controller/);
    expect(hid).toContain('Sample HID report');
  });

  it('renders the sample mouse bench with chatter, reversals and a DPI figure', () => {
    const out = html({ initialSample: true, initialTab: 'mouse' });
    expect(out).toContain('Pointer path trace');
    expect(out).toContain('Chatter (under 50 ms)');
    expect(out).toContain('Sudden reversals');
    expect(out).toContain('Counts per inch');
  });
});

describe('sample data', () => {
  it('runs through the real measurement code', () => {
    const g = sampleGamepad();
    expect(g.rate.avgHz).toBeGreaterThan(245);
    expect(g.rate.avgHz).toBeLessThan(255);
    expect(g.circ.left.coverage).toBe(1);
    expect(g.circ.right.errorPct).toBeGreaterThan(1);
    expect(g.drift.right.avgPct).toBeGreaterThan(g.drift.left.avgPct);
    const m = sampleMouse();
    expect(m.clicks.chatter).toBe(2);
    expect(m.reversals).toBe(1);
    const s = sampleSonyReport();
    expect(decodeSonyReport(s.family, s.bytes).buttons.cross).toBe(true);
  });

  it('marks a report made from sample data', () => {
    const r = buildTestReport({ gamepad: sampleGamepad(), mouse: sampleMouse(), sample: true, when: new Date(0) });
    expect(r.sampleData).toBe(true);
    expect(r.gamepad.circularity.left.coveragePct).toBe(100);
    expect(r.mouse.chatter).toBe(2);
    const empty = buildTestReport({ gamepad: null, mouse: null });
    expect(empty.gamepad).toBeNull();
    expect(empty.mouse).toBeNull();
  });
});

describe('fixed bugs', () => {
  it('pauses in movement do not count as slow reports', () => {
    expect(updateRateFromTimestamps([0, 4, 8, 2008, 2012], { maxGapMs: 100 }).minHz).toBe(250);
    expect(movementGaps([0, 1, 2, 900, 901])).toEqual([1, 1, 1]);
  });

  it('gives a rate only for a full second of continuous movement', () => {
    const moving = Array.from({ length: 1201 }, (_, i) => i);
    expect(steadyRate(moving, 1200)).toBe(1001);
    expect(steadyRate(moving.slice(0, 500), 499)).toBeNull(); // only just started
    expect(steadyRate(moving, 1500)).toBeNull(); // stopped
    expect(steadyRate([...moving.slice(0, 300), ...moving.slice(800)], 1200)).toBeNull(); // paused inside
  });

  it('keeps the default while a threshold is half typed', () => {
    expect(parseThreshold('', 500, 100)).toBe(500);
    expect(parseThreshold('3', 500, 100)).toBe(500);
    expect(parseThreshold('300', 500, 100)).toBe(300);
    expect(parseThreshold('abc', 50)).toBe(50);
  });

  it('explains a short Bluetooth report 0x01 instead of saying only 0x01 is decoded', () => {
    const short = new Uint8Array(10);
    short[0] = 1;
    expect(decodeSonyReport('DualSense', short)).toBeNull();
    expect(sonyUndecodedReason('DualSense', short)).toMatch(/only 10 bytes/);
    expect(sonyUndecodedReason('DS4', new Uint8Array([0x11]))).toMatch(/0x11 is not decoded/);
  });

  it('counts only fast direction flips of the wheel', () => {
    expect(wheelReversals([{ dy: -100, t: 0 }, { dy: 100, t: 30 }, { dy: 100, t: 60 }, { dy: -100, t: 900 }])).toEqual([1]);
  });
});
