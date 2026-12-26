import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import HttpWorkbench from '../src/components/tools/HttpWorkbench.jsx';
import {
  parseQuery, buildUrl, editParam, applyAuth, authHeader, redactRequestHeaders, droppedHeaders,
  addToCollection, loadCollection, storeCollection, pairRows, diffTooLarge,
} from '../src/utils/httpRequest.js';
import { parseCurl } from '../src/utils/httpImport.js';
import { historyToHar } from '../src/utils/httpHar.js';
import { lineDiff } from '../src/utils/diff.js';
import { listOperations, parseSpec } from '../src/utils/openapi.js';
import { SAMPLE_SPEC, SAMPLE_HISTORY, SAMPLE_REQUEST } from '../src/data/samples/httpWorkbenchSample.js';

const render = (props) => renderToString(<HttpWorkbench {...props} />).replace(/<!-- -->/g, '');

describe('HTTP Workbench shell', () => {
  it('opens idle with an empty state and no example data', () => {
    const html = render();
    expect(html).toContain('REQ-LAB');
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No response yet');
    expect(html).toContain('Load example');
    expect(html).not.toContain('Simulated data');
    expect(html).not.toContain('api.example.com');
  });
  it('example mode is labelled, reads SAMPLE and cannot send', () => {
    const html = render({ initialExample: true });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect(html).toContain('api.example.com');
    expect(html).toMatch(/disabled="" title="This is example data[^"]*"[^>]*>(?:(?!<\/button>).)*Send/);
  });
  it('opens on the API client when asked to', () => {
    expect(render({ initialSection: 'api' })).toContain('Load spec');
  });
});

describe('query parameters', () => {
  it('parses and rebuilds a URL without re-encoding it', () => {
    const url = 'https://a.test/p?x=1&flag&y=%20z#top';
    expect(buildUrl(parseQuery(url))).toBe(url);
    expect(parseQuery(url).params.map((p) => p.key)).toEqual(['x', 'flag', 'y']);
  });
  it('edits, adds and removes one row', () => {
    expect(editParam('https://a.test/p?x=1', 0, { value: 'a&b #' })).toBe('https://a.test/p?x=a%26b%20%23');
    expect(editParam('https://a.test/p', 0, { key: 'q' })).toBe('https://a.test/p?q');
    expect(editParam('https://a.test/p?q', 0, { value: '{{v}}' })).toBe('https://a.test/p?q={{v}}');
    expect(editParam('https://a.test/p?x=1&y=2', 0, null)).toBe('https://a.test/p?y=2');
  });
});

describe('auth, dropped headers and the collection', () => {
  it('the Auth tab replaces a typed header of the same name', () => {
    expect(applyAuth('authorization: old\nAccept: */*', { type: 'bearer', token: 't' })).toBe('Accept: */*\nAuthorization: Bearer t');
    expect(applyAuth('Accept: */*', { type: 'bearer', token: '' })).toBe('Accept: */*');
  });
  it('Basic auth accepts non-Latin-1 passwords', () => {
    const [, value] = authHeader({ type: 'basic', user: 'u', pass: 'pä€' });
    expect(new TextDecoder().decode(Uint8Array.from(atob(value.slice(6)), (c) => c.charCodeAt(0)))).toBe('u:pä€');
  });
  it('redacts a custom API-key header name', () => {
    expect(redactRequestHeaders('apikey: s3cret', { type: 'apikey', headerName: 'ApiKey' })).toBe('apikey: [redacted]');
  });
  it('lists headers fetch will not send', () => {
    expect(droppedHeaders('Host: x\nCookie: a=1\nSec-Fetch-Mode: cors\nAccept: */*')).toEqual(['Host', 'Cookie', 'Sec-Fetch-Mode']);
  });
  it('saves named requests without secrets', () => {
    const store = (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; })();
    const req = { method: 'GET', url: 'https://a.test/', headers: 'Cookie: sid=s3cret', body: '', auth: { type: 'basic', user: 'me', pass: 's3cret' } };
    let list = addToCollection([], 'one', req);
    list = addToCollection(list, 'one', req);
    expect(list).toHaveLength(1);
    storeCollection(list, store);
    expect(JSON.stringify(loadCollection(store))).not.toContain('s3cret');
  });
});

describe('side-by-side diff', () => {
  it('pairs a changed line and numbers both sides', () => {
    const rows = pairRows(lineDiff('a\nb\nc', 'a\nB\nc\nd'));
    expect(rows.map((r) => [r.type, r.aNo, r.bNo])).toEqual([['eq', 1, 1], ['chg', 2, 2], ['eq', 3, 3], ['add', null, 4]]);
  });
  it('refuses inputs that would exhaust memory', () => {
    const big = 'x\n'.repeat(5000);
    expect(diffTooLarge(big, big)).toBe(true);
    expect(diffTooLarge('a', 'b')).toBe(false);
  });
});

describe('curl import of real-world commands', () => {
  it('handles $\'…\' quoting, continuations and option values', () => {
    const r = parseCurl("curl 'https://a.test/x' \\\n  -o out.json --max-time 5 \\\n  -XPUT --data-raw $'line1\\nit\\'s'");
    expect(r).toEqual({ method: 'PUT', url: 'https://a.test/x', headers: '', body: "line1\nit's" });
  });
  it('keeps backslashes inside double quotes, and reads -I, -G and --json', () => {
    expect(parseCurl('curl https://a.test -d "a\\nb"').body).toBe('a\\nb');
    expect(parseCurl('curl -I https://a.test').method).toBe('HEAD');
    expect(parseCurl('curl -G https://a.test/s --data-urlencode "q=a b"')).toMatchObject({ method: 'GET', url: 'https://a.test/s?q=a%20b', body: '' });
    expect(parseCurl("curl https://a.test --json '{}'").headers).toBe('Content-Type: application/json\nAccept: application/json');
  });
  it('says why a multipart command cannot be imported', () => {
    expect(() => parseCurl('curl -F file=@a https://a.test')).toThrow(/Multipart/);
  });
});

describe('HAR export of history entries', () => {
  it('keeps status and size of imported entries and writes binary bodies as base64', () => {
    const har = historyToHar([
      { req: { method: 'GET', url: 'https://a.test/' }, status: 204, statusText: 'No Content', size: 7 },
      { req: { method: 'GET', url: 'https://a.test/i' }, res: { status: 200, isBinary: true, bytes: new Uint8Array([1, 2, 255]), size: 3, contentType: 'image/png' } },
    ]);
    expect(har.log.entries[0].response).toMatchObject({ status: 204, statusText: 'No Content', bodySize: 7 });
    expect(har.log.entries[1].response.content).toMatchObject({ encoding: 'base64', text: 'AQL/' });
  });
});

describe('example data', () => {
  it('uses only documentation hosts and parses as a spec', () => {
    const all = JSON.stringify([SAMPLE_REQUEST, SAMPLE_HISTORY]) + SAMPLE_SPEC;
    for (const host of all.match(/https?:\/\/[^/"\\]+/g)) expect(host).toBe('https://api.example.com');
    for (const ip of all.match(/\b\d+\.\d+\.\d+\.\d+\b/g) || []) expect(ip).toMatch(/^192\.0\.2\./);
    expect(listOperations(parseSpec(SAMPLE_SPEC))).toHaveLength(5);
  });
});
