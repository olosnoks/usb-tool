import React, { useState } from 'react';
import { Camera, Copy, Check, Download, ExternalLink, Eye, EyeOff, KeyRound, Search, ShieldQuestion, Trash2 } from 'lucide-react';
import { getKey, setKey } from './apiKeys';
import { HT_ENDPOINTS, ROUTE_LABEL, urlscanLinks } from '../../../utils/osintLookup';
import { DataTable, StatusLamp, ToolbarButton, Chip, ACCENTS } from '../../common/product';

export const FIELD = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-400 focus:outline-none';
const LINK = 'inline-flex items-center gap-1 text-violet-300 underline decoration-violet-500/40 underline-offset-2 hover:text-violet-200';
const HEAD = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

export const SOURCES = [
  { id: 'shodan', label: 'Shodan', keyNeed: 'for hosts and domains', limit: 'About 1 request/s. Without a key an IPv4 goes to the free InternetDB.' },
  { id: 'urlscan', label: 'urlscan.io', keyNeed: 'optional', limit: 'Search works without a key. HTTP 429 means wait.' },
  { id: 'hackertarget', label: 'HackerTarget', keyNeed: 'optional', limit: 'Small free daily quota per IP. Usually needs the proxy.' },
];

const STATE = {
  ok: { state: 'ready', label: 'data' },
  empty: { state: 'idle', label: 'no data' },
  error: { state: 'error', label: 'failed' },
  skipped: { state: 'offline', label: 'skipped' },
  busy: { state: 'busy', label: 'asking' },
};

export function CopyButton({ text, label = 'Copy' }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(typeof text === 'function' ? text() : text); setOk(true); setTimeout(() => setOk(false), 1200); } catch { /* clipboard blocked */ }
  };
  return <ToolbarButton icon={ok ? Check : Copy} label={ok ? 'Copied' : label} onClick={copy} />;
}

/** Compact masked key editor. The value never leaves the field except to localStorage. */
function KeyEditor({ source }) {
  const [val, setVal] = useState(() => getKey(source.id));
  const [stored, setStored] = useState(() => getKey(source.id));
  const [show, setShow] = useState(false);
  const save = () => { setKey(source.id, val.trim()); setStored(val.trim()); setShow(false); };
  const clear = () => { setKey(source.id, ''); setVal(''); setStored(''); };
  return (
    <div className="px-2 pb-2">
      <div className="flex items-center gap-1.5 pb-1 text-xs">
        <span aria-hidden="true" data-key-lamp={stored ? 'saved' : 'none'} className={`h-2 w-2 shrink-0 rounded-full ${stored ? 'bg-emerald-400' : 'border border-slate-400'}`} />
        <span className={stored ? 'text-emerald-300' : 'text-slate-300'}>{stored ? 'key saved' : `no key (${source.keyNeed})`}</span>
      </div>
      <div className="flex items-center gap-1">
        <input
          type={show ? 'text' : 'password'} value={val} onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          aria-label={`${source.label} API key`} placeholder="API key" autoComplete="off" spellCheck={false}
          className={`${FIELD} w-0 flex-1`}
        />
        <ToolbarButton icon={show ? EyeOff : Eye} title={show ? 'Hide key' : 'Show key'} onClick={() => setShow((s) => !s)} />
        {val.trim() !== stored
          ? <ToolbarButton icon={Check} title={`Save ${source.label} key`} onClick={save} />
          : stored && <ToolbarButton icon={Trash2} title={`Remove ${source.label} key`} onClick={clear} />}
      </div>
    </div>
  );
}

export function SourceRail({ active, onSelect, results, busy, included, onInclude, sample, children }) {
  return (
    <nav aria-label="Sources" className="flex min-w-0 flex-col rounded-md border border-slate-800 bg-slate-950/70">
      <h3 className={`${HEAD} border-b border-slate-800 px-2 py-1.5`}>Sources</h3>
      {SOURCES.map((s) => {
        const r = results[s.id];
        const lamp = STATE[busy[s.id] ? 'busy' : r?.status] || { state: 'idle', label: 'ready' };
        const on = active === s.id;
        return (
          <div key={s.id} data-source={s.id} className={`border-b border-l-2 border-b-slate-800 ${on ? `border-l-violet-400 ${ACCENTS.violet.bg}` : 'border-l-transparent'}`}>
            <div className="flex items-center gap-2 px-2 pt-2 pb-1">
              <input type="checkbox" checked={included[s.id]} onChange={(e) => onInclude(s.id, e.target.checked)} aria-label={`Include ${s.label} in lookups`} className="accent-violet-400" />
              <button type="button" aria-pressed={on} onClick={() => onSelect(s.id)} className="min-w-0 flex-1 truncate text-left text-sm font-bold text-slate-100 hover:text-violet-200">{s.label}</button>
              <StatusLamp state={lamp.state} label={sample && r ? 'sample' : lamp.label} />
            </div>
            <div className={on ? '' : 'hidden @md:block'}>
              <KeyEditor source={s} />
              <p className="px-2 pb-2 text-xs leading-snug text-slate-400">{s.limit}</p>
            </div>
            {r && !sample && (r.http || r.ms > 0) && (
              <p className="px-2 pb-2 text-xs text-slate-300">
                {r.http ? `HTTP ${r.http} · ` : ''}{r.ms} ms{r.route ? ` · ${ROUTE_LABEL[r.route]}` : ''}{r.remaining ? ` · ${r.remaining} left` : ''}
              </p>
            )}
          </div>
        );
      })}
      {children}
    </nav>
  );
}

