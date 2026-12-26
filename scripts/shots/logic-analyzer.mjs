const w = '[data-window="logic-analyzer"]';
const sample = [{ clickText: 'Load sample capture' }, { wait: 500 }];
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${w} [aria-label="${label}"], ${w} #${label}'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const click = (selector) => ({ click: `${w} ${selector}` });
const shot = (name, ...steps) => ({ name, steps: steps.flat() });
// Taller, so the decoder settings and tables under the timeline are in view.
const tall = (name, ...steps) => ({ ...shot(name, ...steps), height: 960 });

export default {
  tool: 'logic-analyzer',
  shots: [
    shot('start'),
    shot('rate', { eval: `(() => { const s = document.querySelector('${w} select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '8000000'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 200 }),
    tall('sample', sample),
    tall('zoom', sample, click('button[title="Zoom in"]'), click('button[title="Zoom in"]'), { wait: 200 }),
    tall('fit', sample, click('button[title="Fit whole capture"]'), { wait: 200 }),
    tall('trigger', sample, ...[0, 0, 0, 1, 1].map((ch) => click(`[aria-label^="Trigger on D${ch}"]`)), { clickText: 'Find in capture' }, { wait: 200 }),
    tall('search', sample, select('Find what', 'pulse'), select('Find on channel', '3'), { clickText: 'Next' }, { wait: 300 }),
    tall('decode', sample, { type: { selector: `${w} [aria-label="Filter decoded data"]`, text: 'read' } }, { wait: 200 }),
    tall('uart', sample, { clickText: 'UART' }, { clickText: 'Stream' }, { wait: 200 }),
    tall('add-decoder', sample, click('[aria-label="Remove UART decoder"]'), select('Add decoder', 'uart'), { wait: 200 }, select('la-role-rx', '2'), { clickText: 'Auto-baud' }, { eval: `document.querySelector('${w} [aria-label="Add decoder"]').scrollIntoView({ block: 'nearest' })` }, { wait: 300 }),
    tall('measure', sample, click('button[title="Fit whole capture"]'), { clickText: 'Measurements' }, { wait: 200 }),
    tall('import', { upload: { selector: `${w} input[aria-label="Capture file"]`, file: 'tests/fixtures/logic-analyzer/uart-hello.vcd' } }, { wait: 600 }, click('[aria-label="Remove I2C decoder"]'), select('Add decoder', 'uart'), { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${w} button')].find((b) => b.textContent.includes('Load sample capture')).click()` }, { wait: 500 }, { eval: `document.querySelector('${w} [aria-label="Add decoder"]').scrollIntoView({ block: 'center' })` }, { wait: 200 }] }
  ]
};
