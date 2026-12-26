import React from 'react';
import { AccentContext, useAccent, renderIcon } from './accents';
import StatusLamp from './StatusLamp';
import { SURFACES } from './surfaces';

/**
 * The frame of a tool: title strip (icon, name, subtitle, status lamp, primary
 * actions), optional toolbar strip, scrolling body and optional status bar.
 * It fills the tool window; a child with `flex-1 min-h-0` fills the body.
 * surface: 'flat' | 'brushed' | 'grid' | 'scanline' | 'paper' | 'carbon'.
 * brand: short model-plate string shown as a badge beside the title.
 */
export default function ProductShell({
  title, subtitle, icon, accent = 'cyan', surface = 'flat', brand, status, actions, toolbar, footer, children,
}) {
  const a = useAccent(accent);
  return (
    <AccentContext.Provider value={accent}>
      <div
        data-product-shell
        data-surface={surface}
        className="@container relative isolate flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-cyber-dark font-mono text-xs text-slate-200 shadow-xl shadow-black/40"
      >
        {SURFACES[surface] && (
          <div data-surface-texture aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 ${SURFACES[surface]}`} />
        )}
        <header className={`relative shrink-0 border-b border-slate-800 ${a.bg}`}>
          <div aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 bg-current ${a.text}`} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3 pb-3 pt-3.5 @md:px-4">
            <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
              {icon && (
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border bg-slate-950 ${a.border} ${a.text} ${a.glow}`}>
                  {renderIcon(icon, 'h-6 w-6')}
                </span>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="font-display text-xl font-bold uppercase leading-tight tracking-wider text-slate-50 @md:text-2xl">{title}</h2>
                  {brand && (
                    <span data-brand className={`whitespace-nowrap rounded-sm border bg-slate-950 px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.25em] shadow-inner shadow-black/60 ${a.border} ${a.text}`}>{brand}</span>
                  )}
                </div>
                {subtitle && <p className="text-[11px] leading-snug text-slate-400">{subtitle}</p>}
              </div>
            </div>
            {(status || actions) && (
              <div className="flex max-w-full flex-wrap items-center gap-2">
                {status && <StatusLamp state={status.state} label={status.label} />}
                {actions}
              </div>
            )}
          </div>
        </header>
        {toolbar && <div className="shrink-0 border-b border-slate-800 bg-slate-900/70 px-3 py-1.5">{toolbar}</div>}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3">{children}</div>
        {footer && (
          <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-800 bg-slate-950 px-3 py-1.5 text-[11px] text-slate-400">
            {footer}
          </footer>
        )}
      </div>
    </AccentContext.Provider>
  );
}
