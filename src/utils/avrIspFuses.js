// Fuse and lock-bit names, plain-language meanings, clock warnings, a strict
// Intel HEX check and the avrdude command preview for the AVR ISP tool.
// A fuse bit is "programmed" when it reads 0.

const HEX = (n) => `0x${n.toString(16).padStart(2, '0').toUpperCase()}`;

// bits: { bitNumber: [name, meaning when programmed] }
const LOCK_BOOT = {
  0: ['LB1', 'Memory lock bit 1'],
  1: ['LB2', 'Memory lock bit 2'],
  2: ['BLB01', 'Boot lock: limits SPM writes to the app area'],
  3: ['BLB02', 'Boot lock: limits app reads by the bootloader'],
  4: ['BLB11', 'Boot lock: limits SPM writes to the boot area'],
  5: ['BLB12', 'Boot lock: limits boot reads by the app'],
};
const LOCK_PLAIN = { 0: LOCK_BOOT[0], 1: LOCK_BOOT[1] };

const CKDIV = {
  7: ['CKDIV8', 'Clock is divided by 8 at start-up'],
  6: ['CKOUT', 'System clock is driven out on a pin'],
  5: ['SUT1', 'Start-up time select 1'],
  4: ['SUT0', 'Start-up time select 0'],
  3: ['CKSEL3', 'Clock source select 3'],
  2: ['CKSEL2', 'Clock source select 2'],
  1: ['CKSEL1', 'Clock source select 1'],
  0: ['CKSEL0', 'Clock source select 0'],
};
const SPIEN = ['SPIEN', 'Serial (ISP) programming is enabled'];
const EESAVE = ['EESAVE', 'EEPROM survives a chip erase'];
const WDTON = ['WDTON', 'Watchdog is always on'];
const RSTDISBL = ['RSTDISBL', 'Reset pin is a GPIO (ISP stops working)'];
const DWEN = ['DWEN', 'debugWIRE is on and takes the reset pin'];
const BOD = { 2: ['BODLEVEL2', 'Brown-out level select 2'], 1: ['BODLEVEL1', 'Brown-out level select 1'], 0: ['BODLEVEL0', 'Brown-out level select 0'] };
const BOOT = {
  2: ['BOOTSZ1', 'Boot section size select 1'],
  1: ['BOOTSZ0', 'Boot section size select 0'],
  0: ['BOOTRST', 'Reset starts in the bootloader'],
};
const SELFPRG = { 0: ['SELFPRGEN', 'Self-programming (SPM) is enabled'] };
const RST_HIGH = { 7: RSTDISBL, 6: DWEN, 5: SPIEN, 4: WDTON, 3: EESAVE };

// Clock source by CKSEL value: [label, kind] with kind 'internal' | 'external' | 'reserved'.
function megaClock(v, { has128k = true } = {}) {
  if (v === 0) return ['External clock on XTAL1', 'external'];
  if (v === 2) return ['Internal 8 MHz RC', 'internal'];
  if (v === 3 && has128k) return ['Internal 128 kHz', 'internal'];
  if (v === 4 || v === 5) return ['Low-frequency 32 kHz crystal', 'external'];
  if (v === 6 || v === 7) return ['Full-swing crystal', 'external'];
  if (v >= 8) return ['Low-power crystal / resonator', 'external'];
  return ['Reserved value', 'reserved'];
}
function tinyClock(v, { pll = false } = {}) {
  if (v === 0) return ['External clock on CLKI', 'external'];
  if (v === 1 && pll) return ['PLL clock', 'internal'];
  if (v === 2) return ['Internal 8 MHz RC', 'internal'];
  if (v === 3 && pll) return ['Internal 6.4 MHz RC (ATtiny15 mode)', 'internal'];
  if (v === 4) return ['Internal 128 kHz', 'internal'];
  if (v === 6) return ['Low-frequency 32 kHz crystal', 'external'];
  if (v >= 8) return ['Crystal / resonator', 'external'];
  return ['Reserved value', 'reserved'];
}
function t13Clock(v) {
  return [['External clock on CLKI', 'external'], ['Internal 4.8 MHz RC', 'internal'], ['Internal 9.6 MHz RC', 'internal'], ['Internal 128 kHz', 'internal']][v];
}

const bodText = (table) => (v) => (table[v] ? `Brown-out: ${table[v]}` : 'Brown-out: reserved value');
const BOD_STD = bodText({ 7: 'off', 6: '1.8 V', 5: '2.7 V', 4: '4.3 V' });
const BOD_U4 = bodText({ 7: 'off', 6: '2.0 V', 5: '2.2 V', 4: '2.4 V', 3: '2.6 V', 2: '3.4 V', 1: '3.5 V', 0: '4.3 V' });
const bootText = (words) => (v) => `Boot section: ${words[v]} words`;

