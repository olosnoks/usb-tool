const win = '[data-window="plotter"]';
const sample = { clickText: 'Load sample' };
const set = (label, value, proto = 'HTMLInputElement', event = 'input') => ({
  eval: `(() => { const el = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, '${value}'); el.dispatchEvent(new Event('${event}', { bubbles: true })); })()`
});
const check = (label) => ({ click: `${win} [aria-label="${label}"]` });
const open = (file) => ({ upload: { selector: `${win} [aria-label="Open CSV recording"]`, file: `tests/fixtures/plotter/${file}` } });

export default {
  tool: 'plotter',
  shots: ([
    { name: 'start', steps: [] },
    { name: 'sketches', steps: [{ clickText: 'Sketches' }] },
    { name: 'sample', steps: [sample] },
    { name: 'channels', steps: [sample, set('Name for channel 0', 'Vin'), set('Units per division for square', '2'), set('Position in divisions for square', '-3'), set('Units per division for rc', '2'), set('Position in divisions for rc', '-3')] },
    { name: 'hide', steps: [sample, { click: `${win} [aria-label="Toggle noisy"]` }] },
    { name: 'filter', steps: [sample, set('Filter for noisy', '16', 'HTMLSelectElement', 'change')] },
    { name: 'measure', steps: [sample, { clickText: 'Measurements' }] },
    { name: 'cursors', steps: [sample, { clickText: 'Cursors' }] },
    { name: 'cursors-moved', steps: [sample, { clickText: 'Cursors' }, set('Cursor A position', '236'), set('Cursor B position', '404')] },
    { name: 'trigger', steps: [sample, set('Trigger channel', '1', 'HTMLSelectElement', 'change'), set('Trigger level', '1.6'), check('Enable trigger')] },
    { name: 'autoset', steps: [sample, set('Window size', '1000', 'HTMLSelectElement', 'change'), { clickText: 'Autoset' }] },
    { name: 'fft', steps: [sample, set('Window size', '1000', 'HTMLSelectElement', 'change'), { clickText: 'fft' }] },
    { name: 'xy', steps: [sample, { clickText: 'xy' }, set('XY X channel', '0', 'HTMLSelectElement', 'change'), set('XY Y channel', '2', 'HTMLSelectElement', 'change')] },
    { name: 'csv-open', steps: [open('bench-log.csv'), { wait: 300 }] },
    { name: 'csv-error', steps: [open('bad.csv'), { wait: 300 }] },
    { name: 'setup-saved', steps: [sample, { click: `${win} button[title="Save setup"]` }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample')).click()` }, { wait: 300 }] }
  ]).filter((s) => !process.env.PLOTTER_ONLY || process.env.PLOTTER_ONLY.split(',').includes(s.name))
};
