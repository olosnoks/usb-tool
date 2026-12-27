const win = '[data-window="elrs-crsf"]';
const sample = [{ clickText: 'Sample device' }, { wait: 500 }];
const params = [sample, { clickText: 'Device parameters' }, { wait: 300 }];
const frames = [sample, { clickText: 'Raw frames' }, { wait: 300 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat(2) });

export default {
  tool: 'elrs-crsf',
  shots: [
    shot('start'),
    shot('telemetry', sample),
    shot('alarms', sample, { type: { selector: `${win} [aria-label="Cell voltage alarm"]`, text: '3.9' } }, { wait: 200 }),
    shot('record', sample, { clickText: 'Reset min/max' }, { wait: 300 }),
    shot('devices', params),
    shot('receiver', params, { clickText: 'Sample RX 2G4' }, { wait: 300 }),
    shot('hidden', params, { clickText: 'show hidden' }, { wait: 300 }),
    shot('frames', frames),
    shot('frame-detail', frames, { click: `${win} tbody tr[tabindex]` }, { wait: 300 }),
    shot('filter', frames, { eval: `(() => { const s = document.querySelector('${win} [aria-label="Frame type filter"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '20'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: sample }
  ]
};
