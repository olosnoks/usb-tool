/**
 * dfuImage.js — firmware files for the DFU flasher: .dfu (DFU suffix, DfuSe
 * container), .bin, Intel HEX and ELF, turned into a list of segments, plus the
 * pure planning that maps segments onto a DfuSe memory map. No device access.
 */
import { dfuCrc32, parseDfuSuffix, parseDfuSeImage, planDfuseErase } from './dfuDriver';
import { parseElf } from './cortexDebug';

export const DEFAULT_TARGET_ADDRESS = 0x08000000;
export const MAX_FILE_BYTES = 64 * 1024 * 1024;

export const hex = (n, width = 0) => '0x' + (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
export const addr = (n) => hex(n, 8);
export const id4 = (n) => (typeof n === 'number' ? n.toString(16).padStart(4, '0') : '????');
export const fmtSize = (n) => {
  if (n >= 1048576 && n % 1048576 === 0) return `${n / 1048576} MB`;
  if (n >= 1024) return `${Number((n / 1024).toFixed(n % 1024 ? 1 : 0))} KB`;
  return `${n} B`;
};

/** Parse a typed hex address ("0x08000000" or "08000000"); null when it is not one. */
export function parseAddress(text) {
  const t = String(text ?? '').trim().replace(/^0x/i, '');
  return /^[0-9a-f]{1,8}$/i.test(t) ? parseInt(t, 16) >>> 0 : null;
}

/** Join address-sorted chunks that touch into contiguous segments. */
function mergeChunks(chunks) {
  const sorted = [...chunks].sort((a, b) => a.address - b.address);
  const groups = [];
  for (const c of sorted) {
    const g = groups[groups.length - 1];
    if (g && c.address < g.end) throw new Error(`Overlapping data at ${addr(c.address)}.`);
    if (g && c.address === g.end) {
      g.parts.push(c.data);
      g.end += c.data.length;
    } else {
      groups.push({ address: c.address, end: c.address + c.data.length, parts: [c.data] });
    }
  }
  return groups.map((g) => {
    const data = new Uint8Array(g.end - g.address);
    let at = 0;
    for (const p of g.parts) {
      data.set(p, at);
      at += p.length;
    }
    return { address: g.address, data };
  });
}

/** Strict Intel HEX reader: every error names its line. Gaps stay gaps. */
export function parseHexSegments(text) {
  const chunks = [];
  let upper = 0;
  let ended = false;
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length && !ended; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const fail = (why) => {
      throw new Error(`Intel HEX line ${i + 1}: ${why}`);
    };
    if (line[0] !== ':') fail('does not start with ":".');
    if (!/^:(?:[0-9a-fA-F]{2}){5,}$/.test(line)) fail('is not a whole number of hex byte pairs.');
    const bytes = Uint8Array.from(line.slice(1).match(/../g), (h) => parseInt(h, 16));
    if (bytes.length !== bytes[0] + 5) fail(`says ${bytes[0]} data bytes but carries ${bytes.length - 5}.`);
    if (bytes.reduce((a, b) => a + b, 0) & 0xff) fail('checksum mismatch.');
    const offset = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    const data = bytes.subarray(4, bytes.length - 1);
    if (type === 0x00 && data.length) chunks.push({ address: (upper + offset) >>> 0, data });
    else if (type === 0x01) ended = true;
    else if (type === 0x02) upper = ((data[0] << 8) | data[1]) * 16;
    else if (type === 0x04) upper = ((data[0] << 8) | data[1]) * 65536;
  }
  if (!ended) throw new Error('Intel HEX has no end-of-file record: the file is truncated.');
  if (!chunks.length) throw new Error('Intel HEX has no data records.');
  return mergeChunks(chunks);
}

/** Loadable (PT_LOAD) bytes of a 32-bit ELF at their physical (flash) addresses. */
export function parseElfSegments(bytes) {
  let elf;
  try {
    elf = parseElf(bytes);
  } catch (err) {
    throw new Error(err instanceof RangeError ? 'ELF file is truncated or malformed.' : err.message);
  }
  const chunks = [];
  for (const s of elf.segments) {
    if (s.type !== 1 || !s.filesz) continue;
    if (s.offset + s.filesz > bytes.length) {
      throw new Error(`ELF segment at offset ${hex(s.offset)} runs past the end of the file.`);
    }
    chunks.push({ address: s.paddr >>> 0, data: bytes.subarray(s.offset, s.offset + s.filesz) });
  }
  if (!chunks.length) throw new Error('ELF file has no loadable segments.');
  return mergeChunks(chunks);
}

