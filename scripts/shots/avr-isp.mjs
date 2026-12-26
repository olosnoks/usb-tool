// The programmer is a tab of the Hardware Programmers window, so the shots open
// that window and switch tabs: files are public/wiki/shots/programmers-avr-isp-*.png.
const win = '[data-window="programmers"]';
const tab = { clickText: 'AVR ISP' };
const sample = { clickText: 'Sample MCU' };
const scrollTo = (selector) => ({ eval: `document.querySelector('${win} ${selector}')?.scrollIntoView({ block: 'start' })` });
const toFuses = scrollTo('[aria-label="Fuses and lock bits"]');
const toLock = scrollTo('[aria-label="Lock bits LB1 programmed"]');
const toTabs = scrollTo('[aria-label="Buffer, command line and log"]');
const check = (label) => ({ click: `${win} [aria-label="${label}"]` });
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} select[aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const open = (file) => ({ upload: { selector: `${win} [data-testid="avr-file-flash"]`, file: `tests/fixtures/avr-isp/${file}` } });

const shot = (name, steps, extra = {}) => ({ name: `avr-isp-${name}`, height: 900, steps: [tab, { wait: 500 }, ...steps], ...extra });

export default {
  tool: 'programmers',
  shots: [
    shot('start', []),
    shot('sample', [sample]),
    shot('mcu', [select('MCU', String(0x1e930b))]),
    shot('open-file', [open('blink-example.hex'), { wait: 300 }]),
    shot('bad-file', [open('bad-checksum.hex'), { wait: 300 }]),
    shot('fuses', [sample, toFuses]),
    shot('fuse-clock', [sample, select('Clock source preset', '2'), toFuses]),
    shot('fuse-danger', [sample, check('High fuse RSTDISBL programmed'), toFuses]),
    shot('lock', [sample, check('Lock bits LB1 programmed'), check('Lock bits LB2 programmed'), toLock]),
    shot('commands', [sample, { clickText: 'Command line' }, toTabs]),
    shot('log', [open('blink-example.hex'), { wait: 300 }, { clickText: 'Log' }, toTabs]),
    shot('bootloader', [select('Programmer', 'bootloader'), open('blink-example.hex'), { wait: 300 }]),
    shot('narrow', [sample, { wait: 300 }], { width: 420 }),
  ],
};
