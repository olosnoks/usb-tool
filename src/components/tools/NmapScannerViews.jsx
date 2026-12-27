// Port Scanner panes: host and saved-scan lists, ports table, report, compare.
import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Download, Server, Trash2 } from 'lucide-react';
import { DataTable, ToolbarButton } from '../common/product';
import {
  METHODS, STATE_INFO, compareRuns, countStates, stateLabel, toCsv, toJson, toMarkdown, toTextReport
} from '../../utils/nmapScannerRuns';

export const FIELD = 'min-h-[28px] min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none disabled:opacity-50';
const HEAD = 'flex items-center gap-2 border-b border-slate-700 pb-1 text-xs font-bold uppercase tracking-wider text-slate-200';
export const MAX_ROWS = 2000;

const STATE_STYLE = {
  open: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
  closed: 'border-slate-600 bg-slate-900 text-slate-300',
  filtered: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  'open|filtered': 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  blocked: 'border-dashed border-slate-600 text-slate-400',
};

export function StatePill({ state, method }) {
  return (
    <span data-state={state} className={`inline-block whitespace-nowrap rounded border px-1.5 text-xs font-bold ${STATE_STYLE[state] || STATE_STYLE.closed}`}>
      {stateLabel(state, method)}
    </span>
  );
}

const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso || 'time unknown' : `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

const interesting = (run) => run.results.filter((r) => r.state === 'open').length;
const answeredWord = (run) => (run.method === 'browser' ? 'responded' : 'open');

export function HostsPane({ runs, current, compareId, onSelect, onCompare, onDelete, onClear }) {
  const hosts = [...new Set(runs.map((r) => r.host))];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <section aria-label="Hosts">
        <h3 className={HEAD}><Server className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />Hosts</h3>
        <ul>
          {hosts.map((h) => {
            const latest = runs.find((r) => r.host === h);
            const on = current?.host === h;
            return (
              <li key={h}>
                <button type="button" onClick={() => onSelect(latest.id)} aria-pressed={on}
                  className={`flex w-full items-center justify-between gap-2 border-b border-slate-800 px-2 py-1 text-left ${on ? 'bg-rose-500/10 text-slate-50' : 'text-slate-200 hover:bg-slate-800/60'}`}>
                  <span className="break-all font-bold">{h}</span>
                  <span className="shrink-0 text-slate-300">{interesting(latest)} {answeredWord(latest)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="Saved scans">
        <h3 className={HEAD}>
          <span className="flex-1">Saved scans ({runs.length})</span>
          {runs.some((r) => !r.sample) && <ToolbarButton icon={Trash2} title="Delete all saved scans" onClick={onClear} />}
        </h3>
        <ul>
          {runs.map((r) => {
            const on = current?.id === r.id;
            return (
              <li key={r.id} className={`flex items-stretch gap-1 border-b border-slate-800 ${on ? 'bg-rose-500/10' : ''}`}>
                <button type="button" onClick={() => onSelect(r.id)} aria-pressed={on} className="min-w-0 flex-1 px-2 py-1 text-left hover:bg-slate-800/60">
                  <span className="block break-all font-bold text-slate-100">{r.host}</span>
                  <span className="block text-slate-300">{when(r.startedAt)}</span>
                  <span className="block text-slate-300">{r.sample ? 'Example · ' : ''}{METHODS[r.method].short} · {r.results.length}/{r.total}{r.status !== 'done' ? ` · ${r.status}` : ''}</span>
                </button>
                <span className="flex flex-col justify-center gap-0.5 py-1 pr-1">
                  <ToolbarButton icon={ArrowLeftRight} title={`Compare with this scan of ${r.host} (${when(r.startedAt)})`} active={compareId === r.id} disabled={on} onClick={() => onCompare(r.id)} />
                  {!r.sample && r.status !== 'running' && <ToolbarButton icon={Trash2} title={`Delete the scan of ${r.host}`} onClick={() => onDelete(r.id)} />}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

const FILTERS = [['all', 'All'], ['open', null], ['open|filtered', null], ['closed', null], ['filtered', null], ['blocked', null]];

export function PortsView({ run }) {
  const [filter, setFilter] = useState('all');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState(null);
  const counts = useMemo(() => countStates(run.results), [run.results]);
  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return run.results
      .filter((r) => filter === 'all' || r.state === filter)
      .filter((r) => !q || `${r.port} ${r.service} ${r.version || ''}`.toLowerCase().includes(q))
      .sort((a, b) => a.port - b.port);
  }, [run.results, filter, text]);
  const versions = run.method !== 'browser';
  const picked = run.results.find((r) => r.port === selected);
  const columns = [
    { key: 'port', label: 'Port', width: '5.5rem', render: (r) => <span className="font-bold tabular-nums text-slate-50">{r.port}<span className="text-slate-400">/tcp</span></span> },
    { key: 'state', label: 'State', width: '7.5rem', render: (r) => <StatePill state={r.state} method={run.method} /> },
    { key: 'service', label: versions ? 'Service' : 'Usual service', render: (r) => r.service || <span className="text-slate-400">unnamed</span> },
    versions && { key: 'version', label: 'Version', render: (r) => <span className="break-all">{r.version || ''}</span> },
    !versions && { key: 'ms', label: 'Time', align: 'right', width: '5rem', render: (r) => (r.ms != null ? `${r.ms} ms` : '') },
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {FILTERS.filter(([k]) => k === 'all' || counts[k]).map(([k, label]) => (
          <ToolbarButton key={k} active={filter === k} onClick={() => setFilter(k)}
            label={`${label || stateLabel(k, run.method)} ${k === 'all' ? run.results.length : counts[k]}`} />
        ))}
        <input aria-label="Filter ports" placeholder="filter port or service" value={text} onChange={(e) => setText(e.target.value)} className={`${FIELD} ml-auto w-44`} />
      </div>
      {picked && (
        <p data-testid="port-meaning" className="border-l-2 border-rose-400 bg-slate-950 px-2 py-1 text-slate-200">
          <b className="text-slate-50">Port {picked.port}: {stateLabel(picked.state, run.method)}.</b>{' '}
          {run.method === 'browser' ? STATE_INFO[picked.state]?.meaning : METHODS[run.method].note}
          {picked.scheme ? ` Probed with ${picked.scheme}://.` : ''}
        </p>
      )}
      <DataTable dense columns={columns} rows={rows.slice(0, MAX_ROWS)} rowKey="port" selectedKey={selected}
        onRowClick={(r) => setSelected(r.port)}
        empty={run.results.length ? 'No ports match this filter.' : run.status === 'running' ? 'Waiting for the first result.' : 'No ports were reported for this scan.'} />
      {rows.length > MAX_ROWS && <p className="text-amber-300">Showing the first {MAX_ROWS} of {rows.length} rows. Filter to narrow; exports contain every row.</p>}
      {run.method === 'nmap' && run.status === 'done' && run.results.length < run.total && (
        <p className="text-slate-300">nmap listed {run.results.length} of {run.total} requested ports; it groups the rest (usually closed or filtered) instead of listing them.</p>
      )}
    </div>
  );
}

