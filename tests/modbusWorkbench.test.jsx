import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { SerialProvider } from '../src/context/SerialContext';
import ModbusWorkbench, { modbusLamp } from '../src/components/tools/ModbusWorkbench';
import { parseWrite } from '../src/components/tools/ModbusViews';
import {
  ModbusClient, frameWithCrc, rtuToAscii, asciiToRtu, calculateLrc, createAsciiTransceive,
  createRxTransceive, detectLineSettings, lineCombos, verifyFrameCrc, buildRequest
} from '../src/utils/modbusDriver';
import { READ_TABLES, buildRegisterRows, upsertRange, saveMap, loadSavedMaps, deleteMap } from '../src/utils/modbusTypes';
import { SAMPLE_MAP, createSampleTransceive, sampleRead } from '../src/data/samples/modbus-rtuSample';

const frame = (b) => frameWithCrc(Uint8Array.from(b));
const render = (props) => renderToString(<SerialProvider><ModbusWorkbench {...props} /></SerialProvider>).replace(/<!-- -->/g, '');
const sampleClient = () => {
  const c = new ModbusClient(() => {});
  c.connectLive(createSampleTransceive({ delayMs: 0 }), 1, 9600);
  return c;
};

describe('ModbusWorkbench rendering (B8)', () => {
  const html = render();

  it('has no hard-coded inverter labels or units before or without a map', () => {
    expect(html).not.toMatch(/AC Grid|Active Output Power|Inverter Temp|Daily Yield|Lifetime Yield|Power Factor/);
    expect(html).not.toMatch(/V AC|kWh/);
  });
  it('opens with an empty state, one primary action and the line settings', () => {
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No slave on the line');
    expect(html).toContain('No port');
    expect(html).toContain('Open serial port');
    expect(html).toContain('Sample device');
    expect(html).not.toContain('Simulated data');
    expect(html).toMatch(/coils, discrete inputs, holding and input registers/i);
    expect(html).toContain('Parity:');
    expect(html).toContain('value="230400"');
    expect(html).toContain('value="1200"');
  });
  it('sample mode is labelled, decoded, never "linked", and keeps hardware controls off', () => {
    const s = render({ initialSample: true });
    expect(s).toContain('Simulated data');
    expect(s).toContain('>SAMPLE<');
    expect(s).not.toContain('>Linked<');
    expect(s).toContain('Line voltage');
    expect(s).toContain('230.4 V');
    expect(s).toMatch(/disabled=""[^>]*title="Sample device/);
  });
  it('line detection is disabled with a reason on the sample', () => {
    const s = render({ initialSample: true, initialTab: 'bus' });
    expect(s).toContain('Scan slave IDs');
    expect(s).toContain('Sample device: exit the sample to use hardware.');
  });
  it('lamp follows the state and goes offline when the adapter is lost', () => {
    expect(modbusLamp({ sample: true, linked: true, polling: true }).label).toBe('SAMPLE');
    expect(modbusLamp({ lost: true, portOpen: false })).toEqual({ state: 'offline', label: 'Adapter lost' });
    expect(modbusLamp({ portOpen: false }).state).toBe('offline');
    expect(modbusLamp({ linked: true, error: true }).state).toBe('error');
    expect(modbusLamp({ linked: true, polling: true }).state).toBe('busy');
    expect(modbusLamp({ linked: true }).state).toBe('ready');
  });
});

describe('sample slave', () => {
  it('answers through the real parser, deterministically', async () => {
    const r = await sampleClient().request(3, 0, 16);
    expect(r.words).toEqual(sampleRead('holding', 0, 16, 0).words);
    const rows = buildRegisterRows(0, r.words, SAMPLE_MAP);
    expect(rows.map((x) => x.label).slice(0, 3)).toEqual(['Line voltage', 'Line current', 'Active power']);
    expect(rows.find((x) => x.type === 'ascii').value).toBe('METER-01');
    expect((await sampleClient().request(1, 0, 32)).bits).toHaveLength(32);
  });
  it('shows each failure kind and never accepts a write', async () => {
    const c = sampleClient();
    expect(await c.request(3, 200, 1)).toMatchObject({ reason: 'exception', exceptionCode: 2 });
    expect((await c.request(3, 900, 1)).reason).toBe('crc');
    expect((await c.request(3, 0, 1, { slaveId: 5 })).reason).toBe('timeout');
    expect((await c.request(6, 0, 1)).reason).toBe('exception');
    expect((await c.loopback()).ok).toBe(true);
    expect((await c.readDeviceId()).objects[0].value).toBe('Sample Vendor');
  });
  it('a scan finds both nodes and leaves the poll counters alone', async () => {
    const c = sampleClient();
    const found = await c.scan({ from: 1, to: 20 });
    expect(found.map((f) => f.slaveId)).toEqual([1, 17]);
    expect(c.stats.sent).toBe(0);
  });
});

describe('traffic records', () => {
  it('reports request, reply and result for each attempt', async () => {
    const seen = [];
    const c = sampleClient();
    c.onTransaction = (t) => seen.push(t);
    await c.request(3, 200, 1);
    await c.request(3, 0, 1, { slaveId: 9, retries: 1 });
    expect(seen.map((t) => t.reason)).toEqual(['exception', 'timeout', 'timeout']);
    expect(seen[0].tx).toHaveLength(8);
    expect(seen[0].rx).toHaveLength(5);
    expect(seen[1].rx).toBe(null);
  });
});

describe('Modbus ASCII', () => {
  it('matches the known LRC vector and round-trips', () => {
    const rtu = buildRequest(1, 3, 0, 10).frame;
    expect(calculateLrc(rtu.slice(0, -2))).toBe(0xF2);
    expect(rtuToAscii(rtu)).toBe(':01030000000AF2\r\n');
    expect(Array.from(asciiToRtu(':01030000000AF2\r\n'))).toEqual(Array.from(rtu));
    expect(verifyFrameCrc(asciiToRtu(':01030000000AF3\r\n'))).toBe(false);
    expect(verifyFrameCrc(asciiToRtu(':zz\r\n'))).toBe(false);
  });
  it('reads through the ASCII transport, split across chunks', async () => {
    let listener;
    const c = new ModbusClient(() => {});
    c.connectLive(createAsciiTransceive({
      subscribeRx: (fn) => { listener = fn; return () => {}; },
      send: () => {
        const reply = rtuToAscii(frame([1, 3, 2, 0x12, 0x34]));
        for (const part of [reply.slice(0, 4), reply.slice(4)]) listener(new TextEncoder().encode(part));
      }
    }), 1, 9600);
    expect((await c.request(3, 0, 1)).words).toEqual([0x1234]);
  });
  it('the RTU transport ignores bytes from another board', async () => {
    let listener;
    const transport = createRxTransceive({
      boardId: 'a',
      subscribeRx: (fn) => { listener = fn; return () => {}; },
      send: () => { listener(Uint8Array.from([9, 9, 9]), 'b'); listener(frame([1, 3, 2, 0, 5]), 'a'); }
    });
    expect(Array.from(await transport(new Uint8Array(8)))).toEqual(Array.from(frame([1, 3, 2, 0, 5])));
  });
});

describe('line-setting detection', () => {
  it('stops at the first setting that answers, including an exception reply', async () => {
    let current;
    const found = await detectLineSettings({
      apply: async (c) => { current = c; },
      probe: async () => (current.baudRate === 19200 && current.parity === 'even' ? { ok: false, reason: 'exception' } : { ok: false, reason: 'timeout' })
    });
    expect(found).toEqual({ baudRate: 19200, parity: 'even', stopBits: 1 });
    expect(lineCombos()).toHaveLength(36);
  });
  it('returns null when cancelled', async () => {
    const signal = { aborted: false };
    let applied = 0;
    const found = await detectLineSettings({ signal, apply: async () => { applied++; signal.aborted = true; }, probe: async () => ({ ok: false }) });
    expect(found).toBe(null);
    expect(applied).toBe(1);
  });
});

describe('per-row format and saved maps', () => {
  it('sets a type, swallows overlapped ranges and drops a plain range', () => {
    let map = upsertRange({ name: 'm', ranges: [] }, 1, { label: 'next' });
    map = upsertRange(map, 0, { type: 'f32', wordOrder: 'CDAB' });
    expect(map.ranges).toEqual([{ start: 0, type: 'f32', wordOrder: 'CDAB', scale: 1, offset: 0, unit: '', label: '' }]);
    expect(upsertRange(map, 0, { type: 'u16', wordOrder: 'ABCD' }).ranges).toEqual([]);
  });
  it('saves, replaces and deletes maps in storage', () => {
    const data = {};
    const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
    saveMap(SAMPLE_MAP, storage);
    saveMap(SAMPLE_MAP, storage);
    expect(loadSavedMaps(storage).map((m) => m.name)).toEqual(['Sample meter']);
    expect(deleteMap('Sample meter', storage)).toEqual([]);
    data.skon_modbus_maps = '{bad';
    expect(loadSavedMaps(storage)).toEqual([]);
  });
});

describe('write dialog input', () => {
  it('parses each function and names the bad value', () => {
    expect(parseWrite({ fc: 6, address: '5', value: '-1' })).toEqual({ addr: 5, arg: 0xFFFF });
    expect(parseWrite({ fc: 5, address: '0', value: 'on' })).toEqual({ addr: 0, arg: true });
    expect(parseWrite({ fc: 15, address: '0', value: '1 0 1' }).arg).toEqual([true, false, true]);
    expect(parseWrite({ fc: 16, address: '0', value: '230.5', type: 'f32' }).arg).toEqual([0x4366, 0x8000]);
    expect(() => parseWrite({ fc: 15, address: '0', value: '1 2' })).toThrow(/Value 2/);
    expect(() => parseWrite({ fc: 16, address: '0', value: '1 70000' })).toThrow(/Value 2/);
    expect(() => parseWrite({ fc: 6, address: 'x', value: '1' })).toThrow(/Address/);
  });
});

describe('table switching and unmapped devices', () => {
  it('each table selects the right function code and quantity limit', () => {
    const sent = [];
    const c = new ModbusClient(() => {});
    c.connectLive(async (tx) => { sent.push(tx[1]); return new Uint8Array(0); }, 1, 9600);
    return Promise.all(Object.values(READ_TABLES).map((t) => c.request(t.fc, 0, 1))).then(() => {
      expect(sent).toEqual([3, 4, 1, 2]);
      expect(READ_TABLES.coils.max).toBe(2000);
      expect(READ_TABLES.holding.max).toBe(125);
    });
  });
  it('a device with no map gets generic labels for any start address', async () => {
    const c = new ModbusClient(() => {});
    c.connectLive(async () => frame([1, 3, 4, 0, 5, 0, 6]), 1, 9600);
    const r = await c.request(3, 100, 2);
    const rows = buildRegisterRows(100, r.words, null);
    expect(rows.map((x) => x.label)).toEqual(['Register 100', 'Register 101']);
  });
});

describe('slave scan cancel', () => {
  it('stops probing once the signal is aborted', async () => {
    const probed = [];
    const c = new ModbusClient(() => {});
    c.connectLive(async (tx) => { probed.push(tx[0]); return new Uint8Array(0); }, 1, 9600);
    const signal = { aborted: false };
    const p = c.scan({ from: 1, to: 247, timeoutMs: 5, signal, onProgress: ({ slaveId }) => { if (slaveId === 3) signal.aborted = true; } });
    const found = await p;
    expect(found).toEqual([]);
    expect(probed).toEqual([1, 2, 3]);
  });
});
