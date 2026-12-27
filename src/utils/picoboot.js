/**
 * RP2040 / RP2350 PICOBOOT protocol over WebUSB.
 *
 * PICOBOOT is the vendor-class interface (class 0xFF, subclass 0x00, protocol 0x00) that the
 * BOOTSEL-mode device exposes next to its mass-storage interface. Each operation is:
 *   1. a 32-byte command struct on bulk OUT,
 *   2. an optional data phase (bulk IN for device-to-host commands, bulk OUT otherwise),
 *   3. a zero-length ACK in the reverse direction of the data phase.
 *
 * Constants come from the pico-sdk boot_picoboot_headers (picoboot.h, picoboot_constants.h).
 * The ACK direction, the RP2040 REBOOT arguments, the flash size probe and the binary_info layout
 * are taken from the picotool / pico-sdk design and are NOT verified against real hardware yet (see the Picoboot workbench wiki article).
 *
 * This module has no React code. The transport only needs a WebUSB-like object with
 * transferOut(endpoint, data), transferIn(endpoint, length), controlTransferOut(setup) and
 * claimInterface/open helpers, so Vitest can drive it with a fake device.
 */
export const PICOBOOT_MAGIC = 0x431fd10b;
export const PICOBOOT_RESET_REQUEST = 0x41; // vendor, interface-recipient OUT control request
export const PICOBOOT_CMD = Object.freeze({
  EXCLUSIVE_ACCESS: 0x01,
  REBOOT: 0x02, // RP2040
  FLASH_ERASE: 0x03,
  READ: 0x84, // device-to-host (bit 7 set)
  WRITE: 0x05,
  EXIT_XIP: 0x06,
  ENTER_CMD_XIP: 0x07,
  EXEC: 0x08,
  VECTORIZE_FLASH: 0x09,
  REBOOT2: 0x0a, // RP2350
  GET_INFO: 0x8b, // device-to-host (RP2350); not used by this tool yet
  OTP_READ: 0x8c,
  OTP_WRITE: 0x0d,
});
export const PICOBOOT_EXCLUSIVE = Object.freeze({ NOT_EXCLUSIVE: 0, EXCLUSIVE: 1, EXCLUSIVE_AND_EJECT: 2 });

// REBOOT2 (RP2350) flags, from picoboot_constants.h
export const REBOOT2_TYPE_NORMAL = 0x0;
export const REBOOT2_TYPE_BOOTSEL = 0x2;
export const REBOOT2_NO_RETURN_ON_SUCCESS = 0x100;

export const USB_VID_RASPBERRY_PI = 0x2e8a;
export const USB_PID_RP2040_BOOTSEL = 0x0003;
export const USB_PID_RP2350_BOOTSEL = 0x000f;

export const XIP_BASE = 0x10000000; // flash as seen on the bus; PICOBOOT flash ops take these addresses
export const MAX_FLASH_WINDOW = 16 * 1024 * 1024; // largest flash window this tool will address
export const FLASH_SECTOR_SIZE = 4096; // erase granularity
export const FLASH_PAGE_SIZE = 256; // program granularity
export const WRITE_CHUNK_SIZE = 4096;
export const READ_CHUNK_SIZE = 4096;

/** WebUSB filters for navigator.usb.requestDevice (BOOTSEL PIDs only, not the app-mode CDC PIDs). */
export const PICOBOOT_USB_FILTERS = [
  { vendorId: USB_VID_RASPBERRY_PI, productId: USB_PID_RP2040_BOOTSEL },
  { vendorId: USB_VID_RASPBERRY_PI, productId: USB_PID_RP2350_BOOTSEL },
];

export class PicobootError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PicobootError';
  }
}

/** Chip family from the USB product id. Returns null for anything that is not a known BOOTSEL PID. */
export function chipFromPid(pid) {
  if (pid === USB_PID_RP2040_BOOTSEL) return 'RP2040';
  if (pid === USB_PID_RP2350_BOOTSEL) return 'RP2350';
  return null;
}

const u32 = (v) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v >>> 0, true);
  return b;
};

/** Little-endian uint32 list packed into a fixed-size argument block. */
function packArgs(words, size) {
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  words.forEach((w, i) => dv.setUint32(i * 4, (w ?? 0) >>> 0, true));
  return out;
}

/** Arguments for FLASH_ERASE / READ / WRITE: address then size (or length). 8 bytes. */
export function rangeArgs(address, size) {
  return packArgs([address, size], 8);
}

/** Arguments for EXCLUSIVE_ACCESS: one byte. */
export function exclusiveArgs(mode = PICOBOOT_EXCLUSIVE.EXCLUSIVE) {
  return Uint8Array.of(mode & 0xff);
}

