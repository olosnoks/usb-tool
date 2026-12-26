import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { PINOUT_BOARDS, getBoard, searchPins } from '../src/data/pinouts.js';
import { KNOWN_TOOL_IDS } from '../src/components/ToolRegistry.jsx';
import { SIDEBAR_SECTIONS } from '../src/components/layout/Sidebar.jsx';
import PinoutModal from '../src/components/PinoutModal.jsx';
import { PIN_FUNCTIONS, PINOUT_CATEGORIES, pinHasFunction, pinsToText } from '../src/data/pinouts.js';
import { PINOUT_RECIPES, getRecipe, dividerOutput } from '../src/data/pinoutRecipes.js';
import { layoutBoard, layoutRecipe, pinLabel, wrapText } from '../src/utils/pinoutDiagram.js';
import { exportStyle, printDocument } from '../src/utils/pinoutExport.js';
import { UDEV_RULES_TEXT, UDEV_SETUP_COMMAND, UDEV_VENDORS, buildUdevRules } from '../src/data/udevRules.js';

const SIDEBAR_IDS = new Set(SIDEBAR_SECTIONS.flatMap((s) => s.items || []).map((i) => i.id));
const VALID_TOOL_IDS = new Set([...KNOWN_TOOL_IDS, ...SIDEBAR_IDS]);

