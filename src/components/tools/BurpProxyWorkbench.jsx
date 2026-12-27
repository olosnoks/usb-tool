import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeftRight, Crosshair, FolderOpen } from 'lucide-react';
import { isProxyEnabled, describeNetworkError } from '../../utils/netClient';
import { sendHttp, timeoutFromSeconds, downloadBlob, toCsv } from '../../utils/httpSend';
import { historyToHar, harToRequests, loadHistory, saveHistory, clearHistory, HISTORY_CAP } from '../../utils/httpHar';
import { countMarkers, applyAllMarkers } from '../../utils/intruder';
import { CODECS, jwtDecode } from '../../utils/codec';
import { md5Hex } from '../../utils/md5';
import { parseCurl, parseRawHttp } from '../../utils/httpImport';
import { lineDiff, diffStats } from '../../utils/diff';
import {
  NO_AUTH, applyAuth, stripAuth, redactRequestHeaders, droppedHeaders, parseQuery,
  loadCollection, storeCollection, addToCollection, diffTooLarge,
} from '../../utils/httpRequest';
import { DataTable, EmptyState } from '../common/product';
import {
  AREA, BTN, FIELD, LINK, AuthEditor, CancelButton, CopyAsMenu, ParamsEditor, PrimaryButton, Rail,
  ResponsePane, SideBySide, Tabs, TimeoutField, METHOD_COLORS,
} from './HttpWorkbenchViews';
import {
  SAMPLE_REQUEST, SAMPLE_RESPONSE, SAMPLE_HISTORY, SAMPLE_COLLECTION, SAMPLE_INTRUDER, SAMPLE_COMPARE, SAMPLE_DECODER_INPUT,
} from '../../data/samples/httpWorkbenchSample';
import ProxyConfig from './common/ProxyConfig';
import WordlistPicker from './common/WordlistPicker';

/**
 * Burp-style web request toolkit (within browser limits).
 *  - Repeater: craft HTTP/HTTPS requests, multi-view response, history, collection.
 *  - Intruder: sniper / battering-ram / pitchfork / cluster-bomb with grep-match.
 *  - Comparer: side-by-side line diff of two responses/texts.
 *  - Decoder: Base64/URL/Hex/HTML, JWT decode, hashing, smart-decode.
 *
 * A browser cannot be a transparent intercepting proxy; requests go through fetch
 * and are CORS-limited. Configure a proxy to reach arbitrary hosts.
 *
 * `sample` fills every tab with static example data: nothing is sent or saved.
 */
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const MODES = [
  { id: 'repeater', label: 'Repeater' }, { id: 'intruder', label: 'Intruder' },
  { id: 'comparer', label: 'Comparer' }, { id: 'decoder', label: 'Decoder' },
];
const SAMPLE_REASON = 'This is example data. Exit the example to send requests.';

function normalizeUrl(raw) {
  const u = (raw || '').trim();
  if (!u) return u;
  if (/^https?:\/\//i.test(u)) return u;
  return `https://${u}`;
}

function parseHeaders(text) {
  const h = {};
  (text || '').split('\n').forEach((line) => {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k) h[k] = v;
    }
  });
  return h;
}

async function sendRequest({ method, url, headers, body }, { signal, timeoutMs } = {}) {
  const opts = { method, headers: parseHeaders(headers), redirect: 'follow' };
  if (method !== 'GET' && method !== 'HEAD' && body) opts.body = body;
  return sendHttp(normalizeUrl(url), opts, { signal, timeoutMs });
}

const isCancel = (e) => e?.name === 'AbortError' || e?.name === 'TimeoutError';
const errText = (e) => (isCancel(e) ? e.message : describeNetworkError(e));

/** Method, URL, headers, body and auth as one editable request. */
function useRequest(initial) {
  const [method, setMethod] = useState(initial?.method || 'GET');
  const [url, setUrl] = useState(initial?.url || '');
  const [headers, setHeaders] = useState(initial?.headers || '');
  const [body, setBody] = useState(initial?.body || '');
  const [auth, setAuth] = useState(initial?.auth || NO_AUTH);
  const load = (r) => { setMethod(r.method); setUrl(r.url); setHeaders(r.headers || ''); setBody(r.body || ''); setAuth(r.auth || NO_AUTH); };
  return { method, url, headers, body, auth, setMethod, setUrl, setHeaders, setBody, setAuth, load };
}

