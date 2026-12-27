import React, { useEffect, useMemo, useRef } from 'react';
import { useAccent } from '../common/product';

/** Views for the ISM decoder: waveform with overview, burst markers and cursors, and the width histogram. */

const COLS = 1000;
const MIN_SPAN = 100;

export const fmtMs = (us, d = 2) => `${(us / 1000).toFixed(d)} ms`;
export const fmtUs = (us) => (us >= 10000 ? fmtMs(us) : `${Math.round(us)} us`);
export const fmtDb = (db) => (db === null || db === undefined ? '--' : `${db.toFixed(1)} dBFS`);

/** Keep a [start, start + span) window inside the recording. */
export function clampView(view, total) {
  const span = Math.round(Math.min(Math.max(view.span, Math.min(MIN_SPAN, total)), total));
  return { span, start: Math.round(Math.min(Math.max(0, view.start), total - span)) };
}

/** Zoom by `factor` keeping the sample at `at` (0..1 across the window) in place. */
export function zoomView(view, factor, total, at = 0.5) {
  const next = clampView({ start: 0, span: view.span * factor }, total);
  return clampView({ start: view.start + at * view.span - at * next.span, span: next.span }, total);
}

/** SVG path of the min..max of `data` in each of `cols` columns. y(v) maps a value to 0..100. */
export function tracePath(data, start, span, cols, y) {
  const out = [];
  if (span <= cols * 2) {
    for (let i = start; i < Math.min(data.length, start + span); i++) {
      out.push(`${out.length ? 'L' : 'M'}${(((i - start) / span) * cols).toFixed(1)} ${y(data[i]).toFixed(1)}`);
    }
    return out.join('');
  }
  const per = span / cols;
  let lastMin = null;
  let lastMax = null;
  for (let px = 0; px < cols; px++) {
    const from = Math.floor(start + px * per);
    const to = Math.min(data.length, Math.floor(start + (px + 1) * per));
    if (from >= data.length) break;
    let mn = data[from];
    let mx = mn;
    for (let s = from + 1; s < to; s++) {
      const v = data[s];
      if (v < mn) mn = v; else if (v > mx) mx = v;
    }
    // Reach to the previous column's range so steep edges stay connected.
    const top = y(lastMin === null ? mx : Math.max(mx, lastMin));
    const bottom = y(lastMax === null ? mn : Math.min(mn, lastMax));
    lastMin = mn;
    lastMax = mx;
    out.push(`M${px + 0.5} ${top.toFixed(1)}V${Math.max(bottom, top + 0.4).toFixed(1)}`);
  }
  return out.join('');
}

const maxAbs = (a) => {
  let m = 0;
  for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; }
  return m || 1;
};

function niceStep(rangeMs) {
  const raw = rangeMs / 8;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) || 10 * mag;
}

const trace = 'fill-none stroke-current [vector-effect:non-scaling-stroke]';

/** Whole-recording strip: envelope, burst flags and the window shown below. */
export function Overview({ result, bursts, selected, view, onPan }) {
  const a = useAccent();
  const scale = useMemo(() => maxAbs(result.amp), [result]);
  const path = useMemo(() => tracePath(result.amp, 0, result.samples, COLS, (v) => 100 - (v / scale) * 96), [result, scale]);
  const pct = (us) => (us / 1e6 / result.durationS) * 100;
  const pan = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPan(((e.clientX - r.left) / r.width) * result.samples);
  };
  return (
    <div className="relative h-12 cursor-pointer rounded border border-slate-800 bg-slate-950" onClick={pan} data-testid="ism-overview">
      <svg viewBox={`0 0 ${COLS} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-slate-400" aria-hidden="true">
        <path d={path} className={trace} />
      </svg>
      {bursts.slice(0, 200).map((b) => (
        <span
          key={b.n}
          className={`absolute top-0 h-1.5 rounded-sm bg-current ${b.n === selected ? 'text-slate-50' : a.text}`}
          style={{ left: `${pct(b.startUs)}%`, width: `${Math.max(0.3, pct(b.endUs - b.startUs))}%` }}
        />
      ))}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 border-x-2 ${a.border} ${a.bg}`}
        style={{ left: `${(view.start / result.samples) * 100}%`, width: `${Math.max(0.3, (view.span / result.samples) * 100)}%` }}
      />
    </div>
  );
}

