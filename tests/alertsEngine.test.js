import { describe, it, expect } from 'vitest';
import {
  compileRules, createCrashMonitor, defaultRules, isRebootLoop, restoreRules, scanText
} from '../src/utils/alertsEngine.js';
import { decodeCrash, decodeCfsr } from '../src/utils/alertsDecode.js';
import { makeSymbolLookup, parseElfSymbols } from '../src/utils/alertsElf.js';
import { SAMPLE_CHUNKS, SAMPLE_SYMBOLS } from '../src/data/samples/alertsSample.js';
import { readFileSync } from 'node:fs';

const compiled = compileRules(defaultRules());
const sampleText = SAMPLE_CHUNKS.map((c) => c.text).join('');

describe('crash monitor', () => {
  it('captures the lines before and after a match, across chunk splits', () => {
    const monitor = createCrashMonitor();
    const incidents = new Map();
    for (const chunk of ['one\ntwo\nGuru Medi', 'tation Error: Core 0 panic\'ed (x)\nPC : 0x1', '\nlast\nbeyond\n']) {
      for (const ev of monitor.feed(chunk, { t: 1, compiled, before: 1, after: 2 })) {
        if (ev.incident) incidents.set(ev.incident.id, ev.incident);
      }
    }
    expect([...incidents.values()]).toHaveLength(1);
    const [inc] = incidents.values();
    expect(inc.before).toEqual(['two']);
    expect(inc.trigger).toBe("Guru Meditation Error: Core 0 panic'ed (x)");
    expect(inc.after).toEqual(['PC : 0x1', 'last']);
    expect(inc.line).toBe(3);
  });

  it('reports every signature in the sample, one incident per failure', () => {
    const { incidents, boots } = scanText(sampleText, { compiled, before: 4, after: 20 });
    expect(incidents.map((i) => i.sigId)).toEqual(['guru', 'watchdog', 'brownout', 'stack', 'hardfault', 'assert']);
    expect(boots).toBe(4);
    expect(incidents[0].t).toBeNull();
  });

  it('does not merge a failure that follows a reboot into the earlier incident', () => {
    const text = 'Task watchdog got triggered\nrst:0x8 (TG1WDT_SYS_RESET),boot:0x13\nok\nwdt reset\n';
    expect(scanText(text, { compiled, before: 0, after: 20 }).incidents.map((i) => i.signature))
      .toEqual(['watchdog got triggered', 'wdt reset']);
  });

  it('runs custom rules alongside the built-in signatures', () => {
    const rules = defaultRules();
    rules.custom = [{ pattern: '/core \\d/i', sound: true, pause: true }];
    const { incidents } = scanText("Guru Meditation Error: Core 0\n", { compiled: compileRules(rules), before: 0, after: 0 });
    expect(incidents.map((i) => i.sigId)).toEqual(['guru', 'custom']);
  });

  it('strips ANSI colour codes from captured lines', () => {
    const [inc] = scanText('\x1b[0;31mHardFault\x1b[0m\n', { compiled, before: 0, after: 0 }).incidents;
    expect(inc.trigger).toBe('HardFault');
  });

  it('carries removals and additions over from the old pattern list', () => {
    const rules = restoreRules(null, ['Guru Meditation Error', 'my marker']);
    expect(rules.signatures.guru.armed).toBe(true);
    expect(rules.signatures.hardfault.armed).toBe(false);
    expect(rules.signatures.brownout.armed).toBe(true);
    expect(rules.custom.map((c) => c.pattern)).toEqual(['my marker']);
  });

  it('calls a reboot loop at three boots inside a minute', () => {
    expect(isRebootLoop([0, 1000], 2000)).toBe(false);
    expect(isRebootLoop([0, 1000, 2000], 2000)).toBe(true);
    expect(isRebootLoop([0, 70000, 140000], 140000)).toBe(false);
  });
});

describe('crash decode', () => {
  const lookup = makeSymbolLookup(SAMPLE_SYMBOLS);
  const { incidents } = scanText(sampleText, { compiled, before: 4, after: 20 });
  const by = (id) => decodeCrash(incidents.find((i) => i.sigId === id), lookup);

  it('reads cause, backtrace, symbols and the NULL offset of a Guru dump', () => {
    const d = by('guru');
    expect(d.cause).toBe('LoadProhibited');
    expect(d.core).toBe(1);
    expect(d.frames[0]).toEqual({ pc: '0x400d1821', sp: '0x3ffb1d90', symbol: 'parse_packet+0x21' });
    expect(d.notes.join(' ')).toContain('offset 4 bytes');
    expect(d.command).toMatch(/^xtensa-esp32-elf-addr2line .* 0x400d1821 0x400d1959/);
  });

  it('decodes Cortex-M fault status bits', () => {
    expect(decodeCfsr(0x8200)).toEqual(['PRECISERR: precise data bus error', 'BFARVALID: BFAR holds the address']);
    const d = by('hardfault');
    expect(d.registers.find((r) => r.name === 'PC').symbol).toBe('HAL_SPI_Transfer+0x34');
    expect(d.notes.join(' ')).toContain('HFSR FORCED');
    expect(d.command).toContain('arm-none-eabi-addr2line');
  });

  it('shows addresses without names when no symbols are loaded', () => {
    const d = decodeCrash(incidents[0], null);
    expect(d.frames.every((f) => f.symbol === null)).toBe(true);
  });
});

describe('ELF symbols', () => {
  const fixture = new Uint8Array(readFileSync(new URL('./fixtures/alerts/demo-firmware.elf', import.meta.url)));

  it('reads function symbols and resolves addresses inside them only', () => {
    const symbols = parseElfSymbols(fixture);
    expect(symbols).toHaveLength(SAMPLE_SYMBOLS.length);
    const lookup = makeSymbolLookup(symbols);
    expect(lookup(0x400d1800)).toBe('parse_packet');
    expect(lookup(0x400d1824)).toBe('parse_packet+0x24');
    expect(lookup(0x20000000)).toBeNull();
  });

  it('refuses non-ELF and truncated files with the position', () => {
    expect(() => parseElfSymbols(new Uint8Array(64))).toThrow(/offset 0/);
    expect(() => parseElfSymbols(fixture.slice(0, 120))).toThrow(/at byte \d+/);
  });
});
