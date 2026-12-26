// Flipper Zero Suite: empty state and the labelled sample device (no hardware).
const win = '[data-window="flipper"]';
const press = (text) => ({ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === '${text}').click()` });
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const files = [sample, { clickText: 'Files' }, { wait: 400 }];
const folder = (name) => [press(name), { wait: 500 }];
const open = (dir, file) => [files, folder(dir), { clickText: file }, { wait: 500 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat(Infinity) });

export default {
  tool: 'flipper',
  shots: [
    shot('empty'),
    shot('device', sample),
    shot('long-press', sample, { clickText: 'Long press' }, { wait: 300 }),
    shot('files', files),
    shot('folder', files, folder('subghz')),
    shot('decoded', open('subghz', 'sample_doorbell.sub')),
    shot('infrared', open('infrared', 'sample_remote.ir')),
    shot('text', open('badusb', 'sample_hello.txt'), { clickText: 'Text' }, { wait: 300 }),
    shot('hex', files, folder('apps'), folder('Tools'), { clickText: 'sample_app.fap' }, { wait: 500 }),
    shot('cli', sample, { clickText: 'CLI' }, { wait: 400 }),
    shot('info', sample, { clickText: 'Firmware & info' }, { wait: 400 }),
    shot('info-filter', sample, { clickText: 'Firmware & info' }, { type: { selector: `${win} input[aria-label="Filter properties"]`, text: 'battery' } }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [press('Explore the sample device'), { wait: 600 }] },
  ],
};
