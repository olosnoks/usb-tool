import React, { useState, useMemo, useRef, useEffect } from 'react';
import { FileCode, Zap } from 'lucide-react';
import { proxiedFetch, isProxyEnabled, describeNetworkError } from '../../utils/netClient';
import { sendHttp, timeoutFromSeconds, downloadBlob, toCsv } from '../../utils/httpSend';
import {
  parseSpec, listOperations, getServers, buildRequest, exampleBody, fuzzCases, paramKey, isAbsoluteUrl, bodyContentType,
} from '../../utils/openapi';
import { NO_AUTH, droppedHeaders } from '../../utils/httpRequest';
import { DataTable, EmptyState } from '../common/product';
import {
  AREA, BTN, FIELD, LINK, AuthEditor, CancelButton, CopyAsMenu, PrimaryButton, ResponsePane, Tabs, TimeoutField, METHOD_COLORS,
} from './HttpWorkbenchViews';
import { SAMPLE_SPEC, SAMPLE_API_RESPONSE, SAMPLE_FUZZ_ROWS } from '../../data/samples/httpWorkbenchSample';
import ProxyConfig from './common/ProxyConfig';

/**
 * OpenAPI/Swagger-driven API client, inspired by Hoppscotch + Swagger UI +
 * Schemathesis. Import a spec, browse endpoints, send requests through the
 * configurable proxy, and run schema-based negative fuzzing. All client-side.
 */
function parseHeaderText(text) {
  const h = {};
  (text || '').split('\n').forEach((line) => {
    const i = line.indexOf(':');
    if (i > 0) { const k = line.slice(0, i).trim(); if (k) h[k] = line.slice(i + 1).trim(); }
  });
  return h;
}

async function sendBuilt(built, { signal, timeoutMs } = {}) {
  const opts = { method: built.method, headers: parseHeaderText(built.headers), redirect: 'follow' };
  if (built.body && built.method !== 'GET' && built.method !== 'HEAD') opts.body = built.body;
  return sendHttp(built.url, opts, { signal, timeoutMs });
}

const isCancel = (e) => e?.name === 'AbortError' || e?.name === 'TimeoutError';
const errText = (e) => (isCancel(e) ? e.message : describeNetworkError(e));

