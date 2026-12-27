// A generic controller outline drawn for this tool. Keys are labelled with their
// Gamepad API index; no console maker's shapes or glyphs.
import React from 'react';

// index: [x, y, radius] for round keys
const ROUND = {
  0: [330, 128, 13], 1: [356, 104, 13], 2: [304, 104, 13], 3: [330, 80, 13],
  16: [220, 82, 12], 8: [188, 104, 9], 9: [252, 104, 9],
};
const DPAD = { 12: [99, 72, 22, 24], 13: [99, 118, 22, 24], 14: [74, 96, 24, 22], 15: [122, 96, 24, 22] };
const STICKS = [[160, 162, 0, 10], [280, 162, 2, 11]];

export default function ControllerDiagram({ buttons = [], axes = [], tested = [] }) {
  const state = (i) => {
    const b = buttons[i];
    const lit = !!b && (b.pressed || b.value > 0.05);
    const seen = tested.includes(i);
    return {
      lit,
      shape: lit ? 'fill-emerald-400 stroke-emerald-200' : seen ? 'fill-emerald-500/20 stroke-emerald-400' : 'fill-slate-900 stroke-slate-500',
      text: lit ? 'fill-slate-950' : 'fill-slate-200',
      name: `button ${i}: ${lit ? 'pressed' : seen ? 'tested' : 'not pressed'}`,
    };
  };
  const num = (i, x, y, cls) => <text x={x} y={y + 4} textAnchor="middle" className={`text-[11px] font-bold ${cls}`}>{i}</text>;
  const round = (i, [x, y, r]) => {
    const s = state(i);
    return (
      <g key={i} data-button={i} data-lit={s.lit || undefined} aria-label={s.name}>
        <circle cx={x} cy={y} r={r} strokeWidth="1.5" className={s.shape} />
        {num(i, x, y, s.text)}
      </g>
    );
  };
  const rect = (i, x, y, w, h) => {
    const s = state(i);
    return (
      <g key={i} data-button={i} data-lit={s.lit || undefined} aria-label={s.name}>
        <rect x={x} y={y} width={w} height={h} rx="4" strokeWidth="1.5" className={s.shape} />
        {num(i, x + w / 2, y + h / 2, s.text)}
      </g>
    );
  };
  const trigger = (i, x) => {
    const v = buttons[i]?.value ?? 0;
    return (
      <g key={i} aria-label={`button ${i}: trigger ${Math.round(v * 100)} percent`}>
        <rect x={x} y="2" width="72" height="18" rx="4" strokeWidth="1.5" className={tested.includes(i) ? 'fill-slate-900 stroke-emerald-400' : 'fill-slate-900 stroke-slate-500'} />
        <rect x={x + 1} y="3" width={70 * v} height="16" rx="3" className="fill-emerald-500/70" />
        <text x={x + 36} y="15" textAnchor="middle" className="fill-slate-100 text-[11px] font-bold">{i}: {Math.round(v * 100)}%</text>
      </g>
    );
  };

  return (
    <svg viewBox="0 0 440 250" className="mx-auto block w-full max-w-[560px]" role="img" aria-label="Controller diagram">
      <path
        d="M112 46 H328 C374 46 398 68 410 112 L428 190 C438 236 396 258 370 228 L326 196 H114 L70 228 C44 258 2 236 12 190 L30 112 C42 68 66 46 112 46 Z"
        strokeWidth="2"
        className="fill-slate-900/60 stroke-slate-600"
      />
      {trigger(6, 80)}
      {trigger(7, 288)}
      {rect(4, 74, 25, 84, 16)}
      {rect(5, 282, 25, 84, 16)}
      {Object.entries(ROUND).map(([i, at]) => round(Number(i), at))}
      {Object.entries(DPAD).map(([i, [x, y, w, h]]) => rect(Number(i), x, y, w, h))}
      {STICKS.map(([x, y, axis, press]) => {
        const s = state(press);
        return (
          <g key={press} data-button={press} data-lit={s.lit || undefined} aria-label={s.name}>
            <circle cx={x} cy={y} r="27" strokeWidth="1.5" className="fill-slate-950 stroke-slate-500" />
            <circle cx={x + (axes[axis] ?? 0) * 12} cy={y + (axes[axis + 1] ?? 0) * 12} r="15" strokeWidth="1.5" className={s.shape} />
            {num(press, x + (axes[axis] ?? 0) * 12, y + (axes[axis + 1] ?? 0) * 12, s.text)}
          </g>
        );
      })}
    </svg>
  );
}
