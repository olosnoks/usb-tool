import { describe, it, expect } from 'vitest';
import CryptoJS from 'crypto-js';
import {
  MB, applyFlashParams, mergeImages, parseOffset, placeFiles, planImages, readImageHeader
} from '../src/utils/flasherPlan';
import { SAMPLE_CHIP, buildSampleImage, sampleRows } from '../src/data/samples/flasherSample';
import { EspBootloaderClient, ESP_CMD } from '../src/utils/espLoader';

const row = (id, offset, size, extra = {}) => ({ id, label: id, offset, enabled: true, fileInfo: { name: `${id}.bin`, size, data: new Uint8Array(size).fill(1) }, ...extra });
const sha = (b) => CryptoJS.SHA256(CryptoJS.lib.WordArray.create(b)).toString();
const toHex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

describe('parseOffset', () => {
  it('reads hex with or without 0x', () => {
    expect(parseOffset('0x10000')).toEqual({ value: 0x10000 });
    expect(parseOffset('8000')).toEqual({ value: 0x8000 });
  });
  it('names the position of a bad character instead of truncating it', () => {
    expect(parseOffset('0x10g0').error).toContain('"g" at position 5');
    expect(parseOffset('').error).toBeTruthy();
    expect(parseOffset('0x').error).toBeTruthy();
  });
});

describe('planImages', () => {
  it('passes a clean layout', () => {
    const plan = planImages([row('boot', '0x0', 100), row('app', '0x10000', 100)], { flashSize: 4 * MB });
    expect(plan.errorCount).toBe(0);
    expect(plan.total).toBe(200);
  });
  it('rejects overlaps, including two images in one sector', () => {
    expect(planImages([row('a', '0x0', 0x2000), row('b', '0x1000', 16)]).overlaps).toHaveLength(1);
    const shared = planImages([row('a', '0x0', 16), row('b', '0x800', 16)]);
    expect(shared.overlaps).toHaveLength(1);
    expect(shared.errorCount).toBeGreaterThan(0);
  });
  it('flags past-the-end and misaligned images; ignores unticked rows', () => {
    expect(planImages([row('a', '0x3FFF000', 0x2000)], { flashSize: 4 * MB }).items[0].errors[0]).toContain('past the 4 MB flash');
    expect(planImages([row('a', '0x1002', 8)]).items[0].errors[0]).toContain('4-byte');
    expect(planImages([row('a', '0x0', 0x2000), row('b', '0x1000', 16, { enabled: false })]).errorCount).toBe(0);
  });
  it('skips layout checks for a raw stream', () => {
    expect(planImages([row('a', '0x0', 16), row('b', '0x0', 16)], { layout: false }).errorCount).toBe(0);
  });
  it('warns when an image is for another chip', () => {
    const plan = planImages(sampleRows(), { chip: 'ESP32-C3' });
    expect(plan.items[0].warnings[0]).toContain('built for ESP32-S3');
  });
});

describe('sample set', () => {
  it('is clean as loaded, decodes its partition table and overlaps once the fourth row is ticked', () => {
    const rows = sampleRows();
    const plan = planImages(rows, SAMPLE_CHIP);
    expect(plan.errorCount).toBe(0);
    expect(plan.table.map((p) => p.name)).toContain('factory');
    expect(readImageHeader(rows[0].fileInfo.data)).toMatchObject({ chip: 'ESP32-S3', mode: 'dio', flashSize: 4 * MB, hashAppended: true });
    rows[3].enabled = true;
    expect(planImages(rows, SAMPLE_CHIP).overlaps).toEqual([expect.objectContaining({ a: 'sample-app', b: 'sample-storage' })]);
  });
  it('rejects an app larger than its partition', () => {
    const rows = sampleRows().slice(0, 3);
    rows[2].fileInfo = { name: 'big.bin', data: new Uint8Array(0x100001), size: 0x100001 };
    expect(planImages(rows).items[2].errors.join()).toContain('does not fit partition "factory"');
  });
});

