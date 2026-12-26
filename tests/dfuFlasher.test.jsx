import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import DfuFlasher from '../src/components/tools/DfuFlasher';
import { MemoryMap, HexPane } from '../src/components/tools/dfu/views';
import { DfuDevice, DFU_REQUEST, DFU_STATE, discoverDfuInterface } from '../src/utils/dfuDriver';
import { loadFirmware, planDownload, resolveElements } from '../src/utils/dfuImage';
import {
  actionReasons, downloadElements, eraseSectors, lampFor, verifyElements, watchUnplug, SAMPLE_REASON
} from '../src/utils/dfuSession';
import { SAMPLE_DEVICE, buildSampleDfu } from '../src/data/samples/dfuSample';

const F4 = '@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg';

/** A stand-in DfuSe bootloader with real erase / write / read behaviour. */
function makeUsbDevice() {
  const memory = new Uint8Array(0x20000);
  const erased = [];
  const calls = { leave: 0, blocks: 0 };
  let pointer = 0x08000000;
  let state = DFU_STATE.dfuIDLE;
  const config = new Uint8Array([9, 2, 18, 0, 1, 1, 0, 0x80, 50, 9, 0x21, 0x0b, 0xff, 0, 0x00, 0x04, 0x1a, 0x01]);
  const device = {
    vendorId: 0x1234,
    productId: 0x5678,
    productName: 'Bench bootloader',
    configuration: { configurationValue: 1 },
    configurations: [{ interfaces: [{ interfaceNumber: 0, alternates: [
      { alternateSetting: 0, interfaceClass: 0xfe, interfaceSubclass: 1, interfaceProtocol: 2, interfaceName: F4 }
    ] }] }],
    open: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    claimInterface: vi.fn(async () => {}),
    selectAlternateInterface: vi.fn(async () => {}),
    controlTransferIn: vi.fn(async (setup, length) => {
      if (setup.requestType === 'standard') return { status: 'ok', data: new DataView(config.slice(0, length).buffer) };
      if (setup.request === DFU_REQUEST.GETSTATUS) {
        return { status: 'ok', data: new DataView(new Uint8Array([0, 0, 0, 0, state, 0]).buffer) };
      }
      const from = pointer - 0x08000000 + (setup.value - 2) * 1024;
      return { status: 'ok', data: new DataView(memory.slice(from, from + length).buffer) };
    }),
    controlTransferOut: vi.fn(async (setup, data) => {
      if (setup.request === DFU_REQUEST.ABORT) state = DFU_STATE.dfuIDLE;
      if (setup.request === DFU_REQUEST.DNLOAD) {
        state = DFU_STATE.dfuDNLOAD_IDLE;
        if (!data.length) calls.leave += 1;
        else if (setup.value === 0) {
          const address = data.length === 5 ? new DataView(data.buffer).getUint32(1, true) : null;
          if (data[0] === 0x21) pointer = address;
          if (data[0] === 0x41) erased.push(address);
        } else {
          calls.blocks += 1;
          memory.set(data, pointer - 0x08000000 + (setup.value - 2) * 1024);
        }
      }
      return { status: 'ok', bytesWritten: data ? data.length : 0 };
    })
  };
  return { device, memory, erased, calls };
}

const image = Uint8Array.from({ length: 3000 }, (_, i) => (i * 13) & 0xff);

async function setup() {
  const fake = makeUsbDevice();
  const info = await discoverDfuInterface(fake.device);
  const driver = new DfuDevice(fake.device, 0, { transferSize: info.transferSize, dfuse: true });
  const elements = resolveElements(loadFirmware('app.bin', image), { alternates: info.alternates, selected: info.alternates[0] });
  const marks = [];
  const logs = [];
  const ctx = {
    driver, elements, dfuse: true, massErase: false, pageSize: 0, verify: true, leave: true,
    switchAlt: async () => {},
    log: (m) => logs.push(m),
    progress: () => {},
    mark: (el, upTo, state, failedAt) => marks.push([state, failedAt]),
    onErase: () => {},
    onLeaving: vi.fn()
  };
  return { ...fake, info, driver, elements, ctx, marks, logs };
}