const field = (fuse, mask, shift, text) => ({ fuse, mask, shift, text });
const clockPresets = (list) => list;

const MEGA_PRESETS = clockPresets([[0x0f, 'Crystal 8-16 MHz (low power)'], [0x07, 'Crystal, full swing'], [0x02, 'Internal 8 MHz'], [0x03, 'Internal 128 kHz'], [0x00, 'External clock']]);
const TINY_PRESETS = clockPresets([[0x0f, 'Crystal / resonator'], [0x02, 'Internal 8 MHz'], [0x04, 'Internal 128 kHz'], [0x00, 'External clock']]);

function mega328(extra) {
  return {
    bits: { lfuse: CKDIV, lock: LOCK_BOOT, ...extra.bits },
    cksel: 0x0f, clock: (v) => megaClock(v), presets: MEGA_PRESETS,
    fields: extra.fields,
  };
}

const LAYOUT_328 = mega328({
  bits: { hfuse: { ...RST_HIGH, ...BOOT }, efuse: BOD },
  fields: [field('hfuse', 0x06, 1, bootText({ 3: 256, 2: 512, 1: 1024, 0: 2048 })), field('efuse', 0x07, 0, BOD_STD)],
});
const LAYOUT_328PB = { ...LAYOUT_328, bits: { ...LAYOUT_328.bits, efuse: { 3: ['CFD', 'Clock failure detection is disabled'], ...BOD } } };
const LAYOUT_168 = mega328({
  bits: { hfuse: { ...RST_HIGH, ...BOD }, efuse: BOOT },
  fields: [field('hfuse', 0x07, 0, BOD_STD), field('efuse', 0x06, 1, bootText({ 3: 128, 2: 256, 1: 512, 0: 1024 }))],
});
const LAYOUT_48 = { ...mega328({ bits: { hfuse: { ...RST_HIGH, ...BOD }, efuse: SELFPRG }, fields: [field('hfuse', 0x07, 0, BOD_STD)] }) };
LAYOUT_48.bits = { ...LAYOUT_48.bits, lock: LOCK_PLAIN };

const tinyX5 = (pll) => ({
  bits: { lfuse: CKDIV, hfuse: { ...RST_HIGH, ...BOD }, efuse: SELFPRG, lock: LOCK_PLAIN },
  cksel: 0x0f, clock: (v) => tinyClock(v, { pll }), presets: TINY_PRESETS,
  fields: [field('hfuse', 0x07, 0, BOD_STD)],
});

const LAYOUT_T13 = {
  bits: {
    lfuse: {
      7: SPIEN, 6: EESAVE, 5: WDTON, 4: CKDIV[7],
      3: CKDIV[5], 2: CKDIV[4], 1: CKDIV[1], 0: CKDIV[0],
    },
    hfuse: { 4: SELFPRG[0], 3: DWEN, 2: ['BODLEVEL1', 'Brown-out level select 1'], 1: ['BODLEVEL0', 'Brown-out level select 0'], 0: RSTDISBL },
    lock: LOCK_PLAIN,
  },
  cksel: 0x03, clock: t13Clock, presets: [[0x02, 'Internal 9.6 MHz'], [0x01, 'Internal 4.8 MHz'], [0x03, 'Internal 128 kHz'], [0x00, 'External clock']],
  fields: [field('hfuse', 0x06, 1, bodText({ 3: 'off', 2: '1.8 V', 1: '2.7 V', 0: '4.3 V' }))],
};

const BIG_HIGH = { 7: ['OCDEN', 'On-chip debug is enabled'], 6: ['JTAGEN', 'JTAG is enabled'], 5: SPIEN, 4: WDTON, 3: EESAVE, ...BOOT };
const LAYOUT_2560 = mega328({
  bits: { hfuse: BIG_HIGH, efuse: BOD },
  fields: [field('hfuse', 0x06, 1, bootText({ 3: 512, 2: 1024, 1: 2048, 0: 4096 })), field('efuse', 0x07, 0, BOD_STD)],
});
const LAYOUT_32U4 = {
  ...mega328({
    bits: { hfuse: BIG_HIGH, efuse: { 3: ['HWBE', 'Hardware boot pin (HWB) can force the bootloader'], ...BOD } },
    fields: [field('hfuse', 0x06, 1, bootText({ 3: 256, 2: 512, 1: 1024, 0: 2048 })), field('efuse', 0x07, 0, BOD_U4)],
  }),
  clock: (v) => megaClock(v, { has128k: false }),
  presets: MEGA_PRESETS.filter(([v]) => v !== 0x03),
};

