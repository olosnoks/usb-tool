import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { Decoded, decodeContents } from '../src/components/espDump/views';
import { decodeEfuses, efuseRegisters, readEfuseWords, securityState } from '../src/utils/espEfuse';
import { parseNvs, buildNvsPage } from '../src/utils/espDumpNvs';
import { parseEspImage } from '../src/utils/espImage';
import { SAMPLE_CHIP, SAMPLE_TABLE, sampleFlash, SAMPLE_VIEW_LIMIT } from '../src/data/samples/esp-dumpSample';

const byName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r]));

describe('eFuse decode', () => {
  it('reads only the mapped registers, never a key block', async () => {
    const read = [];
    await readEfuseWords('ESP32-S3', async (a) => { read.push(a - 0x60007000); return 0; });
    expect(Math.min(...read)).toBe(0x2c);
    expect(Math.max(...read)).toBe(0x98); // key blocks start at 0x9C
    const esp32 = efuseRegisters('ESP32').map(([, a]) => a - 0x3ff5a000);
    expect(esp32.filter((a) => a >= 0x38 && a < 0x78)).toEqual([]);
    expect(await readEfuseWords('ESP32-C6', async () => 0)).toBeNull();
    expect(decodeEfuses('ESP32-C6', {})).toEqual([]);
  });

  it('decodes the sample ESP32-S3 words', () => {
    const rows = byName(decodeEfuses('ESP32-S3', SAMPLE_CHIP.efuse));
    expect(rows.SECURE_BOOT_EN.value).toBe('1');
    expect(rows.KEY_PURPOSE_0.meaning).toBe('SECURE_BOOT_DIGEST0');
    const s = securityState('ESP32-S3', SAMPLE_CHIP.efuse, null);
    expect([s.secureBoot.state, s.flashEncryption.state, s.jtagLock.state, s.downloadLock.state]).toEqual(['on', 'off', 'off', 'off']);
  });

  it('turns flash encryption on for an odd crypt count only', () => {
    const words = Object.fromEntries(efuseRegisters('ESP32').map(([n]) => [n, 0]));
    words.W0 = 0b001 << 20;
    expect(securityState('ESP32', words).flashEncryption.state).toBe('on');
    words.W0 = 0b011 << 20;
    expect(securityState('ESP32', words).flashEncryption.state).toBe('off');
    words.W6 = (1 << 5) | (1 << 6);
    const s = securityState('ESP32', words);
    expect(s.secureBoot.detail).toBe('Secure boot V2');
    expect(s.jtagLock.state).toBe('on');
  });

  it('uses ROM security info when there is no map, and says unknown otherwise', () => {
    const info = { flashCryptCnt: 1, parsedFlags: { SECURE_BOOT_EN: true } };
    expect(securityState('ESP32-C6', null, info).secureBoot.state).toBe('on');
    expect(securityState('ESP32-C6', null, info).flashEncryption.state).toBe('on');
    expect(securityState('ESP32-C6', null, null).secureBoot.state).toBe('unknown');
  });
});

describe('NVS parser', () => {
  it('lists namespaces, integers, strings and blobs from the sample partition', () => {
    const { entries, pages, warnings } = parseNvs(sampleFlash(0x9000, 0x5000));
    expect(pages).toBe(1);
    expect(warnings).toEqual([]);
    const e = byName(entries.map((x) => ({ ...x, name: x.key })));
    expect(e.ssid).toMatchObject({ namespace: 'sample.wifi', type: 'string', value: 'SampleNetwork' });
    expect(e.temp_offset).toMatchObject({ namespace: 'sample.app', type: 'i32', value: '-3' });
    expect(e.calibration).toMatchObject({ type: 'blob', size: 24 });
    expect(e.calibration.value.startsWith('00 07 0e')).toBe(true);
  });

  it('skips erased entries and returns nothing for erased or random bytes', () => {
    const page = buildNvsPage([{ ns: 1, type: 0x01, key: 'gone', data: [1] }]);
    page[32] &= ~0b11; // state 00 = erased
    expect(parseNvs(page).entries).toEqual([]);
    expect(parseNvs(new Uint8Array(4096).fill(0xff))).toMatchObject({ pages: 0, entries: [] });
    expect(parseNvs(new Uint8Array(100).fill(7)).entries).toEqual([]);
  });
});

describe('image info', () => {
  it('reads the header and app descriptor', () => {
    const image = parseEspImage(sampleFlash(0x10000, 0x330000));
    expect(image).toMatchObject({ chip: 'ESP32-S3', flashSize: '8 MB', flashMode: 'DIO', hashAppended: true });
    expect(image.app).toMatchObject({ project: 'sample-firmware', version: '1.0.0-sample' });
    expect(image.segments).toHaveLength(2);
  });

  it('returns null for non-images and survives truncation', () => {
    expect(parseEspImage(new Uint8Array(64))).toBeNull();
    expect(parseEspImage(undefined)).toBeNull();
    expect(parseEspImage(sampleFlash(0x10000, 40)).app).toBeNull();
  });
});

describe('sample chip', () => {
  it('is generic and capped', () => {
    expect(SAMPLE_CHIP.mac.startsWith('02:00:00')).toBe(true);
    expect(SAMPLE_TABLE.partitions.map((p) => p.name)).toContain('nvs');
    expect(sampleFlash(0, 8 * 1048576)).toHaveLength(SAMPLE_VIEW_LIMIT);
  });
});

describe('decoded view', () => {
  const render = (bytes) => renderToString(React.createElement(Decoded, { bytes }));

  it('recognises each kind of content', () => {
    expect(decodeContents(sampleFlash(0x9000, 0x5000)).kind).toBe('nvs');
    expect(decodeContents(sampleFlash(0x8000, 0x1000)).kind).toBe('table');
    expect(decodeContents(new Uint8Array(4096).fill(0xff)).kind).toBe('unknown');
    expect(render(sampleFlash(0x10000, 0x1000))).toContain('sample-firmware');
  });

  it('keeps NVS values hidden until asked', () => {
    const html = render(sampleFlash(0x9000, 0x5000));
    expect(html).toContain('password');
    expect(html).not.toContain('sample-only-password');
  });
});
