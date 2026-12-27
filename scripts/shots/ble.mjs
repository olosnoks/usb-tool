const win = '[data-window="ble"]';
const sample = { clickText: 'Sample device' };
const pick = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tree"] button')].find((b) => b.textContent.includes('${name}')).click()` });
const open = (file) => ({ upload: { selector: `${win} [data-testid="ble-open-input"]`, file: `tests/fixtures/ble/${file}` } });
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });
const scrollEnd = { eval: `document.querySelector('${win} [data-testid="ble-history"]').scrollIntoView({ block: 'end' })` };
const scrollDetail = { eval: `document.querySelector('${win} [data-testid="ble-composer"]').scrollIntoView({ block: 'end' })` };
const wait = { wait: 300 };

export default {
  tool: 'ble',
  shots: [
    { name: 'start', steps: [] },
    { name: 'custom-service', steps: [type('Custom service UUID', '0000a000-0000-1000-8000-00805f9b34fb'), { clickText: 'Add service' }, wait] },
    { name: 'sample', height: 960, steps: [sample, wait] },
    { name: 'filter', height: 960, steps: [sample, type('Filter services and characteristics', 'battery'), pick('Battery Level'), wait] },
    { name: 'read-value', height: 960, steps: [sample, pick('Model Number String'), wait] },
    { name: 'notify', height: 960, steps: [sample, wait] },
    { name: 'history', steps: [sample, scrollEnd, wait] },
    { name: 'log', steps: [sample, { clickText: 'Session log' }, scrollEnd, wait] },
    { name: 'write', height: 960, steps: [sample, pick('Alert Level'), type('Value to write', '02'), scrollDetail, wait] },
    { name: 'file', height: 960, steps: [open('gatt-export.json'), pick('Temperature'), wait] },
    { name: 'file-error', steps: [open('not-an-export.json'), wait] },
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, wait, { eval: `document.querySelector('${win} [data-testid="ble-device"]').scrollIntoView()` }, wait] }
  ]
};
