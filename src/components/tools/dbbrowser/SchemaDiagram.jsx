import React, { useMemo } from 'react';
import { listObjects, columnsOf, foreignKeysOf } from '../../../utils/sqliteStudio.js';

const W = 210; const GAP = 80; const HEAD = 24; const LINE = 18; const SHOWN = 12;

/** Tables placed by how deep their foreign-key chain is: parents on the left. */
export function layoutSchema(db) {
  const tables = listObjects(db).filter((o) => o.type === 'table' && !o.shadow && !o.virtual).map((o) => {
    let cols = []; let fks = [];
    try { cols = columnsOf(db, o.name); fks = foreignKeysOf(db, o.name); } catch { /* broken */ }
    return { name: o.name, cols, fks };
  });
  const byName = new Map(tables.map((t) => [t.name.toLowerCase(), t]));
  const depth = (t, seen) => {
    let d = 0;
    for (const f of t.fks) {
      const p = byName.get(f.table.toLowerCase());
      if (p && p !== t && !seen.has(p)) d = Math.max(d, 1 + depth(p, new Set([...seen, p])));
    }
    return d;
  };
  const height = [];
  const boxes = tables.map((t) => {
    const d = depth(t, new Set([t]));
    const h = HEAD + (Math.min(t.cols.length, SHOWN) + (t.cols.length > SHOWN ? 1 : 0)) * LINE + 6;
    const y = height[d] || 10;
    height[d] = y + h + 24;
    return { ...t, x: 10 + d * (W + GAP), y, h };
  });
  const boxOf = new Map(boxes.map((b) => [b.name.toLowerCase(), b]));
  const links = boxes.flatMap((b) => b.fks.map((f) => {
    const p = boxOf.get(f.table.toLowerCase());
    if (!p) return null;
    const i = Math.min(SHOWN, Math.max(0, b.cols.findIndex((c) => c.name === f.from)));
    const y1 = b.y + HEAD + i * LINE + LINE / 2;
    const y2 = p.y + HEAD / 2;
    const x1 = b.x; const x2 = p === b ? p.x : p.x + W;
    const mid = x1 - GAP / 2;
    return { key: `${b.name}.${f.from}>${p.name}`, label: `${b.name}.${f.from} references ${p.name}.${f.to}`, d: `M${x1} ${y1} C${mid} ${y1}, ${p === b ? mid : x2 + GAP / 2} ${y2}, ${x2} ${y2}`, x2, y2 };
  }).filter(Boolean));
  return { boxes, links, width: Math.max(W + 20, ...boxes.map((b) => b.x + W + 10)), height: Math.max(80, ...height.filter(Boolean)) };
}

export default function SchemaDiagram({ session, onSelect }) {
  const { db, version } = session;
  const { boxes, links, width, height } = useMemo(() => layoutSchema(db), [db, version]);
  if (!boxes.length) return <div className="p-4 text-xs text-slate-300">No tables to draw.</div>;
  return (
    <div className="min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950" data-testid="db-diagram">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fontSize="12" role="img" aria-label={`Schema diagram: ${boxes.length} tables, ${links.length} foreign keys`}>
        {links.map((l) => (
          <g key={l.key} className="text-teal-400">
            <title>{l.label}</title>
            <path d={l.d} fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx={l.x2} cy={l.y2} r="3.5" fill="currentColor" />
          </g>
        ))}
        {boxes.map((b) => (
          <g key={b.name} className="cursor-pointer" onClick={() => onSelect({ type: 'table', name: b.name })}>
            <rect className="text-slate-900" x={b.x} y={b.y} width={W} height={b.h} rx="4" fill="currentColor" />
            <rect className="text-slate-700" x={b.x} y={b.y} width={W} height={b.h} rx="4" fill="none" stroke="currentColor" />
            <text className="text-teal-300" x={b.x + 8} y={b.y + 16} fill="currentColor" fontWeight="bold">{b.name}</text>
            <line className="text-slate-700" x1={b.x} x2={b.x + W} y1={b.y + HEAD} y2={b.y + HEAD} stroke="currentColor" />
            {b.cols.slice(0, SHOWN).map((c, i) => (
              <g key={c.name}>
                <text className={c.pk ? 'text-amber-300' : 'text-slate-100'} x={b.x + 8} y={b.y + HEAD + i * LINE + 13} fill="currentColor">{c.name}{c.pk ? ' (PK)' : ''}</text>
                <text className="text-slate-400" x={b.x + W - 8} y={b.y + HEAD + i * LINE + 13} textAnchor="end" fill="currentColor">{c.type}</text>
              </g>
            ))}
            {b.cols.length > SHOWN && <text className="text-slate-300" x={b.x + 8} y={b.y + HEAD + SHOWN * LINE + 13} fill="currentColor">+ {b.cols.length - SHOWN} more</text>}
          </g>
        ))}
      </svg>
    </div>
  );
}
