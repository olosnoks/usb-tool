// Sample chip for the Silicon Memory Dump tool. Every value is made up: the MAC
// is a locally administered placeholder and the flash contents are generated
// here. Nothing in this file was read from hardware.
import { buildPartitionTable, parsePartitionTable } from '../../utils/espPartitions';
import { buildNvsPage } from '../../utils/espDumpNvs';

export const SAMPLE_VIEW_LIMIT = 64 * 1024;

const PARTITIONS = [
  { name: 'nvs', type: 1, subtype: 0x02, offset: 0x9000, size: 0x5000 },
  { name: 'otadata', type: 1, subtype: 0x00, offset: 0xe000, size: 0x2000 },
  { name: 'app0', type: 0, subtype: 0x10, offset: 0x10000, size: 0x330000 },
  { name: 'app1', type: 0, subtype: 0x11, offset: 0x340000, size: 0x330000 },
  { name: 'spiffs', type: 1, subtype: 0x82, offset: 0x670000, size: 0x180000 },
  { name: 'coredump', type: 1, subtype: 0x03, offset: 0x7f0000, size: 0x10000 }
];

const zeros = (prefix, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, 0]));

export const SAMPLE_CHIP = {
  family: 'ESP32-S3',
  chip: 'ESP32-S3 (sample)',
  revision: 'v0.2',
  mac: '02:00:00:12:34:56',
  features: ['Wi-Fi', 'BLE'],
  crystalMHz: 40,
  bootloaderOffset: 0,
  baudrate: null,
  flash: { id: 0x1740ef, manufacturer: 0xef, manufacturerName: 'Winbond', device: '4017', sizeBytes: 8 * 1048576 },
  securityInfo: null,
  efuse: {
    WR_DIS: 0,
    DATA0: 0,
    DATA1: 0x09000000, // key slot 0: SECURE_BOOT_DIGEST0
    DATA2: 0x00100000, // SECURE_BOOT_EN
    DATA3: 0,
    DATA4: 0,
    ...zeros('BLK1_W', 6),
    BLK1_W0: 0x00123456,
    BLK1_W1: 0x0200,
    BLK1_W3: 2 << 18,
    ...zeros('BLK3_W', 8)
  }
};

export const SAMPLE_TABLE = parsePartitionTable(buildPartitionTable(PARTITIONS));

const text = (s) => Uint8Array.from(`${s}\0`, (c) => c.charCodeAt(0));
const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];

function nvsImage() {
  return buildNvsPage([
    { ns: 0, type: 0x01, key: 'sample.wifi', data: [1] },
    { ns: 1, type: 0x21, key: 'ssid', payload: text('SampleNetwork') },
    { ns: 1, type: 0x21, key: 'password', payload: text('sample-only-password') },
    { ns: 1, type: 0x01, key: 'channel', data: [6] },
    { ns: 0, type: 0x01, key: 'sample.app', data: [2] },
    { ns: 2, type: 0x04, key: 'boot_count', data: u32(42) },
    { ns: 2, type: 0x14, key: 'temp_offset', data: u32(-3 >>> 0) },
    { ns: 2, type: 0x42, key: 'calibration', chunk: 0, payload: Uint8Array.from({ length: 24 }, (_, i) => i * 7) },
    { ns: 2, type: 0x48, key: 'calibration', data: [...u32(24), 1, 0, 0xff, 0xff] }
  ]);
}

function appImage(project, version) {
  const out = new Uint8Array(4096);
  const dv = new DataView(out.buffer);
  out.set([0xe9, 2, 2, 0x3f]); // 2 segments, DIO, 8 MB
  dv.setUint32(4, 0x40374000, true);
  dv.setUint16(12, 9, true); // ESP32-S3
  out[23] = 1;
  dv.setUint32(24, 0x3c000020, true);
  dv.setUint32(28, 0x400, true);
  dv.setUint32(32, 0xabcd5432, true);
  const put = (s, at) => out.set(text(s), 32 + at);
  put(version, 16);
  put(project, 48);
  put('12:00:00', 80);
  put('Jan  1 2026', 96);
  put('v5.1-sample', 112);
  dv.setUint32(32 + 0x400, 0x40374000, true);
  dv.setUint32(32 + 0x400 + 4, 0x200, true);
  for (let i = 1100; i < out.length; i++) out[i] = (i * 37 + (i >> 3)) & 0xff;
  return out;
}

/** Sample flash bytes for a range, cut to SAMPLE_VIEW_LIMIT. Unused space is erased (0xFF). */
export function sampleFlash(offset, length) {
  const out = new Uint8Array(Math.min(length, SAMPLE_VIEW_LIMIT)).fill(0xff);
  const blocks = [
    [0, appImage('sample-bootloader', 'v5.1-sample')],
    [0x8000, buildPartitionTable(PARTITIONS)],
    [0x9000, nvsImage()],
    [0x10000, appImage('sample-firmware', '1.0.0-sample')]
  ];
  for (const [at, data] of blocks) {
    const from = Math.max(at, offset);
    const to = Math.min(at + data.length, offset + out.length);
    if (from < to) out.set(data.subarray(from - at, to - at), from - offset);
  }
  return out;
}