export default function BurpProxyWorkbench({ onLogMessage, hideProxyConfig = false, tab: controlledTab, onTabChange, onStatus, sample = false }) {
  const [ownTab, setOwnTab] = useState('repeater');
  const tab = controlledTab || ownTab;
  const setTab = onTabChange || setOwnTab;
  const req = useRequest(sample ? SAMPLE_REQUEST : null);
  const sampleAttack = useRequest(SAMPLE_INTRUDER.request);
  const [cmpA, setCmpA] = useState(sample ? SAMPLE_COMPARE.a : '');
  const [cmpB, setCmpB] = useState(sample ? SAMPLE_COMPARE.b : '');
  const [timeoutSec, setTimeoutSec] = useState('30');
  const [repeaterStatus, setRepeaterStatus] = useState({ state: 'idle', label: 'Idle' });
  const [intruderStatus, setIntruderStatus] = useState({ state: 'idle', label: 'Idle' });

  const log = (msg) => onLogMessage?.(msg);
  const shared = { log, sample, timeoutMs: timeoutFromSeconds(timeoutSec), timeoutSec, setTimeoutSec };
  const toComparer = (text, slot) => { if (slot === 'b') setCmpB(text); else setCmpA(text); setTab('comparer'); };

  const status = tab === 'repeater' ? repeaterStatus : tab === 'intruder' ? intruderStatus : { state: 'idle', label: 'Local only' };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-pane={sample ? 'sample' : 'live'} className="flex min-w-0 flex-col @3xl:min-h-0 @3xl:flex-1">
      {!hideProxyConfig && <ProxyConfig onLogMessage={onLogMessage} />}
      {!onTabChange && <Tabs label="Toolkit" tabs={MODES} value={tab} onChange={setTab} />}
      {/* Repeater and Intruder stay mounted so a response or a running attack survives a tab switch. */}
      <div className={tab === 'repeater' ? 'flex min-w-0 flex-col @3xl:min-h-0 @3xl:flex-1' : 'hidden'}>
        <Repeater req={req} {...shared} toComparer={toComparer} onStatus={setRepeaterStatus} />
      </div>
      <div className={tab === 'intruder' ? 'flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-auto' : 'hidden'}>
        <Intruder req={sample ? sampleAttack : req} {...shared} toComparer={toComparer} onStatus={setIntruderStatus} />
      </div>
      {tab === 'comparer' && <Comparer a={cmpA} b={cmpB} setA={setCmpA} setB={setCmpB} sample={sample} />}
      {tab === 'decoder' && <Decoder sample={sample} />}
    </div>
  );
}

function ImportPanel({ req, log, onDone }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const doImport = (fn, kind) => {
    try {
      const r = fn(text);
      if (!r.url) throw new Error('No URL found in that text.');
      req.load(r);
      log(`Imported ${kind} request: ${r.method} ${r.url}`);
      onDone();
    } catch (e) { setError(e.message); log(`Import failed: ${e.message}`); }
  };
  return (
    <div className="space-y-1">
      <textarea aria-label="curl or raw HTTP to import" value={text} onChange={(e) => { setText(e.target.value); setError(''); }} rows={5}
        placeholder="Paste a curl command or a raw HTTP request, then parse…" className={AREA} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => doImport(parseCurl, 'curl')} className={BTN}>Parse as curl</button>
        <button type="button" onClick={() => doImport(parseRawHttp, 'raw')} className={BTN}>Parse as raw HTTP</button>
        {error && <span role="alert" className="text-xs text-rose-300">Import failed: {error}</span>}
      </div>
    </div>
  );
}

