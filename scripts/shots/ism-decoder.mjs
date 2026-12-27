const win = '[data-window="ism-decoder"]';
const upload = [{ upload: { selector: `${win} input[aria-label="IQ recording file"]`, file: 'tests/fixtures/ism-decoder/g001_433.92M_250k.cu8' } }, { wait: 500 }];
const example = [{ clickText: 'Load example' }, { wait: 600 }];
// Scroll the named panel header to the top of the tool body.
const scrollTo = (title) => ({
  eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent.startsWith(${JSON.stringify(title)})).scrollIntoView({ block: 'start' })`,
});
// Click through the DOM: the button or row may be below the fold.
const press = (selector, text) => ({ eval: `[...document.querySelectorAll('${win} ${selector}')].find((e) => e.textContent.includes(${JSON.stringify(text)})).click()` });
const burst = (n) => ({ click: `${win} [data-testid="ism-waveform"] button[title^="Burst ${n}:"]` });
// Drag two cursors across the waveform, as fractions of its width.
const measure = (from, to) => ({
  eval: `(() => { const el = document.querySelector('${win} [data-testid="ism-waveform"]'); const r = el.getBoundingClientRect();
    const fire = (type, f) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: r.left + f * r.width, clientY: r.top + 80 }));
    fire('pointerdown', ${from}); fire('pointermove', ${to}); fire('pointerup', ${to}); })()`,
});
const rate = `${win} [aria-label="Sample rate in samples per second"]`;

export default {
  tool: 'ism-decoder',
  shots: [
    { name: 'start' },
    { name: 'loaded', steps: upload },
    { name: 'analyzed', height: 960, steps: [...upload, { clickText: 'Analyze' }, { wait: 800 }] },
    { name: 'example', height: 960, steps: example },
    { name: 'burst', height: 960, steps: [...example, burst(3), { wait: 300 }] },
    { name: 'measure', height: 960, steps: [...example, burst(2), { wait: 200 }, { click: `${win} button[title="Zoom in"]` }, { click: `${win} button[title="Zoom in"]` }, { wait: 200 }, measure(0.2, 0.6), { wait: 200 }] },
    { name: 'timing', height: 960, steps: [...example, burst(1), scrollTo('Bursts')] },
    { name: 'bits', height: 960, steps: [...example, burst(4), press('button', 'Bits'), scrollTo('Bursts')] },
    { name: 'decoded', height: 960, steps: [...example, { eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent === 'Decoded messages').closest('section').querySelectorAll('tbody tr')[1].click()` }, scrollTo('Decoded messages')] },
    { name: 'stale', steps: [...example, { type: { selector: rate, text: '2048000' } }, { wait: 200 }] },
    { name: 'fsk', height: 960, steps: [
      { upload: { selector: `${win} input[aria-label="IQ recording file"]`, file: 'tests/fixtures/ism-decoder/fsk_868.3M_250k.cu8' } },
      { wait: 500 },
      { eval: `(() => { const s = document.querySelector('${win} [aria-label="Demodulation"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'fsk'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` },
      { clickText: 'Analyze' },
      { wait: 800 },
    ] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, { wait: 700 }, scrollTo('Waveform')] },
  ],
};
