import { describe, it, expect } from 'vitest';
import {
  analyzeIqBuffer, splitBursts, analyzeBurst, readingsCsv, parseRtl433Filename, demodBuffer, clippedShare,
} from '../src/utils/ismDecoder.js';
import { buildIsmSample, ISM_SAMPLE_NAME } from '../src/data/samples/ism-decoderSample.js';
import { clampView, zoomView } from '../src/components/tools/IsmDecoderViews.jsx';

const SR = 250000;
const run = (buffer, extra = {}) => analyzeIqBuffer(buffer, { format: 'cu8', sampleRate: SR, ...extra });
const byId = (res) => Object.fromEntries(res.decodes.map((d) => [d.deviceId, d]));

/** cu8 noise with tone bursts: [{ at (s), len (s), hz }] */
function cu8Tones(seconds, tones) {
  let s = 3;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const n = Math.round(seconds * SR);
  const out = new Uint8Array(n * 2);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const tone = tones.find((t) => i >= t.at * SR && i < (t.at + t.len) * SR);
    if (tone) phase += (2 * Math.PI * tone.hz) / SR;
    out[2 * i] = Math.round(127.5 + 127.5 * ((tone ? 0.6 * Math.cos(phase) : 0) + (rnd() - 0.5) * 0.04));
    out[2 * i + 1] = Math.round(127.5 + 127.5 * ((tone ? 0.6 * Math.sin(phase) : 0) + (rnd() - 0.5) * 0.04));
  }
  return out.buffer;
}

describe('example recording', () => {
  const res = run(buildIsmSample());

  it('decodes four made-up weather sensors with passing checks and nothing else', () => {
    expect(res.decodes.map((d) => d.deviceId).sort()).toEqual(['acurite-txr', 'ambient-f007th', 'fineoffset-wh2', 'nexus-temp']);
    expect(res.decodes.every((d) => d.ok)).toBe(true);
    const d = byId(res);
    expect(d['acurite-txr'].repeats).toBe(3);
    expect(d['ambient-f007th'].repeats).toBe(2);
    expect(d['nexus-temp'].times).toHaveLength(4);
  });

  it('splits into one burst per transmission, each with its own coding and rows', () => {
    const bursts = splitBursts(res.segments);
    expect(bursts.map((b) => analyzeBurst(b).analysis.guess.modulation)).toEqual(['pwm', 'pwm', 'ppm', 'manchester']);
    const rows = analyzeBurst(bursts[3]).rows;
    expect(new Set(rows.map((r) => r.startUs)).size).toBe(rows.length);
    expect(rows[0].bin).toHaveLength(rows[0].bits);
  });

  it('writes one CSV line per received sensor message', () => {
    const lines = readingsCsv(res.decodes).trim().split('\n');
    expect(lines[0]).toBe('time_ms,protocol,id,channel,battery,temperature_c,humidity_pct,checks');
    expect(lines).toHaveLength(1 + 3 + 2 + 4 + 2);
    expect(lines[1]).toBe('30.00,"Acurite 592TXR / Tower (type 0x04)",300,2,OK,21.5,55,pass');
  });

  it('leaves remote codes out of the readings CSV', () => {
    const remote = { deviceId: 'ev1527', deviceName: 'x', startUs: 0, ok: true, fields: [{ k: '24-bit code', v: '0xABCDEF' }] };
    expect(readingsCsv([remote]).trim().split('\n')).toHaveLength(1);
  });
});

describe('fixed bugs', () => {
  it('noise around a burst is not turned into pulses', () => {
    const res = run(cu8Tones(1, [{ at: 0.5, len: 0.002, hz: 10000 }]));
    expect(res.pulseCount).toBe(1);
    expect(res.levels.snrDb).toBeGreaterThan(20);
    expect(run(cu8Tones(0.5, [])).pulseCount).toBe(0);
  });

  it('FSK slices around the two tones even with a tuning offset, and ignores silence', () => {
    // Both tones above the centre frequency: a zero threshold would read them as one level.
    const tones = Array.from({ length: 20 }, (_, i) => ({ at: 0.1 + i * 0.001, len: 0.001, hz: i % 2 ? 20000 : 50000 }));
    const res = run(cu8Tones(0.3, tones), { mode: 'fsk' });
    expect(res.pulseCount).toBe(10);
    expect(res.segments[0].markUs).toBeGreaterThan(900);
    expect(res.segments[0].markUs).toBeLessThan(1100);
  });

  it('a sample rate in the file name is not read as the centre frequency', () => {
    expect(parseRtl433Filename('test_2.048M.cu8')).toEqual({ centerFreqHz: null, sampleRate: 2048000, format: 'cu8' });
    expect(parseRtl433Filename(ISM_SAMPLE_NAME)).toEqual({ centerFreqHz: 433920000, sampleRate: SR, format: 'cu8' });
  });

  it('NaN samples in a float capture do not poison the envelope', () => {
    const env = demodBuffer(new Float32Array([NaN, 0, 0.5, 0]).buffer, 'cf32');
    expect(Array.from(env)).toEqual([0, 0.5]);
  });

  it('an empty file is reported rather than analyzed', () => {
    expect(() => run(new ArrayBuffer(0))).toThrow(/no complete/);
  });

  it('counts clipped samples', () => {
    expect(clippedShare(new Uint8Array([255, 0, 128, 128]).buffer, 'cu8')).toBeGreaterThan(0);
    expect(clippedShare(new Uint8Array([128, 128]).buffer, 'cu8')).toBe(0);
  });

  it('keeps the zoom window inside the recording', () => {
    expect(clampView({ start: -50, span: 5000 }, 1000)).toEqual({ start: 0, span: 1000 });
    expect(zoomView({ start: 0, span: 1000 }, 0.5, 1000)).toEqual({ start: 250, span: 500 });
  });
});
