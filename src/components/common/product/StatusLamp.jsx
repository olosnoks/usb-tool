import React from 'react';

const STATES = {
  idle: { dot: 'bg-slate-400', pill: 'border-slate-700 bg-slate-900 text-slate-300' },
  ready: { dot: 'bg-emerald-400 shadow-[0_0_10px_2px] shadow-emerald-400/70', pill: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300' },
  busy: { dot: 'bg-amber-400 animate-pulse-fast shadow-[0_0_10px_2px] shadow-amber-400/70', pill: 'border-amber-500/50 bg-amber-500/10 text-amber-300' },
  error: { dot: 'bg-rose-400 shadow-[0_0_10px_2px] shadow-rose-400/70', pill: 'border-rose-500/50 bg-rose-500/10 text-rose-300' },
  offline: { dot: 'border border-slate-500 bg-slate-800', pill: 'border-slate-800 bg-slate-950 text-slate-500' },
};

/** Status lamp: state is 'idle' | 'ready' | 'busy' | 'error' | 'offline'. */
export default function StatusLamp({ state = 'idle', label }) {
  const s = STATES[state] || STATES.idle;
  return (
    <span
      role="status"
      data-state={state}
      className={`inline-flex max-w-full items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest ${s.pill}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} />
      <span className="truncate">{label || state}</span>
    </span>
  );
}
