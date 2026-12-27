import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import http from 'node:http';
import { createRequire } from 'node:module';
import {
  buildReport, parseRawResponse, parsePreviousReport, diffReports, reportJson, reportMarkdown, annotateChain, COOKIES_HIDDEN_NOTE,
} from '../src/utils/webAnalyzerReport.js';
import { upstreamHeaders } from '../src/utils/netClient.js';
import { scanHeaders } from '../src/utils/webScan.js';
import { WEB_SAMPLE } from '../src/data/samples/web-analyzerSample.js';
import WebAnalyzerWorkbench from '../src/components/tools/WebAnalyzerWorkbench.jsx';

const sample = () => buildReport({ ...WEB_SAMPLE, mode: 'sample', headers: new Headers(WEB_SAMPLE.headers) });
const statusOf = (r, h) => r.grade.headers.find((x) => x.header === h).status;
const base = { target: 'https://a.test/', status: 200, html: '<p>x</p>', headers: new Headers({ 'content-type': 'text/html' }) };

describe('buildReport honesty', () => {
  it('marks unreadable cross-origin headers hidden and gives no grade', () => {
    const r = buildReport({ ...base, mode: 'direct', appOrigin: 'http://localhost:3000' });
    expect(r.grade.grade).toBe('?');
    expect(statusOf(r, 'strict-transport-security')).toBe('hidden');
    expect(r.passive.alerts.some((a) => /^Missing/.test(a.desc))).toBe(false);
    expect(r.cookieNote).toBe(COOKIES_HIDDEN_NOTE);
    expect(r.server).toBeNull();
  });
  it('same-origin and pasted responses are graded', () => {
    expect(buildReport({ ...base, mode: 'direct', appOrigin: 'https://a.test' }).grade.grade).toBe('F');
    expect(buildReport({ ...base, mode: 'pasted' }).grade.grade).toBe('F');
  });
  it('headers-only input is not marked down for checks that need a body', () => {
    const headers = new Headers({ 'x-content-type-options': 'nosniff' });
    const r = buildReport({ ...base, html: '', headers, mode: 'pasted' });
    expect(r.grade.score).toBe(Math.round((10 / 90) * 100));
    expect(statusOf(r, 'mixed-content')).toBe('hidden');
  });
  it('an unknown proxy cannot vouch for a missing CSP or for CORS', () => {
    const headers = new Headers({ 'access-control-allow-origin': '*' });
    const r = buildReport({ ...base, headers, mode: 'proxy', bundled: false, setCookies: null });
    expect(statusOf(r, 'content-security-policy')).toBe('hidden');
    expect(r.grade.grade).toBe('?');
    expect(r.passive.alerts.some((a) => a.cwe === '942')).toBe(false);
  });
});

describe('sample report', () => {
  it('has findings in every section', () => {
    const r = sample();
    expect(r.grade.grade).toMatch(/^[C-F]$/);
    expect(r.cookies).toHaveLength(3);
    expect(r.tech.map((t) => t.name)).toEqual(expect.arrayContaining(['Nginx', 'PHP', 'WordPress', 'Bootstrap', 'jQuery']));
    expect(r.chain[1].note).toContain('upgraded to HTTPS');
    expect(r.thirdParty.map((t) => t.host)).toEqual(expect.arrayContaining(['cdn.example.net', 'tags.example.org']));
    expect(r.rows.some((x) => x.notes.includes('no integrity hash'))).toBe(true);
    expect(r.rows.some((x) => x.notes.includes('mixed content'))).toBe(true);
  });
  it('exports are labelled as sample data and carry reasons and the chain', () => {
    const md = reportMarkdown(sample());
    expect(md).toContain('SAMPLE DATA');
    expect(md).toContain('Redirect chain');
    expect(md).toContain('Fix: ');
    expect(md).not.toContain('example0000');
    expect(reportJson(sample()).sample).toBe(true);
  });
});

