import React, { useEffect, useRef, useState } from 'react';
import {
  Download, FileCode, FilePlus, FlaskConical, FolderPlus, FolderUp, Pencil, Play, Power,
  RefreshCw, RotateCcw, Save, Square, Trash2, Upload, X,
} from 'lucide-react';
import { useSerial } from '../context/SerialContext';
import { RawRepl, withRawRepl } from '../utils/micropythonRawRepl';
import { writeFileChunked, readFileChunked } from '../utils/micropythonFiles';
import { resolvePackage } from '../utils/micropythonMip';
import {
  appendConsole, baseName, buildEnsureDirScript, buildInfoScript, buildMkdirScript, buildRenameScript,
  decodeText, existingPaths, fmtSize, isValidName, joinPath, listDir, parentDirs, parentPath, parseMarked, removeTree,
  safeRelPath, statusFor, walkDevice,
} from '../utils/micropythonSession';
import { SAMPLE_FILES, SAMPLE_INFO, sampleTree } from '../data/samples/micropythonSample';
import { useSessionError } from '../utils/sessionLog';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import FileTree, { SpaceBar } from './micropython/FileTree';
import EditorPane, { PACKAGES_TAB } from './micropython/EditorPane';
import ConsolePane from './micropython/ConsolePane';
import PackagesPane from './micropython/PackagesPane';

const enc = new TextEncoder();
const NO_BOARD = 'connect a board with CONNECT in the header';
const SAMPLE_OFF = 'sample board, device actions are off';

