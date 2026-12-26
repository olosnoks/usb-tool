import React, { useMemo, useRef, useState } from 'react';
import { Download, FolderOpen, Merge, Search, Trash2 } from 'lucide-react';
import { DataTable } from '../../common/product';
import { parseWigle } from '../../../utils/pigletToolkit';
import { rowsToWigleCsv } from '../../../utils/pigletGeo';
import { BANDS, bandOf, inBand, securityLabel, sessionStats, mergeSessions, fmtDuration, fmtDistance } from '../../../utils/pigletSessions';
import PigletGeoPanel from './PigletGeoPanel';

const ROWS_MAX = 2000;          // rows drawn at once; filter to narrow down
const FILE_MAX = 10 * 1024 * 1024;

function saveText(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const fmtStart = (ms) => (ms == null ? '--' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));

function Signal({ rssi }) {
  if (rssi == null) return '--';
  const lv = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -78 ? 2 : 1;
  return (
    <span className="whitespace-nowrap">
      <span className="inline-flex items-end gap-px h-2.5 mr-1.5 align-middle" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <i key={n} className={`w-0.5 ${n <= lv ? 'bg-emerald-400' : 'bg-slate-700'}`} style={{ height: (n * 25) + '%' }} />
        ))}
      </span>
      {rssi} dBm
    </span>
  );
}

