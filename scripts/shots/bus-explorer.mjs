const win = '[data-window="bus-explorer"]';
const sample = { clickText: 'Sample device' };
const wait = { wait: 400 };
const addr = (hex) => ({ click: `${win} [data-addr="${hex}"]` });
const spi = { clickText: 'spi' };

export default {
  tool: 'bus-explorer',
  shots: [
    { name: 'start', steps: [] },
    { name: 'start-spi', steps: [spi] },
    { name: 'grid', height: 992, steps: [sample, { clickText: 'Scan bus' }, wait] },
    { name: 'registers', height: 992, steps: [sample, { click: `${win} [data-reg="75"]` }] },
    { name: 'changed', height: 992, steps: [sample, { clickText: 'Read registers' }, wait] },
    { name: 'readout', height: 992, steps: [sample, addr('76'), { clickText: 'Readout' }, wait] },
    { name: 'eeprom', height: 992, steps: [sample, addr('50'), { clickText: 'EEPROM' }, wait] },
    { name: 'spi-transfer', height: 992, steps: [sample, spi] },
    { name: 'spi-preset', height: 992, steps: [sample, spi, { clickText: 'Read 16 @ 0' }, wait] },
    { name: 'spi-flash', height: 992, steps: [sample, spi, wait] },
    { name: 'spi-dump', height: 992, steps: [sample, spi, { clickText: 'Next' }, wait] },
    { name: 'command', height: 992, steps: [sample, { type: { selector: `${win} [aria-label="Bus command"]`, text: '[0xD0 0x6B [0xD1 r]' } }] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Sample device')).click()` }, wait] }
  ]
};
