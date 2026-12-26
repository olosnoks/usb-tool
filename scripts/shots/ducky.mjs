const S = '[data-window="ducky"]';
const open = { upload: { selector: `${S} input[type="file"]`, file: 'tests/fixtures/ducky/with-mistakes.txt' } };
const step = { clickText: 'Step' };
const notepad = [{ clickText: 'Examples' }, { clickText: 'Diagnostic Notepad Scratchpad' }];

export default {
  tool: 'ducky',
  shots: [
    { name: 'overview' },
    { name: 'examples', steps: [{ clickText: 'Examples' }] },
    { name: 'example-loaded', steps: notepad },
    { name: 'open-file', steps: [open, { wait: 300 }] },
    { name: 'problem-selected', steps: [open, { wait: 300 }, { clickText: 'Unknown command "ENTR"' }] },
    { name: 'reference', steps: [{ clickText: 'Comment' }] },
    { name: 'sim-step', steps: [...notepad, step] },
    { name: 'sim-typing', steps: [...notepad, step, step, step, step, step] },
    { name: 'sim-run', steps: [...notepad, { clickText: 'Run simulation' }, { wait: 2600 }] },
    { name: 'arduino', steps: [...notepad, { clickText: 'Arduino' }] },
    { name: 'circuitpython', steps: [...notepad, { clickText: 'CircuitPython' }] },
    { name: 'skipped', steps: [open, { wait: 300 }, { clickText: 'Arduino' }] },
    { name: 'flipper', steps: [...notepad, { clickText: 'Flipper .txt' }] },
    { name: 'narrow', width: 420, height: 900 },
  ],
};
