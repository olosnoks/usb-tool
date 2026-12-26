// Port Scanner: input checking, scan records, reports, import and compare.
// Nothing here sends a probe; utils/portScan.js does that.
import { guessService, parsePorts } from './portScan';

export const METHODS = {
  browser: { label: 'Browser connect-timing', short: 'Browser timing', note: 'Inferred from how an HTTP(S) request ended. Not a TCP scan.' },
  wasm: { label: 'WebAssembly engine', short: 'WASM engine', note: 'States as reported by the loaded engine.' },
  nmap: { label: 'nmap backend (-sV)', short: 'nmap', note: 'States, services and versions as reported by nmap in your local container.' },
  import: { label: 'Imported nmap file', short: 'Imported', note: 'States as written in the imported nmap output.' },
};

/** What each browser-timing state really means. */
export const STATE_INFO = {
  open: { label: 'responded', meaning: 'Something answered the HTTP(S) request. The port is very likely open (an intercepting proxy or firewall can also answer).' },
  closed: { label: 'failed fast', meaning: 'The request failed quickly. Often a refused (closed) port, but a TLS certificate error, a non-HTTP service, mixed-content blocking or a DNS failure look the same.' },
  'open|filtered': { label: 'no answer', meaning: 'Nothing usable before the time limit or slow failure. The port may be open but not speaking HTTP, or packets may be filtered, or the host may be down.' },
  blocked: { label: 'not probed', meaning: 'The browser refuses to send requests to this port, so nothing is known about it.' },
};

const usesBrowserWords = (method) => method === 'browser';
export const stateLabel = (state, method) => (usesBrowserWords(method) ? STATE_INFO[state]?.label || state : state);

