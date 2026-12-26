// Lookup desk helpers for the OSINT API Clients tool: what did the user type,
// which single request does each source get for it, and how to turn each reply
// into rows. Hosts and domains only; there is deliberately no person lookup.

import { proxiedFetch, describeNetworkError, isProxyEnabled } from './netClient';
import { buildShodanUrl, parseShodanResponse, toRelayUrl, looksJson, redactKey } from './shodan';

/* ----------------------------------------------------------- transport ---- */

// How requests reach Shodan. 'auto' (default): the site's own /api/shodan relay
// (worker/index.js on the deployed site, Vite's proxy in dev), falling back to
// the Proxy bar / direct fetch when the relay is not served on this host.
// 'manual': always the Proxy bar (or direct when it is empty), like other tools.
const TRANSPORT_KEY = 'skon.osint.shodanTransport';
export const getTransport = () => { try { return localStorage.getItem(TRANSPORT_KEY) === 'manual' ? 'manual' : 'auto'; } catch { return 'auto'; } };
export const setTransport = (v) => { try { v === 'manual' ? localStorage.setItem(TRANSPORT_KEY, 'manual') : localStorage.removeItem(TRANSPORT_KEY); } catch { /* ignore */ } };
export const ROUTE_LABEL = { relay: 'via site relay', proxy: 'via proxy', direct: 'direct' };

/**
 * Perform a Shodan request and return { resp, text, route, relayMissing }.
 * In 'auto' mode the relay is tried first; a 404 with a non-JSON body (static
 * host without the Worker, dev server without the proxy) or a network error
 * means "no relay here", and the request falls through to proxiedFetch.
 */
export async function shodanFetch(url) {
  let relayMissing = false;
  if (getTransport() === 'auto') {
    const rel = toRelayUrl(url);
    if (rel) {
      try {
        const resp = await fetch(rel, { headers: { accept: 'application/json' } });
        const text = await resp.text();
        if (!(resp.status === 404 && !looksJson(text))) return { resp, text, route: 'relay', relayMissing };
      } catch { /* relay unreachable; fall back */ }
      relayMissing = true;
    }
  }
  const resp = await proxiedFetch(url);
  const text = await resp.text();
  return { resp, text, route: isProxyEnabled() ? 'proxy' : 'direct', relayMissing };
}

