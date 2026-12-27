import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import KeyboardTesterWorkbench, { keyboardLamp } from '../src/components/tools/KeyboardTesterWorkbench.jsx';
import {
  SAMPLE_TESTER_STATE, SAMPLE_DEFINITION, SAMPLE_VIA
} from '../src/data/samples/keyboard-testerSample.js';
import {
  ViaClient, decodeKeycode, parseKeycodeText, parseViaDefinition
} from '../src/utils/keyboardVia';
import {
  buildKeyboardLayout, layoutKeyCodes, applyKeyEvent, createTesterState, releaseHeld, keyCoverage, parseChatterMs
} from '../src/utils/keyboardVia/keyTester';
import { parseViaLayout, keycodeGroups, keyLegend, keymapExport } from '../src/utils/keyboardVia/definition';

const html = (props) => renderToString(<KeyboardTesterWorkbench {...props} />).replace(/<!-- -->/g, '');
const ev = (type, code, t) => ({ type, code, key: code, location: 0, repeat: false, timeStamp: t });

// Server render: no navigator.hid or window access at module load.
describe('KeyboardTesterWorkbench', () => {
  it('opens on an empty key test', () => {
    const out = html();
    expect(out).toContain('data-product-shell');
    expect(out).toContain('KEY-TEST');
    expect(out).toContain('No events yet.');
    expect(out).toContain('Click to test');
    expect(out).toContain('0/104');
    expect(out).not.toContain('Simulated data');
  });

  it('shows an empty state on the VIA views with no keyboard', () => {
    for (const initialMode of ['keymap', 'matrix']) {
      const out = html({ initialMode });
      expect(out).toContain('No VIA keyboard open');
      expect(out).toContain('Open VIA keyboard');
      expect(out).toContain('No keyboard');
      expect(out).not.toContain('VIA linked');
    }
  });

  it('labels the sample device and draws its keymap and matrix', () => {
    const test = html({ initialSample: true });
    expect(test).toContain('Simulated data');
    expect(test).toContain('SAMPLE');
    expect(test).toContain('CHATTER');
    const keymap = html({ initialSample: true, initialMode: 'keymap' });
    expect(keymap).toContain('data-keymap="physical"');
    expect(keymap).toContain('LT(1, KC_CAPS)');
    expect(keymap).not.toContain('VIA linked');
    expect(html({ initialSample: true, initialMode: 'matrix' })).toContain('data-switch="on"');
  });

  it('turns the lamp offline when the keyboard is unplugged, and SAMPLE wins', () => {
    expect(keyboardLamp({ mode: 'keymap', lost: true })).toEqual({ state: 'offline', label: 'Keyboard unplugged' });
    expect(keyboardLamp({ mode: 'matrix', linked: true, polling: true }).state).toBe('busy');
    expect(keyboardLamp({ sample: true, mode: 'keymap', linked: true }).label).toBe('SAMPLE');
  });
});

describe('keyboard tester fixes', () => {
  it('forgets held keys when the test area loses focus', () => {
    let s = applyKeyEvent(createTesterState(), ev('down', 'MetaLeft', 1));
    s = releaseHeld(s);
    expect(s.down).toEqual({});
    expect(s.ever.MetaLeft).toBe(true);
    s = applyKeyEvent(s, ev('down', 'KeyA', 50));
    expect(s.maxSimultaneous).toBe(1);
  });

  it('counts PrintScreen, which some systems report only on release', () => {
    const s = applyKeyEvent(createTesterState(), ev('up', 'PrintScreen', 5));
    expect(s.ever.PrintScreen).toBe(true);
    expect(s.counts.PrintScreen).toBe(1);
    // Any other stray release (the Enter that pressed a button) is not a tested key.
    expect(applyKeyEvent(createTesterState(), ev('up', 'Enter', 5)).ever.Enter).toBeUndefined();
  });

  it('records hold time and the gap since the previous event', () => {
    let s = applyKeyEvent(createTesterState(), ev('down', 'KeyA', 100));
    s = applyKeyEvent(s, ev('up', 'KeyA', 162.5));
    expect(s.log[1]).toMatchObject({ holdMs: 62.5, deltaMs: 62.5 });
  });

  it('accepts a chatter window only once it is a whole number from 1 to 200', () => {
    expect(parseChatterMs('')).toBe(null);
    expect(parseChatterMs('50')).toBe(50);
    expect(parseChatterMs('0')).toBe(null);
    expect(parseChatterMs('201')).toBe(null);
  });

  it('writes the media codes for KC_MUTE and volume, not the keyboard-page ones', () => {
    expect(parseKeycodeText('KC_MUTE')).toBe(0xa8);
    expect(parseKeycodeText('KC_VOLU')).toBe(0xa9);
    expect(decodeKeycode(0xaa).label).toBe('KC_VOLD');
    expect(decodeKeycode(0x7f).label).toBe('KC_KB_MUTE');
  });

  it('reads back every label it prints for composite keycodes', () => {
    for (const code of [0x0104, 0x0304, 0x1104, 0x2204, 0x4228, 0x5201, 0x5223, 0x52c1]) {
      expect(parseKeycodeText(decodeKeycode(code).label)).toBe(code);
    }
    expect(parseKeycodeText('LCTL|RSFT(KC_A)')).toBe(null);
    expect(parseKeycodeText('LT(16, KC_A)')).toBe(null);
  });

  it('fails the request in flight as soon as the keyboard is closed', async () => {
    const client = new ViaClient({ send: async () => {}, timeoutMs: 5000 });
    const pending = client.protocolVersion();
    await Promise.resolve();
    await Promise.resolve();
    client.close();
    await expect(pending).rejects.toThrow(/closed/);
    await expect(client.layerCount()).rejects.toThrow(/closed/);
  });
});

