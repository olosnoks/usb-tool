/**
 * definition.js — the parts of a VIA keyboard definition the keymap view draws:
 * the physical key shapes in `layouts.keymap` (KLE "keyboard-layout-editor" rows),
 * plus the keycode picker groups, short keycap legends and the keymap file export.
 *
 * Pure logic. Units are key units (1u = one standard key).
 */
import { decodeKeycode, parseKeycodeText } from '../keyboardVia';

const MAX_KEYS = 512;

/** Corners of a key after its KLE rotation (r degrees about rx, ry). */
function corners(k) {
  const a = (k.r * Math.PI) / 180;
  return [[k.x, k.y], [k.x + k.w, k.y], [k.x, k.y + k.h], [k.x + k.w, k.y + k.h]].map(([x, y]) => [
    k.rx + (x - k.rx) * Math.cos(a) - (y - k.ry) * Math.sin(a),
    k.ry + (x - k.rx) * Math.sin(a) + (y - k.ry) * Math.cos(a)
  ]);
}

/**
 * Physical keys of a definition: { keys: [{ row, col, x, y, w, h, r, rx, ry }], width, height }.
 * A KLE legend is "row,col" on its first line; line 4 is "option,choice" for keys that
 * belong to a layout option, and only choice 0 (the default) is drawn. Returns null when
 * the text has no usable layouts.keymap, so the caller falls back to the matrix grid.
 */
export function parseViaLayout(text) {
  let json;
  try { json = JSON.parse(text); } catch { return null; }
  const rows = json?.layouts?.keymap;
  if (!Array.isArray(rows)) return null;
  const num = (v, d) => (Number.isFinite(v) && Math.abs(v) <= 100 ? v : d);
  const cur = { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0, d: false };
  const keys = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    for (const item of row) {
      if (item && typeof item === 'object') {
        if ('r' in item) cur.r = num(item.r, 0);
        if ('rx' in item || 'ry' in item) {
          cur.rx = num(item.rx, cur.rx);
          cur.ry = num(item.ry, cur.ry);
          cur.x = cur.rx;
          cur.y = cur.ry;
        }
        cur.x += num(item.x, 0);
        cur.y += num(item.y, 0);
        cur.w = num(item.w, cur.w);
        cur.h = num(item.h, cur.h);
        if (item.d) cur.d = true;
        continue;
      }
      const lines = String(item).split('\n');
      const at = /^(\d+),(\d+)$/.exec(lines[0]);
      const option = /^\d+,(\d+)$/.exec(lines[3] || '');
      if (at && !cur.d && (!option || option[1] === '0') && keys.length < MAX_KEYS) {
        keys.push({ row: Number(at[1]), col: Number(at[2]), x: cur.x, y: cur.y, w: cur.w, h: cur.h, r: cur.r, rx: cur.rx, ry: cur.ry });
      }
      cur.x += cur.w;
      cur.w = 1;
      cur.h = 1;
      cur.d = false;
    }
    cur.y += 1;
    cur.x = cur.rx;
  }
  if (!keys.length) return null;
  const pts = keys.flatMap(corners);
  const minX = Math.min(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  return {
    keys: keys.map((k) => ({ ...k, x: k.x - minX, y: k.y - minY, rx: k.rx - minX, ry: k.ry - minY })),
    width: Math.max(...pts.map((p) => p[0])) - minX,
    height: Math.max(...pts.map((p) => p[1])) - minY
  };
}

