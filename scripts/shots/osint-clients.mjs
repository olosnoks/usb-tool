const win = '[data-window="osint-clients"]';
const query = `${win} [data-testid="lookup-input"]`;
const example = [{ clickText: 'Load example' }, { wait: 500 }];
const source = (id) => [{ click: `${win} [data-source="${id}"] button[aria-pressed]` }, { wait: 300 }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });

export default {
  tool: 'osint-clients',
  shots: [
    shot('empty'),
    shot('key', { type: { selector: `${win} input[aria-label="Shodan API key"]`, text: 'not-a-real-key' } }),
    shot('query', { type: { selector: query, text: 'hxxps://www[.]example[.]com/login' } }),
    shot('rejected', { type: { selector: query, text: 'someone@example.com' } }, { clickText: 'Look up' }, { wait: 300 }),
    shot('proxy', { clickText: 'Proxy' }, { wait: 400 }),
    shot('example', example),
    { name: 'ports', height: 992, steps: [...example, { clickText: '443/tcp' }, { wait: 300 }] },
    shot('urlscan', example, source('urlscan'), { clickText: 'http://203.0.113.10:8080/login' }, { wait: 300 }),
    shot('hackertarget', example, source('hackertarget')),
    shot('raw', example, { clickText: 'Raw JSON' }, { wait: 300 }),
    shot('console', { clickText: 'Shodan console' }, { wait: 300 }, { type: { selector: `${win} textarea`, text: 'net:192.0.2.0/24 port:443 -tag:honeypot' } }, { wait: 300 }),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 800 }, { eval: `document.querySelector('${win} [data-testid="summary-header"]').scrollIntoView()` }, { wait: 300 }] },
  ],
};
