import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import CmsisDapDebugger, { dapLamp, watchUnplug, claimProbe } from '../src/components/tools/CmsisDapDebugger';
import {
  parseHex32, resolveAddress, formatWatch, compareImage, decodeFault, hasFaultStatus, readFaultReport
} from '../src/utils/cortexDebug';
import { parseSvd } from '../src/utils/svd';
import { createSampleClient, SAMPLE_REGISTERS, SAMPLE_SVD, SAMPLE_SYMBOLS } from '../src/data/samples/cmsis-dapSample';

const render = (props) => renderToString(<CmsisDapDebugger {...props} />).replace(/<!-- -->/g, '');

describe('CmsisDapDebugger rendering', () => {
  it('opens with an empty state, the wiring table and one primary action', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No target attached');
    expect(html).toContain('DAP-LINK');
    expect(html).toContain('No probe');
    expect(html).toContain('SWCLK');
    expect(html).toContain('connect under reset');
    expect(html).toContain('Load sample target');
    expect(html).not.toContain('Simulated data');
  });

  it('sample mode is labelled, populated and keeps hardware actions off', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>Disconnect<');
    expect(html).toContain('0x2BA01477');
    expect(html).toContain('Cortex-M4 r0p1');
    expect(html).toContain('HardFault_Handler+0x4');
    expect(html).toContain('[sample] boot');
    for (const label of ['Halt', 'Resume', 'Step', 'Reset + halt', 'Start RTT']) {
      const button = html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*?${label.replace('+', '\\+')}(?:</span>)?</button>`))?.[0];
      expect(button, label).toContain('disabled=""');
      expect(button, label).toContain('Sample target');
    }
  });
});

describe('lamp, unplug and probe claim', () => {
  it('never calls the sample connected and reports an unplugged probe as offline', () => {
    expect(dapLamp({ sample: true, connected: true, targetState: 'halted' }).label).toBe('SAMPLE');
    expect(dapLamp({ unplugged: true }).state).toBe('offline');
    expect(dapLamp({ connected: true, targetState: 'halted' }).label).toBe('Halted');
    expect(dapLamp({ connected: true, targetState: 'running' }).label).toBe('Running');
    expect(dapLamp({ connected: false, error: 'x' }).state).toBe('error');
  });

  it('fires only for this device and removes its listener', () => {
    for (const kind of ['usb', 'hid']) {
      const bus = new EventTarget();
      const device = {};
      let gone = 0;
      const stop = watchUnplug({ kind, device }, () => { gone++; }, { [kind]: bus });
      const fire = (d) => bus.dispatchEvent(Object.assign(new Event('disconnect'), { device: d }));
      fire({});
      expect(gone).toBe(0);
      fire(device);
      expect(gone).toBe(1);
      stop();
      fire(device);
      expect(gone).toBe(1);
    }
    expect(() => watchUnplug(undefined, () => {}, null)()).not.toThrow();
  });

  it('waits for a background poll instead of dropping the action', async () => {
    const busy = { current: true };
    setTimeout(() => { busy.current = false; }, 20);
    await claimProbe(busy);
    expect(busy.current).toBe(true);
    await expect(claimProbe(busy, 15)).rejects.toThrow(/busy/);
  });
});

describe('typed input', () => {
  it('rejects bad hex with the position', () => {
    expect(parseHex32('0x20000000')).toBe(0x20000000);
    expect(() => parseHex32('0x20zz')).toThrow(/"z" at position 5/);
    expect(() => parseHex32('')).toThrow(/Enter a hex number/);
    expect(() => parseHex32('0x123456789')).toThrow(/32 bits/);
  });

  it('resolves symbols with offsets, falling back to hex', () => {
    expect(resolveAddress('main+0x12', SAMPLE_SYMBOLS)).toBe(0x08000212);
    expect(resolveAddress('tick_count', SAMPLE_SYMBOLS)).toBe(0x20000010);
    expect(resolveAddress('dead', SAMPLE_SYMBOLS)).toBe(0xdead);
    expect(() => resolveAddress('nothing_here', SAMPLE_SYMBOLS)).toThrow(/No symbol/);
    expect(() => resolveAddress('main', null)).toThrow(/load an ELF/);
  });

  it('formats watch values', () => {
    expect(formatWatch([0, 0, 0xbc, 0x41], 'float')).toEqual({ value: '23.5', hex: '0x41BC0000' });
    expect(formatWatch([0xff, 0xff], 'i16').value).toBe('-1');
    expect(formatWatch([0xff, 0xff, 0xff, 0xff], 'u32').value).toBe('4294967295');
  });
});

describe('verify only', () => {
  it('counts differences, names the first and never writes', async () => {
    const { target } = createSampleClient();
    const words = await target.readWords(0x08000000, 4);
    const bytes = new Uint8Array(new Uint32Array(words).buffer);
    expect(await compareImage(target, [{ addr: 0x08000000, data: bytes }])).toEqual({ bytes: 16, mismatches: 0, first: null });
    const changed = Uint8Array.from(bytes);
    changed[5] ^= 0xff;
    changed[9] ^= 0xff;
    const r = await compareImage(target, [{ addr: 0x08000000, data: changed }]);
    expect(r.mismatches).toBe(2);
    expect(r.first).toEqual({ addr: 0x08000005, expected: changed[5], actual: bytes[5] });
  });
});

describe('fault analyzer', () => {
  it('names the fault bits and reads the stacked frame', async () => {
    const c = createSampleClient();
    const r = await c.readFaultReport(SAMPLE_REGISTERS);
    expect(r.flags.CFSR.map((f) => f.name)).toEqual(['PRECISERR', 'BFARVALID']);
    expect(r.flags.HFSR.map((f) => f.name)).toEqual(['FORCED']);
    expect(r.status.BFAR).toBe(0x60000004);
    expect(r.frame.stack).toBe('MSP');
    expect(c.symbolFor(r.frame.regs.PC)).toBe('sensor_read+0x12');
  });

  it('reads only DFSR on cores without fault status registers, and no frame in thread mode', async () => {
    expect(hasFaultStatus(0x410cc601)).toBe(false);
    const read = [];
    const r = await readFaultReport({ readWord: async (a) => { read.push(a); return 2; } }, { cpuid: 0x410cc601, registers: [] });
    expect(read).toEqual([0xe000ed30]);
    expect(r.flags.DFSR[0].name).toBe('BKPT');
    expect(r.flags.CFSR).toBeUndefined();
    expect(r.frame).toBeNull();
    expect(decodeFault({ CFSR: 1 << 25 }).CFSR[0].name).toBe('DIVBYZERO');
  });
});

describe('sample target', () => {
  it('is generic, read only and refuses addresses outside the snapshot', async () => {
    const c = createSampleClient();
    expect(c.info.serial).toMatch(/SAMPLE/);
    await expect(c.target.writeWord(0x20000000, 1)).rejects.toThrow(/nothing can be written/);
    await expect(c.readMemory(0x90000000, 1)).rejects.toThrow(/not in the sample snapshot/);
    expect(parseSvd(SAMPLE_SVD).peripherals.map((p) => p.name)).toEqual(['GPIOA', 'TIM2', 'USART2']);
  });
});
