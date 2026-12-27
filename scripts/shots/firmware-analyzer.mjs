const win = '[data-window="firmware-analyzer"]';
const example = [{ clickText: 'Load example' }, { wait: 2500 }];
const wait = { wait: 600 };
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.trim() === '${name}').click()` });
const hit = (label) => ({ eval: `document.querySelector('${win} [data-testid="fw-overview"] button[aria-label^="${label}"]').click()` });
const button = (name) => ({ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim().startsWith('${name}')).click()` });
const unpack = { eval: `[...document.querySelectorAll('${win} [data-testid="fw-inspector"] button')].find((b) => b.textContent.trim() === 'Decompress').click()` };
const shot = (name, ...steps) => ({ name, height: 1000, steps: steps.flat() });

export default {
  tool: 'firmware-analyzer',
  shots: [
    shot('start'),
    shot('loaded', example),
    shot('select', example, hit('SquashFS'), wait),
    shot('carve', example, hit('SquashFS'), wait, button('Carve selected'), wait),
    shot('entropy', example, tab('Entropy'), wait),
    shot('strings', example, tab('Strings'), wait, button('Extract strings'), { wait: 1200 }),
    shot('credentials', example, tab('Strings'), wait, button('Extract strings'), { wait: 1200 }, button('Credentials'), wait,
      { eval: `[...document.querySelectorAll('${win} [data-testid="fw-strings"] tbody tr')].find((r) => r.textContent.includes('password=')).click()` }, wait),
    shot('search', example, tab('Search'), wait, { type: { selector: `${win} [aria-label="Search the image"]`, text: 'example.com' } }, button('Find'), wait),
    shot('decompress', example, hit('gzip'), wait, unpack, { wait: 2500 }),
    shot('scan-output', example, hit('gzip'), wait, unpack, { wait: 2500 }, button('Scan output'), { wait: 1500 }),
    shot('report', example, tab('Report'), wait),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.trim() === 'Load example').click()` }, { wait: 2500 }] },
  ],
};
