// DuckyScript (1.0 subset, as used by the Flipper Zero BadUSB format): one parser
// that feeds the validator, the simulator timeline and both exporters.

export const DUCKY_PRESETS = [
  {
    name: 'Quick System Hardware Audit (Admin)',
    desc: 'Opens PowerShell and collects system hardware, CPU, and memory stats.',
    script: `REM System Diagnostic and Hardware Audit
DEFAULT_DELAY 250
GUI r
DELAY 500
STRING powershell -NoExit -Command "Get-ComputerInfo | Select-Object WindowsProductName, OsHardwareAbstractionLayer, CsProcessors, CsTotalPhysicalMemory"
ENTER
`
  },
  {
    name: 'Network Adapter & Ping Diagnostic',
    desc: 'Runs IP configuration, ping test to gateway, and DNS diagnostics.',
    script: `REM Network Diagnostics & Gateway Ping
DEFAULT_DELAY 200
GUI r
DELAY 400
STRING cmd /k "ipconfig /all & ping -n 4 8.8.8.8"
ENTER
`
  },
  {
    name: 'Diagnostic Notepad Scratchpad',
    desc: 'Launches notepad and writes a verification banner to test USB HID keyboard typing speed.',
    script: `REM Launch Notepad & Verify Typing Speed
DEFAULT_DELAY 200
GUI r
DELAY 400
STRING notepad
ENTER
DELAY 600
STRING [SKON'S USB TOOL] DuckyScript BadUSB HID Protocol Verified!
ENTER
STRING Hardware latency: 15ms. Keystroke test complete.
`
  },
  {
    name: 'Lock Workstation',
    desc: 'Sends Windows+L shortcut to instantly lock the desktop.',
    script: `REM Instant Workstation Lock
DELAY 300
GUI l
`
  }
];

// ---------------------------------------------------------------- key tables

const mod = (id, arduino, python, label) => ({ id, arduino, python, label });
const CTRL = mod('CTRL', 'KEY_LEFT_CTRL', 'CONTROL', 'Ctrl');
const SHIFT = mod('SHIFT', 'KEY_LEFT_SHIFT', 'SHIFT', 'Shift');
const ALT = mod('ALT', 'KEY_LEFT_ALT', 'ALT', 'Alt');
const GUI = mod('GUI', 'KEY_LEFT_GUI', 'GUI', 'GUI');
export const MODIFIERS = { CTRL, CONTROL: CTRL, SHIFT, ALT, GUI, WINDOWS: GUI };

const KEY_DEFS = [
  // names, id, Keyboard.h, adafruit_hid Keycode, label
  [['ENTER'], 'ENTER', 'KEY_RETURN', 'ENTER', 'Enter'],
  [['TAB'], 'TAB', 'KEY_TAB', 'TAB', 'Tab'],
  [['ESC', 'ESCAPE'], 'ESC', 'KEY_ESC', 'ESCAPE', 'Esc'],
  [['SPACE'], 'SPACE', "' '", 'SPACE', 'Space'],
  [['BACKSPACE'], 'BACKSPACE', 'KEY_BACKSPACE', 'BACKSPACE', 'Backspace'],
  [['DELETE', 'DEL'], 'DELETE', 'KEY_DELETE', 'DELETE', 'Del'],
  [['INSERT'], 'INSERT', 'KEY_INSERT', 'INSERT', 'Ins'],
  [['HOME'], 'HOME', 'KEY_HOME', 'HOME', 'Home'],
  [['END'], 'END', 'KEY_END', 'END', 'End'],
  [['PAGEUP'], 'PAGEUP', 'KEY_PAGE_UP', 'PAGE_UP', 'PgUp'],
  [['PAGEDOWN'], 'PAGEDOWN', 'KEY_PAGE_DOWN', 'PAGE_DOWN', 'PgDn'],
  [['UP', 'UPARROW'], 'UP', 'KEY_UP_ARROW', 'UP_ARROW', 'Up'],
  [['DOWN', 'DOWNARROW'], 'DOWN', 'KEY_DOWN_ARROW', 'DOWN_ARROW', 'Down'],
  [['LEFT', 'LEFTARROW'], 'LEFT', 'KEY_LEFT_ARROW', 'LEFT_ARROW', 'Left'],
  [['RIGHT', 'RIGHTARROW'], 'RIGHT', 'KEY_RIGHT_ARROW', 'RIGHT_ARROW', 'Right'],
  [['CAPSLOCK'], 'CAPSLOCK', 'KEY_CAPS_LOCK', 'CAPS_LOCK', 'Caps'],
  [['NUMLOCK'], 'NUMLOCK', 'KEY_NUM_LOCK', 'KEYPAD_NUMLOCK', 'NumLk'],
  [['SCROLLLOCK'], 'SCROLLLOCK', 'KEY_SCROLL_LOCK', 'SCROLL_LOCK', 'ScrLk'],
  [['PRINTSCREEN'], 'PRINTSCREEN', 'KEY_PRINT_SCREEN', 'PRINT_SCREEN', 'PrtSc'],
  [['PAUSE', 'BREAK'], 'PAUSE', 'KEY_PAUSE', 'PAUSE', 'Pause'],
  [['MENU', 'APP'], 'MENU', 'KEY_MENU', 'APPLICATION', 'Menu'],
  ...Array.from({ length: 12 }, (_, i) => [[`F${i + 1}`], `F${i + 1}`, `KEY_F${i + 1}`, `F${i + 1}`, `F${i + 1}`]),
];

