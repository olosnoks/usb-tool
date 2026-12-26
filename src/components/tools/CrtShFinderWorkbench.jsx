import React, { useMemo, useRef, useState } from 'react';
import { Download, FileJson, FlaskConical, Plug, RefreshCw, ScrollText, Search, X } from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { describeNetworkError } from '../../utils/netClient';
import { crtFetch, RETRY_STATUS } from '../../utils/crtshFetch.js';
import ProxyConfig from './common/ProxyConfig';
import {
  buildReport, filterReport, normalizeDomain, parseCrtShJson, toCsv, safeFilename,
} from '../../utils/crtsh.js';
import { SAMPLE_ROWS, SAMPLE_NOW, SAMPLE_DOMAIN } from '../../data/samples/crtshFinderSample.js';
import { SummaryStrip, Timeline, NamesTable, CertTable, IssuerTable, CertDetail } from './CrtShViews';

/**
 * CT Search: a Certificate Transparency search over crt.sh. Lists every name and
 * certificate logged under a domain without contacting the target. The site's
 * Worker relays crt.sh (/api/crtsh); where the relay is absent (static host) it
 * falls through to the proxy setting. A saved crt.sh JSON file can be opened
 * instead, and an example report is built in.
 */

const MAX_FILE = 30 * 1024 * 1024;

const download = (content, type, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  URL.revokeObjectURL(a.href);
};

const STATUS_OPTIONS = [
  ['all', 'All'], ['active', 'Not expired'], ['expiring', 'Expires within 30 days'], ['expired', 'Expired'],
  ['new30', 'First seen in last 30 days'], ['new90', 'First seen in last 90 days'], ['wildcard', 'Wildcard'], ['unexpected', 'Unexpected CA'],
];
const NAME_COLS = ['host', 'wildcard', 'issuer', 'firstSeen', 'lastSeen', 'certCount', 'notAfter', 'daysLeft', 'expired'];
const CERT_COLS = ['commonName', 'issuer', 'notBefore', 'notAfter', 'daysLeft', 'expired', 'sanCount', 'names', 'serial', 'certId', 'loggedAt'];
const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-400 focus:outline-none';
const CHECK = 'flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-200';

const sampleSource = () => ({ kind: 'sample', rows: SAMPLE_ROWS, base: SAMPLE_DOMAIN, label: 'built-in example', now: SAMPLE_NOW });

