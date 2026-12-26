const win = '[data-window="cert-inspect"]';
const dir = 'tests/fixtures/cert-inspect';
const example = { clickText: 'Load example' };
const weak = { clickText: 'Weak example' };
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.trim().startsWith('${name}')).click()` });
const open = (file) => [{ clickText: 'From file' }, { upload: { selector: `${win} input[type="file"]`, file: `${dir}/${file}` } }, { wait: 400 }];
const pick = (label) => ({ eval: `[...document.querySelectorAll('${win} [role="treeitem"] button')].find((b) => b.textContent.startsWith('${label}')).click()` });
// Scroll the tool body so the panes below the chain fill the window.
const scroll = { eval: `document.querySelector('${win} [role="tablist"]').scrollIntoView()` };
const chainTop = { eval: `document.querySelector('${win} [aria-label="Certificate chain"]').scrollIntoView()` };

export default {
  tool: 'cert-inspect',
  shots: [
    { name: 'start', steps: [] },
    { name: 'paste', steps: [{ type: { selector: `${win} textarea`, text: '-----BEGIN CERTIFICATE-----\nMIIB…  (your certificate text)\n-----END CERTIFICATE-----' } }] },
    { name: 'file', steps: [{ clickText: 'From file' }] },
    { name: 'example', steps: [example, { wait: 500 }] },
    { name: 'field', steps: [example, { wait: 500 }, pick('subjectAltName'), scroll] },
    { name: 'intermediate', steps: [example, { wait: 500 }, { eval: `document.querySelector('${win} [data-chain-node="intermediate"]').click()` }, chainTop] },
    { name: 'hostname', steps: [example, { wait: 500 }, { type: { selector: `${win} [aria-label="Hostname to check"]`, text: 'shop.example.net' } }, tab('Findings'), scroll] },
    { name: 'weak', steps: [weak, { wait: 500 }, tab('Findings')] },
    { name: 'missing', steps: open('missing-intermediate.pem') },
    { name: 'csr', steps: open('request.csr') },
    { name: 'report', steps: [example, { wait: 500 }, tab('Report'), scroll] },
    { name: 'error', steps: open('truncated.der') },
    { name: 'url', steps: [{ clickText: 'From URL' }, { type: { selector: `${win} [aria-label="Host name"]`, text: 'example.com' } }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 500 }] },
  ],
};
