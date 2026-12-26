// What the Certificate Inspector shows, derived from the parsed DER: the field
// tree (with byte offsets), the findings list, the validity state and the text
// report. No React here.
import {
  OIDS, readTLV, readSeqChildren, decodeOID, decodeString, decodeTime, interpretExtensions,
  weaknessHints, matchHostname, pemFromDer,
} from './x509.js';

export const SOON_DAYS = 30;
const DAY = 86400000;

const hexBytes = (bytes, max = Infinity) => {
  const shown = bytes.length > max ? bytes.subarray(0, max) : bytes;
  const out = Array.from(shown, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  return bytes.length > max ? `${out}… (${bytes.length} bytes)` : out;
};

export const oidName = (oid) => OIDS[oid] || 'unknown OID';

const OID_OF = Object.fromEntries(Object.entries(OIDS).map(([oid, n]) => [n, oid]));

export const publicKeyLabel = (pk = {}) => {
  const curve = pk.curve ? pk.curve.replace(/\s*\(.*\)$/, '') : '';
  if (pk.algorithm === 'RSA') return `RSA ${pk.bits || '?'} bit`;
  if (pk.algorithm === 'EC') return `EC ${curve || 'unknown curve'}`;
  return pk.algorithm || 'unknown';
};

/** The CN, else the whole DN. */
export const shortName = (dn) => /(?:^|, )CN=([^,]+)/.exec(dn || '')?.[1] || dn || '(empty name)';

/** Where today sits in the validity window. */
export function validityInfo(p, now = new Date()) {
  const total = p.notAfter - p.notBefore;
  const percent = total > 0 ? Math.min(100, Math.max(0, ((now - p.notBefore) / total) * 100)) : 100;
  const daysLeft = Math.floor((p.notAfter - now) / DAY);
  if (now > p.notAfter) return { state: 'expired', daysLeft, percent, label: 'Expired', text: `Expired ${Math.max(0, -daysLeft - 1)} day(s) ago` };
  if (now < p.notBefore) return { state: 'notyet', daysLeft, percent, label: 'Not yet valid', text: `Starts in ${Math.ceil((p.notBefore - now) / DAY)} day(s)` };
  const text = `${daysLeft} day(s) left`;
  if (daysLeft <= SOON_DAYS) return { state: 'soon', daysLeft, percent, label: 'Expiring soon', text };
  return { state: 'ok', daysLeft, percent, label: 'In date', text };
}

const LEVEL_ORDER = { bad: 0, warn: 1, info: 2, ok: 3 };

/**
 * Everything worth saying about one certificate: [{ level, title, detail }],
 * level 'bad' | 'warn' | 'info' | 'ok', worst first.
 */
export function certFindings(p, { hostname = '', now = new Date(), entry = null, isLeaf = !p.isCA } = {}) {
  const out = [];
  const add = (level, title, detail = '') => out.push({ level, title, detail });
  const v = p.isCsr ? null : validityInfo(p, now);
  if (v?.state === 'expired') add('bad', 'Expired', `notAfter ${p.notAfter.toISOString()}. ${v.text}.`);
  if (v?.state === 'notyet') add('bad', 'Not yet valid', `notBefore ${p.notBefore.toISOString()}. ${v.text}.`);
  if (v?.state === 'soon') add('warn', 'Expiring soon', `${v.text} (threshold ${SOON_DAYS} days).`);
  for (const h of weaknessHints({ ...p, validityDays: p.validityDays ?? 0 }, { isLeaf })) add(h.level, h.text.replace(/\.$/, ''), '');
  if (hostname.trim()) {
    const m = matchHostname(p, hostname);
    if (m.match) add('ok', `Name matches ${hostname.trim()}`, `${m.matchedName} (${m.via}). ${m.reason}`);
    else add('bad', `Name mismatch: ${hostname.trim()}`, `${m.reason} Names offered: ${m.names.join(', ') || 'none'}.`);
  }
  if (entry) {
    if (entry.issuerMissing) add('bad', 'Issuer certificate not found', 'Add the issuing (intermediate or root) certificate to check the signature.');
    if (entry.sig?.ok === false) add('bad', 'Signature check failed', entry.sig.reason);
    if (entry.sig?.ok === null) add('warn', 'Signature could not be verified', entry.sig.reason);
    for (const n of entry.notes) if (/^Issuer (is not a CA|keyUsage)/.test(n.text)) add('bad', n.text.replace(/\.$/, ''));
    if (entry.sig?.ok === true) add('ok', entry.selfSigned ? 'Self-signature verifies' : 'Signature verifies against the issuer', '');
  }
  if (p.selfSignature?.ok === true) add('ok', 'Request signature verifies', 'Whoever made the request holds the matching private key.');
  if (p.selfSignature?.ok === false) add('bad', 'Request signature check failed', p.selfSignature.reason);
  if (p.selfSignature?.ok === null) add('warn', 'Request signature could not be verified', p.selfSignature.reason);
  if (p.selfSigned) add('info', 'Self-signed', 'Subject equals issuer. No trust store is consulted, so this says nothing about trust.');
  if (isLeaf && !p.isCA && !p.isCsr && p.extKeyUsage?.length && !p.extKeyUsage.includes('serverAuth')) add('info', 'Not marked for TLS servers', `extKeyUsage is ${p.extKeyUsage.join(', ')}.`);
  if (p.mustStaple) add('info', 'OCSP must-staple', 'A server using this certificate has to staple an OCSP response.');
  if (p.ocsp?.length || p.crlDistributionPoints?.length) add('info', 'Revocation not checked', 'OCSP and CRL addresses are shown in Details but never contacted.');
  if (!out.some((f) => f.level === 'bad' || f.level === 'warn')) add('ok', 'No weaknesses found', 'Checks: dates, signature hash, key size, subjectAltName and validity period.');
  return out.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}

// ---------------------------------------------------------------------------
// Field tree
// ---------------------------------------------------------------------------

/** The decoded value of one extension as child nodes: [{ label, value, oid }]. */
function extensionChildren(der, extTlv, oid) {
  const x = interpretExtensions(der, [extTlv]);
  const rows = [];
  const row = (label, value, childOid) => rows.push({ label, value: String(value), oid: childOid });
  const named = (label, list) => list.forEach((n) => row(label, n));
  if (x.unknown.length) {
    const h = x.unknown[0].hex;
    row('raw value (hex)', h.length > 192 ? `${h.slice(0, 192)}… (${h.length / 2} bytes)` : h);
    return rows;
  }
  for (const n of x.subjectAltNames) { const at = n.indexOf(':'); row(at > 0 ? n.slice(0, at) : 'name', at > 0 ? n.slice(at + 1) : n); }
  named('usage', x.keyUsage);
  x.extKeyUsage.forEach((u) => row('purpose', u, OID_OF[u] || u));
  if (x.basicConstraints) {
    row('cA', x.basicConstraints.ca ? 'TRUE' : 'FALSE');
    if (x.basicConstraints.pathLen != null) row('pathLenConstraint', x.basicConstraints.pathLen);
  }
  if (oid === '2.5.29.14') row('keyIdentifier', x.ski.replace(/^04:[0-9a-f]{2}:/, '').toUpperCase());
  if (x.aki) row('keyIdentifier', x.aki.toUpperCase());
  named('URI', x.crl);
  x.ocsp.forEach((u) => row('OCSP', u, '1.3.6.1.5.5.7.48.1'));
  x.caIssuers.forEach((u) => row('caIssuers', u, '1.3.6.1.5.5.7.48.2'));
  for (const pol of x.policies) {
    row('policy', `${pol.name ? `${pol.name} ` : ''}(${pol.oid})`, pol.oid);
    pol.cps.forEach((c) => row('CPS', c));
    pol.notices.forEach((n) => row('userNotice', n));
  }
  if (x.nameConstraints) {
    named('permitted', x.nameConstraints.permitted);
    named('excluded', x.nameConstraints.excluded);
  }
  x.tlsFeatures.forEach((f) => row('feature', f === 5 ? '5 (status_request, OCSP must-staple)' : f));
  (x.scts || []).forEach((s, i) => row(`SCT ${i + 1}`, `v${s.version} · ${s.timestamp} · log ${s.logId}`));
  return rows;
}

/**
 * The certificate (or PKCS#10 request) as a tree:
 * { id, label, value, oid?, critical?, start?, end?, children? }.
 * start/end are byte offsets of the whole element in `der`.
 */
export function buildCertTree(der, parsed) {
  let seq = 0;
  const node = (label, value, tlv, extra = {}) => ({ id: `n${seq++}`, label, value: value == null ? '' : String(value), ...(tlv ? { start: tlv.start, end: tlv.next } : {}), ...extra });
  const kids = (t) => readSeqChildren(der, t);
  const content = (t) => der.subarray(t.contentStart, t.contentEnd);

  const nameNode = (label, tlv, joined) => node(label, joined, tlv, {
    children: kids(tlv).flatMap((rdn) => kids(rdn)).map((atv) => {
      const [type, val] = kids(atv);
      const oid = decodeOID(der, type);
      return node(OIDS[oid] || oid, val ? decodeString(der, val) : '', atv, { oid });
    }),
  });
  const algNode = (label, tlv) => {
    const [type, params] = kids(tlv);
    const oid = decodeOID(der, type);
    const children = [node('algorithm', `${oidName(oid)} (${oid})`, type, { oid })];
    if (params) {
      if (params.tag === 0x06) { const p = decodeOID(der, params); children.push(node('parameters', `${oidName(p)} (${p})`, params, { oid: p })); }
      else children.push(node('parameters', params.tag === 0x05 ? 'NULL' : hexBytes(content(params), 64), params));
    }
    return node(label, oidName(oid), tlv, { oid, children });
  };
  const spkiNode = (tlv) => {
    const [alg, key] = kids(tlv);
    const pk = parsed.publicKey;
    const children = [algNode('algorithm', alg)];
    if (pk.algorithm === 'RSA') {
      try {
        const [mod, exp] = kids(readTLV(der, key.contentStart + 1));
        const m = content(mod);
        children.push(node('modulus', hexBytes(m[0] === 0 ? m.subarray(1) : m), mod));
        children.push(node('publicExponent', pk.exponent, exp));
      } catch { children.push(node('subjectPublicKey', hexBytes(content(key).subarray(1)), key)); }
    } else children.push(node(pk.algorithm === 'EC' ? 'EC point' : 'subjectPublicKey', hexBytes(content(key).subarray(1)), key));
    return node('subjectPublicKeyInfo', publicKeyLabel(pk), tlv, { children });
  };
  const extNode = (ext) => {
    const parts = kids(ext);
    const oid = decodeOID(der, parts[0]);
    const critical = parts.length === 3 && der[parts[1].contentStart] !== 0;
    const children = extensionChildren(der, ext, oid).map((r) => node(r.label, r.value, null, r.oid ? { oid: r.oid } : {}));
    const summary = children.map((c) => c.value).join(', ');
    return node(OIDS[oid] || oid, summary.length > 120 ? `${summary.slice(0, 120)}…` : summary, ext, { oid, critical, children });
  };

  const whole = readTLV(der, 0);
  const [body, sigAlg, sig] = kids(whole);
  const tbs = kids(body);
  const sigNode = [algNode('signatureAlgorithm', sigAlg), node('signatureValue', hexBytes(content(sig).subarray(1)), sig)];

  if (parsed.isCsr) {
    const [ver, subject, spki, attrs] = tbs;
    const exts = [];
    for (const attr of kids(attrs)) {
      const [type, values] = kids(attr);
      if (values && decodeOID(der, type) === '1.2.840.113549.1.9.14') for (const list of kids(values)) exts.push(...kids(list).map(extNode));
    }
    return [
      node('certificationRequestInfo', '', body, {
        children: [
          node('version', `v${der[ver.contentStart] + 1}`, ver),
          nameNode('subject', subject, parsed.subject),
          spkiNode(spki),
          node('requested extensions', `${exts.length}`, attrs, { children: exts }),
        ],
      }),
      ...sigNode,
    ];
  }

  let i = tbs[0].tag === 0xa0 ? 1 : 0;
  const serial = tbs[i++];
  const innerSig = tbs[i++];
  const issuer = tbs[i++];
  const validity = tbs[i++];
  const subject = tbs[i++];
  const spki = tbs[i++];
  const [from, to] = kids(validity);
  const extsCtx = tbs.find((c) => c.tag === 0xa3);
  const exts = extsCtx ? kids(readTLV(der, extsCtx.contentStart)).map(extNode) : [];
  return [
    node('tbsCertificate', '', body, {
      children: [
        node('version', `v${parsed.version}`, tbs[0].tag === 0xa0 ? tbs[0] : null),
        node('serialNumber', hexBytes(content(serial)), serial),
        algNode('signature', innerSig),
        nameNode('issuer', issuer, parsed.issuer),
        node('validity', `${parsed.validityDays} day(s)`, validity, {
          children: [node('notBefore', decodeTime(der, from).toISOString(), from), node('notAfter', decodeTime(der, to).toISOString(), to)],
        }),
        nameNode('subject', subject, parsed.subject),
        spkiNode(spki),
        ...(extsCtx ? [node('extensions', `${exts.length}`, extsCtx, { children: exts })] : []),
      ],
    }),
    ...sigNode,
  ];
}

// ---------------------------------------------------------------------------
// Text report
// ---------------------------------------------------------------------------

function treeLines(nodes, depth, out) {
  for (const n of nodes) {
    const tags = [n.oid ? `[${n.oid}]` : '', n.critical ? 'critical' : ''].filter(Boolean).join(' ');
    // A summary that only repeats the children is left out.
    const value = n.children?.length ? '' : n.value;
    out.push(`${'  '.repeat(depth)}${n.label}${tags ? ` ${tags}` : ''}${value ? `: ${value}` : ''}`);
    if (n.children) treeLines(n.children, depth + 1, out);
  }
  return out;
}

/** 'leaf' | 'intermediate' | 'root' | 'other' for certificate `index`. */
export function roleOf(chainInfo, index) {
  const at = chainInfo?.chain.findIndex((e) => e.index === index) ?? -1;
  if (at < 0) return 'other';
  const e = chainInfo.chain[at];
  if (at === 0) return 'leaf';
  return e.selfSigned ? 'root' : 'intermediate';
}

/**
 * A plain-text report of every certificate, chain order first.
 * items: [{ parsed, der, fps }] in input order.
 */
export function textReport({ items, chainInfo, hostname = '', source = '', now = new Date() }) {
  const order = chainInfo ? [...chainInfo.chain.map((e) => e.index), ...chainInfo.unused] : items.map((_, i) => i);
  const out = ['X.509 report', `Generated: ${now.toISOString()}`];
  if (source) out.push(`Source: ${source}`);
  if (hostname.trim()) out.push(`Hostname checked: ${hostname.trim()}`);
  if (chainInfo) {
    out.push(`Chain: ${chainInfo.valid ? 'complete, every signature verifies (no trust store consulted)' : 'has problems'}`);
    chainInfo.problems.forEach((p) => out.push(`  - ${p}`));
  }
  order.forEach((index, n) => {
    const { parsed, der, fps } = items[index];
    const role = parsed.isCsr ? 'request' : roleOf(chainInfo, index);
    const entry = chainInfo?.chain.find((e) => e.index === index) || null;
    out.push('', `=== ${n + 1}. ${role}: ${parsed.subject} ===`, `DER size: ${der.length} bytes`);
    if (fps) out.push(`SHA-256: ${fps.sha256}`, `SHA-1:   ${fps.sha1}`, `SPKI pin (SHA-256, base64): ${fps.pin}`);
    out.push('', 'Findings:');
    for (const f of certFindings(parsed, { hostname: role === 'leaf' || role === 'request' ? hostname : '', now, entry, isLeaf: role === 'leaf' && !parsed.isCA })) {
      out.push(`  [${f.level.toUpperCase()}] ${f.title}${f.detail ? ` - ${f.detail}` : ''}`);
    }
    out.push('', 'Fields:');
    treeLines(buildCertTree(der, parsed), 1, out);
    out.push('', pemFromDer(der, parsed.isCsr ? 'CERTIFICATE REQUEST' : 'CERTIFICATE').trimEnd());
  });
  return `${out.join('\n')}\n`;
}
