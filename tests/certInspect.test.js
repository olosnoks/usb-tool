import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseCertificate, parseCsr, isCsrDer, loadCertificateBundle, buildChain, toDER, decodeBareText, verifyCertSignature, spkiPin,
} from '../src/utils/x509.js';
import { buildCertTree, certFindings, textReport, validityInfo, publicKeyLabel, shortName } from '../src/utils/certInspectModel.js';
import { SAMPLE_CHAIN_PEM, SAMPLE_WEAK_PEM, SAMPLE_HOSTNAME } from '../src/data/samples/cert-inspectSample.js';
import { makeChain, makeCsr, makeKey, makeWeakCert } from './fixtures/cert-inspect/certFactory.js';

const NOW = new Date('2026-12-26T12:00:00Z');
const fixture = (f) => new Uint8Array(readFileSync(new URL(`./fixtures/cert-inspect/${f}`, import.meta.url)));
const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children || [])]);

let chain; let weak; let csr;
beforeAll(async () => {
  chain = await makeChain({ now: NOW });
  weak = await makeWeakCert({ now: NOW });
  csr = await makeCsr({ subject: { CN: 'shop.example.com' }, key: await makeKey('p256'), san: ['DNS:shop.example.com'] });
});

describe('sample certificates', () => {
  it('the example chain is three made-up certificates that verify', async () => {
    const ders = loadCertificateBundle(SAMPLE_CHAIN_PEM);
    expect(ders).toHaveLength(3);
    const r = await buildChain(ders, { now: NOW });
    expect(r.valid).toBe(true);
    for (const d of ders) expect(parseCertificate(d).subject).toMatch(/Example/);
    expect(parseCertificate(ders[0]).subjectAltNames).toContain(`DNS:${SAMPLE_HOSTNAME}`);
  });

  it('the weak example trips every weakness finding', () => {
    const p = parseCertificate(loadCertificateBundle(SAMPLE_WEAK_PEM)[0]);
    const titles = certFindings(p, { hostname: SAMPLE_HOSTNAME, now: NOW, isLeaf: true }).map((f) => f.title).join('\n');
    expect(titles).toMatch(/Expired/);
    expect(titles).toMatch(/SHA-1/);
    expect(titles).toMatch(/1024 bits/);
    expect(titles).toMatch(/Name mismatch/);
    expect(titles).toMatch(/No subjectAltName/);
    expect(titles).not.toMatch(/No weaknesses/);
  });
});

describe('validity and findings', () => {
  const window = (from, to) => ({ notBefore: new Date(from), notAfter: new Date(to) });
  it('reports expired, not yet valid, expiring soon and in date', () => {
    expect(validityInfo(window('2025-01-01', '2026-01-01'), NOW).state).toBe('expired');
    expect(validityInfo(window('2027-01-01', '2028-01-01'), NOW).state).toBe('notyet');
    expect(validityInfo(window('2026-10-01', '2027-01-05'), NOW)).toMatchObject({ state: 'soon', daysLeft: 9 });
    expect(validityInfo(window('2026-12-01', '2027-12-01'), NOW).state).toBe('ok');
  });

  it('a sound leaf has no problems or warnings and the right name matches', () => {
    const f = certFindings(parseCertificate(chain.leaf), { hostname: 'a.api.example.com', now: NOW, isLeaf: true });
    expect(f.filter((x) => x.level === 'bad' || x.level === 'warn')).toEqual([]);
    expect(f.map((x) => x.title)).toContain('Name matches a.api.example.com');
  });

  it('labels keys and names', () => {
    expect(publicKeyLabel(parseCertificate(chain.leaf).publicKey)).toBe('EC P-256');
    expect(publicKeyLabel(parseCertificate(chain.root).publicKey)).toBe('RSA 2048 bit');
    expect(shortName('O=Example, CN=www.example.com')).toBe('www.example.com');
  });
});