function parseVars(text) {
  const env = {};
  (text || '').split('\n').forEach((line) => {
    const i = line.indexOf('=');
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return env;
}

export default function ApiClientWorkbench({ onLogMessage, hideProxyConfig = false, onStatus, sample = false }) {
  // In example mode the bundled sample spec is already loaded and an operation picked.
  const [example] = useState(() => {
    if (!sample) return null;
    const spec = parseSpec(SAMPLE_SPEC);
    return { spec, servers: getServers(spec), op: null };
  });
  const [specText, setSpecText] = useState(sample ? SAMPLE_SPEC : '');
  const [specUrl, setSpecUrl] = useState('');
  const [spec, setSpec] = useState(() => example?.spec ?? null);
  const [specError, setSpecError] = useState('');
  const [baseUrl, setBaseUrl] = useState(() => example?.servers[0] ?? '');
  const [servers, setServers] = useState(() => example?.servers ?? []);
  const [varsText, setVarsText] = useState('');
  const [auth, setAuth] = useState(NO_AUTH);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [paramValues, setParamValues] = useState(() => (example ? { 'path:id': 1001 } : {}));
  const [bodyText, setBodyText] = useState('');
  const [response, setResponse] = useState(sample ? SAMPLE_API_RESPONSE : null);
  const [busy, setBusy] = useState(false);
  const [fuzzRows, setFuzzRows] = useState(sample ? SAMPLE_FUZZ_ROWS : []);
  const [fuzzing, setFuzzing] = useState(false);
  const [timeoutSec, setTimeoutSec] = useState('30');
  const [reqTab, setReqTab] = useState('params');
  const [resultTab, setResultTab] = useState('response');
  const abortRef = useRef(null);

  const log = (msg) => onLogMessage?.(msg);
  const ops = useMemo(() => (spec ? listOperations(spec) : []), [spec]);

  useEffect(() => {
    if (sample) setSelected(ops.find((o) => o.path === '/devices/{id}' && o.method === 'GET') || null);
  }, [sample, ops]);

  // Leaving the tool cancels a request or fuzz run in flight.
  useEffect(() => () => abortRef.current?.abort(), []);
  const env = useMemo(() => parseVars(varsText), [varsText]);

  const loadSpec = (text) => {
    try {
      const s = parseSpec(text);
      const srv = getServers(s, specUrl.trim());
      setSpec(s); setServers(srv); setBaseUrl(srv[0] || ''); setSpecError(''); setSelected(null);
      log(`Loaded spec: ${s.info?.title || 'untitled'} — ${listOperations(s).length} operation(s)`);
    } catch (e) { setSpecError(e.message); setSpec(null); log(`Spec error: ${e.message}`); }
  };

  const fetchSpec = async () => {
    if (!specUrl.trim() || sample) return;
    try {
      const resp = await proxiedFetch(specUrl.trim());
      if (!resp.ok) throw new Error(`Could not fetch the spec: HTTP ${resp.status} ${resp.statusText}`.trim());
      const text = await resp.text();
      setSpecText(text);
      loadSpec(text);
    } catch (e) { setSpecError(describeNetworkError(e)); }
  };

  const selectOp = (op) => {
    setSelected(op);
    setResponse(null);
    setFuzzRows([]);
    setResultTab('response');
    const pv = {};
    (op.parameters || []).forEach((p) => { if (p.example !== undefined) pv[paramKey(p)] = p.example; });
    setParamValues(pv);
    setBodyText(exampleBody(op, spec));
  };

  const timeoutMs = timeoutFromSeconds(timeoutSec);
  const baseOk = isAbsoluteUrl(baseUrl.replace(/\{\{(\w+)\}\}/g, (_, k) => env[k] ?? ''));

  const cancel = () => abortRef.current?.abort();

  const send = async () => {
    if (!selected || sample) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true); setResponse(null); setResultTab('response');
    try {
      const built = buildRequest({ op: selected, spec, baseUrl, paramValues, bodyText, auth, env });
      log(`${built.method} ${built.url}${isProxyEnabled() ? ' (via proxy)' : ''}`);
      setResponse({ ...(await sendBuilt(built, { signal: ctrl.signal, timeoutMs })), built });
    } catch (e) { setResponse({ error: isCancel(e) || /Base URL/.test(e.message) ? e.message : describeNetworkError(e) }); }
    abortRef.current = null;
    setBusy(false);
  };

  const runFuzz = async () => {
    if (!selected || sample) return;
    const cases = fuzzCases(selected, spec, paramValues, bodyText);
    if (!cases.length) { log('No fuzz cases for this endpoint'); return; }
    if (typeof window !== 'undefined' && !window.confirm(`This sends ${cases.length} request(s) to ${baseUrl}. Only fuzz APIs you own or are authorized to test. Continue?`)) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setFuzzing(true); setFuzzRows([]); setResultTab('fuzz');
    log(`Fuzzing ${selected.method} ${selected.path}: ${cases.length} case(s)`);
    const rows = [];
    for (const c of cases) {
      if (ctrl.signal.aborted) break;
      try {
        const built = buildRequest({ op: selected, spec, baseUrl, paramValues: c.paramValues, bodyText: c.bodyText, auth, env });
        const res = await sendBuilt(built, { signal: ctrl.signal, timeoutMs });
        rows.push({ label: c.label, status: res.status, length: res.size, flag: res.status >= 500 });
      } catch (e) {
        if (ctrl.signal.aborted) break;
        rows.push({ label: c.label, status: 'err', length: 0, flag: true, note: errText(e) });
      }
      setFuzzRows([...rows]);
    }
    log(ctrl.signal.aborted ? 'Fuzz cancelled' : 'Fuzz complete');
    abortRef.current = null;
    setFuzzing(false);
  };

  const exportFuzz = () => {
    downloadBlob(toCsv(['case', 'status', 'length', 'flagged', 'note'], fuzzRows.map((r) => [r.label, r.status, r.length, r.flag ? 'yes' : 'no', r.note || ''])), 'api-fuzz-results.csv', 'text/csv');
  };

  const shownOps = ops.filter((o) => !filter || `${o.method} ${o.path} ${o.summary}`.toLowerCase().includes(filter.toLowerCase()));

  // What Send would put on the wire, for the request line, Headers tab and Copy as.
  let preview = null;
  if (selected && baseOk) {
    try { preview = buildRequest({ op: selected, spec, baseUrl, paramValues, bodyText, auth, env }); } catch { /* shown on Send */ }
  }
  const dropped = preview ? droppedHeaders(preview.headers) : [];
  const params = (selected?.parameters || []).filter((p) => p.in !== 'body');

  const status = busy ? { state: 'busy', label: 'Sending' }
    : fuzzing ? { state: 'busy', label: `Fuzzing · ${fuzzRows.length} done` }
      : response?.error ? { state: 'error', label: 'Failed' }
        : response ? { state: response.status < 400 ? 'ready' : 'error', label: `${response.status} ${response.statusText}`.trim() }
          : { state: 'idle', label: spec ? 'Spec loaded' : 'No spec' };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-pane={sample ? 'sample' : 'live'} className="flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1">
      {!hideProxyConfig && <ProxyConfig onLogMessage={onLogMessage} />}

      {!spec ? (
        <div className="flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1">
          <p className="text-xs text-slate-300">Import an OpenAPI 3 / Swagger 2 spec (JSON or YAML).</p>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Spec URL" value={specUrl} onChange={(e) => setSpecUrl(e.target.value)} placeholder="spec URL (fetched via proxy if set)" className={`${FIELD} flex-1`} />
            <button type="button" onClick={fetchSpec} disabled={!specUrl.trim()} className={BTN}>Fetch</button>
          </div>
          <textarea aria-label="Spec text" value={specText} onChange={(e) => setSpecText(e.target.value)} rows={14} placeholder="…or paste the spec here" className={`${AREA} min-h-[14rem] flex-1`} />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton icon={FileCode} onClick={() => loadSpec(specText)} disabled={!specText.trim()}>Load spec</PrimaryButton>
            {specError && <p role="alert" className="text-xs text-rose-300">Error: {specError}</p>}
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-3 @3xl:min-h-0 @3xl:flex-1 @3xl:flex-row">
          <aside aria-label="Endpoints" className="flex max-h-72 min-h-0 min-w-0 shrink-0 flex-col border-slate-800 bg-slate-950/60 @3xl:max-h-none @3xl:w-64 @3xl:border-r">
            <div className="border-b border-slate-800 bg-slate-900/70 px-2 py-1">
              <div className="text-xs font-bold text-slate-100">{spec.info?.title || 'API'} <span className="font-normal text-slate-400">{spec.info?.version || ''}</span></div>
              <button type="button" onClick={() => { setSpec(null); setSelected(null); setResponse(null); setFuzzRows([]); }} disabled={sample || busy || fuzzing} className={LINK}>load another spec</button>
            </div>
            <input aria-label="Filter endpoints" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`filter ${ops.length} endpoints…`} className={`${FIELD} m-1.5`} />
            <ul className="min-h-0 flex-1 overflow-auto">
              {shownOps.map((o) => (
                <li key={`${o.method} ${o.path}`}>
                  <button type="button" onClick={() => selectOp(o)} disabled={busy || fuzzing} aria-current={selected === o} className={`block w-full border-b border-slate-800/60 px-2 py-1 text-left text-xs hover:bg-slate-800 ${selected === o ? 'bg-slate-800' : ''}`}>
                    <span className={`inline-block w-14 font-bold ${METHOD_COLORS[o.method] || ''}`}>{o.method}</span><span className="break-all text-slate-100">{o.path}</span>
                    {o.summary && <span className="block truncate text-slate-400">{o.summary}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <div className="flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-auto">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-300" htmlFor={sample ? 'api-base-sample' : 'api-base'}>Base URL</label>
              {servers.length > 1 && (
                <select aria-label="Server" onChange={(e) => setBaseUrl(e.target.value)} value={baseUrl} className={FIELD}>
                  {servers.map((s) => <option key={s}>{s}</option>)}
                </select>
              )}
              <input id={sample ? 'api-base-sample' : 'api-base'} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com" className={`${FIELD} min-w-[12rem] flex-1 font-mono`} />
              <TimeoutField value={timeoutSec} onChange={setTimeoutSec} />
            </div>
            {!baseOk && <p role="alert" className="text-xs text-amber-300">The base URL must be absolute (http:// or https://). This spec declares a relative server URL; enter the full API origin to enable Send.</p>}
            {!selected ? (
              <EmptyState icon={FileCode} title="Pick an endpoint" body="Choose an operation on the left to build a request from the spec." />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-[14rem] flex-1 items-baseline gap-2 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs">
                    <span className={`font-bold ${METHOD_COLORS[selected.method]}`}>{selected.method}</span>
                    <span data-testid="api-request-url" className="min-w-0 break-all text-slate-100">{preview?.url || selected.path}</span>
                  </div>
                  <PrimaryButton onClick={send} disabled={busy || fuzzing || !baseOk || sample}>{busy ? 'Sending…' : 'Send'}</PrimaryButton>
                  <button type="button" onClick={runFuzz} disabled={busy || fuzzing || !baseOk || sample} className={`${BTN} border-rose-500/50 text-rose-200`}><Zap className="h-3.5 w-3.5" />{fuzzing ? 'Fuzzing…' : 'Fuzz endpoint'}</button>
                  {(busy || fuzzing) && <CancelButton onClick={cancel} />}
                </div>
                <Tabs label="Request" value={reqTab} onChange={setReqTab} tabs={[
                  { id: 'params', label: 'Params', count: params.length },
                  { id: 'headers', label: 'Headers', count: preview?.headers ? preview.headers.split('\n').length : 0 },
                  { id: 'body', label: 'Body', count: bodyText ? '•' : 0 },
                  { id: 'auth', label: 'Auth', count: auth.type === 'none' ? 0 : '•' },
                  { id: 'vars', label: 'Variables', count: Object.keys(env).length },
                ]}>
                  <CopyAsMenu request={preview} log={log} />
                </Tabs>
                <div className="h-24 shrink-0 overflow-auto">
                  {reqTab === 'params' && (params.length ? params.map((p) => (
                    <label key={paramKey(p)} className="mb-1 flex items-center gap-2 text-xs">
                      <span className="w-40 shrink-0 truncate text-slate-100" title={p.description || ''}>{p.name} <span className="text-slate-400">({p.in}{p.required ? ', req' : ''})</span></span>
                      <input value={paramValues[paramKey(p)] ?? ''} onChange={(e) => setParamValues({ ...paramValues, [paramKey(p)]: e.target.value })} className={`${FIELD} flex-1 font-mono`} />
                    </label>
                  )) : <p className="text-xs text-slate-300">This operation declares no parameters.</p>)}
                  {reqTab === 'headers' && <pre aria-label="Headers to be sent" className="whitespace-pre-wrap break-all text-xs text-slate-100">{preview?.headers || 'No headers beyond the browser defaults.'}</pre>}
                  {reqTab === 'body' && (selected.method !== 'GET' && selected.method !== 'HEAD'
                    ? <textarea aria-label="Request body" value={bodyText} onChange={(e) => setBodyText(e.target.value)} placeholder={`request body (${bodyContentType(selected) || 'application/json'})`} className={`${AREA} h-full resize-none`} />
                    : <p className="text-xs text-slate-300">{selected.method} requests have no body.</p>)}
                  {reqTab === 'auth' && <AuthEditor auth={auth} setAuth={setAuth} />}
                  {reqTab === 'vars' && <textarea aria-label="Variables" value={varsText} onChange={(e) => setVarsText(e.target.value)} placeholder={'One NAME=value per line, used as {{NAME}}'} className={`${AREA} h-full resize-none`} />}
                </div>
                {dropped.length > 0 && <p className="text-xs text-amber-300">The browser sets or drops these itself, so they are not sent as built: {dropped.join(', ')}.</p>}

                {fuzzRows.length > 0 && (
                  <Tabs label="Results" value={resultTab} onChange={setResultTab} tabs={[{ id: 'response', label: 'Response' }, { id: 'fuzz', label: 'Fuzz results', count: fuzzRows.length }]} />
                )}
                {fuzzRows.length > 0 && resultTab === 'fuzz' ? (
                  <div className="flex min-h-[12rem] flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200">5xx responses and errors are highlighted <button type="button" onClick={exportFuzz} className={`${BTN} ml-auto`}>Export CSV</button></div>
                    <DataTable dense rows={fuzzRows.map((r, i) => ({ ...r, i }))} rowKey="i" columns={[
                      { key: 'label', label: 'Case', render: (r) => <span className={`break-all ${r.flag ? 'font-bold text-amber-200' : ''}`}>{r.label}</span> },
                      { key: 'status', label: 'Status', render: (r) => <span title={r.note} className={r.status === 'err' || r.status >= 500 ? 'text-rose-300' : r.status >= 400 ? 'text-amber-300' : 'text-emerald-300'}>{r.status}</span> },
                      { key: 'length', label: 'Length', align: 'right' },
                    ]} />
                  </div>
                ) : (
                  <ResponsePane response={response} busy={busy} emptyBody="Press Send to call the selected operation." />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
