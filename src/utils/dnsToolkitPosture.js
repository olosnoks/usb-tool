// Turns a lookup result into pass / warn / fail verdicts with plain-English
// explanations of each published policy. Pure; no network.

const SPF_ALL = {
  '+': 'every sender passes, so the record protects nothing',
  '-': 'mail from anywhere else fails (hard fail)',
  '~': 'mail from anywhere else soft-fails (accepted but marked)',
  '?': 'no opinion about other senders (neutral)',
};

/** One SPF term -> what it authorises. */
export function describeSpfTerm(term) {
  const q = /^[+\-~?]/.test(term) ? term[0] : '+';
  const t = term.replace(/^[+\-~?]/, '');
  const [, mech, , arg = ''] = /^([a-z0-9_]+)([:=/]?)(.*)$/i.exec(t) || [null, t];
  const text = {
    ip4: `IPv4 ${arg}`, ip6: `IPv6 ${arg}`,
    include: `whatever ${arg}'s SPF allows`, redirect: `use ${arg}'s policy instead`,
    a: `the A/AAAA addresses of ${arg || 'this domain'}`, mx: `the MX hosts of ${arg || 'this domain'}`,
    exists: `passes if ${arg} resolves`, ptr: 'reverse-DNS match (deprecated)', exp: `explanation text from ${arg}`,
    all: SPF_ALL[q],
  }[String(mech).toLowerCase()];
  return text || 'unrecognised term';
}

const DMARC_P = { none: 'monitor only: failing mail is still delivered', quarantine: 'failing mail goes to spam/quarantine', reject: 'failing mail is refused' };
const ALIGN = { r: 'relaxed: a subdomain of the From domain aligns', s: 'strict: the domain must match exactly' };

export function describeDmarc(d) {
  const rows = [
    ['p', d.policy, DMARC_P[d.policy] || 'unknown policy'],
    ['sp', d.sp || '(inherits p)', d.sp ? `subdomains: ${DMARC_P[d.sp] || 'unknown policy'}` : 'subdomains follow p'],
    ['pct', String(d.pct), d.pct === 100 ? 'policy applies to all failing mail' : `policy applies to only ${d.pct}% of failing mail`],
    ['adkim', d.adkim, `DKIM alignment ${ALIGN[d.adkim] || d.adkim}`],
    ['aspf', d.aspf, `SPF alignment ${ALIGN[d.aspf] || d.aspf}`],
    ['rua', d.rua || '(none)', d.rua ? 'aggregate reports are sent here' : 'no aggregate reports: you cannot see who fails'],
  ];
  if (d.ruf) rows.push(['ruf', d.ruf, 'per-message failure reports are sent here']);
  return rows;
}

// --- DKIM public key ---------------------------------------------------------

function derNode(bytes, at) {
  const tag = bytes[at];
  let len = bytes[at + 1];
  let body = at + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + bytes[body + i];
    body += n;
  }
  if (tag === undefined || !Number.isFinite(len) || body + len > bytes.length) throw new Error('bad DER');
  return { tag, body, end: body + len };
}

/** Modulus size of an RSA SubjectPublicKeyInfo (or bare RSAPublicKey), else null. */
function rsaBits(bytes) {
  try {
    const outer = derNode(bytes, 0);
    let seq = outer;
    let child = derNode(bytes, outer.body);
    if (child.tag === 0x30) {
      const bits = derNode(bytes, child.end);
      seq = derNode(bytes, bits.body + 1);
      child = derNode(bytes, seq.body);
    }
    if (child.tag !== 0x02) return null;
    let i = child.body;
    while (bytes[i] === 0 && i < child.end) i++;
    return (child.end - i - 1) * 8 + bytes[i].toString(2).length;
  } catch { return null; }
}

