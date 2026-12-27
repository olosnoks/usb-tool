import { describe, it, expect } from 'vitest';
import { parseTelemetryLine, parseNumberToken } from '../src/utils/rxLines.js';
import {
  samplePairs, applySamples, buildTelemetryCsv, resetChannelStats, levelOf, scaleOf, fractionOf, gaugeTypeOf,
  emptyStore, ingestLines, parseLayout, serializeLayout
} from '../src/utils/telemetryModel.js';
import { SAMPLE_CONFIG, buildSampleLines } from '../src/data/samples/telemetrySample.js';

describe('parseNumberToken', () => {
  it('handles decimal, scientific and hex', () => {
    expect(parseNumberToken('1e-3')).toBeCloseTo(0.001);
    expect(parseNumberToken('-2.5E+2')).toBe(-250);
    expect(parseNumberToken('0xFF')).toBe(255);
    expect(parseNumberToken('-0x10')).toBe(-16);
    expect(parseNumberToken('abc')).toBeNaN();
  });
});

describe('parseTelemetryLine', () => {
  it('parses a JSON object (flattening nested)', () => {
    const p = parseTelemetryLine('{"temp": 24.5, "rpm": 3200, "gps": {"lat": 1.5}, "s": "x"}');
    expect(p.kind).toBe('json');
    expect(p.labels).toEqual(['temp', 'rpm', 'gps.lat']);
    expect(p.values).toEqual([24.5, 3200, 1.5]);
  });

  it('parses key=value with scientific notation and hex', () => {
    const p = parseTelemetryLine('i=1e-3 v:3.3 reg=0x10');
    expect(p.labels).toEqual(['i', 'v', 'reg']);
    expect(p.values[0]).toBeCloseTo(0.001);
    expect(p.values.slice(1)).toEqual([3.3, 16]);
  });

  it('does not treat prose or clock times as data', () => {
    expect(parseTelemetryLine('I (123) wifi: connected to the access point')).toBeNull();
    expect(parseTelemetryLine('12:30:45 something happened here today')).toBeNull();
  });

  it('parses CSV and whitespace rows', () => {
    expect(parseTelemetryLine('12.4, 45.1, -8.0').values).toEqual([12.4, 45.1, -8]);
    expect(parseTelemetryLine('100 200\t150').values).toEqual([100, 200, 150]);
    expect(parseTelemetryLine('1;2;3').labels).toBeNull();
    expect(parseTelemetryLine('0x1F,2').values).toEqual([31, 2]);
  });

  it('parses $TAG,CSV and keeps the tag', () => {
    const p = parseTelemetryLine('$DATA,12.5,-4.2,24.5');
    expect(p.tag).toBe('DATA');
    expect(p.values).toEqual([12.5, -4.2, 24.5]);
  });

  it('supports a custom delimiter with non-numeric columns', () => {
    const p = parseTelemetryLine('t|1.5|abc|3', { delimiter: '|' });
    expect(p.values[1]).toBe(1.5);
    expect(p.values[2]).toBeNaN();
    expect(p.values[3]).toBe(3);
  });

  it('ignores boot noise and empty input', () => {
    expect(parseTelemetryLine('rst:0x1 (POWERON_RESET),boot:0x13')).toBeNull();
    expect(parseTelemetryLine('')).toBeNull();
    expect(parseTelemetryLine('hello world')).toBeNull();
  });
});

describe('telemetry model', () => {
  it('names unnamed columns ch_1.. and starts empty', () => {
    expect(applySamples({}, [])).toEqual({});
    expect(samplePairs(parseTelemetryLine('1,2'))).toEqual([['ch_1', 1], ['ch_2', 2]]);
  });

  it('keeps history capped and tracks min/max', () => {
    let ch = {};
    for (let i = 0; i < 30; i++) ch = applySamples(ch, [[['a', i]]], 20);
    expect(ch.a.history.length).toBe(20);
    expect(ch.a.history[19]).toBe(29);
    expect(ch.a.min).toBe(0);
    expect(ch.a.max).toBe(29);
    expect(resetChannelStats(ch).a.history).toEqual([29]);
  });

  it('builds a CSV with names and units', () => {
    const csv = buildTelemetryCsv([{ t: 0, pairs: [['a', 1]] }, { t: 1000, pairs: [['b', 2]] }], { a: { label: 'Temp', unit: 'C' } });
    expect(csv.split('\n')[0]).toBe('timestamp,Temp (C),b');
    expect(csv.split('\n')[2]).toBe('1970-01-01T00:00:01.000Z,,2');
  });
});

