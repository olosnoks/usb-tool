const S = '[data-window="wardrive-generator"]';
const dir = 'tests/fixtures/wardrive-generator';
const ready = { wait: 900 };
const route = [{ upload: { selector: `${S} [data-testid="wardrive-recipe-input"]`, file: `${dir}/route-recipe.json` } }, ready];
const svg = [
  { clickText: 'SVG art' },
  { upload: { selector: `${S} [data-testid="wardrive-svg-input"]`, file: `${dir}/star.svg` } },
  ready,
];
// Bring a rail control into view before the picture is taken.
const scrollRail = (text) => ({ eval: `[...document.querySelectorAll('[data-testid="wardrive-rail"] h3')].find((h) => h.textContent.toLowerCase().startsWith('${text}')).scrollIntoView()` });
const layer = (name) => ({ clickText: name });

export default {
  tool: 'wardrive-generator',
  // 900 px tall so the canvas, statistics and export tray are all in view.
  shots: [
    { name: 'overview' },
    { name: 'preset', steps: [{ clickText: 'Tilted phrase' }, ready] },
    { name: 'word', steps: [{ type: { selector: `${S} input[aria-label="Word to draw"]`, text: 'DEMO' } }, ready] },
    { name: 'mix-density', steps: [{ clickText: '200' }, ready, scrollRail('network mix')] },
    { name: 'seed-style', steps: [{ clickText: 'Signal strength' }, { clickText: 'New seed' }, ready, scrollRail('drive')] },
    { name: 'layers', steps: [layer('Heat'), layer('Labels'), ready] },
    { name: 'network-table', steps: [{ clickText: 'Networks' }, { click: `${S} [role="tab"]:nth-child(2)` }, { click: `${S} tbody tr:nth-child(3)` }] },
    { name: 'export', steps: [{ click: `${S} [data-testid="wardrive-export-tray"] button:nth-of-type(1)` }, { wait: 500 }] },
    { name: 'recipe-error', steps: [{ upload: { selector: `${S} [data-testid="wardrive-recipe-input"]`, file: `${dir}/broken-recipe.json` } }, { wait: 500 }] },
    { name: 'route-loaded', steps: route },
    { name: 'svg-empty', steps: [{ clickText: 'SVG art' }, ready] },
    { name: 'svg-traced', steps: svg },
    { name: 'python', steps: [{ clickText: 'Python script' }] },
    { name: 'kepler-guide', steps: [{ clickText: 'Kepler guide' }] },
    { name: 'narrow', width: 420, height: 900 },
  ].map((shot) => ({ height: 900, ...shot })),
};
