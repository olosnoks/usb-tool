import { describe, it, expect } from 'vitest';
import { hexToBytes, utf8Text, notifyRate, filterTree, parseGattJson } from '../src/utils/bleView';
import { gattToJson } from '../src/utils/bleExport';
import { buildBleSample } from '../src/data/samples/bleSample';

describe('bleView helpers', () => {
  it('hexToBytes rejects partial and non-hex input', () => {
    expect([...hexToBytes('0a ff')]).toEqual([10, 255]);
    expect(hexToBytes('0')).toBeNull();
    expect(hexToBytes('zz')).toBeNull();
  });
  it('utf8Text only returns printable text', () => {
    expect(utf8Text('41 42 00')).toBe('AB');
    expect(utf8Text('ff fe')).toBeNull();
    expect(utf8Text('01 02')).toBeNull();
    expect(utf8Text('')).toBeNull();
  });
  it('notifyRate', () => {
    expect(notifyRate([{ ts: 0 }, { ts: 500 }, { ts: 1000 }])).toBe(2);
    expect(notifyRate([{ ts: 0 }])).toBeNull();
  });
  it('filterTree matches names and UUIDs', () => {
    const { tree } = buildBleSample();
    expect(filterTree(tree, 'battery').map((s) => s.name)).toEqual(['Battery']);
    expect(filterTree(tree, '0x2a37')[0].characteristics).toHaveLength(1);
    expect(filterTree(tree, 'nothing here')).toEqual([]);
  });
});

describe('sample device', () => {
  it('is obviously made up and decodes like a real one', () => {
    const s = buildBleSample();
    expect(s.device).toEqual({ name: 'Demo Sensor Tag', id: 'sample-device' });
    expect(s.tree.map((x) => x.name)).toContain('Heart Rate');
    const hr = s.history['00002a37-0000-1000-8000-00805f9b34fb'];
    expect(hr).toHaveLength(60);
    expect(hr[0].decoded).toMatch(/bpm$/);
  });
});

describe('parseGattJson', () => {
  const sample = buildBleSample();
  const exported = () => gattToJson(sample.device, sample.tree, sample.values, { sample: true });

  it('round trips an export', () => {
    const back = parseGattJson(JSON.stringify(exported()));
    expect(back.sample).toBe(true);
    expect(back.device.name).toBe('Demo Sensor Tag');
    expect(back.tree.map((s) => s.uuid)).toEqual(sample.tree.map((s) => s.uuid));
    expect(back.values['00002a19-0000-1000-8000-00805f9b34fb'].decoded.text).toBe('87%');
    expect(back.tree[2].characteristics[0].properties.notify).toBe(true);
    const again = gattToJson(back.device, back.tree, back.values, { exportedAt: 'T' });
    expect(again.services).toEqual(gattToJson(sample.device, sample.tree, sample.values, { exportedAt: 'T' }).services);
  });
  it('reports malformed input', () => {
    expect(() => parseGattJson('{"services": [')).toThrow(/Not valid JSON/);
    expect(() => parseGattJson('{}')).toThrow(/no "services"/);
    expect(() => parseGattJson('{"services":[{"uuid":"nope","characteristics":[]}]}')).toThrow(/Service 1/);
    const bad = exported();
    bad.services[0].characteristics[0].value.hex = 'zz';
    expect(() => parseGattJson(JSON.stringify(bad))).toThrow(/Service 1, characteristic 1/);
  });
});
