import { describe, it, expect } from 'vitest';
import {
  parseHexBytes, parseCanId, txFrame, accumulateById, busStats, frameSeconds, parseSlcanStatus,
  signalSeries, createJ1939Reassembler, reassembleJ1939
} from '../src/utils/canBusAnalysis';
import { SlcanLineReader, ObdOverSlcan, parseSlcanFrame } from '../src/utils/canBusDriver';
import { parseDbc, decodeFrame, decodeJ1939Pgn, IsoTpChannel } from '../src/utils/canTools';
import { SAMPLE_DBC, sampleFrames, SAMPLE_OBD } from '../src/data/samples/can-busSample';

const f = (id, data, t = 0, over = {}) => ({ id, isExtended: id > 0x7ff, dlc: data.length, data: Uint8Array.from(data), t, ...over });

describe('strict input', () => {
  it('reads spaced, comma and run-together hex', () => {
    expect(parseHexBytes('11 22,0x33')).toEqual([0x11, 0x22, 0x33]);
    expect(parseHexBytes('AABBcc')).toEqual([0xaa, 0xbb, 0xcc]);
    expect(parseHexBytes('')).toEqual([]);
  });
  it('names the position of a bad byte instead of dropping it', () => {
    expect(() => parseHexBytes('11 GG 33')).toThrow(/Byte 2 \("GG"/);
    expect(() => parseHexBytes('123')).toThrow(/Byte 1/);
    expect(() => parseCanId('12G')).toThrow(/not a hex CAN ID/);
    expect(() => parseCanId('20000000')).toThrow(/CAN ID/);
  });
  it('builds transmit frames and refuses FD without a data rate', () => {
    expect(txFrame({ id: '0x18DAF110', data: '01' })).toMatchObject({ id: 0x18daf110, isExtended: true, rtr: false });
    expect(txFrame({ id: '123', data: 'ignored', rtr: true, rtrDlc: 4 })).toMatchObject({ rtr: true, dlc: 4 });
    expect(() => txFrame({ id: '123', data: '01', fd: true })).toThrow(/FD data rate/);
    expect(txFrame({ id: '123', data: '01', fd: true, brs: true }, { fdRate: 'Y2' })).toMatchObject({ fd: true, brs: true });
  });
});

describe('by-ID table, bus load and status', () => {
  it('keeps period and changed bytes from frame times, even inside one batch', () => {
    const m = accumulateById({}, [f(0x100, [1, 2], 0), f(0x100, [1, 3], 100), f(0x100, [1, 3], 200)])[String(0x100)];
    expect(m).toMatchObject({ count: 3, deltaMs: 100, periodMs: 100, lastChange: 100 });
    expect(m.hot[0]).toBeUndefined();
    expect(m.hot[1]).toBe(100);
  });
  it('estimates load from the frames in the last second', () => {
    expect(frameSeconds(f(1, Array(8).fill(0)), 500000)).toBeCloseTo(111 / 500000);
    const frames = Array.from({ length: 1000 }, (_, i) => f(1, Array(8).fill(0), i + 1));
    const s = busStats(frames, { bitrate: 500000, now: 1000 });
    expect(s.fps).toBe(1000);
    expect(s.load).toBeCloseTo(22.2, 1);
    expect(busStats(frames, { bitrate: 500000, now: 5000 })).toEqual({ fps: 0, load: 0 });
  });
  it('reads the Lawicel F status reply', () => {
    expect(parseSlcanStatus('F84')).toBe(0x84);
    expect(parseSlcanStatus('F8')).toBeNull();
    expect(parseSlcanStatus('t1230')).toBeNull();
  });
  it('splits the BELL error reply off the next frame', () => {
    const lines = new SlcanLineReader().push('\x07t1232AABB\r');
    expect(lines).toEqual(['\x07', 't1232AABB']);
    expect(parseSlcanFrame(lines[1])).not.toBeNull();
  });
});

describe('J1939 multi-packet reassembly', () => {
  const cm = f(0x18ecff00, [0x20, 10, 0, 2, 0xff, 0xca, 0xfe, 0x00]);
  const dt1 = f(0x18ebff00, [1, 0x04, 0xff, 0x6e, 0, 0, 3, 0x64]);
  const dt2 = f(0x18ebff00, [2, 0, 1, 1, 0xff, 0xff, 0xff, 0xff]);
  it('rebuilds a BAM DM1 and decodes both codes', () => {
    const r = createJ1939Reassembler();
    expect(r.push(cm)).toBeNull();
    expect(r.push(dt1)).toBeNull();
    const msg = r.push(dt2);
    expect(msg).toMatchObject({ pgn: 65226, sa: 0, bam: true, packets: 2 });
    expect(msg.data).toHaveLength(10);
    expect(decodeJ1939Pgn(msg.pgn, msg.data).map((s) => s.spn).filter(Boolean)).toEqual([110, 100]);
  });
  it('reports nothing for a missing packet or an aborted session', () => {
    expect(reassembleJ1939([cm, dt2])).toEqual([]);
    expect(reassembleJ1939([cm, dt1, f(0x18ecff00, [255, 1, 0, 0, 0, 0xca, 0xfe, 0]), dt2])).toEqual([]);
  });
});

describe('sample capture', () => {
  const frames = sampleFrames();
  const dbc = parseDbc(SAMPLE_DBC);
  it('is deterministic, time ordered and obviously generic', () => {
    expect(sampleFrames()).toEqual(frames);
    expect(frames.every((x, i) => i === 0 || x.t >= frames[i - 1].t)).toBe(true);
    expect(frames.length).toBeGreaterThan(300);
    expect(SAMPLE_OBD.vin).toMatch(/^SAMPLE/);
  });
  it('decodes through its DBC and yields signal histories', () => {
    expect(decodeFrame(dbc, frames.find((x) => x.id === 0x2b0)).signals.find((s) => s.name === 'Gear').text).toBe('Drive');
    const series = signalSeries(frames, dbc, { points: 40 });
    const rpm = series.find((s) => s.name === 'EngineSpeed');
    expect(rpm.series).toHaveLength(40);
    expect(rpm.min).toBeGreaterThanOrEqual(850);
    expect(rpm.max).toBeLessThanOrEqual(3100);
    expect(signalSeries(frames, null)).toEqual([]);
  });
  it('carries one reassembled DM1', () => {
    expect(reassembleJ1939(frames).map((m) => m.pgn)).toEqual([65226]);
  });
});

describe('OBD-II pending, permanent and ECU information', () => {
  const run = async (answers, call) => {
    let obd;
    const ecu = new IsoTpChannel((x) => setTimeout(() => obd.onFrame(x), 1), { txId: 0x7e8, rxId: 0x7df });
    ecu.onMessage = (req) => ecu.sendMessage(answers(Array.from(req))).catch(() => {});
    const flow = new IsoTpChannel(() => {}, { txId: 0x7e8, rxId: 0x7e0 });
    obd = new ObdOverSlcan((line) => {
      const x = parseSlcanFrame(line);
      if (x.id === 0x7e0) { ecu.onFrame({ ...x, id: 0x7df }); flow.onFrame(x); } else ecu.onFrame(x);
    }, { quietMs: 30, timeoutMs: 400 });
    return call(obd);
  };
  it('reads pending codes with mode 07', async () => {
    const r = await run(([sid]) => (sid === 0x07 ? [0x47, 0x01, 0x03, 0x00] : [0x7f, sid, 0x11]), (o) => o.readDtcs(0x07));
    expect(r).toEqual({ dtcs: ['P0300'], ecus: [0x7e8] });
  });
  it('reads calibration ID and ECU name', async () => {
    const text = (s, n) => [...new TextEncoder().encode(s.padEnd(n, '\0'))];
    const r = await run(([, pid]) => [0x49, pid, 0x01, ...(pid === 0x04 ? text('SAMPLE-CAL', 16) : text('SAMPLE-ECU', 20))], (o) => o.readEcuInfo());
    expect(r).toEqual([{ ecu: 0x7e8, calibrationIds: ['SAMPLE-CAL'], name: 'SAMPLE-ECU' }]);
  });
});
