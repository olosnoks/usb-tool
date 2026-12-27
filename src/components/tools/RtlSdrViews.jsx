import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { DataTable, ToolbarButton } from '../common/product';
import { freqDigits, clampHz } from '../../utils/rtlSdr/tuning.js';
import { SPEC_RANGE_DB, SPEC_FLOOR_PAD_DB } from '../../utils/hackrfDsp.js';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 disabled:opacity-50';
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** The large frequency readout: every digit tunes by its own place value. */
export function FrequencyReadout({ hz, onTune, disabled }) {
  const box = useRef(null);
  const latest = useRef({});
  latest.current = { hz, onTune, disabled };

  // React's wheel listener is passive, so the page would scroll while tuning.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      const step = Number(e.target.dataset?.step);
      const { hz: now, onTune: tune, disabled: off } = latest.current;
      if (!step || off || !e.deltaY) return;
      e.preventDefault();
      tune(clampHz(now + (e.deltaY < 0 ? step : -step)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const nudge = (step, dir) => onTune(clampHz(hz + dir * step));
  const onKeyDown = (e, step) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      nudge(step, e.key === 'ArrowUp' ? 1 : -1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling;
      const target = next?.tagName === 'BUTTON' ? next : e.key === 'ArrowLeft' ? next?.previousElementSibling : next?.nextElementSibling;
      target?.focus();
    }
  };

  return (
    <div className="min-w-0">
      <div ref={box} data-testid="rtl-frequency" data-hz={Math.round(hz)} role="group" aria-label={`Tuned frequency ${(hz / 1e6).toFixed(6)} MHz`}
        className="flex items-baseline font-mono font-bold tabular-nums text-indigo-300">
        {freqDigits(hz).map((d, i) => (
          <React.Fragment key={d.step}>
            {(i === 1 || i === 4 || i === 7) && <span aria-hidden="true" className="px-px text-xl text-slate-400 @md:text-4xl">.</span>}
            <button type="button" data-step={d.step} disabled={disabled}
              aria-label={`${d.step} Hz digit, ${d.digit}`}
              title={`Step ${d.step.toLocaleString('en-US')} Hz: wheel, arrows, or click the top or bottom half`}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                nudge(d.step, e.clientY < r.top + r.height / 2 ? 1 : -1);
              }}
              onKeyDown={(e) => onKeyDown(e, d.step)}
              className={`cursor-ns-resize rounded-sm text-2xl leading-none hover:bg-indigo-500/20 focus-visible:bg-indigo-500/30 disabled:cursor-default @md:text-5xl ${d.leading ? 'text-slate-700' : ''}`}>
              {d.digit}
            </button>
          </React.Fragment>
        ))}
        <span className="ml-2 text-xs text-slate-300">Hz</span>
      </div>
    </div>
  );
}

const METER_MIN = -80;
const meterPos = (db) => clamp01((db - METER_MIN) / -METER_MIN) * 100;

/** Bar meter in dBFS with the squelch threshold marked on it. */
export function SignalMeter({ db, squelchDb, source }) {
  return (
    <div className="min-w-0" data-testid="rtl-meter">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-bold uppercase tracking-wider text-slate-300">Signal</span>
        <span className="tabular-nums text-slate-100">{db == null ? '--' : db.toFixed(0)} <span className="text-slate-400">dBFS</span></span>
      </div>
      <div className="relative mt-1 h-3 overflow-hidden rounded-sm border border-slate-700 bg-slate-950">
        <div className="h-full bg-indigo-400" style={{ width: `${db == null ? 0 : meterPos(db)}%` }} />
        {squelchDb > -120 && <span title="Squelch threshold" className="absolute inset-y-0 w-0.5 bg-amber-300" style={{ left: `${meterPos(squelchDb)}%` }} />}
      </div>
      <div className="flex justify-between text-[11px] text-slate-400"><span>-80</span><span>{source}</span><span>0</span></div>
    </div>
  );
}

// Navy -> blue -> yellow -> white colour map for the waterfall (256 entries, RGB).
const LUT = (() => {
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    out[i * 3] = 255 * clamp01(2 * t - 0.6);
    out[i * 3 + 1] = 255 * clamp01(2 * t - 0.7);
    out[i * 3 + 2] = 255 * clamp01(t < 0.45 ? 0.12 + 1.6 * t : 1.45 - 1.35 * t);
  }
  return out;
})();

const dbToT = (db, floorDb) => clamp01((db - ((floorDb ?? -100) - SPEC_FLOOR_PAD_DB)) / SPEC_RANGE_DB);

export function drawSpectrum(canvas, spec, floorDb, peaks) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const color = getComputedStyle(canvas).color; // follows the theme
  const trace = (values) => {
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const y = h - dbToT(values[Math.min(values.length - 1, Math.floor((x * values.length) / w))], floorDb) * h;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  };
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.18;
  for (let g = 1; g < 4; g++) { ctx.beginPath(); ctx.moveTo(0, (h * g) / 4); ctx.lineTo(w, (h * g) / 4); ctx.stroke(); }
  trace(spec);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  trace(spec);
  ctx.stroke();
  if (peaks) { ctx.globalAlpha = 0.55; trace(peaks); ctx.stroke(); ctx.globalAlpha = 1; }
}

