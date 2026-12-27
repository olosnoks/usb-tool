import React from 'react';
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import FpgaProgrammerWorkbench, { fpgaLamp, confirmText } from '../src/components/tools/FpgaProgrammerWorkbench.jsx';
import { eraseRows } from '../src/components/tools/FpgaProgrammerViews.jsx';
import { inspectBitstream, parseAddress, rangeProblem, parseBitstreamHeader, BOARD_PRESETS } from '../src/utils/fpgaProgrammer';
import { buildSampleBitstream, sampleLog } from '../src/data/samples/fpga-programmerSample';

const text = (el) => renderToString(el).replace(/<!-- -->/g, '');

// Server render of the idle (not connected) tool: proves the module loads without a browser
// and that it shows only the not-connected state, with the untested-on-hardware warning.
describe('FpgaProgrammerWorkbench', () => {
  it('renders the disconnected state', () => {
    const html = text(<FpgaProgrammerWorkbench />);
    expect(html).toContain('Connect FTDI (WebUSB)');
    expect(html).toContain('Not connected');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('Written without hardware access');
    expect(html).toContain('iCEstick (HX1K)');
    expect(html).toContain('ICE-PROG');
    expect(html).toContain('No bitstream');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample device and disables hardware actions with a reason', () => {
    const html = text(<FpgaProgrammerWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('Sample device: exit the sample to use hardware.');
    expect(html).toContain('sample-blinky-hx1k.bin');
    expect(html).toContain('EF4016');
    expect(html).toMatch(/<button[^>]*data-testid="fpga-run"[^>]*disabled/);
  });

  it('offers all five operations', () => {
    const html = text(<FpgaProgrammerWorkbench />);
    for (const label of ['Program flash', 'Program SRAM', 'Verify flash', 'Read flash', 'Erase flash']) expect(html).toContain(label);
  });

  it('picks the lamp from real state', () => {
    expect(fpgaLamp({ sample: true, connected: true }).label).toBe('SAMPLE');
    expect(fpgaLamp({ lost: true }).state).toBe('offline');
    expect(fpgaLamp({ connected: true }).state).toBe('ready');
    expect(fpgaLamp({ connected: true, result: { ok: false, short: 'Verify failed' } })).toEqual({ state: 'error', label: 'Verify failed' });
  });

  it('names the whole erased range in the confirmation', () => {
    const msg = confirmText({ op: 'program', fileName: 'a.bin', offset: 0x1100, length: 100, flash: { id: 'EF4016', manufacturer: 'Winbond' } });
    expect(msg).toContain('a.bin');
    expect(msg).toContain('JEDEC EF4016');
    expect(msg).toContain('0x001000 to 0x001FFF');
    expect(confirmText({ op: 'erase', offset: 0, length: 70000 })).toContain('0x000000 to 0x011FFF');
  });

  it('groups erase operations for the flash map', () => {
    expect(eraseRows(0, 70000).map((r) => [r.size, r.count])).toEqual([[65536, 1], [4096, 2]]);
  });
});

describe('addresses and ranges', () => {
  it('rejects trailing garbage instead of truncating it', () => {
    expect(parseAddress('0x20000')).toBe(0x20000);
    expect(parseAddress('4096')).toBe(4096);
    expect(parseAddress('')).toBe(0);
    for (const bad of ['0x1G', '0x', '-1', '1e3', '12abc']) expect(parseAddress(bad)).toBeNaN();
  });

  it('refuses ranges past the flash or past 3-byte addressing', () => {
    expect(rangeProblem(0, 100, 4096)).toBe('');
    expect(rangeProblem(4000, 100, 4096)).toMatch(/does not fit/);
    expect(rangeProblem(0xffff00, 0x200)).toMatch(/16 MB/);
    expect(rangeProblem(0, 0)).toMatch(/at least 1/);
  });
});

describe('bitstream header', () => {
  it('reads die, comment and settings from the sample', () => {
    const { header, ok } = inspectBitstream(buildSampleBitstream());
    expect(ok).toBe(true);
    expect(header).toMatchObject({ die: '1k', cramWidth: 332, cramHeight: 144, bramBytes: 8192, oscillator: 'low', warmboot: true, crc: true, complete: true });
    expect(header.comment).toEqual(['Sample bitstream (made-up)', 'blinky']);
    expect(sampleLog(1).every((l) => l.ts === 'sample')).toBe(true);
  });

  it('matches the preset die names', () => {
    expect(BOARD_PRESETS.map((p) => p.die)).toEqual(['1k', '5k', '5k', '8k', undefined]);
    const lp384 = fs.readFileSync(new URL('./fixtures/fpga-programmer/lp384-sample.bin', import.meta.url));
    expect(inspectBitstream(lp384).header.die).toBe('384');
  });

  it('lists the images of a multi-boot file', () => {
    const boot = new Uint8Array(160);
    for (let i = 0; i < 5; i++) boot.set([0x7e, 0xaa, 0x99, 0x7e, 0x92, 0x00, 0x00, 0x44, 0x03, i, 0x00, 0xa0, 0x82, 0x00, 0x00, 0x01, 0x08], i * 32);
    expect(parseBitstreamHeader(boot, 0).bootAddresses).toEqual([0xa0, 0x100a0, 0x200a0, 0x300a0, 0x400a0]);
  });

  it('survives truncated and junk commands', () => {
    const cut = buildSampleBitstream().subarray(0, 60);
    expect(() => parseBitstreamHeader(cut, inspectBitstream(cut).syncOffset)).not.toThrow();
    expect(parseBitstreamHeader(Uint8Array.of(0x7e, 0xaa, 0x99, 0x7e, 0xff, 0xff), 0).die).toBeNull();
  });

  it('says why a .asc file is not accepted', () => {
    const asc = fs.readFileSync(new URL('./fixtures/fpga-programmer/not-packed.asc', import.meta.url));
    expect(inspectBitstream(asc).reason).toMatch(/icepack/);
  });
});
