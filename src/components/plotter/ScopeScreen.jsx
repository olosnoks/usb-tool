import React, { forwardRef } from 'react';
import { TRACE_COLORS } from './scopeColors';

// The graticule is 10 x 8 divisions; one division is 100 viewBox units.
export const SCREEN_W = 1000;
export const SCREEN_H = 800;

const line = (props) => <line vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="1" {...props} />;

function Graticule() {
  const out = [];
  for (let c = 0; c <= 10; c++) out.push(<line key={`v${c}`} x1={c * 100} x2={c * 100} y1="0" y2={SCREEN_H} vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="1" />);
  for (let r = 0; r <= 8; r++) out.push(<line key={`h${r}`} y1={r * 100} y2={r * 100} x1="0" x2={SCREEN_W} vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="1" />);
  const ticks = [];
  for (let x = 20; x < SCREEN_W; x += 20) ticks.push(`M${x} 394V406`);
  for (let y = 20; y < SCREEN_H; y += 20) ticks.push(`M495 ${y}H505`);
  return (
    <>
      <g className="text-slate-800">{out}</g>
      <g className="text-slate-600">
        {line({ x1: 500, x2: 500, y1: 0, y2: SCREEN_H })}
        {line({ x1: 0, x2: SCREEN_W, y1: 400, y2: 400 })}
        <path d={ticks.join('')} vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="1" fill="none" />
      </g>
    </>
  );
}

/**
 * Scope display. `traces`: [{ key, color, d }] in viewBox units. `vLines`: [{ key, x, label,
 * className, dash }]. `yLabels` / `xLabels`: [{ at (0..1), text }]. `markers`: ground and
 * trigger-level flags [{ key, y (0..1), text, side, className }].
 */
const ScopeScreen = forwardRef(function ScopeScreen(
  { header, traces, vLines = [], markers = [], yLabels = [], xLabels = [], badges, readout, hover, empty, handlers, cursorClass }, ref
) {
  return (
    <div data-scope-screen className="relative flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-lg border-4 border-slate-800 bg-slate-950">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-slate-800 px-2 py-1 text-xs text-slate-300">{header}</div>
      <div ref={ref} className={`relative min-h-0 flex-1 touch-none select-none ${cursorClass || 'cursor-crosshair'}`} {...handlers}>
        <svg data-scope-graticule viewBox={`0 0 ${SCREEN_W} ${SCREEN_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" role="img" aria-label="Waveform display">
          <Graticule />
          {traces.map((t) => (
            <path key={t.key} data-trace={t.key} className={TRACE_COLORS[t.color].text} d={t.d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ))}
          {vLines.map((l) => (
            <g key={l.key} className={l.className}>
              {line({ x1: l.x, x2: l.x, y1: 0, y2: SCREEN_H, strokeDasharray: l.dash || undefined })}
            </g>
          ))}
        </svg>
        {yLabels.map((l) => (
          <span key={l.at} className="pointer-events-none absolute left-1 -translate-y-1/2 rounded-sm bg-slate-950/80 px-1 text-xs tabular-nums text-slate-400" style={{ top: `${l.at * 100}%` }}>{l.text}</span>
        ))}
        {markers.map((m) => (
          <span key={m.key} className={`pointer-events-none absolute -translate-y-1/2 px-1 text-xs font-bold ${m.side === 'right' ? 'right-0' : 'left-12'} ${m.className}`} style={{ top: `${m.y * 100}%` }}>{m.text}</span>
        ))}
        {vLines.filter((l) => l.label).map((l) => (
          <span key={l.key} className={`pointer-events-none absolute top-0 -translate-x-1/2 rounded-b bg-slate-900 px-1 text-xs font-bold ${l.className}`} style={{ left: `${(l.x / SCREEN_W) * 100}%` }}>{l.label}</span>
        ))}
        {hover && <div className="pointer-events-none absolute bottom-1 left-14 rounded border border-slate-700 bg-slate-950/95 px-2 py-1 text-xs text-slate-200">{hover}</div>}
        {readout && <div data-cursor-readout className="pointer-events-none absolute right-2 top-5 max-h-[85%] overflow-hidden rounded border border-slate-700 bg-slate-950/95 px-2 py-1 text-xs text-slate-200">{readout}</div>}
        {empty && <div className="absolute inset-0 flex items-center justify-center overflow-auto p-3">{empty}</div>}
      </div>
      <div className="relative h-5 border-t border-slate-800 text-xs tabular-nums text-slate-400">
        {xLabels.map((l) => (
          <span key={l.at} className={`absolute top-0.5 whitespace-nowrap ${l.at === 0 ? '' : l.at === 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `calc(${l.at * 100}% + ${l.at === 0 ? 4 : l.at === 1 ? -4 : 0}px)` }}>{l.text}</span>
        ))}
      </div>
      <div className="flex min-h-[26px] flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-slate-800 px-2 py-1 text-xs">{badges}</div>
    </div>
  );
});

export default ScopeScreen;
