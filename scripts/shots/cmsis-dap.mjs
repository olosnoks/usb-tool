// The debugger is a tab of the Hardware Programmers window, so the shots open
// that window and switch tabs: files are public/wiki/shots/programmers-cmsis-dap-*.png.
const win = '[data-window="programmers"]';
const open = { clickText: 'CMSIS-DAP' };
const sample = [open, { clickText: 'Load sample target' }, { wait: 300 }];
const press = (name) => ({ clickText: name });
// Bring one pane of the debugger to the top of the window.
const show = (label) => ({ eval: `document.querySelector('${win} [aria-label="${label}"]').scrollIntoView({ block: 'start' })` });
const data = show('Target data');
const dock = show('Debug console');
const shot = (name, steps, extra = {}) => ({ name: `cmsis-dap-${name}`, height: 900, steps, ...extra });

export default {
  tool: 'programmers',
  shots: [
    shot('start', [open]),
    shot('options', [open, { click: `${win} [data-product-shell] input[type="checkbox"]` }]),
    shot('sample', sample),
    shot('memory', [...sample, data]),
    shot('memory-flash', [...sample, data, { type: { selector: `${win} [data-dap-address]`, text: 'main' } }, press('Read'), press('32-bit')]),
    shot('peripherals', [...sample, press('Peripherals'), data]),
    shot('peripheral-fields', [...sample, press('Peripherals'), press('USART2'), press('BRR'), data]),
    shot('watch', [...sample, press('Watch'), data]),
    shot('watch-add', [...sample, press('Watch'), { type: { selector: `${win} [data-dap-watch]`, text: 'greeting' } }, press('Add watch'), data]),
    shot('fault', [...sample, press('Fault analyzer'), press('Analyze fault'), { wait: 200 }, data]),
    shot('rtt', [...sample, dock]),
    shot('swo', [...sample, press('SWO / ITM'), dock]),
    shot('flash', [...sample, press('Flash'), dock]),
    shot('flash-algorithm', [...sample, press('Flash'), { upload: { selector: `${win} [data-dap-algo]`, file: 'tests/fixtures/cmsis-dap/test-64k.FLM' } }, { wait: 300 }, dock]),
    shot('flash-image', [...sample, press('Flash'), { upload: { selector: `${win} [data-dap-algo]`, file: 'tests/fixtures/cmsis-dap/test-64k.FLM' } }, { upload: { selector: `${win} [data-dap-image]`, file: 'tests/fixtures/cmsis-dap/blinky.hex' } }, { wait: 300 }, dock]),
    shot('breakpoints', [...sample, press('Break / Watch'), dock]),
    shot('dump', [...sample, press('Dump'), dock]),
    shot('narrow', [open, { eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load sample target').click()` }, { wait: 300 }, { eval: `document.querySelector('${win} [data-product-shell]').scrollIntoView({ block: 'start' })` }], { width: 420 }),
  ],
};
