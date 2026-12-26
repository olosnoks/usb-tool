const win = '[data-window="web-analyzer"]';
const example = [{ clickText: 'Load example' }, { wait: 400 }];
const tab = (name) => ({ eval: `[...document.querySelectorAll('${win} [role="tab"]')].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()` });
const showTabs = { eval: `document.querySelector('${win} [role="tablist"]').scrollIntoView({ block: 'start' })` };
const pasted = [
  'HTTP/1.1 301 Moved Permanently',
  'location: https://www.example.com/',
  '',
  'HTTP/2 200',
  'server: cloudflare',
  'content-type: text/html; charset=utf-8',
  'strict-transport-security: max-age=63072000; includeSubDomains; preload',
  "content-security-policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  'x-content-type-options: nosniff',
  'referrer-policy: strict-origin-when-cross-origin',
  'permissions-policy: camera=(), microphone=()',
  'set-cookie: session=example; Path=/; Secure; HttpOnly; SameSite=Lax',
].join('\n');
const paste = [{ clickText: 'Paste headers' }, { type: { selector: `${win} [data-testid="wa-paste"]`, text: pasted } }];
const shot = (name, ...steps) => ({ name, steps: steps.flat() });
const section = (name, label, ...more) => shot(name, example, tab(label), more, showTabs, { wait: 300 });

export default {
  tool: 'web-analyzer',
  shots: [
    shot('start'),
    shot('url', { type: { selector: `${win} [data-testid="wa-url"]`, text: 'https://example.com' } }),
    shot('proxy', { clickText: 'Direct' }, { wait: 300 }),
    shot('report', example),
    section('headers', 'Security headers'),
    section('findings', 'Findings'),
    section('cookies', 'Cookies'),
    section('resources', 'Links & resources'),
    section('tech', 'Technologies'),
    section('redirects', 'Redirects'),
    section('raw', 'Raw response'),
    shot('paste', paste, { wait: 300 }),
    shot('pasted-report', paste, { clickText: 'Grade pasted headers' }, { wait: 300 }),
    shot('compare-open', example, tab('Changes'), showTabs, { wait: 300 }),
    shot('compare', example, tab('Changes'), { upload: { selector: `${win} [data-testid="wa-previous"]`, file: 'tests/fixtures/web-analyzer/previous.json' } }, { wait: 500 }, showTabs, { wait: 200 }),
    shot('export', example, { clickText: 'Export (.md)' }, { clickText: 'Export (.json)' }, { wait: 300 }),
    section('crawler', 'Crawler'),
    section('paths', 'Path probe'),
    { name: 'narrow', width: 420, height: 900, steps: [{ eval: `[...document.querySelectorAll('${win} button')].find((b) => b.textContent.includes('Load example')).click()` }, { wait: 500 }] },
  ],
};
