import React, { useMemo } from 'react';
import { DataTable } from '../common/product';
import { parseToolpath, pathData } from '../../utils/gcodeSenderToolpath';

export const KEY = 'inline-flex min-h-[28px] min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold uppercase tracking-wide text-slate-100 transition hover:border-teal-500/60 hover:text-teal-200 active:scale-95 disabled:pointer-events-none disabled:opacity-40';
export const KEY_PRIMARY = 'inline-flex min-h-[28px] min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-teal-400 px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-950 transition hover:bg-teal-300 active:scale-95 disabled:pointer-events-none disabled:opacity-40';
export const INPUT = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 disabled:opacity-40';

/** A titled pane separated by rules rather than another card. */
export function Pane({ title, extra, className = '', children }) {
  return (
    <section className={`flex min-w-0 flex-col border-t-2 border-slate-700 bg-slate-950/70 ${className}`}>
      <header className="flex min-h-[30px] flex-wrap items-center justify-between gap-2 px-2 py-1">
        <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-teal-300">{title}</h3>
        {extra && <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">{extra}</div>}
      </header>
      {children}
    </section>
  );
}

/** One axis of the digital readout: work position large, machine position under it. */
export function AxisReadout({ axis, value, machine, action }) {
  const known = Number.isFinite(value);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 shadow-inner shadow-black/60">
      <span className="font-display text-2xl font-bold text-teal-300">{axis}</span>
      <div className="min-w-0 flex-1 text-right">
        <div data-testid={`dro-${axis}`} className={`font-mono text-2xl font-bold tabular-nums leading-tight @lg:text-3xl ${known ? 'text-slate-50' : 'text-slate-700'}`}>
          {known ? value.toFixed(3) : '---.---'}
        </div>
        <div className="truncate text-xs tabular-nums text-slate-300">
          {Number.isFinite(machine) ? `MPos ${machine.toFixed(3)}` : 'mm'}
        </div>
      </div>
      {action}
    </div>
  );
}

const niceStep = (span) => {
  const raw = span / 6 || 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
};

const gridLines = (min, max, step) => {
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max && out.length < 60; v += step) out.push(+v.toFixed(6));
  return out;
};

const fmtMin = (m) => (m < 1 ? `${Math.max(1, Math.round(m * 60))} s` : `${Math.floor(m)} min ${Math.round((m % 1) * 60)} s`);

