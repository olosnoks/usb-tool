import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import Ch341aProgrammer from '../src/components/tools/Ch341aProgrammer';
import HardwareProgrammersSuite from '../src/components/tools/HardwareProgrammersSuite';
import { Ch341aClient, Ch341, SpiFlash, SPI_CMD } from '../src/utils/ch341aDriver';
import { parseHexImage, loadImage, checksums, parsePattern, findBytes, chipMap, parseNumber } from '../src/utils/ch341aBuffer';
import { lampFor, nextAction, verifyReference, watchUnplug, wouldLose } from '../src/utils/ch341aSession';
import { SAMPLE_CHIP, buildSampleImage, buildSampleBackup, sampleStatus } from '../src/data/samples/ch341aSample';
import { createSimulatedCh341 } from './helpers/sim/ch341';

const simFlash = async (opts) => {
  const t = createSimulatedCh341(opts);
  const ch = new Ch341(t);
  await ch.configure(1);
  await ch.enablePins(true);
  const flash = new SpiFlash(ch);
  await flash.identify();
  await flash.unprotect();
  return { t, flash };
};

describe('driver additions', () => {
  it('uses a 64 KB block erase when many sectors of a covered block need one', async () => {
    const { t, flash } = await simFlash();
    t.state.flash.fill(0x00, 0, 0x20000);
    const data = Uint8Array.from({ length: 0x10000 }, (_, i) => (i * 7) & 0xff);
    t.state.log.length = 0;
    const r = await flash.write(0x10000, data);
    expect(r).toMatchObject({ blocks: 1, erased: 0 });
    expect(t.state.log).toContain(SPI_CMD.BLOCK_ERASE_64K);
    expect(t.state.log).not.toContain(SPI_CMD.SECTOR_ERASE);
    expect(Array.from(t.state.flash.subarray(0x10000, 0x10100))).toEqual(Array.from(data.subarray(0, 0x100)));
    expect(t.state.flash[0xffff]).toBe(0); // the neighbouring block is untouched
  });

  it('blank-checks a range and reports the first byte that is not FF', async () => {
    const { flash } = await simFlash();
    expect(await flash.blankCheck(0x2000, 0x2000)).toMatchObject({ blank: true });
    expect(await flash.blankCheck(0, 0x2000)).toEqual({ blank: false, address: 0, value: 0x41 });
  });

  it('stops a read when cancelled', async () => {
    const { flash } = await simFlash();
    const signal = { aborted: false };
    await expect(flash.read(0, 0x10000, () => { signal.aborted = true; }, signal)).rejects.toThrow(/Cancelled/);
  });
});

describe('buffer utilities', () => {
  const HEX = ':04001000DEADBEEFB4\n:00000001FF\n';
  it('converts Intel HEX to binary at its own address instead of writing the text', () => {
    const out = loadImage('a.hex', new TextEncoder().encode(HEX)).data;
    expect(out.length).toBe(0x14);
    expect(Array.from(out.subarray(0x0e))).toEqual([0xff, 0xff, 0xde, 0xad, 0xbe, 0xef]);
  });

  it('reports the line of malformed HEX', () => {
    expect(() => parseHexImage(':04001000DEADBEEF00\n')).toThrow(/line 1.*checksum/);
    expect(() => parseHexImage(':00000001FF'.replace(':', ''))).toThrow(/line 1/);
    expect(() => parseHexImage(':04001000DEADBEEFB4\n')).toThrow(/end-of-file/);
    expect(() => parseHexImage(':020000040800F2\n:0100000000FF\n:00000001FF')).toThrow(/beyond/);
  });

  it('computes checksums, searches and maps the buffer', () => {
    const d = new TextEncoder().encode('123456789');
    expect(checksums(d)).toMatchObject({ crc32: 'CBF43926', sum16: '01DD', sha256: '15e2b0d3c33891ebb0f1ef609ec419420c20e320ce94c65fbc8c3312448eb225' });
    expect(findBytes(d, parsePattern('34 35', 'hex'))).toBe(3);
    expect(findBytes(d, parsePattern('12', 'text'), 1)).toBe(0); // wraps
    expect(() => parsePattern('5g', 'hex')).toThrow(/position 2/);
    expect(() => parseNumber('12q', 'Start')).toThrow(/Start/);
    expect(parseNumber('64K', 'x')).toBe(65536);
    expect(chipMap(Uint8Array.from([0xff, 0xff, 1, 1]), Uint8Array.from([0xff, 0xff, 1, 2]), 2).map((c) => c.kind)).toEqual(['blank', 'diff']);
  });

  it('ships a generic sample chip whose backup differs', () => {
    expect(buildSampleImage().length).toBe(SAMPLE_CHIP.sizeBytes);
    expect(buildSampleBackup()).not.toEqual(buildSampleImage());
    expect(sampleStatus().protected).toBe(true);
  });
});

