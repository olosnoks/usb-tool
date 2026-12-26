import { describe, it, expect, vi } from 'vitest';
import { PtpDevice, PtpError, PTP_EVENT, PTP_OP, objectFormatName, describeResponse, parseObjectInfo } from '../src/utils/ptpDriver';
import { PtpSession, PAGE_SIZE, arrangeFiles, connectError, fileKind, ptpStatus } from '../src/utils/ptpSession';
import { parseExif, exifRows } from '../src/utils/ptpExif';
import { createSimulatedPtp } from './helpers/sim/ptp';

const settle = () => new Promise((r) => setTimeout(r, 30));

async function connected(opts) {
  const cam = createSimulatedPtp(opts);
  const session = new PtpSession();
  await session.connect(new PtpDevice(cam));
  await settle();
  return { cam, session };
}

describe('PTP driver fixes', () => {
  it('names object formats from the PTP table', () => {
    expect(objectFormatName(0x3000)).toBe('Undefined');
    expect(objectFormatName(0x3808)).toBe('JFIF');
    expect(objectFormatName(0x3802)).toBe('TIFF/EP');
    expect(objectFormatName(0x380d)).toBe('TIFF');
  });

  it('says which operation failed and what to do', () => {
    expect(describeResponse(PTP_OP.GetObject, 0x2019)).toMatch(/GetObject failed: Device busy \(response 0x2019\)\. Wait/);
  });

  it('asks for every object with parent 0 and only the root with 0xffffffff', async () => {
    const d = new PtpDevice(createSimulatedPtp());
    const seen = [];
    d.transaction = async (code, params) => { seen.push(params); return { data: new Uint8Array(4) }; };
    await d.getObjectHandles();
    await d.getObjectHandles(0xffffffff, 0, 0xffffffff);
    expect(seen.map((p) => p[2])).toEqual([0, 0xffffffff]);
  });

  it('reports a truncated dataset with the byte position', () => {
    expect(() => parseObjectInfo(new Uint8Array(6))).toThrow(PtpError);
    expect(() => parseObjectInfo(new Uint8Array(6))).toThrow(/at byte 6/);
  });

  it('downloads in pieces with GetPartialObject', async () => {
    const d = new PtpDevice({});
    d.deviceInfo = { operationsSupported: [PTP_OP.GetPartialObject] };
    const file = Uint8Array.from({ length: 10 }, (_, i) => i);
    d.getPartialObject = vi.fn(async (h, off, n) => file.slice(off, off + n));
    const parts = [];
    await d.downloadObject(1, 10, (p) => parts.push(...p), { chunkSize: 4 });
    expect(parts).toEqual([...file]);
    expect(d.getPartialObject).toHaveBeenCalledTimes(3);
    d.getPartialObject = async () => new Uint8Array();
    await expect(d.downloadObject(1, 10, () => {}, { chunkSize: 4 })).rejects.toThrow(/stopped at byte 0/);
  });

  it('skips one zero-length packet between containers', async () => {
    const cam = createSimulatedPtp();
    const read = cam.read.bind(cam);
    let zlp = true;
    cam.read = async () => (zlp ? ((zlp = false), new Uint8Array()) : read());
    await expect(new PtpDevice(cam).openSession()).resolves.toBeUndefined();
  });
});

