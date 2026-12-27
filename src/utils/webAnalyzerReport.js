// Web Analyzer report model: turns one response (fetched, pasted or sample) into
// the report the workbench draws, exports and compares. Pure, no network.
//
// Honesty rules: a header the browser was not allowed to read is "hidden", not
// "missing", and a report with hidden headers gets no letter grade.

import { extractTitle, extractLinks, extractResources, extractMeta, extractForms, gradeSecurityHeaders, resolveUrl } from './urlinspect.js';
import { detectTech } from './fingerprint.js';
import { analyzeSetCookies, cookieNames } from './cookies.js';
import { scanHeaders } from './webScan.js';

export const COOKIES_HIDDEN_NOTE = 'Set-Cookie is hidden by browsers; run the bundled proxy to see cookie flags.';

export const HEADER_INFO = {
  'content-security-policy': { name: 'Content-Security-Policy', what: 'Limits where scripts and other content may load from, so injected markup cannot run.', fix: "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" },
  'strict-transport-security': { name: 'Strict-Transport-Security', what: 'Tells the browser to use HTTPS only for this host from now on.', fix: 'Strict-Transport-Security: max-age=31536000; includeSubDomains' },
  'x-frame-options': { name: 'X-Frame-Options / frame-ancestors', what: 'Stops other sites putting this page in a frame and tricking clicks.', fix: "X-Frame-Options: DENY, or CSP frame-ancestors 'none'" },
  'x-content-type-options': { name: 'X-Content-Type-Options', what: 'Stops the browser guessing a different file type from the one declared.', fix: 'X-Content-Type-Options: nosniff' },
  'referrer-policy': { name: 'Referrer-Policy', what: 'Controls how much of this page address is sent to sites you link to or load from.', fix: 'Referrer-Policy: strict-origin-when-cross-origin' },
  'permissions-policy': { name: 'Permissions-Policy', what: 'Turns off browser features (camera, microphone, location) the page does not use.', fix: 'Permissions-Policy: camera=(), microphone=(), geolocation=()' },
  'cross-origin-opener-policy': { name: 'Cross-Origin-Opener-Policy', what: 'Separates this window from pages of other origins that open it or that it opens.', fix: 'Cross-Origin-Opener-Policy: same-origin' },
  'cross-origin-embedder-policy': { name: 'Cross-Origin-Embedder-Policy', what: 'Requires embedded resources to opt in, which is needed for cross-origin isolation.', fix: 'Cross-Origin-Embedder-Policy: require-corp (test first: it can block third-party files)' },
  'cross-origin-resource-policy': { name: 'Cross-Origin-Resource-Policy', what: 'Says which sites may embed this response.', fix: 'Cross-Origin-Resource-Policy: same-origin (or same-site)' },
  'subresource-integrity': { name: 'Subresource Integrity', what: 'A hash on a third-party script tag makes the browser refuse a tampered file.', fix: '<script src="..." integrity="sha384-..." crossorigin="anonymous">' },
  'mixed-content': { name: 'Mixed content', what: 'An HTTPS page that loads http:// files can be altered by anyone on the network.', fix: 'Load every subresource over https://' },
};

export const TECH_NOTES = {
  Server: 'Web server software named in the response.',
  Language: 'Server-side language or runtime.',
  Framework: 'Server-side application framework.',
  CMS: 'Content management or shop platform.',
  'JS framework': 'Client-side framework found in the markup.',
  Library: 'Client-side library loaded by the page.',
  Analytics: 'Measurement or tag-manager script.',
  'CDN / WAF': 'Content delivery network or firewall in front of the site.',
  Hosting: 'Hosting platform.',
  Generator: 'Tool named in the meta generator tag.',
};
export const TECH_HINT = { Server: 'Keep it patched and hide the version number.', Language: 'Keep the runtime on a supported release.', CMS: 'Keep the core, themes and plugins updated.', Library: 'Check the version against its security advisories.' };

export function cookieFix(warning) {
  if (/Secure flag/.test(warning) || /without Secure/.test(warning)) return 'Add ; Secure';
  if (/HttpOnly/.test(warning)) return 'Add ; HttpOnly unless a script has to read it';
  if (/SameSite/.test(warning)) return 'Add ; SameSite=Lax (or Strict)';
  return '';
}

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };

