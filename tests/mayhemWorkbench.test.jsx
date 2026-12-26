import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
vi.mock('leaflet', () => ({ default: {} }));
vi.mock('leaflet.heat', () => ({}));
import PortapackWorkbench from '../src/components/tools/PortapackWorkbench.jsx';
import { findPeaks, bookmarkNear } from '../src/components/tools/hackrf/ReceiverDeck.jsx';
import { stepDigit, setDigit } from '../src/components/tools/portapack/FrequencyDial.jsx';
import { createSampleDriver, sampleSpectrum, SAMPLE_CARRIERS, SAMPLE_FLOOR_DB } from '../src/data/samples/mayhemSample.js';
import { MayhemPortaPackDriver } from '../src/utils/mayhemDriver.js';
import { Demodulator, channelBandwidthHz } from '../src/utils/hackrfDemod.js';

describe('PortaPack workbench states', () => {
  it('opens on the receiver with an empty state and an offline lamp', () => {
    const html = renderToString(<PortapackWorkbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('data-state="offline"');
    expect(html).toContain('SDR-RX');
    expect(html).toContain('data-testid="frequency-dial"');
    expect(html).not.toContain('Simulated data');
  });
  it('labels the sample receiver and never calls it connected', () => {
    const html = renderToString(<PortapackWorkbench initialSample />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('data-state="ready"');
    expect(html).not.toContain('data-empty-state');
  });
});

describe('sample receiver', () => {
  it('has a deterministic spectrum with the made-up carriers above the floor', () => {
    const a = sampleSpectrum(432920000, 434920000);
    expect(Array.from(sampleSpectrum(432920000, 434920000))).toEqual(Array.from(a));
    const peaks = findPeaks(a, 432920000, 434920000, -60);
    for (const c of SAMPLE_CARRIERS.filter((x) => x.hz > 433e6 && x.hz < 434.4e6)) {
      expect(peaks.some((p) => Math.abs(p.freqHz - c.hz) <= c.widthHz)).toBe(true);
    }
    expect(findPeaks(sampleSpectrum(2e9, 2.002e9), 2e9, 2.002e9, SAMPLE_FLOOR_DB + 10)).toEqual([]);
  });
  it('keeps tuning in the browser and refuses hardware work', async () => {
    const d = createSampleDriver();
    await d.sendCommand('freq 162400000');
    expect(d.frequency).toBe(162400000);
    await d.setSampleRate(8000000);
    expect(d.sampleRate).toBe(8000000);
    expect(d.usbDevice).toBeNull();
    expect(d.port).toBeNull();
    expect(() => d.startCapture()).toThrow(/WebUSB/);
    await expect(d.sweepBand({ startHz: 1e8, endHz: 2e8 })).rejects.toThrow(/WebUSB/);
    await expect(d.sendConsoleCommand('info')).rejects.toThrow(/not connected/);
  });
});

describe('scanner peaks', () => {
  it('lists one peak per signal, bridging small dips', () => {
    const cells = new Float32Array(100).fill(-80);
    [-40, -35, -70, -38].forEach((v, i) => { cells[20 + i] = v; });
    cells[60] = -30;
    const peaks = findPeaks(cells, 0, 100, -60);
    expect(peaks.map((p) => p.id)).toEqual([60, 21]);
    expect(peaks[0].freqHz).toBe(61);
  });
});

describe('digit tuning', () => {
  it('steps and replaces a single digit inside 1 MHz..6 GHz', () => {
    expect(stepDigit(433920000, 6, 1)).toBe(434920000);
    expect(stepDigit(433920000, 3, -1)).toBe(433919000);
    expect(setDigit(433920000, 8, 1)).toBe(133920000);
    expect(stepDigit(5999999999, 9, 1)).toBe(6000000000);
    expect(stepDigit(1500000, 6, -1)).toBe(1000000);
  });
});

describe('bookmarks and bandwidth', () => {
  it('finds the closest bookmark within the window', () => {
    const list = [{ freq: 100000000, label: 'a' }, { freq: 100008000, label: 'b' }];
    expect(bookmarkNear(list, 100006000, 12500).label).toBe('b');
    expect(bookmarkNear(list, 101000000, 12500)).toBeNull();
  });
  it('applies a chosen NFM width to the channel filter and ignores it for WFM', () => {
    const narrow = new Demodulator({ mode: 'NFM', bandwidthHz: 8000 });
    const normal = new Demodulator({ mode: 'NFM' });
    expect(narrow.chanI.s1.b0).toBeLessThan(normal.chanI.s1.b0);
    narrow.setBandwidth(null);
    expect(narrow.chanI.s1.b0).toBeCloseTo(normal.chanI.s1.b0, 12);
    expect(new Demodulator({ mode: 'WFM', bandwidthHz: 8000 }).chanI).toBeNull();
    expect(channelBandwidthHz('AM', 25000)).toBe(10000);
  });
});

describe('unplug', () => {
  it('drops to offline and reports why, without throwing', async () => {
    const d = new MayhemPortaPackDriver();
    d.isConnected = true;
    d.connectionType = 'webusb';
    d.usbDevice = { opened: false, close: async () => {} };
    const states = [];
    const lost = vi.fn();
    d.onStateChangeCallback = (s) => states.push(s);
    d.onLostCallback = lost;
    d._lost('the HackRF was unplugged');
    await new Promise((r) => setTimeout(r, 0));
    expect(lost).toHaveBeenCalledWith('the HackRF was unplugged');
    expect(states.at(-1).connectionType).toBeNull();
    expect(d.isConnected).toBe(false);
  });
});
