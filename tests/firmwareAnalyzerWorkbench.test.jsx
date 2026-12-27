import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import FirmwareAnalyzerWorkbench from '../src/components/tools/FirmwareAnalyzerWorkbench.jsx';
import { DecompressView, entropyPaths } from '../src/components/tools/FirmwareAnalyzerViews.jsx';
import { buildExampleImage, EXAMPLE_IMAGE_NAME, EXAMPLE_IMAGE_SIZE } from '../src/data/samples/firmware-analyzerSample.js';
import {
  scanSignatures, entropyProfile, entropySummary, extractStrings, decompressStream, classifyString, confidenceOf,
  parseOffset, parseSearchPattern, findAll, overviewSegments, carveRangeForHit, autoBlockSize
} from '../src/utils/firmwareAnalyzer.js';

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe('FirmwareAnalyzerWorkbench', () => {
  it('renders the idle state', () => {
    const html = renderToString(<FirmwareAnalyzerWorkbench />);
    expect(html).toContain('Firmware Image Analyzer');
    expect(html).toContain('FW-SCAN');
    expect(html).toContain('Choose firmware file');
    expect(html).toContain('Drop a firmware image here');
    expect(html).toContain('Load example');
    expect(html).toContain('Nothing is uploaded');
    expect(html).toContain('No image');
  });

  it('renders the loaded layout, labelled as sample data', async () => {
    const bytes = await buildExampleImage();
    const scan = await scanSignatures(bytes);
    const profile = await entropyProfile(bytes, { blockSize: 4096 });
    const html = renderToString(<FirmwareAnalyzerWorkbench initialDoc={{ image: { name: EXAMPLE_IMAGE_NAME, bytes, sample: true }, scan, profile, selected: 0 }} />);
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Simulated data.');
    expect(html).toContain('File map');
    expect(html).toContain('Confidence');
    expect(html).toContain('SquashFS filesystem');
    expect(html).toContain('Carve selected');
    expect(html).toContain('data-testid="fw-hex"');
  });

  it('keeps partial decompression output on screen', () => {
    const result = { offset: 0, data: ascii('partial output'), outputBytes: 14, complete: false, error: 'unexpected end of file' };
    const html = renderToString(<DecompressView form={{ format: 'gzip', offset: '0' }} result={result} />);
    expect(html).toContain('output may be partial');
    expect(html).toContain('Download output');
    expect(html).toContain('data-testid="fw-output"');
  });
});

describe('example image', () => {
  it('has valid headers, a high-entropy region and fake credentials', async () => {
    const bytes = await buildExampleImage();
    expect(bytes.length).toBe(EXAMPLE_IMAGE_SIZE);
    const { hits } = await scanSignatures(bytes);
    const solid = hits.filter((h) => confidenceOf(h) !== 'low').map((h) => h.id);
    expect(solid).toEqual(['uimage', 'uimage', 'gzip', 'dtb', 'squashfs-le', 'tar', 'tar', 'tar', 'pem', 'ssh-ed25519']);
    for (const h of hits.filter((x) => x.id === 'uimage')) expect(Object.fromEntries(h.fields)['Data CRC']).toBe('valid');
    expect(entropySummary(await entropyProfile(bytes, { blockSize: autoBlockSize(bytes.length) })).highBlocks).toBeGreaterThan(50);
    const { strings } = await extractStrings(bytes);
    expect(strings.some((s) => classifyString(s.text).includes('credential'))).toBe(true);
  });

  it('decompresses the whole kernel although other data follows the stream', async () => {
    const bytes = await buildExampleImage();
    const { hits } = await scanSignatures(bytes);
    const uimage = hits.filter((h) => h.id === 'uimage')[1];
    const start = uimage.offset + 64;
    const exact = await decompressStream(bytes.subarray(start, uimage.offset + uimage.size), 'gzip');
    expect(exact.complete).toBe(true);
    const trailing = await decompressStream(bytes.subarray(start), 'gzip');
    expect(trailing.complete).toBe(false);
    expect(trailing.outputBytes).toBe(exact.outputBytes);
    expect((await scanSignatures(trailing.data)).hits.map((h) => h.id)).toContain('dtb');
  });
});

