import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import ElectronicsCalcWorkbench from '../src/components/tools/ElectronicsCalcWorkbench.jsx';
import { CALCS, GROUPS, solveCalc, reportText, tableCsv, bandChoices } from '../src/components/tools/ElectronicsCalcModels.jsx';
import { EXAMPLES, initialValues } from '../src/data/samples/electronics-calcSample.js';
import {
  parseSI, formatSI, hasSIPrefix, quantity, parseCapacityMah, parseWidthMm, nearestESeries, eSeriesBase,
  uartBaudTable, uartStm32, dividerPairs, i2cPullup, decodeResistor, batteryLife, voltageToCode, ledResistor,
  dividerTolerance, timer555Astable, timer555Mono,
} from '../src/utils/electronicsCalc.js';

describe('ElectronicsCalcWorkbench', () => {
  it('renders the calculator list and the UART calculator with real results', () => {
    const html = renderToString(<ElectronicsCalcWorkbench />);
    expect(html).toContain('Electronics Calculators');
    expect(html).toContain('BENCH-CALC');
    for (const [, ids] of GROUPS) for (const id of ids) expect(html).toContain(CALCS[id].name.replace('&', '&amp;').replace("'", '&#x27;'));
    expect(html).toContain('AVR USART, normal');
    expect(html).toContain('Standard bauds');
    expect(html).toContain('Example values');
  });

  it('renders every calculator', () => {
    for (const id of Object.keys(CALCS)) {
      const html = renderToString(<ElectronicsCalcWorkbench initialCalc={id} />);
      expect(html, id).toContain('data-readouts');
    }
  });

  it('solves every labelled example, except the one that shows an impossible bus', () => {
    for (const [id, list] of Object.entries(EXAMPLES)) {
      for (const e of list) {
        const res = solveCalc(id, e.values);
        expect(res.error, `${id}: ${e.label}`).toBeUndefined();
        expect(res.out.readouts.length).toBeGreaterThan(0);
        expect(reportText(id, e.values, res.out, 'E24')).toContain('Results');
      }
    }
    expect(solveCalc('i2c', EXAMPLES.i2c[2].values).out.warnings.length).toBeGreaterThan(0);
    expect(Object.keys(initialValues())).toEqual(Object.keys(CALCS));
  });

  it('reports readable errors and exports tables as CSV', () => {
    expect(solveCalc('adc', { ...EXAMPLES.adc[0].values, code: '' }).error).toMatch(/whole number/);
    expect(solveCalc('rc', { ...EXAMPLES.rc[0].values, r: '-1' }).error).toMatch(/positive/);
    expect(solveCalc('ohm', { V: '1', I: '', R: '', P: '' }).error).toMatch(/exactly two/);
    const csv = tableCsv(solveCalc('uart', EXAMPLES.uart[0].values).out.tables[1]);
    expect(csv.split('\n')[0]).toBe('Baud,AVR,AVR U2X,STM32 16x,ESP32');
    expect(csv.split('\n')).toHaveLength(13);
  });

  it('offers only meaningful colours per band', () => {
    expect(bandChoices(4, 0)).not.toContain('gold');
    expect(bandChoices(4, 3)).not.toContain('black');
    expect(bandChoices(6, 5)).not.toContain('white');
  });
});

describe('fixed bugs', () => {
  it('reads meg, Greek mu and R47', () => {
    expect(parseSI('1meg')).toBe(1e6);
    expect(parseSI('10\u03bcF')).toBeCloseTo(1e-5, 15);
    expect(parseSI('R47')).toBe(0.47);
    expect(formatSI(999.96, 'Ω')).toBe('1 kΩ');
  });

  it('a typed prefix beats the unit picker', () => {
    expect(hasSIPrefix('4k7')).toBe(true);
    expect(hasSIPrefix('3.3V')).toBe(false);
    expect(quantity('4.7', 1000)).toBe(4700);
    expect(quantity('330k', 1000)).toBe(330000);
    expect(quantity('', 1000)).toBeNull();
  });

  it('does not read the m of mAh or mm as milli', () => {
    expect(parseCapacityMah('1000mAh')).toBe(1000);
    expect(parseCapacityMah('2.5Ah')).toBe(2500);
    expect(parseWidthMm('0.3mm', 0.0254)).toBe(0.3);
    expect(parseWidthMm('10mil')).toBeCloseTo(0.254, 9);
  });

  it('finds standard values at any magnitude and ignores float noise', () => {
    expect(nearestESeries(130e-9, 'E24').value).toBeCloseTo(130e-9, 15);
    expect(nearestESeries(47e-12, 'E12').value).toBeCloseTo(47e-12, 18);
    expect(nearestESeries(2.2e9, 'E6').value).toBeCloseTo(2.2e9, 0);
    expect(nearestESeries((3.6 - 3.3) / 0.001, 'E24', 'up').value).toBe(300);
    expect(ledResistor({ vs: 3.6, vf: 3.3, currentA: 0.001 }).rStd).toBe(300);
  });

  it('offers a sensible divider pair first, not the lowest-resistance one', () => {
    const [best] = dividerPairs({ vin: 5, vout: 3.3 });
    expect(best.r1 + best.r2).toBeGreaterThan(3e3);
    expect(best.r1 + best.r2).toBeLessThan(40e3);
  });

  it('uses the IEC value 9.20 in E192', () => {
    expect(eSeriesBase('E192')).toContain(9.2);
    expect(eSeriesBase('E192')).not.toContain(9.19);
  });

  it('computes the STM32 table column with the chosen oversampling', () => {
    const [row] = uartBaudTable({ fcpu: 16e6, bauds: [921600], oversample: 8 });
    expect(row.stm32.errorPct).toBeCloseTo(uartStm32({ fck: 16e6, baud: 921600, oversample: 8 }).errorPct, 9);
  });

  it('rejects inputs that used to give nonsense', () => {
    expect(() => i2cPullup({ vdd: 0.3, cb: 1e-10 })).toThrow(/VOL/);
    expect(() => decodeResistor(['brown', 'black', 'red', 'black'])).toThrow(/tolerance/);
    expect(() => batteryLife({ capacityMah: 100, activeA: 1, sleepA: -1, dutyPct: 50 })).toThrow(/negative/);
    expect(voltageToCode({ voltage: 3 * (3.3 / 4096), bits: 12, vref: 3.3 }).code).toBe(3);
  });
});

describe('new calculations', () => {
  it('gives worst-case divider output', () => {
    const w = dividerTolerance({ vin: 10, r1: 1000, r2: 1000, tolerancePct: 1 });
    expect(w.nominal).toBe(5);
    expect(w.min).toBeCloseTo(4.95, 9);
    expect(w.max).toBeCloseTo(5.05, 9);
  });

  it('solves the 555 astable and monostable', () => {
    const a = timer555Astable({ r1: 1000, r2: 68000, c: 10e-6 });
    expect(a.freq).toBeCloseTo(1.0526, 3);
    expect(a.dutyPct).toBeCloseTo(50.36, 1);
    expect(timer555Mono({ r: 100e3, c: 10e-6 }).width).toBeCloseTo(1.0986, 4);
  });
});
