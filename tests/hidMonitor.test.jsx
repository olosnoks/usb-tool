import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import HidInspectorWorkbench from '../src/components/tools/HidInspectorWorkbench';
import HidDescriptorDecoder, { descriptorFileText, decodeDescriptorText } from '../src/components/tools/hid/HidDescriptorDecoder';
import { fieldSummary } from '../src/components/tools/hid/HidDescriptorView';
import { createHidMonitor, LOG_LIMIT } from '../src/utils/hidMonitor';
import {
  describeCollections, decodeReport, physicalValue, unitLabel, reconstructItems, samplesToCsv, parseRecording, serializeRecording
} from '../src/utils/hidInspector';
import { HID_SAMPLE_DEVICE, HID_SAMPLE_REPORTS, HID_SAMPLE_DESCRIPTOR } from '../src/data/samples/hidSample';

const dv = (bytes) => new DataView(Uint8Array.from(bytes).buffer);
const render = (monitor, tab) => renderToString(<HidInspectorWorkbench monitor={monitor} initialTab={tab} />);

/** A stand-in for navigator.hid plus one device, shaped like the WebHID objects. */
function fakeHid() {
  const listeners = {};
  const dev = {
    vendorId: 0x1234, productId: 0x0001, productName: 'Test pad', opened: false,
    collections: HID_SAMPLE_DEVICE.collections,
    handlers: new Set(),
    open: vi.fn(async function open() { this.opened = true; }),
    close: vi.fn(async function close() { this.opened = false; }),
    sendReport: vi.fn(async () => {}),
    sendFeatureReport: vi.fn(async () => {}),
    receiveFeatureReport: vi.fn(async () => dv([3, 1, 2])),
    addEventListener(type, fn) { this.handlers.add(fn); },
    removeEventListener(type, fn) { this.handlers.delete(fn); },
    emit(reportId, bytes) { this.handlers.forEach((fn) => fn({ reportId, data: dv(bytes) })); }
  };
  const hid = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
    plug: (type, device) => listeners[type]?.({ type, device })
  };
  return { hid, dev };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('WebHID-shaped items (32-bit usages, no usagePage)', () => {
  const [gamepad, consumer] = describeCollections(HID_SAMPLE_DEVICE.collections);

  it('names usages from the extended value', () => {
    const [buttons, hat] = gamepad.inputReports[0].fields;
    expect(buttons.usagePage).toBe(9);
    expect(buttons.usages.map((u) => u.name).slice(0, 2)).toEqual(['Button 1', 'Button 2']);
    expect(hat.usages[0].name).toBe('Hat Switch');
  });

  it('treats an array value as an index into the usage list', () => {
    const [f] = decodeReport(consumer.inputReports[0], dv([2, 0]));
    expect(f.active).toEqual(['Volume Down']);
    expect(f.label).toBe('Consumer');
  });

  it('scales to physical units and reports a null state as no value', () => {
    const hat = gamepad.inputReports[0].fields[1];
    expect(physicalValue(hat, 2)).toEqual({ value: 90, unit: '\u00b0' });
    expect(physicalValue(hat, 8)).toBeNull();
    expect(physicalValue({ logicalMinimum: 0, logicalMaximum: 100 }, 50)).toBeNull();
    expect(physicalValue({ logicalMinimum: 0, logicalMaximum: 100, physicalMinimum: 0, physicalMaximum: 1000, unitExponent: -2, unit: 'cm' }, 50))
      .toEqual({ value: 5, unit: 'cm' });
    expect(unitLabel({ unitSystem: 'si-linear', unitFactorLengthExponent: 1, unitFactorTimeExponent: -2 })).toBe('cm/s^2');
  });

  it('lists reconstructed items and summarizes mixed usages', () => {
    const lines = reconstructItems([gamepad]).map((l) => `${l.item} ${l.value}`);
    expect(lines).toContain('Report ID 1');
    expect(lines).toContain('Usage Maximum Button 16 (0x10)');
    expect(lines).toContain('Input Data, Var, Abs, Null');
    expect(lines[lines.length - 1]).toBe('End Collection ');
    expect(fieldSummary(gamepad.inputReports[0].fields[3])).toBe('X, Y, Z, Rz (8b)');
  });
});

