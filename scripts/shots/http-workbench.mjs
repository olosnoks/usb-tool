const win = '[data-window="http-workbench"]';
const pane = `${win} [data-pane="sample"]`;
const live = `${win} [data-pane="live"]`;
const example = [{ clickText: 'Load example' }, { wait: 400 }];
const mode = (name) => [{ clickText: name }, { wait: 300 }];
const tab = (label) => ({ eval: `[...document.querySelectorAll('${pane} [role="tab"]')].filter((b) => b.getClientRects().length && b.textContent.startsWith('${label}'))[0].click()` });
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'http-workbench',
  shots: [
    shot('start'),
    shot('request', { type: { selector: `${live} [aria-label="Request URL"]`, text: 'https://api.example.com/v1/devices?site=lab&limit=3' } }),
    shot('import', { clickText: 'Import request (curl / raw HTTP)' }, { type: { selector: `${live} [aria-label="curl or raw HTTP to import"]`, text: "curl -X POST https://api.example.com/v1/devices -H 'Content-Type: application/json' -d '{\"name\":\"spare-hub\"}'" } }),
    shot('response', example),
    shot('headers', example, tab('Headers'), { eval: `[...document.querySelectorAll('${pane} [aria-label="Response view"] [role="tab"]')].filter((b) => b.textContent.startsWith('Headers'))[0].click()` }),
    shot('hex', example, tab('Auth'), { eval: `[...document.querySelectorAll('${pane} [role="tab"]')].filter((b) => b.getClientRects().length && b.textContent === 'Hex')[0].click()` }),
    shot('copy', example, { clickText: 'Copy as ▾' }),
    shot('intruder', example, mode('Intruder')),
    shot('comparer', example, mode('Comparer')),
    shot('decoder', example, mode('Decoder')),
    shot('spec', mode('API client'), { type: { selector: `${live} [aria-label="Spec text"]`, text: '{"openapi":"3.0.0","info":{"title":"Example API"},"paths":{}}' } }),
    shot('api', example, mode('API client')),
    shot('fuzz', example, mode('API client'), { eval: `[...document.querySelectorAll('${pane} [role="tab"]')].find((b) => b.textContent.startsWith('Fuzz results')).click()` }, { wait: 300 }),
    shot('proxy', { clickText: 'Proxy: direct' }, { wait: 400 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 500 }] },
  ],
};
