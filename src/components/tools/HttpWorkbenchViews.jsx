import React, { useEffect, useMemo, useState } from 'react';
import { Send, X, Save, Trash2 } from 'lucide-react';
import { useAccent, DataTable, EmptyState } from '../common/product';
import { hexDumpBytes, downloadBlob } from '../../utils/httpSend';
import { toCurl, toFetch, toPowerShell, toPython } from '../../utils/httpImport';
import { parseQuery, editParam, pairRows } from '../../utils/httpRequest';

// View parts shared by the HTTP Workbench's Repeater, Intruder and API client.

export const METHOD_COLORS = { GET: 'text-emerald-300', POST: 'text-amber-300', PUT: 'text-sky-300', PATCH: 'text-violet-300', DELETE: 'text-rose-300', HEAD: 'text-slate-300', OPTIONS: 'text-slate-300' };

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500';
export const AREA = `${FIELD} w-full font-mono leading-relaxed`;
export const BTN = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40';
export const LINK = 'text-xs text-slate-300 underline-offset-2 hover:text-slate-50 hover:underline disabled:opacity-40';

export function PrimaryButton({ children, icon: Icon = Send, ...rest }) {
  const a = useAccent();
  return (
    <button type="button" {...rest} className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded px-4 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-40 ${a.solid}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />{children}
    </button>
  );
}

export function CancelButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded border border-rose-500/60 bg-rose-500/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-rose-200 hover:bg-rose-500/30">
      <X className="h-3.5 w-3.5" aria-hidden="true" />Cancel
    </button>
  );
}