describe('monitor with a fake device', () => {
  it('opens, decodes live reports, tracks ranges, records and exports CSV', async () => {
    vi.useFakeTimers();
    let t = 0;
    const { hid, dev } = fakeHid();
    const m = createHidMonitor({ hid, now: () => t });
    await m.open(dev);
    expect(m.getState().phase).toBe('open');
    m.startRecording();
    for (const x of [10, 200, 90]) { t += 8; dev.emit(1, [1, 0, 8, x, 128, 128, 128, 0, 0]); }
    dev.emit(9, [0xaa]);
    vi.advanceTimersByTime(40);
    m.stopRecording();
    const s = m.getState();
    expect(s.ranges['1:17']).toEqual([10, 200]);
    expect(s.latest[1].changed[3]).toBe(true);
    expect(s.latest[1].changed[4]).toBe(false);
    expect(s.latest[9].unknownId).toBe(true);
    expect(s.record.map((r) => r.t)).toEqual([0, 8, 16, 16]);
    const csv = samplesToCsv(s.log.filter((e) => e.reportId === 1));
    expect(csv.split('\n')[0]).toContain('time_ms,report_id,raw_hex,Button 1,');
    expect(csv.trim().split('\n')).toHaveLength(4);
    const html = render(m);
    expect(html).toContain('Connected');
    expect(html).toContain('Test pad');
  });

  it('keeps at most LOG_LIMIT reports', async () => {
    const { hid, dev } = fakeHid();
    const m = createHidMonitor({ hid });
    await m.open(dev);
    for (let i = 0; i < LOG_LIMIT + 20; i++) m.ingest(1, [0, 0, 8, 0, 0, 0, 0, 0, 0], i);
    expect(m.getState().log).toHaveLength(LOG_LIMIT);
    expect(m.getState().total).toBe(LOG_LIMIT + 20);
    m.dispose();
  });

  it('goes offline when the device is unplugged, keeping the recording', async () => {
    const { hid, dev } = fakeHid();
    const m = createHidMonitor({ hid });
    const stop = m.start();
    await m.open(dev);
    m.startRecording();
    dev.emit(1, [0, 0, 8, 1, 2, 3, 4, 5, 6]);
    hid.plug('disconnect', { other: true });
    expect(m.getState().phase).toBe('open');
    hid.plug('disconnect', dev);
    const s = m.getState();
    expect(s.phase).toBe('unplugged');
    expect(s.recording).toBe(false);
    expect(s.record).toHaveLength(1);
    expect(dev.handlers.size).toBe(0);
    const html = render(m);
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('Unplugged');
    await m.send('output', 2, new Uint8Array(4));
    expect(dev.sendReport).not.toHaveBeenCalled();
    stop();
  });

  it('sends output, asks before a feature write and reads a feature report', async () => {
    const { hid, dev } = fakeHid();
    const m = createHidMonitor({ hid });
    await m.open(dev);
    await m.send('output', 2, Uint8Array.from([1, 2, 3, 4]));
    expect(dev.sendReport).toHaveBeenCalledWith(2, Uint8Array.from([1, 2, 3, 4]));
    vi.stubGlobal('window', { confirm: () => false });
    await m.send('feature', 3, new Uint8Array(4));
    expect(dev.sendFeatureReport).not.toHaveBeenCalled();
    vi.stubGlobal('window', { confirm: () => true });
    await m.send('feature', 3, new Uint8Array(4));
    expect(dev.sendFeatureReport).toHaveBeenCalledTimes(1);
    expect(Array.from(await m.getFeature(3))).toEqual([3, 1, 2]);
    dev.sendReport.mockRejectedValueOnce(new Error('nope'));
    await m.send('output', 2, new Uint8Array(4));
    expect(m.getState().traffic.at(-1)).toMatchObject({ kind: 'err', text: 'output report 2: nope' });
  });

  it('plays a recording back through the decoder and can be stopped', async () => {
    vi.useFakeTimers();
    let t = 0;
    const { hid, dev } = fakeHid();
    const m = createHidMonitor({ hid, now: () => t });
    await m.open(dev);
    const rec = parseRecording(serializeRecording({}, HID_SAMPLE_REPORTS.slice(0, 3)));
    m.setRecord(rec.reports, 'x.json');
    const done = m.play();
    for (let i = 0; i < 5; i++) { t += 4; await vi.advanceTimersByTimeAsync(4); }
    await done;
    expect(m.getState().total).toBe(3);
    expect(m.getState().playing).toBeNull();
    m.play();
    m.stopPlayback();
    expect(m.getState().playing).toBeNull();
  });
});

describe('workbench rendering and sample device', () => {
  it('first open shows what to plug in, one primary action and a sample control', () => {
    const html = render(createHidMonitor({ hid: fakeHid().hid }));
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Plug in a controller or gadget');
    expect(html).toContain('Load sample device');
    expect(html).toContain('HID-MON');
    expect(html).toContain('No device');
    expect(html).not.toContain('Sample gamepad');
  });

  it('says so when WebHID is missing', () => {
    expect(render(createHidMonitor({ hid: null }))).toContain('WebHID unavailable');
  });

  it('labels the sample device and disables everything that would touch hardware', async () => {
    const m = createHidMonitor({ hid: null });
    m.loadSample();
    const html = render(m);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('Connected');
    expect(html).toContain('Sample gamepad');
    expect(html).toContain('there is no hardware to talk to');
    expect(m.getState().record).toHaveLength(HID_SAMPLE_REPORTS.length);
    await m.send('output', 2, new Uint8Array(4));
    expect(m.getState().traffic.at(-1).text).toMatch(/no hardware/);
    expect(render(m, 'descriptor')).toContain('These are not the raw descriptor bytes');
    m.exitSample();
    expect(m.getState().phase).toBe('idle');
    expect(render(m)).not.toContain('Simulated data');
  });

  it('decoder shows the example layout, or the byte offset of bad input', () => {
    expect(renderToString(<HidDescriptorDecoder />)).toContain('No descriptor decoded');
    expect(renderToString(<HidDescriptorDecoder initialText={HID_SAMPLE_DESCRIPTOR} />)).toContain('Generic Desktop: Mouse');
    expect(renderToString(<HidDescriptorDecoder initialText="05 01 75" />)).toContain('at byte 2');
    const binary = Uint8Array.from([0x05, 0x01, 0x09, 0x02, 0xa1, 0x01, 0xc0]);
    expect(decodeDescriptorText(descriptorFileText(binary.buffer)).bytes).toEqual(binary);
    expect(descriptorFileText(new TextEncoder().encode('05 01').buffer)).toBe('05 01');
  });
});
