import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, FlaskConical, Network, Radar, Search, X } from 'lucide-react';
import ProxyConfig from './common/ProxyConfig';
import { getKey } from './osint/apiKeys';
import ShodanClient from './osint/ShodanClient';
import { EmptyKeysHint, FIELD, HackerTargetView, RawView, ShodanView, SourceRail, SOURCES, SummaryHeader, UrlscanView } from './osint/OsintViews';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState, Chip, ACCENTS } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  TYPE_LABEL, buildReport, detectTarget, diffSnapshot, fetchScanDetail, getSnapshot, planLookup, reportToMarkdown, runSource, saveSnapshot, summarize,
} from '../../utils/osintLookup';
import { buildSample } from '../../data/samples/osint-clientsSample';

/**
 * OSINT API Clients: a lookup desk over Shodan (plus its keyless InternetDB),
 * urlscan.io and HackerTarget, using YOUR OWN API keys (kept in localStorage and
 * sent only to that vendor). One query bar, one request per source, hosts and
 * domains only. The full Shodan console lives in osint/ShodanClient.jsx.
 *
 * Use only against hosts/domains you own or are authorized to assess.
 */

const ALL = { shodan: true, urlscan: true, hackertarget: true };

export function lampFor({ sample, busy, results }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (busy) return { state: 'busy', label: 'Looking up' };
  const asked = Object.values(results).filter((r) => r.status !== 'skipped');
  if (!asked.length) return { state: 'idle', label: 'Idle' };
  if (asked.every((r) => r.status === 'error')) return { state: 'error', label: 'Lookup failed' };
  return { state: 'ready', label: asked.some((r) => r.status === 'error') ? 'Partial results' : 'Results' };
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function OsintClientsWorkbench({ onLogMessage }) {
  const [input, setInput] = useState('');
  const [target, setTarget] = useState(null);
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState({});
  const [details, setDetails] = useState({});
  const [scanId, setScanId] = useState(null);
  const [sample, setSample] = useState(null);
  const [source, setSource] = useState('shodan');
  const [tab, setTab] = useState('results');
  const [included, setIncluded] = useState(ALL);
  const [domainRecords, setDomainRecords] = useState(false);
  const [htEndpoint, setHtEndpoint] = useState('auto');
  const [urlscanText, setUrlscanText] = useState('');
  const [error, setError] = useState('');
  const [showProxy, setShowProxy] = useState(false);
  const [consoleUsed, setConsoleUsed] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const seq = useRef(0); // replies of an earlier lookup are dropped

  const log = (m) => onLogMessage?.(m);
  const detected = useMemo(() => detectTarget(input), [input]);
  const isBusy = Object.values(busy).some(Boolean);
  useEffect(() => () => { seq.current += 1; }, []);

  const reset = () => {
    seq.current += 1;
    setTarget(null); setResults({}); setBusy({}); setDetails({}); setScanId(null); setSample(null); setSnapshot(null); setError('');
  };

  const ask = async (id, step, run = seq.current) => {
    setBusy((b) => ({ ...b, [id]: true }));
    setResults((r) => { const { [id]: _old, ...rest } = r; return rest; });
    log(`${id}: ${step.skip ? 'skipped' : step.label}`);
    const out = await runSource(id, step, getKey(id));
    if (run !== seq.current) return;
    setResults((r) => ({ ...r, [id]: out }));
    setBusy((b) => ({ ...b, [id]: false }));
    if (out.error) log(`${id} error: ${out.error}`);
  };

  const planFor = (t) => planLookup(t, { shodanKey: !!getKey('shodan'), domainRecords, htEndpoint });

  const lookup = () => {
    if (!detected.ok) { setError(detected.error || 'Type an IP address, domain or URL first.'); return; }
    const chosen = SOURCES.filter((s) => included[s.id]);
    if (!chosen.length) { setError('Tick at least one source in the rail.'); return; }
    reset();
    const run = seq.current;
    const plan = planFor(detected);
    setTarget(detected);
    setSnapshot(getSnapshot(detected.host));
    setUrlscanText(plan.urlscan.query);
    setTab('results');
    if (!included[source]) setSource(chosen[0].id);
    chosen.forEach((s) => ask(s.id, plan[s.id], run));
  };

  const loadExample = () => {
    reset();
    const s = buildSample();
    setSample(s);
    setInput(s.target.value);
    setTarget(s.target);
    setResults(s.results);
    setDetails(s.details);
    setSnapshot(s.snapshot);
    setUrlscanText(`page.ip:"${s.target.value}"`);
    setScanId(null);
    setSource('shodan'); setTab('results');
  };

  const clear = () => { reset(); setInput(''); setUrlscanText(''); };

  const openScan = async (scan) => {
    setScanId(scan.id);
    if (sample || details[scan.id]?.data || details[scan.id]?.status === 'busy') return;
    const run = seq.current;
    setDetails((d) => ({ ...d, [scan.id]: { status: 'busy' } }));
    log('urlscan: fetch one scan result');
    const out = await fetchScanDetail(scan.id, getKey('urlscan'));
    if (run === seq.current) setDetails((d) => ({ ...d, [scan.id]: out }));
  };

  const host = results.shodan?.status === 'ok' && results.shodan.data.kind !== 'dns' ? results.shodan.data : null;
  const diff = snapshot && host ? diffSnapshot(snapshot, host) : null;
  const report = () => buildReport({ target, results, details, sample: !!sample, keys: SOURCES.map((s) => getKey(s.id)) });
  const fileName = (ext) => `${sample ? 'sample-' : ''}lookup-${(target?.host || 'target').replace(/[^\w.-]+/g, '_')}.${ext}`;
  const hasResults = Object.keys(results).length > 0;
  const tabs = [['results', 'Results'], ['raw', 'Raw JSON'], ...(source === 'shodan' ? [['console', 'Shodan console']] : [])];
  const view = tabs.some(([id]) => id === tab) ? tab : 'results';
  const showMain = target || view !== 'results' || source !== 'shodan';

  const queryBar = (
    <Toolbar>
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-1.5 rounded-md border border-violet-500/40 bg-slate-950 px-2">
        <Search className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
        <input
          data-testid="lookup-input" value={input} aria-label="IP, domain or URL"
          onChange={(e) => { setInput(e.target.value); setError(''); }}
          onKeyDown={(e) => e.key === 'Enter' && lookup()}
          placeholder="IP address, domain or URL (hxxp and [.] are understood)"
          autoComplete="off" spellCheck={false}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none"
        />
        {detected.ok && <Chip>{TYPE_LABEL[detected.type]}</Chip>}
        {(input || target) && <ToolbarButton icon={X} title="Clear" onClick={clear} />}
      </div>
      <ToolbarButton variant="primary" icon={Radar} label="Look up" onClick={lookup} disabled={isBusy || !input.trim()} />
      <ToolbarSeparator />
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
      <ToolbarButton icon={Download} label="JSON" title="Export the report as JSON" disabled={!hasResults || isBusy} onClick={() => download(fileName('json'), JSON.stringify(report(), null, 2))} />
      <ToolbarButton icon={FileText} label="Report" title="Export the report as Markdown" disabled={!hasResults || isBusy} onClick={() => download(fileName('md'), reportToMarkdown(report()))} />
      <ToolbarButton icon={Network} label="Proxy" active={showProxy} onClick={() => setShowProxy((v) => !v)} />
    </Toolbar>
  );

  const rail = (
    <SourceRail active={source} onSelect={setSource} results={results} busy={busy} sample={!!sample} included={included} onInclude={(id, on) => setIncluded((i) => ({ ...i, [id]: on }))}>
      <label className="flex items-start gap-2 border-b border-slate-800 px-2 py-2 text-xs text-slate-300">
        <input type="checkbox" checked={domainRecords} onChange={(e) => setDomainRecords(e.target.checked)} className="mt-0.5 accent-violet-400" />
        <span>Fetch Shodan domain records for names (costs 1 query credit)</span>
      </label>
      <EmptyKeysHint />
    </SourceRail>
  );

  const main = (
    <div className="flex min-h-0 min-w-0 flex-col gap-2">
      {target && <SummaryHeader target={target} summary={summarize(results, details)} />}
      <div role="tablist" className="flex shrink-0 flex-wrap items-end gap-1 border-b border-slate-800">
        <span className="mr-2 py-1 text-sm font-bold text-slate-100">{SOURCES.find((s) => s.id === source).label}</span>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setTab(id); if (id === 'console') setConsoleUsed(true); }}
            className={`border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${view === id ? `border-violet-400 ${ACCENTS.violet.text}` : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>
      {!showMain && (
        <EmptyState icon={Radar} title="No target yet" body="Type an IP address, domain or URL in the query bar and press Look up, or load the example to see every panel. Each ticked source gets one request. Look up only what you are allowed to assess." />
      )}
      {showMain && view === 'results' && source === 'shodan' && (
        <ShodanView result={results.shodan} snapshot={snapshot} diff={diff} sample={!!sample} onSnapshot={() => setSnapshot(saveSnapshot(target.host, host))} />
      )}
      {view === 'results' && source === 'urlscan' && (
        <UrlscanView
          result={results.urlscan} details={details} selected={scanId} onOpen={openScan} sample={!!sample} busy={!!busy.urlscan}
          query={urlscanText} onQuery={setUrlscanText}
          onSearch={() => { if (urlscanText.trim() && !sample) { setDetails({}); setScanId(null); ask('urlscan', { query: urlscanText.trim(), label: 'Search past scans' }); } }}
        />
      )}
      {view === 'results' && source === 'hackertarget' && (
        <HackerTargetView result={results.hackertarget} endpoint={htEndpoint} onEndpoint={setHtEndpoint} busy={!!busy.hackertarget} sample={!!sample} target={target}
          onRun={() => target && !sample && ask('hackertarget', planFor(target).hackertarget)} />
      )}
      {view === 'raw' && <RawView source={source} result={results[source]} details={details} onDownload={download} />}
      {consoleUsed && (
        <div className={view === 'console' ? 'min-w-0' : 'hidden'}>
          {sample
            ? <p className="py-6 text-center text-xs text-slate-300">The console makes live requests, so it is off while the example is loaded. Press the clear button in the query bar to use it.</p>
            : <ShodanClient log={log} hideKeyField />}
        </div>
      )}
    </div>
  );

  return (
    <ProductShell
      title="OSINT API Clients" subtitle="Threat-intel lookup desk: Shodan, urlscan.io and HackerTarget with your own keys"
      icon={Radar} accent="violet" surface="carbon" brand="INTEL-DESK"
      status={lampFor({ sample: !!sample, busy: isBusy, results })}
      toolbar={queryBar}
    >
      {showProxy && <div className="shrink-0"><ProxyConfig onLogMessage={log} /></div>}
      {sample && <DemoBanner className="shrink-0">Made-up results for documentation addresses. Nothing was looked up and nothing here is about a real host.</DemoBanner>}
      {error && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
      <SplitPane initial={0.24} min={220} left={rail} right={main} />
    </ProductShell>
  );
}
