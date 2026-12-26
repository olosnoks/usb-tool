/**
 * The example evidence disk of the Mass Storage Inspector. Everything on it is
 * made up here, with the repo's own FAT builder; none of it comes from a device.
 * An MBR disk with a FAT12/16 partition (files, folders, deleted files worth
 * recovering and carving) and a small partition that only carries an NTFS boot
 * signature, to show a filesystem that is recognised but not browsable.
 */
import { buildFatVolume, buildMbrDisk } from '../../utils/diskImage';

export const SAMPLE_IMAGE_NAME = 'example-evidence.img';

const text = (s) => new TextEncoder().encode(s);
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const u32be = (v) => Uint8Array.of(v >>> 24, v >>> 16, v >>> 8, v);

const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
};

/** A real, viewable PNG (stored deflate blocks): colour bars on a dark ground. */
export function buildSamplePng(width = 96, height = 64, shift = 0) {
  const raw = new Uint8Array(height * (1 + width * 3));
  const bars = [[45, 212, 191], [251, 191, 36], [244, 114, 182], [129, 140, 248]];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bar = bars[(Math.floor((x * 4) / width) + shift) % 4];
      const lit = y > height - 8 - (((x * 4) % width) / width + 0.25) * (height / 2);
      raw.set(lit ? bar : [15, 23, 42], y * (1 + width * 3) + 1 + x * 3);
    }
  }
  let a = 1; let b = 0;
  for (const x of raw) { a = (a + x) % 65521; b = (b + a) % 65521; }
  const len = raw.length;
  const zlib = concat(Uint8Array.of(0x78, 0x01, 0x01, len & 255, len >> 8, ~len & 255, (~len >> 8) & 255), raw, u32be(((b << 16) | a) >>> 0));
  const chunk = (type, data) => {
    const body = concat(text(type), data);
    return concat(u32be(data.length), body, u32be(crc32(body)));
  };
  return concat(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', concat(u32be(width), u32be(height), Uint8Array.of(8, 2, 0, 0, 0))),
    chunk('IDAT', zlib), chunk('IEND', new Uint8Array(0)));
}

const PDF = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n';

export function buildExampleDisk() {
  const files = [
    { path: 'README.TXT', data: 'EXAMPLE EVIDENCE DISK\r\nEvery file here is made up for practice.\r\n' },
    { path: 'Case notes.txt', data: 'Case EXAMPLE-001\r\n- item: removable drive (example)\r\n- task: list deleted files, recover the chart, record hashes\r\n' },
    { path: 'Photos/bars-01.png', data: buildSamplePng(96, 64, 0) },
    { path: 'Photos/bars-02.png', data: buildSamplePng(96, 64, 1) },
    { path: 'Photos/deleted-chart.png', data: buildSamplePng(128, 80, 2), deleted: true },
    { path: 'Documents/invoice-example.pdf', data: PDF },
    { path: 'Documents/old-invoice.pdf', data: PDF.replace('Catalog', 'Catalog /Note (old)'), deleted: true },
    { path: 'passwords-old.txt', data: 'Deleted file. The directory entry is marked, the text is still on the disk.\r\nwifi: example-only\r\n', deleted: true }
  ];
  const volume = buildFatVolume({ sectors: 1200, fatBits: 12, label: 'EVIDENCE', files });
  const second = 2048 + 1200;
  const disk = buildMbrDisk(volume, { startLba: 2048, type: 0x01, totalSectors: second + 64 });
  // Second MBR entry: an NTFS boot signature only.
  const dv = new DataView(disk.buffer);
  disk[462 + 4] = 0x07;
  dv.setUint32(462 + 8, second, true);
  dv.setUint32(462 + 12, 64, true);
  const vbr = second * 512;
  disk.set([0xeb, 0x52, 0x90], vbr);
  disk.set(text('NTFS    '), vbr + 3);
  disk[vbr + 12] = 2; disk[vbr + 13] = 8;
  dv.setUint32(vbr + 72, 0x0badc0de, true);
  disk[vbr + 510] = 0x55; disk[vbr + 511] = 0xaa;
  return disk;
}
