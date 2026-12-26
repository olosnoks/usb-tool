import React, { useMemo, useState } from 'react';
import { Table as TableIcon, ChevronRight, ChevronDown, ListTree, Eye, Zap, KeyRound, Search, Database, Unplug, Download } from 'lucide-react';
import { downloadBytes } from './useDbSession.js';
import { listObjects, columnsOf, scalar, qid } from '../../../utils/sqliteStudio.js';

export const GROUPS = [
  { type: 'table', label: 'Tables', icon: TableIcon },
  { type: 'view', label: 'Views', icon: Eye },
  { type: 'index', label: 'Indexes', icon: ListTree },
  { type: 'trigger', label: 'Triggers', icon: Zap },
];

/** Schema objects of one schema with row counts for tables and views. */
export function readSchema(db, schema = 'main') {
  return listObjects(db, schema).filter((o) => !o.shadow).map((o) => {
    let rows = null;
    if (o.type === 'table' || o.type === 'view') {
      try { rows = scalar(db, `SELECT COUNT(*) FROM ${qid(schema)}.${qid(o.name)}`); } catch { /* broken view */ }
    }
    return { ...o, rows };
  });
}

const row = 'flex w-full min-w-0 items-center gap-1 py-0.5 pr-2 text-left';

/** The navigator on the left: tables, views, indexes and triggers. */
export default function SchemaTree({ session, sel, onSelect, onBrowse }) {
  const { db, version, attachments } = session;
  const [open, setOpen] = useState({ table: true, view: true, index: true, trigger: true });
  const [expanded, setExpanded] = useState({});
  const [search, setSearch] = useState('');
  const objects = useMemo(() => (db ? readSchema(db) : []), [db, version]);
  const attached = useMemo(() => attachments.map((a) => {
    try { return { ...a, objects: readSchema(db, a.alias).filter((o) => o.type === 'table' || o.type === 'view') }; } catch { return { ...a, objects: [] }; }
  }), [db, version, attachments]);
  const q = search.trim().toLowerCase();
  const visible = (o) => !q || o.name.toLowerCase().includes(q) || (o.tbl_name || '').toLowerCase().includes(q);

  const item = (o, schema) => {
    const isSel = sel && sel.type === o.type && sel.name === o.name && sel.schema === schema;
    const browsable = o.type === 'table' || o.type === 'view';
    const key = `${schema || 'main'}.${o.name}`;
    const exp = browsable && expanded[key];
    let cols = [];
    if (exp) { try { cols = columnsOf(db, schema ? { schema, name: o.name } : o.name); } catch { cols = []; } }
    return (
      <React.Fragment key={key + o.type}>
        <div className={`flex items-center ${isSel ? 'bg-teal-500/15 text-slate-50' : 'hover:bg-slate-800/60'}`}>
          {browsable ? (
            <button aria-label={`${exp ? 'Hide' : 'Show'} columns of ${o.name}`} onClick={() => setExpanded((s) => ({ ...s, [key]: !s[key] }))} className="w-5 shrink-0 pl-1.5 text-slate-300">
              {exp ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : <span className="w-5 shrink-0" />}
          <button className={row} title={o.type === 'index' || o.type === 'trigger' ? `${o.name} on ${o.tbl_name}` : `${o.name} (double-click to browse)`}
            onClick={() => onSelect({ type: o.type, name: o.name, schema })} onDoubleClick={() => browsable && onBrowse(o.name, schema)}>
            <span className="truncate text-slate-100">{o.name}</span>
            {o.virtual && <span className="text-violet-300">virtual</span>}
            {browsable && o.rows != null && <span className="ml-auto pl-2 tabular-nums text-teal-300">{o.rows.toLocaleString()}</span>}
          </button>
        </div>
        {cols.map((c) => (
          <div key={c.name} className="flex items-center gap-1 py-px pl-8 pr-2">
            {c.pk ? <KeyRound size={10} className="shrink-0 text-amber-300" /> : <span className="w-2.5 shrink-0" />}
            <span className="truncate text-slate-200">{c.name}</span>
            <span className="ml-auto pl-2 text-slate-400">{c.type}</span>
          </div>
        ))}
      </React.Fragment>
    );
  };

  return (
    <nav aria-label="Schema" data-testid="db-schema-tree" className="flex min-h-0 flex-1 flex-col rounded border border-slate-800 bg-slate-950/70">
      <div className="relative border-b border-slate-800 p-1">
        <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input aria-label="Filter schema" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter objects"
          className="w-full rounded border border-slate-700 bg-slate-900 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none" />
      </div>
      <div className="max-h-56 min-h-0 flex-1 overflow-auto pb-1 @md:max-h-none">
        {GROUPS.map(({ type, label, icon: Icon }) => {
          const items = objects.filter((o) => o.type === type && visible(o));
          return (
            <div key={type}>
              <button onClick={() => setOpen((s) => ({ ...s, [type]: !s[type] }))} className="flex w-full items-center gap-1 border-b border-slate-800 bg-slate-900/80 px-1.5 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300">
                {open[type] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}<Icon size={12} className="text-teal-300" /> {label}
                <span className="ml-auto pr-0.5 tabular-nums">{items.length}</span>
              </button>
              {open[type] && items.map((o) => item(o))}
            </div>
          );
        })}
        {attached.map((a) => (
          <div key={a.alias}>
            <div className="flex items-center gap-1 border-b border-slate-800 bg-slate-900/80 px-1.5 py-1 text-xs font-bold text-sky-300">
              <Database size={12} /><span className="truncate" title={a.name}>Attached: {a.alias}</span>
              <button className="ml-auto text-slate-300 hover:text-teal-300" title={`Save a copy of ${a.name}`} onClick={() => downloadBytes(a.name, session.attachedBytes(a.alias), 'application/x-sqlite3')}><Download size={12} /></button>
              <button className="text-slate-300 hover:text-rose-300" title={`Detach ${a.alias}`} onClick={() => session.detach(a.alias)}><Unplug size={12} /></button>
            </div>
            {a.objects.filter(visible).map((o) => item(o, a.alias))}
          </div>
        ))}
      </div>
    </nav>
  );
}
