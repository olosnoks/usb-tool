const win = '[data-window="alfa-wifi"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const tab = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((t) => t.textContent.startsWith('${name}')).click()` }, { wait: 400 }];
// scroll the window so that the element sits at the top
const show = (selector, block = 'start') => ({ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: '${block}' })` });
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const shot = (name, ...steps) => ({ name, height: 992, steps: steps.flat() });

export default {
  tool: 'alfa-wifi',
  shots: [
    shot('start'),
    shot('driver', { clickText: 'Driver guide' }, { wait: 400 }),
    shot('sample', sample),
    shot('charts', sample, show('[aria-label="2.4 GHz channel occupancy"]', 'end')),
    shot('filter', sample, select('Band filter', '5'), { clickText: 'Group Clusters' }),
    shot('elements', sample, { eval: `(() => { const d = [...document.querySelectorAll('${win} aside details')]; d.find((x) => x.textContent.includes('RSN')).open = true; d[0].closest('aside').scrollTop = d[0].offsetTop - 60; })()` }),
    shot('note', sample, { click: `${win} aside button[title^="Edit Custom"]` }, { type: { selector: `${win} aside input[type="text"]`, text: 'Front counter' } }, { clickText: 'Save Note' }, { click: `${win} button[title="Add to Watchlist"]` }),
    shot('clients', sample, tab('Clients')),
    shot('map', sample, tab('Map'), { wait: 800 }),
    shot('export', sample, { clickText: 'Export' }),
    shot('import', { upload: { selector: `${win} [data-testid="alfa-import-file"]`, file: 'tests/fixtures/alfa-wifi/survey.json' } }, { wait: 600 }),
    shot('pcap', { upload: { selector: `${win} [data-testid="alfa-pcap-file"]`, file: 'tests/fixtures/alfa-wifi/beacons.pcap' } }, { wait: 2500 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 500 }, show('[role="tablist"]')] }
  ]
};
