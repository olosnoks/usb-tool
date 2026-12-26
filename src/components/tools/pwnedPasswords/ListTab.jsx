import React, { useEffect, useRef, useState } from 'react';
import { Download, FileUp, ListChecks } from 'lucide-react';
import { DataTable, EmptyState, Readout, SplitPane, ToolbarButton } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import { proxiedFetch, describeNetworkError, getProxyUrl } from '../../../utils/netClient';
import { makeRangeFetcher, checkEntries, parsePasswordCsv, parseHashList, resultsToCsv, MAX_PASSWORD_ENTRIES } from '../../../utils/breachCheck';
import { STRENGTH_LABELS } from '../../../utils/pwnedStrength';
import { SAMPLE_CSV, sampleFetchRange } from '../../../data/samples/pwned-passwordsSample';
import { FIELD, SECRET_ATTRS, STRENGTH_TEXT, proxyHost } from './views';
import { LAMPS } from './CheckTab';

const SOURCES = [['list', 'Type or paste'], ['csv', 'Password manager CSV'], ['hash', 'Hashes']];
const FILTERS = [['all', 'All', () => true], ['bad', 'Exposed', (r) => r.count > 0], ['reused', 'Reused', (r) => r.reuse > 1], ['weak', 'Weak', (r) => r.strength !== null && r.strength < 2], ['error', 'Errors', (r) => r.count < 0]];

function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const readFileText = (file) => (typeof file.text === 'function' ? file.text() : new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  r.readAsText(file);
}));

/** Exposed first (most seen first), then errors, then the rest in their original order. */
const byRisk = (a, b) => (b.count > 0 ? b.count : b.count < 0 ? 0.5 : 0) - (a.count > 0 ? a.count : a.count < 0 ? 0.5 : 0) || a.index - b.index;

