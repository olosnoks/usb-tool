import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import RtlSdrWorkbench, { rtlLamp, explainUsbError } from '../src/components/tools/RtlSdrWorkbench.jsx';
import { RtlSdrReceiver } from '../src/utils/rtlSdr.js';
import {
  planTune, parseMHz, fracToHz, freqDigits, passbandPeakDb, loadBookmarks, storeBookmarks, addBookmark,
  DEFAULT_BOOKMARKS, BOOKMARK_KEY, MIN_HZ, MAX_HZ,
} from '../src/utils/rtlSdr/tuning.js';
import { sampleSpectrum, SAMPLE_FLOOR_DB, SAMPLE_CENTER_HZ, SAMPLE_OFFSET_HZ, SAMPLE_RATE_HZ } from '../src/data/samples/rtl-sdrSample.js';

// Server render of the idle (not connected) tool: proves the module loads without a browser
// (no navigator.usb / AudioContext access at module or render time) and shows the idle state.
describe('RtlSdrWorkbench', () => {
  it('renders the disconnected state with the WebUSB connect button and the Zadig note', () => {
    const html = renderToString(<RtlSdrWorkbench />);
    expect(html).toContain('CONNECT RTL-SDR (WEBUSB)');
    expect(html).toContain('NOT CONNECTED');
    expect(html).toContain('R820T');
    expect(html).toContain('Zadig');
    expect(html).toContain('RECORD IQ (.CU8)');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('SDR-TUNE');
    expect(html).not.toContain('Simulated data');
  });

  it('labels sample mode and never reads as connected', () => {
    const html = renderToString(<RtlSdrWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('CONNECTED:');
    expect(html).toContain('data-testid="rtl-marker"');
    expect(html).toContain('data-hz="100300000"');
  });

  it('shows the generic broadcast bookmarks', () => {
    const html = renderToString(<RtlSdrWorkbench initialSample initialTab="marks" />);
    for (const b of DEFAULT_BOOKMARKS) expect(html).toContain(b.name);
  });

  it('lamp reports a lost dongle as offline and lets SAMPLE win', () => {
    expect(rtlLamp({ status: 'lost' })).toEqual({ state: 'offline', label: 'DONGLE LOST' });
    expect(rtlLamp({ sample: true, status: 'ready', streaming: true }).label).toBe('SAMPLE');
    expect(rtlLamp({ status: 'ready', deviceName: 'RTL2838' }).label).toBe('CONNECTED: RTL2838');
    expect(rtlLamp({ status: 'ready', streaming: true }).label).toBe('STREAMING');
  });

  it('adds the Zadig hint to driver errors only', () => {
    expect(explainUsbError(new Error('Unable to claim interface.'))).toContain('Zadig');
    expect(explainUsbError(new Error('R820T PLL did not lock'))).not.toContain('Zadig');
  });
});

describe('RTL-SDR tuning helpers', () => {
  it('keeps the centre for a channel in view and retunes outside it', () => {
    expect(planTune(100.5e6, 100e6, 2048000)).toEqual({ centerHz: 100e6, offsetHz: 500000 });
    expect(planTune(105e6, 100e6, 2048000)).toEqual({ centerHz: 105e6, offsetHz: 0 });
    expect(planTune(1e6, 100e6, 2048000).centerHz).toBe(MIN_HZ);
    expect(planTune(3e9, 100e6, 2048000).centerHz).toBe(MAX_HZ);
  });

  it('parses typed MHz and rejects junk and out of range values', () => {
    expect(parseMHz(' 98.5 ')).toBe(98500000);
    for (const bad of ['', '98.5abc', '10', '2000', '-99']) expect(parseMHz(bad)).toBeNull();
  });

  it('maps a display position to a frequency and splits the readout into digits', () => {
    expect(fracToHz(0.5, 100e6, 2e6)).toBe(100e6);
    expect(fracToHz(0.75, 100e6, 2e6)).toBe(100.5e6);
    const d = freqDigits(100300000);
    expect(d.map((x) => x.digit).join('')).toBe('0100300000');
    expect(d[0].leading).toBe(true);
    expect(d[1]).toMatchObject({ digit: '1', step: 100000000, leading: false });
  });

  it('reads the peak inside the channel filter only', () => {
    const spec = new Float32Array(100).fill(-60);
    spec[75] = -20;
    expect(passbandPeakDb(spec, 1e6, 250000, 20000)).toBe(-20);
    expect(passbandPeakDb(spec, 1e6, -250000, 20000)).toBe(-60);
    expect(passbandPeakDb(null, 1e6, 0, 1)).toBeNull();
  });

  it('stores bookmarks, survives bad storage and keeps an emptied list empty', () => {
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    expect(loadBookmarks(storage)).toEqual(DEFAULT_BOOKMARKS);
    const list = addBookmark([], { name: '', hz: 99.3e6, mode: 'WFM' });
    expect(list[0].name).toBe('99.300 MHz');
    expect(addBookmark(list, { name: 'again', hz: 99.3e6, mode: 'WFM' })).toHaveLength(1);
    expect(addBookmark(list, { name: 'x', hz: 1090e6, mode: 'ADSB' })).toBe(list);
    storeBookmarks([], storage);
    expect(loadBookmarks(storage)).toEqual([]);
    mem.set(BOOKMARK_KEY, '{not json');
    expect(loadBookmarks(storage)).toEqual(DEFAULT_BOOKMARKS);
  });

  it('sample spectrum is repeatable and has its strongest carrier at the sample marker', () => {
    const a = sampleSpectrum();
    expect(a).toHaveLength(1024);
    expect(Array.from(sampleSpectrum())).toEqual(Array.from(a));
    expect(passbandPeakDb(a, SAMPLE_RATE_HZ, SAMPLE_OFFSET_HZ, 200000)).toBeGreaterThan(SAMPLE_FLOOR_DB + 25);
    expect(SAMPLE_CENTER_HZ + SAMPLE_OFFSET_HZ).toBe(100300000);
  });
});

describe('RtlSdrReceiver concurrency', () => {
  it('runs overlapping control operations one at a time', async () => {
    const rx = new RtlSdrReceiver({});
    const trace = [];
    rx.demod = {
      openI2C: async () => trace.push('open'),
      closeI2C: async () => trace.push('close'),
      setRtlAgc: async () => trace.push('agc'),
    };
    rx.tuner = { setFrequency: () => new Promise((r) => setTimeout(r, 5)).then(() => trace.push('freq')), setGain: async () => trace.push('gain') };
    await Promise.all([rx.tune(100e6), rx.setGain(null), rx.setRtlAgc(true)]);
    expect(trace).toEqual(['open', 'freq', 'close', 'open', 'gain', 'close', 'agc']);
  });

  it('a restart retires the stopped read loop instead of running two', async () => {
    const pending = [];
    const rx = new RtlSdrReceiver({ bulkRead: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) });
    rx.demod = { resetBuffer: async () => {} };
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const got = [];
    const first = rx.startStreaming(() => got.push('old'));
    await tick();
    rx.stopStreaming();
    const second = rx.startStreaming(() => got.push('new'));
    await tick();
    pending[0].resolve(new Uint8Array(2));
    await first;
    expect(got).toEqual([]);
    expect(rx.streaming).toBe(true);
    pending[1].resolve(new Uint8Array(2));
    await tick();
    expect(got).toEqual(['new']);
    rx.stopStreaming();
    pending[2].reject(new Error('closed'));
    await second.catch(() => {});
  });
});
