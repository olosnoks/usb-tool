import React from 'react';
import { useAccent } from './accents';

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right tabular-nums' };

/**
 * Table with a sticky header and an optional selected row.
 * columns: [{ key, label, align, width, render(row, index) }]
 * rowKey: property name or (row, index) => key; selectedKey is compared to it.
 */
export default function DataTable({ columns, rows, rowKey, onRowClick, selectedKey, dense, maxHeight, empty, accent }) {
  const a = useAccent(accent);
  const keyOf = (row, i) => (typeof rowKey === 'function' ? rowKey(row, i) : row?.[rowKey] ?? i);
  const pad = dense ? 'px-2 py-0.5' : 'px-3 py-1.5';
  return (
    <div className="max-h-full min-w-0 shrink-0 overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full border-collapse text-xs text-slate-100">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                style={c.width ? { width: c.width } : undefined}
                className={`sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 text-[11px] font-bold uppercase tracking-wider text-slate-300 ${pad} ${ALIGN[c.align] || ALIGN.left}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const key = keyOf(row, i);
            const selected = selectedKey !== undefined && selectedKey !== null && key === selectedKey;
            return (
              <tr
                key={key}
                aria-selected={onRowClick ? selected : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (e) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row); }
                } : undefined}
                className={`border-b border-slate-800/70 ${onRowClick ? 'cursor-pointer' : ''} ${
                  selected ? `${a.bg} text-slate-50` : 'text-slate-300 even:bg-slate-900/40 hover:bg-slate-800/60'
                }`}
              >
                {columns.map((c, ci) => (
                  <td key={c.key} className={`relative align-top ${pad} ${ALIGN[c.align] || ALIGN.left}`}>
                    {selected && ci === 0 && <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-0.5 bg-current ${a.text}`} />}
                    {c.render ? c.render(row, i) : row[c.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <div className="px-3 py-6 text-center text-slate-400">{empty || 'No rows'}</div>}
    </div>
  );
}
