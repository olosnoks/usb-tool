const W = '[data-window="esp-partition-editor"]';
const example = [{ clickText: 'Load example' }, { wait: 700 }];
const nvs = [...example, { clickText: 'NVS storage' }, { wait: 500 }];
const fixture = (file) => ({ upload: { selector: `${W} input[type=file][accept^=".csv"]`, file: `tests/fixtures/esp-partition-editor/${file}` } });
const scroll = (sel) => ({ eval: `document.querySelector('${W} ${sel}').scrollIntoView({ block: 'end' })` });
const row = (key) => ({ eval: `[...document.querySelectorAll('${W} tbody tr')].find((t) => t.cells[1] && t.cells[1].innerText.trim() === '${key}').click()` });

export default {
  tool: 'esp-partition-editor',
  shots: [
    { name: 'start', steps: [] },
    { name: 'example', steps: example },
    { name: 'flash-size', steps: [...example, { eval: `(() => { const s = document.querySelector('${W} select[aria-label="Flash size"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '2097152'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 300 }] },
    { name: 'problems', steps: [fixture('overlap.csv'), { wait: 500 }] },
    { name: 'fixed', steps: [fixture('overlap.csv'), { clickText: 'Auto-place' }, { wait: 500 }] },
    { name: 'fill-gap', steps: [...example, { clickText: 'Fill 384 KiB' }, { wait: 300 }, scroll('table')] },
    { name: 'csv', steps: [...example, { clickText: 'CSV text' }, { wait: 300 }] },
    { name: 'nvs', steps: nvs },
    { name: 'reveal', steps: [...nvs, row('password'), { clickText: 'Reveal' }, { wait: 300 }, scroll('pre')] },
    { name: 'pages', steps: [...nvs, row('password'), scroll('[aria-label="Page 1 entry map"]')] },
    { name: 'export', steps: [...nvs, { clickText: 'Credentials only' }, { wait: 300 }] },
    { name: 'edit', steps: [...nvs, row('brightness'), { clickText: 'Edit value' }, { type: { selector: `${W} input[aria-label="New value"]`, text: '255' } }, scroll('input[aria-label="New value"]')] },
    { name: 'saved', steps: [...nvs, row('brightness'), { clickText: 'Edit value' }, { type: { selector: `${W} input[aria-label="New value"]`, text: '255' } }, { clickText: 'Save value' }, { wait: 500 }] },
    { name: 'narrow', width: 420, steps: example },
  ],
};
