// Small shared pieces of the Gamepad & Mouse Tester views.
import React from 'react';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-emerald-400 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
export const BTN = 'inline-flex min-h-[26px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40';

export const fmt = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '--' : v.toFixed(d));

/** One pane of the bench: a header strip over its content. Panes are separated by the grid's 1px gaps. */
export function Pane({ title, actions, children, className = '', body = 'p-3' }) {
  return (
    <section className={`flex min-w-0 flex-col bg-slate-950 ${className}`}>
      <header className="flex min-h-[34px] flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-1">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-100">
          <span aria-hidden="true" className="h-3 w-1 rounded-full bg-emerald-400" />
          {title}
        </h3>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </header>
      <div className={`min-w-0 flex-1 ${body}`}>{children}</div>
    </section>
  );
}

/** The 1px-gap frame the panes sit in. */
export function Bench({ children, className = '' }) {
  return <div className={`grid shrink-0 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 ${className}`}>{children}</div>;
}

/** Label and value rows for dense figures. */
export function Figures({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
      {rows.map(([k, v, tone]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className={`whitespace-nowrap text-right font-bold tabular-nums ${tone || 'text-slate-100'}`}>{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** A large number with a small unit. */
export function Big({ label, value, unit }) {
  return (
    <div className="min-w-0 text-center">
      <div className={LABEL}>{label}</div>
      <div className="font-display text-3xl font-bold tabular-nums leading-tight text-emerald-300">{value}</div>
      {unit && <div className="text-xs text-slate-400">{unit}</div>}
    </div>
  );
}

export function Histogram({ hist, label, height = 'h-16' }) {
  const max = hist ? Math.max(1, ...hist.counts) : 1;
  const span = hist ? hist.counts.length * hist.binWidth : 0;
  return (
    <div>
      <div className={`flex items-end gap-px border-b border-slate-700 ${height}`} aria-label={label}>
        {hist?.total ? hist.counts.map((c, i) => (
          <div key={i} title={`${(i * hist.binWidth).toFixed(2)}-${((i + 1) * hist.binWidth).toFixed(2)} ms: ${c}`} className="flex-1 bg-emerald-400/80" style={{ height: `${(c / max) * 100}%` }} />
        )) : <div className="w-full self-center text-center text-slate-400">No intervals yet.</div>}
      </div>
      {span > 0 && (
        <div className="flex justify-between text-xs text-slate-400">
          <span>0 ms</span>
          <span>{label}{hist.overflow > 0 ? ` (${hist.overflow} off the chart)` : ''}</span>
          <span>{span} ms</span>
        </div>
      )}
    </div>
  );
}
