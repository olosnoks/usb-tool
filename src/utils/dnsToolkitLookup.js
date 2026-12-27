// One "Resolve" of the DNS Toolkit: the queries, and nothing else. The fetch
// functions are injected (proxy-aware fetch for live lookups, the canned
// resolver in src/data/samples/dns-toolkitSample.js for the example).

import { doh, dohProblem, unquote, decodeRdata, RESOLVERS, RRTYPE } from './dnsDoh.js';
import {
  parseSpf, parseDmarc, expandSpf, DNSBL_ZONES, dnsblName, interpretDnsbl,
  parseMtaStsTxt, parseMtaStsPolicy, parseTlsRpt, parseBimi, compareResolvers, dnssecVerdict,
} from './mailDns.js';
import { reverseName } from './ipcalc.js';

export const LOOKUP_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'SOA', 'CAA', 'TXT'];
export const TYPE_CODE = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, DS: 43, DNSKEY: 48, CAA: 257 };
export const COMPARE_TYPES = ['A', 'NS'];
export const DEFAULT_CHECKS = { mail: true, dnssec: true, compare: true };

const first = (strings, re) => strings.find((t) => re.test(t));

/** A pasted URL or "*.name" -> the bare host name, IDNs in punycode. */
export function cleanName(input) {
  const s = String(input || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/[/?#].*$/, '')
    .replace(/^\*?\.+/, '').replace(/\.+$/, '').toLowerCase();
  if (!/[^\x00-\x7f]/.test(s)) return s;
  try { return new URL(`http://${s}`).hostname; } catch { return s; }
}

/** One answer of a DoH response as a table row. */
function toRecord(a) {
  const type = RRTYPE[a.type] || String(a.type);
  const data = a.type === 16 ? unquote(a.data) : decodeRdata(a.type, a.data);
  return { name: String(a.name || '').replace(/\.?$/, '.'), ttl: a.TTL ?? null, cls: 'IN', type, data };
}

function uniqueRecords(list) {
  const seen = new Map();
  for (const r of list) seen.set(`${r.name.toLowerCase()}|${r.type}|${r.data}`, r);
  return [...seen.values()];
}

export async function runLookup({
  name, types = LOOKUP_TYPES, checks = DEFAULT_CHECKS, resolver = 'google', selectors = ['default'],
  fetchImpl, fetchPolicy = null, describe = (e) => e?.message || String(e), now = () => Date.now(),
}) {
  const startedAt = now();
  const queries = []; // what was asked, for the dig-style output
  const records = [];
  const ask = async (qname, type, via = resolver) => {
    const q = { name: qname, type, resolver: via, status: null, ad: false, ms: null, error: null };
    queries.push(q);
    const t0 = now();
    try {
      const res = await doh(qname, type, { resolver: via, fetchImpl });
      Object.assign(q, { status: res.statusName, ad: res.ad, ms: now() - t0 });
      return res;
    } catch (e) {
      Object.assign(q, { error: describe(e), ms: now() - t0 });
      throw e;
    }
  };
  const keep = (res) => { records.push(...res.answers.filter((a) => a.type !== 46).map(toRecord)); return res; };

  // Mail checks read TXT and MX even when those chips are off.
  const wanted = LOOKUP_TYPES.filter((t) => types.includes(t) || (checks.mail && (t === 'TXT' || t === 'MX')));
  const settled = await Promise.allSettled(wanted.map((t) => ask(name, t)));
  const results = {}; const recErrors = {}; let ad = false;
  wanted.forEach((t, i) => {
    const s = settled[i];
    if (s.status === 'rejected') { recErrors[t] = describe(s.reason); return; }
    const problem = dohProblem(s.value);
    if (problem) recErrors[t] = problem;
    if (s.value.ad && (t === 'A' || t === 'SOA')) ad = true;
    results[t] = s.value;
    keep(s.value);
  });
  if (wanted.length && Object.keys(recErrors).length === wanted.length) {
    throw new Error(`Every record lookup failed: ${Object.values(recErrors)[0]}`);
  }
  const of = (t) => (results[t]?.answers || []).filter((a) => a.type === TYPE_CODE[t]).map(toRecord);
  const base = {
    name, resolver, types: wanted, checks, recErrors, queries,
    a: of('A'), aaaa: of('AAAA'), cname: of('CNAME'), mx: of('MX'), ns: of('NS'), soa: of('SOA'), caa: of('CAA'),
    txtStrings: of('TXT').map((r) => r.data), txtError: recErrors.TXT || null,
  };
  const finish = (extra) => ({ ...base, ...extra, records: uniqueRecords(records), ms: now() - startedAt, at: new Date(startedAt).toISOString() });

  // A name that does not exist has no posture to check: stop after the first round.
  const answered = Object.values(results);
  if (answered.length && answered.every((r) => r.status === 3) && !Object.keys(recErrors).length) {
    return finish({ nxdomain: true, mail: null, dnssec: null, resolverChecks: null });
  }

  const [mail, dnssec, resolverChecks] = await Promise.all([
    checks.mail ? mailChecks() : null,
    checks.dnssec ? dnssecCheck() : null,
    checks.compare ? compare() : null,
  ]);
  return finish({ nxdomain: false, mail, dnssec, resolverChecks });

  async function txtQuery(qname) {
    const r = await ask(qname, 'TXT');
    const problem = dohProblem(r);
    if (problem) throw new Error(problem);
    return r.answers.filter((a) => a.type === 16).map((a) => unquote(a.data));
  }

  async function mailChecks() {
    const txtSafe = (qname) => txtQuery(qname).then(
      (strings) => { strings.forEach((data) => records.push({ name: `${qname}.`, ttl: null, cls: 'IN', type: 'TXT', data })); return { strings, error: null }; },
      (e) => ({ strings: [], error: describe(e) }),
    );
    const { txtStrings, mx } = base;
    const spfExp = recErrors.TXT ? null : await expandSpf(name, (d) => (d === name ? Promise.resolve(txtStrings) : txtQuery(d)));
    const spf = parseSpf(first(txtStrings, /^v=spf1/i));
    if (spf && spfExp) { spf.lookups = spfExp.lookups; spf.expansion = spfExp; }

    const [dmarcR, mtaR, tlsR, bimiR, ...dkimR] = await Promise.all([
      txtSafe(`_dmarc.${name}`), txtSafe(`_mta-sts.${name}`), txtSafe(`_smtp._tls.${name}`), txtSafe(`default._bimi.${name}`),
      ...selectors.map((s) => txtSafe(`${s}._domainkey.${name}`).then((r) => ({ selector: s, ...r }))),
    ]);
    const dmarcStrings = dmarcR.strings.filter((t) => /^v=DMARC1/i.test(t));

    const mtaTxt = parseMtaStsTxt(first(mtaR.strings, /^v=STSv1/i));
    let policy = null; let policyNote = null;
    if (mtaTxt) {
      if (!fetchPolicy) policyNote = 'needs proxy: the policy file at mta-sts.<domain> sends no CORS headers';
      else {
        try {
          const resp = await fetchPolicy(`https://mta-sts.${name}/.well-known/mta-sts.txt`);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          policy = parseMtaStsPolicy(await resp.text());
          if (!policy) policyNote = 'policy file is not valid MTA-STS';
        } catch (e) { policyNote = `policy file not fetched: ${describe(e)}`; }
      }
    }

    const nullMx = mx.some((r) => /^0\s+\.$/.test(r.data.trim()));
    const mxHosts = mx.map((r) => r.data.split(/\s+/)[1]?.replace(/\.$/, '')).filter(Boolean);
    const mxIps = [];
    const mxRes = await Promise.allSettled(mxHosts.slice(0, 5).map((h) => ask(h, 'A')));
    mxRes.forEach((s, i) => {
      if (s.status !== 'fulfilled') return;
      keep(s.value).answers.filter((x) => x.type === 1).forEach((x) => mxIps.push({ host: mxHosts[i], ip: x.data }));
    });

    const jobs = [];
    for (const { host, ip } of mxIps) for (const zone of DNSBL_ZONES) { const q = dnsblName(ip, zone); if (q) jobs.push({ host, ip, zone, q }); }
    const dnsbl = []; const dnsblInconclusive = []; let dnsblChecked = 0;
    const answers = await Promise.allSettled(jobs.map((j) => ask(j.q, 'A')));
    answers.forEach((s, i) => {
      const j = jobs[i];
      if (s.status === 'rejected') { dnsblInconclusive.push({ ...j, reason: describe(s.reason) }); return; }
      const problem = dohProblem(s.value);
      if (problem) { dnsblInconclusive.push({ ...j, reason: problem }); return; }
      dnsblChecked += 1;
      for (const ans of s.value.answers.filter((x) => x.type === 1)) {
        const v = interpretDnsbl(ans.data);
        if (!v) continue;
        if (v.inconclusive) dnsblInconclusive.push({ ...j, code: v.code, reason: v.reason });
        else dnsbl.push({ ...j, code: v.code });
      }
    });

    return {
      spf, dmarc: parseDmarc(dmarcStrings[0]), dmarcCount: dmarcStrings.length, dmarcError: dmarcR.error,
      dkim: dkimR.filter((r) => r.strings.length).map((r) => ({ selector: r.selector, raw: r.strings.join('') })),
      dkimErrors: dkimR.filter((r) => r.error).map((r) => ({ selector: r.selector, error: r.error })),
      dkimSelectors: selectors,
      mtaSts: mtaTxt ? { ...mtaTxt, policy, policyNote } : null, mtaStsError: mtaR.error,
      tlsRpt: parseTlsRpt(first(tlsR.strings, /^v=TLSRPTv1/i)), tlsRptError: tlsR.error,
      bimi: parseBimi(first(bimiR.strings, /^v=BIMI1/i)), bimiError: bimiR.error,
      nullMx, mxIps, dnsbl, dnsblInconclusive, dnsblChecked,
    };
  }

  async function dnssecCheck() {
    const safe = (type) => ask(name, type).then((r) => {
      const problem = dohProblem(r);
      return problem ? { error: problem } : keep(r);
    }, (e) => ({ error: describe(e) }));
    const [ds, dnskey] = await Promise.all([safe('DS'), safe('DNSKEY')]);
    if (ds.error && dnskey.error) return { state: 'error', text: `DNSSEC lookup failed: ${ds.error}`, ad: false };
    const flag = ad || !!ds.ad;
    return {
      ...dnssecVerdict({
        ad: flag,
        hasDs: !!ds.answers?.some((x) => x.type === 43),
        hasDnskey: !!dnskey.answers?.some((x) => x.type === 48),
      }),
      ad: flag,
    };
  }

  // Same question to every resolver: disagreement can mean split-horizon, geo-DNS, or tampering.
  async function compare() {
    const out = {};
    const ids = Object.keys(RESOLVERS);
    for (const t of COMPARE_TYPES) {
      const rs = await Promise.allSettled(ids.map((r) => (r === resolver && results[t] ? Promise.resolve(results[t]) : ask(name, t, r))));
      out[t] = compareResolvers(rs.map((s, i) => {
        const label = RESOLVERS[ids[i]].label;
        if (s.status === 'rejected') return { resolver: label, ok: false, error: describe(s.reason) };
        const problem = dohProblem(s.value);
        if (problem) return { resolver: label, ok: false, error: problem };
        return { resolver: label, ok: true, values: s.value.answers.filter((x) => x.type === TYPE_CODE[t]).map((x) => x.data) };
      }));
    }
    return out;
  }
}

/** One PTR query for an IPv4/IPv6 address. Throws a readable error for bad input. */
export async function reverseLookup(ip, { resolver = 'google', fetchImpl } = {}) {
  const address = String(ip || '').trim();
  const arpa = reverseName(address);
  const res = await doh(arpa, 'PTR', { resolver, fetchImpl });
  const problem = dohProblem(res);
  if (problem) throw new Error(problem);
  const answers = res.answers.filter((a) => a.type === 12).map((a) => ({ ...toRecord(a), type: 'PTR' }));
  return { ip: address, arpa, status: res.statusName, ad: res.ad, resolver, answers };
}

/** Forward-confirm a PTR name: does it resolve back to the address? (one query) */
export async function confirmForward(ptrName, ip, { resolver = 'google', fetchImpl } = {}) {
  const v6 = ip.includes(':');
  const host = ptrName.replace(/\.$/, '');
  const res = await doh(host, v6 ? 'AAAA' : 'A', { resolver, fetchImpl });
  const problem = dohProblem(res);
  if (problem) throw new Error(problem);
  const addresses = res.answers.filter((a) => a.type === (v6 ? 28 : 1)).map((a) => a.data);
  const target = reverseName(ip);
  return { host, addresses, confirmed: addresses.some((a) => reverseName(a) === target) };
}

const digData = (r) => (r.type === 'TXT' ? `"${r.data.replace(/"/g, '\\"')}"` : r.data);

/** Records as zone-file / dig answer lines. */
export function digLines(records) {
  return records.map((r) => `${r.name}\t${r.ttl ?? ''}\t${r.cls}\t${r.type}\t${digData(r)}`).join('\n');
}

/** A dig-style transcript of the record queries (rendered from the DoH JSON). */
export function digText(info) {
  const server = RESOLVERS[info.resolver];
  const out = [`; DNS Toolkit, dig-style view of DNS-over-HTTPS answers from ${server.label}`, ''];
  const own = info.queries.filter((q) => q.name === info.name && q.resolver === info.resolver && !(q.type === 'TXT' && !info.types.includes('TXT')));
  const seen = new Set();
  for (const q of own) {
    if (seen.has(q.type)) continue;
    seen.add(q.type);
    out.push(`; <<>> ${info.name} ${q.type}`);
    if (q.error) { out.push(`;; error: ${q.error}`, ''); continue; }
    const rows = info.records.filter((r) => r.type === q.type && r.name.toLowerCase() === `${info.name}.`);
    const answer = rows.length ? rows : info.records.filter((r) => r.type === q.type && ['A', 'AAAA'].includes(q.type) && info.cname.some((c) => c.data.toLowerCase() === r.name.toLowerCase()));
    out.push(`;; status: ${q.status}${q.ad ? ', flags: ad' : ''}, ANSWER: ${answer.length}, Query time: ${q.ms} msec`);
    if (answer.length) out.push(digLines(answer));
    out.push('');
  }
  out.push(`;; SERVER: ${server.url}`, `;; WHEN: ${info.at}`);
  return out.join('\n');
}
