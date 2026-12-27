// Shared class strings of the Packet & Protocol Lab (static, so Tailwind sees them).
export const BTN = 'inline-flex min-h-[28px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 transition hover:border-indigo-500/60 hover:text-slate-50 disabled:pointer-events-none disabled:opacity-40';
export const PRIMARY = 'inline-flex min-h-[32px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-indigo-400 px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-950 transition hover:bg-indigo-300 disabled:pointer-events-none disabled:opacity-40';
export const INPUT = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder-slate-400 outline-none focus:border-indigo-400 disabled:opacity-50';
export const HEAD = 'text-xs font-bold uppercase tracking-wider text-slate-300';
export const BAR = 'flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-2 py-1';
export const PANE = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950/80';
export const tab = (on) => `rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wide transition ${on ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`;

export function downloadBlob(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
