// Decoder for an ESP application / bootloader image header and the ESP-IDF
// app descriptor (what `esptool.py image_info` shows). Read-only.

const FLASH_SIZE = ['1 MB', '2 MB', '4 MB', '8 MB', '16 MB', '32 MB', '64 MB', '128 MB'];
const FLASH_MODE = ['QIO', 'QOUT', 'DIO', 'DOUT'];
export const CHIP_IDS = {
  0: 'ESP32', 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2', 13: 'ESP32-C6',
  16: 'ESP32-H2', 18: 'ESP32-P4', 23: 'ESP32-C5'
};
export const APP_DESC_MAGIC = 0xabcd5432;

const cstr = (bytes, at, len) => {
  const slice = bytes.subarray(at, at + len);
  const end = slice.indexOf(0);
  return String.fromCharCode(...slice.subarray(0, end < 0 ? len : end));
};

/**
 * @returns null when `bytes` does not start with an image header (magic 0xE9),
 *          otherwise { chip, entry, segments, flashMode, flashSize, hashAppended, app }.
 */
export function parseEspImage(bytes) {
  if (!bytes || bytes.length < 24 || bytes[0] !== 0xe9) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes[1];
  if (count === 0 || count > 16) return null;
  const segments = [];
  let pos = 24;
  for (let i = 0; i < count && pos + 8 <= bytes.length; i++) {
    const address = dv.getUint32(pos, true);
    const length = dv.getUint32(pos + 4, true);
    segments.push({ index: i, address, length, fileOffset: pos + 8 });
    pos += 8 + length;
  }
  let app = null;
  const at = 32; // first segment's data
  if (bytes.length >= at + 176 && dv.getUint32(at, true) === APP_DESC_MAGIC) {
    app = {
      secureVersion: dv.getUint32(at + 4, true),
      version: cstr(bytes, at + 16, 32),
      project: cstr(bytes, at + 48, 32),
      time: cstr(bytes, at + 80, 16),
      date: cstr(bytes, at + 96, 16),
      idf: cstr(bytes, at + 112, 32)
    };
  }
  return {
    chip: CHIP_IDS[dv.getUint16(12, true)] || `chip id ${dv.getUint16(12, true)}`,
    entry: dv.getUint32(4, true),
    segmentCount: count,
    segments,
    flashMode: FLASH_MODE[bytes[2]] || `0x${bytes[2].toString(16)}`,
    flashSize: FLASH_SIZE[bytes[3] >> 4] || 'unknown',
    hashAppended: bytes[23] === 1,
    app
  };
}
