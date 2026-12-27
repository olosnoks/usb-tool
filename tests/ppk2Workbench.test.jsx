import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import PowerProfilerWorkbench from '../src/components/tools/PowerProfilerWorkbench.jsx';
import { createSampleCapture, SAMPLE_SECONDS } from '../src/data/samples/power-profilerSample.js';
import {
  SampleRing, rangeStats, captureStats, envelope, Ppk2Device, PPK2_BUFFER_BYTES, SAMPLE_RATE_HZ,
} from '../src/utils/ppk2.js';
import {
  batteryLifeHours, fmtLife, viewRange, zoomView, panView, currentAxis, tracePaths, lanePaths,
  outputOnMessage, raiseVoltageMessage, profilerLamp,
} from '../src/utils/ppk2View.js';

// Server render of the idle (no PPK2 connected) tool: proves the module loads without a browser
// and shows only the disconnected state, with no readings.
describe('PowerProfilerWorkbench', () => {
  it('renders the disconnected state without readings', () => {
    const html = renderToString(<PowerProfilerWorkbench />);
    expect(html).toContain('Power Profiler (PPK2)');
    expect(html).toContain('DISCONNECTED');
    expect(html).toContain('Connect PPK2');
    expect(html).toContain('Sample device');
    expect(html).toContain('Source meter');
    expect(html).toContain('Ampere meter');
    expect(html).toContain('Drag on the chart');
    expect(html).toContain('data-empty-state');
    expect(html).not.toContain('MEASURING');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the sample device and keeps hardware controls off', () => {
    const html = renderToString(<PowerProfilerWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('>CONNECTED<');
    expect(html).not.toContain('Connect PPK2');
    expect(html).toContain('ppk2-chart');
    expect(html).toContain('Whole capture');
    expect(html).toMatch(/data-testid="ppk2-output"[^>]*disabled=""/);
  });
});

describe('sample capture', () => {
  it('is deterministic and looks like a sleeping node with radio bursts', () => {
    const a = createSampleCapture(1);
    const b = createSampleCapture(1);
    expect(a.total).toBe(SAMPLE_RATE_HZ);
    expect(a.sum).toBe(b.sum);
    const stats = captureStats(a, 3);
    expect(stats.avgUa).toBeGreaterThan(20);
    expect(stats.avgUa).toBeLessThan(300);
    expect(stats.maxUa).toBeGreaterThan(8000);
    expect(SAMPLE_SECONDS).toBeGreaterThanOrEqual(5);
  });
});

describe('ring summaries', () => {
  const fill = (ring, n, offset = 0) => {
    const uA = Float32Array.from({ length: n }, (_, i) => ((i + offset) * 37) % 101);
    const bits = Uint8Array.from({ length: n }, (_, i) => ((i + offset) >> 3) & 0xff);
    ring.push(uA, bits);
  };

  it('gives the same stats and envelope with and without block summaries, after wrapping', () => {
    const fast = new SampleRing(1000, 50);
    const slow = new SampleRing(1000, 7); // not a divisor: no summaries
    expect(slow.blockSize).toBe(0);
    for (const ring of [fast, slow]) { fill(ring, 1500); fill(ring, 333, 1500); }
    for (const [a, b] of [[fast.oldest, fast.total], [fast.oldest + 13, fast.total - 7]]) {
      expect(rangeStats(fast, a, b, 3)).toEqual(rangeStats(slow, a, b, 3));
      expect(envelope(fast, a, b, 9)).toEqual(envelope(slow, a, b, 9));
    }
  });

  it('keeps whole-capture figures after old samples are overwritten', () => {
    const ring = new SampleRing(10);
    ring.push(Float32Array.of(500, 1, 1, 1, 1, 1, 1, 1, 1, 1), new Uint8Array(10));
    ring.push(new Float32Array(10).fill(1), new Uint8Array(10));
    expect(captureStats(ring).maxUa).toBe(500);
    expect(captureStats(ring).samples).toBe(20);
    expect(rangeStats(ring, ring.oldest, ring.total).maxUa).toBe(1);
  });
});

describe('PPK2 port handling', () => {
  const fakePort = (streams) => {
    const port = {
      opened: null, closed: 0,
      async open(o) { this.opened = o; },
      async close() { this.closed += 1; },
      get readable() { return streams[0]; },
      shift() { streams.shift(); },
    };
    return port;
  };

  it('asks for a large buffer and closes the port after an unplug', async () => {
    let ctl;
    const port = fakePort([new ReadableStream({ start: (c) => { ctl = c; } })]);
    const dev = new Ppk2Device(port);
    const gone = new Promise((res) => { dev.onDisconnect = res; });
    await dev.open();
    ctl.error(Object.assign(new Error('device lost'), { name: 'NetworkError' }));
    expect((await gone).message).toBe('device lost');
    expect(port.opened.bufferSize).toBe(PPK2_BUFFER_BYTES);
    expect(port.closed).toBe(1);
    await dev.close();
    expect(port.closed).toBe(1);
  });

  it('reports a buffer overrun and keeps reading instead of disconnecting', async () => {
    let ctl;
    const second = new ReadableStream({ start: () => {} });
    const port = fakePort([new ReadableStream({ start: (c) => { ctl = c; } }), second]);
    const dev = new Ppk2Device(port);
    let disconnected = false;
    dev.onDisconnect = () => { disconnected = true; };
    const lost = new Promise((res) => { dev.onDataLoss = (e) => { res(e); }; });
    await dev.open();
    port.shift();
    ctl.error(Object.assign(new Error('overrun'), { name: 'BufferOverrunError' }));
    expect((await lost).name).toBe('BufferOverrunError');
    expect(disconnected).toBe(false);
    expect(dev.isOpen).toBe(true);
    await dev.close();
  });
});

describe('view maths', () => {
  it('estimates battery life and rejects nonsense inputs', () => {
    expect(batteryLifeHours(220, 80, 100)).toBeCloseTo(1760);
    expect(fmtLife(1760)).toBe('73.3 days');
    expect(batteryLifeHours(0, 80, 100)).toBeNull();
    expect(batteryLifeHours(220, 120, 100)).toBeNull();
    expect(batteryLifeHours(220, 80, null)).toBeNull();
  });

  it('follows the newest sample, zooms around the pointer and pans', () => {
    expect(viewRange({ span: 100, end: null }, 0, 1000)).toEqual({ from: 900, to: 1000 });
    expect(viewRange({ span: 5000, end: null }, 0, 1000)).toEqual({ from: 0, to: 1000 });
    const z = zoomView({ span: 1000, end: null }, 0.5, 0, 0, 1000, false);
    expect(viewRange(z, 0, 1000)).toEqual({ from: 0, to: 500 });
    expect(zoomView({ span: 1000, end: null }, 0.5, 0, 0, 1000, true).end).toBeNull();
    const p = panView(z, 1, 0, 1000);
    expect(p.end).toBeNull();
    expect(panView({ span: 200, end: 500 }, -10, 0, 1000).end).toBe(200);
  });

  it('builds log and linear axes and drawable paths', () => {
    const log = currentAxis(8600, true);
    expect(log.ticks[0]).toBeCloseTo(0.1);
    expect(log.ticks.at(-1)).toBe(10000);
    expect(log.yOf(0)).toBe(1);
    expect(currentAxis(100, false).yOf(0)).toBe(1);
    const ring = new SampleRing(8);
    ring.push(Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8), Uint8Array.of(1, 1, 0, 0, 1, 0, 1, 1));
    const env = envelope(ring, 0, 8, 4);
    expect(tracePaths(env, log, 100, 10).band).toMatch(/^M.*Z$/);
    const lane = lanePaths(env, 0, 100, 14);
    expect(lane.line).toBe('M0,2H25V12H50M75,2H100');
    expect(lane.busy).toBe('M50,2H75V12H50Z');
  });

  it('names the voltage in every confirmation', () => {
    expect(outputOnMessage('source', 3300)).toContain('3.300 V');
    expect(outputOnMessage('ampere', 5000)).toContain('5.000 V');
    expect(raiseVoltageMessage(1800, 3300, true)).toContain('from 1.800 V to 3.300 V');
  });

  it('keeps the lamp honest', () => {
    expect(profilerLamp({ sample: true, connected: true }).label).toBe('SAMPLE');
    expect(profilerLamp({ lost: true }).state).toBe('offline');
    expect(profilerLamp({ connected: true, measuring: true }).label).toBe('MEASURING');
    expect(profilerLamp({ connected: true }).label).toBe('CONNECTED');
  });
});
