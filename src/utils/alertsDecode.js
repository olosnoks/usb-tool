/**
 * Reads the facts out of a crash dump: exception cause, registers, backtrace
 * addresses and reset reason. It only reports what is in the text; function names
 * come from a symbol lookup the caller supplies (a user ELF, or the sample table).
 */

// A line that ends one failure's dump: the reboot, or the start of another dump.
const DUMP_END = /\brst:0x[0-9a-f]+|Guru Meditation Error|HardFault|assert failed|Kernel panic|Brownout detector|stack overflow in task/i;

/** The lines that belong to this failure: the matched line up to where the next one starts. */
function dumpText({ trigger, after }) {
  const end = after.findIndex((line) => DUMP_END.test(line));
  return [trigger, ...(end < 0 ? after : after.slice(0, end + 1))].join('\n');
}

const CAUSES = {
  LoadProhibited: 'Read from an address that is not mapped, often a NULL or freed pointer.',
  StoreProhibited: 'Write to an address that is not writable, often a NULL pointer.',
  InstrFetchProhibited: 'Jumped to non-executable memory: bad function pointer or smashed return address.',
  IllegalInstruction: 'Executed an invalid opcode: corrupt code pointer, or a task function that returned.',
  LoadStoreError: 'Wrong access width or alignment for that memory region.',
  LoadStoreAlignment: 'Unaligned load or store.',
  IntegerDivideByZero: 'Integer division by zero.',
  'Unhandled debug exception': 'Breakpoint or watchpoint with no debugger, often the stack canary.',
  'Load access fault': 'RISC-V: read from an inaccessible address.',
  'Store access fault': 'RISC-V: write to an inaccessible address.',
  'Instruction access fault': 'RISC-V: jumped to a non-executable address.',
  'Illegal instruction': 'RISC-V: invalid opcode.'
};

const CFSR_BITS = [
  [0, 'IACCVIOL: instruction fetch from a protected region'], [1, 'DACCVIOL: data access violation'],
  [3, 'MUNSTKERR: fault while unstacking'], [4, 'MSTKERR: fault while stacking'], [7, 'MMARVALID: MMFAR holds the address'],
  [8, 'IBUSERR: bus error on instruction fetch'], [9, 'PRECISERR: precise data bus error'],
  [10, 'IMPRECISERR: imprecise data bus error'], [11, 'UNSTKERR: bus fault while unstacking'],
  [12, 'STKERR: bus fault while stacking'], [15, 'BFARVALID: BFAR holds the address'],
  [16, 'UNDEFINSTR: undefined instruction'], [17, 'INVSTATE: invalid EPSR state (Thumb bit clear)'],
  [18, 'INVPC: bad EXC_RETURN'], [19, 'NOCP: no coprocessor (FPU disabled?)'],
  [24, 'UNALIGNED: unaligned access'], [25, 'DIVBYZERO: divide by zero']
];

const RESETS = {
  POWERON_RESET: 'Power-on', POWERON: 'Power-on', SW_RESET: 'Software reset', SW_CPU_RESET: 'Software CPU reset (after a panic)',
  TG0WDT_SYS_RESET: 'Timer group 0 watchdog', TG1WDT_SYS_RESET: 'Timer group 1 (interrupt) watchdog',
  TG0WDT_SYS_RST: 'Timer group 0 watchdog', TG1WDT_SYS_RST: 'Timer group 1 (interrupt) watchdog',
  RTCWDT_RTC_RESET: 'RTC watchdog', RTCWDT_BROWN_OUT_RESET: 'Brownout detector', BROWNOUT_RST: 'Brownout detector',
  DEEPSLEEP_RESET: 'Wake from deep sleep', USB_UART_CHIP_RESET: 'Reset over USB serial'
};

export const decodeCfsr = (value) => CFSR_BITS.filter(([bit]) => (value >>> bit) & 1).map(([, text]) => text);

const hex = (n) => `0x${(n >>> 0).toString(16).padStart(8, '0')}`;

