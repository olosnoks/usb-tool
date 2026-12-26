import React from 'react';

export const FIELD = 'min-h-[28px] rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-pink-400 disabled:opacity-50';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
export const KEY = 'inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-100 hover:border-slate-500 hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40';
export const KEY_WARN = `${KEY} !text-amber-300`;
export const KEY_DANGER = `${KEY} !border-rose-500/50 !text-rose-300`;

/** A section heading with a rule, for panes that are not cards. */
export function Head({ title, note, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-1">
      <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs font-bold uppercase tracking-widest text-pink-300">
        {title}
        {note && <span className="font-normal normal-case tracking-normal text-slate-300">{note}</span>}
      </h3>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

export function Check({ label, checked, onChange, disabled, title }) {
  return (
    <label className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-300" title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="accent-pink-400" />
      {label}
    </label>
  );
}

/** A line plot of a signal's samples. */
export function Plot({ values, height = 24, className = 'w-24 text-pink-300' }) {
  if (!values || values.length < 2) return <span className="text-slate-400">--</span>;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const w = 200;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(span ? height - 2 - ((v - min) / span) * (height - 4) : height / 2).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} height={height} preserveAspectRatio="none" aria-hidden="true" className={`inline-block align-middle ${className}`}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
