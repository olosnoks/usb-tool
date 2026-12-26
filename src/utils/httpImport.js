// Parse a curl command or a raw HTTP request into { method, url, headers, body }
// for the request editor. headers is returned as newline-joined "Key: Value" text.

// Tokenize a shell-ish command line: single, double and $'...' quotes, and
// backslash-newline continuations (literal inside single quotes).
const ANSI_C = { n: '\n', r: '\r', t: '\t', "'": "'", '"': '"', '\\': '\\' };
const isEol = (s, i) => s[i] === '\n' || (s[i] === '\r' && s[i + 1] === '\n');

function tokenize(cmd) {
  const s = cmd;
  const tokens = [];
  let i = 0;
  const skipContinuation = () => {
    if (s[i] === '\\' && isEol(s, i + 1)) { i += s[i + 1] === '\r' ? 3 : 2; return true; }
    return false;
  };
  while (i < s.length) {
    while (i < s.length && (/\s/.test(s[i]) || skipContinuation())) if (/\s/.test(s[i] || '')) i++;
    if (i >= s.length) break;
    let tok = '';
    while (i < s.length && !/\s/.test(s[i])) {
      if (skipContinuation()) continue;
      const c = s[i];
      if (c === "'") {
        i++;
        while (i < s.length && s[i] !== "'") tok += s[i++];
        i++;
      } else if (c === '$' && s[i + 1] === "'") {
        i += 2;
        while (i < s.length && s[i] !== "'") {
          if (s[i] !== '\\') { tok += s[i++]; continue; }
          const hex = /^\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4}))/.exec(s.slice(i, i + 6));
          if (hex) { tok += String.fromCharCode(parseInt(hex[1] || hex[2], 16)); i += hex[0].length; } else { tok += ANSI_C[s[i + 1]] ?? `\\${s[i + 1]}`; i += 2; }
        }
        i++;
      } else if (c === '"') {
        i++;
        while (i < s.length && s[i] !== '"') {
          // inside double quotes a backslash only escapes $ ` " \ and newline
          if (skipContinuation()) continue;
          if (s[i] === '\\' && '$`"\\'.includes(s[i + 1])) { tok += s[i + 1]; i += 2; }
          else tok += s[i++];
        }
        i++;
      } else if (c === '\\' && i + 1 < s.length) {
        tok += s[i + 1]; i += 2; // unquoted backslash escapes the next character
      } else {
        tok += c; i++;
      }
    }
    tokens.push(tok);
  }
  return tokens;
}

// Options whose value must be skipped so it is never mistaken for the URL.
const IGNORED_WITH_VALUE = new Set([
  '-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '-w', '--write-out',
  '--retry', '-c', '--cookie-jar', '-E', '--cert', '--key', '--cacert', '--resolve', '--max-redirs',
]);
const DATA_FLAGS = ['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json'];

function urlencodeData(v) {
  const eq = v.indexOf('=');
  if (eq < 0) return encodeURIComponent(v);
  return `${eq ? `${v.slice(0, eq)}=` : ''}${encodeURIComponent(v.slice(eq + 1))}`;
}

export function parseCurl(input) {
  let cmd = input.trim();
  if (/^curl\b/.test(cmd)) cmd = cmd.replace(/^curl\b/, '').trim();
  const tokens = tokenize(cmd);
  const out = { method: '', url: '', headers: [], body: '' };
  const cookies = [];
  let asQuery = false;
  let json = false;
  for (let i = 0; i < tokens.length; i++) {
    let t = tokens[i];
    if (/^-[XHd]./.test(t)) { tokens.splice(i + 1, 0, t.slice(2)); t = t.slice(0, 2); }
    const next = () => tokens[++i] ?? '';
    if (t === '-X' || t === '--request') out.method = next();
    else if (t === '-H' || t === '--header') out.headers.push(next());
    else if (DATA_FLAGS.includes(t)) {
      let v = next();
      if (t === '--data-urlencode') v = urlencodeData(v);
      if (t === '--json') json = true;
      out.body += (out.body && t !== '--json' ? '&' : '') + v;
    } else if (t === '-F' || t === '--form') throw new Error('Multipart forms (-F) cannot be imported.');
    else if (t === '-G' || t === '--get') asQuery = true;
    else if (t === '-I' || t === '--head') out.method = 'HEAD';
    else if (t === '-b' || t === '--cookie') cookies.push(next());
    else if (t === '-u' || t === '--user') out.headers.push(`Authorization: Basic ${toBase64(next())}`);
    else if (t === '-A' || t === '--user-agent') out.headers.push(`User-Agent: ${next()}`);
    else if (t === '-e' || t === '--referer') out.headers.push(`Referer: ${next()}`);
    else if (t === '--url') out.url = next();
    else if (IGNORED_WITH_VALUE.has(t)) i++;
    else if (!t.startsWith('-') && !out.url) out.url = t;
  }
  if (cookies.length) out.headers.push(`Cookie: ${cookies.join('; ')}`);
  if (json) {
    for (const h of ['Content-Type: application/json', 'Accept: application/json']) {
      const name = h.split(':')[0].toLowerCase();
      if (!out.headers.some((x) => x.toLowerCase().startsWith(`${name}:`))) out.headers.push(h);
    }
  }
  if (asQuery && out.body) { out.url += (out.url.includes('?') ? '&' : '?') + out.body; out.body = ''; }
  const method = out.method || (out.body ? 'POST' : 'GET');
  return { method, url: out.url, headers: out.headers.join('\n'), body: out.body };
}

