// Pure helpers for the crt.sh Certificate Transparency subdomain finder.
// The component fetches https://crt.sh/?q=%.<domain>&output=json (through the
// proxy, since crt.sh does not send CORS headers); these helpers turn that JSON
// into a clean, de-duplicated host list.

/**
 * Extract unique hostnames from crt.sh JSON rows for a base domain.
 * Each row has `name_value` which may contain several newline-separated names
 * and wildcards. Returns a sorted array of { host, wildcard } and ignores names
 * outside the base domain.
 */
export function extractSubdomains(rows, baseDomain) {
  const base = String(baseDomain || '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const set = new Map();
  const consider = (raw) => {
    let host = String(raw).trim().toLowerCase().replace(/\.+$/, '');
    if (!host) return;
    const wildcard = host.startsWith('*.');
    if (wildcard) host = host.slice(2);
    if (!host) return;
    if (base && host !== base && !host.endsWith(`.${base}`)) return; // keep in-scope only
    const prev = set.get(host);
    set.set(host, { host, wildcard: wildcard || (prev?.wildcard ?? false) });
  };
  for (const row of Array.isArray(rows) ? rows : []) {
    const nv = row?.name_value ?? row?.common_name ?? '';
    String(nv).split(/\n+/).forEach(consider);
    if (row?.common_name) consider(row.common_name);
  }
  return Array.from(set.values()).sort((a, b) => a.host.localeCompare(b.host));
}

/** Build the crt.sh query URL for a base domain. */
export function crtShUrl(baseDomain, { excludeExpired = false, dedupe = false } = {}) {
  const base = String(baseDomain || '').trim().replace(/^\*?\.+/, '');
  return `https://crt.sh/?q=${encodeURIComponent('%.' + base)}&output=json${excludeExpired ? '&exclude=expired' : ''}${dedupe ? '&deduplicate=Y' : ''}`;
}

/**
 * Turn what was typed (a domain, a URL, `*.domain`, host:port) into the base
 * domain to query, in ASCII (punycode) form. -> { domain } or { error }.
 */
export function normalizeDomain(input) {
  let s = String(input || '').trim();
  if (!s) return { error: 'Type a domain, for example example.com.' };
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[/?#].*$/, '').replace(/^[^@]*@/, '').replace(/:\d*$/, '');
  s = s.replace(/^(\*\.|\.)+/, '').replace(/\.+$/, '');
  try { if (!/[\s%]/.test(s)) s = new URL(`http://${s}`).hostname; } catch { /* rejected below */ }
  s = s.toLowerCase();
  if (s.length > 253 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return { error: `"${String(input).trim().slice(0, 80)}" is not a domain name. Use a form like example.com.` };
  return { domain: s };
}

/** Same-origin Worker route (and Vite dev proxy) that relays crt.sh. */
export function crtShRelayUrl(baseDomain, { excludeExpired = false, dedupe = false } = {}) {
  const base = String(baseDomain || '').trim().replace(/^\*?\.+/, '');
  const p = new URLSearchParams({ q: `%.${base}`, output: 'json' });
  if (excludeExpired) p.set('exclude', 'expired');
  if (dedupe) p.set('deduplicate', 'Y');
  return `/api/crtsh?${p.toString()}`;
}

const parseTs = (s) => {
  if (!s) return NaN;
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${s}Z`);
  return t;
};
const iso = (s) => { const t = parseTs(s); return Number.isNaN(t) ? '' : new Date(t).toISOString(); };

/** Short issuer label: the O= (or CN=) value out of a DN string. */
export function issuerLabel(issuerName) {
  const s = String(issuerName || '');
  // Values that contain a comma are quoted: O="Cloudflare, Inc."
  const rdn = (key) => {
    const m = new RegExp(`(?:^|,\\s*)${key}=(?:"((?:[^"]|"")*)"|([^,]+))`).exec(s);
    return (m?.[1]?.replace(/""/g, '"') ?? m?.[2])?.trim();
  };
  return rdn('O') || rdn('CN') || s || 'unknown';
}

/**
 * Per-host certificate metadata from crt.sh rows. Within the base domain, for
 * each host the most recently logged certificate wins. `now` is injectable.
 * -> [{ host, wildcard, issuer, issuerName, notBefore, notAfter, loggedAt, certId, serial, expired, daysLeft }]
 */
