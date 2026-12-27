// Sample serial session for the Terminal tool's "Replay sample log". Invented and
// static: a generic ESP32-style boot followed by a short command exchange. Nothing
// here came from a device.
import { evaluateSample } from '../../utils/baudScanner';

const enc = new TextEncoder();
const E = '\x1b';
const GREEN = `${E}[32m`;
const YELLOW = `${E}[33m`;
const RED = `${E}[31m`;
const OFF = `${E}[0m`;

// [milliseconds after start, direction, text]. "sensors" is answered in two
// chunks on purpose, so the Lines view has something to join.
const SCRIPT = [
  [0, 'sys', 'Sample log replay (no port is open).'],
  [12, 'rx', 'ets Jul 29 2019 12:21:46\r\n'],
  [13, 'rx', 'rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)\r\n'],
  [41, 'rx', `${GREEN}I (29) boot: 2nd stage bootloader${OFF}\r\n`],
  [58, 'rx', `${GREEN}I (46) boot: Partition table: nvs, otadata, app0, spiffs${OFF}\r\n`],
  [240, 'rx', `${GREEN}I (228) app: demo-firmware 1.4.0 starting${OFF}\r\n`],
  [318, 'rx', `${YELLOW}W (306) wifi: no stored network, starting setup AP${OFF}\r\n`],
  [905, 'rx', `${RED}E (893) sensor: BME280 not found at 0x76, trying 0x77${OFF}\r\n`],
  [931, 'rx', `${GREEN}I (919) sensor: BME280 found at 0x77${OFF}\r\n`],
  [960, 'rx', 'ready> '],
  [2410, 'tx', 'help\r\n'],
  [2424, 'rx', 'help\r\n  help      list commands\r\n  sensors   read sensors\r\n  reboot    restart\r\nready> '],
  [5130, 'tx', 'sensors\r\n'],
  [5142, 'rx', 'sensors\r\ntemp=23.4 \u00b0C  hum=41.2 %  '],
  [5167, 'rx', 'press=1008.7 hPa\r\nready> '],
];

const stamp = (ms) => {
  const s = Math.floor(ms / 1000);
  return `10:15:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

/** The canned session as console entries (same shape as SerialContext's). */
export const SAMPLE_ENTRIES = SCRIPT.map(([ms, type, text], i) => ({
  id: `sample-${i}`,
  type,
  text,
  timestamp: stamp(ms),
  rawTime: ms,
  wallTime: ms,
  rawBytes: type === 'sys' ? null : enc.encode(text),
}));

/** The same traffic as the context's byte stream: [{ offset, byte, type }]. */
export const SAMPLE_BYTES = (() => {
  const out = [];
  for (const e of SAMPLE_ENTRIES) {
    for (const byte of e.rawBytes || []) out.push({ offset: out.length, byte, type: e.type });
  }
  return out;
})();

export const SAMPLE_STATS = SAMPLE_ENTRIES.reduce((s, e) => {
  if (e.type !== 'sys') s[`${e.type}Bytes`] += e.rawBytes.length;
  return s;
}, { rxBytes: 0, txBytes: 0 });

export const SAMPLE_SIGNALS = { dtr: true, rts: true, cts: true, dsr: false, dcd: false, ri: false };

// What a scan of a 115200 baud device tends to look like: readable at the right
// rate, high-bit noise elsewhere. Scored by the real evaluator.
const noise = (seed) => Uint8Array.from({ length: 48 }, (_, i) => (i % 3 === 0 ? 0 : (seed * 37 + i * 91) % 128 + 128));
const text = enc.encode('I (228) app: demo-firmware 1.4.0 starting\r\nready> ');
export const SAMPLE_HUNT = [9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600].map((baud, i) => ({
  baud,
  ...evaluateSample(baud === 115200 ? text : noise(i + 1)),
}));