describe('PTP session', () => {
  it('connects, lists files with thumbnails and listens for events', async () => {
    const { session } = await connected();
    const s = session.getState();
    expect(s.phase).toBe('ready');
    expect(ptpStatus(s)).toEqual({ state: 'ready', label: 'CONNECTED' });
    expect(session.loaded().map((o) => o.info.filename)).toEqual(['IMG_0001.JPG', 'IMG_0002.JPG']);
    expect(s.battery).toBe(87);
    expect(s.listening).toBe(true);
    expect(Object.keys(s.thumbs)).toHaveLength(2);
    await session.disconnect();
    expect(ptpStatus(session.getState()).label).toBe('NO CAMERA');
  });

  it('goes offline when the camera is unplugged, without throwing', async () => {
    const { session } = await connected();
    session.lost();
    const s = session.getState();
    expect(ptpStatus(s)).toEqual({ state: 'offline', label: 'UNPLUGGED' });
    expect(s.handles).toEqual([]);
    expect(s.error).toMatch(/unplugged/);
    await session.capture();
    await session.loadMore();
    expect(session.getState().phase).toBe('lost');
  });

  it('survives an unplug in the middle of a capture', async () => {
    const { session } = await connected();
    const running = session.capture({ pollMs: 5 });
    session.lost();
    await running;
    expect(session.getState().phase).toBe('lost');
    expect(session.getState().error).toMatch(/unplugged/);
  });

  it('reads ObjectInfo one page at a time', async () => {
    const cam = createSimulatedPtp();
    for (let h = 3; h <= 120; h++) cam.state.objects[h] = { info: { ...cam.state.objects[1].info, filename: `F${h}.JPG` }, data: new Uint8Array() };
    const dev = new PtpDevice(cam);
    const spy = vi.spyOn(dev, 'getObjectInfo');
    const session = new PtpSession();
    await session.connect(dev);
    expect(session.getState().handles).toHaveLength(120);
    expect(session.loaded()).toHaveLength(PAGE_SIZE);
    // one probe for the folder filter the simulator ignores, then one page
    expect(spy).toHaveBeenCalledTimes(PAGE_SIZE + 1);
    expect(await session.everything()).toHaveLength(120);
    await session.disconnect();
  });

  it('adds a captured picture once, even when ObjectAdded also arrives', async () => {
    const { session } = await connected();
    const shot = vi.fn();
    session.onNewShot = shot;
    await session.capture({ pollMs: 5 });
    await session.handleEvent({ code: PTP_EVENT.ObjectAdded, name: 'ObjectAdded', params: [3] });
    expect(shot).toHaveBeenCalledTimes(1);
    expect(session.getState().handles).toEqual([1, 2, 3]);
    expect([...session.getState().selected]).toEqual([3]);
    await session.handleEvent({ code: PTP_EVENT.ObjectRemoved, name: 'ObjectRemoved', params: [3] });
    expect(session.getState().handles).toEqual([1, 2]);
    await session.disconnect();
  });

  it('changes a setting and deletes a file', async () => {
    const { session, cam } = await connected();
    await session.setProp(0x500f, '800');
    expect(session.getState().props.find((p) => p.code === 0x500f).value).toBe(800);
    await session.remove([1]);
    expect(cam.state.deleted).toEqual([1]);
    expect(session.getState().handles).toEqual([2]);
    await session.disconnect();
  });

  it('a failed connection reads FAILED and explains a claimed device', async () => {
    const session = new PtpSession();
    await session.connect({ open: async () => { throw new Error('Unable to claim interface.'); }, close: async () => {} });
    expect(ptpStatus(session.getState())).toEqual({ state: 'error', label: 'FAILED' });
    expect(session.getState().error).toMatch(/ptpcamerad/);
    expect(connectError(new Error('boom'))).toBe('boom');
  });
});

describe('PTP file filter and sort', () => {
  const item = (handle, filename, compressedSize, captureDate) => ({ handle, info: { filename, compressedSize, captureDate, objectFormat: 0x3000 } });
  const list = [item(1, 'B.JPG', 5, '20250101T000000'), item(2, 'A.NEF', 9, '20240101T000000'), item(3, 'C.MOV', 1, '20260101T000000')];
  it('classifies and orders', () => {
    expect(list.map((o) => fileKind(o.info))).toEqual(['jpeg', 'raw', 'video']);
    const names = (o) => arrangeFiles(list, o).map((f) => f.info.filename);
    expect(names({})).toEqual(['C.MOV', 'B.JPG', 'A.NEF']);
    expect(names({ sort: 'name' })).toEqual(['A.NEF', 'B.JPG', 'C.MOV']);
    expect(names({ sort: 'size' })).toEqual(['A.NEF', 'B.JPG', 'C.MOV']);
    expect(names({ kind: 'raw' })).toEqual(['A.NEF']);
  });
});

/** A little-endian JPEG with Make in IFD0 and FNumber in the EXIF IFD. */
function exifJpeg() {
  const t = new Uint8Array(80);
  const d = new DataView(t.buffer);
  d.setUint16(0, 0x4949); d.setUint16(2, 42, true); d.setUint32(4, 8, true);
  d.setUint16(8, 2, true);
  const entry = (o, tag, type, count, value) => { d.setUint16(o, tag, true); d.setUint16(o + 2, type, true); d.setUint32(o + 4, count, true); d.setUint32(o + 8, value, true); };
  entry(10, 0x010f, 2, 5, 70); entry(22, 0x8769, 4, 1, 40);
  d.setUint16(40, 1, true); entry(42, 0x829d, 5, 1, 60);
  d.setUint32(60, 28, true); d.setUint32(64, 10, true);
  t.set(new TextEncoder().encode('Acme\0'), 70);
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, t.length + 8, ...new TextEncoder().encode('Exif\0\0'), ...t]);
}

describe('EXIF reader', () => {
  it('reads tags from IFD0 and the EXIF IFD', () => {
    const { fields, warning } = parseExif(exifJpeg());
    expect(warning).toBeUndefined();
    expect(fields).toMatchObject({ make: 'Acme', fNumber: 2.8 });
    expect(exifRows(fields)).toEqual([['Camera', 'Acme'], ['Aperture', 'f/2.8']]);
  });

  it('answers malformed input with a position, never an exception', () => {
    expect(parseExif(Uint8Array.of(1, 2, 3, 4)).warning).toMatch(/byte 0/);
    expect(parseExif(exifJpeg().slice(0, 40)).warning).toMatch(/at byte \d+/);
  });
});
