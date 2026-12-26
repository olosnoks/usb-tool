import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import JtagWorkbench from '../src/components/tools/JtagWorkbench';
import { lampFor, watchUnplug, MismatchTable } from '../src/components/tools/JtagViews';
import { JtagClient, JtagEngine, runSvf, validateSvf, decodeIdcode } from '../src/utils/jtagDriver';
import { parseBsdl, idcodeMatches } from '../src/utils/bsdl';
import { SAMPLE_BSDL, SAMPLE_CELLS, SAMPLE_CHAIN, SAMPLE_SVF } from '../src/data/samples/jtag-programmerSample';

// A probe whose TDO is always low: every TDO check expecting ones fails.
const lowProbe = () => ({ packetSize: 512, jtagSequence: async (seqs) => seqs.filter((s) => s.capture).flatMap((s) => s.bits.map(() => 0)) });
const TWO_CHECKS = 'STATE RESET;\nSDR 8 TDI (00) TDO (FF);\nSDR 8 TDI (00) TDO (0F) MASK (0F);\nRUNTEST 10 TCK;';

describe('jtag driver additions', () => {
  it('throws the first mismatch with its details', async () => {
    const e = await runSvf(new JtagEngine(lowProbe()), TWO_CHECKS).catch((x) => x);
    expect(e.message).toMatch(/Line 2: SDR TDO mismatch at bit 0/);
    expect(e.mismatch).toMatchObject({ line: 2, cmd: 'SDR', bit: 0, expected: 'FF', got: '00', mask: 'FF' });
    expect(e.svfIndex).toBe(1); // the workbench puts the progress bar here
  });

  it('collects every mismatch when stop-on-error is off', async () => {
    const r = await runSvf(new JtagEngine(lowProbe()), TWO_CHECKS, { stopOnError: false });
    expect(r).toMatchObject({ checks: 2, statements: 4, played: 4, aborted: false });
    expect(r.mismatches.map((m) => m.line)).toEqual([2, 3]);
  });

  it('stops between statements when asked', async () => {
    let n = 0;
    const r = await runSvf(new JtagEngine(lowProbe()), 'STATE RESET;\nSTATE IDLE;\nSTATE RESET;', { shouldAbort: () => n++ >= 1 });
    expect(r).toMatchObject({ aborted: true, played: 1, statements: 3 });
  });

  it('validates a script without a probe and describes it', async () => {
    const r = await validateSvf(SAMPLE_SVF);
    expect(r).toMatchObject({ ok: true, SIR: 2, SDR: 1, checks: 1, clocks: 100, seconds: 0.001, hz: 1e6 });
    expect(r.bits).toBe((4 + 6) * 2 + 33);
  });

  it('reports malformed scripts with the line, never throwing', async () => {
    expect(await validateSvf('STATE RESET;\nSTATE RESTE;')).toMatchObject({ ok: false, line: 2, error: 'Line 2: unknown TAP state "RESTE".' });
    expect(await validateSvf('SIR 8 TDI (ZZ);')).toMatchObject({ ok: false, line: 1, error: 'Line 1: Bad hex digit "Z" in SVF data.' });
    expect(await validateSvf('SIR 8 TDI (00)')).toMatchObject({ ok: false });
    expect(await validateSvf('! only a comment')).toMatchObject({ ok: false, error: 'No SVF statements found.' });
  });

  it('shifts a register through the chain and rejects bad input with the position', async () => {
    const c = new JtagClient(() => {});
    c.isConnected = true;
    c.engine = new JtagEngine(lowProbe());
    expect(await c.shiftRegister('DR', '0xA5', 8)).toBe('00');
    expect(c.tapState).toBe('Run-Test/Idle');
    await expect(c.shiftRegister('IR', '0G', 6)).rejects.toThrow('TDI: "G" at position 2 is not a hex digit.');
    await expect(c.shiftRegister('IR', '1', 0)).rejects.toThrow(/Bit length/);
  });

  it('has the vendor-documented IDCODEs for the named parts', () => {
    expect(decodeIdcode(0x13631093)).toMatchObject({ part: 'XC7A100T', version: 1 });
    expect(decodeIdcode(0x24001093).part).toBe('XC6SLX9');
  });
});

