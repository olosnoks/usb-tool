import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import HelpTroubleshootingTab from '../src/components/tabs/HelpTroubleshootingTab';
import { ADAPTERS, DRIVERS, DISTROS, EXAMPLE_LSUSB, OS_LIST } from '../src/data/setupDrivers.js';
import { UDEV_RULES_PATH, UDEV_SETUP_COMMAND, buildRulesFile, udevRule } from '../src/data/udevRules.js';
import { USB_CHIP_DATABASE } from '../src/utils/usbDatabase.js';
import {
  SYMPTOMS, ruleEntries, parseCustomId, browserCapabilities, checklist, checklistText, detectOs, grantedDevices, identifyAdapters, safePort
} from '../src/utils/setupKit.js';

describe('udev generator', () => {
  it('sorts before 73-seat-late.rules so uaccess takes effect', () => {
    expect(UDEV_RULES_PATH.split('/').pop() < '73-seat-late.rules').toBe(true);
  });

  it('writes the right match keys for each node type', () => {
    expect(udevRule({ vid: '10c4', pid: 'ea60' }))
      .toBe('SUBSYSTEM=="tty", ATTRS{idVendor}=="10c4", ATTRS{idProduct}=="ea60", TAG+="uaccess", GROUP="dialout", MODE="0660", ENV{ID_MM_DEVICE_IGNORE}="1"');
    expect(udevRule({ vid: '0483', pid: 'df11', kind: 'usb' }, { group: 'plugdev' }))
      .toBe('SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="0483", ATTR{idProduct}=="df11", TAG+="uaccess", GROUP="plugdev", MODE="0660"');
    expect(udevRule({ vid: '2e8a', kind: 'hidraw' }, { uaccess: false, mode: '0600' }))
      .toBe('SUBSYSTEM=="hidraw", ATTRS{idVendor}=="2e8a", GROUP="dialout", MODE="0600"');
  });

  it('rejects wildcards, unknown groups and open modes', () => {
    expect(() => udevRule({ vid: '*' })).toThrow();
    expect(() => udevRule({ vid: '10c4' }, { group: 'x"' })).toThrow();
    expect(() => udevRule({ vid: '10c4' }, { mode: '0666' })).toThrow();
    expect(buildRulesFile([{ vid: '10c4', name: 'a\nRUN+="x"' }])).not.toMatch(/^RUN/m);
  });
});

describe('driver data', () => {
  it('uses only ids the app already knows', () => {
    for (const a of ADAPTERS) {
      if (a.key === '1a86:5512') continue; // utils/ch341aDriver.js
      expect(USB_CHIP_DATABASE[a.key], a.key).toBeTruthy();
    }
    expect(new Set(ADAPTERS.map((a) => a.key)).size).toBe(ADAPTERS.length);
    for (const d of DRIVERS) for (const o of OS_LIST) expect(d[o.id].note, `${d.id} ${o.id}`).toBeTruthy();
  });
});