export const NAMED_KEYS = Object.fromEntries(
  KEY_DEFS.flatMap(([names, id, arduino, python, label]) =>
    names.map((n) => [n, { id, arduino, python, label }]))
);

// US layout: character -> [adafruit_hid Keycode, needs Shift, unshifted key id]
const PUNCT = [
  ['-', '_', 'MINUS'], ['=', '+', 'EQUALS'], ['[', '{', 'LEFT_BRACKET'], [']', '}', 'RIGHT_BRACKET'],
  ['\\', '|', 'BACKSLASH'], [';', ':', 'SEMICOLON'], ["'", '"', 'QUOTE'], ['`', '~', 'GRAVE_ACCENT'],
  [',', '<', 'COMMA'], ['.', '>', 'PERIOD'], ['/', '?', 'FORWARD_SLASH'],
];
const DIGITS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
const SHIFTED_DIGITS = ')!@#$%^&*(';

/** The key(s) that produce a printable ASCII character on a US keyboard, else null. */
export function charKey(ch) {
  if (/^[a-z]$/.test(ch)) return { id: ch.toUpperCase(), python: ch.toUpperCase(), shift: false };
  if (/^[A-Z]$/.test(ch)) return { id: ch, python: ch, shift: true };
  if (/^[0-9]$/.test(ch)) return { id: ch, python: DIGITS[+ch], shift: false };
  const d = SHIFTED_DIGITS.indexOf(ch);
  if (ch && d >= 0) return { id: String(d), python: DIGITS[d], shift: true };
  for (const [plain, shifted, python] of PUNCT) {
    if (ch === plain) return { id: plain, python, shift: false };
    if (ch === shifted) return { id: plain, python, shift: true };
  }
  if (ch === ' ') return { id: 'SPACE', python: 'SPACE', shift: false };
  if (ch === '\t') return { id: 'TAB', python: 'TAB', shift: false };
  return null;
}

// Real DuckyScript 3 / Flipper commands that this studio does not translate.
const UNSUPPORTED = new Set([
  'STRING_DELAY', 'STRINGDELAY', 'DEFAULT_STRING_DELAY', 'DEFAULTSTRINGDELAY', 'ID', 'ALTCHAR',
  'ALTSTRING', 'ALTCODE', 'SYSRQ', 'HOLD', 'RELEASE', 'WAIT_FOR_BUTTON_PRESS', 'REM_BLOCK',
  'END_REM', 'VAR', 'DEFINE', 'IF', 'WHILE', 'FUNCTION', 'END_IF', 'END_WHILE', 'END_FUNCTION',
  'MEDIA', 'GLOBE', 'MOUSEMOVE', 'MOUSESCROLL', 'LEFTCLICK', 'RIGHTCLICK', 'BADUSB_LAYOUT',
]);

const MAX_REPEAT = 10000;

