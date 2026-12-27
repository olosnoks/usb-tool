import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Network, Search, RefreshCw, FileDown, Copy, FlaskConical, Play, Square, Globe, Plug, Check } from 'lucide-react';
import { proxiedFetch, describeNetworkError, isProxyEnabled } from '../../utils/netClient';
import ProxyConfig from './common/ProxyConfig';
import WordlistPicker from './common/WordlistPicker';
import { ProductShell, EmptyState, SplitPane, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { COMMON_DKIM_SELECTORS } from '../../utils/mailDns.js';
import { doh, dohProblem, RESOLVERS } from '../../utils/dnsDoh.js';
import { runLookup, reverseLookup, confirmForward, cleanName, digLines, digText, LOOKUP_TYPES } from '../../utils/dnsToolkitLookup.js';
import { mailPosture, zonePosture } from '../../utils/dnsToolkitPosture.js';
import { buildMarkdown, buildJson } from '../../utils/dnsToolkitReport.js';
import { sampleFetch, samplePolicyFetch, SAMPLE_NAME, SAMPLE_IP } from '../../data/samples/dns-toolkitSample.js';
import { reverseName } from '../../utils/ipcalc.js';
import { FIELD, GHOST, RecordsTable, PostureRail, MailView, ZoneView, CompareView, ReverseView, CopyIcon } from './dnsToolkit/views';

/**
 * DNS Toolkit: a lookup console (dig) and mail-posture checker in one window.
 * One Resolve gets the selected record types plus the SPF/DKIM/DMARC/DNSBL,
 * DNSSEC and resolver-agreement checks. A reverse-lookup tab and the subdomain
 * brute-force (verbose live log) sit beside them. All over DNS-over-HTTPS; a
 * proxy can be set for networks that block it.
 */

const TABS = [
  ['records', 'Records'], ['mail', 'Mail posture'], ['zone', 'DNSSEC / CAA / NS'], ['compare', 'Resolvers'],
  ['reverse', 'Reverse'], ['dig', 'dig output'], ['brute', 'Subdomains'],
];
const CHECKS = [['mail', 'Mail checks'], ['dnssec', 'DNSSEC'], ['compare', 'Compare resolvers']];

// initialTab (deep link) -> tab. 'email' is the old name of the mail posture section.
export const DNS_TOOLKIT_TABS = { records: 'records', email: 'mail', brute: 'brute', reverse: 'reverse' };

const isAddress = (s) => { try { reverseName(s); return !s.includes('/'); } catch { return false; } };

function download(text, type, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename; a.click(); URL.revokeObjectURL(a.href);
}

const chip = (on) => `min-h-[26px] rounded border px-2 text-xs font-bold ${on ? 'border-sky-500/60 bg-sky-500/15 text-sky-300' : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'}`;

/** initialInfo / initialSample exist for tests (the lookup is async). */
export default function DnsToolkitWorkbench({ onLogMessage, initialTab, initialInfo = null, initialSample = false }) {
  const [domain, setDomain] = useState(initialInfo?.name || '');
  const [types, setTypes] = useState(LOOKUP_TYPES);
  const [checks, setChecks] = useState({ mail: true, dnssec: true, compare: true });
  const [resolver, setResolver] = useState('google');
  const [dkimSelector, setDkimSelector] = useState('default');
  const [probeDkim, setProbeDkim] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(initialInfo);
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(DNS_TOOLKIT_TABS[initialTab] || 'records');
  const [history, setHistory] = useState([]);
  const [showProxy, setShowProxy] = useState(false);
  const [copied, setCopied] = useState('');
  const runRef = useRef(0);

  const [ip, setIp] = useState('');
  const [rev, setRev] = useState({ result: null, error: '', confirm: null, busy: false });

  // subdomain brute-force
  const [subList, setSubList] = useState(null);
  const [subBusy, setSubBusy] = useState(false);
  const [found, setFound] = useState([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [verbose, setVerbose] = useState(true);
  const [vlog, setVlog] = useState([]);
  const [brutedName, setBrutedName] = useState('');
  const cancelRef = useRef(false);
  const vbufRef = useRef([]);
  // Closing the tool stops the brute-force instead of letting it run on unseen.
  useEffect(() => () => { cancelRef.current = true; }, []);

  const log = (m) => onLogMessage?.(m);

  const copy = async (id, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(''), 1200); }
    catch { setError('The browser blocked clipboard access; select the text and copy it instead.'); }
  };

  const openReverse = (address) => { setIp(address); setRev({ result: null, error: '', confirm: null, busy: false }); setTab('reverse'); };

  const ptr = async (address, fromSample) => {
    setRev({ result: null, error: '', confirm: null, busy: true });
    try {
      const result = await reverseLookup(address, { resolver, fetchImpl: fromSample ? sampleFetch : proxiedFetch });
      setRev({ result, error: '', confirm: null, busy: false });
      log(`PTR ${result.ip}: ${result.answers.map((a) => a.data).join(', ') || 'none'}${fromSample ? ' (example data)' : ''}`);
    } catch (e) { setRev({ result: null, error: describeNetworkError(e), confirm: null, busy: false }); }
  };

  const confirmPtr = async () => {
    const { result } = rev;
    setRev((r) => ({ ...r, busy: true }));
    try {
      const confirm = await confirmForward(result.answers[0].data, result.ip, { resolver, fetchImpl: sample ? sampleFetch : proxiedFetch });
      setRev((r) => ({ ...r, confirm, busy: false }));
    } catch (e) { setRev((r) => ({ ...r, error: describeNetworkError(e), busy: false })); }
  };

  const resolve = async ({ asSample = false, nameInput = domain } = {}) => {
    const name = asSample ? SAMPLE_NAME : cleanName(nameInput);
    if (!name) return;
    // An address typed in the name box is a reverse lookup.
    if (!asSample && isAddress(name)) {
      if (sample) { setSample(false); setInfo(null); }
      openReverse(name); ptr(name, false); return;
    }
    const run = ++runRef.current;
    setBusy(true); setError(''); setInfo(null); setSample(asSample);
    setRev({ result: null, error: '', confirm: null, busy: false });
    log(asSample ? 'Loading the DNS example (made-up records, no network)…' : `DNS lookup for ${name}${isProxyEnabled() ? ' (via proxy)' : ''}…`);
    const selectors = [...new Set([asSample ? 'default' : dkimSelector.trim(), ...(probeDkim && !asSample ? COMMON_DKIM_SELECTORS : [])].filter(Boolean))];
    try {
      const result = await runLookup({
        name, selectors,
        types: asSample ? LOOKUP_TYPES : types,
        checks: asSample ? { mail: true, dnssec: true, compare: true } : checks,
        resolver: asSample ? 'google' : resolver,
        fetchImpl: asSample ? sampleFetch : proxiedFetch,
        fetchPolicy: asSample ? samplePolicyFetch : (isProxyEnabled() ? proxiedFetch : null),
        describe: describeNetworkError,
      });
      if (run !== runRef.current) return;
      setInfo(result);
      if (asSample) { setDomain(SAMPLE_NAME); setResolver('google'); setIp(SAMPLE_IP); }
      else setHistory((h) => [name, ...h.filter((x) => x !== name)].slice(0, 8));
      const m = result.mail;
      log(asSample ? 'Example loaded.' : `Lookup done: ${result.nxdomain ? 'NXDOMAIN' : `${result.records.length} record(s)`}${m ? `, SPF ${m.spf ? `yes (${m.spf.lookups} lookups)` : 'no'}, DMARC ${m.dmarc ? 'yes' : 'no'}, DNSBL hits ${m.dnsbl.length}${m.dnsblInconclusive.length ? `, ${m.dnsblInconclusive.length} inconclusive` : ''}` : ''}${result.dnssec ? `, DNSSEC ${result.dnssec.state}` : ''}`);
    } catch (e) { if (run === runRef.current) setError(describeNetworkError(e)); }
    if (run === runRef.current) setBusy(false);
  };

  const exitSample = () => { setSample(false); setInfo(null); setDomain(''); setIp(''); setError(''); setRev({ result: null, error: '', confirm: null, busy: false }); };

  const flushVerbose = () => setVlog(vbufRef.current.slice(-400));

  const brute = useCallback(async () => {
    const name = cleanName(domain);
    if (sample || !name || !subList || !subList.length) return;
    setSubBusy(true); setFound([]); setProgress({ done: 0, total: subList.length });
    vbufRef.current = []; setVlog([]);
    cancelRef.current = false;
    setBrutedName(name);
    log(`Brute-forcing ${subList.length} subdomains of ${name} via DoH…`);
    let done = 0; const hits = []; const queue = [...subList];
    const worker = async () => {
      while (queue.length) {
        if (cancelRef.current) return;
        const sub = queue.shift();
        const fqdn = `${sub}.${name}`;
        let line;
        try {
          const res = await doh(fqdn, 'A', { resolver, fetchImpl: proxiedFetch });
          const ans = res.answers;
          if (dohProblem(res)) {
            line = `[!] ${fqdn} (${res.statusName})`;
          } else if (ans.length) {
            const ips = ans.filter((a) => a.type === 1).map((a) => a.data);
            const data = (ips.length ? ips : ans.map((a) => a.data)).join(', ');
            hits.push({ fqdn, data });
            setFound([...hits].sort((a, b) => a.fqdn.localeCompare(b.fqdn)));
            line = `[+] ${fqdn} → ${data}`;
          } else {
            line = `[-] ${fqdn}`;
          }
        } catch { line = `[!] ${fqdn} (error)`; }
        done += 1;
        if (verbose) vbufRef.current.push(line);
        else if (line.startsWith('[+]')) vbufRef.current.push(line);
        if (done % 10 === 0 || !queue.length) { setProgress({ done, total: subList.length }); flushVerbose(); }
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    setProgress({ done, total: subList.length }); flushVerbose();
    log(cancelRef.current ? `Subdomain brute stopped (${hits.length} found)` : `Found ${hits.length} subdomain(s)`);
    setSubBusy(false);
  }, [domain, subList, verbose, log, resolver, sample]);

  const mailRows = info ? mailPosture(info) : [];
  const zoneRows = info ? zonePosture(info) : [];
  const canExport = !!info || found.length > 0;
  const reportName = info?.name || brutedName || cleanName(domain) || 'dns';
  const report = () => ({ name: reportName, found, tried: progress.total, sample });
  const stamp = () => `${reportName}-${new Date().toISOString().slice(0, 10)}${sample ? '-example' : ''}`;
  const exportMd = () => { download(buildMarkdown(info, report()), 'text/markdown', `dns-${stamp()}.md`); log('Exported DNS report (.md)'); };
  const exportJson = () => { download(JSON.stringify(buildJson(info, report()), null, 2), 'application/json', `dns-${stamp()}.json`); log('Exported DNS report (.json)'); };

  const status = sample ? { state: 'idle', label: 'SAMPLE' }
    : busy || rev.busy ? { state: 'busy', label: 'Resolving' }
      : subBusy ? { state: 'busy', label: `Brute ${progress.done}/${progress.total}` }
        : error ? { state: 'error', label: 'Lookup failed' }
          : info ? { state: 'ready', label: info.nxdomain ? 'NXDOMAIN' : 'Resolved' }
            : { state: 'idle', label: 'Ready' };

  const toggleType = (t) => setTypes((list) => (list.includes(t) ? list.filter((x) => x !== t) : LOOKUP_TYPES.filter((x) => x === t || list.includes(x))));
  const nothingSelected = !types.length && !checks.mail;
  const ghostResolve = tab === 'reverse';

  const openCheck = (key, where) => {
    setTab(where);
    if (where === 'mail') setTimeout(() => document.getElementById(`dns-mail-${key}`)?.scrollIntoView?.({ block: 'nearest' }), 0);
  };

  const queryBar = (
    <form className="flex min-w-0 flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!busy) resolve(); }}>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <input aria-label="Domain name or IP address" list="dns-history" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" spellCheck={false} className={`${FIELD} min-w-0 flex-1 basis-56 text-sm`} />
        <datalist id="dns-history">{history.map((h) => <option key={h} value={h} />)}</datalist>
        <label className="flex items-center gap-1 text-xs text-slate-300">Resolver
          <select value={resolver} onChange={(e) => setResolver(e.target.value)} className={FIELD}>
            {Object.entries(RESOLVERS).map(([id, r]) => <option key={id} value={id}>{r.label}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy || !domain.trim() || nothingSelected}
          className={ghostResolve ? GHOST : 'inline-flex min-h-[30px] items-center gap-1.5 rounded-md bg-sky-400 px-4 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-sky-300 disabled:opacity-40'}>
          {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} {busy ? 'Resolving…' : 'Resolve'}
        </button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="text-xs text-slate-300">Types</span>
        {LOOKUP_TYPES.map((t) => <button key={t} type="button" aria-pressed={types.includes(t)} onClick={() => toggleType(t)} className={chip(types.includes(t))}>{t}</button>)}
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-slate-700" />
        {CHECKS.map(([key, label]) => <button key={key} type="button" aria-pressed={checks[key]} onClick={() => setChecks((c) => ({ ...c, [key]: !c[key] }))} className={chip(checks[key])}>{label}</button>)}
        {checks.mail && (
          <>
            <label className="ml-1 flex items-center gap-1 text-xs text-slate-300">DKIM selector
              <input value={dkimSelector} onChange={(e) => setDkimSelector(e.target.value)} className={`${FIELD} w-24`} />
            </label>
            <label className="flex items-center gap-1 text-xs text-slate-300"><input type="checkbox" checked={probeDkim} onChange={(e) => setProbeDkim(e.target.checked)} /> also try common selectors</label>
          </>
        )}
      </div>
    </form>
  );

  const empty = (
    <EmptyState icon={Globe} title="No name resolved yet"
      body="Type a domain, pick record types and a resolver, then press Resolve. You get the records plus SPF, DKIM, DMARC, DNSBL, DNSSEC and CAA verdicts. Or load the example to explore without sending a query. Look up only domains you own or are authorised to assess."
      action={<button type="button" onClick={() => resolve({ asSample: true })} className={GHOST}><FlaskConical className="h-3.5 w-3.5" /> Load example</button>} />
  );
  const skipped = (what) => <p className="p-3 text-xs text-slate-300">{info.nxdomain ? `${info.name} does not exist, so ${what} was not checked.` : `${what} was switched off for this lookup. Turn it on in the query bar and Resolve again.`}</p>;

  const rail = info && (
    <div className="min-w-0 border-slate-800 bg-slate-950/60 @md:border-l">
      <PostureRail title="Mail posture" rows={mailRows} onOpen={(k) => openCheck(k, 'mail')} empty={info.nxdomain ? 'Name does not exist.' : 'Mail checks were off.'} />
      <PostureRail title="Zone" rows={zoneRows} onOpen={(k) => openCheck(k, 'zone')} empty="Nothing checked." />
    </div>
  );

  let view = null;
  if (tab === 'reverse') view = <ReverseView ip={ip} onIp={setIp} {...rev} onLookup={() => ptr(ip, sample)} onConfirm={confirmPtr} />;
  else if (tab !== 'brute' && !info) view = busy ? <p className="p-4 text-xs text-slate-200">Querying {RESOLVERS[resolver].label}…</p> : empty;
  else if (tab === 'records') {
    view = (
      <SplitPane initial={0.68} min={220}
        left={info.nxdomain ? <p className="p-3 text-xs text-amber-300">NXDOMAIN: {info.name} does not exist. Check the spelling.</p> : <RecordsTable info={info} copied={copied} onCopy={copy} onReverse={openReverse} />}
        right={rail} />
    );
  } else if (tab === 'mail') view = info.mail ? <MailView info={info} rows={mailRows} /> : skipped('mail posture');
  else if (tab === 'zone') view = zoneRows.length ? <ZoneView info={info} rows={zoneRows} /> : skipped('DNSSEC, CAA and NS');
  else if (tab === 'compare') view = info.resolverChecks ? <CompareView checks={info.resolverChecks} /> : skipped('resolver agreement');
  else if (tab === 'dig') {
    const text = digText(info);
    view = (
      <div className="p-2">
        <div className="mb-1 flex items-center gap-2 text-xs text-slate-300">Dig-style rendering of the answers. <CopyIcon id="dig" copied={copied} onCopy={copy} text={text} label="Copy the dig output" /></div>
        <pre className="overflow-x-auto whitespace-pre rounded bg-slate-950 p-2 text-xs leading-relaxed text-slate-100">{text}</pre>
      </div>
    );
  }

  return (
    <ProductShell
      title="DNS Toolkit" subtitle="Lookup console and mail posture checker" icon={Network}
      accent="sky" surface="grid" brand="DNS-DIG" status={status} toolbar={queryBar}
      actions={(
        <>
          {sample
            ? <ToolbarButton icon={FlaskConical} label="Exit example" onClick={exitSample} />
            : <ToolbarButton icon={FlaskConical} label="Load example" onClick={() => resolve({ asSample: true })} disabled={busy || subBusy} />}
          <ToolbarSeparator />
          <ToolbarButton icon={copied === 'all' ? Check : Copy} label="Copy dig" disabled={!info?.records.length} title={info ? 'Copy every record as dig output' : 'Resolve a name first'} onClick={() => copy('all', digLines(info.records))} />
          <ToolbarButton icon={FileDown} label="Export .md" disabled={!canExport} title={canExport ? 'Export everything for this domain to Markdown' : 'Run a lookup first'} onClick={exportMd} />
          <ToolbarButton icon={FileDown} label="Export .json" disabled={!canExport} title={canExport ? 'Export everything for this domain to JSON' : 'Run a lookup first'} onClick={exportJson} />
          <ToolbarButton icon={Plug} label="Proxy" active={showProxy} onClick={() => setShowProxy((v) => !v)} />
        </>
      )}
      footer={(
        <>
          <span>Resolver: {RESOLVERS[info?.resolver || resolver].label}</span>
          <span>Transport: DNS-over-HTTPS{isProxyEnabled() ? ' via proxy' : ''}</span>
          {info && <span>{info.records.length} records · {info.queries.length} queries · {info.ms} ms{sample ? ' · example' : ''}</span>}
          {history.length > 0 && (
            <span className="flex flex-wrap items-center gap-1">Recent:
              {history.map((h) => <button key={h} type="button" disabled={busy} onClick={() => { setDomain(h); resolve({ nameInput: h }); }} className="rounded border border-slate-700 px-1.5 text-xs text-slate-200 hover:bg-slate-800">{h}</button>)}
            </span>
          )}
        </>
      )}
    >
      {showProxy && <ProxyConfig onLogMessage={log} />}
      {sample && <DemoBanner className="shrink-0">Made-up records for example.com with documentation IP addresses. No query was sent.</DemoBanner>}
      {error && <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1.5 text-xs text-rose-300">{error}</div>}
      {info && Object.keys(info.recErrors).length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-300">Lookup errors:</span>
          {Object.entries(info.recErrors).map(([t, m]) => <span key={t} className="rounded border border-rose-500/50 bg-rose-500/10 px-1.5 py-0.5 text-rose-300">{t}: {m}</span>)}
        </div>
      )}

      <div role="tablist" aria-label="Views" className="flex shrink-0 flex-wrap gap-x-1 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{label}</button>
        ))}
      </div>

      <div role="tabpanel" className={tab === 'brute' ? 'hidden' : 'flex min-h-0 flex-1 flex-col overflow-auto'}>{view}</div>

      {/* Kept mounted so the loaded list survives a tab switch. */}
      <div role="tabpanel" className={tab === 'brute' ? 'min-h-0 flex-1 overflow-auto' : 'hidden'}>
        <p className="mb-1 text-xs text-slate-300">Subdomain brute-force: resolves <span className="text-slate-100">{'{word}'}.{cleanName(domain) || 'domain'}</span> via DoH. Only for domains you own or are authorised to test.</p>
        {sample && <p className="mb-1 text-xs text-amber-300">Disabled while the example is loaded, because it would send real queries. Press Exit example first.</p>}
        <WordlistPicker category="subdomains" max={20000} label="Subdomain list" onLoad={(lines, meta) => { setSubList(lines); log(`Subdomain list: ${lines.length} (${meta.name})`); }} />
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {!subBusy
            ? <button type="button" onClick={brute} disabled={sample || !subList || !cleanName(domain)} className={GHOST}><Play className="h-3.5 w-3.5" /> Brute subdomains</button>
            : <button type="button" onClick={() => { cancelRef.current = true; }} className={GHOST}><Square className="h-3.5 w-3.5" /> Stop ({progress.done}/{progress.total})</button>}
          <label className="flex items-center gap-1 text-xs text-slate-300"><input type="checkbox" checked={verbose} onChange={(e) => setVerbose(e.target.checked)} /> verbose</label>
          {!subList && <span className="text-xs text-slate-300">load a subdomain list first</span>}
          {progress.total > 0 && <span className="ml-auto text-xs text-slate-300">{progress.done}/{progress.total} tried · {found.length} found</span>}
        </div>
        {found.length > 0 && (
          <div className="mb-2 max-h-[40vh] overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-900"><tr className="text-left text-slate-300"><th className="px-2 py-1">Subdomain</th><th className="px-2 py-1">A records</th></tr></thead>
              <tbody>
                {found.map((r) => (<tr key={r.fqdn} className="border-b border-slate-800"><td className="break-all px-2 py-0.5 text-emerald-300">{r.fqdn}</td><td className="px-2 py-0.5 text-slate-100">{r.data}</td></tr>))}
              </tbody>
            </table>
          </div>
        )}
        {vlog.length > 0 && (
          <div className="max-h-48 overflow-auto rounded bg-slate-950 p-2 text-xs">
            {vlog.map((line, i) => <div key={i} className={line.startsWith('[+]') ? 'text-emerald-300' : line.startsWith('[!]') ? 'text-rose-300' : 'text-slate-400'}>{line}</div>)}
            {subBusy && <div className="animate-pulse text-slate-300">…</div>}
          </div>
        )}
      </div>
    </ProductShell>
  );
}
