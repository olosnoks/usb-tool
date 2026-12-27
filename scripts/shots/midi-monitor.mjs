const win = '[data-window="midi-monitor"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const click = (selector) => ({ click: `${win} ${selector}` });
const set = (selector, value) => ({ type: { selector: `${win} ${selector}`, text: value } });
const shot = (name, ...steps) => ({ name, steps: steps.flat() });
const tall = (name, ...steps) => ({ ...shot(name, ...steps), height: 940 });
const sysex = { clickText: 'SysEx Library' };
const scrollTo = (selector) => ({ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: 'start' })` });

export default {
  tool: 'midi-monitor',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('filter', sample, { clickText: 'Hide clock + sensing' }, click('[aria-label="Channel 1"]')),
    shot('find', sample, set('[aria-label="Find in messages"]', 'program')),
    tall('inspect', sample, set('[aria-label="Find in messages"]', 'identity reply'), { click: `${win} tbody tr` }, { wait: 200 }),
    tall('decode', { clickText: 'Decode raw bytes' }, set('[aria-label="Hex byte stream"]', '90 3C 64 40 50 80 3C 00 F8 B0 07 7F F0 7E 7F 06 01 F7'), { clickText: 'Decode' }, { wait: 200 }),
    shot('send', sample, { clickText: 'Send' }),
    shot('library', sample, sysex, click('[aria-label="Select Sample patch \\"Glass Pad\\""]'), click('[aria-label="Select Sample patch \\"Sub Bass\\""]')),
    shot('import', sysex, { upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/midi-monitor/bank.syx' } }, { wait: 500 }),
    tall('latency', sample, { clickText: 'Latency' }),
    { name: 'narrow', width: 420, height: 900, steps: [...sample, scrollTo('[aria-label="Message types"]'), { wait: 200 }] },
  ],
};
