const win = '[data-window="flasher"]';
const add = `${win} [data-testid="add-files-input"]`;
const fx = (name) => [{ upload: { selector: add, file: `tests/fixtures/flasher/${name}` } }, { wait: 400 }];
const preset = { eval: `(() => { const s = document.querySelector('${win} select[aria-label="Layout preset"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'esp32-s3-c3'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` };
const files = [preset, { wait: 200 }, fx('demo.bootloader.bin'), fx('demo.partitions.bin'), fx('demo.app.bin')];
const sample = [{ clickText: 'Load sample' }, { wait: 500 }];
const bottom = { eval: `document.querySelector('${win} [data-testid="flash-console"]').scrollIntoView({ block: 'end' })` };
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat(2) });

export default {
  tool: 'flasher',
  shots: [
    shot('empty'),
    shot('preset', preset, { wait: 300 }),
    shot('files', files),
    shot('offset', files, { type: { selector: `${win} input[aria-label="Offset of App Firmware"]`, text: '0x1000g' } }, { wait: 300 }),
    shot('options', files, bottom, { wait: 300 }),
    shot('merge', files, { clickText: 'Merge .bin' }, { wait: 500 }),
    shot('sample', sample),
    shot('overlap', sample, { click: `${win} input[aria-label="Enable Storage (misplaced)"]` }, { wait: 300 }),
    shot('whole', sample, { clickText: 'Whole flash' }, { wait: 300 }),
    shot('catalog', { clickText: 'Cloud catalog' }, { wait: 1500 }),
    shot('inspect', { clickText: 'Cloud catalog' }, { wait: 1500 }, { clickText: 'Inspect' }, { wait: 400 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample set')).click()` }, { wait: 600 }] },
  ],
};
