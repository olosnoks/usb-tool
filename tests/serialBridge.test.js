import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  AB, BA, applyRules, bridgeLamp, bridgeStats, createBridgeRelay, filterFrames, groupFrames, makeRule,
  parseCapture, parseHexBytes, parseTextBytes, toCaptureCsv, toCaptureJson, toCapturePcap, watchPortLoss
} from '../src/utils/serialBridge';
import { BRIDGE_SAMPLE_ENTRIES } from '../src/data/samples/bridgeSample';

const bytes = (s) => new TextEncoder().encode(s);
const str = (b) => new TextDecoder().decode(Uint8Array.from(b));
const entry = (id, t, dir, s, extra = {}) => ({ id, t, dir, bytes: bytes(s), sent: null, flag: null, ...extra });

function relay(config = {}, extra = {}) {
  const sent = [];
  const log = [];
  const failed = [];
  const r = createBridgeRelay({
    idA: 'a', idB: 'b',
    send: async (to, b) => { sent.push([to, str(b)]); },
    getConfig: () => config,
    onEntry: (e) => log.push(e),
    onFail: (id, m) => failed.push([id, m]),
    ...extra
  });
  return { r, sent, log, failed };
}

afterEach(() => vi.useRealTimers());

describe('relay', () => {
  it('forwards each side to the other, ignores other boards and stops cleanly', () => {
    const { r, sent, log } = relay();
    r.onRx(bytes('AT'), 'a');
    r.onRx(bytes('OK'), 'b');
    r.onRx(bytes('x'), 'c');
    expect(sent).toEqual([['b', 'AT'], ['a', 'OK']]);
    expect(log.map((e) => e.dir)).toEqual([AB, BA]);
    r.stop();
    r.onRx(bytes('AT'), 'a');
    expect(log).toHaveLength(2);
  });

  it('replaces and drops by rule, in the chosen direction only', () => {
    const rules = [makeRule({ dir: AB, action: 'replace', match: 'CSQ', replace: 'CREG?' }), makeRule({ dir: BA, action: 'drop', mode: 'hex', match: '45 52' })];
    const { r, sent, log } = relay({ rules });
    r.onRx(bytes('AT+CSQ'), 'a');
    r.onRx(bytes('ERROR'), 'b');
    r.onRx(bytes('CSQ'), 'b');
    expect(sent).toEqual([['b', 'AT+CREG?'], ['a', 'CSQ']]);
    expect(log.map((e) => e.flag)).toEqual(['modified', 'dropped', null]);
    expect(str(log[0].bytes)).toBe('AT+CSQ');
  });

  it('delays one direction and keeps its order', async () => {
    vi.useFakeTimers();
    const config = { delayAB: 100 };
    const { r, sent } = relay(config, { now: () => Date.now() });
    r.onRx(bytes('1'), 'a');
    config.delayAB = 0;
    r.onRx(bytes('2'), 'a'); // must not overtake the delayed chunk
    await vi.advanceTimersByTimeAsync(99);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(5);
    expect(sent).toEqual([['b', '1'], ['b', '2']]);
  });

  it('marks a chunk failed when the other side is gone or the write rejects', async () => {
    const gone = relay({}, { canSend: () => false });
    gone.r.onRx(bytes('AT'), 'a');
    expect(gone.log[0].flag).toBe('failed');
    expect(gone.sent).toEqual([]);
    const broken = relay({}, { send: async () => { throw new Error('device lost'); } });
    broken.r.onRx(bytes('AT'), 'a');
    await Promise.resolve();
    await Promise.resolve();
    expect(broken.failed[0][1]).toBe('device lost');
  });

  it('injects towards one side without applying rules', () => {
    const { r, sent, log } = relay({ rules: [makeRule({ dir: 'both', match: 'AT' })] });
    r.inject(AB, bytes('AT'));
    expect(sent).toEqual([['b', 'AT']]);
    expect(log[0].flag).toBe('injected');
  });
});

describe('payload parsing', () => {
  it('reads hex and escaped text', () => {
    expect([...parseHexBytes('0x41, 54:0d')]).toEqual([0x41, 0x54, 0x0d]);
    expect([...parseTextBytes('A\\r\\n\\x00')]).toEqual([65, 13, 10, 0]);
  });
  it('reports the position of bad input', () => {
    expect(() => parseHexBytes('41 5G')).toThrow('position 5');
    expect(() => parseHexBytes('41 5')).toThrow('position 4');
    expect(() => parseTextBytes('ab\\q')).toThrow('position 3');
    expect(() => makeRule({ match: '' })).toThrow(/something to match/);
  });
  it('replaces every occurrence', () => {
    expect(str(applyRules(bytes('aXaXa'), AB, [makeRule({ match: 'X', action: 'replace', replace: '--' })]).out)).toBe('a--a--a');
  });
});