/** "v=DKIM1; k=rsa; p=..." -> { type, bits, revoked, testing, valid } */
export function dkimKeyInfo(raw) {
  const tags = {};
  String(raw).split(';').forEach((pair) => {
    const eq = pair.indexOf('=');
    if (eq > 0) tags[pair.slice(0, eq).trim().toLowerCase()] = pair.slice(eq + 1).trim();
  });
  const type = (tags.k || 'rsa').toLowerCase();
  const testing = String(tags.t || '').split(':').includes('y');
  const p = (tags.p ?? '').replace(/\s+/g, '');
  if (tags.p === undefined) return { type, bits: null, revoked: false, testing, valid: false };
  if (!p) return { type, bits: null, revoked: true, testing, valid: false };
  let bytes;
  try { bytes = Uint8Array.from(atob(p), (c) => c.charCodeAt(0)); } catch { return { type, bits: null, revoked: false, testing, valid: false }; }
  const bits = type === 'ed25519' ? (bytes.length === 32 ? 256 : null) : rsaBits(bytes);
  return { type, bits, revoked: false, testing, valid: bits !== null };
}

// --- Verdicts ----------------------------------------------------------------

const row = (key, label, state, value, notes = []) => ({ key, label, state, value, notes: notes.filter(Boolean) });

function spfRow(info, m) {
  const spf = m.spf;
  if (!spf) {
    return info.txtError
      ? row('spf', 'SPF', 'unknown', 'TXT lookup failed', [info.txtError])
      : row('spf', 'SPF', 'fail', 'MISSING', ['No v=spf1 record: receivers cannot tell which servers may send for this domain.']);
  }
  const errors = spf.expansion?.errors || [];
  const warnings = spf.expansion?.warnings || [];
  const q = spf.all?.qualifier;
  const redirect = spf.mechanisms.some((t) => /^redirect=/i.test(t));
  const notes = [...errors, ...warnings];
  if (q === '+') notes.push('+all permits any sender.');
  if (q === '?') notes.push('?all gives receivers no guidance.');
  if (!spf.all && !redirect) notes.push('No "all" term: unlisted senders are treated as neutral.');
  const state = errors.length || q === '+' ? 'fail' : (notes.length ? 'warn' : 'pass');
  const end = spf.all ? `${q}all` : (redirect ? 'redirect' : 'no all');
  return row('spf', 'SPF', state, `${end}, ${spf.lookups}/10 lookups`, notes);
}

function dkimRow(m) {
  const tried = m.dkimSelectors.join(', ') || '(none)';
  if (!m.dkim.length) {
    if (m.dkimErrors.length) return row('dkim', 'DKIM', 'unknown', 'lookup failed', m.dkimErrors.map((e) => `${e.selector}: ${e.error}`));
    return row('dkim', 'DKIM', 'info', 'not found', [`No key at the selector(s) tried: ${tried}. The domain may sign with another selector (see the s= tag in a message's DKIM-Signature).`]);
  }
  const notes = [];
  let state = 'pass';
  const worse = (s) => { if (state !== 'fail') state = s; };
  const values = m.dkim.map((d) => {
    const k = dkimKeyInfo(d.raw);
    if (k.revoked) { worse('warn'); notes.push(`${d.selector}: empty p= means this key is revoked.`); return `${d.selector} revoked`; }
    if (!k.valid) { worse('fail'); notes.push(`${d.selector}: the public key cannot be decoded.`); return `${d.selector} unreadable`; }
    if (k.type === 'rsa' && k.bits < 1024) { worse('fail'); notes.push(`${d.selector}: ${k.bits}-bit RSA is too weak; verifiers ignore keys under 1024 bits.`); }
    else if (k.type === 'rsa' && k.bits < 2048) { worse('warn'); notes.push(`${d.selector}: ${k.bits}-bit RSA works, but 2048 bits is recommended.`); }
    if (k.testing) { worse('warn'); notes.push(`${d.selector}: t=y marks the key as testing.`); }
    return `${d.selector} ${k.type} ${k.bits}`;
  });
  return row('dkim', 'DKIM', state, values.join(', '), notes);
}