const NETWORK_COLS = [
  ['ssid', 'SSID / name', (r) => (r.ssid
    ? <span className="block max-w-[16rem] truncate font-bold text-slate-100">{r.ssid}</span>
    : <i className="text-slate-400">{r.type === 'BLE' ? '(no name)' : '(hidden)'}</i>)],
  ['mac', 'MAC', (r) => <span className="whitespace-nowrap">{r.mac}</span>],
  ['band', 'Band', (r) => <span className={r.type === 'BLE' ? 'text-indigo-300' : 'text-sky-300'}>{bandOf(r)}</span>],
  ['ch', 'Ch', (r) => (r.type === 'BLE' ? '' : r.ch ?? '')],
  ['rssi', 'Signal', (r) => <Signal rssi={r.rssi} />],
  ['auth', 'Security', (r) => {
    const s = securityLabel(r);
    return <span className={`whitespace-nowrap ${s === 'OPEN' ? 'text-emerald-300' : /wep/i.test(s) ? 'text-rose-300' : 'text-slate-200'}`}>{s.replace(/-(CCMP|TKIP)/g, '')}</span>;
  }],
  ['seen', 'First seen', (r) => <span className="whitespace-nowrap">{r.seen || '--'}</span>],
  ['lat', 'Location', (r) => (r.lat && r.lon
    ? (
      <a className="whitespace-nowrap text-cyan-300 hover:underline" target="_blank" rel="noopener noreferrer"
        href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=18/${r.lat}/${r.lon}`}>
        {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
      </a>
    ) : <span className="text-slate-400">no fix</span>)]
];

function NetworkTable({ rows, title }) {
  const [q, setQ] = useState('');
  const [band, setBand] = useState('ALL');
  const [sort, setSort] = useState({ key: 'seen', dir: -1 });

  const shown = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const out = rows.filter((r) => inBand(r, band) &&
      (!ql || `${r.ssid} ${r.mac} ${r.auth} ${r.ch ?? ''} ${r.seen}`.toLowerCase().includes(ql)));
    out.sort((a, b) => {
      const x = sort.key === 'band' ? bandOf(a) : a[sort.key];
      const y = sort.key === 'band' ? bandOf(b) : b[sort.key];
      if (x == null || x === '') return 1;
      if (y == null || y === '') return -1;
      return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })) * sort.dir;
    });
    return out;
  }, [rows, q, band, sort]);

  const columns = NETWORK_COLS.map(([key, label, render]) => ({
    key,
    align: key === 'ch' || key === 'rssi' ? 'right' : 'left',
    render,
    label: (
      <button type="button" className="font-bold uppercase tracking-wider hover:text-slate-50"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : (key === 'rssi' || key === 'seen' ? -1 : 1) }))}>
        {label}{sort.key === key ? (sort.dir > 0 ? ' ▴' : ' ▾') : ''}
      </button>
    )
  }));

  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title} ({shown.length.toLocaleString()})</h3>
        <div className="flex items-center gap-1">
          {BANDS.map((b) => (
            <button key={b} type="button" aria-pressed={band === b} onClick={() => setBand(b)}
              className={`px-2 py-0.5 rounded border text-xs font-bold ${band === b ? 'border-orange-500/50 bg-orange-500/20 text-orange-200' : 'border-slate-800 text-slate-300 hover:text-slate-50'}`}>
              {b}
            </button>
          ))}
        </div>
        <label className="relative ml-auto flex-1 basis-48 max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1.5" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter SSID, MAC, security, channel" aria-label="Filter networks"
            className="w-full bg-slate-950 border border-slate-800 rounded pl-7 pr-2 py-1 text-xs text-slate-100 outline-none focus:border-orange-500/50" />
        </label>
      </div>
      <div className="border border-slate-800 rounded-lg bg-slate-950/70">
        <DataTable dense maxHeight="20rem" columns={columns} rows={shown.slice(0, ROWS_MAX)} rowKey={(r, i) => r.mac + i}
          empty={rows.length ? 'No network matches this filter.' : 'No networks yet. Open a .csv log from the SD card or from this computer.'} />
      </div>
      {shown.length > ROWS_MAX && <p className="text-xs text-slate-400">Showing the first {ROWS_MAX.toLocaleString()} rows. Use the filter to narrow it down.</p>}
    </div>
  );
}

/**
 * The log browser: a table of opened logs (sessions) and, for the selected one
 * or all of them merged, its figures, map, exports and networks.
 */
export default function PigletSessionView({ sessions, selectedId, onSelect, onOpen, onClear, sample }) {
  const [picked, setPicked] = useState(() => new Set());
  const [error, setError] = useState('');
  const [asText, setAsText] = useState(false);
  const fileRef = useRef(null);

  const all = useMemo(() => (sessions.length ? mergeSessions(sessions) : null), [sessions]);
  const one = sessions.find((s) => s.id === selectedId);
  const current = one || all;

  const openFiles = async (list) => {
    const failed = [];
    for (const file of Array.from(list || [])) {
      if (file.size > FILE_MAX) { failed.push(`${file.name} is larger than 10 MB`); continue; }
      const text = await file.text();
      const parsed = parseWigle(text);
      if (!parsed) { failed.push(`${file.name} is not a readable WiGLE CSV (no "MAC,SSID,..." header with at least one valid row)`); continue; }
      onOpen({ name: file.name, source: 'this computer', rows: parsed.rows, bad: parsed.bad, text,
        preHeader: text.startsWith('WigleWifi') ? text.split(/\r?\n/)[0] : '' });
    }
    setError(failed.join('. '));
  };

  const mergePicked = () => {
    const chosen = sessions.filter((s) => picked.has(s.id));
    if (chosen.length < 2) return;
    const merged = mergeSessions(chosen);
    onOpen({ name: 'merged.csv', source: `merged ${chosen.length} logs`, ...merged,
      text: rowsToWigleCsv(merged.rows, { preHeader: merged.preHeader }) });
    setPicked(new Set());
  };

  const toggle = (id) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const columns = [
    { key: 'pick', label: <span className="sr-only">Merge</span>, width: '2rem', render: (s) => (
      <input type="checkbox" className="accent-orange-500" aria-label={`Include ${s.name} in merge`} checked={picked.has(s.id)}
        onClick={(e) => e.stopPropagation()} onChange={() => toggle(s.id)} />) },
    { key: 'name', label: 'Log', render: (s) => <span className="block max-w-[18rem] truncate font-bold text-slate-100">{s.name}</span> },
    { key: 'source', label: 'From' },
    { key: 'start', label: 'First seen (log time)', render: (s) => <span className="whitespace-nowrap">{fmtStart(s.stats.start)}</span> },
    { key: 'networks', label: 'Networks', align: 'right', render: (s) => s.stats.networks.toLocaleString() },
    { key: 'duration', label: 'Duration', align: 'right', render: (s) => <span className="whitespace-nowrap">{fmtDuration(s.stats.durationMs)}</span> },
    { key: 'distance', label: 'Distance', align: 'right', render: (s) => <span className="whitespace-nowrap">{fmtDistance(s.stats.distanceM)}</span> }
  ];

  const btn = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed';
  const stats = current?.stats;
  const figures = current && [
    ['Networks', stats.networks.toLocaleString()],
    ['Wi-Fi', current.rows.filter((r) => r.type !== 'BLE').length.toLocaleString()],
    ['BLE', current.rows.filter((r) => r.type === 'BLE').length.toLocaleString()],
    ['Open', current.rows.filter((r) => securityLabel(r) === 'OPEN').length.toLocaleString()],
    ['With fix', stats.networks ? Math.round((100 * stats.withFix) / stats.networks) + '%' : '--'],
    ['Duration', fmtDuration(stats.durationMs)],
    ['Distance', fmtDistance(stats.distanceM)]
  ];

  return (
    <section className="space-y-3 min-w-0" data-testid="piglet-sessions">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100 mr-auto">Sessions ({sessions.length})</h3>
        <button type="button" className={btn} onClick={() => fileRef.current?.click()} title="Open WiGLE CSV logs from this computer">
          <FolderOpen className="w-3.5 h-3.5" /> Open log files
        </button>
        <button type="button" className={btn} disabled={picked.size < 2} onClick={mergePicked} title="Tick two or more sessions">
          <Merge className="w-3.5 h-3.5" /> Merge ticked
        </button>
        <button type="button" className={btn} disabled={!current}
          onClick={() => saveText(one ? one.name : 'merged.csv', one ? one.text : rowsToWigleCsv(all.rows, { preHeader: all.preHeader }))}>
          <Download className="w-3.5 h-3.5" /> Save CSV
        </button>
        <button type="button" className={btn} disabled={!sessions.length} onClick={() => { onClear(); setPicked(new Set()); }} title="Close every session (files and SD card are untouched)">
          <Trash2 className="w-3.5 h-3.5" /> Clear
        </button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" multiple className="hidden" data-testid="piglet-log-file"
          onChange={(e) => { openFiles(e.target.files); e.target.value = ''; }} />
      </div>
      {error && <p role="alert" className="px-3 py-1.5 rounded border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">{error}</p>}

      <div className="border border-slate-800 rounded-lg bg-slate-950/70">
        <DataTable dense maxHeight="11rem" columns={columns} rows={sessions} rowKey="id" selectedKey={one?.id}
          onRowClick={(s) => onSelect(s.id)}
          empty="No sessions. Double-click a .csv log on the SD card, or use Open log files (no board needed)." />
      </div>

      {current && (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2 border-y border-slate-800 py-2">
            <div className="min-w-0 basis-full @lg:basis-auto @lg:mr-auto">
              <div className="truncate text-sm font-bold text-orange-300">{one ? one.name : 'All sessions merged'}</div>
              <div className="text-xs text-slate-400">
                {one ? one.source : `${sessions.length} log${sessions.length === 1 ? '' : 's'}, one row per MAC`}
                {current.bad > 0 && <span className="text-amber-200"> · {current.bad} unreadable line{current.bad === 1 ? '' : 's'} skipped</span>}
              </div>
            </div>
            {figures.map(([label, value]) => (
              <div key={label}>
                <div className="text-xs uppercase tracking-wider text-slate-400">{label}</div>
                <div className="text-lg font-bold tabular-nums leading-tight text-slate-50">{value}</div>
              </div>
            ))}
            <div className="flex items-center gap-1">
              {one && sessions.length > 1 && <button type="button" className={btn} onClick={() => onSelect('all')}>Show all</button>}
              {one && <button type="button" className={btn} aria-pressed={asText} onClick={() => setAsText((v) => !v)}>{asText ? 'Networks' : 'Text'}</button>}
            </div>
          </div>

          {asText && one ? (
            <pre className="max-h-96 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200">{one.text.slice(0, 256 * 1024)}</pre>
          ) : (
            <>
              <PigletGeoPanel rows={current.rows} name={one ? one.name : 'merged'} tiles={!sample} />
              <NetworkTable rows={current.rows} title={one ? 'Networks' : 'Captured Targets'} />
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Build a stored session from an opened log. */
export function toSession(log) {
  return { ...log, id: `${log.source}/${log.name}`, stats: log.stats || sessionStats(log.rows) };
}
