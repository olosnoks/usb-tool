import React, { useState } from 'react';

/** Schematics and charts for the Electronics Calculators. Ink is currentColor so it follows the theme. */

export function Drawing({ w = 420, h = 180, label, children }) {
  return (
    <div className="max-w-full overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="block w-full min-w-[320px] text-slate-300" style={{ maxWidth: w * 1.25 }} fontSize="12" fontFamily="inherit">
        {children}
      </svg>
    </div>
  );
}

const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };

export const Wire = ({ d }) => <path d={d} {...stroke} />;
export const Dot = ({ x, y }) => <circle cx={x} cy={y} r="3" fill="currentColor" />;
export const Term = ({ x, y }) => <circle cx={x} cy={y} r="3.5" {...stroke} />;
export const Gnd = ({ x, y }) => <path d={`M${x} ${y}v6 M${x - 10} ${y + 6}h20 M${x - 6} ${y + 10}h12 M${x - 2} ${y + 14}h4`} {...stroke} />;
export const Txt = ({ x, y, children, anchor = 'start', strong, className }) => (
  <text x={x} y={y} textAnchor={anchor} fill="currentColor" fontWeight={strong ? 700 : 400} className={className || (strong ? 'text-slate-50' : '')}>{children}</text>
);

/** Resistor from (x, y) running 50 units down (vertical) or right. */
export function Res({ x, y, vertical }) {
  return vertical
    ? <path d={`M${x} ${y}v8l7 3l-14 6l14 6l-14 6l14 6l-7 3v12`} {...stroke} />
    : <path d={`M${x} ${y}h8l3 -7l6 14l6 -14l6 14l6 -14l3 7h12`} {...stroke} />;
}

/** Vertical capacitor, 50 units tall. */
export const Cap = ({ x, y }) => <path d={`M${x} ${y}v21 M${x - 12} ${y + 21}h24 M${x - 12} ${y + 29}h24 M${x} ${y + 29}v21`} {...stroke} />;
/** Horizontal inductor, 50 units wide. */
export const Ind = ({ x, y }) => <path d={`M${x} ${y}h9a4 5 0 0 1 8 0a4 5 0 0 1 8 0a4 5 0 0 1 8 0a4 5 0 0 1 8 0h9`} {...stroke} />;

export const Box = ({ x, y, w, h, children }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="4" {...stroke} />
    <Txt x={x + w / 2} y={y + h / 2 + 4} anchor="middle" strong>{children}</Txt>
  </g>
);

const CW = 520;
const CH = 210;
const PAD = { l: 82, r: 14, t: 12, b: 36 };

/**
 * One series, one y axis. points: [[x, y]]. Hover (or focus) reads the nearest point.
 * marker: { x, y, label } marks the current inputs.
 */
export function LineChart({ points, xLabel, yLabel, xFmt, yFmt, logX = false, marker, label }) {
  const [hover, setHover] = useState(null);
  const pts = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (pts.length < 2) return null;
  const tx = logX ? Math.log10 : (v) => v;
  const xs = pts.map(([x]) => tx(x));
  const x0 = Math.min(...xs); const x1 = Math.max(...xs);
  const y1 = Math.max(...pts.map(([, y]) => y), marker?.y ?? 0) * 1.05 || 1;
  const sx = (x) => PAD.l + ((tx(x) - x0) / (x1 - x0 || 1)) * (CW - PAD.l - PAD.r);
  const sy = (y) => CH - PAD.b - (y / y1) * (CH - PAD.t - PAD.b);
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * CW;
    setHover(pts.reduce((best, p) => (Math.abs(sx(p[0]) - px) < Math.abs(sx(best[0]) - px) ? p : best)));
  };
  const xTick = (f) => (logX ? 10 ** (x0 + f * (x1 - x0)) : x0 + f * (x1 - x0));
  return (
    <div className="max-w-full overflow-x-auto">
      <svg viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label={label} className="block w-full min-w-[420px] text-slate-300" style={{ maxWidth: CW * 1.25 }} fontSize="12" onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <path d={`M${PAD.l} ${sy(f * y1)}H${CW - PAD.r}`} stroke="currentColor" strokeOpacity="0.25" />
            <text x={PAD.l - 6} y={sy(f * y1) + 4} textAnchor="end" fill="currentColor">{yFmt(f * y1)}</text>
            <text x={PAD.l + f * (CW - PAD.l - PAD.r)} y={CH - PAD.b + 15} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} fill="currentColor">{xFmt(xTick(f))}</text>
          </g>
        ))}
        <text x={(CW + PAD.l) / 2} y={CH - 4} textAnchor="middle" fill="currentColor">{xLabel}</text>
        <text transform={`translate(11 ${(CH - PAD.b) / 2}) rotate(-90)`} textAnchor="middle" fill="currentColor">{yLabel}</text>
        <path className="text-teal-400" d={pts.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join('')} fill="none" stroke="currentColor" strokeWidth="2" />
        {marker && Number.isFinite(marker.x) && tx(marker.x) >= x0 && tx(marker.x) <= x1 && (
          <g className="text-slate-100">
            <path d={`M${sx(marker.x)} ${PAD.t}V${CH - PAD.b}`} stroke="currentColor" strokeDasharray="4 3" strokeOpacity="0.6" />
            <circle cx={sx(marker.x)} cy={sy(marker.y)} r="4.5" fill="currentColor" />
            <text x={sx(marker.x) + (sx(marker.x) > CW / 2 ? -8 : 8)} y={PAD.t + 10} textAnchor={sx(marker.x) > CW / 2 ? 'end' : 'start'} fill="currentColor">{marker.label}</text>
          </g>
        )}
        {hover && (
          <g className="text-teal-200">
            <circle cx={sx(hover[0])} cy={sy(hover[1])} r="4" fill="none" stroke="currentColor" strokeWidth="2" />
            <text x={CW - PAD.r} y={CH - PAD.b - 8} textAnchor="end" fill="currentColor" fontSize="12">{`${xFmt(hover[0])} → ${yFmt(hover[1])}`}</text>
          </g>
        )}
      </svg>
    </div>
  );
}