export function extractCerts(rows, baseDomain, now = Date.now()) {
  const base = String(baseDomain || '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const map = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const names = new Set(String(row?.name_value ?? '').split(/\n+/));
    if (row?.common_name) names.add(row.common_name);
    const logged = parseTs(row?.entry_timestamp);
    const rank = Number.isNaN(logged) ? -Infinity : logged;
    const id = Number(row?.id) || 0;
    for (const raw of names) {
      let host = String(raw).trim().toLowerCase().replace(/\.+$/, '');
      if (!host || /[@\s]/.test(host)) continue; // e-mail and organisation identities are not hosts
      const wildcard = host.startsWith('*.');
      if (wildcard) host = host.slice(2);
      if (!host) continue;
      if (base && host !== base && !host.endsWith(`.${base}`)) continue;
      const prev = map.get(host);
      const sawWildcard = wildcard || prev?.wildcard || false;
      if (prev && (rank < prev._rank || (rank === prev._rank && id <= prev._id))) { prev.wildcard = sawWildcard; continue; }
      const na = parseTs(row?.not_after);
      map.set(host, {
        host, wildcard: sawWildcard,
        issuer: issuerLabel(row?.issuer_name), issuerName: row?.issuer_name || '',
        notBefore: iso(row?.not_before), notAfter: iso(row?.not_after), loggedAt: iso(row?.entry_timestamp),
        certId: row?.id ?? null, serial: row?.serial_number || '',
        expired: Number.isNaN(na) ? false : na < now,
        daysLeft: Number.isNaN(na) ? null : Math.floor((na - now) / 86400000),
        _rank: rank, _id: id,
      });
    }
  }
  return Array.from(map.values())
    .map(({ _rank, _id, ...r }) => r)
    .sort((a, b) => a.host.localeCompare(b.host));
}

/** Count certificate rows per issuer, most common first. -> [{ issuer, count }] */
export function issuerSummary(rows) {
  const c = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const k = issuerLabel(row?.issuer_name);
    c.set(k, (c.get(k) || 0) + 1);
  }
  return Array.from(c, ([issuer, count]) => ({ issuer, count })).sort((a, b) => b.count - a.count || a.issuer.localeCompare(b.issuer));
}

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The whole report from crt.sh rows: certificates, unique names, issuers,
 * issuance by month and the date range. Only names inside `baseDomain` are kept
 * (every name when it is empty). `dedupe` merges rows with the same issuer and
 * serial number (the precertificate and the certificate are logged separately).
 */
