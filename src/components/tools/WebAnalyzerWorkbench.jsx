import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ShieldCheck, Search, RefreshCw, FileDown, FlaskConical, ClipboardPaste, Plug } from 'lucide-react';
import { proxiedFetch, describeNetworkError, isProxyEnabled, getSetCookie, getRedirectChain, upstreamHeaders } from '../../utils/netClient';
import ProxyConfig from './common/ProxyConfig';
import { ProductShell, EmptyState, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { buildReport, parseRawResponse, reportMarkdown, reportJson, parsePreviousReport, diffReports } from '../../utils/webAnalyzerReport.js';
import { WEB_SAMPLE } from '../../data/samples/web-analyzerSample.js';
import NiktoScannerWorkbench from './NiktoScannerWorkbench';
import CrawlerTab from './webanalyzer/CrawlerTab';
import { HeadersView, FindingsView, CookiesView, ResourcesView, TechView, RedirectsView, RawView, ChangesView, TONE, statusTone } from './webanalyzer/views';

/**
 * Web Analyzer — a site audit report. One Analyze does a single fetch and builds
 * the whole report from it (security-header grade, findings, cookies, links and
 * resources, technologies, redirect chain). Response headers can also be pasted
 * and graded with no request at all. Path probe and Crawler (multi-request) run
 * only on demand, against the same URL.
 *
 * Requests go through fetch and are CORS-limited; set a proxy to reach arbitrary
 * hosts. Analyze only targets you own or are authorized to assess.
 */

// initialTab (tool ids url-inspector, nikto-scanner, ...) -> report tab.
export const WEB_ANALYZER_TABS = { paths: 'paths', crawler: 'crawler', passive: 'findings', links: 'resources' };
const TABS = [
  ['headers', 'Security headers'], ['findings', 'Findings'], ['cookies', 'Cookies'], ['resources', 'Links & resources'],
  ['tech', 'Technologies'], ['redirects', 'Redirects'], ['raw', 'Raw response'], ['changes', 'Changes'],
  ['crawler', 'Crawler'], ['paths', 'Path probe'],
];
const GRADE = {
  A: TONE.good, B: 'border-teal-500/50 bg-teal-500/10 text-teal-300', C: TONE.warn, D: TONE.absent, F: TONE.bad, '?': TONE.hidden,
};

const sampleInput = () => ({ ...WEB_SAMPLE, mode: 'sample', headers: new Headers(WEB_SAMPLE.headers) });

function save(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function Fact({ label, value, detail, tone = 'text-slate-100' }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{label}</dt>
      <dd className={`truncate text-sm font-bold ${tone}`} title={String(value)}>{value}</dd>
      {detail && <dd className="text-xs text-slate-400">{detail}</dd>}
    </div>
  );
}

function Masthead({ report, onTab }) {
  const { grade, counts, transport } = report;
  const tallies = [['pass', counts.pass, TONE.good], ['warn', counts.warn, TONE.warn], ['fail', counts.fail, TONE.bad], ['missing', counts.missing, TONE.absent], ['hidden', counts.hidden, TONE.hidden]];
  const hops = report.redirects ? report.redirects.length - 1 : report.chain.length > 1 ? 'yes' : report.mode === 'direct' ? 'none seen' : 0;
  return (
    <div data-testid="wa-summary" className="flex flex-col gap-3 border-b-2 border-slate-700 pb-3 @md:flex-row">
      <div className={`flex w-full shrink-0 flex-row items-center justify-center gap-3 rounded-lg border-2 py-2 @md:w-32 @md:flex-col @md:gap-0 ${GRADE[grade.grade]}`}>
        <span className="text-[11px] font-bold uppercase tracking-widest">Grade</span>
        <span data-testid="wa-grade" className="font-display text-6xl font-bold leading-none">{grade.grade}</span>
        <span className="text-xs font-bold">{grade.score === null ? 'not graded' : `${grade.score}/100`}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="min-w-0">
          <div className="break-all text-base font-bold text-slate-50">{report.finalUrl}</div>
          {report.title && <div className="truncate text-slate-300">{report.title}</div>}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3 @lg:grid-cols-6">
          <Fact label="Status" value={report.status ? `${report.status} ${report.statusText}` : 'unknown'} tone={statusTone(report.status)} />
          <Fact label="Server" value={report.server || 'hidden'} />
          <Fact label="TLS" value={transport.label} detail={transport.detail} tone={transport.tone === 'good' ? 'text-emerald-300' : transport.tone === 'bad' ? 'text-rose-300' : 'text-amber-300'} />
          <Fact label="Redirects" value={hops} />
          <Fact label="Size" value={report.size === null ? 'no body' : `${(report.size / 1024).toFixed(1)} KB`} />
          <Fact label="Time" value={report.timeMs === null ? 'not timed' : `${report.timeMs} ms`} />
        </dl>
        <div className="flex flex-wrap gap-1.5">
          {tallies.filter(([, n]) => n > 0).map(([label, n, tone]) => (
            <button key={label} type="button" onClick={() => onTab('headers')} className={`rounded border px-2 py-0.5 text-xs font-bold uppercase ${tone}`}>{n} {label}</button>
          ))}
        </div>
        {grade.grade === '?' && <div className="text-amber-300">No letter grade: some headers could not be read from this page. Run the bundled proxy, or paste the headers.</div>}
      </div>
    </div>
  );
}

export default function WebAnalyzerWorkbench({ onLogMessage, initialTab, initialSample = false }) {
  const [tab, setTab] = useState(WEB_ANALYZER_TABS[initialTab] || 'headers');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState({ paths: false, crawler: false });
  const [error, setError] = useState('');
  const [report, setReport] = useState(() => (initialSample ? buildReport(sampleInput()) : null));
  const [drawer, setDrawer] = useState(null); // 'proxy' | 'paste' | null
  const [pasted, setPasted] = useState('');
  const [previous, setPrevious] = useState(null);
  const [previousError, setPreviousError] = useState('');
  const [, setLogTick] = useState(0);
  const [extras, setExtras] = useState({}); // path probe / crawler results
  const request = useRef(0);

  // Another tool id for this window may ask for a different tab.
  useEffect(() => { if (WEB_ANALYZER_TABS[initialTab]) setTab(WEB_ANALYZER_TABS[initialTab]); }, [initialTab]);

  const log = (m) => onLogMessage?.(m);
  // ProxyConfig logs when the proxy changes, which is when the header must redraw.
  const proxyLog = (m) => { setLogTick((n) => n + 1); log(m); };
  const normalized = () => { let t = url.trim(); if (t && !/^https?:\/\//i.test(t)) t = `https://${t}`; return t; };
  const sample = !!report?.sample;

  const show = (next) => { setReport(next); setError(''); };

  const analyze = async () => {
    const target = normalized();
    if (!target || busy) return;
    const id = ++request.current;
    const viaProxy = isProxyEnabled();
    setBusy(true); setError(''); setReport(null);
    log(`Analyze ${target}${viaProxy ? ' (via proxy)' : ''}`);
    const start = performance.now();
    try {
      const resp = await proxiedFetch(target, { redirect: 'follow' });
      const html = await resp.text();
      const { headers, bundled } = upstreamHeaders(resp);
      // The bundled proxy answers its own failures with JSON; do not grade that.
      if (viaProxy && !bundled && resp.status >= 400 && /^\{"error":/.test(html)) throw new Error(`The proxy could not reach the target: ${JSON.parse(html).error}`);
      const redirects = getRedirectChain(resp);
      // Through a proxy resp.url is the proxy's address, so take the chain's last hop instead.
      const finalUrl = redirects?.length ? redirects[redirects.length - 1].url : viaProxy ? target : resp.url || target;
      const next = buildReport({
        mode: viaProxy ? 'proxy' : 'direct', target, finalUrl, status: resp.status, statusText: resp.statusText,
        headers, html, setCookies: getSetCookie(resp), redirects, bundled,
        timeMs: Math.round(performance.now() - start), appOrigin: window.location.origin,
      });
      if (id !== request.current) return;
      show(next);
      log(`Analyze done — ${next.status}, grade ${next.grade.grade}, ${next.tech.length} tech, ${next.cookies.length} cookie(s)`);
    } catch (e) {
      if (id !== request.current) return;
      setError(describeNetworkError(e));
    }
    setBusy(false);
  };

  const loadExample = () => {
    request.current += 1;
    setBusy(false); setDrawer(null); setPrevious(null); setPreviousError(''); setExtras({});
    show(buildReport(sampleInput()));
    log('Loaded the example report (made-up data, nothing was requested)');
  };

  const gradePasted = () => {
    try {
      const parsed = parseRawResponse(pasted, normalized());
      request.current += 1;
      setBusy(false);
      const where = parsed.finalUrl || 'https://pasted-headers.invalid/';
      show(buildReport({ ...parsed, mode: 'pasted', target: normalized() || where, finalUrl: where }));
      setDrawer(null);
      log('Graded pasted response headers (nothing was requested)');
    } catch (e) { setError(e.message); }
  };

  const openPrevious = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { setPrevious(parsePreviousReport(await file.text())); setPreviousError(''); }
    catch (err) { setPrevious(null); setPreviousError(`${file.name}: ${err.message}`); }
  };

  const onExtra = useCallback((key, payload) => setExtras((x) => ({ ...x, [key]: payload })), []);
  const onPathsBusy = useCallback((b) => setRunning((r) => ({ ...r, paths: b })), []);
  const onCrawlBusy = useCallback((b) => setRunning((r) => ({ ...r, crawler: b })), []);

  const canExport = !!(report || extras.paths || extras.crawler);
  const fileName = (ext) => {
    let host = 'report';
    try { host = new URL(report?.finalUrl || extras.paths?.url || extras.crawler?.url).hostname; } catch { /* keep */ }
    return `web-analysis-${report?.sample ? 'SAMPLE-' : ''}${host}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  };
  const exportMd = () => { save(fileName('md'), reportMarkdown(report, extras), 'text/markdown'); log('Exported Web Analyzer report (.md)'); };
  const exportJson = () => { save(fileName('json'), JSON.stringify(reportJson(report, extras), null, 2), 'application/json'); log('Exported Web Analyzer report (.json)'); };

  const onTool = tab === 'paths' || tab === 'crawler';
  const status = busy ? { state: 'busy', label: 'Fetching' }
    : running.paths ? { state: 'busy', label: 'Probing' }
      : running.crawler ? { state: 'busy', label: 'Crawling' }
        : sample ? { state: 'idle', label: 'SAMPLE' }
          : error ? { state: 'error', label: 'Failed' }
            : report ? { state: 'ready', label: report.mode === 'pasted' ? 'Pasted report' : 'Report ready' }
              : { state: 'idle', label: 'No report' };
  const proxied = isProxyEnabled();
  const count = report && {
    headers: report.grade.headers.length, findings: report.passive.alerts.filter((a) => a.severity !== 'Info').length, cookies: report.cookies.length,
    resources: report.rows.length, tech: report.tech.length, redirects: report.chain.length - 1,
  };

  // The banner sits in the fixed toolbar strip so it stays in view while the report scrolls.
  const toolbar = (
    <div className="space-y-1.5">
    <Toolbar>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && analyze()}
        placeholder="https://example.com"
        aria-label="Target URL"
        data-testid="wa-url"
        className="min-w-[13rem] flex-1 rounded-md border border-slate-600 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
      />
      <ToolbarButton variant={onTool ? 'ghost' : 'primary'} icon={busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : Search} label={busy ? 'Analyzing…' : 'Analyze'} onClick={analyze} disabled={busy || !url.trim()} />
      <ToolbarSeparator />
      <ToolbarButton icon={ClipboardPaste} label="Paste headers" active={drawer === 'paste'} onClick={() => setDrawer((d) => (d === 'paste' ? null : 'paste'))} />
      <ToolbarButton icon={FlaskConical} label={sample ? 'Clear example' : 'Load example'} onClick={sample ? () => { setReport(null); setExtras({}); setPrevious(null); } : loadExample} />
      <ToolbarButton icon={Plug} label={proxied ? 'Proxy on' : 'Direct'} active={drawer === 'proxy'} onClick={() => setDrawer((d) => (d === 'proxy' ? null : 'proxy'))} />
      <ToolbarSeparator />
      <ToolbarButton icon={FileDown} label="Export (.md)" onClick={exportMd} disabled={!canExport} title={canExport ? 'Export the report as Markdown' : 'Run something first'} />
      <ToolbarButton icon={FileDown} label="Export (.json)" onClick={exportJson} disabled={!canExport} title={canExport ? 'Export the report as JSON' : 'Run something first'} />
    </Toolbar>
      {sample && (
        <DemoBanner className="!py-1.5 [&_b]:inline [&_b]:mr-2 [&_span]:inline">This example report was built from a made-up response for shop.example.com. Nothing was requested.</DemoBanner>
      )}
    </div>
  );

  const views = report && {
    headers: <HeadersView report={report} />,
    findings: <FindingsView report={report} />,
    cookies: <CookiesView report={report} onPaste={() => setDrawer('paste')} />,
    resources: <ResourcesView report={report} />,
    tech: <TechView report={report} />,
    redirects: <RedirectsView report={report} />,
    raw: <RawView report={report} />,
    changes: <ChangesView diff={previous && diffReports(previous, report)} error={previousError} onFile={openPrevious} />,
  };

  return (
    <ProductShell
      title="Web Analyzer"
      subtitle="Site audit report: security headers, cookies, resources and technology"
      icon={ShieldCheck}
      accent="emerald"
      surface="paper"
      brand="SITE-AUDIT"
      status={status}
      toolbar={toolbar}
      footer={(
        <>
          <span>Analyze sends one request for the page.</span>
          <span>{proxied ? 'Route: your proxy' : 'Route: direct from this browser (CORS applies)'}</span>
          <span className="ml-auto">Audit only sites you own or are authorised to assess.</span>
        </>
      )}
    >
      {drawer === 'proxy' && (
        <div className="shrink-0 border-b border-slate-700 pb-2 [&>div]:mb-0 [&_p]:text-xs [&_p]:text-slate-300 [&_span]:text-slate-300">
          <ProxyConfig onLogMessage={proxyLog} />
        </div>
      )}
      {drawer === 'paste' && (
        <div className="shrink-0 space-y-1.5 border-b border-slate-700 pb-2">
          <label htmlFor="wa-paste" className="block text-slate-200">
            Paste response headers, for example from <code className="text-emerald-300">curl -sIL https://your-site.example</code>. Nothing is requested. The URL in the bar, if any, is used as the address.
          </label>
          <textarea id="wa-paste" data-testid="wa-paste" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={7} spellCheck={false} placeholder={'HTTP/2 200\ncontent-type: text/html\nstrict-transport-security: max-age=31536000'} className="w-full rounded-md border border-slate-600 bg-slate-950 p-2 text-xs text-slate-100" />
          <ToolbarButton variant="ghost" active icon={ClipboardPaste} label="Grade pasted headers" onClick={gradePasted} disabled={!pasted.trim()} />
        </div>
      )}
      {error && <div role="alert" className={`shrink-0 rounded border p-2 ${TONE.bad}`}>{error}</div>}
      {report && <div className="shrink-0"><Masthead report={report} onTab={setTab} /></div>}
      <div role="tablist" aria-label="Report sections" className="flex shrink-0 flex-wrap gap-x-1 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {label}{count && count[id] !== undefined ? <span className="ml-1 text-slate-400">{count[id]}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex shrink-0 flex-col">
        {!onTool && (views ? views[tab] : (
          <EmptyState
            icon={ShieldCheck}
            title={busy ? 'Fetching the page…' : 'No report yet'}
            body="Enter a URL and press Analyze to fetch the page once and grade it. You can also paste response headers, or load the example to look around."
            action={!busy && <ToolbarButton icon={FlaskConical} label="Load example" active onClick={loadExample} />}
          />
        ))}
        {/* Kept mounted so a running probe or crawl survives a tab change. */}
        <div className={tab === 'crawler' ? '' : 'hidden'}>
          <CrawlerTab onLogMessage={onLogMessage} fixedTarget={normalized()} sample={sample ? WEB_SAMPLE.crawl : null} onBusy={onCrawlBusy} onReport={(p) => onExtra('crawler', p)} />
        </div>
        <div className={tab === 'paths' ? '' : 'hidden'}>
          <NiktoScannerWorkbench onLogMessage={onLogMessage} fixedTarget={normalized()} sample={sample ? WEB_SAMPLE.paths : null} onBusy={onPathsBusy} onReport={(p) => onExtra('paths', p)} />
        </div>
      </div>
    </ProductShell>
  );
}
