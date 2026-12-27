import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import FirmwareConverterWorkbench, { parseEntry, firmwareLamp } from '../src/components/tools/FirmwareConverterWorkbench.jsx';
import {
  parseFirmware, parseSrec, buildSegments, cropImage, mergeImages, convertImage, verifyOutput,
} from '../src/utils/firmwareConvert.js';
import { hexRowModel, parsePattern, findBytes, compareImages, byteAt } from '../src/utils/firmwareConvertView.js';
import { sampleFiles } from '../src/data/samples/firmware-converterSample.js';

const enc = (s) => new TextEncoder().encode(s);
const image = (...segments) => ({
  segments: segments.map(([address, data]) => ({ address, data: Uint8Array.from(data) })),
  startAddress: null, startKind: null, meta: { familyIds: [] }, warnings: [], overlapBytes: 0,
});

describe('FirmwareConverterWorkbench', () => {
  it('renders the idle state without any file loaded', () => {
    const html = renderToString(<FirmwareConverterWorkbench />);
    expect(html).toContain('Firmware File Converter');
    expect(html).toContain('OFFLINE');
    expect(html).toContain('Drop firmware files here');
    expect(html).toContain('Load a file to see its segment map');
    expect(html).toContain('Load example');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('HEX-CONV');
    expect(html).not.toContain('CRC-32');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example as sample data and shows the map, hex view and digests', () => {
    const html = renderToString(<FirmwareConverterWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('example-app.hex');
    expect(html).toContain('example-settings.srec');
    expect(html).toContain('data-testid="fwc-map"');
    expect(html).toContain('data-testid="fwc-hex"');
    expect(html).toContain('CRC-32');
    expect(html).toContain('Build output');
  });

  it('status lamp: SAMPLE wins, errors and failed verification show as errors', () => {
    expect(firmwareLamp({ sample: true, files: 1, error: 'x' }).label).toBe('SAMPLE');
    expect(firmwareLamp({ files: 0 }).label).toBe('No file');
    expect(firmwareLamp({ files: 1, error: 'x' }).state).toBe('error');
    expect(firmwareLamp({ files: 1, outputs: [{ verify: { ok: false } }] }).state).toBe('error');
    expect(firmwareLamp({ files: 1, outputs: [{ verify: { ok: true } }] }).label).toBe('Verified');
  });
});

describe('example files', () => {
  const images = sampleFiles().map((f) => parseFirmware(f.bytes, { filename: f.name }));

  it('parse without warnings, and the merge set combines and verifies', () => {
    for (const img of images) expect(img.warnings).toEqual([]);
    const picked = images.filter((_, i) => sampleFiles()[i].inMerge);
    const merged = mergeImages(picked);
    expect(merged.overlapBytes).toBe(0);
    expect(merged.segments).toHaveLength(3);
    const out = convertImage(merged, 'uf2');
    expect(verifyOutput(merged, 'uf2', out.bytes).ok).toBe(true);
  });

  it('the newer build differs from the first in a version byte, a patch and an appended tail', () => {
    const d = compareImages(images[0], images[2]);
    expect(d.changed).toBeGreaterThan(0);
    expect(d.onlyB).toBe(0x80);
    expect(d.onlyA).toBe(0);
  });
});

describe('bug fixes', () => {
  it('a bad base address blocks a raw binary instead of placing it at 0', () => {
    const file = { name: 'a.bin', bytes: Uint8Array.of(1, 2, 3, 4), format: 'auto', base: 'zzz' };
    const entry = parseEntry(file);
    expect(entry.image).toBeNull();
    expect(entry.error).toMatch(/Base address/);
    expect(parseEntry({ ...file, base: '0x100' }).image.segments[0].address).toBe(0x100);
    // The base is irrelevant to formats that carry addresses.
    expect(parseEntry({ name: 'a.hex', bytes: enc(':00000001FF\n'), format: 'auto', base: 'zzz' }).error).toBe('');
  });

  it('warns when a .hex file is not recognised and is read as raw binary', () => {
    const img = parseFirmware(enc('// comment\n:00000001FF\n'), { filename: 'app.hex' });
    expect(img.meta.format).toBe('bin');
    expect(img.warnings.join()).toMatch(/read as raw binary/);
    expect(parseFirmware(Uint8Array.of(1), { filename: 'app.bin' }).warnings).toEqual([]);
  });

  it('checks the S5 record count', () => {
    const ok = 'S1050000AABB95\nS5030001FB\n';
    const short = 'S1050000AABB95\nS5030002FA\n';
    expect(parseSrec(ok).warnings).toEqual([]);
    expect(parseSrec(short).warnings.join()).toMatch(/S5 counts 2 data record/);
  });

  it('resolves overlaps with last-write-wins across separate runs', () => {
    const { segments, overlapBytes } = buildSegments([
      { address: 10, data: Uint8Array.of(1, 1, 1, 1) },
      { address: 100, data: Uint8Array.of(5) },
      { address: 8, data: Uint8Array.of(2, 2, 2) },
    ]);
    expect(overlapBytes).toBe(1);
    expect(segments.map((s) => [s.address, [...s.data]])).toEqual([[8, [2, 2, 2, 1, 1, 1]], [100, [5]]]);
  });

  it('merges two large overlapping images without a per-byte index', () => {
    const a = new Uint8Array(20 * 1024 * 1024);
    const merged = mergeImages([image([0, []]), { ...image(), segments: [{ address: 0, data: a }] }, image([5, [9]])].slice(1));
    expect(merged.segments[0].data.length).toBe(a.length);
    expect(merged.segments[0].data[5]).toBe(9);
  });
});

describe('crop, find, compare, hex rows', () => {
  const img = { ...image([0x10, [1, 2, 3, 4]], [0x100, [5, 6, 7, 8]]), startAddress: 0x101, startKind: 'entry' };

  it('crops with an exclusive end and drops a start address outside the range', () => {
    const c = cropImage(img, 0x12, 0x101);
    expect(c.segments.map((s) => [s.address, [...s.data]])).toEqual([[0x12, [3, 4]], [0x100, [5]]]);
    expect(c.startAddress).toBeNull();
    expect(cropImage(img, 0x100, null).startAddress).toBe(0x101);
    expect(() => cropImage(img, 0x200, null)).toThrow(/no data/);
    expect(() => cropImage(img, 0x20, 0x20)).toThrow(/above/);
  });

  it('finds bytes and text, wraps, and rejects bad patterns', () => {
    expect(findBytes(img, parsePattern('06 07'), 0)).toEqual({ address: 0x101, wrapped: false });
    expect(findBytes(img, parsePattern('0x0203'), 0x100)).toEqual({ address: 0x11, wrapped: true });
    expect(findBytes(img, parsePattern('04 05'), 0)).toBeNull(); // not across a gap
    expect([...parsePattern('AB', 'text')]).toEqual([65, 66]);
    expect(() => parsePattern('ABC')).toThrow(/whole bytes/);
    expect(() => parsePattern('zz')).toThrow(/whole bytes/);
  });

  it('reports changed and one-sided runs', () => {
    const d = compareImages(image([0, [1, 2, 3, 4]]), image([2, [3, 9, 5]]));
    expect(d.ranges).toEqual([
      { kind: 'onlyA', start: 0, length: 2 },
      { kind: 'changed', start: 3, length: 1 },
      { kind: 'onlyB', start: 4, length: 1 },
    ]);
    expect(d.same).toBe(1);
    expect(compareImages(img, img).identical).toBe(true);
  });

  it('lists only rows that hold data and marks a skipped gap', () => {
    const model = hexRowModel(img);
    expect(model.total).toBe(2);
    const rows = model.rows(0, 10);
    expect(rows.map((r) => [r.address, r.skipped])).toEqual([[0x10, false], [0x100, true]]);
    expect(rows[0].cells.slice(0, 5)).toEqual([1, 2, 3, 4, null]);
    expect(model.rowOf(0x50)).toBe(1);
    expect(byteAt(img, 0x103)).toBe(8);
    expect(byteAt(img, 0x104)).toBeNull();
  });
});
