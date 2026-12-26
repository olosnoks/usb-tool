// Request-building helpers for the HTTP Workbench: query-parameter editing, the
// Auth tab, headers a browser will not send, the saved collection, and the
// side-by-side rows of the Comparer.

import { headerPairs } from './httpImport';
import { redactHeaders } from './httpHar';

/** btoa() that accepts any text: encodes the UTF-8 bytes. */
export function base64Utf8(str) {
  let bin = '';
  for (const b of new TextEncoder().encode(String(str ?? ''))) bin += String.fromCharCode(b);
  return btoa(bin);
}

// --- query parameters -------------------------------------------------------
// Keys and values are kept exactly as written in the URL, so editing one row
// never re-encodes the others.

export function parseQuery(url) {
  const s = String(url || '');
  const h = s.indexOf('#');
  const hash = h >= 0 ? s.slice(h) : '';
  const noHash = h >= 0 ? s.slice(0, h) : s;
  const q = noHash.indexOf('?');
  if (q < 0) return { base: noHash, params: [], hash };
  const params = noHash.slice(q + 1).split('&').filter(Boolean).map((part) => {
    const eq = part.indexOf('=');
    return eq < 0 ? { key: part, value: '' } : { key: part.slice(0, eq), value: part.slice(eq + 1), eq: true };
  });
  return { base: noHash.slice(0, q), params, hash };
}

const escKey = (s) => s.replace(/&/g, '%26').replace(/#/g, '%23').replace(/=/g, '%3D').replace(/ /g, '%20');
const escValue = (s) => s.replace(/&/g, '%26').replace(/#/g, '%23').replace(/ /g, '%20');

export function buildUrl({ base, params, hash }) {
  const query = params
    .filter((p) => p.key || p.value)
    .map((p) => (p.value || p.eq ? `${escKey(p.key)}=${escValue(p.value)}` : escKey(p.key)))
    .join('&');
  return `${base}${query ? `?${query}` : ''}${hash || ''}`;
}

/** URL with one query row changed, added (index past the end) or removed (patch null). */
export function editParam(url, index, patch) {
  const parsed = parseQuery(url);
  if (patch === null) parsed.params.splice(index, 1);
  else parsed.params[index] = { key: '', value: '', ...parsed.params[index], ...patch };
  return buildUrl(parsed);
}

// --- auth -------------------------------------------------------------------

export const NO_AUTH = { type: 'none', token: '', user: '', pass: '', headerName: 'X-API-Key' };

/** The header the Auth settings produce, or null when they are incomplete. */
export function authHeader(auth) {
  const a = auth || NO_AUTH;
  if (a.type === 'bearer' && a.token) return ['Authorization', `Bearer ${a.token}`];
  if (a.type === 'basic' && a.user) return ['Authorization', `Basic ${base64Utf8(`${a.user}:${a.pass || ''}`)}`];
  if (a.type === 'apikey' && a.token) return [a.headerName || 'X-API-Key', a.token];
  return null;
}

/** Header text with the auth header added; it replaces a typed header of the same name. */
export function applyAuth(headers, auth) {
  const h = authHeader(auth);
  if (!h) return headers || '';
  const kept = String(headers || '').split('\n').filter((line) => {
    const i = line.indexOf(':');
    return line.trim() && !(i > 0 && line.slice(0, i).trim().toLowerCase() === h[0].toLowerCase());
  });
  return [...kept, `${h[0]}: ${h[1]}`].join('\n');
}

/** Auth settings with the secrets blanked, safe to write to localStorage. */
export const stripAuth = (auth) => ({ ...NO_AUTH, type: auth?.type || 'none', headerName: auth?.headerName || NO_AUTH.headerName });

/** Redact credential headers, including a custom API-key header name from the Auth tab. */
export function redactRequestHeaders(headers, auth) {
  const custom = auth?.type === 'apikey' ? String(auth.headerName || '').trim().toLowerCase() : '';
  return redactHeaders(headers).split('\n').map((line) => {
    const i = line.indexOf(':');
    return custom && i > 0 && line.slice(0, i).trim().toLowerCase() === custom ? `${line.slice(0, i)}: [redacted]` : line;
  }).join('\n');
}

// --- headers the browser drops ---------------------------------------------

const FORBIDDEN = /^(accept-charset|accept-encoding|access-control-request-.+|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|referer|set-cookie|te|trailer|transfer-encoding|upgrade|user-agent|via|proxy-.*|sec-.*)$/i;

/** Names of typed headers that fetch() will not send as written. */
export function droppedHeaders(headers) {
  return headerPairs(headers).map(([k]) => k).filter((k) => FORBIDDEN.test(k));
}

// --- saved collection --------------------------------------------------------

export const COLLECTION_KEY = 'skon.http.collection';
export const COLLECTION_CAP = 100;

export function loadCollection(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage.getItem(COLLECTION_KEY) || '[]');
    return Array.isArray(v) ? v.filter((e) => e?.name && e?.req?.url).slice(0, COLLECTION_CAP) : [];
  } catch { return []; }
}

export function storeCollection(entries, storage = globalThis.localStorage) {
  try { storage.setItem(COLLECTION_KEY, JSON.stringify(entries)); } catch { /* quota or private mode */ }
}

/** Add a request under `name` (replacing one of the same name); secrets are not kept. */
export function addToCollection(list, name, req) {
  const clean = String(name || '').trim() || `${req.method} ${parseQuery(req.url).base}`;
  const entry = { name: clean, req: { ...req, headers: redactRequestHeaders(req.headers, req.auth), auth: stripAuth(req.auth) } };
  return [entry, ...list.filter((e) => e.name !== clean)].slice(0, COLLECTION_CAP);
}

// --- comparer ----------------------------------------------------------------

/** Turn lineDiff() rows into side-by-side rows; a removed and an added run share lines. */
export function pairRows(rows) {
  const out = [];
  let left = 0;
  let right = 0;
  let dels = [];
  let adds = [];
  const flush = () => {
    for (let i = 0; i < Math.max(dels.length, adds.length); i++) {
      const d = dels[i];
      const a = adds[i];
      out.push({
        type: d !== undefined && a !== undefined ? 'chg' : d !== undefined ? 'del' : 'add',
        a: d, b: a,
        aNo: d !== undefined ? ++left : null,
        bNo: a !== undefined ? ++right : null,
      });
    }
    dels = [];
    adds = [];
  };
  for (const r of rows) {
    if (r.type === 'del') dels.push(r.text);
    else if (r.type === 'add') adds.push(r.text);
    else { flush(); out.push({ type: 'eq', a: r.text, b: r.text, aNo: ++left, bNo: ++right }); }
  }
  flush();
  return out;
}

// lineDiff builds an (n+1)*(m+1) table; past this many cells the tab would run out of memory.
export const DIFF_CELL_LIMIT = 16_000_000;
export const diffTooLarge = (a, b) => (a || '').split('\n').length * (b || '').split('\n').length > DIFF_CELL_LIMIT;
