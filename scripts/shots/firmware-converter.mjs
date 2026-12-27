const win = '[data-window="firmware-converter"]';
const field = (label) => `${win} [aria-label="${label}"]`;
const example = [{ clickText: 'Load example' }, { wait: 500 }];
const op = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="toolbar"] button')].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()` }, { wait: 200 }];
const tab = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()` }, { wait: 300 }];
const select = (label, value) => ({
  eval: `(() => { const el = document.querySelector('${field(label)}'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; const want = [...el.options].find((o) => o.value === ${JSON.stringify(value)} || o.text === ${JSON.stringify(value)}); set.call(el, want.value); el.dispatchEvent(new Event('change', { bubbles: true })); })()`,
});
const build = [{ clickText: 'Build output' }, { wait: 500 }];
const upload = (file) => [{ upload: { selector: `${win} input[type="file"]`, file: `tests/fixtures/firmware-converter/${file}` } }, { wait: 500 }];

export default {
  tool: 'firmware-converter',
  shots: [
    { name: 'start' },
    { name: 'loaded', height: 900, steps: example },
    { name: 'segments', height: 900, steps: [...example, ...tab('Segments')] },
    { name: 'find', height: 900, steps: [...example, { type: { selector: field('Find bytes'), text: '45 58 41 4D 50 4C 45' } }, { clickText: 'Find' }, { wait: 300 }] },
    { name: 'raw-bin', height: 900, steps: [...upload('example-bootloader.bin'), { type: { selector: field('Base address'), text: '0x08000000' } }, { wait: 300 }] },
    { name: 'relocate', height: 900, steps: [...example, ...op('Relocate'), { type: { selector: field('Offset'), text: '0x4000' } }, { wait: 300 }] },
    { name: 'crop', height: 900, steps: [...example, ...op('Crop'), { type: { selector: field('Crop from'), text: '0x08001000' } }, { wait: 300 }] },
    { name: 'fill', height: 900, steps: [...example, ...op('Fill'), { click: `${win} input[type="checkbox"]:not([aria-label])` }, { wait: 300 }] },
    { name: 'merge', height: 900, steps: [...example, ...op('Merge'), { clickText: 'Merge 2 ticked files' }, { wait: 500 }] },
    { name: 'convert', height: 900, steps: [...example, select('Output format', 'uf2'), select('UF2 family', 'custom'), { wait: 200 }] },
    { name: 'built', height: 900, steps: [...example, select('Output format', 'srec'), ...build] },
    { name: 'output-preview', height: 900, steps: [...example, ...build, ...tab('Output file')] },
    { name: 'split', height: 900, steps: [...example, ...op('Split'), select('Split mode', 'segment'), { wait: 200 }, { clickText: 'Build outputs' }, { wait: 500 }] },
    { name: 'compare', height: 900, steps: [...example, ...op('Compare'), select('Compare with', 'example-app-v2.hex'), { wait: 400 }] },
    { name: 'error', height: 900, steps: upload('example-damaged.hex') },
    { name: 'narrow', width: 420, steps: example },
  ],
};
