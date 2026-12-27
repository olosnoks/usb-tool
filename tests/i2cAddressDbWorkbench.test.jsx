import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import I2cAddressRefWorkbench, { scanSummary } from '../src/components/tools/I2cAddressRefWorkbench.jsx';
import { I2C_SAMPLE_SCAN } from '../src/data/samples/i2c-address-refSample.js';

// Server render of the idle tool: proves the module loads without a browser and shows the
// address map with its honest "reference only, no bus access" statement.
describe('I2cAddressRefWorkbench', () => {
  it('renders the address map idle state', () => {
    const html = renderToString(<I2cAddressRefWorkbench />);
    expect(html).toContain('I2C Address Reference');
    expect(html).toContain('This tool does not talk to any bus.');
    expect(html).toContain('Click an address to see the parts that use it.');
    expect(html).toContain('reserved by the I2C spec');
    expect(html).toContain('Paste scan result');
  });

  it('wears the product shell, with Load example as the idle action', () => {
    const html = renderToString(<I2cAddressRefWorkbench />);
    expect(html).toContain('data-product-shell');
    expect(html).toContain('I2C-MAP');
    expect(html).toContain('Load example scan');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example scan and marks what it holds', () => {
    const html = renderToString(<I2cAddressRefWorkbench initialText={I2C_SAMPLE_SCAN} initialSelected={0x68} />);
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html.match(/data-found="true"/g)).toHaveLength(5);
    expect(html).toContain('MPU-6050');
    expect([...scanSummary(I2C_SAMPLE_SCAN).found.keys()]).toEqual([0x27, 0x3C, 0x40, 0x68, 0x76]);
    expect(scanSummary(I2C_SAMPLE_SCAN).found.get(0x68).inUse).toBe(true);
  });

  it('does not call a pasted scan a sample, and says when nothing was read', () => {
    const real = renderToString(<I2cAddressRefWorkbench initialText="0x3C" />);
    expect(real).not.toContain('Simulated data');
    expect(real).toContain('Copy table');
    expect(renderToString(<I2cAddressRefWorkbench initialText="hello" />)).toContain('No addresses found in the pasted text.');
  });

  it('renders the parts, converter and planner tabs', () => {
    expect(renderToString(<I2cAddressRefWorkbench initialTab="parts" />)).toContain('click a row to open its address');
    expect(renderToString(<I2cAddressRefWorkbench initialTab="convert" />)).toContain('0x79');
    expect(renderToString(<I2cAddressRefWorkbench initialTab="plan" />)).toContain('Plan a bus');
    expect(renderToString(<I2cAddressRefWorkbench initialTab="plan" initialPicked={['bme280', 'bmp280']} />)).toContain('Fits on one bus');
    expect(renderToString(<I2cAddressRefWorkbench initialTab="plan" initialPicked={['vl53l0x', 'tcs34725']} />)).toContain('do not fit on one bus');
  });
});
