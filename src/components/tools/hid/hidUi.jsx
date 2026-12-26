import React from 'react';

// Small pieces shared by the HID Inspector panes (violet instrument skin).
export const field = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-violet-500';

/** Uppercase section strip with optional controls on the right. */
export function PaneTitle({ children, right }) {
  return (
    <div className="flex min-h-[32px] shrink-0 flex-wrap items-center justify-between gap-2 border-y border-slate-800 bg-slate-900 px-3 py-1">
      <h3 className="text-xs font-bold uppercase tracking-widest text-violet-300">{children}</h3>
      {right && <div className="flex flex-wrap items-center gap-1.5">{right}</div>}
    </div>
  );
}

export const hex4 = (n) => (n ?? 0).toString(16).padStart(4, '0');

export function downloadText(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileStem = (meta) => `hid-${(meta?.productName || 'device').replace(/\W+/g, '_')}`;