describe('field tree', () => {
  it('has every field and extension with OIDs and byte offsets', () => {
    const tree = buildCertTree(chain.leaf, parseCertificate(chain.leaf));
    const all = flat(tree);
    const byLabel = (l) => all.find((n) => n.label === l);
    expect(byLabel('serialNumber').value).toBe('4A:1F:9C:03:77:D2:5E:81');
    for (const l of ['subjectAltName', 'keyUsage', 'extKeyUsage', 'basicConstraints', 'authorityInfoAccess', 'signedCertificateTimestampList']) {
      expect(byLabel(l).oid, l).toMatch(/^\d/);
      expect(byLabel(l).children.length, l).toBeGreaterThan(0);
    }
    expect(byLabel('subjectAltName').children.map((c) => `${c.label}:${c.value}`)).toContain('IP:192.0.2.10');
    expect(byLabel('signedCertificateTimestampList').children).toHaveLength(2);
    expect(byLabel('1.3.6.1.4.1.99999.1').children[0].label).toBe('raw value (hex)');
    const san = byLabel('subjectAltName');
    expect(chain.leaf[san.start]).toBe(0x30);
    expect(san.end).toBeLessThanOrEqual(chain.leaf.length);
    expect(byLabel('modulus')).toBeUndefined();
    expect(flat(buildCertTree(chain.root, parseCertificate(chain.root))).find((n) => n.label === 'publicExponent').value).toBe('65537');
  });
});

describe('certificate requests', () => {
  it('parses a PKCS#10 request, its requested names and its self-signature', async () => {
    expect(isCsrDer(csr)).toBe(true);
    expect(isCsrDer(chain.leaf)).toBe(false);
    const p = parseCsr(csr);
    expect(p.subject).toBe('CN=shop.example.com');
    expect(p.subjectAltNames).toEqual(['DNS:shop.example.com']);
    expect((await verifyCertSignature(p, p)).ok).toBe(true);
    expect(flat(buildCertTree(csr, p)).map((n) => n.label)).toContain('subjectAltName');
    expect(() => parseCsr(chain.leaf)).toThrow(/PKCS#10/);
  });
});

describe('text report', () => {
  it('lists chain order, findings, fields, fingerprints and PEM', async () => {
    const ders = [chain.root, chain.leaf, chain.intermediate];
    const items = [];
    for (const der of ders) { const parsed = parseCertificate(der); items.push({ der, parsed, fps: { sha256: 'AA', sha1: 'BB', pin: await spkiPin(parsed) } }); }
    const text = textReport({ items, chainInfo: await buildChain(ders, { now: NOW }), hostname: 'www.example.com', source: 'Pasted text', now: NOW });
    expect(text.indexOf('=== 1. leaf')).toBeLessThan(text.indexOf('=== 2. intermediate'));
    expect(text.indexOf('=== 2. intermediate')).toBeLessThan(text.indexOf('=== 3. root'));
    expect(text).toContain('Name matches www.example.com');
    expect(text).toContain('subjectAltName [2.5.29.17]');
    expect(text.match(/BEGIN CERTIFICATE/g)).toHaveLength(3);
  });
});

describe('input forms and malformed input', () => {
  it('accepts bare Base64 and hex DER', () => {
    const b64 = Buffer.from(chain.leaf).toString('base64');
    const hex = Buffer.from(chain.leaf).toString('hex').match(/../g).join(':');
    expect(decodeBareText(b64)).toEqual(chain.leaf);
    expect(loadCertificateBundle(hex)[0]).toEqual(chain.leaf);
  });

  it('says where bad input goes wrong instead of throwing a TypeError', () => {
    expect(() => toDER('-----BEGIN CERTIFICATE-----\nMIIB\nAB!D\n-----END CERTIFICATE-----')).toThrow(/line 3, column 3/);
    expect(() => parseCertificate(fixture('truncated.der'))).toThrow(/byte offset 0 declares \d+ bytes but only 196/);
    expect(() => parseCertificate(Uint8Array.of(0x04, 0x00))).toThrow(/byte offset 0 is 0x04/);
    expect(() => parseCertificate(Uint8Array.of(0x30, 0x03, 0x02, 0x01, 0x01))).toThrow(/Not an X.509 certificate/);
    expect(() => loadCertificateBundle('hello, this is not a certificate')).toThrow(/Invalid Base64|Not a certificate/);
  });

  it('never throws anything but an Error on random damage', () => {
    for (let i = 4; i < chain.leaf.length; i += 7) {
      const bad = chain.leaf.slice();
      bad[i] ^= 0xff;
      try { buildCertTree(bad, parseCertificate(bad)); } catch (e) { expect(e).toBeInstanceOf(Error); }
    }
  });

  it('flags the expired SHA-1 certificate built by the helper', () => {
    expect(validityInfo(parseCertificate(weak), NOW).state).toBe('expired');
  });
});