function toBase64(str) {
  let bin = '';
  for (const b of new TextEncoder().encode(str)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function parseRawHttp(input) {
  const text = input.replace(/\r\n/g, '\n').trimStart();
  const sep = text.indexOf('\n\n');
  const head = sep >= 0 ? text.slice(0, sep) : text;
  const body = sep >= 0 ? text.slice(sep + 2) : '';
  const lines = head.split('\n');
  const reqLine = lines.shift() || '';
  const m = reqLine.match(/^([A-Z]+)\s+(\S+)\s+HTTP\/[\d.]+/i);
  if (!m) throw new Error('First line must be: METHOD /path HTTP/1.1');
  const method = m[1].toUpperCase();
  let path = m[2];
  const headerLines = [];
  let host = '';
  let scheme = 'https';
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k.toLowerCase() === 'host') host = v;
    headerLines.push(`${k}: ${v}`);
  }
  let url = path;
  if (!/^https?:\/\//i.test(path)) {
    if (!host) throw new Error('No Host header and the path is not an absolute URL.');
    if (/:80$/.test(host)) scheme = 'http';
    url = `${scheme}://${host}${path.startsWith('/') ? '' : '/'}${path}`;
  }
  return { method, url, headers: headerLines.join('\n'), body: body.trim() };
}

// POSIX single-quote escaping: the result is inert in sh/bash/zsh (no expansion).
export function shQuote(str) {
  return `'${String(str ?? '').replace(/'/g, "'\\''")}'`;
}

/** Header text ("Key: Value" per line) -> [[k, v]]. */
export function headerPairs(headers) {
  const out = [];
  (headers || '').split('\n').forEach((line) => {
    const i = line.indexOf(':');
    if (i > 0 && line.slice(0, i).trim()) out.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  });
  return out;
}

const hasBody = (method, body) => !!body && method !== 'GET' && method !== 'HEAD';

// Build a copy-paste curl command from the request fields. Every user-controlled
// value is single-quoted with ' -> '\'' so shell metacharacters stay inert, and
// --data-raw is used so a body starting with @ is never read as a file.
export function toCurl({ method, url, headers, body }) {
  const parts = [`curl -i -X ${shQuote(method)} --url ${shQuote(url)}`];
  headerPairs(headers).forEach(([k, v]) => parts.push(`-H ${shQuote(`${k}: ${v}`)}`));
  if (hasBody(method, body)) parts.push(`--data-raw ${shQuote(body)}`);
  return parts.join(' ');
}

/** Browser fetch() snippet. */
export function toFetch({ method, url, headers, body }) {
  const h = Object.fromEntries(headerPairs(headers));
  const opts = { method, ...(Object.keys(h).length ? { headers: h } : {}), ...(hasBody(method, body) ? { body } : {}) };
  return `fetch(${JSON.stringify(url)}, ${JSON.stringify(opts, null, 2)});`;
}

const psQuote = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;

/** PowerShell Invoke-WebRequest command (single-quoted, so $ and backticks are inert). */
export function toPowerShell({ method, url, headers, body }) {
  const pairs = headerPairs(headers);
  const ct = pairs.find(([k]) => k.toLowerCase() === 'content-type');
  const rest = pairs.filter((p) => p !== ct);
  const parts = [`Invoke-WebRequest -UseBasicParsing -Uri ${psQuote(url)} -Method ${psQuote(method)}`];
  if (rest.length) parts.push(`-Headers @{ ${rest.map(([k, v]) => `${psQuote(k)} = ${psQuote(v)}`).join('; ')} }`);
  if (ct) parts.push(`-ContentType ${psQuote(ct[1])}`);
  if (hasBody(method, body)) parts.push(`-Body ${psQuote(body)}`);
  return parts.join(' ');
}

/** Python requests snippet. */
export function toPython({ method, url, headers, body }) {
  const lit = (v) => JSON.stringify(String(v ?? ''));
  const pairs = headerPairs(headers);
  let call = `resp = requests.request(${lit(method)}, ${lit(url)}`;
  if (pairs.length) call += `,\n    headers={${pairs.map(([k, v]) => `${lit(k)}: ${lit(v)}`).join(', ')}}`;
  if (hasBody(method, body)) call += `,\n    data=${lit(body)}.encode("utf-8")`;
  call += ')';
  return ['import requests', '', call, 'print(resp.status_code)', 'print(resp.text)'].join('\n');
}