/** Arguments for RP2040 REBOOT: dPC, dSP, dDelayMS. 12 bytes. */
export function rebootArgs({ pc = 0, sp = 0, delayMs = 0 } = {}) {
  return packArgs([pc, sp, delayMs], 12);
}

/** Arguments for RP2350 REBOOT2: dFlags, dDelayMS, dParam0, dParam1. 16 bytes. */
export function reboot2Args({ flags = REBOOT2_TYPE_NORMAL, delayMs = 0, param0 = 0, param1 = 0 } = {}) {
  return packArgs([flags, delayMs, param0, param1], 16);
}

/**
 * Pack one 32-byte PICOBOOT command struct (little-endian):
 *   u32 dMagic, u32 dToken, u8 bCmdId, u8 bCmdSize, u16 reserved, u32 dTransferLength, u8 args[16]
 */
export function encodeCommand({ cmdId, token = 1, transferLength = 0, args = [], cmdSize } = {}) {
  const a = args instanceof Uint8Array ? args : Uint8Array.from(args);
  if (a.length > 16) throw new PicobootError('PICOBOOT command arguments exceed 16 bytes');
  if (!Number.isInteger(cmdId) || cmdId < 0 || cmdId > 0xff) throw new PicobootError('Invalid PICOBOOT command id');
  const out = new Uint8Array(32);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, PICOBOOT_MAGIC, true);
  dv.setUint32(4, token >>> 0, true);
  out[8] = cmdId;
  out[9] = cmdSize ?? a.length;
  dv.setUint16(10, 0, true);
  dv.setUint32(12, transferLength >>> 0, true);
  out.set(a, 16);
  return out;
}

/** Inverse of encodeCommand, used by tests and for logging. */
export function decodeCommand(bytes) {
  if (!bytes || bytes.length !== 32) throw new PicobootError('PICOBOOT command must be 32 bytes');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    magic: dv.getUint32(0, true),
    token: dv.getUint32(4, true),
    cmdId: bytes[8],
    cmdSize: bytes[9],
    transferLength: dv.getUint32(12, true),
    args: bytes.slice(16, 32),
  };
}

/**
 * Plan a flash write of `data` at `flashOffset` (offset from XIP_BASE).
 * Erase covers whole 4 KB sectors that the image touches. The program image is padded with 0xFF
 * to whole 256-byte pages, so the bytes before/after the image inside those pages are 0xFF.
 * Returns the erase range and the padded image to program starting at `writeAddress`.
 */
export function planFlashWrite(data, flashOffset, { sector = FLASH_SECTOR_SIZE, page = FLASH_PAGE_SIZE } = {}) {
  if (!(data instanceof Uint8Array) || data.length === 0) throw new PicobootError('Nothing to write: image is empty');
  if (!Number.isInteger(flashOffset) || flashOffset < 0) throw new PicobootError('Flash offset must be a non-negative integer');
  const end = flashOffset + data.length;
  const eraseStart = Math.floor(flashOffset / sector) * sector;
  const eraseEnd = Math.ceil(end / sector) * sector;
  const writeStart = Math.floor(flashOffset / page) * page;
  const writeEnd = Math.ceil(end / page) * page;
  const image = new Uint8Array(writeEnd - writeStart).fill(0xff);
  image.set(data, flashOffset - writeStart);
  return {
    eraseStart,
    eraseSize: eraseEnd - eraseStart,
    writeStart,
    image,
    imageOffset: flashOffset - writeStart,
    dataLength: data.length,
  };
}

export const UF2_FAMILIES = Object.freeze({
  0xe48bff56: 'RP2040',
  0xe48bff57: 'ABSOLUTE',
  0xe48bff58: 'DATA',
  0xe48bff59: 'RP2350 Arm-S',
  0xe48bff5a: 'RP2350 RISC-V',
  0xe48bff5b: 'RP2350 Arm-NS',
});
const FAMILY_RP2040 = 0xe48bff56;
const FAMILY_ABSOLUTE = 0xe48bff57;
const E10_BLOCK_ADDRESS = 0x10ffff00; // RP2350-E10 workaround block that SDK-built UF2 files carry

export const familyName = (id) => (id == null ? 'no family id' : UF2_FAMILIES[id] ?? `unknown (0x${id.toString(16).padStart(8, '0')})`);

/** Whether blocks of these UF2 families belong on this chip. A file without a family id is allowed. */
export function familyMatchesChip(chip, families) {
  if (!chip || !families?.length) return true;
  if (chip === 'RP2040') return families.every((f) => f === FAMILY_RP2040);
  return families.every((f) => f !== FAMILY_RP2040 && UF2_FAMILIES[f] !== undefined);
}

