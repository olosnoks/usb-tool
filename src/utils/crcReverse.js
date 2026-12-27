/**
 * CRC reverse-engineering & checksum catalogue: public API for the workbench and tests.
 * Everything runs offline. Parameters come from the RevEng catalogue (see crcReverse/catalogue.js).
 */
import { CRC_CATALOGUE, CRC_ALIASES, findCrcModel } from './crcReverse/catalogue.js';
import { crcOf, hexOf } from './crcReverse/engine.js';
import { SIMPLE_SUMS } from './crcReverse/sums.js';

export { CRC_CATALOGUE, CRC_ALIASES, findCrcModel, SIMPLE_SUMS };
export { generateC, cName } from './crcReverse/codegen.js';
export { reverseCrc, locateCrc, revengString, solveInitXorout, KNOWN_POLYS_32 } from './crcReverse/solver.js';
export { crcOf, crcNum, crcBig, residueOf, hexOf } from './crcReverse/engine.js';

/**
 * Strict hex parser. Bytes may be run together or separated by spaces, commas, ; : - _ and may
 * carry 0x or \\x prefixes. A lone digit is one byte; any other odd-length group is an error
 * (silently re-pairing digits would compute the CRC of different data).
 */
export function parseHex(text) {
  const source = String(text ?? '');
  const out = [];
  const re = /(?:0x|\\x)?([^\s,;:_\-\\]+)/gi;
  let m;
  while ((m = re.exec(source))) {
    const group = m[1];
    const at = m.index + m[0].length - group.length;
    const bad = group.search(/[^0-9a-f]/i);
    if (bad >= 0) throw new Error(`Invalid hex character "${group[bad]}" at position ${at + bad + 1}`);
    if (group.length === 1) out.push(parseInt(group, 16));
    else if (group.length % 2) throw new Error(`Odd number of hex digits in "${group.slice(0, 16)}" at position ${at + 1}`);
    else for (let i = 0; i < group.length; i += 2) out.push(parseInt(group.slice(i, i + 2), 16));
  }
  return Uint8Array.from(out);
}

/**
 * Bytes from user text.
 * @param {string} text
 * @param {'hex'|'ascii'} mode
 */
export function bytesFromInput(text, mode = 'hex') {
  if (mode === 'ascii') return new TextEncoder().encode(String(text ?? ''));
  return parseHex(text);
}

/** Integer value of big-endian bytes (empty input gives 0n). */
export function bytesToBigInt(bytes) {
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  return v;
}

/**
 * Parse one sample per line.
 *  - 'tail': the line is a whole frame; its last `tailBytes` bytes are the stored checksum.
 *  - 'separate': the line is `payloadHex:checksumHex`.
 * @returns {{samples: Array<{payload: Uint8Array, checksum: Uint8Array, line: number}>, errors: string[]}}
 */
export function parseSampleText(text, { layout = 'tail', tailBytes = 2 } = {}) {
  const samples = [];
  const errors = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) return;
      try {
        if (layout === 'separate') {
          const parts = line.split(':');
          if (parts.length !== 2) throw new Error('expected payload:checksum');
          const payload = parseHex(parts[0]);
          const checksum = parseHex(parts[1]);
          if (!payload.length) throw new Error('empty payload');
          if (!checksum.length) throw new Error('empty checksum');
          samples.push({ payload, checksum, line: i + 1 });
        } else {
          const frame = parseHex(line);
          if (frame.length <= tailBytes) throw new Error(`frame is ${frame.length} byte(s), needs more than ${tailBytes}`);
          const cut = frame.length - tailBytes;
          samples.push({ payload: frame.slice(0, cut), checksum: frame.slice(cut), line: i + 1 });
        }
      } catch (e) {
        errors.push(`line ${i + 1}: ${e.message}`);
      }
    });
  const sizes = new Set(samples.map((s) => s.checksum.length));
  if (sizes.size > 1) errors.push('The checksum field must be the same length in every sample.');
  return { samples, errors };
}

/**
 * Every catalogue CRC and simple sum of `bytes`.
 * @returns {Array<{family: 'CRC'|'Sum', name: string, width: number, value: bigint, hex: string}>}
 */
export function allChecksums(bytes) {
  const out = [];
  for (const m of CRC_CATALOGUE) {
    const value = crcOf(bytes, m);
    out.push({ family: 'CRC', name: m.name, width: m.width, value, hex: hexOf(value, m.width) });
  }
  for (const s of SIMPLE_SUMS) {
    const value = BigInt(s.fn(bytes));
    out.push({ family: 'Sum', name: s.name, width: s.width, value, hex: hexOf(value, s.width) });
  }
  return out;
}

/** The bytes of a value as sent on a wire, most ('be') or least ('le') significant byte first. */
export function wireBytes(value, width, order = 'be') {
  const out = [];
  for (let i = Math.ceil(width / 8) - 1; i >= 0; i--) out.push(Number((value >> BigInt(8 * i)) & 0xffn));
  return Uint8Array.from(order === 'le' ? out.reverse() : out);
}

/**
 * Filter a checksum list by `expectedText` (hex). `matches` read it as a big-endian integer;
 * `swapped` are the ones that match only when the bytes are read the other way round.
 * @returns {{expected: bigint|null, matches: Array, swapped: Array}}
 */
export function matchExpected(list, expectedText) {
  const bytes = parseHex(expectedText);
  if (!bytes.length) return { expected: null, matches: [], swapped: [] };
  const expected = bytesToBigInt(bytes);
  const little = bytesToBigInt(Uint8Array.from(bytes).reverse());
  return {
    expected,
    matches: list.filter((c) => c.value === expected),
    // Little-endian only makes sense for a field as long as the checksum itself.
    swapped: list.filter((c) => c.value !== expected && c.value === little && bytes.length === Math.ceil(c.width / 8)),
  };
}

/** Rocksoft parameters typed by the user (width decimal, the rest hex). Throws with the field name. */
export function parseModel({ width, poly, init, refin, refout, xorout }) {
  const w = Number(String(width).trim());
  if (!Number.isInteger(w) || w < 1 || w > 64) throw new Error('Width must be a whole number from 1 to 64.');
  const field = (name, text) => {
    const clean = String(text ?? '').trim().replace(/^0x/i, '');
    if (!/^[0-9a-f]+$/i.test(clean)) throw new Error(`${name} must be a hex number.`);
    const v = BigInt(`0x${clean}`);
    if (v >> BigInt(w)) throw new Error(`${name} does not fit in ${w} bits.`);
    return v;
  };
  return { width: w, poly: field('Poly', poly), init: field('Init', init), xorout: field('XorOut', xorout), refin: !!refin, refout: !!refout };
}
