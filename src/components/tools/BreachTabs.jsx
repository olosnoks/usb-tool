import React, { useEffect, useState } from 'react';
import { proxiedFetch, describeNetworkError } from '../../utils/netClient';
import { ApiKeyField, getKey } from './osint/apiKeys';
import {
  MAX_EMAILS, maskEmail, parseEmailInput, parseXonCatalog, parseXonCheck, xonRows,
  parseHibpAccount, parseHibpCatalog, filterCatalog, statusMessage, sortCatalogNewest, CATALOG_PAGE, hibpRelayAvailable,
} from '../../utils/breachCheck';
import { DataTable, EmptyState, SplitPane, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { MailSearch, Library } from 'lucide-react';
import { SAMPLE_CATALOG, SAMPLE_EMAILS, SAMPLE_EMAIL_RESULTS } from '../../data/samples/pwned-passwordsSample';
import { FIELD } from './pwnedPasswords/views';

export const BREACH_NOTE = 'This tool only reports which breaches an email address appears in, never the leaked records. Names, phone numbers, street addresses and usernames are not supported: no reputable breach-notification service accepts them.';

const PRIMARY = 'h-9 rounded-md bg-rose-400 px-5 font-bold uppercase tracking-wider text-slate-950 hover:bg-rose-300 disabled:opacity-40';

const Pill = ({ children, tone = 'slate' }) => (
  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${tone === 'green' ? 'border-emerald-500/50 text-emerald-300' : tone === 'amber' ? 'border-amber-500/50 text-amber-300' : 'border-slate-700 text-slate-200'}`}>{children}</span>
);

const verifiedPill = (v) => (v === null ? '-' : v ? <Pill tone="green">verified</Pill> : <Pill tone="amber">unverified</Pill>);

function BreachTable({ rows }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(b, i) => `${b.name}-${i}`}
      columns={[
        { key: 'name', label: 'Breach', render: (b) => <span className="font-bold text-slate-100">{b.name}</span> },
        { key: 'domain', label: 'Domain', render: (b) => b.domain || '-' },
        { key: 'date', label: 'Date', render: (b) => <span className="whitespace-nowrap">{b.date || '-'}</span> },
        { key: 'data', label: 'Data exposed', render: (b) => (b.dataClasses.length ? b.dataClasses.join(', ') : '-') },
        { key: 'verified', label: 'Verified', render: (b) => verifiedPill(b.verified) },
      ]}
    />
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function EmailTab({ onLogMessage, onStatus }) {
  const [input, setInput] = useState('');
  const [useHibp, setUseHibp] = useState(false);
  const [results, setResults] = useState([]);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState('');
  const [relayOk, setRelayOk] = useState(null); // null = still probing
  const [sample, setSample] = useState(false);
  const log = (m) => onLogMessage?.(m);

  useEffect(() => {
    let alive = true;
    hibpRelayAvailable().then((ok) => { if (alive) { setRelayOk(ok); if (!ok) setUseHibp(false); } });
    return () => { alive = false; };
  }, []);

  const exposedCount = results.filter((r) => r.sources.some((s) => s.rows?.length)).length;
  useEffect(() => {
    onStatus?.(checking ? { state: 'busy', label: 'Checking' } : sample ? { state: 'idle', label: 'SAMPLE' }
      : !results.length ? { state: 'idle', label: 'Ready' } : exposedCount ? { state: 'error', label: 'Found in breaches' } : { state: 'ready', label: 'Check finished' });
  }, [checking, sample, results.length, exposedCount, onStatus]);

  const loadExample = () => { setSample(true); setInput(SAMPLE_EMAILS); setResults(SAMPLE_EMAIL_RESULTS); setMsg(''); };
  const edit = (value) => { setInput(value); if (sample) { setSample(false); setResults([]); } };

  const run = async () => {
    const { valid, invalid, tooMany, total } = parseEmailInput(input);
    if (valid.length === 0) { setMsg(invalid.length ? `No valid addresses. Invalid: ${invalid.length}.` : 'Enter at least one email address.'); return; }
    const hibpKey = getKey('hibp');
    if (useHibp && !hibpKey) { setMsg('Save your Have I Been Pwned API key first, or untick the HIBP source.'); return; }
    setMsg([
      invalid.length ? `Skipped ${invalid.length} invalid address${invalid.length > 1 ? 'es' : ''}.` : '',
      tooMany ? `Only the first ${MAX_EMAILS} of ${total} addresses are checked.` : '',
    ].filter(Boolean).join(' '));
    setSample(false);
    setChecking(true);
    setResults([]);
    const out = [];
    let catalog = {};
    try {
      const r = await proxiedFetch('https://api.xposedornot.com/v1/breaches');
      if (r.ok) catalog = parseXonCatalog(await r.json());
    } catch { /* details are optional */ }
    for (const email of valid) {
      const row = { email, sources: [] };
      try {
        const r = await proxiedFetch(`https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`);
        if (r.status === 404) row.sources.push({ name: 'XposedOrNot', rows: [] });
        else if (!r.ok) row.sources.push({ name: 'XposedOrNot', error: statusMessage('XposedOrNot', r.status) });
        else row.sources.push({ name: 'XposedOrNot', rows: xonRows(parseXonCheck(await r.json()), catalog) });
      } catch (e) { row.sources.push({ name: 'XposedOrNot', error: describeNetworkError(e) }); }
      if (useHibp) {
        try {
          const r = await fetch(`/api/hibp/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`, { headers: { 'hibp-api-key': hibpKey } });
          if (r.status === 404) row.sources.push({ name: 'Have I Been Pwned', rows: [] });
          else if (!r.ok) row.sources.push({ name: 'Have I Been Pwned', error: statusMessage('Have I Been Pwned', r.status) });
          else row.sources.push({ name: 'Have I Been Pwned', rows: parseHibpAccount(await r.json()) });
        } catch { row.sources.push({ name: 'Have I Been Pwned', error: 'Relay unreachable (the /api/hibp relay needs the deployed site or the dev server).' }); }
        await sleep(1600); // HIBP rate-limits per key
      }
      out.push(row);
      setResults([...out]);
      log(`${maskEmail(email)}: ${row.sources.map((s) => `${s.name} ${s.error ? 'error' : `${s.rows.length} breach${s.rows.length !== 1 ? 'es' : ''}`}`).join(', ')}`);
      await sleep(250);
    }
    setChecking(false);
  };

  return (
    <SplitPane
      initial={0.3}
      min={240}
      left={(
        <div className="flex min-w-0 flex-col gap-2.5">
          <textarea rows={6} aria-label="Email addresses" placeholder={`One email address per line (max ${MAX_EMAILS})`} value={input} onChange={(e) => edit(e.target.value)} disabled={checking}
            className={`${FIELD} w-full p-2 text-sm`} />
          <label className={`flex items-center gap-2 ${relayOk === false ? 'text-slate-400' : 'text-slate-200'}`}>
            <input type="checkbox" checked={useHibp} disabled={relayOk === false} onChange={(e) => setUseHibp(e.target.checked)} /> Also query Have I Been Pwned (needs your own API key)
          </label>
          {relayOk === false && (
            <p className="text-amber-300">The /api/hibp relay is not reachable here (it needs the deployed site or the dev server), so the Have I Been Pwned source is turned off. XposedOrNot still works.</p>
          )}
          {useHibp && <ApiKeyField service="hibp" label="Have I Been Pwned" required hint="Stored only in this browser and sent to haveibeenpwned.com through this site's relay. Get one at haveibeenpwned.com/API/Key." />}
          <div className="flex flex-wrap items-center gap-2">
            {sample
              ? <button type="button" onClick={() => edit('')} className={PRIMARY}>Clear example</button>
              : <button type="button" onClick={run} disabled={checking} className={PRIMARY}>{checking ? 'Checking…' : 'Check Emails'}</button>}
            {!checking && !sample && <ToolbarButton label="Load example" onClick={loadExample} />}
          </div>
          {msg && <p className="font-bold text-amber-300">{msg}</p>}
          <p className="text-slate-300">Addresses are sent to the breach service as typed. Check your own.</p>
        </div>
      )}
      right={results.length === 0 ? (
        <EmptyState icon={MailSearch} title="No addresses checked" body="Enter your own addresses and press Check Emails to see which known breaches they appear in." />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          {sample && <DemoBanner>Invented addresses and breaches: nothing was looked up.</DemoBanner>}
          {results.map((r) => (
            <section key={r.email} className="min-w-0">
              <h3 className="border-b border-slate-700 pb-1 text-sm font-bold text-slate-100">{maskEmail(r.email)}</h3>
              {r.sources.map((s) => (
                <div key={s.name} className="mt-1.5">
                  <p>
                    <span className="text-slate-300">{s.name}: </span>
                    {s.error ? <span className="text-amber-300">Error: {s.error}</span>
                      : s.rows.length === 0 ? <span className="font-bold text-emerald-300">No known breaches</span>
                      : <span className="font-bold text-rose-300">{s.rows.length} known breach{s.rows.length !== 1 ? 'es' : ''}</span>}
                  </p>
                  {s.rows?.length > 0 && <BreachTable rows={s.rows} />}
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    />
  );
}

export function CatalogTab({ onLogMessage, onStatus }) {
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(CATALOG_PAGE);
  const [sample, setSample] = useState(false);
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    onStatus?.(loading ? { state: 'busy', label: 'Loading' } : sample ? { state: 'idle', label: 'SAMPLE' }
      : error ? { state: 'error', label: 'Load failed' } : list ? { state: 'ready', label: 'Catalog loaded' } : { state: 'idle', label: 'Ready' });
  }, [loading, sample, error, list, onStatus]);

  const loadExample = () => { setSample(true); setList(SAMPLE_CATALOG); setError(''); setQ(''); setPicked(null); setLimit(CATALOG_PAGE); };

  const load = async () => {
    setLoading(true); setError('');
    try {
      const r = await proxiedFetch('https://haveibeenpwned.com/api/v3/breaches');
      if (!r.ok) throw new Error(statusMessage('Have I Been Pwned', r.status));
      const l = sortCatalogNewest(parseHibpCatalog(await r.json()));
      setList(l);
      setSample(false);
      setPicked(null);
      setLimit(CATALOG_PAGE);
      onLogMessage?.(`Breach catalog loaded: ${l.length} breaches`);
    } catch (e) { setError(describeNetworkError(e)); }
    setLoading(false);
  };

  const hits = list ? filterCatalog(list, q) : [];
  const page = hits.slice(0, limit);
  const current = page.find((b) => b.name === picked) || page[0];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(CATALOG_PAGE); }} placeholder="Search by breach name or domain" aria-label="Search the breach catalog"
          className={`${FIELD} h-9 min-w-0 flex-1 basis-48 px-2 text-sm`} />
        <button type="button" onClick={load} disabled={loading} className={PRIMARY}>{loading ? 'Loading…' : list && !sample ? 'Reload' : 'Load catalog'}</button>
        {!sample && <ToolbarButton label="Load example" onClick={loadExample} />}
        {sample && <ToolbarButton label="Clear example" onClick={() => { setSample(false); setList(null); }} />}
      </div>
      {sample && <DemoBanner>Invented breaches, shown to explain the layout.</DemoBanner>}
      {error && <p className="font-bold text-amber-300">Error: {error}</p>}
      {!list ? (
        <EmptyState icon={Library} title="Breach catalog not loaded" body="Load the public Have I Been Pwned list of known breaches, then search it by name or domain. No address or password is sent." />
      ) : (
        <>
          <p className="text-slate-300">{hits.length} of {list.length} breaches, newest first{hits.length > limit ? ` (showing ${limit})` : ''}</p>
          <SplitPane
            initial={0.62}
            min={260}
            left={(
              <>
                <DataTable
                  rows={page}
                  rowKey="name"
                  selectedKey={current?.name}
                  onRowClick={(b) => setPicked(b.name)}
                  empty="No breach matches that search."
                  columns={[
                    { key: 'title', label: 'Breach', render: (b) => <span className="font-bold text-slate-100">{b.title}</span> },
                    { key: 'domain', label: 'Domain', render: (b) => b.domain || '-' },
                    { key: 'date', label: 'Date', render: (b) => <span className="whitespace-nowrap">{b.date || '-'}</span> },
                    { key: 'records', label: 'Accounts', align: 'right', render: (b) => (b.records == null ? '-' : b.records.toLocaleString('en-US')) },
                  ]}
                />
                {hits.length > limit && (
                  <ToolbarButton label={`Show more (${Math.min(CATALOG_PAGE, hits.length - limit)} of ${hits.length - limit} remaining)`} onClick={() => setLimit((n) => n + CATALOG_PAGE)} />
                )}
              </>
            )}
            right={current ? (
              <article className="min-w-0 space-y-2">
                <h3 className="font-display text-2xl font-bold text-slate-50">{current.title}</h3>
                <div className="flex flex-wrap gap-1.5">{verifiedPill(current.verified)}{current.sensitive && <Pill tone="amber">sensitive</Pill>}{current.date && <Pill>{current.date}</Pill>}</div>
                <p className="text-xs font-bold uppercase tracking-wider text-rose-300">Data exposed</p>
                <ul className="list-disc pl-4 text-slate-100">{current.dataClasses.map((d) => <li key={d}>{d}</li>)}</ul>
                <p className="leading-relaxed text-slate-200">{current.description}</p>
              </article>
            ) : null}
          />
        </>
      )}
    </div>
  );
}
