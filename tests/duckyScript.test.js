import { describe, it, expect, vi } from 'vitest';
import {
  DUCKY_PRESETS, parseDuckyScript, toArduino, toCircuitPython, buildTimeline, simulatorStateAt,
  uploadScriptToFlipper, flipperFileName, MS_PER_KEY,
} from '../src/utils/duckyScript';

const sourceCommands = (s) => s.split('\n').filter((l) => l.trim() && !/^REM(\s|$)/.test(l.trim()));
const count = (s, ch) => s.split(ch).length - 1;
/** Braces and parentheses balance once string and character literals are removed. */
function balanced(code) {
  const bare = code.replace(/(\/\/|#(?!include)).*$/gm, '').replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g, '');
  expect(bare).not.toMatch(/["']/);
  expect(count(bare, '(')).toBe(count(bare, ')'));
  expect(count(bare, '{')).toBe(count(bare, '}'));
}

describe('presets', () => {
  it.each(DUCKY_PRESETS.map((p) => [p.name, p.script]))('%s converts completely', (_, script) => {
    expect(parseDuckyScript(script).diagnostics).toEqual([]);
    for (const out of [toArduino(script), toCircuitPython(script)]) {
      expect(out.total).toBe(sourceCommands(script).length);
      expect(out.translated).toBe(out.total);
      expect(out.skipped).toEqual([]);
      expect(out.code).not.toContain("Keyboard.press('')");
      balanced(out.code);
    }
    const strings = sourceCommands(script).filter((l) => l.startsWith('STRING ')).length;
    expect(count(toArduino(script).code, 'Keyboard.print(')).toBe(strings);
    expect(count(toCircuitPython(script).code, 'layout.write(')).toBe(strings);
  });

  it('keeps the Windows+key presses the presets rely on', () => {
    const s = DUCKY_PRESETS[3].script;
    expect(toArduino(s).code).toContain("Keyboard.press(KEY_LEFT_GUI);\n  Keyboard.press('l');");
    expect(toCircuitPython(s).code).toContain('kbd.send(Keycode.GUI, Keycode.L)');
  });
});

describe('default delay and repeat', () => {
  const script = 'ENTER\nDEFAULT_DELAY 250\nTAB\nSTRING a\nREPEAT 2\n';

  it('pauses after every later command in both exports', () => {
    const ino = toArduino(script).code;
    expect(count(ino, 'delay(250);')).toBe(3); // TAB, STRING, and once inside the loop
    expect(ino).toContain('for (int i = 0; i < 2; i++) {\n    Keyboard.print("a");\n    delay(250);\n  }');
    expect(ino.indexOf('Keyboard.write(KEY_RETURN)')).toBeLessThan(ino.indexOf('delay(250)'));
    const py = toCircuitPython(script).code;
    expect(count(py, 'time.sleep(0.25)')).toBe(3);
    expect(py).toContain('for _ in range(2):\n    layout.write("a")\n    time.sleep(0.25)');
  });

  it('honours both in the simulation timeline', () => {
    const t = buildTimeline(script);
    expect(t.events.map((e) => e.type)).toEqual(['key', 'key', 'pause', 'string', 'pause', 'string', 'pause', 'string', 'pause']);
    expect(t.duration).toBe(5 * MS_PER_KEY + 4 * 250);
    expect(simulatorStateAt(t, t.duration).output).toEqual([{ kind: 'text', value: '\n\taaa' }]);
  });

  it('accepts DEFAULTDELAY and caps a huge repeat', () => {
    expect(toArduino('DEFAULTDELAY 5\nTAB').code).toContain('delay(5);');
    const t = buildTimeline('TAB\nREPEAT 10000');
    expect(t.truncated).toBe(true);
    expect(t.events.length).toBe(4000);
  });
});

describe('diagnostics', () => {
  const errors = (s) => parseDuckyScript(s).diagnostics;

  it('reports an unknown command with its line and skips it in exports', () => {
    const s = 'DELAY 100\nFOOBAR now\nENTER';
    expect(errors(s)).toEqual([{ line: 2, severity: 'error', message: 'Unknown command "FOOBAR"' }]);
    for (const out of [toArduino(s), toCircuitPython(s)]) {
      expect(out.skipped).toHaveLength(1);
      expect(out.skipped[0]).toMatchObject({ line: 2, text: 'FOOBAR now' });
      expect(out.translated).toBe(2);
      expect(out.code).toContain('skipped line 2: FOOBAR now');
    }
  });

  it.each([
    ['DELAY abc', /whole number/],
    ['DELAY -5', /whole number/],
    ['DEFAULT_DELAY', /whole number/],
    ['REPEAT 3', /no command before/],
    ['ENTER\nREPEAT x', /count from 1/],
    ['CTRL ALT DELETE ESC', /Only one key/],
    ['CTRL DELETE ALT', /comes after the key/],
    ['CTRL- c', /Incomplete/],
    ['ENTER now', /takes no argument/],
    ['string hi', /use STRING/],
    ['CTRL delete', /use DELETE/],
    ['STRING', /no text/],
    ['BOGUS\nREPEAT 2', /cannot run/],
  ])('flags %j', (script, message) => {
    expect(errors(script).some((d) => d.severity === 'error' && message.test(d.message))).toBe(true);
  });

  it('warns for Flipper commands it cannot translate, and never throws on junk', () => {
    expect(errors('ID 1234:5678 A:B')[0].severity).toBe('warning');
    expect(toArduino('HOLD SHIFT').skipped).toHaveLength(1);
    expect(() => parseDuckyScript('\u0000\uFFFF -- ++ CTRL--\n\tREPEAT\n' + '-'.repeat(5000))).not.toThrow();
    expect(() => parseDuckyScript(null)).not.toThrow();
  });
});

describe('literals', () => {
  it('keeps spaces and escapes quotes, backslashes and percent, with CRLF input', () => {
    const s = 'STRING   say "%APPDATA%\\x"  \r\nENTER\r\n';
    expect(toArduino(s).code).toContain('Keyboard.print("  say \\"%APPDATA%\\\\x\\"  ");\n');
    expect(toCircuitPython(s).code).toContain('layout.write("  say \\"%APPDATA%\\\\x\\"  ")\n');
    expect(toArduino(s).code).not.toContain('\r');
  });

  it('STRINGLN types then presses Enter', () => {
    expect(toArduino('STRINGLN hi').code).toContain('Keyboard.print("hi");\n  Keyboard.write(KEY_RETURN);');
    expect(toCircuitPython('STRINGLN hi').code).toContain('layout.write("hi")\nkbd.send(Keycode.ENTER)');
  });

  it('skips text a US layout cannot type instead of emitting it', () => {
    const out = toCircuitPython('STRING café\nREPEAT 2');
    expect(out.skipped.map((x) => x.line)).toEqual([1, 2]);
    expect(out.code).not.toContain('layout.write');
  });

  it('does not let a skipped comment swallow the next C line', () => {
    expect(toArduino('NOPE \\\nENTER').code).toContain('// skipped line 1: NOPE\n  Keyboard.write(KEY_RETURN);');
  });
});

describe('keys and combinations', () => {
  it('translates modifiers, named keys and punctuation', () => {
    const s = 'CTRL ALT DELETE\nCTRL-SHIFT ESC\nGUI\nGUI SPACE\nGUI DOWN\nALT F4\nCTRL /\nCTRL ?\nCTRL 1\nCTRL \'\nCTRL -\nPAGEUP\nCAPSLOCK\nF12';
    const ino = toArduino(s);
    const py = toCircuitPython(s);
    expect(ino.skipped).toEqual([]);
    expect(py.skipped).toEqual([]);
    for (const x of ['KEY_DELETE', 'KEY_ESC', "Keyboard.press(' ')", 'KEY_DOWN_ARROW', 'KEY_F4', "Keyboard.press('/')", "Keyboard.press('\\'')", 'Keyboard.write(KEY_PAGE_UP)', 'KEY_F12']) {
      expect(ino.code).toContain(x);
    }
    for (const x of ['Keycode.CONTROL, Keycode.ALT, Keycode.DELETE', 'Keycode.CONTROL, Keycode.SHIFT, Keycode.ESCAPE', 'kbd.send(Keycode.GUI)',
      'Keycode.FORWARD_SLASH', 'Keycode.CONTROL, Keycode.SHIFT, Keycode.FORWARD_SLASH', 'Keycode.ONE', 'Keycode.QUOTE', 'Keycode.MINUS', 'Keycode.PAGE_UP']) {
      expect(py.code).toContain(x);
    }
    balanced(ino.code);
  });
});

describe('simulator state', () => {
  it('lights the key being typed and keeps chords apart from text', () => {
    const t = buildTimeline('GUI r\nSTRING aB');
    expect(simulatorStateAt(t, 0)).toMatchObject({ index: -1, keys: [], output: [] });
    expect(simulatorStateAt(t, 1).keys).toEqual(['GUI', 'R']);
    const end = simulatorStateAt(t, t.duration);
    expect(end.keys).toEqual(['SHIFT', 'B']);
    expect(end.output).toEqual([{ kind: 'chord', value: 'GUI+R' }, { kind: 'text', value: 'aB' }]);
  });
});

describe('Flipper upload', () => {
  const driver = (files = []) => ({
    isConnected: true,
    listRealDirectory: vi.fn(async (p) => (p === '/ext' ? [{ name: 'badusb', isDir: true }] : files)),
    createRealDirectory: vi.fn(),
    writeRealFile: vi.fn(),
  });

  it('asks before overwriting and writes nothing when refused', async () => {
    const d = driver([{ name: 'demo.txt' }]);
    const confirm = vi.fn(() => false);
    const log = vi.fn();
    expect(await uploadScriptToFlipper(d, 'demo', 'ENTER', confirm, log)).toBeNull();
    expect(confirm.mock.calls[0][0]).toMatch(/already exists.*Overwrite/);
    expect(d.writeRealFile).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('cancelled'));
  });

  it('writes the chosen name and logs it', async () => {
    const d = driver();
    const log = vi.fn();
    expect(await uploadScriptToFlipper(d, 'my lab.txt', 'ENTER', () => true, log)).toBe('/ext/badusb/my lab.txt');
    expect(d.writeRealFile).toHaveBeenCalledWith('/ext/badusb/my lab.txt', expect.any(Uint8Array));
    expect(d.createRealDirectory).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('saved on Flipper'));
  });

  it('creates the folder when missing, logs failures, and refuses bad input', async () => {
    const d = driver();
    d.listRealDirectory = vi.fn(async () => [{ name: 'nfc', isDir: true }]);
    d.writeRealFile = vi.fn(async () => { throw new Error('SD full'); });
    const log = vi.fn();
    await expect(uploadScriptToFlipper(d, 'a', 'x', () => true, log)).rejects.toThrow('SD full');
    expect(d.createRealDirectory).toHaveBeenCalledWith('/ext/badusb');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('failed'));
    await expect(uploadScriptToFlipper(d, '../x', 'x', () => true)).rejects.toThrow(/file name/);
    await expect(uploadScriptToFlipper({ isConnected: false }, 'a', 'x', () => true)).rejects.toThrow(/No Flipper/);
    expect(flipperFileName('..')).toBeNull();
    expect(flipperFileName('a/b')).toBeNull();
  });
});