// ---------------------------------------------------------------- parser

/** Parse the modifier / key tokens of a key line. Returns { mods, key } or { error }. */
function parseChord(words) {
  const parts = [];
  for (const w of words) {
    // CTRL-SHIFT: split on hyphens only when the word starts with a modifier.
    const split = w.length > 1 && w.includes('-') && MODIFIERS[w.split('-')[0]] ? w.split('-') : [w];
    if (split.includes('')) return { error: `Incomplete key combination "${w}"` };
    parts.push(...split);
  }
  const mods = [];
  let key = null;
  let repeatedMod = null;
  for (const part of parts) {
    const m = MODIFIERS[part];
    if (m) {
      if (key) return { error: `Modifier ${part} comes after the key; put modifiers first` };
      if (mods.includes(m)) repeatedMod = part;
      else mods.push(m);
      continue;
    }
    if (key) return { error: `Only one key can follow the modifiers (got "${key.token}" and "${part}")` };
    if (NAMED_KEYS[part]) key = { ...NAMED_KEYS[part], token: part };
    else if (part.length === 1 && mods.length && charKey(part)) {
      // A letter in a chord means that key: CTRL ALT T is not Ctrl+Alt+Shift+t.
      const ch = /[A-Z]/.test(part) ? part.toLowerCase() : part;
      const c = charKey(ch);
      key = { id: c.id, python: c.python, shift: c.shift, char: ch, label: c.id, token: part };
    } else {
      const upper = part.toUpperCase();
      if (upper !== part && (NAMED_KEYS[upper] || MODIFIERS[upper])) {
        return { error: `Key names are upper case: use ${upper} instead of ${part}` };
      }
      return { error: `Unknown key "${part}"` };
    }
  }
  return { mods, key, repeatedMod };
}

/**
 * Parse a script.
 * commands: one per line that is not blank or a comment:
 *   { line, text, type: 'string'|'key'|'delay'|'default_delay'|'repeat'|'invalid', ... }
 * diagnostics: [{ line, severity: 'error'|'warning', message }]
 */
