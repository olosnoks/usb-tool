const win = '[data-window="bridge"]';
const sample = [{ clickText: 'Sample device' }, { wait: 2500 }];
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });
const toTop = { eval: `document.querySelector('${win} [data-testid="bridge-timeline"]').scrollTop = 0` };
const row = (n) => ({ eval: `document.querySelectorAll('${win} [data-testid="bridge-timeline"] tbody tr')[${n}].click()` });

export default {
  tool: 'bridge',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample', steps: [...sample, toTop] },
    { name: 'frame', steps: [...sample, row(13), toTop] },
    { name: 'hex', steps: [...sample, { clickText: 'Hex' }, row(14)] },
    { name: 'filter', steps: [...sample, { clickText: 'A◀B' }, type('Search traffic', 'OK')] },
    { name: 'per-chunk', steps: [...sample, select('Frame gap', '0'), toTop] },
    { name: 'stats', steps: [...sample, { clickText: 'Stats' }, toTop] },
    { name: 'inject', steps: [...sample, row(14), { clickText: 'Copy to inject field' }] },
    { name: 'rules', steps: [{ clickText: 'Rules' }, type('Rule match', '+CSQ: 21'), type('Rule replacement', '+CSQ: 2'), { clickText: 'Add rule' }, type('Delay B to A ms', '250')] },
    { name: 'open-file', steps: [{ upload: { selector: `${win} [data-testid="bridge-open-file"]`, file: 'tests/fixtures/bridge/capture.json' } }, { wait: 400 }, row(3)] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 2500 }, { eval: `(() => { const t = document.querySelector('${win} [data-testid="bridge-board-status"]'); t.parentElement.scrollTop += t.getBoundingClientRect().height - 40; })()` }] }
  ]
};