/** Accept exactly one host. Returns { host, urlHost } or { error }. */
export function parseTarget(input) {
  let t = String(input ?? '').trim();
  if (!t) return { error: 'Enter a target host.' };
  const hadScheme = /^https?:\/\//i.test(t);
  t = t.replace(/^https?:\/\//i, '');
  if (!hadScheme && /^[\d.]+\/\d+$|^[0-9a-f:]+\/\d+$/i.test(t)) return { error: 'One host at a time: address blocks (CIDR) are not scanned.' };
  t = t.replace(/[/?#].*$/, '');
  if (/[\s,;]/.test(t)) return { error: 'One host at a time: remove spaces and commas.' };
  if (t.includes('@')) return { error: 'Remove the user@ part: enter only the host.' };
  const bracket = /^\[([^\]]*)\](.*)$/.exec(t);
  if (bracket && bracket[2]) return { error: 'Put port numbers in the custom ports box, not after the host.' };
  const bare = bracket ? bracket[1] : t;
  if (bracket || (bare.match(/:/g) || []).length > 1) {
    try { new URL(`http://[${bare}]/`); } catch { return { error: `"${bare}" is not a valid IPv6 address.` }; }
    return { host: bare, urlHost: `[${bare}]` };
  }
  if (bare.includes(':')) return { error: 'Put port numbers in the custom ports box, not after the host.' };
  if (/^[\d.]+-[\d.-]*$/.test(bare)) return { error: 'One host at a time: address ranges are not scanned.' };
  if (/^[\d.]+$/.test(bare)) {
    const parts = bare.split('.');
    if (parts.length !== 4 || parts.some((p) => p === '' || Number(p) > 255)) return { error: `"${bare}" is not a valid IPv4 address.` };
  } else if (bare.length > 253 || !/^[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)*\.?$/u.test(bare)) {
    return { error: `"${bare}" is not a valid host name.` };
  }
  return { host: bare, urlHost: bare };
}

/** First problem in the custom ports text, with its position, or ''. */
export function checkCustomPorts(text) {
  let at = 0;
  for (const part of String(text || '').split(',')) {
    const t = part.trim();
    if (t) {
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(t);
      const bad = !m || [m[1], m[2]].some((n) => n !== undefined && Number(n) > 65535)
        || (Number(m[1]) === 0 && (m[2] === undefined || Number(m[2]) === 0));
      if (bad) return `Custom ports, character ${at + part.indexOf(t) + 1}: "${t}" is not a port (1-65535) or a range like 8000-8100.`;
    }
    at += part.length + 1;
  }
  return '';
}

/** Port list as the shortest "22,80,1000-1010" string (for nmap and records). */
export function compactPorts(ports) {
  const sorted = [...new Set(ports)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (sorted[j + 1] === sorted[j] + 1) j++;
    out.push(j > i ? `${sorted[i]}-${sorted[j]}` : `${sorted[i]}`);
    i = j;
  }
  return out.join(',');
}

export const countStates = (results) => results.reduce((c, r) => { c[r.state] = (c[r.state] || 0) + 1; return c; }, {});

/** Map the backend's reply to records, keeping nmap's own state words. */
export function fromNmapReply(reply) {
  const results = (reply?.hosts || []).map((h) => ({
    port: h.port, state: h.state, service: h.service || '', version: h.version || '', ms: null,
  })).sort((a, b) => a.port - b.port);
  const warnings = String(reply?.raw || '').split('\n')
    .filter((l) => /Failed to resolve|WARNING|Note: Host seems down|you have to use the -6|0 hosts up/i.test(l))
    .map((l) => `nmap: ${l.replace(/^#\s*/, '').trim()}`).slice(0, 5);
  return { results, warnings };
}

/** Things that make this run's browser results less trustworthy. */
export function browserCaveats({ host, results, scheme, pageProtocol }) {
  const out = [];
  const loopback = /^(localhost|127\.|::1$)/i.test(host);
  if (pageProtocol === 'https:' && !loopback && scheme !== 'https') {
    out.push('This page is served over HTTPS, so the browser may block plain-HTTP probes (mixed content). Those show as "failed fast" without reaching the host.');
  }
  const probed = results.filter((r) => r.state !== 'blocked');
  if (probed.length > 1 && probed.every((r) => r.state === 'closed')) {
    out.push('Every probed port failed fast. That can mean all closed, but also a wrong host name, a host that is unreachable or a browser block.');
  }
  return out;
}

const settingsLine = (run) => {
  const s = run.settings || {};
  if (run.method === 'browser') return `timing ${s.timing || '-'}, concurrency ${s.concurrency ?? '-'}, scheme ${s.scheme || 'auto'}`;
  return s.ports ? `ports ${s.ports}` : '-';
};

const sortedResults = (run) => [...run.results].sort((a, b) => a.port - b.port);
const summaryLine = (run) => Object.entries(countStates(run.results)).map(([s, n]) => `${n} ${stateLabel(s, run.method)}`).join(', ') || 'no ports reported';
const statusLine = (run) => `${run.status}, ${run.results.length} of ${run.total} ports ${run.method === 'nmap' ? 'listed' : 'recorded'}`;

export function toTextReport(run) {
  const m = METHODS[run.method];
  return [
    run.sample ? '*** EXAMPLE DATA - not a real scan ***' : null,
    `Port scan report for ${run.host}`,
    `Method:   ${m.label} - ${m.note}`,
    `Started:  ${run.startedAt || 'unknown'}${run.elapsedMs != null ? ` (${run.elapsedMs} ms)` : ''}`,
    `Settings: ${settingsLine(run)}`,
    `Status:   ${statusLine(run)}`,
    `Summary:  ${summaryLine(run)}`,
    ...(run.warnings || []).map((w) => `Note:     ${w}`),
    '',
    `${'PORT'.padEnd(10)}${'STATE'.padEnd(15)}${'SERVICE'.padEnd(18)}${run.method === 'nmap' || run.method === 'import' ? 'VERSION' : 'TIME'}`,
    ...sortedResults(run).map((r) => `${`${r.port}/tcp`.padEnd(10)}${stateLabel(r.state, run.method).padEnd(15)}${(r.service || '-').padEnd(18)}${r.version || (r.ms != null ? `${r.ms}ms` : '')}`.trimEnd()),
    '',
    run.method === 'browser' ? 'Service names are the usual name for the port number; nothing was identified.' : null,
  ].filter((l) => l !== null).join('\n');
}

const md = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');

export function toMarkdown(run) {
  const m = METHODS[run.method];
  return [
    `# Port scan: ${md(run.host)}`,
    '',
    run.sample ? '**Example data, not a real scan.**\n' : null,
    `- Method: ${m.label}. ${m.note}`,
    `- Started: ${run.startedAt || 'unknown'}${run.elapsedMs != null ? ` (${run.elapsedMs} ms)` : ''}`,
    `- Settings: ${settingsLine(run)}`,
    `- Status: ${statusLine(run)}`,
    `- Summary: ${summaryLine(run)}`,
    ...(run.warnings || []).map((w) => `- Note: ${md(w)}`),
    '',
    '| Port | State | Service | Version | Time |',
    '|---|---|---|---|---|',
    ...sortedResults(run).map((r) => `| ${r.port}/tcp | ${md(stateLabel(r.state, run.method))} | ${md(r.service)} | ${md(r.version)} | ${r.ms != null ? `${r.ms}ms` : ''} |`),
    '',
  ].filter((l) => l !== null).join('\n');
}

// Remote service banners end up in these cells: quote, and defuse spreadsheet formulas.
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(run) {
  const rows = [['host', 'port', 'protocol', 'state', 'service', 'version', 'time_ms', 'method', 'started', 'example']];
  for (const r of sortedResults(run)) {
    rows.push([run.host, r.port, 'tcp', stateLabel(r.state, run.method), r.service, r.version, r.ms, METHODS[run.method].label, run.startedAt, run.sample ? 'yes' : '']);
  }
  return `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
}

export function toJson(run) {
  const { id: _id, ...rest } = run;
  return JSON.stringify({
    format: 'skon-portscan', version: 1, ...rest, methodLabel: METHODS[run.method].label,
    results: sortedResults(run).map((r) => ({ ...r, stateLabel: stateLabel(r.state, run.method) })),
  }, null, 2);
}

export const exportName = (run, ext) => `portscan-${String(run.host).replace(/[^A-Za-z0-9._-]+/g, '_') || 'host'}.${ext}`;

let seq = 0;
export const newRunId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

const cleanResult = (r) => {
  const port = Number(r?.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof r.state !== 'string') return null;
  return { port, state: r.state, service: String(r.service || ''), version: String(r.version || ''), ms: Number.isFinite(r.ms) ? r.ms : null };
};

function runFromJson(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
  if (o?.format !== 'skon-portscan' || !Array.isArray(o.results)) throw new Error('This JSON is not a scan exported by this tool.');
  const results = o.results.map((r, i) => {
    const c = cleanResult(r);
    if (!c) throw new Error(`Result ${i + 1} has no valid port and state.`);
    return c;
  });
  return [{
    id: newRunId(), sample: !!o.sample, host: String(o.host || 'unknown'), startedAt: String(o.startedAt || ''),
    method: METHODS[o.method] ? o.method : 'import', total: Number(o.total) || results.length,
    elapsedMs: Number.isFinite(o.elapsedMs) ? o.elapsedMs : null, status: String(o.status || 'done'),
    settings: o.settings && typeof o.settings === 'object' ? o.settings : {},
    warnings: Array.isArray(o.warnings) ? o.warnings.map(String) : [], results,
  }];
}

function runsFromGreppable(text) {
  const hosts = new Map();
  const started = /^# Nmap .*? scan initiated (.+?) as:/m.exec(text)?.[1] || '';
  text.split('\n').forEach((line, i) => {
    const head = /^Host:\s+(\S+)\s+\(([^)]*)\)/.exec(line);
    if (!head) return;
    const list = /\tPorts:\s*([^\t]*)/.exec(line)?.[1];
    if (!list) return;
    const host = head[2] ? `${head[2]} (${head[1]})` : head[1];
    const results = hosts.get(host) || [];
    for (const entry of list.split(/\/,\s*|\/\s*$/)) {
      if (!entry.trim()) continue;
      const f = entry.trim().split('/');
      const r = cleanResult({ port: f[0], state: f[1], service: f[4], version: (f[6] || '').replace(/\|/g, '/').trim() });
      if (!r || f.length < 3) throw new Error(`Line ${i + 1}: cannot read the port entry "${entry.trim().slice(0, 40)}".`);
      if (f[2] === 'tcp') results.push(r);
    }
    hosts.set(host, results);
  });
  if (!hosts.size) throw new Error('No "Host: ... Ports: ..." lines found. Use a file written by nmap -oG, or a JSON export from this tool.');
  return [...hosts].map(([host, results]) => ({
    id: newRunId(), sample: false, host, startedAt: started, method: 'import', total: results.length,
    elapsedMs: null, status: 'done', settings: {}, warnings: [], results,
  }));
}

/** A JSON export from this tool, or nmap greppable (-oG) output. */
export function parseImport(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('The file is empty.');
  if (t.startsWith('{')) return runFromJson(t);
  if (t.startsWith('<')) throw new Error('nmap XML is not supported: save greppable output with -oG instead.');
  return runsFromGreppable(t);
}

/** Port by port difference, older run `a` against newer run `b`. */
export function compareRuns(a, b) {
  const left = new Map(a.results.map((r) => [r.port, r]));
  const right = new Map(b.results.map((r) => [r.port, r]));
  return [...new Set([...left.keys(), ...right.keys()])].sort((x, y) => x - y).map((port) => {
    const before = left.get(port) || null;
    const after = right.get(port) || null;
    let change = 'same';
    if (!before) change = 'only in B';
    else if (!after) change = 'only in A';
    else if (before.state !== after.state || (before.version && after.version && before.version !== after.version)) change = 'changed';
    return { port, change, before, after, service: after?.service || before?.service || guessService(port) };
  });
}

export const portCount = (spec) => parsePorts(spec).length;

const STORE = 'skon.portscan.runs';
export const MAX_SAVED = 20;

export function loadRuns() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(list) ? list.filter((r) => r && METHODS[r.method] && Array.isArray(r.results)) : [];
  } catch { return []; }
}

/** Example runs are never stored. Returns false when the browser refused. */
export function storeRuns(runs) {
  try {
    localStorage.setItem(STORE, JSON.stringify(runs.filter((r) => !r.sample && r.status !== 'running').slice(0, MAX_SAVED)));
    return true;
  } catch { return false; }
}
