import React, { useMemo, useState } from 'react';
import { Bluetooth, Download, FileDown, FolderOpen, Play, X, AlertTriangle, Lock, Smartphone, Link2 } from 'lucide-react';
import {
  EmptyState, ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, ACCENTS, SplitPane,
} from '../common/product';
import { DemoBanner } from '../common/DemoNotice.jsx';
import {
  analyzeCapture, exportBtsnoop, filterPackets, hex16, packetsToCsv, parseCapture, summarizeDevices,
} from '../../utils/btsnoop.js';
import { compileFilter, connectionFilter, deviceFilter } from '../../utils/btsnoopFilter.js';
import { buildSampleCapture, SAMPLE_LABEL } from '../../data/samples/bt-hci-logSample.js';
import { ConnectionsView, DevicesView, GattView, PacketDetail, PacketList } from './BtHciLogViews.jsx';

/**
 * Bluetooth HCI log viewer (offline). Opens an Android btsnoop_hci.log, or a pcap / pcapng
 * file with LINKTYPE 201, and decodes it in the browser. Nothing is captured from hardware
 * and nothing is uploaded. Link keys and pairing secrets are masked, and are never written
 * to the Session Log or to exports.
 */

const TYPE_FILTERS = [
  ['all', 'All'],
  ['cmd', 'Commands'],
  ['evt', 'Events'],
  ['acl', 'ACL'],
  ['sco', 'SCO'],
  ['iso', 'ISO'],
];
const PAGE = 400;
const QUICK = [['att', 'ATT'], ['smp', 'SMP'], ['adv', 'Advertising'], ['att.opcode == 0x1b', 'Notifications'], ['att.opcode == 0x01', 'ATT errors']];

function download(name, data, mime) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Parse and analyse a file into the viewer's state, or into an error message. */
export function openCapture(bytes, label, sample = false) {
  try {
    const cap = parseCapture(bytes);
    const analysis = analyzeCapture(cap);
    return {
      analysis,
      devices: summarizeDevices(analysis),
      meta: { label, sample, format: cap.format, linkType: cap.linkType },
      error: '',
    };
  } catch (e) {
    return { analysis: null, devices: [], meta: null, error: e.message || String(e) };
  }
}

const secretCount = (analysis) => analysis.packets.filter((p) => p.secrets.length || p.sduSecrets.length).length;

function Rail({ analysis, devices, filter, onFilter }) {
  const item = (on) => `w-full rounded-md border px-2 py-1 text-left ${on ? 'border-sky-500/50 bg-sky-500/15' : 'border-transparent hover:border-slate-700 hover:bg-slate-900'}`;
  const head = 'mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300';
  return (
    <aside className="hidden w-52 shrink-0 flex-col gap-3 overflow-auto border-r border-slate-800 pr-2 @3xl:flex" aria-label="Capture summary">
      <div>
        <div className={head}><Link2 className="h-3.5 w-3.5" aria-hidden="true" />Connections ({analysis.connections.length})</div>
        {analysis.connections.map((c) => {
          const dev = devices.find((d) => d.addr === c.peerAddr);
          const f = connectionFilter(c.id);
          return (
            <button key={c.id} type="button" className={item(filter === f)} aria-pressed={filter === f} onClick={() => onFilter(filter === f ? '' : f)}>
              <span className="flex items-center justify-between gap-1">
                <span className="truncate font-bold text-slate-50">{dev?.name || c.peerAddr || 'Unknown peer'}</span>
                {c.encrypted && <Lock className="h-3 w-3 shrink-0 text-amber-300" aria-label="Encryption was enabled" />}
              </span>
              <span className="block text-slate-300">{c.transport} {hex16(c.handle)} · {c.packets} ACL · {c.attOps} ATT</span>
            </button>
          );
        })}
        {analysis.connections.length === 0 && <div className="text-slate-300">None in this capture.</div>}
      </div>
      <div>
        <div className={head}><Smartphone className="h-3.5 w-3.5" aria-hidden="true" />Devices ({devices.length})</div>
        {devices.map((d) => {
          const f = deviceFilter(d.addr);
          return (
            <button key={d.addr} type="button" className={item(filter === f)} aria-pressed={filter === f} onClick={() => onFilter(filter === f ? '' : f)}>
              <span className="block truncate font-bold text-slate-50">{d.name || d.company || 'Unnamed'}</span>
              <span className="block truncate text-slate-300">{d.addr}</span>
              {d.rssiLast !== null && <span className="block text-slate-300">{d.rssiLast} dBm · {d.adverts} advert(s)</span>}
            </button>
          );
        })}
        {devices.length === 0 && <div className="text-slate-300">None named in this capture.</div>}
      </div>
    </aside>
  );
}

