const win = '[data-window="modbus-rtu"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const polls = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(() => [{ clickText: 'Poll once' }, { wait: 80 }]);
const set = (selector, value) => ({ type: { selector: `${win} ${selector}`, text: value } });
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'modbus-rtu',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('poll', sample, polls),
    shot('format', sample, { eval: `(() => { const s = document.querySelector('${win} [aria-label="Byte order of register 4"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'ABCD'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 300 }),
    shot('trend', sample, polls, { clickText: 'Trend & bits' }),
    shot('exception', sample, set('[data-testid="mb-address"]', '200'), { clickText: 'Poll once' }, { wait: 200 }),
    shot('crc', sample, set('[data-testid="mb-address"]', '900'), set('[data-testid="mb-quantity"]', '1'), { clickText: 'Poll once' }, { wait: 200 }, set('[data-testid="mb-slave"]', '5'), { clickText: 'Poll once' }, { wait: 200 }),
    shot('coils', sample, { click: `${win} [data-testid="mb-fc01"]` }, set('[data-testid="mb-quantity"]', '32'), { clickText: 'Poll once' }, { wait: 200 }),
    shot('write', sample, { click: `${win} [data-testid="mb-fc16"]` }, set('[data-testid="mb-write-value"]', '230.5 4.2'), { eval: `(() => { const s = [...document.querySelectorAll('${win} [role="dialog"] select')][1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'f32'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 300 }),
    shot('maps', sample, { clickText: 'Maps' }, { clickText: 'Save map' }, { clickText: 'Export JSON' }, { wait: 200 }),
    shot('scan', sample, { clickText: 'Bus tools' }, { clickText: 'Scan slave IDs' }, { wait: 2500 }, { clickText: 'Device ID (43/14)' }, { wait: 300 }, { eval: `document.querySelector('${win} [data-testid="mb-info"]').scrollIntoView({ block: 'end' })` }, { wait: 200 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 500 }, { eval: `document.querySelector('${win} [aria-label="Register grid"]').scrollIntoView({ block: 'start' })` }, { wait: 200 }] }
  ]
};
