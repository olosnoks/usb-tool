const win = '[data-window="bt-hci-log"]';
const example = [{ clickText: 'Load example' }, { wait: 500 }];
const row = (no) => ({ click: `${win} tr[data-no="${no}"]` });
const wait = { wait: 300 };
const type = (text) => ({ type: { selector: `${win} [aria-label="Display filter"]`, text } });
const tab = (text) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.startsWith('${text}')).click()` });
const layer = (text) => ({ eval: `[...document.querySelectorAll('${win} [role="tree"] button[title="Highlight these bytes"]')].find((b) => b.textContent.startsWith('${text}')).click()` });
const shot = (name, ...steps) => ({ name, height: 900, steps: steps.flat() });

export default {
  tool: 'bt-hci-log',
  shots: [
    shot('start'),
    shot('loaded', example),
    shot('packet', example, row(38), wait, layer('ATT'), wait),
    shot('reassembled', example, row(26), wait, layer('ATT'), wait),
    shot('filter', example, type('att && dir == rx'), wait),
    shot('filter-error', example, type('handle = 0x40'), wait),
    shot('devices', example, tab('Devices'), wait),
    shot('advert', example, { clickText: 'Advertising' }, wait, row(14), wait),
    shot('connections', example, tab('Connections'), wait),
    shot('follow', example, { eval: `document.querySelector('${win} [aria-label="Capture summary"] button').click()` }, wait, row(40), wait),
    shot('gatt', example, tab('GATT'), wait),
    shot('gatt-values', example, tab('GATT'), wait, { eval: `[...document.querySelectorAll('${win} tbody tr')].find((r) => r.textContent.includes('Heart Rate')).click()` }, wait, { eval: `document.querySelector('${win} [data-testid="bt-handle-values"]').scrollIntoView({ block: 'end' })` }, wait),
    shot('keys', example, { clickText: 'SMP' }, wait, row(50), wait, layer('Security'), wait),
    shot('keys-revealed', example, { clickText: 'SMP' }, wait, row(50), wait, { clickText: 'Reveal keys' }, wait, layer('Security'), wait),
    shot('export', example, type('smp'), wait, row(50), wait),
    shot('bad-file', { upload: { selector: `${win} [data-testid="bt-file"]`, file: 'tests/fixtures/bt-hci-log/not-a-capture.log' } }, { wait: 500 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 500 }] },
  ],
};