const LAYOUTS = {
  ATmega328: LAYOUT_328, ATmega328P: LAYOUT_328, ATmega328PB: LAYOUT_328PB,
  ATmega168: LAYOUT_168, ATmega168P: LAYOUT_168, ATmega168PB: LAYOUT_168,
  ATmega88: LAYOUT_168, ATmega88P: LAYOUT_168, ATmega88PB: LAYOUT_168,
  ATmega48: LAYOUT_48, ATmega48P: LAYOUT_48, ATmega48PB: LAYOUT_48,
  ATtiny25: tinyX5(true), ATtiny45: tinyX5(true), ATtiny85: tinyX5(true),
  ATtiny24: tinyX5(false), ATtiny44: tinyX5(false), ATtiny84: tinyX5(false),
  ATtiny13A: LAYOUT_T13,
  ATmega2560: LAYOUT_2560, ATmega32U4: LAYOUT_32U4,
};

export const FUSE_BYTES = [['lfuse', 'Low fuse'], ['hfuse', 'High fuse'], ['efuse', 'Extended'], ['lock', 'Lock bits']];

export function fuseBytesFor(chip) {
  return FUSE_BYTES.filter(([k]) => !(k === 'efuse' && chip?.noEfuse));
}

/** True when this tool has named bits for the chip's fuses. */
export const hasFuseLayout = (chip) => !!LAYOUTS[chip?.name];

/**
 * Eight rows, bit 7 first: { bit, mask, name, meaning, used }.
 * Chips without a full table still get the guard, EESAVE and lock bit names
 * from the chip list; their other bits are shown by number only.
 */
export function fuseBits(chip, fuse) {
  const layout = LAYOUTS[chip?.name];
  let named = layout?.bits[fuse];
  if (!layout) {
    named = {};
    const put = (entry, info) => {
      if (entry?.[0] === fuse) named[Math.log2(entry[1])] = info;
    };
    put(chip?.guard?.spien, SPIEN);
    put(chip?.guard?.rstdisbl, RSTDISBL);
    put(chip?.guard?.dwen, DWEN);
    put(chip?.eesave, EESAVE);
    if (fuse === 'lock') named = LOCK_PLAIN;
  }
  return [7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
    const info = named?.[bit];
    return {
      bit,
      mask: 1 << bit,
      name: info ? info[0] : `bit ${bit}`,
      meaning: info ? info[1] : (layout ? 'Unused' : 'Not in this tool’s table: see the datasheet'),
      used: !!info || !layout,
    };
  });
}

/** The clock source the fuses select, or null when the chip has no table. */
export function clockSource(chip, fuses) {
  const layout = LAYOUTS[chip?.name];
  if (!layout || fuses?.lfuse == null) return null;
  const value = fuses.lfuse & layout.cksel;
  const [label, kind] = layout.clock(value);
  return { value, label, kind };
}

export const clockPresetsFor = (chip) => LAYOUTS[chip?.name]?.presets || [];
export const withClock = (chip, lfuse, value) => (lfuse & ~LAYOUTS[chip.name].cksel & 0xff) | value;

/** Plain-language summary lines for the multi-bit fields of one byte. */
export function fuseSummary(chip, fuse, value) {
  if (value == null) return [];
  const out = [];
  if (fuse === 'lock') {
    const lb = value & 0x03;
    out.push({ 3: 'Memory: not protected', 2: 'Memory: further programming disabled', 0: 'Memory: programming and read-back disabled', 1: 'Memory: reserved lock value' }[lb]);
    return out;
  }
  if (fuse === 'lfuse') {
    const c = clockSource(chip, { lfuse: value });
    if (c) out.push(`Clock: ${c.label}`);
  }
  for (const f of LAYOUTS[chip?.name]?.fields || []) {
    if (f.fuse === fuse) out.push(f.text((value & f.mask) >> f.shift));
  }
  return out;
}

/**
 * Warnings for a change of clock source. `danger` means the chip may stop
 * answering after the write. Returns null when the clock does not change.
 */
