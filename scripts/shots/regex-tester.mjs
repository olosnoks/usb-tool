const win = '[data-window="regex-tester"]';
const example = [{ clickText: 'Load example' }, { wait: 800 }];
const set = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });
const tab = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.startsWith('${name}')).click()` }, { wait: 300 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'regex-tester',
  shots: [
    shot('start'),
    shot('example', example),
    shot('select', example, { eval: `[...document.querySelectorAll('${win} tbody tr')].filter((r) => r.textContent.includes('full match'))[2].click()` }, { wait: 300 }),
    shot('build', set('Regular expression', '(?<ip>(?:\\d{1,3}\\.){3}\\d{1,3}) (\\w+) (\\S+) (\\d{3})'), { upload: { selector: `${win} [data-testid="regex-file"]`, file: 'tests/fixtures/regex-tester/access.log' } }, { wait: 800 }),
    shot('error', example, set('Regular expression', '^(?<date>\\d{4}-\\d{2}-\\d{2} (ERROR|WARN)'), { wait: 500 }),
    shot('substitution', example, tab('Substitution')),
    shot('tests', example, tab('Unit tests')),
    shot('code', example, tab('Code generator'), { eval: `(() => { const s = document.querySelector('${win} [aria-label="Language"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'python'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 300 }),
    shot('timeout', set('Regular expression', '(a+)+$'), set('Test string', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!'), { wait: 3500 }),
    shot('split', set('Regular expression', ',\\s*'), set('Test string', 'alpha, beta,gamma,   delta'), { eval: `(() => { const s = document.querySelector('${win} [aria-label="Mode"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'split'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, { wait: 600 }),
    shot('share', example, { clickText: 'Share link' }, { wait: 100 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ clickText: 'Load example' }, { wait: 800 }] },
  ],
};