const FORMATS = [['csv', 'CSV', toCsv, 'text/csv'], ['json', 'JSON', toJson, 'application/json'], ['md', 'Markdown', toMarkdown, 'text/markdown'], ['txt', 'Text', toTextReport, 'text/plain']];

export function ExportButtons({ run, onExport }) {
  return (
    <div className="flex flex-wrap items-center gap-1" aria-label="Export">
      <span className="flex items-center gap-1 font-bold uppercase text-slate-300"><Download className="h-3.5 w-3.5" aria-hidden="true" />Export</span>
      {FORMATS.map(([ext, label, make, type]) => (
        <ToolbarButton key={ext} label={label} disabled={run.status === 'running'} onClick={() => onExport(ext, make(run), type)} />
      ))}
    </div>
  );
}

export function ReportView({ run }) {
  return (
    <pre data-testid="scan-report" className="min-w-0 overflow-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100">
      {toTextReport(run)}
    </pre>
  );
}

const CHANGE_STYLE = { changed: 'text-amber-300', 'only in A': 'text-rose-300', 'only in B': 'text-emerald-300', same: 'text-slate-300' };

export function CompareView({ a, b }) {
  const [all, setAll] = useState(false);
  if (!a || !b) return <p className="py-6 text-center text-slate-300">Pick a second scan with the compare arrows in the Saved scans list.</p>;
  const rows = compareRuns(a, b);
  const diff = rows.filter((r) => r.change !== 'same');
  const cell = (run, r) => (r ? <StatePill state={r.state} method={run.method} /> : <span className="text-slate-400">not listed</span>);
  const columns = [
    { key: 'port', label: 'Port', width: '4.5rem' },
    { key: 'service', label: 'Service' },
    { key: 'before', label: 'A (older)', render: (r) => cell(a, r.before) },
    { key: 'after', label: 'B (newer)', render: (r) => cell(b, r.after) },
    { key: 'change', label: 'Change', render: (r) => <span className={`whitespace-nowrap font-bold ${CHANGE_STYLE[r.change]}`}>{r.change}</span> },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="scan-compare">
      <p className="text-slate-200">A: <b>{a.host}</b>, {when(a.startedAt)}. B: <b>{b.host}</b>, {when(b.startedAt)}.</p>
      {a.host !== b.host && <p className="text-amber-300">These scans are of different hosts.</p>}
      {a.method !== b.method && <p className="text-amber-300">The methods differ ({METHODS[a.method].short} and {METHODS[b.method].short}), so their state words are not directly comparable.</p>}
      {(a.method === 'browser' || b.method === 'browser') && <p className="text-slate-300">Timing results are noisy: rescan before treating one change as real.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <b className="text-slate-100">{diff.length} of {rows.length} ports differ</b>
        <label className="flex items-center gap-1 text-slate-200"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />show unchanged</label>
      </div>
      <DataTable dense columns={columns} rows={all ? rows : diff} rowKey="port" empty="No differences between these two scans." />
    </div>
  );
}
