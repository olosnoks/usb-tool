/**
 * Pure planning logic of the Firmware Flasher: offsets, range and overlap checks,
 * ESP image headers, the flash-option patch and merging images into one file.
 * Nothing here talks to hardware.
 */
import CryptoJS from 'crypto-js';
import { PARTITION_TABLE_OFFSET, parsePartitionTable } from './espPartitions';

export const SECTOR = 0x1000;
export const MB = 1024 * 1024;
export const ASSUMED_FLASH = 4 * MB;
export const MAX_ROWS = 8;
export const MAX_MERGE = 32 * MB;
export const FLASH_SIZES = [1, 2, 4, 8, 16, 32].map((n) => n * MB);

const hex = (n) => `0x${n.toString(16).toUpperCase()}`;
export { hex as formatAddr };

export function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Number((bytes / MB).toFixed(2))} MB`;
}

/** Strict hex offset ("0x10000" or "10000"). Returns { value } or { error } naming the bad character. */
export function parseOffset(text) {
  const s = String(text ?? '').trim();
  if (!s) return { error: 'Offset is empty. Example: 0x10000' };
  const start = /^0x/i.test(s) ? 2 : 0;
  if (start === s.length) return { error: 'Offset has no digits after 0x.' };
  for (let i = start; i < s.length; i++) {
    if (!/[0-9a-f]/i.test(s[i])) return { error: `Offset "${s}": "${s[i]}" at position ${i + 1} is not a hex digit.` };
  }
  const value = parseInt(s.slice(start), 16);
  return value > 0xffffffff ? { error: `Offset "${s}" is beyond 32 bits.` } : { value };
}

// ---- ESP image header ----
const CHIP_IDS = { 0: 'ESP32', 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2', 13: 'ESP32-C6', 16: 'ESP32-H2', 18: 'ESP32-P4', 23: 'ESP32-C5' };
export const FLASH_MODES = { qio: 0, qout: 1, dio: 2, dout: 3 };
const FREQ_DEFAULT = { '80m': 0xf, '40m': 0x0, '26m': 0x1, '20m': 0x2 };
const FREQ_BY_CHIP = {
  'ESP32-C2': { '60m': 0xf, '30m': 0x0, '20m': 0x1, '15m': 0x2 },
  'ESP32-C6': { '80m': 0x0, '40m': 0x0, '20m': 0x2 },
  'ESP32-H2': { '48m': 0xf, '24m': 0x0, '16m': 0x1, '12m': 0x2 }
};
export const FLASH_FREQS = ['80m', '60m', '48m', '40m', '30m', '26m', '24m', '20m', '16m', '15m', '12m'];
const SIZE_CODE = { 1: 0x00, 2: 0x10, 4: 0x20, 8: 0x30, 16: 0x40, 32: 0x50, 64: 0x60, 128: 0x70 };
const SIZE_CODE_8266 = { 1: 0x20, 2: 0x30, 4: 0x40, 8: 0x80, 16: 0x90 };

/** The header of an ESP image (magic 0xE9), else null. */
export function readImageHeader(data) {
  if (!data || data.length < 24 || data[0] !== 0xe9) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const is8266 = view.getUint32(8, true) >= 0x3f000000;
  const sizeNibble = data[3] & 0xf0;
  const table = is8266 ? SIZE_CODE_8266 : SIZE_CODE;
  const sizeMb = Object.keys(table).find((k) => table[k] === sizeNibble);
  return {
    chip: is8266 ? 'ESP8266' : CHIP_IDS[view.getUint16(12, true)] || null,
    mode: Object.keys(FLASH_MODES).find((k) => FLASH_MODES[k] === data[2]) || hex(data[2]),
    flashSize: sizeMb ? Number(sizeMb) * MB : null,
    hashAppended: !is8266 && data[23] === 1
  };
}

export function bootloaderOffset(chip) {
  if (chip === 'ESP32' || chip === 'ESP32-S2') return 0x1000;
  if (chip === 'ESP32-C5' || chip === 'ESP32-P4') return 0x2000;
  return 0;
}

const sha256 = (bytes) => {
  const words = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(bytes)).words;
  const out = new Uint8Array(32);
  words.forEach((w, i) => new DataView(out.buffer).setUint32(i * 4, w >>> 0));
  return out;
};

/** Length of an ESP32-family image up to (not including) its appended SHA-256, else null. */
function hashedLength(data) {
  let pos = 24;
  for (let i = 0; i < data[1]; i++) {
    if (pos + 8 > data.length) return null;
    pos += 8 + new DataView(data.buffer, data.byteOffset + pos + 4, 4).getUint32(0, true);
  }
  const length = pos + 16 - (pos % 16);
  return length + 32 <= data.length ? length : null;
}

/**
 * Write the chosen SPI mode / speed / size into the bootloader's header, as
 * esptool's write_flash does. Only the image at the chip's bootloader offset is
 * changed; everything else (and 'keep') is returned untouched.
 * opts: { mode, freq, size } where size is 'keep' or a byte count.
 * @returns {{ data: Uint8Array, changed: boolean }}
 */
export function applyFlashParams(data, offset, chip, { mode = 'keep', freq = 'keep', size = 'keep' } = {}) {
  const same = { data, changed: false };
  if (mode === 'keep' && freq === 'keep' && size === 'keep') return same;
  const header = readImageHeader(data);
  if (!header || offset !== bootloaderOffset(chip)) return same;
  const out = Uint8Array.from(data);
  if (mode !== 'keep') out[2] = FLASH_MODES[mode];
  if (freq !== 'keep') {
    const code = (FREQ_BY_CHIP[chip] || FREQ_DEFAULT)[freq];
    if (code === undefined) throw new Error(`SPI speed ${freq} does not exist on the ${chip}. Nothing was erased.`);
    out[3] = (out[3] & 0xf0) | code;
  }
  if (size !== 'keep') {
    const code = (chip === 'ESP8266' ? SIZE_CODE_8266 : SIZE_CODE)[size / MB];
    if (code === undefined) throw new Error(`Flash size ${formatSize(size)} cannot be written into an image header.`);
    out[3] = (out[3] & 0x0f) | code;
  }
  const changed = out[2] !== data[2] || out[3] !== data[3];
  if (!changed) return same;
  if (header.hashAppended) {
    const length = hashedLength(data);
    // Only re-sign a digest that was right to begin with.
    if (length && sha256(data.subarray(0, length)).every((b, i) => b === data[length + i])) {
      out.set(sha256(out.subarray(0, length)), length);
    }
  }
  return { data: out, changed };
}

// ---- planning ----
const md5Cache = new WeakMap();
export function md5Of(data) {
  let v = md5Cache.get(data);
  if (!v) { v = CryptoJS.MD5(CryptoJS.lib.WordArray.create(data)).toString(); md5Cache.set(data, v); }
  return v;
}

/** A partition table found among the rows, else null. */
function tableOf(items) {
  for (const it of items) {
    if (!it.active || it.data[0] !== 0xaa || it.data[1] !== 0x50) continue;
    try { return { item: it, ...parsePartitionTable(it.data) }; } catch (e) { it.warnings.push(e.message); }
  }
  return null;
}

/**
 * Check every row. Rows: { id, label, offset, enabled, fileInfo?: { data } }.
 * flashSize: bytes when known (read from the chip or chosen), else null.
 * chip: detected chip name, else null. layout: false skips overlap checks (raw stream).
 */
export function planImages(rows, { flashSize = null, chip = null, layout = true } = {}) {
  const items = rows.map((row) => {
    const { value, error } = parseOffset(row.offset);
    const data = row.fileInfo?.data || null;
    const active = !!row.enabled && !!data?.length;
    const it = {
      id: row.id, label: row.label, active, data,
      offset: error ? null : value,
      size: data?.length || 0,
      end: !error && data ? value + data.length : null,
      md5: data?.length ? md5Of(data) : null,
      header: readImageHeader(data),
      errors: [], warnings: []
    };
    if (error && row.enabled) it.errors.push(error);
    if (row.enabled && row.fileInfo && !data?.length) it.errors.push('The file is empty.');
    if (!active || error) return it;
    if (layout) {
      if (value % 4) it.errors.push(`Offset ${hex(value)} is not 4-byte aligned.`);
      else if (value % SECTOR) it.warnings.push(`Offset ${hex(value)} is not on a 4 KB sector: the bytes before it in that sector are erased.`);
      if (flashSize && it.end > flashSize) it.errors.push(`Ends at ${hex(it.end)}, past the ${formatSize(flashSize)} flash.`);
      if (chip && it.header?.chip && it.header.chip !== chip) it.warnings.push(`Image is built for ${it.header.chip}, the chip is ${chip}.`);
    }
    return it;
  });

  const overlaps = [];
  const placed = items.filter((i) => i.active && i.offset !== null).sort((a, b) => a.offset - b.offset);
  if (layout) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        // Flash erases whole 4 KB sectors, so sharing a sector also destroys data.
        const start = Math.floor(b.offset / SECTOR) * SECTOR;
        const end = Math.min(Math.ceil(a.end / SECTOR) * SECTOR, Math.ceil(b.end / SECTOR) * SECTOR);
        if (start >= end) continue;
        overlaps.push({ a: a.id, b: b.id, start: Math.max(start, b.offset), end: Math.max(end, b.offset + 1) });
        const msg = `Overlaps: ${a.label} (${hex(a.offset)}-${hex(a.end)}) and ${b.label} (${hex(b.offset)}-${hex(b.end)}) share flash sectors.`;
        a.errors.push(msg);
        b.errors.push(msg);
      }
    }
  }

  const table = layout ? tableOf(items) : null;
  if (table) {
    if (table.item.offset !== PARTITION_TABLE_OFFSET) table.item.warnings.push(`A partition table normally goes at ${hex(PARTITION_TABLE_OFFSET)}.`);
    for (const w of table.warnings) table.item.warnings.push(w);
    for (const it of placed) {
      const part = table.partitions.find((p) => p.offset === it.offset);
      if (part && it.size > part.size) it.errors.push(`${formatSize(it.size)} does not fit partition "${part.name}" (${formatSize(part.size)}).`);
    }
  }

  return {
    items,
    overlaps,
    table: table ? table.partitions : null,
    active: items.filter((i) => i.active),
    total: items.reduce((n, i) => n + (i.active ? i.size : 0), 0),
    errorCount: items.reduce((n, i) => n + i.errors.length, 0) - overlaps.length
  };
}

/** One image from 0x0 with 0xFF in the gaps (esptool merge_bin). */
export function mergeImages(items) {
  const active = items.filter((i) => i.active);
  if (!active.length) throw new Error('No enabled images to merge.');
  if (active.some((i) => i.offset === null || i.errors.length)) throw new Error('Fix the errors in the table before merging.');
  const end = Math.max(...active.map((i) => i.end));
  if (end > MAX_MERGE) throw new Error(`Merged image would end at ${hex(end)}; the limit is ${formatSize(MAX_MERGE)}.`);
  const out = new Uint8Array(end).fill(0xff);
  for (const i of active) out.set(i.data, i.offset);
  return out;
}

const roleOf = (text) => (/boot_?app|otadata/i.test(text) ? 'ota' : /boot/i.test(text) ? 'boot' : /partition/i.test(text) ? 'table'
  : /spiffs|littlefs|storage|nvs|filesystem/i.test(text) ? 'fs' : /app|firmware|sketch|custom|\.ino/i.test(text) ? 'app' : null);

/**
 * Put loaded files into rows: by role read from the file name (bootloader,
 * partitions, app, filesystem), else the first empty app row, else a new row.
 * files: [{ name, size, type, data, startAddress }].
 */
export function placeFiles(rows, files) {
  const next = rows.map((r) => ({ ...r }));
  const skipped = [];
  for (const file of files) {
    const role = roleOf(file.name);
    const empty = next.filter((r) => !r.fileInfo);
    let row = role ? empty.find((r) => roleOf(r.label) === role) : null;
    if (!row && !role) row = empty.find((r) => roleOf(r.label) === 'app') || empty.find((r) => r.enabled);
    if (!row) {
      if (next.length >= MAX_ROWS) { skipped.push(file.name); continue; }
      const top = next.reduce((m, r) => Math.max(m, (parseOffset(r.offset).value || 0) + (r.fileInfo?.size || 1)), 0);
      row = { id: `part-${next.length + 1}-${file.name}`, label: file.name.replace(/\.(bin|hex|uf2)$/i, ''), offset: hex(Math.ceil(top / 0x10000) * 0x10000), enabled: true };
      next.push(row);
    }
    row.fileInfo = file;
    row.enabled = true;
    if (file.startAddress > 0) row.offset = hex(file.startAddress);
  }
  return { rows: next, skipped };
}
