import React from 'react';
import {
  bucketSeries, lowerBound, rowNearest, formatElapsed, guessChargingProtocol, ALARM_RULES,
} from '../../utils/usbPowerMeter';

export const fmt = (v, digits) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '--');

// One colour per quantity, used by the digits, the traces and the tables.
export const TRACE = {
  volts: { text: 'text-amber-300', on: 'border-amber-500/50 bg-amber-500/15 text-amber-200' },
  amps: { text: 'text-sky-300', on: 'border-sky-500/50 bg-sky-500/15 text-sky-200' },
  watts: { text: 'text-rose-300', on: 'border-rose-500/50 bg-rose-500/15 text-rose-200' },
  tempC: { text: 'text-emerald-300', on: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
};

const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

function Big({ label, value, unit, tone, alarm }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 px-3 py-1 ${alarm ? 'bg-rose-500/20' : ''}`}>
      <span className={`${LABEL} w-14 shrink-0`}>{alarm ? `${label} !` : label}</span>
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className={`font-mono text-[2.75rem] font-bold leading-none tabular-nums ${value === '--' ? 'text-slate-600' : tone}`}>{value}</span>
        <span className="w-5 text-base font-bold text-slate-300">{unit}</span>
      </span>
    </div>
  );
}

function Cell({ label, value, unit, tone = 'text-slate-100', testid }) {
  return (
    <div className="min-w-0 px-3 py-1">
      <div className={LABEL}>{label}</div>
      <div className="flex items-baseline gap-1">
        <span data-testid={testid} className={`truncate font-mono text-lg font-bold tabular-nums ${value === '--' ? 'text-slate-600' : tone}`}>{value}</span>
        {unit && <span className="text-xs font-bold text-slate-400">{unit}</span>}
      </div>
    </div>
  );
}

/** The meter's own screen: big V / A / W, data lines, temperature and totals. */
export function MeterFace({ latest, summary, elapsedMs, activeAlarms }) {
  const alarmed = (key) => ALARM_RULES.some((r) => r.key === key && activeAlarms[r.id]);
  const reported = latest?.chargingModeName;
  const protocol = reported || guessChargingProtocol(latest || {});
  const ohms = latest?.resistanceOhms ?? (latest?.amps > 0.001 ? latest.volts / latest.amps : undefined);
  const pair = 'grid grid-cols-2 divide-x divide-slate-800';
  return (
    <div data-testid="upm-face" className="shrink-0 divide-y divide-slate-800 overflow-hidden rounded-lg border-2 border-slate-700 bg-slate-950 shadow-inner shadow-black/80">
      <Big label="Volt" value={fmt(latest?.volts, 3)} unit="V" tone={TRACE.volts.text} alarm={alarmed('volts')} />
      <Big label="Amp" value={fmt(latest?.amps, 4)} unit="A" tone={TRACE.amps.text} alarm={alarmed('amps')} />
      <Big label="Watt" value={fmt(latest?.watts, 3)} unit="W" tone={TRACE.watts.text} alarm={alarmed('watts')} />
      <div className={pair}>
        <Cell label="D+" value={fmt(latest?.dPlus, 2)} unit="V" />
        <Cell label="D-" value={fmt(latest?.dMinus, 2)} unit="V" />
      </div>
      <div className="px-3 py-1">
        <div className={LABEL}>{reported ? 'Charging mode (meter)' : 'Protocol (guess from D+/D-)'}</div>
        <div data-testid="upm-protocol" className={`text-xs font-bold ${protocol ? 'text-slate-100' : 'text-slate-500'}`}>{protocol || '--'}</div>
      </div>
      <div className={pair}>
        <Cell label="Temp" value={fmt(latest?.tempC, 1)} unit="°C" tone={alarmed('tempC') ? 'text-rose-300' : TRACE.tempC.text} />
        <Cell label="Load" value={fmt(ohms, 1)} unit="Ω" />
      </div>
      <div className={pair}>
        <Cell label="Session mAh" testid="upm-mah" value={summary ? fmt(summary.mAh, 2) : '--'} />
        <Cell label="Session mWh" testid="upm-mwh" value={summary ? fmt(summary.mWh, 2) : '--'} />
      </div>
      <div className={pair}>
        <Cell label="Meter mAh" value={fmt(latest?.deviceMah, 2)} />
        <Cell label="Meter mWh" value={fmt(latest?.deviceMwh, 2)} />
      </div>
      <Cell label="Elapsed" testid="upm-elapsed" value={formatElapsed(elapsedMs)} />
    </div>
  );
}

const W = 1000;
const H = 100;

/** Axis range for one lane: the data range with a little headroom, never zero-height. */
function range(points, minSpan) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    if (p.min < lo) lo = p.min;
    if (p.max > hi) hi = p.max;
  }
  if (lo > hi) return [0, 1];
  const span = Math.max(hi - lo, minSpan);
  const mid = (lo + hi) / 2;
  // More headroom above than below: the lane's title sits in the top left.
  return [mid - span * 0.6, mid + span * 0.85];
}

const MIN_SPAN = { volts: 0.05, amps: 0.01, watts: 0.05, tempC: 1 };

/**
 * One lane per trace over a shared time axis. t0..t1 is the visible window,
 * cursor a time in ms. Hovering moves the cursor; a click pins it.
 */
export function TraceChart({ rows, traces, t0, t1, originMs, cursor, pinned, onCursor, onPin, limits }) {
  const from = lowerBound(rows, t0);
  const to = lowerBound(rows, t1 + 1);
  const span = t1 - t0 || 1;
  const at = cursor === null ? null : rowNearest(rows, cursor);
  const atX = at && at.tMs >= t0 && at.tMs <= t1 ? (at.tMs - t0) / span : null;
  const timeAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return t0 + Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1))) * span;
  };
  const stamp = (ms) => (span < 20000 ? `${((ms - originMs) / 1000).toFixed(2)} s` : formatElapsed(ms - originMs));
  return (
    <div data-testid="upm-chart" className="flex min-h-[15rem] flex-1 flex-col">
      <div
        className="relative flex min-h-0 flex-1 cursor-crosshair flex-col divide-y divide-slate-800 overflow-hidden rounded-md border border-slate-700 bg-slate-950"
        onPointerMove={(e) => { if (!pinned) onCursor(timeAt(e)); }}
        onPointerLeave={() => { if (!pinned) onCursor(null); }}
        onClick={(e) => onPin(timeAt(e))}
      >
        {traces.map((q) => {
          const pts = bucketSeries(rows, q.key, from, to, t0, t1);
          const [lo, hi] = range(pts, MIN_SPAN[q.key]);
          const y = (v) => H - ((v - lo) / (hi - lo)) * H;
          const line = pts.flatMap((p) => (p.min === p.max
            ? [`${(p.x * W).toFixed(1)},${y(p.min).toFixed(2)}`]
            : [`${(p.x * W).toFixed(1)},${y(p.max).toFixed(2)}`, `${(p.x * W).toFixed(1)},${y(p.min).toFixed(2)}`])).join(' ');
          const marks = ALARM_RULES.filter((r) => r.key === q.key && limits[r.id] !== '' && Number.isFinite(Number(limits[r.id])))
            .map((r) => ({ id: r.id, v: Number(limits[r.id]) })).filter((m) => m.v >= lo && m.v <= hi);
          return (
            <div key={q.key} data-lane={q.key} className={`relative min-h-[3.5rem] flex-1 ${TRACE[q.key].text}`}>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" role="img" aria-label={`${q.label} trace`}>
                <g className="text-slate-800">
                  {[0.25, 0.5, 0.75].map((f) => <line key={`h${f}`} x1="0" x2={W} y1={H * f} y2={H * f} stroke="currentColor" vectorEffect="non-scaling-stroke" />)}
                  {[0.2, 0.4, 0.6, 0.8].map((f) => <line key={`v${f}`} y1="0" y2={H} x1={W * f} x2={W * f} stroke="currentColor" vectorEffect="non-scaling-stroke" />)}
                </g>
                {marks.map((m) => <line key={m.id} x1="0" x2={W} y1={y(m.v)} y2={y(m.v)} className="text-rose-400" stroke="currentColor" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />)}
                <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="absolute left-1.5 top-0.5 rounded bg-slate-950/90 px-1 text-xs font-bold uppercase">{q.label} {q.unit}{at ? <b className="ml-2 text-slate-50">{fmt(at[q.key], q.digits)}</b> : null}</span>
              <span className="absolute right-1 top-0.5 rounded bg-slate-950/90 px-1 text-xs tabular-nums text-slate-300">{fmt(hi, q.digits)}</span>
              <span className="absolute bottom-0.5 right-1 rounded bg-slate-950/90 px-1 text-xs tabular-nums text-slate-300">{fmt(lo, q.digits)}</span>
            </div>
          );
        })}
        {atX !== null && <span aria-hidden="true" data-testid="upm-cursor" style={{ left: `${atX * 100}%` }} className={`pointer-events-none absolute inset-y-0 w-px ${pinned ? 'bg-slate-100' : 'bg-slate-400'}`} />}
      </div>
      <div className="flex shrink-0 justify-between gap-2 pt-0.5 text-xs tabular-nums text-slate-300">
        <span>{stamp(t0)}</span>
        <span className="truncate">{at ? `Cursor ${stamp(at.tMs)}${pinned ? ' (pinned, click to release)' : ''}` : 'Hover to read values, click to pin'}</span>
        <span>{stamp(t1)}</span>
      </div>
    </div>
  );
}
