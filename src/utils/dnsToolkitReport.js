// Markdown and JSON export of a lookup (and any subdomain results).

import { DNSBL_ZONES } from './mailDns.js';
import { mailPosture, zonePosture } from './dnsToolkitPosture.js';
import { RESOLVERS } from './dnsDoh.js';

const esc = (s) => String(s).replace(/\|/g, '\\|');

export function buildMarkdown(info, { name, found = [], tried = 0, sample = false, now = new Date().toISOString() } = {}) {
  const i = info;
  const L = [`# DNS report — ${i?.name || name}`, '', `_Generated ${now} by Skon's USB Tool — DNS Toolkit._`, ''];
  if (sample) L.push('> **EXAMPLE DATA.** These records are made up and were not resolved from any server.', '');
  if (!i) L.push('_No lookup has been run._', '');
  else {
    L.push(`Resolver: ${RESOLVERS[i.resolver].label}`, '');
    if (i.nxdomain) L.push('**NXDOMAIN: this name does not exist.**', '');
    L.push('## Records', '', '| Type | Name | Data | TTL |', '|---|---|---|---|');
    L.push(i.records.map((r) => `| ${r.type} | ${r.name} | ${esc(r.data)} | ${r.ttl ?? ''} |`).join('\n') || '| | | (none) | |', '');
    const errs = Object.entries(i.recErrors);
    if (errs.length) L.push('**Record lookup errors:** ' + errs.map(([t, m]) => `${t} (${m})`).join(', '), '');

    const verdicts = [...mailPosture(i), ...zonePosture(i)];
    if (verdicts.length) {
      L.push('## Verdicts', '', '| Check | Verdict | Detail |', '|---|---|---|');
      verdicts.forEach((v) => L.push(`| ${v.label} | ${v.state.toUpperCase()} | ${esc(v.value)} |`));
      L.push('');
    }

    const m = i.mail;
    if (m) {
      L.push('## Email authentication', '');
      L.push(`- **SPF:** ${m.spf ? `present — all = ${m.spf.all ? `${m.spf.all.qualifier}all (${m.spf.all.meaning})` : 'none'}, ${m.spf.lookups} DNS lookup(s) after expanding include/redirect${m.spf.expansion?.overLimit ? ' — OVER the 10-lookup limit' : ''}` : (i.txtError ? `unknown (TXT lookup failed: ${i.txtError})` : 'MISSING')}`);
      if (m.spf) L.push(`  - \`${m.spf.raw}\``);
      (m.spf?.expansion?.errors || []).forEach((e) => L.push(`  - ERROR: ${e}`));
      (m.spf?.expansion?.warnings || []).forEach((e) => L.push(`  - warning: ${e}`));
      if (m.spf?.expansion?.voidLookups) L.push(`  - void lookups: ${m.spf.expansion.voidLookups}`);
      const d = m.dmarc;
      L.push(`- **DMARC:** ${d ? `p=${d.policy} (${d.strength})${d.sp ? `, sp=${d.sp}` : ''}, adkim=${d.adkim}, aspf=${d.aspf}${d.pct !== 100 ? `, pct=${d.pct}` : ''}` : (m.dmarcError ? `unknown (${m.dmarcError})` : 'MISSING')}`);
      if (d) {
        L.push(`  - \`${d.raw}\``);
        if (d.rua) L.push(`  - aggregate reports (rua) → ${d.rua}`);
        if (d.ruf) L.push(`  - forensic reports (ruf) → ${d.ruf}`);
      }
      L.push(`- **DKIM (${m.dkimSelectors.join(', ') || '—'}):** ${m.dkim.length ? `${m.dkim.map((k) => k.selector).join(', ')} found` : 'not found for the selector(s) tried'}`);
      m.dkim.forEach((k) => L.push(`  - ${k.selector}: \`${k.raw}\``));
      const s = m.mtaSts;
      L.push(`- **MTA-STS:** ${s ? `TXT present (id=${s.id || '?'})${s.policy ? `, mode=${s.policy.mode}, max_age=${s.policy.maxAge}, mx=${s.policy.mx.join(' ')}` : `; ${s.policyNote}`}` : (m.mtaStsError ? `unknown (${m.mtaStsError})` : 'not published')}`);
      L.push(`- **TLS-RPT:** ${m.tlsRpt ? `present — ${m.tlsRpt.rua || 'no rua'}` : 'not published'}`);
      L.push(`- **BIMI:** ${m.bimi ? `present — logo ${m.bimi.logo || 'none'}${m.bimi.authority ? `, VMC ${m.bimi.authority}` : ''}` : 'not published'}`);
      L.push('', '## DNSBL reputation', '');
      if (!m.mxIps.length) L.push('- No mail-server IPs resolved.');
      else {
        m.mxIps.forEach((x) => L.push(`- mail server ${x.host} → ${x.ip}`));
        if (!m.dnsbl.length) L.push(`- No listings found (${m.dnsblChecked} check(s) answered; zones: ${DNSBL_ZONES.join(', ')}).`);
        m.dnsbl.forEach((x) => L.push(`- ⚠ ${x.ip} (${x.host}) listed on ${x.zone} → ${x.code}`));
        m.dnsblInconclusive.forEach((x) => L.push(`- inconclusive (${x.reason}): ${x.ip} (${x.host}) on ${x.zone}${x.code ? ` → ${x.code}` : ''}`));
      }
      L.push('');
    }

    if (i.dnssec || i.resolverChecks) {
      L.push('## DNSSEC and resolver agreement', '');
      if (i.dnssec) L.push(`- **DNSSEC:** ${i.dnssec.state} — ${i.dnssec.text}`);
      for (const [t, c] of Object.entries(i.resolverChecks || {})) {
        L.push(`- **${t} across resolvers:** ${c.comparable ? (c.agree ? 'all agree' : 'DISAGREE (may be geo-DNS/load-balancing, or tampering)') : 'not enough resolvers answered to compare'}`);
        c.groups.forEach((g) => L.push(`  - ${g.resolvers.join(', ')}: ${g.values.join(', ') || '(empty)'}`));
        c.failed.forEach((f) => L.push(`  - ${f.resolver}: error — ${f.error}`));
      }
      L.push('');
    }
  }

  L.push('## Subdomains (brute-force)', '');
  if (found.length) { L.push(`${found.length} discovered of ${tried} tried:`, ''); found.forEach((f) => L.push(`- ${f.fqdn} → ${f.data}`)); }
  else L.push(tried ? `None of ${tried} tried resolved.` : '_Not run._');
  L.push('');
  return L.join('\n');
}

