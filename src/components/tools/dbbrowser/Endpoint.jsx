import React, { useState, useCallback, useEffect } from 'react';
import { Globe, RefreshCw, Download, FlaskConical } from 'lucide-react';
import { proxiedFetch, isProxyEnabled, describeNetworkError } from '../../../utils/netClient';
import { toCsv } from '../../../utils/sqliteStudio.js';
import ProxyConfig from '../common/ProxyConfig';
import { DemoBanner } from '../../common/DemoNotice';
import { SAMPLE_ENDPOINT } from '../../../data/samples/db-browserSample.js';
import { btn, btnPrimary, input, label, downloadText } from './common.jsx';

export const PAGE = 200;

export function cellText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Flatten an array of JSON objects into { columns, rows } for the grid. */
export function tabulate(data) {
  let records = data;
  if (!Array.isArray(records)) {
    // common envelope shapes: {rows:[...]}, {results:[...]}, {data:[...]},
    // Elasticsearch {hits:{hits:[{_source}]}}, CouchDB {rows:[{doc|value}]}
    if (data?.hits?.hits) records = data.hits.hits.map((h) => h._source ?? h);
    else if (Array.isArray(data?.rows)) records = data.rows.map((r) => r?.doc ?? r?.value ?? r);
    else if (Array.isArray(data?.results)) records = data.results;
    else if (Array.isArray(data?.data)) records = data.data;
    else records = [data];
  }
  const colSet = [];
  const seen = new Set();
  for (const rec of records) {
    if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
      for (const k of Object.keys(rec)) if (!seen.has(k)) { seen.add(k); colSet.push(k); }
    }
  }
  if (colSet.length === 0) return { columns: ['value'], rows: records.map((r) => [cellText(r)]) };
  return { columns: colSet, rows: records.map((rec) => colSet.map((c) => cellText(rec?.[c]))) };
}

/** Request headers from the text box plus the chosen Authorization preset. */
export function buildHeaders(text, auth = { type: 'none' }) {
  const h = {};
  (text || '').split('\n').forEach((line) => { const i = line.indexOf(':'); if (i > 0) h[line.slice(0, i).trim()] = line.slice(i + 1).trim(); });
  if (auth.type === 'bearer' && auth.token) h.Authorization = `Bearer ${auth.token.trim()}`;
  if (auth.type === 'basic' && auth.user) h.Authorization = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${auth.user}:${auth.pass || ''}`)))}`;
  return h;
}

const PRESETS = [
  { label: 'PostgREST', method: 'GET', url: 'https://host/tablename?limit=100', headers: 'Accept: application/json' },
  { label: 'CouchDB _all_docs', method: 'GET', url: 'https://host/db/_all_docs?include_docs=true&limit=100', headers: 'Accept: application/json' },
  { label: 'Elasticsearch _search', method: 'POST', url: 'https://host/index/_search', headers: 'Content-Type: application/json', body: '{\n  "size": 100,\n  "query": { "match_all": {} }\n}' },
  { label: 'Datasette', method: 'GET', url: 'https://host/db/table.json?_shape=array', headers: 'Accept: application/json' },
];