export default function ListTab({ onLogMessage, onStatus }) {
  const [source, setSource] = useState('list');
  const [mode, setMode] = useState('sha1');
  const [input, setInput] = useState('');
  const [trim, setTrim] = useState(false);
  const [csvInfo, setCsvInfo] = useState(null); // { format, count, skipped, name }
  const [run, setRun] = useState(null); // { results, stats, sent, source, sample }
  const [plain, setPlain] = useState([]); // typed-list mode only, for the show/hide toggle
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState(null);
  const [msg, setMsg] = useState('');
  const [shown, setShown] = useState({});
  const [filter, setFilter] = useState('all');
  const [sorted, setSorted] = useState(false);
  const csvEntries = useRef(null);
  const controller = useRef(null);

  const log = (m) => onLogMessage?.(m);
  useEffect(() => () => { controller.current?.abort(); csvEntries.current = null; }, []);

  const results = run?.results || [];
  const bad = results.filter((r) => r.count > 0).length;
  const failed = results.filter((r) => r.count < 0).length;
  const lamp = checking ? 'busy' : run?.sample ? 'sample' : !run ? 'idle' : bad ? 'severe' : failed || run.stats.stopped ? 'error' : 'clear';
  useEffect(() => { onStatus?.(LAMPS[lamp]); }, [lamp, onStatus]);

  const reset = () => { setRun(null); setPlain([]); setShown({}); setProgress(null); setMsg(''); setFilter('all'); };
  const changeSource = (s) => { if (checking) return; setSource(s); reset(); };

  const onCsvFile = async (e) => {
    const file = e.target.files?.[0];
    try { e.target.value = ''; } catch { /* ignore */ }
    if (!file) return;
    reset();
    const parsed = parsePasswordCsv(await readFileText(file));
    if (parsed.error) { csvEntries.current = null; setCsvInfo(null); setMsg(parsed.error); return; }
    csvEntries.current = parsed.entries;
    setCsvInfo({ format: parsed.format, count: parsed.entries.length, skipped: parsed.skipped, name: file.name });
    if (parsed.entries.length >= MAX_PASSWORD_ENTRIES) setMsg(`Only the first ${MAX_PASSWORD_ENTRIES} entries are loaded.`);
  };

  const start = async (entries, from, sample) => {
    const ac = new AbortController();
    controller.current = ac;
    setChecking(true);
    setProgress({ done: 0, total: entries.length, requests: 0 });
    try {
      const out = await checkEntries(entries, {
        mode: sample ? 'sha1' : mode,
        signal: ac.signal,
        fetchRange: sample ? sampleFetchRange : makeRangeFetcher(proxiedFetch),
        onProgress: ({ done, total, requests, row }) => {
          setProgress({ done, total, requests });
          // Entry number and outcome only: nothing taken from the password goes to the log.
          if (from === 'list' && !sample) log(`Entry ${row.index + 1}: ${row.error ? row.error : `${row.count} breach${row.count !== 1 ? 'es' : ''}`}`);
        },
      });
      const compromised = out.results.filter((r) => r.count > 0).length;
      setRun({
        results: out.results, sent: out.sent, source: from, sample,
        stats: {
          checked: out.results.length, total: entries.length, compromised, requests: out.requests,
          reused: out.results.filter((r) => r.reuse > 1).length, cancelled: out.cancelled, stopped: out.stopped,
        },
      });
      if (!sample) log(`Pwned Passwords (${mode.toUpperCase()}): ${out.results.length}/${entries.length} checked, ${compromised} compromised, ${out.requests} range request${out.requests === 1 ? '' : 's'}${out.cancelled ? ', cancelled' : ''}${out.stopped ? ', stopped after repeated failures' : ''}`);
    } catch (e) {
      setMsg(describeNetworkError(e));
    } finally {
      controller.current = null;
      setChecking(false);
      if (from === 'csv') { csvEntries.current = null; setCsvInfo(null); } // drop the plaintext once the run ends
    }
  };

  const check = () => {
    let entries = [];
    let note = '';
    reset();
    if (source === 'list') {
      const lines = input.split('\n').map((l) => l.replace(/\r$/, '')).map((l) => (trim ? l.trim() : l)).filter((l) => l.length > 0);
      entries = lines.slice(0, MAX_PASSWORD_ENTRIES).map((password) => ({ password }));
      if (lines.length > MAX_PASSWORD_ENTRIES) note = `Only the first ${MAX_PASSWORD_ENTRIES} lines are checked.`;
      setPlain(lines.slice(0, MAX_PASSWORD_ENTRIES));
    } else if (source === 'csv') {
      entries = csvEntries.current || [];
    } else {
      const { valid, invalid } = parseHashList(input, mode);
      entries = valid.map((hash) => ({ hash }));
      if (invalid.length) note = `Skipped ${invalid.length} line${invalid.length > 1 ? 's' : ''} that are not a ${mode === 'ntlm' ? '32' : '40'}-digit hex hash.`;
    }
    if (entries.length === 0) { setMsg(note || (source === 'csv' ? 'Import a CSV file first.' : 'Nothing to check.')); return; }
    setMsg(note);
    start(entries, source, false);
  };

  const loadExample = () => {
    reset();
    setInput(''); setSource('csv'); setCsvInfo(null); csvEntries.current = null;
    start(parsePasswordCsv(SAMPLE_CSV).entries, 'csv', true);
  };

  const showSite = run?.source === 'csv';
  const rows = results.filter(FILTERS.find((f) => f[0] === filter)[2]);
  if (sorted) rows.sort(byRisk);
  const columns = [
    { key: 'n', label: '#', align: 'right', width: 40, render: (r) => r.index + 1 },
    ...(showSite ? [
      { key: 'site', label: 'Site', render: (r) => <span className="break-all text-slate-100">{r.site || '-'}</span> },
      { key: 'username', label: 'Username', render: (r) => <span className="break-all">{r.username || '-'}</span> },
    ] : [{
      key: 'masked', label: run?.source === 'hash' ? 'Hash prefix' : 'Password',
      render: (r) => (
        <span className="break-all text-slate-100">
          {run?.source === 'list' && shown[r.index] ? plain[r.index] : r.masked}
          {run?.source === 'list' && (
            <button type="button" onClick={() => setShown((s) => ({ ...s, [r.index]: !s[r.index] }))} className="ml-2 text-xs font-bold text-rose-300 hover:text-rose-200">{shown[r.index] ? 'hide' : 'show'}</button>
          )}
        </span>
      ),
    }]),
    {
      key: 'count', label: 'Breach count',
      render: (r) => <span className={`font-bold ${r.count > 0 ? 'text-rose-300' : r.count === 0 ? 'text-emerald-300' : 'text-amber-300'}`}>{r.count < 0 ? `Error: ${r.error}` : r.count > 0 ? `${r.count.toLocaleString('en-US')} times` : 'Not found'}</span>,
    },
    { key: 'strength', label: 'Strength', render: (r) => (r.strength === null ? '-' : <span className={STRENGTH_TEXT[r.strength]}>{STRENGTH_LABELS[r.strength]}</span>) },
    { key: 'reuse', label: 'Reuse', render: (r) => (r.reuse > 1 ? <span className="font-bold text-amber-300">reused ×{r.reuse}</span> : '') },
    { key: 'prefix', label: 'Prefix', render: (r) => <span className="text-slate-300">{r.prefix}</span> },
  ];

  const seg = (on) => `rounded-md border px-2 py-1 font-bold ${on ? 'border-rose-500/60 bg-rose-500/15 text-rose-200' : 'border-slate-700 text-slate-300 hover:text-slate-50'}`;
  const proxy = getProxyUrl();

  const inputPane = (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap gap-1">
        {SOURCES.map(([id, label]) => (
          <button key={id} type="button" onClick={() => changeSource(id)} disabled={checking} aria-pressed={source === id} className={seg(source === id)}>{label}</button>
        ))}
      </div>
      {source === 'csv' ? (
        <div className="flex flex-col gap-2">
          <label className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-slate-600 px-3 py-5 text-center hover:border-rose-400`}>
            <FileUp className="h-6 w-6 text-rose-300" aria-hidden="true" />
            <span className="text-sm font-bold text-slate-100">Choose password export (.csv)</span>
            <span className="text-slate-300">Bitwarden, 1Password, Chrome or Firefox</span>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={onCsvFile} disabled={checking} data-testid="pw-csv-input" />
          </label>
          {csvInfo && <p className="font-bold text-emerald-300">{csvInfo.format} export &quot;{csvInfo.name}&quot;: {csvInfo.count} entries{csvInfo.skipped ? `, ${csvInfo.skipped} skipped (no password or not a login)` : ''}.</p>}
          <p className="text-slate-300">Read in this tab only. Passwords are hashed here, left out of the report, and dropped from memory when the run ends. Delete the export file afterwards.</p>
        </div>
      ) : (
        <textarea
          {...SECRET_ATTRS}
          rows={9}
          aria-label={source === 'hash' ? 'Hashes to check' : 'Passwords to check'}
          placeholder={source === 'hash' ? `One ${mode === 'ntlm' ? 'NTLM (32 hex)' : 'SHA-1 (40 hex)'} hash per line` : 'One password per line (your own)'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className={`${FIELD} w-full p-2 text-sm`}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-slate-300">Hash
          <select value={mode} onChange={(e) => { setMode(e.target.value); reset(); }} disabled={checking} aria-label="Hash type" className={`${FIELD} px-1.5 py-1`}>
            <option value="sha1">SHA-1 (standard)</option>
            <option value="ntlm">NTLM (HIBP NTLM range)</option>
          </select>
        </label>
        {source === 'list' && (
          <label className="flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} /> Trim whitespace</label>
        )}
      </div>
      {mode === 'ntlm' && <p className="text-slate-300">NTLM mode uses the same range API (?mode=ntlm). It only reports how often a hash appears in known breaches; it cannot recover a password.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={check} disabled={checking} className="h-9 rounded-md bg-rose-400 px-5 font-bold uppercase tracking-wider text-slate-950 hover:bg-rose-300 disabled:opacity-40">
          {checking ? 'Checking…' : source === 'hash' ? 'Check Hashes' : 'Check Passwords'}
        </button>
        {checking && <ToolbarButton label="Cancel" variant="danger" onClick={() => controller.current?.abort()} />}
        {!checking && <ToolbarButton label="Load example" onClick={loadExample} />}
        {!checking && (input || run) && <ToolbarButton label="Clear" onClick={() => { setInput(''); reset(); }} />}
      </div>
      {progress && checking && <p className="text-slate-200">{progress.done}/{progress.total} checked · {progress.requests} request{progress.requests === 1 ? '' : 's'}</p>}
      {msg && <p className="font-bold text-amber-300">{msg}</p>}
    </div>
  );

  const resultPane = !run ? (
    <EmptyState icon={ListChecks} title="No results yet" body="Audit your own passwords: paste a list, import your password manager's CSV export, or check hashes. Press Load example to see a report made from invented entries." />
  ) : (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {run.sample && <DemoBanner>Invented accounts and made-up range responses: nothing was sent anywhere.</DemoBanner>}
      <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
        <Readout size="sm" label="Checked" value={run.stats.checked} />
        <Readout size="sm" label="Exposed" value={run.stats.compromised} accent={run.stats.compromised ? 'rose' : 'emerald'} />
        <Readout size="sm" label="In reused groups" value={run.stats.reused} accent={run.stats.reused ? 'amber' : 'emerald'} />
        <Readout size="sm" label={run.sample ? 'Requests (sample)' : 'Range requests'} value={run.stats.requests} />
      </div>
      <p data-testid="pw-summary" className="text-slate-200">
        {run.stats.cancelled ? `Cancelled after ${run.stats.checked} of ${run.stats.total}. ` : ''}
        {run.stats.stopped ? `Stopped after repeated failures, ${run.stats.checked} of ${run.stats.total} done: ${run.stats.stopped} ` : ''}
        {run.stats.checked} checked, {run.stats.compromised} compromised{run.stats.reused ? `, ${run.stats.reused} in reused groups` : ''} · {run.stats.requests} range request{run.stats.requests === 1 ? '' : 's'}.
      </p>
      <p data-testid="pw-list-sent" className="max-h-12 overflow-auto break-all text-slate-300">
        {run.sample ? 'Sample, nothing sent. A real run would send' : `Sent to api.pwnedpasswords.com${proxy ? ` through ${proxyHost(proxy)}` : ''}, with Add-Padding,`} only {run.sent.length === 1 ? 'this prefix' : 'these prefixes'}: <span className="text-slate-100">{run.sent.join(' ') || 'none'}</span>
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {FILTERS.map(([id, label, test]) => (
          <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={seg(filter === id)}>{label} {results.filter(test).length}</button>
        ))}
        <label className="ml-2 flex items-center gap-1.5 text-slate-200"><input type="checkbox" checked={sorted} onChange={(e) => setSorted(e.target.checked)} /> Worst first</label>
        <span className="ml-auto">
          <ToolbarButton icon={Download} label="Export report (CSV)" onClick={() => downloadText(`pwned-passwords-${run.sample ? 'SAMPLE-' : ''}report.csv`, resultsToCsv(results))} />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-slate-800">
        <DataTable columns={columns} rows={rows} rowKey="index" empty="No rows match this filter." />
      </div>
    </div>
  );

  return <SplitPane initial={0.3} min={240} left={inputPane} right={resultPane} />;
}