export function parseDuckyScript(source) {
  const lines = String(source ?? '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const commands = [];
  const diagnostics = [];
  let previous = null; // the last command REPEAT can repeat

  lines.forEach((text, i) => {
    const line = i + 1;
    const body = text.replace(/^\s+/, '');
    if (!body) return;
    const word = body.match(/^\S+/)[0];
    if (word === 'REM') return;
    // Everything after the single separator, spaces included.
    const rest = body.slice(word.length + 1);
    const arg = rest.trim();
    const say = (severity, message) => diagnostics.push({ line, severity, message });
    const push = (cmd) => { commands.push({ line, text, ...cmd }); return cmd; };
    const invalid = (message, severity = 'error') => {
      say(severity, message);
      previous = push({ type: 'invalid', reason: message });
    };

    if (word === 'STRING' || word === 'STRINGLN') {
      const enter = word === 'STRINGLN';
      if (!rest && !enter) { invalid('STRING has no text to type'); return; }
      const bad = [...rest].find((c) => !/^[\x20-\x7E\t]$/.test(c));
      if (bad) say('warning', `"${bad}" is not on a US keyboard; the Arduino and CircuitPython exports skip this line`);
      previous = push({ type: 'string', value: rest, enter, untypable: bad || null });
      return;
    }

    if (word === 'DELAY' || word === 'DEFAULT_DELAY' || word === 'DEFAULTDELAY') {
      if (!/^\d+$/.test(arg) || Number(arg) > 86400000) {
        invalid(`${word} needs a whole number of milliseconds${arg ? `, not "${arg}"` : ''}`);
        return;
      }
      const ms = Number(arg);
      if (ms > 60000) say('warning', `${word} ${ms} waits more than a minute`);
      if (word === 'DELAY') previous = push({ type: 'delay', ms });
      else { push({ type: 'default_delay', ms }); previous = null; }
      return;
    }

    if (word === 'REPEAT') {
      const count = Number(arg);
      if (!/^\d+$/.test(arg) || count < 1 || count > MAX_REPEAT) {
        say('error', `REPEAT needs a count from 1 to ${MAX_REPEAT}`);
        push({ type: 'invalid', reason: 'bad REPEAT count' });
      } else if (!previous) {
        say('error', 'REPEAT has no command before it to repeat');
        push({ type: 'invalid', reason: 'nothing to repeat' });
      } else if (previous.type === 'invalid') {
        say('error', 'REPEAT follows a line that cannot run');
        push({ type: 'invalid', reason: 'the repeated line cannot run' });
      } else {
        push({ type: 'repeat', count, target: previous });
      }
      return;
    }

    if (UNSUPPORTED.has(word)) {
      invalid(`${word} is not simulated or exported by this studio (it stays in the .txt file)`, 'warning');
      return;
    }

    const first = word.split('-')[0];
    if (MODIFIERS[first] || NAMED_KEYS[word]) {
      const words = body.trim().split(/\s+/);
      const chord = !MODIFIERS[first] && words.length > 1 ? { error: `${word} takes no argument` } : parseChord(words);
      if (chord.error) { invalid(chord.error); return; }
      if (chord.repeatedMod) say('warning', `${chord.repeatedMod} is listed twice`);
      previous = push({ type: 'key', mods: chord.mods, key: chord.key });
      return;
    }

    const upper = word.toUpperCase();
    const known = ['REM', 'STRING', 'STRINGLN', 'DELAY', 'DEFAULT_DELAY', 'DEFAULTDELAY', 'REPEAT'].includes(upper)
      || MODIFIERS[upper] || NAMED_KEYS[upper];
    invalid(upper !== word && known
      ? `Commands are upper case: use ${upper} instead of ${word}`
      : `Unknown command "${word}"`);
  });

  return { lines, commands, diagnostics };
}

export const chordLabel = (cmd) =>
  [...cmd.mods.map((m) => m.label), ...(cmd.key ? [cmd.key.label] : [])].join('+');

// ---------------------------------------------------------------- exporters

const literal = (s) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\t/g, '\\t')}"`;
const charLiteral = (c) => `'${c === '\\' || c === "'" ? `\\${c}` : c}'`;
// A trailing backslash would continue a // comment onto the next line of C.
const commentSafe = (s) => s.replace(/[^\x20-\x7E]/g, ' ').replace(/\\+\s*$/, '').trim();

const ARDUINO = {
  comment: '//',
  statements(cmd) {
    if (cmd.type === 'delay') return [`delay(${cmd.ms});`];
    if (cmd.type === 'string') {
      const out = cmd.value ? [`Keyboard.print(${literal(cmd.value)});`] : [];
      if (cmd.enter) out.push('Keyboard.write(KEY_RETURN);');
      return out;
    }
    const keys = cmd.mods.map((m) => m.arduino);
    if (cmd.key) keys.push(cmd.key.char ? charLiteral(cmd.key.char) : cmd.key.arduino);
    if (keys.length === 1 && !cmd.mods.length) return [`Keyboard.write(${keys[0]});`];
    return [...keys.map((k) => `Keyboard.press(${k});`), 'delay(50);', 'Keyboard.releaseAll();'];
  },
  pause: (ms) => `delay(${ms});`,
  loop: (n, body, depth) => [`for (int i = 0; i < ${n}; i++) {`, ...body.map((l) => depth + l), '}'],
};

const PYTHON = {
  comment: '#',
  statements(cmd) {
    if (cmd.type === 'delay') return [`time.sleep(${cmd.ms / 1000})`];
    if (cmd.type === 'string') {
      const out = cmd.value ? [`layout.write(${literal(cmd.value)})`] : [];
      if (cmd.enter) out.push('kbd.send(Keycode.ENTER)');
      return out;
    }
    const keys = cmd.mods.map((m) => m.python);
    if (cmd.key?.shift && !keys.includes('SHIFT')) keys.push('SHIFT');
    if (cmd.key) keys.push(cmd.key.python);
    return [`kbd.send(${keys.map((k) => `Keycode.${k}`).join(', ')})`];
  },
  pause: (ms) => `time.sleep(${ms / 1000})`,
  loop: (n, body) => [`for _ in range(${n}):`, ...body.map((l) => `    ${l}`)],
};

