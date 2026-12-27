const win = '[data-window="usb-pd"]';
const sample = { clickText: 'Sample device' };
const scrollDown = { eval: `(() => { const t = document.querySelector('${win} [role="tabpanel"]'); t?.closest('.overflow-auto')?.scrollBy(0, 2000); })()` };
const tab = (name) => ({ clickText: name });
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });

export default {
  tool: 'usb-pd',
  shots: [
    { name: 'start', steps: [] },
    { name: 'wiring', steps: [tab('Wiring'), scrollDown] },
    { name: 'sample', steps: [sample] },
    { name: 'limit', steps: [sample, select('Output limit', '12')] },
    { name: 'set-fields', steps: [sample, { clickText: 'M2 15 V 3 A' }] },
    { name: 'contract', steps: [sample, scrollDown] },
    { name: 'meter-log', steps: [sample, tab('Meter log'), scrollDown] },
    { name: 'caps-empty', steps: [tab('Source capabilities'), scrollDown] },
    { name: 'caps-loaded', steps: [tab('Source capabilities'), { clickText: 'Charger capabilities' }, scrollDown] },
    { name: 'caps-exchange', steps: [tab('Source capabilities'), { clickText: 'Request exchange' }, scrollDown] },
    { name: 'caps-cable', steps: [tab('Source capabilities'), { clickText: 'Cable e-marker' }, scrollDown] },
    { name: 'caps-error', steps: [tab('Source capabilities'), { type: { selector: `${win} [data-testid="pd-decoder-input"]`, text: '0801912C 0002D1ZC' } }, scrollDown] },
    { name: 'nvm-empty', steps: [tab('NVM memory'), scrollDown] },
    { name: 'nvm-read', steps: [sample, tab('NVM memory'), scrollDown] },
    { name: 'nvm-edit', steps: [sample, tab('NVM memory'), select('PDO2 amps', '2'), scrollDown] },
    { name: 'nvm-verify', steps: [sample, tab('NVM memory'), { upload: { selector: `${win} [data-testid="pd-verify-file"]`, file: 'tests/fixtures/usb-pd/nvm-backup.txt' } }, { wait: 300 }, scrollDown] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 300 }] }
  ]
};