const BAR_TONE = { ok: 'text-emerald-400', marginal: 'text-amber-400', bad: 'text-rose-400' };

/** Signed UART error per standard baud, with the ±2 % and ±3.5 % limits. Bars past ±6 % are cut off and marked. */
export function ErrorBars({ rows }) {
  const W = 520; const H = 190; const mid = 86; const scale = 11; const step = (W - 46) / rows.length;
  return (
    <Drawing w={W} h={H} label="Baud error for each standard rate">
      {[3.5, 2, 0, -2, -3.5].map((v) => (
        <g key={v}>
          <path d={`M40 ${mid - v * scale}H${W}`} stroke="currentColor" strokeOpacity={v === 0 ? 0.8 : 0.3} strokeDasharray={v === 0 ? undefined : '4 3'} />
          <Txt x={36} y={mid - v * scale + 4} anchor="end">{v > 0 ? `+${v}` : v}</Txt>
        </g>
      ))}
      {rows.map((r, i) => {
        const x = 46 + i * step;
        const e = r.cell ? Math.max(-6, Math.min(6, r.cell.errorPct)) : 0;
        const tall = Math.max(2, Math.abs(e) * scale);
        return (
          <g key={r.baud}>
            {r.cell
              ? <rect className={BAR_TONE[r.cell.status]} x={x} y={e >= 0 ? mid - tall : mid} width={step - 8} height={tall} rx="2" fill="currentColor"><title>{`${r.baud}: ${r.cell.errorPct.toFixed(2)} %`}</title></rect>
              : <Txt x={x + (step - 8) / 2} y={mid - 4} anchor="middle">n/a</Txt>}
            {r.cell && Math.abs(r.cell.errorPct) > 6 && <Txt x={x + (step - 8) / 2} y={e > 0 ? mid - tall - 3 : mid + tall + 11} anchor="middle">{e > 0 ? '▲' : '▼'}</Txt>}
            <text transform={`translate(${x + step / 2} ${H - 28}) rotate(-40)`} textAnchor="end" fill="currentColor" fontSize="11">{r.baud}</text>
          </g>
        );
      })}
    </Drawing>
  );
}

// Physical paint colours of the bands: these are data, not theme colours.
export const BAND_HEX = {
  black: '#111111', brown: '#7a4a21', red: '#d32f2f', orange: '#f57c00', yellow: '#fdd835', green: '#2e7d32',
  blue: '#1e63c6', violet: '#7b3fbf', grey: '#8d8d8d', white: '#f5f5f5', gold: '#c9a227', silver: '#c4c9cf',
};

export function ResistorBody({ bands }) {
  const xs = bands.length === 4 ? [112, 148, 184, 284] : bands.length === 5 ? [108, 140, 172, 204, 290] : [104, 134, 164, 194, 262, 298];
  return (
    <Drawing w={440} h={130} label={`Resistor with bands ${bands.join(', ')}`}>
      <Wire d="M10 52H80 M360 52H430" />
      <rect x="80" y="18" width="280" height="68" rx="26" fill="#d9c39a" stroke="currentColor" strokeWidth="1.5" />
      {bands.map((c, i) => (
        <g key={i}>
          <rect x={xs[i]} y="18" width="18" height="68" fill={BAND_HEX[c]} stroke="#000" strokeOpacity="0.35" />
          <Txt x={xs[i] + 9} y={i % 2 ? 118 : 103} anchor="middle">{c}</Txt>
        </g>
      ))}
    </Drawing>
  );
}
