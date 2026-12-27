const win = '[data-window="meshtastic"]';
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.startsWith('${name}')).click()` });
const thread = (name) => ({ eval: `[...document.querySelectorAll('${win} nav[aria-label="Conversations"] button')].find((b) => b.textContent.includes('${name}')).click()` });
const row = (name) => ({ eval: `[...document.querySelectorAll('${win} tbody tr')].find((r) => r.textContent.includes('${name}')).click()` });
const shot = (name, ...steps) => ({ name, steps: [...steps.flat(), { wait: 300 }] });

export default {
  tool: 'meshtastic',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('node', sample, row('Sample Buoy')),
    shot('filter', sample, { type: { selector: `${win} [aria-label="Filter nodes"]`, text: 'rak' } }, { clickText: 'SNR' }),
    shot('messages', sample, tab('Messages')),
    shot('direct', sample, tab('Messages'), thread('Sample Handheld')),
    shot('map', sample, row('Sample Deck Unit'), tab('Map')),
    shot('channels', sample, tab('Channels')),
    shot('telemetry', sample, tab('Telemetry')),
    shot('config', sample, tab('Config')),
    shot('packets', sample, tab('Packets')),
    shot('log', sample, tab('Device log')),
    { name: 'narrow', width: 420, height: 900, steps: [...sample, tab('Messages'), { wait: 300 }, { eval: `document.querySelector('${win} [aria-label="Message thread"]').scrollIntoView({ block: 'end' })` }, { wait: 300 }] },
  ],
};