function dmarcRow(info, m) {
  const d = m.dmarc;
  if (!d) {
    if (m.dmarcError) return row('dmarc', 'DMARC', 'unknown', 'lookup failed', [m.dmarcError]);
    return row('dmarc', 'DMARC', 'fail', 'MISSING', [
      `No record at _dmarc.${info.name}.`,
      info.name.split('.').length > 2 && 'If this is a subdomain, receivers also check the organisational domain: look that up too.',
    ]);
  }
  const notes = [];
  if (m.dmarcCount > 1) notes.push(`${m.dmarcCount} DMARC records: receivers ignore all of them.`);
  if (d.policy === 'none') notes.push('p=none only monitors; spoofed mail is still delivered.');
  if (d.pct < 100) notes.push(`pct=${d.pct}: most receivers apply the policy to only that share.`);
  if (!d.rua) notes.push('No rua address, so no aggregate reports arrive.');
  const state = m.dmarcCount > 1 ? 'fail' : (notes.length ? 'warn' : 'pass');
  return row('dmarc', 'DMARC', state, `p=${d.policy}${d.pct < 100 ? ` pct=${d.pct}` : ''}`, notes);
}

function mxRow(info, m) {
  if (info.recErrors.MX) return row('mx', 'MX', 'unknown', 'lookup failed', [info.recErrors.MX]);
  if (m.nullMx) return row('mx', 'MX', 'pass', 'null MX', ['"0 ." declares that this domain accepts no mail (RFC 7505).']);
  if (!info.mx.length) return row('mx', 'MX', 'warn', 'none', ['No MX record: senders fall back to the A/AAAA address. Publish "0 ." if the domain takes no mail.']);
  return row('mx', 'MX', 'pass', `${info.mx.length} host${info.mx.length === 1 ? '' : 's'}`);
}

function transportRows(m) {
  const sts = m.mtaSts;
  let mta;
  if (!sts) mta = m.mtaStsError ? row('mtasts', 'MTA-STS', 'unknown', 'lookup failed', [m.mtaStsError]) : row('mtasts', 'MTA-STS', 'info', 'not published', ['Senders are not told to require TLS when delivering here.']);
  else if (!sts.policy) mta = row('mtasts', 'MTA-STS', 'unknown', 'TXT only', [sts.policyNote]);
  else mta = row('mtasts', 'MTA-STS', sts.policy.mode === 'enforce' ? 'pass' : 'warn', `mode ${sts.policy.mode}`, [sts.policy.mode !== 'enforce' && 'Only enforce mode makes senders refuse an insecure delivery.']);
  const optional = (key, label, rec, error, value) => (rec
    ? row(key, label, 'pass', value)
    : row(key, label, error ? 'unknown' : 'info', error ? 'lookup failed' : 'not published', [error]));
  return [
    mta,
    optional('tlsrpt', 'TLS-RPT', m.tlsRpt, m.tlsRptError, m.tlsRpt?.rua ? 'reporting on' : 'no rua'),
    optional('bimi', 'BIMI', m.bimi, m.bimiError, 'published'),
  ];
}

function dnsblRow(m) {
  if (!m.mxIps.length) return row('dnsbl', 'DNSBL', 'info', 'no mail IPs', ['No mail-server IPv4 address resolved, so nothing to check.']);
  if (m.dnsbl.length) return row('dnsbl', 'DNSBL', 'fail', `${m.dnsbl.length} listing${m.dnsbl.length === 1 ? '' : 's'}`, m.dnsbl.map((d) => `${d.ip} listed on ${d.zone}`));
  if (m.dnsblInconclusive.length) {
    return row('dnsbl', 'DNSBL', m.dnsblChecked ? 'warn' : 'unknown', `${m.dnsblInconclusive.length} inconclusive`, ['Some blocklists refused or failed the query. That is neither a listing nor a clean result.']);
  }
  return row('dnsbl', 'DNSBL', 'pass', `clear (${m.dnsblChecked} checks)`);
}

