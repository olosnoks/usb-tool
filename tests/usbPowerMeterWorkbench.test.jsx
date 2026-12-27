import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import UsbPowerMeterWorkbench, { powerMeterLamp, recordSamples } from '../src/components/tools/UsbPowerMeterWorkbench.jsx';
import { buildPowerMeterSample, sampleGroups } from '../src/data/samples/usb-power-meterSample';
import { createSessionStats, createAlarmState, guessChargingProtocol } from '../src/utils/usbPowerMeter';

const render = (props) => renderToString(<UsbPowerMeterWorkbench {...props} />).replace(/<!-- -->/g, '');

// Server render of the idle (not connected) tool: proves the module loads without
// browser APIs and that the idle state shows no readings.
describe('UsbPowerMeterWorkbench', () => {
  it('renders the disconnected state with both meter families and no readings', () => {
    const html = render();
    expect(html).toContain('RuiDeng UM24C / UM25C / UM34C');
    expect(html).toContain('FNIRSI FNB48 / FNB58 / C1');
    expect(html).toContain('Not connected');
    expect(html).toContain('Only real readings from the meter are shown');
    expect(html).toContain('Export CSV');
    expect(html).toContain('Samples:');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('USB-METER');
    expect(html).not.toMatch(/Receiving/);
    expect(html).not.toContain('Simulated data.');
  });

  it('labels the sample device, lamps it SAMPLE and disables Connect with a reason', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data.');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('Sample device: exit the sample to use hardware.');
    expect(html).toContain('QC 2.0 9 V levels');
    expect(html).toContain('10:00');
    expect(html).toContain('data-testid="upm-chart"');
    expect(html).not.toMatch(/Receiving/);
  });

  it('lists the sample data groups on the Meter tab', () => {
    expect(render({ initialSample: true, initialTab: 'meter' })).toContain('1520.400');
  });

  it('puts the lamp in the right state', () => {
    expect(powerMeterLamp({ sample: true, connected: true }).label).toBe('SAMPLE');
    expect(powerMeterLamp({ lost: true }).state).toBe('offline');
    expect(powerMeterLamp({ connected: true }).label).toBe('Waiting');
    expect(powerMeterLamp({ connected: true, hasData: true }).state).toBe('ready');
    expect(powerMeterLamp({ connected: true, hasData: true, alarm: true }).label).toBe('Alarm');
    expect(powerMeterLamp({ connected: true, error: 'x' }).state).toBe('error');
  });

  it('keeps the newest rows when the buffer fills and counts what it dropped', () => {
    const store = { stats: createSessionStats(), rows: [], alarms: createAlarmState(), startMs: null, dropped: 0 };
    const samples = Array.from({ length: 100 }, (_, i) => ({ tMs: i * 10, volts: 5, amps: 1, watts: 5, tempC: 30 }));
    recordSamples(store, samples, {}, 64);
    expect(store.rows.length).toBeLessThanOrEqual(64);
    expect(store.rows[store.rows.length - 1].tMs).toBe(990);
    expect(store.rows.length + store.dropped).toBe(100);
    expect(store.startMs).toBe(0);
    expect(store.stats.count).toBe(100);
  });
});

describe('sample meter data', () => {
  it('is deterministic, time-ordered and self-consistent', () => {
    const rows = buildPowerMeterSample();
    expect(rows).toEqual(buildPowerMeterSample());
    expect(rows.every((r, i) => r.source === 'sample' && (i === 0 || r.tMs > rows[i - 1].tMs))).toBe(true);
    expect(rows.every((r) => Math.abs(r.watts - r.volts * r.amps) < 1e-9)).toBe(true);
    expect(guessChargingProtocol(rows[0])).toBe('QC handshake at 5 V');
    expect(sampleGroups(rows)).toHaveLength(10);
  });
});
