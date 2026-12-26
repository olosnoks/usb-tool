const win = '[data-window="mass-storage"]';
const file = `${win} [data-testid="image-file-input"]`;
const example = [{ clickText: 'Load example image' }, { wait: 800 }];
const hash = [{ clickText: 'Hash image' }, { wait: 800 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'mass-storage',
  shots: [
    shot('empty'),
    shot('open', { upload: { selector: file, file: 'tests/fixtures/mass-storage/evidence.img' } }, { wait: 800 }),
    shot('example', example),
    shot('partition', example, { clickText: 'Partition 1 "EVIDENCE"' }, { wait: 300 }),
    shot('folder', example, { clickText: 'Photos' }, { wait: 500 }),
    shot('recover', example, { clickText: 'Photos' }, { wait: 500 }, { clickText: 'deleted-chart.png' }, { wait: 500 }),
    shot('export', example, { clickText: 'Export listing' }, { wait: 500 }, { clickText: 'Job log' }),
    shot('hash', example, { clickText: 'example-evidence.img' }, hash),
    shot('verify', example, { clickText: 'example-evidence.img' }, hash, { eval: `(() => { const s = [...document.querySelectorAll('${win} [data-testid="hash-strip"] dd')][2].textContent; const i = document.querySelector('${win} input[aria-label="Expected hash"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, s); i.dispatchEvent(new Event('input', { bubbles: true })); })()` }, { wait: 300 }),
    shot('carve', example, { clickText: 'Carve free' }, { wait: 1000 }),
    shot('carve-view', example, { clickText: 'Carve free' }, { wait: 1000 }, { clickText: 'PNG image .png' }, { wait: 500 }),
    shot('sector', example, { type: { selector: `${win} input[aria-label="LBA"]`, text: '2048' } }, { clickText: 'Read sector' }, { wait: 400 }),
    shot('search', example, { type: { selector: `${win} input[aria-label="Search the disk"]`, text: 'wifi:' } }, { clickText: 'Find' }, { wait: 800 }),
    shot('ntfs', example, { clickText: 'Partition 2' }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example image')).click()` }, { wait: 800 }] },
  ],
};
