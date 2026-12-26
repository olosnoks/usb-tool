import React from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { DataTable } from '../../common/product';
import { commandTree } from '../../../utils/usbtmcCommandTree';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-amber-400 disabled:opacity-50';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
/** A front-panel key. */
export const KEY = 'inline-flex min-h-[28px] items-center justify-center gap-1.5 whitespace-nowrap rounded border border-b-2 border-slate-600 bg-slate-800 px-2 py-0.5 text-xs font-bold uppercase text-slate-100 hover:border-amber-400 active:translate-y-px disabled:pointer-events-none disabled:opacity-40';
export const SECTION = 'border-b border-slate-800 bg-slate-900/70 px-2 py-1 text-xs font-bold uppercase tracking-wider text-amber-300';

/** Trace colours as text classes; SVG strokes use currentColor. */
export const CH_TEXT = ['text-amber-300', 'text-cyan-300', 'text-pink-300', 'text-sky-300'];

export function si(v, unit = '') {
  if (v === null || v === undefined || Number.isNaN(v)) return '--';
  if (!Number.isFinite(v)) return 'OVERLOAD';
  const a = Math.abs(v);
  if (a < 1e-10) return `0 ${unit}`.trim(); // floating-point residue, not a reading
  const [div, p] = a >= 1e9 ? [1e9, 'G'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'k'] : a >= 1 || a === 0 ? [1, ''] : a >= 1e-3 ? [1e-3, 'm'] : a >= 1e-6 ? [1e-6, 'µ'] : [1e-9, 'n'];
  return `${Number((v / div).toPrecision(5))} ${p}${unit}`.trim();
}

/** The next 1-2-5 step at or above `x`. */
export function niceStep(x) {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const mag = 10 ** Math.floor(Math.log10(x));
  return mag * ([1, 2, 5, 10].find((m) => m * mag >= x * 0.999) || 10);
}

const polyline = (xs, ys, px, py, width) => {
  // About two points per pixel column, so long records still draw fast.
  const step = Math.max(1, Math.floor(ys.length / (width * 2)));
  let d = '';
  for (let i = 0; i < ys.length; i += step) {
    if (Number.isFinite(ys[i])) d += `${d ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(ys[i]).toFixed(1)}`;
  }
  return d;
};

