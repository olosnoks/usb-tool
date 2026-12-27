import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import MicroPythonFileManager from '../src/components/MicroPythonFileManager';
import FileTree, { SpaceBar } from '../src/components/micropython/FileTree';
import { SerialProvider } from '../src/context/SerialContext';
import { RawRepl } from '../src/utils/micropythonRawRepl';
import { buildReadBlockScript } from '../src/utils/micropythonFiles';
import { tokenizePython } from '../src/utils/micropythonHighlight';
import { SAMPLE_FILES, sampleTree } from '../src/data/samples/micropythonSample';
import {
  appendConsole, buildExistsScript, buildListScript, buildRenameScript, decodeText, hexDump, isValidName, joinPath,
  parentDirs, parseListing, removeTree, safeRelPath, statusFor, walkDevice,
} from '../src/utils/micropythonSession';

describe('MicroPython Files first open', () => {
  const html = renderToString(<SerialProvider><MicroPythonFileManager isConnected={false} /></SerialProvider>);
  it('shows the empty state, an offline lamp and the sample control', () => {
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No board connected');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('PY-FILES');
    expect(html).toContain('Load sample board');
    expect(html).toContain('REPL console');
  });
});

describe('status lamp', () => {
  it('reads SAMPLE, never ready, for the sample board', () => {
    expect(statusFor({ sample: true, connected: false, scanned: true })).toEqual({ state: 'idle', label: 'SAMPLE' });
  });
  it('goes offline on disconnect whatever else was going on', () => {
    expect(statusFor({ connected: false, busy: 'WRITING', error: 'x', scanned: true }).state).toBe('offline');
    expect(statusFor({ connected: true, scanned: false }).label).toBe('PORT OPEN');
    expect(statusFor({ connected: true, scanned: true }).state).toBe('ready');
    expect(statusFor({ connected: true, busy: 'RUNNING' }).state).toBe('busy');
    expect(statusFor({ connected: true, error: 'x' }).state).toBe('error');
  });
});

describe('sample board', () => {
  const tree = sampleTree();
  it('has boot.py, main.py and a lib folder with real sizes', () => {
    expect(tree['/'].map((e) => e.name)).toEqual(['lib', 'boot.py', 'main.py', 'settings.json']);
    expect(tree['/lib/umqtt'][0].name).toBe('simple.py');
    expect(tree['/'].find((e) => e.name === 'boot.py').size).toBe(new TextEncoder().encode(SAMPLE_FILES['/boot.py']).length);
  });
  it('renders as a tree with folders, sizes and a space bar', () => {
    const html = renderToString(<FileTree tree={tree} expanded={new Set(['/lib'])} selected="/main.py" onSelect={() => {}} onToggle={() => {}} onOpen={() => {}} />);
    expect(html).toContain('config.py');
    expect(renderToString(<SpaceBar info={{ total: 2048, free: 1024 }} />)).toContain('aria-valuenow="50"');
  });
});

// A board as the helpers see it: answers the list/remove scripts from a map.
function fakeBoard(dirs) {
  const removed = [];
  return {
    removed,
    async execChecked(code) {
      let m = /_d = "(.*)"/.exec(code);
      if (m) return `__LS__ ${JSON.stringify(dirs[m[1]] || [])}\r\n`;
      m = /os\.(remove|rmdir)\("(.*)"\)/.exec(code);
      if (m) { removed.push(`${m[1]} ${m[2]}`); return ''; }
      throw new Error('unexpected script');
    },
  };
}
const DIRS = { '/lib': [['a.py', false, 3], ['sub', true, 0]], '/lib/sub': [['b.py', false, 4]] };

