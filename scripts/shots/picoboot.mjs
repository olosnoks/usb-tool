const win = '[data-window="picoboot"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const open = (file) => [{ upload: { selector: `${win} [data-testid="picoboot-file"]`, file: `tests/fixtures/picoboot/${file}` } }, { wait: 500 }];
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });

export default {
  tool: 'picoboot',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('pins', sample, { clickText: 'Pins' }),
    shot('flash-bytes', sample, { clickText: 'Flash bytes' }),
    shot('open-uf2', open('sensor_demo.uf2')),
    shot('bin-offset', open('sensor_demo.bin'), { type: { selector: `${win} input[aria-label="BIN load offset"]`, text: '0x100000' } }, { wait: 300 }),
    shot('bad-file', open('damaged.uf2')),
    shot('file-plan', sample, { clickText: 'File' }),
    shot('range', sample, { clickText: 'Program only' }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Sample device').click()` }, { wait: 800 }] },
  ],
};
