const win = '[data-window="proxmark"]';
const fx = (name) => `tests/fixtures/proxmark/${name}`;
const upload = (id, name) => ({ upload: { selector: `${win} [data-testid="${id}"]`, file: fx(name) } });
const tab = (label) => ({ clickText: label });
const sample = [{ clickText: 'Sample device' }, { wait: 400 }];
const shot = (name, ...steps) => ({ name, steps: [...steps.flat(), { wait: 300 }] });

export default {
  tool: 'proxmark',
  shots: [
    shot('start'),
    shot('sample', sample),
    shot('log', upload('pm3-log-file', 'hw-tune.txt')),
    shot('dump', upload('pm3-dump-a', 'card-before.bin')),
    shot('sector', sample, { clickText: 'Sector 2' }),
    shot('diff', upload('pm3-dump-a', 'card-before.bin'), tab('Compare'), upload('pm3-dump-b', 'card-after.eml')),
    shot('ndef', sample, { clickText: 'Sample tag (NDEF)' }, { wait: 200 }, tab('NDEF')),
    shot('paste', tab('NDEF'), { type: { selector: `${win} [data-testid="pm3-ndef-input"]`, text: 'D1 01 0C 55 04 65 78 61 6D 70 6C 65 2E 63 6F 6D' } }),
    shot('console', sample, tab('Console')),
    shot('commands', tab('Commands')),
    { name: 'narrow', width: 420, height: 900, steps: [...sample, { wait: 300 }, { eval: `(() => { const list = document.querySelector('${win} [role="tablist"]'); let box = list.parentElement; while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY + ' ')) box = box.parentElement; while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement; if (box) box.scrollTop += list.getBoundingClientRect().top - box.getBoundingClientRect().top - 8; })()` }, { wait: 300 }] }
  ]
};
