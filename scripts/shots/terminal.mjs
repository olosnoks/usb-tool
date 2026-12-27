const win = '[data-window="terminal"]';
const sample = { clickText: 'Replay sample log' };
const top = { eval: `document.querySelector('${win} [data-testid="terminal-console"] .select-text').scrollTop = 0` };
const tools = { clickText: 'TOOLS' };
const macros = { upload: { selector: `${win} [data-testid="terminal-tools"] input[type="file"][accept*="json"]`, file: 'tests/fixtures/terminal/macros.json' } };
const type = (label, text) => ({ type: { selector: `${win} [aria-label="${label}"]`, text } });

export default {
  tool: 'terminal',
  shots: [
    { name: 'start', steps: [] },
    { name: 'interactive', steps: [{ clickText: 'Interactive' }] },
    { name: 'sample', steps: [sample] },
    { name: 'lines', steps: [sample, { clickText: 'LINES' }, { wait: 200 }, top] },
    { name: 'hex-view', steps: [sample, { clickText: 'HEX' }] },
    { name: 'timeline', steps: [sample, { clickText: 'Δt TIMELINE' }] },
    { name: 'search', steps: [sample, type('Search the log', 'sensor')] },
    { name: 'byte', steps: [sample, type('Find hex bytes', '72 65 61 64 79'), { eval: `[...document.querySelectorAll('${win} [data-testid="terminal-hexpane"] button')].filter((b) => b.textContent === '6F')[0].click()` }] },
    { name: 'tools', steps: [sample, tools] },
    { name: 'macros', steps: [sample, tools, macros, { wait: 300 }] },
    { name: 'highlight', steps: [sample, tools, type('Highlight pattern', 'error|not found|W \\('), { clickText: 'Add rule' }, tools, { wait: 200 }, top] },
    { name: 'hunter', steps: [sample, { clickText: 'Baud Hunter' }] },
    { name: 'injector', steps: [sample, { clickText: 'Protocol Injector' }] },
    { name: 'injector-preset', steps: [{ clickText: 'Protocol Injector' }, { clickText: 'Modbus RTU: Write Single Register (Reg 0x0001, Val 0x0064)' }, type('Preset name', 'Set register 1 to 100'), { clickText: 'SAVE' }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Replay sample log')).click()` }, { wait: 300 }] },
  ],
};