/**
 * Read a firmware file. Returns
 * { name, fileSize, kind, suffix, segments: [{ address|null, data, alternate?, targetName? }] }
 * where a null address means "a raw image: you choose where it goes".
 */
export function loadFirmware(name, input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (!bytes.length) throw new Error('The file is empty.');
  if (bytes.length > MAX_FILE_BYTES) throw new Error('Files over 64 MB are not firmware images this tool can load.');
  const none = { present: false, valid: false };
  const base = { name, fileSize: bytes.length, suffix: none };

  if (/\.(hex|ihex)$/i.test(name)) {
    return { ...base, kind: 'hex', segments: parseHexSegments(new TextDecoder().decode(bytes)) };
  }
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { ...base, kind: 'elf', segments: parseElfSegments(bytes) };
  }
  const suffix = parseDfuSuffix(bytes);
  const payload = suffix.present ? suffix.payload : bytes;
  const dfuse = parseDfuSeImage(payload);
  if (dfuse.isDfuSe) {
    const segments = dfuse.targets.flatMap((t) =>
      t.elements.map((e) => ({ ...e, alternate: t.alternate, targetName: t.name }))
    );
    if (!segments.length) throw new Error('This DfuSe file holds no data elements.');
    return { ...base, suffix, kind: 'dfuse', segments };
  }
  if (!payload.length) throw new Error('The file holds a DFU suffix and no data.');
  return { ...base, suffix, kind: suffix.present ? 'dfu' : 'bin', segments: [{ address: null, data: payload }] };
}

/** Kinds whose single segment may be moved by typing another target address. */
export const isRelocatable = (fw) => Boolean(fw) && fw.segments.length === 1 && ['bin', 'dfu', 'hex'].includes(fw.kind);

/**
 * Give every segment an address and an alt-setting.
 * `override` is the typed target address ('' = use the default).
 */
export function resolveElements(fw, { override = '', alternates = [], selected = null } = {}) {
  if (!fw) return [];
  return fw.segments.map((s) => {
    let address = s.address;
    if (isRelocatable(fw)) {
      if (String(override).trim()) {
        address = parseAddress(override);
        if (address === null) throw new Error(`"${override}" is not a hex address.`);
      } else {
        address = s.address ?? selected?.region?.start ?? DEFAULT_TARGET_ADDRESS;
      }
    } else if (address === null) {
      address = selected?.region?.start ?? DEFAULT_TARGET_ADDRESS;
    }
    let alt = selected;
    if (s.alternate !== undefined && alternates.length) {
      alt = alternates.find((a) => a.alternate === s.alternate);
      if (!alt) throw new Error(`The file targets alt setting ${s.alternate}, which this device does not have.`);
    }
    return { address, data: s.data, alt, alternate: alt?.alternate ?? s.alternate ?? null };
  });
}

/**
 * Check every element against its memory map before anything is erased.
 * Returns [{ alternate, sector }] that a download would erase; throws on the
 * first element that does not fit.
 */
export function planDownload(elements) {
  const seen = new Set();
  const out = [];
  for (const el of elements) {
    const layout = el.alt?.region?.sectors;
    if (!layout) continue;
    for (const sector of planDfuseErase(layout, el.address, el.data.length)) {
      const key = `${el.alternate}:${sector.start}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ alternate: el.alternate, sector });
    }
  }
  return out;
}

/** A plausible Cortex-M vector table at the start of `data`, or null. */
export function cortexVectors(data, address) {
  if (!data || data.length < 8) return null;
  const dv = new DataView(data.buffer, data.byteOffset, 8);
  const sp = dv.getUint32(0, true);
  const reset = dv.getUint32(4, true);
  const inRam = (sp >= 0x20000000 && sp <= 0x40000000) || (sp >= 0x10000000 && sp < 0x10100000);
  const target = (reset & ~1) >>> 0;
  if (!inRam || sp % 4 || !(reset & 1) || target < address || target >= address + data.length) return null;
  return { sp, reset };
}

/** CRC-32 (the usual, inverted form) of a byte range, for display. */
export const crc32 = (data) => (dfuCrc32(data) ^ 0xffffffff) >>> 0;
