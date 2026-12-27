import React from 'react';
import { useAccent, renderIcon } from './accents';

/** What to plug in or load: icon, headline, explanation and one action. */
export default function EmptyState({ icon, title, body, action }) {
  const a = useAccent();
  return (
    <div data-empty-state className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-800 bg-slate-950/50 px-5 py-10 text-center">
      {icon && (
        <span className={`flex h-16 w-16 items-center justify-center rounded-2xl border ${a.border} ${a.bg} ${a.text} ${a.glow}`}>
          {renderIcon(icon, 'h-8 w-8')}
        </span>
      )}
      <h3 className="font-display text-xl font-bold tracking-wide text-slate-100">{title}</h3>
      {body && <div className="max-w-md text-xs leading-relaxed text-slate-400">{body}</div>}
      {action && <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