describe('board sizes, coverage and VIA definitions', () => {
  it('draws a 60% board', () => {
    const codes = layoutKeyCodes(buildKeyboardLayout({ size: '60' })).map((k) => k.c);
    expect(codes.length).toBe(61);
    expect(codes).toContain('Escape');
    expect(codes).not.toContain('Backquote');
    expect(layoutKeyCodes(buildKeyboardLayout({ size: '60', iso: true })).length).toBe(62);
  });

  it('lists the keys not tested yet and the ones not drawn', () => {
    let s = applyKeyEvent(createTesterState(), ev('down', 'KeyA', 1));
    s = applyKeyEvent(s, ev('down', 'F13', 2));
    const c = keyCoverage(s, buildKeyboardLayout({ size: '60' }));
    expect([c.tested, c.total, c.untested.length]).toEqual([1, 61, 60]);
    expect(c.extra).toEqual(['F13']);
  });

  it('places KLE keys, skipping other layout choices and junk', () => {
    const geo = parseViaLayout(JSON.stringify({
      layouts: { keymap: [{ name: 'meta' }, [{ x: 1 }, '0,0', { w: 2 }, '0,1'], ['1,0\n\n\n0,0', '1,1\n\n\n0,1', 'e0']] }
    }));
    expect(geo.keys.map((k) => [k.row, k.col, k.x, k.y, k.w])).toEqual([[0, 0, 1, 0, 1], [0, 1, 2, 0, 2], [1, 0, 0, 1, 1]]);
    expect([geo.width, geo.height]).toEqual([4, 2]);
    expect(parseViaLayout('{"matrix":{}}')).toBe(null);
    expect(parseViaLayout('not json')).toBe(null);
  });

  it('keeps the sample data consistent', () => {
    const def = parseViaDefinition(SAMPLE_DEFINITION);
    expect([def.rows, def.cols]).toEqual([SAMPLE_VIA.rows, SAMPLE_VIA.cols]);
    expect(parseViaLayout(SAMPLE_DEFINITION).keys.length).toBe(61);
    expect(SAMPLE_VIA.keymap.length).toBe(SAMPLE_VIA.info.layers);
    expect(SAMPLE_VIA.keymap.flat(2).every((c) => Number.isInteger(c))).toBe(true);
    expect(SAMPLE_TESTER_STATE.maxSimultaneous).toBe(8);
    expect(Object.keys(SAMPLE_TESTER_STATE.chatter)).toEqual(['KeyE']);
  });

  it('offers only layer keys the keyboard has, and exports names', () => {
    const layers = keycodeGroups(2).find((g) => g.id === 'layers').codes.map((c) => decodeKeycode(c).label);
    expect(layers).toContain('MO(1)');
    expect(layers).not.toContain('MO(2)');
    expect(keyLegend(0x2c)).toBe('Space');
    const file = JSON.parse(keymapExport({ name: 'x', rows: 1, cols: 2, keymap: [[[4, 0x5600]]] }));
    expect(file.layers).toEqual([[['KC_A', '0x5600']]]);
  });
});
