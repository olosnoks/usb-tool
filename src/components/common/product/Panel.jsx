import React from 'react';
import { useAccent, renderIcon } from './accents';

/** A titled card. Give `className="flex-1 min-h-0"` to fill and scroll inside. */
export default function Panel({ title, icon, actions, accent, padded = true, className = '', children }) {
  const a = useAccent(accent);
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border border-slate-800 bg-cyber-card ${className}`}>
      {(title || actions) && (
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-slate-800 bg-slate-900/70 px-3 py-2">
          <h3 className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-200">
            {icon ? renderIcon(icon, `h-3.5 w-3.5 shrink-0 ${a.text}`) : <span aria-hidden="true" className={`h-3 w-1 rounded-full bg-current ${a.text}`} />}
            <span className="truncate">{title}</span>
          </h3>
          {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={`min-h-0 flex-1 overflow-auto ${padded ? 'p-3' : ''}`}>{children}</div>
    </section>
  );
}