function Stat({ label, value, tone = 'text-slate-100', hint }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="min-w-0 border-l border-slate-800 px-3 py-1 first:border-l-0">
      <div className={HEAD}>{label}</div>
      <div className={`truncate text-2xl font-bold tabular-nums leading-tight ${empty ? 'text-slate-600' : tone}`} title={empty ? '' : String(value)}>{empty ? '--' : value}</div>
      <div className="truncate text-xs text-slate-400">{hint || '\u00a0'}</div>
    </div>
  );
}

export function SummaryHeader({ target, summary }) {
  return (
    <div data-testid="summary-header" className="shrink-0 rounded-md border border-violet-500/40 bg-slate-950">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-1.5">
        <span className={HEAD}>Target</span>
        <span className="min-w-0 break-all text-sm font-bold text-slate-50">{target.value}</span>
        <Chip>{target.type}</Chip>
        {target.note && <Chip accent="amber">{target.note}</Chip>}
      </div>
      <div className="grid grid-cols-2 gap-y-2 py-1 @lg:grid-cols-5">
        <Stat label="Open ports" value={summary.ports} hint="Shodan" />
        <Stat label="CVEs listed" value={summary.vulns} tone={summary.vulns ? 'text-rose-300' : 'text-emerald-300'} hint="unverified by Shodan" />
        <Stat label="urlscan scans" value={summary.scans} hint="past public scans" />
        <Stat label="Malicious" value={summary.malicious} tone={summary.malicious ? 'text-rose-300' : 'text-emerald-300'} hint={summary.checked ? `of ${summary.checked} scan(s) opened` : 'open a scan to check'} />
        <Stat label="Network" value={summary.asn} hint={[summary.org, summary.location].filter(Boolean).join(' · ')} />
      </div>
    </div>
  );
}

/** Message block for a source that has no table to show. */
export function SourceNotice({ result, label }) {
  if (!result) return <p className="px-1 py-6 text-center text-slate-300">{label} has not been asked yet.</p>;
  if (result.status === 'error') return <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{result.error}</div>;
  return <p className="rounded-md border border-slate-800 bg-slate-950 px-3 py-4 text-center text-xs text-slate-300">{result.message || 'No data.'}</p>;
}

