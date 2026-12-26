import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import MassStorageWorkbench from '../src/components/tools/MassStorageWorkbench';
import { EvidenceTree, FileTable, HexView } from '../src/components/tools/massStorage/views';
import {
  compareHash, lampFor, listingToCsv, parseSearchPattern, pictureType, searchBytes, walkVolume, watchUnplug
} from '../src/utils/massStorageSession';
import { buildExampleDisk, buildSamplePng } from '../src/data/samples/mass-storageSample';
import { detectFilesystem, memoryReader, openVolume, readPartitionTable } from '../src/utils/diskImage';
import { carve } from '../src/utils/carve';

const disk = buildExampleDisk();
const read = memoryReader(disk);
const openFirst = async (bytes) => {
  const r = memoryReader(bytes);
  const pt = await readPartitionTable(r);
  return openVolume((o, n) => r(pt.partitions[0].startLba * 512 + o, n));
};

describe('MassStorageWorkbench first open', () => {
  it('shows the empty state, an offline lamp and the ways to load evidence', () => {
    const html = renderToString(<MassStorageWorkbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No evidence loaded');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('IMAGER-MS');
    expect(html).toContain('Load example image');
    expect(html).toContain('data-testid="image-file-input"');
    expect(html).not.toContain('Simulated data');
  });
});

describe('status lamp', () => {
  it('reads SAMPLE for the example image, idle or busy', () => {
    expect(lampFor({ kind: 'file', sample: true })).toEqual({ state: 'idle', label: 'SAMPLE' });
    expect(lampFor({ kind: 'file', sample: true, job: 'carving' })).toEqual({ state: 'busy', label: 'SAMPLE' });
  });
  it('follows the real state otherwise', () => {
    expect(lampFor({}).state).toBe('offline');
    expect(lampFor({ kind: 'file' }).label).toBe('IMAGE LOADED');
    expect(lampFor({ kind: 'device' }).label).toBe('DRIVE CONNECTED');
    expect(lampFor({ kind: 'device', job: 'imaging' })).toEqual({ state: 'busy', label: 'IMAGING' });
    expect(lampFor({ error: 'x' }).state).toBe('error');
    expect(lampFor({ unplugged: true, error: 'x' })).toEqual({ state: 'offline', label: 'DRIVE REMOVED' });
  });
});

describe('unplug watcher', () => {
  it('fires only for the connected drive and stops when asked', () => {
    const listeners = new Set();
    const usb = { addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
    const emit = (device) => listeners.forEach((f) => f({ device }));
    const mine = {};
    const gone = vi.fn();
    const stop = watchUnplug(usb, mine, gone);
    emit({});
    expect(gone).not.toHaveBeenCalled();
    emit(mine);
    expect(gone).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
    expect(() => watchUnplug(undefined, undefined, gone)()).not.toThrow();
  });
});

describe('example evidence disk', () => {
  it('has a browsable FAT partition with deleted files and an NTFS partition', async () => {
    const pt = await readPartitionTable(read);
    expect(pt.scheme).toBe('mbr');
    expect(pt.partitions).toHaveLength(2);
    expect((await detectFilesystem((o, n) => read(pt.partitions[1].startLba * 512 + o, n))).type).toBe('NTFS');
    const vol = await openFirst(disk);
    const rows = await walkVolume(vol);
    expect(rows.filter((r) => r.entry.deleted).map((r) => r.path).sort()).toEqual(['/Documents/old-invoice.pdf', '/Photos/deleted-chart.png', '/passwords-old.txt']);
    const chart = rows.find((r) => r.path.endsWith('deleted-chart.png'));
    expect(await vol.readFile(chart.entry)).toEqual(buildSamplePng(128, 80, 2));
  });

  it('gives the carver deleted files to find in unallocated space', async () => {
    const vol = await openFirst(disk);
    const base = 2048 * 512;
    const res = await carve((o, n) => read(base + o, n), 1200 * 512, { ranges: await vol.freeRanges() });
    expect(res.files.map((f) => f.ext).sort()).toEqual(['pdf', 'png']);
  });

  it('matches the screenshot fixture format: the fixture image opens and lists a deleted file', async () => {
    const vol = await openFirst(new Uint8Array(readFileSync('tests/fixtures/mass-storage/evidence.img')));
    expect((await walkVolume(vol)).filter((r) => r.entry.deleted)).toHaveLength(1);
  });
});

describe('search', () => {
  it('parses text and hex, and reports the position of a bad hex character', () => {
    expect(Array.from(parseSearchPattern('AB'))).toEqual([65, 66]);
    expect(Array.from(parseSearchPattern('50 4b 03 04', 'hex'))).toEqual([0x50, 0x4b, 3, 4]);
    expect(() => parseSearchPattern('50 zz', 'hex')).toThrow('"z" at position 4');
    expect(() => parseSearchPattern('504', 'hex')).toThrow(/no pair/);
    expect(() => parseSearchPattern('', 'text')).toThrow(/search for/);
  });
  it('finds matches across chunk boundaries, resumes, and can be cancelled', async () => {
    const bytes = new Uint8Array(100);
    bytes.set([1, 2, 3], 14); bytes.set([1, 2, 3], 60);
    const r = memoryReader(bytes);
    const pat = Uint8Array.of(1, 2, 3);
    expect(await searchBytes(r, 100, pat, 0, { chunkBytes: 16 })).toBe(14);
    expect(await searchBytes(r, 100, pat, 15, { chunkBytes: 16 })).toBe(60);
    expect(await searchBytes(r, 100, pat, 61, { chunkBytes: 16 })).toBe(-1);
    expect(await searchBytes(r, 100, pat, 0, { shouldCancel: () => true })).toBeNull();
  });
});

describe('expected-hash comparison', () => {
  const hashes = { md5: 'a'.repeat(32), sha1: 'b'.repeat(40), sha256: 'c'.repeat(64) };
  it('matches by length, ignoring case and spaces', () => {
    expect(compareHash('', hashes)).toBeNull();
    expect(compareHash(` ${'A'.repeat(32)} `, hashes)).toEqual({ ok: true, text: 'MD5 MATCH' });
    expect(compareHash('d'.repeat(64), hashes)).toEqual({ ok: false, text: 'SHA-256 MISMATCH' });
    expect(compareHash('b'.repeat(40), null).ok).toBe(false);
  });
  it('explains malformed input', () => {
    expect(compareHash('abcx', hashes).text).toContain('character 4');
    expect(compareHash('abcd', hashes).text).toContain('4 characters');
  });
});

describe('listing export and views', () => {
  it('quotes CSV cells and defuses spreadsheet formulas from the evidence', () => {
    const csv = listingToCsv([{ path: '=cmd "x"', entry: { isDir: false, deleted: true, size: 5, cluster: 9, modified: null, hidden: true } }]);
    expect(csv.split('\r\n')[1]).toBe('"\'=cmd ""x""","file","5","","yes","H","9"');
  });
  it('recognises pictures by content', () => {
    expect(pictureType(buildSamplePng())).toBe('image/png');
    expect(pictureType(Uint8Array.of(1, 2, 3, 4))).toBeNull();
  });
  it('marks deleted entries in the file list and offers RECOVER', async () => {
    const vol = await openFirst(disk);
    const html = renderToString(<FileTable entries={await vol.list()} onOpen={() => {}} onSave={() => {}} />);
    expect(html).toContain('passwords-old.txt');
    expect(html).toContain('deleted');
    expect(html).toContain('RECOVER');
  });
  it('builds the evidence tree from the partition table and listings', async () => {
    const pt = await readPartitionTable(read);
    pt.partitions[0].fs = { type: 'FAT12', label: 'EVIDENCE' };
    pt.partitions[1].fs = { type: 'NTFS' };
    const root = await (await openFirst(disk)).list();
    const html = renderToString(<EvidenceTree source={{ label: 'x.img' }} table={pt} listings={{ '0:': root }} collapsed={{}} selected={{ part: null, path: [] }} onToggle={() => {}} onSelect={() => {}} />);
    for (const text of ['x.img', 'Photos', 'Documents', 'Unallocated space', 'NTFS']) expect(html).toContain(text);
  });
  it('dumps hex with absolute offsets', () => {
    expect(renderToString(<HexView data={Uint8Array.of(0x55, 0xaa)} base={512} />)).toContain('00000200');
  });
});
