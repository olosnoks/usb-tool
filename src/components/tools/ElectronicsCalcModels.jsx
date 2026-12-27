/**
 * One entry per calculator: its inputs and a solve(ctx) that turns them into the
 * results, tables and drawing the workbench lays out. All maths is in utils.
 */
import React from 'react';
import {
  formatSI, formatDuration, quantity, parseSI, parseCapacityMah, parseWidthMm, I2C_MODES, RESISTOR_COLOURS,
  TOLERANCE_COLOURS, TEMPCO_COLOURS, E_SERIES_NAMES,
  uartAvr, uartStm32, uartEsp32, uartGeneric, uartBaudTable, i2cPullup, solveDivider, dividerPairs, dividerTolerance,
  ledResistor, decodeResistor, encodeResistor, nearestESeries, seriesTotal, parallelTotal, resistorCombos,
  rcTimeConstant, chargeTimeToPercent, lcResonance, rlcSeries, timer555Astable, timer555Mono, batteryLife,
  traceWidth, traceCurrent, traceTempRise, solveOhm, adcLsb, voltageToCode, codeToVoltage,
  dividerAdcVoltage, dividerFullScaleInput,
} from '../../utils/electronicsCalc.js';
import { Drawing, Wire, Dot, Term, Gnd, Txt, Res, Cap, Ind, Box, LineChart, ErrorBars, ResistorBody } from './ElectronicsCalcViews.jsx';

export const UNITS = {
  freq: { Hz: 1, kHz: 1e3, MHz: 1e6 },
  res: { 'Ω': 1, 'kΩ': 1e3, 'MΩ': 1e6 },
  cap: { pF: 1e-12, nF: 1e-9, 'µF': 1e-6, mF: 1e-3 },
  ind: { 'µH': 1e-6, mH: 1e-3, H: 1 },
  cur: { 'µA': 1e-6, mA: 1e-3, A: 1 },
  mah: { mAh: 1, Ah: 1000 },
  width: { mm: 1, mil: 0.0254 },
  any: { '×1p': 1e-12, '×1n': 1e-9, '×1µ': 1e-6, '×1': 1, '×1k': 1e3, '×1M': 1e6 },
};
export const DEFAULT_UNIT = { freq: 'MHz', res: 'Ω', cap: 'µF', ind: 'mH', cur: 'mA', mah: 'mAh', width: 'mm', any: '×1' };

const f = (key, label, extra = {}) => ({ key, label, ...extra });
const sel = (key, label, options) => ({ key, label, options });
const opts = (list) => list.map((x) => [x, x]);
const signed = (n, d = 2) => `${n >= 0 ? '+' : ''}${n.toFixed(d)} %`;
const VERDICT = { ok: 'OK (within ±2 %)', marginal: 'Marginal (±2 to ±3.5 %)', bad: 'Bad (beyond ±3.5 %)' };

