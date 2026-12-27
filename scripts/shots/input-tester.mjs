const win = '[data-window="input-tester"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const mouse = [{ clickText: 'Mouse' }, { wait: 300 }];
const bottom = [{ eval: `document.querySelector('${win} [data-pad-pane]').scrollIntoView({ block: 'end' })` }, { wait: 300 }];
const pane = (name) => [sample, { clickText: name }, { wait: 200 }, bottom].flat();
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'input-tester',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('sticks', sample, { eval: `(() => { const s = document.querySelector('${win} [aria-label="Deadzone"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '0.25'); s.dispatchEvent(new Event('input', { bubbles: true })); })()` }, { wait: 300 }),
    shot('buttons', pane('Buttons & axes')),
    shot('rate', pane('Report rate')),
    shot('triggers', pane('Triggers')),
    shot('vibration', pane('Vibration')),
    shot('hid', sample, { clickText: 'Raw HID' }, { wait: 200 }, bottom),
    shot('mouse-start', mouse),
    shot('mouse-sample', sample, mouse),
    shot('mouse-thresholds', sample, mouse, { type: { selector: `${win} [aria-label="Chatter threshold ms"]`, text: '200' } }, { eval: `(() => { const s = [...document.querySelectorAll('${win} h3')].find((h) => h.textContent.includes('Click test')); s.scrollIntoView({ block: 'start' }); })()` }, { wait: 300 }),
    shot('mouse-tables', sample, mouse, { eval: `(() => { const s = [...document.querySelectorAll('${win} h3')].find((h) => h.textContent.includes('Click test')); s.scrollIntoView({ block: 'start' }); })()` }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 500 }] },
  ],
};
