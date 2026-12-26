import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  FilePlus, FolderOpen, Save, Undo2, SaveAll, FileInput, FileOutput, Combine, Wrench, ScrollText, Database,
  Table as TableIcon, Boxes, SlidersHorizontal, Terminal, ShieldCheck, Link2, Gauge, Minimize2, XCircle, FileSpreadsheet,
  FileCode, FileJson, HardDriveDownload, Lock, Paperclip, History, FolderCog, Trash, Unplug, Globe, FlaskConical,
  ArchiveRestore, FileClock,
} from 'lucide-react';
import { useDbSession, SQLITE_ACCEPT, hasFsAccess, downloadBytes } from './useDbSession.js';
import { btn, btnPrimary, input, label, Menu, Modal, ResultGrid, pickFile, downloadText } from './common.jsx';
import SchemaTree from './SchemaTree.jsx';
import StructureTab from './StructureTab.jsx';
import BrowseTab from './BrowseTab.jsx';
import PragmasTab from './PragmasTab.jsx';
import ExecuteTab, { STORE_KEY as SQL_TABS_KEY } from './ExecuteTab.jsx';
import RecoverTab from './RecoverTab.jsx';
import CombinePanel from './CombinePanel.jsx';
import Endpoint from './Endpoint.jsx';
import { ImportCsvDialog, ExportDialog } from './ImportExport.jsx';
import { ProductShell, SplitPane, EmptyState } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import { executeScript, queryAll, scalar, parseSqbpro, buildSqbpro } from '../../../utils/sqliteStudio.js';
import { destructiveStatements, pendingStatements, LARGE_FILE_BYTES } from '../../../utils/dbBrowserSql.js';
import { applyWal } from '../../../utils/dbBrowserWal.js';
import { getSqlJs } from '../../../utils/sqljs.js';
import { confirmAction } from '../../../utils/sessionLog.js';
import { buildSampleDbBytes, SAMPLE_DB_NAME } from '../../../data/samples/db-browserSample.js';

const TABS = [
  { id: 'structure', label: 'Structure', icon: Boxes },
  { id: 'browse', label: 'Browse Data', icon: TableIcon },
  { id: 'sql', label: 'Execute SQL', icon: Terminal },
  { id: 'pragmas', label: 'Pragmas', icon: SlidersHorizontal },
  { id: 'recover', label: 'Recover', icon: ArchiveRestore },
];

const WAL_ACCEPT = '.db-wal,.sqlite-wal,.sqlite3-wal,.db3-wal,.wal';

/** The status lamp: what the tool is doing with which data. */
export function dbLamp({ busy, error, db, sample, dirty }) {
  if (busy) return { state: 'busy', label: 'Loading' };
  if (error) return { state: 'error', label: 'Error' };
  if (!db) return { state: 'idle', label: 'No database' };
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (dirty) return { state: 'busy', label: 'Unsaved changes' };
  return { state: 'ready', label: 'Saved' };
}

