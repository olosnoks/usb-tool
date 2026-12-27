// Sample device for the Picoboot tool: an invented RP2040 board with 2 MB of flash and two invented
// programs. The images are built here with the real binary_info and UF2 layouts so the tool's own
// parsers read them; nothing was captured from a board.
import { BINARY_INFO_ID, BINARY_INFO_MARKER_END, BINARY_INFO_MARKER_START, XIP_BASE } from '../../utils/picoboot';

export const SAMPLE_CHIP = 'RP2040';
export const SAMPLE_FLASH_SIZE = 2 * 1024 * 1024;
export const SAMPLE_DEVICE = { productId: 0x0003, interfaceNumber: 1, outEndpoint: 3, inEndpoint: 4 };

/** A flash image of `size` bytes holding a vector table and a binary_info table. */
export function buildSampleImage({ size, name, version, buildDate }) {
  const img = new Uint8Array(size);
  for (let i = 0; i < size; i++) img[i] = (i * 37 + (i >>> 8)) & 0xff; // filler standing in for code
  const dv = new DataView(img.buffer);
  const put = (at, ...words) => words.forEach((w, i) => dv.setUint32(at + i * 4, w >>> 0, true));
  put(0x100, 0x20042000, XIP_BASE + 0x1f7);

  let text = 0x800;
  const string = (s) => {
    const at = text;
    img.set(new TextEncoder().encode(`${s}\0`), at);
    text = (at + s.length + 4) & ~3;
    return XIP_BASE + at;
  };
  let entry = 0x600;
  const entries = [];
  const add = (type, ...words) => {
    dv.setUint16(entry, type, true);
    dv.setUint16(entry + 2, 0x5052, true); // 'RP'
    put(entry + 4, ...words);
    entries.push(XIP_BASE + entry);
    entry += 4 + words.length * 4;
  };
  const str = (id, s) => add(6, id, string(s));
  str(BINARY_INFO_ID.name, name);
  str(BINARY_INFO_ID.version, version);
  str(BINARY_INFO_ID.buildDate, buildDate);
  str(BINARY_INFO_ID.description, 'Invented sample program');
  str(BINARY_INFO_ID.url, 'https://example.com/sample');
  str(BINARY_INFO_ID.sdkVersion, '2.1.0');
  str(BINARY_INFO_ID.board, 'pico');
  str(BINARY_INFO_ID.boot2, 'boot2_w25q080');
  str(BINARY_INFO_ID.feature, 'UART stdin / stdout');
  str(BINARY_INFO_ID.feature, 'USB stdin / stdout');
  str(BINARY_INFO_ID.attribute, 'Release');
  add(5, BINARY_INFO_ID.binaryEnd, XIP_BASE + size);
  add(8, 2 | (2 << 3) | (0 << 7) | (1 << 12) | (1 << 17)); // UART on GPIO 0, 1
  add(8, 2 | (3 << 3) | (4 << 7) | (5 << 12) | (5 << 17)); // I2C on GPIO 4, 5
  add(9, (1 << 0) | (1 << 1), string('Console TX|Console RX'));
  add(9, (1 << 4) | (1 << 5), string('Sensor SDA|Sensor SCL'));
  add(9, 1 << 25, string('LED'));

  put(0x500, ...entries);
  put(0x200, BINARY_INFO_MARKER_START, XIP_BASE + 0x500, XIP_BASE + 0x500 + entries.length * 4, 0, BINARY_INFO_MARKER_END);
  return img;
}

/** Wrap a flash image at XIP_BASE as a UF2 file. */
export function buildSampleUf2(image, family = 0xe48bff56) {
  const count = Math.ceil(image.length / 256);
  const out = new Uint8Array(count * 512);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < count; i++) {
    const at = i * 512;
    [0x0a324655, 0x9e5d5157, 0x2000, XIP_BASE + i * 256, 256, i, count, family].forEach((w, k) => dv.setUint32(at + k * 4, w >>> 0, true));
    out.set(image.subarray(i * 256, i * 256 + 256), at + 32);
    dv.setUint32(at + 508, 0x0ab16f30, true);
  }
  return out;
}

export const buildSampleFlash = () => buildSampleImage({ size: 356 * 1024, name: 'sample_blink', version: '1.0.0', buildDate: 'Jan  1 2026' });
export const SAMPLE_FILE_NAME = 'sample_blink-1.1.0.uf2';
export const buildSampleFile = () => buildSampleUf2(buildSampleImage({ size: 412 * 1024, name: 'sample_blink', version: '1.1.0', buildDate: 'Feb  1 2026' }));
