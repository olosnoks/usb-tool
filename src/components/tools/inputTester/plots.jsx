// SVG plots. Colours come from currentColor so they follow the app theme.
import React from 'react';
import { triggerResponse } from '../../../utils/inputTester.js';

const clip = (v) => Math.max(-1.18, Math.min(1.18, v));

/** Stick position: unit circle, deadzone ring, trail, reached outline and current point. */
export function StickPlot({ name, x, y, trail, deadzone, report }) {
  const inside = Math.hypot(x, y) <= deadzone;
  const poly = report?.polygon?.length > 1 ? report.polygon.map((p) => `${clip(p.x)},${clip(p.y)}`).join(' ') : null;
  return (
    <svg viewBox="-1.2 -1.2 2.4 2.4" className="aspect-square w-full max-w-[210px] rounded border border-slate-800 bg-slate-950" role="img" aria-label={`${name} stick plot`}>
      <g fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-slate-600">
        <circle r="1" strokeWidth="0.012" />
        <circle r="0.5" strokeWidth="0.006" />
        <path d="M-1.15 0H1.15M0 -1.15V1.15" strokeWidth="0.006" />
      </g>
      <circle r={deadzone} fill="none" stroke="currentColor" strokeWidth="0.014" strokeDasharray="0.05 0.04" className="text-amber-400" />
      {poly && <polygon points={poly} fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="0.02" className="text-cyan-300" />}
      {report?.meanRadius && <circle r={report.meanRadius} fill="none" stroke="currentColor" strokeWidth="0.01" strokeDasharray="0.08 0.05" className="text-amber-300" />}
      <g className="text-emerald-400">
        {trail.map((p, i) => <circle key={i} cx={clip(p.x)} cy={clip(p.y)} r="0.018" fill="currentColor" opacity={((i + 1) / trail.length) * 0.6} />)}
      </g>
      <line x1="0" y1="0" x2={clip(x)} y2={clip(y)} stroke="currentColor" strokeWidth="0.015" className="text-slate-400" />
      <circle cx={clip(x)} cy={clip(y)} r="0.07" fill="currentColor" className={inside ? 'text-slate-400' : 'text-emerald-300'} />
    </svg>
  );
}

/** A rolling line chart of one or two series. */
export function LineChart({ series, max, length, label, className = 'h-24' }) {
  const top = max || Math.max(1, ...series.flatMap((s) => s.values)) * 1.15;
  const points = (values) => values.map((v, i) => `${(400 - ((values.length - 1 - i) / (length - 1)) * 400).toFixed(1)},${(98 - (v / top) * 96).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 400 100" preserveAspectRatio="none" className={`block w-full rounded border border-slate-800 bg-slate-950 ${className}`} role="img" aria-label={label}>
      <path d="M0 25H400M0 50H400M0 75H400" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" className="text-slate-800" />
      {series.map((s) => (s.values.length > 1
        ? <polyline key={s.name} points={points(s.values)} fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke" className={s.tone} />
        : null))}
    </svg>
  );
}

/** Raw value in, remapped value out, with a dot for each trigger. */
export function TriggerCurve({ low, high, l2, r2 }) {
  const at = (x) => [4 + x * 92, 96 - triggerResponse(x, { low, high }) * 92];
  const line = Array.from({ length: 101 }, (_, i) => at(i / 100).join(',')).join(' ');
  return (
    <svg viewBox="0 0 100 100" className="h-32 w-32 shrink-0 rounded border border-slate-800 bg-slate-950" role="img" aria-label="Trigger response curve">
      <path d="M4 4V96H96" fill="none" stroke="currentColor" className="text-slate-600" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-300" />
      <circle cx={at(l2)[0]} cy={at(l2)[1]} r="3.5" fill="currentColor" className="text-cyan-300" />
      <circle cx={at(r2)[0]} cy={at(r2)[1]} r="3.5" fill="currentColor" className="text-violet-300" />
    </svg>
  );
}
