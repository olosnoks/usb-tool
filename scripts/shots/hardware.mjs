// No sample mode: every shot is the real panel with no port connected.
const win = '[data-window="hardware"]';
const set = (label, value) => ({ eval: `(() => { const el = document.querySelector('${win} [aria-label="${label}"]'); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, '${value}'); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()` });
const click = (text) => ({ clickText: text });
const bottom = { eval: `(() => { document.querySelector('${win} [data-product-shell] > .overflow-auto')?.scrollTo(0, 5000); })()` };

export default {
  tool: 'hardware',
  shots: [
    { name: 'start', steps: [] },
    { name: 'platform', steps: [click('STM32'), bottom] },
    { name: 'stm32-wiring', steps: [click('STM32'), set('BOOT0 line', 'rts'), click('invert NRST'), bottom] },
    { name: 'native', steps: [click('ESP32-S/C'), bottom] },
    { name: 'arduino', steps: [click('Arduino'), bottom] },
    { name: 'touch', steps: [click('RP2040 & co'), bottom] },
    { name: 'timing', steps: [set('Reset hold', '300'), set('Boot pin hold', '120'), bottom] },
    { name: 'reset-mode', steps: [click('Reset to app'), bottom] },
    { name: 'catcher', steps: [click('Prompt catcher')] },
    { name: 'catcher-setup', steps: [click('Prompt catcher'), set('Interrupt key', 'custom'), set('Custom keystroke', 'tpl'), set('Extra prompt', 'ar7240>'), set('Give up after', '30')] },
    { name: 'catcher-status', steps: [click('Prompt catcher'), bottom] },
    { name: 'sequence', steps: [click('Sequence editor')] },
    { name: 'sequence-edit', steps: [click('Sequence editor'), click('+ step'), set('Step 3 DTR', 'assert'), set('Step 3 hold', '250'), set('Sequence name', 'Reset then boot')] },
    { name: 'sequence-library', steps: [click('Sequence editor'), set('Sequence name', 'Router reset'), click('Save'), click('Export JSON')] },
    { name: 'log', steps: [click('Line log'), bottom] },
    { name: 'narrow', width: 420 },
    { name: 'narrow-profile', width: 420, steps: [{ eval: `document.querySelector('${win} [data-testid="timing-diagram"]').scrollIntoView({ block: 'center' })` }] }
  ]
};
