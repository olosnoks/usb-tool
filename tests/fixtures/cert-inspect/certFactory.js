// Made-up certificates for the Certificate Inspector: DER is built by hand and
// signed with WebCrypto keys generated on the spot. Every name is under
// example.com or the word "Example"; nothing is copied from a real site.

const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const len = (n) => {
  if (n < 128) return [n];
  const b = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) b.unshift(v % 256);
  return [0x80 | b.length, ...b];
};
export const tlv = (tag, ...content) => {
  const body = cat(...content);
  return cat(Uint8Array.from([tag, ...len(body.length)]), body);
};
const seq = (...c) => tlv(0x30, ...c);
const set = (...c) => tlv(0x31, ...c);
const bytes = (arr) => Uint8Array.from(arr);
const text = (s) => new TextEncoder().encode(s);
const bool = (v) => tlv(0x01, bytes([v ? 0xff : 0]));
const int = (arr) => {
  let v = Array.from(arr);
  while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.slice(1);
  if (v[0] & 0x80) v.unshift(0);
  return tlv(0x02, bytes(v));
};
export const oid = (dotted) => {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [a * 40 + b];
  for (let n of rest) {
    const g = [n % 128];
    for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) g.unshift(0x80 | (n % 128));
    out.push(...g);
  }
  return tlv(0x06, bytes(out));
};
const octet = (c) => tlv(0x04, c);
const bits = (c, unused = 0) => tlv(0x03, bytes([unused]), c);
const utc = (date) => tlv(0x17, text(`${date.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));

const ATTR = { C: '2.5.4.6', O: '2.5.4.10', OU: '2.5.4.11', CN: '2.5.4.3' };
export const name = (parts) => seq(...Object.entries(parts).map(([k, v]) => set(seq(oid(ATTR[k]), tlv(k === 'C' ? 0x13 : 0x0c, text(v))))));

const KU = ['digitalSignature', 'nonRepudiation', 'keyEncipherment', 'dataEncipherment', 'keyAgreement', 'keyCertSign', 'cRLSign'];
const EKU = { serverAuth: '1.3.6.1.5.5.7.3.1', clientAuth: '1.3.6.1.5.5.7.3.2' };

const extension = (id, value, critical = false) => seq(oid(id), ...(critical ? [bool(true)] : []), octet(value));

const generalName = (n) => {
  const [type, ...rest] = n.split(':');
  const value = rest.join(':');
  if (type === 'IP') return tlv(0x87, bytes(value.split('.').map(Number)));
  return tlv({ DNS: 0x82, email: 0x81, URI: 0x86 }[type], text(value));
};

/** A made-up SCT list (RFC 6962 encoding) so the viewer has one to decode. */
function sctList(dates) {
  const scts = dates.map((date, i) => {
    const ts = [];
    for (let v = date.getTime(), k = 0; k < 8; k++, v = Math.floor(v / 256)) ts.unshift(v % 256);
    const body = [0, ...Array.from({ length: 32 }, (_, n) => (n * 7 + 17 * (i + 1)) % 256), ...ts, 0, 0, 4, 3, 0, 4, 1, 2, 3, 4];
    return [body.length >> 8, body.length & 255, ...body];
  }).flat();
  return octet(bytes([scts.length >> 8, scts.length & 255, ...scts]));
}

function extensions(spec, ski, aki) {
  const list = [];
  if (spec.ca !== undefined) list.push(extension('2.5.29.19', seq(...(spec.ca ? [bool(true)] : []), ...(spec.pathLen != null ? [int([spec.pathLen])] : [])), true));
  if (spec.keyUsage) {
    let v = 0; let last = 0;
    for (const u of spec.keyUsage) { const i = KU.indexOf(u); v |= 0x80 >> i; last = Math.max(last, i); }
    list.push(extension('2.5.29.15', bits(bytes([v]), 7 - last), true));
  }
  if (spec.eku) list.push(extension('2.5.29.37', seq(...spec.eku.map((e) => oid(EKU[e])))));
  if (spec.san) list.push(extension('2.5.29.17', seq(...spec.san.map(generalName))));
  if (ski) list.push(extension('2.5.29.14', octet(ski)));
  if (aki) list.push(extension('2.5.29.35', seq(tlv(0x80, aki))));
  if (spec.aia) list.push(extension('1.3.6.1.5.5.7.1.1', seq(
    seq(oid('1.3.6.1.5.5.7.48.1'), tlv(0x86, text(spec.aia.ocsp))),
    seq(oid('1.3.6.1.5.5.7.48.2'), tlv(0x86, text(spec.aia.issuers))),
  )));
  if (spec.crl) list.push(extension('2.5.29.31', seq(seq(tlv(0xa0, tlv(0xa0, tlv(0x86, text(spec.crl))))))));
  if (spec.policy) list.push(extension('2.5.29.32', seq(seq(oid(spec.policy)))));
  if (spec.scts) list.push(extension('1.3.6.1.4.1.11129.2.4.2', sctList(spec.scts)));
  if (spec.custom) list.push(extension(spec.custom, octet(bytes([1, 2, 3]))));
  return list;
}

const HASH_OID = {
  rsa: { 'SHA-1': '1.2.840.113549.1.1.5', 'SHA-256': '1.2.840.113549.1.1.11' },
  ec: { 'SHA-256': '1.2.840.10045.4.3.2', 'SHA-384': '1.2.840.10045.4.3.3' },
};

/** type: 'rsa2048' | 'rsa1024' | 'p256' | 'p384'. */
export async function makeKey(type) {
  const rsa = type.startsWith('rsa');
  const algorithm = rsa
    ? { name: 'RSASSA-PKCS1-v1_5', modulusLength: Number(type.slice(3)), publicExponent: bytes([1, 0, 1]), hash: 'SHA-256' }
    : { name: 'ECDSA', namedCurve: type === 'p256' ? 'P-256' : 'P-384' };
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const id = new Uint8Array(await crypto.subtle.digest('SHA-1', spki));
  return { type, rsa, pair, spki, id };
}

async function sign(key, hash, data) {
  if (key.rsa) {
    const k = await crypto.subtle.importKey('pkcs8', await crypto.subtle.exportKey('pkcs8', key.pair.privateKey), { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, data));
  }
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash }, key.pair.privateKey, data));
  return seq(int(raw.subarray(0, raw.length / 2)), int(raw.subarray(raw.length / 2)));
}

const sigAlg = (key, hash) => seq(oid(HASH_OID[key.rsa ? 'rsa' : 'ec'][hash]), ...(key.rsa ? [tlv(0x05)] : []));

/** Build and sign one certificate. Without `issuerKey` it is self-signed. */
export async function makeCert({ serial = [1], subject, issuer = subject, key, issuerKey = key, hash = 'SHA-256', notBefore, notAfter, ...spec }) {
  const alg = sigAlg(issuerKey, hash);
  const exts = extensions(spec, spec.noKeyIds ? null : key.id, spec.noKeyIds || issuerKey === key ? null : issuerKey.id);
  const tbs = seq(
    tlv(0xa0, int([2])), int(serial), alg, name(issuer), seq(utc(notBefore), utc(notAfter)), name(subject), key.spki,
    ...(exts.length ? [tlv(0xa3, seq(...exts))] : []),
  );
  return seq(tbs, alg, bits(await sign(issuerKey, hash, tbs)));
}

/** A PKCS#10 request asking for the given names. */
export async function makeCsr({ subject, key, san, hash = 'SHA-256' }) {
  const request = seq(oid('1.2.840.113549.1.9.14'), set(seq(extension('2.5.29.17', seq(...san.map(generalName))))));
  const info = seq(int([0]), name(subject), key.spki, tlv(0xa0, request));
  return seq(info, sigAlg(key, hash), bits(await sign(key, hash, info)));
}

/** root (RSA 2048) -> intermediate (P-384) -> leaf (P-256), all made up. */
export async function makeChain({ now = new Date(), leafDays = 394, leafAge = 30 } = {}) {
  const day = (n) => new Date(Math.floor(now.getTime() / 86400000 + n) * 86400000);
  const [rootKey, intKey, leafKey] = await Promise.all([makeKey('rsa2048'), makeKey('p384'), makeKey('p256')]);
  const rootName = { C: 'US', O: 'Example Trust', CN: 'Example Root CA' };
  const intName = { C: 'US', O: 'Example Trust', CN: 'Example Issuing CA 1' };
  const root = await makeCert({
    serial: [0x01], subject: rootName, key: rootKey, notBefore: day(-900), notAfter: day(6400),
    ca: true, keyUsage: ['keyCertSign', 'cRLSign'],
  });
  const intermediate = await makeCert({
    serial: [0x10, 0x01], subject: intName, issuer: rootName, key: intKey, issuerKey: rootKey, notBefore: day(-400), notAfter: day(2400),
    ca: true, pathLen: 0, keyUsage: ['digitalSignature', 'keyCertSign', 'cRLSign'], policy: '2.23.140.1.2.1',
    aia: { ocsp: 'http://ocsp.example.com', issuers: 'http://ca.example.com/root.cer' }, crl: 'http://crl.example.com/root.crl',
  });
  const leaf = await makeCert({
    serial: [0x4a, 0x1f, 0x9c, 0x03, 0x77, 0xd2, 0x5e, 0x81], subject: { O: 'Example Web', CN: 'www.example.com' }, issuer: intName,
    key: leafKey, issuerKey: intKey, hash: 'SHA-384', notBefore: day(-leafAge), notAfter: day(leafDays - leafAge),
    ca: false, keyUsage: ['digitalSignature'], eku: ['serverAuth', 'clientAuth'],
    san: ['DNS:www.example.com', 'DNS:example.com', 'DNS:*.api.example.com', 'IP:192.0.2.10'],
    aia: { ocsp: 'http://ocsp.example.com', issuers: 'http://ca.example.com/issuing1.cer' }, crl: 'http://crl.example.com/issuing1.crl',
    policy: '2.23.140.1.2.1', scts: [day(-leafAge), day(-leafAge + 0.001)], custom: '1.3.6.1.4.1.99999.1',
  });
  return { leaf, intermediate, root, keys: { rootKey, intKey, leafKey } };
}

/** A deliberately bad certificate: expired, SHA-1, RSA 1024, no SAN, self-signed. */
export async function makeWeakCert({ now = new Date() } = {}) {
  const day = (n) => new Date(Math.floor(now.getTime() / 86400000 + n) * 86400000);
  const key = await makeKey('rsa1024');
  return makeCert({
    serial: [0x2a], subject: { O: 'Example Lab', CN: 'legacy.example.com' }, key, hash: 'SHA-1',
    notBefore: day(-1200), notAfter: day(-100), noKeyIds: true,
  });
}
