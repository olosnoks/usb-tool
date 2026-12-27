// Example 4 MiB flash image for the ESP Partition & NVS Editor: a generic OTA partition table
// and an NVS partition with made-up settings. Hosts use example.com and documentation addresses.
import {
  encodeNvsItem, encodeNvsString, encodeNvsBlob, buildNvsPage, ITEM_TYPE, PAGE_STATE
} from '../../utils/espNvs.js';
import { buildTableBinary, TYPE_APP, TYPE_DATA } from '../../utils/espNvs/partitionTable.js';

export const SAMPLE_NAME = 'example-4MB-flash.bin';
export const SAMPLE_SIZE = 0x400000;

const part = (name, type, subtype, offset, size) => ({ name, type, subtype, offset, size, encrypted: false, readonly: false });

export const SAMPLE_PARTITIONS = [
  part('nvs', TYPE_DATA, 0x02, 0x9000, 0x5000),
  part('otadata', TYPE_DATA, 0x00, 0xe000, 0x2000),
  part('ota_0', TYPE_APP, 0x10, 0x10000, 0x140000),
  part('ota_1', TYPE_APP, 0x11, 0x150000, 0x140000),
  part('storage', TYPE_DATA, 0x82, 0x290000, 0x100000),
  part('coredump', TYPE_DATA, 0x03, 0x3f0000, 0x10000)
];

const text = (s) => new TextEncoder().encode(s);
const int = (nsIndex, type, key, value) => encodeNvsItem({ nsIndex, type, key, value });
const ns = (index, name) => int(0, ITEM_TYPE.U8, name, index);

function sampleNvsPages() {
  // Page 0 (full): the first boot, including the boot counter that was later rewritten.
  const page0 = [
    ...ns(1, 'nvs.net80211'),
    ...encodeNvsString(1, 'sta.ssid', 'Example-Lab'),
    ...encodeNvsBlob(1, 'sta.pswd', text('example-only-pass\0')),
    ...int(1, ITEM_TYPE.U8, 'sta.authmode', 3),
    ...int(1, ITEM_TYPE.U8, 'sta.chan', 6),
    ...ns(2, 'app_cfg')
  ];
  const oldCounterAt = page0.length;
  page0.push(
    ...int(2, ITEM_TYPE.U32, 'boot_count', 41),
    ...encodeNvsString(2, 'device_name', 'bench-sensor-01'),
    ...encodeNvsString(2, 'timezone', 'CST6CDT,M3.2.0,M11.1.0'),
    ...int(2, ITEM_TYPE.U8, 'brightness', 180),
    ...int(2, ITEM_TYPE.I16, 'temp_offset', -12),
    ...encodeNvsBlob(2, 'calibration', Uint8Array.from({ length: 48 }, (_, i) => (i * 37 + 11) & 0xff))
  );
  // Page 1 (active): later writes.
  const page1 = [
    ...ns(3, 'mqtt'),
    ...encodeNvsString(3, 'host', 'broker.example.com'),
    ...int(3, ITEM_TYPE.U16, 'port', 8883),
    ...encodeNvsString(3, 'username', 'sensor'),
    ...encodeNvsString(3, 'password', 'not-a-real-secret'),
    ...encodeNvsString(3, 'static_ip', '192.0.2.40'),
    ...int(2, ITEM_TYPE.U32, 'boot_count', 42),
    ...int(2, ITEM_TYPE.U64, 'uptime_total_s', 1234567n)
  ];
  return [
    buildNvsPage({ seq: 0, entries: page0, erased: [oldCounterAt], state: PAGE_STATE.FULL }),
    buildNvsPage({ seq: 1, entries: page1 })
  ];
}

/** A fresh copy of the example dump. */
export function buildSampleDump() {
  const dump = new Uint8Array(SAMPLE_SIZE).fill(0xff);
  dump.set(buildTableBinary(SAMPLE_PARTITIONS, { flashSize: SAMPLE_SIZE }), 0x8000);
  sampleNvsPages().forEach((page, i) => dump.set(page, 0x9000 + i * page.length));
  return dump;
}
