/**
 * C source for one Rocksoft CRC model (width 1..64), bit-by-bit or table-driven.
 */
import { bigModel, crcOf, hexOf, reflectBig } from './engine.js';

const CHECK = new TextEncoder().encode('123456789');

/** C identifier for a model name: "CRC-16/MODBUS" gives crc16_modbus. */
export function cName(name) {
  const slug = String(name || '').toLowerCase().replace(/^crc-?/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return slug ? `crc${slug}` : 'crc_custom';
}

function tableFor(m, bits) {
  const W = BigInt(m.width);
  const T = BigInt(bits);
  const mask = (1n << T) - 1n;
  const poly = m.refin ? reflectBig(m.poly, m.width) : (m.poly << (T - W)) & mask;
  return Array.from({ length: 256 }, (_, i) => {
    let r = m.refin ? BigInt(i) : (BigInt(i) << (T - 8n)) & mask;
    for (let k = 0; k < 8; k++) {
      if (m.refin) r = r & 1n ? (r >> 1n) ^ poly : r >> 1n;
      else r = r & (1n << (T - 1n)) ? ((r << 1n) ^ poly) & mask : (r << 1n) & mask;
    }
    return r;
  });
}

/**
 * @param {object} model width, poly, init, refin, refout, xorout
 * @param {{name?: string, table?: boolean}} [opts]
 * @returns {string} a self-contained C99 translation unit
 */
export function generateC(model, { name, table = false } = {}) {
  const m = bigModel(model);
  const w = m.width;
  const bits = w <= 8 ? 8 : w <= 16 ? 16 : w <= 32 ? 32 : 64;
  const type = `uint${bits}_t`;
  const suffix = bits === 64 ? 'ULL' : bits === 32 ? 'UL' : 'u';
  const lit = (v, width = w) => `0x${hexOf(v, width).toUpperCase()}${suffix}`;
  const fn = cName(name);
  const mask = lit((1n << BigInt(w)) - 1n);
  const reflected = table && m.refin; // the table algorithm then keeps the register reflected
  const needsReflect = table ? m.refin !== m.refout : m.refin || m.refout;
  const hex = (v) => `0x${hexOf(v, w)}`;
  const out = [
    `/* ${name || 'Custom CRC'}: width=${w} poly=${hex(m.poly)} init=${hex(m.init)} refin=${m.refin}`,
    ` * refout=${m.refout} xorout=${hex(m.xorout)}. ${fn}("123456789", 9) == ${hex(crcOf(CHECK, m))} */`,
    '#include <stddef.h>',
    '#include <stdint.h>',
    '',
  ];
  if (needsReflect) {
    out.push(
      'static uint64_t reflect_bits(uint64_t value, unsigned bits)',
      '{',
      '    uint64_t out = 0;',
      '    for (unsigned i = 0; i < bits; i++)',
      '        out = (out << 1) | ((value >> i) & 1u);',
      '    return out;',
      '}',
      '',
    );
  }
  if (table) {
    const perLine = bits === 64 ? 3 : bits === 32 ? 6 : 8;
    const entries = tableFor(m, bits).map((v) => lit(v, bits));
    out.push(`static const ${type} ${fn}_table[256] = {`);
    for (let i = 0; i < 256; i += perLine) out.push(`    ${entries.slice(i, i + perLine).join(', ')},`);
    out.push('};', '');
  }
  out.push(`${type} ${fn}(const uint8_t *data, size_t len)`, '{');
  if (!table) {
    out.push(
      `    ${type} crc = ${lit(m.init)};`,
      '    for (size_t i = 0; i < len; i++) {',
      `        uint8_t byte = ${m.refin ? '(uint8_t)reflect_bits(data[i], 8)' : 'data[i]'};`,
      '        for (int bit = 7; bit >= 0; bit--) {',
      `            unsigned feedback = (unsigned)((crc >> ${w - 1}) ^ (byte >> bit)) & 1u;`,
      `            crc = (${type})(crc << 1);`,
      '            if (feedback)',
      `                crc ^= ${lit(m.poly)};`,
      '        }',
      '    }',
      `    crc &= ${mask};`,
    );
  } else if (reflected) {
    out.push(
      `    ${type} crc = ${lit(reflectBig(m.init, w))};`,
      '    for (size_t i = 0; i < len; i++)',
      bits === 8
        ? `        crc = ${fn}_table[(uint8_t)(crc ^ data[i])];`
        : `        crc = (${type})(${fn}_table[(uint8_t)(crc ^ data[i])] ^ (crc >> 8));`,
    );
  } else {
    const shift = bits - w;
    out.push(
      `    ${type} crc = ${lit((m.init << BigInt(shift)), bits)};`,
      '    for (size_t i = 0; i < len; i++)',
      bits === 8
        ? `        crc = ${fn}_table[(uint8_t)(crc ^ data[i])];`
        : `        crc = (${type})(${fn}_table[(uint8_t)((crc >> ${bits - 8}) ^ data[i])] ^ (crc << 8));`,
    );
    if (shift) out.push(`    crc >>= ${shift};`);
  }
  if (table ? m.refin !== m.refout : m.refout) out.push(`    crc = (${type})reflect_bits(crc, ${w});`);
  out.push(`    return (${type})(crc ^ ${lit(m.xorout)});`, '}', '');
  return out.join('\n');
}