function convert(source, lang) {
  const { commands } = parseDuckyScript(source);
  const body = [];
  const skipped = [];
  let defaultDelay = 0;
  const withPause = (cmd) => [...lang.statements(cmd), ...(defaultDelay ? [lang.pause(defaultDelay)] : [])];
  const skip = (cmd, reason) => {
    skipped.push({ line: cmd.line, text: cmd.text.trim(), reason });
    body.push(`${lang.comment} skipped line ${cmd.line}: ${commentSafe(cmd.text)}`);
  };

  for (const cmd of commands) {
    if (cmd.type === 'invalid') skip(cmd, cmd.reason);
    else if (cmd.type === 'default_delay') {
      defaultDelay = cmd.ms;
      body.push(`${lang.comment} default delay ${cmd.ms} ms after each command`);
    } else if (cmd.type === 'string' && cmd.untypable) skip(cmd, `"${cmd.untypable}" cannot be typed with a US layout`);
    else if (cmd.type === 'repeat') {
      if (cmd.target.untypable) skip(cmd, 'the repeated line cannot be typed');
      else body.push(...lang.loop(cmd.count, withPause(cmd.target), '  '));
    } else body.push(...withPause(cmd));
  }
  return { body, total: commands.length, translated: commands.length - skipped.length, skipped };
}

export function toArduino(source) {
  const { body, ...stats } = convert(source, ARDUINO);
  const code = [
    '#include "Keyboard.h"', '', 'void setup() {', '  Keyboard.begin();', '  delay(1000);', '',
    ...body.map((l) => `  ${l}`),
    '  Keyboard.end();', '}', '', 'void loop() {}', '',
  ].join('\n');
  return { code, ...stats };
}

export function toCircuitPython(source) {
  const { body, ...stats } = convert(source, PYTHON);
  const code = [
    'import time', 'import usb_hid', 'from adafruit_hid.keyboard import Keyboard',
    'from adafruit_hid.keyboard_layout_us import KeyboardLayoutUS',
    'from adafruit_hid.keycode import Keycode', '',
    'time.sleep(1)', 'kbd = Keyboard(usb_hid.devices)', 'layout = KeyboardLayoutUS(kbd)', '',
    ...body, '',
  ].join('\n');
  return { code, ...stats };
}

// ---------------------------------------------------------------- simulator

export const MS_PER_KEY = 10;
const MAX_EVENTS = 4000;

/**
 * What the script does, in order: { events, duration, truncated }.
 * event: { start, duration, line, type: 'string'|'key'|'delay'|'pause', label, ... }
 * Durations other than DELAY are an estimate (MS_PER_KEY per keystroke).
 */
export function buildTimeline(source) {
  const { commands } = parseDuckyScript(source);
  const events = [];
  let t = 0;
  let defaultDelay = 0;
  let truncated = false;
  const add = (ev) => {
    if (events.length >= MAX_EVENTS) { truncated = true; return false; }
    events.push({ ...ev, start: t });
    t += ev.duration;
    return true;
  };
  const run = (cmd, line) => {
    let ok;
    if (cmd.type === 'delay') ok = add({ line, type: 'delay', duration: cmd.ms, label: `Wait ${cmd.ms} ms` });
    else if (cmd.type === 'string') {
      const text = cmd.value + (cmd.enter ? '\n' : '');
      ok = add({ line, type: 'string', text, duration: text.length * MS_PER_KEY, label: `Type ${JSON.stringify(cmd.value)}${cmd.enter ? ' + Enter' : ''}` });
    } else {
      ok = add({
        line, type: 'key', duration: MS_PER_KEY, label: chordLabel(cmd),
        mods: cmd.mods.map((m) => m.id), key: cmd.key?.id || null, shift: !!cmd.key?.shift,
      });
    }
    if (ok && defaultDelay) ok = add({ line, type: 'pause', duration: defaultDelay, label: `Default delay ${defaultDelay} ms` });
    return ok;
  };

  for (const cmd of commands) {
    if (cmd.type === 'default_delay') defaultDelay = cmd.ms;
    else if (cmd.type === 'repeat') {
      for (let i = 0; i < cmd.count && run(cmd.target, cmd.line); i++);
    } else if (cmd.type !== 'invalid') run(cmd, cmd.line);
    if (truncated) break;
  }
  return { events, duration: t, truncated };
}

