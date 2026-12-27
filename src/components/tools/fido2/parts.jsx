import React from 'react';
import { useAccent } from '../../common/product';

/** A section of a pane: a ruled heading and its content, no box around it. */
export function Section({ title, aside, children }) {
  const a = useAccent();
  return (
    <section className="min-w-0 shrink-0">
      <h3 className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-700 pb-1 text-xs font-bold uppercase tracking-widest text-slate-100">
        <span className="flex items-center gap-2"><span aria-hidden="true" className={`h-3 w-1 bg-current ${a.text}`} />{title}</span>
        {aside && <span className="text-xs font-normal normal-case tracking-normal text-slate-300">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Tag({ on = true, children }) {
  const a = useAccent();
  return (
    <span className={`inline-block rounded border px-1.5 py-px text-xs ${on ? `${a.border} ${a.bg} text-slate-100` : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
      {children}
    </span>
  );
}

/** Dense table with a text-xs body. rows: arrays of cells; the first cell is the row name. */
export function Grid({ head, rows }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col" className="border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold text-slate-300">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells) => (
            <tr key={cells[0]} className="border-b border-slate-800 even:bg-slate-900/50">
              {cells.map((c, i) => <td key={head[i]} className={`px-2 py-1 align-top ${i === 1 ? 'break-all font-bold text-slate-100' : i === 0 ? 'text-slate-200' : 'text-slate-300'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
