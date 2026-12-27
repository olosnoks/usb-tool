import React, { useMemo, useState } from 'react';
import { Layers, Database, Plus, Download, FolderOpen, FileText, AlertTriangle, FlaskConical, Save, Search, Wand2, Eye, EyeOff, X } from 'lucide-react';
import { ProductShell, Panel, SplitPane, EmptyState, DataTable, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog.js';
import { parseNvsPartition, editNvsValue } from '../../utils/espNvs.js';
import {
  parseCsv, toCsv, buildTableBinary, patchDumpTable, patchRegion, subtypesFor,
  TYPE_APP, TYPE_DATA, MAX_ENTRIES
} from '../../utils/espNvs/partitionTable.js';
import {
  FLASH_SIZES, autoFlashSize, toEditRow, checkTable, openImage, overlapRanges, freeRanges, rowForGap,
  nvsJsonDoc, nvsCsvText, pageOfOffset
} from '../../utils/espNvs/editor.js';
import { buildSampleDump, SAMPLE_NAME } from '../../data/samples/esp-partition-editorSample.js';
import {
  FIELD, fmtHex, fmtBytes, FlashMap, PartitionGrid, NamespaceTree, PageMaps, EntryInspector, RevealButton, shownValue
} from './EspPartitionEditorViews';

/**
 * ESP32 partition table and NVS editor. Fully offline: it works on a flash dump (read_flash /
 * Silicon Memory Dump), a standalone partitions.bin or an nvs.bin. Nothing is sent anywhere.
 * Credential values are masked until revealed and never reach the Session Log or JSON/CSV exports.
 */

const TABS = [['partitions', 'Partition table', Layers], ['nvs', 'NVS storage', Database]];
const DEFAULT_CSV = `# ESP-IDF default layout (template text, edit freely)
# Name,   Type, SubType, Offset,  Size, Flags
nvs,      data, nvs,     ,        0x6000,
phy_init, data, phy,     ,        0x1000,
factory,  app,  factory, ,        1M,
`;

function download(data, name, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The example dump opened exactly like a user file, flagged as sample. */
function openSample() {
  const opened = openImage(buildSampleDump(), SAMPLE_NAME);
  return { ...opened, file: { ...opened.file, sample: true } };
}

const stem = (name) => name.replace(/\.(bin|img)$/i, '');

/** initialSample / initialTab / initialCsv exist for tests. */
export default function EspPartitionEditorWorkbench({ onLogMessage, initialSample = false, initialTab = 'partitions', initialCsv = '' }) {
  const log = (text, level = 'info') => { try { onLogMessage?.(text, level); } catch { /* optional */ } };
  const [seed] = useState(() => (initialSample ? openSample() : null));
  const [tab, setTab] = useState(initialTab);
  const [file, setFile] = useState(seed?.file ?? null); // { name, size, kind, bytes, modified, sample }
  const [notice, setNotice] = useState(null); // { level, text }
  const [rows, setRows] = useState(() => seed?.rows ?? (initialCsv ? parseCsv(initialCsv).rows.map(toEditRow) : []));
  const [rowsFromImage, setRowsFromImage] = useState(!!seed);
  const [dumpTable, setDumpTable] = useState(seed?.dumpTable ?? null); // partitions as stored in the loaded dump
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(DEFAULT_CSV);
  const [flashSel, setFlashSel] = useState('auto');

  const flashSize = flashSel === 'auto' ? autoFlashSize(file) : Number(flashSel);
  const { numeric, resolved, errs, issues, errorCount } = useMemo(() => checkTable(rows, flashSize), [rows, flashSize]);
  const warnCount = issues.length - errorCount;
  const overlaps = useMemo(() => overlapRanges(resolved), [resolved]);
  const mapEnd = Math.max(flashSize || 0, ...resolved.map((r) => r.offset + (r.size || 0)), 0);
  const freeEnd = flashSize || mapEnd; // nothing past the end of the chip counts as free
  const gaps = useMemo(() => freeRanges(resolved, freeEnd), [resolved, freeEnd]);
  const freeBytes = gaps.reduce((s, g) => s + g.end - g.start, 0);

  const binary = useMemo(() => {
    if (errorCount > 0 || resolved.length === 0) return null;
    try { return buildTableBinary(resolved, { flashSize }); } catch { return null; }
  }, [errorCount, resolved, flashSize]);

  // ---------------------------------------------------------------- NVS
  const [nvsPick, setNvsPick] = useState(null);
  const [search, setSearch] = useState('');
  const [onlySensitive, setOnlySensitive] = useState(false);
  const [revealAll, setRevealAll] = useState(false);
  const [revealed, setRevealed] = useState(() => new Set());
  const [namespace, setNamespace] = useState(null);
  const [closed, setClosed] = useState(() => new Set());
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null); // { id, text, error }

  const nvsOptions = useMemo(() => (dumpTable ? dumpTable.filter((p) => p.type === TYPE_DATA && p.subtype === 0x02) : []), [dumpTable]);
  const dumpBacked = file?.kind === 'dump';
  const pickedPart = dumpBacked ? nvsOptions.find((p) => p.name === nvsPick) || nvsOptions[0] || null : null;
  const regionOffset = file?.kind === 'nvs' ? 0 : pickedPart?.offset;
  const regionSize = file?.kind === 'nvs' ? file.size : pickedPart?.size;
  const nvsView = useMemo(
    () => (file && regionOffset !== undefined ? file.bytes.subarray(regionOffset, regionOffset + regionSize) : null),
    [file, regionOffset, regionSize]
  );
  const nvs = useMemo(() => {
    if (!nvsView) return { error: null, data: null };
    try {
      const data = parseNvsPartition(nvsView);
      if (nvsView.length < regionSize) data.warnings.unshift(`The dump ends inside this partition: ${nvsView.length} of ${regionSize} bytes are present.`);
      return { error: null, data };
    } catch (e) { return { error: e.message, data: null }; }
  }, [nvsView, regionSize]);

  const isRevealed = (v) => revealAll || revealed.has(v.location.absOffset);
  const visibleValues = (nvs.data?.values || []).filter((v) => {
    if (namespace !== null && v.namespace !== namespace) return false;
    if (onlySensitive && !v.sensitive) return false;
    const q = search.trim().toLowerCase();
    // A hidden credential is not searchable by its value, or the filter would give it away.
    const value = v.sensitive && !isRevealed(v) ? '' : v.value;
    return !q || `${v.namespace} ${v.key} ${value}`.toLowerCase().includes(q);
  });
  const current = nvs.data?.values.find((v) => v.location.absOffset === selected) || visibleValues[0] || null;

  /** Selection, reveals and a half-typed edit belong to one image and partition only. */
  const resetNvsView = () => {
    setEditing(null); setSelected(null); setNamespace(null); setRevealed(new Set()); setRevealAll(false); setSearch('');
  };

  // ---------------------------------------------------------------- loading
  const commit = (opened) => {
    const { file: next, rows: nextRows, dumpTable: nextTable, warnings } = opened;
    setFile(next);
    setDumpTable(nextTable);
    setNvsPick(null);
    setFlashSel('auto');
    setCsvOpen(false);
    resetNvsView();
    if (nextRows) {
      setRows(nextRows);
      setRowsFromImage(true);
      setTab('partitions');
    } else {
      if (rowsFromImage) setRows([]); // the old image's table does not describe this NVS file
      setRowsFromImage(false);
      setTab('nvs');
    }
    setNotice(warnings.length ? { level: 'warn', text: warnings.join(' ') } : null);
  };

  const loadImage = async (f) => {
    try {
      const opened = openImage(new Uint8Array(await f.arrayBuffer()), f.name);
      commit(opened);
      log(opened.rows ? `ESP partition table loaded from ${f.name} (${opened.rows.length} partitions)` : `ESP NVS image loaded: ${f.name}`);
    } catch (e) {
      setNotice({ level: 'error', text: `Could not open ${f.name}: ${e.message}` });
    }
  };

  const loadExample = () => { commit(openSample()); setTab(tab); };

  const close = () => {
    setFile(null); setDumpTable(null); setRows([]); setRowsFromImage(false); setNotice(null); setFlashSel('auto'); setCsvOpen(false); resetNvsView();
  };

  const importCsvText = (text) => {
    const { rows: parsed, errors } = parseCsv(text);
    if (errors.length || parsed.length === 0) {
      setNotice({
        level: 'error',
        text: errors.length
          ? `CSV has ${errors.length} error(s): ${errors.slice(0, 3).map((e) => `line ${e.line}: ${e.message}`).join('; ')}`
          : 'The CSV has no partition lines.'
      });
      return;
    }
    setRows(parsed.map(toEditRow));
    setRowsFromImage(false);
    setCsvOpen(false);
    setNotice({ level: 'ok', text: `Imported ${parsed.length} partition(s) from CSV. Blank offsets are placed as gen_esp32part.py does.` });
  };

  const onFileInput = (handler) => (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) handler(f);
  };
  const onCsvFile = onFileInput(async (f) => {
    try { setTab('partitions'); importCsvText(await f.text()); } catch (err) { setNotice({ level: 'error', text: `Could not read CSV: ${err.message}` }); }
  });

  // ---------------------------------------------------------------- table editing
  const updateRow = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((rs) => rs.filter((r) => r.id !== id));
  const addRow = () => { setRows((rs) => [...rs, toEditRow({ name: `part${rs.length + 1}`, type: TYPE_DATA, subtype: 0x06, offset: null, size: 0x1000 })]); };
  const fillGap = (gap) => setRows((rs) => [...rs, rowForGap(gap, rs)]);
  const setType = (id, type) => setRows((rs) => rs.map((r) => {
    if (r.id !== id) return r;
    const keep = Object.values(subtypesFor(type)).includes(r.subtype);
    return { ...r, type, subtype: keep ? r.subtype : type === TYPE_APP ? 0x00 : 0x06 };
  }));
  const autoPlace = () => {
    if (rows.some((r) => r.offText.trim() !== '') && !confirmAction(
      'Clear every offset and place the partitions one after another, in list order?\nData already in flash does not move with them.', 'esp-partition-editor')) return;
    setRows((rs) => rs.map((r) => ({ ...r, offText: '' })));
  };

  const exportCsv = () => download(toCsv(resolved), 'partitions.csv', 'text/csv');
  const exportBin = () => { if (binary) download(binary, 'partitions.bin'); };
  const patchFullDump = () => {
    if (!binary || !dumpBacked) return;
    download(patchDumpTable(file.bytes, binary), `${stem(file.name)}-partitions-patched.bin`);
    log('Patched partition table written into a copy of the dump');
  };

  // ---------------------------------------------------------------- NVS editing
  const startEdit = () => setEditing({ id: current.location.absOffset, text: current.sensitive && !isRevealed(current) ? '' : current.value, error: '' });
  const saveEdit = () => {
    const v = nvs.data?.values.find((x) => x.location.absOffset === editing?.id);
    if (!v) return;
    try {
      const newNvs = editNvsValue(nvsView, v, editing.text);
      const bytes = dumpBacked ? patchRegion(file.bytes, regionOffset, newNvs) : newNvs;
      setFile({ ...file, bytes, modified: true });
      setEditing(null);
      setNotice({ level: 'ok', text: `Updated ${v.namespace}/${v.key} and recomputed its CRC. The opened file is unchanged: save the edited image.` });
      log(`NVS value ${v.namespace}/${v.key} edited in ${file.name}`);
    } catch (e) {
      setEditing({ ...editing, error: e.message });
    }
  };
  const select = (id) => { setSelected(id); setEditing(null); };
  const toggle = (set, key) => { const next = new Set(set); if (!next.delete(key)) next.add(key); return next; };

  const saveNvsImage = () => {
    if (!nvsView) return;
    download(nvsView.slice(), `${stem(file.name) || 'nvs'}${dumpBacked ? '-nvs.bin' : '-edited.bin'}`);
  };
  const saveDumpWithNvs = () => { if (dumpBacked) download(file.bytes, `${stem(file.name)}-nvs-edited.bin`); };
  const exportJson = () => download(JSON.stringify(nvsJsonDoc(nvs.data, { source: file.name, partition: pickedPart }), null, 2), 'nvs-export.json', 'application/json');
  const exportNvsCsv = () => download(nvsCsvText(nvs.data), 'nvs-export.csv', 'text/csv');

  // ---------------------------------------------------------------- chrome
  const loaded = !!file || rows.length > 0;
  const status = file?.sample ? { state: 'idle', label: 'SAMPLE' }
    : !loaded ? { state: 'idle', label: 'No image' }
      : errorCount ? { state: 'error', label: `${errorCount} table error${errorCount === 1 ? '' : 's'}` }
        : file?.modified ? { state: 'busy', label: 'Unsaved edit' }
          : { state: 'ready', label: rows.length ? 'Table valid' : 'NVS loaded' };

  const picker = (label, variant, icon, accept, onChange) => (
    <label className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wide focus-within:ring-2 focus-within:ring-amber-300 ${variant === 'primary' ? 'border-transparent bg-amber-400 text-slate-950 hover:bg-amber-300' : 'border-transparent text-slate-300 hover:border-slate-700 hover:bg-slate-800'}`}>
      {React.createElement(icon, { className: 'h-3.5 w-3.5 shrink-0', 'aria-hidden': true })}
      {label}
      <input type="file" accept={accept} className="sr-only" onChange={onChange} />
    </label>
  );

  const actions = (
    <>
      {picker('Open .bin', loaded ? 'ghost' : 'primary', FolderOpen, '.bin,.img,application/octet-stream', onFileInput(loadImage))}
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
      {loaded && <ToolbarButton icon={X} label="Close" onClick={close} />}
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div role="tablist" className="flex gap-1">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-amber-500/40 bg-amber-500/15 text-amber-300' : 'border-transparent text-slate-300 hover:bg-slate-800'}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      {tab === 'partitions' && (
        <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">
          Flash size
          <select aria-label="Flash size" className={FIELD} value={flashSel} onChange={(e) => setFlashSel(e.target.value)}>
            <option value="auto">{autoFlashSize(file) ? `from dump (${fmtBytes(autoFlashSize(file))})` : 'not set'}</option>
            {FLASH_SIZES.map((s) => <option key={s} value={s}>{fmtBytes(s)}</option>)}
          </select>
        </label>
      )}
      {tab === 'nvs' && dumpBacked && nvsOptions.length > 0 && (
        <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">
          Partition
          <select aria-label="NVS partition" className={FIELD} value={pickedPart?.name || ''} onChange={(e) => { setNvsPick(e.target.value); resetNvsView(); }}>
            {nvsOptions.map((p) => <option key={p.name} value={p.name}>{p.name} @ {fmtHex(p.offset)} ({fmtBytes(p.size)})</option>)}
          </select>
        </label>
      )}
    </div>
  );

  const footer = (
    <>
      <span>{file ? <><b className="text-slate-100">{file.name}</b> · {fmtBytes(file.size)} · {file.kind === 'dump' ? 'full dump' : file.kind === 'table' ? 'partition table' : 'NVS image'}{file.modified ? ' · edited in memory' : ''}</> : 'No file open'}</span>
      <span className="ml-auto">Offline: files never leave this browser.</span>
    </>
  );

  const openActions = (
    <>
      {picker('Open a .bin file', 'ghost', FolderOpen, '.bin,.img', onFileInput(loadImage))}
      <ToolbarButton icon={FlaskConical} label="Load example dump" onClick={loadExample} />
    </>
  );

  return (
    <ProductShell title="ESP32 Partitions & NVS" subtitle="Partition table editor and NVS browser for flash dumps and .bin files" icon={Layers} accent="amber" surface="grid" brand="PART-EDIT" status={status} actions={actions} toolbar={toolbar} footer={footer}>
      {file?.sample && <DemoBanner className="shrink-0">Example 4 MiB image built in your browser with made-up settings. No chip was read.</DemoBanner>}
      {notice && (
        <div role={notice.level === 'error' ? 'alert' : 'status'} className={`flex shrink-0 items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${notice.level === 'error' ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : notice.level === 'warn' ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'}`}>
          <span className="flex-1">{notice.text}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {tab === 'partitions' && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <ToolbarButton icon={Plus} label="Add partition" onClick={addRow} disabled={rows.length >= MAX_ENTRIES} />
            <ToolbarButton icon={Wand2} label="Auto-place" title="Clear the offsets and place partitions in list order" onClick={autoPlace} disabled={rows.length === 0} />
            <ToolbarSeparator />
            {picker('Import CSV', 'ghost', FileText, '.csv,text/csv,text/plain', onCsvFile)}
            <ToolbarButton icon={FileText} label="CSV text" active={csvOpen} onClick={() => { if (!csvOpen && rows.length) setCsvText(toCsv(resolved)); setCsvOpen(!csvOpen); }} />
            <ToolbarButton icon={Download} label="Export CSV" onClick={exportCsv} disabled={rows.length === 0 || Object.keys(errs).length > 0} />
            <ToolbarSeparator />
            {dumpBacked && <ToolbarButton icon={Save} label="Patch table into dump" onClick={patchFullDump} disabled={!binary} />}
            <ToolbarButton icon={Download} label="Save partitions.bin" variant={binary ? 'primary' : 'ghost'} onClick={exportBin} disabled={!binary} />
          </div>

          {csvOpen && (
            <Panel title="CSV text (gen_esp32part.py syntax)" className="shrink-0" actions={(
              <>
                <ToolbarButton label="Insert ESP-IDF default" onClick={() => setCsvText(DEFAULT_CSV)} />
                <ToolbarButton label="Use this CSV" variant="primary" onClick={() => importCsvText(csvText)} />
              </>
            )}>
              <textarea value={csvText} onChange={(e) => setCsvText(e.target.value)} rows={9} spellCheck={false} aria-label="CSV text" className={`${FIELD} w-full resize-y`} />
            </Panel>
          )}

          {rows.length === 0 ? (
            <EmptyState icon={Layers} title="No partition table loaded" body="Open a full flash dump (the table is read from 0x8000) or a partitions.bin, import a gen_esp32part.py CSV, or load the example. Nothing is shown until a file or CSV is provided." action={openActions} />
          ) : (
            <>
              <FlashMap
                resolved={resolved}
                flashSize={flashSize}
                overlaps={overlaps}
                gaps={gaps}
                onFill={fillGap}
                stats={(
                  <span className="flex flex-wrap gap-x-3 text-xs text-slate-300">
                    <span><b className="text-slate-100">{rows.length}</b> of {MAX_ENTRIES} entries</span>
                    <span><b className="text-slate-100">{fmtBytes(freeBytes)}</b> free{flashSize ? '' : ' in span'}</span>
                    <span><b className={errorCount ? 'text-rose-300' : 'text-emerald-300'}>{errorCount}</b> errors</span>
                    <span><b className={warnCount ? 'text-amber-300' : 'text-emerald-300'}>{warnCount}</b> warnings</span>
                  </span>
                )}
              />
              <div className="shrink-0 overflow-x-auto rounded-xl border border-slate-800 bg-cyber-card">
                <PartitionGrid rows={rows} numeric={numeric} resolved={resolved} issues={issues} onUpdate={updateRow} onType={setType} onRemove={removeRow} />
              </div>
              {issues.length > 0 && (
                <Panel title="Problems" icon={AlertTriangle} accent={errorCount ? 'rose' : 'amber'} className="shrink-0">
                  <ul className="space-y-0.5">
                    {issues.map((x, k) => (
                      <li key={k} className={x.severity === 'error' ? 'text-rose-300' : 'text-amber-300'}>
                        <b className="uppercase">{x.severity}</b>{x.row === null ? '' : ` row ${x.row + 1}`}: {x.message}
                      </li>
                    ))}
                  </ul>
                  {errorCount > 0 && <p className="mt-1 text-slate-300">partitions.bin and the dump patch are blocked until the errors are fixed.</p>}
                </Panel>
              )}
              {errorCount === 0 && binary && <p className="shrink-0 text-xs text-emerald-300">Table is valid: {binary.length} bytes, MD5 entry included.</p>}
            </>
          )}
        </>
      )}

      {tab === 'nvs' && (
        <>
          {nvs.error && <div role="alert" className="shrink-0 text-xs font-bold text-rose-300">{nvs.error}</div>}
          {!nvs.data && !nvs.error && (
            <EmptyState
              icon={Database}
              title={dumpBacked ? 'No NVS partition in this table' : file ? 'This file holds no NVS data' : 'No NVS image loaded'}
              body={dumpBacked ? 'The dump\'s partition table has no data/nvs partition.' : file ? `${file.name} is a partition table. Open a full dump or an nvs.bin.` : 'Open a full dump (its NVS partition is found from the table) or a standalone nvs.bin, or load the example.'}
              action={openActions}
            />
          )}
          {nvs.data && (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <div className="relative min-w-0 flex-1 basis-44">
                  <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <input aria-label="Search NVS" placeholder="search namespace, key, value" className={`${FIELD} w-full pl-7`} value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <ToolbarButton label="Credentials only" active={onlySensitive} onClick={() => setOnlySensitive(!onlySensitive)} />
                <ToolbarButton icon={revealAll ? EyeOff : Eye} label={revealAll ? 'Hide secrets' : 'Reveal secrets'} active={revealAll} onClick={() => { setRevealAll(!revealAll); setRevealed(new Set()); }} />
                <ToolbarSeparator />
                <ToolbarButton icon={Download} label="JSON" title="Export as JSON (credentials redacted)" onClick={exportJson} />
                <ToolbarButton icon={Download} label="CSV" title="Export as CSV (credentials redacted)" onClick={exportNvsCsv} />
                {dumpBacked && <ToolbarButton icon={Save} label="Dump with NVS edits" onClick={saveDumpWithNvs} disabled={!file.modified} />}
                <ToolbarButton icon={Download} label={dumpBacked ? 'Save NVS partition' : 'Save nvs.bin'} title="The binary image holds every value, credentials included" variant="primary" onClick={saveNvsImage} />
              </div>
              {nvs.data.warnings.map((w, i) => (
                <div key={i} className="flex shrink-0 items-start gap-1.5 text-xs text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</div>
              ))}
              <SplitPane
                initial={0.3}
                min={200}
                left={(
                  <>
                    <Panel title="Namespaces" icon={Database} className="shrink-0">
                      <NamespaceTree nvs={nvs.data} closed={closed} onToggle={(g) => setClosed(toggle(closed, g))} namespace={namespace} onNamespace={(g) => { setNamespace(g); select(null); }} selected={current?.location.absOffset} onSelect={select} />
                    </Panel>
                    <Panel title={`Pages (${nvs.data.counts.pages}, ${nvs.data.counts.livePages} live)`} className="shrink-0">
                      <PageMaps nvs={nvs.data} highlight={current && { page: pageOfOffset(current.location.absOffset), first: current.entryIndex, span: current.location.span }} />
                      <p className="mt-2 text-xs text-slate-300">Entry CRC failures: <b className={nvs.data.counts.crcBad ? 'text-rose-300' : 'text-emerald-300'}>{nvs.data.counts.crcBad}</b></p>
                    </Panel>
                  </>
                )}
                right={(
                  <>
                    <div className="shrink-0 rounded-xl border border-slate-800 bg-cyber-card">
                      <DataTable
                        dense
                        maxHeight={200}
                        rowKey={(v) => v.location.absOffset}
                        rows={visibleValues}
                        selectedKey={current?.location.absOffset}
                        onRowClick={(v) => select(v.location.absOffset)}
                        empty={nvs.data.values.length ? 'No values match the filter.' : 'No live values in this partition.'}
                        columns={[
                          { key: 'namespace', label: 'Namespace', render: (v) => <span className="text-slate-300">{v.namespace || `#${v.nsIndex}`}</span> },
                          { key: 'key', label: 'Key', render: (v) => <b className={v.sensitive ? 'text-amber-300' : 'text-slate-100'}>{v.key}</b> },
                          { key: 'type', label: 'Type' },
                          {
                            key: 'value',
                            label: 'Value',
                            render: (v) => (
                              <span className="flex items-start gap-1">
                                <span className={`min-w-0 break-all ${v.valid ? 'text-slate-100' : 'text-rose-300'}`}>{shownValue(v, isRevealed(v))}</span>
                                {v.sensitive && !revealAll && (
                                  <span onClick={(e) => e.stopPropagation()}>
                                    <RevealButton on={isRevealed(v)} label={`${isRevealed(v) ? 'Hide' : 'Reveal'} ${v.key}`} onClick={() => setRevealed(toggle(revealed, v.location.absOffset))} />
                                  </span>
                                )}
                              </span>
                            )
                          },
                          { key: 'size', label: 'Bytes', align: 'right' }
                        ]}
                      />
                    </div>
                    {current && (
                      <EntryInspector
                        value={current}
                        view={nvsView}
                        revealed={isRevealed(current)}
                        onReveal={() => { if (revealAll) setRevealAll(false); else setRevealed(toggle(revealed, current.location.absOffset)); }}
                        editing={editing?.id === current.location.absOffset ? editing : null}
                        onEdit={startEdit}
                        onChange={(text) => setEditing({ ...editing, text, error: '' })}
                        onSave={saveEdit}
                        onCancel={() => setEditing(null)}
                      />
                    )}
                  </>
                )}
              />
            </>
          )}
        </>
      )}
    </ProductShell>
  );
}