/** The opening tag of the button with this visible text. */
const buttonTag = (html, text) => {
  const found = html.match(/<button[^>]*>(?:(?!<\/button>).)*<\/button>/g).find((b) => b.replace(/<[^>]+>/g, '').trim() === text);
  return found && found.slice(0, found.indexOf('>') + 1);
};
const HARDWARE = ['Detect', 'Read', 'Erase', 'Blank check', 'Write', 'Verify'];

describe('CH341A programmer window', () => {
  it('opens empty and offline with the hardware keys off', () => {
    const html = renderToString(<Ch341aProgrammer />);
    expect(html).toContain('Empty buffer');
    expect(html).toContain('data-state="offline"');
    for (const name of HARDWARE) expect(buttonTag(html, name), name).toContain('disabled');
    expect(buttonTag(html, 'Connect CH341A')).not.toContain('disabled=""');
  });

  it('sample mode is labelled, reads SAMPLE and disables hardware', () => {
    const html = renderToString(<Ch341aProgrammer initialSample />);
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE</span>');
    expect(html).toContain('SAMPLE25Q05');
    expect(html).toContain('data-testid="hex-editor"');
    for (const name of [...HARDWARE, 'Connect CH341A', 'Read status', 'Unprotect']) expect(buttonTag(html, name), name).toContain('disabled=""');
    expect(buttonTag(html, 'Save .bin')).toContain('data-primary');
  });

  it('goes offline when the claimed programmer is unplugged', async () => {
    const listeners = {};
    const usb = { addEventListener: (k, f) => { listeners[k] = f; }, removeEventListener: (k) => { delete listeners[k]; } };
    const client = new Ch341aClient(() => {});
    const transport = createSimulatedCh341();
    transport.device = {};
    await client._attach(transport);
    let gone = 0;
    const stop = watchUnplug(usb, client, () => { gone++; });
    listeners.disconnect({ device: {} });
    expect(gone).toBe(0);
    listeners.disconnect({ device: transport.device });
    expect(gone).toBe(1);
    expect(lampFor({ unplugged: true, connected: false })).toEqual({ state: 'offline', label: 'Unplugged' });
    stop();
    expect(listeners.disconnect).toBeUndefined();
  });

  it('lights one next step and never calls sample mode connected', () => {
    expect(lampFor({ sample: true, connected: true }).label).toBe('SAMPLE');
    expect(nextAction({ connected: false })).toBe('connect');
    expect(nextAction({ connected: true, needsDetect: true })).toBe('detect');
    expect(nextAction({ connected: true })).toBe('read');
    expect(nextAction({ connected: true, image: { origin: 'chip', saved: false } })).toBe('save');
    expect(nextAction({ connected: true, image: { origin: 'file' } })).toBe('write');
  });
});

describe('buffer safety', () => {
  it('asks before losing edits or an unsaved chip read, not a saved or untouched one', () => {
    expect(wouldLose(null, 0)).toBe(false);
    expect(wouldLose({ origin: 'chip', saved: false }, 0)).toBe(true);
    expect(wouldLose({ origin: 'chip', saved: true }, 3)).toBe(false);
    expect(wouldLose({ origin: 'file', saved: false }, 0)).toBe(false);
    expect(wouldLose({ origin: 'file', saved: false }, 2)).toBe(true);
    expect(wouldLose({ origin: 'sample', saved: false }, 0)).toBe(false);
  });

  it('marks only verified bytes after a partial verify', () => {
    const data = Uint8Array.from([1, 2, 3, 4]);
    expect(Array.from(verifyReference(data, Uint8Array.from([1, 9])))).toEqual([1, 9, 3, 4]);
    expect(Array.from(data)).toEqual([1, 2, 3, 4]);
  });
});

describe('programmer suite host', () => {
  it('routes tool ids to tabs', () => {
    for (const [id, name] of [['programmers', 'CH341A flash'], ['ch341a', 'CH341A flash'], ['cmsis-dap', 'CMSIS-DAP'], ['jtag-programmer', 'JTAG / SVF'], ['avr-isp', 'AVR ISP']]) {
      const html = renderToString(<HardwareProgrammersSuite initialTab={id} />);
      const selected = html.match(/aria-selected="true"[^>]*>([^<]*)</)[1];
      expect(selected, id).toBe(name);
    }
  });
});