describe('fixes', () => {
  it('parses offsets strictly', () => {
    expect(parseOffset('0x1F')).toBe(31);
    expect(parseOffset('64')).toBe(64);
    for (const bad of ['12abc', '0x', '0xZZ', '-1', '', '1.5']) expect(parseOffset(bad)).toBeNull();
  });

  it('says when a parsed size runs past the end of the file', () => {
    const hit = { offset: 10, size: 500 };
    expect(carveRangeForHit(hit, [hit], 100)).toEqual({ start: 10, end: 100, basis: 'parsed size, cut at end of file' });
  });

  it('does not end a carve at a heuristic false positive', () => {
    const gz = { offset: 0, size: null };
    const noise = { offset: 40, size: null, heuristic: true };
    const fs = { offset: 80, size: 10 };
    expect(carveRangeForHit(gz, [gz, noise, fs], 100)).toEqual({ start: 0, end: 80, basis: 'next hit' });
  });

  it('lets UTF-16 strings through when ASCII fills the cap', async () => {
    const buf = new Uint8Array(64);
    buf.set([87, 0, 73, 0, 68, 0, 69, 0], 0);
    buf.set(ascii('aaaa\0bbbb\0cccc'), 20);
    const { strings, truncated } = await extractStrings(buf, { minLen: 4, maxResults: 2 });
    expect(truncated).toBe(true);
    expect(strings.map((s) => s.encoding)).toEqual(['utf16le', 'ascii']);
  });

  it('can reach the high class at the automatic block size on a small image', async () => {
    let s = 9;
    const data = Uint8Array.from({ length: 65536 }, () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s >>> 24; });
    const profile = await entropyProfile(data);
    expect(entropySummary(profile).highBlocks).toBe(profile.values.length);
  });
});

describe('search, confidence, strings and map', () => {
  it('parses text and hex patterns, with wildcards', () => {
    expect(parseSearchPattern('AB').pattern).toEqual([65, 66]);
    expect(parseSearchPattern('1f 8B ?? 0x00', 'hex').pattern).toEqual([31, 139, null, 0]);
    for (const bad of ['1', 'zz', '??', '']) expect(parseSearchPattern(bad, 'hex').error).toBeTruthy();
  });

  it('finds every match, including overlaps, up to the limit', () => {
    const b = ascii('aaaa-xaz');
    expect(findAll(b, [97, 97]).offsets).toEqual([0, 1, 2]);
    expect(findAll(b, [null, 97, 122]).offsets).toEqual([5]);
    expect(findAll(b, [97], { limit: 2 })).toEqual({ offsets: [0, 1], truncated: true });
  });

  it('grades confidence', () => {
    expect(confidenceOf({ id: 'zlib', heuristic: true, fields: [] })).toBe('low');
    expect(confidenceOf({ id: 'uimage', fields: [['Data CRC', 'MISMATCH']] })).toBe('low');
    expect(confidenceOf({ id: 'tar', fields: [] })).toBe('high');
    expect(confidenceOf({ id: 'gzip', fields: [] })).toBe('medium');
  });

  it('tags strings by kind', () => {
    expect(classifyString('password=x')).toEqual(['credential']);
    expect(classifyString('root:$1$abc$def:0:0')).toContain('credential');
    expect(classifyString('http://192.0.2.1/a')).toEqual(['url', 'ip']);
    expect(classifyString('/etc/passwd')).toEqual(['credential', 'path']);
    expect(classifyString('PwD%B7')).toEqual([]);
    expect(classifyString('version 1.2.3.4.5')).toEqual([]);
  });

  it('stacks overlapping regions in separate lanes', () => {
    const hits = [{ offset: 0, size: 100, id: 'a', fields: [] }, { offset: 10, size: 20, id: 'b', fields: [] }, { offset: 200, size: 10, id: 'c', fields: [] }];
    expect(overviewSegments(hits, 300).map((s) => s.lane)).toEqual([0, 1, 0]);
  });

  it('draws one entropy bar per column, split by class', () => {
    const paths = entropyPaths(Float32Array.from([1, 7, 7.9]));
    expect((paths.low + paths.medium + paths.high).match(/M/g)).toHaveLength(3);
    expect(paths.high).toContain('M666.67');
  });
});
