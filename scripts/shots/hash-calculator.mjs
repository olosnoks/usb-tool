const win = '[data-window="hash-calculator"]';
const FIX = 'tests/fixtures/hash-calculator';
const files = ['release-notes.txt', 'config.json', 'firmware.bin'].map((f) => ({ upload: { selector: `${win} [data-testid="hash-file-input"]`, file: `${FIX}/${f}` } }));
const list = { upload: { selector: `${win} [data-testid="hash-sums-input"]`, file: `${FIX}/SHA256SUMS` } };
const type = (selector, text) => ({ type: { selector: `${win} ${selector}`, text } });
const select = (label, value) => ({ eval: `(() => { const s = document.querySelector('${win} [aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` });
const text = type('[aria-label="Text to hash"]', 'The quick brown fox jumps over the lazy dog');
const good = type('[aria-label="Expected digest"]', 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592');
const wait = { wait: 800 };
const shot = (name, ...steps) => ({ name, height: 992, steps: [...steps.flat(), wait] });

export default {
  tool: 'hash-calculator',
  shots: [
    shot('start'),
    shot('text', text),
    shot('match', text, good),
    shot('mismatch', text, good, type('[aria-label="Text to hash"]', 'The quick brown fox jumps over the lazy cog')),
    shot('files', files),
    shot('algorithms', files, { clickText: 'All' }, { clickText: 'Base64' }),
    shot('import', list),
    shot('verify-list', files, list),
    shot('export', files, select('Checksum algorithm', 'SHA-512')),
    shot('hmac-on', type('[aria-label="Text to hash"]', 'what do ya want for nothing?'), { clickText: 'HMAC mode (keyed)' }),
    shot('hmac-key', type('[aria-label="Text to hash"]', 'what do ya want for nothing?'), { clickText: 'HMAC mode (keyed)' }, type('[aria-label="HMAC secret key"]', 'Jefe'), type('[aria-label="Expected digest"]', '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')),
    shot('example', { clickText: 'Load example' }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, wait, { eval: `document.querySelector('${win} [data-testid="sums-table"]').closest('section').scrollIntoView({ block: 'start' })` }, wait] },
  ],
};
