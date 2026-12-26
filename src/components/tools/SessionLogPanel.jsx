import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollText, Download, Copy, Trash2, FolderOpen, FlaskConical, ListTree, FileText, Pin, PinOff, X, ArrowDownUp,
} from 'lucide-react';
import {
  useSessionEntries, record, clearLog, confirmAction, parseJsonLog, describeEnvironment, deviceLabel, redact,
  redactEntries, annotate, getSessionNote, setSessionNote, storageProblem, LEVELS,
} from '../../utils/sessionLog';
import {
  normalizeEntries, summarize, devicesSeen, filterEntries, buildReport, entryLine, clock, formatDuration,
  REPORT_SECTIONS, REPORT_FORMATS,
} from '../../utils/sessionReport';
import { SAMPLE_ENTRIES, SAMPLE_TITLE, SAMPLE_SESSION_NOTE, SAMPLE_ENVIRONMENT } from '../../data/samples/sessionLogSample';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, DataTable, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';

const LEVEL = {
  info: { text: 'text-slate-200', badge: 'border-slate-600 bg-slate-800 text-slate-200' },
  ok: { text: 'text-emerald-200', badge: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300' },
  warn: { text: 'text-amber-200', badge: 'border-amber-500/50 bg-amber-500/10 text-amber-300' },
  error: { text: 'text-rose-200', badge: 'border-rose-500/60 bg-rose-500/20 text-rose-300' },
  action: { text: 'text-violet-200', badge: 'border-violet-500/50 bg-violet-500/10 text-violet-300' },
  device: { text: 'text-sky-200', badge: 'border-sky-500/50 bg-sky-500/10 text-sky-300' },
};
const FIELD = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none disabled:opacity-50';
const KEY = 'rounded-md border border-slate-700 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40';
const HEAD = 'flex items-center justify-between gap-2 border-y border-slate-800 bg-slate-900/80 px-2 py-1 text-xs font-bold uppercase tracking-wider text-slate-200';

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Badge = ({ level }) => (
  <span className={`inline-block rounded border px-1 text-[11px] font-bold uppercase ${LEVEL[level].badge}`}>{level}</span>
);

function Stat({ label, value, tone = 'text-slate-50' }) {
  return (
    <div className="flex min-w-0 flex-col border-l-2 border-indigo-500/40 pl-2 @lg:flex-row @lg:items-baseline @lg:gap-2">
      <div className="text-xs uppercase tracking-wide text-slate-300">{label}</div>
      <div className={`font-display text-xl font-bold leading-tight tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

export default function SessionLogPanel({ initialSample = false, initialTab = 'timeline' }) {
  const live = useSessionEntries();
  const [sample, setSample] = useState(() => (initialSample ? { entries: SAMPLE_ENTRIES, note: SAMPLE_SESSION_NOTE } : null));
  const [imported, setImported] = useState(null); // { name, entries, note, liveSeq }
  const [tab, setTab] = useState(initialTab);
  const [tool, setTool] = useState('');
  const [levels, setLevels] = useState(() => new Set(LEVELS));
  const [query, setQuery] = useState('');
  const [minutes, setMinutes] = useState(0);
  const [range, setRange] = useState({ from: null, to: null });
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [newestFirst, setNewestFirst] = useState(false);
  const [selected, setSelected] = useState(null);
  const [line, setLine] = useState('');
  const [liveNote, setLiveNote] = useState(getSessionNote);
  const [title, setTitle] = useState('');
  const [sections, setSections] = useState(() => REPORT_SECTIONS.map((s) => s.id));
  const [format, setFormat] = useState('md');
  const [scopeAll, setScopeAll] = useState(false);
  const [unmasked, setUnmasked] = useState(false); // off by default: screen and exports are masked
  const [network, setNetwork] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const fileRef = useRef(null);
  const listRef = useRef(null);

  const mode = sample ? 'sample' : imported ? 'file' : 'live';
  const source = sample ? sample.entries : imported ? imported.entries : live;
  const note = sample ? sample.note : imported ? imported.note : liveNote;
  const redactOptions = unmasked ? false : { network };
  // What is on screen: masked unless the user asks otherwise, so search cannot probe hidden text either.
  const visible = useMemo(() => (unmasked ? source : redactEntries(source, { network })), [source, unmasked, network]);
  const summary = useMemo(() => summarize(visible), [visible]);
  const devices = useMemo(() => devicesSeen(visible), [visible]);
  const filtered = useMemo(
    () => filterEntries(visible, { tool, levels, query, lastMinutes: minutes, ...range, pinnedOnly }),
    [visible, tool, levels, query, minutes, range, pinnedOnly],
  );
  const rows = useMemo(() => (newestFirst ? [...filtered].reverse() : filtered), [filtered, newestFirst]);
  const entry = visible.find((e) => e.seq === selected) || null;
  const rawEntry = source.find((e) => e.seq === selected) || null;
  const isFiltered = filtered.length !== source.length;
  const newLive = imported ? live.filter((e) => e.seq > imported.liveSeq).length : 0;

  const environment = useMemo(() => describeEnvironment(), []);
  const reportTitle = title || (sample ? SAMPLE_TITLE : "Skon's USB Tool session");
  const shownSeqs = new Set(filtered.map((e) => e.seq));
  const reportEntries = scopeAll ? source : source.filter((e) => shownSeqs.has(e.seq));
  const report = () => buildReport(reportEntries, {
    format, title: reportTitle, sections, sessionNote: note,
    environment: sample ? SAMPLE_ENVIRONMENT : environment, redact: redactOptions,
  });

  // Follow the newest entry while the list is scrolled to the bottom.
  useEffect(() => {
    const el = listRef.current?.firstElementChild;
    if (el && !newestFirst && mode === 'live' && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  }, [rows.length, newestFirst, mode]);

  const resetView = () => {
    setTool(''); setLevels(new Set(LEVELS)); setQuery(''); setMinutes(0);
    setRange({ from: null, to: null }); setPinnedOnly(false); setSelected(null); setProblem(''); setNotice('');
  };
  const loadExample = () => { resetView(); setImported(null); setTitle(''); setSample({ entries: SAMPLE_ENTRIES, note: SAMPLE_SESSION_NOTE }); };
  const backToLive = () => { resetView(); setSample(null); setImported(null); setTitle(''); };

  const onOpen = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const entries = normalizeEntries(parseJsonLog(text));
      const meta = JSON.parse(text);
      resetView();
      setSample(null);
      setTitle(typeof meta.title === 'string' ? meta.title : '');
      setImported({
        name: file.name, entries, note: typeof meta.sessionNote === 'string' ? meta.sessionNote : '',
        liveSeq: live.length ? live[live.length - 1].seq : 0,
      });
    } catch (err) {
      setProblem(`${file.name}: ${err.message}`);
    }
  };

  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      setProblem('');
      setNotice(`Copied ${what}.`);
    } catch (err) {
      setProblem(`Copy failed: ${err.message}`);
    }
  };

  const mark = (seq, patch) => {
    if (mode === 'live') annotate(seq, patch);
    else if (mode === 'sample') setSample((s) => ({ ...s, entries: s.entries.map((e) => (e.seq === seq ? { ...e, ...patch } : e)) }));
  };
  const writeNote = (text) => {
    if (mode === 'sample') setSample((s) => ({ ...s, note: text }));
    else if (mode === 'live') { setLiveNote(text); setSessionNote(text); }
  };
  const addLine = () => {
    if (mode !== 'live' || !line.trim()) return;
    record('Note', 'info', line);
    setLine('');
  };
  const clear = () => {
    if (!confirmAction('Clear the session log and its notes? Export it first if you need it.', 'Session Log')) return;
    clearLog();
    setSessionNote('');
    setLiveNote('');
    setSelected(null);
  };
  const toggleLevel = (lv) => setLevels((prev) => {
    const next = new Set(prev);
    if (next.has(lv)) next.delete(lv); else next.add(lv);
    return next;
  });

  const save = () => download(`session-${stamp()}.${REPORT_FORMATS[format].ext}`, report(), REPORT_FORMATS[format].type);
  const empty = source.length === 0;
  const status = mode === 'sample' ? { state: 'idle', label: 'SAMPLE' }
    : mode === 'file' ? { state: 'idle', label: 'Read-only file' }
      : storageProblem() ? { state: 'error', label: 'Not saved' }
        : empty ? { state: 'idle', label: 'Log empty' } : { state: 'ready', label: 'Recording' };

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={ListTree} label="Timeline" active={tab === 'timeline'} onClick={() => setTab('timeline')} />
      <ToolbarButton icon={FileText} label="Report" active={tab === 'report'} onClick={() => setTab('report')} />
      <ToolbarSeparator />
      {mode === 'live'
        ? <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
        : <ToolbarButton icon={X} label={mode === 'sample' ? 'Exit example' : 'Back to this session'} onClick={backToLive} />}
      <ToolbarButton icon={FolderOpen} label="Open JSON log" onClick={() => fileRef.current?.click()} />
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Open JSON log file" onChange={onOpen} />
      <ToolbarButton
        icon={Trash2} label="Clear log" onClick={clear} disabled={mode !== 'live' || !live.length}
        title={mode !== 'live' ? 'Your own log is not on screen' : live.length ? 'Empty the log' : 'The log is already empty'}
      />
    </Toolbar>
  );

  const primary = empty ? null : tab === 'timeline'
    ? <ToolbarButton variant="primary" icon={FileText} label="Build report" onClick={() => setTab('report')} />
    : <ToolbarButton variant="primary" icon={Download} label={`Download .${REPORT_FORMATS[format].ext}`} onClick={save} />;

  const footer = (
    <>
      <span>{mode === 'sample' ? 'Made-up example' : mode === 'file' ? `Viewing ${imported.name}` : 'This browser tab'}</span>
      <span className="tabular-nums">{filtered.length} of {source.length} entries shown</span>
      <span className={unmasked ? 'font-bold text-rose-300' : ''}>{unmasked ? 'Secrets UNMASKED on screen and in exports' : 'Secret-shaped text masked'}</span>
      {newLive > 0 && <span className="font-bold text-amber-300">{newLive} new in your live log</span>}
      {notice && <span className="text-emerald-300">{notice}</span>}
    </>
  );

  const timeline = (
    <div className="flex min-w-0 flex-col gap-2 @md:min-h-0 @md:flex-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <input aria-label="Search entries" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search text, notes, tool" className={`${FIELD} flex-1 basis-40`} />
        <select aria-label="Filter by tool" value={tool} onChange={(e) => setTool(e.target.value)} className={FIELD}>
          <option value="">All tools</option>
          {summary.tools.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
        <select aria-label="Time range" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={FIELD}>
          <option value={0}>All time</option>
          <option value={1}>Last 1 min of log</option>
          <option value={5}>Last 5 min of log</option>
          <option value={15}>Last 15 min of log</option>
          <option value={60}>Last 60 min of log</option>
        </select>
        <button type="button" className={KEY} onClick={() => setNewestFirst((v) => !v)}>
          <ArrowDownUp className="mr-1 inline h-3 w-3" />{newestFirst ? 'Newest first' : 'Oldest first'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {LEVELS.map((lv) => (
          <button
            key={lv} type="button" aria-pressed={levels.has(lv)} onClick={() => toggleLevel(lv)}
            className={`rounded-md border px-1.5 py-0.5 text-xs font-bold uppercase ${levels.has(lv) ? LEVEL[lv].badge : 'border-dashed border-slate-700 text-slate-400 line-through'}`}
          >
            {lv} <span className="tabular-nums">{summary.levels[lv]}</span>
          </button>
        ))}
        <button type="button" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly((v) => !v)} className={`${KEY} ${pinnedOnly ? 'border-indigo-400 bg-indigo-500/20' : ''}`}>
          <Pin className="mr-1 inline h-3 w-3" />Pinned / noted only
        </button>
        {(range.from !== null || range.to !== null) && (
          <button type="button" className={`${KEY} border-indigo-400`} onClick={() => setRange({ from: null, to: null })}>
            {range.from !== null ? clock(range.from).slice(0, 8) : 'start'} to {range.to !== null ? clock(range.to).slice(0, 8) : 'end'} <X className="inline h-3 w-3" />
          </button>
        )}
      </div>

      <div ref={listRef} className="flex h-96 min-w-0 flex-col overflow-hidden border border-slate-800 bg-slate-950/80 @md:h-auto @md:min-h-[12rem] @md:flex-1">
        <DataTable
          dense
          rowKey="seq"
          rows={rows}
          selectedKey={selected}
          onRowClick={(row) => setSelected(row.seq)}
          empty="Nothing matches the filters."
          columns={[
            {
              key: 't', label: 'Time', width: '1%',
              render: (e) => (
                <span className="whitespace-nowrap tabular-nums">
                  {clock(e.t).slice(0, 8)}
                  <span className="hidden text-slate-400 @lg:block">+{formatDuration(e.t - summary.start)}</span>
                </span>
              ),
            },
            {
              key: 'source', label: 'Level / tool', width: '1%',
              render: (e) => <span className="block w-20 @lg:w-32"><Badge level={e.level} /><span className="block text-slate-300">{e.tool}</span></span>,
            },
            {
              key: 'text', label: 'Message',
              render: (e) => (
                <span className={`block break-words [overflow-wrap:anywhere] ${LEVEL[e.level].text}`}>
                  {e.pinned && <Pin aria-label="Pinned" className="mr-1 inline h-3 w-3 text-indigo-300" />}
                  {e.text}
                  {e.count > 1 && <span className="ml-1 rounded bg-slate-800 px-1 text-slate-200">x{e.count}</span>}
                  {e.note && <span className="mt-0.5 block border-l-2 border-indigo-400 pl-1.5 italic text-indigo-200">{e.note}</span>}
                </span>
              ),
            },
          ]}
        />
      </div>

      <div className="flex min-w-0 gap-1.5">
        <input
          aria-label="Note for the timeline" value={line} disabled={mode !== 'live'}
          onChange={(e) => setLine(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()}
          placeholder={mode === 'live' ? 'Add a timeline note, e.g. swapped to the 3.3 V supply' : 'Timeline notes go into your own log only'}
          className={`${FIELD} flex-1`}
        />
        <button type="button" className={KEY} disabled={mode !== 'live' || !line.trim()} onClick={addLine}>Add note</button>
      </div>
    </div>
  );

  const details = (
    <aside aria-label="Entry details" className="flex min-w-0 flex-col gap-2 @md:w-72 @md:shrink-0 @md:overflow-auto">
      <div className={HEAD}><span>Entry details</span>{entry && <button type="button" aria-label="Close details" onClick={() => setSelected(null)}><X className="h-3.5 w-3.5" /></button>}</div>
      {!entry && <p className="text-slate-300">Click an entry to read it in full, pin it or add a note.</p>}
      {entry && (
        <>
          <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-2 gap-y-1">
            <dt className="text-slate-300">Time</dt><dd className="text-slate-100">{new Date(entry.t).toLocaleDateString()} {clock(entry.t)}</dd>
            <dt className="text-slate-300">Tool</dt><dd className="text-slate-100">{entry.tool}</dd>
            <dt className="text-slate-300">Level</dt><dd><Badge level={entry.level} /></dd>
            {entry.count > 1 && <><dt className="text-slate-300">Repeats</dt><dd className="text-slate-100">{entry.count}</dd></>}
            {entry.data && typeof entry.data === 'object' && Object.entries(entry.data).filter(([, v]) => v !== undefined).map(([k, v]) => (
              <React.Fragment key={k}><dt className="text-slate-300">{k}</dt><dd className="break-all text-slate-100">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></React.Fragment>
            ))}
          </dl>
          <pre className="max-h-40 shrink-0 overflow-auto whitespace-pre-wrap break-words border border-slate-800 bg-slate-950 p-2 text-slate-100">{entry.text}</pre>
          <label className="flex flex-col gap-1 text-slate-300">
            Note on this entry
            <textarea
              rows={3} disabled={mode === 'file'} className={`${FIELD} resize-y`}
              value={(mode === 'file' ? entry.note : rawEntry?.note) || ''}
              onChange={(e) => mark(entry.seq, { note: e.target.value })}
              placeholder="What happened here?"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={KEY} disabled={mode === 'file'} onClick={() => mark(entry.seq, { pinned: !entry.pinned })}>
              {entry.pinned ? <><PinOff className="mr-1 inline h-3 w-3" />Unpin</> : <><Pin className="mr-1 inline h-3 w-3" />Pin</>}
            </button>
            <button type="button" className={KEY} onClick={() => copy(entryLine(entry), 'the line')}><Copy className="mr-1 inline h-3 w-3" />Copy line</button>
            <button type="button" className={KEY} onClick={() => setRange((r) => ({ from: entry.t, to: r.to !== null && r.to < entry.t ? null : r.to }))}>From here</button>
            <button type="button" className={KEY} onClick={() => setRange((r) => ({ to: entry.t, from: r.from !== null && r.from > entry.t ? null : r.from }))}>Up to here</button>
          </div>
        </>
      )}
      <label className="flex flex-col gap-1">
        <span className={HEAD}>Session notes</span>
        <textarea
          aria-label="Session notes" rows={4} disabled={mode === 'file'} className={`${FIELD} resize-y`}
          value={mode === 'file' && !unmasked ? redact(note, { network }) : note}
          onChange={(e) => writeNote(e.target.value)}
          placeholder="Ticket number, what you were doing, the outcome"
        />
      </label>
    </aside>
  );

  const rail = (
    <nav aria-label="Devices and tools" className="order-last flex min-w-0 flex-col gap-2 @md:order-first @md:w-56 @md:shrink-0 @md:overflow-auto">
      <div className={HEAD}><span>Devices seen</span><span className="tabular-nums">{devices.length}</span></div>
      {!devices.length && <p className="text-slate-300">None yet. A device appears when you pick it in a browser chooser.</p>}
      <ul className="flex flex-col">
        {devices.map((d) => (
          <li key={d.key} className="border-b border-slate-800 py-1.5">
            <div className="font-bold text-slate-100">{d.info.name || `${String(d.info.kind).toUpperCase()} device`}</div>
            <div className="text-sky-300">{deviceLabel({ kind: String(d.info.kind), vid: d.info.vid, pid: d.info.pid, id: d.info.id })}</div>
            <div className="text-slate-300">
              {clock(d.first).slice(0, 8)} to {clock(d.last).slice(0, 8)}
              {d.unplugged && <span className="ml-1 font-bold text-amber-300">unplugged</span>}
            </div>
          </li>
        ))}
      </ul>
      <div className={HEAD}><span>Tools used</span><span className="tabular-nums">{summary.tools.length}</span></div>
      <ul className="flex flex-col">
        {summary.tools.map((t) => (
          <li key={t.name}>
            <button
              type="button" aria-pressed={tool === t.name} onClick={() => setTool(tool === t.name ? '' : t.name)}
              className={`flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left ${tool === t.name ? 'bg-indigo-500/20 text-slate-50' : 'text-slate-200 hover:bg-slate-800'}`}
            >
              <span className="min-w-0 truncate">{t.name}</span><span className="tabular-nums text-slate-300">{t.entries}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );

  const builder = (
    <div className="flex min-w-0 flex-col gap-3 @md:min-h-0 @md:flex-1 @md:flex-row">
      <div className="flex min-w-0 flex-col gap-2 @md:w-72 @md:shrink-0 @md:overflow-auto">
        <label className="flex flex-col gap-1 text-slate-300">
          Report title
          <input aria-label="Report title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={reportTitle} className={FIELD} />
        </label>
        <div className={HEAD}>Format</div>
        <div className="flex gap-1">
          {Object.entries(REPORT_FORMATS).map(([id, f]) => (
            <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)} className={`${KEY} flex-1 ${format === id ? 'border-indigo-400 bg-indigo-500/20' : ''}`}>{f.label}</button>
          ))}
        </div>
        <div className={HEAD}>Sections</div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
          {REPORT_SECTIONS.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-2 text-slate-100">
              <input type="checkbox" checked={sections.includes(s.id)} onChange={(e) => setSections((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))} />
              {s.label}
            </label>
          ))}
        </div>
        <div className={HEAD}>Entries and privacy</div>
        <label className="flex items-center gap-2 text-slate-100">
          <input type="checkbox" checked={scopeAll} onChange={(e) => setScopeAll(e.target.checked)} />
          Include entries hidden by filters
        </label>
        <label className="flex items-center gap-2 text-slate-100">
          <input type="checkbox" checked={network} disabled={unmasked} onChange={(e) => setNetwork(e.target.checked)} />
          Also mask MAC addresses and SSIDs
        </label>
        <label className="flex items-center gap-2 text-slate-100">
          <input type="checkbox" checked={unmasked} onChange={(e) => setUnmasked(e.target.checked)} />
          Include unredacted text
        </label>
        <p className="text-slate-300">
          {unmasked ? 'Tokens, keys and passwords are shown and exported as logged.' : 'Passwords, tokens, API keys, Wi-Fi keys, JWTs, private keys and long hex or base64 strings are masked. Matching is by pattern: read the preview before you send it.'}
        </p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 @md:min-h-0">
        <div className={HEAD}>
          <span>Preview: {reportEntries.length} entries{!scopeAll && isFiltered ? ' (filtered)' : ''}</span>
          <button type="button" className={KEY} onClick={() => copy(report(), 'the report')}><Copy className="mr-1 inline h-3 w-3" />Copy report</button>
        </div>
        {format === 'html'
          ? <iframe data-testid="export-preview" title="Report preview" sandbox="" srcDoc={report()} className="h-96 w-full border border-slate-700 bg-white @md:h-auto @md:flex-1" />
          : <pre data-testid="export-preview" className="h-96 overflow-auto whitespace-pre-wrap break-words border border-slate-800 bg-slate-950 p-3 text-slate-100 @md:h-auto @md:min-h-0 @md:flex-1">{report()}</pre>}
      </div>
    </div>
  );

  return (
    <ProductShell
      title="Session Log"
      subtitle="Bench activity journal and engagement report"
      icon={ScrollText}
      accent="indigo"
      surface="paper"
      brand="LOGBOOK"
      status={status}
      actions={primary}
      toolbar={toolbar}
      footer={footer}
    >
      {sample && <DemoBanner className="shrink-0">A made-up session so you can explore the tool. It is kept apart from your own log and nothing here happened.</DemoBanner>}
      {imported && <div className="shrink-0 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-1.5 text-indigo-200">Viewing an exported log ({imported.name}), read-only.</div>}
      {problem && <div role="alert" className="shrink-0 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 font-bold text-rose-300">{problem}</div>}
      {mode === 'live' && storageProblem() && <div role="alert" className="shrink-0 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-rose-300">Browser storage refused the log. It is held in memory only and a reload will lose it: download it now.</div>}

      {empty ? (
        <EmptyState
          icon={ScrollText}
          title={mode === 'file' ? 'This file has no entries' : 'Nothing logged yet'}
          body="Open a hardware tool and connect a device: picked devices, confirmations, errors and tool messages appear here as they happen. You can also open a JSON log, or load a made-up session to look around."
          action={mode === 'live' ? (
            <>
              <ToolbarButton variant="primary" icon={FlaskConical} label="Load example" onClick={loadExample} />
              <input aria-label="Note for the timeline" value={line} onChange={(e) => setLine(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()} placeholder="Or type a first note and press Enter" className={`${FIELD} w-80 max-w-full`} />
            </>
          ) : null}
        />
      ) : (
        <>
          <div className="grid shrink-0 grid-cols-3 gap-2 @md:grid-cols-6">
            <Stat label="Duration" value={formatDuration(summary.duration)} />
            <Stat label="Entries" value={summary.entries} />
            <Stat label="Tools" value={summary.tools.length} />
            <Stat label="Devices" value={summary.devices} tone="text-sky-300" />
            <Stat label="Errors" value={summary.errors} tone={summary.errors ? 'text-rose-300' : 'text-slate-50'} />
            <Stat label="Warnings" value={summary.warnings} tone={summary.warnings ? 'text-amber-300' : 'text-slate-50'} />
          </div>
          {tab === 'timeline'
            ? <div className="flex min-w-0 flex-col gap-3 @md:min-h-0 @md:flex-1 @md:flex-row">{rail}{timeline}{details}</div>
            : builder}
        </>
      )}
    </ProductShell>
  );
}
