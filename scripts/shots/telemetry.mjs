const win = '[data-window="telemetry"]';
const sample = { clickText: 'Load sample' };
const scroll = (px) => ({ eval: `document.querySelector('${win} [data-product-shell] > .overflow-auto').scrollTop = ${px}` });
const toPanes = { eval: `document.querySelector('${win} [aria-label="Data panes"]').scrollIntoView({ block: 'end' }); document.querySelector('${win} [data-product-shell] > .overflow-auto').scrollTop = 9999` };
const upload = (testid, file) => ({ upload: { selector: `${win} [data-testid="${testid}"]`, file: `tests/fixtures/telemetry/${file}` } });
const log = upload('telemetry-log-file', 'greenhouse.log');
const layout = upload('telemetry-layout-file', 'greenhouse-layout.json');
const pause = { wait: 300 };

export default {
  tool: 'telemetry',
  shots: [
    { name: 'start', steps: [] },
    { name: 'map-key', steps: [{ type: { selector: `${win} [aria-label="New channel key"]`, text: 'rpm' } }, { clickText: 'Map key' }, pause, scroll(0), pause] },
    { name: 'sample', steps: [sample, pause] },
    { name: 'mapping', steps: [sample, pause, toPanes] },
    { name: 'bars', steps: [sample, { clickText: 'Bars' }, pause] },
    { name: 'alarms', steps: [sample, { clickText: 'Alarm log' }, toPanes] },
    { name: 'lines', steps: [sample, { clickText: 'Serial lines' }, toPanes] },
    { name: 'log-open', steps: [log, pause] },
    { name: 'log-layout', steps: [log, pause, layout, pause] },
    { name: 'log-channels', steps: [log, pause, layout, pause, toPanes] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load sample')).click()` }, pause] }
  ]
};