/** How the final response travelled, only as far as a browser can know it. */
export function describeTransport(finalUrl, mode) {
  if (mode === 'pasted') return { label: 'Unknown', detail: 'pasted headers', tone: 'warn' };
  if (/^http:/i.test(finalUrl)) return { label: 'None', detail: 'cleartext HTTP', tone: 'bad' };
  if (mode === 'proxy') return { label: 'HTTPS', detail: 'certificate not checked by proxy', tone: 'warn' };
  if (mode === 'sample') return { label: 'HTTPS', detail: 'example', tone: 'good' };
  return { label: 'HTTPS', detail: 'certificate accepted by browser', tone: 'good' };
}

/** Notes for each hop of a redirect chain [{ status, url }]. */
export function annotateChain(chain) {
  return (chain || []).map((hop, i) => {
    const prev = chain[i - 1];
    const notes = [];
    let tone = 'good';
    if (prev) {
      if (/^http:/i.test(prev.url) && /^https:/i.test(hop.url)) notes.push('upgraded to HTTPS');
      if (/^https:/i.test(prev.url) && /^http:/i.test(hop.url)) { notes.push('downgraded to cleartext HTTP'); tone = 'bad'; }
      if (hostOf(prev.url) !== hostOf(hop.url)) notes.push(`host changed to ${hostOf(hop.url)}`);
    } else if (/^http:/i.test(hop.url)) { notes.push('starts in cleartext'); tone = 'warn'; }
    return { ...hop, step: i + 1, note: notes.join(', '), tone };
  });
}

/** One row per link, script, stylesheet and image, with origin and problems. */
export function resourceRows(finalUrl, links, resources, sriMissing = []) {
  const page = hostOf(finalUrl);
  const noSri = new Set(sriMissing);
  const secure = /^https:/i.test(finalUrl);
  const rows = [];
  const add = (type, url) => {
    const host = hostOf(url);
    const notes = [];
    if (type === 'script' && noSri.has(url)) notes.push('no integrity hash');
    if (secure && /^http:/i.test(url)) notes.push(type === 'link' ? 'cleartext link' : 'mixed content');
    rows.push({ type, url, host, external: !!host && host !== page, notes });
  };
  links.forEach((u) => add('link', u));
  resources.scripts.forEach((u) => add('script', u));
  resources.styles.forEach((u) => add('style', u));
  resources.images.forEach((u) => add('image', u));
  return rows;
}

/** Other hosts the page loads files from (links are not loaded, so not counted). */
export function thirdPartyHosts(rows) {
  const out = new Map();
  for (const r of rows) {
    if (!r.external || r.type === 'link') continue;
    const e = out.get(r.host) || { host: r.host, script: 0, style: 0, image: 0, total: 0 };
    e[r.type] += 1; e.total += 1;
    out.set(r.host, e);
  }
  return [...out.values()].sort((a, b) => b.total - a.total || a.host.localeCompare(b.host));
}

export function headerCounts(headers) {
  const c = { pass: 0, warn: 0, fail: 0, missing: 0, hidden: 0 };
  const key = { good: 'pass', warn: 'warn', bad: 'fail', absent: 'missing', hidden: 'hidden' };
  for (const h of headers) c[key[h.status]] += 1;
  return c;
}

function scoreRows(rows) {
  const read = rows.filter((h) => h.status !== 'hidden');
  const total = read.reduce((n, h) => n + h.weight, 0);
  const earned = read.reduce((n, h) => n + (h.status === 'good' ? h.weight : h.status === 'warn' ? h.weight / 2 : 0), 0);
  const score = total ? Math.round((earned / total) * 100) : 0;
  let grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';
  const broken = read.some((h) => h.status === 'bad' && (h.header === 'content-security-policy' || h.header === 'strict-transport-security'));
  if (broken && 'AB'.includes(grade)) grade = 'C';
  return { grade, score };
}

const HIDDEN_CROSS_ORIGIN = 'Not readable: the browser hides this header from a cross-origin page. Use the bundled proxy or paste the headers.';
const HIDDEN_PROXY = 'Not reported: this proxy may replace or drop the header. Run the current bundled proxy or paste the headers.';

/**
 * Build the report.
 * input: { mode: 'direct'|'proxy'|'pasted'|'sample', target, finalUrl, status, statusText,
 *          headers: Headers, html, setCookies: string[]|null, redirects: [{status,url}]|null,
 *          timeMs, bundled (proxy reports the real CSP/CORS values), appOrigin }
 */