/** Join blocks that touch or overlap into contiguous segments; a later block wins an overlap. */
function mergeSegments(blocks) {
  const groups = [];
  for (const b of [...blocks].sort((x, y) => x.offset - y.offset)) {
    const g = groups[groups.length - 1];
    if (g && b.offset <= g.end) {
      g.end = Math.max(g.end, b.offset + b.data.length);
      g.blocks.push(b);
    } else {
      groups.push({ offset: b.offset, end: b.offset + b.data.length, blocks: [b] });
    }
  }
  return groups.map((g) => {
    const data = new Uint8Array(g.end - g.offset).fill(0xff);
    for (const b of g.blocks.sort((x, y) => x.order - y.order)) data.set(b.data, b.offset - g.offset);
    return { offset: g.offset, data };
  });
}

/**
 * Read a UF2 file into flash segments (offsets from XIP_BASE). Blocks flagged "not main flash" and
 * the RP2350-E10 workaround block are left out. Targets outside flash are refused.
 */
export function parseUf2Flash(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0 || bytes.length % 512 !== 0) {
    throw new PicobootError(`Invalid UF2 file: ${bytes.length} bytes is not a whole number of 512-byte blocks`);
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blocks = [];
  for (let at = 0; at < bytes.length; at += 512) {
    const where = `UF2 block ${at / 512} (file offset 0x${at.toString(16)})`;
    if (dv.getUint32(at, true) !== 0x0a324655 || dv.getUint32(at + 4, true) !== 0x9e5d5157 || dv.getUint32(at + 508, true) !== 0x0ab16f30) {
      throw new PicobootError(`${where}: magic number mismatch`);
    }
    const flags = dv.getUint32(at + 8, true);
    if (flags & 0x1) continue; // not main flash
    const address = dv.getUint32(at + 12, true);
    const size = dv.getUint32(at + 16, true);
    if (size === 0 || size > 476) throw new PicobootError(`${where}: invalid payload size ${size}`);
    const family = flags & 0x2000 ? dv.getUint32(at + 28, true) : null;
    blocks.push({ address, family, data: bytes.subarray(at + 32, at + 32 + size), order: blocks.length });
  }
  const others = blocks.some((b) => b.family !== FAMILY_ABSOLUTE);
  const used = blocks.filter((b) => !(others && b.family === FAMILY_ABSOLUTE && b.address === E10_BLOCK_ADDRESS));
  if (used.length === 0) throw new PicobootError('UF2 file contains no data blocks');
  const flashEnd = XIP_BASE + MAX_FLASH_WINDOW;
  for (const b of used) {
    if (b.address < XIP_BASE || b.address + b.data.length > flashEnd) {
      throw new PicobootError(`UF2 target 0x${b.address.toString(16)} is outside the flash window 0x${XIP_BASE.toString(16)}-0x${flashEnd.toString(16)} (RAM images are not supported)`);
    }
  }
  return {
    segments: mergeSegments(used.map((b) => ({ offset: b.address - XIP_BASE, data: b.data, order: b.order }))),
    families: [...new Set(used.map((b) => b.family).filter((f) => f !== null))],
    blocks: used.length,
    skipped: bytes.length / 512 - used.length,
  };
}

/** A UF2 file as one flat image: bytes plus their offset from XIP_BASE. Gaps between blocks are 0xFF. */
export function uf2ToFlashImage(buffer) {
  const parsed = parseUf2Flash(buffer);
  const first = parsed.segments[0].offset;
  const last = parsed.segments[parsed.segments.length - 1];
  const data = new Uint8Array(last.offset + last.data.length - first).fill(0xff);
  for (const s of parsed.segments) data.set(s.data, s.offset - first);
  return { data, flashOffset: first, familyId: parsed.families[0] ?? 0 };
}

/**
 * Plan a write of several segments. Only sectors that hold data are erased, so a UF2 with two
 * far-apart regions leaves the flash between them alone.
 */
export function planFlashSegments(segments) {
  if (!segments?.length) throw new PicobootError('Nothing to write: image is empty');
  const sectors = []; // merged erase ranges
  const pages = [];
  segments.forEach((seg, order) => {
    const p = planFlashWrite(seg.data, seg.offset);
    const end = p.eraseStart + p.eraseSize;
    const prev = sectors[sectors.length - 1];
    if (prev && p.eraseStart <= prev.start + prev.size) prev.size = Math.max(prev.size, end - prev.start);
    else sectors.push({ start: p.eraseStart, size: p.eraseSize });
    // Page ranges may overlap when two segments share a page, so overlay the real bytes.
    pages.push({ offset: p.writeStart, data: new Uint8Array(p.image.length).fill(0xff), order });
  });
  const writes = mergeSegments(pages).map((w) => {
    for (const seg of segments) {
      if (seg.offset >= w.offset && seg.offset < w.offset + w.data.length) w.data.set(seg.data, seg.offset - w.offset);
    }
    return w;
  });
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  return {
    erases: sectors,
    writes,
    eraseBytes: sum(sectors, (x) => x.size),
    writeBytes: sum(writes, (x) => x.data.length),
    dataBytes: sum(segments, (x) => x.data.length),
  };
}

