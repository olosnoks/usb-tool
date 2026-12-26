const win = '[data-window="fido2"]';
const sample = [{ clickText: 'Load sample device' }];
const lab = [{ clickText: 'WebAuthn lab' }, { wait: 500 }];
const scroll = (text) => ({ eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent.startsWith('${text}'))?.scrollIntoView()` });

export default {
  tool: 'fido2',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample-key', steps: [...sample] },
    { name: 'sample-limits', steps: [...sample, scroll('Algorithms')] },
    { name: 'export', steps: [...sample, { eval: `document.querySelector('${win} header button').focus()` }] },
    { name: 'lab-open', steps: [...lab] },
    { name: 'lab-options', steps: [...lab, { click: `${win} input[type="checkbox"]` }] },
    { name: 'lab-capabilities', steps: [...lab, { click: `${win} #webauthn-lab summary` }] },
    { name: 'lab-registration', steps: [...sample, ...lab] },
    { name: 'lab-attestation', steps: [...sample, ...lab, scroll('Decoded attestation')] },
    { name: 'lab-assertion', steps: [...sample, ...lab, { clickText: 'Assertion' }] },
    { name: 'narrow', width: 420, steps: [] },
  ],
};