/** Amplitude (and, for FSK, discriminator) lanes with burst markers, pulse ticks and drag cursors. */
export function Waveform({ result, bursts, selected, view, onView, cursors, onCursors, onSelectBurst }) {
  const a = useAccent();
  const box = useRef(null);
  const drag = useRef(null);
  const fsk = result.mode === 'fsk';
  const total = result.samples;
  const scale = useMemo(() => maxAbs(result.amp), [result]);
  const yAmp = (v) => 100 - (v / scale) * 88;
  const amp = useMemo(() => tracePath(result.amp, view.start, view.span, COLS, yAmp), [result, view, scale]);
  const disc = useMemo(
    () => (fsk ? tracePath(result.discShown, view.start, view.span, COLS, (v) => 50 - (v / Math.PI) * 48) : ''),
    [result, view, fsk],
  );
  const msOf = (s) => (s * 1000) / result.sampleRate;
  const x = (sample) => ((sample - view.start) / view.span) * 100;
  const xUs = (us) => x((us * result.sampleRate) / 1e6);
  const visible = (l, r) => r >= 0 && l <= 100;

  let thrPath = '';
  if (result.thresholds) {
    const { thr } = result.thresholds;
    const pts = [];
    for (let i = 0; i <= 200; i++) {
      const s = view.start + (i / 200) * view.span;
      const c = Math.min(thr.length - 1, Math.floor(s / result.chunkSamples));
      pts.push(`${i ? 'L' : 'M'}${i * 5} ${yAmp(thr[c]).toFixed(1)}`);
    }
    thrPath = pts.join('');
  }

  const step = niceStep(msOf(view.span));
  const ticks = [];
  for (let t = Math.ceil(msOf(view.start) / step) * step; t <= msOf(view.start + view.span); t += step) ticks.push(t);
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;

  // Individual pulses are only worth drawing once they are wider than a hairline.
  const pulses = [];
  for (const s of result.segments) {
    const l = xUs(s.startUs);
    const w = xUs(s.startUs + s.markUs) - l;
    if (l > 100 || pulses.length > 600) break;
    if (l + w >= 0) pulses.push({ l, w, key: s.startSample });
  }

  const sampleAt = (e) => {
    const r = box.current.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    return Math.round(view.start + f * view.span);
  };
  const down = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    drag.current = sampleAt(e);
    onCursors(null);
  };
  const move = (e) => {
    if (drag.current === null) return;
    const s = sampleAt(e);
    if (Math.abs(s - drag.current) > view.span / 400) onCursors({ a: drag.current, b: s });
  };
  const up = () => { drag.current = null; };

  // Wheel zoom needs a non-passive listener so the tool body does not scroll as well.
  const latest = useRef({});
  latest.current = { view, onView, total };
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { view: v, onView: set, total: n } = latest.current;
      set(zoomView(v, e.deltaY > 0 ? 1.25 : 0.8, n, (e.clientX - r.left) / r.width));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div className="min-w-0">
      <div
        ref={box}
        data-testid="ism-waveform"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative cursor-crosshair touch-none select-none overflow-hidden rounded border border-slate-800 bg-slate-950"
      >
        <div className="relative h-5 border-b border-slate-800 bg-slate-900/70">
          {bursts.map((b) => {
            const l = xUs(b.startUs);
            const r = xUs(b.endUs);
            if (!visible(l, r)) return null;
            return (
              <button
                key={b.n}
                type="button"
                onClick={() => onSelectBurst(b.n)}
                title={`Burst ${b.n}: ${b.pulses} pulses, ${fmtMs(b.endUs - b.startUs)}`}
                className={`absolute inset-y-0.5 flex min-w-[18px] items-center justify-center overflow-hidden rounded-sm border text-[11px] font-bold ${b.n === selected ? `${a.solid} border-transparent` : `${a.border} ${a.bg} ${a.text}`}`}
                style={{ left: `${Math.max(0, l)}%`, width: `${Math.min(100, r) - Math.max(0, l)}%` }}
              >
                {b.n}
              </button>
            );
          })}
        </div>
        <div className="relative h-36">
          <svg viewBox={`0 0 ${COLS} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" role="img" aria-label="Signal waveform">
            <g className="text-slate-800">
              {ticks.map((t) => <path key={t} d={`M${x((t * result.sampleRate) / 1000) * 10} 0V100`} className={trace} />)}
            </g>
            <path d={amp} className={`${trace} ${a.text}`} />
            {thrPath && <path d={thrPath} className={`${trace} text-cyan-400 [stroke-dasharray:5_3]`} />}
          </svg>
          <span className="pointer-events-none absolute left-1.5 top-0.5 text-xs text-slate-300">Amplitude</span>
        </div>
        <div className="relative h-2 border-t border-slate-800">
          {pulses.map((p) => <span key={p.key} className="absolute inset-y-0 bg-emerald-400" style={{ left: `${p.l}%`, width: `max(1px, ${p.w}%)` }} />)}
        </div>
        {fsk && (
          <div className="relative h-24 border-t border-slate-800">
            <svg viewBox={`0 0 ${COLS} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-label="FM discriminator">
              <path d={disc} className={`${trace} text-violet-300`} />
              <path d={`M0 ${50 - ((result.discMid || 0) / Math.PI) * 48}H${COLS}`} className={`${trace} text-cyan-400 [stroke-dasharray:5_3]`} />
            </svg>
            <span className="pointer-events-none absolute left-1.5 top-0.5 text-xs text-slate-300">FM discriminator</span>
          </div>
        )}
        <div className="relative h-5 border-t border-slate-800 text-xs text-slate-300">
          {ticks.map((t) => {
            const l = x((t * result.sampleRate) / 1000);
            if (l > 94) return null;
            return <span key={t} className="absolute top-0 pl-1" style={{ left: `${l}%` }}>{t.toFixed(dec)} ms</span>;
          })}
        </div>
        {cursors && ['a', 'b'].map((k) => (
          <span key={k} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-slate-100" style={{ left: `${x(cursors[k])}%` }}>
            <span className="absolute top-5 ml-0.5 rounded bg-slate-100 px-1 text-[11px] font-bold uppercase text-slate-950">{k}</span>
          </span>
        ))}
        {cursors && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 bg-slate-100/10" style={{ left: `${x(Math.min(cursors.a, cursors.b))}%`, width: `${x(Math.max(cursors.a, cursors.b)) - x(Math.min(cursors.a, cursors.b))}%` }} />
        )}
      </div>
      <input
        type="range"
        min={0}
        max={Math.max(0, total - view.span)}
        step={1}
        value={view.start}
        onChange={(e) => onView({ ...view, start: Number(e.target.value) })}
        className="mt-1 w-full"
        aria-label="Waveform position"
      />
    </div>
  );
}