describe('telemetry ingestion from raw chunks', () => {
  it('turns two identical consecutive chunks into two samples', async () => {
    const { createLineAssembler } = await import('../src/utils/rxLines.js');
    const a = createLineAssembler();
    const enc = (s) => new TextEncoder().encode(s);
    let ch = {};
    for (const chunk of ['temp:24.5\n', 'temp:24.5\n', 'tem', 'p:2', '5.5\n']) {
      const batch = a.push(enc(chunk)).map((l) => samplePairs(parseTelemetryLine(l.text))).filter((p) => p.length);
      ch = applySamples(ch, batch, 20);
    }
    expect(ch.temp.history).toEqual([24.5, 24.5, 25.5]);
  });
});

const feed = (store, texts, config = {}) => ingestLines(store, texts.map((text) => ({ text })), { config, historyLen: 20 });

describe('thresholds and scales', () => {
  const cfg = { warnLow: 20, alarmLow: 10, warnHigh: 80, alarmHigh: 90 };

  it('grades a value, inclusive at the limit', () => {
    expect([5, 10, 15, 50, 80, 90].map((v) => levelOf(v, cfg))).toEqual(['alarm', 'alarm', 'warn', 'ok', 'warn', 'alarm']);
    expect(levelOf(1e9, {})).toBe('ok');
  });

  it('has no scale without data or a configured range', () => {
    expect(scaleOf(undefined, {})).toBeNull();
    expect(scaleOf(undefined, { min: 0, max: 8 })).toEqual({ min: 0, max: 8 });
  });

  it('rounds an automatic scale around the values seen and honours overrides', () => {
    expect(scaleOf({ min: 812, max: 6570 }, {})).toEqual({ min: 0, max: 8000 });
    expect(scaleOf({ min: -12, max: 14 }, {})).toEqual({ min: -20, max: 20 });
    expect(scaleOf({ min: 5, max: 5 }, { min: 40, max: 130 })).toEqual({ min: 40, max: 130 });
    expect(fractionOf(200, { min: 0, max: 100 })).toBe(1);
  });

  it('picks a widget from the mapping, the layout preset, or arrival order', () => {
    expect(gaugeTypeOf('a', 0, {}, 'cluster')).toBe('dial');
    expect(gaugeTypeOf('a', 5, {}, 'cluster')).toBe('bar');
    expect(gaugeTypeOf('a', 9, {}, 'cluster')).toBe('number');
    expect(gaugeTypeOf('a', 0, { gauge: 'bar' }, 'cluster')).toBe('bar');
    expect(gaugeTypeOf('a', 0, { gauge: 'bar' }, 'dial')).toBe('dial');
    expect(gaugeTypeOf('a', 0, { gauge: 'off' }, 'dial')).toBe('off');
  });
});

describe('ingestLines', () => {
  it('logs one event per level change and numbers lines that have no time', () => {
    const s = feed(emptyStore(), ['t=50', 't=85', 't=86', 't=95', 'hello', 't=10'], { t: { warnHigh: 80, alarmHigh: 90 } });
    expect(s.events.map((e) => [e.n, e.level])).toEqual([[2, 'warn'], [4, 'alarm'], [6, 'ok']]);
    expect(s.lines).toBe(6);
    expect(s.raw[4]).toMatchObject({ text: 'hello', count: 0 });
    expect(buildTelemetryCsv(s.log).split('\n').slice(0, 3)).toEqual(['line,t', '1,50', '2,85']);
  });
});

describe('layout files', () => {
  it('round-trips a layout', () => {
    const layout = { config: { rpm: { label: 'Engine', gauge: 'dial', max: 8000 } }, layout: 'bar', historyLen: 100 };
    expect(parseLayout(serializeLayout(layout))).toEqual({ ok: true, ...layout });
  });

  it('says what is wrong instead of throwing', () => {
    expect(parseLayout('{oops').error).toMatch(/Not valid JSON/);
    expect(parseLayout('{}').error).toMatch(/Not a telemetry layout/);
    expect(parseLayout(JSON.stringify({ app: 'telemetry-layout', channels: { rpm: { max: 'fast' } } })).error)
      .toBe('Channel "rpm", field "max": expected a number.');
  });
});

describe('sample stream', () => {
  it('is deterministic, parses into the configured channels and reaches an alarm', () => {
    expect(buildSampleLines()).toEqual(buildSampleLines());
    const s = feed(emptyStore(), buildSampleLines(), SAMPLE_CONFIG);
    expect(Object.keys(s.channels).sort()).toEqual(Object.keys(SAMPLE_CONFIG).sort());
    expect(s.events.some((e) => e.level === 'alarm')).toBe(true);
    expect(s.raw.length).toBeGreaterThan(0);
  });
});
