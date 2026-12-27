const win = '[data-window="esp-dump"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const view = (name) => [{ click: `${win} button[aria-label="View ${name}"]` }, { wait: 400 }];
const tab = (name) => [{ clickText: name }, { wait: 300 }];
const file = [{ upload: { selector: `${win} [data-testid="dump-file-input"]`, file: 'tests/fixtures/esp-dump/esp_flash_dump_0x10000_4096B.bin' } }, { wait: 700 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'esp-dump',
  shots: [
    shot('empty'),
    shot('sample', sample),
    shot('range', sample, { clickText: 'NVS Storage (Credentials)' }, { wait: 300 }),
    shot('partition', sample, view('nvs')),
    shot('nvs', sample, view('nvs'), tab('Decoded')),
    shot('nvs-values', sample, view('nvs'), tab('Decoded'), { clickText: 'Show values' }, { wait: 300 }),
    shot('app', sample, view('app0'), tab('Decoded')),
    shot('goto', sample, view('nvs'), { type: { selector: `${win} input[aria-label="Go to address"]`, text: '0xA000' } }, { clickText: 'Go' }, { wait: 300 }),
    shot('open', file),
    shot('open-decoded', file, tab('Decoded')),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 600 }] },
  ],
};