/** Histogram of durations on a linear time axis, with the slicing threshold. */
export function WidthHistogram({ title, values, threshold, max, tone = 'text-amber-300' }) {
  const BINS = 80;
  const counts = new Array(BINS).fill(0);
  let shown = 0;
  for (const v of values) {
    if (v > 0 && v <= max) { counts[Math.min(BINS - 1, Math.floor((v / max) * BINS))]++; shown++; }
  }
  const top = Math.max(1, ...counts);
  return (
    <figure className="min-w-0">
      <figcaption className="flex justify-between text-xs text-slate-300">
        <span className="font-bold uppercase tracking-wide">{title}</span>
        <span>{shown} value(s), tallest bin {shown ? top : 0}</span>
      </figcaption>
      <div className="relative h-16 rounded border border-slate-800 bg-slate-950">
        <div className="absolute inset-x-1 bottom-0 top-1 flex items-end gap-px">
          {counts.map((c, i) => (
            <span
              key={i}
              title={c ? `${Math.round((i / BINS) * max)}-${Math.round(((i + 1) / BINS) * max)} us: ${c}` : undefined}
              className={`flex-1 bg-current ${tone}`}
              style={{ height: c ? `${Math.max(6, (c / top) * 100)}%` : 0 }}
            />
          ))}
        </div>
        {threshold && threshold <= max && (
          <span aria-hidden="true" className="absolute inset-y-0 border-l border-dashed border-cyan-400" style={{ left: `${(threshold / max) * 100}%` }} />
        )}
      </div>
      <div className="flex justify-between text-xs text-slate-400"><span>0</span><span>{fmtUs(max / 2)}</span><span>{fmtUs(max)}</span></div>
    </figure>
  );
}