export function drawWaterfallRow(canvas, spec, floorDb) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.drawImage(canvas, 0, 0, w, h - 1, 0, 1, w, h - 1);
  const row = ctx.createImageData(w, 1);
  for (let x = 0; x < w; x++) {
    const b = Math.min(spec.length - 1, Math.floor((x * spec.length) / w));
    const idx = Math.round(dbToT(spec[b], floorDb) * 255);
    row.data[x * 4] = LUT[idx * 3];
    row.data[x * 4 + 1] = LUT[idx * 3 + 1];
    row.data[x * 4 + 2] = LUT[idx * 3 + 2];
    row.data[x * 4 + 3] = 255;
  }
  ctx.putImageData(row, 0, 0);
}

export function clearCanvas(canvas) {
  canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
}

/** Spectrum over waterfall, with the frequency scale and the draggable channel marker. */
export function SpectrumDisplay({ specRef, waterfallRef, centerHz, sampleRate, offsetHz, bandwidthHz, floorDb, onPick }) {
  const [dragging, setDragging] = useState(false);
  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) onPick((e.clientX - r.left) / r.width);
  };
  const left = (0.5 + offsetHz / sampleRate) * 100;
  const width = bandwidthHz ? (bandwidthHz / sampleRate) * 100 : 0;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="min-w-0 overflow-hidden rounded-md border border-slate-800 bg-slate-950">
      <div className="relative touch-none cursor-crosshair select-none" data-testid="rtl-display"
        role="slider" tabIndex={0} aria-label="Spectrum and waterfall; click or drag to move the channel marker"
        aria-valuenow={Math.round(centerHz + offsetHz)} aria-valuemin={Math.round(centerHz - sampleRate / 2)} aria-valuemax={Math.round(centerHz + sampleRate / 2)}
        onPointerDown={(e) => { if (e.button !== 0) return; setDragging(true); e.currentTarget.setPointerCapture?.(e.pointerId); pick(e); }}
        onPointerMove={(e) => { if (dragging) pick(e); }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!dir) return;
          e.preventDefault();
          onPick(0.5 + (offsetHz + dir * 1000) / sampleRate);
        }}>
        <canvas ref={specRef} width={1024} height={140} className="block h-[140px] w-full text-indigo-300" aria-label="Spectrum" />
        <canvas ref={waterfallRef} width={1024} height={170} className="block h-[170px] w-full border-t border-slate-800" aria-label="Waterfall" />
        {width > 0 && (
          <div aria-hidden="true" data-testid="rtl-marker" className="pointer-events-none absolute inset-y-0 border-x border-indigo-300/50 bg-indigo-400/15"
            style={{ left: `${left - width / 2}%`, width: `${width}%` }} />
        )}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-rose-400" style={{ left: `${left}%` }} />
        {floorDb != null && (
          <div aria-hidden="true" className="pointer-events-none absolute left-1 top-0 flex h-[140px] flex-col justify-between py-0.5 text-[11px] tabular-nums text-slate-300">
            <span className="self-start rounded-sm bg-slate-950/80 px-0.5">{(floorDb - SPEC_FLOOR_PAD_DB + SPEC_RANGE_DB).toFixed(0)} dB</span>
            <span className="self-start rounded-sm bg-slate-950/80 px-0.5">{(floorDb - SPEC_FLOOR_PAD_DB + SPEC_RANGE_DB / 2).toFixed(0)}</span>
            <span className="self-start rounded-sm bg-slate-950/80 px-0.5">{(floorDb - SPEC_FLOOR_PAD_DB).toFixed(0)}</span>
          </div>
        )}
      </div>
      <div className="flex justify-between border-t border-slate-800 px-2 py-0.5 text-xs tabular-nums text-slate-300">
        {ticks.map((t) => (
          <span key={t} className={t === 0.25 || t === 0.75 ? 'hidden @md:inline' : ''}>
            {((centerHz - sampleRate / 2 + t * sampleRate) / 1e6).toFixed(3)}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BookmarkList({ bookmarks, tunedHz, mode, onTune, onRemove, onSave, saveDisabled }) {
  const [name, setName] = useState('');
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <form className="flex min-w-0 gap-1.5" onSubmit={(e) => { e.preventDefault(); onSave(name); setName(''); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Bookmark name" className={`${FIELD} flex-1`} />
        <button type="submit" disabled={saveDisabled} title={saveDisabled ? 'Bookmarks hold WFM, NFM or AM channels' : 'Save the tuned frequency and mode'}
          className="shrink-0 rounded border border-indigo-500/50 bg-indigo-500/10 px-2 py-1 text-xs font-bold uppercase text-indigo-200 disabled:opacity-40">
          Save
        </button>
      </form>
      <DataTable
        dense
        rowKey={(b) => `${b.hz}-${b.mode}`}
        selectedKey={`${tunedHz}-${mode}`}
        onRowClick={onTune}
        empty="No bookmarks. Tune a channel and press Save."
        rows={bookmarks}
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'hz', label: 'MHz', align: 'right', render: (b) => (b.hz / 1e6).toFixed(3) },
          { key: 'mode', label: 'Mode' },
          {
            key: 'x', label: '', render: (b) => (
              <span onClick={(e) => e.stopPropagation()}>
                <ToolbarButton icon={Trash2} title={`Remove ${b.name}`} onClick={() => onRemove(b)} />
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}
