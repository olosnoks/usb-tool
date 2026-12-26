import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import CertInspectWorkbench, { loadCertificates, certLamp } from '../src/components/tools/CertInspectWorkbench.jsx';
import { SAMPLE_CHAIN_PEM, SAMPLE_HOSTNAME } from '../src/data/samples/cert-inspectSample.js';

const fixture = (f) => new Uint8Array(readFileSync(`tests/fixtures/cert-inspect/${f}`));
const render = (props) => renderToString(<CertInspectWorkbench {...props} />).replace(/<!-- -->/g, '');
const load = (input, meta = { source: 'test' }) => loadCertificates(input, meta);

describe('CertInspectWorkbench', () => {
  it('opens with an empty state that says what to load', () => {
    const html = render({});
    expect(html).toContain('data-empty-state');
    expect(html).toContain('No certificate loaded');
    expect(html).toContain('>No certificate<');
    expect(html).toContain('From file');
    expect(html).toContain('Paste PEM');
    expect(html).toContain('Load example');
    expect(html).not.toContain('Simulated data');
  });

  it('labels the example as sample data and draws leaf, intermediate, root', async () => {
    const html = render({ initialLoaded: await load(SAMPLE_CHAIN_PEM, { source: 'Example', sample: true }), initialHost: SAMPLE_HOSTNAME });
    expect(html).toContain('Simulated data');
    expect(html).toContain('>SAMPLE<');
    expect([...html.matchAll(/data-chain-node="(\w+)"/g)].map((m) => m[1])).toEqual(['leaf', 'intermediate', 'root']);
    expect(html).toContain('every signature verifies');
    expect(html).toContain('Match: www.example.com (SAN)');
    expect(html).toContain('data-testid="cert-expiry-lamp"');
    for (const label of ['SHA-256', 'SHA-1', 'SPKI pin (SHA-256, base64)']) expect(html).toContain(`data-fingerprint="${label}"`);
    expect(html).toContain('Export report');
  });

  it('lists a name mismatch in the findings', async () => {
    const html = render({ initialLoaded: await load(SAMPLE_CHAIN_PEM), initialHost: 'other.example.net', initialTab: 'findings' });
    expect(html).toContain('Name mismatch: other.example.net');
  });

  it('reads every certificate of a file and reports the missing intermediate', async () => {
    const loaded = await load(fixture('missing-intermediate.pem'));
    expect(loaded.items).toHaveLength(2);
    const html = render({ initialLoaded: loaded });
    expect(html).toContain('issuer not supplied');
    expect(html).toContain('issuer certificate not found');
    expect(html).not.toContain('Simulated data');
  });

  it('reads a certificate request and checks its signature', async () => {
    const loaded = await load(fixture('request.csr'));
    expect(loaded.chainInfo).toBeNull();
    const html = render({ initialLoaded: loaded, initialTab: 'findings' });
    expect(html).toContain('Certificate request for');
    expect(html).toContain('Request signature verifies');
  });

  it('warns about a pasted private key without echoing it', async () => {
    const loaded = await load(`${SAMPLE_CHAIN_PEM}\n-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n`);
    expect(loaded.notice).toMatch(/private key/i);
    expect(render({ initialLoaded: loaded })).not.toContain('AAAA\n-----END PRIVATE');
  });

  it('rejects a truncated file with the byte position', async () => {
    await expect(load(fixture('truncated.der'))).rejects.toThrow(/byte offset 0/);
  });

  it('lamp follows the state', async () => {
    const loaded = await load(fixture('leaf.der'));
    expect(certLamp({ busy: 'Fetching' }).state).toBe('busy');
    expect(certLamp({ error: 'x' }).state).toBe('error');
    expect(certLamp({}).label).toBe('No certificate');
    expect(certLamp({ loaded: { ...loaded, sample: true } }).label).toBe('SAMPLE');
    const dated = (notAfter) => ({ ...loaded, items: [{ parsed: { notBefore: new Date(0), notAfter } }] });
    expect(certLamp({ loaded: dated(new Date(1000)) })).toEqual({ state: 'error', label: 'Expired' });
    expect(certLamp({ loaded: dated(new Date(Date.now() + 5.5 * 86400000)) })).toEqual({ state: 'busy', label: 'Expires in 5 d' });
    expect(certLamp({ loaded: dated(new Date(Date.now() + 90 * 86400000)) }).state).toBe('ready');
  });
});
