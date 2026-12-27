// Sample chip for the CH341A programmer: invented, static data so the hex editor,
// compare and status-register views can be explored without hardware.
import { decodeStatus } from '../../utils/ch341aDriver';

export const SAMPLE_CHIP = {
  manufacturer: 'Sample vendor', model: 'SAMPLE25Q05', sizeBytes: 64 * 1024,
  pageSize: 256, sectorSize: 4096, voltage: 3.3, jedecId: 0x5a4010
};

export const sampleStatus = () => ({ sr1: 0x1c, sr2: 0x02, sr3: 0x00, ...decodeStatus(0x1c, 0x02, 0x00) });

const put = (buf, at, text) => buf.set(new TextEncoder().encode(text), at);

/** A 64 KB image: header, filler "code", a config block and blank space. */
export function buildSampleImage() {
  const b = new Uint8Array(SAMPLE_CHIP.sizeBytes).fill(0xff);
  put(b, 0, 'SAMPLE FIRMWARE IMAGE - not from a real chip\0');
  for (let i = 0x40; i < 0x5200; i++) b[i] = (i * 37 + (i >> 7)) & 0xff;
  b.set([0x55, 0xaa, 0x55, 0xaa], 0x200);
  put(b, 0x8000, 'hostname=sample-device\0baud=115200\0boot_delay=3\0serial=SAMPLE-0000\0');
  for (let i = 0xc000; i < 0xc800; i++) b[i] = i & 0xff;
  return b;
}

/** An "earlier backup" of the same chip, so compare has something to show. */
export function buildSampleBackup() {
  const b = buildSampleImage();
  put(b, 0x8000 + 'hostname=sample-device\0baud='.length, '9600\0\0');
  b.fill(0x00, 0x3000, 0x3040);
  b.fill(0xff, 0xc400, 0xc800);
  return b;
}
