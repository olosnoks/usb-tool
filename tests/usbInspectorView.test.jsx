import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import {
  lampStatus, isSameDevice, buildDescriptorTree, decodeFields, blobOf,
  parseHexText, rawFromDescriptorBytes, rawFromFile, summaryFromRaw, diffDescriptors
} from '../src/utils/usbInspectorTree';
import { toLsusbText, toHex } from '../src/utils/usbDescriptors';
import { sampleRaw } from '../src/data/samples/usb-inspectorSample';
import UsbDescriptorExplorer from '../src/components/tools/UsbDescriptorExplorer';
import UsbReconDeck from '../src/components/UsbReconDeck';
import UsbInspectorWorkbench from '../src/components/tools/UsbInspectorWorkbench';

const raw = sampleRaw();
const summary = summaryFromRaw(raw);
const rows = buildDescriptorTree(summary, raw);
const source = { raw, summary };
const bytesOf = () => [raw.deviceBytes, raw.configs[0].bytes, raw.bos.bytes].flatMap((b) => Array.from(b));

describe('sample device', () => {
  it('is well formed and obviously generic', () => {
    expect([...raw.configs[0].parsed.notes, ...raw.bos.parsed.notes]).toEqual([]);
    expect(summary).toMatchObject({ vendorIdHex: '1209', productIdHex: '0001', serialNumber: 'SAMPLE0001' });
    expect(summary.highlights.endpointCount).toBe(6);
    expect(toLsusbText(raw)).toMatch(/report descriptor 34 bytes/);
  });
});

describe('descriptor tree and field decode', () => {
  it('lists every descriptor in order with offsets that point at its bytes', () => {
    const labels = rows.map((r) => r.label);
    for (const l of ['Device', 'Configuration 1', 'Interface association', 'Interface 2', 'EP 0x81 IN Bulk', 'HID descriptor', 'DFU functional descriptor', 'BOS', 'Platform: WebUSB']) {
      expect(labels).toContain(l);
    }
    for (const r of rows.filter((x) => x.bytes)) {
      const blob = blobOf(raw, r.blob);
      expect(toHex(blob.subarray(r.offset, r.offset + r.bytes.length))).toBe(toHex(r.bytes));
    }
  });

  it('decodes fields covering the whole descriptor, with blob offsets', () => {
    for (const r of rows.filter((x) => x.bytes)) {
      expect(decodeFields(r, raw).reduce((n, f) => n + f.size, 0), r.label).toBe(r.bytes.length);
    }
    const ep = rows.find((r) => r.label === 'EP 0x81 IN Bulk');
    const fields = Object.fromEntries(decodeFields(ep, raw).map((f) => [f.field, f]));
    expect(fields.wMaxPacketSize).toMatchObject({ offset: ep.offset + 4, size: 2, hex: '0x0040', meaning: '64 bytes' });
    expect(fields.bEndpointAddress.meaning).toBe('EP 1 IN');
    const device = decodeFields(rows[0], raw, { vendor: 'Generic' });
    expect(device.find((f) => f.field === 'iProduct').meaning).toBe('Sample Composite Board');
    expect(device.find((f) => f.field === 'idVendor')).toMatchObject({ hex: '0x1209', meaning: 'Generic' });
  });

  it('falls back to the cached summary when there are no raw bytes', () => {
    const cached = buildDescriptorTree(summary, null);
    expect(cached.some((r) => r.label.startsWith('EP 0x81'))).toBe(true);
    expect(decodeFields(cached[0], null).find((f) => f.field === 'idVendor').meaning).toBe('0x1209');
  });
});