export default function Endpoint({ log, onStatus }) {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('');
  const [headersText, setHeadersText] = useState('Accept: application/json');
  const [bodyText, setBodyText] = useState('');
  const [auth, setAuth] = useState({ type: 'none', token: '', user: '', pass: '' });
  const [busy, setBusy] = useState(false);
  const [resp, setResp] = useState(null);
  const [showRaw, setShowRaw] = useState(false);
  const [page, setPage] = useState(0);

  const show = (r, text) => {
    let grid = null;
    try { grid = tabulate(JSON.parse(text)); } catch { /* not JSON: raw view */ }
    setShowRaw(!grid); setPage(0);
    setResp({ ...r, size: new TextEncoder().encode(text).length, raw: text, grid });
  };

  const run = useCallback(async () => {
    if (!url.trim()) return;
    setBusy(true); setResp(null);
    const opts = { method, headers: buildHeaders(headersText, auth), redirect: 'follow' };
    if (bodyText && method !== 'GET' && method !== 'HEAD') opts.body = bodyText;
    const start = performance.now();
    log?.(`${method} ${url}${isProxyEnabled() ? ' (via proxy)' : ''}`);
    try {
      const r = await proxiedFetch(url.trim(), opts);
      const text = await r.text();
      show({ status: r.status, statusText: r.statusText, timeMs: Math.round(performance.now() - start) }, text);
    } catch (e) {
      setResp({ error: describeNetworkError(e) });
    }
    setBusy(false);
  }, [method, url, headersText, bodyText, auth, log]);

  const loadExample = () => {
    const s = SAMPLE_ENDPOINT;
    setMethod(s.method); setUrl(s.url); setHeadersText(s.headers); setBodyText('');
    show({ status: s.status, statusText: s.statusText, timeMs: s.timeMs, sample: true }, s.body);
  };
  const applyPreset = (p) => { setMethod(p.method); setUrl(p.url); setHeadersText(p.headers); setBodyText(p.body || ''); setResp(null); };

  useEffect(() => {
    if (busy) onStatus?.({ state: 'busy', label: 'Querying' });
    else if (resp?.sample) onStatus?.({ state: 'idle', label: 'SAMPLE' });
    else if (resp?.error || resp?.status >= 400) onStatus?.({ state: 'error', label: resp.error ? 'Request failed' : `HTTP ${resp.status}` });
    else if (resp) onStatus?.({ state: 'ready', label: `HTTP ${resp.status}` });
    else onStatus?.({ state: 'idle', label: 'No query yet' });
  }, [busy, resp, onStatus]);

  const grid = resp?.grid;
  const pages = grid ? Math.max(1, Math.ceil(grid.rows.length / PAGE)) : 1;
  const field = `${input} w-full`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <ProxyConfig onLogMessage={log} />
      {resp?.sample && <DemoBanner className="shrink-0 !py-1.5">Example reply with made-up rows. No request was sent.</DemoBanner>}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <select aria-label="Method" value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
          {['GET', 'POST', 'PUT', 'DELETE', 'HEAD'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <input aria-label="Endpoint URL" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="https://db-host/endpoint" className={`${input} min-w-[12rem] flex-1`} />
        <button onClick={run} disabled={busy || !url.trim()} className={btnPrimary}>
          {busy ? <RefreshCw size={12} className="animate-spin" /> : <Globe size={12} />} Query
        </button>
        <button onClick={loadExample} className={btn}><FlaskConical size={12} /> Load example</button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <span className={label}>Presets</span>
        {PRESETS.map((p) => <button key={p.label} onClick={() => applyPreset(p)} className={btn}>{p.label}</button>)}
        <span className={`${label} ml-2`}>Auth</span>
        <select aria-label="Authorization" value={auth.type} onChange={(e) => setAuth({ ...auth, type: e.target.value })} className={input}>
          <option value="none">None</option><option value="bearer">Bearer token</option><option value="basic">Basic</option>
        </select>
        {auth.type === 'bearer' && <input aria-label="Bearer token" type="password" value={auth.token} onChange={(e) => setAuth({ ...auth, token: e.target.value })} placeholder="token (not saved)" className={input} />}
        {auth.type === 'basic' && (
          <>
            <input aria-label="User name" value={auth.user} onChange={(e) => setAuth({ ...auth, user: e.target.value })} placeholder="user" className={`${input} w-28`} />
            <input aria-label="Password" type="password" value={auth.pass} onChange={(e) => setAuth({ ...auth, pass: e.target.value })} placeholder="password (not saved)" className={input} />
          </>
        )}
      </div>
      <div className="grid shrink-0 grid-cols-1 gap-2 @md:grid-cols-2">
        <textarea aria-label="Request headers" value={headersText} onChange={(e) => setHeadersText(e.target.value)} rows={3} placeholder="Header: value (one per line)" className={`${field} resize-y`} />
        <textarea aria-label="Request body" value={bodyText} onChange={(e) => setBodyText(e.target.value)} rows={3} placeholder="Request body (POST/PUT), for example a JSON query" className={`${field} resize-y`} />
      </div>
      {resp?.error && <div role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">{resp.error}</div>}
      {resp && !resp.error && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
            <span className={resp.status >= 500 ? 'font-bold text-rose-300' : resp.status >= 400 ? 'font-bold text-amber-300' : 'font-bold text-emerald-300'}>{resp.status} {resp.statusText}</span>
            <span className="text-slate-300">{resp.size.toLocaleString()} bytes · {resp.timeMs} ms{grid ? ` · ${grid.rows.length.toLocaleString()} row(s)` : ''}</span>
            {grid && pages > 1 && (
              <span className="inline-flex items-center gap-1">
                <button className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                <span className="text-slate-200">page {page + 1} of {pages}</span>
                <button className={btn} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
              </span>
            )}
            <span className="ml-auto inline-flex gap-1">
              {grid && <button className={btn} onClick={() => setShowRaw((s) => !s)}>{showRaw ? 'Show table' : 'Show raw'}</button>}
              {grid && <button className={btn} onClick={() => downloadText('db-endpoint-response.csv', toCsv(grid.columns, grid.rows), 'text/csv')}><Download size={12} /> CSV</button>}
              <button className={btn} onClick={() => downloadText('db-endpoint-response.json', resp.raw, 'application/json')}><Download size={12} /> JSON</button>
            </span>
          </div>
          {showRaw || !grid
            ? <pre className="min-h-[10rem] flex-1 overflow-auto whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200">{resp.raw.slice(0, 200000)}{resp.raw.length > 200000 ? '\n… (shortened here; the JSON download is complete)' : ''}</pre>
            : (
              <div className="min-h-[10rem] flex-1 overflow-auto rounded border border-slate-800">
                <table className="w-full border-collapse text-xs" data-testid="db-endpoint-grid">
                  <thead><tr>{grid.columns.map((c) => <th key={c} className="sticky top-0 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-slate-200">{c}</th>)}</tr></thead>
                  <tbody>
                    {grid.rows.slice(page * PAGE, (page + 1) * PAGE).map((r, i) => (
                      <tr key={i} className="even:bg-slate-900/40">{r.map((v, j) => <td key={j} title={v} className="max-w-[28rem] truncate border-b border-slate-800 px-2 py-0.5 text-slate-100">{v}</td>)}</tr>
                    ))}
                    {!grid.rows.length && <tr><td colSpan={grid.columns.length} className="p-4 text-center text-slate-300">No rows.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
        </>
      )}
      {!resp && !busy && (
        <p className="text-xs leading-relaxed text-slate-300">
          Query a database exposed over HTTP (PostgREST, CouchDB, Elasticsearch, Datasette or any JSON API) and read the reply as a table.
          Browsers enforce CORS, so for hosts without CORS headers set a proxy above. Use only endpoints you own or are authorized to access.
        </p>
      )}
    </div>
  );
}