/** Offset/length to a hex-friendly label, e.g. "0x000000 - 0x0001ff". */
export function formatRange(offset, length) {
  const hex = (n) => `0x${n.toString(16).padStart(6, '0')}`;
  return `${hex(offset)} - ${hex(offset + length - 1)}`;
}

// ---------------------------------------------------------------------------------------------
// binary_info (picotool info)
// ---------------------------------------------------------------------------------------------

/**
 * pico-sdk binary_info. crt0 places a five-word header near the start of the image:
 *   marker_start, table start, table end, RAM copy table, marker_end
 * The table holds pointers to entries ({u16 type, u16 tag} then type-specific fields).
 * Layout and ids follow structure.h as recalled; not verified against a real binary.
 */
export const BINARY_INFO_MARKER_START = 0x7188ebf2;
export const BINARY_INFO_MARKER_END = 0xe71aa390;
export const BINARY_INFO_TYPE = Object.freeze({
  ID_AND_INT: 5,
  ID_AND_STRING: 6,
  PINS_WITH_FUNC: 8,
  PINS_WITH_NAME: 9,
});
export const BINARY_INFO_ID = Object.freeze({
  name: 0x02031c86,
  version: 0x11a9bc3a,
  buildDate: 0x9da22254,
  binaryEnd: 0x68f465de,
  url: 0x1856239a,
  description: 0xb6a07c19,
  feature: 0xa1f4b453,
  attribute: 0x4275f0d3,
  sdkVersion: 0x5360b3ab,
  board: 0xb63cffbb,
  boot2: 0x7f8882e1,
});

const PIN_FUNCTIONS = {
  RP2040: ['XIP', 'SPI', 'UART', 'I2C', 'PWM', 'SIO', 'PIO0', 'PIO1', 'CLOCK', 'USB'],
  RP2350: ['HSTX', 'SPI', 'UART', 'I2C', 'PWM', 'SIO', 'PIO0', 'PIO1', 'PIO2', 'CLOCK', 'USB', 'UART AUX'],
};

/** Tag is two ASCII characters packed as BINARY_INFO_MAKE_TAG(c1, c2): c1 low byte, c2 high byte. */
export function binaryInfoTagString(tag) {
  return String.fromCharCode(tag & 0xff, (tag >> 8) & 0xff);
}

/** Decode a PINS_WITH_FUNC word: 3 bits encoding, 4 bits function, then 5-bit GPIO numbers. */
export function decodePinsWithFunc(word) {
  const kind = word & 7;
  const func = (word >>> 3) & 0xf;
  const pins = [];
  if (kind === 1) { // range: low, high
    for (let p = (word >>> 7) & 0x1f; p <= ((word >>> 12) & 0x1f); p++) pins.push(p);
  } else if (kind === 2) { // list; a repeated pin ends it
    let rest = word >>> 7;
    let last = -1;
    for (let i = 0; i < 5; i++) {
      const p = rest & 0x1f;
      if (p === last) break;
      pins.push(p);
      last = p;
      rest >>>= 5;
    }
  }
  return { func, pins };
}

/** One row per GPIO from the pin entries of a parsed table. */
export function binaryInfoPins(entries, chip = 'RP2040') {
  const byPin = new Map();
  const row = (pin) => {
    if (!byPin.has(pin)) byPin.set(pin, { pin, func: '', labels: [] });
    return byPin.get(pin);
  };
  for (const e of entries) {
    if (e.pinsWithFunc !== undefined) {
      const { func, pins } = decodePinsWithFunc(e.pinsWithFunc);
      pins.forEach((p) => { row(p).func = (PIN_FUNCTIONS[chip] ?? PIN_FUNCTIONS.RP2040)[func] ?? `function ${func}`; });
    } else if (e.pinMask !== undefined) {
      const labels = (e.label || '').split('|'); // one label for all pins, or one per pin in order
      let n = 0;
      for (let p = 0; p < 32; p++) {
        if (!((e.pinMask >>> p) & 1)) continue;
        const label = labels[Math.min(n++, labels.length - 1)];
        if (label) row(p).labels.push(label);
      }
    }
  }
  return [...byPin.values()].sort((a, b) => a.pin - b.pin);
}

