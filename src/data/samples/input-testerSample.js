// Sample device for the Gamepad & Mouse Tester. Invented, deterministic input so
// every panel can be explored without hardware. Nothing here was measured.
import {
  addCirclePoint, analyzeClicks, circularityReport, createCircularityTracker, dpiFromCounts, driftStats,
  histogram, movementGaps, intervalStats, summarizeSeries, summarizeWheel, updateRateFromTimestamps, wheelReversals,
} from '../../utils/inputTester.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

const pressed = { 0: 1, 5: 1, 7: 0.68, 12: 1 };
const PAD = {
  index: 0,
  id: 'Sample controller (invented, not a real device)',
  mapping: 'standard',
  timestamp: 4000,
  buttons: range(17).map((i) => ({ value: pressed[i] || 0, pressed: !!pressed[i] })),
  axes: [-0.62, -0.48, 0.031, -0.018],
};

// Left stick: a slightly square gate. Right stick: a worn one that falls short on one side.
function circ(shape) {
  const t = createCircularityTracker();
  range(1440).forEach((i) => {
    const a = (i / 1440) * 2 * Math.PI;
    const r = shape(a);
    addCirclePoint(t, r * Math.cos(a), r * Math.sin(a));
  });
  return circularityReport(t);
}

const rest = (cx, cy) => range(720).map((i) => ({ x: cx + 0.004 * Math.sin(i * 1.7), y: cy + 0.004 * Math.cos(i * 2.3) }));

export function sampleGamepad(deadzone = 0.1) {
  const times = [];
  range(300).forEach((i) => times.push(4000 - (299 - i) * 4 + [0, 0.3, -0.2, 0.1, -0.1][i % 5]));
  return {
    pad: PAD,
    deadzone,
    tested: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15],
    trails: {
      left: range(60).map((i) => ({ x: -0.62 * ((i + 1) / 60), y: -0.48 * ((i + 1) / 60) - 0.18 * Math.sin((i / 59) * Math.PI) })),
      right: range(60).map((i) => ({ x: 0.031 + 0.01 * Math.sin(i), y: -0.018 + 0.01 * Math.cos(i * 1.3) })),
    },
    trig: {
      l2: range(240).map((i) => (i > 40 && i < 130 ? Math.max(0, Math.sin(((i - 40) / 90) * Math.PI)) : 0)),
      r2: range(240).map((i) => (i < 150 ? 0 : Math.min(0.68, (i - 150) / 60))),
    },
    rate: updateRateFromTimestamps(times),
    hist: histogram(movementGaps(times), { binWidth: 0.5, bins: 32 }),
    drift: { status: 'done', left: driftStats(rest(0.012, -0.009)), right: driftStats(rest(0.031, -0.018)) },
    circ: {
      active: false,
      left: circ((a) => 0.985 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.45),
      right: circ((a) => 0.99 - 0.13 * Math.max(0, Math.cos(a - 0.6)) ** 3),
    },
  };
}

// A DualShock 4 style USB report 0x01 with invented values.
export function sampleSonyReport() {
  const b = new Uint8Array(64);
  [0x01, 48, 66, 132, 125, 0x23, 0x02, 0x00, 0, 173].forEach((v, i) => { b[i] = v; });
  b[10] = 0x34; b[11] = 0x12; // sensor timestamp
  b[13] = 0x00; b[14] = 0x06; // gyro X
  b[21] = 0x00; b[22] = 0x20; // accel Y, about 1 g
  return { name: 'Sample HID report', productId: 0x09cc, family: 'DS4', count: 1284, bytes: b };
}

export function sampleMouse({ chatterMs = 50, doubleClickMs = 500 } = {}) {
  const times = range(400).map((i) => 1000 + i + [0, 0.12, -0.1, 0.06, -0.08][i % 5]);
  const presses = [
    [0, 1000], [0, 1180], [0, 2400], [0, 2418], [2, 3000], [1, 3600],
    [0, 4200], [0, 4390], [2, 5100], [3, 5800], [4, 6300], [0, 7000], [0, 7024],
  ].map(([button, time]) => ({ button, time }));
  const wheel = [-100, -100, -100, 100, -100, -100, 100, 100, 100, 100, 100].map((dy, i) => ({
    dx: 0, dy, mode: 0, t: 8000 + i * 120 - (i === 3 ? 80 : 0),
  }));
  const series = range(100).map((i) => 992 + Math.round(7 * Math.sin(i / 3) + 4 * Math.cos(i * 1.9)));
  return {
    held: [0],
    clicks: analyzeClicks(presses, { chatterMs, doubleClickMs }),
    rateNow: series[series.length - 1],
    series,
    summary: summarizeSeries(series),
    intervals: intervalStats(movementGaps(times)),
    hist: histogram(movementGaps(times), { binWidth: 0.25, bins: 32 }),
    wheel: summarizeWheel(wheel),
    wheelLast: [...wheel].reverse(),
    reversals: wheelReversals(wheel).length,
    path: range(260).map((i) => {
      const a = (i / 259) * Math.PI * 3.4;
      return { x: 0.12 + (i / 259) * 0.76, y: 0.5 + 0.3 * Math.sin(a) };
    }),
    dpi: { measuring: false, distance: '10', unit: 'cm', axis: 'x', counts: 6287, result: dpiFromCounts(6287, 10, 'cm'), error: '', note: '' },
  };
}