function Facts({ items }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs @lg:grid-cols-[auto_1fr_auto_1fr]">
      {items.filter(([, v]) => v).map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className="min-w-0 break-words text-slate-100">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function SnapshotStrip({ snapshot, diff, onSave, sample }) {
  const changes = diff ? [
    ...diff.newPorts.map((p) => ['rose', `new port ${p}`]),
    ...diff.gonePorts.map((p) => ['emerald', `closed port ${p}`]),
    ...diff.newVulns.map((v) => ['rose', `new ${v}`]),
    ...diff.goneVulns.map((v) => ['emerald', `gone ${v}`]),
  ] : [];
  return (
    <div data-testid="snapshot-strip" className="flex flex-wrap items-center gap-2 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1.5 text-xs">
      <Camera className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
      <span className="text-slate-300">{snapshot ? `Since snapshot of ${snapshot.at.slice(0, 10)}:` : 'No snapshot saved for this host.'}</span>
      {snapshot && !changes.length && <span className="text-emerald-300">no change in ports or CVEs</span>}
      {changes.map(([tone, text]) => <Chip key={text} accent={tone}>{text}</Chip>)}
      <span className="ml-auto">
        <ToolbarButton label="Save snapshot" onClick={onSave} disabled={sample} title={sample ? 'Sample data is not saved' : 'Remember these ports and CVEs to compare next time'} />
      </span>
    </div>
  );
}

export function ShodanView({ result, snapshot, diff, onSnapshot, sample }) {
  const [port, setPort] = useState(null);
  if (result?.status !== 'ok') return <SourceNotice result={result} label="Shodan" />;
  const d = result.data;
  if (d.kind === 'dns') {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <Facts items={[['Request', result.step?.label], ['Tags', d.tags.join(', ')], ['Subdomains', d.hostnames.join(', ')]]} />
        <DataTable dense rowKey={(r, i) => i} rows={d.records} columns={[
          { key: 'name', label: 'Name' }, { key: 'type', label: 'Type' },
          { key: 'value', label: 'Value', render: (r) => <span className="break-all">{r.value}</span> },
          { key: 'seen', label: 'Last seen' },
        ]} />
      </div>
    );
  }
  const open = d.banners.find((b) => b.port === port) || d.banners.find((b) => b.banner);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Facts items={[
        ['Organisation', d.org], ['ISP', d.isp], ['ASN', d.asn], ['Location', d.location], ['OS', d.os],
        ['Hostnames', d.hostnames.join(', ')], ['Domains', d.domains.join(', ')], ['Tags', d.tags.join(', ')],
        ['CPEs', d.cpes.join(', ')], ['Last update', d.updated],
        ['Source', d.kind === 'internetdb' ? 'InternetDB (keyless, ports only, no banners)' : 'Shodan host record'],
      ]} />
      {d.vulns.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={HEAD}>CVEs</span>
          {d.vulns.map((v) => (
            <a key={v} href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(v)}`} target="_blank" rel="noopener noreferrer" className="rounded border border-rose-500/50 bg-rose-500/10 px-1.5 py-0.5 text-xs text-rose-300 hover:bg-rose-500/25">{v}</a>
          ))}
        </div>
      )}
      <SnapshotStrip snapshot={snapshot} diff={diff} onSave={onSnapshot} sample={sample} />
      <DataTable
        dense rowKey="port" rows={d.banners} selectedKey={open?.port}
        onRowClick={d.kind === 'host' ? (r) => setPort(r.port) : undefined}
        empty="No open ports listed."
        columns={[
          { key: 'port', label: 'Port', render: (r) => <b className="text-violet-200">{r.port}{r.transport ? <span className="font-normal text-slate-400">/{r.transport}</span> : null}</b> },
          { key: 'service', label: 'Service' }, { key: 'product', label: 'Product' },
          { key: 'title', label: 'Title / certificate', render: (r) => r.title || r.cert },
          { key: 'seen', label: 'Seen' },
        ]}
      />
      {open?.banner && (
        <div className="rounded-md border border-slate-800 bg-slate-950">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-0.5">
            <span className={HEAD}>Banner · port {open.port}</span>
            <CopyButton text={open.banner} />
          </div>
          <pre data-testid="banner" className="max-h-40 overflow-auto whitespace-pre-wrap break-all p-2 text-xs text-slate-100">{open.banner}</pre>
        </div>
      )}
    </div>
  );
}

const VERDICT_TONE = { malicious: 'rose', suspicious: 'amber', 'no detection': 'emerald', unknown: 'violet' };

export function ScanDetail({ scan, detail, sample }) {
  const links = urlscanLinks(scan.id);
  const d = detail?.data;
  return (
    <div data-testid="scan-detail" className="rounded-md border border-violet-500/40 bg-slate-950 p-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={HEAD}>Scan</span>
        <span className="min-w-0 break-all text-slate-100">{scan.url}</span>
        {d && <Chip accent={VERDICT_TONE[d.verdict]}>{d.verdict}{d.score !== null ? ` · score ${d.score}` : ''}</Chip>}
      </div>
      {!sample && links.report && (
        <div className="mt-1 flex flex-wrap gap-4 text-xs">
          <a href={links.report} target="_blank" rel="noopener noreferrer" className={LINK}><ExternalLink className="h-3 w-3" /> full report</a>
          <a href={links.screenshot} target="_blank" rel="noopener noreferrer" className={LINK}><Camera className="h-3 w-3" /> screenshot</a>
        </div>
      )}
      {sample && <p className="mt-1 text-xs text-slate-400">Report and screenshot links appear on real scans.</p>}
      {detail?.status === 'busy' && <p className="mt-1 text-xs text-amber-300">Fetching the scan result…</p>}
      {detail?.status === 'error' && <p role="alert" className="mt-1 text-xs text-rose-300">{detail.error}</p>}
      {d && (
        <div className="mt-2">
          <Facts items={[
            ['Categories', d.categories.join(', ')], ['Brands', d.brands.join(', ')], ['Requests', d.requests],
            ['Contacted domains', d.domains.slice(0, 40).join(', ')], ['Contacted IPs', d.ips.slice(0, 40).join(', ')],
          ]} />
        </div>
      )}
    </div>
  );
}

export function UrlscanView({ result, details, selected, onOpen, query, onQuery, onSearch, busy, sample }) {
  const scans = result?.data?.scans || [];
  const scan = scans.find((s) => s.id === selected);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSearch()} aria-label="urlscan query" placeholder='domain:example.com or page.url:"login"' className={`${FIELD} flex-1 basis-48`} />
        <ToolbarButton icon={Search} label="Search" onClick={onSearch} disabled={busy || sample || !query.trim()} title={sample ? 'Clear the example to search' : 'Search past scans'} />
      </div>
      {result?.status !== 'ok' ? <SourceNotice result={result} label="urlscan.io" /> : (
        <>
          <p className="text-xs text-slate-300">{result.data.total} scan(s), showing {scans.length}. Select a row for its verdict.</p>
          {scan && <ScanDetail scan={scan} detail={details[scan.id]} sample={sample} />}
          <DataTable
            dense rowKey="id" rows={scans} selectedKey={selected} onRowClick={onOpen}
            columns={[
              { key: 'time', label: 'Date', render: (r) => <span className="whitespace-nowrap">{r.time}</span> },
              { key: 'url', label: 'Page', render: (r) => <span className="break-all">{r.url}<span className="block text-slate-400">{r.title}</span></span> },
              { key: 'status', label: 'HTTP' }, { key: 'ip', label: 'IP' }, { key: 'server', label: 'Server' },
              { key: 'verdict', label: 'Verdict', render: (r) => {
                const v = details[r.id]?.data?.verdict;
                return v ? <Chip accent={VERDICT_TONE[v]}>{v}</Chip> : <span className="inline-flex items-center gap-1 text-slate-400"><ShieldQuestion className="h-3 w-3" /> open</span>;
              } },
            ]}
          />
        </>
      )}
    </div>
  );
}

export function HackerTargetView({ result, endpoint, onEndpoint, onRun, busy, sample, target }) {
  const d = result?.data;
  const touches = HT_ENDPOINTS.find((e) => e.id === endpoint)?.touches;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <select value={endpoint} onChange={(e) => onEndpoint(e.target.value)} aria-label="HackerTarget lookup" className={FIELD}>
          <option value="auto">Auto (AS lookup for IPs, DNS for names)</option>
          {HT_ENDPOINTS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        <ToolbarButton icon={Search} label="Run" onClick={onRun} disabled={busy || sample || !target} title={sample ? 'Clear the example to run' : target ? 'Run this lookup for the query bar target' : 'Type a target in the query bar first'} />
      </div>
      {touches && <p className="text-xs text-amber-300">HackerTarget fetches the target itself for this lookup. Use it only on hosts you are allowed to assess.</p>}
      {result?.status !== 'ok' ? <SourceNotice result={result} label="HackerTarget" /> : (
        <DataTable
          dense rowKey={(r, i) => i} rows={d.rows.map((cells) => ({ cells }))}
          columns={d.columns.map((label, i) => ({ key: String(i), label, render: (r) => <span className="break-all">{r.cells[i]}</span> }))}
        />
      )}
    </div>
  );
}

export function RawView({ source, result, details, onDownload }) {
  const raw = source === 'urlscan' && result?.raw && Object.values(details).some((d) => d?.raw)
    ? { search: result.raw, results: Object.fromEntries(Object.entries(details).filter(([, d]) => d?.raw).map(([id, d]) => [id, d.raw])) }
    : result?.raw;
  if (raw === undefined || raw === null) return <p className="py-6 text-center text-xs text-slate-300">No reply from this source to show.</p>;
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-1">
      <div className="flex gap-1.5">
        <CopyButton text={text} label="Copy raw" />
        <ToolbarButton icon={Download} label="Download raw" onClick={() => onDownload(`${source}-raw.${typeof raw === 'string' ? 'txt' : 'json'}`, text)} />
      </div>
      <pre data-testid="raw" className="min-h-0 overflow-auto whitespace-pre-wrap break-all rounded-md border border-slate-800 bg-slate-950 p-2 text-xs text-slate-100">{text}</pre>
    </div>
  );
}

export function EmptyKeysHint() {
  return (
    <p className="flex items-center gap-1.5 px-2 py-2 text-xs text-slate-400">
      <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Keys stay in this browser and go only to their own service (through the relay or your proxy).
    </p>
  );
}