/** MX, SPF, DKIM, DMARC, then transport and reputation rows. */
export function mailPosture(info) {
  const m = info?.mail;
  if (!m) return [];
  return [mxRow(info, m), spfRow(info, m), dkimRow(m), dmarcRow(info, m), ...transportRows(m), dnsblRow(m)];
}

/** "mname rname serial refresh retry expire minimum" */
export function parseSoa(data) {
  const p = String(data || '').trim().split(/\s+/);
  if (p.length < 7) return null;
  const [mname, rname, serial, refresh, retry, expire, minimum] = p;
  return { mname, rname, contact: rname.replace(/\.$/, '').replace(/(?<!\\)\./, '@').replace(/\\\./g, '.'), serial, refresh: +refresh, retry: +retry, expire: +expire, minimum: +minimum };
}

export function describeCaa(data) {
  const m = /^(\d+)\s+(\S+)\s+"?(.*?)"?$/.exec(String(data).trim());
  if (!m) return String(data);
  const [, , tag, value] = m;
  const who = value.split(';')[0].trim();
  if (tag === 'issue') return who ? `${who} may issue certificates` : 'no CA may issue certificates';
  if (tag === 'issuewild') return who ? `${who} may issue wildcard certificates` : 'no CA may issue wildcard certificates';
  if (tag === 'iodef') return `violation reports go to ${value}`;
  return `${tag} ${value}`;
}

const DNSSEC_ALG = { 5: 'RSASHA1', 7: 'RSASHA1-NSEC3', 8: 'RSASHA256', 10: 'RSASHA512', 13: 'ECDSA P-256', 14: 'ECDSA P-384', 15: 'Ed25519', 16: 'Ed448' };

export function describeDnssecRecord(r) {
  const p = String(r.data).split(/\s+/);
  if (r.type === 'DS') return `key tag ${p[0]}, ${DNSSEC_ALG[p[1]] || `algorithm ${p[1]}`}, digest type ${p[2]}`;
  const flags = Number(p[0]);
  return `${flags === 257 ? 'key-signing key (KSK)' : flags === 256 ? 'zone-signing key (ZSK)' : `flags ${flags}`}, ${DNSSEC_ALG[p[2]] || `algorithm ${p[2]}`}`;
}

/** DNSSEC, CAA and NS rows. */
export function zonePosture(info) {
  if (!info || info.nxdomain) return [];
  const out = [];
  const d = info.dnssec;
  if (d) {
    const state = { validated: 'pass', unverified: 'warn', incomplete: 'warn', unsigned: 'info', error: 'unknown' }[d.state];
    out.push(row('dnssec', 'DNSSEC', state, d.state, [d.text]));
  }
  if (info.types.includes('CAA')) {
    if (info.recErrors.CAA) out.push(row('caa', 'CAA', 'unknown', 'lookup failed', [info.recErrors.CAA]));
    else if (info.caa.length) out.push(row('caa', 'CAA', 'pass', `${info.caa.length} record${info.caa.length === 1 ? '' : 's'}`, info.caa.map((r) => describeCaa(r.data))));
    else out.push(row('caa', 'CAA', 'warn', 'none here', ['No CAA at this name. CAs climb to parent names; if none has one, any CA may issue.']));
  }
  if (info.types.includes('NS')) {
    if (info.recErrors.NS) out.push(row('ns', 'NS', 'unknown', 'lookup failed', [info.recErrors.NS]));
    else if (!info.ns.length) out.push(row('ns', 'NS', 'info', 'none here', ['No delegation at this name; the parent zone serves it.']));
    else out.push(row('ns', 'NS', info.ns.length > 1 ? 'pass' : 'warn', `${info.ns.length} server${info.ns.length === 1 ? '' : 's'}`, [info.ns.length < 2 && 'A single name server is a single point of failure.']));
  }
  return out;
}
