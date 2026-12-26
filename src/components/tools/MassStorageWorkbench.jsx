import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileUp, FlaskConical, Hash, HardDrive, Power, ScanSearch, Search, ShieldAlert, Square, Usb } from 'lucide-react';
import { MassStorageDevice, requestMassStorageDevice } from '../../utils/massStorageDriver';
import { DiskReader, readPartitionTable, detectFilesystem, openVolume, fileSectorReader } from '../../utils/diskImage';
import { imageRange, verifyRange, formatImageLog } from '../../utils/imaging';
import { carve } from '../../utils/carve';
import {
  compareHash, fmtAttrs, fmtBytes, fmtDate, lampFor, listDirectory, listingToCsv, looksLikeText,
  parseSearchPattern, pictureType, searchBytes, walkVolume, watchUnplug
} from '../../utils/massStorageSession';
import { SAMPLE_IMAGE_NAME, buildExampleDisk } from '../../data/samples/mass-storageSample';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { BadSectorMap, CarveTable, EvidenceTree, FIELD, FileTable, HexView, Properties, SMALL_BUTTON, Tabs, folderKey } from './massStorage/views';
import { confirmAction, useSessionError } from '../../utils/sessionLog';

const saveBlob = (parts, name, type) => {
  const url = URL.createObjectURL(new Blob(parts, type ? { type } : undefined));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const safeName = (s) => s.replace(/[^\w.-]+/g, '_');

const MAX_SAVE = 512 * 1024 * 1024;
const MAX_PICTURE = 32 * 1024 * 1024;
// Device reads are split so one SCSI command never asks for more than 128 KB at 512-byte blocks.
const DEVICE_CMD_SECTORS = 256;
const ROOT = { part: null, path: [] };

export default function MassStorageWorkbench() {
  const [source, setSource] = useState(null); // { kind: 'device' | 'file', sample?, label, blockSize, blocks, readSectors, size? }
  const [inquiry, setInquiry] = useState(null);
  const [capacity, setCapacity] = useState(null);
  const [table, setTable] = useState(null); // { scheme, partitions: [{ ..., fs }] }
  const [selected, setSelected] = useState(ROOT); // { part, path: [{ name, entry }], free? }
  const [listings, setListings] = useState({}); // folderKey -> entries
  const [collapsed, setCollapsed] = useState({});
  const [showDeleted, setShowDeleted] = useState(true);
  const [listTab, setListTab] = useState('files');
  const [viewTab, setViewTab] = useState('hex');
  const [view, setView] = useState(null); // { kind: 'sector' | 'file', title, bytes, base, text?, url?, note?, rowKey? }
  const [lba, setLba] = useState('0');
  const [query, setQuery] = useState('');
  const [queryMode, setQueryMode] = useState('text');
  const [searchNote, setSearchNote] = useState(null); // { text, from, mark }
  const [busy, setBusy] = useState('');
  const [job, setJob] = useState(null); // { kind, label, done, total }
  const [dump, setDump] = useState(null); // finished or running imaging/hash result
  const [expected, setExpected] = useState('');
  const [continueOnError, setContinueOnError] = useState(false);
  const [verifyPass, setVerifyPass] = useState(false);
  const [carved, setCarved] = useState(null); // { label, base, files, scannedBytes, cancelled }
  const [log, setLog] = useState([]);
  const [unplugged, setUnplugged] = useState(false);
  const [blockedKind, setBlockedKind] = useState('');
  const [error, setError] = useSessionError('Mass Storage');

  const sourceRef = useRef(null);
  const readerRef = useRef(null);
  const devRef = useRef(null);
  const volsRef = useRef(new Map());
  const loadedRef = useRef(new Set()); // folders already listed for the open evidence
  const unwatchRef = useRef(() => {});
  const fileInput = useRef(null);
  const cancel = useRef(false);
  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;

  const isFile = source?.kind === 'file';
  const sample = !!source?.sample;
  const working = !!job || !!busy;

  // Release the claimed interface and stop long jobs if the tool is closed.
  useEffect(() => () => {
    cancel.current = true;
    unwatchRef.current();
    sourceRef.current = null;
    devRef.current?.close().catch(() => {});
  }, []);
  useEffect(() => () => { if (view?.url) URL.revokeObjectURL(view.url); }, [view]);

  const note = (text) => setLog((l) => [...l, { at: new Date().toISOString().slice(11, 19), text }]);
  // True while `src` is still the open evidence; late results of closed evidence are dropped.
  const live = (src) => sourceRef.current === src;

  /** Drop the current evidence: stop jobs, release the drive, clear every result. */
  const release = async () => {
    cancel.current = true;
    unwatchRef.current(); unwatchRef.current = () => {};
    const d = devRef.current;
    devRef.current = null; sourceRef.current = null; readerRef.current = null; volsRef.current = new Map(); loadedRef.current = new Set();
    setSource(null); setInquiry(null); setCapacity(null); setTable(null); setSelected(ROOT); setListings({}); setCollapsed({});
    setView(null); setDump(null); setCarved(null); setJob(null); setBusy(''); setLog([]); setSearchNote(null); setLba('0');
    setExpected(''); setUnplugged(false); setListTab('files'); setViewTab('hex'); setError(''); setBlockedKind('');
    try { await d?.close(); } catch (e) { /* already gone */ }
  };

  const showSector = async (n, mark = null) => {
    const src = sourceRef.current;
    if (!src) return;
    if (!Number.isInteger(n) || n < 0 || n >= src.blocks) { setError(`LBA must be 0..${src.blocks - 1}.`); return; }
    setError('');
    try {
      const bytes = await src.readSectors(n, 1);
      if (!live(src)) return;
      setLba(String(n));
      setView({ kind: 'sector', title: `Disk sector, LBA ${n.toLocaleString()}`, bytes, base: n * src.blockSize, mark });
      setViewTab('hex');
    } catch (err) { if (live(src)) setError(err.message); }
  };
  const readTyped = () => showSector(/^\s*\d+\s*$/.test(lba) ? Number(lba) : NaN);

  const volumeFor = async (part) => {
    const src = sourceRef.current;
    let vol = volsRef.current.get(part.startLba);
    if (!vol) {
      vol = await openVolume(readerRef.current.at(part.startLba * src.blockSize));
      if (vol) volsRef.current.set(part.startLba, vol);
    }
    return vol;
  };

  const select = async (sel, partitions = table?.partitions) => {
    setSelected(sel); setListTab('files');
    if (sel.part === null) { await showSector(0); return; }
    const part = partitions[sel.part];
    // Selecting a partition shows its boot sector, as an imager does.
    if (!sel.path.length && !sel.free) await showSector(part.startLba);
    const src = sourceRef.current;
    const key = folderKey(sel.part, sel.path);
    setCollapsed((c) => ({ ...c, [key]: false }));
    if (!/FAT/i.test(part.fs?.type || '') || loadedRef.current.has(key)) return;
    setBusy('browse'); setError('');
    try {
      const vol = await volumeFor(part);
      const entries = await listDirectory(vol, sel.path[sel.path.length - 1]?.entry);
      if (live(src)) { loadedRef.current.add(key); setListings((l) => ({ ...l, [key]: entries })); }
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setBusy(''); }
  };

  const scan = async (src) => {
    const reader = new DiskReader((start, n) => src.readSectors(start, Math.max(1, Math.min(n, src.blocks - start))), { blockSize: src.blockSize });
    readerRef.current = reader;
    try {
      const pt = await readPartitionTable((o, n) => reader.read(o, n), { blockSize: src.blockSize });
      for (const p of pt.partitions) {
        if (p.sectors === null) p.sectors = src.blocks;
        try { p.fs = await detectFilesystem(reader.at(p.startLba * src.blockSize)); } catch (e) { p.fs = { type: 'unreadable' }; }
      }
      if (!live(src)) return;
      setTable(pt);
      note(`Opened ${src.label}: ${pt.scheme === 'none' ? 'no partition table' : pt.scheme.toUpperCase()}, ${pt.partitions.length} partition(s)`);
      const first = pt.partitions.findIndex((p) => /FAT/i.test(p.fs?.type || ''));
      if (first < 0) await showSector(0);
      else if (live(src)) await select({ part: first, path: [] }, pt.partitions);
    } catch (e) {
      if (live(src)) setError(`Partition table: ${e.message}`);
    }
  };

  // --- Open a disk image file (the way that works in practice) -------------------

  const openImage = async (file, { example = false } = {}) => {
    if (!file) return;
    await release();
    setBusy('open');
    try {
      if (!file.size) throw new Error('That file is empty.');
      const blockSize = 512;
      const src = {
        kind: 'file', sample: example, label: file.name, blockSize, blocks: Math.ceil(file.size / blockSize), size: file.size,
        readSectors: fileSectorReader(file, blockSize)
      };
      sourceRef.current = src; setSource(src);
      setCapacity({ blockSize, blocks: src.blocks, totalBytes: file.size });
      await scan(src);
    } catch (err) { setError(err.message); }
    finally { setBusy(''); if (fileInput.current) fileInput.current.value = ''; }
  };

  const openExample = () => openImage(new File([buildExampleDisk()], SAMPLE_IMAGE_NAME), { example: true });

  // --- Live drive (experimental) ---------------------------------------------------

  const connect = async () => {
    if (!confirmAction('Inspect a USB mass-storage device?\n\nChrome usually blocks WebUSB from the mass-storage class, so this often fails; opening a disk image file is the dependable route.\n\nIf it does connect, it CLAIMS the drive for this tab, taking it away from the operating system for the session. Use a drive that is NOT mounted/in use. This tool is read-only (no writes), but unmounting an in-use disk can still disrupt the OS.')) return;
    await release();
    setBusy('connect');
    let d = null;
    try {
      const transport = await requestMassStorageDevice();
      d = new MassStorageDevice(transport);
      await d.open();
      await d.testUnitReady();
      const info = await d.inquiry();
      const cap = await d.readCapacity();
      const readSectors = async (start, n) => {
        if (n <= DEVICE_CMD_SECTORS) return d.read(start, n);
        const out = new Uint8Array(n * cap.blockSize);
        for (let done = 0; done < n; done += DEVICE_CMD_SECTORS) {
          const take = Math.min(DEVICE_CMD_SECTORS, n - done);
          out.set(await d.read(start + done, take), done * cap.blockSize);
        }
        return out;
      };
      const label = [info.vendor, info.product].filter(Boolean).join(' ') || 'USB drive';
      const src = { kind: 'device', label, blockSize: cap.blockSize, blocks: cap.blocks, readSectors };
      devRef.current = d; sourceRef.current = src;
      unwatchRef.current = watchUnplug(navigator.usb, transport.device, () => {
        release().then(() => { setUnplugged(true); setError('The drive was unplugged. Anything not already saved is gone.'); });
      });
      setSource(src); setInquiry(info); setCapacity(cap);
      await scan(src);
    } catch (err) {
      d?.close().catch(() => {});
      setError(err.message); setBlockedKind(err.kind || '');
    } finally { setBusy(''); }
  };

  // --- Files ---------------------------------------------------------------------

  const part = selected.part !== null ? table?.partitions[selected.part] : null;
  const listing = part ? listings[folderKey(selected.part, selected.path)] : null;

  /** Byte-range read straight from the source (no chunk cache), for long sequential scans. */
  const rawRead = async (offset, length) => {
    const src = sourceRef.current;
    if (!src) throw new Error('The evidence was closed.');
    const bs = src.blockSize;
    const out = new Uint8Array(length);
    const first = Math.floor(offset / bs);
    const last = Math.min(src.blocks, Math.ceil((offset + length) / bs));
    if (last <= first) return out;
    const d = await src.readSectors(first, last - first);
    const from = offset - first * bs;
    out.set(d.subarray(from, Math.min(d.length, from + length)));
    return out;
  };

  const preview = (title, bytes, size, rowKey) => {
    const type = pictureType(bytes);
    const url = type && bytes.length >= size ? URL.createObjectURL(new Blob([bytes], { type })) : null;
    const text = looksLikeText(bytes) ? new TextDecoder().decode(bytes) : null;
    setView({ kind: 'file', title, bytes, base: 0, url, text, rowKey, note: size > bytes.length ? `first ${fmtBytes(bytes.length)} of ${fmtBytes(size)}` : fmtBytes(size) });
    setViewTab(url ? 'picture' : text !== null ? 'text' : 'hex');
  };

  const openEntry = async (entry, rowKey) => {
    if (entry.isDir) {
      if (!entry.deleted) await select({ part: selected.part, path: [...selected.path, { name: entry.name, entry }] });
      return;
    }
    const src = sourceRef.current;
    setBusy('file'); setError('');
    try {
      const vol = await volumeFor(part);
      // Pictures are read whole so they can be shown; everything else is cut at 64 KB.
      const max = /\.(jpe?g|png|gif)$/i.test(entry.name) && entry.size <= MAX_PICTURE ? entry.size : 64 * 1024;
      const bytes = await vol.readFile({ ...entry, size: Math.min(entry.size, max), validSize: Math.min(entry.validSize ?? entry.size, max) });
      if (live(src)) preview(entry.name, bytes, entry.size, rowKey);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setBusy(''); }
  };

  const saveFile = async (entry) => {
    const src = sourceRef.current;
    setBusy('file'); setError('');
    try {
      if (entry.size > MAX_SAVE) throw new Error('Files over 512 MB are better copied out of a full image.');
      const vol = await volumeFor(part);
      saveBlob([await vol.readFile(entry)], entry.name.replace(/^\?/, '_'));
      note(`${entry.deleted ? 'Recovered' : 'Saved'} ${entry.name} (${fmtBytes(entry.size)})`);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setBusy(''); }
  };

  const exportListing = async () => {
    const src = sourceRef.current;
    cancel.current = false;
    setError(''); setJob({ kind: 'exporting', label: 'file listing' });
    try {
      const rows = await walkVolume(await volumeFor(part), { shouldCancel: () => cancel.current });
      if (!live(src) || cancel.current) return;
      saveBlob([listingToCsv(rows)], `${safeName(src.label)}-p${part.index}-files.csv`, 'text/csv');
      note(`Exported file listing of partition ${part.index}: ${rows.length} entries, ${rows.filter((r) => r.entry.deleted).length} deleted`);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setJob(null); }
  };

  // --- Imaging / hashing ----------------------------------------------------

  /**
   * Image the whole drive or one partition to a file (live drive), or just hash it
   * (image file), computing MD5 / SHA-1 / SHA-256 in the same pass. Optionally keeps
   * going past unreadable sectors and re-reads the source to verify.
   */
  const dumpRange = async (label, startLba, sectors) => {
    const src = sourceRef.current;
    if (!src) return;
    const bs = src.blockSize;
    const hashOnly = src.kind === 'file';
    const total = hashOnly ? Math.min(sectors * bs, Math.max(0, src.size - startLba * bs)) : sectors * bs;
    const name = `${safeName(label)}.img`;
    let writable = null;
    const parts = [];
    if (!hashOnly && window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Disk image', accept: { 'application/octet-stream': ['.img', '.bin'] } }] });
        writable = await handle.createWritable();
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    if (!hashOnly && !writable && total > 1024 * 1024 * 1024) { setError('Images over 1 GB need a browser that can save straight to disk (Chrome or Edge).'); return; }
    cancel.current = false;
    setError(''); setDump(null);
    const startedAt = performance.now();
    const common = {
      readSectors: src.readSectors, startLba, sectors, blockSize: bs, byteLength: total,
      chunkSectors: hashOnly ? 2048 : 128, continueOnError: !hashOnly && continueOnError,
      recover: devRef.current ? () => devRef.current?.resetRecovery() : null,
      shouldCancel: () => cancel.current
    };
    const kind = hashOnly ? 'hashing' : 'imaging';
    const progress = (k) => (p) => { if (live(src)) setJob({ kind: k, label, done: p.done, total, startedAt }); };
    setJob({ kind, label, done: 0, total, startedAt });
    try {
      const res = await imageRange({
        ...common,
        write: writable ? (d) => writable.write(d) : hashOnly ? null : async (d) => { parts.push(d); },
        onProgress: progress(kind)
      });
      if (writable) await writable.close(); else if (!hashOnly) saveBlob(parts, name);
      let verify = null;
      if (verifyPass && !hashOnly) {
        setJob({ kind: 'verifying', label, done: 0, total, startedAt });
        const v = await verifyRange({ ...common, onProgress: progress('verifying') }, res.hashes.sha256);
        verify = { ok: v.ok, sha256: v.hashes.sha256 };
      }
      if (!live(src)) return;
      setDump({ label, startLba, sectors, total, hashes: res.hashes, badRanges: res.badRanges, badSectors: res.badSectors, verify, seconds: (performance.now() - startedAt) / 1000 });
      note(`${hashOnly ? 'Hashed' : 'Imaged'} ${label}: ${fmtBytes(total)}, SHA-256 ${res.hashes.sha256}${res.badSectors ? `, ${res.badSectors} unreadable sectors` : ''}`);
      if (res.badSectors) setListTab('log');
    } catch (err) {
      if (writable) { try { await writable.abort(); } catch (e) { /* ignore */ } }
      if (live(src)) { setError(err.message); note(`${label}: ${err.message}`); }
    } finally { if (live(src)) setJob(null); }
  };

  const downloadLog = () => {
    saveBlob([formatImageLog({ name: dump.label, startLba: dump.startLba, sectors: dump.sectors, blockSize: source.blockSize, hashes: dump.hashes, badRanges: dump.badRanges })],
      `${safeName(dump.label)}-imaging-log.txt`, 'text/plain');
  };

  // --- Carving --------------------------------------------------------------

  const runCarve = async (label, startLba, sectors, { freeSpaceOf } = {}) => {
    const src = sourceRef.current;
    if (!src) return;
    const base = startLba * src.blockSize;
    const length = Math.min(sectors * src.blockSize, (src.size ?? src.blocks * src.blockSize) - base);
    cancel.current = false;
    setError(''); setCarved(null);
    setJob({ kind: 'carving', label, done: 0, total: length });
    try {
      let ranges = null;
      if (freeSpaceOf) {
        const vol = await volumeFor(freeSpaceOf);
        if (!vol || typeof vol.freeRanges !== 'function') throw new Error('Free-space carving needs a FAT volume (exFAT and other filesystems: carve the whole partition).');
        ranges = await vol.freeRanges();
        if (!ranges.length) throw new Error('This volume has no unallocated clusters.');
      }
      const res = await carve((o, n) => rawRead(base + o, n), length, {
        ranges, shouldCancel: () => cancel.current,
        onProgress: (p) => { if (live(src)) setJob({ kind: 'carving', label, done: p.done, total: p.total }); }
      });
      if (!live(src)) return;
      const what = freeSpaceOf ? `${label} (unallocated space)` : label;
      setCarved({ label: what, base, ...res });
      setListTab('carved');
      note(`Carved ${what}: ${res.files.length} file(s) in ${fmtBytes(res.scannedBytes)}${res.cancelled ? ', cancelled early' : ''}`);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setJob(null); }
  };

  const openCarved = async (f, rowKey) => {
    const src = sourceRef.current;
    setBusy('file'); setError('');
    try {
      const picture = /^image\//.test(f.mime) && f.length <= MAX_PICTURE;
      const bytes = await rawRead(carved.base + f.offset, picture ? f.length : Math.min(f.length, 64 * 1024));
      if (live(src)) preview(`Carved ${f.label} at byte ${(carved.base + f.offset).toLocaleString()}`, bytes, f.length, rowKey);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setBusy(''); }
  };

  const saveCarved = async (f) => {
    const src = sourceRef.current;
    setBusy('file'); setError('');
    try {
      if (f.length > MAX_SAVE) throw new Error('Carved files over 512 MB are better cut out of the image with dd.');
      saveBlob([await rawRead(carved.base + f.offset, f.length)], `carved_${(carved.base + f.offset).toString(16)}.${f.ext}`, f.mime);
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setBusy(''); }
  };

  // --- Search -----------------------------------------------------------------

  const find = async () => {
    const src = sourceRef.current;
    if (!src) return;
    let pattern;
    try { pattern = parseSearchPattern(query, queryMode); } catch (e) { setSearchNote({ bad: true, text: e.message }); return; }
    const key = `${queryMode}:${query}`;
    const from = searchNote?.key === key ? searchNote.next : 0;
    const total = src.size ?? src.blocks * src.blockSize;
    cancel.current = false;
    setError(''); setSearchNote(null);
    setJob({ kind: 'searching', label: query, done: 0, total: total - from });
    try {
      const at = await searchBytes(rawRead, total, pattern, from, {
        shouldCancel: () => cancel.current,
        onProgress: (p) => { if (live(src)) setJob({ kind: 'searching', label: query, ...p }); }
      });
      if (!live(src) || at === null) return;
      if (at < 0) { setSearchNote({ bad: true, text: from ? 'No more matches. Find again to restart from byte 0.' : 'Not found.' }); return; }
      setSearchNote({ key, next: at + 1, text: `Found at byte ${at.toLocaleString()} (LBA ${Math.floor(at / src.blockSize).toLocaleString()})` });
      await showSector(Math.floor(at / src.blockSize), { offset: at, length: pattern.length });
    } catch (err) { if (live(src)) setError(err.message); }
    finally { if (live(src)) setJob(null); }
  };

  // --- What the toolbar acts on ------------------------------------------------

  const target = part
    ? { label: `${source.label} partition ${part.index}`, short: `partition ${part.index}`, startLba: part.startLba, sectors: part.sectors }
    : source && { label: `${source.label} full`, short: isFile ? 'image' : 'drive', startLba: 0, sectors: source.blocks };
  const browsable = !!part && /FAT/i.test(part.fs?.type || '');
  const hashed = dump && target && dump.startLba === target.startLba && dump.sectors === target.sectors;
  const primary = !hashed ? 'hash' : !carved ? 'carve' : browsable ? 'export' : 'carve';
  const runTarget = (free) => runCarve(target.short, target.startLba, target.sectors, free ? { freeSpaceOf: part } : {});

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={FileUp} label="Open image" title="Open a raw disk image file (.img .dd .raw .bin)" onClick={() => fileInput.current?.click()} disabled={working} />
      <ToolbarButton icon={FlaskConical} label="Load example image" title="A small made-up disk built in your browser" onClick={openExample} disabled={working} />
      <ToolbarButton icon={Usb} label="Live drive" onClick={connect} disabled={!webUsbAvailable || working || sample || !!devRef.current}
        title={sample ? 'Close the example image first' : !webUsbAvailable ? 'This browser has no WebUSB' : 'Experimental: Chrome normally refuses WebUSB access to the mass-storage class'} />
      {source && (
        <>
          <ToolbarSeparator />
          <ToolbarButton icon={isFile ? Hash : Download} label={`${isFile ? 'Hash' : 'Image'} ${target.short}`} variant={primary === 'hash' && !job ? 'primary' : 'ghost'}
            onClick={() => dumpRange(target.label, target.startLba, target.sectors)} disabled={working} title={`${fmtBytes(target.sectors * source.blockSize)}: MD5, SHA-1 and SHA-256 in one pass`} />
          <ToolbarButton icon={ScanSearch} label={selected.free ? 'Carve free space' : 'Carve'} variant={primary === 'carve' && !job ? 'primary' : 'ghost'}
            onClick={() => runTarget(selected.free)} disabled={working} title="Find files by their signatures" />
          {browsable && /^FAT/.test(part.fs.type) && !selected.free && (
            <ToolbarButton icon={ScanSearch} label="Carve free" onClick={() => runTarget(true)} disabled={working} title="Only clusters the FAT marks free, where deleted data lives" />
          )}
          {browsable && <ToolbarButton icon={FileSpreadsheet} label="Export listing" variant={primary === 'export' && !job ? 'primary' : 'ghost'} onClick={exportListing} disabled={working} title="CSV of every file and folder on this partition, deleted ones included" />}
          {job && <ToolbarButton icon={Square} label="Cancel" variant="danger" onClick={() => { cancel.current = true; }} />}
          <ToolbarSeparator />
          <ToolbarButton icon={Power} label={isFile ? 'Close' : 'Disconnect'} onClick={release} />
        </>
      )}
      {source && !isFile && (
        <span className="flex flex-wrap items-center gap-3 pl-1 text-xs text-slate-200">
          <label className="flex items-center gap-1" title="Zero-fill sectors that cannot be read and keep going; the unreadable ranges are logged. Off: the first read error stops the job.">
            <input type="checkbox" checked={continueOnError} onChange={(e) => setContinueOnError(e.target.checked)} className="accent-teal-500" /> continue past bad sectors
          </label>
          <label className="flex items-center gap-1" title="After imaging, read the source again and compare SHA-256.">
            <input type="checkbox" checked={verifyPass} onChange={(e) => setVerifyPass(e.target.checked)} className="accent-teal-500" /> verify pass
          </label>
        </span>
      )}
    </Toolbar>
  );

  // --- Hash strip (status bar) -------------------------------------------------

  const percent = job?.total ? Math.min(100, (job.done / job.total) * 100) : 0;
  const rate = job?.startedAt && job.done ? job.done / ((performance.now() - job.startedAt) / 1000) : 0;
  const match = compareHash(expected, dump?.hashes);
  const footer = source && (
    <div className="w-full min-w-0 space-y-1.5 text-xs" data-testid="hash-strip">
      {job && (
        <div className="flex flex-wrap items-center gap-2 text-slate-100">
          <span className="font-bold uppercase text-teal-200">{job.kind}</span>
          <span className="truncate">{job.label}</span>
          <div role="progressbar" aria-label="Progress" aria-valuenow={Math.round(percent)} className="h-2 min-w-[8rem] flex-1 overflow-hidden rounded bg-slate-800">
            <div className="h-2 bg-teal-400" style={{ width: `${percent}%` }} />
          </div>
          {job.total ? <span>{fmtBytes(job.done || 0)} / {fmtBytes(job.total)}</span> : null}
          {rate > 0 && <span className="text-slate-300">{fmtBytes(rate)}/s, about {Math.round((job.total - job.done) / rate)} s left</span>}
        </div>
      )}
      <dl className="flex flex-wrap gap-x-5 gap-y-0.5">
        {[['MD5', 'md5'], ['SHA-1', 'sha1'], ['SHA-256', 'sha256']].map(([name, key]) => (
          <div key={key} className="flex min-w-0 gap-2">
            <dt className="shrink-0 font-bold text-slate-300">{name}</dt>
            <dd className={`min-w-0 break-all ${dump ? 'text-teal-200' : 'text-slate-400'}`}>{dump ? dump.hashes[key] : 'not computed'}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {dump && <span className="text-slate-300">of {dump.label} ({fmtBytes(dump.total)}, {dump.seconds.toFixed(1)} s)</span>}
        {dump?.badSectors > 0 && <span className="font-bold text-rose-300">{dump.badSectors.toLocaleString()} unreadable sectors zero-filled</span>}
        {dump?.verify && (
          <span className={`font-bold ${dump.verify.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
            {dump.verify.ok ? 'Verify pass: re-read matches the image.' : `Verify pass MISMATCH: re-read SHA-256 ${dump.verify.sha256}. The source gave different data on the second read.`}
          </span>
        )}
        <input value={expected} onChange={(e) => setExpected(e.target.value)} aria-label="Expected hash" placeholder="Paste expected MD5 / SHA-1 / SHA-256" className={`${FIELD} min-w-0 flex-1 basis-56`} />
        {match && <span role="alert" className={`font-bold ${match.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{match.text}</span>}
        {dump && <button type="button" onClick={downloadLog} className={SMALL_BUTTON}><Download className="h-3 w-3" />Hash log</button>}
      </div>
    </div>
  );

  // --- Properties of the selected tree node -------------------------------------

  const properties = () => {
    if (part) {
      return [
        ['Type', part.typeName], ...(part.name ? [['Name', part.name]] : []), ['Filesystem', part.fs?.type],
        ...(part.fs?.label ? [['Label', part.fs.label]] : []), ...(part.fs?.serial ? [['Serial', part.fs.serial]] : []), ...(part.fs?.uuid ? [['UUID', part.fs.uuid]] : []),
        ...(part.fs?.clusterSize ? [['Cluster size', `${part.fs.clusterSize.toLocaleString()} B`]] : []),
        ['Start LBA', part.startLba.toLocaleString()], ['Sectors', part.sectors.toLocaleString()], ['Size', fmtBytes(part.sectors * source.blockSize)],
        ...(part.bootable ? [['Boot flag', 'active']] : [])
      ];
    }
    const scheme = table?.scheme === 'gpt' ? `GPT ${table.diskGuid}` : table?.scheme === 'mbr' ? `MBR, disk ID ${table.diskId}` : 'no partition table';
    return [
      ...(inquiry ? [['Vendor', inquiry.vendor], ['Product', inquiry.product], ['Revision', inquiry.revision], ['Device type', inquiry.peripheralName], ['Removable', inquiry.removable ? 'yes' : 'no']] : [['Image file', source.label]]),
      ['Size', `${fmtBytes(capacity.totalBytes)} (${capacity.totalBytes.toLocaleString()} B)`], ['Sector size', `${capacity.blockSize} B`],
      ['Sectors', `${capacity.blocks.toLocaleString()}${capacity.capacity16 ? ' (READ CAPACITY 16)' : ''}`], ['Table', scheme], ['Access', 'read-only']
    ];
  };

  const visible = (listing || []).filter((e) => showDeleted || !e.deleted);
  const deletedCount = (listing || []).filter((e) => e.deleted).length;
  const crumbs = part ? [`partition ${part.index}`, ...selected.path.map((p) => p.name), ...(selected.free ? ['unallocated space'] : [])].join(' / ') : source?.label;

  const listBody = () => {
    if (listTab === 'carved') {
      return carved
        ? <CarveTable carved={carved} selectedKey={view?.rowKey} onOpen={openCarved} onSave={saveCarved} busy={working} />
        : <p className="p-3 text-xs text-slate-300">Nothing carved yet. Pick the disk, a partition or its unallocated space in the tree, then press Carve.</p>;
    }
    if (listTab === 'log') {
      return (
        <div className="space-y-3 p-3 text-xs">
          {dump?.badRanges?.length > 0 && <BadSectorMap dump={dump} />}
          <ol className="space-y-0.5">
            {log.map((l, i) => <li key={i} className="flex gap-3"><span className="shrink-0 text-slate-400">{l.at}Z</span><span className="min-w-0 break-all text-slate-100">{l.text}</span></li>)}
          </ol>
        </div>
      );
    }
    if (!part) {
      return (
        <table className="w-full text-xs">
          <thead className="text-left text-slate-300"><tr>{['Partition', 'Type', 'Filesystem', 'Start LBA', 'Size'].map((h) => <th key={h} className="border-b border-slate-700 px-2 py-1">{h}</th>)}</tr></thead>
          <tbody>
            {(table?.partitions || []).map((p, pi) => (
              <tr key={`${p.index}-${p.startLba}`} className="border-b border-slate-800 text-slate-100">
                <td className="px-2 py-1"><button type="button" className={SMALL_BUTTON} onClick={() => select({ part: pi, path: [] })}>{p.index ? `Partition ${p.index}` : 'Volume'}</button></td>
                <td className="px-2">{p.typeName}</td><td className="px-2">{p.fs?.type}</td><td className="px-2">{p.startLba.toLocaleString()}</td><td className="px-2">{fmtBytes(p.sectors * source.blockSize)}</td>
              </tr>
            ))}
            {table && !table.partitions.length && <tr><td colSpan={5} className="px-2 py-3 text-slate-300">No partitions found (a blank drive, or a layout this tool does not read). You can still hash it, view sectors, search, or carve the whole disk.</td></tr>}
          </tbody>
        </table>
      );
    }
    if (selected.free) return <p className="p-3 text-xs leading-relaxed text-slate-200">Clusters the FAT marks as free. Data of deleted files stays here until something overwrites it. Press <b>Carve free space</b> to search it for files by signature.</p>;
    if (!browsable) return <p className="p-3 text-xs leading-relaxed text-slate-200">{part.fs?.type || 'This filesystem'} cannot be browsed here (FAT12/16/32 and exFAT can). Hash or image the partition and open it in Autopsy / The Sleuth Kit, or run Carve on it.</p>;
    if (!listing) return <p className="p-3 text-xs text-slate-300">Reading the folder...</p>;
    return <FileTable entries={visible} selectedKey={view?.rowKey} onOpen={openEntry} onSave={saveFile} busy={working} />;
  };

  const viewerTabs = [['hex', 'Hex'], ['text', 'Text'], ['picture', 'Picture']];
  const viewerBody = () => {
    if (!view) return <p className="p-3 text-xs text-slate-300">Select a file, or read a sector.</p>;
    if (viewTab === 'picture') return view.url ? <img src={view.url} alt={view.title} className="m-2 max-h-[calc(100%-1rem)] max-w-full border border-slate-700" /> : <p className="p-3 text-xs text-slate-300">No picture preview: only JPEG, PNG and GIF files up to 32 MB.</p>;
    if (viewTab === 'text') return view.text != null ? <pre className="whitespace-pre-wrap break-words p-2 text-xs text-slate-100">{view.text}</pre> : <p className="p-3 text-xs text-slate-300">This is not plain text. Use the Hex tab.</p>;
    return <HexView data={view.bytes.subarray(0, 4096)} base={view.base} mark={view.mark} />;
  };

  const tree = source && (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
      <div className="shrink-0 border-b border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-bold text-slate-200">Evidence tree</div>
      <div className="min-h-[7rem] flex-1 overflow-auto">
        <EvidenceTree source={source} table={table} listings={listings} collapsed={collapsed} selected={selected}
          onToggle={(k) => setCollapsed((c) => ({ ...c, [k]: !c[k] }))} onSelect={select} />
      </div>
      <div className="shrink-0 border-y border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-200">Properties</div>
      <div className="max-h-[45%] shrink-0 overflow-auto">{capacity && <Properties rows={properties()} />}</div>
    </div>
  );

  const workArea = source && (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex h-64 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 @md:h-auto @md:min-h-[10rem] @md:flex-1 @md:shrink">
        <Tabs label="Results" value={listTab} onChange={setListTab} tabs={[['files', 'File list'], ['carved', `Carved${carved ? ` (${carved.files.length})` : ''}`], ['log', 'Job log']]}>
          <span className="max-w-[16rem] truncate text-xs text-slate-300">{listTab === 'carved' && carved ? carved.label : listTab === 'files' ? crumbs : ''}</span>
          {listTab === 'files' && browsable && !selected.free && (
            <label className="flex items-center gap-1 text-xs text-slate-200">
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} className="accent-rose-500" /> show deleted ({deletedCount})
            </label>
          )}
        </Tabs>
        <div className="min-h-0 flex-1 overflow-auto">{listBody()}</div>
      </div>
      <div className="flex h-80 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 @md:h-[42%] @md:min-h-[11.5rem]">
        <Tabs label="Viewer" value={viewTab} onChange={setViewTab} tabs={viewerTabs}>
          <label className="flex items-center gap-1 text-xs text-slate-300">
            LBA
            <input value={lba} onChange={(e) => setLba(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && readTyped()} aria-label="LBA" className={`${FIELD} w-20`} />
          </label>
          <button type="button" onClick={readTyped} className={SMALL_BUTTON}>Read sector</button>
          <button type="button" aria-label="Previous sector" onClick={() => showSector(Number(lba) - 1)} disabled={!(Number(lba) > 0)} className={SMALL_BUTTON}><ChevronLeft className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label="Next sector" onClick={() => showSector(Number(lba) + 1)} disabled={!(Number(lba) < source.blocks - 1)} className={SMALL_BUTTON}><ChevronRight className="h-3.5 w-3.5" /></button>
          <span className="flex items-center gap-1">
            <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !working && find()} aria-label="Search the disk" placeholder={queryMode === 'hex' ? '50 4b 03 04' : 'Search disk'} className={`${FIELD} w-32`} />
            <select value={queryMode} onChange={(e) => setQueryMode(e.target.value)} aria-label="Search type" className={FIELD}><option value="text">text</option><option value="hex">hex</option></select>
            <button type="button" onClick={find} disabled={working} className={SMALL_BUTTON}><Search className="h-3 w-3" />Find</button>
          </span>
        </Tabs>
        {(view || searchNote) && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-slate-800 px-2 py-0.5 text-xs">
            {view && <span className="min-w-0 truncate font-bold text-slate-100">{view.title}</span>}
            {view?.note && <span className="text-slate-300">{view.note}</span>}
            {searchNote && <span role="status" className={searchNote.bad ? 'text-rose-300' : 'text-amber-300'}>{searchNote.text}</span>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">{viewerBody()}</div>
      </div>
    </div>
  );

  return (
    <ProductShell title="Mass Storage Inspector" subtitle="Read-only forensic imager: partitions, deleted files, hashes, carving" icon={HardDrive}
      accent="teal" surface="carbon" brand="IMAGER-MS"
      status={lampFor({ kind: source?.kind, sample, job: job?.kind, busy, error, unplugged })}
      toolbar={toolbar} footer={footer}>
      <input ref={fileInput} type="file" className="hidden" data-testid="image-file-input" onChange={(e) => openImage(e.target.files?.[0])} />
      {sample && <DemoBanner className="shrink-0 !py-1">Example disk built in your browser, made-up files, no drive involved.</DemoBanner>}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <div className="space-y-2">
            <div>{error}</div>
            {blockedKind && <button type="button" onClick={() => fileInput.current?.click()} className={SMALL_BUTTON}><FileUp className="h-3.5 w-3.5" />OPEN DISK IMAGE FILE INSTEAD</button>}
          </div>
        </div>
      )}
      {!source ? (
        <EmptyState icon={HardDrive} title="No evidence loaded"
          body={<>
            <p>Open a raw disk image (.img, .dd, .raw, .bin) made with dd, FTK Imager or Win32 Disk Imager. It is read in slices and never leaves your browser. No WRITE command exists here.</p>
            <p className="mt-2">Live USB drives are experimental: Chrome blocks the mass-storage class on most systems.</p>
            {!webUsbAvailable && <p className="mt-2 text-amber-300">This browser has no WebUSB (Chrome or Edge over HTTPS or localhost). Image files work anyway.</p>}
          </>}
          action={<>
            <ToolbarButton icon={FileUp} label="Open disk image file" variant="primary" onClick={() => fileInput.current?.click()} disabled={working} />
            <ToolbarButton icon={FlaskConical} label="Try the example" onClick={openExample} disabled={working} />
          </>} />
      ) : (
        <SplitPane initial={0.28} min={220} left={tree} right={workArea} />
      )}
    </ProductShell>
  );
}
