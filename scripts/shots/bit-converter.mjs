const win = '[data-window="bit-converter"]';
const field = (label) => `${win} [aria-label="${label}"]`;
const tab = (label) => [{ clickText: label }, { wait: 200 }];
const example = [{ clickText: 'Load example' }, { wait: 300 }];
// Scroll the right-hand pane so the section with this title is at the top.
const scrollTo = (title) => ({
  eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent.startsWith(${JSON.stringify(title)})).scrollIntoView({ block: 'start' })`,
});
const H = 960;

export default {
  tool: 'bit-converter',
  shots: [
    { name: 'start', height: H },
    { name: 'expression', height: H, steps: [{ type: { selector: field('Number input'), text: '(1<<20) | (0x1B << 8) | 0x17' } }] },
    { name: 'signed', height: H, steps: [{ type: { selector: field('Number input'), text: '-40' } }, { clickText: '16' }, { clickText: 'Signed' }] },
    { name: 'toggled', height: H, steps: [{ type: { selector: field('Number input'), text: '0' } }, { click: field('bit 31') }, { click: field('bit 4') }, { click: field('bit 0') }] },
    { name: 'example', height: H, steps: example },
    { name: 'field-edit', height: H, steps: [...example, { type: { selector: field('BAUDDIV value'), text: '651' } }] },
    { name: 'macros', height: H, steps: [...example, scrollTo('C macros')] },
    { name: 'float', height: H, steps: [...tab('Float'), { type: { selector: field('Decimal input'), text: '0.1' } }] },
    { name: 'float-bytes', height: H, steps: [...example, ...tab('Float'), { click: field('Byte input') }] },
    { name: 'fixed', height: H, steps: [...example, ...tab('Fixed-point')] },
    { name: 'data', height: H, steps: [...example, ...tab('Data view')] },
    { name: 'data-offset', height: H, steps: [...example, ...tab('Data view'), { click: field('byte 9') }] },
    { name: 'calculate', height: H, steps: [...example, ...tab('Calculate')] },
    { name: 'narrow', width: 420, height: 900, steps: example },
  ],
};
