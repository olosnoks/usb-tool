import { describe, it, expect } from 'vitest';
import {
  branchPaths, buildLogExport, buildTopicRows, foldTopics, numericFields, numericSeries, scrubSecret,
} from '../src/utils/mqttClientView.js';
import { topicNameError, brokerUrlError } from '../src/utils/mqttClient.js';
import { SAMPLE_CONNECTION, SAMPLE_SELECTED_TOPIC, sampleMessages } from '../src/data/samples/mqtt-clientSample.js';

const msg = (topic, text, extra = {}) => ({ topic, payload: new TextEncoder().encode(text), qos: 0, retain: false, direction: 'in', time: 1000, ...extra });

describe('topic tree', () => {
  it('counts every message of a batch and ignores outgoing ones', () => {
    const map = foldTopics(new Map(), [msg('a/b', '1'), msg('a/b', '2'), msg('a/c', '3', { direction: 'out' })]);
    expect(map.get('a/b').count).toBe(2);
    expect(map.has('a/c')).toBe(false);
    expect(foldTopics(new Map(), [msg('x', '1'), msg('y', '1')], 1).size).toBe(1);
  });

  it('keeps empty levels, so /a and a are different topics with their real names', () => {
    const map = foldTopics(new Map(), [msg('/a', '1'), msg('a', '2'), msg('b//c', '3')]);
    const paths = buildTopicRows([...map.values()]).filter((r) => r.entry).map((r) => r.path);
    expect(paths.sort()).toEqual(['/a', 'a', 'b//c']);
  });

  it('totals branches and hides what is collapsed', () => {
    const map = foldTopics(new Map(), [msg('h/k/t', '1'), msg('h/k/t', '2'), msg('h/g', '3')]);
    const rows = buildTopicRows([...map.values()]);
    expect(rows[0]).toMatchObject({ path: 'h', topics: 2, messages: 3, hasChildren: true });
    expect(buildTopicRows([...map.values()], new Set(['h']))).toHaveLength(1);
    expect([...branchPaths(map.keys())].sort()).toEqual(['h', 'h/k']);
  });
});

describe('numeric history', () => {
  it('reads bare numbers and JSON members, one level deep', () => {
    expect(numericFields(msg('t', '12.5').payload)).toEqual({ '': 12.5 });
    expect(numericFields(msg('t', '{"a":1,"b":"2","c":{"d":3,"e":{"f":4}}}').payload)).toEqual({ a: 1, 'c.d': 3 });
    for (const text of ['ON', '', '[1,2]', '{bad', '1e999']) expect(numericFields(msg('t', text).payload)).toEqual({});
  });

  it('builds the series of the chosen field and falls back to the first', () => {
    const history = [msg('t', '{"a":1,"b":5}'), msg('t', 'offline'), msg('t', '{"a":2}')];
    expect(numericSeries(history, 'b')).toMatchObject({ fields: ['a', 'b'], field: 'b', points: [{ value: 5 }] });
    expect(numericSeries(history, 'gone').points.map((p) => p.value)).toEqual([1, 2]);
  });
});

describe('secrets and export', () => {
  it('masks the typed password if a broker echoes it', () => {
    expect(scrubSecret('refused for hunter22', 'hunter22')).toBe('refused for ********');
    expect(scrubSecret('plain', '')).toBe('plain');
  });

  it('exports no credentials and marks the example', () => {
    const out = buildLogExport({ broker: 'wss://me:pw@h/mqtt', messages: [msg('a', 'x')], sample: true });
    expect(out.broker).toBe('wss://h/mqtt');
    expect(out.sample).toBe(true);
    expect(JSON.stringify(out)).not.toContain('pw@');
    expect(buildLogExport({ broker: 'wss://h', messages: [] })).not.toHaveProperty('sample');
  });
});

describe('example session', () => {
  it('is made up, valid and carries no password', () => {
    const messages = sampleMessages();
    expect(brokerUrlError(SAMPLE_CONNECTION.url)).toBeNull();
    expect(new URL(SAMPLE_CONNECTION.url).hostname).toBe('broker.example.com');
    expect(SAMPLE_CONNECTION.password).toBe('');
    for (const m of messages) {
      expect(topicNameError(m.topic)).toBeNull();
      expect(m.topic).toMatch(/^(home|lab)\//);
    }
    expect(new Set(messages.map((m) => m.seq)).size).toBe(messages.length);
    expect(numericSeries(messages.filter((m) => m.topic === SAMPLE_SELECTED_TOPIC)).points.length).toBeGreaterThan(2);
  });
});
