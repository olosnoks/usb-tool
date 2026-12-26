// Pure helpers for the MicroPython Files tool: device paths, the scripts it runs
// on the board, reply parsing, console text and the status lamp.
import { pyStr } from './micropythonFiles';

export const joinPath = (dir, name) => `${dir === '/' ? '' : dir}/${name}`;
export const parentPath = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
export const baseName = (path) => path.slice(path.lastIndexOf('/') + 1);

/** A single file or folder name: no separators, no traversal, no control characters. */
export const isValidName = (name) => !!name && name !== '.' && name !== '..' && !/[/\\\x00-\x1f]/.test(name);

/** A device-relative upload path ("lib/a.py"); null when any part is unsafe. */
export function safeRelPath(rel) {
  const parts = String(rel).split('/').filter(Boolean);
  return parts.length && parts.every(isValidName) ? parts.join('/') : null;
}

/** Every folder that must exist for these absolute file paths, parents first. */
export function parentDirs(paths) {
  const dirs = new Set();
  for (const p of paths) {
    for (let d = parentPath(p); d !== '/'; d = parentPath(d)) dirs.add(d);
  }
  return [...dirs].sort();
}

export function fmtSize(n) {
  if (n === undefined || n === null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---- Scripts run on the board ------------------------------------------------

const IMPORT_JSON = `try:
    import ujson as json
except ImportError:
    import json`;

/** One folder: [name, isDir, size] per entry. ilistdir is missing on CircuitPython, so stat() then. */
export function buildListScript(dir) {
  return `import os
${IMPORT_JSON}
_d = ${pyStr(dir)}
_r = []
if hasattr(os, 'ilistdir'):
    for e in os.ilistdir(_d):
        _r.append([e[0], bool(e[1] & 0x4000), e[3] if len(e) > 3 else 0])
else:
    for n in os.listdir(_d):
        s = os.stat(_d.rstrip('/') + '/' + n)
        _r.append([n, bool(s[0] & 0x4000), s[6]])
print('__LS__', json.dumps(_r))`;
}

export function buildInfoScript() {
  return `import os, sys, gc
${IMPORT_JSON}
i = {'platform': sys.platform}
try:
    i['name'] = sys.implementation.name
    i['release'] = '.'.join(str(v) for v in sys.implementation.version[:3])
except Exception:
    pass
try:
    i['machine'] = os.uname().machine
except Exception:
    pass
try:
    s = os.statvfs('/')
    i['total'] = s[0] * s[2]
    i['free'] = s[0] * s[3]
except Exception:
    pass
try:
    gc.collect()
    i['mem'] = gc.mem_free()
except Exception:
    pass
print('__INFO__', json.dumps(i))`;
}

/** The JSON printed after `marker`; throws when the board did not send it. */
export function parseMarked(output, marker) {
  const line = String(output).split(/\r?\n/).find((l) => l.startsWith(`${marker} `));
  if (!line) throw new Error(`unexpected reply from the board (no ${marker} line)`);
  return JSON.parse(line.slice(marker.length + 1));
}

export function parseListing(output) {
  return parseMarked(output, '__LS__')
    .map(([name, isDir, size]) => ({ name, isDir: !!isDir, size: isDir ? null : size }))
    .sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
}

/** Which of these paths are already on the board. */
export function buildExistsScript(paths) {
  return `import os
${IMPORT_JSON}
_r = []
for p in [${paths.map(pyStr).join(', ')}]:
    try:
        os.stat(p)
        _r.append(p)
    except OSError:
        pass
print('__HAVE__', json.dumps(_r))`;
}

export const existingPaths = async (repl, paths) => parseMarked(await repl.execChecked(buildExistsScript(paths)), '__HAVE__');

export const buildMkdirScript = (path) => `import os\nos.mkdir(${pyStr(path)})`;
export const buildEnsureDirScript = (path) => `import os
try:
    os.stat(${pyStr(path)})
except OSError:
    os.mkdir(${pyStr(path)})`;

export function buildRenameScript(from, to) {
  return `import os
try:
    os.stat(${pyStr(to)})
    _taken = True
except OSError:
    _taken = False
if _taken:
    raise OSError('target already exists')
os.rename(${pyStr(from)}, ${pyStr(to)})`;
}

export const buildRemoveScript = (path, isDir) => `import os\nos.${isDir ? 'rmdir' : 'remove'}(${pyStr(path)})`;

/** List one folder over an open raw-REPL session. */
export const listDir = async (repl, dir) => parseListing(await repl.execChecked(buildListScript(dir)));

/** Everything below `root`: { dirs, files: [{ path, size }] }, dirs parents first. */
export async function walkDevice(repl, root, { maxDepth = 8 } = {}) {
  const dirs = [];
  const files = [];
  const visit = async (dir, depth) => {
    if (depth > maxDepth) throw new Error(`folders nest deeper than ${maxDepth} levels at ${dir}`);
    for (const e of await listDir(repl, dir)) {
      const path = joinPath(dir, e.name);
      if (e.isDir) { dirs.push(path); await visit(path, depth + 1); }
      else files.push({ path, size: e.size });
    }
  };
  await visit(root, 0);
  return { dirs, files };
}

/** Delete a file, or a folder with everything in it (deepest first). */
export async function removeTree(repl, path, isDir) {
  if (path === '/') throw new Error('the root folder cannot be deleted');
  if (!isDir) { await repl.execChecked(buildRemoveScript(path, false)); return 1; }
  const { dirs, files } = await walkDevice(repl, path);
  for (const f of files) await repl.execChecked(buildRemoveScript(f.path, false));
  for (const d of [...dirs].reverse()) await repl.execChecked(buildRemoveScript(d, true));
  await repl.execChecked(buildRemoveScript(path, true));
  return files.length + dirs.length + 1;
}

// ---- File contents -------------------------------------------------------------

/** UTF-8 text, or null for binary data (which must not go through a text editor). */
export function decodeText(bytes) {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function hexDump(bytes, limit = 4096) {
  const rows = [];
  for (let i = 0; i < Math.min(bytes.length, limit); i += 16) {
    const chunk = Array.from(bytes.subarray(i, i + 16));
    const hex = chunk.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47, ' ');
    const ascii = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    rows.push(`${i.toString(16).padStart(6, '0')}  ${hex}  ${ascii}`);
  }
  if (bytes.length > limit) rows.push(`... ${bytes.length - limit} more bytes`);
  return rows.join('\n');
}

// ---- Console -----------------------------------------------------------------

/** Append serial text to the console buffer: drops ANSI codes, applies backspace, keeps the tail. */
export function appendConsole(buffer, chunk, max = 40000) {
  // eslint-disable-next-line no-control-regex
  const clean = String(chunk).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '').replace(/\r/g, '');
  let out = buffer;
  for (const ch of clean) {
    if (ch === '\b') out = out.endsWith('\n') ? out : out.slice(0, -1);
    else if (ch === '\n' || ch === '\t' || ch >= ' ') out += ch;
  }
  return out.length > max ? out.slice(out.length - max) : out;
}

// ---- Status --------------------------------------------------------------------

/** The status lamp, from real state only. */
export function statusFor({ sample, connected, busy, error, scanned }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!connected) return { state: 'offline', label: 'NO BOARD' };
  if (busy) return { state: 'busy', label: busy };
  if (error) return { state: 'error', label: 'ERROR' };
  return scanned ? { state: 'ready', label: 'BOARD READY' } : { state: 'idle', label: 'PORT OPEN' };
}