/** Top-down (XY) drawing of the loaded file; lines already acknowledged are drawn bright. */
export function Toolpath({ commands, done = 0, tool }) {
  const path = useMemo(() => parseToolpath(commands), [commands]);
  const rapid = useMemo(() => pathData(path.segments, (s) => s.rapid), [path]);
  const cut = useMemo(() => pathData(path.segments, (s) => !s.rapid), [path]);
  // Redraw the finished part in steps, so a very large file stays responsive.
  const chunk = Math.max(1, Math.floor(commands.length / 200));
  const drawn = Math.floor(done / chunk) * chunk;
  const finished = useMemo(() => pathData(path.segments, (s) => !s.rapid && s.line < drawn), [path, drawn]);

  if (!path.viewBounds) {
    return <p className="p-3 text-xs text-slate-300">This file has no X/Y moves to draw.</p>;
  }
  const { minX, minY, maxX, maxY } = path.viewBounds;
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const pad = span * 0.08;
  const box = { x0: minX - pad, y0: minY - pad, x1: maxX + pad, y1: maxY + pad };
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const step = niceStep(span);
  const size = path.bounds;
  return (
    <div className="flex min-w-0 flex-col">
      {/* SVG y grows downwards and G-code y grows upwards, hence the flip. */}
      <svg
        data-testid="toolpath"
        role="img"
        aria-label="Toolpath preview, top view"
        viewBox={`${box.x0} ${-box.y1} ${w} ${h}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-64 w-full bg-slate-950"
      >
        <g transform="scale(1,-1)" fill="none" strokeLinecap="round">
          <g className="text-slate-800" stroke="currentColor">
            {gridLines(box.x0 - w, box.x1 + w, step).map((v) => <line key={`x${v}`} x1={v} x2={v} y1={box.y0 - h} y2={box.y1 + h} vectorEffect="non-scaling-stroke" />)}
            {gridLines(box.y0 - h, box.y1 + h, step).map((v) => <line key={`y${v}`} y1={v} y2={v} x1={box.x0 - w} x2={box.x1 + w} vectorEffect="non-scaling-stroke" />)}
          </g>
          <line x1="0" x2={span * 0.1} y1="0" y2="0" stroke="currentColor" className="text-rose-400" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <line x1="0" x2="0" y1="0" y2={span * 0.1} stroke="currentColor" className="text-emerald-400" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <path d={rapid} stroke="currentColor" className="text-amber-500/60" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <path d={cut} stroke="currentColor" className="text-slate-400" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <path d={finished} stroke="currentColor" className="text-teal-300" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          {tool && Number.isFinite(tool[0]) && Number.isFinite(tool[1]) && (
            <g className="text-rose-300" stroke="currentColor">
              <circle cx={tool[0]} cy={tool[1]} r={span * 0.018} strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <circle cx={tool[0]} cy={tool[1]} r={span * 0.004} fill="currentColor" />
            </g>
          )}
        </g>
      </svg>
      <dl className="flex flex-wrap gap-x-4 gap-y-0.5 border-t border-slate-800 px-2 py-1 text-xs text-slate-100">
        {size && <div className="flex gap-1"><dt className="text-slate-300">Size X×Y</dt><dd>{(size.maxX - size.minX).toFixed(1)} × {(size.maxY - size.minY).toFixed(1)} mm</dd></div>}
        {size && <div className="flex gap-1"><dt className="text-slate-300">X</dt><dd>{size.minX.toFixed(1)} to {size.maxX.toFixed(1)}</dd></div>}
        {size && <div className="flex gap-1"><dt className="text-slate-300">Y</dt><dd>{size.minY.toFixed(1)} to {size.maxY.toFixed(1)}</dd></div>}
        {path.zRange && <div className="flex gap-1"><dt className="text-slate-300">Z</dt><dd>{path.zRange[0].toFixed(1)} to {path.zRange[1].toFixed(1)}</dd></div>}
        {path.minutes && <div className="flex gap-1"><dt className="text-slate-300">Feed moves at least</dt><dd>{fmtMin(path.minutes)}</dd></div>}
        {path.truncated && <div className="text-amber-300">Preview cut off: very large file.</div>}
      </dl>
    </div>
  );
}

const WINDOW = 300;

/** The loaded commands, with the next unacknowledged one highlighted. */
export function ProgramList({ commands, done, running }) {
  const start = running ? Math.max(0, done - 3) : 0;
  const rows = commands.slice(start, start + WINDOW).map((text, i) => ({ n: start + i, text }));
  return (
    <>
      <DataTable
        dense
        maxHeight="14rem"
        rowKey="n"
        selectedKey={running ? done : undefined}
        columns={[
          { key: 'n', label: 'Line', width: '3.5rem', align: 'right', render: (r) => r.n + 1 },
          { key: 'text', label: 'Command', render: (r) => <span className={running && r.n < done ? 'text-slate-400' : 'text-slate-100'}>{r.text}</span> },
        ]}
        rows={rows}
        empty="Load a .gcode or .nc file to list its commands."
      />
      {commands.length > rows.length && (
        <p className="px-2 py-1 text-xs text-slate-300">Showing lines {start + 1} to {start + rows.length} of {commands.length}.</p>
      )}
    </>
  );
}

const CHART_WINDOW_S = 300;

/** Small SVG line chart of temperature samples (only real reported values are drawn). */
export function TempChart({ history }) {
  const W = 600;
  const H = 120;
  if (history.length < 2) {
    return <div className="flex h-28 items-center justify-center border border-slate-800 bg-slate-950 text-xs text-slate-300">Waiting for temperature reports...</div>;
  }
  const tEnd = history[history.length - 1].t;
  const tStart = Math.max(0, tEnd - CHART_WINDOW_S);
  const visible = history.filter((s) => s.t >= tStart);
  const values = visible.flatMap((s) => [s.hotend, s.hotendTarget, s.bed, s.bedTarget]).filter((v) => Number.isFinite(v));
  const yMax = Math.max(50, ...values) * 1.08;
  const x = (t) => ((t - tStart) / Math.max(1, tEnd - tStart)) * W;
  const y = (v) => H - (v / yMax) * H;
  const line = (key) => {
    let d = '';
    for (const s of visible) {
      if (Number.isFinite(s[key])) d += `${d ? 'L' : 'M'}${x(s.t).toFixed(1)},${y(s[key]).toFixed(1)}`;
    }
    return d;
  };
  const trace = (key, colour, dashed) => (
    <path d={line(key)} fill="none" stroke="currentColor" className={colour} strokeWidth={dashed ? 1 : 2} strokeDasharray={dashed ? '4 4' : undefined} vectorEffect="non-scaling-stroke" />
  );
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-28 w-full border border-slate-800 bg-slate-950">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="currentColor" className="text-slate-800" />)}
        {trace('hotend', 'text-orange-400')}
        {trace('hotendTarget', 'text-orange-400', true)}
        {trace('bed', 'text-sky-400')}
        {trace('bedTarget', 'text-sky-400', true)}
      </svg>
      <div className="flex justify-between text-xs text-slate-300">
        <span>0 to {yMax.toFixed(0)} °C</span>
        <span><span className="text-orange-300">hotend</span> · <span className="text-sky-300">bed</span></span>
        <span>last {Math.round(tEnd - tStart)} s</span>
      </div>
    </div>
  );
}

const LOG_MARK = { tx: '>', rx: '<', err: '!', sys: '#' };
const LOG_COLOUR = { tx: 'text-teal-300', rx: 'text-slate-100', err: 'text-rose-300', sys: 'text-amber-300' };

export function ConsoleLines({ log }) {
  // column-reverse keeps the newest line in view without scripting.
  return (
    <div className="flex h-56 flex-col-reverse overflow-auto border-y border-slate-800 bg-slate-950 px-2 py-1 font-mono text-xs leading-5">
      <div>
        {log.length === 0 && <div className="text-slate-300">Nothing yet. Replies from the device and what you send appear here.</div>}
        {log.map((l) => (
          <div key={l.id} className={`break-all ${LOG_COLOUR[l.dir]}`}>
            <span className="mr-2 text-slate-400">{LOG_MARK[l.dir]}</span>
            {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}
