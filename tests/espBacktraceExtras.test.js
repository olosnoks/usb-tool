import { describe, it, expect } from 'vitest';
import {
  decodeBacktrace, prepareElf, parsePanic, extractLatestPanic, splitPanics, splitCores,
  demangle, faultHint, lookupAddress, formatReport,
} from '../src/utils/espBacktrace.js';
import { SAMPLE_CRASH_LOG, sampleElfBytes } from '../src/data/samples/esp-backtraceSample.js';

const prepared = prepareElf(sampleElfBytes());
const where = (f) => [f.func, f.file.split('/').pop(), f.line];

describe('example crash', () => {
  const blocks = splitPanics(SAMPLE_CRASH_LOG);

  it('has full line info and two crashes', () => {
    expect(prepared.lineInfo).toBe('full');
    expect(prepared.summary.arch).toBe('xtensa');
    expect(blocks).toHaveLength(2);
    expect(parsePanic(blocks[0]).reset.name).toBe('POWERON_RESET');
    expect(parsePanic(blocks[1]).reset.name).toBe('SW_CPU_RESET');
  });

  it('decodes the NULL pointer crash to the right functions and lines', () => {
    const r = decodeBacktrace(blocks[1], prepared);
    expect(r.frames.map(where)).toEqual([
      ['sensor::Store::push', 'app.cpp', 12],
      ['sensor::Sampler::sample', 'app.cpp', 25],
      ['sensor_task', 'app.cpp', 35],
      ['app_main', 'app.cpp', 52],
    ]);
    expect(r.faultHint).toMatch(/offset 4 bytes/);
    expect(formatReport(r)).toContain('Hint: ');
  });

  it('gives each core of the watchdog crash its own stack', () => {
    const cores = splitCores(blocks[0]);
    expect(cores.map((c) => c.core)).toEqual([0, 1]);
    const [a, b] = cores.map((c) => decodeBacktrace(c.text, prepared));
    expect(a.frames.map((f) => f.func)).toEqual(['wifi_wait_link', 'net_task']);
    expect(b.frames[0].func).toBe('sensor::convert');
    expect(b.cause.name).toMatch(/Interrupt wdt/);
    expect(splitCores(blocks[1])).toHaveLength(1);
  });
});

// Regression tests for bugs found in the decoder.
describe('serial log quirks', () => {
  it('does not read the boot banner SPIWP field as a register', () => {
    const p = parsePanic("configsip: 0, SPIWP:0xee\nPC      : 0x400d0104  S0/FP   : 0x00000001\n");
    expect(p.registers.map((r) => r.name)).toEqual(['PC', 'S0/FP']);
  });

  it('copes with monitor timestamps and ANSI colour', () => {
    const p = parsePanic('12:00:01.123 -> \x1b[0;31mBacktrace: 0x400d0101:0x3ffb7290\x1b[0m\n');
    expect(p.backtrace).toEqual([{ pc: 0x400d0101, sp: 0x3ffb7290 }]);
    const e = parsePanic('12:00:01.123 -> Exception (28):\n12:00:01.130 -> epc1=0x40201234 excvaddr=0x00000000\n12:00:01.140 -> stack>>>\n12:00:01.150 -> 3ffffe50:  40201111 00000000\n');
    expect(e.stackWords).toEqual([0x40201111, 0]);
  });

  it('reads a backtrace wrapped onto a second line', () => {
    const p = parsePanic('Backtrace: 0x400d0101:0x3ffb7290 0x400d00e6:0x3ffb72b0\n0x400d0054:0x3ffb72e0 |<-CORRUPTED\nRebooting...\n');
    expect(p.backtrace).toHaveLength(3);
    expect(p.backtraceCorrupted).toBe(true);
  });

  it('separates crashes of chips that print no "Rebooting..." (ESP8266)', () => {
    const one = (n) => `Exception (${n}):\nepc1=0x40201234 excvaddr=0x00000000\n\nstack>>>\n3ffffe50:  40201111 00000000\n<<<stack<<<\n\n ets Jan  8 2013,rst cause:2, boot mode:(3,6)\n`;
    const log = one(28) + one(9);
    expect(splitPanics(log)).toHaveLength(2);
    expect(parsePanic(extractLatestPanic(log).text).cause.code).toBe(9);
  });
});

describe('demangle', () => {
  it('prints qualified names', () => {
    expect(demangle('_ZN6sensor5Store4pushEi')).toBe('sensor::Store::push');
    expect(demangle('_Z11sensor_taskPv')).toBe('sensor_task');
    expect(demangle('_ZN3FooC2Ev')).toBe('Foo::Foo');
    expect(demangle('_ZN3FooD1Ev')).toBe('Foo::~Foo');
    expect(demangle('_ZNK3Bar3getEv')).toBe('Bar::get');
    expect(demangle('_ZN4RingIiLi8EE4pushERKi')).toBe('Ring<>::push');
    expect(demangle('_ZNSt6vectorIiSaIiEE9push_backEOi')).toBe('std::vector<>::push_back');
    expect(demangle('_Z8net_taskPv.isra.0')).toBe('net_task [isra.0]');
  });

  it('leaves C names and anything unsupported alone', () => {
    expect(demangle('app_main')).toBe('app_main');
    expect(demangle('_Zxx')).toBe('_Zxx');
    expect(demangle('_ZN3Foo')).toBe('_ZN3Foo');
    expect(demangle('_Z99short')).toBe('_Z99short');
  });
});

describe('fault hint and address lookup', () => {
  it('only reads meaning into the address for memory faults', () => {
    expect(faultHint('LoadProhibited', 0)).toMatch(/NULL/);
    expect(faultHint('StoreProhibited', 0xfefefefe)).toMatch(/freed/);
    expect(faultHint('Interrupt wdt timeout on CPU0', 0)).toBe('');
    expect(faultHint('LoadProhibited', 0x3ffb0000)).toBe('');
  });

  it('looks up a typed address, mapping raw return addresses', () => {
    expect(lookupAddress('400d0104', prepared)).toMatchObject({ func: 'sensor::Store::push', line: 12, mapped: false });
    expect(lookupAddress('0x800d00e9', prepared)).toMatchObject({ addr: 0x400d00e6, func: 'sensor::Sampler::sample', line: 25, mapped: true });
    expect(lookupAddress('zz', prepared).error).toMatch(/hexadecimal/);
    expect(lookupAddress('400d0104', null).error).toMatch(/ELF/);
  });
});
