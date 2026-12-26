// Shared class strings and browser helpers for the USB Protocol RE screens.
export const field = 'min-h-[28px] rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none';
export const label = 'text-xs font-bold uppercase tracking-wider text-slate-300';

/** Byte role colours, shared by the hex pane, the detail tree and the command byte strips. */
export const ROLE = {
  const: 'bg-slate-700/60 text-slate-100',
  command: 'bg-indigo-500/30 text-indigo-100',
  value: 'bg-emerald-500/25 text-emerald-200',
  lookup: 'bg-violet-500/25 text-violet-200',
  bitfield: 'bg-violet-500/25 text-violet-200',
  counter: 'bg-amber-500/25 text-amber-200',
  checksum: 'bg-rose-500/25 text-rose-200',
  echo: 'bg-sky-500/25 text-sky-200',
  reading: 'bg-sky-500/25 text-sky-200',
  unknown: 'border border-dashed border-slate-500 text-slate-100',
};

export function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