/** Remove API keys from anything that is shown, logged or exported. */
export function scrubSecrets(text, keys = []) {
  let out = redactKey(String(text ?? '')).replace(/([?&]apikey=)[^&\s"']*/g, '$1••••');
  for (const k of keys) if (k && k.length >= 4) out = out.split(k).join('••••');
  return out;
}

/* ----------------------------------------------------------- detection ---- */

export const TYPE_LABEL = { ipv4: 'IPv4', ipv6: 'IPv6', domain: 'Domain', url: 'URL' };

/** Undo the usual defanging of indicators: hxxp, [.], (.), [:]. */
export const refang = (s) => String(s || '').trim()
  .replace(/^hxxp/i, 'http')
  .replace(/\[\.\]|\(\.\)|\{\.\}|\[dot\]/gi, '.')
  .replace(/\[:\]/g, ':')
  .replace(/\[:\/\/\]/g, '://');

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

export const isIpv4 = (s) => IPV4.test(s);
export function isIpv6(s) {
  if (!/^[0-9a-f:.]+$/i.test(s) || !s.includes(':')) return false;
  try { new URL(`http://[${s}]/`); return true; } catch { return false; }
}

/** Addresses and names that public data sources know nothing about. */
export function isPrivateHost(host) {
  const h = String(host).toLowerCase();
  if (isIpv4(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(':')) return h === '::1' || h === '::' || /^(fe[89ab]|f[cd]|ff)/.test(h);
  return h === 'localhost' || /\.(local|localhost|internal|lan|home\.arpa)$/.test(h) || !h.includes('.');
}

/**
 * Classify the query bar text.
 * Returns { ok, type, value, host, hostType, note } or { ok: false, error }.
 */
export function detectTarget(input) {
  const s = refang(input);
  if (!s) return { ok: false, error: '' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  if (!hasScheme && s.includes('@') && !s.includes('/')) {
    return { ok: false, error: 'That looks like an email address. This desk looks up hosts, domains and URLs, not people.' };
  }
  if (/\s/.test(s)) return { ok: false, error: `Remove the space at position ${s.search(/\s/) + 1}: enter one IP, domain or URL.` };
  const done = (type, value, host, hostType) => {
    if (isPrivateHost(host)) return { ok: false, error: `${host} is a private or local address. Public sources have no data about it, so nothing is sent.` };
    return { ok: true, type, value, host, hostType, note: s !== String(input).trim() ? 'refanged' : '' };
  };
  if (isIpv4(s)) return done('ipv4', s, s, 'ipv4');
  if (isIpv6(s)) return done('ipv6', s.toLowerCase(), s.toLowerCase(), 'ipv6');
  if (/^[\d.]+\/\d{1,2}$/.test(s) || /^[0-9a-f:]+\/\d{1,3}$/i.test(s)) {
    return { ok: false, error: 'That is a network range. Use the Shodan console (net: filter) for ranges.' };
  }
  if (/^\d+(\.\d+)+$/.test(s)) return { ok: false, error: `"${s}" is not a valid IPv4 address (four numbers, 0 to 255, no leading zeros).` };

  if (hasScheme || /[/?#]/.test(s)) {
    if (hasScheme && !/^https?:\/\//i.test(s)) return { ok: false, error: 'Only http and https URLs can be looked up.' };
    let u;
    try { u = new URL(hasScheme ? s : `http://${s}`); } catch { return { ok: false, error: 'That URL cannot be parsed.' }; }
    const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const hostType = isIpv4(host) ? 'ipv4' : isIpv6(host) ? 'ipv6' : DOMAIN.test(host) ? 'domain' : null;
    if (!hostType && !isPrivateHost(host)) return { ok: false, error: `"${host}" is not a valid host name.` };
    // Credentials and fragments are never sent to a third party.
    u.username = ''; u.password = ''; u.hash = '';
    return done('url', u.href, host, hostType);
  }
  let host = s.toLowerCase().replace(/\.$/, '');
  if (/[^\x00-\x7f]/.test(host)) { try { host = new URL(`http://${host}`).hostname; } catch { /* reported below */ } }
  if (DOMAIN.test(host)) return done('domain', host, host, 'domain');
  if (isPrivateHost(host) && /^[a-z0-9-]+$/.test(host)) return done('domain', host, host, 'domain');
  return { ok: false, error: `"${s}" is not an IP address, domain or URL.` };
}

/* ------------------------------------------------------------- planning --- */

export const HT_ENDPOINTS = [
  { id: 'dnslookup', label: 'DNS lookup' },
  { id: 'reverseiplookup', label: 'Reverse IP' },
  { id: 'hostsearch', label: 'Host search' },
  { id: 'aslookup', label: 'AS lookup' },
  { id: 'httpheaders', label: 'HTTP headers', touches: true },
  { id: 'pagelinks', label: 'Page links', touches: true },
];
export const htLabel = (id) => HT_ENDPOINTS.find((e) => e.id === id)?.label || id;

const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function urlscanQuery(target) {
  if (target.type === 'domain') return `domain:${target.value}`;
  if (target.type === 'url') return `page.url:"${esc(target.value)}"`;
  return `page.ip:"${esc(target.value)}"`;
}

/** One request per source for a target. `skip` says why a source gets none. */
export function planLookup(target, { shodanKey = false, domainRecords = false, htEndpoint = 'auto' } = {}) {
  const ip = target.hostType === 'ipv4' || target.hostType === 'ipv6';
  let shodan;
  if (ip && shodanKey) shodan = { kind: 'host', params: { ip: target.host }, label: 'Host info (free)' };
  else if (target.hostType === 'ipv4') shodan = { kind: 'internetdb', params: { ip: target.host }, label: 'InternetDB (keyless)' };
  else if (!shodanKey) shodan = { skip: ip ? 'InternetDB covers IPv4 only. Save a Shodan key to look up this address.' : 'A Shodan API key is needed for domain lookups.' };
  else if (domainRecords) shodan = { kind: 'dnsDomain', params: { domain: target.host }, label: 'Domain records (1 query credit)' };
  else shodan = { kind: 'dnsResolve', params: { hostnames: target.host }, label: 'DNS resolve (free)' };

  const endpoint = htEndpoint !== 'auto' ? htEndpoint : ip ? 'aslookup' : 'dnslookup';
  return {
    shodan,
    urlscan: { query: urlscanQuery(target), label: 'Search past scans' },
    hackertarget: { endpoint, q: endpoint === 'httpheaders' || endpoint === 'pagelinks' ? target.value : target.host, label: htLabel(endpoint) },
  };
}

/* -------------------------------------------------------------- parsers --- */

const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const day = (v) => String(v || '').slice(0, 10);

export function parseShodanHost(d) {
  const banners = list(d?.data).map((b) => ({
    port: b.port,
    transport: b.transport || 'tcp',
    service: b._shodan?.module || '',
    product: [b.product, b.version].filter(Boolean).join(' ') || b.http?.server || '',
    title: b.http?.title || '',
    banner: String(b.data || '').trim(),
    cert: b.ssl?.cert?.subject?.CN || '',
    seen: day(b.timestamp),
  })).sort((a, b) => a.port - b.port);
  const vulns = d?.vulns ? (Array.isArray(d.vulns) ? d.vulns : Object.keys(d.vulns)) : [];
  return {
    kind: 'host',
    ip: d?.ip_str || '',
    org: d?.org || '', isp: d?.isp || '', asn: d?.asn || '', os: d?.os || '',
    location: [d?.city, d?.country_name].filter(Boolean).join(', '),
    hostnames: list(d?.hostnames), domains: list(d?.domains), tags: list(d?.tags), cpes: [],
    ports: list(d?.ports).length ? [...d.ports].sort((a, b) => a - b) : [...new Set(banners.map((b) => b.port))],
    vulns, banners, updated: day(d?.last_update), records: [],
  };
}

const blankHost = { ip: '', org: '', isp: '', asn: '', os: '', location: '', hostnames: [], domains: [], tags: [], cpes: [], ports: [], vulns: [], banners: [], updated: '', records: [] };

export function parseInternetDb(d) {
  const ports = [...list(d?.ports)].sort((a, b) => a - b);
  return {
    ...blankHost, kind: 'internetdb', ip: d?.ip || '', ports, vulns: list(d?.vulns), tags: list(d?.tags), cpes: list(d?.cpes), hostnames: list(d?.hostnames),
    banners: ports.map((port) => ({ port, transport: '', service: '', product: '', title: '', banner: '', cert: '', seen: '' })),
  };
}

export function parseShodanResolve(d) {
  return { ...blankHost, kind: 'dns', records: Object.entries(d || {}).map(([name, value]) => ({ name, type: 'A', value: value || '(no answer)', seen: '' })) };
}

export function parseShodanDomain(d) {
  return {
    ...blankHost, kind: 'dns', tags: list(d?.tags),
    hostnames: list(d?.subdomains).map((s) => `${s}.${d.domain}`),
    records: list(d?.data).map((r) => ({ name: `${r.subdomain ? `${r.subdomain}.` : ''}${d.domain}`, type: r.type, value: r.value, seen: day(r.last_seen) })),
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isScanId = (s) => UUID.test(String(s || ''));
export const urlscanLinks = (id) => (isScanId(id)
  ? { report: `https://urlscan.io/result/${id}/`, screenshot: `https://urlscan.io/screenshots/${id}.png` }
  : { report: '', screenshot: '' });

export function parseUrlscanSearch(d) {
  const scans = list(d?.results).slice(0, 100).map((r) => ({
    id: r._id || r.task?.uuid || '',
    url: r.page?.url || r.task?.url || '',
    title: r.page?.title || '',
    ip: r.page?.ip || '',
    server: r.page?.server || '',
    asn: [r.page?.asn, r.page?.asnname].filter(Boolean).join(' '),
    country: r.page?.country || '',
    status: r.page?.status || '',
    time: day(r.task?.time),
  }));
  return { total: d?.total ?? scans.length, scans };
}

export function parseUrlscanResult(d) {
  const v = d?.verdicts?.overall || {};
  const verdict = v.malicious ? 'malicious' : v.score > 0 ? 'suspicious' : d?.verdicts ? 'no detection' : 'unknown';
  return {
    verdict,
    score: v.score ?? null,
    categories: list(v.categories),
    brands: list(v.brands).map((b) => (typeof b === 'string' ? b : b?.name)).filter(Boolean),
    domains: list(d?.lists?.domains),
    ips: list(d?.lists?.ips),
    requests: d?.data?.requests?.length ?? d?.stats?.requests ?? null,
    title: d?.page?.title || '',
  };
}

const HT_ERROR = /^\s*(error\b|api count exceeded|invalid (api ?key|input)|too many requests)/i;
const csvLine = (line) => [...line.matchAll(/"((?:[^"]|"")*)"|([^,]+)/g)].map((m) => (m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]));

/**
 * HackerTarget answers in plain text and reports errors with HTTP 200, so the
 * text itself has to be checked before it is treated as data.
 */
export function parseHackerTarget(endpoint, text, status = 200) {
  const body = String(text ?? '').trim();
  if (status === 429 || /^api count exceeded/i.test(body)) return { error: `HackerTarget quota reached: ${body.slice(0, 120) || 'HTTP 429'}. Wait, or save a membership key.` };
  if (status >= 400) return { error: `HTTP ${status} from HackerTarget.` };
  if (/^<(!doctype|html)/i.test(body)) return { error: 'The reply is an HTML page, not HackerTarget data (proxy error or block page).' };
  if (HT_ERROR.test(body)) return { error: `HackerTarget: ${body.split('\n')[0].slice(0, 160)}` };
  if (!body || /^no (dns )?[\w ]*records? (found)?/i.test(body)) return { columns: [], rows: [], message: body || 'Empty reply.' };
  const lines = body.split(/\r?\n/).filter((l) => l.trim());
  const table = (columns, rows) => ({ columns, rows, message: '' });
  const split = (line, sep) => { const i = line.indexOf(sep); return i < 0 ? ['', line.trim()] : [line.slice(0, i).trim(), line.slice(i + sep.length).trim()]; };
  if (endpoint === 'dnslookup') return table(['Type', 'Value'], lines.map((l) => split(l, ':')));
  if (endpoint === 'hostsearch') return table(['Host', 'IP'], lines.map((l) => split(l.replace(/^([^,]+),/, '$1\u0000'), '\u0000')));
  if (endpoint === 'aslookup') return table(['IP', 'ASN', 'Prefix', 'Organisation'], lines.map((l) => { const c = csvLine(l); return [c[0] || '', c[1] || '', c[2] || '', c.slice(3).join(', ')]; }));
  if (endpoint === 'httpheaders') return table(['Header', 'Value'], lines.map((l) => split(l, ':')));
  return table([endpoint === 'reverseiplookup' ? 'Host name' : 'Link'], lines.map((l) => [l.trim()]));
}

/* -------------------------------------------------------------- running --- */

const fail = (error, extra = {}) => ({ status: 'error', error, ...extra });

async function runShodan(step, key) {
  if (step.kind === 'internetdb') {
    const resp = await proxiedFetch(`https://internetdb.shodan.io/${encodeURIComponent(step.params.ip)}`);
    const text = await resp.text();
    const route = isProxyEnabled() ? 'proxy' : 'direct';
    if (resp.status === 404 && looksJson(text)) return { status: 'empty', message: 'InternetDB has no data for this address.', http: 404, route, raw: JSON.parse(text) };
    const r = parseShodanResponse(resp.status, text);
    if (!r.ok) return fail(r.error, { http: resp.status, route });
    return { status: 'ok', http: resp.status, route, raw: r.data, data: parseInternetDb(r.data) };
  }
  const got = await shodanFetch(buildShodanUrl(step.kind, step.params, key));
  const r = parseShodanResponse(got.resp.status, got.text);
  const meta = { http: got.resp.status, route: got.route };
  if (!r.ok) return got.resp.status === 404 && r.data ? { status: 'empty', message: r.error, raw: r.data, ...meta } : fail(r.error, meta);
  const parse = { host: parseShodanHost, dnsResolve: parseShodanResolve, dnsDomain: parseShodanDomain }[step.kind];
  return { status: 'ok', raw: r.data, data: parse(r.data), ...meta };
}

/**
 * urlscan.io GET with the optional API-Key header. A custom header needs a CORS
 * preflight, so a direct request that fails with the key is repeated without it.
 */
async function urlscanGet(url, key) {
  let resp;
  let keySent = !!key;
  try {
    resp = await proxiedFetch(url, key ? { headers: { 'API-Key': key } } : undefined);
  } catch (e) {
    if (!key || isProxyEnabled()) throw e;
    resp = await proxiedFetch(url);
    keySent = false;
  }
  const meta = { http: resp.status, route: isProxyEnabled() ? 'proxy' : 'direct', keySent };
  if (resp.status === 429) {
    const wait = resp.headers?.get?.('x-rate-limit-reset-after');
    return fail(`urlscan.io rate limit reached (HTTP 429)${wait ? `; try again in ${wait} s` : '; wait and try again'}.`, meta);
  }
  let data = null;
  try { data = await resp.json(); } catch { /* handled below */ }
  if (!resp.ok) return fail(`urlscan.io HTTP ${resp.status}${data?.message ? `: ${data.message}` : ''}.`, meta);
  if (!data || typeof data !== 'object') return fail('urlscan.io returned something that is not JSON (proxy error or block page).', meta);
  return { status: 'ok', raw: data, remaining: resp.headers?.get?.('x-rate-limit-remaining') || '', ...meta };
}

async function runUrlscan(step, key) {
  const r = await urlscanGet(`https://urlscan.io/api/v1/search/?q=${encodeURIComponent(step.query)}`, key);
  if (r.status !== 'ok') return r;
  if (!Array.isArray(r.raw.results)) return fail(`urlscan.io: ${r.raw.message || 'unexpected reply'}.`, { http: r.http, route: r.route });
  const data = parseUrlscanSearch(r.raw);
  return { ...r, data, status: data.scans.length ? 'ok' : 'empty', message: data.scans.length ? '' : 'No scans match this query.' };
}

async function runHackerTarget(step, key) {
  const url = `https://api.hackertarget.com/${step.endpoint}/?q=${encodeURIComponent(step.q)}${key ? `&apikey=${encodeURIComponent(key)}` : ''}`;
  const resp = await proxiedFetch(url);
  const text = await resp.text();
  const meta = { http: resp.status, route: isProxyEnabled() ? 'proxy' : 'direct', raw: text };
  const data = parseHackerTarget(step.endpoint, text, resp.status);
  if (data.error) return fail(data.error, meta);
  return { ...meta, data: { ...data, endpoint: step.endpoint }, status: data.rows.length ? 'ok' : 'empty', message: data.message };
}

/** Run one source. Never throws; errors come back as { status: 'error' }. */
export async function runSource(source, step, key = '') {
  if (!step || step.skip) return { status: 'skipped', message: step?.skip || '' };
  const t0 = Date.now();
  const run = { shodan: runShodan, urlscan: runUrlscan, hackertarget: runHackerTarget }[source];
  let out;
  try { out = await run(step, key); } catch (e) { out = fail(describeNetworkError(e)); }
  if (out.error) out.error = scrubSecrets(out.error, [key]);
  return { ...out, ms: Date.now() - t0, step };
}

export async function fetchScanDetail(id, key = '') {
  if (!isScanId(id)) return fail('That scan has no usable id.');
  try {
    const r = await urlscanGet(`https://urlscan.io/api/v1/result/${id}/`, key);
    return r.status === 'ok' ? { ...r, data: parseUrlscanResult(r.raw) } : r;
  } catch (e) { return fail(scrubSecrets(describeNetworkError(e), [key])); }
}

/* ------------------------------------------------------------- snapshots -- */

// A snapshot is the ports and CVEs of one host, saved on request so a later
// lookup can show what changed. Stored in this browser only.
const SNAP_KEY = 'skon.osint.snapshots';
const loadSnapshots = () => { try { return JSON.parse(localStorage.getItem(SNAP_KEY)) || {}; } catch { return {}; } };
export const getSnapshot = (host) => loadSnapshots()[host] || null;
export function saveSnapshot(host, data, at = new Date().toISOString()) {
  const snap = { at, ports: data.ports, vulns: data.vulns, source: data.kind };
  try { localStorage.setItem(SNAP_KEY, JSON.stringify({ ...loadSnapshots(), [host]: snap })); } catch { return null; }
  return snap;
}

export function diffSnapshot(prev, data) {
  const diff = (a, b) => b.filter((x) => !a.includes(x));
  return {
    newPorts: diff(prev.ports, data.ports), gonePorts: diff(data.ports, prev.ports),
    newVulns: diff(prev.vulns, data.vulns), goneVulns: diff(data.vulns, prev.vulns),
  };
}

/* --------------------------------------------------------- summary/report - */

export function summarize(results, details = {}) {
  const host = results.shodan?.data;
  const scans = results.urlscan?.data;
  const ht = results.hackertarget?.data;
  const verdicts = Object.values(details).map((d) => d?.data?.verdict).filter(Boolean);
  const asRow = ht?.endpoint === 'aslookup' ? ht.rows[0] : null;
  return {
    ports: host && host.kind !== 'dns' ? host.ports.length : null,
    vulns: host && host.kind !== 'dns' ? host.vulns.length : null,
    scans: scans ? scans.total : null,
    malicious: verdicts.length ? verdicts.filter((v) => v === 'malicious').length : null,
    checked: verdicts.length,
    asn: host?.asn || asRow?.[1] || scans?.scans.find((s) => s.asn)?.asn.split(' ')[0] || '',
    org: host?.org || asRow?.[3] || '',
    location: host?.location || '',
  };
}

export function buildReport({ target, results, details = {}, sample = false, at = new Date().toISOString(), keys = [] }) {
  const sources = {};
  for (const [id, r] of Object.entries(results)) {
    sources[id] = { status: r.status, request: r.step?.label || '', http: r.http ?? null, error: r.error || r.message || '', data: r.data || null };
  }
  const report = {
    tool: 'INTEL-DESK', sample, generatedAt: at, target: target?.value || '', type: target?.type || '',
    summary: summarize(results, details), sources,
    scanDetails: Object.fromEntries(Object.entries(details).filter(([, d]) => d?.data).map(([id, d]) => [id, d.data])),
  };
  return JSON.parse(scrubSecrets(JSON.stringify(report), keys));
}

const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const mdTable = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)];

export function reportToMarkdown(rep) {
  const out = [`# Lookup: ${rep.target}`, '', `Generated ${rep.generatedAt}${rep.sample ? ' from SAMPLE DATA (not a real lookup)' : ''}.`];
  const { shodan, urlscan, hackertarget } = rep.sources;
  const section = (title, r, body) => {
    if (!r) return;
    out.push('', `## ${title}`, '');
    if (!r.data || (r.status !== 'ok' && r.status !== 'empty')) out.push(`${r.status}: ${r.error}`);
    else body(r.data);
  };
  section('Shodan', shodan, (d) => {
    if (d.kind === 'dns') { out.push(...mdTable(['Name', 'Type', 'Value'], d.records.map((x) => [x.name, x.type, x.value]))); return; }
    out.push(`Ports: ${d.ports.join(', ') || 'none'}`, `CVEs: ${d.vulns.join(', ') || 'none listed'}`, '');
    out.push(...mdTable(['Port', 'Service', 'Product', 'Title'], d.banners.map((b) => [`${b.port}${b.transport ? `/${b.transport}` : ''}`, b.service, b.product, b.title])));
  });
  section('urlscan.io', urlscan, (d) => {
    out.push(`${d.total} scan(s).`, '', ...mdTable(['Date', 'URL', 'IP', 'Verdict', 'Report'], d.scans.map((s) => [s.time, s.url, s.ip, rep.scanDetails[s.id]?.verdict || 'not checked', urlscanLinks(s.id).report])));
  });
  section('HackerTarget', hackertarget, (d) => {
    if (d.rows.length) out.push(...mdTable(d.columns, d.rows)); else out.push(d.message);
  });
  return `${out.join('\n')}\n`;
}