describe('descriptor files', () => {
  it('opens binary, hex text and this tool\'s JSON export to the same tree', () => {
    const binary = Uint8Array.from(bytesOf());
    const hexText = bytesOf().map((b) => b.toString(16).padStart(2, '0')).join(' ');
    const json = JSON.stringify({ raw: { deviceHex: toHex(raw.deviceBytes), configurations: [{ hex: toHex(raw.configs[0].bytes) }], bos: { hex: toHex(raw.bos.bytes) }, strings: raw.strings } });
    for (const input of [binary, new TextEncoder().encode(hexText), new TextEncoder().encode(json)]) {
      const r = rawFromFile(input);
      expect(r.device.vendorId).toBe(0x1209);
      expect(r.configs[0].parsed.interfaces).toHaveLength(5);
      expect(r.bos.parsed.capabilities).toHaveLength(2);
    }
  });

  it('reports the position of bad input instead of throwing something cryptic', () => {
    expect(() => parseHexText('12 01\n00 zz')).toThrow('Line 2: "zz" is not a full hex byte.');
    expect(() => parseHexText('12 1')).toThrow(/Line 1: "1"/);
    expect(() => rawFromDescriptorBytes([0, 1, 2])).toThrow(/malformed at offset 0/);
    expect(() => rawFromFile(new TextEncoder().encode('{"a":1}'))).toThrow(/no "raw"/);
    const cut = rawFromDescriptorBytes(bytesOf().slice(0, 60));
    expect(cut.notes.join(' ')).toMatch(/malformed at offset 18: wTotalLength/);
  });

  it('reads the hex dump fixtures used by the screenshots', () => {
    const changed = rawFromFile(readFileSync('tests/fixtures/usb-inspector/sample-v2.txt'));
    const changes = diffDescriptors(source, { raw: changed, summary: summaryFromRaw(changed) });
    // A plain dump has no strings, which must not show up as differences.
    expect(changes.map((c) => c.field)).toEqual(['bcdDevice', 'bMaxPower', 'wMaxPacketSize', 'bInterval']);
    expect(() => rawFromFile(readFileSync('tests/fixtures/usb-inspector/broken.txt'))).toThrow(/Line 2/);
  });
});

describe('compare', () => {
  it('is empty for the same descriptors and names the changed field', () => {
    expect(diffDescriptors(source, source)).toEqual([]);
    const bytes = bytesOf();
    bytes[12] = 0x01; // bcdDevice 1.00 -> 1.01
    const next = rawFromDescriptorBytes(bytes);
    next.strings = raw.strings;
    const out = diffDescriptors(source, { raw: next, summary: summaryFromRaw(next) });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ where: 'Device', field: 'bcdDevice', change: 'changed' });
  });
});

describe('status and unplug', () => {
  it('goes offline when the held device disconnects, and never says connected for a sample', () => {
    const device = {};
    expect(isSameDevice({ device }, device)).toBe(true);
    expect(isSameDevice({ device: {} }, device)).toBe(false);
    expect(isSameDevice({ device: undefined }, null)).toBe(false);
    expect(lampStatus({ unplugged: true, device: true }).state).toBe('offline');
    expect(lampStatus({ sample: true, device: true })).toEqual({ state: 'idle', label: 'SAMPLE' });
    expect(lampStatus({}).label).toBe('No device');
  });
});

describe('components', () => {
  const count = (html) => (html.match(/bg-cyan-400 hover:bg-cyan-300/g) || []).length;

  it('start empty, saying what to plug in, with one primary action', () => {
    for (const el of [<UsbDescriptorExplorer />, <UsbReconDeck />]) {
      const html = renderToString(el);
      expect(html).toContain('data-empty-state');
      expect(html).toContain('USB-SCOPE');
      expect(html).toContain('Plug in');
      expect(count(html)).toBe(1);
    }
    expect(renderToString(<UsbInspectorWorkbench initialTab="descriptors" />)).toContain('Device tree');
  });

  it('labels the sample device and disables hardware actions', () => {
    for (const el of [<UsbDescriptorExplorer initialSample />, <UsbReconDeck initialSample />]) {
      const html = renderToString(el);
      expect(html).toContain('Simulated data.');
      expect(html).toMatch(/role="status"[^>]*>.*?SAMPLE/);
      expect(html).not.toContain('>Connected<');
    }
    const html = renderToString(<UsbReconDeck initialSample />);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="Sample device[^"]*"[^>]*>(?:(?!<\/button>).)*SEND BYTES/);
  });
});
