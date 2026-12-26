// Shared class strings and formatters for the CMSIS-DAP debugger views.
export const h8 = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

export const FIELD = 'rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none disabled:opacity-50';
export const BTN = 'inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-600 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-100 hover:border-violet-400 hover:text-violet-200 disabled:pointer-events-none disabled:opacity-40';
export const BTN_GO = 'inline-flex items-center gap-1 whitespace-nowrap rounded border border-violet-500/60 bg-violet-500/20 px-3 py-1 text-xs font-bold text-violet-200 hover:bg-violet-500/30 disabled:pointer-events-none disabled:opacity-40';
export const BTN_DANGER = 'inline-flex items-center gap-1 whitespace-nowrap rounded border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:pointer-events-none disabled:opacity-40';
export const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';
export const SAMPLE_REASON = 'Sample target: no hardware is attached.';
