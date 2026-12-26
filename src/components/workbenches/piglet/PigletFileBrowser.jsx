import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  RefreshCw,
  Upload,
  Download,
  Trash2,
  HardDrive,
  Folder,
  FolderUp,
  FileText,
  FileCode,
  FileArchive,
  File as FileIcon,
  Sliders,
  Cpu,
  Radio,
  ChevronRight,
  X
} from 'lucide-react';
import { fmtSize, baseName, extOf, parentOf, joinPath, parseWigle } from '../../../utils/pigletToolkit';
import { mergeWigleLogs, rowsToWigleCsv } from '../../../utils/pigletGeo';
import { sessionStats, mergeSessions } from '../../../utils/pigletSessions';
import { confirmAction } from '../../../utils/sessionLog';

// Same behaviour as the Piglet Toolkit in olosnoks/warhog web-flasher/toolkit.js:
// folder navigation, sortable columns, click / Ctrl / Shift selection, toolbar
// actions on the selection, drag-and-drop upload, folder download into a
// picked folder, recursive delete, text + WiGLE CSV viewers.

const TEXT_EXT = ['cfg', 'csv', 'txt', 'log', 'json', 'md', 'ini', 'conf'];
const PREVIEW_MAX = 256 * 1024;
const CSV_PREVIEW_MAX = 10 * 1024 * 1024;     // CSV logs are capped at 9 MiB on the device
const DL_CONFIRM_BYTES = 25 * 1024 * 1024;    // ask first above this (USB is ~100s of KB/s)
const TEXT_LINES_MAX = 20000;                 // beyond this, plain <pre> (big logs)

function typeOf(e) {
  if (e.dir) return 'Folder';
  const x = extOf(e.name);
  return ({ csv: 'CSV log', cfg: 'Config', txt: 'Text', log: 'Log', json: 'JSON', bin: 'Firmware',
            pcap: 'Capture', pcapng: 'Capture', gz: 'Archive', tmp: 'Temp' })[x] || (x ? x.toUpperCase() + ' file' : 'File');
}

function EntryIcon({ entry }) {
  if (entry.dir) return <Folder className="w-4 h-4 text-orange-400 shrink-0" />;
  const x = extOf(entry.name);
  if (x === 'csv') return <FileText className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (['cfg', 'ini', 'conf'].includes(x)) return <Sliders className="w-4 h-4 text-orange-400 shrink-0" />;
  if (x === 'json') return <FileCode className="w-4 h-4 text-yellow-400 shrink-0" />;
  if (x === 'bin') return <Cpu className="w-4 h-4 text-violet-400 shrink-0" />;
  if (x === 'gz') return <FileArchive className="w-4 h-4 text-violet-400 shrink-0" />;
  if (x === 'pcap' || x === 'pcapng') return <Radio className="w-4 h-4 text-sky-400 shrink-0" />;
  if (['txt', 'log', 'md'].includes(x)) return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
  return <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />;
}

