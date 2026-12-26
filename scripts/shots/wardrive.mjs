const win = '[data-window="wardrive"]';
const click = (text) => ({ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()` });
const sample = click('Sample receiver');
const tab = (text) => click(text);
const settle = { wait: 1500 };
const select = (label, value) => ({ eval: `(() => { const l = [...document.querySelectorAll('${win} label')].find((e) => e.textContent.startsWith(${JSON.stringify(label)})); const s = l ? l.querySelector('select') : document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const source = (value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="Wardriver Wi-Fi Adapter Source Toggle"] select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const toBottom = { eval: `(() => { const b = document.querySelector('${win} [role="tablist"]').parentElement; b.scrollTop = b.scrollHeight; })()` };
const openNmea = { upload: { selector: `${win} [data-testid="gnss-nmea-file"]`, file: 'tests/fixtures/wardrive/south-pacific.nmea' } };
const openCsv = { upload: { selector: `${win} [data-testid="gnss-csv-file"]`, file: 'tests/fixtures/wardrive/example.wigle.csv' } };

export default {
  tool: 'wardrive',
  shots: [
    { name: 'start', steps: [] },
    { name: 'source', steps: [source('serial')] },
    { name: 'rig', steps: [source('piglet')] },
    { name: 'sample', height: 992, steps: [sample, settle] },
    { name: 'radar', height: 992, steps: [sample, click('Radar'), toBottom, settle] },
    { name: 'log', height: 992, steps: [sample, toBottom, settle] },
    { name: 'gate', height: 992, steps: [sample, select('Max HDOP', '2.5'), select('Min sats', '6'), toBottom, settle] },
    { name: 'nmea', steps: [sample, tab('NMEA console'), settle] },
    { name: 'nmea-bad', steps: [sample, tab('NMEA console'), select('Sentence type', 'bad'), settle] },
    { name: 'ubx', steps: [sample, tab('UBX messages & config'), settle] },
    { name: 'ubx-messages', steps: [sample, tab('UBX messages & config'), toBottom, settle] },
    { name: 'open-nmea', height: 992, steps: [source('serial'), openNmea, settle] },
    { name: 'import-csv', height: 992, steps: [openCsv, settle] },
    { name: 'export', height: 992, steps: [openCsv, settle, click('Export WiGLE CSV'), settle] },
    { name: 'demo-tab', steps: [tab('Demo generator'), settle] },
    { name: 'narrow', width: 420, steps: [sample, settle] }
  ]
};
