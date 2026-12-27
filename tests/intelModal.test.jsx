import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import HardwareIntelligenceModal, { udevRule, hardwareId } from '../src/components/HardwareIntelligenceModal.jsx';
import {
  buildResults, categoryOf, linuxDriverOf, parseDeviceList, identifyDeviceList, deviceListCsv, EXAMPLE_DEVICE_LIST
} from '../src/utils/chipLookup';
import { USB_CHIP_DATABASE } from '../src/utils/usbDatabase';
import { parseVidPid, extractVidPid } from '../src/utils/usbIds';

const render = (props) => renderToString(<HardwareIntelligenceModal isOpen onClose={() => {}} {...props} />).replace(/<!-- -->/g, '');

describe('Chip Intelligence window', () => {
  it('renders nothing while closed', () => {
    expect(renderToString(<HardwareIntelligenceModal isOpen={false} onClose={() => {}} />)).toBe('');
  });

  it('first open shows the catalogue, one primary action and an empty sheet', () => {
    const out = render({});
    for (const s of ['data-product-shell', 'CHIP-DB', 'Look up', 'No part selected', 'Loading index', '10c4:ea60']) expect(out).toContain(s);
    expect(out).not.toContain('Connected serial port');
  });

  it('shows the connected port, including product id 0', () => {
    expect(render({ portInfo: { usbVendorId: 0x10c4, usbProductId: 0 } })).toContain('10c4:0000');
  });

  it('builds udev rules and hardware ids', () => {
    expect(udevRule(0x403, 0x6001)).toContain('ATTRS{idVendor}=="0403", ATTRS{idProduct}=="6001"');
    expect(hardwareId(0x10c4, 0xea60)).toBe('USB\\VID_10C4&PID_EA60');
  });
});

describe('ids inside other text', () => {
  it('reads hardware ids, udev rules, lsusb and dmesg lines', () => {
    const want = { vid: 0x10c4, pid: 0xea60 };
    for (const s of ['USB\\VID_10C4&PID_EA60\\0001', udevRule(0x10c4, 0xea60), 'Bus 001 Device 004: ID 10c4:ea60 Silicon Labs',
      'New USB device found, idVendor=10c4, idProduct=ea60', 'USB VID:PID=10C4:EA60 SER=1']) {
      expect(extractVidPid(s)).toEqual(want);
    }
    expect(parseVidPid('USB\\VID_10C4&PID_EA60')).toEqual(want);
    expect(extractVidPid('0000:00:14.0 USB controller')).toBeNull();
    expect(extractVidPid('ch340')).toBeNull();
  });
});

describe('ranked results', () => {
  it('has a category for every curated part and no stale driver ids', () => {
    for (const key of Object.keys(USB_CHIP_DATABASE)) expect(categoryOf(key), key).toBeTruthy();
    expect(linuxDriverOf('10c4:ea60')).toBe('cp210x');
    expect(linuxDriverOf('1234:5678')).toBeNull();
  });

  it('keeps the Debug Probe apart from the MicroPython CDC id', () => {
    expect(USB_CHIP_DATABASE['2e8a:000c'].chip).toMatch(/Debug Probe/);
    expect(USB_CHIP_DATABASE['2e8a:0005'].chip).toMatch(/MicroPython/);
  });

  it('puts curated matches first, adds usb.ids hits once, and keeps unknown ids', () => {
    const hits = [
      { kind: 'product', vid: 0x10c4, pid: 0xea60, vendor: 'Silicon Labs', name: 'dup' },
      { kind: 'product', vid: 0x10c4, pid: 0x0001, vendor: 'Silicon Labs', name: 'Other' }
    ];
    const rows = buildResults('silicon', 'all', hits);
    expect(rows.filter((r) => r.key === '10c4:ea60')).toHaveLength(1);
    expect(rows.at(-1)).toMatchObject({ key: '10c4:0001', source: 'usb.ids' });
    expect(buildResults('dead:beef')[0]).toMatchObject({ key: 'dead:beef', source: 'none', vendor: 'Unknown vendor' });
    expect(buildResults('', 'debug').map((r) => r.key).sort()).toEqual(['0483:374b', '2e8a:000c']);
  });
});

describe('pasted device list', () => {
  it('reports skipped lines by number and never throws on junk', () => {
    const r = parseDeviceList('\nID 10c4:ea60\n???\n');
    expect(r.devices).toEqual([{ line: 2, vid: 0x10c4, pid: 0xea60 }]);
    expect(r.skipped).toEqual([{ line: 3, text: '???' }]);
    expect(parseDeviceList(null)).toEqual({ devices: [], skipped: [] });
  });

  it('identifies the example and exports CSV', async () => {
    const { rows, skipped } = await identifyDeviceList(EXAMPLE_DEVICE_LIST);
    expect(rows).toHaveLength(7);
    expect(skipped).toHaveLength(1);
    const csv = deviceListCsv(rows);
    expect(csv.split('\n')).toHaveLength(8);
    expect(csv).toContain('1d6b:0002,Linux Foundation,2.0 root hub');
    expect(csv).toContain('dead:beef');
    expect(csv).toContain('not found');
  });
});