/** Reader over an in-memory image: returns `length` bytes at `offset`, or null when not held. */
export function imageReader(segments) {
  return (offset, length) => {
    const s = segments.find((x) => offset >= x.offset && offset + length <= x.offset + x.data.length);
    return s ? s.data.subarray(offset - s.offset, offset - s.offset + length) : null;
  };
}

/**
 * Parse binary_info from a flash image read starting at XIP_BASE (bytes[0] = flash 0x10000000).
 * `readAt(offset, length)` supplies anything past `bytes`, e.g. a table near the end of a large program.
 * Returns { found, headerOffset, entries, program }. Entry types it does not decode are `raw: true`.
 */
export function parseBinaryInfo(bytes, { base = XIP_BASE, maxEntries = 256, readAt } = {}) {
  const result = { found: false, headerOffset: -1, entries: [], program: {} };
  if (!(bytes instanceof Uint8Array) || bytes.length < 20) return result;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let header = -1;
  for (let off = 0; off + 20 <= bytes.length; off += 4) {
    if (dv.getUint32(off, true) === BINARY_INFO_MARKER_START && dv.getUint32(off + 16, true) === BINARY_INFO_MARKER_END) { header = off; break; }
  }
  if (header < 0) return result;
  result.found = true;
  result.headerOffset = header;

  const local = imageReader([{ offset: 0, data: bytes }]);
  const get = (offset, length) => (offset < 0 ? null : local(offset, length) ?? readAt?.(offset, length) ?? null);
  const view = (offset, length) => {
    const b = get(offset, length);
    return b ? new DataView(b.buffer, b.byteOffset, b.byteLength) : null;
  };
  const u32at = (offset) => view(offset, 4)?.getUint32(0, true);

  // Pointers into RAM (initialised data) are mapped back to their flash source through crt0's copy table.
  const copies = [];
  const tablePtr = dv.getUint32(header + 12, true);
  for (let i = 0; i < 16 && tablePtr >= base; i++) {
    const at = tablePtr - base + i * 12;
    const source = u32at(at);
    if (!source) break;
    copies.push({ source, start: u32at(at + 4), end: u32at(at + 8) });
  }
  const flashOffset = (ptr) => {
    const c = copies.find((x) => ptr >= x.start && ptr < x.end);
    return (c ? c.source + (ptr - c.start) : ptr) - base;
  };
  const cstring = (ptr) => {
    let s = '';
    const start = flashOffset(ptr);
    for (let i = 0; i < 256; i++) {
      const b = get(start + i, 1);
      if (!b || b[0] === 0) break;
      s += b[0] >= 0x20 && b[0] < 0x7f ? String.fromCharCode(b[0]) : '?';
    }
    return s;
  };

  const startPtr = dv.getUint32(header + 4, true);
  const endPtr = dv.getUint32(header + 8, true);
  if (startPtr < base || endPtr <= startPtr) return result;

  const count = Math.min(maxEntries, Math.floor((endPtr - startPtr) / 4));
  for (let i = 0; i < count; i++) {
    const ptr = u32at(startPtr - base + i * 4);
    if (ptr === undefined) continue;
    const at = flashOffset(ptr);
    const core = view(at, 4);
    if (!core) continue;
    const type = core.getUint16(0, true);
    const tag = core.getUint16(2, true);
    const entry = { type, tag, tagText: binaryInfoTagString(tag) };
    const a = u32at(at + 4);
    const b = view(at + 8, 4);
    if (type === BINARY_INFO_TYPE.ID_AND_INT && b) {
      entry.id = a;
      entry.value = b.getInt32(0, true);
    } else if (type === BINARY_INFO_TYPE.ID_AND_STRING && b) {
      entry.id = a;
      entry.text = cstring(b.getUint32(0, true));
    } else if (type === BINARY_INFO_TYPE.PINS_WITH_FUNC && a !== undefined) {
      entry.pinsWithFunc = a;
    } else if (type === BINARY_INFO_TYPE.PINS_WITH_NAME && b) {
      entry.pinMask = a;
      entry.label = cstring(b.getUint32(0, true));
    } else {
      entry.raw = true;
    }
    result.entries.push(entry);
  }

  result.program = summarizeBinaryInfo(result.entries);
  return result;
}

