const win = '[data-window="web-nfc"]';
const toTop = (selector) => ({ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: 'start' })` });
const example = [{ clickText: 'Load example' }, { wait: 300 }];
const tab = (name) => ({ clickText: name });
const HEX = 'd1 01 0c 55 02 65 78 61 6d 70 6c 65 2e 63 6f 6d';

export default {
  tool: 'web-nfc',
  shots: [
    { name: 'idle' },
    { name: 'example-tag', height: 960, steps: example },
    { name: 'raw-bytes', height: 960, steps: [...example, { clickText: 'Show raw bytes' }, { eval: `[...document.querySelectorAll('${win} [data-record]')][2].querySelector('button[aria-expanded]').click()` }, { wait: 200 }, toTop('[data-record]:nth-child(2)')] },
    { name: 'compose', height: 960, steps: [...example, tab('Write tag')] },
    { name: 'add-record', height: 900, steps: [
      tab('Write tag'),
      { click: `${win} [aria-label="Add a record"] button:nth-of-type(6)` },
      { type: { selector: `${win} input[type="tel"]`, text: '+1 555 0100' } },
      { wait: 200 },
    ] },
    { name: 'capacity', height: 960, steps: [...example, tab('Write tag'), { eval: `(() => { const s = document.querySelector('${win} select[aria-label="Target tag type"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'ntag213'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 200 }] },
    { name: 'read-only', height: 960, steps: [tab('Write tag'), { eval: `document.querySelector('${win} [aria-label="Make read-only"]').scrollIntoView({ block: 'end' })` }] },
    { name: 'build', height: 900, steps: [tab('Write tag'), { clickText: 'Get the bytes' }, { wait: 200 }] },
    { name: 'decode', steps: [tab('Offline NDEF'), { type: { selector: `${win} textarea`, text: HEX } }, { clickText: 'Decode' }, { wait: 200 }] },
    { name: 'open-file', height: 900, steps: [tab('Offline NDEF'), { upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/web-nfc/example-dump.nfc' } }, { wait: 500 }] },
    { name: 'narrow-idle', width: 420, height: 860 },
    { name: 'narrow-tag', width: 420, height: 860, steps: example },
    { name: 'narrow-write', width: 420, height: 860, steps: [...example, tab('Write tag')] },
    { name: 'narrow-meter', width: 420, height: 860, steps: [...example, tab('Write tag'), toTop('[aria-label="Write to tag"]')] },
    { name: 'narrow-decode', width: 420, height: 860, steps: [tab('Offline NDEF'), { upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/web-nfc/example-dump.nfc' } }, { wait: 500 }] },
  ],
};
