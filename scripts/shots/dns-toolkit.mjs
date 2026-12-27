const win = '[data-window="dns-toolkit"]';
const example = [{ clickText: 'Load example' }, { wait: 700 }];
const tab = (name) => [{ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.trim() === '${name}').click()` }, { wait: 300 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'dns-toolkit',
  shots: [
    shot('start'),
    shot('query', { type: { selector: `${win} [aria-label="Domain name or IP address"]`, text: 'example.com' } }, { clickText: 'SOA' }, { clickText: 'also try common selectors' }),
    shot('records', example),
    shot('mail', example, tab('Mail posture')),
    shot('mail-dmarc', example, tab('Mail posture'), { eval: `document.querySelector('${win} #dns-mail-dkim').scrollIntoView({ block: 'start' })` }, { wait: 300 }),
    shot('zone', example, tab('DNSSEC / CAA / NS')),
    shot('compare', example, tab('Resolvers')),
    shot('reverse-ptr', example, tab('Reverse'), { clickText: 'Look up PTR' }, { wait: 300 }),
    shot('reverse', example, tab('Reverse'), { clickText: 'Look up PTR' }, { wait: 300 }, { clickText: 'Confirm forward' }, { wait: 300 }),
    shot('dig', example, tab('dig output')),
    shot('subdomains', tab('Subdomains'), { type: { selector: `${win} [aria-label="Domain name or IP address"]`, text: 'example.com' } }, { upload: { selector: `${win} input[type="file"]`, file: 'tests/fixtures/dns-toolkit/subdomains.txt' } }, { wait: 500 }),
    shot('proxy', { clickText: 'Proxy' }, { wait: 500 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 800 }] },
  ],
};
