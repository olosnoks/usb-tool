import { describe, it, expect } from 'vitest';
import {
  loadFirmware,
  parseHexSegments,
  resolveElements,
  planDownload,
  cortexVectors,
  crc32,
  parseAddress
} from '../src/utils/dfuImage';
import { parseDfuSuffix, parseDfuSeImage } from '../src/utils/dfuDriver';
import { SAMPLE_DEVICE, SAMPLE_FILE_NAME, buildSampleDfu, buildSampleImage } from '../src/data/samples/dfuSample';

const record = (address, type, data) => {
  const b = [data.length, address >> 8, address & 0xff, type, ...data];
  b.push(-b.reduce((a, x) => a + x, 0) & 0xff);
  return ':' + b.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
};
const HEX = [record(0, 4, [0x08, 0x00]), record(0, 0, [1, 2, 3, 4]), record(4, 0, [5, 6]),
  record(0, 4, [0x08, 0x02]), record(0, 0, [9]), record(0, 1, [])];

describe('the sample device and image', () => {
  it('is a valid DfuSe .dfu that fits sectors 0..2 of its own map', () => {
    const file = buildSampleDfu();
    const suffix = parseDfuSuffix(file);
    expect(suffix).toMatchObject({ present: true, valid: true, idVendor: 0, idProduct: 0, bcdDFU: 0x011a });
    const fw = loadFirmware(SAMPLE_FILE_NAME, file);
    expect(fw.kind).toBe('dfuse');
    expect(fw.segments[0]).toMatchObject({ address: 0x08000000, alternate: 0, targetName: 'Sample app' });
    expect(crc32(fw.segments[0].data)).toBe(crc32(buildSampleImage()));
    const { alternates } = SAMPLE_DEVICE.info;
    const plan = planDownload(resolveElements(fw, { alternates, selected: alternates[0] }));
    expect(plan.map((p) => p.sector.start)).toEqual([0x08000000, 0x08004000, 0x08008000]);
    expect(cortexVectors(fw.segments[0].data, 0x08000000)).toEqual({ sp: 0x20020000, reset: 0x08000201 });
  });
});

describe('parseHexSegments', () => {
  it('joins touching records and keeps gaps as separate segments', () => {
    const segments = parseHexSegments(HEX.join('\r\n'));
    expect(segments.map((s) => [s.address, Array.from(s.data)])).toEqual([
      [0x08000000, [1, 2, 3, 4, 5, 6]],
      [0x08020000, [9]]
    ]);
  });

  it('names the line of a bad record and rejects truncated files', () => {
    const bad = [...HEX];
    bad[2] = bad[2].slice(0, -2) + '00';
    expect(() => parseHexSegments(bad.join('\n'))).toThrow(/line 3: checksum/);
    expect(() => parseHexSegments(':0400000001')).toThrow(/line 1/);
    expect(() => parseHexSegments('garbage')).toThrow(/line 1: does not start/);
    expect(() => parseHexSegments(HEX.slice(0, -1).join('\n'))).toThrow(/end-of-file/);
  });
});

describe('loadFirmware', () => {
  it('reads ELF loadable segments at their physical address', () => {
    const elf = new Uint8Array(52 + 32 + 4);
    const dv = new DataView(elf.buffer);
    elf.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1]);
    dv.setUint32(0x1c, 52, true); // e_phoff
    dv.setUint16(0x2a, 32, true);
    dv.setUint16(0x2c, 1, true);
    dv.setUint32(52, 1, true); // PT_LOAD
    dv.setUint32(56, 84, true); // offset
    dv.setUint32(60, 0x20000000, true); // vaddr
    dv.setUint32(64, 0x08000400, true); // paddr
    dv.setUint32(68, 4, true); // filesz
    elf.set([0xde, 0xad, 0xbe, 0xef], 84);
    const fw = loadFirmware('app.elf', elf);
    expect(fw.kind).toBe('elf');
    expect(fw.segments[0].address).toBe(0x08000400);
    expect(Array.from(fw.segments[0].data)).toEqual([0xde, 0xad, 0xbe, 0xef]);
    expect(() => loadFirmware('short.elf', elf.slice(0, 60))).toThrow(/ELF/);
  });

  it('reports the offset of a truncated DfuSe file instead of cutting data', () => {
    const cut = parseDfuSuffix(buildSampleDfu()).payload.slice(0, 600);
    expect(() => parseDfuSeImage(cut)).toThrow(/element 1 data at offset 0x125/);
    expect(() => parseDfuSeImage(cut.slice(0, 40))).toThrow(/target 1 header/);
    expect(() => loadFirmware('empty.bin', new Uint8Array())).toThrow(/empty/);
  });

  it('places a raw image at the typed, else the region, address', () => {
    const fw = loadFirmware('a.bin', new Uint8Array(8));
    const selected = SAMPLE_DEVICE.info.alternates[2];
    expect(resolveElements(fw, { selected })[0].address).toBe(0x1fff7800);
    expect(resolveElements(fw, { selected, override: '0x08004000' })[0].address).toBe(0x08004000);
    expect(() => resolveElements(fw, { override: 'nope' })).toThrow(/not a hex address/);
    expect(parseAddress('08000000')).toBe(0x08000000);
  });

  it('refuses a target alt the device lacks, and unerasable memory', () => {
    const { alternates } = SAMPLE_DEVICE.info;
    const fw = loadFirmware('x.dfu', buildSampleDfu());
    expect(() => resolveElements({ ...fw, segments: [{ ...fw.segments[0], alternate: 7 }] }, { alternates })).toThrow(/alt setting 7/);
    const bin = loadFirmware('a.bin', new Uint8Array(8));
    expect(() => planDownload(resolveElements(bin, { alternates, selected: alternates[2] }))).toThrow(/not erasable/);
  });
});
