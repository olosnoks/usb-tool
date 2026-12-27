const win = '[data-window="crc-reverse"]';
const field = (label) => `${win} [aria-label="${label}"]`;
const wait = { wait: 500 };
const example = [{ clickText: 'Load example' }, wait];
const toReverse = [{ clickText: 'Reverse' }];
const solve = [...toReverse, ...example, { clickText: 'Find model' }, { wait: 3000 }];
const locate = [{ clickText: 'Locate' }, ...example, { clickText: 'Locate CRC' }, { wait: 1000 }];
// Scroll the tool body so that the element is at the top.
const scrollTo = (selector) => ({ eval: `document.querySelector('${win} ${selector}').scrollIntoView({ block: 'start' })` });

export default {
  tool: 'crc-reverse',
  shots: [
    { name: 'start' },
    { name: 'calc-input', height: 960, steps: [{ type: { selector: field('Input bytes'), text: '01 03 00 00 00 02' } }, wait] },
    { name: 'calc-match', height: 960, steps: example },
    { name: 'calc-code', height: 960, steps: [...example, { clickText: 'Table' }, scrollTo('[data-testid="crc-code"]'), wait] },
    { name: 'custom', height: 960, steps: [...example, { type: { selector: field('Model Init'), text: '0x0000' } }, wait] },
    { name: 'reverse-samples', height: 960, steps: [...toReverse, ...example] },
    { name: 'reverse-model', height: 960, steps: solve },
    { name: 'reverse-open', height: 960, steps: [...solve, { clickText: 'Open in calculator' }, wait, { eval: `document.querySelector('${win} [aria-selected="true"]').scrollIntoView({ block: 'nearest' })` }, wait] },
    { name: 'locate-input', height: 960, steps: [{ clickText: 'Locate' }, ...example] },
    { name: 'locate-result', height: 960, steps: locate },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, wait] },
  ],
};