export function decodeCrash(incident, lookup) {
  const text = dumpText(incident);
  const resolve = (value) => (lookup ? lookup(value) : null);
  const out = { core: null, cause: null, explanation: null, resetReason: null, registers: [], frames: [], symbolic: [], notes: [], command: null };

  const guru = /Guru Meditation Error: Core\s+(\d+) panic'ed \(([^)]+)\)/.exec(text);
  if (guru) { out.core = Number(guru[1]); out.cause = guru[2]; out.explanation = CAUSES[guru[2]] || null; }
  if (!out.cause) {
    const assert = /assert failed: (.+)|Assertion `?(.+?)'? failed|ASSERTION FAIL \[(.+?)\]/.exec(incident.trigger);
    if (assert) out.cause = (assert[1] || assert[2] || assert[3]).trim();
    const panic = /Kernel panic - not syncing: (.+)/.exec(text);
    if (panic) out.cause = panic[1].trim();
  }

  const reset = /rst:0x([0-9a-f]+) \(([A-Z0-9_]+)\)/i.exec(text);
  if (reset) out.resetReason = `${reset[2]} (0x${reset[1]}): ${RESETS[reset[2]] || 'see the chip reference manual'}`;

  const seen = new Set();
  const addRegister = (name, raw) => {
    const value = parseInt(raw, 16);
    const key = name.toUpperCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.registers.push({ name: key, value: hex(value), symbol: /^(PC|MEPC|LR|RA)$/.test(key) ? resolve(value) : null });
  };
  for (const m of text.matchAll(/\b(PC|MEPC|EXCVADDR|MTVAL|EXCCAUSE|LR|RA|SP|CFSR|HFSR|MMFAR|BFAR|xPSR|A\d{1,2})\s*:\s*0x([0-9a-fA-F]{1,8})\b/g)) addRegister(m[1], m[2]);
  for (const m of text.matchAll(/\br1[345]\/(sp|lr|pc)\)?:\s*0x([0-9a-fA-F]{1,8})/g)) addRegister(m[1], m[2]);

  const bt = /Backtrace:\s*((?:0x[0-9a-fA-F]+:0x[0-9a-fA-F]+\s*)+)(\|<-CORRUPTED|\|<-CONTINUES)?/.exec(text);
  if (bt) {
    out.frames = bt[1].trim().split(/\s+/).map((pair) => {
      const [pc, sp] = pair.split(':').map((h) => parseInt(h, 16));
      return { pc: hex(pc), sp: hex(sp), symbol: resolve(pc) };
    });
    if (bt[2]) out.notes.push(bt[2].includes('CORRUPTED') ? 'The device marked the backtrace as corrupted.' : 'The backtrace continues beyond what was printed.');
  }
  const abortAt = /abort\(\) was called at PC (0x[0-9a-fA-F]+)/.exec(text);
  if (abortAt && !out.frames.length) {
    const pc = parseInt(abortAt[1], 16);
    out.frames = [{ pc: hex(pc), sp: null, symbol: resolve(pc) }];
  }

  // Linux and Zephyr print their own names; show them as printed.
  for (const m of text.matchAll(/(?:\bpc : |\blr : |PC is at |LR is at |^\s+)([A-Za-z_][\w.]*\+0x[0-9a-f]+\/0x[0-9a-f]+)/gm)) {
    if (!out.symbolic.includes(m[1])) out.symbolic.push(m[1]);
  }

  const reg = (name) => out.registers.find((r) => r.name === name);
  const fault = reg('EXCVADDR') || reg('MTVAL') || (reg('MMFAR') && reg('MMFAR')) || reg('BFAR');
  if (fault && /Prohibited|access fault|LoadStore/i.test(out.cause || '') && parseInt(fault.value, 16) < 0x400) {
    out.notes.push(`Fault address ${fault.value} is next to zero: a NULL pointer, offset ${parseInt(fault.value, 16)} bytes.`);
  }
  if (reg('CFSR')) out.notes.push(...decodeCfsr(parseInt(reg('CFSR').value, 16)));
  if (reg('HFSR') && (parseInt(reg('HFSR').value, 16) & 0x40000000)) out.notes.push('HFSR FORCED: a lower-priority fault was escalated to HardFault.');
  if (reg('LR') && parseInt(reg('LR').value, 16) >= 0xffffffe0) out.notes.push('LR is an EXC_RETURN value, not a code address.');

  const addresses = out.frames.length
    ? out.frames.map((f) => f.pc)
    : ['PC', 'MEPC', 'LR', 'RA'].map((n) => reg(n)?.value).filter((v) => v && parseInt(v, 16) < 0xffffffe0);
  if (addresses.length) {
    let tool = 'arm-none-eabi-addr2line';
    if (reg('MEPC')) tool = 'riscv32-esp-elf-addr2line';
    else if (guru || bt) tool = 'xtensa-esp32-elf-addr2line';
    out.command = `${tool} -pfiaC -e firmware.elf ${addresses.join(' ')}`;
  }
  return out;
}

export const hasDecode = (d) => !!(d.cause || d.resetReason || d.registers.length || d.frames.length || d.symbolic.length);