describe('pinout data (DAT-8)', () => {
  it('has the required boards', () => {
    const ids = PINOUT_BOARDS.map((b) => b.id);
    for (const id of ['esp32', 'esp32-s3', 'esp32-c3', 'esp8266', 'esp32-cam', 'rp2040', 'arduino-avr', 'bluepill', 'swd10', 'jtag20', 'soic8', 'usb-c', 'ftdi', 'shifter']) {
      expect(ids, id).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has no duplicate pin numbers per board and every pin belongs to a declared group', () => {
    for (const b of PINOUT_BOARDS) {
      const pins = b.pins.map((p) => p.pin);
      expect(new Set(pins).size, `${b.id} duplicate pins: ${pins.filter((p, i) => pins.indexOf(p) !== i)}`).toBe(pins.length);
      const groups = new Set(b.groups.map((g) => g.id));
      for (const p of b.pins) {
        expect(groups.has(p.group), `${b.id}:${p.pin} group ${p.group}`).toBe(true);
        expect(p.name && p.fn, `${b.id}:${p.pin} needs name and fn`).toBeTruthy();
      }
    }
  });

  it('every referenced tool id exists', () => {
    for (const b of PINOUT_BOARDS) {
      for (const t of b.tools) {
        expect(VALID_TOOL_IDS.has(t.id), `${b.id} references unknown tool "${t.id}"`).toBe(true);
        expect(t.label).toBeTruthy();
      }
    }
  });

  it('well-known facts are right', () => {
    const pin = (b, p) => getBoard(b).pins.find((x) => x.pin === p);
    expect(pin('rp2040', '1').name).toBe('GP0');
    expect(pin('rp2040', '40').name).toBe('VBUS');
    expect(getBoard('rp2040').pins).toHaveLength(40);
    expect(getBoard('swd10').pins).toHaveLength(10);
    expect(getBoard('jtag20').pins).toHaveLength(20);
    expect(pin('soic8', '1').name).toBe('/CS');
    expect(pin('soic8', '8').name).toBe('VCC');
    expect(pin('esp32-s3', 'GPIO19').name).toBe('USB D-');
    expect(pin('esp32-s3', 'GPIO20').name).toBe('USB D+');
    expect(pin('esp32-c3', 'GPIO18').name).toBe('USB D-');
    expect(pin('bluepill', 'PA13').name).toBe('SWDIO');
    expect(pin('esp32', 'GPIO1').name).toBe('U0TXD');
    expect(pin('esp32', 'GPIO3').name).toBe('U0RXD');
  });

  it('searches by GPIO number, name and function', () => {
    const boardsFor = (q) => new Set(searchPins(q).map((r) => r.board.id));
    expect(boardsFor('21').has('esp32')).toBe(true);
    expect(boardsFor('SDA').has('arduino-avr')).toBe(true);
    expect(boardsFor('MOSI').has('rp2040')).toBe(true);
    expect(boardsFor('swdio').has('bluepill')).toBe(true);
    expect(searchPins('')).toEqual([]);
    expect(searchPins('zzzzzz')).toEqual([]);
  });

  it('renders every board from data (name, pins, warnings)', () => {
    for (const b of PINOUT_BOARDS) {
      const html = renderToString(React.createElement(PinoutModal, { isOpen: true, onClose() {}, initialBoard: b.id }));
      expect(html, b.id).toContain('role="dialog"');
      expect(html, b.id).toContain('aria-modal="true"');
      expect(html, b.id).toContain(b.title.replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
      for (const p of b.pins.slice(0, 3)) expect(html, `${b.id}:${p.pin}`).toContain(`>${p.pin}<`);
    }
  });

  it('renders nothing when closed and handles Esc / focus return in source', () => {
    expect(renderToString(React.createElement(PinoutModal, { isOpen: false, onClose() {} }))).toBe('');
    const src = readFileSync(new URL('../src/components/PinoutModal.jsx', import.meta.url), 'utf8');
    expect(src).toMatch(/key === 'Escape'/);
    expect(src).toMatch(/opener\.focus\(\)/);
    expect(src).toMatch(/document\.activeElement/);
  });
});

const at = (id, pos) => getBoard(id).pins.find((p) => p.pos === pos);
const render = (props) => renderToString(React.createElement(PinoutModal, { isOpen: true, onClose() {}, ...props }));

describe('pinout diagrams and functions', () => {
  it('tags every pin with known functions and gives every board a category and level', () => {
    const known = new Set(PIN_FUNCTIONS.map((f) => f.id));
    const cats = new Set(PINOUT_CATEGORIES.map((c) => c.id));
    for (const b of PINOUT_BOARDS) {
      expect(cats.has(b.category), b.id).toBe(true);
      expect(b.level, b.id).toBeTruthy();
      for (const p of b.pins) {
        expect(p.tags.length, `${b.id}:${p.pin}`).toBeGreaterThan(0);
        for (const t of p.tags) expect(known.has(t), `${b.id}:${p.pin} ${t}`).toBe(true);
      }
    }
  });

  it('draws every header position exactly once, numbered 1..n', () => {
    for (const b of PINOUT_BOARDS) {
      if (b.layout.kind === 'none') continue;
      const { items } = layoutBoard(b);
      const ids = items.map((i) => i.pin.pin);
      expect(new Set(ids).size, b.id).toBe(ids.length);
      expect(items.every((i) => i.pin), b.id).toBe(true);
      const positions = items.map((i) => i.pin.pos).filter(Boolean).sort((x, y) => x - y);
      expect(positions, b.id).toEqual(positions.map((_, i) => i + 1));
      // A pin with a header position must be on the drawing.
      expect(b.pins.filter((p) => p.pos && !ids.includes(p.pin)), b.id).toEqual([]);
    }
  });

  it('keeps published header positions', () => {
    expect([at('esp32', 1).pin, at('esp32', 19).pin, at('esp32', 20).pin, at('esp32', 35).pin, at('esp32', 38).name]).toEqual(['3V3', '5V', 'GPIO6', 'GPIO1', 'GND']);
    expect([at('esp32-s3', 21).pin, at('esp32-s3', 25).pin, at('esp32-s3', 43).pin, at('esp32-s3', 42).pin]).toEqual(['5V', 'GPIO19', 'GPIO43', 'GPIO44']);
    expect(getBoard('esp32-s3').pins.filter((p) => p.pos)).toHaveLength(44);
    expect([at('rpi40', 2).name, at('rpi40', 8).name, at('rpi40', 10).name, at('rpi40', 19).name, at('rpi40', 40).name]).toEqual(['5V', 'GPIO14', 'GPIO15', 'GPIO10', 'GPIO21']);
    expect([at('esp32-cam', 1).pin, at('esp32-cam', 10).pin, at('esp32-cam', 11).pin, at('esp32-cam', 14).pin]).toEqual(['5V', 'GPIO1', 'GPIO3', 'GPIO0']);
    expect([at('arduino-nano', 1).pin, at('arduino-nano', 16).pin, at('arduino-nano', 30).pin]).toEqual(['D1', 'D13', 'VIN']);
    expect([1, 2, 3, 4, 5, 6].map((n) => at('avr-icsp', n).name)).toEqual(['MISO', 'VCC', 'SCK', 'MOSI', 'RESET', 'GND']);
    expect([at('flipper', 1).name, at('flipper', 9).name, at('flipper', 13).name, at('flipper', 18).name]).toEqual(['5V', '3V3', 'TX', 'GND']);
    expect([at('db9', 2).name, at('db9', 3).name, at('db9', 5).name]).toEqual(['RXD', 'TXD', 'GND']);
    const c = getBoard('usb-c');
    expect(c.pins).toHaveLength(24);
    expect([c.pins.find((p) => p.pin === 'A5').name, c.pins.find((p) => p.pin === 'B5').name]).toEqual(['CC1', 'CC2']);
    expect(layoutBoard(c).items.filter((i) => i.side === 'right').map((i) => i.pin.pin)[0]).toBe('B12');
  });

  it('keeps level-shifting warnings on 5 V and 3.3 V boards', () => {
    for (const b of PINOUT_BOARDS.filter((x) => x.category === 'boards')) {
      expect(b.warnings.join(' '), b.id).toMatch(/3\.3 V|5 V/);
    }
    expect(getBoard('db9').warnings.join(' ')).toMatch(/not TTL/i);
    for (const b of PINOUT_BOARDS) for (const p of b.pins) if (p.name === '5V') expect(p.volt, `${b.id}:${p.pin}`).toBe('5 V');
  });

  it('filters by function and labels and wraps text for the drawing', () => {
    const uart = getBoard('esp32').pins.filter((p) => pinHasFunction(p, 'uart')).map((p) => p.pin).sort();
    expect(uart).toEqual(['GPIO1', 'GPIO16', 'GPIO17', 'GPIO3']);
    expect(pinLabel({ pin: 'GPIO21', name: 'SDA' })).toBe('IO21 SDA');
    expect(pinLabel({ pin: 'GND-14', name: 'GND' })).toBe('GND');
    expect(pinLabel({ pin: '6', name: 'GP4' })).toBe('GP4');
    expect(wrapText('aaa bbb ccc', 7)).toEqual(['aaa bbb', 'ccc']);
    const html = render({ initialBoard: 'esp32' });
    expect(html).toContain('data-testid="pin-diagram"');
    expect(html).toContain('data-pin="GPIO12"');
    expect(html).toContain('PIN-MAP');
    expect(render({ initialBoard: 'arduino-avr' })).toMatch(/level-badge[^>]*>5 V</);
    expect(render({ initialBoard: 'esp32-c3' })).toContain('NOT physical header positions');
  });
});

describe('wiring recipes', () => {
  it('only wires terminals that exist, and crosses TX to RX', () => {
    for (const r of PINOUT_RECIPES) {
      const l = new Set(r.left.pins.map((p) => p.id));
      const rt = new Set(r.right.pins.map((p) => p.id));
      for (const w of r.wires) {
        expect(l.has(w.from) && rt.has(w.to), `${r.id} ${w.from}>${w.to}`).toBe(true);
      }
      for (const j of r.jumpers || []) expect(layoutRecipe(r)[j.side][j.from] && layoutRecipe(r)[j.side][j.to], r.id).toBeTruthy();
      expect(r.warnings.length, r.id).toBeGreaterThan(0);
      for (const t of r.tools) expect(VALID_TOOL_IDS.has(t.id), `${r.id} ${t.id}`).toBe(true);
    }
    const to = (id, from) => getRecipe(id).wires.find((w) => w.from === from).to;
    expect([to('r-uart-esp32', 'TXD'), to('r-uart-esp32', 'RXD')]).toEqual(['RX0', 'TX0']);
    expect([to('r-uart-esp32cam', 'TXD'), to('r-uart-esp32cam', 'RXD')]).toEqual(['U0R', 'U0T']);
    expect([to('r-uart-rpi', 'TXD'), to('r-uart-rpi', 'RXD')]).toEqual(['10', '8']);
    expect(render({ initialBoard: 'r-uart-esp32' })).toContain('data-wire="TXD&gt;RX0"');
  });

  it('calculates the divider and rejects bad input', () => {
    expect(dividerOutput(5, 1000, 2000)).toBeCloseTo(3.333, 2);
    expect(dividerOutput('5', '1800', '3300')).toBeCloseTo(3.235, 2);
    for (const bad of [['x', 1, 1], [5, 0, 1], [5, 1, -2], ['', 1, 1]]) expect(dividerOutput(...bad)).toBeNull();
    expect(render({ initialBoard: 'shifter' })).toContain('3.33 V');
  });
});

describe('export', () => {
  it('turns the dark drawing into ink on white for print', () => {
    const computed = { getPropertyValue: (p) => (p === 'fill' ? 'rgb(1, 2, 3)' : '') };
    expect(exportStyle(null, computed, true).fill).toBe('rgb(1, 2, 3)');
    expect(exportStyle('bg', computed, false).fill).toBe('rgb(1, 2, 3)');
    expect(exportStyle('bg', computed, true).fill).toBe('white');
    expect(exportStyle('ink', computed, true).fill).toBe('black');
  });

  it('builds an escaped print page and a tab-separated table', () => {
    const b = getBoard('swd10');
    const page = printDocument({ title: '<x>', svg: '<svg></svg>', rows: b.pins, warnings: ['a < b'] });
    expect(page).toContain('&lt;x&gt;');
    expect(page).toContain('a &lt; b');
    expect(page).toContain('<td>SWDIO / TMS</td>');
    const text = pinsToText(b);
    expect(text.split('\n')).toHaveLength(12);
    expect(text).toContain('2\tSWDIO / TMS\tdebug');
  });
});

describe('udev rules (DAT-8)', () => {
  it('never contains a wildcard vendor or a 0666 mode', () => {
    for (const text of [UDEV_RULES_TEXT, UDEV_SETUP_COMMAND]) {
      expect(text).not.toMatch(/idVendor\}?=="\*"/);
      expect(text).not.toMatch(/0666/);
    }
  });

  it('has one per-vendor rule with uaccess, group and 0660', () => {
    const rules = UDEV_RULES_TEXT.split('\n').filter((l) => l.startsWith('SUBSYSTEM'));
    expect(rules).toHaveLength(UDEV_VENDORS.length);
    for (const r of rules) {
      expect(r).toMatch(/ATTRS\{idVendor\}=="[0-9a-f]{4}"/);
      expect(r).toContain('TAG+="uaccess"');
      expect(r).toContain('GROUP="dialout"');
      expect(r).toContain('MODE="0660"');
    }
    expect(buildUdevRules(UDEV_VENDORS, 'uucp')).toContain('GROUP="uucp"');
  });

  it('the wiki setup article carries the same rule text', async () => {
    const { REFERENCE_ARTICLES } = await import('../src/wiki/articles/referenceArticles.js');
    const setup = REFERENCE_ARTICLES.find((a) => a.id === 'setup');
    expect(setup.content).toContain(UDEV_RULES_TEXT);
    expect(setup.content).toContain(UDEV_SETUP_COMMAND);
  });
});
