/**
 * Labelled example inputs for the Electronics Calculators. They are textbook bench
 * values, not readings. The first example of each calculator is what it opens with.
 * Field values are the typed text; `<field>Unit` is the key chosen in the unit picker.
 */
const ex = (label, values) => ({ label, values });

export const EXAMPLES = {
  uart: [
    ex('Uno at 115200', { clock: '16', clockUnit: 'MHz', baud: '115200', esp: '80', espUnit: 'MHz', stmOver: '16', genOver: '16' }),
    ex('STM32 72 MHz, 9600', { clock: '72', clockUnit: 'MHz', baud: '9600', esp: '80', espUnit: 'MHz', stmOver: '16', genOver: '16' }),
    ex('UART crystal 14.7456', { clock: '14.7456', clockUnit: 'MHz', baud: '115200', esp: '80', espUnit: 'MHz', stmOver: '16', genOver: '16' }),
  ],
  i2c: [
    ex('3.3 V fast mode', { vdd: '3.3', cb: '100', cbUnit: 'pF', mode: '400k', vol: '', iol: '' }),
    ex('5 V standard mode', { vdd: '5', cb: '200', cbUnit: 'pF', mode: '100k', vol: '', iol: '' }),
    ex('Too much capacitance', { vdd: '3.3', cb: '600', cbUnit: 'pF', mode: '1M', vol: '', iol: '' }),
  ],
  divider: [
    ex('5 V to 3.3 V', { vin: '5', r1: '1.8', r1Unit: 'kΩ', r2: '3.3', r2Unit: 'kΩ', vout: '', tol: '1' }),
    ex('Find E-series pairs', { vin: '5', r1: '', r2: '', vout: '3.3', tol: '1' }),
    ex('Solve R1 for 12 V', { vin: '12', r1: '', r2: '10', r2Unit: 'kΩ', vout: '3', tol: '5' }),
  ],
  led: [
    ex('Red LED on 5 V', { vs: '5', vf: '2.0', current: '20', currentUnit: 'mA' }),
    ex('Blue LED on 12 V', { vs: '12', vf: '3.1', current: '10', currentUnit: 'mA' }),
  ],
  colour: [
    ex('4.7 k, 5 %', { bandCount: '4', bands4: ['yellow', 'violet', 'red', 'gold'], ohms: '4.7', ohmsUnit: 'kΩ', encBands: '4', tol: '5' }),
    ex('10 k, 1 % 5-band', { bandCount: '5', bands5: ['brown', 'black', 'black', 'red', 'brown'], ohms: '10', ohmsUnit: 'kΩ', encBands: '5', tol: '1' }),
    ex('6-band precision', { bandCount: '6', bands6: ['red', 'red', 'black', 'brown', 'brown', 'red'], ohms: '2.2', ohmsUnit: 'kΩ', encBands: '6', tol: '1' }),
  ],
  eseries: [
    ex('4 k resistor', { value: '4', valueUnit: '×1k' }),
    ex('130 nF capacitor', { value: '130', valueUnit: '×1n' }),
  ],
  combos: [
    ex('Make 1.23 k', { list: '100, 220', target: '1.23', targetUnit: 'kΩ' }),
    ex('Three in parallel', { list: '1k, 1k, 1k', target: '333', targetUnit: 'Ω' }),
  ],
  rc: [
    ex('1 k and 1 µF', { r: '1', rUnit: 'kΩ', c: '1', cUnit: 'µF', pct: '63.2' }),
    ex('Reset delay', { r: '10', rUnit: 'kΩ', c: '100', cUnit: 'nF', pct: '90' }),
  ],
  rlc: [
    ex('Ringing LC', { r: '10', rUnit: 'Ω', l: '1', lUnit: 'mH', c: '1', cUnit: 'µF' }),
    ex('Well damped', { r: '150', rUnit: 'Ω', l: '1', lUnit: 'mH', c: '1', cUnit: 'µF' }),
  ],
  timer: [
    ex('Blinker about 1 Hz', { kind: 'astable', r1: '1', r1Unit: 'kΩ', r2: '68', r2Unit: 'kΩ', c: '10', cUnit: 'µF' }),
    ex('One-shot 1.1 s', { kind: 'mono', r1: '100', r1Unit: 'kΩ', c: '10', cUnit: 'µF' }),
  ],
  batt: [
    ex('Sensor node', { cap: '1000', capUnit: 'mAh', active: '20', activeUnit: 'mA', sleep: '10', sleepUnit: 'µA', duty: '10', derate: '20' }),
    ex('18650, always on', { cap: '3', capUnit: 'Ah', active: '80', activeUnit: 'mA', sleep: '80', sleepUnit: 'mA', duty: '100', derate: '20' }),
  ],
  trace: [
    ex('1 A outer layer', { solve: 'width', current: '1', rise: '10', width: '0.3', widthUnit: 'mm', oz: '1', layer: 'external' }),
    ex('What can 0.5 mm carry', { solve: 'current', current: '1', rise: '10', width: '0.5', widthUnit: 'mm', oz: '1', layer: 'external' }),
    ex('Inner layer 3 A', { solve: 'temp', current: '3', rise: '10', width: '1', widthUnit: 'mm', oz: '1', layer: 'internal' }),
  ],
  ohm: [
    ex('12 V at 2 A', { V: '12', I: '2', R: '', P: '' }),
    ex('5 V into 330 Ω', { V: '5', I: '', R: '330', P: '' }),
  ],
  adc: [
    ex('12-bit, 3.3 V, 12 V rail', { bits: '12', vref: '3.3', volt: '1.65', code: '2048', vin: '12', r1: '33', r1Unit: 'kΩ', r2: '10', r2Unit: 'kΩ' }),
    ex('Arduino 10-bit, 5 V', { bits: '10', vref: '5', volt: '2.5', code: '512', vin: '12', r1: '10', r1Unit: 'kΩ', r2: '10', r2Unit: 'kΩ' }),
  ],
};

/** Starting inputs for every calculator. */
export const initialValues = () => Object.fromEntries(Object.entries(EXAMPLES).map(([id, list]) => [id, { ...list[0].values }]));
