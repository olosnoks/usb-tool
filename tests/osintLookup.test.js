import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildReport, detectTarget, diffSnapshot, fetchScanDetail, parseHackerTarget, parseInternetDb, planLookup,
  reportToMarkdown, runSource, scrubSecrets, summarize, urlscanLinks,
} from '../src/utils/osintLookup';
import { buildSample } from '../src/data/samples/osint-clientsSample';

const reply = (status, body, headers = {}) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { status, ok: status >= 200 && status < 300, headers: { get: (n) => headers[n] ?? null }, text: async () => text, json: async () => JSON.parse(text) };
};
const stubFetch = (fn) => { const f = vi.fn(fn); vi.stubGlobal('fetch', f); return f; };
afterEach(() => vi.unstubAllGlobals());

describe('detectTarget', () => {
  it('classifies IPs, domains and URLs, refanging them', () => {
    expect(detectTarget('203.0.113.10')).toMatchObject({ ok: true, type: 'ipv4' });
    expect(detectTarget('2001:DB8::1')).toMatchObject({ ok: true, type: 'ipv6', value: '2001:db8::1' });
    expect(detectTarget('Example.COM.')).toMatchObject({ ok: true, type: 'domain', value: 'example.com' });
    expect(detectTarget('hxxps://www[.]example[.]com/a?b=1')).toMatchObject({ type: 'url', host: 'www.example.com', note: 'refanged' });
    expect(detectTarget('example.com/login')).toMatchObject({ type: 'url', value: 'http://example.com/login' });
  });
  it('never sends URL credentials or fragments', () => {
    expect(detectTarget('https://user:pw@example.com/x#tok').value).toBe('https://example.com/x');
  });
  it('rejects people, private hosts, ranges and junk with a message', () => {
    expect(detectTarget('someone@example.com').error).toMatch(/not people/);
    for (const h of ['10.0.0.1', '192.168.1.1', '::1', 'localhost', 'printer.local', 'http://127.0.0.1/']) {
      expect(detectTarget(h).error, h).toMatch(/private or local/);
    }
    expect(detectTarget('192.0.2.0/24').error).toMatch(/range/);
    expect(detectTarget('300.1.1.1').error).toMatch(/not a valid IPv4/);
    expect(detectTarget('two words').error).toMatch(/position 4/);
    expect(detectTarget('file:///etc/passwd').ok).toBe(false);
    expect(detectTarget('').ok).toBe(false);
  });
});

describe('planLookup', () => {
  it('uses free requests unless domain records are asked for', () => {
    const ip = detectTarget('203.0.113.10');
    expect(planLookup(ip, { shodanKey: true }).shodan.kind).toBe('host');
    expect(planLookup(ip).shodan.kind).toBe('internetdb');
    expect(planLookup(ip).urlscan.query).toBe('page.ip:"203.0.113.10"');
    expect(planLookup(ip).hackertarget.endpoint).toBe('aslookup');
    const d = detectTarget('example.com');
    expect(planLookup(d, { shodanKey: true }).shodan.kind).toBe('dnsResolve');
    expect(planLookup(d, { shodanKey: true, domainRecords: true }).shodan.kind).toBe('dnsDomain');
    expect(planLookup(d).shodan.skip).toMatch(/key/);
  });
  it('quotes URL queries', () => {
    expect(planLookup(detectTarget('http://example.com/a\\b')).urlscan.query).toBe('page.url:"http://example.com/a/b"');
  });
});

