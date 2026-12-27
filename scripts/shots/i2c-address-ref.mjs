const win = '[data-window="i2c-address-ref"]';
const scan = `${win} #i2c-scan-input`;
const example = { clickText: 'Load example scan' };
const tab = (name) => ({ clickText: name });
const cell = (hex) => ({ click: `${win} button[aria-label^="${hex} -"]` });
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });
const pick = (part) => ({ eval: `[...document.querySelectorAll('${win} li label')].find((l) => l.innerText.startsWith('${part}')).querySelector('input').click()` });

export default {
  tool: 'i2c-address-ref',
  shots: [
    { name: 'start', height: 900 },
    { name: 'paste', height: 900, steps: [{ type: { selector: scan, text: '[60, 104, 118]' } }] },
    { name: 'loaded', height: 900, steps: [example] },
    { name: 'address', height: 900, steps: [example, cell('0x76')] },
    { name: 'idmatch', height: 900, steps: [example, cell('0x76'), type('Value read from register 0xD0', '0x60')] },
    { name: 'filter', height: 900, steps: [{ eval: `(() => { const s = document.querySelector('${win} select[aria-label="Filter by part type"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'Motion / IMU'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, cell('0x68')] },
    { name: 'parts', height: 900, steps: [tab('Parts'), type('Search parts', 'oled')] },
    { name: 'convert', height: 900, steps: [tab('7-bit / 8-bit'), type('7-bit address', '0x68'), type('8-bit byte', '0xD1')] },
    { name: 'plan-pick', height: 900, steps: [tab('Conflict checker'), pick('BME280'), pick('BMP280')] },
    { name: 'plan', height: 900, steps: [tab('Conflict checker'), pick('BME280'), pick('BMP280'), pick('MPU-6050'), pick('DS3231'), pick('SSD1306')] },
    { name: 'plan-clash', height: 900, steps: [tab('Conflict checker'), pick('VL53L0X'), pick('TCS34725'), type('filter parts', '29')] },
    { name: 'narrow', width: 420, height: 900, steps: [example] },
  ],
};
