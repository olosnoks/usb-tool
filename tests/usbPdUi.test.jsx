import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import UsbPdWorkbench from '../src/components/tools/UsbPdWorkbench';
import { addSample, contractVoltage, lampStatus, limitReason, logStats, logToCsv, nvmDiff } from '../src/utils/usbPdPanel';
import { decodeNvm, nvmFromText } from '../src/utils/usbPdDriver';
import { SAMPLE_NVM_TEXT, SAMPLE_STATUS } from '../src/data/samples/usb-pdSample';

const render = (props) => renderToString(<UsbPdWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('PD Trigger faceplate', () => {
  it('opens with no device: empty state, blank displays, Connect', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No trigger board on the bench');
    expect(html).toContain('--.--');
    expect(html).toContain('No adapter');
    expect(html).toContain('Sample device');
    expect(html).not.toContain('Simulated data');
  });

  it('sample mode is labelled, never "connected", and locks the keys', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('Source attached');
    expect(html).toMatch(/data-testid="pd-key-9"[^>]*disabled=""[^>]*title="Sample device/);
    expect(html).toContain('15.02');
  });

  it('keeps hardware jobs off in the sample NVM and meter panes', () => {
    expect(render({ initialSample: true, initialTab: 'nvm' })).toContain('Writing is off for the sample device.');
    expect(render({ initialSample: true, initialTab: 'log' })).toContain('mAh');
    expect(render({ initialSample: true, initialTab: 'caps' })).toContain('3.3-21 V');
  });

  it('sample NVM matches the sample status', () => {
    const d = decodeNvm(nvmFromText(SAMPLE_NVM_TEXT));
    expect(d.pdoCount).toBe(SAMPLE_STATUS.sink.count);
    expect(d.pdos.map((p) => [p.voltageV, p.currentA])).toEqual(SAMPLE_STATUS.sink.pdos.map((p) => [p.voltageV, p.currentA]));
  });
});

describe('faceplate logic', () => {
  const status = (position, count, extra = {}) => ({
    attached: true, rdo: { position, capabilityMismatch: false, ...extra },
    sink: { count, pdos: [{ voltageV: 5 }, { voltageV: 15 }, { voltageV: 20 }] }
  });

  it('only states a contract voltage it can know', () => {
    expect(contractVoltage(status(1, 3)).voltageV).toBe(5);
    expect(contractVoltage(status(4, 2)).voltageV).toBe(15);
    expect(contractVoltage(status(4, 3)).voltageV).toBe(null);
    expect(contractVoltage(status(3, 2, { capabilityMismatch: true })).voltageV).toBe(5);
    expect(contractVoltage({ ...status(2, 2), attached: false })).toBe(null);
  });

  it('goes offline when the adapter is lost, and SAMPLE wins over everything', () => {
    expect(lampStatus({ lost: true })).toEqual({ state: 'offline', label: 'Adapter unplugged' });
    expect(lampStatus({ sample: true, connected: true, attached: true }).label).toBe('SAMPLE');
    expect(lampStatus({ connected: true, readError: true }).state).toBe('error');
    expect(lampStatus({ connected: true, attached: true }).state).toBe('ready');
  });

  it('refuses above the output limit', () => {
    expect(limitReason(15, 12)).toMatch(/above the 12 V/);
    expect(limitReason(12, 12)).toBe('');
  });

  it('integrates charge and energy and exports CSV', () => {
    const r = { voltageV: 10, currentA: 2, powerW: 20 };
    const log = addSample(addSample([], r, 0), r, 3600000);
    expect(logStats(log)).toMatchObject({ count: 2, seconds: 3600, mAh: 2000, mWh: 20000 });
    expect(logToCsv(log).split('\n')[2]).toBe('3600.0,10.000,2.000,20.000,2000.000,20000.000');
  });

  it('lists the bytes that differ between two NVM images', () => {
    const a = nvmFromText(SAMPLE_NVM_TEXT);
    const b = a.map((s) => Uint8Array.from(s));
    b[3][4] ^= 1;
    expect(nvmDiff(a, b)).toEqual(['3:4']);
  });
});
