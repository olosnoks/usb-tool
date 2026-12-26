import React from 'react';
import { useAccent, renderIcon } from './accents';

/** A wrapping row of ToolbarButtons and other controls. */
export default function Toolbar({ children }) {
  return <div role="toolbar" className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>;
}

/** variant: 'primary' (accent filled) | 'ghost' | 'danger'. */
export function ToolbarButton({ icon, label, onClick, variant = 'ghost', active, disabled, title, accent }) {
  const a = useAccent(accent);
  let look = 'border-transparent text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-slate-50';
  if (variant === 'primary') look = `border-transparent ${a.solid} ${a.glow}`;
  else if (variant === 'danger') look = 'border-rose-500/50 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25';
  else if (active) look = `${a.border} ${a.bg} ${a.text}`;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={label ? undefined : title}
      aria-pressed={active === undefined ? undefined : !!active}
      className={`inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide transition active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${look}`}
    >
      {renderIcon(icon, 'h-3.5 w-3.5 shrink-0')}
      {label && <span>{label}</span>}
    </button>
  );
}

export function ToolbarSeparator() {
  return <span role="separator" aria-orientation="vertical" className="mx-1 h-5 w-px shrink-0 bg-slate-700" />;
}