describe('parseRawResponse', () => {
  it('reads a curl -sIL redirect chain and every cookie', () => {
    const p = parseRawResponse('HTTP/1.1 301 Moved\r\nLocation: https://a.test/in\r\nSet-Cookie: a=1\r\n\r\nHTTP/2 200\r\nserver: x\r\nset-cookie: b=2; Secure\r\n', 'http://a.test/');
    expect(p.status).toBe(200);
    expect(p.redirects.map((h) => h.url)).toEqual(['http://a.test/', 'https://a.test/in']);
    expect(p.setCookies).toEqual(['a=1', 'b=2; Secure']);
    expect(p.headers.get('server')).toBe('x');
    expect(p.finalUrl).toBe('https://a.test/in');
  });
  it('accepts curl -v output, bare headers and a body', () => {
    expect(parseRawResponse('* Trying\n> GET / HTTP/2\n< HTTP/2 404\n< Server: y\n<\n').status).toBe(404);
    expect(parseRawResponse('X-Frame-Options: DENY').headers.get('x-frame-options')).toBe('DENY');
    expect(parseRawResponse('HTTP/1.1 200 OK\nserver: z\n\n<title>t</title>').html).toBe('<title>t</title>');
  });
  it('reports the line of a bad entry, and empty input', () => {
    expect(() => parseRawResponse('HTTP/1.1 200 OK\nserver: a\nnot a header')).toThrow(/Line 3/);
    expect(() => parseRawResponse('   ')).toThrow(/No header lines/);
  });
});

describe('compare and redirects', () => {
  it('diffs headers, cookies and hosts against an earlier export', () => {
    const before = parsePreviousReport(JSON.stringify(reportJson(sample())));
    const headers = new Headers(WEB_SAMPLE.headers);
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
    const after = buildReport({ ...WEB_SAMPLE, mode: 'sample', headers, setCookies: WEB_SAMPLE.setCookies.slice(1) });
    const d = diffReports(before, after);
    expect(d.headers.map((h) => h.header)).toEqual(['strict-transport-security']);
    expect(d.cookies.removed).toEqual(['PHPSESSID']);
  });
  it('rejects other files with a message', () => {
    expect(() => parsePreviousReport('{')).toThrow(/Not valid JSON/);
    expect(() => parsePreviousReport('{}')).toThrow(/not a Web Analyzer/);
  });
  it('flags a downgrade', () => {
    expect(annotateChain([{ status: 302, url: 'https://a.test/' }, { status: 200, url: 'http://a.test/' }])[1].tone).toBe('bad');
  });
  it('passive scan names only the cookies that lack a flag', () => {
    const r = scanHeaders('https://a.test/', new Headers(), { setCookies: ['ok=1; Secure; HttpOnly; SameSite=Lax', 'bad=1'] });
    expect(r.alerts.find((a) => /Secure flag/.test(a.desc)).desc).toContain('(bad)');
  });
});

describe('bundled proxy keeps CSP and CORS readable', () => {
  it('restores the target values and drops bookkeeping headers', async () => {
    const target = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Security-Policy': "default-src 'none'", 'Access-Control-Expose-Headers': 'x-a', 'x-proxy-set-cookie': '["spoof=1"]' });
      res.end('ok');
    });
    await new Promise((r) => target.listen(0, '127.0.0.1', r));
    const { server } = createRequire(import.meta.url)('../backend/cors-proxy/server.cjs');
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      let resp;
      for (let attempt = 0; attempt < 4; attempt++) {
        resp = await fetch(`http://127.0.0.1:${server.address().port}/fetch?url=${encodeURIComponent(`http://127.0.0.1:${target.address().port}/`)}`);
        await resp.text();
        if (resp.status !== 502) break;
      }
      const { headers, bundled } = upstreamHeaders(resp);
      expect(bundled).toBe(true);
      expect(headers.get('content-security-policy')).toBe("default-src 'none'");
      expect(headers.get('access-control-allow-origin')).toBeNull();
      expect(headers.get('x-proxy-set-cookie')).toBeNull();
      expect(resp.headers.get('x-proxy-set-cookie')).toBeNull();
      expect(resp.headers.get('access-control-expose-headers')).toBe('*');
    } finally { server.close(); target.close(); }
  });
});

describe('WebAnalyzerWorkbench screen', () => {
  const render = (props) => renderToString(<WebAnalyzerWorkbench {...props} />).replace(/<!-- -->/g, '');
  it('opens empty with one way to look around', () => {
    const html = render();
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No report');
    expect(html).toContain('SITE-AUDIT');
    expect(html).toContain('Load example');
    expect(html).not.toContain('Simulated data');
  });
  it('labels the example as sample data and disables probing', () => {
    const html = render({ initialSample: true, initialTab: 'paths' });
    expect(html).toContain('Simulated data');
    expect(html).toContain('SAMPLE');
    expect(html).toContain('shop.example.com');
    expect(html).toContain('Disabled while the example is loaded');
  });
});
