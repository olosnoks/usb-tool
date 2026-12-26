import React from 'react';
import { useAccent } from './accents';

const SIZES = {
  sm: { digits: 'text-lg', unit: 'text-[11px]' },
  md: { digits: 'text-3xl', unit: 'text-sm' },
  lg: { digits: 'text-5xl', unit: 'text-lg' },
};

/** Instrument-style value display. A missing value shows as dim dashes. */
export default function Readout({ label, value, unit, accent, size = 'md', hint }) {
  const a = useAccent(accent);
  const s = SIZES[size] || SIZES.md;
  const empty = value === undefined || value === null || value === '';
  return (
    <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 shadow-inner shadow-black/60">
      <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{label}</div>
      <div className="flex min-w-0 items-baseline gap-1.5">
        <span className={`break-all font-mono font-bold tabular-nums leading-tight ${s.digits} ${empty ? 'text-slate-700' : a.text}`}>
          {empty ? '--' : value}
        </span>
        {unit && <span className={`font-bold text-slate-500 ${s.unit}`}>{unit}</span>}
      </div>
      {hint && <div className="text-[10px] text-slate-500">{hint}</div>}
    </div>
  );
}
