import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import DnsToolkitWorkbench from '../src/components/tools/DnsToolkitWorkbench';
import { runLookup, reverseLookup, confirmForward, cleanName, digLines, digText, LOOKUP_TYPES } from '../src/utils/dnsToolkitLookup.js';
import { mailPosture, zonePosture, dkimKeyInfo, parseSoa, describeCaa, describeSpfTerm } from '../src/utils/dnsToolkitPosture.js';
import { buildMarkdown, buildJson } from '../src/utils/dnsToolkitReport.js';
import { decodeRdata, unquote } from '../src/utils/dnsDoh.js';
import { sampleFetch, samplePolicyFetch, SAMPLE_NAME, SAMPLE_IP } from '../src/data/samples/dns-toolkitSample.js';

const run = (extra = {}) => runLookup({ name: SAMPLE_NAME, fetchImpl: sampleFetch, fetchPolicy: samplePolicyFetch, ...extra });
const states = (rows) => Object.fromEntries(rows.map((r) => [r.key, r.state]));
const render = (props) => renderToString(<DnsToolkitWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('runLookup on the example zone', () => {
  it('collects records and verdicts', async () => {
    const info = await run();
    expect(info.a.map((r) => r.data)).toEqual(['192.0.2.10', '192.0.2.11']);
    expect(info.mail.spf.lookups).toBe(6);
    expect(states(mailPosture(info))).toEqual({ mx: 'pass', spf: 'pass', dkim: 'warn', dmarc: 'warn', mtasts: 'warn', tlsrpt: 'pass', bimi: 'info', dnsbl: 'fail' });
    expect(states(zonePosture(info))).toEqual({ dnssec: 'pass', caa: 'pass', ns: 'pass' });
    expect(info.mail.dnsblInconclusive).toHaveLength(1);
    expect(info.resolverChecks.A.agree).toBe(false);
    expect(info.resolverChecks.NS.agree).toBe(true);
  });

  it('never asks the same record twice of the chosen resolver for the comparison', async () => {
    const f = vi.fn(sampleFetch);
    await run({ fetchImpl: f });
    const urls = f.mock.calls.map((c) => c[0]);
    for (const t of ['A', 'NS']) expect(urls.filter((u) => u === `https://dns.google/resolve?name=example.com&type=${t}`)).toHaveLength(1);
  });

  it('sends only what the chips ask for', async () => {
    const f = vi.fn(sampleFetch);
    const info = await run({ fetchImpl: f, types: ['A'], checks: { mail: false, dnssec: false, compare: false } });
    expect(f).toHaveBeenCalledTimes(1);
    expect(info.mail).toBeNull();
    expect(mailPosture(info)).toEqual([]);
  });

  it('stops after the first round for a name that does not exist', async () => {
    const f = vi.fn(sampleFetch);
    const info = await run({ name: 'nope.example.com', fetchImpl: f });
    expect(info.nxdomain).toBe(true);
    expect(f).toHaveBeenCalledTimes(LOOKUP_TYPES.length);
  });

  it('keeps going when one type fails, and throws when all do', async () => {
    const f = (u) => (u.endsWith('type=CAA') ? Promise.resolve({ ok: false, status: 500 }) : sampleFetch(u));
    const info = await run({ fetchImpl: f });
    expect(info.recErrors.CAA).toMatch(/HTTP 500/);
    expect(info.a).toHaveLength(2);
    expect(states(zonePosture(info)).caa).toBe('unknown');
    await expect(run({ fetchImpl: async () => ({ ok: false, status: 503 }) })).rejects.toThrow(/Every record lookup failed/);
  });
});

describe('reverse lookup', () => {
  it('queries the arpa name and confirms forward', async () => {
    const r = await reverseLookup(SAMPLE_IP, { fetchImpl: sampleFetch });
    expect(r.arpa).toBe('10.2.0.192.in-addr.arpa');
    expect(r.answers[0].data).toBe('www.example.com.');
    expect((await confirmForward(r.answers[0].data, SAMPLE_IP, { fetchImpl: sampleFetch })).confirmed).toBe(true);
  });
  it('rejects a bad address without a query', async () => {
    const f = vi.fn();
    await expect(reverseLookup('999.1.1.1', { fetchImpl: f })).rejects.toThrow(/valid/);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('formatting and parsing', () => {
  it('cleans pasted names', () => {
    expect(cleanName(' https://Example.COM./path?q=1 ')).toBe('example.com');
    expect(cleanName('*.example.com')).toBe('example.com');
    expect(cleanName('bücher.example')).toBe('xn--bcher-kva.example');
  });
  it('writes dig answer lines and a transcript', async () => {
    expect(digLines([{ name: 'a.test.', ttl: 60, cls: 'IN', type: 'TXT', data: 'x "y"' }])).toBe('a.test.\t60\tIN\tTXT\t"x \\"y\\""');
    const text = digText(await run());
    expect(text).toContain('; <<>> example.com MX');
    expect(text).toContain('status: NOERROR, flags: ad');
    expect(text).toContain(';; SERVER: https://dns.google/resolve');
  });
  it('decodes generic-form CAA and quoted split TXT', () => {
    expect(decodeRdata(257, '\\# 19 00 05 69 73 73 75 65 63 61 2e 65 78 61 6d 70 6c 65')).toBe('0 issue "ca.example"');
    expect(unquote('"abc""def"')).toBe('abcdef');
    expect(unquote('bare " quote " text')).toBe('bare " quote " text');
  });
  it('reads DKIM key size, revocation and junk', async () => {
    const info = await run();
    expect(dkimKeyInfo(info.mail.dkim[0].raw)).toMatchObject({ type: 'rsa', bits: 1024, valid: true });
    expect(dkimKeyInfo('v=DKIM1; p=')).toMatchObject({ revoked: true });
    expect(dkimKeyInfo('v=DKIM1; p=!!!')).toMatchObject({ valid: false });
    expect(dkimKeyInfo('v=DKIM1; p=AAAA')).toMatchObject({ valid: false });
  });
  it('explains SOA, CAA and SPF terms', () => {
    expect(parseSoa('ns1.a.test. host\\.master.a.test. 1 2 3 4 5').contact).toBe('host.master@a.test');
    expect(describeCaa('0 issue ";"')).toBe('no CA may issue certificates');
    expect(describeSpfTerm('-all')).toMatch(/hard fail/);
    expect(describeSpfTerm('include:x.test')).toContain('x.test');
  });
});

describe('exports', () => {
  it('carry the new sections and mark example data', async () => {
    const info = await run();
    const md = buildMarkdown(info, { name: info.name, sample: true });
    for (const s of ['EXAMPLE DATA', '## Verdicts', 'MTA-STS', 'TLS-RPT', 'BIMI', 'DNSSEC', 'across resolvers', 'inconclusive', '## Subdomains']) expect(md).toContain(s);
    const j = buildJson(info, { name: info.name, sample: true });
    expect(j.exampleData).toBe(true);
    expect(j.verdicts.length).toBeGreaterThan(8);
    expect(j.email.tlsRpt.rua).toContain('tls-reports');
    expect(j.resolverAgreement.A.agree).toBe(false);
  });
});

describe('DnsToolkitWorkbench', () => {
  it('opens empty with one Resolve action and Load example', () => {
    const html = render();
    expect(html).toContain('data-product-shell');
    expect(html).toContain('DNS-DIG');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('Load example');
    expect(html).toContain('dns.quad9.net');
    expect(html).not.toContain('Simulated data');
  });
  it('shows the example labelled SAMPLE with the banner', async () => {
    const html = render({ initialInfo: await run(), initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('192.0.2.10');
    expect(html).toContain('Mail posture');
    expect(html).toContain('data-lamp="fail"');
  });
  it('opens the mail posture from the old email deep link', async () => {
    expect(render({ initialTab: 'email', initialInfo: await run() })).toContain('id="dns-mail-dmarc"');
  });
});
