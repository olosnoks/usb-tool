import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import EspPartitionEditorWorkbench from '../src/components/tools/EspPartitionEditorWorkbench.jsx';
import { buildSampleDump, SAMPLE_PARTITIONS, SAMPLE_SIZE } from '../src/data/samples/esp-partition-editorSample.js';
import {
  openImage, checkTable, toEditRow, overlapRanges, freeRanges, rowForGap, autoFlashSize,
  nvsJsonDoc, nvsCsvText, entryHexRows
} from '../src/utils/espNvs/editor.js';
import { parseCsv, buildTableBinary, validateRows } from '../src/utils/espNvs/partitionTable.js';
import { parseNvsPartition, credentialHint } from '../src/utils/espNvs.js';
import { parsePartitionTable } from '../src/utils/espPartitions.js';

const SECRETS = ['example-only-pass', 'not-a-real-secret', 'Example-Lab'];
const sampleNvs = () => parseNvsPartition(buildSampleDump().subarray(0x9000, 0xe000));
const render = (props) => renderToString(<EspPartitionEditorWorkbench {...props} />);
const part = (name, offset, size, extra = {}) => ({ name, type: 1, subtype: 6, offset, size, encrypted: false, readonly: false, ...extra });

describe('EspPartitionEditorWorkbench', () => {
  it('renders the idle state with no image loaded', () => {
    const html = render();
    expect(html).toContain('data-product-shell');
    expect(html).toContain('PART-EDIT');
    expect(html).toContain('NVS storage');
    expect(html).toContain('No partition table loaded');
    expect(html).toContain('Nothing is shown until a file or CSV is provided.');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example dump as sample data', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Flash map');
    expect(html).toContain('coredump');
  });

  it('masks every credential by default', () => {
    const html = render({ initialSample: true, initialTab: 'nvs' });
    expect(html).toContain('broker.example.com');
    expect(html).toContain('sta.pswd');
    for (const s of SECRETS) expect(html).not.toContain(s);
  });

  it('shows overlaps on the flash map and in the problem list', () => {
    const html = render({ initialCsv: 'a,data,nvs,0x9000,0x6000,\nb,data,phy,0xe000,0x2000,' });
    expect(html).toContain('data-overlap');
    expect(html).toContain('Overlaps &quot;a&quot;');
  });
});

describe('example dump', () => {
  it('opens as a valid 4 MiB dump with an OTA table and clean NVS', () => {
    const o = openImage(buildSampleDump(), 'x.bin');
    expect(o.file.kind).toBe('dump');
    expect(o.rows).toHaveLength(SAMPLE_PARTITIONS.length);
    expect(checkTable(o.rows, SAMPLE_SIZE).issues).toEqual([]);
    const nvs = sampleNvs();
    expect(nvs.warnings).toEqual([]);
    expect(nvs.counts.crcBad).toBe(0);
    expect(nvs.counts.erased).toBe(1);
    expect(nvs.values.find((v) => v.key === 'boot_count').value).toBe('42');
    expect(nvs.values.every((v) => v.valid)).toBe(true);
  });
});

describe('secrets', () => {
  it('recognises common credential key names', () => {
    for (const k of ['mqtt_pwd', 'device_key', 'key', 'user.pin', 'peer_sec_1', 'sta.pmk', 'privkey']) {
      expect(credentialHint('app', k), k).toBeTruthy();
    }
    for (const k of ['boot_count', 'keyboard', 'mapping', 'timezone']) expect(credentialHint('app', k), k).toBeNull();
  });
  it('never writes them to JSON or CSV exports, in text or hex', () => {
    const nvs = sampleNvs();
    const out = JSON.stringify(nvsJsonDoc(nvs, { source: 'x' })) + nvsCsvText(nvs);
    const passHex = Buffer.from('example-only-pass').toString('hex');
    for (const s of [...SECRETS, passHex]) expect(out).not.toContain(s);
    expect(out).toContain('[redacted]');
    expect(out).toContain('broker.example.com');
  });
  it('blanks the value bytes of a hidden entry', () => {
    const dump = buildSampleDump();
    const view = dump.subarray(0x9000, 0xe000);
    const v = sampleNvs().values.find((x) => x.key === 'password');
    const hidden = entryHexRows(view, v, true).slice(2).map((r) => r.hex).join(' ');
    expect(hidden).toMatch(/^[* ]+$/);
    expect(entryHexRows(view, v, false)[2].hex).toContain('6e 6f 74'); // "not"
  });
});

describe('fixed bugs', () => {
  it('refuses a damaged image outright instead of keeping a half-loaded state', () => {
    const dump = buildSampleDump();
    dump[0x8020] = 0x12; // second entry magic destroyed
    expect(() => openImage(dump, 'bad.bin')).toThrow(/bad entry magic/);
    expect(() => openImage(new Uint8Array(100), 'junk.bin')).toThrow(/not a full dump/);
  });
  it('flags every partition swallowed by a larger one', () => {
    const issues = validateRows([part('big', 0x10000, 0x40000), part('s1', 0x20000, 0x1000), part('s2', 0x30000, 0x1000)]);
    expect(issues.filter((i) => /Overlaps "big"/.test(i.message)).map((i) => i.row)).toEqual([1, 2]);
  });
  it('keeps all 16 characters of a partition name, with a matching MD5', () => {
    const name = 'sixteen_chars_ok';
    const parsed = parsePartitionTable(buildTableBinary([part(name, 0x9000, 0x1000)]));
    expect(parsed.partitions[0].name).toBe(name);
    expect(parsed.md5.valid).toBe(true);
  });
  it('rejects names that would break the CSV', () => {
    for (const bad of ['a,b', '#x']) expect(validateRows([part(bad, 0x9000, 0x1000)])[0].message).toMatch(/comma/);
  });
  it('takes a flash size only from a whole-chip dump', () => {
    expect(autoFlashSize({ kind: 'dump', size: 0x400000 })).toBe(0x400000);
    expect(autoFlashSize({ kind: 'dump', size: 0x10000 })).toBeUndefined();
  });
});

describe('free space', () => {
  const rows = [part('a', 0x9000, 0x1000), part('b', 0x10000, 0x10000)];
  it('lists the gaps and overlaps', () => {
    expect(freeRanges(rows, 0x40000)).toEqual([{ start: 0xa000, end: 0x10000 }, { start: 0x20000, end: 0x40000 }]);
    expect(overlapRanges([...rows, part('c', 0x18000, 0x10000)])).toEqual([{ start: 0x18000, end: 0x20000 }]);
    expect(overlapRanges([part('low', 0x8000, 0x1000)])).toEqual([{ start: 0x8000, end: 0x9000 }]);
  });
  it('fills a gap exactly with a new valid partition', () => {
    const base = parseCsv('a,data,nvs,0x9000,0x6000,').rows.map(toEditRow);
    const added = rowForGap({ start: 0xf000, end: 0x40000 }, base);
    expect(added).toMatchObject({ name: 'data_1', offText: '0xf000', sizeText: '196K' });
    expect(checkTable([...base, added], 0x400000).issues).toEqual([]);
  });
});
