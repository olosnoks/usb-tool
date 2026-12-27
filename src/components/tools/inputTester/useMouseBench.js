// Live mouse capture on the test surface: event rate, buttons, wheel, path and DPI.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  analyzeClicks, distanceToInches, dpiFromCounts, histogram, intervalStats, movementGaps,
  normalizeWheelDelta, steadyRate, summarizeSeries, summarizeWheel, sumMovement, wheelReversals,
} from '../../../utils/inputTester.js';
import { pushBounded } from './useGamepadBench.js';

const TICK_MS = 250;
const MOVE_WINDOW_MS = 2000;
const SERIES_CAP = 2000;
const PRESS_CAP = 500;
const WHEEL_CAP = 5000;
const PATH_CAP = 600;
const DPI_IDLE = { measuring: false, distance: '10', unit: 'cm', axis: 'x', counts: 0, result: null, error: '', note: '' };
const EMPTY = { rateNow: null, series: [], summary: null, intervals: null, hist: null, wheel: null, wheelLast: [], reversals: 0, path: [] };

export function useMouseBench({ enabled, chatterMs, doubleClickMs, log }) {
  const [surface, setSurface] = useState(null);
  const surfaceRef = useRef(null);
  surfaceRef.current = surface;
  const data = useRef({ moves: [], series: [], wheel: [], path: [], dirty: false });
  const measure = useRef({ on: false, samples: [], unadjusted: false });
  const [held, setHeld] = useState([]);
  const [presses, setPresses] = useState([]);
  const [view, setView] = useState(EMPTY);
  const [dpi, setDpi] = useState(DPI_IDLE);
  const dpiCfg = useRef(dpi);
  dpiCfg.current = dpi;
  const logRef = useRef(log);
  logRef.current = log;
  const rawSupported = typeof window !== 'undefined' && 'onpointerrawupdate' in window;

  const publish = useCallback(() => {
    const D = data.current;
    const now = performance.now();
    let cut = 0;
    while (cut < D.moves.length && D.moves[cut] < now - MOVE_WINDOW_MS) cut++;
    if (cut > 0) D.moves.splice(0, cut);
    const rate = steadyRate(D.moves, now);
    if (rate !== null) pushBounded(D.series, rate, SERIES_CAP);
    const gaps = movementGaps(D.moves.slice(-300));
    setView((prev) => ({
      rateNow: rate,
      series: D.series.slice(-100),
      summary: summarizeSeries(D.series),
      intervals: gaps.length ? intervalStats(gaps) : prev.intervals,
      hist: gaps.length ? histogram(gaps, { binWidth: 0.25, bins: 32 }) : prev.hist,
      wheel: summarizeWheel(D.wheel),
      wheelLast: D.wheel.slice(-30).reverse(),
      reversals: wheelReversals(D.wheel).length,
      path: D.path.slice(),
    }));
    if (measure.current.on) {
      const counts = sumMovement(measure.current.samples, dpiCfg.current.axis);
      setDpi((p) => ({ ...p, counts }));
    }
  }, []);

  useEffect(() => {
    const el = surface;
    if (!el || !enabled) return undefined;
    const type = rawSupported ? 'pointerrawupdate' : 'pointermove';
    const onRate = () => { data.current.moves.push(performance.now()); };
    const onPath = (e) => {
      if (measure.current.on) return;
      const box = el.getBoundingClientRect();
      if (box.width && box.height) pushBounded(data.current.path, { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }, PATH_CAP);
    };
    const onWheel = (e) => {
      e.preventDefault(); // keep the page from scrolling under the surface
      pushBounded(data.current.wheel, {
        dx: normalizeWheelDelta(e.deltaX, e.deltaMode),
        dy: normalizeWheelDelta(e.deltaY, e.deltaMode),
        mode: e.deltaMode,
        t: performance.now(),
      }, WHEEL_CAP);
    };
    el.addEventListener(type, onRate);
    el.addEventListener('pointermove', onPath);
    el.addEventListener('wheel', onWheel, { passive: false });
    const tick = setInterval(publish, TICK_MS);
    return () => {
      el.removeEventListener(type, onRate);
      el.removeEventListener('pointermove', onPath);
      el.removeEventListener('wheel', onWheel);
      clearInterval(tick);
    };
  }, [surface, enabled, rawSupported, publish]);

  const finishDpi = useCallback(() => {
    const m = measure.current;
    if (!m.on) return;
    m.on = false;
    const cfg = dpiCfg.current;
    const counts = sumMovement(m.samples, cfg.axis);
    let result = null;
    let error = '';
    try {
      result = dpiFromCounts(counts, Number(cfg.distance), cfg.unit);
      if (!result) error = 'No pointer counts were recorded. Move the mouse while measuring.';
    } catch (e) {
      error = e.message;
    }
    const note = m.unadjusted ? '' : 'Unadjusted movement was not available; OS acceleration may have affected this result.';
    setDpi((p) => ({ ...p, measuring: false, counts, result, error, note }));
    if (result) logRef.current?.(`DPI estimate: ${result.dpi} (${result.counts} counts over ${result.inches.toFixed(3)} in)`, 'info');
    if (typeof document !== 'undefined' && document.pointerLockElement === surfaceRef.current) document.exitPointerLock?.();
  }, []);

  useEffect(() => {
    const onMove = (e) => {
      if (measure.current.on && document.pointerLockElement === surfaceRef.current) {
        measure.current.samples.push({ dx: e.movementX || 0, dy: e.movementY || 0 });
      }
    };
    const onLockChange = () => { if (document.pointerLockElement !== surfaceRef.current) finishDpi(); };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerlockchange', onLockChange);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerlockchange', onLockChange);
    };
  }, [finishDpi]);

  const startDpi = async () => {
    const el = surfaceRef.current;
    const m = measure.current;
    try {
      distanceToInches(Number(dpiCfg.current.distance), dpiCfg.current.unit);
    } catch (e) {
      setDpi((p) => ({ ...p, error: e.message }));
      return;
    }
    if (!el) return;
    let unadjusted = true;
    try {
      await el.requestPointerLock({ unadjustedMovement: true });
    } catch {
      unadjusted = false;
      try {
        await el.requestPointerLock();
      } catch (e) {
        setDpi((p) => ({ ...p, error: `Pointer lock refused: ${e.message}` }));
        return;
      }
    }
    Object.assign(m, { on: true, samples: [], unadjusted });
    setDpi((p) => ({
      ...p,
      measuring: true,
      counts: 0,
      result: null,
      error: '',
      note: unadjusted
        ? 'Measuring with unadjusted movement. Push the mouse the known distance, then click or press Esc.'
        : 'Unadjusted movement is not available here, so turn off "Enhance pointer precision". Push the distance, then click or press Esc.',
    }));
  };

  // The pointer is locked while measuring, so a click on the surface is what ends it.
  // mousedown (not pointerdown) so that a second button held with the first is counted.
  const onMouseDown = (e) => {
    e.preventDefault();
    if (measure.current.on) { finishDpi(); return; }
    if (!enabled) return;
    const time = performance.now();
    setHeld((h) => (h.includes(e.button) ? h : [...h, e.button]));
    setPresses((prev) => [...prev.slice(-(PRESS_CAP - 1)), { button: e.button, time }]);
  };
  const onMouseUp = (e) => {
    e.preventDefault(); // stops Back/Forward from navigating away
    setHeld((h) => h.filter((b) => b !== e.button));
  };
  const releaseAll = () => setHeld([]);

  const clear = () => {
    data.current = { moves: [], series: [], wheel: [], path: [] };
    setView(EMPTY);
    setPresses([]);
    setHeld([]);
    setDpi((p) => ({ ...p, counts: 0, result: null, error: '', note: '' }));
  };

  return {
    state: { ...view, held, clicks: analyzeClicks(presses, { chatterMs, doubleClickMs }), dpi },
    rawSupported,
    setSurface,
    handlers: { onMouseDown, onMouseUp, onMouseLeave: releaseAll, onContextMenu: (e) => e.preventDefault(), onAuxClick: (e) => e.preventDefault() },
    setDpiField: (key, value) => setDpi((p) => ({ ...p, [key]: value })),
    startDpi,
    stopDpi: finishDpi,
    clear,
  };
}