/** Underlined tab strip. */
export function Tabs({ tabs, value, onChange, label, children }) {
  const a = useAccent();
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-x-1 border-b border-slate-800">
      <div role="tablist" aria-label={label} className="flex flex-wrap">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={value === t.id}
            disabled={t.disabled}
            onClick={() => onChange(t.id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${value === t.id ? `border-current ${a.text}` : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {t.label}{t.count ? <span className="ml-1 rounded bg-slate-800 px-1 text-[10px] text-slate-200">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2 pb-1">{children}</div>}
    </div>
  );
}

export function TimeoutField({ value, onChange }) {
  return (
    <label className="inline-flex items-center gap-1 text-xs text-slate-300">
      Timeout <input aria-label="Timeout seconds" value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} w-12 text-center`} /> s
    </label>
  );
}

export function CopyAsMenu({ request, log }) {
  const [open, setOpen] = useState(false);
  const FORMATS = [['curl', toCurl], ['fetch', toFetch], ['PowerShell', toPowerShell], ['Python requests', toPython]];
  const pick = (name, fn) => { navigator.clipboard?.writeText(fn(request)); log(`Copied as ${name}`); setOpen(false); };
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={!request?.url} aria-haspopup="menu" aria-expanded={open} className={BTN}>Copy as ▾</button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-40 rounded border border-slate-700 bg-slate-900 shadow-lg shadow-black/60">
          {FORMATS.map(([name, fn]) => (
            <button key={name} type="button" role="menuitem" onClick={() => pick(name, fn)} className="block w-full px-3 py-1.5 text-left text-xs text-slate-100 hover:bg-slate-800">{name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Key / value grid over the URL's query string; the last row adds a parameter. */
export function ParamsEditor({ url, setUrl }) {
  const { params } = parseQuery(url);
  const rows = [...params, { key: '', value: '' }];
  return (
    <div data-params className="min-w-0">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_1.5rem] gap-x-1 gap-y-1 text-xs">
        <span className="font-bold uppercase tracking-wider text-slate-300">Key</span>
        <span className="font-bold uppercase tracking-wider text-slate-300">Value</span>
        <span />
        {rows.map((p, i) => (
          <React.Fragment key={i}>
            <input aria-label={`Parameter ${i + 1} name`} value={p.key} onChange={(e) => setUrl(editParam(url, i, { key: e.target.value }))} placeholder={i === params.length ? 'add parameter' : ''} className={`${FIELD} font-mono`} />
            <input aria-label={`Parameter ${i + 1} value`} value={p.value} onChange={(e) => setUrl(editParam(url, i, { value: e.target.value }))} className={`${FIELD} font-mono`} />
            {i < params.length
              ? <button type="button" aria-label={`Remove parameter ${i + 1}`} onClick={() => setUrl(editParam(url, i, null))} className="text-slate-300 hover:text-rose-300"><X className="h-3.5 w-3.5" /></button>
              : <span />}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function AuthEditor({ auth, setAuth }) {
  const field = (key, label, props) => (
    <label className="flex min-w-0 items-center gap-2 text-xs text-slate-300">
      <span className="w-20 shrink-0">{label}</span>
      <input aria-label={label} value={auth[key] || ''} onChange={(e) => setAuth({ ...auth, [key]: e.target.value })} className={`${FIELD} w-full max-w-sm font-mono`} {...props} />
    </label>
  );
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-2 text-xs text-slate-300">
        <span className="w-20 shrink-0">Type</span>
        <select aria-label="Auth type" value={auth.type} onChange={(e) => setAuth({ ...auth, type: e.target.value })} className={FIELD}>
          <option value="none">None</option><option value="bearer">Bearer</option><option value="basic">Basic</option><option value="apikey">API key</option>
        </select>
      </label>
      {auth.type === 'bearer' && field('token', 'Token')}
      {auth.type === 'basic' && <>{field('user', 'User')}{field('pass', 'Password', { type: 'password' })}</>}
      {auth.type === 'apikey' && <>{field('headerName', 'Header')}{field('token', 'Key')}</>}
    </div>
  );
}

function prettyBody(body, contentType) {
  if (/json/i.test(contentType || '') || /^\s*[[{]/.test(body)) {
    try { return JSON.stringify(JSON.parse(body), null, 2); } catch { /* not JSON */ }
  }
  return body;
}

// Render text with case-insensitive <mark> highlights for a search term.
function Highlighted({ text, term }) {
  if (!term) return <>{text}</>;
  const parts = [];
  const lower = text.toLowerCase();
  const t = term.toLowerCase();
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const idx = lower.indexOf(t, i);
    if (idx < 0) { parts.push(text.slice(i)); break; }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(<mark key={k++} className="bg-amber-400/40 text-amber-100">{text.slice(idx, idx + term.length)}</mark>);
    i = idx + term.length;
  }
  return <>{parts}</>;
}

// Larger bodies are cut on screen; Save response still writes every byte.
const SHOWN_CHARS = 200000;
const clip = (s) => (s.length > SHOWN_CHARS ? `${s.slice(0, SHOWN_CHARS)}\n… ${s.length - SHOWN_CHARS} more characters not shown; use Save response …` : s);

function useObjectUrl(bytes, type) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!bytes || typeof URL.createObjectURL !== 'function') return undefined;
    const u = URL.createObjectURL(new Blob([bytes], { type }));
    setUrl(u);
    return () => { URL.revokeObjectURL(u); setUrl(''); };
  }, [bytes, type]);
  return url;
}

const PRE = 'min-h-0 flex-1 overflow-auto bg-slate-950 p-2 text-xs leading-relaxed text-slate-100';

function Figure({ label, value, unit, tone }) {
  const a = useAccent();
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-xs font-bold uppercase tracking-wider text-slate-300">{label}</span>
      <span className={`text-xl font-bold tabular-nums ${tone || a.text}`}>{value}</span>
      <span className="text-xs text-slate-300">{unit}</span>
    </span>
  );
}

/** Status / time / size strip and the Pretty, Raw, Headers, Hex and Preview tabs. */
export function ResponsePane({ response, busy, toComparer, actions, emptyBody }) {
  const [picked, setPicked] = useState('pretty');
  const [search, setSearch] = useState('');
  const ok = response && !response.error;
  const binary = ok && !!response.isBinary;
  const type = ok ? response.contentType || response.headers.find(([k]) => k.toLowerCase() === 'content-type')?.[1] || '' : '';
  const image = /^image\//i.test(type);
  const view = binary && (picked === 'pretty' || picked === 'raw') ? 'hex' : picked;
  const bytes = useMemo(() => (ok ? response.bytes || new TextEncoder().encode(response.body || '') : null), [ok, response]);
  const imageUrl = useObjectUrl(ok && image && view === 'preview' ? bytes : null, type);
  const text = useMemo(() => {
    if (!ok) return '';
    if (view === 'hex') return hexDumpBytes(bytes);
    if (view === 'headers') return response.headers.map(([k, v]) => `${k}: ${v}`).join('\n');
    if (view === 'preview') return '';
    return clip(view === 'pretty' ? prettyBody(response.body, type) : response.body);
  }, [ok, view, bytes, response, type]);

  if (!ok) {
    return (
      <section aria-label="Response" className="flex min-h-[14rem] flex-1 flex-col">
        {response?.error
          ? <p role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 p-3 text-xs text-rose-200">{response.error}</p>
          : <EmptyState icon={Send} title={busy ? 'Waiting for the response' : 'No response yet'} body={busy ? 'Press Cancel to abort the request.' : emptyBody || 'Enter a URL and press Send, or press Load example.'} />}
      </section>
    );
  }
  const tone = response.status < 400 ? 'text-emerald-300' : 'text-rose-300';
  const save = () => downloadBlob(response.bytes, `response-${response.status}.bin`, type || 'application/octet-stream');
  return (
    <section aria-label="Response" className="flex min-h-[18rem] flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-0.5">
        <Figure label="Status" value={response.status} unit={response.statusText} tone={tone} />
        <Figure label="Time" value={response.timeMs} unit="ms" />
        <Figure label="Size" value={response.size} unit={binary ? 'bytes · binary' : 'bytes'} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {actions}
          {response.bytes && <button type="button" onClick={save} className={BTN}><Save className="h-3.5 w-3.5" />Save response</button>}
          {toComparer && !binary && <button type="button" onClick={() => toComparer(response.body, 'a')} className={BTN}>→ Comparer A</button>}
          {toComparer && !binary && <button type="button" onClick={() => toComparer(response.body, 'b')} className={BTN}>→ Comparer B</button>}
        </div>
      </div>
      <Tabs
        label="Response view"
        value={view}
        onChange={setPicked}
        tabs={[
          { id: 'pretty', label: 'Pretty', disabled: binary },
          { id: 'raw', label: 'Raw', disabled: binary },
          { id: 'headers', label: 'Headers', count: response.headers.length },
          { id: 'hex', label: 'Hex' },
          { id: 'preview', label: 'Preview' },
        ]}
      >
        {view !== 'preview' && <input aria-label="Search response" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search response…" className={`${FIELD} w-44`} />}
      </Tabs>
      {view === 'preview' ? (
        image ? (
          <div className={PRE}>{imageUrl && <img src={imageUrl} alt="Response body" className="max-h-full max-w-full" />}</div>
        ) : binary ? (
          <p className={PRE}>No preview for this binary content. Use the Hex tab or Save response.</p>
        ) : (
          <iframe title="response" sandbox="" srcDoc={response.body} className="min-h-[12rem] w-full flex-1 bg-white" />
        )
      ) : (
        <pre className={`${PRE} ${view === 'hex' ? '' : 'whitespace-pre-wrap break-all'}`}><Highlighted text={text} term={search} /></pre>
      )}
    </section>
  );
}

/** Left rail: saved requests and history. */
export function Rail({ canSave, collection, history, historyCap, onRestore, onSave, onRemove, onExport, onImport, onClear }) {
  const [name, setName] = useState('');
  const save = () => { if (!canSave) return; onSave(name); setName(''); };
  const item = 'block w-full min-w-0 px-2 py-1 text-left text-xs hover:bg-slate-800';
  const head = 'flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-2 py-1 text-xs font-bold uppercase tracking-wider text-slate-200';
  const url = (u) => u.replace(/^https?:\/\//i, '');
  return (
    <aside aria-label="Collection and history" className="order-2 flex max-h-96 min-h-0 min-w-0 shrink-0 flex-col border-t border-slate-800 bg-slate-950/60 @3xl:order-1 @3xl:max-h-none @3xl:w-60 @3xl:border-r @3xl:border-t-0">
      <div className={head}>Collection <span className="text-slate-400">{collection.length}</span></div>
      <div className="flex gap-1 p-1.5">
        <input aria-label="Request name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder="name this request" className={`${FIELD} w-full`} />
        <button type="button" onClick={save} disabled={!canSave && !!name} title={canSave ? undefined : 'Enter a URL first'} className={BTN}>Save</button>
      </div>
      <ul className="max-h-40 shrink-0 overflow-auto">
        {collection.map((c) => (
          <li key={c.name} className="flex items-center">
            <button type="button" onClick={() => onRestore(c.req, null)} className={`${item} flex items-baseline gap-2`}>
              <span className={`w-12 shrink-0 font-bold ${METHOD_COLORS[c.req.method] || ''}`}>{c.req.method}</span>
              <span className="truncate text-slate-100">{c.name}</span>
            </button>
            <button type="button" aria-label={`Delete ${c.name}`} onClick={() => onRemove(c.name)} className="px-1.5 text-slate-400 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
          </li>
        ))}
        {!collection.length && <li className="px-2 py-1 text-xs text-slate-300">Name a request and press Save.</li>}
      </ul>
      <div className={`${head} mt-1 border-t`}><span>History ({history.length}/{historyCap})</span></div>
      <div className="flex gap-3 px-2 py-1">
        <button type="button" onClick={onExport} disabled={!history.length} className={LINK}>Export HAR</button>
        <button type="button" onClick={onImport} className={LINK}>Import HAR</button>
        <button type="button" onClick={onClear} disabled={!history.length} className={`${LINK} ml-auto`}>Clear</button>
      </div>
      <ul className="min-h-0 flex-1 overflow-auto">
        {history.map((h, i) => (
          <li key={i} className="border-b border-slate-800/60">
            <button type="button" onClick={() => onRestore(h.req, h.res || null)} className={item}>
              <span className="flex items-baseline gap-2">
                <span className={`font-bold ${h.status && h.status < 400 ? 'text-emerald-300' : 'text-rose-300'}`}>{h.status || '—'}</span>
                <span className={METHOD_COLORS[h.req.method]}>{h.req.method}</span>
                <span className="ml-auto text-slate-400">{h.size ?? 0} B</span>
              </span>
              <span className="block truncate text-slate-300">{url(h.req.url)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="border-t border-slate-800 px-2 py-1 text-xs text-slate-400">Kept in this browser. Credential headers are saved as [redacted]; bodies and URLs are saved as typed.</p>
    </aside>
  );
}

const CELL = {
  eq: ['text-slate-300', 'text-slate-300'],
  del: ['bg-rose-500/15 text-rose-200', 'bg-slate-900'],
  add: ['bg-slate-900', 'bg-emerald-500/15 text-emerald-200'],
  chg: ['bg-rose-500/15 text-rose-200', 'bg-emerald-500/15 text-emerald-200'],
};

/** Two numbered columns from lineDiff() rows. */
export function SideBySide({ rows }) {
  const paired = pairRows(rows);
  const no = (n) => <span className="select-none text-slate-400">{n ?? ''}</span>;
  const line = (side) => function Line(r) {
    return <div className={`whitespace-pre-wrap break-all px-1 ${CELL[r.type][side]}`}>{(side ? r.b : r.a) ?? ' '}</div>;
  };
  return (
    <DataTable
      dense
      rows={paired.map((r, i) => ({ ...r, i }))}
      rowKey="i"
      columns={[
        { key: 'aNo', label: '#', width: '3rem', render: (r) => no(r.aNo) },
        { key: 'a', label: 'A', width: '47%', render: line(0) },
        { key: 'bNo', label: '#', width: '3rem', render: (r) => no(r.bNo) },
        { key: 'b', label: 'B', width: '47%', render: line(1) },
      ]}
    />
  );
}
