/**
 * Sample mode of the Firmware Flasher: a made-up chip and tiny generated images.
 * The images are filler with a real header and partition table layout, so the
 * map and the checks have something to work on. They are not firmware and the
 * tool never flashes them.
 */
import CryptoJS from 'crypto-js';
import { buildPartitionTable } from '../../utils/espPartitions';

export const SAMPLE_CHIP = { chip: 'ESP32-S3', flashSize: 4 * 1024 * 1024 };

/** A structurally valid ESP32-S3 image: one segment, checksum and appended SHA-256. */
export function buildSampleImage(payload, seed) {
  const body = 24 + 8 + payload;
  const length = body + 16 - (body % 16);
  const out = new Uint8Array(length + 32);
  const view = new DataView(out.buffer);
  out.set([0xe9, 1, 2, 0x20]);              // magic, 1 segment, DIO, 4 MB @ 40 MHz
  view.setUint32(4, 0x40370000, true);
  out[8] = 0xee;
  view.setUint16(12, 9, true);              // chip id: ESP32-S3
  out[23] = 1;                              // SHA-256 appended
  view.setUint32(24, 0x3fc80000, true);
  view.setUint32(28, payload, true);
  let checksum = 0xef;
  for (let i = 0; i < payload; i++) {
    const b = (i * 7 + seed + (i >> 8)) & 0xff;
    out[32 + i] = b;
    checksum ^= b;
  }
  out[length - 1] = checksum;
  const words = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(out.subarray(0, length))).words;
  words.forEach((w, i) => view.setUint32(length + i * 4, w >>> 0));
  return out;
}

export function buildSampleTable() {
  return buildPartitionTable([
    { name: 'nvs', type: 1, subtype: 0x02, offset: 0x9000, size: 0x5000 },
    { name: 'otadata', type: 1, subtype: 0x00, offset: 0xe000, size: 0x2000 },
    { name: 'factory', type: 0, subtype: 0x00, offset: 0x10000, size: 0x100000 },
    { name: 'storage', type: 1, subtype: 0x82, offset: 0x110000, size: 0x2f0000 }
  ]);
}

/** Flasher rows. The fourth is unticked and overlaps the app when ticked. */
export function sampleRows() {
  const row = (id, label, offset, name, data, enabled = true) => ({
    id, label, offset, enabled,
    fileInfo: { name, data, size: data.length, type: 'Sample image', startAddress: 0 }
  });
  const storage = Uint8Array.from({ length: 12 * 1024 }, (_, i) => (i % 64 < 48 ? i & 0xff : 0xff));
  return [
    row('sample-boot', 'Bootloader', '0x0000', 'sample-bootloader.bin', buildSampleImage(14 * 1024, 3)),
    row('sample-table', 'Partition Table', '0x8000', 'sample-partitions.bin', buildSampleTable()),
    row('sample-app', 'App Firmware', '0x10000', 'sample-app.bin', buildSampleImage(40 * 1024, 11)),
    row('sample-storage', 'Storage (misplaced)', '0x14000', 'sample-storage.bin', storage, false)
  ];
}
