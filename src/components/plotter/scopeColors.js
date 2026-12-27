// Trace colours for the Oscilloscope Plotter. Full static themed classes only.
export const TRACE_COLORS = [
  { name: 'teal', text: 'text-teal-300', bg: 'bg-teal-400', border: 'border-teal-400' },
  { name: 'amber', text: 'text-amber-300', bg: 'bg-amber-400', border: 'border-amber-400' },
  { name: 'violet', text: 'text-violet-300', bg: 'bg-violet-400', border: 'border-violet-400' },
  { name: 'rose', text: 'text-rose-300', bg: 'bg-rose-400', border: 'border-rose-400' },
  { name: 'emerald', text: 'text-emerald-300', bg: 'bg-emerald-400', border: 'border-emerald-400' },
  { name: 'pink', text: 'text-pink-300', bg: 'bg-pink-400', border: 'border-pink-400' },
  { name: 'sky', text: 'text-sky-300', bg: 'bg-sky-400', border: 'border-sky-400' },
  { name: 'orange', text: 'text-orange-300', bg: 'bg-orange-400', border: 'border-orange-400' }
];

export function colorIndex(ch, cfg) {
  return (cfg && Number.isInteger(cfg.color) ? cfg.color : ch) % TRACE_COLORS.length;
}

export function fmtNum(v) {
  if (!Number.isFinite(v)) return '--';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(2);
  return String(Number(v.toFixed(a >= 100 ? 1 : 3)));
}

/** 0.0125 s -> "12.5 ms"; 1250 Hz -> "1.25 kHz". */
export function fmtSeconds(s) {
  if (!Number.isFinite(s)) return '--';
  const a = Math.abs(s);
  if (a >= 1 || a === 0) return `${fmtNum(s)} s`;
  if (a >= 1e-3) return `${fmtNum(s * 1e3)} ms`;
  return `${fmtNum(s * 1e6)} us`;
}

export function fmtHz(f) {
  if (!Number.isFinite(f)) return '--';
  return Math.abs(f) >= 1000 ? `${fmtNum(f / 1000)} kHz` : `${fmtNum(f)} Hz`;
}
