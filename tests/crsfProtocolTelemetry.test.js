import { describe, it, expect, vi } from 'vitest';
import {
  buildFrame, createCrsfParser, createParamClient, decodeLinkStatistics, FRAME_TYPE, PARAM_TYPE, TX_POWER_MW,
} from '../src/utils/crsfProtocol.js';
import {
  emptyStore, applyFrame, snapshotOf, alarmsFor, crsfLamp, estimateCells, telemetryCsv, paramTree, paramBackup,
  frameLogText, DEFAULT_ALARMS, LOG_LIMIT, RC_LOG_LIMIT,
} from '../src/utils/crsfTelemetry.js';
import { loadSample, sampleFrames } from '../src/data/samples/elrs-crsfSample.js';

const frame = (type, payload) => createCrsfParser().push(buildFrame(type, payload))[0];
const linkFrame = (rssi1, lq, antenna = 0, rssi2 = rssi1) => frame(FRAME_TYPE.LINK_STATISTICS, [rssi1, rssi2, lq, 5, antenna, 2, 3, 70, 99, 4]);
const battery = (tenths) => frame(FRAME_TYPE.BATTERY, [0, tenths, 0, 50, 0, 0, 100, 60]);

describe('bug fixes', () => {
  it('maps the CRSF power index list, where 0 is 0 mW and 250/50 mW come last', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => TX_POWER_MW[i])).toEqual([0, 10, 25, 100, 500, 1000, 2000, 250, 50]);
    expect(decodeLinkStatistics(Uint8Array.of(50, 50, 100, 1, 0, 0, 7, 50, 100, 1)).upPowerMw).toBe(250);
  });

  it('drops a chunk the device sent twice after a retry', async () => {
    const body = [0, PARAM_TYPE.INFO, 0x56, 0, 0x61, 0x62, 0x63, 0];
    const entry = (remaining, data) => frame(FRAME_TYPE.PARAMETER_SETTINGS_ENTRY, [0xea, 0xee, 3, remaining, ...data]);
    const client = createParamClient({ send: vi.fn(), dest: 0xee, timeoutMs: 1000 });
    const result = client.readParam(3);
    client.feed(entry(1, body.slice(0, 5)));
    client.feed(entry(1, body.slice(0, 5)));
    client.feed(entry(0, body.slice(5)));
    expect((await result).value).toBe('abc');
  });

  it('keeps other frames in the log when RC frames flood it', () => {
    const store = emptyStore();
    applyFrame(store, linkFrame(60, 100), 1);
    for (let i = 0; i < LOG_LIMIT * 3; i++) applyFrame(store, frame(FRAME_TYPE.RC_CHANNELS_PACKED, new Array(22).fill(0)), 2 + i);
    const { log } = snapshotOf(store, null);
    expect(log[0].type).toBe(FRAME_TYPE.LINK_STATISTICS);
    expect(log).toHaveLength(1 + RC_LOG_LIMIT);
    expect(frameLogText(log.slice(0, 1))).toContain('\tRX\tLink statistics\t');
  });
});

describe('alarms and minimum/maximum', () => {
  it('warns on low LQ, the active antenna RSSI and cell voltage', () => {
    const store = emptyStore();
    applyFrame(store, linkFrame(60, 40, 1, 110), 1000);
    applyFrame(store, battery(168), 1000);
    applyFrame(store, battery(136), 1100);
    const snap = snapshotOf(store, null);
    expect(snap.cellsSeen).toBe(4);
    expect(alarmsFor(snap, DEFAULT_ALARMS).map((a) => a.id)).toEqual(['lq', 'rssi', 'battery']);
    expect(snap.extremes).toMatchObject({ lqMin: 40, rssiMin: -110, voltMin: 13.6, currentMax: 5 });
  });

  it('reports lost telemetry only for live data', () => {
    const store = emptyStore();
    applyFrame(store, linkFrame(60, 100), 1000);
    const snap = snapshotOf(store, null);
    expect(alarmsFor(snap, DEFAULT_ALARMS, 2000)).toEqual([]);
    expect(alarmsFor(snap, DEFAULT_ALARMS, 6000)[0].id).toBe('lost');
    expect(alarmsFor(snap, DEFAULT_ALARMS, null)).toEqual([]);
  });

  it('estimates the cell count from pack voltage', () => {
    expect([0, 4.2, 8.4, 16.8, 25.2].map(estimateCells)).toEqual([0, 1, 2, 4, 6]);
  });

  it('drives the status lamp', () => {
    const snap = { lastRxAt: 5 };
    expect(crsfLamp({ sample: true, connected: true, snap })).toEqual({ state: 'idle', label: 'SAMPLE' });
    expect(crsfLamp({ connected: false, snap })).toEqual({ state: 'offline', label: 'NOT CONNECTED' });
    expect(crsfLamp({ connected: true, baud: 420000, snap: { lastRxAt: 0 } }).label).toBe('Listening @ 420000');
    expect(crsfLamp({ connected: true, snap, alarms: [{ id: 'lost' }] }).label).toBe('Telemetry lost');
    expect(crsfLamp({ connected: true, baud: 420000, snap }).state).toBe('ready');
  });
});

describe('exports and tree', () => {
  it('writes one CSV row per half second and defuses formula text', () => {
    const store = emptyStore();
    applyFrame(store, frame(FRAME_TYPE.FLIGHT_MODE, [0x3d, 0x31, 0]), 1000);
    for (const at of [1000, 1200, 1600]) applyFrame(store, linkFrame(60, 100), at);
    expect(store.csv).toHaveLength(2);
    const csv = telemetryCsv(store.csv);
    expect(csv.split('\n')[0]).toContain('up_lq_pct,up_rssi_dbm');
    expect(csv).toContain(",'=1\n");
    expect(telemetryCsv([], { sample: true })).toMatch(/^# SAMPLE DATA/);
  });

  it('orders parameters by folder, hiding and collapsing', () => {
    const params = loadSample().params.get(0xee);
    const names = (opts) => paramTree(params, opts).map((r) => `${r.depth}:${r.param.name}`);
    expect(names()).toContain('1:Max Power');
    expect(names()).not.toContain('1:Fan Threshold');
    expect(names({ showHidden: true })).toContain('1:Fan Threshold');
    expect(names({ collapsed: new Set([5]) })).not.toContain('1:Max Power');
    expect(paramTree(params, { showHidden: true })).toHaveLength(params.size);
  });

  it('records parameter values with folder and option label', () => {
    const { snap, params } = loadSample();
    const out = paramBackup(snap.devices.get(0xee), params.get(0xee), { sample: true, exported: 'now' });
    expect(out).toMatchObject({ sample: true, complete: true });
    expect(out.parameters.find((p) => p.name === 'Max Power')).toMatchObject({ folder: 'TX Power', label: '250', unit: 'mW' });
  });
});

describe('sample device', () => {
  it('is made of valid CRSF frames and fills every panel', () => {
    const parser = createCrsfParser();
    const frames = sampleFrames().flatMap((b) => parser.push(b));
    expect(frames).toHaveLength(sampleFrames().length);
    const { snap } = loadSample();
    for (const key of ['link', 'rc', 'battery', 'gps', 'attitude', 'flightMode']) expect(snap[key]).toBeTruthy();
    expect(snap.devices.size).toBe(2);
    expect(snap.csv.length).toBeGreaterThan(20);
    expect(alarmsFor(snap, DEFAULT_ALARMS)).toEqual([]);
  });
});