describe('applyFlashParams', () => {
  const image = buildSampleImage(100, 1);
  it('patches mode, speed and size and re-signs the digest', () => {
    const { data, changed } = applyFlashParams(image, 0, 'ESP32-S3', { mode: 'qio', freq: '80m', size: 8 * MB });
    expect(changed).toBe(true);
    expect([data[2], data[3]]).toEqual([0, 0x3f]);
    expect(toHex(data.subarray(data.length - 32))).toBe(sha(data.subarray(0, data.length - 32)));
    expect(image[2]).toBe(2);
  });
  it('leaves non-bootloader offsets and "keep" alone', () => {
    expect(applyFlashParams(image, 0x10000, 'ESP32-S3', { mode: 'qio' }).changed).toBe(false);
    expect(applyFlashParams(image, 0, 'ESP32', { mode: 'qio' }).changed).toBe(false);
    expect(applyFlashParams(image, 0, 'ESP32-S3', {}).data).toBe(image);
  });
  it('refuses a speed the chip does not have', () => {
    expect(() => applyFlashParams(image, 0, 'ESP32-S3', { freq: '48m' })).toThrow('does not exist');
  });
});

describe('mergeImages and placeFiles', () => {
  it('merges from 0x0 with 0xFF gaps and refuses a broken layout', () => {
    const out = mergeImages(planImages([row('a', '0x0', 4), row('b', '0x1000', 4)]).items);
    expect(out.length).toBe(0x1004);
    expect([out[0], out[4], out[0x1000]]).toEqual([1, 0xff, 1]);
    expect(() => mergeImages(planImages([row('a', '0x0', 4), row('b', '0x0', 4)]).items)).toThrow('Fix the errors');
  });
  it('places files by name', () => {
    const rows = ['Bootloader', 'Partition Table', 'App Firmware'].map((label, i) => ({ id: `${i}`, label, offset: ['0x1000', '0x8000', '0x10000'][i], enabled: true }));
    const file = (name) => ({ name, size: 1, data: new Uint8Array(1), startAddress: 0 });
    const { rows: out } = placeFiles(rows, [file('blink.ino.bin'), file('blink.ino.partitions.bin'), file('blink.ino.bootloader.bin'), file('spiffs.bin')]);
    expect(out.map((r) => r.fileInfo?.name)).toEqual(['blink.ino.bootloader.bin', 'blink.ino.partitions.bin', 'blink.ino.bin', 'spiffs.bin']);
    expect(out[3].offset).toBe('0x20000');
  });
});

describe('ROM client additions', () => {
  const client = (chip) => {
    const c = Object.create(EspBootloaderClient.prototype);
    Object.assign(c, { chip, isEsp8266: chip === 'ESP8266', log: () => {}, cmds: [], _ensurePrepared: async () => {}, hardwareResetToApp: async () => {} });
    c.command = async (op, data) => { c.cmds.push([op, new Uint32Array(data.slice().buffer)]); return { data: new Uint8Array(0), value: 0 }; };
    return c;
  };
  it('erases with a FLASH_BEGIN over the whole size and no data blocks', async () => {
    const c = client('ESP32-S3');
    await c.eraseFlash(4 * MB);
    expect(c.cmds).toHaveLength(1);
    expect(c.cmds[0][0]).toBe(ESP_CMD.FLASH_BEGIN);
    expect([...c.cmds[0][1]]).toEqual([4 * MB, 0, 1024, 0, 0]);
  });
  it('will not erase without a size or on an ESP8266', async () => {
    await expect(client('ESP32').eraseFlash(null)).rejects.toThrow('Nothing was erased');
    await expect(client('ESP8266').eraseFlash(4 * MB)).rejects.toThrow('Nothing was erased');
  });
  it('reports each finished image', async () => {
    const c = client('ESP32');
    c.flashPartition = async () => {};
    const done = [];
    await c.flashMultiplePartitions([{ data: new Uint8Array(4), offset: 0, label: 'a' }, { data: new Uint8Array(4), offset: 0x1000, label: 'b' }], 1024, null, undefined, (i, r) => done.push([i, r.verified]));
    expect(done).toEqual([[0, true], [1, true]]);
  });
});
