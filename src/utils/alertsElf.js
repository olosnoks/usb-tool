/**
 * Minimal little-endian ELF32 / ELF64 symbol table reader, enough to name the
 * addresses in a crash dump. Function names only (no DWARF line numbers).
 */
const SHT_SYMTAB = 2;
const STT_FUNC = 2;
const EM_ARM = 40;

export function parseElfSymbols(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const need = (offset, length, what) => {
    if (offset < 0 || offset + length > bytes.length) throw new Error(`Truncated ELF: ${what} at byte ${offset} is past the end of the file (${bytes.length} bytes).`);
  };
  if (bytes.length < 52 || bytes[0] !== 0x7f || bytes[1] !== 0x45 || bytes[2] !== 0x4c || bytes[3] !== 0x46) {
    throw new Error('Not an ELF file: the magic bytes at offset 0 do not match. Load the .elf from your build folder, not the .bin.');
  }
  const wide = bytes[4] === 2;
  if (bytes[4] !== 1 && !wide) throw new Error(`Unknown ELF class ${bytes[4]} at offset 4.`);
  if (bytes[5] !== 1) throw new Error('Big-endian ELF files are not supported (offset 5).');
  if (wide) need(0, 64, 'header');
  const u16 = (o) => view.getUint16(o, true);
  const u32 = (o) => view.getUint32(o, true);
  const word = (o) => (wide ? Number(view.getBigUint64(o, true)) : u32(o));

  const machine = u16(18);
  const shoff = word(wide ? 40 : 32);
  const shentsize = u16(wide ? 58 : 46);
  const shnum = u16(wide ? 60 : 48);
  if (!shoff || !shnum) throw new Error('This ELF has no section headers, so it has no symbol table.');
  need(shoff, shnum * shentsize, 'section header table');

  const section = (i) => {
    const o = shoff + i * shentsize;
    return {
      type: u32(o + 4),
      offset: word(o + (wide ? 24 : 16)),
      size: word(o + (wide ? 32 : 20)),
      link: u32(o + (wide ? 40 : 24))
    };
  };
  let table = null;
  for (let i = 0; i < shnum && !table; i++) if (section(i).type === SHT_SYMTAB) table = section(i);
  if (!table) throw new Error('No symbol table: the ELF was stripped. Use the unstripped build output.');
  if (table.link >= shnum) throw new Error('Corrupt ELF: the symbol table points at a missing string table.');
  const strings = section(table.link);
  need(table.offset, table.size, 'symbol table');
  need(strings.offset, strings.size, 'string table');

  const decoder = new TextDecoder();
  const name = (at) => {
    let end = strings.offset + at;
    const limit = strings.offset + strings.size;
    while (end < limit && bytes[end] !== 0) end++;
    return decoder.decode(bytes.subarray(strings.offset + at, end));
  };
  const stride = wide ? 24 : 16;
  const symbols = [];
  for (let o = table.offset; o + stride <= table.offset + table.size; o += stride) {
    const info = bytes[o + (wide ? 4 : 12)];
    const shndx = u16(o + (wide ? 6 : 14));
    if ((info & 0xf) !== STT_FUNC || shndx === 0) continue;
    let addr = word(o + (wide ? 8 : 4));
    if (machine === EM_ARM) addr -= addr % 2; // Thumb bit
    const label = name(u32(o));
    if (label) symbols.push({ name: label, addr, size: word(o + (wide ? 16 : 8)) });
  }
  if (!symbols.length) throw new Error('The symbol table holds no functions.');
  symbols.sort((a, b) => a.addr - b.addr);
  return symbols;
}

/** (address) -> "name+0x12" or null. `symbols` must be sorted by address. */
export function makeSymbolLookup(symbols) {
  return (address) => {
    let lo = 0; let hi = symbols.length - 1; let found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (symbols[mid].addr <= address) { found = symbols[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    if (!found) return null;
    const offset = address - found.addr;
    if (offset >= (found.size || 0x1000)) return null;
    return offset ? `${found.name}+0x${offset.toString(16)}` : found.name;
  };
}