/** Request line (method, URL, actions) over the Params / Headers / Body / Auth tabs. */
function RequestBuilder({ req, log, onEnter, markerHint, actions, extra }) {
  const [tab, setTab] = useState('params');
  const [importing, setImporting] = useState(false);
  const { method, url, headers, body, auth } = req;
  const hint = markerHint ? ' — use {{marker}} to fuzz' : '';
  const notes = [];
  const dropped = droppedHeaders(applyAuth(headers, auth));
  if (dropped.length) notes.push(`The browser sets or drops these itself, so they are not sent as typed: ${dropped.join(', ')}.`);
  if (body && (method === 'GET' || method === 'HEAD')) notes.push(`A ${method} request is sent without its body.`);
  if (headers.includes('[redacted]')) notes.push('A header value is the [redacted] placeholder from saved history. Type the real value before sending.');
  return (
    <div className="shrink-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[14rem] flex-1">
          <select aria-label="Method" value={method} onChange={(e) => req.setMethod(e.target.value)} className={`${FIELD} rounded-r-none font-bold ${METHOD_COLORS[method] || ''}`}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input aria-label="Request URL" type="text" placeholder="https://example.com/api" value={url} onChange={(e) => req.setUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }} className={`${FIELD} flex-1 rounded-l-none border-l-0 py-1.5 font-mono`} />
        </div>
        {actions}
      </div>
      <Tabs label="Request" value={tab} onChange={setTab} tabs={[
        { id: 'params', label: 'Params', count: parseQuery(url).params.length },
        { id: 'headers', label: 'Headers', count: headers.split('\n').filter((l) => l.includes(':')).length },
        { id: 'body', label: 'Body', count: body ? '•' : 0 },
        { id: 'auth', label: 'Auth', count: auth.type === 'none' ? 0 : '•' },
      ]}>
        <button type="button" aria-expanded={importing} onClick={() => setImporting((o) => !o)} className={LINK}>Import request (curl / raw HTTP)</button>
        <CopyAsMenu request={{ method, url, headers: applyAuth(headers, auth), body }} log={log} />
        {extra}
      </Tabs>
      {importing && <ImportPanel req={req} log={log} onDone={() => setImporting(false)} />}
      <div className="h-24 overflow-auto">
        {tab === 'params' && <ParamsEditor url={url} setUrl={req.setUrl} />}
        {tab === 'headers' && <textarea aria-label="Request headers" placeholder={`Request headers (one per line, Key: Value)${hint}`} value={headers} onChange={(e) => req.setHeaders(e.target.value)} className={`${AREA} h-full resize-none`} />}
        {tab === 'body' && <textarea aria-label="Request body" placeholder={`Request body${hint}`} value={body} onChange={(e) => req.setBody(e.target.value)} className={`${AREA} h-full resize-none`} />}
        {tab === 'auth' && <AuthEditor auth={auth} setAuth={req.setAuth} />}
      </div>
      {notes.map((n) => <p key={n} className="text-xs text-amber-300">{n}</p>)}
    </div>
  );
}