function saveBytes(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'application/octet-stream' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------------------
//  Text viewer: line numbers, wrapping, key=value / comment colours
// ---------------------------------------------------------------------------
const NON_TEXT = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f�]+/g;
function ShowText({ text }) {
  // Show bytes that aren't text (NUL, control chars, U+FFFD) as faint dots.
  const parts = [];
  let last = 0;
  text.replace(NON_TEXT, (m, off) => {
    if (off > last) parts.push(text.slice(last, off));
    parts.push(<b key={off} className="text-slate-400 font-normal">{'·'.repeat(m.length)}</b>);
    last = off + m.length;
    return m;
  });
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function TextView({ text, ext }) {
  const lines = useMemo(() => {
    const ls = text.replace(/\r\n?/g, '\n').split('\n');
    if (ls.length > 1 && ls[ls.length - 1] === '') ls.pop();
    return ls;
  }, [text]);
  if (lines.length > TEXT_LINES_MAX) {
    return <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap break-all p-3">{text}</pre>;
  }
  const kv = ['cfg', 'ini', 'conf', 'txt'].includes(ext);
  return (
    <div className="font-mono text-xs leading-5 py-2">
      {lines.map((ln, n) => {
        let body;
        if (kv && /^\s*[#;]/.test(ln)) body = <span className="text-slate-400"><ShowText text={ln} /></span>;
        else if (kv && /^\s*\[[^\]]+\]\s*$/.test(ln)) body = <span className="text-violet-300"><ShowText text={ln} /></span>;
        else if (kv && /^\s*[\w.\-]+\s*=/.test(ln)) {
          const i = ln.indexOf('=');
          body = (
            <>
              <span className="text-sky-300"><ShowText text={ln.slice(0, i)} /></span>
              <span className="text-slate-400">=</span>
              <span className="text-orange-200"><ShowText text={ln.slice(i + 1)} /></span>
            </>
          );
        } else body = <span className="text-slate-200"><ShowText text={ln} /></span>;
        return (
          <div key={n} className="flex hover:bg-slate-900/60">
            <i className="not-italic select-none text-right text-slate-400 w-12 shrink-0 pr-3">{n + 1}</i>
            <span className="whitespace-pre-wrap break-all pr-3 min-w-0">{body}</span>
          </div>
        );
      })}
    </div>
  );
}

// Text preview. WiGLE CSV logs open in the session view instead (PigletSessionView).
function PreviewModal({ preview, onClose }) {
  useEffect(() => {
    const onKey = (ev) => { if (ev.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3" role="dialog" aria-modal="true"
      onClick={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div className="bg-cyber-card border border-slate-700 rounded-xl shadow-2xl w-full max-w-3xl max-h-full flex flex-col">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-800">
          <b className="text-xs text-slate-100 font-mono truncate flex-1">{preview.path}  ({fmtSize(preview.bytes.length)})</b>
          <button type="button" onClick={() => saveBytes(preview.name, preview.bytes)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200">
            <Download className="w-3 h-3" /> Download
          </button>
          <button type="button" onClick={onClose} title="Close (Esc)" aria-label="Close" className="p-1 rounded hover:bg-slate-800 text-slate-300">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto p-3">
          <div className="bg-slate-950 border border-slate-800 rounded-lg">
            <TextView text={preview.text} ext={extOf(preview.name)} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
//  File browser
// ---------------------------------------------------------------------------
export default function PigletFileBrowser({ client, connected, busy, setBusy, setStatus, log, onOpenLog, readOnlyReason = '' }) {
  const [cwd, setCwd] = useState('/');
  const [entries, setEntries] = useState([]);       // [{ path, name, dir, size }]
  const [loadState, setLoadState] = useState({ loading: false, error: '' });
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState(1);
  const [selected, setSelected] = useState(() => new Set());
  const [anchor, setAnchor] = useState(-1);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState('');
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const listRef = useRef(null);
  const uploadRef = useRef(null);

  const view = useMemo(() => {
    const k = sortKey, d = sortDir;
    return entries.slice().sort((a, b) => {
      if (a.dir !== b.dir) return a.dir ? -1 : 1;             // folders first
      let r = 0;
      if (k === 'size') r = a.size - b.size;
      else if (k === 'type') r = typeOf(a).localeCompare(typeOf(b));
      if (!r) r = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      return r * d;
    });
  }, [entries, sortKey, sortDir]);

  const refresh = useCallback(async (dir) => {
    if (!client.connected) return;
    setLoadState({ loading: true, error: '' });
    setBusy(true);
    try {
      const { files, dirs } = await client.ls(dir);
      const next = dirs.map((p) => ({ path: p, name: baseName(p), dir: true, size: 0 }))
        .concat(files.map((f) => ({ path: f.path, name: baseName(f.path), dir: false, size: f.size })));
      setEntries(next);
      const keep = new Set(next.map((e) => e.path));
      setSelected((s) => new Set([...s].filter((p) => keep.has(p))));
      setLoadState({ loading: false, error: '' });
    } catch (e) {
      setEntries([]);
      setLoadState({ loading: false, error: 'Could not open ' + dir + ': ' + e.message });
    } finally {
      setBusy(false);
    }
  }, [client, setBusy]);

  // List the card when the session opens, and reset when it closes.
  useEffect(() => {
    if (connected) { setCwd('/'); refresh('/'); }
    else { setEntries([]); setSelected(new Set()); setAnchor(-1); setPreview(null); setCwd('/'); }
  }, [connected, refresh]);

  const navigate = (path) => {
    if (busyRef.current) return;
    const p = path || '/';
    setCwd(p);
    setSelected(new Set()); setAnchor(-1);
    refresh(p);
  };

  const onRowClick = (ev, idx) => {
    if (busyRef.current) return;
    const p = view[idx].path;
    setSelected((prev) => {
      const s = new Set(prev);
      if (ev.shiftKey && anchor >= 0) {
        if (!(ev.ctrlKey || ev.metaKey)) s.clear();
        const a = Math.min(anchor, idx), b = Math.max(anchor, idx);
        for (let i = a; i <= b; i++) s.add(view[i].path);
      } else if (ev.ctrlKey || ev.metaKey) {
        if (s.has(p)) s.delete(p); else s.add(p);
      } else {
        s.clear(); s.add(p);
      }
      return s;
    });
    if (!ev.shiftKey || anchor < 0) setAnchor(idx);
  };

  const fetchFile = (it) => client.getRetry(it.path, (r, t) => setStatus('reading ' + it.name + ' ' + fmtSize(r) + ' / ' + fmtSize(t)));

  const downloadItems = async (items) => {
    if (!items.length || busyRef.current) return;
    setBusy(true);
    try {
      for (const it of items) {
        log('GET ' + it.path + ' …');
        const bytes = await fetchFile(it);
        saveBytes(it.name, bytes);
        log('Saved ' + it.name + ' (' + bytes.length + ' B)');
      }
      setStatus('downloaded ' + items.length + ' file' + (items.length === 1 ? '' : 's'));
    } catch (e) { log('GET failed: ' + e.message); setStatus('download failed: ' + e.message); }
    finally { setBusy(false); }
  };

  // Every file and folder under the selection, with paths relative to cwd.
  const collectTree = async (items) => {
    const files = [], dirs = [];
    const rel = (p) => p.slice(cwd === '/' ? 1 : cwd.length + 1);
    const walk = async (dir) => {
      dirs.push({ path: dir, name: rel(dir) + '/' });
      setStatus('listing ' + dir + '…');
      const r = await client.ls(dir);
      for (const f of r.files) files.push({ path: f.path, name: rel(f.path), size: f.size });
      for (const sub of r.dirs) await walk(sub);
    };
    for (const it of items) {
      if (it.dir) await walk(it.path);
      else files.push({ path: it.path, name: rel(it.path), size: it.size });
    }
    return { files, dirs };
  };

  const writeTree = async (root, files, dirs) => {
    const dirCache = new Map([['', root]]);
    const dirFor = async (relDir) => {
      if (dirCache.has(relDir)) return dirCache.get(relDir);
      const i = relDir.lastIndexOf('/');
      const parent = await dirFor(i < 0 ? '' : relDir.slice(0, i));
      const h = await parent.getDirectoryHandle(relDir.slice(i + 1), { create: true });
      dirCache.set(relDir, h);
      return h;
    };
    for (const d of dirs) await dirFor(d.name.replace(/\/$/, ''));    // keeps empty folders
    const total = files.reduce((t, f) => t + f.size, 0);
    let done = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const bytes = await client.getRetry(f.path, (r) => {
        setStatus('saving ' + (i + 1) + '/' + files.length + ' · ' + fmtSize(done + r) + ' / ' + fmtSize(total));
      });
      done += bytes.length;
      const j = f.name.lastIndexOf('/');
      const dir = await dirFor(j < 0 ? '' : f.name.slice(0, j));
      const fh = await dir.getFileHandle(f.name.slice(j + 1), { create: true });
      const w = await fh.createWritable();
      await w.write(bytes);
      await w.close();
      log('Saved ' + f.name + ' (' + bytes.length + ' B)');
    }
  };

  // Files download normally. Folders need somewhere to go, so Chrome/Edge's
  // folder picker writes the tree as plain files into a folder the user picks;
  // without it, a folder's files fall back to ordinary downloads.
  const downloadSelection = async () => {
    const items = view.filter((e) => selected.has(e.path));
    if (!items.length || busyRef.current) return;
    if (!items.some((it) => it.dir)) return downloadItems(items);
    let root = null;
    if (window.showDirectoryPicker) {            // the picker must open straight from the click
      try { root = await window.showDirectoryPicker({ id: 'piglet-sd', mode: 'readwrite' }); }
      catch (e) { if (e.name === 'AbortError') return; root = null; }
    }
    setBusy(true);
    let fallback = null;
    try {
      const { files, dirs } = await collectTree(items);
      const total = files.reduce((t, f) => t + f.size, 0);
      if (total > DL_CONFIRM_BYTES &&
          !confirmAction('Download ' + files.length + ' files (' + fmtSize(total) + ')?\nOver USB this can take a while.', 'Warhog')) {
        setStatus('download cancelled');
        return;
      }
      if (root) {
        await writeTree(root, files, dirs);
        setStatus('saved ' + files.length + ' file' + (files.length === 1 ? '' : 's') + ' (' + fmtSize(total) + ') into ' + root.name);
      } else {
        fallback = files.map((f) => ({ path: f.path, name: baseName(f.path), size: f.size }));
      }
    } catch (e) { log('Download failed: ' + e.message); setStatus('download failed: ' + e.message); }
    finally { setBusy(false); busyRef.current = false; }
    if (fallback) await downloadItems(fallback);
  };

  const previewItem = async (it) => {
    setBusy(true);
    setNotice('');
    try {
      const bytes = await fetchFile(it);
      const text = new TextDecoder().decode(bytes);
      const csv = extOf(it.name) === 'csv' ? parseWigle(text) : null;
      if (csv && onOpenLog) {
        onOpenLog({ name: it.name, source: 'SD card', rows: csv.rows, bad: csv.bad, text,
          preHeader: text.startsWith('WigleWifi') ? text.split(/\r?\n/)[0] : '' });
      } else {
        setPreview({ path: it.path, name: it.name, bytes, text });
      }
      setStatus('previewing ' + it.name);
    } catch (e) { log('GET failed: ' + e.message); setStatus('preview failed: ' + e.message); }
    finally { setBusy(false); }
  };

  // Merge the selected WiGLE CSV logs into one row per MAC (best-RSSI position,
  // earliest FirstSeen) and open the result in the session view.
  const mergeSelected = async () => {
    const files = view.filter((e) => selected.has(e.path) && !e.dir && extOf(e.name) === 'csv');
    if (files.length < 2 || busyRef.current) return;
    setBusy(true);
    setNotice('');
    try {
      const logs = []; let skipped = 0;
      for (const it of files) {
        const text = new TextDecoder().decode(await fetchFile(it));
        const parsed = parseWigle(text);
        if (!parsed) { skipped++; continue; }
        logs.push({ rows: parsed.rows, bad: parsed.bad, stats: sessionStats(parsed.rows),
          preHeader: text.startsWith('WigleWifi') ? text.split(/\r?\n/)[0] : '' });
      }
      if (logs.length < 2) throw new Error('fewer than two of the selected files are readable WiGLE logs');
      const merged = mergeSessions(logs);
      onOpenLog?.({ name: 'merged.csv', source: 'merged ' + logs.length + ' logs', ...merged,
        text: rowsToWigleCsv(mergeWigleLogs(logs), { preHeader: merged.preHeader }) });
      setStatus('merged ' + logs.length + ' logs into ' + merged.rows.length + ' networks' + (skipped ? ' (' + skipped + ' unreadable file(s) skipped)' : ''));
    } catch (e) { log('Merge failed: ' + e.message); setStatus('merge failed: ' + e.message); }
    finally { setBusy(false); busyRef.current = false; }
  };

  const openItem = (it) => {
    if (busyRef.current) return;
    if (it.dir) { navigate(it.path); return; }
    const max = extOf(it.name) === 'csv' ? CSV_PREVIEW_MAX : PREVIEW_MAX;
    if (TEXT_EXT.includes(extOf(it.name)) && it.size <= max) { previewItem(it); return; }
    downloadItems([it]);
  };

  // Folders are deleted contents-first: every file, then the folders deepest
  // first (the firmware's RM only removes a folder once it is empty). The log
  // the Piglet is writing is refused by the firmware ("busy") and kept.
  const deleteSelected = async () => {
    const items = view.filter((e) => selected.has(e.path));
    if (!items.length || busyRef.current || readOnlyReason) return;
    setBusy(true);
    setNotice('');
    let tree;
    try { tree = await collectTree(items); }
    catch (e) { setBusy(false); setNotice('Could not list the selection: ' + e.message); return; }
    const { files, dirs } = tree;
    const bytes = files.reduce((t, f) => t + f.size, 0);
    const what = !dirs.length
      ? (files.length === 1 ? files[0].path : files.length + ' files')
      : dirs.length + ' folder' + (dirs.length === 1 ? '' : 's') + ' and ' + files.length + ' file' + (files.length === 1 ? '' : 's') + ' (' + fmtSize(bytes) + ')';
    if (!confirmAction('Permanently delete ' + what + ' from the SD card?\nThis cannot be undone.', 'Warhog')) {
      setBusy(false); setStatus('delete cancelled'); return;
    }
    let failed = 0, inUse = 0, n = 0;
    const total = files.length + dirs.length;
    for (const f of files) {
      setStatus('deleting ' + (++n) + '/' + total + ' · ' + f.name);
      try { await client.rm(f.path); log('Deleted ' + f.path); }
      catch (e) { if (/busy/.test(e.message)) inUse++; else failed++; log('RM failed ' + f.path + ': ' + e.message); }
    }
    const depth = (p) => p.split('/').length;
    for (const d of dirs.slice().sort((a, b) => depth(b.path) - depth(a.path))) {
      setStatus('deleting ' + (++n) + '/' + total + ' · ' + d.name);
      try { await client.rm(d.path); log('Deleted folder ' + d.path); }
      catch (e) { if (!inUse) failed++; log('RM failed ' + d.path + ': ' + e.message); }
    }
    setSelected(new Set());
    setBusy(false);
    busyRef.current = false;
    const notes = [];
    if (inUse) notes.push('The log the Piglet is writing right now was kept (and its folder with it).');
    if (failed) notes.push(failed + ' item(s) could not be deleted — see the log.' +
      (dirs.length ? ' Deleting folders needs the latest Piglet firmware.' : ''));
    setStatus(notes.length ? 'delete finished with notes' : 'deleted ' + what);
    if (notes.length) setNotice(notes.join(' '));
    refresh(cwd);
  };

  const uploadFiles = async (fileList) => {
    const list = Array.from(fileList || []);
    if (!list.length || busyRef.current || readOnlyReason) return;
    const clash = list.filter((f) => entries.some((e) => !e.dir && e.name === f.name)).map((f) => f.name);
    if (clash.length && !confirmAction('Replace existing file' + (clash.length > 1 ? 's' : '') + ' in ' + cwd + '?\n' + clash.join('\n'), 'Warhog')) return;
    setBusy(true);
    try {
      for (const file of list) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const path = joinPath(cwd, file.name);
        log('PUT ' + path + ' (' + bytes.length + ' B) …');
        await client.put(path, bytes, (s, t) => setStatus('uploading ' + file.name + ' ' + fmtSize(s) + ' / ' + fmtSize(t)));
        log('Uploaded ' + path);
      }
      setStatus('uploaded ' + list.length + ' file' + (list.length === 1 ? '' : 's') + ' to ' + cwd);
    } catch (e) { log('PUT failed: ' + e.message); setNotice('Upload failed: ' + e.message); }
    finally { setBusy(false); busyRef.current = false; }
    refresh(cwd);
  };

  const onListKey = (ev) => {
    if (busyRef.current || preview) return;
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'a') {
      ev.preventDefault(); setSelected(new Set(view.map((e) => e.path)));
    } else if (k === 'Delete') {
      ev.preventDefault(); deleteSelected();
    } else if (k === 'Backspace') {
      ev.preventDefault(); if (cwd !== '/') navigate(parentOf(cwd));
    } else if (k === 'Enter') {
      const sel = view.filter((e) => selected.has(e.path));
      if (sel.length === 1) { ev.preventDefault(); openItem(sel[0]); }
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      if (!view.length) return;
      ev.preventDefault();
      const cur = anchor >= 0 ? anchor : (k === 'ArrowDown' ? -1 : view.length);
      const next = Math.max(0, Math.min(view.length - 1, cur + (k === 'ArrowDown' ? 1 : -1)));
      setSelected((prev) => { const s = ev.shiftKey ? new Set(prev) : new Set(); s.add(view[next].path); return s; });
      setAnchor(next);
      const row = listRef.current && listRef.current.querySelector('[data-idx="' + next + '"]');
      if (row) row.scrollIntoView({ block: 'nearest' });
    }
  };

  const selItems = view.filter((e) => selected.has(e.path));
  const selFiles = selItems.filter((e) => !e.dir);
  const nd = view.filter((e) => e.dir).length, nf = view.length - nd;
  let statusLine = nd + ' folder' + (nd === 1 ? '' : 's') + ', ' + nf + ' file' + (nf === 1 ? '' : 's');
  if (selItems.length) {
    statusLine += ' · ' + selItems.length + ' selected' + (selFiles.length ? ' (' + fmtSize(selFiles.reduce((t, e) => t + e.size, 0)) + ')' : '');
  }
  const segs = cwd.split('/').filter(Boolean);
  const arrow = (k) => (sortKey === k ? (sortDir > 0 ? ' ▴' : ' ▾') : '');
  const onSort = (k) => { if (sortKey === k) setSortDir(-sortDir); else { setSortKey(k); setSortDir(1); } };
  const tb = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="bg-cyber-card border border-slate-800 rounded-lg overflow-hidden min-w-0">
      {/* Toolbar + address bar */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-2 border-b border-slate-800 bg-cyber-card">
        <button type="button" className={`${tb} bg-slate-800 hover:bg-slate-700 text-slate-200`} title="Up one folder (Backspace)" aria-label="Up one folder"
          disabled={busy || cwd === '/'} onClick={() => navigate(parentOf(cwd))}>
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button type="button" className={`${tb} bg-slate-800 hover:bg-slate-700 text-slate-200`} title="Refresh" aria-label="Refresh"
          disabled={busy} onClick={() => refresh(cwd)}>
          <RefreshCw className={`w-3.5 h-3.5 ${loadState.loading ? 'animate-spin' : ''}`} />
        </button>
        <nav className="flex-1 min-w-[10rem] flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950 border border-slate-800 text-xs font-mono overflow-x-auto" aria-label="Current folder">
          <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {segs.length === 0 ? <span className="text-slate-100">SD</span> : (
            <button type="button" className="text-orange-300 hover:underline" onClick={() => navigate('/')}>SD</button>
          )}
          {segs.map((s, i) => (
            <React.Fragment key={i}>
              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
              {i === segs.length - 1 ? <span className="text-slate-100">{s}</span> : (
                <button type="button" className="text-orange-300 hover:underline" onClick={() => navigate('/' + segs.slice(0, i + 1).join('/'))}>{s}</button>
              )}
            </React.Fragment>
          ))}
        </nav>
        <button type="button" className={`${tb} bg-slate-800 hover:bg-slate-700 text-slate-200`} title={readOnlyReason || 'Upload into this folder (or drop files on the list)'}
          disabled={busy || !!readOnlyReason} onClick={() => uploadRef.current && uploadRef.current.click()}>
          <Upload className="w-3.5 h-3.5" /><span>Upload</span>
        </button>
        <button type="button" className={`${tb} ${selItems.length ? 'bg-orange-400 hover:bg-orange-300 text-slate-950' : 'bg-slate-800 text-slate-200'}`}
          title={selItems.some((e) => e.dir) ? 'Download into a folder you choose' : 'Download selected'}
          disabled={busy || !selItems.length} onClick={downloadSelection}>
          <Download className="w-3.5 h-3.5" /><span>Download</span>
        </button>
        <button type="button" className={`${tb} bg-slate-800 hover:bg-slate-700 text-slate-200`} title="Merge the selected WiGLE CSV logs into one"
          disabled={busy || selFiles.filter((e) => extOf(e.name) === 'csv').length < 2} onClick={mergeSelected}>
          <span>Merge selected logs</span>
        </button>
        <button type="button" className={`${tb} bg-rose-600/80 hover:bg-rose-600 text-white`} title={readOnlyReason || 'Delete selected (Del)'} aria-label="Delete selected"
          disabled={busy || !selItems.length || !!readOnlyReason} onClick={deleteSelected}>
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <input ref={uploadRef} type="file" multiple className="hidden"
          onChange={(e) => { uploadFiles(e.target.files); e.target.value = ''; }} />
      </div>

      {notice && <p role="alert" className="px-3 py-1.5 border-b border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">{notice}</p>}
      {readOnlyReason && <p className="px-3 py-1 border-b border-slate-800 text-xs text-amber-200">Upload and Delete are off: {readOnlyReason.replace(/^Off in sample mode: /, '')}</p>}

      {/* File list */}
      <div
        ref={listRef}
        tabIndex={0}
        aria-label="Files"
        onKeyDown={onListKey}
        onClick={(ev) => { if (ev.target === ev.currentTarget) { setSelected(new Set()); setAnchor(-1); } }}
        onDragOver={(ev) => { if (!connected || busy) return; ev.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(ev) => { ev.preventDefault(); setDragOver(false); if (connected && !busy) uploadFiles(ev.dataTransfer.files); }}
        className={`min-h-[14rem] max-h-[20rem] overflow-y-auto outline-none select-none text-xs ${dragOver ? 'ring-2 ring-inset ring-orange-500 bg-orange-500/5' : ''}`}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_4rem_4.5rem] gap-2 px-3 py-1.5 sticky top-0 bg-slate-900 border-b border-slate-800 text-xs uppercase font-bold text-slate-400">
          <span className="cursor-pointer" onClick={() => onSort('name')}>Name{arrow('name')}</span>
          <span className="cursor-pointer text-right" onClick={() => onSort('size')}>Size{arrow('size')}</span>
          <span className="cursor-pointer" onClick={() => onSort('type')}>Type{arrow('type')}</span>
        </div>
        {cwd !== '/' && !loadState.loading && (
          <div className="grid grid-cols-[minmax(0,1fr)_4rem_4.5rem] gap-2 px-3 py-1.5 hover:bg-slate-800/50 cursor-default"
            onDoubleClick={() => navigate(parentOf(cwd))}>
            <span className="flex items-center gap-2"><FolderUp className="w-4 h-4 text-orange-400" /><b className="font-semibold text-slate-200">..</b></span>
            <span />
            <span className="text-slate-400">Up</span>
          </div>
        )}
        {loadState.loading ? (
          <div className="py-12 text-center text-slate-400">Loading {cwd}…</div>
        ) : loadState.error ? (
          <div className="py-12 text-center text-rose-400">{loadState.error}</div>
        ) : !view.length ? (
          <div className="py-12 text-center text-slate-400">This folder is empty. Drop files here to upload.</div>
        ) : view.map((it, idx) => (
          <div
            key={it.path}
            data-idx={idx}
            title={it.path}
            onClick={(ev) => onRowClick(ev, idx)}
            onDoubleClick={() => openItem(it)}
            className={`grid grid-cols-[minmax(0,1fr)_4rem_4.5rem] gap-2 px-3 py-1.5 cursor-default ${selected.has(it.path) ? 'bg-orange-500/20 text-orange-100' : 'hover:bg-slate-800/50 text-slate-200'}`}
          >
            <span className="flex items-center gap-2 min-w-0"><EntryIcon entry={it} /><b className="font-semibold truncate">{it.name}</b></span>
            <span className="text-right font-mono text-slate-400">{it.dir ? '—' : fmtSize(it.size)}</span>
            <span className="text-slate-400 truncate">{typeOf(it)}</span>
          </div>
        ))}
      </div>

      {/* Status bar */}
      <div className="px-3 py-1.5 border-t border-slate-800 bg-slate-900 text-xs text-slate-400 flex flex-wrap justify-between gap-x-2">
        <span>{statusLine}</span>
        <span className="text-slate-400">Double-click to open · Ctrl/Shift to multi-select · Del to delete</span>
      </div>

      {preview && <PreviewModal preview={preview} onClose={() => { setPreview(null); listRef.current && listRef.current.focus(); }} />}
    </div>
  );
}
