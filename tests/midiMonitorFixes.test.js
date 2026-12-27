import { describe, it, expect } from 'vitest';
import {
  describeMessage, createDecodeState, ClockBpmEstimator, parseHexBytes, createLiveState, applyToLive,
  panicMessages, addToLibrary, sanitizeLibrary, explainBytes, parseStream,
} from '../src/utils/midiTools.js';
import { SAMPLE_EVENTS, SAMPLE_DUMPS } from '../src/data/samples/midi-monitorSample.js';

const feed = (msgs, st = createDecodeState()) => msgs.map((m) => describeMessage(m, { state: st }));

describe('MIDI monitor fixes', () => {
  it('a new data MSB clears the old data LSB', () => {
    const out = feed([[0xB0, 101, 0], [0xB0, 100, 0], [0xB0, 6, 2], [0xB0, 38, 50], [0xB0, 6, 3]]);
    expect(out.at(-1).value).toBe(3 << 7);
  });

  it('NRPN does not inherit the LSB of an earlier RPN', () => {
    const out = feed([[0xB0, 101, 0], [0xB0, 100, 5], [0xB0, 99, 1], [0xB0, 6, 9]]);
    expect(out.at(-1)).toMatchObject({ type: 'nrpn', number: 1 << 7 });
  });

  it('clock tempo restarts after a pause instead of averaging the gap', () => {
    const c = new ClockBpmEstimator();
    for (let i = 0; i < 10; i++) c.push(i * 20);
    expect(c.push(5000)).toBeNull();
    expect(c.push(5020)).toBeCloseTo(125, 5);
  });

  it('hex errors name the position', () => {
    expect(() => parseHexBytes('90 3Z')).toThrow(/"Z" at character 5/);
    expect(() => parseHexBytes('0x90 0x3')).toThrow(/Odd number of hex digits \(3\)/);
  });

  it('library keeps arrival order, drops the oldest past the limit and ignores damaged entries', () => {
    expect(addToLibrary([1, 2], [3], 2)).toEqual({ list: [2, 3], dropped: 1 });
    const good = { id: 'a', name: 'ok', hex: 'F07DF7' };
    expect(sanitizeLibrary([good, { id: 'b', name: 'bad', hex: 'zz' }, null])).toEqual([good]);
  });
});

describe('MIDI monitor live state and inspector', () => {
  it('tracks held notes and controllers, and All Notes Off clears a channel', () => {
    const live = createLiveState();
    for (const ev of feed([[0x90, 60, 90], [0x90, 64, 90], [0x91, 40, 90], [0x80, 64, 0], [0xB0, 7, 100], [0xE0, 0, 0x60], [0xC0, 5]])) applyToLive(live, ev);
    expect([...live.notes.values()].map((n) => n.note)).toEqual([60, 40]);
    expect(live.cc.get('1|7').value).toBe(100);
    expect(live.bend.get(1)).toBe(4096);
    expect(live.program.get(1)).toBe(5);
    applyToLive(live, describeMessage([0xB0, 123, 0]));
    expect([...live.notes.values()].map((n) => n.note)).toEqual([40]);
  });

  it('panic covers all 16 channels', () => {
    const msgs = panicMessages();
    expect(msgs).toHaveLength(48);
    expect(Array.from(msgs.at(-1))).toEqual([0xBF, 123, 0]);
  });

  it('explains each part of a message', () => {
    expect(explainBytes([0x91, 60, 100]).map((r) => r.meaning)).toEqual(['Status: Note On, channel 2', 'Note = 60', 'Velocity = 100']);
    expect(explainBytes([0xF0, 0x00, 0x20, 0x29, 1, 2, 0xF7]).map((r) => r.hex)).toEqual(['F0', '00 20 29', '01 02', 'F7']);
  });

  it('sample data is well-formed', () => {
    const st = createDecodeState();
    for (const m of SAMPLE_EVENTS) {
      expect(parseStream(m.bytes)).toHaveLength(1);
      expect(describeMessage(m.bytes, { t: m.t, state: st }).type).not.toBe('unknown');
    }
    expect(SAMPLE_EVENTS.every((m, i) => i === 0 || m.t >= SAMPLE_EVENTS[i - 1].t)).toBe(true);
    for (const d of SAMPLE_DUMPS) expect(describeMessage(parseHexBytes(d.hex))).toMatchObject({ type: 'sysex', complete: true, length: d.length - 2 });
  });
});