/**
 * initialSource ({bytes, label, sample}), initialTab, initialSelected and initialFilter
 * open the viewer already loaded; the tests use them.
 */
export default function BtHciLogWorkbench({ onLogMessage, initialSource, initialTab = 'packets', initialSelected = null, initialFilter = '' }) {
  const [doc, setDoc] = useState(() => (initialSource
    ? { ...openCapture(initialSource.bytes, initialSource.label, initialSource.sample), id: 1 }
    : { analysis: null, devices: [], meta: null, error: '', id: 0 }));
  const [tab, setTab] = useState(initialTab);
  const [type, setType] = useState('all');
  const [filter, setFilter] = useState(initialFilter);
  const [selected, setSelected] = useState(initialSelected);
  const [limit, setLimit] = useState(PAGE);
  const [connId, setConnId] = useState(() => doc.analysis?.connections.find((c) => c.attOps > 0)?.id ?? doc.analysis?.connections[0]?.id ?? null);

  const { analysis, devices, meta, error } = doc;

  const ingest = (bytes, label, sample = false) => {
    const next = openCapture(bytes, label, sample);
    setDoc((d) => ({ ...next, id: d.id + 1 }));
    // Nothing from the previous file carries over.
    setFilter('');
    setType('all');
    setSelected(null);
    setLimit(PAGE);
    setTab('packets');
    const an = next.analysis;
    if (an) {
      setConnId((an.connections.find((c) => c.attOps > 0) || an.connections[0])?.id ?? null);
      const keys = secretCount(an);
      onLogMessage?.(`BT HCI log: ${next.meta.format} with ${an.packets.length} packet(s) from ${label}${keys ? `; ${keys} packet(s) carry key material (masked)` : ''}`, 'info');
    } else {
      setConnId(null);
      onLogMessage?.(`BT HCI log: ${next.error}`, 'error');
    }
  };

  const readFile = async (f) => {
    if (!f) return;
    try {
      ingest(new Uint8Array(await f.arrayBuffer()), f.name);
    } catch (e) {
      setDoc((d) => ({ analysis: null, devices: [], meta: null, error: `Could not read the file: ${e.message || e}`, id: d.id + 1 }));
    }
  };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    readFile(f);
  };
  const loadExample = () => ingest(buildSampleCapture(), SAMPLE_LABEL, true);

  const compiled = useMemo(() => compileFilter(filter), [filter]);
  const filtered = useMemo(() => {
    if (!analysis) return [];
    const byType = filterPackets(analysis.packets, { type });
    // An unfinished expression leaves the list unfiltered; the box says what is wrong.
    return compiled.ok ? byType.filter((p) => compiled.match(p, analysis)) : byType;
  }, [analysis, type, compiled]);

  const current = analysis
    ? analysis.packets[(selected ?? filtered[0]?.no ?? 0) - 1] || null
    : null;
  const shown = filtered.slice(0, limit);

  const showFiltered = (f) => {
    setFilter(f);
    setType('all');
    setSelected(null);
    setTab('packets');
  };
  const showPacket = (no) => {
    showFiltered('');
    setSelected(no);
    setLimit((l) => Math.max(l, Math.ceil(no / PAGE) * PAGE));
  };

  const exportCsv = () => {
    download('bt-hci-filtered.csv', packetsToCsv(filtered), 'text/csv;charset=utf-8');
    onLogMessage?.(`BT HCI log: exported ${filtered.length} packet(s) as CSV`, 'info');
  };
  const exportLog = () => {
    download('bt-hci-filtered.btsnoop', exportBtsnoop(filtered), 'application/octet-stream');
    onLogMessage?.(`BT HCI log: exported ${filtered.length} packet(s) as btsnoop with key bytes zeroed`, 'info');
  };

  const status = error
    ? { state: 'error', label: 'Cannot read file' }
    : !analysis
      ? { state: 'idle', label: 'No capture' }
      : meta.sample ? { state: 'busy', label: 'SAMPLE' } : { state: 'ready', label: 'Capture loaded' };

  const sky = ACCENTS.sky;
  const actions = (
    <>
      <label className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold uppercase tracking-wide ${sky.solid} ${sky.glow} focus-within:ring-2 focus-within:ring-slate-100`}>
        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" /> Open capture file
        <input type="file" accept=".log,.cfa,.btsnoop,.pcap,.pcapng,.bin,application/octet-stream" className="sr-only" onChange={onFile} data-testid="bt-file" />
      </label>
      {analysis && <ToolbarButton icon={Play} label="Load example" onClick={loadExample} />}
    </>
  );

  const toolbar = analysis && (
    <div className="space-y-1.5">
      <Toolbar>
        <div className={`flex min-w-[14rem] flex-1 items-center gap-2 rounded-md border bg-slate-950 px-2 ${!compiled.ok ? 'border-rose-500' : filter.trim() ? 'border-emerald-500/70' : 'border-slate-700'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Filter</span>
          <input
            className="min-h-[28px] min-w-0 flex-1 bg-transparent text-slate-50 outline-none placeholder:text-slate-400"
            placeholder="att && dir == rx    handle == 0x40    addr contains 53:01"
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setSelected(null); setLimit(PAGE); setTab('packets'); }}
            aria-label="Display filter"
            aria-invalid={!compiled.ok}
            spellCheck={false}
          />
          {filter && (
            <button type="button" onClick={() => showFiltered('')} aria-label="Clear filter" className="text-slate-300 hover:text-slate-50"><X className="h-3.5 w-3.5" /></button>
          )}
        </div>
        <ToolbarSeparator />
        <ToolbarButton icon={Download} label={`CSV (${filtered.length})`} title="Export filtered CSV" onClick={exportCsv} disabled={!filtered.length} />
        <ToolbarButton icon={FileDown} label="btsnoop" title="Export filtered packets as btsnoop, key bytes zeroed" onClick={exportLog} disabled={!filtered.length} />
      </Toolbar>
      <div className="hidden @sm:block">
      <Toolbar>
        {TYPE_FILTERS.map(([v, l]) => (
          <ToolbarButton key={v} label={l} active={type === v} onClick={() => { setType(v); setSelected(null); setTab('packets'); }} />
        ))}
        <ToolbarSeparator />
        {QUICK.map(([f, l]) => (
          <ToolbarButton key={f} label={l} active={filter === f} onClick={() => showFiltered(filter === f ? '' : f)} />
        ))}
      </Toolbar>
      </div>
      {!compiled.ok && <div role="alert" className="text-rose-300">Filter not applied: {compiled.error}</div>}
    </div>
  );

  const tabs = analysis && [
    ['packets', 'Packets'],
    ['gatt', 'GATT'],
    ['conns', `Connections (${analysis.connections.length})`],
    ['devices', `Devices (${devices.length})`],
    ['warnings', `Warnings (${analysis.warnings.length})`],
  ];
  const stats = analysis?.stats;
  const footer = analysis && (
    <>
      <span className="text-slate-100">{meta.format} · link type {meta.linkType}</span>
      {[['Packets', stats.total], ['Displayed', filtered.length], ['Commands', stats.cmd], ['Events', stats.evt], ['ACL', stats.acl], ['L2CAP SDUs', stats.sdus], ['ATT PDUs', stats.attOps], ['Key material', secretCount(analysis)]].map(([k, v]) => (
        <span key={k} className={k === 'Packets' || k === 'Displayed' ? '' : 'hidden @sm:inline'}>{k} <b className="tabular-nums text-slate-50">{v}</b></span>
      ))}
      <span className="hidden min-w-0 truncate @sm:inline" title={meta.label}>{meta.label}</span>
    </>
  );

  return (
    <div
      className="h-full min-h-0"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); readFile(e.dataTransfer.files?.[0]); }}
    >
      <ProductShell
        title="Bluetooth HCI Log Viewer"
        subtitle="Offline protocol analyser for btsnoop, pcap and pcapng · nothing is uploaded or captured"
        icon={Bluetooth}
        accent="sky"
        surface="scanline"
        brand="HCI-TRACE"
        status={status}
        actions={actions}
        toolbar={toolbar}
        footer={footer}
      >
        {meta?.sample && (
          <DemoBanner className="shrink-0 !py-1 [&>div]:flex [&>div]:flex-wrap [&>div]:gap-x-2 [&>div]:!space-y-0">Invented example session: no device produced these packets, addresses or keys.</DemoBanner>
        )}
        {error && (
          <div role="alert" className="flex shrink-0 items-start gap-2 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{error}</span>
          </div>
        )}
        {!analysis ? (
          <EmptyState
            icon={Bluetooth}
            title="Open a Bluetooth capture"
            body={(
              <span className="text-slate-300">
                Drop an Android btsnoop_hci.log here, or a pcap / pcapng with link type 201. On Android, enable Developer options,
                then &quot;Bluetooth HCI snoop log&quot;, reproduce the problem, and pull the log (for example from a bug report).
              </span>
            )}
            action={<ToolbarButton icon={Play} label="Load example" onClick={loadExample} />}
          />
        ) : (
          <div key={doc.id} className="flex min-h-[440px] flex-1 gap-2">
            <Rail analysis={analysis} devices={devices} filter={filter} onFilter={showFiltered} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
              <div role="tablist" className="flex shrink-0 flex-wrap gap-x-1 border-b border-slate-800">
                {tabs.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`-mb-px border-b-2 px-2.5 py-1 font-bold uppercase tracking-wide ${tab === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tab === 'packets' ? (
                <>
                  <SplitPane
                    vertical
                    initial={0.45}
                    min={120}
                    left={<PacketList packets={shown} selected={current?.no ?? null} onSelect={setSelected} />}
                    right={<PacketDetail pk={current} connection={current && current.connId !== null ? analysis.connections[current.connId] : null} />}
                  />
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-slate-300">
                    <span>Showing {shown.length} of {filtered.length} matching packets ({analysis.packets.length} in file)</span>
                    {filtered.length > shown.length && (
                      <button type="button" className="text-sky-300 underline" onClick={() => setLimit((l) => l + PAGE)}>Show more</button>
                    )}
                  </div>
                </>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto">
                  {tab === 'gatt' && <GattView analysis={analysis} connId={connId} setConnId={setConnId} onShowPacket={showPacket} />}
                  {tab === 'conns' && (
                    <ConnectionsView
                      connections={analysis.connections}
                      onPick={(id) => { setConnId(id); setTab('gatt'); }}
                      onFilter={(id) => showFiltered(connectionFilter(id))}
                    />
                  )}
                  {tab === 'devices' && <DevicesView devices={devices} onPick={(addr) => showFiltered(deviceFilter(addr))} />}
                  {tab === 'warnings' && (
                    analysis.warnings.length
                      ? (
                        <ul className="list-disc space-y-0.5 pl-5 text-amber-200">
                          {analysis.warnings.slice(0, 500).map((w, i) => <li key={i}>{w}</li>)}
                        </ul>
                      )
                      : <p className="text-slate-300">No parser warnings: every record was read.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </ProductShell>
    </div>
  );
}
