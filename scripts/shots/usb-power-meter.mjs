const win = '[data-window="usb-power-meter"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
// Chart clicks and selects are driven with DOM events so they land at exact places.
const pin = (f) => ({ eval: `(() => { const el = document.querySelector('${win} [data-testid="upm-chart"] > div'); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + ${f} * r.width, clientY: r.top + 20 })); })()` });
const setValue = (selector, value, proto, event) => ({ eval: `(() => { const s = document.querySelector('${win} ${selector}'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('${event}', { bubbles: true })); })()` });
const windowSize = (ms) => setValue('[data-testid="upm-window"]', ms, 'HTMLSelectElement', 'change');
const limit = (id, v) => ({ type: { selector: `${win} [data-testid="upm-limit-${id}"]`, text: v } });
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });

export default {
  tool: 'usb-power-meter',
  shots: [
    shot('start'),
    shot('family', { clickText: 'FNIRSI FNB48 / FNB58 / C1' }, { wait: 200 }),
    shot('sample', sample),
    shot('cursor', sample, pin(0.29), { wait: 200 }),
    shot('zoom', sample, windowSize(300000), { clickText: 'Pause' }, { wait: 100 }, setValue('[data-testid="upm-pan"]', String(Date.UTC(2026, 0, 15, 9, 7, 0)), 'HTMLInputElement', 'input'), { wait: 300 }),
    shot('traces', sample, { clickText: 'Temperature' }, { clickText: 'Voltage' }, { wait: 300 }),
    shot('alarms', sample, { clickText: 'Alarms' }, limit('overA', '1.95'), limit('overT', '39'), { wait: 300 }),
    shot('data', sample, { clickText: 'Data' }, { wait: 200 }),
    shot('meter', sample, { clickText: 'Meter' }, { wait: 200 }),
    shot('reset', sample, { clickText: 'Reset session' }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 500 }, { eval: `document.querySelector('${win} [data-testid="upm-face"]').scrollIntoView({ block: 'start' })` }, { wait: 200 }] },
  ],
};
