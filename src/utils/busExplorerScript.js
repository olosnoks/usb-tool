/**
 * Bus Pirate terminal syntax for the Bus Explorer's command line:
 *   [ 0xD0 0x75 [ 0xD1 r ]      start, write, repeated start, read, stop
 *   [ 0x9F r:3 ]                CS low, write 9F, read 3, CS high
 * [ ] start/stop (CS in SPI), numbers (0x.., 0b.., decimal; n:count repeats),
 * r or r:count reads, % or %:ms delays. Commas and spaces separate.
 */

const MAX_BYTES = 4096;
const TOKEN = /(\[|\])|(r(?::(\d+))?)(?![0-9a-z])|(%(?::(\d+))?)|((?:0x[0-9a-f]+|0b[01]+|\d+)(?![0-9a-z]))(?::(\d+))?|([\s,]+)/iy;

export function parseBusScript(text) {
  const src = String(text ?? '');
  const ops = [];
  let total = 0;
  const count = (raw, at) => {
    const n = raw === undefined ? 1 : Number(raw);
    total += n;
    if (n < 1 || total > MAX_BYTES) throw new Error(`Position ${at}: counts must be 1 or more, ${MAX_BYTES} bytes in total at most.`);
    return n;
  };
  let i = 0;
  while (i < src.length) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(src);
    if (!m) {
      const word = src.slice(i).split(/[\s,[\]]/)[0];
      throw new Error(`Position ${i + 1}: "${word.slice(0, 12)}" is not [ ] r % or a byte.`);
    }
    const last = ops[ops.length - 1];
    if (m[1]) ops.push({ t: m[1] === '[' ? 'start' : 'stop' });
    else if (m[2]) {
      const n = count(m[3], i + 1);
      // One read per run, so I2C only NACKs the final byte.
      if (last?.t === 'read') last.n += n; else ops.push({ t: 'read', n });
    } else if (m[4]) ops.push({ t: 'delay', ms: Math.min(5000, Number(m[5] ?? 1)) });
    else if (m[6]) {
      const value = Number(m[6]);
      if (value > 0xff) throw new Error(`Position ${i + 1}: ${m[6]} does not fit in one byte.`);
      const bytes = new Array(count(m[7], i + 1)).fill(value);
      if (last?.t === 'write') last.bytes.push(...bytes); else ops.push({ t: 'write', bytes });
    }
    i = TOKEN.lastIndex;
  }
  if (!ops.length) throw new Error('Type a command such as [0xD0 0x75 [0xD1 r].');
  return ops;
}

/** 25-series opcodes: name, and whether it changes the chip. */
export const SPI_OPCODES = {
  0x01: ['Write status register', true], 0x02: ['Page program', true], 0x03: ['Read data', false],
  0x04: ['Write disable', false], 0x05: ['Read status 1', false], 0x06: ['Write enable', false],
  0x0b: ['Fast read', false], 0x11: ['Write status 3', true], 0x12: ['Page program (4-byte)', true],
  0x13: ['Read data (4-byte)', false], 0x15: ['Read status 3', false], 0x20: ['Sector erase 4 KB', true],
  0x21: ['Sector erase (4-byte)', true], 0x31: ['Write status 2', true], 0x35: ['Read status 2', false],
  0x52: ['Block erase 32 KB', true], 0x5a: ['Read SFDP', false], 0x60: ['Chip erase', true],
  0x90: ['Manufacturer / device ID', false], 0x9f: ['Read JEDEC ID', false], 0xab: ['Release power-down', false],
  0xb7: ['Enter 4-byte mode', false], 0xb9: ['Power down', false], 0xc7: ['Chip erase', true],
  0xd8: ['Block erase 64 KB', true], 0xdc: ['Block erase (4-byte)', true], 0xe9: ['Exit 4-byte mode', false]
};

export const spiOpcode = (byte) => (SPI_OPCODES[byte] ? { name: SPI_OPCODES[byte][0], destructive: SPI_OPCODES[byte][1] } : null);

/** "9F 00 00", "0x9F,0x00" or "9F0000" -> bytes; the error names the position. */
export function parseHexBytes(text) {
  const src = String(text ?? '');
  const out = [];
  const re = /(?:0x)?([0-9a-f]+)|([\s,]+)|([^\s,]+)/gi;
  let m;
  while ((m = re.exec(src))) {
    if (m[3] !== undefined || (m[1] && m[1].length % 2)) {
      throw new Error(`Position ${m.index + 1}: "${m[0].slice(0, 12)}" is not whole hex bytes, e.g. 9F 00 00 00.`);
    }
    if (m[1]) for (let i = 0; i < m[1].length; i += 2) out.push(parseInt(m[1].slice(i, i + 2), 16));
  }
  if (!out.length) throw new Error('Enter at least one hex byte, e.g. 9F 00 00 00.');
  return out;
}

/** Why a parsed script needs a confirmation before it runs, or ''. */
export function scriptWriteRisk(ops, bus) {
  let frame = null; // bytes written since the last start
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.t === 'start') frame = [];
    else if (op.t === 'write') {
      if (bus === 'spi') {
        const risky = (!frame || !frame.length) && spiOpcode(op.bytes[0])?.destructive;
        if (risky) return `${spiOpcode(op.bytes[0]).name} (opcode 0x${op.bytes[0].toString(16).toUpperCase().padStart(2, '0')})`;
      }
      (frame ||= []).push(...op.bytes);
      // I2C: address + register + data, not followed by a repeated start and read.
      if (bus === 'i2c' && !(frame[0] & 1) && frame.length >= 3 && ops[i + 1]?.t !== 'start') {
        return `an I2C write to 0x${(frame[0] >> 1).toString(16).toUpperCase().padStart(2, '0')}`;
      }
    } else if (op.t === 'stop') frame = null;
  }
  return '';
}
