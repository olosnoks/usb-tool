import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import WebNfcWorkbench, { decodeInput, nfcLamp, previewMessage } from '../src/components/tools/WebNfcWorkbench.jsx';
import { newEntry, toSpec } from '../src/components/tools/WebNfcViews.jsx';
import { capacityOf, buildNdefFromSpecs, dumpFileToHex } from '../src/utils/webNfc.js';
import { SAMPLE_DECODE_HEX, SAMPLE_SPECS, SAMPLE_TAG_TYPE, SAMPLE_WIFI_KEY } from '../src/data/samples/web-nfcSample.js';

const html = (props) => renderToString(<WebNfcWorkbench {...props} />);
const keyHex = Array.from(SAMPLE_WIFI_KEY, (c) => c.charCodeAt(0).toString(16)).join('');

// Server render (no navigator, no NDEFReader).
describe('WebNfcWorkbench', () => {
  it('renders the idle Read tab without a browser', () => {
    const out = html();
    expect(out).toContain('Web NFC Reader / Writer');
    expect(out).toContain('NFC-TAG');
    expect(out).toContain('Web NFC unavailable here');
    for (const text of ['Read tag', 'Write tag', 'Offline NDEF', 'Load example', 'No tag read yet in this session.']) expect(out).toContain(text);
    expect(out).not.toContain('Simulated data');
  });

  it('labels the example as a sample and keeps the Wi-Fi password off screen', () => {
    for (const initialTab of ['read', 'write', 'offline']) {
      const out = html({ initialSample: true, initialTab });
      expect(out).toContain('Simulated data');
      expect(out).toContain('SAMPLE');
      expect(out).not.toContain(`>${SAMPLE_WIFI_KEY}<`);
      expect(out.replace(/ /g, '')).not.toContain(keyHex);
    }
    expect(html({ initialSample: true })).toContain('Example-Guest');
  });

  it('disables hardware actions while the example is loaded', () => {
    const out = html({ initialSample: true, initialTab: 'write' });
    expect(out).toContain('Get the bytes');
    expect(out).toMatch(/disabled=""[^>]*>(?:(?!<\/button>).)*Make read-only/);
    expect(out).toMatch(/disabled=""[^>]*>(?:(?!<\/button>).)*Write to tag/);
    expect(out).toContain('cannot be undone');
  });
});

describe('example data', () => {
  it('encodes and fits the tag type it names', () => {
    const entries = SAMPLE_SPECS.map(({ kind, ...f }) => newEntry(kind, f));
    const preview = previewMessage(entries);
    expect(preview.error).toBe('');
    expect(preview.records).toHaveLength(SAMPLE_SPECS.length);
    expect(preview.size).toBe(buildNdefFromSpecs(entries.map(toSpec)).length);
    expect(capacityOf(preview.size, SAMPLE_TAG_TYPE).fits).toBe(true);
  });

  it('has a decoder example that parses', () => {
    const res = decodeInput(SAMPLE_DECODE_HEX);
    expect(res.error).toBe('');
    expect(res.records.map((r) => r.recordType)).toEqual(['url', 'text']);
  });
});

describe('helpers', () => {
  it('names the record that stops a message', () => {
    const preview = previewMessage([newEntry('text'), newEntry('wifi')]);
    expect(preview.error).toMatch(/^Record 2: SSID/);
    expect(preview.size).toBe(0);
    expect(decodeInput('zz').error).toMatch(/position 1/);
  });

  it('drives the status lamp', () => {
    expect(nfcLamp({ sample: {}, supported: true, scanning: true }).label).toBe('SAMPLE');
    expect(nfcLamp({ supported: false }).state).toBe('offline');
    expect(nfcLamp({ supported: true, op: 'lock' }).label).toBe('Locking');
    expect(nfcLamp({ supported: true, scanning: true }).label).toBe('Scanning');
    expect(nfcLamp({ supported: true }).state).toBe('ready');
  });
});

describe('fixture dump', () => {
  it('decodes the Flipper file used in the screenshots', () => {
    const hex = dumpFileToHex(new Uint8Array(readFileSync('tests/fixtures/web-nfc/example-dump.nfc')));
    const res = decodeInput(hex);
    expect(res.source).toBe('type2-dump');
    expect(res.records.map((r) => r.recordType)).toEqual(['url', 'text', 'url']);
  });
});