/** Positive finite number or a readable error. */
function pos(n, label) {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Enter a positive value for ${label}.`);
  return n;
}
function num(n, label) {
  if (n === null || !Number.isFinite(n)) throw new Error(`Enter a valid value for ${label}.`);
  return n;
}

/** "Nearest E24" row for a computed resistance or capacitance. */
function std(label, value, unit, series) {
  const n = nearestESeries(value, series);
  return n ? [`${label}: nearest ${series}`, `${formatSI(n.value, unit)} (${signed(n.errorPct)})`] : [label, '—'];
}

const range = (from, to, count, log = false) => Array.from({ length: count }, (_, i) => {
  const t = i / (count - 1);
  return log ? from * (to / from) ** t : from + (to - from) * t;
});

// ---------------------------------------------------------------------------

const uart = {
  name: 'UART baud', formula: 'error = (actual − target) / target.  ok within ±2 %, marginal within ±3.5 %.',
  fields: () => [
    f('clock', 'MCU clock', { unit: 'freq' }), f('baud', 'Target baud'), f('esp', 'ESP32 APB clock', { unit: 'freq' }),
    sel('stmOver', 'STM32 oversampling', [['16', '16x (OVER8=0)'], ['8', '8x (OVER8=1)']]),
    sel('genOver', 'Generic oversampling', opts(['16', '8', '4', '1'])),
  ],
  solve({ q }) {
    const fc = pos(q('clock'), 'the MCU clock'); const b = pos(q('baud'), 'the baud rate'); const esp = pos(q('esp'), 'the ESP32 clock');
    const stmOver = Number(q.raw('stmOver')); const genOver = Number(q.raw('genOver'));
    const methods = [
      ['AVR USART, normal', 'UBRR', uartAvr({ fosc: fc, baud: b }), (r) => r.ubrr],
      ['AVR USART, U2X', 'UBRR', uartAvr({ fosc: fc, baud: b, u2x: true }), (r) => r.ubrr],
      [`STM32 USART (${stmOver}x)`, 'BRR', uartStm32({ fck: fc, baud: b, oversample: stmOver }), (r) => `0x${r.brr.toString(16).toUpperCase()} (${r.mantissa} + ${r.fraction}/${r.oversample})`],
      ['ESP32 UART', 'CLKDIV + FRAG/16', uartEsp32({ clockHz: esp, baud: b }), (r) => `${r.clkdiv} + ${r.frag}/16`],
      [`Generic divider (${genOver}x)`, 'divider', uartGeneric({ fclk: fc, baud: b, oversample: genOver }), (r) => r.divider],
    ];
    const table = uartBaudTable({ fcpu: fc, esp32Clock: esp, oversample: stmOver });
    const cell = (c) => (c ? { text: signed(c.errorPct), tone: c.status } : { text: 'n/a' });
    return {
      readouts: methods.slice(0, 4).map(([name, , r]) => ({ label: name.replace(' USART', ''), value: r.ok ? signed(r.errorPct) : 'n/a', tone: r.status, hint: r.ok ? VERDICT[r.status] : r.reason })),
      tables: [
        {
          title: 'Register settings', head: ['Method', 'Register', 'Value', 'Actual baud', 'Error'],
          rows: methods.map(([name, reg, r, show]) => [name, reg, r.ok ? String(show(r)) : r.reason, r.ok ? Math.round(r.actualBaud).toLocaleString('en-US') : '—', r.ok ? { text: signed(r.errorPct, 3), tone: r.status } : { text: 'n/a', tone: 'bad' }]),
        },
        {
          title: 'Standard bauds', head: ['Baud', 'AVR', 'AVR U2X', `STM32 ${stmOver}x`, 'ESP32'], csv: 'uart-baud-errors.csv',
          mark: table.findIndex((t) => t.baud === b),
          rows: table.map((t) => [String(t.baud), cell(t.avrNormal), cell(t.avrU2x), cell(t.stm32), cell(t.esp32)]),
        },
      ],
      figureTitle: `AVR U2X error by baud at ${formatSI(fc, 'Hz')}`,
      figure: <ErrorBars rows={table.map((t) => ({ baud: t.baud, cell: t.avrU2x }))} />,
    };
  },
};

const i2c = {
  name: 'I2C pull-up', formula: 'Rp min = (Vdd − VOL) / IOL     Rp max = tr / (0.8473 · Cb)     (NXP UM10204)',
  fields: (v) => {
    const m = I2C_MODES[v.mode] || I2C_MODES['400k'];
    return [
      f('vdd', 'Vdd', { suffix: 'V' }), f('cb', 'Bus capacitance Cb', { unit: 'cap' }),
      sel('mode', 'Mode', Object.entries(I2C_MODES).map(([k, x]) => [k, x.label])),
      f('vol', 'VOL override', { suffix: 'V', placeholder: `${m.vol}`, hint: 'blank = spec default' }),
      f('iol', 'IOL override', { suffix: 'A', placeholder: formatSI(m.iol, 'A'), hint: 'blank = spec default' }),
    ];
  },
  solve({ q, series }) {
    const vdd = pos(q('vdd'), 'Vdd'); const cb = pos(q('cb'), 'bus capacitance Cb');
    const vol = q('vol'); const iol = q('iol');
    if (vol !== null) num(vol, 'VOL'); if (iol !== null) num(iol, 'IOL');
    const mode = q.raw('mode');
    const r = i2cPullup({ vdd, cb, mode, series, vol: vol ?? undefined, iol: iol ?? undefined });
    const curve = range(10e-12, Math.max(r.cbMax, cb) * 1.2, 80, true).map((c) => [c, r.tr / (0.8473 * c)]).filter(([, y]) => y < r.rpMax * 6);
    return {
      readouts: [
        { label: 'Rp min (sink current)', value: formatSI(r.rpMin, 'Ω') },
        { label: 'Rp max (rise time)', value: formatSI(r.rpMax, 'Ω') },
        { label: `Recommended ${series}`, value: r.recommended ? formatSI(r.recommended, 'Ω') : 'none', tone: r.recommended ? 'ok' : 'bad' },
      ],
      rows: [
        ['Window', r.feasible ? 'Feasible' : 'Not feasible', r.feasible ? 'ok' : 'bad'],
        ['Rise-time limit tr', formatSI(r.tr, 's')], ['Bus capacitance limit', formatSI(r.cbMax, 'F')],
        ['VOL / IOL used', `${r.vol} V / ${formatSI(r.iol, 'A')}`],
        ...(r.recommended ? [['Sink current with that value', formatSI((vdd - r.vol) / r.recommended, 'A')]] : []),
      ],
      warnings: r.warnings,
      figureTitle: 'Bus wiring',
      figure: (
        <Drawing w={440} h={190} label="I2C bus with two pull-up resistors">
          <Txt x={20} y={16}>{`Vdd ${vdd} V`}</Txt>
          <Wire d="M90 24H200 M120 24v6 M180 24v6 M120 80V110 M180 80V140 M20 110H390 M20 140H390 M330 110v0" />
          <Res x={120} y={30} vertical /><Res x={180} y={30} vertical />
          <Dot x={120} y={110} /><Dot x={180} y={140} />
          <Txt x={128} y={60} strong>{r.recommended ? formatSI(r.recommended, 'Ω') : 'Rp'}</Txt>
          <Txt x={188} y={60} strong>{r.recommended ? formatSI(r.recommended, 'Ω') : 'Rp'}</Txt>
          <Txt x={22} y={104}>SDA</Txt><Txt x={22} y={134}>SCL</Txt>
          <Wire d="M300 110v0 M300 110v5" /><Cap x={300} y={115} /><Gnd x={300} y={165} /><Dot x={300} y={110} />
          <Txt x={318} y={172}>{`Cb ${formatSI(cb, 'F')}`}</Txt>
          <Box x={390} y={98} w={46} h={54}>IC</Box>
        </Drawing>
      ),
      chartTitle: 'Largest pull-up against bus capacitance',
      chart: <LineChart label="Rp max against capacitance" points={curve} logX xLabel="Cb" yLabel="Rp max" xFmt={(x) => formatSI(x, 'F')} yFmt={(y) => formatSI(y, 'Ω')} marker={{ x: cb, y: r.rpMax, label: 'your bus' }} />,
    };
  },
};

const divider = {
  name: 'Voltage divider', formula: 'Vout = Vin · R2 / (R1 + R2).  Leave one box blank to solve it, or R1 and R2 both blank to search pairs.',
  fields: () => [
    f('vin', 'Vin', { suffix: 'V' }), f('r1', 'R1 (top)', { unit: 'res' }), f('r2', 'R2 (bottom)', { unit: 'res' }), f('vout', 'Vout', { suffix: 'V' }),
    sel('tol', 'Resistor tolerance', [['0.1', '±0.1 %'], ['0.5', '±0.5 %'], ['1', '±1 %'], ['5', '±5 %'], ['10', '±10 %']]),
  ],
  solve({ q, series }) {
    const parts = { vin: q('vin'), r1: q('r1'), r2: q('r2'), vout: q('vout') };
    const blank = Object.keys(parts).filter((k) => parts[k] === null);
    let pairs = null;
    let s;
    if (blank.length === 2 && parts.r1 === null && parts.r2 === null) {
      pos(parts.vin, 'Vin'); pos(parts.vout, 'Vout');
      pairs = dividerPairs({ vin: parts.vin, vout: parts.vout, series, count: 8 });
      s = { vin: parts.vin, r1: pairs[0].r1, r2: pairs[0].r2, vout: pairs[0].vout };
    } else if (blank.length === 1) {
      s = solveDivider(parts);
    } else {
      throw new Error('Leave exactly one of R1, R2, Vout, Vin blank to solve it, or leave both R1 and R2 blank to search E-series pairs.');
    }
    const t = Number(q.raw('tol'));
    const w = dividerTolerance({ vin: s.vin, r1: s.r1, r2: s.r2, tolerancePct: t });
    const label = { vin: 'Vin', r1: 'R1', r2: 'R2', vout: 'Vout' };
    const solved = pairs ? 'best pair' : `solved: ${label[blank[0]]}`;
    return {
      readouts: [
        { label: 'Vout', value: `${Number(s.vout.toPrecision(4))} V`, hint: solved },
        { label: 'R1 (top)', value: formatSI(s.r1, 'Ω') },
        { label: 'R2 (bottom)', value: formatSI(s.r2, 'Ω') },
      ],
      rows: [
        ['Ratio Vout / Vin', (s.vout / s.vin).toFixed(4)],
        [`Worst-case Vout at ±${t} %`, `${w.min.toFixed(4)} V to ${w.max.toFixed(4)} V`],
        ['Worst-case spread', `${w.minPct.toFixed(2)} % / +${w.maxPct.toFixed(2)} %`],
        ['Current through divider', formatSI(s.vin / (s.r1 + s.r2), 'A')],
        ['Output impedance R1 ∥ R2', formatSI(parallelTotal([s.r1, s.r2]), 'Ω')],
        std('R1', s.r1, 'Ω', series), std('R2', s.r2, 'Ω', series),
      ],
      tables: pairs ? [{
        title: `${series} pairs, best first`, head: ['R1', 'R2', 'Vout', 'Error'],
        rows: pairs.map((p) => [formatSI(p.r1, 'Ω'), formatSI(p.r2, 'Ω'), `${p.vout.toFixed(4)} V`, { text: signed(p.errorPct), tone: Math.abs(p.errorPct) <= 1 ? 'ok' : 'marginal' }]),
      }] : [],
      figureTitle: 'Circuit',
      figure: (
        <Drawing w={360} h={200} label="Voltage divider schematic">
          <Term x={50} y={24} /><Txt x={20} y={46}>{`Vin ${Number(s.vin.toPrecision(4))} V`}</Txt>
          <Wire d="M54 24H180V30 M180 80V110H276 M180 110V120" /><Res x={180} y={30} vertical /><Res x={180} y={120} vertical /><Gnd x={180} y={170} />
          <Dot x={180} y={110} /><Term x={280} y={110} />
          <Txt x={196} y={60} strong>{`R1 ${formatSI(s.r1, 'Ω')}`}</Txt>
          <Txt x={196} y={150} strong>{`R2 ${formatSI(s.r2, 'Ω')}`}</Txt>
          <Txt x={270} y={98} strong>{`Vout ${Number(s.vout.toPrecision(4))} V`}</Txt>
        </Drawing>
      ),
    };
  },
};

const led = {
  name: 'LED resistor', formula: 'R = (Vs − Vf) / I, rounded up to a standard value.  P = I² · R.',
  fields: () => [f('vs', 'Supply Vs', { suffix: 'V' }), f('vf', 'LED forward voltage Vf', { suffix: 'V' }), f('current', 'LED current', { unit: 'cur' })],
  solve({ q, series }) {
    const vs = pos(q('vs'), 'supply Vs'); const vf = num(q('vf'), 'LED Vf'); const i = pos(q('current'), 'LED current');
    const r = ledResistor({ vs, vf, currentA: i, series });
    return {
      readouts: [
        { label: `${series} resistor (rounded up)`, value: formatSI(r.rStd, 'Ω'), tone: 'ok' },
        { label: 'Actual current', value: formatSI(r.iActual, 'A') },
        { label: 'Resistor rating', value: r.recommendedWatt ? `${r.recommendedWatt} W` : '> 5 W', hint: '2× margin' },
      ],
      rows: [['Ideal R', formatSI(r.rIdeal, 'Ω')], ['Voltage across resistor', formatSI(vs - vf, 'V')], ['Resistor dissipation', formatSI(r.power, 'W')], ['LED dissipation', formatSI(vf * r.iActual, 'W')]],
      figureTitle: 'Circuit',
      figure: (
        <Drawing w={380} h={150} label="LED with series resistor">
          <Term x={30} y={40} /><Txt x={18} y={26}>{`Vs ${vs} V`}</Txt>
          <Wire d="M34 40H100 M150 40H220 M250 40H310V100" /><Res x={100} y={40} /><Gnd x={310} y={100} />
          <Wire d="M220 26v28l28 -14z M250 26v28 M230 24l12 -14m-7 2l7 -2l-2 7 M244 28l12 -14m-7 2l7 -2l-2 7" />
          <Txt x={125} y={72} anchor="middle" strong>{formatSI(r.rStd, 'Ω')}</Txt>
          <Txt x={236} y={76} anchor="middle">{`LED ${vf} V`}</Txt>
          <Txt x={30} y={116}>{`I = ${formatSI(r.iActual, 'A')}`}</Txt>
        </Drawing>
      ),
    };
  },
};

const colour = {
  name: 'Colour code', formula: '4 bands: d d × 10^x tol.   5 bands: d d d × 10^x tol.   6 bands adds tempco (ppm/K).',
  fields: (v) => [
    sel('bandCount', 'Bands to decode', opts(['4', '5', '6'])),
    { key: `bands${v.bandCount}`, label: 'Band colours', bands: Number(v.bandCount) },
    f('ohms', 'Encode resistance', { unit: 'res' }), sel('encBands', 'Encode with bands', opts(['4', '5', '6'])),
    sel('tol', 'Encode tolerance', [['5', '±5 % gold'], ['10', '±10 % silver'], ['1', '±1 % brown'], ['2', '±2 % red'], ['0.5', '±0.5 % green'], ['0.25', '±0.25 % blue'], ['0.1', '±0.1 % violet'], ['0.05', '±0.05 % grey']]),
  ],
  solve({ q, series }) {
    const bands = q.raw(`bands${q.raw('bandCount')}`);
    const d = decodeResistor(bands);
    const e = encodeResistor({ ohms: pos(q('ohms'), 'resistance'), bands: Number(q.raw('encBands')), tolerancePct: Number(q.raw('tol')), tempco: 100 });
    return {
      readouts: [
        { label: 'Decoded', value: formatSI(d.ohms, 'Ω'), hint: `${d.ohms} Ω` },
        { label: 'Tolerance', value: `±${d.tolerancePct} %`, hint: d.tempco === null ? undefined : `${d.tempco} ppm/K` },
      ],
      rows: [
        ['Range', `${formatSI(d.ohms * (1 - d.tolerancePct / 100), 'Ω')} to ${formatSI(d.ohms * (1 + d.tolerancePct / 100), 'Ω')}`],
        std('Decoded value', d.ohms, 'Ω', series),
        ['Encoded bands (left to right)', e.bands.join(' · '), 'ok'],
      ],
      warnings: e.exact ? [] : [`The value to encode needs rounding for this band count; the bands mean ${formatSI(e.exactValue, 'Ω')}.`],
      figureTitle: 'Decoded resistor',
      figure: <ResistorBody bands={bands} />,
      chartTitle: 'Encoded resistor',
      chart: <ResistorBody bands={e.bands} />,
    };
  },
};

/** Colours allowed at position i of an n-band resistor. */
export function bandChoices(n, i) {
  const digits = n === 4 ? 2 : 3;
  if (i < digits) return RESISTOR_COLOURS.filter((c) => c !== 'gold' && c !== 'silver');
  if (i === digits) return RESISTOR_COLOURS;
  return i === digits + 1 ? TOLERANCE_COLOURS : TEMPCO_COLOURS;
}

const eseries = {
  name: 'E-series', formula: 'Nearest standard value by relative error, with the neighbours above and below.',
  fields: () => [f('value', 'Value (Ω, F, H …)', { unit: 'any' })],
  solve({ q, series }) {
    const x = pos(q('value'), 'the value');
    const n = nearestESeries(x, series); // Strictly above and below, so a value that is already standard still shows its neighbours.
    const up = nearestESeries(x * (1 + 1e-6), series, 'up'); const down = nearestESeries(x * (1 - 1e-6), series, 'down');
    const all = E_SERIES_NAMES.map((s) => [s, nearestESeries(x, s)]);
    return {
      readouts: [
        { label: 'Next down', value: formatSI(down.value) },
        { label: `Nearest ${series}`, value: formatSI(n.value), tone: 'ok', hint: signed(n.errorPct) },
        { label: 'Next up', value: formatSI(up.value) },
      ],
      tables: [{
        title: 'Every series', head: ['Series', 'Nearest', 'Error'], mark: E_SERIES_NAMES.indexOf(series),
        rows: all.map(([s, v]) => [s, formatSI(v.value), signed(v.errorPct)]),
      }],
      figureTitle: 'Where the value sits',
      figure: (() => {
        const lo = Math.min(down.value, x) * 0.98; const hi = Math.max(up.value, x) * 1.02;
        const px = (v) => 30 + ((v - lo) / (hi - lo)) * 360;
        return (
          <Drawing w={420} h={100} label="Number line">
            <Wire d="M20 55H400" />
            {[...new Set([down.value, n.value, up.value])].map((v) => <g key={v}><Wire d={`M${px(v)} 45v20`} /><Txt x={px(v)} y={82} anchor="middle">{formatSI(v)}</Txt></g>)}
            <g className="text-teal-300"><path d={`M${px(x)} 50l-6 -12h12z`} fill="currentColor" /><Txt x={px(x)} y={28} anchor="middle" className="text-teal-300">{`yours ${formatSI(x)}`}</Txt></g>
          </Drawing>
        );
      })(),
    };
  },
};

const combos = {
  name: 'Series / parallel', formula: 'Series: Σ R.   Parallel: 1 / Σ(1/R).   The search uses one or two standard values.',
  fields: () => [f('list', 'Your values (comma separated)', { hint: 'e.g. 100, 220, 1k' }), f('target', 'Target resistance', { unit: 'res' })],
  solve({ q, series }) {
    const values = String(q.raw('list')).split(/[,;\s]+/).filter(Boolean).map((s) => parseSI(s));
    if (!values.length || values.some((v) => !(v > 0))) throw new Error('Enter one or more positive values, separated by commas.');
    const target = pos(q('target'), 'the target');
    const used = ['E96', 'E192'].includes(series) ? 'E48' : series;
    const list = resistorCombos({ target, series: used, count: 8 });
    const describe = (c) => (c.mode === 'single' ? formatSI(c.parts[0], 'Ω') : `${formatSI(c.parts[0], 'Ω')} ${c.mode === 'series' ? '+' : '∥'} ${formatSI(c.parts[1], 'Ω')}`);
    const best = list[0];
    return {
      readouts: [
        { label: 'Your values in series', value: formatSI(seriesTotal(values), 'Ω') },
        { label: 'Your values in parallel', value: formatSI(parallelTotal(values), 'Ω') },
        { label: 'Best match for target', value: describe(best), tone: 'ok', hint: `${formatSI(best.total, 'Ω')} (${signed(best.errorPct)})` },
      ],
      tables: [{
        title: `${used} combinations`, head: ['Combination', 'Total', 'Error'],
        rows: list.map((c) => [describe(c), formatSI(c.total, 'Ω'), { text: signed(c.errorPct), tone: Math.abs(c.errorPct) <= 1 ? 'ok' : 'marginal' }]),
      }],
      warnings: used === series ? [] : [`Pair search stops at E48; ${series} has too many combinations.`],
      figureTitle: 'Best match',
      figure: (
        <Drawing w={360} h={130} label="Best resistor combination">
          {best.mode === 'parallel' ? (
            <><Wire d="M30 65H90V30H155 M90 65V100H155 M205 30H270V100H205 M270 65H330" /><Res x={155} y={30} /><Res x={155} y={100} />
              <Txt x={180} y={18} anchor="middle" strong>{formatSI(best.parts[0], 'Ω')}</Txt><Txt x={180} y={124} anchor="middle" strong>{formatSI(best.parts[1], 'Ω')}</Txt></>
          ) : (
            <>{best.parts.map((p, i) => <g key={i}><Res x={best.parts.length === 1 ? 155 : 90 + i * 130} y={65} /><Txt x={best.parts.length === 1 ? 180 : 115 + i * 130} y={45} anchor="middle" strong>{formatSI(p, 'Ω')}</Txt></g>)}
              <Wire d={best.parts.length === 1 ? 'M30 65H155 M205 65H330' : 'M30 65H90 M140 65H220 M270 65H330'} /></>
          )}
          <Term x={26} y={65} /><Term x={334} y={65} />
        </Drawing>
      ),
    };
  },
};

const rc = {
  name: 'RC filter & charge', formula: 'τ = R·C     fc = 1 / (2π·R·C)     t = −R·C·ln(1 − p)',
  fields: () => [f('r', 'R', { unit: 'res' }), f('c', 'C', { unit: 'cap' }), f('pct', 'Charge target', { suffix: '%' })],
  solve({ q, series }) {
    const r = pos(q('r'), 'R'); const c = pos(q('c'), 'C'); const pct = num(q('pct'), 'the percentage');
    const a = rcTimeConstant({ r, c });
    const t = chargeTimeToPercent({ r, c, percent: pct });
    const top = Math.max(5 * a.tau, t * 1.1);
    return {
      readouts: [
        { label: 'Time constant τ', value: formatDuration(a.tau) },
        { label: 'Cutoff fc', value: formatSI(a.fc, 'Hz') },
        { label: `Time to ${pct} %`, value: formatDuration(t), hint: `${(t / a.tau).toFixed(3)} τ` },
      ],
      rows: [['5τ (about settled)', formatDuration(a.t5)], std('R', r, 'Ω', series), std('C', c, 'F', series)],
      figureTitle: 'RC low-pass',
      figure: (
        <Drawing w={360} h={150} label="RC low-pass schematic">
          <Term x={30} y={40} /><Txt x={18} y={26}>in</Txt>
          <Wire d="M34 40H100 M150 40H286" /><Res x={100} y={40} /><Cap x={220} y={40} /><Gnd x={220} y={90} /><Dot x={220} y={40} /><Term x={290} y={40} />
          <Txt x={125} y={72} anchor="middle" strong>{formatSI(r, 'Ω')}</Txt><Txt x={238} y={70} strong>{formatSI(c, 'F')}</Txt><Txt x={284} y={26}>out</Txt>
        </Drawing>
      ),
      chartTitle: 'Charge curve (step from 0)',
      chart: <LineChart label="Capacitor charge against time" points={range(0, top, 90).map((x) => [x, 100 * (1 - Math.exp(-x / a.tau))])} xLabel="time" yLabel="% of final" xFmt={(x) => (x === 0 ? '0' : formatDuration(x))} yFmt={(y) => `${y.toFixed(0)} %`} marker={{ x: t, y: pct, label: `${pct} %` }} />,
    };
  },
};

const rlc = {
  name: 'LC / RLC', formula: 'f0 = 1 / (2π·√(LC))     Z0 = √(L/C)     ζ = (R/2)·√(C/L)',
  fields: () => [f('r', 'Series R', { unit: 'res' }), f('l', 'L', { unit: 'ind' }), f('c', 'C', { unit: 'cap' })],
  solve({ q }) {
    const r = pos(q('r'), 'R'); const l = pos(q('l'), 'L'); const c = pos(q('c'), 'C');
    const lc = lcResonance({ l, c }); const d = rlcSeries({ r, l, c });
    const gain = (hz) => { const w = 2 * Math.PI * hz; return 1 / Math.hypot(1 - w * w * l * c, w * r * c); };
    return {
      readouts: [
        { label: 'Resonance f0', value: formatSI(lc.f0, 'Hz') },
        { label: 'Impedance Z0', value: formatSI(lc.z0, 'Ω') },
        { label: 'Damping ratio ζ', value: String(Number(d.zeta.toPrecision(4))), tone: d.kind === 'underdamped' ? 'marginal' : 'ok', hint: d.kind },
      ],
      rows: [['Behaviour', d.kind], ['ω0', formatSI(lc.w0, 'rad/s')], ['Damped ringing frequency', d.fd ? formatSI(d.fd, 'Hz') : 'not ringing'], ['Quality factor Q', String(Number((lc.z0 / r).toPrecision(4)))]],
      figureTitle: 'Series RLC, output across C',
      figure: (
        <Drawing w={400} h={150} label="Series RLC schematic">
          <Term x={30} y={40} /><Txt x={18} y={26}>in</Txt>
          <Wire d="M34 40H70 M120 40H160 M210 40H326" /><Res x={70} y={40} /><Ind x={160} y={40} /><Cap x={270} y={40} /><Gnd x={270} y={90} /><Dot x={270} y={40} /><Term x={330} y={40} />
          <Txt x={95} y={72} anchor="middle" strong>{formatSI(r, 'Ω')}</Txt><Txt x={185} y={72} anchor="middle" strong>{formatSI(l, 'H')}</Txt><Txt x={288} y={70} strong>{formatSI(c, 'F')}</Txt><Txt x={324} y={26}>out</Txt>
        </Drawing>
      ),
      chartTitle: 'Gain across C (V out / V in)',
      chart: <LineChart label="Gain against frequency" points={[...range(lc.f0 / 20, lc.f0 * 20, 140, true), lc.f0].sort((a, b) => a - b).map((x) => [x, gain(x)])} logX xLabel="frequency" yLabel="gain ×" xFmt={(x) => formatSI(x, 'Hz')} yFmt={(y) => y.toFixed(1)} marker={{ x: lc.f0, y: gain(lc.f0), label: 'f0' }} />,
    };
  },
};

const timer = {
  name: '555 timer', formula: 'Astable: t high = 0.693·(R1+R2)·C, t low = 0.693·R2·C.   Monostable: t = 1.1·R·C.',
  fields: (v) => [
    sel('kind', 'Mode', [['astable', 'Astable (oscillator)'], ['mono', 'Monostable (one-shot)']]),
    f('r1', v.kind === 'mono' ? 'R' : 'R1', { unit: 'res' }),
    ...(v.kind === 'mono' ? [] : [f('r2', 'R2', { unit: 'res' })]),
    f('c', 'C', { unit: 'cap' }),
  ],
  solve({ q, series }) {
    const mono = q.raw('kind') === 'mono';
    const r1 = pos(q('r1'), mono ? 'R' : 'R1'); const c = pos(q('c'), 'C');
    const chip = (
      <>
        <Box x={170} y={46} w={110} h={90}>NE555</Box>
        <Term x={320} y={90} /><Wire d="M280 90H316" /><Txt x={300} y={76}>out</Txt>
        <Txt x={20} y={16}>Vcc</Txt><Wire d="M50 12H215V46" />
      </>
    );
    if (mono) {
      const m = timer555Mono({ r: r1, c });
      return {
        readouts: [{ label: 'Pulse width', value: formatDuration(m.width), tone: 'ok' }],
        rows: [std('R', r1, 'Ω', series), std('C', c, 'F', series)],
        figureTitle: 'Monostable wiring',
        figure: (
          <Drawing w={380} h={190} label="555 monostable schematic">
            {chip}
            <Wire d="M100 12V30 M100 80V100H170 M100 100V110 M130 130H170" /><Res x={100} y={30} vertical /><Cap x={100} y={110} /><Gnd x={100} y={160} /><Dot x={100} y={100} /><Dot x={100} y={12} />
            <Term x={126} y={130} /><Txt x={116} y={148}>trig</Txt>
            <Txt x={90} y={60} anchor="end" strong>{formatSI(r1, 'Ω')}</Txt><Txt x={82} y={140} anchor="end" strong>{formatSI(c, 'F')}</Txt>
          </Drawing>
        ),
      };
    }
    const r2 = pos(q('r2'), 'R2');
    const a = timer555Astable({ r1, r2, c });
    const wave = []; let x = 0;
    for (let i = 0; i < 3; i++) {
      wave.push([x, 1], [x + a.tHigh, 1], [x + a.tHigh, 0], [x + a.period, 0]);
      x += a.period;
    }
    return {
      readouts: [
        { label: 'Frequency', value: formatSI(a.freq, 'Hz'), tone: 'ok' },
        { label: 'Duty cycle', value: `${a.dutyPct.toFixed(1)} %` },
        { label: 'Period', value: formatDuration(a.period) },
      ],
      rows: [['Time high', formatDuration(a.tHigh)], ['Time low', formatDuration(a.tLow)], std('R1', r1, 'Ω', series), std('R2', r2, 'Ω', series)],
      warnings: r1 < 1000 ? ['R1 under 1 kΩ makes the discharge pin sink a large current.'] : [],
      figureTitle: 'Astable wiring',
      figure: (
        <Drawing w={380} h={250} label="555 astable schematic">
          {chip}
          <Wire d="M100 12V20 M100 70V90H170 M100 90V100 M100 150V170 M100 160H145" /><Res x={100} y={20} vertical /><Res x={100} y={100} vertical /><Cap x={100} y={170} /><Gnd x={100} y={220} />
          <Dot x={100} y={12} /><Dot x={100} y={90} /><Dot x={100} y={160} />
          <Wire d="M170 130H145V160" /><Dot x={145} y={160} />
          <Txt x={90} y={50} anchor="end" strong>{`R1 ${formatSI(r1, 'Ω')}`}</Txt><Txt x={90} y={130} anchor="end" strong>{`R2 ${formatSI(r2, 'Ω')}`}</Txt><Txt x={82} y={200} anchor="end" strong>{`C ${formatSI(c, 'F')}`}</Txt>
          <Txt x={176} y={86}>DIS</Txt><Txt x={176} y={130}>TR/TH</Txt>
        </Drawing>
      ),
      chartTitle: 'Output, three periods',
      chart: <LineChart label="555 output waveform" points={wave} xLabel="time" yLabel="output" xFmt={(t) => (t === 0 ? '0' : formatDuration(t))} yFmt={(y) => (y > 0.75 ? 'high' : y < 0.25 ? 'low' : '')} />,
    };
  },
};

const batt = {
  name: 'Battery life', formula: 'I avg = d·I active + (1 − d)·I sleep     runtime = C·(1 − derate) / I avg',
  fields: () => [
    f('cap', 'Capacity', { unit: 'mah' }), f('active', 'Active current', { unit: 'cur' }), f('sleep', 'Sleep current', { unit: 'cur' }),
    f('duty', 'Time active (duty cycle)', { suffix: '%' }), f('derate', 'Derating', { suffix: '%', hint: 'ageing, cold, cut-off voltage' }),
  ],
  solve({ q }) {
    const args = { capacityMah: num(q('cap'), 'capacity'), activeA: num(q('active'), 'active current'), sleepA: num(q('sleep'), 'sleep current'), dutyPct: num(q('duty'), 'duty cycle'), deratePct: num(q('derate'), 'derating') };
    const r = batteryLife(args);
    const curve = range(0.1, 100, 80, true).map((d) => [d, batteryLife({ ...args, dutyPct: d, activeA: args.activeA || 1e-12 }).days]);
    return {
      readouts: [
        { label: 'Runtime', value: formatDuration(r.hours * 3600), tone: 'ok' },
        { label: 'Average current', value: formatSI(r.avgA, 'A') },
      ],
      rows: [['Runtime in hours', `${r.hours.toFixed(2)} h`], ['Runtime in days', `${r.days.toFixed(2)} days`], ['Usable capacity after derating', `${r.usableMah.toFixed(0)} mAh`]],
      chartTitle: 'Runtime against duty cycle',
      chart: <LineChart label="Runtime against duty cycle" points={curve} logX xLabel="time active" yLabel="days" xFmt={(x) => `${Number(x.toPrecision(2))} %`} yFmt={(y) => String(Number(y.toPrecision(3)))} marker={args.dutyPct >= 0.1 ? { x: args.dutyPct, y: r.days, label: `${args.dutyPct} % → ${Number(r.days.toPrecision(3))} d` } : undefined} />,
    };
  },
};

const trace = {
  name: 'Trace width', formula: 'IPC-2221: I = k·ΔT^0.44·A^0.725, A in mil².  k = 0.048 outer, 0.024 inner.  1 oz = 1.37 mil.',
  fields: (v) => [
    sel('solve', 'Solve for', [['width', 'Width'], ['current', 'Current'], ['temp', 'Temperature rise']]),
    ...(v.solve === 'current' ? [] : [f('current', 'Current', { suffix: 'A' })]),
    ...(v.solve === 'temp' ? [] : [f('rise', 'Temperature rise', { suffix: '°C' })]),
    ...(v.solve === 'width' ? [] : [f('width', 'Trace width', { unit: 'width' })]),
    sel('oz', 'Copper', [['0.5', '0.5 oz'], ['1', '1 oz'], ['2', '2 oz'], ['3', '3 oz']]),
    sel('layer', 'Layer', [['external', 'External (outer)'], ['internal', 'Internal']]),
  ],
  solve({ q }) {
    const mode = q.raw('solve'); const layer = q.raw('layer'); const copperOz = Number(q.raw('oz'));
    let currentA; let tempRiseC; let widthMm;
    if (mode !== 'current') currentA = pos(q('current'), 'current');
    if (mode !== 'temp') tempRiseC = pos(q('rise'), 'temperature rise');
    if (mode !== 'width') widthMm = pos(q('width'), 'trace width');
    if (mode === 'width') widthMm = traceWidth({ currentA, tempRiseC, copperOz, layer }).widthMm;
    if (mode === 'current') currentA = traceCurrent({ widthMm, tempRiseC, copperOz, layer });
    if (mode === 'temp') tempRiseC = traceTempRise({ currentA, widthMm, copperOz, layer });
    const mil = widthMm / 0.0254;
    const main = {
      width: { label: 'Minimum width', value: `${widthMm.toFixed(3)} mm`, hint: `${mil.toFixed(2)} mil` },
      current: { label: 'Max current', value: `${currentA.toFixed(3)} A` },
      temp: { label: 'Temperature rise', value: `${tempRiseC.toFixed(1)} °C`, tone: tempRiseC > 30 ? 'marginal' : 'ok' },
    }[mode];
    return {
      readouts: [main],
      rows: [['Width', `${widthMm.toFixed(3)} mm (${mil.toFixed(2)} mil)`], ['Cross-section', `${(mil * copperOz * 1.37).toFixed(2)} mil²`], ['Current', `${currentA.toFixed(3)} A`], ['Temperature rise', `${tempRiseC.toFixed(1)} °C`], ['Copper / layer', `${copperOz} oz / ${layer}`]],
      figureTitle: 'Trace cross-section (not to scale)',
      figure: (
        <Drawing w={360} h={110} label="PCB trace cross-section">
          <rect x="20" y="56" width="320" height="34" fill="currentColor" fillOpacity="0.15" stroke="currentColor" />
          <g className="text-teal-400"><rect x="120" y="42" width="120" height="14" fill="currentColor" /></g>
          <Wire d="M120 32H240 M120 27v10 M240 27v10" /><Txt x={180} y={20} anchor="middle" strong>{`${widthMm.toFixed(3)} mm`}</Txt>
          <Txt x={248} y={52}>{`${copperOz} oz copper`}</Txt><Txt x={30} y={78}>{layer === 'external' ? 'outer layer on board' : 'inner layer inside board'}</Txt>
        </Drawing>
      ),
      chartTitle: `Width needed at ${tempRiseC.toFixed(0)} °C rise`,
      chart: <LineChart label="Width against current" points={range(0.1, Math.max(5, currentA * 2), 60).map((i) => [i, traceWidth({ currentA: i, tempRiseC, copperOz, layer }).widthMm])} xLabel="current" yLabel="width mm" xFmt={(x) => `${Number(x.toPrecision(2))} A`} yFmt={(y) => `${Number(y.toPrecision(2))}`} marker={{ x: currentA, y: widthMm, label: `${Number(currentA.toPrecision(3))} A` }} />,
    };
  },
};

const ohm = {
  name: "Ohm's law", formula: 'V = I·R     P = V·I = I²·R = V²/R.  Fill exactly two boxes.',
  fields: () => [f('V', 'Voltage', { suffix: 'V' }), f('I', 'Current', { suffix: 'A' }), f('R', 'Resistance', { suffix: 'Ω' }), f('P', 'Power', { suffix: 'W' })],
  solve({ q, series }) {
    const parts = { V: q('V'), I: q('I'), R: q('R'), P: q('P') };
    const given = Object.values(parts).filter((x) => x !== null).length;
    if (given !== 2) throw new Error(`Fill exactly two of V, I, R, P (${given} filled).`);
    const r = solveOhm(parts);
    return {
      readouts: [
        { label: 'Voltage', value: formatSI(r.V, 'V') }, { label: 'Current', value: formatSI(r.I, 'A') },
        { label: 'Resistance', value: formatSI(r.R, 'Ω') }, { label: 'Power', value: formatSI(r.P, 'W') },
      ],
      rows: [std('R', r.R, 'Ω', series)],
      figureTitle: 'Circuit',
      figure: (
        <Drawing w={340} h={160} label="Source and resistor">
          <circle cx="60" cy="80" r="22" fill="none" stroke="currentColor" strokeWidth="1.6" /><Txt x={60} y={76} anchor="middle">+</Txt><Txt x={60} y={94} anchor="middle">−</Txt>
          <Wire d="M60 58V30H220V55 M220 105V130H60V102" /><Res x={220} y={55} vertical />
          <Txt x={92} y={85} strong>{formatSI(r.V, 'V')}</Txt><Txt x={140} y={22} anchor="middle">{`${formatSI(r.I, 'A')} →`}</Txt><Txt x={236} y={78} strong>{formatSI(r.R, 'Ω')}</Txt><Txt x={236} y={96}>{formatSI(r.P, 'W')}</Txt>
        </Drawing>
      ),
    };
  },
};

const adc = {
  name: 'ADC', formula: 'LSB = Vref / 2^N     code = floor(V / LSB)     V pin = Vin · R2 / (R1 + R2)',
  fields: () => [
    sel('bits', 'ADC resolution', [8, 10, 12, 14, 16, 24].map((b) => [String(b), `${b}-bit`])), f('vref', 'Vref', { suffix: 'V' }),
    f('volt', 'Voltage at pin', { suffix: 'V' }), f('code', 'Code to voltage', { hint: 'whole number, 0x.. allowed' }),
    f('vin', 'Divider input Vin', { suffix: 'V' }), f('r1', 'Divider R1 (top)', { unit: 'res' }), f('r2', 'Divider R2 (bottom)', { unit: 'res' }),
  ],
  solve({ q }) {
    const bits = Number(q.raw('bits')); const vref = pos(q('vref'), 'Vref');
    const base = adcLsb({ bits, vref });
    const volt = num(q('volt'), 'the pin voltage');
    const toCode = voltageToCode({ voltage: volt, bits, vref });
    const typed = String(q.raw('code')).trim();
    const code = typed === '' ? NaN : Number(typed);
    if (!Number.isInteger(code)) throw new Error('Code must be a whole number.');
    const bottom = codeToVoltage({ code, bits, vref });
    const vin = num(q('vin'), 'Vin'); const r1 = pos(q('r1'), 'R1'); const r2 = pos(q('r2'), 'R2');
    const pin = dividerAdcVoltage({ vin, r1, r2 });
    const dc = voltageToCode({ voltage: pin, bits, vref });
    const full = dividerFullScaleInput({ vref, r1, r2 });
    return {
      readouts: [
        { label: '1 LSB', value: formatSI(base.lsb, 'V') },
        { label: 'Code at pin voltage', value: String(toCode.code), hint: `0x${toCode.code.toString(16).toUpperCase()}` },
        { label: 'Full-scale divider input', value: formatSI(full, 'V'), tone: full < vin ? 'bad' : undefined },
      ],
      rows: [
        ['Levels / max code', `${base.levels.toLocaleString('en-US')} / ${base.maxCode.toLocaleString('en-US')}`],
        ['Quantisation error', `±${formatSI(base.lsb / 2, 'V')} rounding, up to 1 LSB truncating`],
        [`Code ${code}: bin bottom`, formatSI(bottom, 'V')], [`Code ${code}: bin centre`, formatSI(bottom + base.lsb / 2, 'V')],
        ['Divider: voltage at pin', formatSI(pin, 'V')], ['Divider: ADC code', String(dc.code)],
      ],
      warnings: [
        ...(toCode.clipped ? ['The pin voltage is outside 0 to Vref, so its code is clipped.'] : []),
        ...(dc.clipped ? ['The divider input would clip the ADC (above Vref at the pin).'] : []),
      ],
      figureTitle: 'Divider into the ADC',
      figure: (
        <Drawing w={400} h={200} label="Divider feeding an ADC">
          <Term x={40} y={24} /><Txt x={14} y={46}>{`Vin ${vin} V`}</Txt>
          <Wire d="M44 24H150V30 M150 80V110H280 M150 110V120" /><Res x={150} y={30} vertical /><Res x={150} y={120} vertical /><Gnd x={150} y={170} /><Dot x={150} y={110} />
          <Box x={280} y={82} w={100} h={56}>{`${bits}-bit ADC`}</Box>
          <Txt x={164} y={60} strong>{formatSI(r1, 'Ω')}</Txt><Txt x={164} y={150} strong>{formatSI(r2, 'Ω')}</Txt>
          <Txt x={190} y={102} strong>{formatSI(pin, 'V')}</Txt><Txt x={330} y={156} anchor="middle">{`code ${dc.code}`}</Txt><Txt x={330} y={72} anchor="middle">{`Vref ${vref} V`}</Txt>
        </Drawing>
      ),
    };
  },
};

export const CALCS = { uart, i2c, divider, led, colour, eseries, combos, rc, rlc, timer, batt, trace, ohm, adc };

export const GROUPS = [
  ['Serial & bus', ['uart', 'i2c']],
  ['Resistors', ['divider', 'led', 'colour', 'eseries', 'combos']],
  ['RC / RLC & timing', ['rc', 'rlc', 'timer']],
  ['Battery & power', ['batt', 'ohm']],
  ['PCB & converters', ['trace', 'adc']],
];

/** Run one calculator on its stored inputs. Returns { out } or { error }. */
export function solveCalc(id, values, series = 'E24') {
  const q = (key) => {
    const field = CALCS[id].fields(values).find((x) => x.key === key);
    const unit = field?.unit;
    const scale = unit ? UNITS[unit][values[`${key}Unit`] ?? DEFAULT_UNIT[unit]] ?? 1 : 1;
    const text = values[key] ?? '';
    if (unit === 'mah') return parseCapacityMah(text, scale);
    if (unit === 'width') return parseWidthMm(text, scale);
    return quantity(text, scale);
  };
  q.raw = (key) => values[key] ?? '';
  try {
    return { out: CALCS[id].solve({ q, series }) };
  } catch (e) {
    return { error: e.message };
  }
}

const cellText = (c) => (typeof c === 'string' ? c : c.text);

/** CSV of one result table. */
export function tableCsv(table) {
  const esc = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [table.head, ...table.rows].map((row) => row.map((c) => esc(cellText(c))).join(',')).join('\n');
}

/** Plain-text report of the inputs and results, for notes or a ticket. */
export function reportText(id, values, out, series) {
  const calc = CALCS[id];
  const inputs = calc.fields(values).map((x) => {
    const v = values[x.key];
    if (Array.isArray(v)) return `  ${x.label}: ${v.join(', ')}`;
    if (v === '' || v === undefined) return null;
    const unit = x.unit ? values[`${x.key}Unit`] ?? DEFAULT_UNIT[x.unit] : x.suffix;
    return `  ${x.label}: ${v}${unit ? ` [${unit}]` : ''}`;
  }).filter(Boolean);
  return [
    `${calc.name} (${series})`, 'Inputs', ...inputs, 'Results',
    ...out.readouts.map((r) => `  ${r.label}: ${r.value}`),
    ...(out.rows || []).map(([k, v]) => `  ${k}: ${v}`),
    ...(out.warnings || []).map((w) => `  Warning: ${w}`),
  ].join('\n');
}