export function buildReport(input) {
  const { mode, target, status, statusText = '', html = '', setCookies = null, redirects = null, timeMs = null, bundled = false, appOrigin = '' } = input;
  const finalUrl = input.finalUrl || target;
  const headers = input.headers;
  const headerMap = Object.fromEntries([...headers.entries()]);

  // What could this request not see?
  const crossOrigin = mode === 'direct' && originOf(finalUrl) !== appOrigin;
  const proxyBlind = mode === 'proxy' && !bundled;
  const unseen = (name) => !(name in headerMap) && (crossOrigin || (proxyBlind && name === 'content-security-policy'));

  const graded = gradeSecurityHeaders(headers, html, { baseUrl: finalUrl });
  const rows = graded.headers.map((h) => {
    const fromHtml = h.header === 'subresource-integrity' || h.header === 'mixed-content';
    if (fromHtml) return html ? h : { ...h, status: 'hidden', reason: 'No page body to inspect (headers only).' };
    const framing = h.header === 'x-frame-options' && (headerMap['content-security-policy'] || '').includes('frame-ancestors');
    if (!framing && (unseen(h.header) || (h.header === 'x-frame-options' && !h.value && unseen('content-security-policy')))) {
      return { ...h, status: 'hidden', reason: crossOrigin ? HIDDEN_CROSS_ORIGIN : HIDDEN_PROXY };
    }
    return h;
  });
  // Body-only gaps do not stop the header grade; unreadable headers do.
  const blind = crossOrigin || rows.some((h) => h.status === 'hidden' && h.reason === HIDDEN_PROXY);
  const incomplete = blind && rows.some((h) => h.status === 'hidden' && h.header !== 'subresource-integrity' && h.header !== 'mixed-content');
  // With no body (pasted headers) the two HTML checks are left out of the score
  // instead of counting as failures.
  const grade = incomplete ? { grade: '?', score: null, headers: rows }
    : html ? { ...graded, headers: rows }
      : { ...scoreRows(rows), headers: rows };

  const links = extractLinks(html, finalUrl);
  const resources = extractResources(html, finalUrl);
  const names = setCookies ? cookieNames(setCookies) : [];
  const tech = detectTech({ headers: headerMap, html, cookieNames: names, scripts: resources.scripts });
  const cookies = setCookies ? analyzeSetCookies(setCookies) : [];
  let cookieNote = '';
  if (!setCookies) cookieNote = COOKIES_HIDDEN_NOTE;
  else if (!cookies.length) cookieNote = mode === 'pasted' ? 'The pasted response has no Set-Cookie lines.' : mode === 'proxy' ? 'The proxy reported no Set-Cookie headers.' : 'No cookies were set.';

  const passive = scanHeaders(finalUrl, headers, { status, setCookies });
  if (crossOrigin || proxyBlind) {
    passive.alerts = passive.alerts.filter((a) => {
      if (/^Missing |^No X-Frame-Options/.test(a.desc)) return !crossOrigin && !/Content-Security-Policy|X-Frame-Options/.test(a.desc);
      return !(proxyBlind && a.cwe === '942'); // CORS headers are the proxy's own
    });
  }
  passive.note = mode === 'pasted' ? 'Checked from pasted headers.'
    : mode === 'sample' ? 'Checked from the example response.'
      : `${status ? `HTTP ${status}. ` : ''}${Object.keys(headerMap).length} response header(s) readable.${crossOrigin ? ' Missing-header findings are left out because the browser hides headers cross-origin.' : ''}`;
  if (!passive.alerts.length) passive.alerts = [{ severity: 'Info', cwe: '', desc: 'No passive issues found in readable headers.' }];

  const sri = rows.find((h) => h.header === 'subresource-integrity');
  const resRows = resourceRows(finalUrl, links, resources, sri?.items || []);
  const startUrl = redirects?.[0]?.url || target;

  return {
    mode, sample: mode === 'sample', target, finalUrl, status, statusText, timeMs,
    size: html ? new TextEncoder().encode(html).length : null,
    server: headerMap.server || (crossOrigin ? null : 'not disclosed'),
    transport: describeTransport(finalUrl, mode),
    redirects: redirects || null,
    chain: annotateChain(redirects?.length ? redirects
      : startUrl !== finalUrl ? [{ status: null, url: startUrl }, { status, url: finalUrl }] : [{ status, url: finalUrl }]),
    headers: headerMap, grade, counts: headerCounts(rows), tech, cookies, cookieNote, passive,
    title: extractTitle(html), meta: extractMeta(html), links, resources, forms: extractForms(html, finalUrl),
    rows: resRows, thirdParty: thirdPartyHosts(resRows),
  };
}

const TOKEN = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]*(.*)$/;
const STATUS_LINE = /^HTTP\/[\d.]+[ \t]+(\d{3})[ \t]*(.*)$/i;

