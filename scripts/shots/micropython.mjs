const win = '[data-window="micropython"]';
const sample = [{ clickText: 'Load sample board' }, { wait: 500 }];
const open = (path) => [{ click: `${win} [data-path="${path}"]` }, { wait: 300 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'micropython',
  shots: [
    shot('empty'),
    shot('sample', sample),
    shot('browse', sample, open('/lib/umqtt'), open('/lib/blink.py')),
    shot('tabs', sample, open('/lib/blink.py'), open('/settings.json')),
    shot('edit', sample, { click: `${win} .cm-line:nth-child(4)` }, { eval: `document.execCommand('insertText', false, '# edited here\\n')` }, { wait: 300 }),
    shot('new-file', sample, { eval: `window.prompt = () => 'sensor.py'` }, { clickText: 'New file' }, { click: `${win} .cm-content` }, { eval: `document.execCommand('insertText', false, 'from machine import ADC, Pin\\n\\nadc = ADC(Pin(4))\\nprint(adc.read_u16())\\n')` }, { wait: 300 }),
    shot('packages', sample, { clickText: 'Packages (mip)' }, { wait: 300 }),
    shot('drivers', sample, { clickText: 'Packages (mip)' }, { type: { selector: `${win} input[aria-label="Search drivers"]`, text: 'oled' } }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample board')).click()` }, { wait: 700 }] },
  ],
};
