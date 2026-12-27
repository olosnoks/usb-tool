const win = '[data-window="improv"]';
const sample = { clickText: 'Sample device' };
const scan = { clickText: 'Show sample scan' };
const pick = { eval: `[...document.querySelectorAll('${win} tbody tr')].find((r) => r.textContent.includes('Example-Workshop')).click()` };
const password = { type: { selector: `${win} [data-testid="improv-password"]`, text: 'example-pass' } };
const provision = { clickText: 'Simulate provisioning' };
const scrollDown = { eval: `(() => { document.querySelector('${win} [data-testid="improv-next"]').closest('.overflow-auto').scrollBy(0, 2000); })()` };

export default {
  tool: 'improv',
  shots: [
    { name: 'start', steps: [] },
    { name: 'mode', steps: [{ clickText: 'MicroPython' }] },
    { name: 'detect', steps: [sample] },
    { name: 'scan', steps: [sample, scan] },
    { name: 'credentials', steps: [sample, scan, pick, password] },
    { name: 'done', steps: [sample, scan, pick, password, provision] },
    { name: 'log', steps: [sample, scan, pick, password, provision, scrollDown] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, { wait: 300 }] }
  ]
};