export const formatSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(0, n / 1024).toFixed(0)} KB`);

const okToLoad = (file) => file.size < LARGE_FILE_BYTES
  || confirmAction(`${file.name} is ${formatSize(file.size)}. The whole file is read into memory and the tab may run out.\nOpen it anyway?`, 'db-browser');

/** The studio: schema tree on the left, structure / data / SQL tabs, info bar. */
export default function SqliteStudio({ log }) {
  const session = useDbSession(log);
  const { db, info, dirty } = session;
  const [mode, setMode] = useState('sqlite');
  const [endpointStatus, setEndpointStatus] = useState({ state: 'idle', label: 'No query yet' });
  const [tab, setTab] = useState('structure');
  const [sel, setSel] = useState(null);
  const [browseTarget, setBrowseTarget] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind, ... }
  const [combining, setCombining] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);
  const walRef = useRef(null);
  const openMode = useRef({});        // options for the <input type=file> fallback
  const sqlTabsRef = useRef(null);    // { tabs, cur } published by ExecuteTab
  const [sqlTabsKey, setSqlTabsKey] = useState(0);

  const guard = async (fn) => { setError(''); try { await fn(); } catch (e) { setError(e.message || String(e)); log?.(`DB Browser: ${e.message}`); } };
  const confirmDiscard = () => !dirty || window.confirm(`"${info?.name}" has changes that haven't been written. Discard them?`);
  const shown = () => { setTab('structure'); setSel(null); setBrowseTarget(null); setCombining(false); setNotice(''); setShowPending(false); };

  const openBytes = (name, bytes, handle, opts) => guard(async () => { await session.open(name, bytes, handle, opts); shown(); });
  const openDb = (opts = {}) => guard(async () => {
    if (!confirmDiscard()) return;
    if (await session.openWithPicker({ ...opts, accept: okToLoad })) { shown(); return; }
    openMode.current = opts;
    fileRef.current?.click();
  });
  const onFileInput = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (f && okToLoad(f)) guard(async () => { await session.open(f.name, new Uint8Array(await f.arrayBuffer()), null, openMode.current); shown(); });
  };
  const openRecent = (entry) => guard(async () => { if (!confirmDiscard()) return; await session.openRecent(entry); shown(); });
  const loadExample = () => guard(async () => {
    if (!confirmDiscard()) return;
    const bytes = buildSampleDbBytes(await getSqlJs());
    await session.open(SAMPLE_DB_NAME, bytes, null, { sample: true });
    shown();
  });

  /** Replay a -wal file onto the database as it was opened; the result is an in-memory copy. */
  const replayWal = async (name, dbBytes, walFile, opts) => {
    const r = applyWal(dbBytes, new Uint8Array(await walFile.arrayBuffer()));
    await session.open(name, r.bytes, null, opts);
    shown();
    setNotice(`Applied ${walFile.name}: ${r.applied} committed frame(s), ${r.pages} page(s) replaced. This is an in-memory copy; your files are unchanged.`);
    session.logSql(`-- applied WAL ${walFile.name}: ${r.applied} frame(s)`);
  };
  const onWalInput = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (f && db && confirmDiscard()) guard(() => replayWal(info.name, session.savedBytes(), f, { sample: info.sample, readOnly: info.readOnly }));
  };

  const attachDb = () => guard(async () => {
    const f = await pickFile(SQLITE_ACCEPT);
    if (!f || !okToLoad(f)) return;
    const alias = (f.name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^(\d)/, '_$1') || 'attached').toLowerCase();
    setDialog({ kind: 'attach', file: f, alias });
  });

  // ---- projects (.sqbpro, compatible with DB Browser for SQLite) ----
  const loadProject = (text, fileName) => guard(async () => {
    const proj = parseSqbpro(text);
    if (proj.tabs.length) {
      localStorage.setItem(SQL_TABS_KEY, JSON.stringify(proj.tabs.map((t, i) => ({ id: i + 1, title: t.title, text: t.text }))));
      setSqlTabsKey((k) => k + 1);
    }
    const dbName = proj.dbPath.split(/[\\/]/).pop();
    setDialog({ kind: 'result', ok: true, title: `Project ${fileName}`, text: `Loaded ${proj.tabs.length} SQL tab(s).${dbName ? ` The project refers to database "${dbName}"${info?.name === dbName ? ' (already open).' : ': open it with Open.'}` : ''}` });
    if (proj.tabs.length) setTab('sql');
  });
  const openProject = () => guard(async () => {
    const f = await pickFile('.sqbpro,application/xml,text/xml');
    if (f) loadProject(await f.text(), f.name);
  });
  const saveProject = () => {
    const st = sqlTabsRef.current;
    const tabs = st?.tabs || JSON.parse(localStorage.getItem(SQL_TABS_KEY) || '[]');
    const base = (info?.name || 'project').replace(/\.[^.]*$/, '');
    downloadText(`${base}.sqbpro`, buildSqbpro({ dbPath: info?.name || '', tabs, currentTab: Math.max(0, tabs.findIndex((t) => t.id === st?.cur)) }), 'application/xml');
  };
  const newDb = () => guard(async () => {
    if (!confirmDiscard()) return;
    await session.create('untitled.sqlite');
    shown();
    setNotice('New in-memory database. Add a table with Create Table or Execute SQL, then Write Changes to save it as a file.');
  });
  const closeDb = () => { if (confirmDiscard()) { session.close(); shown(); } };

  const importSql = () => guard(async () => {
    const f = await pickFile('.sql,.txt,text/plain');
    if (!f) return;
    const text = await f.text();
    if (db) {
      const risky = destructiveStatements(text);
      if (risky.length && !confirmAction(`${f.name} holds ${risky.length} destructive statement(s), such as ${risky[0].kind}.\nRun it against the open database?`, 'db-browser')) return;
    }
    if (!db) await session.create(f.name.replace(/\.[^.]*$/, '') + '.sqlite');
    const d = session.db;
    const r = executeScript(d, text, { maxRows: 0 });
    session.logSql(`-- import ${f.name}: ${r.results.length} statement(s)${r.error ? `, error: ${r.error}` : ''}`);
    session.refresh();
    setDialog({ kind: 'result', title: `Import ${f.name}`, text: r.error ? `Stopped after ${r.results.length} statement(s): ${r.error}` : `Executed ${r.results.length} statement(s) in ${r.ms.toFixed(0)} ms.`, ok: !r.error });
  });

  const tool = (title, sql, mutating) => guard(async () => {
    const t0 = performance.now();
    const before = mutating ? scalar(db, 'SELECT page_count * page_size FROM pragma_page_count, pragma_page_size') : 0;
    const res = mutating ? (session.exec(sql), null) : queryAll(db, sql);
    if (!mutating) session.logSql(sql);
    const after = mutating ? scalar(db, 'SELECT page_count * page_size FROM pragma_page_count, pragma_page_size') : 0;
    setDialog({ kind: 'result', title, grid: res, ok: true, text: mutating ? `${sql} finished in ${(performance.now() - t0).toFixed(0)} ms.${sql === 'VACUUM' ? ` Size ${formatSize(before)} → ${formatSize(after)}.` : ''}` : (res.rows.length === 0 ? 'No problems found.' : null) });
  });

  const browse = (name, schema) => { setBrowseTarget({ name, schema, n: Date.now() }); setSel({ type: 'table', name, schema }); setTab('browse'); };
  // Selecting in the tree follows the current tab: Browse Data shows the table, else its structure.
  const select = (node) => {
    setSel(node);
    if (tab === 'browse' && node && (node.type === 'table' || node.type === 'view')) setBrowseTarget({ name: node.name, schema: node.schema, n: Date.now() });
    else setTab('structure');
  };

  // Browse Data follows the table picked in the tree or the Structure tab.
  const openTab = (id) => {
    if (id === 'browse' && sel && (sel.type === 'table' || sel.type === 'view')) setBrowseTarget((t) => (t?.name === sel.name && t?.schema === sel.schema ? t : { name: sel.name, schema: sel.schema, n: Date.now() }));
    setTab(id);
  };

  const onDrop = async (e) => {
    e.preventDefault(); setDragging(false);
    if (mode !== 'sqlite') return;
    const files = Array.from(e.dataTransfer.files || []);
    const wal = files.find((x) => /-wal$/i.test(x.name));
    const f = files.find((x) => x !== wal);
    if (wal) {
      if (!confirmDiscard()) return;
      if (f) guard(async () => replayWal(f.name, new Uint8Array(await f.arrayBuffer()), wal));
      else if (db) guard(() => replayWal(info.name, session.savedBytes(), wal, { sample: info.sample }));
      else setError('Drop the database file together with its -wal file.');
      return;
    }
    if (!f) return;
    if (/\.(csv|tsv)$/i.test(f.name)) { if (db) setDialog({ kind: 'csv' }); else setError('Open or create a database before importing CSV.'); return; }
    if (/\.sqbpro$/i.test(f.name)) { loadProject(await f.text(), f.name); return; }
    if (/\.sql$/i.test(f.name)) { setError('Use Import → Database from SQL file for .sql scripts.'); return; }
    if (!confirmDiscard() || !okToLoad(f)) return;
    const handle = e.dataTransfer.items?.[0]?.getAsFileSystemHandle ? await e.dataTransfer.items[0].getAsFileSystemHandle().catch(() => null) : null;
    openBytes(f.name, new Uint8Array(await f.arrayBuffer()), handle && handle.kind === 'file' ? handle : null);
  };

  const fileInfo = useMemo(() => {
    if (!db) return {};
    try { return { version: scalar(db, 'SELECT sqlite_version()'), encoding: scalar(db, 'PRAGMA encoding'), pageSize: scalar(db, 'PRAGMA page_size'), pages: scalar(db, 'PRAGMA page_count'), free: scalar(db, 'PRAGMA freelist_count') }; } catch { return {}; }
  }, [db, session.version]);
  const pending = dirty ? pendingStatements(session.sqlLog, session.cleanSeq) : [];
  const onEndpointStatus = useCallback((s) => setEndpointStatus(s), []);
  const sqlite = mode === 'sqlite';
  const writable = !!db && !session.readOnly;
  const revert = () => { if (window.confirm('Discard all changes since the last write?')) guard(session.revert); };

  const actions = sqlite && (
    <>
      <button className={btn} onClick={newDb}><FilePlus size={13} /> New</button>
      <Menu label="Open" icon={FolderOpen} items={[
        { label: 'Open database…', icon: FolderOpen, onClick: () => openDb() },
        { label: 'Open read-only…', icon: Lock, onClick: () => openDb({ readOnly: true }) },
        { label: 'Load example database', icon: FlaskConical, onClick: loadExample },
        { label: 'Apply -wal file…', icon: FileClock, disabled: !db, onClick: () => walRef.current?.click() },
        { label: 'Attach database…', icon: Paperclip, disabled: !db, onClick: attachDb },
        ...session.attachments.map((a) => ({ label: `Detach ${a.alias}`, icon: Unplug, onClick: () => session.detach(a.alias) })),
        { sep: true },
        { label: 'Open project (.sqbpro)…', icon: FolderCog, onClick: openProject },
        { label: 'Save project (.sqbpro)…', icon: FolderCog, onClick: saveProject },
        ...(session.recent.length ? [{ sep: true }, ...session.recent.map((r) => ({ label: r.name, icon: History, onClick: () => openRecent(r) })), { label: 'Clear recent files', icon: Trash, onClick: session.forgetRecent }] : []),
      ]} />
      {db && <button className={btn} disabled={!dirty} onClick={revert}><Undo2 size={13} /> Revert</button>}
      {db && <button className={dirty ? btnPrimary : btn} disabled={!writable} onClick={() => guard(session.writeChanges)} title={info?.handle ? `Save to ${info.name} (Ctrl+S)` : 'Save to a file (Ctrl+S)'}><Save size={13} /> Write Changes</button>}
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1">
      <div role="group" aria-label="Source" className="mr-2 flex overflow-hidden rounded border border-slate-700">
        {[['sqlite', 'SQLite file', Database], ['endpoint', 'Endpoint', Globe]].map(([id, text, Icon]) => (
          <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)} className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold uppercase ${mode === id ? 'bg-teal-500/20 text-teal-200' : 'bg-slate-900 text-slate-300 hover:text-slate-50'}`}><Icon size={12} /> {text}</button>
        ))}
      </div>
      {sqlite && (
        <>
          <Menu label="Import" icon={FileInput} items={[
            { label: 'Table from CSV file…', icon: FileSpreadsheet, onClick: () => setDialog({ kind: 'csv' }), disabled: !writable },
            { label: 'Database from SQL file…', icon: FileCode, onClick: importSql },
          ]} />
          <Menu label="Export" icon={FileOutput} disabled={!db} items={[
            { label: 'Database to SQL dump…', icon: FileCode, onClick: () => setDialog({ kind: 'export', format: 'sql' }) },
            { label: 'Table(s) as CSV…', icon: FileSpreadsheet, onClick: () => setDialog({ kind: 'export', format: 'csv' }) },
            { label: 'Table(s) as JSON…', icon: FileJson, onClick: () => setDialog({ kind: 'export', format: 'json' }) },
            { sep: true },
            { label: 'Save database file as…', icon: SaveAll, onClick: () => guard(() => session.saveAs()) },
            { label: 'Download a copy (.sqlite)', icon: HardDriveDownload, onClick: () => downloadBytes((info?.name || 'database.sqlite').replace(/(\.\w+)?$/, '-copy$1'), session.currentBytes(), 'application/x-sqlite3') },
          ]} />
          <button className={`${btn} ${combining ? '!border-teal-500' : ''}`} aria-pressed={combining} onClick={() => setCombining((c) => !c)}><Combine size={13} /> Combine</button>
          <Menu label="Tools" icon={Wrench} disabled={!db} items={[
            { label: 'Integrity Check', icon: ShieldCheck, onClick: () => tool('Integrity Check', 'PRAGMA integrity_check') },
            { label: 'Quick Integrity Check', icon: ShieldCheck, onClick: () => tool('Quick Integrity Check', 'PRAGMA quick_check') },
            { label: 'Foreign-Key Check', icon: Link2, onClick: () => tool('Foreign-Key Check', 'PRAGMA foreign_key_check') },
            { label: 'Optimize', icon: Gauge, onClick: () => tool('Optimize', 'PRAGMA optimize', true) },
            { label: 'Compact Database (VACUUM)', icon: Minimize2, onClick: () => tool('Compact Database', 'VACUUM', true) },
            { sep: true },
            { label: 'Close Database', icon: XCircle, onClick: closeDb },
          ]} />
          <button className={`${btn} ${showLog ? '!border-teal-500' : ''} ml-auto`} aria-pressed={showLog} disabled={!db} onClick={() => setShowLog((s) => !s)}><ScrollText size={13} /> SQL Log</button>
        </>
      )}
    </div>
  );

  const footer = sqlite && db && (
    <>
      <span className="inline-flex items-center gap-1 font-bold text-slate-100"><Database size={12} className="text-teal-300" /> {info?.name}</span>
      <span>{formatSize(info?.size || 0)}</span>
      <span>page size {fileInfo.pageSize} B × {fileInfo.pages?.toLocaleString()}{fileInfo.free ? ` (${fileInfo.free} free)` : ''}</span>
      <span>{fileInfo.encoding}</span>
      {session.readOnly && <span className="inline-flex items-center gap-1 text-sky-300"><Lock size={11} /> read-only</span>}
      <span role="status" data-testid="db-dirty" className={`inline-flex items-center gap-1.5 font-bold ${dirty ? 'text-amber-300' : 'text-emerald-300'}`}>
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dirty ? 'bg-amber-400' : 'bg-emerald-400'}`} />{dirty ? 'Unsaved changes' : 'No unsaved changes'}
      </span>
      <span className="text-slate-400">{info?.handle ? 'Writes to the opened file' : hasFsAccess() ? 'In-browser copy: Write asks where' : 'In-browser copy: Write downloads'}</span>
      <span className="ml-auto">SQLite {fileInfo.version} (sql.js)</span>
    </>
  );

  const pane = (id, children) => <div className={tab === id ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>{children}</div>;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && db && sqlite) { e.preventDefault(); guard(session.writeChanges); } }}
      onDragOver={(e) => { e.preventDefault(); if (sqlite) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <ProductShell title="DB Browser" subtitle="SQLite studio: structure, data, SQL, import and export" icon={Database}
        accent="teal" surface="flat" brand="SQLITE-STUDIO"
        status={sqlite ? dbLamp({ busy: session.busy, error, db, sample: info?.sample, dirty }) : endpointStatus}
        actions={actions || undefined} toolbar={toolbar} footer={footer || undefined}>
        <input ref={fileRef} data-testid="db-open-input" type="file" accept={SQLITE_ACCEPT} className="hidden" onChange={onFileInput} />
        <input ref={walRef} data-testid="db-wal-input" type="file" accept={WAL_ACCEPT} className="hidden" onChange={onWalInput} />

        <div className={sqlite ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}><Endpoint log={log} onStatus={onEndpointStatus} /></div>

        <div className={sqlite ? `flex shrink-0 flex-col gap-2 @md:min-h-0 @md:flex-1 @md:shrink ${dragging ? 'rounded outline-dashed outline-2 outline-teal-500' : ''}` : 'hidden'}>
          {info?.sample && <DemoBanner className="shrink-0 !py-1.5">Example database of made-up lab parts, built in your browser. Edit it freely: nothing here is real inventory.</DemoBanner>}
          {error && <div role="alert" className="flex shrink-0 items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200"><span className="flex-1">{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}>×</button></div>}
          {notice && <div role="status" className="flex shrink-0 items-start gap-2 rounded border border-teal-500/40 bg-teal-500/10 p-2 text-xs text-teal-100"><span className="flex-1">{notice}</span><button aria-label="Dismiss notice" onClick={() => setNotice('')}>×</button></div>}
          {db && info?.walMode && (
            <div role="note" className="flex shrink-0 flex-wrap items-center gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
              <span className="flex-1">This database is in WAL mode. Rows that are still only in its -wal file are not shown.</span>
              <button className={btn} onClick={() => walRef.current?.click()}><FileClock size={12} /> Apply -wal file…</button>
            </div>
          )}

          {combining && (
            <div className="min-h-0 shrink overflow-auto">
              <CombinePanel log={log} current={db ? { name: info?.name, getDb: async () => session.db } : null} onClose={() => setCombining(false)}
                onOpen={(name, bytes) => { if (confirmDiscard()) openBytes(name, bytes, null); }} />
            </div>
          )}

          {db && !combining && (
            <SplitPane initial={0.21} min={180}
              left={<SchemaTree session={session} sel={sel} onSelect={select} onBrowse={browse} />}
              right={(
                <div className="flex h-[34rem] shrink-0 flex-col gap-2 @md:h-auto @md:min-h-0 @md:flex-1 @md:shrink">
                  <div role="tablist" aria-label="Views" className="flex shrink-0 flex-wrap border-b border-slate-800">
                    {TABS.map((t) => (
                      <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => openTab(t.id)} className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === t.id ? 'border-teal-400 text-teal-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                        <t.icon size={12} /> {t.label}
                      </button>
                    ))}
                  </div>
                  {dirty && (
                    <div data-testid="db-pending" className="shrink-0 rounded border border-amber-500/40 bg-amber-500/10 text-xs">
                      <div className="flex flex-wrap items-center gap-2 px-2 py-1">
                        <span className="font-bold text-amber-200">{pending.length} pending statement{pending.length === 1 ? '' : 's'}</span>
                        <span className="text-slate-300">not written to a file yet</span>
                        <button className={`${btn} ml-auto`} aria-expanded={showPending} onClick={() => setShowPending((s) => !s)}>{showPending ? 'Hide' : 'Review'}</button>
                        <button className={btn} onClick={revert}><Undo2 size={12} /> Revert all</button>
                      </div>
                      {showPending && <pre className="max-h-28 overflow-auto whitespace-pre-wrap border-t border-amber-500/30 px-2 py-1 text-slate-100">{pending.map((p) => p.sql).join('\n') || 'No statements recorded (the log was cleared).'}</pre>}
                    </div>
                  )}
                  {pane('structure', <StructureTab session={session} sel={sel} onSelect={setSel} onBrowse={browse} />)}
                  {pane('browse', <BrowseTab session={session} target={browseTarget} />)}
                  {pane('sql', <ExecuteTab key={sqlTabsKey} session={session} tabsRef={sqlTabsRef} />)}
                  {pane('pragmas', <PragmasTab session={session} />)}
                  {pane('recover', <RecoverTab session={session} />)}
                  {showLog && <SqlLog session={session} />}
                </div>
              )}
            />
          )}

          {!db && !combining && (
            <EmptyState icon={Database} title="No database open"
              body={<>Open a .sqlite or .db file (or drop it here), or start from the example. Everything runs in this browser with sql.js: files are never uploaded, and changes stay in memory until you Write Changes.</>}
              action={(
                <>
                  <button className={btnPrimary} onClick={() => openDb()}><FolderOpen size={13} /> Open database</button>
                  <button className={btn} onClick={loadExample}><FlaskConical size={13} /> Load example database</button>
                  <button className={btn} onClick={newDb}><FilePlus size={13} /> New database</button>
                  <button className={btn} onClick={importSql}><FileCode size={13} /> Import SQL file</button>
                  <button className={btn} onClick={() => setCombining(true)}><Combine size={13} /> Combine databases</button>
                </>
              )} />
          )}
        </div>

        {dialog?.kind === 'attach' && (
          <Modal title="Attach database" onClose={() => setDialog(null)} footer={<><button className={btn} onClick={() => setDialog(null)}>Cancel</button>
            <button className={btnPrimary} onClick={() => guard(async () => { await session.attach(dialog.file.name, new Uint8Array(await dialog.file.arrayBuffer()), dialog.alias); setDialog(null); setTab('structure'); })}><Paperclip size={12} /> Attach</button></>}>
            <div className="mb-2">Attach <span className="text-teal-300">{dialog.file.name}</span> to the open database. Its tables can then be queried as schema.table in Execute SQL and browsed and edited like the main database&apos;s.</div>
            <div className="flex items-center gap-2"><span className={label}>Schema name</span><input autoFocus value={dialog.alias} onChange={(e) => setDialog({ ...dialog, alias: e.target.value })} className={input + ' w-48'} /></div>
            <div className="mt-2 text-xs text-slate-400">Changes to an attached database are not part of Write Changes or Revert: use the save-copy button next to it in the schema tree.</div>
          </Modal>
        )}
        {dialog?.kind === 'csv' && <ImportCsvDialog session={session} onClose={(ok, name) => { setDialog(null); if (ok && name) browse(name); }} />}
        {dialog?.kind === 'export' && <ExportDialog session={session} initialFormat={dialog.format} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'result' && (
          <Modal wide={!!dialog.grid?.rows.length} title={dialog.title} onClose={() => setDialog(null)} footer={<button className={btn} onClick={() => setDialog(null)}>Close</button>}>
            {dialog.text && <div className={dialog.ok ? 'text-emerald-300 mb-2' : 'text-rose-300 mb-2'}>{dialog.text}</div>}
            {dialog.grid && dialog.grid.rows.length > 0 && <ResultGrid columns={dialog.grid.columns} rows={dialog.grid.rows} />}
          </Modal>
        )}
      </ProductShell>
    </div>
  );
}

function SqlLog({ session }) {
  const [filter, setFilter] = useState('all');
  const entries = session.sqlLog.filter((e) => filter === 'all' || e.source === filter);
  const text = entries.map((e) => `-- ${e.t.toLocaleTimeString()} [${e.source}]\n${e.sql}`).join('\n');
  return (
    <div className="shrink-0 border border-slate-800 rounded bg-slate-950">
      <div className="flex items-center gap-2 px-2 py-1 border-b border-slate-800 text-xs">
        <span className="font-bold uppercase tracking-wide text-teal-300">SQL Log</span>
        <select aria-label="Log source" value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-1 text-xs">
          <option value="all">All</option><option value="user">Submitted by user</option><option value="app">Submitted by application</option>
        </select>
        <button className="ml-auto text-slate-300 hover:text-slate-50" onClick={() => navigator.clipboard?.writeText(text)}>Copy</button>
        <button className="text-slate-300 hover:text-slate-50" onClick={session.clearLog}>Clear</button>
      </div>
      <pre className="p-2 text-xs text-slate-200 max-h-32 overflow-auto whitespace-pre-wrap">{entries.length ? text : 'Nothing logged yet.'}</pre>
    </div>
  );
}
