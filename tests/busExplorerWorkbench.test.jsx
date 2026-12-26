import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import BusExplorerWorkbench, { busLamp } from '../src/components/tools/BusExplorerWorkbench';
import { changedRegisters } from '../src/components/tools/bus/I2cWorkspace';

const render = (props) => renderToString(<BusExplorerWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('BusExplorerWorkbench', () => {
  it('opens empty: wiring, one primary action, no invented devices', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No adapter on the bus');
    expect(html).toContain('Connect Bus Pirate');
    expect(html).toContain('Sample device');
    expect(html).toContain('No adapter');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain('data-testid="bus-grid"');
  });
  it('sample mode is labelled, lit, decoded and keeps hardware actions off', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).not.toContain('Adapter ready');
    expect(html).toContain('data-testid="bus-grid"');
    expect(html).toContain('MPU-6050');
    expect(html).toContain('data-testid="bus-regmap"');
    expect(html).toContain('data-changed="true"');
    for (const label of ['Write register', 'Transfer', 'Run', 'Erase chip', 'Dump']) {
      const at = html.indexOf(`<span>${label}</span></button>`);
      expect(at, label).toBeGreaterThan(0);
      expect(html.slice(html.lastIndexOf('<button', at), at), label).toContain('disabled=""');
    }
  });
  it('has EEPROM and SPI views with sample data', () => {
    expect(render({ initialSample: true, initialAddress: 0x50, initialTab: 'eeprom' })).toContain('SAMPLE SENSOR BO');
    const spi = render({ initialSample: true, initialMode: 'spi' });
    expect(spi).toContain('W25Q64');
    expect(spi).toContain('data-testid="bus-lanes"');
  });
  it('lamp follows the state; a lost adapter reads offline', () => {
    expect(busLamp({ sample: true, connected: true }).label).toBe('SAMPLE');
    expect(busLamp({ lost: true })).toEqual({ state: 'offline', label: 'Adapter lost' });
    expect(busLamp({ connected: false }).state).toBe('offline');
    expect(busLamp({ connected: true, busy: 'Scanning' })).toEqual({ state: 'busy', label: 'Scanning' });
    expect(busLamp({ connected: true, error: 'x' }).state).toBe('error');
    expect(busLamp({ connected: true }).state).toBe('ready');
  });
  it('highlights only registers present in both reads', () => {
    expect([...changedRegisters([1, 2, null, 4], [1, 3, 5, null])]).toEqual([1]);
  });
});
