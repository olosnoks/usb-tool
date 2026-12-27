// No DOM in this repo: the component runs as a plain function on the small hook
// runtime from tests/helpers, and its element tree is inspected directly.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const api = vi.hoisted(() => ({ identify: vi.fn(), dump: vi.fn(), verify: vi.fn() }));
vi.mock('react', async (orig) => {
  const hooks = (await import('./helpers/hardwareControlsHarness.js')).mockReactHooks(await orig());
  const useCallback = (fn) => fn;
  return { ...hooks, useCallback, default: { ...hooks.default, useCallback } };
});
vi.mock('../src/utils/espFlashDump', async (orig) => ({
  ...(await orig()),
  isWebSerialSupported: () => true,
  identifyEsp: api.identify,
  dumpFlashViaStub: api.dump,
  verifyFlashRegion: api.verify
}));

import EspMemoryInspector, { parseSize } from '../src/components/EspMemoryInspector';
import { mount } from './helpers/hardwareControlsHarness.js';

/** Every element reachable through any prop (toolbar, actions, split panes...). */
const elements = (view) => {
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!React.isValidElement(n)) return;
    out.push(n);
    Object.values(n.props).forEach(walk);
  };
  view.all().slice(0, 1).forEach(walk);
  return out;
};
const textOf = (n) => (Array.isArray(n) ? n.map(textOf).join('')
  : React.isValidElement(n) ? textOf(n.props.children)
    : typeof n === 'string' || typeof n === 'number' ? String(n) : '');
const button = (view, label) => elements(view).find((n) => typeof n.props.onClick === 'function'
  && (n.props.label === label || textOf(n).trim() === label));
const find = (view, name) => elements(view).find((n) => n.type?.name === name);
const status = (view) => view.status().label;
const alertText = (view) => textOf(elements(view).find((n) => n.props.role === 'alert'));
const press = async (view, label) => {
  button(view, label).props.onClick();
  await new Promise((r) => setTimeout(r, 20));
};

let listeners;
beforeEach(() => {
  listeners = {};
  vi.stubGlobal('navigator', { serial: { addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener: () => {} } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Silicon Memory Dump workbench', () => {
  it('shows an empty state with no chip', () => {
    const view = mount(EspMemoryInspector);
    expect(find(view, 'EmptyState').props.title).toBe('No chip read yet');
    expect(status(view)).toBe('No chip');
    expect(button(view, 'Full Flash Backup').props.disabled).toBe(true);
  });

  it('explores the sample chip with hardware off', async () => {
    const view = mount(EspMemoryInspector);
    await press(view, 'Sample device');
    expect(status(view)).toBe('SAMPLE');
    expect(find(view, 'DemoBanner')).toBeTruthy();
    expect(button(view, 'Read chip').props.disabled).toBe(true);
    expect(button(view, 'Dump to .bin').props.disabled).toBe(true);
    expect(find(view, 'ChipCard').props.security.secureBoot.state).toBe('on');

    const map = find(view, 'FlashMap');
    map.props.onAction(map.props.regions.find((r) => r.name === 'nvs'));
    await new Promise((r) => setTimeout(r, 20));
    expect(find(view, 'HexViewer').props.base).toBe(0x9000);
    expect(button(view, 'Verify on chip').props.disabled).toBe(true);
    expect(find(view, 'SaveButton').props.disabled).toBe(true);

    await press(view, 'Exit sample');
    expect(find(view, 'EmptyState')).toBeTruthy();
    expect(api.identify).not.toHaveBeenCalled();
  });

  it('reads a chip, dumps, verifies and goes offline on unplug', async () => {
    const port = {};
    api.identify.mockResolvedValue({ port, info: { chip: 'ESP32-C6 (revision v0.1)', family: 'ESP32-C6', flash: null }, table: null, tableError: 'No partition entries found' });
    api.dump.mockResolvedValue({ port, data: new Uint8Array([0x61, 0x62, 0x63]) });
    api.verify.mockResolvedValue({ port, match: false, chipMd5: '11', localMd5: '22' });
    const view = mount(EspMemoryInspector);
    await press(view, 'Read chip');
    expect(status(view)).toBe('Chip read');
    const page = () => elements(view).map(textOf).join(' ');
    expect(page()).toContain('No eFuse map for ESP32-C6');
    expect(page()).toContain('No partition table: No partition entries found');

    await press(view, 'Dump to .bin');
    expect(api.dump.mock.calls[0][0]).toMatchObject({ startOffset: 0x9000, length: 20480, port });
    expect(textOf(elements(view).find((n) => n.props['data-testid'] === 'dump-sha')))
      .toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    await press(view, 'Verify on chip');
    expect(page()).toContain('Different: chip MD5 11');

    listeners.disconnect({ target: port });
    expect(status(view)).toBe('Unplugged');
  });

  it('reports errors inline, including a bad range', async () => {
    api.identify.mockRejectedValue(new Error('Failed to open serial port'));
    const view = mount(EspMemoryInspector);
    await press(view, 'Read chip');
    expect(alertText(view)).toContain('port is in use');
    elements(view).find((n) => n.type === 'input' && n.props.value === '20480').props.onChange({ target: { value: 'lots' } });
    await press(view, 'Dump to .bin');
    expect(alertText(view)).toContain('hex start offset');
    expect(api.dump).not.toHaveBeenCalled();
  });

  it('parses size forms', () => {
    expect([parseSize('4096'), parseSize('0x1000'), parseSize('4K'), parseSize('2MB')]).toEqual([4096, 4096, 4096, 2097152]);
    expect(parseSize('-1')).toBeNaN();
  });
});

