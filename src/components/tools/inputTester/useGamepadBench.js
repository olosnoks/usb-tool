// Live Gamepad API capture. A 4 ms timer reads the pad (so report timing and
// stick samples are not tied to the screen refresh); the animation frame
// publishes a snapshot about 30 times a second.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PAUSE_MS, addCirclePoint, circularityReport, createCircularityTracker, driftStats,
  histogram, movementGaps, updateRateFromTimestamps,
} from '../../../utils/inputTester.js';

export const TRAIL_LEN = 90;
export const TRIG_LEN = 240;
const TS_LEN = 400;
export const DRIFT_MS = 3000;
const SAMPLE_MS = 4;
const UI_INTERVAL_MS = 33;

export function pushBounded(arr, v, max) {
  arr.push(v);
  if (arr.length > max) arr.splice(0, arr.length - max);
}

export function listPads() {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  return Array.from(navigator.getGamepads() || []).filter(Boolean);
}

export const stickOf = (axes, which) => (which === 'right' ? { x: axes[2] ?? 0, y: axes[3] ?? 0 } : { x: axes[0] ?? 0, y: axes[1] ?? 0 });

const fresh = () => ({
  trails: { left: [], right: [] }, trig: { l2: [], r2: [] }, times: [], lastTs: null,
  tested: new Set(), drift: null, driftResult: null, circ: null,
});

function view(L, pad, now) {
  const rate = updateRateFromTimestamps(L.times, { maxGapMs: PAUSE_MS });
  return {
    pad: {
      index: pad.index, id: pad.id, mapping: pad.mapping, timestamp: pad.timestamp,
      buttons: Array.from(pad.buttons, (b) => ({ value: b.value, pressed: b.pressed })),
      axes: Array.from(pad.axes),
    },
    tested: [...L.tested].sort((a, b) => a - b),
    trails: { left: [...L.trails.left], right: [...L.trails.right] },
    trig: { l2: [...L.trig.l2], r2: [...L.trig.r2] },
    rate,
    hist: histogram(movementGaps(L.times), { binWidth: 0.5, bins: 32 }),
    drift: L.drift
      ? { status: 'measuring', elapsedMs: now - L.drift.startAt, samples: L.drift.left.length }
      : (L.driftResult ? { status: 'done', ...L.driftResult } : { status: 'idle' }),
    circ: L.circ ? { active: L.circ.active, left: circularityReport(L.circ.left), right: circularityReport(L.circ.right) } : null,
  };
}

export function useGamepadBench({ enabled, log }) {
  const supported = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
  const [pads, setPads] = useState([]);
  const [selected, setSelected] = useState(null);
  const [snap, setSnap] = useState(null);
  const [lost, setLost] = useState(false);
  const [vibeMsg, setVibeMsg] = useState('');
  const live = useRef(fresh());
  const logRef = useRef(log);
  logRef.current = log;

  // Chromium exposes a pad only after a button press, so poll as well as listening.
  useEffect(() => {
    if (!supported) return undefined;
    let had = 0;
    const refresh = () => {
      const list = listPads().map((p) => ({ index: p.index, id: p.id, mapping: p.mapping }));
      if (list.length) setLost(false); else if (had) setLost(true);
      had = list.length;
      setPads((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      setSelected((prev) => (list.some((p) => p.index === prev) ? prev : (list[0]?.index ?? null)));
    };
    const onConnect = (e) => { logRef.current?.(`Gamepad connected: ${e.gamepad.id}`, 'info'); refresh(); };
    const onDisconnect = (e) => { logRef.current?.(`Gamepad disconnected: ${e.gamepad.id}`, 'info'); refresh(); };
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
      clearInterval(timer);
    };
  }, [supported]);

  // A different pad (even in the same slot) starts every measurement again.
  const padKey = pads.filter((p) => p.index === selected).map((p) => `${p.index}:${p.id}`)[0] || '';
  useEffect(() => {
    live.current = fresh();
    setSnap(null);
    setVibeMsg('');
  }, [padKey]);

  useEffect(() => {
    if (!supported || !enabled || selected === null) return undefined;
    const current = () => listPads().find((p) => p.index === selected) || null;
    const sample = setInterval(() => {
      const pad = current();
      if (!pad) return;
      const L = live.current;
      if (pad.timestamp !== L.lastTs) {
        L.lastTs = pad.timestamp;
        pushBounded(L.times, pad.timestamp, TS_LEN);
      }
      pad.buttons.forEach((b, i) => { if (b.pressed) L.tested.add(i); });
      if (L.drift) {
        L.drift.left.push(stickOf(pad.axes, 'left'));
        L.drift.right.push(stickOf(pad.axes, 'right'));
        if (performance.now() - L.drift.startAt >= DRIFT_MS) {
          L.driftResult = { left: driftStats(L.drift.left), right: driftStats(L.drift.right) };
          L.drift = null;
        }
      }
      if (L.circ?.active) {
        for (const side of ['left', 'right']) {
          const s = stickOf(pad.axes, side);
          addCirclePoint(L.circ[side], s.x, s.y);
        }
      }
    }, SAMPLE_MS);

    let raf = 0;
    let last = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const pad = current();
      if (!pad) { setSnap(null); return; }
      const L = live.current;
      for (const side of ['left', 'right']) pushBounded(L.trails[side], stickOf(pad.axes, side), TRAIL_LEN);
      pushBounded(L.trig.l2, pad.buttons[6]?.value ?? 0, TRIG_LEN);
      pushBounded(L.trig.r2, pad.buttons[7]?.value ?? 0, TRIG_LEN);
      if (now - last >= UI_INTERVAL_MS) {
        last = now;
        setSnap(view(L, pad, performance.now()));
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      clearInterval(sample);
      cancelAnimationFrame(raf);
      live.current.drift = null; // an interrupted rest capture is not a result
    };
  }, [supported, enabled, selected]);

  const startDrift = useCallback(() => {
    live.current.driftResult = null;
    live.current.drift = { startAt: performance.now(), left: [], right: [] };
    logRef.current?.('Drift capture started (3 s). Keep the sticks released.', 'info');
  }, []);
  const startCircularity = useCallback(() => {
    live.current.circ = { left: createCircularityTracker(), right: createCircularityTracker(), active: true };
    logRef.current?.('Circularity capture started. Rotate both sticks through full deflection.', 'info');
  }, []);
  const stopCircularity = useCallback(() => { if (live.current.circ) live.current.circ.active = false; }, []);
  const resetMeasurements = useCallback(() => {
    const L = live.current;
    L.circ = null; L.drift = null; L.driftResult = null; L.tested.clear(); L.times = [];
  }, []);

  const testRumble = useCallback(async (strongMagnitude = 1, weakMagnitude = 0.5) => {
    const actuator = listPads().find((p) => p.index === selected)?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') {
      setVibeMsg('Rumble not available: this pad or browser exposes no vibrationActuator.playEffect.');
      return;
    }
    setVibeMsg('Playing dual-rumble...');
    try {
      const result = await actuator.playEffect('dual-rumble', { startDelay: 0, duration: 600, weakMagnitude, strongMagnitude });
      setVibeMsg(`dual-rumble finished: ${result}.`);
    } catch (e) {
      setVibeMsg(`Rumble failed: ${e.message}`);
    }
  }, [selected]);

  return { supported, pads, selected, setSelected, snap, lost, vibeMsg, startDrift, startCircularity, stopCircularity, resetMeasurements, testRumble };
}
