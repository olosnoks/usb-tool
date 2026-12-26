import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, X } from 'lucide-react';
import { pulseAt, rulerTicks, wavePath } from '../../../utils/logicAnalyzerView';
import { channelClass, fmtHz, fmtTime } from './format';

const RULER = 24;
const DECODER_LANE = 22;
const TRIGGER_LOOK = {
  none: { text: <Minus className="h-3.5 w-3.5" />, cls: 'border-slate-700 text-slate-400' },
  rising: { text: <ArrowUpRight className="h-3.5 w-3.5" />, cls: 'border-teal-400 bg-teal-500/20 text-teal-200' },
  falling: { text: <ArrowDownRight className="h-3.5 w-3.5" />, cls: 'border-teal-400 bg-teal-500/20 text-teal-200' },
  high: { text: 'H', cls: 'border-teal-400 bg-teal-500/20 text-teal-200 font-bold' },
  low: { text: 'L', cls: 'border-teal-400 bg-teal-500/20 text-teal-200 font-bold' }
};
const BUBBLE = {
  data: 'fill-teal-500/25 stroke-teal-400',
  control: 'fill-emerald-500/25 stroke-emerald-400',
  error: 'fill-rose-500/30 stroke-rose-400'
};

/**
 * Channel list on the left, zoomable waveforms with a time ruler on the right,
 * decoder rows under the channels.
 * lanes: [{ key, label, items }] one annotation row each.
 */