/** The program identity from the entries. Only the 'RP' tag (reserved for Raspberry Pi use) is trusted. */
export function summarizeBinaryInfo(entries) {
  const rp = entries.filter((e) => e.tagText === 'RP');
  const texts = rp.filter((e) => e.text !== undefined);
  const one = (id) => texts.find((e) => e.id === id)?.text ?? null;
  const all = (id) => texts.filter((e) => e.id === id).map((e) => e.text);
  const end = rp.find((e) => e.id === BINARY_INFO_ID.binaryEnd && e.value !== undefined);
  return {
    name: one(BINARY_INFO_ID.name),
    version: one(BINARY_INFO_ID.version),
    buildDate: one(BINARY_INFO_ID.buildDate),
    description: one(BINARY_INFO_ID.description),
    url: one(BINARY_INFO_ID.url),
    sdkVersion: one(BINARY_INFO_ID.sdkVersion),
    board: one(BINARY_INFO_ID.board),
    boot2: one(BINARY_INFO_ID.boot2),
    features: all(BINARY_INFO_ID.feature),
    attributes: all(BINARY_INFO_ID.attribute),
    binaryEnd: end ? end.value >>> 0 : null,
    strings: texts.map((e) => e.text),
    ints: rp.filter((e) => e.value !== undefined),
    pinEntries: entries.filter((e) => e.pinsWithFunc !== undefined || e.pinMask !== undefined).length,
    otherEntries: entries.filter((e) => e.raw).length,
  };
}

/**
 * parseBinaryInfo against a device: `head` is the start of flash, `read(offset, length)` fetches more
 * as the parser asks for it, in 4 KB blocks.
 */
export async function loadBinaryInfo(head, read) {
  const size = FLASH_SECTOR_SIZE;
  const cache = new Map();
  for (let round = 0; ; round++) {
    const missing = new Set();
    const readAt = (offset, length) => {
      if (offset + length > MAX_FLASH_WINDOW) return null;
      const out = new Uint8Array(length);
      let ok = true;
      for (let done = 0; done < length;) {
        const at = offset + done;
        const block = Math.floor(at / size);
        const n = Math.min(length - done, size - (at % size));
        const held = cache.get(block);
        if (held) out.set(held.subarray(at % size, (at % size) + n), done);
        else { missing.add(block); ok = false; }
        done += n;
      }
      return ok ? out : null;
    };
    const info = parseBinaryInfo(head, { readAt });
    if (!missing.size || round >= 8 || cache.size >= 64) return info;
    for (const block of missing) cache.set(block, await read(block * size, size));
  }
}

/**
 * Stack pointer and reset vector of the program in flash. RP2040 images built with the pico-sdk
 * start with the 256-byte second-stage bootloader, so the vector table is at 0x100 there.
 */
export function readVectors(head, chip) {
  const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const at = (offset) => ({ offset, sp: dv.getUint32(offset, true), reset: dv.getUint32(offset + 4, true) });
  const plausible = (v) => v.sp >= 0x20000000 && v.sp <= 0x20082000 && (v.reset >>> 24) === 0x10;
  const order = chip === 'RP2040' && head.length >= 0x108 ? [at(0x100), at(0)] : [at(0)];
  const v = order.find(plausible) ?? order[0];
  return { ...v, spInRam: v.sp >= 0x20000000 && v.sp <= 0x20082000, resetInFlash: (v.reset >>> 24) === 0x10 };
}

// ---------------------------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------------------------

/** Find the PICOBOOT vendor interface (class 0xFF, subclass 0, protocol 0) with bulk IN and OUT. */
export function findPicobootInterface(device) {
  const configs = device?.configurations ?? [];
  for (const cfg of configs) {
    for (const iface of cfg.interfaces ?? []) {
      const alt = iface.alternates?.[0];
      if (!alt || alt.interfaceClass !== 0xff || alt.interfaceSubclass !== 0x00 || alt.interfaceProtocol !== 0x00) continue;
      const outEp = alt.endpoints?.find((e) => e.direction === 'out' && e.type === 'bulk');
      const inEp = alt.endpoints?.find((e) => e.direction === 'in' && e.type === 'bulk');
      if (outEp && inEp) {
        return {
          configurationValue: cfg.configurationValue,
          interfaceNumber: iface.interfaceNumber,
          outEndpoint: outEp.endpointNumber,
          inEndpoint: inEp.endpointNumber,
        };
      }
    }
  }
  return null;
}

const toBytes = (dataView) => (dataView ? new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength) : new Uint8Array(0));

export class PicobootConnection {
  /**
   * @param {object} device WebUSB USBDevice (or a fake with the same methods)
   * @param {{interfaceNumber:number, outEndpoint:number, inEndpoint:number, configurationValue?:number}} iface
   */
  constructor(device, iface) {
    this.device = device;
    this.iface = iface;
    this.token = 1;
    this.claimed = false;
  }

  nextToken() {
    const t = this.token;
    this.token = (this.token + 1) >>> 0 || 1;
    return t;
  }