describe('frames and statistics', () => {
  const log = [entry('1', 0, AB, 'AT\r\n'), entry('2', 10, BA, 'O'), entry('3', 13, BA, 'K'), entry('4', 500, BA, '!')];

  it('groups chunks of one direction by idle gap', () => {
    expect(groupFrames(log, 0)).toHaveLength(4);
    const frames = groupFrames(log, 20);
    expect(frames.map((f) => [f.dir, str(f.bytes), f.chunks])).toEqual([[AB, 'AT\r\n', 1], [BA, 'OK', 2], [BA, '!', 1]]);
    expect(frames[2].deltaMs).toBe(487);
  });

  it('filters by direction, text and hex', () => {
    const frames = groupFrames(log, 20);
    expect(filterFrames(frames, { dir: AB })).toHaveLength(1);
    expect(filterFrames(frames, { query: 'ok' })).toHaveLength(1);
    expect(filterFrames(frames, { query: '4f4b' })).toHaveLength(1);
    expect(filterFrames(frames, { query: '\\r\\n' })).toHaveLength(1);
  });

  it('counts bytes, rate and turnaround', () => {
    const s = bridgeStats(log, groupFrames(log, 20), 600);
    expect(s[AB].bytes).toBe(4);
    expect(s[BA]).toMatchObject({ bytes: 3, chunks: 3, frames: 2, rate: 3 });
    expect(s.turnaround[BA]).toEqual({ count: 1, min: 10, max: 10, avg: 10 });
    expect(s.turnaround[AB].count).toBe(0);
  });
});

describe('capture export and import', () => {
  const log = [entry('1', 1000.5, AB, '+CSQ\r'), entry('2', 1010.5, BA, 'ER', { flag: 'modified', sent: bytes('OK') })];

  it('round-trips through JSON, old exports included', () => {
    const back = parseCapture(toCaptureJson(log));
    expect(back.map((e) => [e.dir, str(e.bytes), e.flag])).toEqual([[AB, '+CSQ\r', null], [BA, 'ER', 'modified']]);
    expect(str(back[1].sent)).toBe('OK');
    const old = parseCapture(JSON.stringify([{ dir: AB, hex: '41', deltaMs: 0 }, { dir: BA, hex: '42', deltaMs: 7 }]));
    expect(old[1].t - old[0].t).toBe(7);
  });

  it('explains a bad file instead of throwing something cryptic', () => {
    expect(() => parseCapture('{nope')).toThrow(/Not a JSON capture/);
    expect(() => parseCapture('[]')).toThrow(/non-empty/);
    expect(() => parseCapture('[{"dir":"A->B","hex":"4Z"}]')).toThrow(/Entry 1: Invalid hex at position 2/);
  });

  it('writes CSV with direction and no live formulas', () => {
    const csv = toCaptureCsv(log);
    expect(csv.split('\r\n')[0]).toContain('"direction"');
    expect(csv).toContain("\"'+CSQ\\r\"");
  });

  it('writes pcap records with a direction byte', () => {
    const [head, h1, p1, , p2] = toCapturePcap(log);
    expect(new DataView(head.buffer).getUint32(20, true)).toBe(147);
    expect(new DataView(h1.buffer).getUint32(8, true)).toBe(6);
    expect([p1[0], p2[0]]).toEqual([0, 1]);
  });
});

describe('lamp and unplug', () => {
  it('goes offline when a port is lost and says SAMPLE for the sample', () => {
    expect(bridgeLamp({ lost: true, active: false })).toEqual({ state: 'offline', label: 'PORT LOST' });
    expect(bridgeLamp({ sample: true }).label).toBe('SAMPLE');
    expect(bridgeLamp({ boards: [{ isConnected: true }, { isConnected: true }] }).state).toBe('ready');
    expect(bridgeLamp({ boards: [] }).state).toBe('offline');
  });

  it('reports the unplugged side and removes its listeners', () => {
    const port = new EventTarget();
    const onLost = vi.fn();
    const off = watchPortLoss({ A: port, B: undefined }, onLost);
    port.dispatchEvent(new Event('disconnect'));
    expect(onLost).toHaveBeenCalledWith('A', port);
    off();
    port.dispatchEvent(new Event('disconnect'));
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});

describe('sample exchange', () => {
  it('is a readable two-way AT conversation in time order', () => {
    const frames = groupFrames(BRIDGE_SAMPLE_ENTRIES, 20);
    expect(frames.length).toBeLessThan(BRIDGE_SAMPLE_ENTRIES.length);
    expect(filterFrames(frames, { query: 'AT+CSQ' })).toHaveLength(1);
    expect(new Set(frames.map((f) => f.dir))).toEqual(new Set([AB, BA]));
    BRIDGE_SAMPLE_ENTRIES.reduce((t, e) => { expect(e.t).toBeGreaterThanOrEqual(t); return e.t; }, 0);
  });
});