const LEGENDS = {
  KC_NO: '', KC_TRNS: '▽', KC_ENT: 'Enter', KC_ESC: 'Esc', KC_BSPC: 'Bksp', KC_TAB: 'Tab', KC_SPC: 'Space',
  KC_MINS: '-', KC_EQL: '=', KC_LBRC: '[', KC_RBRC: ']', KC_BSLS: '\\', KC_NUHS: '#', KC_SCLN: ';', KC_QUOT: "'",
  KC_GRV: '`', KC_COMM: ',', KC_DOT: '.', KC_SLSH: '/', KC_CAPS: 'Caps', KC_NUBS: 'ISO \\',
  KC_PSCR: 'PrtSc', KC_SCRL: 'ScrLk', KC_PAUS: 'Pause', KC_INS: 'Ins', KC_HOME: 'Home', KC_PGUP: 'PgUp',
  KC_DEL: 'Del', KC_END: 'End', KC_PGDN: 'PgDn', KC_RGHT: '→', KC_LEFT: '←', KC_DOWN: '↓', KC_UP: '↑',
  KC_NUM: 'Num', KC_PSLS: 'P /', KC_PAST: 'P *', KC_PMNS: 'P -', KC_PPLS: 'P +', KC_PENT: 'P Ent',
  KC_PDOT: 'P .', KC_PEQL: 'P =', KC_APP: 'Menu',
  KC_LCTL: 'Ctrl', KC_LSFT: 'Shift', KC_LALT: 'Alt', KC_LGUI: 'Win',
  KC_RCTL: 'RCtrl', KC_RSFT: 'RShift', KC_RALT: 'RAlt', KC_RGUI: 'RWin',
  KC_MUTE: 'Mute', KC_VOLU: 'Vol +', KC_VOLD: 'Vol -', KC_MNXT: 'Next', KC_MPRV: 'Prev', KC_MSTP: 'Stop',
  KC_MPLY: 'Play', KC_BRIU: 'Bri +', KC_BRID: 'Bri -', KC_CALC: 'Calc'
};

/** A short legend for a keycap. The full name stays in the inspector and tooltip. */
export function keyLegend(code) {
  const { label } = decodeKeycode(code);
  if (label in LEGENDS) return LEGENDS[label];
  const p = /^KC_P(\d)$/.exec(label);
  if (p) return `P ${p[1]}`;
  return label.replace(/KC_/g, '');
}

const range = (from, to) => {
  const all = [];
  for (let c = from; c <= to; c++) all.push(c);
  return all;
};

/** Keycode picker tabs. `layers` limits the layer keys to layers the keyboard has. */
export function keycodeGroups(layers = 4) {
  const n = range(0, Math.max(0, Math.min(layers, 16) - 1));
  return [
    { id: 'basic', label: 'Basic', codes: [...range(0x04, 0x27), 0x29, 0x2b, 0x39, 0x2c, 0x28, 0x2a, ...range(0x2d, 0x38), 0x64] },
    { id: 'nav', label: 'Nav & edit', codes: [0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x50, 0x51, 0x52, 0x4f, 0x65] },
    { id: 'fn', label: 'F keys', codes: [...range(0x3a, 0x45), ...range(0x68, 0x73)] },
    { id: 'pad', label: 'Numpad', codes: [...range(0x53, 0x63), 0x67] },
    { id: 'mods', label: 'Modifiers', codes: range(0xe0, 0xe7) },
    { id: 'layers', label: 'Layers', codes: ['MO', 'TG', 'TO', 'TT', 'OSL', 'DF'].flatMap((f) => n.map((i) => parseKeycodeText(`${f}(${i})`))) },
    { id: 'media', label: 'Media', codes: [0xa8, 0xaa, 0xa9, 0xae, 0xad, 0xac, 0xab, 0xbe, 0xbd, 0xb2] },
    { id: 'special', label: 'Special', codes: [0x00, 0x01] }
  ];
}

/** The read keymap as a JSON file body: names where decoded, hex otherwise. */
export function keymapExport({ name, rows, cols, keymap, sample }) {
  return JSON.stringify({
    format: 'skon-via-keymap/1',
    ...(sample ? { sample: true } : {}),
    keyboard: name || '',
    matrix: { rows, cols },
    layers: keymap.map((l) => l.map((r) => r.map((code) => decodeKeycode(code).label)))
  }, null, 2);
}