export function clockWarning(chip, current, next) {
  if (!current || next?.lfuse == null || current.lfuse === next.lfuse) return null;
  if (!LAYOUTS[chip?.name]) {
    return { level: 'danger', text: `The low fuse changes from ${HEX(current.lfuse)} to ${HEX(next.lfuse)}. On most AVRs it selects the clock source, and this tool has no table for this chip: check the datasheet, a wrong clock stops the chip answering.` };
  }
  const from = clockSource(chip, current);
  const to = clockSource(chip, next);
  if (from.value === to.value) return null;
  if (to.kind === 'external') return { level: 'danger', text: `Clock source changes to "${to.label}". The chip stops running, and stops answering ISP, unless that crystal or clock signal is really connected.` };
  if (to.kind === 'reserved') return { level: 'danger', text: `CKSEL ${to.value.toString(2).padStart(4, '0')} is a reserved value: the chip may not start at all.` };
  if (/128 kHz/.test(to.label)) return { level: 'danger', text: 'Clock source changes to 128 kHz. ArduinoISP’s default SCK is too fast for it, so the chip will seem dead until the programmer is slowed down.' };
  return { level: 'info', text: `Clock source changes from "${from.label}" to "${to.label}".` };
}

/**
 * Check Intel HEX text before parsing it. Throws an Error naming the line;
 * the shared parser only logs a bad checksum.
 */
export function checkIntelHex(text) {
  const lines = String(text).split(/\r?\n/);
  let data = 0;
  let eof = false;
  for (let i = 0; i < lines.length && !eof; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const at = `line ${i + 1}`;
    if (line[0] !== ':') throw new Error(`${at}: a record must start with ":"`);
    const body = line.slice(1);
    const bad = body.search(/[^0-9a-fA-F]/);
    if (bad >= 0) throw new Error(`${at}, column ${bad + 2}: "${body[bad]}" is not a hex digit`);
    const bytes = (body.match(/../g) || []).map((h) => parseInt(h, 16));
    if (body.length % 2 || bytes.length < 5 || bytes.length !== bytes[0] + 5) throw new Error(`${at}: the record length does not match its byte count`);
    if (bytes.reduce((a, b) => a + b, 0) & 0xff) throw new Error(`${at}: checksum mismatch`);
    if (bytes[3] === 0 && bytes[0]) data++;
    if (bytes[3] === 1) eof = true;
  }
  if (!data) throw new Error('No data records in the file.');
  if (!eof) throw new Error('No end-of-file record: the file is cut short.');
}

/** avrdude's -p id for a chip name from the chip list. */
export function avrdudePart(name) {
  if (!name) return '<part>';
  return name.split('/')[0]
    .replace(/^ATmega/, 'm').replace(/^ATtiny/, 't')
    .replace(/^AT90USB/, 'usb').replace(/^AT90CAN/, 'c')
    .toLowerCase();
}

/**
 * The avrdude commands that do what the tool's buttons do.
 * Returns [{ label, command }].
 */
export function avrdudeCommands({ mode, chip, baud, flashName, eepromName, fuses }) {
  const part = avrdudePart(chip?.name);
  const q = (n) => (/\s/.test(n) ? `"${n}"` : n);
  const fmt = (n) => (/\.bin$/i.test(n) ? 'r' : 'i');
  if (mode === 'bootloader') {
    const file = flashName || 'sketch.hex';
    return [{ label: 'Upload sketch', command: `avrdude -c arduino -p ${part} -P <port> -b ${baud} -D -U ${q(`flash:w:${file}:${fmt(file)}`)}` }];
  }
  const base = `avrdude -c stk500v1 -p ${part} -P <port> -b 19200`;
  const flash = flashName || 'firmware.hex';
  const eep = eepromName || 'data.eep';
  const out = [
    { label: 'Read signature', command: base },
    { label: 'Write flash', command: `${base} -U ${q(`flash:w:${flash}:${fmt(flash)}`)}` },
    { label: 'Verify flash', command: `${base} -U ${q(`flash:v:${flash}:${fmt(flash)}`)}` },
    { label: 'Read flash', command: `${base} -U flash:r:flash-read.hex:i` },
    { label: 'Write EEPROM', command: `${base} -U ${q(`eeprom:w:${eep}:${fmt(eep)}`)}` },
    { label: 'Read EEPROM', command: `${base} -U eeprom:r:eeprom-read.eep:i` },
  ];
  if (fuses) {
    const keys = ['lfuse', 'hfuse', 'efuse'].filter((k) => fuses[k] != null && !(k === 'efuse' && chip?.noEfuse));
    if (keys.length) out.push({ label: 'Write fuses', command: `${base} ${keys.map((k) => `-U ${k}:w:${HEX(fuses[k])}:m`).join(' ')}` });
    if (fuses.lock != null) out.push({ label: 'Write lock bits', command: `${base} -U lock:w:${HEX(fuses.lock)}:m` });
  }
  out.push({ label: 'Chip erase', command: `${base} -e` });
  return out;
}
