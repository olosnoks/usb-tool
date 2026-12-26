const win = '[data-window="jwt-inspector"]';
const load = (label) => [{ clickText: label }, { wait: 400 }];
const verify = [{ clickText: 'Verify signature' }, { wait: 400 }];
// Scroll the named section header to the top of the tool body.
const scrollTo = (title) => ({
  eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent.startsWith(${JSON.stringify(title)})).scrollIntoView({ block: 'start' })`,
});
const field = (label) => `${win} [aria-label="${label}"]`;

export default {
  tool: 'jwt-inspector',
  shots: [
    { name: 'start' },
    { name: 'loaded', height: 960, steps: load('Valid HS256') },
    { name: 'verified', height: 960, steps: [...load('Valid HS256'), ...verify] },
    { name: 'claims', height: 960, steps: [...load('Valid HS256'), { type: { selector: field('Expected audience'), text: 'https://billing.example.com' } }, { wait: 200 }] },
    { name: 'findings', height: 960, steps: [...load('Unsigned'), scrollTo('Findings')] },
    { name: 'expired', height: 960, steps: [...load('Expired ES256'), ...verify] },
    { name: 'evaluate-at', height: 960, steps: [...load('Expired ES256'), { type: { selector: field('Evaluate at time'), text: '2026-01-01T00:30:00Z' } }, ...verify] },
    { name: 'invalid', height: 960, steps: [...load('Tampered'), ...verify] },
    { name: 'nested', height: 960, steps: load('Nested') },
    { name: 'jwe', steps: load('Encrypted (JWE)') },
    { name: 'sign', steps: [{ clickText: 'Sign' }, { type: { selector: field('Signing key'), text: 'demo-only-fake-secret-never-use-in-production' } }, { clickText: 'Sign token' }, { wait: 400 }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Valid HS256').click()` }, { wait: 400 }] },
  ],
};
