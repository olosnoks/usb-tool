import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download, Eye, EyeOff, FlaskConical, FolderOpen, Lock, Nfc, PencilLine, Play, ScanLine, Square, TriangleAlert, Wrench,
} from 'lucide-react';
import { ProductShell } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog.js';
import {
  buildNdefFromSpecs, buildWebNfcMessage, bytesToHex, capacityOf, decodeNdefRecords, describeRecord, dumpFileToHex,
  fromWebNfcEvent, hasSecret, maskHex, readNdefInput, redactRecords, secretHexes, wrapType2Tlv,
} from '../../utils/webNfc.js';
import {
  SAMPLE_AT, SAMPLE_DECODE_HEX, SAMPLE_SERIAL, SAMPLE_SPECS, SAMPLE_TAG_TYPE,
} from '../../data/samples/web-nfcSample.js';
import {
  AddRecordBar, BTN, BTN_DANGER, CapacityMeter, ComposerRow, CopyButton, FIELD, HexDump, HistoryList, PrimaryButton,
  RecordList, ScanPad, TagCard, downloadBlob, newEntry, toSpec,
} from './WebNfcViews';

/**
 * Web NFC reader/writer (NDEFReader, Chrome for Android only) plus an offline NDEF
 * decoder/encoder. Every reading shown here came from a tag the user scanned, from
 * hex or a file the user supplied, or from the clearly labelled example.
 */

const TABS = [['read', 'Read tag', ScanLine], ['write', 'Write tag', PencilLine], ['offline', 'Offline NDEF', Wrench]];
const HEAD = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';
const PANE = 'min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-cyber-card';
const PANE_HEAD = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-2';
const NO_LOCK = { open: false, typed: '', ack: false };

function getNfcSupport() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { ok: false, canLock: false, reason: 'No browser window is available.' };
  const android = /Android/i.test(navigator.userAgent || '');
  if (!window.isSecureContext) return { ok: false, canLock: false, reason: 'Web NFC needs a secure (HTTPS) page. Open this tool over HTTPS.' };
  if ('NDEFReader' in window) return { ok: true, canLock: typeof window.NDEFReader.prototype?.makeReadOnly === 'function', reason: '' };
  return {
    ok: false,
    canLock: false,
    reason: android
      ? 'This Android browser does not expose Web NFC. Use Chrome for Android (version 89 or newer) and turn NFC on in the Android settings.'
      : 'Web NFC is only available in Chrome for Android. This desktop browser cannot read or write tags; the Offline NDEF tab still works. For 13.56 MHz tags on a PC use the Proxmark3 / PM5 Suite or Flipper Zero Suite.',
  };
}

