/**
 * Example files for the Firmware Converter. All bytes are made up in code: they are not a
 * real product's firmware and will not run on anything.
 */
import { writeIntelHex, writeSrec } from '../../utils/firmwareConvert.js';

const BASE = 0x08000000;

function noise(n, seed) {
  let s = seed >>> 0;
  return Uint8Array.from({ length: n }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  });
}

const put = (buf, offset, text) => buf.set(new TextEncoder().encode(text), offset);

function application(version, extra = 0) {
  const code = new Uint8Array(0x0c00 + extra);
  code.set(noise(0x0c00, 7));
  code.set(noise(extra, 11), 0x0c00);
  const words = new DataView(code.buffer);
  words.setUint32(0, 0x20005000, true); // initial stack pointer
  for (let i = 1; i < 48; i++) words.setUint32(i * 4, BASE + 0x1c1 + (i > 1 ? 0x40 : 0), true);
  code.fill(0, 0x400, 0x440);
  put(code, 0x400, `EXAMPLE APP ${version} (made-up sample)`);
  if (extra) code.set(noise(24, 99), 0x800); // the "patched function" in the newer build
  const table = new Uint8Array(0x600);
  table.set(noise(0x600, 21));
  put(table, 0, 'menu:start;stop;settings;about');
  table.fill(0, 29, 64);
  return {
    segments: [{ address: BASE, data: code }, { address: BASE + 0x1000, data: table }],
    startAddress: BASE + 0x1c1,
    startKind: 'EIP',
  };
}

function settings() {
  const data = new Uint8Array(0x200).fill(0xff);
  data.fill(0, 0, 64);
  put(data, 0, 'CFG1');
  put(data, 16, 'name=example-unit');
  put(data, 40, 'rate=115200');
  return { segments: [{ address: BASE + 0x3000, data }], startAddress: null, startKind: null };
}

/** [{ name, bytes, inMerge }]: an app, a settings block for merging, and a newer build to compare. */
export function sampleFiles() {
  const enc = new TextEncoder();
  return [
    { name: 'example-app.hex', bytes: enc.encode(writeIntelHex(application('v1.0.0'))), inMerge: true },
    { name: 'example-settings.srec', bytes: enc.encode(writeSrec(settings(), { header: 'example settings' })), inMerge: true },
    { name: 'example-app-v2.hex', bytes: enc.encode(writeIntelHex(application('v1.1.0', 0x80))), inMerge: false },
  ];
}
