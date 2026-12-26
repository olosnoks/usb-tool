import React, { useMemo, useState } from 'react';
import { Table as TableIcon, Plus, Pencil, Trash2, ListTree, Eye, Copy, KeyRound, Network } from 'lucide-react';
import { btn, btnPrimary, btnDanger, Modal } from './common.jsx';
import { TableEditor, IndexEditor, ViewEditor } from './SchemaEditors.jsx';
import SchemaDiagram from './SchemaDiagram.jsx';
import { readSchema } from './SchemaTree.jsx';
import { columnsOf, parseCreateTable, foreignKeysOf, queryObjects, qid } from '../../../utils/sqliteStudio.js';

const th = 'sticky top-0 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';
const td = 'whitespace-nowrap border-b border-slate-800 px-2 py-0.5 align-top';

function Grid({ title, head, rows, testid }) {
  return (
    <div className="shrink-0" data-testid={testid}>
      <div className="mb-1 text-xs font-bold uppercase tracking-wider text-teal-300">{title}</div>
      <div className="overflow-x-auto rounded border border-slate-800">
        <table className="w-full border-collapse text-xs">
          <thead><tr>{head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} onClick={r.onClick} className={`even:bg-slate-900/40 ${r.onClick ? 'cursor-pointer hover:bg-slate-800/60' : ''}`}>
                {r.cells.map((c, i) => <td key={i} className={`${td} ${i === 0 ? 'font-bold text-slate-100' : 'text-slate-200'}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Columns of a table or view with the constraints read from its CREATE statement. */
export function describeColumns(db, obj, schema) {
  const parsed = obj.type === 'table' ? parseCreateTable(obj.sql) : null;
  const ref = schema ? { schema, name: obj.name } : obj.name;
  const fks = obj.type === 'table' ? foreignKeysOf(db, ref) : [];
  return columnsOf(db, ref).map((c) => {
    const pc = parsed?.columns.find((x) => x.name === c.name);
    const fk = fks.find((f) => f.from === c.name);
    const constraints = [
      c.pk && 'PRIMARY KEY', pc?.autoinc && 'AUTOINCREMENT', c.notnull && 'NOT NULL', pc?.unique && 'UNIQUE',
      pc?.check && `CHECK(${pc.check})`, pc?.collate && `COLLATE ${pc.collate}`, pc?.generated && `GENERATED AS (${pc.generated.expr})`,
    ].filter(Boolean);
    return { ...c, constraints, references: fk ? `${fk.table}(${fk.to})` : '' };
  });
}

/** Structure tab: what the selected object is made of, plus schema editing. */
export default function StructureTab({ session, sel, onSelect, onBrowse }) {
  const { db, version, readOnly } = session;
  const [dialog, setDialog] = useState(null); // 'createTable' | 'modifyTable' | 'createIndex' | 'createView' | 'delete'
  const [diagram, setDiagram] = useState(false);
  const [error, setError] = useState('');

  const objects = useMemo(() => (db ? readSchema(db) : []), [db, version]);
  const schema = sel?.schema;
  const obj = useMemo(() => {
    if (!sel || !db) return null;
    try { return (sel.schema ? readSchema(db, sel.schema) : objects).find((o) => o.type === sel.type && o.name === sel.name) || null; } catch { return null; }
  }, [db, sel, objects]);
  const tables = objects.filter((o) => o.type === 'table').map((o) => o.name);
  const browsable = obj && (obj.type === 'table' || obj.type === 'view');
  const modifiable = !schema && obj?.type === 'table' && !obj.virtual && !!parseCreateTable(obj.sql);

  const detail = useMemo(() => {
    if (!obj) return null;
    try {
      if (obj.type === 'table' || obj.type === 'view') {
        const columns = describeColumns(db, obj, schema);
        const own = (schema ? readSchema(db, schema) : objects).filter((o) => o.tbl_name === obj.name && (o.type === 'index' || o.type === 'trigger'));
        const constraints = obj.type === 'table' ? parseCreateTable(obj.sql)?.constraints || [] : [];
        return { columns, own, constraints };
      }
      if (obj.type === 'index') {
        return { indexed: queryObjects(db, `PRAGMA ${qid(schema || 'main')}.index_info(${qid(obj.name)})`) };
      }
      return {};
    } catch (e) { return { error: e.message }; }
  }, [db, version, obj, schema, objects]);

  const drop = () => {
    setError('');
    try {
      session.exec(`DROP ${obj.type.toUpperCase()} ${schema ? `${qid(schema)}.` : ''}${qid(obj.name)}`);
      onSelect(null); setDialog(null);
    } catch (e) { setError(e.message); setDialog(null); }
  };

  // One primary action: Write Changes while dirty, else the obvious next step here.
  const primary = session.dirty ? '' : browsable ? 'browse' : 'create';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <button className={primary === 'create' && !readOnly ? btnPrimary : btn} disabled={readOnly} onClick={() => setDialog('createTable')}><Plus size={12} /> Create Table</button>
        <button className={btn} disabled={readOnly || !tables.length} onClick={() => setDialog('createIndex')}><ListTree size={12} /> Create Index</button>
        <button className={btn} disabled={readOnly} onClick={() => setDialog('createView')}><Eye size={12} /> Create View</button>
        <button className={btn} disabled={readOnly || !modifiable} title={obj?.type === 'table' && !modifiable ? 'This table definition cannot be edited here' : ''} onClick={() => setDialog('modifyTable')}><Pencil size={12} /> Modify Table</button>
        <button className={btnDanger} disabled={readOnly || !obj} onClick={() => setDialog('delete')}><Trash2 size={12} /> Delete {obj ? obj.type : ''}</button>
        <button className={primary === 'browse' ? btnPrimary : btn} disabled={!browsable} onClick={() => onBrowse(obj.name, schema)}><TableIcon size={12} /> Browse</button>
        <button className={btn} disabled={!obj?.sql} onClick={() => navigator.clipboard?.writeText(`${obj.sql};`)}><Copy size={12} /> Copy DDL</button>
        <button className={`${btn} ml-auto ${diagram ? '!border-teal-500 !text-teal-200' : ''}`} aria-pressed={diagram} onClick={() => setDiagram((d) => !d)}><Network size={12} /> Diagram</button>
      </div>
      {error && <div role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{error}</div>}

      {diagram ? <SchemaDiagram session={session} onSelect={(s) => { setDiagram(false); onSelect(s); }} /> : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
          {!obj && (
            <Grid title={`All objects (${objects.length}) - pick one to see its definition`} head={['Name', 'Type', 'Rows', 'On table']} rows={objects.map((o) => ({
              key: `${o.type}.${o.name}`,
              onClick: () => onSelect({ type: o.type, name: o.name }),
              cells: [o.name, o.type, o.rows != null ? o.rows.toLocaleString() : '', o.type === 'index' || o.type === 'trigger' ? o.tbl_name : ''],
            }))} />
          )}
          {obj && (
            <div className="flex flex-wrap items-baseline gap-x-3 text-xs">
              <span className="text-base font-bold text-slate-50">{schema ? `${schema}.` : ''}{obj.name}</span>
              <span className="uppercase tracking-wider text-teal-300">{obj.type}</span>
              {obj.rows != null && <span className="text-slate-300">{obj.rows.toLocaleString()} rows</span>}
              {(obj.type === 'index' || obj.type === 'trigger') && <span className="text-slate-300">on {obj.tbl_name}</span>}
            </div>
          )}
          {detail?.error && <div role="alert" className="text-xs text-rose-300">{detail.error}</div>}
          {detail?.columns && (
            <Grid testid="db-columns" title={`Columns (${detail.columns.length})`} head={['Name', 'Type', 'Constraints', 'Default', 'References']} rows={detail.columns.map((c) => ({
              key: c.name,
              cells: [
                <span key="n" className="inline-flex items-center gap-1">{c.pk ? <KeyRound size={11} className="text-amber-300" /> : null}{c.name}</span>,
                <span key="t" className="text-teal-300">{c.type || 'untyped'}</span>,
                c.constraints.join(', '), c.dflt ?? '', c.references,
              ],
            }))} />
          )}
          {detail?.constraints?.length > 0 && <Grid title="Table constraints" head={['Constraint']} rows={detail.constraints.map((c) => ({ key: c, cells: [c] }))} />}
          {detail?.own?.length > 0 && <Grid title="Indexes and triggers" head={['Name', 'Type']} rows={detail.own.map((o) => ({ key: o.name, onClick: () => onSelect({ type: o.type, name: o.name, schema }), cells: [o.name, o.type] }))} />}
          {detail?.indexed && <Grid title="Indexed columns" head={['Column', 'Position']} rows={detail.indexed.map((c) => ({ key: c.seqno, cells: [c.name ?? '(expression)', c.seqno + 1] }))} />}
          {obj?.sql && (
            <div className="shrink-0">
              <div className="mb-1 text-xs font-bold uppercase tracking-wider text-teal-300">DDL</div>
              <pre data-testid="db-ddl" className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-2 text-xs text-emerald-200">{obj.sql};</pre>
            </div>
          )}
        </div>
      )}

      {dialog === 'createTable' && <TableEditor session={session} table={null} onClose={(ok, name) => { setDialog(null); if (ok) onSelect({ type: 'table', name }); }} />}
      {dialog === 'modifyTable' && obj && <TableEditor session={session} table={obj.name} onClose={(ok, name) => { setDialog(null); if (ok) onSelect({ type: 'table', name }); }} />}
      {dialog === 'createIndex' && <IndexEditor session={session} tables={tables} defaultTable={obj?.type === 'table' ? obj.name : obj?.tbl_name} onClose={() => setDialog(null)} />}
      {dialog === 'createView' && <ViewEditor session={session} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && obj && (
        <Modal title={`Delete ${obj.type}`} onClose={() => setDialog(null)}
          footer={<><button className={btn} onClick={() => setDialog(null)}>Cancel</button><button className={btnDanger} onClick={drop}><Trash2 size={12} /> Delete</button></>}>
          Are you sure you want to delete the {obj.type} <span className="text-teal-300">{obj.name}</span>?
          {obj.type === 'table' && ' All of its data, indexes and triggers will be removed.'} {schema ? 'It is in an attached database, so Revert Changes does not bring it back.' : 'You can still undo this with Revert Changes until you write changes.'}
        </Modal>
      )}
    </div>
  );
}