describe('jtag sample data', () => {
  it('is made up, consistent with its BSDL and labelled', () => {
    const b = parseBsdl(SAMPLE_BSDL);
    const fpga = SAMPLE_CHAIN[1];
    expect(fpga.mfr).toBe('Example Silicon');
    expect(SAMPLE_CHAIN.every((d) => d.mfrCode === 0x7ff)).toBe(true);
    expect(idcodeMatches(b, fpga.idcode)).toBe(true);
    expect(b.irLength).toBe(fpga.irlen);
    expect(SAMPLE_CELLS).toHaveLength(b.bsrLength);
  });
});

const html = (el) => renderToString(el).replace(/<!-- -->/g, '');
const buttons = (out) => [...out.matchAll(/<button[^>]*>(?:(?!<\/button>)[\s\S])*<\/button>/g)].map((m) => m[0]);
const button = (out, label) => buttons(out).find((b) => b.replace(/<[^>]+>/g, '').trim() === label);
const disabled = (b) => /\sdisabled=""/.test(b);

describe('JtagWorkbench', () => {
  it('first open: empty state, offline lamp, one primary action, hardware disabled', () => {
    const out = html(<JtagWorkbench />);
    expect(out).toContain('data-empty-state');
    expect(out).toContain('No scan chain yet');
    expect(out).toContain('data-state="offline"');
    expect(out).toContain('JTAG-CHAIN');
    expect(out).not.toContain('Simulated data');
    for (const l of ['Scan chain', 'Reset TAP', 'Run SVF']) expect(disabled(button(out, l))).toBe(true);
    expect(buttons(out).filter((b) => b.includes('bg-indigo-400'))).toHaveLength(1);
    expect(button(out, 'Connect probe')).toContain('bg-indigo-400');
  });

  it('sample mode: labelled, SAMPLE lamp, chain drawn TDI to TDO, hardware disabled', () => {
    const out = html(<JtagWorkbench initialSample />);
    expect(out).toContain('Simulated data');
    expect(out).toContain('>SAMPLE<');
    expect(out).toMatch(/TDI<\/span>[\s\S]*DEMO-FPGA[\s\S]*0x2D001FFF[\s\S]*DEMO-MCU[\s\S]*TDO<\/span>/);
    for (const l of ['Connect probe', 'HID probe', 'Scan chain', 'Reset TAP', 'Read pins', 'Run SVF']) {
      expect(disabled(button(out, l)), l).toBe(true);
    }
  });

  it('sample boundary tab lists pins with EXTEST disabled', () => {
    const out = html(<JtagWorkbench initialSample initialTab="boundary" />);
    expect(out).toContain('GPIO(1)');
    expect(out).toContain('IDCODE matches the BSDL');
    expect(out).toMatch(/aria-label="Drive LED\(0\) high" disabled=""/);
    expect(disabled(button(out, 'Sample boundary'))).toBe(true);
  });

  it('shows a TDO mismatch report', () => {
    const out = html(<MismatchTable mismatches={[{ line: 7, cmd: 'SDR', bit: 3, expected: '0A', got: '02', mask: 'FF' }]} />);
    for (const t of ['jtag-mismatches', 'SDR', '0A', '02']) expect(out).toContain(t);
  });

  it('lamp follows the real state', () => {
    expect(lampFor({ sample: true, connected: true })).toEqual({ state: 'idle', label: 'SAMPLE' });
    expect(lampFor({ connected: true, count: 2 })).toEqual({ state: 'ready', label: '2 in chain' });
    expect(lampFor({ lost: true, error: 'x' })).toEqual({ state: 'offline', label: 'Offline' });
    expect(lampFor({ connected: true, mismatch: true })).toEqual({ state: 'error', label: 'TDO mismatch' });
  });

  it('reports an unplugged probe only for its own device', () => {
    const listeners = new Set();
    const usb = { addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
    const mine = {};
    const gone = vi.fn();
    const stop = watchUnplug([usb, undefined], mine, gone);
    listeners.forEach((f) => f({ device: {} }));
    expect(gone).not.toHaveBeenCalled();
    listeners.forEach((f) => f({ device: mine }));
    expect(gone).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
  });
});
