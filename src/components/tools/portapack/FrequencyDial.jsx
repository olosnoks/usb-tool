// The VFO readout of the PortaPack receiver: one tunable control per digit
// (wheel, click the upper or lower half, arrow keys, or type a number), and the
// segmented signal meter beside it.
import { useEffect, useRef } from 'react';
import { HACKRF_FREQ_MIN, HACKRF_FREQ_MAX } from '../../../utils/mayhemDriver';

const PLACES = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const clamp = (hz) => Math.max(HACKRF_FREQ_MIN, Math.min(HACKRF_FREQ_MAX, Math.round(hz)));

/** One step up or down on the 10^place digit, within the radio's range. */
export const stepDigit = (hz, place, dir) => clamp(hz + dir * 10 ** place);

/** Replace the 10^place digit with `digit`, within the radio's range. */
export function setDigit(hz, place, digit) {
  const unit = 10 ** place;
  return clamp(hz + (digit - (Math.floor(hz / unit) % 10)) * unit);
}

export function FrequencyDial({ hz, onTune, disabled, title }) {
  const box = useRef(null);
  const live = useRef({ hz, onTune, disabled });
  live.current = { hz, onTune, disabled };

  const tune = (next) => {
    const s = live.current;
    if (s.disabled || next === s.hz) return;
    live.current = { ...s, hz: next };   // wheel events arrive faster than renders
    s.onTune(next);
  };

  // React's wheel listener is passive, so preventDefault needs a native one.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      const digit = e.target.closest?.('[data-place]');
      if (!digit) return;
      e.preventDefault();
      tune(stepDigit(live.current.hz, Number(digit.dataset.place), e.deltaY > 0 ? -1 : 1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const move = (el, dir) => {
    let next = dir > 0 ? el.nextElementSibling : el.previousElementSibling;
    while (next && !next.dataset.place) next = dir > 0 ? next.nextElementSibling : next.previousElementSibling;
    next?.focus();
  };

  const onKeyDown = (e, place) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); tune(stepDigit(hz, place, e.key === 'ArrowUp' ? 1 : -1)); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.currentTarget, e.key === 'ArrowRight' ? 1 : -1); }
    else if (/^[0-9]$/.test(e.key)) { e.preventDefault(); tune(setDigit(hz, place, Number(e.key))); move(e.currentTarget, 1); }
  };

  const text = String(Math.round(hz)).padStart(10, '0');
  const firstLit = text.search(/[1-9]/);

  return (
    <div ref={box} role="group" aria-label="Frequency" data-testid="frequency-dial" title={title}
      className="flex items-baseline rounded-md border border-amber-500/40 bg-slate-950 px-2 py-0.5 shadow-inner shadow-black/70">
      {PLACES.map((place, i) => (
        <span key={place} className="contents">
          {(place === 8 || place === 5 || place === 2) && <span aria-hidden="true" className="px-px text-2xl font-bold text-slate-500 @lg:text-3xl">.</span>}
          <button
            type="button"
            data-place={place}
            disabled={disabled}
            aria-label={`Digit ${10 ** place} Hz: ${text[i]}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              tune(stepDigit(hz, place, e.clientY - r.top < r.height / 2 ? 1 : -1));
            }}
            onKeyDown={(e) => onKeyDown(e, place)}
            className={`w-[0.62em] cursor-ns-resize rounded-sm text-center text-3xl font-bold leading-none tabular-nums hover:bg-amber-500/25 focus:bg-amber-500/25 focus:outline-none disabled:cursor-default @lg:text-4xl ${i < firstLit ? 'text-slate-700' : 'text-amber-300'}`}
          >
            {text[i]}
          </button>
        </span>
      ))}
      <span className="ml-1.5 text-xs font-bold text-slate-400">Hz</span>
    </div>
  );
}

const SEGMENTS = 25;

/** Level bar from -100 to 0 dBFS. It is relative to the ADC's full scale, not calibrated. */
export function SignalMeter({ db, label }) {
  const has = Number.isFinite(db);
  const lit = has ? Math.round(Math.max(0, Math.min(1, (db + 100) / 100)) * SEGMENTS) : 0;
  return (
    <div className="min-w-[11rem] rounded-md border border-slate-800 bg-slate-950 px-2 py-1" title="Level in dBFS (0 = ADC full scale). Not a calibrated S-meter.">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-bold uppercase tracking-wider text-slate-300">{label}</span>
        <span className="font-bold tabular-nums text-slate-100">{has ? `${Math.round(db)} dBFS` : '-- dBFS'}</span>
      </div>
      <div className="mt-1 flex h-2.5 gap-px" aria-hidden="true">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span key={i} className={`flex-1 rounded-[1px] ${i >= lit ? 'bg-slate-800' : i >= 21 ? 'bg-rose-400' : i >= 15 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
        ))}
      </div>
    </div>
  );
}