/**
 * Parse response headers pasted from `curl -i`, `curl -sIL`, `curl -v` or the
 * browser dev tools. Several blocks become a redirect chain; anything after the
 * last header block is the body. Throws with a line number on a bad line.
 * Returns { status, statusText, headers, setCookies, redirects, finalUrl, html }.
 */
export function parseRawResponse(text, url = '') {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const verbose = lines.some((l) => /^< /.test(l));
  const blocks = [];
  let block = null;
  let body = '';
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    if (verbose) {
      if (/^[>*{}]( |$)/.test(line)) continue;
      line = line.replace(/^<( |$)/, '');
    }
    const status = STATUS_LINE.exec(line);
    if (status) { block = { status: Number(status[1]), statusText: status[2].trim(), pairs: [] }; blocks.push(block); continue; }
    if (!line.trim()) {
      if (!block?.pairs.length) continue;
      const rest = lines.slice(i + 1);
      const next = rest.findIndex((l) => l.trim());
      if (next < 0) break;
      if (STATUS_LINE.test(rest[next].replace(/^< /, ''))) { block = null; continue; }
      body = rest.slice(next).join('\n');
      break;
    }
    if (/^[ \t]/.test(line) && block?.pairs.length) { block.pairs[block.pairs.length - 1][1] += ` ${line.trim()}`; continue; }
    const m = TOKEN.exec(line.trim());
    if (!m) throw new Error(`Line ${i + 1}: expected "Name: value" or an HTTP status line, got "${line.trim().slice(0, 60)}".`);
    if (!block) { block = { status: null, statusText: '', pairs: [] }; blocks.push(block); }
    block.pairs.push([m[1].toLowerCase(), m[2].trim(), i + 1]);
  }
  const last = blocks[blocks.length - 1];
  if (!last?.pairs.length) throw new Error('No header lines found. Paste the output of curl -sIL https://your-site.example.');

  const chain = [];
  const setCookies = [];
  let current = url;
  for (const b of blocks) {
    chain.push({ status: b.status, url: current || '(pasted)' });
    for (const [k, v] of b.pairs) if (k === 'set-cookie') setCookies.push(v);
    const location = b.pairs.find(([k]) => k === 'location')?.[1];
    if (b !== last && location) current = resolveUrl(current || undefined, location) || location;
  }
  const headers = new Headers();
  for (const [k, v, n] of last.pairs) {
    if (k === 'set-cookie') continue;
    try { headers.append(k, v); } catch { throw new Error(`Line ${n}: the value of ${k} has characters a header cannot hold.`); }
  }
  return {
    status: last.status, statusText: last.statusText, headers, setCookies,
    redirects: chain.length > 1 ? chain : null, finalUrl: current || '', html: body,
  };
}

export const STATUS_WORD = { good: 'PASS', warn: 'WARN', bad: 'FAIL', absent: 'MISSING', hidden: 'HIDDEN' };

/** The export object (JSON) for a report plus any path / crawl results. */
export function reportJson(r, extras = {}) {
  const out = { generatedAt: new Date().toISOString() };
  if (r) {
    Object.assign(out, {
      target: r.target, source: r.mode, sample: r.sample, status: r.status, finalUrl: r.finalUrl, sizeBytes: r.size,
      redirects: r.redirects, grade: r.grade, tech: r.tech, cookies: r.cookies, cookieNote: r.cookieNote, passive: r.passive,
      links: r.links, forms: r.forms, resources: r.resources, thirdPartyHosts: r.thirdParty,
    });
  }
  if (extras.paths) out.paths = { url: extras.paths.url, results: extras.paths.results };
  if (extras.crawler) out.crawler = { url: extras.crawler.url, pages: extras.crawler.results };
  return out;
}