describe('dfuSession transfers', () => {
  it('downloads, verifies and leaves, erasing only the covered sector', async () => {
    const { ctx, erased, calls, memory, marks } = await setup();
    await downloadElements(ctx);
    expect(erased).toEqual([0x08000000]);
    expect(calls).toEqual({ blocks: 3, leave: 1 });
    expect(Array.from(memory.slice(0, 3000))).toEqual(Array.from(image));
    expect(marks.some(([state]) => state === 'verified')).toBe(true);
    expect(ctx.onLeaving).toHaveBeenCalledTimes(1);
  });

  it('verify alone writes nothing and names the first mismatch address', async () => {
    const { ctx, calls, erased, memory, marks } = await setup();
    memory.set(image);
    memory[1234] ^= 0xff;
    await expect(verifyElements(ctx)).rejects.toThrow('0x080004D2');
    expect(marks).toContainEqual(['failed', 0x080004d2]);
    expect(erased).toEqual([]);
    expect(calls.blocks).toBe(0);
  });

  it('erases only the given sectors', async () => {
    const { driver, info, erased } = await setup();
    const states = [];
    await eraseSectors({
      driver, sectors: [info.alternates[0].region.sectors[1]], log: () => {}, progress: () => {},
      onSector: (s, state) => states.push(state)
    });
    expect(erased).toEqual([0x08004000]);
    expect(states).toEqual(['erasing', 'erased']);
  });

  it('plain DFU refuses an image in several pieces', async () => {
    const { ctx, calls } = await setup();
    await expect(downloadElements({ ...ctx, dfuse: false, elements: [ctx.elements[0], ctx.elements[0]] })).rejects.toThrow(/single image/);
    expect(calls.blocks).toBe(0);
  });
});

describe('DFU state rules', () => {
  it('reports unplug only for its own device, and the lamp goes offline', () => {
    const listeners = new Set();
    const usb = {
      addEventListener: (_, fn) => listeners.add(fn),
      removeEventListener: (_, fn) => listeners.delete(fn)
    };
    const mine = {};
    const gone = vi.fn();
    const stop = watchUnplug(usb, mine, gone);
    listeners.forEach((fn) => fn({ device: {} }));
    expect(gone).not.toHaveBeenCalled();
    listeners.forEach((fn) => fn({ device: mine }));
    expect(gone).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
    expect(lampFor({ connected: false }).state).toBe('offline');
  });

  it('sample mode reads SAMPLE and turns every transfer off with a reason', () => {
    expect(lampFor({ sample: true, connected: false })).toEqual({ state: 'idle', label: 'SAMPLE' });
    const why = actionReasons({ sample: true, hasFile: true, picked: 2, dfuse: true });
    expect(Object.values(why)).toEqual(Array(5).fill(SAMPLE_REASON));
  });
});

describe('DFU views', () => {
  it('starts with an empty state that says how to reach DFU mode', () => {
    const html = renderToString(<DfuFlasher />);
    expect(html).toContain('Put the board in DFU mode');
    expect(html).toContain('No device');
    expect(html).toContain('DFU-LOAD');
    expect(html).not.toContain('Simulated data');
  });

  it('draws the sample memory map with the sectors the sample image covers', () => {
    const { alternates } = SAMPLE_DEVICE.info;
    const fw = loadFirmware('s.dfu', buildSampleDfu());
    const covered = new Set(
      planDownload(resolveElements(fw, { alternates, selected: alternates[0] })).map((p) => `${p.alternate}:${p.sector.start}`)
    );
    const html = renderToString(
      <MemoryMap alternates={alternates} selectedIndex={0} states={{}} covered={covered} picked={new Set()} />
    );
    expect(html.match(/data-sector-state="image"/g)).toHaveLength(3);
    expect(html.match(/data-sector-state="idle"/g)).toHaveLength(5);
    expect(html).toContain('Option Bytes');
  });

  it('shows bytes with their addresses', () => {
    const html = renderToString(
      <HexPane sources={[{ key: 'a', label: 'File', address: 0x08000000, data: Uint8Array.of(0x53, 0x41) }]} sourceKey="a" />
    );
    expect(html).toContain('0x08000000');
    expect(html).toContain('SA');
  });
});