describe('device tree operations', () => {
  it('parses a listing with folders first', () => {
    expect(parseListing('__LS__ [["z.py",false,5],["lib",true,0]]\r\n')).toEqual([
      { name: 'lib', isDir: true, size: null }, { name: 'z.py', isDir: false, size: 5 },
    ]);
    expect(() => parseListing('Traceback')).toThrow(/unexpected reply/);
  });
  it('walks a folder recursively', async () => {
    const { dirs, files } = await walkDevice(fakeBoard(DIRS), '/lib');
    expect(dirs).toEqual(['/lib/sub']);
    expect(files.map((f) => f.path)).toEqual(['/lib/sub/b.py', '/lib/a.py']);
  });
  it('deletes files first, then folders from the deepest, and never the root', async () => {
    const board = fakeBoard(DIRS);
    await removeTree(board, '/lib', true);
    expect(board.removed).toEqual(['remove /lib/sub/b.py', 'remove /lib/a.py', 'rmdir /lib/sub', 'rmdir /lib']);
    await expect(removeTree(board, '/', true)).rejects.toThrow(/root/);
  });
  it('keeps hostile names inside Python literals and refuses bad names', () => {
    const evil = 'a"); import os; ("';
    expect(buildListScript(evil)).toContain('"a\\"); import os; (\\""');
    expect(buildRenameScript(evil, 'b')).not.toContain(`os.rename("${evil}"`);
    expect(['', '.', '..', 'a/b', 'a\nb'].some(isValidName)).toBe(false);
    expect(safeRelPath('proj/lib/x.py')).toBe('proj/lib/x.py');
    expect(safeRelPath('../x.py')).toBeNull();
    expect(joinPath('/', 'a')).toBe('/a');
    expect(parentDirs(['/lib/umqtt/simple.py', '/x.py'])).toEqual(['/lib', '/lib/umqtt']);
  });
  it('asks the board which paths exist, with quoted names', () => {
    expect(buildExistsScript(['/a.py', '/b"c'])).toContain('for p in ["/a.py", "/b\\"c"]:');
  });
  it('falls back to binascii for CircuitPython', () => {
    expect(buildReadBlockScript('/a', 0, 1)).toContain('import binascii as ubinascii');
  });
});

describe('file contents and console', () => {
  it('only treats valid UTF-8 without NULs as editable text', () => {
    expect(decodeText(new TextEncoder().encode('héllo\r\n'))).toBe('héllo\r\n');
    expect(decodeText(Uint8Array.of(1, 0, 2))).toBeNull();
    expect(decodeText(Uint8Array.of(0xff, 0xfe))).toBeNull();
    expect(hexDump(Uint8Array.of(0x41, 0x00))).toMatch(/^000000 {2}41 00 .* A\.$/);
  });
  it('cleans ANSI and backspaces and caps the buffer', () => {
    expect(appendConsole('', '>>> pritn\b\bnt\x1b[K\r\n')).toBe('>>> print\n');
    expect(appendConsole('abc', 'def', 4)).toBe('cdef');
  });
  it('highlights Python without colouring keywords inside strings or comments', () => {
    const src = 'def go():  # if\n    x = """\nfor\n""" + "while"\n';
    const found = tokenizePython(src).map((t) => `${t.type}:${src.slice(t.from, t.to)}`);
    expect(found).toEqual(['keyword:def', 'definition:go', 'comment:# if', 'string:"""\nfor\n"""', 'string:"while"']);
  });
});

describe('RawRepl.execStream', () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  function board(onRun) {
    const listeners = new Set();
    const emit = (s) => setTimeout(() => listeners.forEach((f) => f(enc.encode(s))), 0);
    return {
      write: async (bytes) => { for (const ch of dec.decode(bytes)) { if (ch === '\x04') onRun(emit); if (ch === '\x03') emit('\x04Traceback\r\nKeyboardInterrupt:\r\n\x04>'); } },
      subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    };
  }
  it('streams output of a looping script until Ctrl-C, then returns the traceback', async () => {
    const b = board((emit) => emit('OKtick 0\r\n'));
    const repl = new RawRepl(b.write, b.subscribe);
    repl._start();
    const seen = [];
    const done = repl.execStream('while True: pass', { onOutput: (t) => { seen.push(t); b.write(Uint8Array.of(0x03)); } });
    const { stderr } = await done;
    expect(seen.join('')).toBe('tick 0\r\n');
    expect(stderr).toMatch(/KeyboardInterrupt/);
  });
  it('ends with AbortError when the run is abandoned (unplugged board)', async () => {
    const b = board((emit) => emit('OK'));
    const repl = new RawRepl(b.write, b.subscribe);
    repl._start();
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 150);
    await expect(repl.execStream('x', { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