export function buildJson(info, { name, found = [], tried = 0, sample = false, now = new Date().toISOString() } = {}) {
  const i = info;
  const m = i?.mail;
  return {
    generatedAt: now,
    tool: "Skon's USB Tool — DNS Toolkit",
    ...(sample ? { exampleData: true } : {}),
    domain: i?.name || name,
    resolver: i ? RESOLVERS[i.resolver].label : null,
    nxdomain: i?.nxdomain ?? null,
    records: i ? i.records.map(({ name: n, type, ttl, data }) => ({ name: n, type, ttl, data })) : null,
    errors: i?.recErrors || null,
    verdicts: i ? [...mailPosture(i), ...zonePosture(i)] : null,
    email: m ? {
      spf: m.spf ? { raw: m.spf.raw, all: m.spf.all, lookups: m.spf.lookups, voidLookups: m.spf.expansion?.voidLookups ?? null, overLimit: !!m.spf.expansion?.overLimit, errors: m.spf.expansion?.errors || [], warnings: m.spf.expansion?.warnings || [] } : null,
      dmarc: m.dmarc, dkim: m.dkim, dkimSelectorsTried: m.dkimSelectors,
      mtaSts: m.mtaSts, tlsRpt: m.tlsRpt, bimi: m.bimi,
    } : null,
    dnssec: i?.dnssec || null,
    resolverAgreement: i?.resolverChecks || null,
    mailServers: m ? { hosts: m.mxIps, dnsbl: { listed: m.dnsbl, inconclusive: m.dnsblInconclusive, answeredChecks: m.dnsblChecked } } : null,
    subdomains: { tried, found },
  };
}