export function buildReport(rows, baseDomain, { now = Date.now(), dedupe = true } = {}) {
  const base = String(baseDomain || '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const byKey = new Map();
  (Array.isArray(rows) ? rows : []).forEach((row, i) => {
    if (!row || typeof row !== 'object') return;
    const names = new Set();
    for (const raw of [...String(row.name_value ?? '').split(/\n+/), String(row.common_name ?? '')]) {
      const n = raw.trim().toLowerCase().replace(/\.+$/, '');
      const host = n.replace(/^\*\./, '');
      if (!host || /[@\s]/.test(host)) continue;
      if (base && host !== base && !host.endsWith(`.${base}`)) continue;
      names.add(n);
    }
    if (!names.size) return;
    const key = dedupe && row.serial_number ? `${row.issuer_name || ''}|${row.serial_number}` : `row${row.id ?? ''}-${i}`;
    const logged = iso(row.entry_timestamp);
    const prev = byKey.get(key);
    if (prev) {
      names.forEach((n) => prev.nameSet.add(n));
      prev.entries += 1;
      if (logged && (!prev.loggedAt || logged < prev.loggedAt)) prev.loggedAt = logged;
      // Link the newest log entry, which is normally the final certificate.
      if ((Number(row.id) || 0) > (Number(prev.certId) || 0)) prev.certId = row.id;
      return;
    }
    const na = parseTs(row.not_after);
    byKey.set(key, {
      key, nameSet: names, entries: 1, certId: row.id ?? null,
      commonName: row.common_name || '', issuer: issuerLabel(row.issuer_name), issuerName: row.issuer_name || '',
      serial: row.serial_number || '', loggedAt: logged, notBefore: iso(row.not_before), notAfter: iso(row.not_after),
      expired: Number.isNaN(na) ? false : na < now,
      daysLeft: Number.isNaN(na) ? null : Math.floor((na - now) / 86400000),
    });
  });

  const certs = Array.from(byKey.values(), ({ nameSet, ...c }) => ({ ...c, names: Array.from(nameSet).sort(), sanCount: nameSet.size }));
  const logKey = (c) => c.loggedAt || c.notBefore;
  certs.sort((a, b) => logKey(b).localeCompare(logKey(a)) || (Number(b.certId) || 0) - (Number(a.certId) || 0));

  const hosts = new Map();
  const issuers = new Map();
  const months = new Map();
  let from = '';
  let to = '';
  // certs run newest first, so the first one seen for a host is its latest.
  for (const c of certs) {
    const seen = logKey(c);
    for (const n of c.names) {
      const wildcard = n.startsWith('*.');
      const host = wildcard ? n.slice(2) : n;
      let h = hosts.get(host);
      if (!h) {
        h = { host, wildcard: false, issuer: c.issuer, issuers: new Set(), firstSeen: seen, lastSeen: seen, keys: [], notAfter: c.notAfter, expired: c.expired, daysLeft: c.daysLeft };
        hosts.set(host, h);
      }
      h.wildcard = h.wildcard || wildcard;
      h.issuers.add(c.issuer);
      if (!h.keys.includes(c.key)) h.keys.push(c.key);
      if (seen && (!h.firstSeen || seen < h.firstSeen)) h.firstSeen = seen;
    }
    const issued = c.notBefore || c.loggedAt;
    const is = issuers.get(c.issuer) || { issuer: c.issuer, count: 0, first: '', last: '' };
    is.count += 1;
    if (issued) {
      if (!is.first || issued < is.first) is.first = issued;
      if (issued > is.last) is.last = issued;
      if (!from || issued < from) from = issued;
      if (issued > to) to = issued;
      const m = issued.slice(0, 7);
      if (!months.has(m)) months.set(m, []);
      months.get(m).push(c.issuer);
    }
    issuers.set(c.issuer, is);
  }

  const timeline = [];
  if (from) {
    let [y, m] = from.slice(0, 7).split('-').map(Number);
    const end = to.slice(0, 7);
    for (let guard = 0; guard < 1200; guard++) {
      const month = `${y}-${String(m).padStart(2, '0')}`;
      timeline.push({ month, issuers: months.get(month) || [] });
      if (month >= end) break;
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
  }

  return {
    now,
    rowCount: Array.isArray(rows) ? rows.length : 0,
    certs,
    names: Array.from(hosts.values(), (h) => ({ ...h, issuers: Array.from(h.issuers), certCount: h.keys.length })).sort((a, b) => a.host.localeCompare(b.host)),
    issuers: Array.from(issuers.values()).sort((a, b) => b.count - a.count || a.issuer.localeCompare(b.issuer)),
    timeline,
    range: { from, to },
  };
}

/** Is a name or certificate in the chosen view? `expected` is the set of CAs the user ticked. */
export function matchesStatus(item, status, now, expected) {
  const issuers = item.issuers || [item.issuer];
  if (status === 'active') return !item.expired;
  if (status === 'expiring') return !item.expired && item.daysLeft != null && item.daysLeft <= 30;
  if (status === 'expired') return item.expired;
  if (status === 'wildcard') return item.wildcard ?? item.names.some((n) => n.startsWith('*.'));
  if (status === 'new30' || status === 'new90') {
    const first = Date.parse(item.firstSeen || item.loggedAt || item.notBefore || '');
    return !Number.isNaN(first) && now - first <= (status === 'new30' ? 30 : 90) * 86400000;
  }
  if (status === 'unexpected') return expected.size > 0 && issuers.some((i) => !expected.has(i));
  return true;
}

/**
 * The names and certificates to show: free text (hostname, issuer, serial), one
 * issuer, one issuance month (YYYY-MM) and a status view.
 */
export function filterReport(report, { text = '', issuer = '', month = '', status = 'all', expected = new Set() } = {}) {
  if (!report) return { names: [], certs: [] };
  const needle = text.trim().toLowerCase();
  const has = (s) => s.toLowerCase().includes(needle);
  const inMonth = month ? new Set(report.certs.filter((c) => (c.notBefore || c.loggedAt).startsWith(month)).map((c) => c.key)) : null;
  return {
    names: report.names.filter((n) => (!needle || has(n.host) || n.issuers.some(has))
      && (!issuer || n.issuers.includes(issuer))
      && (!inMonth || n.keys.some((k) => inMonth.has(k)))
      && matchesStatus(n, status, report.now, expected)),
    certs: report.certs.filter((c) => (!needle || has(c.issuer) || has(c.serial) || c.names.some(has))
      && (!issuer || c.issuer === issuer)
      && (!inMonth || inMonth.has(c.key))
      && matchesStatus(c, status, report.now, expected)),
  };
}

/** Parse a saved crt.sh `output=json` file. Throws with the parser's position. */
export function parseCrtShJson(text) {
  let rows;
  try { rows = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
  catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
  if (!Array.isArray(rows)) throw new Error('This is not crt.sh output: expected a JSON array of certificate records.');
  if (rows.length && !rows.some((r) => r && (r.name_value || r.common_name))) throw new Error('This is not crt.sh output: no record has name_value or common_name.');
  return rows;
}

/** CSV with the given columns; arrays are joined with spaces. */
export function toCsv(items, cols) {
  const cell = (v) => csvCell(Array.isArray(v) ? v.join(' ') : v);
  return [cols.join(','), ...items.map((it) => cols.map((k) => cell(it[k])).join(','))].join('\n') + '\n';
}

/** CSV for the cert table. */
export function certsToCsv(certs) {
  const cols = ['host', 'wildcard', 'issuer', 'notBefore', 'notAfter', 'daysLeft', 'expired', 'loggedAt', 'certId', 'serial'];
  return [cols.join(','), ...certs.map((c) => cols.map((k) => csvCell(c[k])).join(','))].join('\n') + '\n';
}

/** Filesystem-safe export filename. */
export function safeFilename(domain, ext) {
  const s = String(domain || '').toLowerCase().replace(/[^a-z0-9.-]+/g, '_').replace(/^[._-]+|[._-]+$/g, '').slice(0, 80) || 'crtsh';
  return `${s}-certs.${ext}`;
}