describe('troubleshooter', () => {
  it('has a checklist for every symptom, OS and distribution', () => {
    for (const s of SYMPTOMS) {
      for (const o of OS_LIST) {
        for (const d of DISTROS) expect(checklist(s.id, o.id, { distro: d.id }).length, `${s.id} ${o.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('uses the family group and the typed port', () => {
    const arch = checklistText('t', checklist('permission', 'linux', { distro: 'arch', port: '/dev/ttyACM1' }));
    expect(arch).toContain('sudo usermod -a -G uucp $USER');
    expect(arch).toContain('/dev/ttyACM1');
    expect(checklistText('t', checklist('permission', 'linux', { distro: 'fedora' }))).toContain('-G dialout');
  });

  it('never puts shell syntax from the port box into a command', () => {
    expect(safePort('linux', '/dev/ttyUSB0; rm -rf ~')).toBe('/dev/ttyUSB0');
    expect(safePort('linux', '$(id)')).toBe('/dev/ttyUSB0');
  });
});

describe('identify and capabilities', () => {
  it('reads lsusb, Windows hardware ids and dmesg with line numbers', () => {
    expect(identifyAdapters(EXAMPLE_LSUSB).map((r) => r.key)).toEqual(['10c4:ea60', '1a86:7523', '0483:df11', '303a:1001']);
    const [win] = identifyAdapters('\nUSB\\VID_0403&PID_6001&REV_0600');
    expect(win).toMatchObject({ key: '0403:6001', line: 2 });
    expect(identifyAdapters('usb 1-2: New USB device found, idVendor=067b, idProduct=2303')[0].driver.module).toBe('pl2303');
    expect(identifyAdapters('nothing here')).toEqual([]);
  });

  it('explains why an API is missing', () => {
    const insecure = browserCapabilities({ nav: { serial: {}, userAgent: '' }, secure: false });
    expect(insecure[0].ok).toBe(false);
    expect(insecure[0].reason).toMatch(/secure context/);
    const caps = browserCapabilities({ nav: { usb: {}, userAgent: 'Linux; Android 15' }, secure: true });
    expect(caps.find((c) => c.id === 'usb').ok).toBe(true);
    expect(caps[0].reason).toMatch(/Android/);
    expect(detectOs('Mozilla/5.0 (X11; CrOS x86_64)')).toBe('chromeos');
  });

  it('lists granted devices without requesting any', async () => {
    const requestPort = vi.fn();
    const out = await grantedDevices({
      serial: { requestPort, getPorts: async () => [{ getInfo: () => ({ usbVendorId: 0x10c4, usbProductId: 0xea60 }) }] },
      usb: { getDevices: async () => { throw new Error('blocked'); } },
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ api: 'Serial', key: '10c4:ea60' });
    expect(requestPort).not.toHaveBeenCalled();
  });
});

describe('rule picker', () => {
  it('parses custom ids and rejects anything else', () => {
    expect(parseCustomId('1234:ABCD', 'usb')).toEqual({ vid: '1234', pid: 'abcd', kind: 'usb' });
    expect(parseCustomId('0x10c4', 'tty')).toEqual({ vid: '10c4', pid: null, kind: 'tty' });
    expect(parseCustomId('zz', 'tty')).toBeNull();
    expect(parseCustomId('*', 'tty')).toBeNull();
  });

  it('does not repeat a serial adapter already covered by its vendor rule', () => {
    const all = ruleEntries(new Set(['10c4:ea60', '0483:df11']), true, []);
    expect(all.some((e) => e.key === '10c4:ea60')).toBe(false);
    expect(all.some((e) => e.key === '0483:df11')).toBe(true);
    expect(ruleEntries(new Set(['10c4:ea60']), false, []).map((e) => e.key)).toEqual(['10c4:ea60']);
  });
});

describe('Setup tool', () => {
  const render = (props) => renderToString(<HelpTroubleshootingTab {...props} />).replace(/<!-- -->/g, '');
  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  it('opens on a symptom checklist for the chosen system, with a capability strip', () => {
    const linux = render({ initialOs: 'linux' });
    expect(linux).toContain('Check the cable and the port');
    expect(linux).toContain('lsusb');
    expect(linux).toContain('SETUP-KIT');
    expect(linux).toContain('Web Serial');
    const win = render({ initialOs: 'windows' });
    expect(win).toContain('Get-PnpDevice -Class Ports -PresentOnly');
    expect(win).not.toContain('>lsusb<');
  });

  it('shows the same install block the app and wiki share', () => {
    const html = render({ initialOs: 'linux', initialTab: 'rules' });
    const block = /<pre data-testid="udev-command"[^>]*>([\s\S]*?)<\/pre>/.exec(html)[1];
    expect(decode(block)).toBe(UDEV_SETUP_COMMAND);
  });

  it('labels the example as sample data', () => {
    const html = render({ initialTab: 'identify', initialText: EXAMPLE_LSUSB });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(render({ initialTab: 'identify', initialText: 'ID 0403:6001' })).not.toContain('Simulated data.');
  });

  it('says so when pasted text holds no id', () => {
    expect(render({ initialTab: 'identify', initialText: 'hello' })).toContain('No VID:PID found');
  });
});
