import React from 'react';
import { useAccent, renderIcon } from './accents';

/** Small capability or tag pill. */
export default function Chip({ accent, icon, children }) {
  const a = useAccent(accent);
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${a.border} ${a.bg} ${a.text}`}>
      {renderIcon(icon, 'h-3 w-3 shrink-0')}
      {children}
    </span>
  );
}
