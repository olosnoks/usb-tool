const win = '[data-window="nmap-scanner"]';
const type = (testid, text) => ({ type: { selector: `${win} [data-testid="${testid}"]`, text } });
const example = [{ clickText: 'Load example result' }, { wait: 300 }];
const target = [type('scan-target', '127.0.0.1'), { clickText: 'Web' }, type('scan-custom', '9100-9103')];
const scan = [...target, { clickText: 'Scan' }, { wait: 3000 }];

export default {
  tool: 'nmap-scanner',
  shots: [
    { name: 'start', steps: [] },
    { name: 'target', steps: target },
    // 192.0.2.0/24 is a documentation range: nothing answers, so the scan is still running.
    { name: 'running', steps: [type('scan-target', '192.0.2.10'), { clickText: 'Scan' }, { wait: 500 }] },
    { name: 'results', steps: scan },
    { name: 'example', steps: example },
    { name: 'meaning', steps: [...example, { clickText: 'responded 3' }, { eval: `[...document.querySelectorAll('${win} tbody tr')].find((r) => r.textContent.startsWith('8080')).click()` }, { wait: 200 }] },
    { name: 'report', steps: [...example, { clickText: 'Text report' }] },
    { name: 'compare', steps: [...example, { clickText: 'Compare' }] },
    { name: 'import', steps: [{ upload: { selector: `${win} [data-testid="scan-import"]`, file: 'tests/fixtures/nmap-scanner/lab.gnmap' } }, { wait: 400 }] },
    { name: 'setup', steps: [{ clickText: 'Method & setup' }, { wait: 200 }] },
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 400 }] },
  ],
};
