import React, { useEffect, useState } from 'react';
import { Search, Download } from 'lucide-react';
import { btn, btnPrimary, ResultGrid, downloadText } from './common.jsx';
import { listObjects, columnsOf, queryObjects, isWithoutRowidSql, toCsv } from '../../../utils/sqliteStudio.js';
import { recoverDeleted } from '../../../utils/dbBrowserRecover.js';

/** The rowid tables of the main database with what the record decoder needs. */
export function recoveryTables(db) {
  const roots = new Map(queryObjects(db, "SELECT name, rootpage FROM sqlite_master WHERE type = 'table'").map((r) => [r.name, r.rootpage]));
  return listObjects(db).filter((o) => o.type === 'table' && !o.virtual && !isWithoutRowidSql(o.sql)).map((o) => {
    // generated columns are not stored in the record
    const cols = columnsOf(db, o.name).filter((c) => !c.hidden);
    const pk = cols.filter((c) => c.pk);
    const alias = pk.length === 1 && /^INTEGER$/i.test(pk[0].type) ? pk[0].name : null;
    return { name: o.name, rootpage: roots.get(o.name), columns: cols.map((c) => ({ name: c.name, type: c.type, rowidAlias: c.name === alias })) };
  });
}

/** Deleted rows still lying in the file: freelist pages and unused page space. */
export default function RecoverTab({ session }) {
  const { db, version, dirty } = session;
  const [result, setResult] = useState(null);
  const [table, setTable] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { setResult(null); setError(''); }, [db, version]);

  const scan = () => {
    setError('');
    try {
      const bytes = session.currentBytes();
      const tables = recoveryTables(session.db);
      const r = recoverDeleted(bytes, tables);
      setResult({ ...r, tables });
      setTable(r.records[0]?.table || '');
      session.logSql(`-- scanned for deleted rows: ${r.records.length} found`);
    } catch (e) { setError(e.message); }
  };

  const names = result ? [...new Set(result.records.map((r) => r.table))] : [];
  const rows = result ? result.records.filter((r) => r.table === table) : [];
  const columns = result?.tables.find((t) => t.name === table)?.columns.map((c) => c.name) || [];
  const head = [...columns, 'found in', 'page', 'offset'];
  const grid = rows.map((r) => [...r.values, `${r.source}${r.guessed ? ' (table guessed)' : ''}`, r.page, r.offset]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
        <button className={dirty ? btn : btnPrimary} onClick={scan}><Search size={12} /> Scan for deleted rows</button>
        {result && <span className="text-slate-200" data-testid="db-recover-summary">{result.records.length.toLocaleString()} record(s){result.truncated ? ' (limit reached)' : ''} · {result.freelistPages} freelist page(s) of {result.pages}</span>}
        {rows.length > 0 && <button className={`${btn} ml-auto`} onClick={() => downloadText(`recovered-${table}.csv`, toCsv(head, grid), 'text/csv')}><Download size={12} /> Export CSV</button>}
      </div>
      {error && <div role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{error}</div>}
      <div className="shrink-0 text-xs leading-relaxed text-slate-300">
        Reads the raw pages of the main database and lists records that are no longer part of any table. Nothing is changed.
        Treat every hit as a lead, not proof: it can be an old copy of a row. Rows that were overwritten, vacuumed, deleted with secure_delete on, or longer than a page cannot be found.
      </div>
      {result && !result.records.length && <div className="text-xs text-slate-100">No recoverable records found.</div>}
      {names.length > 0 && (
        <>
          <div role="tablist" aria-label="Recovered tables" className="flex shrink-0 flex-wrap gap-1">
            {names.map((n) => (
              <button key={n} role="tab" aria-selected={n === table} onClick={() => setTable(n)} className={`${btn} ${n === table ? '!border-teal-500 !text-teal-200' : ''}`}>
                {n} ({result.records.filter((r) => r.table === n).length})
              </button>
            ))}
          </div>
          <ResultGrid columns={head} rows={grid} maxHeight="100%" />
        </>
      )}
    </div>
  );
}