export default function CrtShFinderWorkbench({ onLogMessage, initialSample = false }) {
  const [domain, setDomain] = useState(initialSample ? SAMPLE_DOMAIN : '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [source, setSource] = useState(initialSample ? sampleSource : null); // { kind: 'live'|'file'|'sample', rows, base, label, now }
  const [excludeExpired, setExcludeExpired] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [showProxy, setShowProxy] = useState(false);
  const [tab, setTab] = useState('names');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('all');
  const [issuer, setIssuer] = useState('');
  const [month, setMonth] = useState('');
  const [picked, setPicked] = useState(null); // { key, host }
  const [expected, setExpected] = useState(() => new Set());
  const seq = useRef(0); // a newer search, file or example discards an older reply
  const fileInput = useRef(null);

  const log = (m) => onLogMessage?.(m);
  const sample = source?.kind === 'sample';

  const report = useMemo(
    () => (source ? buildReport(source.rows, source.base, { now: source.now, dedupe }) : null),
    [source, dedupe],
  );

  const show = (next) => {
    if (next?.base !== source?.base || next?.kind !== source?.kind) setExpected(new Set());
    setSource(next); setTab('names'); setFilter(''); setStatus('all'); setIssuer(''); setMonth(''); setPicked(null);
  };

  const run = async () => {
    const { domain: base, error: bad } = normalizeDomain(domain);
    if (bad) { setError(bad); return; }
    const mine = ++seq.current;
    setBusy(`Querying crt.sh for ${base}…`); setError(''); show(null);
    log(`crt.sh lookup for ${base}…`);
    try {
      const { resp, text, route } = await crtFetch(base, { excludeExpired, dedupe }, (n) => {
        log(`crt.sh busy, retrying (${n}/2)…`);
        if (mine === seq.current) setBusy(`crt.sh is busy, retry ${n} of 2…`);
      });
      if (mine !== seq.current) return;
      if (!resp.ok) throw new Error(`crt.sh returned HTTP ${resp.status}${RETRY_STATUS.has(resp.status) ? ' (overloaded; try again shortly)' : ''}`);
      let rows;
      try { rows = JSON.parse(text); }
      catch { throw new Error('crt.sh did not return JSON (often rate-limiting or a proxy issue). Try again shortly.'); }
      if (!Array.isArray(rows)) throw new Error('crt.sh returned an unexpected response.');
      show({ kind: 'live', rows, base, label: route, now: Date.now() });
      log(`crt.sh: ${rows.length} record(s) for ${base} (${route})`);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(describeNetworkError(e));
    }
    setBusy('');
  };

  const openFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const mine = ++seq.current;
    setBusy(''); setError('');
    try {
      if (file.size > MAX_FILE) throw new Error('The file is larger than 30 MB.');
      const rows = parseCrtShJson(await file.text());
      if (mine !== seq.current) return;
      // A typed domain scopes the file; otherwise every name in it is listed.
      const base = normalizeDomain(domain).domain || '';
      show({ kind: 'file', rows, base, label: file.name, now: Date.now() });
      log(`Opened ${file.name}: ${rows.length} record(s)`);
    } catch (e) {
      if (mine === seq.current) setError(`${file.name}: ${e.message}`);
    }
  };

  const loadSample = () => {
    seq.current++;
    setBusy(''); setError(''); setDomain(SAMPLE_DOMAIN);
    show(sampleSource());
  };
  const clear = () => { seq.current++; setBusy(''); setError(''); setDomain(''); show(null); };

  const toggleExpected = (name) => setExpected((prev) => {
    const next = new Set(prev);
    if (!next.delete(name)) next.add(name);
    return next;
  });

  const { names, certs } = useMemo(
    () => filterReport(report, { text: filter, issuer, month, status, expected }),
    [report, filter, issuer, month, status, expected],
  );

  const cert = picked && report?.certs.find((c) => c.key === picked.key);
  const others = picked?.host ? report?.certs.filter((c) => c.key !== picked.key && c.names.some((n) => n.replace(/^\*\./, '') === picked.host)) || [] : [];

  const fname = (ext) => `${sample ? 'sample-' : ''}${safeFilename(source.base || 'crtsh', ext)}`;
  const exportTxt = () => download(names.map((n) => n.host).join('\n') + '\n', 'text/plain', fname('txt').replace('-certs', '-subdomains'));
  const exportCsv = () => (tab === 'certs'
    ? download(toCsv(certs, CERT_COLS), 'text/csv', fname('csv'))
    : download(toCsv(names, NAME_COLS), 'text/csv', fname('csv').replace('-certs', '-names')));
  const exportJson = () => download(JSON.stringify({
    domain: source.base,
    source: source.kind,
    exampleData: sample,
    generatedAt: new Date(source.now).toISOString(),
    names: names.map(({ keys, ...n }) => n),
    certificates: certs.map(({ key, ...c }) => c),
  }, null, 2), 'application/json', fname('json'));

  const lamp = busy ? { state: 'busy', label: 'Querying' }
    : sample ? { state: 'idle', label: 'SAMPLE' }
      : error ? { state: 'error', label: 'Failed' }
        : source ? { state: 'ready', label: source.kind === 'file' ? 'File loaded' : 'Results' }
          : { state: 'idle', label: 'No query' };

  const tabs = report ? [
    ['names', `Names ${names.length}`], ['certs', `Certificates ${certs.length}`], ['issuers', `Issuers ${report.issuers.length}`],
  ] : [];

  return (
    <ProductShell
      title="Certificate Search"
      subtitle="crt.sh subdomain finder over public Certificate Transparency logs"
      icon={ScrollText}
      accent="teal"
      surface="paper"
      brand="CT-SEARCH"
      status={lamp}
      actions={(
        <>
          <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={openFile} data-testid="ct-file" />
          <ToolbarButton icon={FileJson} label="Open JSON" title="Open a saved crt.sh output=json file" onClick={() => fileInput.current?.click()} />
          <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadSample} />
          <ToolbarButton icon={Plug} label="Proxy" title="Proxy setting, for hosts without the site relay" active={showProxy} onClick={() => setShowProxy(!showProxy)} />
        </>
      )}
      footer={(
        <>
          <span>{source ? <>Source: <b className="text-slate-100">{source.kind === 'live' ? `crt.sh via ${source.label}` : source.label}</b></> : 'Source: none yet'}</span>
          <span>Passive: the domain you search is never contacted.</span>
          <span>Search only domains you own or are authorised to assess.</span>
        </>
      )}
    >
      {showProxy && <div className="shrink-0"><ProxyConfig onLogMessage={log} /></div>}

      <div className="shrink-0">
        <div className="flex flex-wrap items-stretch gap-2">
          <label className="flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-md border-2 border-teal-500/50 bg-slate-950 px-3 focus-within:border-teal-300">
            <span className="whitespace-nowrap text-sm font-bold text-teal-300" aria-hidden="true">%.</span>
            <input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !busy && run()}
              aria-label="Domain"
              placeholder="example.com"
              spellCheck={false}
              className="w-full min-w-0 bg-transparent py-2 text-base text-slate-50 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
          <ToolbarButton variant="primary" icon={busy ? RefreshCw : Search} label={busy ? 'Querying…' : 'Find subdomains'} onClick={run} disabled={!!busy} />
          {source && <ToolbarButton icon={X} label={sample ? 'Exit example' : 'Clear'} onClick={clear} />}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
          <label className={CHECK}><input type="checkbox" className="accent-teal-500" checked={excludeExpired} onChange={(e) => setExcludeExpired(e.target.checked)} /> exclude expired (next search)</label>
          <label className={CHECK} title="Merge the precertificate and certificate records of one issuance"><input type="checkbox" className="accent-teal-500" checked={dedupe} onChange={(e) => { setDedupe(e.target.checked); setPicked(null); }} /> dedupe</label>
        </div>
      </div>

      {sample && <DemoBanner className="shrink-0">Example report. The hosts, certificate authorities and serial numbers are made up; nothing here came from crt.sh. Dates are judged as of {new Date(SAMPLE_NOW).toISOString().slice(0, 10)}.</DemoBanner>}
      {error && <p role="alert" className="shrink-0 border-l-4 border-rose-400 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</p>}
      {busy && <p role="status" className="shrink-0 border-l-4 border-amber-400 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{busy} Large domains can take a while.</p>}

      {!report && !busy && (
        <EmptyState
          icon={ScrollText}
          title="Search the certificate logs"
          body="Every publicly trusted TLS certificate is written to Certificate Transparency logs. Type a domain to list the hostnames and certificates logged under it, who issued them and when. Names that never had a public certificate do not appear."
          action={(
            <>
              <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadSample} />
              <ToolbarButton icon={FileJson} label="Open JSON" onClick={() => fileInput.current?.click()} />
            </>
          )}
        />
      )}

      {report && report.certs.length === 0 && (
        <p className="shrink-0 border border-slate-800 bg-slate-950 px-3 py-6 text-center text-slate-200">
          No certificates{source.base ? ` for names under ${source.base}` : ''} in {report.rowCount} record(s).
        </p>
      )}

      {report && report.certs.length > 0 && (
        <>
          <SummaryStrip report={report} />
          <Timeline timeline={report.timeline} month={month} onMonth={setMonth} expected={expected} />

          <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-3 gap-y-2 border-b border-slate-700">
            <div role="tablist" className="flex">
              {tabs.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={`whitespace-nowrap border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-teal-400 text-teal-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pb-1">
              {tab !== 'issuers' && (
                <>
                  <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter name, issuer, serial" aria-label="Filter" className={`${FIELD} w-48`} />
                  <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Show" className={FIELD}>
                    {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v} disabled={v === 'unexpected' && !expected.size}>{l}</option>)}
                  </select>
                </>
              )}
              <ToolbarSeparator />
              <ToolbarButton icon={Download} label="TXT" title="Hostnames of the filtered names, one per line" onClick={exportTxt} />
              <ToolbarButton icon={Download} label="CSV" title={tab === 'certs' ? 'Filtered certificates as CSV' : 'Filtered names as CSV'} onClick={exportCsv} />
              <ToolbarButton icon={Download} label="JSON" title="Filtered names and certificates as JSON" onClick={exportJson} />
            </div>
          </div>

          {tab !== 'issuers' && (issuer || month) && (
            <div className="flex shrink-0 flex-wrap gap-2 text-xs">
              {issuer && <button type="button" onClick={() => setIssuer('')} className="inline-flex items-center gap-1 rounded-full border border-teal-500/50 px-2 text-teal-300">Issuer: {issuer} <X className="h-3 w-3" /></button>}
              {month && <button type="button" onClick={() => setMonth('')} className="inline-flex items-center gap-1 rounded-full border border-teal-500/50 px-2 text-teal-300">Issued: {month} <X className="h-3 w-3" /></button>}
            </div>
          )}

          <div className={`grid shrink-0 grid-cols-1 gap-3 ${cert && tab !== 'issuers' ? '@[900px]:grid-cols-[minmax(0,1fr)_19rem]' : ''}`}>
            <div className="flex min-w-0 flex-col">
              {tab === 'names' && <NamesTable rows={names} expected={expected} selected={picked?.host} onSelect={(n) => setPicked({ key: n.keys[0], host: n.host })} />}
              {tab === 'certs' && <CertTable rows={certs} expected={expected} selected={picked?.key} onSelect={(c) => setPicked({ key: c.key })} />}
              {tab === 'issuers' && (
                <>
                  <p className="pb-1.5 text-xs text-slate-300">Tick the certificate authorities you use. Certificates from any other issuer are then flagged.</p>
                  <IssuerTable rows={report.issuers} expected={expected} onToggle={toggleExpected} onShow={(name) => { setIssuer(name); setStatus('all'); setFilter(''); setMonth(''); setTab('certs'); }} />
                </>
              )}
            </div>
            {cert && tab !== 'issuers' && (
              <CertDetail cert={cert} host={picked.host} others={others} expected={expected} links={!sample}
                onSelect={(key) => setPicked({ ...picked, key })} onClose={() => setPicked(null)} />
            )}
          </div>
        </>
      )}
    </ProductShell>
  );
}