function Repeater({ req, log, sample, toComparer, timeoutMs, timeoutSec, setTimeoutSec, onStatus }) {
  const [response, setResponse] = useState(sample ? SAMPLE_RESPONSE : null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(() => (sample ? SAMPLE_HISTORY : loadHistory()));
  const [collection, setCollection] = useState(() => (sample ? SAMPLE_COLLECTION : loadCollection()));
  const abortRef = useRef(null);
  const fileRef = useRef(null);
  const { method, url, headers, body, auth } = req;

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (busy) onStatus({ state: 'busy', label: 'Sending' });
    else if (!response) onStatus({ state: 'idle', label: 'Idle' });
    else if (response.error) onStatus({ state: 'error', label: /cancel/i.test(response.error) ? 'Cancelled' : /timed out/i.test(response.error) ? 'Timed out' : 'Failed' });
    else onStatus({ state: response.status < 400 ? 'ready' : 'error', label: `${response.status} ${response.statusText}`.trim() });
  }, [busy, response]); // eslint-disable-line react-hooks/exhaustive-deps

  // Credentials never reach localStorage: headers are redacted and auth secrets blanked.
  const commitHistory = (next) => {
    const capped = next.slice(0, HISTORY_CAP);
    if (!sample) saveHistory(capped.map((e) => ({ ...e, req: { ...e.req, headers: redactRequestHeaders(e.req.headers, e.req.auth), auth: stripAuth(e.req.auth) } })));
    return capped;
  };

  const send = async () => {
    if (!url.trim() || busy || sample) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setResponse(null);
    log(`${method} ${url}${isProxyEnabled() ? ' (via proxy)' : ' (direct)'}`);
    try {
      const res = await sendRequest({ method, url, headers: applyAuth(headers, auth), body }, { signal: ctrl.signal, timeoutMs });
      setResponse(res);
      setHistory((h) => commitHistory([{ req: { method, url, headers, body, auth }, res, status: res.status, statusText: res.statusText, size: res.size, timeMs: res.timeMs, startedAt: Date.now() }, ...h]));
      log(`Response ${res.status} ${res.statusText} — ${res.size} bytes, ${res.timeMs}ms`);
    } catch (e) {
      setResponse({ error: errText(e) });
      log(`${isCancel(e) ? '' : 'Error: '}${errText(e)}`);
    }
    abortRef.current = null;
    setBusy(false);
  };

  const restore = (r, res) => { req.load(r); if (!busy) setResponse(res || null); };

  const exportHar = () => {
    // credential headers (Authorization, Cookie, API keys) are redacted in exported files, as in saved history
    const redacted = history.map((e) => ({ ...e, req: { ...e.req, headers: redactRequestHeaders(applyAuth(e.req?.headers, e.req?.auth), e.req?.auth) } }));
    downloadBlob(JSON.stringify(historyToHar(redacted), null, 2), `repeater-history-${new Date().toISOString().slice(0, 10)}.har`, 'application/json');
    log(`Exported ${history.length} history entr${history.length === 1 ? 'y' : 'ies'} as HAR`);
  };

  const [harError, setHarError] = useState('');
  const importHar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const reqs = harToRequests(await file.text());
      const entries = reqs.map((r) => ({ req: { method: r.method, url: r.url, headers: r.headers, body: r.body }, status: r.status, statusText: r.statusText, size: r.size, timeMs: r.timeMs, startedAt: Date.now() }));
      setHistory((h) => commitHistory([...entries, ...h]));
      setHarError('');
      log(`Imported ${entries.length} request(s) from HAR`);
    } catch (err) { setHarError(err.message); log(`HAR import failed: ${err.message}`); }
  };

  const updateCollection = (next) => { setCollection(next); if (!sample) storeCollection(next); };

  return (
    <div className="flex min-w-0 flex-col gap-3 @3xl:min-h-0 @3xl:flex-1 @3xl:flex-row">
      <Rail
        canSave={!!url.trim()}
        collection={collection}
        history={history}
        historyCap={HISTORY_CAP}
        onRestore={restore}
        onSave={(name) => updateCollection(addToCollection(collection, name, { method, url, headers, body, auth }))}
        onRemove={(name) => updateCollection(collection.filter((c) => c.name !== name))}
        onExport={exportHar}
        onImport={() => fileRef.current?.click()}
        onClear={() => { if (!sample) clearHistory(); setHistory([]); log('History cleared'); }}
      />
      <input ref={fileRef} type="file" accept=".har,application/json" aria-label="HAR file" onChange={importHar} className="hidden" />
      <div className="order-1 flex min-w-0 flex-col gap-2 @3xl:order-2 @3xl:min-h-0 @3xl:flex-1 @3xl:overflow-auto">
        {harError && <p role="alert" className="text-xs text-rose-300">HAR import failed: {harError}</p>}
        <RequestBuilder req={req} log={log} onEnter={send} extra={<TimeoutField value={timeoutSec} onChange={setTimeoutSec} />}
          actions={(
            <>
              <PrimaryButton onClick={send} disabled={busy || sample || !url.trim()} title={sample ? SAMPLE_REASON : undefined}>{busy ? 'Sending…' : 'Send'}</PrimaryButton>
              {busy && <CancelButton onClick={() => abortRef.current?.abort()} />}
            </>
          )} />
        <ResponsePane response={response} busy={busy} toComparer={toComparer} />
      </div>
    </div>
  );
}

const ATTACKS = [
  { id: 'sniper', label: 'Sniper (one position at a time)' },
  { id: 'battering', label: 'Battering ram (same payload, all positions)' },
  { id: 'pitchfork', label: 'Pitchfork (parallel sets)' },
  { id: 'clusterbomb', label: 'Cluster bomb (all combinations)' },
];