describe('source errors (B12)', () => {
  it('treats HackerTarget plain-text errors as errors', () => {
    expect(parseHackerTarget('dnslookup', 'error check your search parameter').error).toBeTruthy();
    expect(parseHackerTarget('aslookup', 'API count exceeded - Increase Quota with Membership').error).toMatch(/quota/);
    expect(parseHackerTarget('dnslookup', '', 429).error).toBeTruthy();
    expect(parseHackerTarget('dnslookup', '<html>blocked</html>').error).toMatch(/HTML/);
  });
  it('parses HackerTarget replies into tables', () => {
    expect(parseHackerTarget('dnslookup', 'A : 192.0.2.1\nAAAA : 2001:db8::1').rows).toEqual([['A', '192.0.2.1'], ['AAAA', '2001:db8::1']]);
    expect(parseHackerTarget('hostsearch', 'www.example.com,192.0.2.1').rows).toEqual([['www.example.com', '192.0.2.1']]);
    expect(parseHackerTarget('aslookup', '"192.0.2.1","64500","192.0.2.0/24","EXAMPLE, ZZ"').rows[0]).toEqual(['192.0.2.1', '64500', '192.0.2.0/24', 'EXAMPLE, ZZ']);
  });
  it('reports urlscan HTTP 429 and non-OK replies', async () => {
    stubFetch(async () => reply(429, { message: 'slow' }, { 'x-rate-limit-reset-after': '30' }));
    const r = await runSource('urlscan', { query: 'domain:example.com' });
    expect(r.status).toBe('error');
    expect(r.error).toMatch(/429.*30 s/);
    stubFetch(async () => reply(400, { message: 'bad query' }));
    expect((await runSource('urlscan', { query: '(' })).error).toMatch(/bad query/);
  });
  it('sends the urlscan key as a header and retries without it if the browser refuses', async () => {
    const f = stubFetch(async (_u, o) => { if (o?.headers) throw new TypeError('preflight'); return reply(200, { results: [] }); });
    const r = await runSource('urlscan', { query: 'domain:example.com' }, 'sekret-key');
    expect(f.mock.calls[0][1].headers['API-Key']).toBe('sekret-key');
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.status).toBe('empty');
  });
  it('never throws and never echoes a key', async () => {
    stubFetch(async () => { throw new Error('failed https://api.hackertarget.com/?apikey=sekret-key'); });
    const r = await runSource('hackertarget', { endpoint: 'dnslookup', q: 'example.com' }, 'sekret-key');
    expect(r.status).toBe('error');
    expect(r.error).not.toContain('sekret-key');
    expect(scrubSecrets('?key=abc123&x sekret-key', ['sekret-key'])).not.toMatch(/abc123|sekret/);
  });
});

describe('InternetDB and scan detail', () => {
  it('asks InternetDB once and maps its reply', async () => {
    const f = stubFetch(async () => reply(200, { ip: '203.0.113.10', ports: [443, 22], vulns: [], cpes: [], tags: [], hostnames: [] }));
    const r = await runSource('shodan', planLookup(detectTarget('203.0.113.10')).shodan);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe('https://internetdb.shodan.io/203.0.113.10');
    expect(r.data.ports).toEqual([22, 443]);
    stubFetch(async () => reply(404, { detail: 'No information available' }));
    expect((await runSource('shodan', { kind: 'internetdb', params: { ip: '203.0.113.10' } })).status).toBe('empty');
  });
  it('rejects odd scan ids without a request and builds links only for real ones', async () => {
    const f = stubFetch(async () => reply(200, {}));
    expect((await fetchScanDetail('../x')).status).toBe('error');
    expect(f).not.toHaveBeenCalled();
    expect(urlscanLinks('javascript:1').report).toBe('');
  });
});

describe('summary, snapshot diff and report', () => {
  const s = buildSample();
  it('summarises the sample', () => {
    expect(summarize(s.results, s.details)).toMatchObject({ ports: 5, vulns: 2, scans: 4, malicious: 1, asn: 'AS64500' });
  });
  it('diffs ports and CVEs', () => {
    expect(diffSnapshot(s.snapshot, s.results.shodan.data)).toEqual({ newPorts: [8080], gonePorts: [21], newVulns: ['CVE-2099-0002'], goneVulns: [] });
    expect(parseInternetDb({ ports: [1] }).banners).toHaveLength(1);
  });
  it('builds JSON and Markdown marked as sample, without keys', () => {
    const rep = buildReport({ ...s, sample: true, keys: ['Exampleville'] });
    expect(rep.sample).toBe(true);
    expect(JSON.stringify(rep)).not.toContain('Exampleville');
    const md = reportToMarkdown(rep);
    expect(md).toContain('SAMPLE DATA');
    expect(md).toContain('| 443/tcp |');
    expect(md).toContain('malicious');
    expect(md).toContain('## HackerTarget');
  });
  it('sample data stays inside documentation ranges', () => {
    const ips = JSON.stringify(s).match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g);
    expect(ips.every((ip) => /^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(ip))).toBe(true);
  });
});
