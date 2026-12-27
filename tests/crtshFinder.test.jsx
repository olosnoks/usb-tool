import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import CrtShFinderWorkbench from '../src/components/tools/CrtShFinderWorkbench.jsx';
import { buildReport, matchesStatus, normalizeDomain, parseCrtShJson, filterReport, issuerLabel, extractCerts, crtShUrl, toCsv } from '../src/utils/crtsh.js';
import { crtFetch } from '../src/utils/crtshFetch.js';
import { SAMPLE_ROWS, SAMPLE_NOW, SAMPLE_DOMAIN } from '../src/data/samples/crtshFinderSample.js';

afterEach(() => vi.unstubAllGlobals());
const render = (props) => renderToString(<CrtShFinderWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('CT report helpers', () => {
  const report = buildReport(SAMPLE_ROWS, SAMPLE_DOMAIN, { now: SAMPLE_NOW });

  it('merges precertificate pairs when deduping', () => {
    expect(report.certs).toHaveLength(SAMPLE_ROWS.length / 2);
    expect(report.certs[0].entries).toBe(2);
    expect(buildReport(SAMPLE_ROWS, SAMPLE_DOMAIN, { dedupe: false }).certs).toHaveLength(SAMPLE_ROWS.length);
  });
  it('gives each name first/last seen, wildcard flag and latest issuer', () => {
    const api = report.names.find((n) => n.host === 'api.example.com');
    expect(api).toMatchObject({ certCount: 5, wildcard: false, issuer: 'Example Open CA' });
    expect(api.firstSeen.slice(0, 10)).toBe('2025-03-02');
    expect(api.lastSeen.slice(0, 10)).toBe('2026-02-21');
    expect(report.names.find((n) => n.host === 'dev.example.com').wildcard).toBe(true);
  });
  it('builds a gapless month timeline and date range', () => {
    expect(report.timeline[0].month).toBe('2025-02');
    expect(report.timeline.at(-1).month).toBe('2026-03');
    expect(report.timeline).toHaveLength(14);
    expect(report.timeline.reduce((n, m) => n + m.issuers.length, 0)).toBe(report.certs.length);
    expect(report.range.from.slice(0, 10)).toBe('2025-02-11');
  });
  it('filters by status and expected issuers', () => {
    const login = report.names.find((n) => n.host === 'login.example.com');
    expect(matchesStatus(login, 'new30', SAMPLE_NOW, new Set())).toBe(true);
    expect(matchesStatus(login, 'unexpected', SAMPLE_NOW, new Set())).toBe(false);
    expect(matchesStatus(login, 'unexpected', SAMPLE_NOW, new Set(['Example Open CA']))).toBe(true);
    const vpn = report.names.find((n) => n.host === 'vpn.example.com');
    expect(matchesStatus(vpn, 'expired', SAMPLE_NOW, new Set())).toBe(true);
    expect(matchesStatus(vpn, 'active', SAMPLE_NOW, new Set())).toBe(false);
  });
  it('reads quoted issuer values and skips e-mail identities', () => {
    expect(issuerLabel('C=US, O="Cloudflare, Inc.", CN=X')).toBe('Cloudflare, Inc.');
    const rows = [{ name_value: 'admin@mail.example.com\nwww.example.com' }];
    expect(extractCerts(rows, 'example.com').map((c) => c.host)).toEqual(['www.example.com']);
    expect(buildReport(rows, 'example.com').names.map((n) => n.host)).toEqual(['www.example.com']);
  });
  it('normalizes what was typed', () => {
    expect(normalizeDomain(' https://user@*.Example.com:443/a?b ')).toEqual({ domain: 'example.com' });
    expect(normalizeDomain('bücher.example').domain).toBe('xn--bcher-kva.example');
    for (const bad of ['', 'localhost', 'a b.com', '%.com', 'under_score.com']) expect(normalizeDomain(bad).error).toBeTruthy();
  });
  it('passes the query options to the proxy URL too', () => {
    expect(crtShUrl('example.com', { excludeExpired: true, dedupe: true })).toBe('https://crt.sh/?q=%25.example.com&output=json&exclude=expired&deduplicate=Y');
  });
  it('rejects files that are not crt.sh output, with the parser message', () => {
    expect(() => parseCrtShJson('[{"a":')).toThrow(/Not valid JSON/);
    expect(() => parseCrtShJson('{}')).toThrow(/array/);
    expect(() => parseCrtShJson('[1,2]')).toThrow(/name_value/);
    expect(parseCrtShJson('[]')).toEqual([]);
  });
  it('writes CSV with joined arrays and neutralised formulas', () => {
    expect(toCsv([{ a: ['x', 'y'], b: '=1' }], ['a', 'b'])).toBe("a,b\nx y,'=1\n");
  });
});

describe('CT Search filtering', () => {
  const report = buildReport(SAMPLE_ROWS, SAMPLE_DOMAIN, { now: SAMPLE_NOW });
  const hosts = (opts) => filterReport(report, opts).names.map((n) => n.host);

  it('narrows by text, issuer, month and unexpected CA', () => {
    expect(hosts({ text: 'VPN' })).toEqual(['vpn.example.com']);
    expect(hosts({ issuer: 'Demo Cloud CA' })).toContain('cdn.example.com');
    expect(filterReport(report, { month: '2025-12' }).certs).toHaveLength(2);
    expect(hosts({ month: '2025-12' })).toEqual(['status.example.com', 'vpn.example.com']);
    const expected = new Set(['Example Open CA', 'Sample Trust Services, Inc.', 'Demo Cloud CA']);
    expect(hosts({ status: 'unexpected', expected })).toEqual(['login.example.com']);
  });
});

describe('crtFetch', () => {
  it('asks the site relay once', async () => {
    const f = vi.fn(async () => new Response('[]'));
    vi.stubGlobal('fetch', f);
    const out = await crtFetch('example.org', { dedupe: true });
    expect(out.route).toBe('site relay');
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/crtsh?q=%25.example.org&output=json&deduplicate=Y']);
  });
  it('falls back to crt.sh directly, with the same options, when the relay is absent', async () => {
    const f = vi.fn(async (url) => (url.startsWith('/api/') ? new Response('Not found', { status: 404 }) : new Response('[]')));
    vi.stubGlobal('fetch', f);
    const out = await crtFetch('example.org', { excludeExpired: true });
    expect(out.route).toBe('direct');
    expect(f.mock.calls[1][0]).toBe('https://crt.sh/?q=%25.example.org&output=json&exclude=expired');
  });
  it('retries a busy crt.sh twice, then returns the failure', async () => {
    const f = vi.fn(async () => new Response('busy', { status: 502 }));
    vi.stubGlobal('fetch', f);
    const retries = vi.fn();
    const out = await crtFetch('example.org', {}, retries, async () => {});
    expect(out.resp.status).toBe(502);
    expect(f).toHaveBeenCalledTimes(3);
    expect(retries).toHaveBeenCalledTimes(2);
  });
});

describe('CT Search tool', () => {
  it('starts empty with its skin, one primary action and no table', () => {
    const html = render();
    expect(html).toContain('CT-SEARCH');
    expect(html).toContain('data-surface="paper"');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No query');
    expect(html).not.toContain('<table');
    expect(html.match(/bg-teal-400 hover:bg-teal-300/g)).toHaveLength(1);
    expect(html).not.toContain('Simulated data');
  });
  it('labels the example, with a summary, timeline and names table and no crt.sh link', () => {
    const html = render({ initialSample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    for (const id of ['ct-summary', 'ct-timeline', 'ct-names']) expect(html).toContain(`data-testid="${id}"`);
    expect(html).toContain('login.example.com');
    expect(html).not.toContain('href="https://crt.sh');
  });
});