  async open() {
    if (!this.device.opened) await this.device.open();
    if (this.device.configuration === null) await this.device.selectConfiguration(this.iface.configurationValue ?? 1);
    await this.device.claimInterface(this.iface.interfaceNumber);
    this.claimed = true;
  }

  async close() {
    if (!this.claimed) return;
    this.claimed = false;
    try { await this.device.releaseInterface(this.iface.interfaceNumber); } catch (e) { /* already gone */ }
  }

  /** Vendor control request 0x41: resets the PICOBOOT interface state. */
  async resetInterface() {
    const r = await this.device.controlTransferOut({
      requestType: 'vendor',
      recipient: 'interface',
      request: PICOBOOT_RESET_REQUEST,
      value: 0,
      index: this.iface.interfaceNumber,
    });
    if (r && r.status && r.status !== 'ok') throw new PicobootError(`Interface reset failed: ${r.status}`);
  }

  async bulkOut(bytes) {
    const r = await this.device.transferOut(this.iface.outEndpoint, bytes);
    if (r.status !== 'ok') throw new PicobootError(`Bulk OUT failed: ${r.status}`);
  }

  async bulkIn(length) {
    const r = await this.device.transferIn(this.iface.inEndpoint, length);
    if (r.status !== 'ok') throw new PicobootError(`Bulk IN failed: ${r.status}`);
    return toBytes(r.data);
  }

  /**
   * Run one PICOBOOT command: command packet, optional data phase, then the zero-length ACK.
   * Device-to-host commands (bCmdId bit 7) return the IN data; host-to-device commands take `out`.
   */
  async execute(cmd, { out = null } = {}) {
    const isIn = (cmd.cmdId & 0x80) !== 0;
    await this.bulkOut(encodeCommand({ ...cmd, token: this.nextToken() }));
    let data = null;
    if (cmd.transferLength > 0) {
      if (isIn) {
        data = await this.bulkIn(cmd.transferLength);
      } else {
        if (!out || out.length !== cmd.transferLength) throw new PicobootError('Data phase length does not match command');
        await this.bulkOut(out);
      }
    }
    if (isIn) await this.bulkOut(new Uint8Array(0)); // host ACKs device-to-host data
    else await this.bulkIn(0); // device ACKs host-to-device / no-data commands
    return data;
  }

  exclusiveAccess(mode = PICOBOOT_EXCLUSIVE.EXCLUSIVE) {
    return this.execute({ cmdId: PICOBOOT_CMD.EXCLUSIVE_ACCESS, cmdSize: 1, args: exclusiveArgs(mode) });
  }

  exitXip() {
    return this.execute({ cmdId: PICOBOOT_CMD.EXIT_XIP, cmdSize: 0 });
  }

  enterCmdXip() {
    return this.execute({ cmdId: PICOBOOT_CMD.ENTER_CMD_XIP, cmdSize: 0 });
  }

  flashErase(address, size) {
    return this.execute({ cmdId: PICOBOOT_CMD.FLASH_ERASE, args: rangeArgs(address, size) });
  }

  read(address, size) {
    return this.execute({ cmdId: PICOBOOT_CMD.READ, transferLength: size, args: rangeArgs(address, size) });
  }

  write(address, bytes) {
    return this.execute({ cmdId: PICOBOOT_CMD.WRITE, transferLength: bytes.length, args: rangeArgs(address, bytes.length) }, { out: bytes });
  }

  /**
   * Reboot. The device disconnects, so the ACK may fail; that is reported as success.
   * RP2040: REBOOT (pc/sp/delay). RP2350: REBOOT2 (flags select normal or BOOTSEL).
   */
  async reboot(chip, target = 'app') {
    const cmd = chip === 'RP2350'
      ? { cmdId: PICOBOOT_CMD.REBOOT2, args: reboot2Args({ flags: target === 'bootsel' ? REBOOT2_TYPE_BOOTSEL : REBOOT2_TYPE_NORMAL, delayMs: 100 }) }
      : { cmdId: PICOBOOT_CMD.REBOOT, args: rebootArgs({ pc: 0, sp: 0, delayMs: 100 }) };
    try {
      await this.execute(cmd);
    } catch (e) {
      // Expected once the chip resets: the ACK transfer fails with a disconnect. The caller
      // must re-scan for the device rather than trust this call.
      return { disconnectedAfterCommand: true, reason: e.message };
    }
    return { disconnectedAfterCommand: false };
  }
}

// ---------------------------------------------------------------------------------------------
// Flash jobs (offsets are from XIP_BASE; `conn` is a PicobootConnection)
// ---------------------------------------------------------------------------------------------