/** 10 x 8 division scope screen. traces: [{ ch, xs, ys }]; all share one V/div. */
export function Graticule({ traces }) {
  const W = 1000;
  const H = 400;
  let lo = Infinity;
  let hi = -Infinity;
  for (const t of traces) for (const y of t.ys) if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const has = traces.length > 0 && Number.isFinite(lo);
  const vdiv = has ? niceStep((hi - lo) / 7) : 1;
  const centre = has ? Math.round((hi + lo) / 2 / vdiv) * vdiv : 0;
  const x0 = has ? Math.min(...traces.map((t) => t.xs[0])) : 0;
  // The record ends one sample interval after its last point.
  const x1 = has ? Math.max(...traces.map((t) => t.xs[t.xs.length - 1] + (t.xs.length > 1 ? t.xs[1] - t.xs[0] : 0))) : 1;
  const px = (x) => ((x - x0) / (x1 - x0 || 1)) * W;
  const py = (y) => H / 2 - ((y - centre) / vdiv) * (H / 8);
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-lg border-2 border-slate-700 bg-slate-950">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-slate-800 px-2 py-1 text-xs text-slate-300">
        <span className="font-bold text-amber-300">{has ? 'WAVEFORM' : 'NO TRACE'}</span>
        <span>Display <b className="text-slate-100">{has ? si(vdiv, 'V') : '--'}</b>/div</span>
        <span>Centre <b className="text-slate-100">{has ? si(centre, 'V') : '--'}</b></span>
        <span>Time <b className="text-slate-100">{has ? si((x1 - x0) / 10, 's') : '--'}</b>/div</span>
        <span className="ml-auto flex gap-3">
          {traces.map((t) => <span key={t.ch} className={`font-bold ${CH_TEXT[t.ch - 1]}`}>CH{t.ch}</span>)}
        </span>
      </div>
      <div className="relative min-h-[170px] flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" data-testid="usbtmc-graticule">
          <g className="text-slate-700" stroke="currentColor" vectorEffect="non-scaling-stroke">
            {Array.from({ length: 9 }, (_, i) => <line key={`v${i}`} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2={H} />)}
            {Array.from({ length: 7 }, (_, i) => <line key={`h${i}`} y1={(i + 1) * 50} y2={(i + 1) * 50} x1="0" x2={W} />)}
          </g>
          <g className="text-slate-500" stroke="currentColor">
            {Array.from({ length: 49 }, (_, i) => <line key={`tx${i}`} x1={(i + 1) * 20} x2={(i + 1) * 20} y1={H / 2 - 4} y2={H / 2 + 4} />)}
            {Array.from({ length: 39 }, (_, i) => <line key={`ty${i}`} y1={(i + 1) * 10} y2={(i + 1) * 10} x1={W / 2 - 4} x2={W / 2 + 4} />)}
          </g>
          {has && traces.map((t) => (
            <path key={t.ch} className={CH_TEXT[t.ch - 1]} d={polyline(t.xs, t.ys, px, py, W)} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {!has && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Press Fetch waveform to read the displayed record.</div>}
      </div>
    </div>
  );
}

/** Trend of logged readings with optional limit lines. */
export function TrendChart({ samples, unit, low, high }) {
  const W = 1000;
  const H = 240;
  const values = samples.map((s) => s.v).filter(Number.isFinite);
  const limits = [low, high].map((l) => (String(l).trim() === '' ? NaN : Number(l))).filter(Number.isFinite);
  let lo = Math.min(...values, ...limits);
  let hi = Math.max(...values, ...limits);
  if (!values.length) { lo = 0; hi = 1; }
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad; hi += pad;
  const t0 = samples[0]?.t ?? 0;
  const t1 = samples[samples.length - 1]?.t ?? 1;
  const px = (t) => ((t - t0) / (t1 - t0 || 1)) * W;
  const py = (v) => H - ((v - lo) / (hi - lo)) * H;
  return (
    <div className="flex min-h-[120px] flex-1 flex-col rounded-lg border border-slate-700 bg-slate-950">
      <div className="flex justify-between gap-2 px-2 py-0.5 text-xs text-slate-300">
        <span className="font-bold uppercase text-amber-300">Trend</span>
        <span>{values.length ? `${si(hi, unit)} top · ${si(lo, unit)} bottom` : 'no readings'}</span>
        <span>{samples.length ? `${t1.toFixed(1)} s · ${samples.length} readings` : '0 readings'}</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <g className="text-slate-800" stroke="currentColor">
            {[1, 2, 3].map((i) => <line key={i} x1="0" x2={W} y1={(H / 4) * i} y2={(H / 4) * i} />)}
            {Array.from({ length: 9 }, (_, i) => <line key={`v${i}`} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2={H} />)}
          </g>
          {limits.map((l, i) => <line key={i} className="text-rose-400" stroke="currentColor" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" x1="0" x2={W} y1={py(l)} y2={py(l)} />)}
          {values.length > 0 && (
            <path className="text-amber-300" d={polyline(samples.map((s) => s.t), samples.map((s) => s.v), px, py, W)} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
      </div>
    </div>
  );
}

/** Left-hand palette of SCPI commands for the detected instrument class. */
export function CommandTree({ profile, filter, onFilter, onPick }) {
  const groups = commandTree(profile, filter);
  return (
    <div className="flex min-h-[220px] flex-1 flex-col rounded-lg border border-slate-800 bg-slate-950/70">
      <label className="flex items-center gap-1.5 border-b border-slate-800 px-2 py-1">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <input value={filter} onChange={(e) => onFilter(e.target.value)} placeholder="Filter commands" aria-label="Filter commands" className="min-w-0 flex-1 bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-400" />
      </label>
      <div className="min-h-0 flex-1 overflow-auto" data-testid="usbtmc-tree">
        {groups.map((g) => (
          <div key={g.group}>
            <div className="sticky top-0 flex items-center gap-1 bg-slate-900 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-300">
              <ChevronDown className="h-3 w-3" aria-hidden="true" /> {g.group}
            </div>
            {g.items.map((i) => (
              <button key={i.cmd} type="button" onClick={() => onPick(i.cmd)} className="block w-full border-l-2 border-transparent py-0.5 pl-4 pr-2 text-left hover:border-amber-400 hover:bg-slate-800">
                <span className="block break-all text-xs font-bold text-slate-100">{i.cmd}</span>
                <span className="block text-xs text-slate-400">{i.help}</span>
              </button>
            ))}
          </div>
        ))}
        {!groups.length && <div className="px-2 py-3 text-xs text-slate-300">No command matches. Type it on the command line.</div>}
      </div>
    </div>
  );
}

const DIRS = {
  out: { mark: '»', name: 'sent', text: 'text-amber-300' },
  in: { mark: '«', name: 'reply', text: 'text-emerald-300' },
  err: { mark: '✗', name: 'error', text: 'text-rose-300' }
};

/** The console transcript (compact) used on the console page. */
export function Transcript({ log }) {
  const end = React.useRef(null);
  React.useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [log]);
  return (
    <div className="min-h-[120px] flex-1 overflow-auto rounded-lg border border-slate-800 bg-slate-950 px-2 py-1" data-testid="usbtmc-transcript">
      {!log.length && <p className="text-slate-300">No exchanges yet. Pick a command on the left or type one below.</p>}
      {log.map((e) => (
        <div key={e.id} className="flex gap-2">
          <span className="shrink-0 text-slate-400">{e.ts}</span>
          <span className={`shrink-0 font-bold ${DIRS[e.dir].text}`}>{DIRS[e.dir].mark}</span>
          <span className={`whitespace-pre-wrap break-all ${e.dir === 'err' ? 'text-rose-300' : 'text-slate-100'}`}>{e.text}</span>
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

/** The full transfer log as a table. */
export function TransferLog({ log }) {
  const columns = [
    { key: 'id', label: '#', width: 48, align: 'right' },
    { key: 'ts', label: 'Time', width: 100 },
    { key: 'dir', label: 'Dir', width: 70, render: (e) => <span className={`font-bold ${DIRS[e.dir].text}`}>{DIRS[e.dir].mark} {DIRS[e.dir].name}</span> },
    { key: 'bytes', label: 'Chars', width: 60, align: 'right' },
    { key: 'ms', label: 'ms', width: 56, align: 'right', render: (e) => e.ms ?? '' },
    { key: 'text', label: 'Data', render: (e) => <span className="whitespace-pre-wrap break-all">{e.text}</span> }
  ];
  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-800 bg-slate-950">
      <DataTable dense columns={columns} rows={log} rowKey="id" empty="No transfers yet." />
    </div>
  );
}