function describeNfcError(e) {
  const name = e?.name || '';
  if (name === 'AbortError') return 'Stopped.';
  if (name === 'NotAllowedError') return 'Permission denied. NFC needs a user tap on this page and the NFC permission; allow it and try again.';
  if (name === 'NotSupportedError') return 'Not supported: this tag or operation is not supported by Web NFC (for example a read-only or incompatible tag).';
  if (name === 'NotReadableError') return 'The tag could not be read or written. Hold it still on the back of the phone, or turn NFC on in Android settings.';
  if (name === 'NetworkError') return 'The operation did not complete. Keep the tag on the phone until it finishes, then try again.';
  if (name === 'NotFoundError') return 'No compatible tag was found in range.';
  return e?.message || String(e);
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function nfcLamp({ sample, supported, op, starting, scanning, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!supported) return { state: 'offline', label: 'Web NFC unavailable here' };
  if (op) return { state: 'busy', label: op === 'lock' ? 'Locking' : 'Writing' };
  if (error) return { state: 'error', label: 'NFC error' };
  if (starting) return { state: 'busy', label: 'Starting' };
  if (scanning) return { state: 'busy', label: 'Scanning' };
  return { state: 'ready', label: 'Web NFC ready' };
}

const sampleEntries = () => SAMPLE_SPECS.map(({ kind, ...f }) => newEntry(kind, f));

function sampleTag() {
  const ndef = buildNdefFromSpecs(sampleEntries().map(toSpec));
  return { id: 'sample', at: SAMPLE_AT, serialNumber: SAMPLE_SERIAL, size: ndef.length, records: decodeNdefRecords(ndef).records.map(describeRecord) };
}

/** Composer bytes, per-record sizes and errors. Pure; never throws. */
export function previewMessage(entries) {
  const rows = entries.map((e) => {
    try { return { size: buildNdefFromSpecs([toSpec(e)]).length, error: '' }; } catch (err) { return { size: null, error: err.message }; }
  });
  const none = { rows, size: 0, hex: '', tlvHex: '', records: [] };
  if (!entries.length) return { ...none, error: '' };
  const bad = rows.findIndex((r) => r.error);
  if (bad >= 0) return { ...none, error: `Record ${bad + 1}: ${rows[bad].error}` };
  const ndef = buildNdefFromSpecs(entries.map(toSpec));
  return {
    rows, error: '', size: ndef.length, hex: bytesToHex(ndef), tlvHex: bytesToHex(wrapType2Tlv(ndef)),
    records: decodeNdefRecords(ndef).records.map(describeRecord),
  };
}

/** Decodes pasted hex for the offline pane. Never throws. */
export function decodeInput(text) {
  try {
    const { source, ndef, dataArea } = readNdefInput(text);
    const res = decodeNdefRecords(ndef);
    return { error: '', source, dataArea, size: ndef.length, records: res.records.map(describeRecord), trailing: res.trailing, warnings: res.warnings };
  } catch (e) {
    return { error: e.message };
  }
}

const SOURCE_NAMES = { raw: 'raw NDEF message', 'type2-tlv': 'Type 2 TLV (03 NDEF TLV unwrapped)', 'type2-dump': 'full Type 2 memory dump (user memory from page 4)' };

/** initialSample / initialTab exist for tests and deep links. */
export default function WebNfcWorkbench({ onLogMessage, initialSample = false, initialTab = 'read' }) {
  const [support, setSupport] = useState({ ok: false, canLock: false, reason: '' });
  const [tab, setTab] = useState(initialTab);
  const [sample, setSample] = useState(() => (initialSample ? sampleTag() : null));

  // Read
  const [starting, setStarting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const scanAbortRef = useRef(null);

  // Write
  const [entries, setEntries] = useState(() => (initialSample ? sampleEntries() : [newEntry('text')]));
  const [tagType, setTagType] = useState(initialSample ? SAMPLE_TAG_TYPE : 'ntag213');
  const [overwrite, setOverwrite] = useState(true);
  const [op, setOp] = useState(''); // '' | 'write' | 'lock'
  const [writeStatus, setWriteStatus] = useState('');
  const [writeError, setWriteError] = useState('');
  const [lock, setLock] = useState(NO_LOCK);
  const [showBytes, setShowBytes] = useState(false);
  const opAbortRef = useRef(null);

  // Offline
  const [parseInput, setParseInput] = useState(initialSample ? SAMPLE_DECODE_HEX : '');
  const [parsed, setParsed] = useState(() => (initialSample ? decodeInput(SAMPLE_DECODE_HEX) : null));
  const [showInput, setShowInput] = useState(false);
  const [built, setBuilt] = useState(false);
  const stash = useRef(null);

  useEffect(() => {
    setSupport(getNfcSupport());
    return () => {
      scanAbortRef.current?.abort();
      opAbortRef.current?.abort();
    };
  }, []);

  const log = (text, level = 'info') => { if (typeof onLogMessage === 'function') onLogMessage(text, level); };
  const preview = useMemo(() => previewMessage(entries), [entries]);
  const cap = capacityOf(preview.size, tagType);

  // ----- Read -----
  const stopScan = () => {
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    setStarting(false);
    setScanning(false);
    setScanError('');
  };

  const startScan = async () => {
    // The ref, not state: a second tap before the permission prompt resolves must not open a second reader.
    if (!support.ok || sample || scanAbortRef.current) return;
    setScanError('');
    setStarting(true);
    const ac = new AbortController();
    scanAbortRef.current = ac;
    try {
      const reader = new window.NDEFReader();
      reader.onreading = (ev) => {
        if (ac.signal.aborted) return;
        const ndef = fromWebNfcEvent(ev);
        const entry = {
          id: `s${Date.now()}${Math.random().toString(36).slice(2, 7)}`,
          at: new Date().toISOString(),
          serialNumber: ndef.serialNumber,
          // Web NFC gives decoded records, not the raw message, so the size is the payload total.
          sizeLabel: 'Data size',
          size: ndef.records.reduce((n, r) => n + (r.payload?.length || 0), 0),
          records: ndef.records.map(describeRecord),
        };
        setHistory((h) => [entry, ...h].slice(0, 200));
        setSelectedId(entry.id);
        setScanError('');
        log(`NFC: read ${entry.records.length} record(s) from ${entry.serialNumber || 'tag'}`, 'success');
      };
      reader.onreadingerror = () => setScanError('Could not read this tag. Hold it still against the back of the phone and try again.');
      await reader.scan({ signal: ac.signal });
      if (!ac.signal.aborted) { setStarting(false); setScanning(true); }
    } catch (e) {
      if (scanAbortRef.current !== ac) return;
      scanAbortRef.current = null;
      setStarting(false);
      setScanning(false);
      if (e?.name !== 'AbortError') {
        const msg = describeNfcError(e);
        setScanError(msg);
        log(`NFC scan: ${msg}`, 'error');
      }
    }
  };

  const exportHistory = () => {
    const scans = history.map((h) => ({ ...h, records: redactRecords(h.records) }));
    const doc = { format: 'skons-usb-tool/web-nfc-scans', exportedAt: new Date().toISOString(), scans };
    downloadBlob(`web-nfc-scans-${Date.now()}.json`, new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
  };

  // ----- Write -----
  const editEntries = (next) => {
    setEntries(next);
    setWriteStatus('');
    setWriteError('');
    setShowBytes(false);
  };

  const runOp = async (kind, action, done, logText) => {
    setWriteError('');
    setWriteStatus('');
    const ac = new AbortController();
    opAbortRef.current = ac;
    setOp(kind);
    try {
      await action(new window.NDEFReader(), ac.signal);
      setWriteStatus(done);
      log(logText, kind === 'lock' ? 'warn' : 'success');
      if (kind === 'lock') setLock(NO_LOCK);
    } catch (e) {
      const msg = describeNfcError(e);
      if (e?.name !== 'AbortError') setWriteError(msg);
      else setWriteStatus(msg);
      log(`NFC ${kind}: ${msg}`, 'error');
    } finally {
      if (opAbortRef.current === ac) opAbortRef.current = null;
      setOp('');
    }
  };

  const writeTag = () => {
    if (!support.ok || sample || op || preview.error || !preview.size) return;
    const replaced = overwrite ? 'Any NDEF data already on the tag is replaced.' : 'The write is refused if the tag already holds NDEF data.';
    if (!confirmAction(`Write ${entries.length} record(s), ${preview.size} bytes, to the tag you hold to the phone?\n${replaced}`, 'web-nfc')) return;
    const message = buildWebNfcMessage(entries.map(toSpec));
    runOp('write', (reader, signal) => reader.write(message, { overwrite, signal }), 'Written. Scan the tag on the Read tab to verify.', `NFC: wrote ${message.records.length} record(s)`);
  };

  const lockTag = () => {
    if (!support.canLock || sample || op || lock.typed !== 'LOCK' || !lock.ack) return;
    if (!confirmAction('Make the tag against the phone read-only? This cannot be undone.\nThe tag keeps the data it holds now and can never be written or erased again.', 'web-nfc')) return;
    runOp('lock', (reader, signal) => reader.makeReadOnly({ signal }), 'Tag is now permanently read-only.', 'NFC: tag made read-only (permanent)');
  };

  // ----- Offline -----
  const setInput = (text) => { setParseInput(text); setParsed(null); setShowInput(false); };
  const decode = (text = parseInput) => { setParseInput(text); setParsed(decodeInput(text)); setShowInput(false); };
  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 64 * 1024) { setInput(''); setParsed({ error: `${file.name} is ${file.size} bytes; NFC tag dumps are a few kilobytes at most (limit 64 KB).` }); return; }
    decode(dumpFileToHex(new Uint8Array(await file.arrayBuffer())));
  };

  // ----- Example -----
  const loadExample = () => {
    stopScan();
    opAbortRef.current?.abort();
    if (!sample) stash.current = { entries, tagType, parseInput, parsed };
    setSample(sampleTag());
    setEntries(sampleEntries());
    setTagType(SAMPLE_TAG_TYPE);
    decode(SAMPLE_DECODE_HEX);
    setLock(NO_LOCK);
    setWriteStatus('');
    setWriteError('');
    setBuilt(false);
    setShowBytes(false);
  };
  const exitExample = () => {
    const prev = stash.current || { entries: [newEntry('text')], tagType: 'ntag213', parseInput: '', parsed: null };
    stash.current = null;
    setSample(null);
    setEntries(prev.entries);
    setTagType(prev.tagType);
    setParseInput(prev.parseInput);
    setParsed(prev.parsed);
    setShowInput(false);
    setBuilt(false);
    setShowBytes(false);
  };

  const goTab = (id) => { setTab(id); setLock(NO_LOCK); setShowBytes(false); };

  const shown = sample || history.find((h) => h.id === selectedId) || history[0] || null;
  const live = starting || scanning;
  const offReason = sample ? 'Example loaded: exit it to use a real tag.' : support.ok ? '' : 'Needs Chrome for Android.';

  // ----- Read tab -----
  const scanActions = () => {
    if (sample) {
      return (
        <>
          <PrimaryButton big icon={PencilLine} onClick={() => goTab('write')}>Open in composer</PrimaryButton>
          <button type="button" className={BTN} disabled title={offReason}><Play size={12} /> Start scanning</button>
        </>
      );
    }
    if (live) return <button type="button" className={`${BTN_DANGER} min-h-[44px]`} onClick={stopScan}><Square size={14} /> Stop scanning</button>;
    if (!support.ok) {
      return (
        <>
          <PrimaryButton big icon={FlaskConical} onClick={loadExample}>Load example</PrimaryButton>
          <button type="button" className={BTN} disabled title={offReason}><Play size={12} /> Start scanning</button>
        </>
      );
    }
    return <PrimaryButton big icon={Play} onClick={startScan}>Start scanning</PrimaryButton>;
  };

  const readTab = (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 @md:grid-cols-[300px_minmax(0,1fr)] @md:grid-rows-[auto_1fr]">
      <div className="min-w-0 space-y-2 @md:col-start-1 @md:row-start-1">
        <ScanPad
          active={live}
          compact={!!shown}
          title={scanning ? 'Hold a tag to the phone' : starting ? 'Allow NFC to continue' : sample ? 'Example tag' : 'Ready to scan'}
          hint={scanning ? 'Keep it flat against the back until it reads.' : sample ? 'A made-up tag to explore. No radio is used.' : support.ok ? 'Tap Start scanning, then hold the tag to the back of the phone.' : 'Scanning needs Chrome for Android with NFC on.'}
        >
          {scanActions()}
        </ScanPad>
        {scanError && <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{scanError}</div>}
      </div>
      <div className="min-w-0 @md:col-start-2 @md:row-span-2 @md:row-start-1">
        {shown ? <TagCard tag={shown} sample={!!sample} /> : (
          <div data-empty-state className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-8 text-center">
            <div className="font-display text-lg font-bold tracking-wide text-slate-100">No tag read yet in this session.</div>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-300">
              A tag&apos;s serial number, records, decoded content and raw bytes appear here.
              {!support.ok && ' Without an Android phone, load the example or decode a dump on the Offline NDEF tab.'}
            </p>
          </div>
        )}
      </div>
      <div className="min-w-0 @md:col-start-1 @md:row-start-2">
        <HistoryList history={sample ? [] : history} shownId={shown?.id} onSelect={setSelectedId} onExport={exportHistory} onClear={() => { setHistory([]); setSelectedId(null); }} />
      </div>
    </div>
  );

  // ----- Write tab -----
  const secrets = secretHexes(preview.records);
  const secretInMessage = preview.records.some(hasSecret);
  const shownHex = (hex) => {
    if (showBytes || !secretInMessage) return hex;
    // A password that cannot be located (undecodable credential): hide everything.
    return secrets.length ? maskHex(hex, secrets) : '\u2022'.repeat(hex.length);
  };
  const revealButton = secretInMessage && (
    <button type="button" onClick={() => setShowBytes((v) => !v)} className={BTN}>
      {showBytes ? <EyeOff size={12} /> : <Eye size={12} />} {showBytes ? 'Hide password' : 'Show password'}
    </button>
  );
  const canWrite = support.ok && !sample && !preview.error && preview.size > 0;

  const writeTab = (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 @md:grid-cols-[minmax(0,1fr)_340px]">
      <section aria-label="Records to write" className={PANE}>
        <header className={PANE_HEAD}>
          <h3 className={HEAD}>Records to write ({entries.length})</h3>
          <span className="text-xs text-slate-400">Written top to bottom</span>
        </header>
        {entries.length === 0 && <div className="px-3 py-4 text-xs text-slate-300">No records. Add one below.</div>}
        <ul>
          {entries.map((e, i) => (
            <ComposerRow
              key={e.id}
              entry={e}
              index={i}
              count={entries.length}
              size={preview.rows[i]?.size}
              error={preview.rows[i]?.error}
              onChange={(next) => editEntries(entries.map((x, j) => (j === i ? next : x)))}
              onRemove={() => editEntries(entries.filter((_, j) => j !== i))}
              onMove={(d) => {
                const copy = [...entries];
                [copy[i], copy[i + d]] = [copy[i + d], copy[i]];
                editEntries(copy);
              }}
            />
          ))}
        </ul>
        <AddRecordBar onAdd={(kind) => editEntries([...entries, newEntry(kind)])} />
      </section>

      <div className="min-w-0 space-y-3">
        <section aria-label="Write to tag" className={`${PANE} space-y-3 p-3`}>
          <CapacityMeter cap={cap} onTag={setTagType} />
          {preview.error && <div className="text-xs text-amber-300">{preview.error}</div>}
          <label className="flex items-start gap-2 text-xs text-slate-200">
            <input type="checkbox" className="mt-0.5" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
            <span>Overwrite existing NDEF data<span className="block text-slate-400">Off: refuse tags that already hold data.</span></span>
          </label>
          {op ? (
            <button type="button" onClick={() => opAbortRef.current?.abort()} className={`${BTN_DANGER} min-h-[44px] w-full`}><Square size={14} /> Abort {op === 'lock' ? 'lock' : 'write'}</button>
          ) : support.ok && !sample ? (
            <PrimaryButton big icon={Nfc} onClick={writeTag} disabled={!canWrite}>Write to tag</PrimaryButton>
          ) : (
            <>
              <PrimaryButton big icon={Wrench} onClick={() => { setBuilt(true); goTab('offline'); }} disabled={!!preview.error || !preview.size}>Get the bytes</PrimaryButton>
              <button type="button" className={`${BTN} w-full`} disabled title={offReason}><Nfc size={12} /> Write to tag</button>
              <div className="text-xs text-slate-300">{offReason}</div>
            </>
          )}
          {op && <div className="text-xs text-amber-300">Keep the tag held against the phone...</div>}
          {writeStatus && <div role="status" className="text-xs font-bold text-emerald-300">{writeStatus}</div>}
          {writeError && <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{writeError}</div>}
        </section>

        {preview.size > 0 && (
          <section aria-label="Message bytes" className={PANE}>
            <header className={PANE_HEAD}>
              <h3 className={HEAD}>NDEF bytes</h3>
              {revealButton}
            </header>
            <div className="p-2"><HexDump hex={shownHex(preview.hex)} maxHeight={132} label="NDEF message bytes" /></div>
          </section>
        )}

        <section aria-label="Make read-only" className="min-w-0 space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/5 p-3">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-200"><TriangleAlert size={14} /> Make tag read-only (permanent)</div>
          <div className="text-xs text-rose-200">Locking cannot be undone. The tag can never be changed or erased again.</div>
          {!lock.open ? (
            <>
              <button type="button" onClick={() => setLock({ ...NO_LOCK, open: true })} disabled={!support.canLock || !!sample || !!op} title={offReason || (support.canLock ? '' : 'This browser cannot lock tags.')} className={BTN_DANGER}>
                <Lock size={12} /> Make read-only...
              </button>
              {support.ok && !support.canLock && <div className="text-xs text-slate-300">This browser cannot lock tags (needs Chrome for Android 100 or newer).</div>}
            </>
          ) : (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs text-rose-100">
                <input type="checkbox" checked={lock.ack} onChange={(e) => setLock((s) => ({ ...s, ack: e.target.checked }))} />
                I understand the lock cannot be undone.
              </label>
              <label className="block text-xs text-rose-100">
                Type LOCK to continue
                <input value={lock.typed} onChange={(e) => setLock((s) => ({ ...s, typed: e.target.value }))} className={`${FIELD} mt-0.5`} spellCheck={false} autoComplete="off" aria-label="Type LOCK to confirm" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={lockTag} disabled={!lock.ack || lock.typed !== 'LOCK' || !!op} className={BTN_DANGER}><Lock size={12} /> Lock tag permanently</button>
                <button type="button" onClick={() => setLock(NO_LOCK)} className={BTN}>Cancel</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );

  // ----- Offline tab -----
  const inputHidden = !showInput && !!parsed?.records?.some(hasSecret);
  const blockedBytes = secretInMessage && !showBytes;
  const downloadMessage = () => {
    if (secretInMessage && !confirmAction('Save a file that contains the Wi-Fi password in readable form?', 'web-nfc')) return;
    downloadBlob('ndef-message.bin', new Blob([Uint8Array.from(preview.hex.match(/../g), (b) => parseInt(b, 16))], { type: 'application/octet-stream' }));
  };

  const offlineTab = (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 @md:grid-cols-2">
      <section aria-label="Decode NDEF" className={PANE}>
        <header className={PANE_HEAD}>
          <h3 className={HEAD}>Decode bytes</h3>
          <label className={`${BTN} cursor-pointer`}>
            <FolderOpen size={12} /> Open file
            <input type="file" accept=".bin,.nfc,.hex,.txt,application/octet-stream,text/plain" className="sr-only" onChange={openFile} aria-label="Open a tag dump file" />
          </label>
        </header>
        <div className="space-y-2 p-3">
          {inputHidden ? (
            <div className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-slate-200">
              Input hidden: it contains a Wi-Fi password.{' '}
              <button type="button" onClick={() => setShowInput(true)} className="font-bold text-amber-300 hover:text-amber-200">Show bytes</button>
            </div>
          ) : (
            <textarea
              rows={4}
              value={parseInput}
              onChange={(e) => { setInput(e.target.value); setShowInput(true); }}
              aria-label="Raw NDEF or Type 2 TLV hex"
              placeholder="d1 01 08 54 02 65 6e 48 65 6c 6c 6f"
              className={FIELD}
              spellCheck={false}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <PrimaryButton icon={ScanLine} onClick={() => decode()}>Decode</PrimaryButton>
            <button type="button" onClick={() => setInput('')} className={BTN}>Clear</button>
          </div>
          <div className="text-xs text-slate-400">A raw NDEF message, a Type 2 03 TLV, a full NTAG dump, or a Flipper .nfc file.</div>
          {parsed?.error && <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{parsed.error}</div>}
        </div>
        {parsed && !parsed.error && (
          <div className="border-t border-slate-800">
            <div className="space-y-0.5 bg-slate-950/60 px-3 py-2 text-xs text-slate-200">
              <div>Input: {SOURCE_NAMES[parsed.source]}</div>
              <div className="font-mono text-slate-300">
                NDEF {parsed.size} bytes, {parsed.records.length} record(s)
                {parsed.dataArea > 0 && `, tag data area ${parsed.dataArea} bytes`}
                {parsed.trailing > 0 && `, ${parsed.trailing} trailing byte(s) ignored`}
              </div>
              {parsed.warnings.map((w) => <div key={w} className="text-amber-300">{w}</div>)}
            </div>
            <RecordList records={parsed.records} idKey={parseInput} />
          </div>
        )}
      </section>

      <section aria-label="Encode NDEF" className={PANE}>
        <header className={PANE_HEAD}>
          <h3 className={HEAD}>Encode from composer</h3>
          <button type="button" onClick={() => goTab('write')} className={BTN}><PencilLine size={12} /> Edit records ({entries.length})</button>
        </header>
        <div className="space-y-2 p-3">
          <button type="button" onClick={() => setBuilt(true)} disabled={!entries.length} className={BTN}><Wrench size={12} /> Build bytes</button>
          {!built && <div className="text-xs text-slate-400">Builds the NDEF message and its Type 2 TLV from the records on the Write tag tab.</div>}
          {built && preview.error && <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{preview.error}</div>}
          {built && preview.size > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 text-xs text-slate-200">NDEF message: {preview.size} bytes. Records: {preview.records.map((r) => r.recordType).join(', ')}</div>
                {revealButton}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={HEAD}>NDEF message</span>
                <span className="flex flex-wrap gap-1.5">
                  <CopyButton text={preview.hex} label="Copy hex" disabled={blockedBytes} title={blockedBytes ? 'Show the password first' : undefined} />
                  <button type="button" onClick={downloadMessage} disabled={blockedBytes} title={blockedBytes ? 'Show the password first' : undefined} className={BTN}><Download size={12} /> .bin</button>
                </span>
              </div>
              <HexDump hex={shownHex(preview.hex)} label="Built NDEF message" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={HEAD}>Type 2 TLV ({preview.tlvHex.length / 2} bytes, from page 4)</span>
                <span className="flex flex-wrap gap-1.5">
                  <CopyButton text={preview.tlvHex} label="Copy hex" disabled={blockedBytes} title={blockedBytes ? 'Show the password first' : undefined} />
                  <button type="button" onClick={() => decode(preview.tlvHex)} className={BTN}>Load into decoder</button>
                </span>
              </div>
              <HexDump hex={shownHex(preview.tlvHex)} label="Built Type 2 TLV" />
            </>
          )}
        </div>
      </section>
    </div>
  );

  return (
    <ProductShell
      title="Web NFC Reader / Writer"
      subtitle="NDEF tag utility: read, write, lock and decode"
      icon={Nfc}
      accent="emerald"
      surface="paper"
      brand="NFC-TAG"
      status={nfcLamp({ sample, supported: support.ok, op, starting, scanning, error: scanError || writeError })}
      actions={sample
        ? <button type="button" onClick={exitExample} className={BTN}>Exit example</button>
        : <button type="button" onClick={loadExample} disabled={!!op} className={BTN}><FlaskConical size={12} /> Load example</button>}
      toolbar={(
        <div role="tablist" aria-label="Tool sections" className="grid grid-cols-3 gap-1 @sm:flex">
          {TABS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => goTab(id)}
              className={`inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-md border px-3 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`}
            >
              <Icon className="hidden h-3.5 w-3.5 shrink-0 @sm:block" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
      footer={<span>NDEF only. Tag data stays in this browser. Wi-Fi passwords are masked and never logged.</span>}
    >
      {sample && (
        <DemoBanner className="shrink-0">Made-up example tag. Nothing here was read from hardware, and writing and locking are off.</DemoBanner>
      )}
      {!sample && support.reason && tab !== 'offline' && (
        <div role="note" className="flex shrink-0 items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span><b className="block text-amber-300">Phone NFC needs Chrome for Android</b>{support.reason}</span>
        </div>
      )}
      {tab === 'read' && readTab}
      {tab === 'write' && writeTab}
      {tab === 'offline' && offlineTab}
    </ProductShell>
  );
}
