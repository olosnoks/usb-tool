const win = '[data-window="elf-size"]';
const field = (label) => `${win} [aria-label="${label}"]`;
const load = [{ clickText: 'Load example' }, { wait: 500 }];
const tab = (name) => [{ clickText: name }, { wait: 300 }];
// Scroll the tool body so the tab strip is at the top.
const toTabs = { eval: `document.querySelector('${win} [role="tablist"]').scrollIntoView({ block: 'start' })` };
const upload = (slot, file) => ({ upload: { selector: field(`Load files for build ${slot}`), file: `tests/fixtures/elf-size/${file}` } });
const tile = (text) => ({ eval: `document.querySelector('${win} [data-testid="elf-treemap"] button[title*="${text}"]').click()` });

export default {
  tool: 'elf-size',
  shots: [
    { name: 'start', height: 960 },
    { name: 'load-a', height: 960, steps: [upload('A', 'weather-node-v1.4.0.map'), { wait: 500 }] },
    { name: 'load-b', height: 960, steps: [upload('A', 'weather-node-v1.4.0.map'), upload('B', 'weather-node-v1.5.0.map'), { wait: 500 }] },
    { name: 'rejected', height: 960, steps: [upload('A', 'firmware.bin'), { wait: 500 }] },
    { name: 'limits', height: 960, steps: [upload('A', 'blinky.elf'), { wait: 500 }, { type: { selector: field('FLASH limit'), text: '32K' } }, { type: { selector: field('RAM limit'), text: '8K' } }, { wait: 300 }] },
    { name: 'example', height: 960, steps: load },
    { name: 'treemap', height: 960, steps: [...load, tile('font_roboto_24'), toTabs] },
    { name: 'symbols', height: 960, steps: [...load, ...tab('Symbols'), toTabs] },
    { name: 'symbols-filter', height: 960, steps: [...load, ...tab('Symbols'), { type: { selector: field('Filter symbols'), text: 'net::' } }, toTabs] },
    { name: 'namespaces', height: 960, steps: [...load, ...tab('Symbols'), { clickText: 'group by namespace' }, toTabs] },
    { name: 'objects', height: 960, steps: [...load, ...tab('Objects'), toTabs] },
    { name: 'library', height: 960, steps: [...load, ...tab('Objects'), { eval: `[...document.querySelectorAll('${win} tr')].find((r) => r.textContent.includes('libmbedtls.a') && !r.textContent.includes('(')).click()` }, toTabs] },
    { name: 'growth', height: 960, steps: [...load, { clickText: 'Highlight growth' }, tile('drawChart'), toTabs] },
    { name: 'compare', height: 960, steps: [...load, ...tab('Compare'), toTabs] },
    { name: 'sections', height: 960, steps: [...load, ...tab('Sections'), toTabs] },
    { name: 'report', height: 960, steps: [...load, { clickText: 'Copy report' }, { wait: 300 }] },
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, { wait: 500 }] },
  ],
};
