const win = '[data-window="warhog-piglet"]';
const w = `document.querySelector('${win}')`;
const btn = (text) => ({ eval: `[...${w}.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)})).click()` });
const settle = { wait: 600 };
const sample = [btn('Sample device'), settle];
const dbl = (path) => ({ eval: `${w}.querySelector('[title="${path}"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))` });
const click = (path, ctrl) => ({ eval: `${w}.querySelector('[title="${path}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: ${!!ctrl} }))` });
// Scroll the tool window so that the element matching `sel` is at the top.
const show = (sel) => ({ eval: `${w}.querySelector('${sel}').scrollIntoView({ block: 'start' })` });

const OUT = '/wardriving/sample-outbound.wigle.csv';
const BACK = '/wardriving/sample-return.wigle.csv';
const sdFolder = [...sample, dbl('/wardriving'), settle];
const sdLog = [...sdFolder, dbl(OUT), settle];
const files = ['outbound', 'return'].map((n) => ({ upload: { selector: `${win} [data-testid="piglet-log-file"]`, file: `tests/fixtures/warhog-piglet/fixture-${n}.wigle.csv` } }));
const config = [btn('2Configure')];
const importCfg = [...config, { upload: { selector: `${win} [data-testid="piglet-cfg-file"]`, file: 'tests/fixtures/warhog-piglet/fixture-wardriver.cfg' } }, settle];
const preset = [...config, { eval: `(() => { const s = ${w}.querySelector('[aria-label="Start from a board preset"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'freenove-s3-cyd'); s.dispatchEvent(new Event('change', { bubbles: true })); })()` }, settle];

export default {
  tool: 'warhog-piglet',
  shots: [
    { name: 'start', steps: [] },
    { name: 'sample', steps: sample },
    { name: 'flash-step', steps: [btn('1Flash'), settle] },
    { name: 'flash-board', height: 960, steps: [btn('1Flash'), settle, { eval: `${w}.querySelector('[aria-label="Next board"]').click()` }, { wait: 900 }, show('[aria-label="Select your board"]'), { wait: 300 }] },
    { name: 'config-open', steps: config },
    { name: 'config-preset', height: 960, steps: preset },
    { name: 'config-check', height: 960, steps: importCfg },
    { name: 'config-card', height: 960, steps: [...sample, ...config, btn('Load config'), settle] },
    { name: 'sd-folder', steps: sdFolder },
    { name: 'sd-session', height: 960, steps: [...sdLog, show('[data-testid="piglet-sessions"]'), settle] },
    { name: 'sd-map', height: 960, steps: [...sdLog, show('[data-testid="piglet-geo-panel"]'), { wait: 900 }] },
    { name: 'sd-merge', height: 960, steps: [...sdFolder, click(OUT), click(BACK, true), { wait: 200 }, btn('Merge selected logs'), { wait: 900 }, show('[data-testid="piglet-sessions"]'), { wait: 900 }] },
    { name: 'files-open', height: 960, steps: [files[0], settle, files[1], settle] },
    { name: 'files-merge', height: 960, steps: [files[0], settle, files[1], settle, { eval: `${w}.querySelectorAll('[aria-label$="in merge"]').forEach((c) => c.click())` }, { wait: 200 }, btn('Merge ticked'), { wait: 900 }] },
    { name: 'files-networks', height: 960, steps: [files[0], settle, files[1], settle, btn('Show all'), settle, btn('OPEN'), show('[data-testid="piglet-geo-panel"] [data-testid="piglet-map"]'), { wait: 500 }] },
    { name: 'console', height: 960, steps: [...sample, btn('Live Console'), { wait: 1500 }] },
    { name: 'pinouts', steps: [btn('Hardware Pinouts'), settle] },
    { name: 'narrow', width: 420, steps: [{ eval: `[...${w}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Sample device').click()` }, settle] }
  ]
};
