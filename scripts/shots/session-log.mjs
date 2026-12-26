const win = '[data-window="session-log"]';
const example = { clickText: 'Load example' };
const report = { clickText: 'Build report' };
const set = (label, value, proto = 'HTMLSelectElement', event = 'change') => ({
  eval: `(() => { const el = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, '${value}'); el.dispatchEvent(new Event('${event}', { bubbles: true })); })()`
});
const note = (text) => [
  { type: { selector: `${win} [aria-label="Note for the timeline"]`, text } },
  { eval: `document.querySelector('${win} [aria-label="Note for the timeline"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))` }
];
const open = (file) => ({ upload: { selector: `${win} [aria-label="Open JSON log file"]`, file: `tests/fixtures/session-log/${file}` } });

export default {
  tool: 'session-log',
  shots: [
    { name: 'start', steps: [] },
    { name: 'first-note', steps: [...note('Ticket 4821: board resets when the relay switches'), ...note('Swapped to the 3.3 V bench supply')] },
    { name: 'example', steps: [example] },
    { name: 'details', steps: [example, { clickText: 'MQTT connect to broker.example.com:1883 refused' }] },
    { name: 'pinned', steps: [example, { clickText: 'Pinned / noted only' }, { clickText: 'Source rejected the 20 V request' }, { type: { selector: `${win} aside textarea`, text: 'Charger only offers 5 V and 9 V.' } }] },
    { name: 'filter-level', steps: [example, { clickText: 'info 7' }, { clickText: 'ok 7' }, { clickText: 'device 4' }] },
    { name: 'search', steps: [example, { type: { selector: `${win} [aria-label="Search entries"]`, text: 'mqtt' } }] },
    { name: 'time-range', steps: [example, set('Time range', '5')] },
    { name: 'device-tool', steps: [example, { clickText: 'Android Device Manager 5' }, { clickText: 'Selected USB Example Phone (18d1:4ee7)' }] },
    { name: 'report', steps: [example, report] },
    { name: 'report-sections', steps: [example, report, { type: { selector: `${win} [aria-label="Report title"]`, text: 'Ticket 4821 bring-up report' } }, { clickText: 'Timeline' }, { clickText: 'Report' }, { clickText: 'Environment' }] },
    { name: 'report-html', steps: [example, report, { clickText: 'HTML' }, { wait: 500 }] },
    { name: 'report-json', steps: [example, report, { clickText: 'JSON' }] },
    { name: 'open-log', steps: [open('ticket-log.json'), { wait: 300 }] },
    { name: 'open-error', steps: [open('not-a-log.json'), { wait: 300 }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 300 }] }
  ]
};
