// The wiki is a standalone page, so every shot first leaves the app for /wiki/index.html.
//
// The script names files `<tool>-<shot>.png` and otherwise expects a tool window
// called `<tool>`. There is none for the wiki, so `tool` reads "wiki" as text but
// reports itself as a modal, which makes the script skip the window wait and the
// maximise step.
const tool = Object.assign(new String('wiki'), { endsWith: () => true });
const open = (query) => [
  { eval: `location.href = '/wiki/index.html${query}'` },
  { wait: 1800 },
];
const eagerAt = (slug) => [
  { eval: `document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; })` },
  { wait: 800 },
  { eval: `document.getElementById('${slug}')?.scrollIntoView()` },
  { wait: 500 },
];

export default {
  tool,
  shots: [
    { name: 'article', steps: open('?tool=usb-pd') },
    { name: 'steps', steps: [...open('?tool=usb-pd'), { click: '[data-wiki-article] figure' }, { click: '[aria-label="Close"]' }, { eval: `document.querySelector('[data-wiki-article] ol').scrollIntoView({ block: 'start' }); window.scrollBy(0, -140)` }, { wait: 1200 }] },
    { name: 'search', steps: [...open('?article=flasher'), { click: '[role="combobox"]' }, { type: { selector: '[role="combobox"]', text: 'baud rate' } }, { wait: 800 }] },
    { name: 'lightbox', steps: [...open('?tool=usb-pd'), { click: '[data-wiki-article] figure button' }, { wait: 1200 }] },
    { name: 'table', steps: [...open('?article=terminal'), ...eagerAt('12-troubleshooting')] },
    { name: 'nav', steps: [...open('?article=hash-calculator'), { clickText: 'Expand all' }, { wait: 300 }] },
    { name: 'code', steps: [...open('?article=setup'), { eval: `const pre = document.querySelector('[data-wiki-article] pre'); for (let p = pre; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; pre.scrollIntoView({ block: 'center' })` }, { wait: 500 }] },
    { name: 'wide', width: 1600, height: 900, steps: [...open('?article=flasher'), ...eagerAt('how-to-flash-your-own-files')] },
    { name: 'narrow', width: 420, height: 900, steps: open('?tool=usb-pd') },
    { name: 'narrow-nav', width: 420, height: 900, steps: [...open('?tool=usb-pd'), { click: '[aria-label="Open navigation"]' }, { wait: 400 }] },
  ],
};
