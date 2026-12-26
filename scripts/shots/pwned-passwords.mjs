// No shot presses Check on real input, so nothing is sent to the range API.
const win = '[data-window="pwned-passwords"]';
const example = { clickText: 'Load example' };
const tab = (name) => ({ clickText: name });
const typeSingle = { type: { selector: `${win} [data-testid="pw-single-input"]`, text: 'letmein-example' } };
const list = tab('My password list');

export default {
  tool: 'pwned-passwords',
  shots: [
    { name: 'start' },
    { name: 'typed', steps: [typeSingle] },
    { name: 'revealed', steps: [typeSingle, { click: `${win} [aria-label="Show password"]` }] },
    { name: 'result', steps: [example, { wait: 200 }] },
    { name: 'suggest', steps: [example, tab('Suggest a password')] },
    { name: 'list-start', steps: [list] },
    { name: 'list-typed', steps: [list, { type: { selector: `${win} textarea`, text: 'example-password-123\nSample-Summer2024\nexample-password-123' } }] },
    { name: 'list-csv', steps: [list, tab('Password manager CSV'), { upload: { selector: `${win} [data-testid="pw-csv-input"]`, file: 'tests/fixtures/pwned-passwords/export.csv' } }, { wait: 300 }] },
    { name: 'list-report', steps: [list, example, { wait: 400 }] },
    { name: 'list-exposed', steps: [list, example, { wait: 400 }, { clickText: 'Exposed 5' }, { clickText: 'Worst first' }] },
    { name: 'email-start', steps: [tab('Email')] },
    { name: 'email-result', steps: [tab('Email'), example, { wait: 200 }] },
    { name: 'catalog-start', steps: [tab('Breach catalog')] },
    { name: 'catalog', steps: [tab('Breach catalog'), example, { wait: 200 }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, { wait: 300 }] },
  ],
};
