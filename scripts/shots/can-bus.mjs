const win = '[data-window="can-bus"]';
const sample = { clickText: 'Sample capture' };
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent === '${name}').click()` });
const upload = (testid, file) => ({ upload: { selector: `${win} [data-testid="${testid}"]`, file: `tests/fixtures/can-bus/${file}` } });
const openLog = [tab('Log & replay'), upload('can-log-file', 'sample-capture.log'), { wait: 300 }];

export default {
  tool: 'can-bus',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample', steps: [sample, { wait: 300 }] },
    { name: 'by-id', steps: [sample, tab('By ID'), { wait: 300 }] },
    { name: 'filter', steps: [sample, tab('By ID'), { type: { selector: `${win} [aria-label="ID filter"]`, text: '0C0-1A0' } }, { wait: 300 }] },
    { name: 'signals', steps: [sample, tab('Signals'), { wait: 300 }] },
    { name: 'transmit', steps: [sample, tab('Transmit'), { clickText: 'Add frame' }, { type: { selector: `${win} [aria-label="ID of frame 2"]`, text: '2B0' } }, { type: { selector: `${win} [aria-label="Data of frame 2"]`, text: '03 02 00' } }] },
    { name: 'export', steps: [sample, tab('Log & replay')] },
    { name: 'log-open', steps: openLog },
    { name: 'log-trace', steps: [...openLog, { clickText: 'View in trace' }, { wait: 300 }] },
    { name: 'log-dbc', steps: [...openLog, { clickText: 'View in trace' }, upload('can-dbc-file', 'sample-vehicle.dbc'), { wait: 300 }, tab('By ID'), { wait: 200 }] },
    { name: 'obd', steps: [sample, tab('OBD-II'), { wait: 300 }] },
    { name: 'uds', steps: [sample, tab('UDS'), { wait: 300 }] },
    { name: 'j1939', steps: [sample, tab('J1939'), { wait: 300 }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample capture')).click()` }, { wait: 300 }, { eval: `(() => { const t = document.querySelector('${win} [role="tablist"]'); const b = t.closest('.overflow-auto'); b.scrollTop += t.getBoundingClientRect().top - b.getBoundingClientRect().top - 8; })()` }, { wait: 200 }] }
  ]
};
