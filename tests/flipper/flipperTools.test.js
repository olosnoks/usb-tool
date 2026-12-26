import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { decodeFlipperFile, parseFlipperText, rawTimings } from '../../src/utils/flipperFormats';
import { integerScale, screenPixels } from '../../src/utils/flipperScreen';
import { nameProblem, walkFolder, zipFiles } from '../../src/utils/flipperFiles';
import { SAMPLE_SCREEN, sampleList, sampleRead } from '../../src/data/samples/flipperSample';

const text = (path) => new TextDecoder().decode(sampleRead(path));

describe('Flipper file decoders', () => {
  it('decodes a RAW Sub-GHz file', () => {
    const d = decodeFlipperFile('a.sub', text('/ext/subghz/sample_doorbell.sub'));
    expect(d.kind).toBe('Sub-GHz capture');
    expect(d.fields.find((f) => f.key === 'Frequency').note).toBe('433.920 MHz');
    expect(d.raw).toMatchObject({ count: 64, minUs: 400, maxUs: 2400 });
    expect(d.errors).toEqual([]);
  });

  it('lists infrared signals and NFC pages', () => {
    const ir = decodeFlipperFile('r.ir', text('/ext/infrared/sample_remote.ir'));
    expect(ir.signals.map((s) => s.name)).toEqual(['Power', 'Vol_up', 'Vol_dn']);
    expect(ir.signals[2]).toMatchObject({ protocol: 'raw', command: '8 timings' });
    const nfc = decodeFlipperFile('c.nfc', text('/ext/nfc/sample_card.nfc'));
    expect(nfc.memory).toHaveLength(5);
    expect(nfc.fields.find((f) => f.key === 'Device type').value).toBe('NTAG213');
  });

  it('reports malformed lines by number instead of throwing', () => {
    expect(parseFlipperText('Filetype: x\ngarbage\n').errors).toEqual([{ line: 2, message: 'no "Key: value" separator' }]);
    expect(rawTimings([{ line: 7, key: 'RAW_Data', value: '100 nope -100' }]).errors[0]).toMatchObject({ line: 7 });
    expect(decodeFlipperFile('notes.txt', 'just some words')).toBeNull();
  });
});

describe('Flipper screen', () => {
  it('maps page/column bytes to pixels, rotates and scales', () => {
    const buf = new Uint8Array(1024);
    buf[0] = 0b10; // x 0, y 1
    const red = (px, w, x, y) => px[(y * w + x) * 4];
    const normal = screenPixels(buf);
    expect(red(normal, 128, 0, 1)).toBe(18);
    expect(red(normal, 128, 0, 0)).toBe(254);
    expect(red(screenPixels(buf, 1), 128, 127, 62)).toBe(18);
    expect(red(screenPixels(buf, 0, 4), 512, 3, 7)).toBe(18);
    expect(SAMPLE_SCREEN).toHaveLength(1024);
    expect(integerScale(400)).toBe(3);
    expect(integerScale(50)).toBe(1);
    expect(integerScale(4000)).toBe(6);
  });
});

describe('Flipper file helpers', () => {
  it('refuses names the card cannot hold', () => {
    expect(nameProblem('ok.sub', ['other'])).toBeNull();
    expect(nameProblem('a/b')).toMatch(/Character 2/);
    expect(nameProblem('..')).toBeTruthy();
    expect(nameProblem('A.txt', ['a.txt'])).toMatch(/already exists/);
  });

  it('backs up a folder tree byte for byte and reports short reads', async () => {
    const files = await walkFolder(async (p) => sampleList(p), '/ext');
    expect(files.map((f) => f.path)).toContain('/ext/apps/Tools/sample_app.fap');
    const good = await zipFiles(async (p) => sampleRead(p), '/ext', files);
    const zip = await JSZip.loadAsync(good.bytes);
    const fap = await zip.file('apps/Tools/sample_app.fap').async('uint8array');
    expect(Array.from(fap)).toEqual(Array.from(sampleRead('/ext/apps/Tools/sample_app.fap')));
    expect(good.failed).toEqual([]);

    const short = await zipFiles(async (p) => sampleRead(p).subarray(0, 1), '/ext', files);
    expect(short.count).toBe(0);
    expect(short.failed[0].message).toMatch(/got 1 of/);
  });
});