const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function MicroPythonFileManager({
  isConnected,
  onLogMessage,
  boards = [],
  activeBoardId,
  onSelectBoard,
}) {
  // Raw REPL I/O goes through the shared connection directly: every received
  // chunk (subscribeRx) and unmodified bytes (no line ending added).
  const { sendRawBytes, subscribeRx } = useSerial();

  const [sample, setSample] = useState(false);
  const [tree, setTree] = useState(null); // { folder: entries }
  const [expanded, setExpanded] = useState(() => new Set());
  const [selected, setSelected] = useState('/');
  const [info, setInfo] = useState(null);
  const [tabs, setTabs] = useState([]);
  const [active, setActive] = useState(null);
  const [consoleText, setConsoleText] = useState('');
  const [busy, setBusy] = useState(null); // status-lamp label of the operation in flight
  const [transfer, setTransfer] = useState(null); // { label, done, total }
  const [mipStatus, setMipStatus] = useState('');
  const [error, setError] = useSessionError('MicroPython Files');

  const busyRef = useRef(null);
  const epoch = useRef(0); // bumped on disconnect/board change: late results are dropped
  const abortRef = useRef(null);
  const quiet = useRef(false); // hide the tool's own raw-REPL traffic from the console
  const boardRef = useRef(activeBoardId);
  boardRef.current = activeBoardId;
  const uploadInput = useRef(null);
  const folderInput = useRef(null);

  const connected = !!isConnected;
  const running = busy === 'RUNNING';
  const live = connected && !sample;
  const reason = sample ? SAMPLE_OFF : !connected ? NO_BOARD : busy ? 'busy, wait for it to finish' : '';

  const subscribe = (fn) => subscribeRx((bytes, boardId) => {
    if (boardId === undefined || !boardRef.current || boardId === boardRef.current) fn(bytes);
  });
  const print = (text) => setConsoleText((c) => appendConsole(c, text));
  const printLine = (text) => setConsoleText((c) => appendConsole(c, `${c && !c.endsWith('\n') ? '\n' : ''}${text}\n`));
  const log = (text, kind = 'sys') => onLogMessage?.(`[MICROPYTHON] ${text}`, kind);

  // A dropped or switched connection invalidates everything read from the board.
  useEffect(() => {
    epoch.current += 1;
    abortRef.current?.abort();
    busyRef.current = null;
    quiet.current = false;
    setBusy(null); setTransfer(null); setError(''); setMipStatus('');
    setTabs((t) => t.filter((x) => !x.sample));
    setTree(null); setInfo(null); setSelected('/'); setExpanded(new Set());
    setSample(false);
    // Keep edited text, but it is no longer known to match any file on a board.
    setTabs((t) => t.map((x) => ({ ...x, saved: null })));
  }, [connected, activeBoardId]);
  useEffect(() => () => { epoch.current += 1; abortRef.current?.abort(); }, []);

  // Friendly-REPL output (boot messages, typed commands) goes to the console.
  useEffect(() => {
    if (!connected) return undefined;
    const decoder = new TextDecoder();
    return subscribe((bytes) => {
      const text = decoder.decode(bytes, { stream: true });
      if (!quiet.current) print(text);
    });
  }, [connected, subscribeRx]);

  /** Run one device operation; only one at a time, errors shown in the tool. */
  const operate = async (label, fn) => {
    if (!live || busyRef.current) return false;
    const mine = epoch.current;
    const ctl = new AbortController();
    abortRef.current = ctl;
    busyRef.current = label;
    quiet.current = true;
    setBusy(label); setError('');
    try {
      await fn({
        signal: ctl.signal,
        current: () => mine === epoch.current,
        progress: (what) => (done, total) => { if (mine === epoch.current) setTransfer({ label: what, done, total }); },
      });
      return mine === epoch.current;
    } catch (err) {
      if (mine !== epoch.current) return false;
      if (err.name === 'AbortError') log(`${label.toLowerCase()} cancelled`);
      else { setError(err.message); log(err.message, 'err'); }
      return false;
    } finally {
      if (mine === epoch.current) {
        // Let the friendly-REPL banner that follows Ctrl-B arrive unseen.
        await new Promise((r) => setTimeout(r, 150));
        if (mine === epoch.current) { quiet.current = false; busyRef.current = null; setBusy(null); setTransfer(null); }
      }
    }
  };
  const session = (fn) => withRawRepl(sendRawBytes, subscribe, fn);

  // --- Browsing -------------------------------------------------------------

  /** Re-read board info, the root and every open folder. */
  const refresh = async (repl, ctx, open = expanded) => {
    const nextInfo = parseMarked(await repl.execChecked(buildInfoScript()), '__INFO__');
    const next = { '/': await listDir(repl, '/') };
    const stillOpen = new Set();
    for (const dir of [...open].sort()) {
      if (!next[parentPath(dir)]?.some((e) => e.isDir && e.name === baseName(dir))) continue;
      next[dir] = await listDir(repl, dir);
      stillOpen.add(dir);
    }
    if (!ctx.current()) return;
    setInfo(nextInfo); setTree(next); setExpanded(stillOpen);
  };
  const scan = () => operate('READING', (ctx) => session(async (repl) => {
    await refresh(repl, ctx);
    log('read the device filesystem');
  }));

  const toggle = async (dir) => {
    const open = new Set(expanded);
    if (open.has(dir)) { open.delete(dir); setExpanded(open); return; }
    if (sample || tree?.[dir]) { open.add(dir); setExpanded(open); return; }
    await operate('READING', (ctx) => session(async (repl) => {
      const entries = await listDir(repl, dir);
      if (!ctx.current()) return;
      setTree((t) => ({ ...t, [dir]: entries }));
      setExpanded((e) => new Set(e).add(dir));
    }));
  };

  const entryAt = (path) => (path === '/' ? { isDir: true } : tree?.[parentPath(path)]?.find((e) => e.name === baseName(path)));
  const selectedEntry = entryAt(selected);
  const targetDir = selectedEntry?.isDir ? selected : parentPath(selected);
  const hasSelection = selected !== '/' && !!selectedEntry;

  // --- Editor tabs ------------------------------------------------------------

  const putTab = (tab) => {
    setTabs((t) => [...t.filter((x) => x.path !== tab.path), tab]);
    setActive(tab.path);
  };

  const openFile = async (path) => {
    // Already open and either in step with the board, or holding edits worth keeping.
    const open = tabs.find((t) => t.path === path);
    if (open && (open.saved !== null || (!open.binary && open.content))) { setActive(path); return; }
    if (sample) { putTab({ path, content: SAMPLE_FILES[path], saved: SAMPLE_FILES[path], sample: true }); return; }
    await operate('READING', (ctx) => session(async (repl) => {
      const bytes = await readFileChunked(repl, path, { signal: ctx.signal, onProgress: ctx.progress(`Reading ${path}`) });
      if (!ctx.current()) return;
      const text = decodeText(bytes);
      putTab(text === null ? { path, content: '', saved: '', binary: bytes } : { path, content: text, saved: text });
    }));
  };

  const closeTab = (path) => {
    const tab = tabs.find((t) => t.path === path);
    if (tab && !tab.binary && tab.saved !== tab.content && !confirm(`Close ${path} and lose the unsaved text?`)) return;
    const rest = tabs.filter((t) => t.path !== path);
    setTabs(rest);
    if (active === path) setActive(rest.at(-1)?.path ?? null);
  };
  const changeTab = (path, content) => setTabs((t) => t.map((x) => (x.path === path ? { ...x, content } : x)));
  const tab = tabs.find((t) => t.path === active);
  const dirty = !!tab && !tab.binary && tab.saved !== tab.content;

  const newFile = () => {
    const name = prompt(`New file in ${targetDir}`, 'script.py')?.trim();
    if (!name) return;
    if (!isValidName(name)) { setError(`"${name}" is not a usable file name.`); return; }
    const path = joinPath(targetDir, name);
    if (tabs.some((t) => t.path === path)) { setActive(path); return; }
    if (tree?.[targetDir]?.some((e) => e.name === name)) { setError(`${path} already exists on the board. Open it from the tree.`); return; }
    putTab({ path, content: '', saved: null, sample });
  };

  const save = async () => {
    if (!tab || tab.binary) return;
    const { path, content, saved } = tab;
    await operate('WRITING', (ctx) => session(async (repl) => {
      // Text that was never read from this board must not silently replace a file on it.
      if (saved === null && (await existingPaths(repl, [path])).length && !confirm(`${path} is already on the board. Overwrite it?`)) return;
      for (const dir of parentDirs([path])) await repl.execChecked(buildEnsureDirScript(dir));
      await writeFileChunked(repl, path, content, { signal: ctx.signal, onProgress: ctx.progress(`Writing ${path}`) });
      if (!ctx.current()) return;
      setTabs((t) => t.map((x) => (x.path === path ? { ...x, saved: content } : x)));
      log(`saved ${path}`);
      if (tree) await refresh(repl, ctx);
    }));
  };

  // --- Run / stop / reset ---------------------------------------------------

  const run = async () => {
    if (!tab || tab.binary) return;
    const { path, content } = tab;
    await operate('RUNNING', async (ctx) => {
      const repl = new RawRepl(sendRawBytes, subscribe);
      try {
        await repl.enter();
        printLine(`>>> run ${path}`);
        const { stderr } = await repl.execStream(content, { signal: ctx.signal, onOutput: (t) => { if (ctx.current()) print(t); } });
        if (!ctx.current()) return;
        if (stderr.trim()) printLine(stderr.trimEnd());
        printLine(stderr.trim() ? '--- stopped with an error ---' : '--- finished ---');
      } finally {
        await repl.exit().catch(() => {});
      }
    });
  };

  const write = async (bytes, what) => {
    try {
      await sendRawBytes(bytes);
      if (what) log(`${what} sent`);
    } catch (err) {
      setError(`${what || 'write'} failed: ${err.message}`);
    }
  };
  const stop = () => write(running ? Uint8Array.of(0x03) : Uint8Array.of(0x03, 0x03), 'stop (Ctrl-C)');
  const softReset = () => { if (live && !busyRef.current) write(Uint8Array.of(0x03, 0x03, 0x04), 'soft reset'); };
  const hardReset = () => {
    if (!confirm('Hard reset the board? The serial connection may drop.')) return;
    write(enc.encode('\x03\x03import machine; machine.reset()\r\n'), 'hard reset');
  };
  const sendLine = (line) => {
    if (running) { print(`${line}\n`); write(enc.encode(`${line}\r`)); return; }
    if (!live || busyRef.current) return;
    onLogMessage?.(`[MICROPYTHON EXEC] ${line}`, 'tx');
    write(enc.encode(`${line}\r`));
  };

  // --- Device files -----------------------------------------------------------

  const mkdir = async () => {
    const name = prompt(`New folder in ${targetDir}`)?.trim();
    if (!name) return;
    if (!isValidName(name)) { setError(`"${name}" is not a usable folder name.`); return; }
    await operate('WRITING', (ctx) => session(async (repl) => {
      await repl.execChecked(buildMkdirScript(joinPath(targetDir, name)));
      await refresh(repl, ctx, new Set(expanded).add(targetDir));
    }));
  };

  const under = (path, root) => path === root || path.startsWith(`${root}/`);

  const rename = async () => {
    const from = selected;
    const name = prompt(`Rename ${from} to`, baseName(from))?.trim();
    if (!name || name === baseName(from)) return;
    if (!isValidName(name)) { setError(`"${name}" is not a usable name.`); return; }
    const to = joinPath(parentPath(from), name);
    await operate('WRITING', (ctx) => session(async (repl) => {
      await repl.execChecked(buildRenameScript(from, to));
      const moved = (p) => (under(p, from) ? to + p.slice(from.length) : p);
      setTabs((t) => t.map((x) => ({ ...x, path: moved(x.path) })));
      setActive((a) => (a ? moved(a) : a));
      setSelected(to);
      await refresh(repl, ctx, new Set([...expanded].map(moved)));
      log(`renamed ${from} to ${to}`);
    }));
  };

  const remove = async () => {
    const path = selected;
    const isDir = !!selectedEntry?.isDir;
    if (!confirm(`Delete ${isDir ? 'folder' : 'file'} ${path}${isDir ? ' and everything in it' : ''} from the board? This cannot be undone.`)) return;
    await operate('DELETING', (ctx) => session(async (repl) => {
      try {
        await removeTree(repl, path, isDir);
        setTabs((t) => t.filter((x) => !under(x.path, path)));
        setActive((a) => (a && under(a, path) ? null : a));
        setSelected(parentPath(path));
        log(`deleted ${path}`);
      } finally {
        await refresh(repl, ctx);
      }
    }));
  };

  const download = async () => {
    const path = selected;
    const isDir = !!selectedEntry?.isDir;
    await operate('READING', (ctx) => session(async (repl) => {
      const read = (p) => readFileChunked(repl, p, { signal: ctx.signal, onProgress: ctx.progress(`Downloading ${p}`) });
      if (!isDir) {
        const bytes = await read(path);
        if (ctx.current()) saveBlob(new Blob([bytes], { type: 'application/octet-stream' }), baseName(path));
      } else {
        const { dirs, files } = await walkDevice(repl, path);
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        const rel = (p) => p.slice(path === '/' ? 1 : path.length + 1);
        dirs.forEach((d) => zip.folder(rel(d)));
        for (const f of files) zip.file(rel(f.path), await read(f.path));
        const blob = await zip.generateAsync({ type: 'blob' });
        if (ctx.current()) saveBlob(blob, `${path === '/' ? 'board' : baseName(path)}.zip`);
      }
      log(`downloaded ${path}`);
    }));
  };

  /** Write [{ path, bytes }] to the board, creating folders first. */
  const writeAll = async (repl, ctx, files, note) => {
    for (const dir of parentDirs(files.map((f) => f.path))) await repl.execChecked(buildEnsureDirScript(dir));
    for (const f of files) {
      note?.(`Writing ${f.path}`);
      await writeFileChunked(repl, f.path, f.bytes, { signal: ctx.signal, onProgress: ctx.progress(`Writing ${f.path}`) });
    }
  };

  const upload = async (list, dir = targetDir) => {
    if (!list.length || reason) return;
    const files = [];
    for (const file of list) {
      const rel = safeRelPath(file.webkitRelativePath || file.name);
      if (!rel) { setError(`"${file.name}" has a name the board cannot take.`); return; }
      files.push({ path: joinPath(dir, rel), file });
    }
    await operate('WRITING', (ctx) => session(async (repl) => {
      const clashes = await existingPaths(repl, files.map((f) => f.path));
      if (clashes.length && !confirm(`Overwrite ${clashes.join(', ')} on the board?`)) return;
      const loaded = [];
      for (const f of files) loaded.push({ path: f.path, bytes: new Uint8Array(await f.file.arrayBuffer()) });
      try {
        await writeAll(repl, ctx, loaded);
        log(`uploaded ${loaded.length} file(s) to ${dir}`);
      } finally {
        setTabs((t) => t.map((x) => (loaded.some((f) => f.path === x.path) ? { ...x, saved: null } : x)));
        await refresh(repl, ctx, dir === '/' ? expanded : new Set(expanded).add(dir));
      }
    }));
  };
  const onPick = (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    upload(list);
  };

  // --- Packages ---------------------------------------------------------------

  const install = (label, resolve) => operate('INSTALLING', (ctx) => session(async (repl) => {
    try {
      setMipStatus('Resolving...');
      const files = await resolve();
      await writeAll(repl, ctx, files, setMipStatus);
      setMipStatus(`Installed ${files.length} file(s): ${files.map((f) => f.path).join(', ')}`);
      log(`installed ${label}`);
      await refresh(repl, ctx);
    } catch (err) {
      setMipStatus(`Failed: ${err.message}`);
      throw err;
    }
  }));
  const mip = (spec) => install(spec, () => resolvePackage(spec, { onStatus: setMipStatus }));
  const bundled = (pkg) => install(pkg.name, async () => [{ path: `/lib/${pkg.filename}`, bytes: enc.encode(pkg.code) }]);

  // --- Sample board ---------------------------------------------------------

  const loadSample = () => {
    const main = SAMPLE_FILES['/main.py'];
    setSample(true); setError(''); setConsoleText('');
    setTree(sampleTree()); setInfo(SAMPLE_INFO);
    setExpanded(new Set(['/lib'])); setSelected('/main.py');
    // A tab of your own with the same path is left alone.
    setTabs((t) => (t.some((x) => x.path === '/main.py') ? t : [...t, { path: '/main.py', content: main, saved: main, sample: true }]));
    setActive('/main.py');
  };
  const exitSample = () => {
    setSample(false); setTree(null); setInfo(null); setSelected('/'); setExpanded(new Set());
    const rest = tabs.filter((t) => !t.sample);
    setTabs(rest); setActive(rest.at(-1)?.path ?? null);
  };

  // --- Layout -----------------------------------------------------------------

  const onKeyDown = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (!reason) save(); }
    else if (e.key === 'F5' || (mod && e.key === 'Enter')) { e.preventDefault(); if (!reason) run(); }
  };

  // Exactly one primary action for the current state.
  const primary = running ? 'stop' : sample ? 'exit' : !connected ? 'sample' : !tree ? 'scan' : dirty ? 'save' : tab && !tab.binary ? 'run' : 'new';
  const look = (id) => (primary === id ? 'primary' : 'ghost');
  const why = (ready, label) => reason || (ready ? label : `${label} (nothing selected)`);
  const status = statusFor({ sample, connected, busy, error, scanned: !!tree });

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={Play} label="Run" variant={look('run')} onClick={run} disabled={!!reason || !tab || !!tab.binary} title={why(tab, 'Run the open tab on the board (F5)')} />
      <ToolbarButton icon={Square} label="Stop" variant={look('stop')} onClick={stop} disabled={sample || !connected || (!!busy && !running)} title={sample ? SAMPLE_OFF : !connected ? NO_BOARD : 'Stop (Ctrl-C)'} />
      <ToolbarButton icon={RotateCcw} label="Soft reset" onClick={softReset} disabled={!!reason} title={reason || 'Ctrl-D: restart the interpreter, runs boot.py and main.py'} />
      <ToolbarButton icon={Power} onClick={hardReset} disabled={!!reason} title={reason || 'machine.reset()'} />
      <ToolbarSeparator />
      <ToolbarButton icon={Save} label="Save" variant={look('save')} onClick={save} disabled={!!reason || !tab || !!tab.binary} title={why(tab, 'Save the open tab to the board (Ctrl-S)')} />
      <ToolbarButton icon={FilePlus} label="New file" variant={look('new')} onClick={newFile} disabled={!!busy} title="New file in the selected folder" />
      <ToolbarButton icon={FolderPlus} onClick={mkdir} disabled={!!reason} title={reason || 'New folder in the selected folder'} />
      <ToolbarButton icon={Upload} label="Upload" onClick={() => uploadInput.current?.click()} disabled={!!reason} title={reason || 'Upload files into the selected folder'} />
      <ToolbarButton icon={FolderUp} onClick={() => folderInput.current?.click()} disabled={!!reason} title={reason || 'Upload a whole folder'} />
      <ToolbarButton icon={Download} label="Download" onClick={download} disabled={!!reason || !tree} title={why(tree, 'Download the file, or a folder as a zip')} />
      <ToolbarSeparator />
      <ToolbarButton icon={Pencil} onClick={rename} disabled={!!reason || !hasSelection} title={why(hasSelection, 'Rename')} />
      <ToolbarButton icon={Trash2} variant={hasSelection && !reason ? 'danger' : 'ghost'} onClick={remove} disabled={!!reason || !hasSelection} title={why(hasSelection, 'Delete')} />
      <ToolbarButton icon={RefreshCw} label={tree ? undefined : 'Scan files'} variant={look('scan')} onClick={scan} disabled={!!reason} title={reason || (tree ? 'Refresh the file tree' : 'Read the board filesystem (interrupts a running program)')} />
    </Toolbar>
  );

  const actions = (
    <>
      {boards.length > 1 && onSelectBoard && (
        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          Board
          <select value={activeBoardId} onChange={(e) => onSelectBoard(e.target.value)} disabled={!!busy} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100">
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.baudRate})</option>)}
          </select>
        </label>
      )}
      {sample
        ? <ToolbarButton icon={X} label="Exit sample" variant={look('exit')} onClick={exitSample} />
        : <ToolbarButton icon={FlaskConical} label="Load sample board" variant={look('sample')} onClick={loadSample} disabled={connected} title={connected ? 'Disconnect first to look at the sample board' : 'A made-up filesystem to explore without hardware'} />}
    </>
  );

  const percent = transfer?.total ? Math.round((transfer.done / transfer.total) * 100) : 0;
  const footer = (
    <>
      {transfer ? (
        <div data-testid="transfer" className="flex min-w-0 flex-1 items-center gap-2 text-slate-100">
          <span className="truncate">{transfer.label}</span>
          <div role="progressbar" aria-label="Transfer" aria-valuenow={percent} className="h-2 min-w-[5rem] flex-1 overflow-hidden rounded-sm bg-slate-800">
            <div className="h-2 bg-pink-400" style={{ width: `${percent}%` }} />
          </div>
          <span className="tabular-nums">{transfer.done}/{transfer.total} B</span>
          <button type="button" onClick={() => abortRef.current?.abort()} className="rounded border border-rose-500/60 px-2 font-bold text-rose-300">Cancel</button>
        </div>
      ) : (
        <>
          <span className="min-w-0 truncate">{selected === '/' ? 'Folder /' : selected}</span>
          {info ? (
            <>
              <span>{info.machine || info.platform}</span>
              <span className="text-slate-400">{info.name} {info.release} on {info.platform}</span>
              {info.mem !== undefined && <span>RAM free {fmtSize(info.mem)}</span>}
            </>
          ) : <span className="text-slate-400">No board information yet</span>}
          {tab && <span className="ml-auto text-slate-400">{tab.binary ? 'binary' : `${tab.content.split('\n').length} lines${dirty ? ', not saved to board' : ''}`}</span>}
        </>
      )}
    </>
  );

  const editorEmpty = (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-slate-950 p-3">
      <EmptyState
        icon={FileCode}
        title={tree ? 'No file open' : connected ? 'Board not read yet' : 'No board connected'}
        body={tree
          ? 'Pick a file in the tree to open it, or start a new one.'
          : connected
            ? 'Scan files reads the flash over the raw REPL. It interrupts whatever program is running.'
            : 'Plug in a board running MicroPython or CircuitPython and press CONNECT in the header (usually 115200 baud), or load the sample board.'}
      />
    </div>
  );

  return (
    <ProductShell
      title="MicroPython Files"
      subtitle="MicroPython / CircuitPython IDE over serial"
      icon={FileCode}
      accent="pink"
      surface="paper"
      brand="PY-FILES"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      <input ref={uploadInput} type="file" multiple onChange={onPick} data-testid="upload-input" className="hidden" />
      <input ref={folderInput} type="file" webkitdirectory="" onChange={onPick} data-testid="upload-folder-input" className="hidden" />
      {sample && <DemoBanner className="shrink-0 !py-1.5">Sample board with made-up files. Browse and open them; nothing is read from or written to a device.</DemoBanner>}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      <div onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col @md:min-h-[24rem]">
        <SplitPane
          initial={0.24}
          min={190}
          left={(
            <div className="flex min-h-[14rem] flex-1 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950/80">
              {tree ? (
                <FileTree tree={tree} expanded={expanded} selected={selected} onSelect={setSelected} onToggle={toggle} onOpen={openFile} onDropFiles={reason ? null : upload} />
              ) : (
                <div className="flex-1 p-3 text-xs leading-relaxed text-slate-300">
                  <div className="mb-1 font-bold uppercase tracking-wide text-slate-100">Device files</div>
                  {connected ? 'Press Scan files to list the board.' : 'No board. Connect one, or load the sample board.'}
                </div>
              )}
              <div className="shrink-0 border-t border-slate-800 bg-slate-900 px-2.5 py-2"><SpaceBar info={info} /></div>
            </div>
          )}
          right={(
            <div className="flex h-[34rem] shrink-0 flex-col overflow-hidden rounded-md border border-slate-800 @md:h-auto @md:min-h-0 @md:flex-1 @md:shrink">
              <SplitPane
                vertical
                initial={0.7}
                min={90}
                left={(
                  <EditorPane
                    tabs={tabs}
                    active={active}
                    onActivate={setActive}
                    onClose={closeTab}
                    onChange={changeTab}
                    empty={editorEmpty}
                    packages={<PackagesPane disabledReason={reason} status={mipStatus} onMip={mip} onBundled={bundled} />}
                  />
                )}
                right={(
                  <ConsolePane
                    text={consoleText}
                    running={running}
                    disabledReason={running ? '' : reason}
                    onSend={sendLine}
                    onInterrupt={stop}
                    onSoftReset={softReset}
                    onClear={() => setConsoleText('')}
                  />
                )}
              />
            </div>
          )}
        />
      </div>
    </ProductShell>
  );
}
