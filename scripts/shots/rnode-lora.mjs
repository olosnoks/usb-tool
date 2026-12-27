const win = '[data-window="rnode-lora"]';
const sample = { clickText: 'Load sample' };
const set = (label, value, proto = 'HTMLInputElement', event = 'input') => ({
  eval: `(() => { const el = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, '${value}'); el.dispatchEvent(new Event('${event}', { bubbles: true })); })()`
});

export default {
  tool: 'rnode-lora',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample', steps: [sample] },
    { name: 'settings', steps: [sample, set('Spreading factor', '10', 'HTMLSelectElement', 'change'), set('TX power dBm', '10')] },
    { name: 'invalid', steps: [sample, set('TX power dBm', ''), { clickText: 'Reticulum config' }] },
    { name: 'packet', steps: [sample, { clickText: 'SAMPLE node-b batt=3.91V #22' }, { eval: `document.querySelector('${win} [data-testid="rnode-hex"]').scrollIntoView({ block: 'end' })` }] },
    { name: 'log', steps: [sample, { clickText: 'Protocol log' }] },
    { name: 'eeprom', steps: [sample, { clickText: 'EEPROM' }] },
    { name: 'config', steps: [sample, { clickText: 'Reticulum config' }, { eval: `document.querySelector('${win} [data-testid="rnode-config"]').scrollIntoView({ block: 'end' })` }] },
    { name: 'calc', steps: [{ clickText: 'LoRa calculator' }] },
    { name: 'calc-long-range', steps: [{ clickText: 'LoRa calculator' }, set('Calc spreading factor', '12', 'HTMLSelectElement', 'change'), set('Payload bytes', '51')] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample')).click()` }, { wait: 300 }] },
  ],
};