const ERASE_STEP = 64 * 1024;

/** Read `length` bytes at flash offset `offset` in READ_CHUNK_SIZE pieces. */
export async function readFlash(conn, offset, length, onProgress) {
  const out = new Uint8Array(length);
  for (let done = 0; done < length; done += READ_CHUNK_SIZE) {
    const n = Math.min(READ_CHUNK_SIZE, length - done);
    const part = await conn.read(XIP_BASE + offset + done, n);
    if (!part || part.length !== n) throw new PicobootError(`Short read at 0x${(offset + done).toString(16)}: got ${part?.length ?? 0} of ${n}`);
    out.set(part, done);
    onProgress?.(done + n, length);
  }
  return out;
}

/**
 * Flash size from address wrap-around, as picotool guesses it: smaller flash repeats through the
 * XIP window, so the first two pages show up again. Returns 0 when it cannot tell (blank flash).
 */
export async function detectFlashSize(conn) {
  const length = 2 * FLASH_PAGE_SIZE;
  const same = (a, b) => a.every((v, i) => v === b[i]);
  const first = await readFlash(conn, 0, length);
  if (same(first.subarray(0, FLASH_PAGE_SIZE), first.subarray(FLASH_PAGE_SIZE))) return 0;
  let size = MAX_FLASH_WINDOW / 2;
  for (; size >= 16 * FLASH_PAGE_SIZE; size /= 2) {
    if (!same(await readFlash(conn, size, length), first)) break;
  }
  return size * 2;
}

/** A range widened to whole 4 KB sectors. */
export function sectorRange(offset, length) {
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length <= 0) throw new PicobootError('Enter an offset and a length greater than zero');
  const start = Math.floor(offset / FLASH_SECTOR_SIZE) * FLASH_SECTOR_SIZE;
  const size = Math.ceil((offset + length) / FLASH_SECTOR_SIZE) * FLASH_SECTOR_SIZE - start;
  if (start + size > MAX_FLASH_WINDOW) throw new PicobootError('Range runs past 16 MB');
  return { start, size };
}

/** Run a job that needs flash in command mode, then put XIP back even when it fails. */
async function outsideXip(conn, onWarn, job) {
  try {
    await conn.exitXip();
    await job();
  } finally {
    try { await conn.enterCmdXip(); } catch (e) { onWarn?.(`Could not restore XIP mode: ${e.message}`); }
  }
}

async function eraseRanges(conn, ranges, onProgress) {
  const total = ranges.reduce((n, r) => n + r.size, 0);
  let done = 0;
  onProgress?.(0, total);
  for (const r of ranges) {
    for (let at = 0; at < r.size; at += ERASE_STEP) {
      const n = Math.min(ERASE_STEP, r.size - at);
      await conn.flashErase(XIP_BASE + r.start + at, n);
      done += n;
      onProgress?.(done, total);
    }
  }
}

export function eraseFlash(conn, ranges, { onProgress, onWarn } = {}) {
  return outsideXip(conn, onWarn, () => eraseRanges(conn, ranges, onProgress));
}

/** Erase the sectors of a plan and program its pages. */
export function programFlash(conn, plan, { onErase, onProgram, onWarn } = {}) {
  return outsideXip(conn, onWarn, async () => {
    await eraseRanges(conn, plan.erases, onErase);
    let done = 0;
    onProgram?.(0, plan.writeBytes);
    for (const w of plan.writes) {
      for (let at = 0; at < w.data.length; at += WRITE_CHUNK_SIZE) {
        const part = w.data.subarray(at, Math.min(at + WRITE_CHUNK_SIZE, w.data.length));
        await conn.write(XIP_BASE + w.offset + at, part);
        done += part.length;
        onProgram?.(done, plan.writeBytes);
      }
    }
  });
}

/** Compare flash with segments. Returns { total, mismatches, first } (first = flash offset or -1). */
export async function compareFlash(conn, segments, onProgress) {
  const total = segments.reduce((n, s) => n + s.data.length, 0);
  let before = 0;
  let mismatches = 0;
  let first = -1;
  for (const s of segments) {
    const back = await readFlash(conn, s.offset, s.data.length, (done) => onProgress?.(before + done, total));
    for (let i = 0; i < s.data.length; i++) {
      if (back[i] !== s.data[i]) { mismatches++; if (first < 0) first = s.offset + i; }
    }
    before += s.data.length;
  }
  return { total, mismatches, first };
}

/** Parse "0x1000" or "4096" (decimal). Returns null when invalid. */
export function parseNum(s) {
  const t = String(s).trim();
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t.slice(2), 16);
  return /^\d+$/.test(t) ? parseInt(t, 10) : null;
}
