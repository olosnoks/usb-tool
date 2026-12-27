/** Presentational parts of the Power Profiler: trace, digital strips, overview and statistics. */
import React, { useEffect, useRef } from 'react';
import { Power } from 'lucide-react';
import { envelope, SAMPLE_RATE_HZ } from '../../utils/ppk2';
import {
  currentAxis, tracePaths, lanePaths, fmtCurrent, fmtCharge, fmtEnergy, fmtTime,
} from '../../utils/ppk2View';

const W = 1000;
const H = 300;
const LANE_H = 14;
const GUTTER = 'w-16 shrink-0 pr-2 text-right';

export const FIELD = 'min-h-[28px] w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-orange-400 focus:outline-none';
export const KEY = 'min-h-[26px] rounded-md border px-2 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed';
export const KEY_OFF = `${KEY} border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-slate-50`;
export const KEY_ON = `${KEY} border-orange-500/40 bg-orange-500/10 text-orange-300`;

export function Section({ title, children }) {
  return (
    <section className="space-y-2 px-3 py-2.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{title}</h3>
      {children}
    </section>
  );
}

/** The supply output switch. It can always be switched off when it is on. */
export function OutputSwitch({ on, disabled, reason, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid="ppk2-output"
      onClick={onToggle}
      disabled={disabled}
      title={reason || (on ? 'Switch the output off' : 'Switch the output on (asks first)')}
      className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold uppercase tracking-wide disabled:opacity-50 disabled:cursor-not-allowed ${on ? 'border-orange-500/40 bg-orange-500/10 text-orange-300' : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'}`}
    >
      <Power className="h-4 w-4 shrink-0" />
      <span className="flex-1 text-left">{on ? 'Output ON' : 'Output OFF'}</span>
      <span aria-hidden="true" className={`flex h-4 w-8 items-center rounded-full px-0.5 ${on ? 'justify-end bg-orange-400' : 'justify-start bg-slate-700'}`}>
        <span className="h-3 w-3 rounded-full bg-slate-950" />
      </span>
    </button>
  );
}

/** "2.500 mA" as "2.5 mA". */
const axisLabel = (uA) => fmtCurrent(uA).replace(/(\.\d*?)0+ /, '$1 ').replace('. ', ' ');

/**
 * Current against time with D0-D7 strips below. Drag selects, the wheel zooms.
 * selection: { a, b } absolute sample indices, or null.
 */
export function Trace({ ring, from, to, log, lanes, selection, onSelect, onZoom }) {
  const plot = useRef(null);
  const drag = useRef(null);
  const zoomRef = useRef(onZoom);
  zoomRef.current = onZoom;

  // A native listener: React's wheel handler is passive and cannot stop page scrolling.
  useEffect(() => {
    const el = plot.current;
    if (!el) return undefined;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(e.deltaY < 0 ? 0.7 : 1 / 0.7, Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const env = envelope(ring, from, to, Math.min(W, to - from));
  let max = 0;
  for (let i = 0; i < env.valid.length; i++) if (env.valid[i] && env.max[i] > max) max = env.max[i];
  const axis = currentAxis(max, log);
  const paths = tracePaths(env, axis, W, H);
  const span = to - from;

  const toSample = (clientX) => {
    const r = plot.current.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
    return Math.round(from + f * span);
  };
  const down = (e) => {
    if (e.button !== 0) return;
    drag.current = toSample(e.clientX);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  };
  const move = (e) => {
    if (drag.current == null) return;
    const s = toSample(e.clientX);
    if (Math.abs(s - drag.current) >= 2) onSelect({ a: Math.min(s, drag.current), b: Math.max(s, drag.current) });
  };
  const up = (e) => {
    if (drag.current == null) return;
    const s = toSample(e.clientX);
    onSelect(Math.abs(s - drag.current) < 2 ? null : { a: Math.min(s, drag.current), b: Math.max(s, drag.current) });
    drag.current = null;
  };

  const sel = selection && selection.b > from && selection.a < to ? {
    left: `${((Math.max(selection.a, from) - from) / span) * 100}%`,
    width: `${((Math.min(selection.b, to) - Math.max(selection.a, from)) / span) * 100}%`,
  } : null;

  return (
    <div className="select-none">
      <div className="flex">
        <div className={`${GUTTER} relative h-56 text-[11px] text-slate-300`}>
          {axis.ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${4 + axis.yOf(t) * 92}%` }}>{axisLabel(t)}</span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={plot}
            data-testid="ppk2-chart"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => { drag.current = null; }}
            className="relative cursor-crosshair touch-none overflow-hidden rounded-md border border-slate-700 bg-slate-950"
          >
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-56 w-full" role="img" aria-label="Current against time">
              <g transform={`translate(0 ${H * 0.04}) scale(1 0.92)`}>
                {axis.ticks.map((t) => (
                  <line key={t} x1="0" x2={W} y1={axis.yOf(t) * H} y2={axis.yOf(t) * H} className="stroke-slate-800" vectorEffect="non-scaling-stroke" />
                ))}
                {[0.2, 0.4, 0.6, 0.8].map((f) => (
                  <line key={f} y1="0" y2={H} x1={f * W} x2={f * W} className="stroke-slate-800" vectorEffect="non-scaling-stroke" />
                ))}
                <path d={paths.band} className="fill-orange-400/40" />
                <path d={paths.avg} className="fill-none stroke-orange-300" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
              </g>
            </svg>
            {lanes.length > 0 && (
              <div data-testid="ppk2-lanes" className="border-t border-slate-700 py-0.5">
                {lanes.map((lane) => {
                  const p = lanePaths(env, lane, W, LANE_H);
                  return (
                    <svg key={lane} viewBox={`0 0 ${W} ${LANE_H}`} preserveAspectRatio="none" className="block w-full" style={{ height: LANE_H }} aria-label={`Digital channel D${lane}`}>
                      <path d={p.busy} className="fill-amber-400/40" />
                      <path d={p.line} className="fill-none stroke-amber-300" vectorEffect="non-scaling-stroke" />
                    </svg>
                  );
                })}
              </div>
            )}
            {sel && <div data-testid="ppk2-selection" style={sel} className="pointer-events-none absolute inset-y-0 border-x border-slate-100 bg-slate-100/10" />}
          </div>
        </div>
      </div>
      {lanes.length > 0 && <LaneLabels lanes={lanes} />}
      <div className="flex text-[11px] text-slate-300">
        <span className={GUTTER}>time</span>
        <div className="flex min-w-0 flex-1 justify-between pt-0.5">
          {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => <span key={f}>{fmtTime((from + f * span) / SAMPLE_RATE_HZ)}</span>)}
        </div>
      </div>
    </div>
  );
}

/** Channel names beside the strips (pulled up into the gutter). */
function LaneLabels({ lanes }) {
  return (
    <div aria-hidden="true" className="relative h-0">
      <div className="absolute bottom-px left-0 w-16 py-0.5 pr-2 text-right text-[11px] text-amber-300">
        {lanes.map((l) => <div key={l} style={{ height: LANE_H, lineHeight: `${LANE_H}px` }}>D{l}</div>)}
      </div>
    </div>
  );
}

/** The whole buffer at a glance; click to centre the view there. */
export function Overview({ ring, from, to, onCentre }) {
  const oldest = ring.oldest;
  const held = ring.total - oldest;
  const env = envelope(ring, oldest, ring.total, Math.min(500, held));
  const axis = currentAxis(ring.max, true);
  const paths = tracePaths(env, axis, W, 40);
  return (
    <div className="flex items-center">
      <span className={`${GUTTER} text-[11px] text-slate-300`}>buffer</span>
      <button
        type="button"
        aria-label="Capture overview: click to move the view"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onCentre(oldest + ((e.clientX - r.left) / Math.max(1, r.width)) * held);
        }}
        className="relative min-w-0 flex-1 overflow-hidden rounded-md border border-slate-700 bg-slate-950"
      >
        <svg viewBox={`0 0 ${W} 40`} preserveAspectRatio="none" className="block h-7 w-full" aria-hidden="true">
          <path d={paths.band} className="fill-orange-400/50" />
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-y-0 border border-slate-100 bg-slate-100/15"
          style={{ left: `${((from - oldest) / held) * 100}%`, width: `${Math.max(0.3, ((to - from) / held) * 100)}%` }}
        />
      </button>
    </div>
  );
}

const ROWS = [
  ['Average', (s) => fmtCurrent(s.avgUa)],
  ['Max', (s) => fmtCurrent(s.maxUa)],
  ['Min', (s) => fmtCurrent(s.minUa)],
  ['Time', (s) => (s.samples ? fmtTime(s.durationS) : '—')],
  ['Charge', (s) => fmtCharge(s.chargeUc)],
  ['Energy', (s) => fmtEnergy(s.energyUj)],
];

/** Window, selection and whole-capture figures side by side. */
export function StatsTable({ columns }) {
  return (
    <div className="shrink-0 overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-700">
            <th scope="col" className="w-16 px-2 py-1 text-left"><span className="sr-only">Figure</span></th>
            {columns.map((c) => (
              <th key={c.id} scope="col" data-testid={`ppk2-${c.id}-stats`} className="px-2 py-1 text-right align-bottom text-[11px] font-bold uppercase tracking-wider text-slate-100">
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, get]) => (
            <tr key={label} className="border-b border-slate-800/70 even:bg-slate-900/40">
              <th scope="row" className="px-2 py-0.5 text-left font-normal text-slate-300">{label}</th>
              {columns.map((c) => (
                <td key={c.id} className={`px-2 py-0.5 text-right tabular-nums text-slate-100 ${label === 'Average' ? 'text-sm font-bold text-orange-300' : ''}`}>
                  {c.stats ? get(c.stats) : '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
