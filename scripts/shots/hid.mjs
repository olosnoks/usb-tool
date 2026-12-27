const win = '[data-window="hid"]';
const sample = { clickText: 'Load sample device' };
const tab = (name) => ({ clickText: name });
// Scroll the live-report column so the named section is at the top.
const scrollTo = (title) => ({
  eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent === ${JSON.stringify(title)}).scrollIntoView({ block: 'start' })`,
});

export default {
  tool: 'hid',
  shots: [
    { name: 'start' },
    { name: 'monitor', steps: [sample, { wait: 200 }] },
    { name: 'values', steps: [sample, scrollTo('Values')] },
    { name: 'log', steps: [sample, scrollTo('Report log')] },
    { name: 'second-report', steps: [sample, { clickText: 'ID 4' }] },
    { name: 'playing', steps: [sample, { clickText: 'Play' }] },
    { name: 'open-recording', steps: [sample, { upload: { selector: `${win} [data-hid-recording-input]`, file: 'tests/fixtures/hid/recording.json' } }, { wait: 300 }] },
    { name: 'descriptor', steps: [sample, tab('Descriptor')] },
    { name: 'decoder-empty', steps: [tab('Decoder')] },
    { name: 'decoder', steps: [tab('Decoder'), { clickText: 'Load example' }] },
    { name: 'decoder-error', steps: [tab('Decoder'), { type: { selector: `${win} textarea`, text: '05 01 09 02 A1 01 75 08 95' } }, { clickText: 'Decode' }] },
    // At phone width the header button can sit under the first-run zoom bar, so click it from script.
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load sample device').click()` }, { wait: 300 }] },
  ],
};