export function reportMarkdown(r, extras = {}) {
  const L = [`# Web analysis — ${r?.target || extras.paths?.url || extras.crawler?.url || 'report'}`, '', `_Generated ${new Date().toISOString()} by Skon's USB Tool — Web Analyzer._`, ''];
  if (r?.sample) L.push('> **SAMPLE DATA.** This report was built from a made-up example response, not from a live site.', '');
  if (r?.mode === 'pasted') L.push('> Built from response headers pasted by the user; nothing was fetched.', '');
  if (r) {
    L.push('## Summary', '', `- **Status:** ${r.status ?? 'unknown'} ${r.statusText}`.trimEnd() + (r.size !== null ? ` · ${(r.size / 1024).toFixed(1)} KB` : '') + (r.timeMs !== null ? ` · ${r.timeMs} ms` : ''));
    L.push(`- **Final URL:** ${r.finalUrl}`, `- **Server:** ${r.server || 'hidden'}`, `- **TLS:** ${r.transport.label} (${r.transport.detail})`);
    if (r.title) L.push(`- **Title:** ${r.title}`);
    if (r.redirects?.length) L.push(`- **Redirect chain:** ${r.redirects.map((h) => `${h.status ?? '?'} ${h.url}`).join(' → ')}`);
    L.push('', `## Security headers — grade ${r.grade.grade}${r.grade.score === null ? ' (not graded: headers hidden from the browser)' : ` (${r.grade.score}/100)`}`, '');
    r.grade.headers.forEach((h) => {
      L.push(`- **${STATUS_WORD[h.status]}** ${h.header}${h.value ? `: \`${h.value}\`` : ''} — ${h.reason}`);
      if (h.status !== 'good' && h.status !== 'hidden') L.push(`  - Fix: \`${HEADER_INFO[h.header].fix}\``);
    });
    L.push('', '## Findings', '');
    r.passive.alerts.forEach((a) => L.push(`- **${a.severity}**${a.cwe ? ` (CWE-${a.cwe})` : ''} — ${a.desc}${a.fix ? ` Fix: ${a.fix}` : ''}`));
    L.push('', '## Cookies', '');
    if (r.cookies.length) r.cookies.forEach((c) => { L.push(`- \`${c.name}\` — Secure ${c.secure ? 'yes' : 'NO'} · HttpOnly ${c.httpOnly ? 'yes' : 'NO'} · SameSite ${c.sameSite || 'NONE SET'}`); c.warnings.forEach((w) => L.push(`  - ${w} ${cookieFix(w)}`.trimEnd())); });
    else L.push(r.cookieNote);
    L.push('', '## Technology', '');
    if (r.tech.length) r.tech.forEach((t) => L.push(`- **${t.name}** (${t.category}) — \`${t.evidence}\``)); else L.push('_No technologies matched._');
    L.push('', '## Links and resources', '', `- Links: ${r.links.length}`, `- Scripts: ${r.resources.scripts.length}`, `- Stylesheets: ${r.resources.styles.length}`, `- Images: ${r.resources.images.length}`);
    if (r.thirdParty.length) { L.push('', '### Third-party hosts', ''); r.thirdParty.forEach((t) => L.push(`- ${t.host} — ${t.total} file(s)`)); }
    if (r.forms.length) { L.push('', '### Forms', ''); r.forms.forEach((f) => L.push(`- ${f.method} ${f.action} — ${f.inputs.map((i) => `${i.name || '—'}:${i.type}`).join(', ') || 'no inputs'}`)); }
    L.push('');
  } else L.push('_No page analysis has been run._', '');
  if (extras.paths) L.push('## Path Prober', '', extras.paths.markdown || '_No findings._', '');
  if (extras.crawler) L.push('## Crawler', '', extras.crawler.markdown || '_No pages._', '');
  return L.join('\n');
}

/** Read an earlier JSON export for comparison. Throws a readable message. */
export function parsePreviousReport(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
  if (!Array.isArray(data?.grade?.headers)) throw new Error('This file is not a Web Analyzer JSON export (no grade.headers list).');
  return data;
}

const delta = (before, after) => ({
  added: after.filter((x) => !before.includes(x)),
  removed: before.filter((x) => !after.includes(x)),
});

/** What changed between an earlier export and the report on screen. */
export function diffReports(prev, cur) {
  const before = new Map(prev.grade.headers.map((h) => [h.header, h]));
  const headers = cur.grade.headers
    .map((h) => ({ header: h.header, from: before.get(h.header), to: h }))
    .filter((d) => !d.from || d.from.status !== d.to.status || (d.from.value ?? null) !== (d.to.value ?? null));
  const names = (list, key) => (Array.isArray(list) ? list.map((x) => x[key]) : []);
  return {
    target: prev.target || '', generatedAt: prev.generatedAt || '',
    grade: [prev.grade.grade, cur.grade.grade], score: [prev.grade.score, cur.grade.score], headers,
    cookies: delta(names(prev.cookies, 'name'), names(cur.cookies, 'name')),
    tech: delta(names(prev.tech, 'name'), names(cur.tech, 'name')),
    hosts: delta(names(prev.thirdPartyHosts, 'host'), names(cur.thirdParty, 'host')),
  };
}
