import { describe, it, expect } from 'vitest';
import { parseToolpath, pathData } from '../src/utils/gcodeSenderToolpath';
import {
  parsePosition, mergeGrblStatus, parseGrblStatus, stopCommand, startBlocker, hotendLines, bedLines, fanLines,
  autoReportLines, feedOverrideLines, REALTIME,
} from '../src/utils/gcodeSender';

describe('parseToolpath', () => {
  it('follows modal, absolute and relative moves and tags each command', () => {
    const { segments, bounds, cutLength, minutes } = parseToolpath(['G0 X10', 'G1 X20 F100', 'Y5', 'G91', 'X-5']);
    expect(segments.map((s) => [s.x1, s.y1, s.rapid, s.line])).toEqual([[10, 0, true, 0], [20, 0, false, 1], [20, 5, false, 2], [15, 5, false, 4]]);
    expect(bounds).toEqual({ minX: 10, minY: 0, maxX: 20, maxY: 5 });
    expect(cutLength).toBeCloseTo(20);
    expect(minutes).toBeCloseTo(0.2);
  });

  it('converts inches and honours G92', () => {
    expect(parseToolpath(['G20', 'G1 X1']).segments[0].x1).toBeCloseTo(25.4);
    const { segments } = parseToolpath(['G1 X10', 'G92 X0', 'G1 X5']);
    expect(segments[1]).toMatchObject({ x0: 0, x1: 5 });
  });

  it('does not move for M-codes, homing or offset commands', () => {
    expect(parseToolpath(['M92 X80 Y80', 'M201 X500', 'G28 X0', 'G10 L20 P1 X0', '$H', 'G4 P1']).segments).toEqual([]);
  });

  it('draws I/J and R arcs on the right side', () => {
    // Quarter circles from (10,0) to (0,10) around the origin.
    const ij = parseToolpath(['G0 X10', 'G3 X0 Y10 I-10 J0']).segments.filter((s) => !s.rapid);
    expect(ij.length).toBeGreaterThan(10);
    expect(ij.every((s) => Math.abs(Math.hypot(s.x1, s.y1) - 10) < 1e-6)).toBe(true);
    const r = parseToolpath(['G0 X10', 'G3 X0 Y10 R10']).segments.filter((s) => !s.rapid);
    expect(r.every((s) => Math.abs(Math.hypot(s.x1, s.y1) - 10) < 1e-6)).toBe(true);
    const cw = parseToolpath(['G0 X10', 'G2 X0 Y10 R10']).segments.filter((s) => !s.rapid);
    expect(cw.every((s) => Math.abs(Math.hypot(s.x1 - 10, s.y1 - 10) - 10) < 1e-6)).toBe(true);
  });

  it('copes with a file that never moves', () => {
    const p = parseToolpath(['M104 S200', 'garbage']);
    expect(p.bounds).toBeNull();
    expect(p.minutes).toBeNull();
    expect(pathData(p.segments, () => true)).toBe('');
  });
});

describe('sender fixes', () => {
  it('refuses an emptied number field instead of sending zero', () => {
    for (const build of [hotendLines, bedLines, fanLines, autoReportLines, feedOverrideLines]) {
      expect(() => build('')).toThrow(/between/);
    }
  });

  it('keeps the last WCO and override values between GRBL reports', () => {
    const first = mergeGrblStatus(null, parseGrblStatus('<Run|MPos:10,10,0|WCO:1,2,0|Ov:120,100,100>'));
    const next = mergeGrblStatus(first, parseGrblStatus('<Run|MPos:11,10,0>'));
    expect(next.overrides.feed).toBe(120);
    expect(next.wpos).toEqual([10, 8, 0]);
  });

  it('picks a stop command for every firmware state', () => {
    expect(stopCommand('grbl')).toBe('!');
    expect(stopCommand('marlin')).toBe('M410\n');
    expect(stopCommand(null)).toBe('!\nM410\n');
    expect(REALTIME.FEED_OV_RESET).toBe(0x90);
  });

  it('blocks a start while GRBL is not idle or still holds stopped lines', () => {
    const ok = { connected: true, firmware: 'grbl', count: 3, streaming: false, machineState: 'Idle', heldLines: false };
    expect(startBlocker(ok)).toBe('');
    expect(startBlocker({ ...ok, machineState: 'Hold' })).toMatch(/Hold/);
    expect(startBlocker({ ...ok, machineState: 'Alarm' })).toMatch(/Alarm/);
    expect(startBlocker({ ...ok, heldLines: true })).toMatch(/Soft reset/);
    expect(startBlocker({ ...ok, connected: false })).toMatch(/Connect/);
    expect(startBlocker({ ...ok, firmware: 'marlin', machineState: undefined })).toBe('');
  });

  it('reads an M114 position reply', () => {
    expect(parsePosition('X:10.00 Y:-2.50 Z:0.20 E:0.00 Count X:800 Y:0 Z:0')).toEqual([10, -2.5, 0.2]);
    expect(parsePosition('ok C: X:1 Y:2 Z:3')).toEqual([1, 2, 3]);
    expect(parsePosition('echo:  M92 X80.00 Y80.00 Z400.00')).toBeNull();
    expect(parsePosition('ok T:20 /0')).toBeNull();
  });

  it('sends a Marlin feed override within range', () => {
    expect(feedOverrideLines(150)).toEqual(['M220 S150']);
    expect(() => feedOverrideLines(5)).toThrow(/between 10 and 300/);
  });
});
