// The programmer is a tab of the Hardware Programmers window, so the shots open that
// window: files are public/wiki/shots/programmers-jtag-*.png.
const win = '[data-window="programmers"]';
const open_ = { clickText: 'JTAG / SVF' };
const sample = { clickText: 'Sample device' };
const tab = (name) => ({ clickText: name });
// Scroll the lower panel into view inside the tool window.
const down = { eval: `document.querySelector('${win} [role="tabpanel"]').scrollIntoView({ block: 'end' })` };
const open = (file) => ({ upload: { selector: `${win} [data-testid="jtag-svf-file"]`, file: `tests/fixtures/jtag-programmer/${file}` } });

export default {
  tool: 'programmers',
  shots: [
    { name: 'jtag-start', steps: [open_] },
    { name: 'jtag-sample', steps: [open_, sample] },
    { name: 'jtag-clock', steps: [open_, { eval: `(() => { const s = document.querySelector('${win} select[aria-label="TCK frequency"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '100000'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }] },
    { name: 'jtag-stop-option', steps: [open_, open('read-idcode.svf'), { wait: 300 }, { click: `${win} [role="tabpanel"] input[type="checkbox"]` }, down] },
    { name: 'jtag-bsdl', steps: [open_, tab('Boundary scan'), { upload: { selector: `${win} [data-testid="jtag-bsdl-file"]`, file: 'tests/fixtures/jtag-programmer/demo-fpga.bsd' } }, { wait: 300 }, down] },
    { name: 'jtag-shift-values', steps: [open_, tab('Shift register'), { type: { selector: `${win} [role="tabpanel"] input[inputmode="numeric"]`, text: '10' } }, { type: { selector: `${win} [role="tabpanel"] label:last-of-type input`, text: '3FF' } }, down] },
    { name: 'jtag-open', steps: [open_, open('read-idcode.svf'), { wait: 300 }, down] },
    { name: 'jtag-syntax-error', steps: [open_, open('broken.svf'), { wait: 300 }, down] },
    { name: 'jtag-edit', steps: [open_, open('broken.svf'), { clickText: 'Edit' }, down] },
    { name: 'jtag-svf-ready', steps: [open_, sample, down] },
    { name: 'jtag-boundary', steps: [open_, sample, tab('Boundary scan'), down] },
    { name: 'jtag-shift', steps: [open_, sample, tab('Shift register'), down] },
    { name: 'jtag-log', steps: [open_, tab('Log'), down] },
    { name: 'jtag-narrow', width: 420, height: 900, steps: [open_, { eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 300 }] }
  ]
};
