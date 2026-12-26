// Class strings shared by the terminal tool's views (static, so Tailwind sees them).
export const BTN = 'inline-flex min-h-[26px] items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-bold disabled:pointer-events-none disabled:opacity-40';
export const BTN_ON = 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';
export const BTN_OFF = 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500 hover:text-slate-50';
export const FIELD = 'min-h-[26px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-slate-100 outline-none focus:border-emerald-400 disabled:opacity-50 placeholder:text-slate-400';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';
export const SEGMENT = 'flex items-center gap-0.5 rounded border border-slate-700 bg-slate-950 p-0.5';
export const segment = (on) => `rounded-sm px-2 py-0.5 text-xs font-bold ${on ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-slate-50'}`;
