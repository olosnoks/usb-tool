/** Presentational parts of the Hardware Controls front panel. No serial access here. */
import React from 'react';
import { timingSegments } from '../../utils/resetProfiles';

export const FIELD = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-orange-400';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

/** A titled zone of the faceplate: an engraved rule rather than a card. */
export function Zone({ title, aside, children, className = '' }) {
  return (
    <section className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-orange-300">{title}</h3>
        <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-slate-700" />
        {aside && <span className="text-xs text-slate-300">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

const Led = ({ on, tone = 'bg-orange-400 shadow-orange-400/80' }) => (
  <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full border ${on ? `border-transparent shadow-[0_0_10px_2px] ${tone}` : 'border-slate-500 bg-slate-800'}`} />
);

/** Lit rocker switch for an output line. `driven` is false until this app has set it. */
export function Rocker({ name, pin, role, asserted, driven, disabled, title, onSet }) {
  const state = asserted ? 'asserted' : driven ? 'released' : 'not set';
  return (
    <div className="flex min-w-0 items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={asserted}
        aria-label={`${name} (${pin})`}
        disabled={disabled}
        title={title}
        onClick={() => onSet(!asserted)}
        className="relative flex h-16 w-11 shrink-0 flex-col overflow-hidden rounded-lg border-2 border-slate-600 bg-slate-950 p-0.5 shadow-inner shadow-black/80 disabled:opacity-50"
      >
        <span className={`flex flex-1 items-center justify-center rounded-t text-xs font-black transition ${asserted ? 'bg-orange-400 text-slate-950 shadow-[0_0_14px] shadow-orange-400/70' : 'bg-slate-800 text-slate-300'}`}>I</span>
        <span className={`flex flex-1 items-center justify-center rounded-b text-xs font-black transition ${asserted ? 'bg-slate-900 text-slate-400' : 'bg-slate-700 text-slate-100'}`}>O</span>
      </button>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Led on={asserted} />
          <span className="text-lg font-black tracking-wider text-slate-50">{name}</span>
        </div>
        <div data-testid={`line-${name.toLowerCase()}`} className={`text-xs font-bold uppercase ${asserted ? 'text-orange-300' : 'text-slate-300'}`}>{state}</div>
        <div className="text-xs text-slate-400">{role}</div>
      </div>
    </div>
  );
}

/** Input line lamp. `active` null = no reading (not connected). */
export function InputLamp({ name, desc, active }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md bg-slate-950/70 px-2 py-1.5" data-testid={`lamp-${name.toLowerCase()}`}>
      <Led on={active === true} tone="bg-emerald-400 shadow-emerald-400/80" />
      <div className="min-w-0 leading-tight">
        <div className="text-sm font-black text-slate-50">{name} <span className={`text-xs ${active ? 'text-emerald-300' : 'text-slate-300'}`}>{active === null ? '--' : active ? 'ON' : 'OFF'}</span></div>
        <div className="truncate text-xs text-slate-400">{desc}</div>
      </div>
    </div>
  );
}

/** A platform push button in the profile bank. */
export function PlatformKey({ label, sub, selected, suggested, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex min-w-0 flex-col items-start rounded-md border-b-4 border-x border-t px-2.5 py-1.5 text-left transition active:translate-y-0.5 active:border-b-2 ${selected ? 'border-orange-400 bg-orange-500/20' : 'border-slate-700 bg-slate-800 hover:bg-slate-700'}`}
    >
      <span className="flex w-full items-center gap-2">
        <Led on={selected} />
        <span className="truncate text-sm font-black text-slate-50">{label}</span>
        {suggested && <span className="ml-auto rounded-sm bg-emerald-500/20 px-1 text-[10px] font-bold uppercase text-emerald-300">suggested</span>}
      </span>
      <span className="text-xs text-slate-300">{sub}</span>
    </button>
  );
}

/** Slider with a display-size value. */
export function Knob({ label, value, min, max, step, onChange, disabled, note }) {
  return (
    <label className={`flex min-w-0 flex-col ${disabled ? 'opacity-60' : ''}`}>
      <span className="flex items-baseline justify-between gap-2">
        <span className={LABEL}>{label}</span>
        <span className="text-2xl font-black tabular-nums text-orange-300">{value}<span className="ml-1 text-xs text-slate-300">ms</span></span>
      </span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="w-full cursor-pointer accent-orange-400" />
      <span className="text-xs text-slate-400">{note || `${min} to ${max} ms`}</span>
    </label>
  );
}

const Y = { high: 6, low: 30, unknown: 18 };
// Asserted draws the pin LOW on a typical USB-UART adapter.
const levelY = (v) => (v === null ? Y.unknown : v ? Y.low : Y.high);

/**
 * DTR and RTS pin levels through a sequence. Column width follows the hold time,
 * with a floor so zero-length steps stay visible.
 */
export function TimingDiagram({ steps, names = ['DTR', 'RTS'], captions, measured }) {
  const segs = timingSegments(steps);
  const total = segs.reduce((n, s) => n + s.waitMs, 0);
  const floor = Math.max(30, total * 0.18);
  const cols = [{ dtr: null, rts: null, lead: true }, ...segs];
  const widths = cols.map((c) => (c.lead ? floor : Math.max(c.waitMs, floor)));
  const sum = widths.reduce((a, b) => a + b, 0);
  const xs = widths.reduce((acc, w) => [...acc, acc[acc.length - 1] + (w / sum) * 1000], [0]);
  const path = (key) => cols.map((c, i) => `${i ? 'L' : 'M'}${xs[i]} ${levelY(c[key])} L${xs[i + 1]} ${levelY(c[key])}`).join(' ');
  return (
    <div data-testid="timing-diagram" className="min-w-0 rounded-md border border-slate-700 bg-slate-950 p-2">
      {['dtr', 'rts'].map((key, lane) => (
        <div key={key} className="flex items-stretch gap-2">
          <div className="flex w-16 shrink-0 @sm:w-24 flex-col justify-center text-xs leading-tight">
            <span className={`font-black ${lane ? 'text-sky-300' : 'text-orange-300'}`}>{names[lane]}</span>
          </div>
          <svg viewBox="0 0 1000 36" preserveAspectRatio="none" role="img" aria-label={`${names[lane]} waveform`} className={`h-10 min-w-0 flex-1 ${lane ? 'text-sky-300' : 'text-orange-300'}`}>
            {xs.slice(1, -1).map((x, i) => <line key={i} x1={x} x2={x} y1="0" y2="36" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />)}
            <path d={path(key)} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      ))}
      <div className="flex gap-2">
        <span className="w-16 shrink-0 @sm:w-24 text-xs text-slate-400">high / low</span>
        <div className="flex min-w-0 flex-1">
          {cols.map((c, i) => (
            <div key={i} style={{ width: `${(widths[i] / sum) * 100}%` }} className="min-w-0 overflow-hidden text-center text-xs leading-tight">
              <div className="truncate font-bold text-slate-100">{c.lead ? 'start' : `${c.waitMs} ms`}</div>
              <div className="truncate text-slate-300">{c.lead ? 'as is' : captions?.[i - 1] || `step ${i}`}</div>
              {!c.lead && measured?.[i - 1] && <div className="truncate text-emerald-300">got {measured[i - 1].actualMs}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