function buildJobs(attack, positions, sets) {
  if (positions === 0) return [];
  if (attack === 'sniper') {
    const list = sets[0] || [];
    const jobs = [];
    for (let p = 0; p < positions; p++) for (const pl of list) jobs.push({ values: Array.from({ length: positions }, (_, i) => (i === p ? pl : null)), label: `p${p + 1}=${pl}` });
    return jobs;
  }
  if (attack === 'battering') {
    return (sets[0] || []).map((pl) => ({ values: Array(positions).fill(pl), label: pl }));
  }
  if (attack === 'pitchfork') {
    const len = Math.min(...Array.from({ length: positions }, (_, i) => (sets[i] || []).length));
    const jobs = [];
    for (let k = 0; k < len; k++) { const vals = Array.from({ length: positions }, (_, i) => sets[i][k]); jobs.push({ values: vals, label: vals.join(' | ') }); }
    return jobs;
  }
  // cluster bomb
  let combos = [[]];
  for (let i = 0; i < positions; i++) {
    const set = sets[i] || [];
    const next = [];
    for (const c of combos) for (const pl of set) next.push([...c, pl]);
    combos = next;
  }
  return combos.map((vals) => ({ values: vals, label: vals.join(' | ') }));
}

function Intruder({ req, log, sample, toComparer, timeoutMs, timeoutSec, setTimeoutSec, onStatus }) {
  const { method, url, headers, body, auth } = req;
  const [attack, setAttack] = useState('sniper');
  const [payloadText, setPayloadText] = useState(sample ? SAMPLE_INTRUDER.payloads : '');
  const [perPos, setPerPos] = useState({}); // { posIndex: payloadText } for pitchfork/cluster
  const [grep, setGrep] = useState(sample ? SAMPLE_INTRUDER.grep : '');
  const [results, setResults] = useState(sample ? SAMPLE_INTRUDER.results : []);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [sort, setSort] = useState({ key: 'idx', dir: 1 });
  const [filter, setFilter] = useState('');
  const cancelRef = useRef(false);
  const abortRef = useRef(null);

  const positions = countMarkers([url, headers, body]);
  const multiSet = attack === 'pitchfork' || attack === 'clusterbomb';
  const linesOf = (t) => (t || '').split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.length > 0);

  // Leaving the tool stops a running attack.
  useEffect(() => () => { cancelRef.current = true; abortRef.current?.abort(); }, []);
  useEffect(() => {
    if (running) onStatus({ state: 'busy', label: `Attacking ${progress.done}/${progress.total}` });
    else if (results.length) onStatus({ state: 'ready', label: `${results.length} result(s)` });
    else onStatus({ state: 'idle', label: 'Idle' });
  }, [running, progress.done, results.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (sample || running) return;
    const sets = multiSet
      ? Array.from({ length: positions }, (_, i) => linesOf(perPos[i]))
      : [linesOf(payloadText)];
    if (!url.trim() || positions === 0 || sets.every((s) => s.length === 0)) {
      log('Intruder needs a URL, at least one {{marker}}, and payloads.');
      return;
    }
    const jobs = buildJobs(attack, positions, sets);
    if (jobs.length === 0) { log('No payload combinations to run.'); return; }
    setRunning(true);
    setResults([]);
    cancelRef.current = false;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProgress({ done: 0, total: jobs.length });
    log(`Intruder (${attack}): ${positions} position(s), ${jobs.length} request(s)`);

    let done = 0;
    const collected = [];
    const concurrency = 5;
    let idx = 0;
    const worker = async () => {
      while (idx < jobs.length) {
        if (cancelRef.current) return;
        const myIdx = idx++;
        const job = jobs[myIdx];
        const fields = applyAllMarkers({ url, headers, body }, job.values);
        let row;
        try {
          const res = await sendRequest({ method, url: fields.url, headers: applyAuth(fields.headers, auth), body: fields.body }, { signal: ctrl.signal, timeoutMs });
          row = { idx: myIdx + 1, label: job.label, status: res.status, length: res.size, timeMs: res.timeMs, match: grep ? (res.isBinary ? false : res.body.includes(grep)) : null, body: res.isBinary ? null : res.body };
        } catch (e) {
          if (isCancel(e) && cancelRef.current) return; // user cancelled: drop the aborted in-flight request
          row = { idx: myIdx + 1, label: job.label, status: 'err', length: 0, timeMs: 0, match: null, error: errText(e) };
        }
        done += 1;
        collected.push(row);
        setProgress({ done, total: jobs.length });
        setResults([...collected]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
    log(cancelRef.current ? 'Intruder cancelled' : 'Intruder complete');
    abortRef.current = null;
    setRunning(false);
  };

  const sorted = [...results]
    .filter((r) => !filter || String(r.label).toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => {
      const va = a[sort.key]; const vb = b[sort.key];
      if (va === vb) return 0;
      return (va > vb ? 1 : -1) * sort.dir;
    });
  const toggleSort = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }));
  const th = (key, text) => (
    <button type="button" onClick={() => toggleSort(key)} className="font-bold uppercase hover:text-slate-50">{text}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>
  );
  const exportCsv = () => downloadBlob(toCsv(['#', 'payload', 'status', 'length', 'time_ms', 'match'], results.map((r) => [r.idx, r.label, r.status, r.length, r.timeMs, r.match === null ? '' : r.match ? 'yes' : 'no'])), 'intruder-results.csv', 'text/csv');

  const columns = [
    { key: 'idx', label: th('idx', '#'), width: '3rem' },
    { key: 'label', label: th('label', 'Payload'), render: (r) => <span className="break-all">{r.label}</span> },
    { key: 'status', label: th('status', 'Status'), render: (r) => <span className={r.status === 'err' ? 'text-rose-300' : r.status < 400 ? 'text-emerald-300' : 'text-amber-300'} title={r.error}>{r.status}</span> },
    { key: 'length', label: th('length', 'Length'), align: 'right' },
    { key: 'timeMs', label: th('timeMs', 'Time'), align: 'right', render: (r) => `${r.timeMs} ms` },
    ...(grep ? [{ key: 'match', label: th('match', 'Match'), render: (r) => (r.match ? <b className="text-amber-300">yes</b> : <span className="text-slate-400">no</span>) }] : []),
    { key: 'cmp', label: '', render: (r) => r.body != null && <button type="button" onClick={() => toComparer(r.body, 'b')} className={LINK}>→cmp</button> },
  ];

  return (
    <>
      <RequestBuilder req={req} log={log} onEnter={run} markerHint extra={<TimeoutField value={timeoutSec} onChange={setTimeoutSec} />}
        actions={(
          <>
            <PrimaryButton icon={Crosshair} onClick={run} disabled={running || sample} title={sample ? SAMPLE_REASON : undefined}>
              {running ? `Attacking ${progress.done}/${progress.total}` : 'Start attack'}
            </PrimaryButton>
            {running && <CancelButton onClick={() => { cancelRef.current = true; abortRef.current?.abort(); }} />}
          </>
        )} />
      <p className="text-xs text-amber-300">Only attack systems you own or are authorised to test.</p>
      <div className="flex min-w-0 flex-col gap-3 @3xl:flex-row">
        <div className="flex min-w-0 shrink-0 flex-col gap-2 @3xl:w-72">
          <select aria-label="Attack type" value={attack} onChange={(e) => setAttack(e.target.value)} className={FIELD}>
            {ATTACKS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
          <span className="text-xs text-slate-300">{positions} marker position(s) — mark with <code>{'{{value}}'}</code></span>
          {multiSet ? (
            Array.from({ length: positions }, (_, i) => (
              <textarea key={i} value={perPos[i] || ''} onChange={(e) => setPerPos((p) => ({ ...p, [i]: e.target.value }))} rows={3}
                aria-label={`Payload set ${i + 1}`} placeholder={`Payload set for position ${i + 1} (one per line)`} className={AREA} />
            ))
          ) : (
            <>
              <WordlistPicker max={20000} label="Payloads" onLoad={(lines) => setPayloadText(lines.join('\n'))} />
              <textarea aria-label="Payloads" value={payloadText} onChange={(e) => setPayloadText(e.target.value)} rows={5} placeholder="Payloads (one per line)" className={AREA} />
            </>
          )}
          <input aria-label="Grep match" value={grep} onChange={(e) => setGrep(e.target.value)} placeholder="grep-match: flag responses containing this" className={FIELD} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {results.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <input aria-label="Filter payloads" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter payloads…" className={FIELD} />
                <span className="text-xs text-slate-300">{sorted.length} of {results.length} row(s)</span>
                {!running && <button type="button" onClick={exportCsv} className={`${BTN} ml-auto`}>Export CSV</button>}
              </div>
              <DataTable dense rowKey="idx" rows={sorted} columns={columns} maxHeight="45vh" />
            </>
          ) : (
            <EmptyState icon={Crosshair} title="No results yet" body="Mark a position with {{value}}, give one payload per line and press Start attack." />
          )}
        </div>
      </div>
    </>
  );
}

