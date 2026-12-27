// Populated states use the tool's labelled example and a saved-JSON fixture; no request is sent to crt.sh.
const W = '[data-window="crtsh-finder"]';
const example = { clickText: 'Load example' };
const setSelect = (label, value) => ({ eval: `(() => { const s = document.querySelector('${W} select[aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
// Scroll the tool body so the tables are in view.
const down = { eval: `document.querySelector('${W} [role="tablist"]').scrollIntoView()` };
const expectOpen = { click: `${W} input[aria-label="Expect Example Open CA"]` };

export default {
  tool: 'crtsh-finder',
  shots: [
    { name: 'start' },
    { name: 'typed', steps: [{ type: { selector: `${W} input[aria-label="Domain"]`, text: 'example.com' } }] },
    { name: 'results', steps: [example] },
    { name: 'filter', steps: [example, { type: { selector: `${W} input[aria-label="Filter"]`, text: 'staging' } }, down] },
    { name: 'status', steps: [example, setSelect('Show', 'expired'), down] },
    { name: 'month', steps: [example, { click: `${W} button[aria-label^="2025-12"]` }] },
    { name: 'certificates', steps: [example, { clickText: 'Certificates 19' }, down] },
    { name: 'detail', steps: [example, { clickText: 'api.example.com' }, down] },
    { name: 'issuers', steps: [example, { clickText: 'Issuers 4' }, expectOpen, { click: `${W} input[aria-label="Expect Sample Trust Services, Inc."]` }, { click: `${W} input[aria-label="Expect Demo Cloud CA"]` }, down] },
    { name: 'unexpected', steps: [example, { clickText: 'Issuers 4' }, expectOpen, { click: `${W} input[aria-label="Expect Sample Trust Services, Inc."]` }, { click: `${W} input[aria-label="Expect Demo Cloud CA"]` }, { clickText: 'Names' }, setSelect('Show', 'unexpected')] },
    { name: 'open-file', steps: [{ upload: { selector: `${W} input[type="file"]`, file: 'tests/fixtures/crtsh-finder/saved-crtsh.json' } }, { wait: 300 }] },
    { name: 'proxy', steps: [{ clickText: 'Proxy' }] },
    { name: 'narrow', width: 420, steps: [example, down] },
  ],
};
