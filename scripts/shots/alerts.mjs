const win = '[data-window="alerts"]';
const replay = { clickText: 'Replay sample crash log' };
const tab = (name) => ({ clickText: name });
const row = (text) => ({ eval: `[...document.querySelectorAll('${win} tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(text)})).click(); document.querySelector('${win} tbody tr[aria-selected="true"]')?.scrollIntoView({ block: 'center' })` });
const upload = (id, file) => ({ upload: { selector: `${win} [data-testid="${id}"]`, file } });
const log = upload('alerts-log-file', 'tests/fixtures/alerts/soak-capture.txt');
const elf = upload('alerts-elf-file', 'tests/fixtures/alerts/demo-firmware.elf');

export default {
  tool: 'alerts',
  shots: [
    { name: 'start', steps: [] },
    { name: 'lamp-test', steps: [{ clickText: 'Lamp test' }] },
    { name: 'rules', steps: [tab('Signature rules')] },
    { name: 'add-rule', steps: [tab('Signature rules'), { type: { selector: `${win} [aria-label="New custom pattern"]`, text: '/sensor timeout \\d+/i' } }, { clickText: 'Add rule' }, { eval: `document.querySelector('${win} [role="tabpanel"]').scrollTop = 9999` }] },
    { name: 'sample', steps: [replay] },
    { name: 'context', steps: [replay, row('LoadProhibited')] },
    { name: 'decode', steps: [replay, row('LoadProhibited'), tab('Decoded')] },
    { name: 'filter', steps: [replay, { click: `${win} [data-testid="alerts-tile-hardfault"]` }, tab('Decoded')] },
    { name: 'acked', steps: [replay, { clickText: 'Acknowledge all' }] },
    { name: 'open-log', steps: [log, { wait: 300 }] },
    { name: 'load-elf', steps: [log, row('LoadProhibited'), elf, { wait: 300 }] },
    { name: 'narrow', width: 420, steps: [replay] }
  ]
};