function Comparer({ a, b, setA, setB, sample }) {
  const [rows, setRows] = useState(() => (sample ? lineDiff(a, b) : null));
  const [error, setError] = useState('');
  const compare = () => {
    if (diffTooLarge(a, b)) { setRows(null); setError('These texts have too many lines to compare in the browser. Compare a smaller section.'); return; }
    setError('');
    setRows(lineDiff(a, b));
  };
  const stats = rows ? diffStats(rows) : null;
  return (
    <div className="flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1">
      <div className="grid shrink-0 grid-cols-1 gap-2 @md:grid-cols-2">
        <textarea aria-label="Comparer A" value={a} onChange={(e) => setA(e.target.value)} rows={5} placeholder="A: paste text, or use → Comparer A on a response" className={AREA} />
        <textarea aria-label="Comparer B" value={b} onChange={(e) => setB(e.target.value)} rows={5} placeholder="B: paste text, or use → Comparer B on a response" className={AREA} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <PrimaryButton icon={ArrowLeftRight} onClick={compare} disabled={!a && !b}>Compare</PrimaryButton>
        <button type="button" onClick={() => { setA(b); setB(a); setRows(null); }} className={BTN}>Swap</button>
        {stats && <span className="text-xs text-slate-200"><span className="text-emerald-300">+{stats.added} added</span> · <span className="text-rose-300">-{stats.removed} removed</span> · {stats.same} unchanged</span>}
        {error && <span role="alert" className="text-xs text-rose-300">{error}</span>}
      </div>
      {rows
        ? <div className="flex min-h-0 flex-1 flex-col"><SideBySide rows={rows} /></div>
        : <EmptyState icon={ArrowLeftRight} title="Nothing compared yet" body="Fill both sides, then press Compare for a line-by-line, side-by-side diff." />}
    </div>
  );
}