export default function Timeline({
  samples, rate, channels, lanes, offset, visible, cursorA, cursorB, triggerIndex, triggers,
  onRename, onCycleTrigger, onCursor, onPan, onZoom, children
}) {
  const plotRef = useRef(null);
  const drag = useRef(null);
  const [width, setWidth] = useState(900);
  const [hover, setHover] = useState(null); // { channel, sample }
  const laneH = channels.length > 8 ? 24 : 26;
  const height = RULER + channels.length * laneH + lanes.length * DECODER_LANE;
  const perPixel = visible / width;
  const xOf = (sample) => (sample - offset) / perPixel;

  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setWidth(Math.floor(el.clientWidth)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // React registers wheel listeners as passive, so preventDefault needs a native one.
  const wheel = useRef(null);
  wheel.current = (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) onZoom(e.deltaY < 0 ? 1.5 : 1 / 1.5);
    else onPan(offset + ((e.deltaY + e.deltaX) / 400) * visible);
  };
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return undefined;
    const onWheel = (e) => wheel.current(e);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const waves = useMemo(
    () => channels.map((c, i) => {
      const low = RULER + i * laneH + laneH - 5;
      return wavePath(samples, c.id, offset, visible, width, low - (laneH - 10), low);
    }),
    [samples, channels, offset, visible, width, laneH]
  );

  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) * width) / (r.width || width);
    const y = ((e.clientY - r.top) * height) / (r.height || height);
    return { x, y, sample: Math.round(offset + x * perPixel) };
  };
  const onDown = (e) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, offset, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 4) d.moved = true;
      if (d.moved) onPan(d.offset - dx * perPixel);
      return;
    }
    const p = point(e);
    const channel = Math.floor((p.y - RULER) / laneH);
    setHover(channel >= 0 && channel < channels.length ? { channel, sample: p.sample } : null);
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onCursor(e.shiftKey ? 'B' : 'A', Math.max(0, Math.min(samples.length - 1, point(e).sample)));
  };

  const ticks = rulerTicks(offset / rate, (offset + visible) / rate, Math.max(2, Math.floor(width / 110)));
  const pulse = hover ? pulseAt(samples, channels[hover.channel].id, hover.sample) : null;

  // Flags stay inside the plot, and A and B move apart when their lines nearly touch.
  const xa = xOf(cursorA);
  const xb = xOf(cursorB);
  const close = Math.abs(xa - xb) < 18;
  const inside = (left) => Math.max(0, Math.min(width - 16, left));
  const aLeft = inside(close ? Math.min(xa, xb) - 16 : xa - 8);
  const bLeft = close ? Math.max(aLeft + 17, inside(Math.max(xa, xb))) : inside(xb - 8);

  const marker = (sample, label, line, flag, left) => {
    const x = xOf(sample);
    const fx = left ?? inside(x - 8);
    if (x < 0 || x > width) return null;
    return (
      <g data-testid={`la-marker-${label}`}>
        <line x1={x} x2={x} y1={0} y2={height} className={line} strokeWidth="1" strokeDasharray="4 3" />
        <rect x={fx} y={1} width="16" height="14" rx="2" className={flag} />
        <text x={fx + 8} y={12} textAnchor="middle" className="fill-slate-950 text-xs font-bold">{label}</text>
      </g>
    );
  };

  return (
    <div className="flex min-w-0 flex-col border-y border-slate-800 bg-slate-950">
      <div className="flex max-h-[400px] min-w-0 overflow-y-auto">
        <div className="w-32 shrink-0 border-r border-slate-700 bg-slate-900/80 @md:w-52">
          <div className="flex items-center justify-between border-b border-slate-700 px-2 text-xs font-bold uppercase tracking-wider text-slate-300" style={{ height: RULER }}>
            <span>Channel</span><span title="Trigger condition for the next Run">Trig</span>
          </div>
          {channels.map((c) => {
            const kind = triggers[c.id] || 'none';
            return (
              <div key={c.id} className="flex items-center gap-1.5 border-b border-slate-800 pl-1 pr-1.5" style={{ height: laneH }}>
                <span aria-hidden="true" className={`h-4 w-1.5 shrink-0 rounded-sm ${channelClass(c.id).swatch}`} />
                <span className={`w-6 shrink-0 text-xs font-bold ${channelClass(c.id).text}`}>D{c.id}</span>
                <input
                  value={c.name}
                  onChange={(e) => onRename(c.id, e.target.value)}
                  aria-label={`Name of channel D${c.id}`}
                  className="w-0 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-xs text-slate-100 hover:border-slate-700 focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onCycleTrigger(c.id)}
                  aria-label={`Trigger on D${c.id}: ${kind}`}
                  title={`Trigger: ${kind} (click to change)`}
                  className={`flex h-5 w-6 shrink-0 items-center justify-center rounded border text-xs ${TRIGGER_LOOK[kind].cls}`}
                >
                  {TRIGGER_LOOK[kind].text}
                </button>
              </div>
            );
          })}
          {lanes.map((lane) => (
            <div key={lane.key} className="flex items-center truncate border-b border-slate-800 bg-slate-900 pl-2 text-xs font-bold text-teal-300" style={{ height: DECODER_LANE }}>
              <span className="truncate">{lane.label}</span>
            </div>
          ))}
        </div>
        <div ref={plotRef} className="relative min-w-0 flex-1" style={{ height }}>
          <svg
            data-testid="la-waveforms"
            role="img"
            aria-label="Waveforms. Click places cursor A, shift-click cursor B, drag pans."
            width="100%"
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="block cursor-crosshair select-none touch-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerLeave={() => setHover(null)}
          >
            <rect x="0" y="0" width={width} height={RULER} className="fill-slate-900" />
            {ticks.map((t) => {
              const x = xOf(t * rate);
              return (
                <g key={t}>
                  <line x1={x} x2={x} y1={RULER - 6} y2={height} className="stroke-slate-800" strokeWidth="1" />
                  <text x={x + 3} y={RULER - 8} className="fill-slate-300 text-xs">{fmtTime(t)}</text>
                </g>
              );
            })}
            {channels.map((c, i) => (
              <line key={c.id} x1="0" x2={width} y1={RULER + (i + 1) * laneH} y2={RULER + (i + 1) * laneH} className="stroke-slate-800" />
            ))}
            {waves.map((d, i) => (
              <path key={channels[i].id} d={d} fill="none" strokeWidth="1.5" className={channelClass(channels[i].id).stroke} />
            ))}
            {pulse?.width && (
              <rect x={xOf(pulse.start)} y={RULER + hover.channel * laneH + 3} width={Math.max(1, pulse.width / perPixel)} height={laneH - 6} className="fill-teal-400/15" />
            )}
            {lanes.map((lane, l) => {
              const y = RULER + channels.length * laneH + l * DECODER_LANE;
              const shown = lane.items.filter((it) => it.end >= offset && it.start <= offset + visible).slice(0, 600);
              return (
                <g key={lane.key} data-testid={`la-lane-${lane.key}`}>
                  <line x1="0" x2={width} y1={y + DECODER_LANE} y2={y + DECODER_LANE} className="stroke-slate-800" />
                  {shown.map((it, i) => {
                    const x = xOf(it.start);
                    const w = Math.max(it.start === it.end ? 12 : 2, (it.end - it.start) / perPixel);
                    const room = Math.floor((w - 4) / 7.2);
                    const text = it.label.length <= room ? it.label : room >= 3 ? `${it.label.slice(0, room - 1)}…` : it.label.length <= 2 ? it.label : '';
                    return (
                      <g key={i}>
                        <rect x={it.start === it.end ? x - w / 2 : x} y={y + 2} width={w} height={DECODER_LANE - 4} rx="4" className={BUBBLE[it.kind] || BUBBLE.data}>
                          <title>{it.label}</title>
                        </rect>
                        {text && <text x={it.start === it.end ? x : x + w / 2} y={y + 15} textAnchor="middle" className="pointer-events-none fill-slate-100 text-xs">{text}</text>}
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {triggerIndex !== null && marker(triggerIndex, 'T', 'stroke-rose-400', 'fill-rose-400')}
            {marker(cursorA, 'A', 'stroke-teal-300', 'fill-teal-300', aLeft)}
            {marker(cursorB, 'B', 'stroke-amber-300', 'fill-amber-300', bLeft)}
          </svg>
        </div>
      </div>
      <div data-testid="la-hover" className="flex min-h-[24px] flex-wrap items-center gap-x-4 border-t border-slate-800 px-2 text-xs text-slate-300">
        {pulse ? (
          <>
            <span className={channelClass(channels[hover.channel].id).text}>D{channels[hover.channel].id} {pulse.level ? 'high' : 'low'} pulse</span>
            <span>width <b className="text-slate-100">{pulse.width ? fmtTime(pulse.width / rate) : 'cut by capture edge'}</b></span>
            {pulse.period && (
              <>
                <span>period <b className="text-slate-100">{fmtTime(pulse.period / rate)}</b></span>
                <span>freq <b className="text-slate-100">{fmtHz(rate / pulse.period)}</b></span>
                <span>duty <b className="text-slate-100">{pulse.duty.toFixed(1)}%</b></span>
              </>
            )}
          </>
        ) : (
          <span className="flex items-center gap-1"><X className="h-3 w-3" aria-hidden="true" /> Hover a trace to measure the pulse under the mouse.</span>
        )}
        {children}
      </div>
    </div>
  );
}