/** Text the focused window would receive; chords appear as their own segments. */
function addTyped(segments, ch) {
  const last = segments[segments.length - 1];
  if (last && last.kind === 'text') last.value += ch;
  else segments.push({ kind: 'text', value: ch });
}

/**
 * The simulator at time `t` ms: { index, event, keys, output }.
 * keys: ids lit on the on-screen keyboard. output: [{ kind: 'text'|'chord', value }].
 */
export function simulatorStateAt(timeline, t) {
  const output = [];
  let index = -1;
  let keys = [];
  for (let i = 0; i < timeline.events.length; i++) {
    const ev = timeline.events[i];
    if (ev.start >= t) break;
    index = i;
    keys = [];
    if (ev.type === 'string') {
      const n = Math.min(ev.text.length, Math.ceil((t - ev.start) / MS_PER_KEY));
      for (let c = 0; c < n; c++) addTyped(output, ev.text[c]);
      const ch = ev.text[n - 1];
      const k = ch === '\n' ? { id: 'ENTER' } : charKey(ch);
      if (k) keys = k.shift ? ['SHIFT', k.id] : [k.id];
    } else if (ev.type === 'key') {
      keys = [...ev.mods, ...(ev.shift && !ev.mods.includes('SHIFT') ? ['SHIFT'] : []), ...(ev.key ? [ev.key] : [])];
      const plain = !ev.mods.length;
      if (plain && ev.key === 'ENTER') addTyped(output, '\n');
      else if (plain && ev.key === 'TAB') addTyped(output, '\t');
      else if (plain && ev.key === 'SPACE') addTyped(output, ' ');
      else if (plain && ev.key === 'BACKSPACE' && output[output.length - 1]?.kind === 'text') {
        const last = output[output.length - 1];
        last.value = last.value.slice(0, -1);
      } else output.push({ kind: 'chord', value: ev.label });
    }
  }
  return { index, event: timeline.events[index] || null, keys, output };
}

export function formatDuration(ms) {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

// ---------------------------------------------------------------- Flipper upload

export const FLIPPER_DIR = '/ext/badusb';

/** A safe .txt file name, or null if `name` cannot be used. */
export function flipperFileName(name) {
  const base = String(name ?? '').trim().replace(/\.txt$/i, '');
  if (!base || base.length > 60 || !/^[A-Za-z0-9 ._-]+$/.test(base) || /^\.+$/.test(base)) return null;
  return `${base}.txt`;
}

/**
 * Save the script to the connected Flipper. Always asks first, because the
 * directory listing cannot prove that a name is free.
 * Returns the path written, or null if the user cancelled.
 */
export async function uploadScriptToFlipper(driver, name, script, confirm, log = () => {}) {
  const file = flipperFileName(name);
  if (!file) throw new Error('Use letters, numbers, spaces, dots, dashes or underscores in the file name');
  if (!driver.isConnected || driver.isDemo) throw new Error('No Flipper Zero is connected');
  const path = `${FLIPPER_DIR}/${file}`;

  const ext = await driver.listRealDirectory('/ext');
  const hasDir = ext.some((f) => f.isDir && f.name === 'badusb');
  const existing = hasDir || !ext.length ? await driver.listRealDirectory(FLIPPER_DIR) : [];
  const exists = existing.some((f) => f.name.toLowerCase() === file.toLowerCase());
  const question = exists
    ? `${path} already exists on the Flipper. Overwrite it?`
    : `Save the script to ${path}? A file with this name would be replaced.`;
  if (!confirm(question)) {
    log(`[DUCKY] Upload of ${path} cancelled`);
    return null;
  }
  try {
    // Only create the folder when the listing worked and it was not there.
    if (ext.length && !hasDir) await driver.createRealDirectory(FLIPPER_DIR);
    await driver.writeRealFile(path, new TextEncoder().encode(script));
  } catch (err) {
    log(`[DUCKY] Upload to ${path} failed: ${err.message}`);
    throw err;
  }
  log(`[DUCKY] Script ${exists ? 'overwritten' : 'saved'} on Flipper: ${path}`);
  return path;
}