function Decoder({ sample }) {
  const [input, setInput] = useState(sample ? SAMPLE_DECODER_INPUT : '');
  const [output, setOutput] = useState(() => (sample ? jwtDecode(SAMPLE_DECODER_INPUT) : ''));
  const [error, setError] = useState('');

  const apply = (fn) => { try { setOutput(fn(input)); setError(''); } catch (e) { setError(e.message); } };
  const hash = async (alg) => {
    try {
      if (alg === 'MD5') { setOutput(md5Hex(input)); setError(''); return; }
      const buf = await crypto.subtle.digest(alg, new TextEncoder().encode(input));
      setOutput(Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''));
      setError('');
    } catch (e) { setError(e.message); }
  };
  const smartDecode = () => {
    for (const c of CODECS) {
      try { const d = c.decode(input); if (d && d !== input && /[\x20-\x7e]/.test(d)) { setOutput(`[${c.label}]\n${d}`); setError(''); return; } } catch { /* next */ }
    }
    setError('Smart decode could not interpret the input.');
  };

  const group = 'flex flex-wrap items-center gap-1.5';
  return (
    <div className="flex min-w-0 flex-col gap-2 @3xl:min-h-0 @3xl:flex-1">
      <textarea aria-label="Decoder input" placeholder="Input" rows={6} value={input} onChange={(e) => setInput(e.target.value)} className={AREA} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton icon={FolderOpen} onClick={smartDecode} disabled={!input}>Smart decode</PrimaryButton>
        {CODECS.map((c) => (
          <span key={c.id} className={group}>
            <button type="button" onClick={() => apply(c.encode)} className={BTN}>{c.label} enc</button>
            <button type="button" onClick={() => apply(c.decode)} className={BTN}>{c.label} dec</button>
          </span>
        ))}
        <span className={group}>
          <button type="button" onClick={() => apply(jwtDecode)} className={BTN}>JWT decode</button>
          {['MD5', 'SHA-1', 'SHA-256'].map((a) => <button type="button" key={a} onClick={() => hash(a)} className={BTN}>{a}</button>)}
        </span>
        <button type="button" onClick={() => { setInput(output.replace(/^\[[^\]]+\]\n/, '')); setOutput(''); }} className={BTN}>↑ output → input</button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-300">Error: {error}</p>}
      <textarea aria-label="Decoder output" placeholder="Output" readOnly value={output} className={`${AREA} min-h-[14rem] flex-1`} />
    </div>
  );
}
