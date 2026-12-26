import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import JwtInspectorWorkbench, { verifyLogLine } from '../src/components/tools/JwtInspectorWorkbench.jsx';
import { EXAMPLES, DEMO_SECRET } from '../src/data/samples/jwt-inspectorSample.js';
import { decodeJwt, verifyJwt } from '../src/utils/jwt.js';
import { findings, timeline, parseAt } from '../src/utils/jwtFindings.js';

const NOW = 1_800_000_000;
const build = (id) => EXAMPLES.find((x) => x.id === id).build(NOW);
const titles = (list) => list.map((f) => f.title);

describe('example tokens', () => {
  it('verify, fail or decode as their names say', async () => {
    for (const [id, ok] of [['valid', true], ['expired', true], ['tampered', false], ['nested', true]]) {
      const made = await build(id);
      const r = await verifyJwt(decodeJwt(made.token), made.key);
      expect([id, r.ok, r.checked]).toEqual([id, ok, true]);
    }
    expect(decodeJwt((await build('unsigned')).token).header.alg).toBe('nOnE');
    expect(decodeJwt((await build('nested')).token).nested.split('.')).toHaveLength(3);
    expect(() => decodeJwt('x.y.z.a.b')).toThrow(/JWE/);
    expect(DEMO_SECRET).toMatch(/demo.*fake/);
  });
});

describe('findings and timeline', () => {
  it('lists unsigned, secret-looking claims and no expiry, worst first', async () => {
    const list = findings(decodeJwt((await build('unsigned')).token), { nowSec: NOW });
    expect(list[0].severity).toBe('high');
    expect(titles(list)).toEqual(expect.arrayContaining(['Unsigned token (alg none)', 'No expiry (exp)', 'Secret-looking claim in a readable payload']));
  });

  it('flags long lifetime, confusion, a short secret and millisecond times', () => {
    const d = (payload, alg = 'HS256') => ({ header: { alg }, payload, signature: 'x' });
    expect(titles(findings(d({ iat: NOW, exp: NOW + 90 * 86400 }), { nowSec: NOW }))).toContain('Very long lifetime');
    expect(titles(findings(d({ exp: NOW * 1000 }), { nowSec: NOW }))).toContain('exp looks like milliseconds');
    expect(titles(findings(d({}), { key: '-----BEGIN PUBLIC KEY-----' }))).toContain('Algorithm confusion risk');
    expect(titles(findings(d({}), { key: 'abc' }))).toContain('Secret is shorter than the hash');
    expect(titles(findings(d({}), { key: DEMO_SECRET }))).not.toContain('Secret is shorter than the hash');
    expect(titles(findings(d({}, 'RS256')))).toContain('Pin the algorithm on the server');
  });

  it('places the claims and picks the lamp', () => {
    const p = { iat: NOW - 100, exp: NOW + 100 };
    expect(timeline(p, NOW).state).toBe('valid');
    expect(timeline(p, NOW + 200).state).toBe('expired');
    expect(timeline(p, NOW + 200, 300).state).toBe('valid');
    expect(timeline({ nbf: NOW + 5 }, NOW).state).toBe('early');
    expect(timeline({}, NOW)).toMatchObject({ state: 'open', marks: [] });
    expect(timeline(p, NOW).now).toBe(50);
  });

  it('reads "evaluate at" as seconds, milliseconds or ISO and reports junk', () => {
    expect(parseAt('', 5).sec).toBe(5);
    expect(parseAt('1800000000', 5).sec).toBe(NOW);
    expect(parseAt('1800000000000', 5).sec).toBe(NOW);
    expect(parseAt('2027-01-15T08:00:00Z', 5).sec).toBe(1800000000);
    expect(parseAt('yesterday', 5).error).toMatch(/Not a date/);
  });
});

describe('JwtInspectorWorkbench', () => {
  const html = (props) => renderToString(<JwtInspectorWorkbench {...props} />);

  it('opens with an empty state, no sample notice and no key-fetch control', () => {
    const out = html();
    expect(out).toContain('data-empty-state');
    expect(out).toContain('Paste or load a token');
    expect(out).toContain('TOKEN-DBG');
    expect(out).toContain('No token');
    expect(out).not.toContain('Simulated data');
  });

  it('labels an example as sample and starts not checked', async () => {
    const made = await build('valid');
    const out = html({ initialToken: made.token, initialKey: made.key, initialSample: true });
    expect(out).toContain('Simulated data');
    expect(out).toContain('SAMPLE');
    expect(out).toContain('data-state="unchecked"');
    expect(out).toContain('jwt-findings');
  });

  it('offers key fetching only as a labelled, warned action', async () => {
    const enc = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    const out = html({ initialToken: `${enc({ alg: 'RS256', jku: 'https://keys.example.com/jwks' })}.${enc({ iss: 'https://login.example.com' })}.AAAA` });
    expect(out).toContain('data-jwks-fetch');
    expect(out).toContain('Fetch JWKS from jku (untrusted)');
    expect(out).toContain('Fetch JWKS from iss');
    expect(out).toContain('whoever made the token chose them');
    // HMAC tokens and tokens that name no https address get no fetch buttons.
    expect(html({ initialToken: `${enc({ alg: 'HS256', jku: 'https://keys.example.com/jwks' })}.${enc({ iss: 'https://login.example.com' })}.AAAA` })).not.toContain('data-jwks-fetch');
    expect(html({ initialToken: `${enc({ alg: 'RS256' })}.${enc({ iss: 'login.example.com' })}.AAAA` })).not.toContain('data-jwks-fetch');
  });

  it('shows a message for junk and the segment table for a JWE', async () => {
    expect(html({ initialToken: 'abc' })).toContain('got 1');
    const out = html({ initialToken: (await build('jwe')).token });
    expect(out).toContain('jwt-jwe');
    expect(out).toContain('Encrypted (JWE)');
  });

  it('logs only a known algorithm name and the outcome', () => {
    expect(verifyLogLine({ ok: true, alg: 'HS256' })).toBe('JWT verify (HS256): signature valid');
    expect(verifyLogLine({ ok: false, alg: 'eyJ-smuggled-text' })).toBe('JWT verify (unsupported alg): not verified');
  });
});
