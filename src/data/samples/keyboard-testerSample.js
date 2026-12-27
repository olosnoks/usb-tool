// Sample data for the Keyboard Tester's "Sample device" mode: a made-up 60% board.
// Nothing here came from a keyboard or from anything anyone typed; the key test is a
// sweep of the board in order, with one bounce and an eight-key chord.
import { parseKeycodeText } from '../../utils/keyboardVia';
import { applyKeyEvent, createTesterState, buildKeyboardLayout } from '../../utils/keyboardVia/keyTester';

function sampleEvents() {
  const events = [];
  let t = 1000;
  const send = (type, code, key, location = 0) => events.push({ type, code, key, location, repeat: false, timeStamp: t });
  const tap = (code, key, hold = 62, rest = 41) => {
    send('down', code, key);
    t += hold;
    send('up', code, key);
    t += rest;
  };
  // Sweep: the number row and the top letter row, left to right.
  tap('Escape', 'Escape');
  for (const d of '1234567890') tap(`Digit${d}`, d);
  tap('Backspace', 'Backspace');
  tap('Tab', 'Tab');
  for (const l of 'QWERTYUIOP') tap(`Key${l}`, l.toLowerCase());
  // One key that bounces: released, then down again 6 ms later.
  tap('KeyE', 'e', 55, 6);
  tap('KeyE', 'e', 18, 90);
  // Eight keys at once for the rollover figure.
  const chord = [['KeyA', 'a'], ['KeyS', 's'], ['KeyD', 'd'], ['KeyF', 'f'], ['KeyJ', 'j'], ['KeyK', 'k'], ['KeyL', 'l'], ['Semicolon', ';']];
  for (const [c, k] of chord) { send('down', c, k); t += 7; }
  t += 240;
  for (const [c, k] of chord) { send('up', c, k); t += 5; }
  tap('Space', ' ');
  // Two keys still held, so the "held now" colour is visible.
  send('down', 'ShiftLeft', 'Shift', 1);
  t += 80;
  send('down', 'KeyZ', 'Z');
  return events;
}

export const SAMPLE_TESTER_STATE = sampleEvents().reduce(applyKeyEvent, createTesterState());

const ROWS = 5;
const COLS = 14;

/** A VIA-style definition of the board, drawn from the 60% test layout. */
export const SAMPLE_DEFINITION = JSON.stringify({
  name: 'Sample 60% board',
  matrix: { rows: ROWS, cols: COLS },
  layouts: {
    keymap: buildKeyboardLayout({ size: '60' }).main.map((row, r) => row.flatMap((key, c) => (
      key.w === 1 ? [`${r},${c}`] : [{ w: key.w }, `${r},${c}`]
    )))
  }
});

const kc = (name) => parseKeycodeText(name);
const names = (text) => text.split(' ').map((n) => kc(n.includes('(') ? n : `KC_${n}`));
const fill = (row, code) => [...row, ...Array(COLS - row.length).fill(code)];

const BASE = [
  'ESC 1 2 3 4 5 6 7 8 9 0 MINS EQL BSPC',
  'TAB Q W E R T Y U I O P LBRC RBRC BSLS',
  'LT(1,KC_CAPS) A S D F G H J K L SCLN QUOT ENT',
  'LSFT Z X C V B N M COMM DOT SLSH RSFT',
  'LCTL LGUI LALT SPC RALT MO(1) MO(2) RCTL'
].map((line) => fill(names(line), kc('KC_NO')));

const overlay = (changes) => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (__, c) => changes[`${r},${c}`] ?? kc('KC_TRNS')));
const run = (row, from, list) => Object.fromEntries(names(list).map((code, i) => [`${row},${from + i}`, code]));

export const SAMPLE_VIA = {
  info: { protocol: 12, layers: 4, uptimeMs: 5_025_000, layoutOptions: 0 },
  rows: ROWS,
  cols: COLS,
  keymap: [
    BASE,
    overlay({ ...run(0, 0, 'GRV F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 DEL'), ...run(1, 1, 'MPRV UP MNXT'), ...run(2, 1, 'LEFT DOWN RGHT'), '2,9': kc('KC_HOME'), '3,9': kc('KC_END') }),
    overlay({ ...run(1, 1, 'VOLD MPLY VOLU MUTE'), ...run(1, 8, 'INS PSCR SCRL PAUS'), '2,9': kc('KC_PGUP'), '3,9': kc('KC_PGDN') }),
    overlay({})
  ],
  // A static switch-matrix snapshot: [row, col] pressed now, and pressed earlier.
  pressed: [[2, 2], [3, 0]],
  seen: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [2, 1], [2, 3], [2, 4], [4, 3]]
};

export const sampleMatrix = (list) => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (__, c) => list.some(([a, b]) => a === r && b === c)));
