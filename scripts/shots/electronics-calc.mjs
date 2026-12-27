const win = '[data-window="electronics-calc"]';
const pick = (name) => [{ eval: `[...document.querySelectorAll('${win} nav button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click()` }, { wait: 250 }];
const example = (label) => [{ clickText: label }, { wait: 300 }];
const type = (label, text) => ({ type: { selector: `${win} input[aria-label="${label}"]`, text } });
const scrollTo = (title) => ({ eval: `[...document.querySelectorAll('${win} h4')].find((h) => h.textContent.startsWith(${JSON.stringify(title)})).scrollIntoView({ block: 'start' })` });
const shot = (name, steps = [], height = 900) => ({ name, height, steps });

export default {
  tool: 'electronics-calc',
  shots: [
    shot('start'),
    shot('uart-inputs', [type('MCU clock', '8'), type('Target baud', '57600'), { wait: 300 }]),
    shot('uart-table', [scrollTo('Register settings'), { wait: 200 }]),
    shot('i2c', pick('I2C pull-up')),
    shot('i2c-fail', [...pick('I2C pull-up'), ...example('Too much capacitance')]),
    shot('divider', pick('Voltage divider')),
    shot('divider-pairs', [...pick('Voltage divider'), ...example('Find E-series pairs')], 1000),
    shot('led', pick('LED resistor')),
    shot('colour', pick('Colour code')),
    shot('eseries', [...pick('E-series'), ...example('130 nF capacitor')]),
    shot('combos', pick('Series / parallel')),
    shot('rc', pick('RC filter & charge')),
    shot('rlc', pick('LC / RLC')),
    shot('timer', pick('555 timer'), 960),
    shot('timer-mono', [...pick('555 timer'), ...example('One-shot 1.1 s')]),
    shot('battery', pick('Battery life')),
    shot('ohm', pick("Ohm's law")),
    shot('ohm-error', [...pick("Ohm's law"), type('Resistance', '10'), { wait: 300 }]),
    shot('trace', pick('Trace width')),
    shot('adc', pick('ADC'), 1000),
    { name: 'narrow', width: 420 },
  ],
};
