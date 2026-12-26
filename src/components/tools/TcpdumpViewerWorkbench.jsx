import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSearch, FlaskConical, Filter, FolderOpen, X } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  parsePcap, compileFilter, checkFilter, decodePacketDetail, packetsToCsv, packetsToJson, writePcap, LINKTYPE_NAMES,
} from '../../utils/pcap';
import { SAMPLE_NAME, buildSampleCapture } from '../../data/samples/tcpdump-viewerSample';
import { PacketList, DetailTree, HexPane, Statistics, fieldAtOffset, fmtBytes } from './TcpdumpViewerViews';

/**
 * PCAP viewer in the classic three-pane analyser layout: packet list, detail tree and linked hex dump, plus a
 * statistics tab. Parses libpcap (.pcap) and pcapng files in the browser; no data leaves it.
 */
const PAGE_SIZE = 500;

const QUICK_FILTERS = [
  ['tcp', 'TCP'], ['udp', 'UDP'], ['dns', 'DNS'], ['tls', 'TLS'], ['http', 'HTTP'], ['arp', 'ARP'], ['icmp', 'ICMP'],
  ['anomaly', 'TCP problems'], ['truncated', 'Cut packets'],
];

function download(name, bytesOrText, type) {
  const url = URL.createObjectURL(new Blob([bytesOrText], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The display filter that matches the field picked in the tree, or ''. */
export function filterForField(sel) {
  if (!sel?.field) return '';
  const { layer, field, value } = sel;
  if ((layer === 'IPv4' || layer === 'IPv6' || layer === 'Ethernet') && (field === 'Source' || field === 'Destination')) return `host ${value}`;
  if ((layer === 'TCP' || layer === 'UDP') && field.endsWith('port')) return `port ${value}`;
  if (layer === '802.1Q VLAN') return 'vlan';
  if (layer === 'TLS' && field === 'SNI' && value !== '(none)') return String(value);
  if (layer === 'HTTP' && field === 'Host') return String(value);
  if (layer === 'DNS' && field === 'Question') return String(value).split(' ')[0];
  return '';
}

function openCapture(name, buffer, sample) {
  return { name, sample, res: parsePcap(buffer) };
}

/** initialSample / initialView exist for tests. */
export default function TcpdumpViewerWorkbench({ onLogMessage, initialSample = false, initialView = 'packets' }) {
  const [capture, setCapture] = useState(() => (initialSample ? openCapture(SAMPLE_NAME, buildSampleCapture(), true) : null));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(() => capture?.res.packets[0] ?? null);
  const [field, setField] = useState(null);
  const [view, setView] = useState(initialView);
  const [timeMode, setTimeMode] = useState('relative');
  const [dragging, setDragging] = useState(false);
  const input = useRef(null);

  const log = (msg) => onLogMessage?.(msg);
  const packets = capture?.res.packets ?? [];
  const res = capture?.res;

  const reset = () => { setError(''); setFilter(''); setPage(0); setField(null); setView('packets'); };
  const show = (name, buffer, sample) => {
    try {
      const next = openCapture(name, buffer, sample);
      setCapture(next);
      setSelected(next.res.packets[0] ?? null);
      log(`Parsed ${name}: ${next.res.packetCount} of ${next.res.totalPackets} packet(s), ${next.res.format}, link type ${LINKTYPE_NAMES[next.res.linktype] || next.res.linktype}${sample ? ' (example data)' : ''}`);
    } catch (err) {
      setCapture(null);
      setSelected(null);
      setError(`${name}: ${err.message}`);
      log(`PCAP parse error: ${err.message}`);
    }
    setBusy(false);
  };

  const openFile = (file) => {
    if (!file) return;
    reset();
    setBusy(true);
    const reader = new FileReader();
    reader.onload = (ev) => show(file.name, ev.target.result, false);
    reader.onerror = () => { setBusy(false); setError(`${file.name}: could not read the file`); };
    reader.readAsArrayBuffer(file);
  };
  const loadExample = () => { reset(); show(SAMPLE_NAME, buildSampleCapture(), true); };
  const close = () => { reset(); setCapture(null); setSelected(null); };

  const filterError = checkFilter(filter);
  const shown = useMemo(() => {
    const all = capture?.res.packets ?? [];
    return filter.trim() && !checkFilter(filter) ? all.filter(compileFilter(filter)) : all;
  }, [capture, filter]);

  const t0 = packets[0]?.ts ?? 0;
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const curPage = Math.min(page, pageCount - 1);
  const rows = shown.slice(curPage * PAGE_SIZE, (curPage + 1) * PAGE_SIZE);
  // Keep the panes on a packet the filter still shows.
  const current = selected && shown.includes(selected) ? selected : shown[0] ?? null;
  const layers = useMemo(() => (current ? decodePacketDetail(current) : []), [current]);
  // A picked field follows the packet selection by layer and name, so arrowing down keeps the same field.
  const selection = useMemo(() => {
    if (!field) return null;
    const layer = layers.find((l) => l.name === field.layer);
    if (!layer) return null;
    if (!field.field) return { layer: layer.name, range: layer.range };
    const found = layer.fields.find(([k]) => k === field.field);
    return found ? { layer: layer.name, field: found[0], value: found[1], range: found[2] } : null;
  }, [field, layers]);
  const fieldFilter = filterForField(selection);

  const timeOf = (p) => {
    if (timeMode === 'utc') return new Date(p.ts * 1000).toISOString().slice(11, 23);
    if (timeMode === 'delta') {
      const i = shown.indexOf(p);
      return (i > 0 ? p.ts - shown[i - 1].ts : 0).toFixed(6);
    }
    return (p.ts - t0).toFixed(6);
  };

  const applyFilter = (text) => { setFilter(text); setPage(0); setView('packets'); };
  const toggleChip = (word) => {
    const words = filter.trim().split(/\s+/).filter(Boolean);
    const has = words.includes(word);
    applyFilter((has ? words.filter((w) => w !== word) : [...words, word]).join(' '));
  };
  const move = (step) => {
    if (!shown.length) return;
    const i = Math.max(0, Math.min(shown.length - 1, shown.indexOf(current) + step));
    setSelected(shown[i]);
    setPage(Math.floor(i / PAGE_SIZE));
  };

  const base = (capture?.name || 'capture').replace(/\.(pcapng|pcap|cap)$/i, '');
  const suffix = filter.trim() && !filterError ? '-filtered' : '';
  const exportCsv = () => download(`${base}${suffix}.csv`, packetsToCsv(shown, t0), 'text/csv');
  const exportJson = () => download(`${base}${suffix}.json`, packetsToJson(shown, t0), 'application/json');
  const exportPcap = () => {
    const { bytes, skipped } = writePcap(shown);
    download(`${base}${suffix}.pcap`, bytes, 'application/vnd.tcpdump.pcap');
    if (skipped) log(`PCAP export skipped ${skipped} packet(s) with a different link type`);
  };

  let status = { state: 'idle', label: 'No capture' };
  if (busy) status = { state: 'busy', label: 'Decoding' };
  else if (error) status = { state: 'error', label: 'Cannot read' };
  else if (capture?.sample) status = { state: 'idle', label: 'SAMPLE' };
  else if (capture) status = { state: 'ready', label: 'Loaded' };

  const pick = () => input.current?.click();

  const actions = capture && (
    <>
      <ToolbarButton icon={FolderOpen} label="Open capture" variant="primary" onClick={pick} />
      <ToolbarButton icon={FlaskConical} label="Load example capture" onClick={loadExample} />
      <ToolbarButton icon={X} label="Close" onClick={close} />
    </>
  );

  const toolbar = capture && (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className={`flex min-w-0 flex-1 basis-64 items-center gap-2 rounded border bg-slate-950 px-2 ${filterError ? 'border-rose-500' : filter.trim() ? 'border-emerald-500/70' : 'border-slate-700'}`}>
          <Filter className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
          <input
            type="text"
            aria-label="Display filter"
            aria-invalid={!!filterError}
            spellCheck={false}
            placeholder="Display filter: tcp port 443, host 192.0.2.10, not arp, example.com"
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setPage(0); }}
            className="min-w-0 flex-1 bg-transparent py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {filter && <button type="button" aria-label="Clear filter" onClick={() => applyFilter('')} className="text-slate-300 hover:text-slate-50"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <span data-testid="match-count" className="whitespace-nowrap text-xs font-bold tabular-nums text-slate-100">{shown.length.toLocaleString()} of {packets.length.toLocaleString()} packets</span>
        <ToolbarSeparator />
        <span className="text-xs text-slate-300">Export</span>
        <ToolbarButton icon={Download} label="CSV" title="Save the listed packets as CSV" onClick={exportCsv} disabled={!shown.length} />
        <ToolbarButton icon={Download} label="JSON" title="Save the listed packets as JSON" onClick={exportJson} disabled={!shown.length} />
        <ToolbarButton icon={Download} label="PCAP" title="Save the listed packets as a classic pcap" onClick={exportPcap} disabled={!shown.length} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {QUICK_FILTERS.map(([word, label]) => {
          const on = filter.trim().split(/\s+/).includes(word);
          return (
            <button key={word} type="button" aria-pressed={on} onClick={() => toggleChip(word)} className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-cyan-400 bg-cyan-400 font-bold text-slate-950' : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-slate-50'}`}>{label}</button>
          );
        })}
        <span className="ml-auto flex items-center gap-1.5">
          <label className="flex items-center gap-1 text-xs text-slate-300">
            Time
            <select aria-label="Time column" value={timeMode} onChange={(e) => setTimeMode(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-xs text-slate-100">
              <option value="relative">since start</option>
              <option value="delta">since previous</option>
              <option value="utc">UTC clock</option>
            </select>
          </label>
          <ToolbarSeparator />
          <ToolbarButton label="Packets" active={view === 'packets'} onClick={() => setView('packets')} />
          <ToolbarButton label="Statistics" active={view === 'statistics'} onClick={() => setView('statistics')} />
        </span>
      </div>
    </div>
  );

  const footer = capture && (
    <>
      <span className="font-bold text-slate-100">{capture.name}</span>
      <span>{res.format}, {LINKTYPE_NAMES[res.linktype] || `linktype ${res.linktype}`}</span>
      {res.snaplen > 0 && <span>snaplen {res.snaplen}</span>}
      <span>{fmtBytes(packets.reduce((n, p) => n + p.origlen, 0))} on wire</span>
      {current && <span className="ml-auto">Packet {current.index}{selection?.range ? `, bytes ${selection.range[0]} to ${selection.range[0] + selection.range[1] - 1} selected` : ''}</span>}
    </>
  );

  return (
    <div
      className="h-full min-h-0"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); openFile(e.dataTransfer.files?.[0]); }}
    >
      <ProductShell title="PCAP Viewer" subtitle="Capture file analyser: packets, layers, bytes and statistics" icon={FileSearch} accent="cyan" surface="flat" brand="PCAP-VIEW" status={status} actions={actions} toolbar={toolbar} footer={footer}>
        <input
          ref={input}
          type="file"
          accept=".pcap,.cap,.pcapng"
          aria-label="Capture file"
          className="hidden"
          onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        {dragging && <p className="shrink-0 rounded border border-dashed border-cyan-400 bg-cyan-500/10 px-3 py-2 text-center text-xs font-bold text-cyan-300">Drop the capture file to open it</p>}
        {error && <p role="alert" className="shrink-0 rounded border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">Error: {error}</p>}

        {!capture && (
          <EmptyState
            icon={FileSearch}
            title="No capture loaded"
            body="Open a .pcap or .pcapng file saved by tcpdump, tshark or Wireshark, or drop it on this window. It is decoded here in the browser and never uploaded."
            action={(
              <>
                <ToolbarButton icon={FolderOpen} label="Open capture" variant="primary" onClick={pick} />
                <ToolbarButton icon={FlaskConical} label="Load example capture" onClick={loadExample} />
              </>
            )}
          />
        )}

        {capture?.sample && <DemoBanner className="shrink-0 !p-1.5 [&_b]:mr-1 [&_b]:inline [&_span]:inline">Example capture made up for this viewer, not recorded from any network.</DemoBanner>}
        {res?.truncated && <p role="alert" className="shrink-0 rounded border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">Showing first {res.packetCount.toLocaleString()} of {res.totalPackets.toLocaleString()} packets (decode limit reached).</p>}
        {res?.slicedCount > 0 && (
          <p role="note" className="shrink-0 rounded border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
            {res.slicedCount.toLocaleString()} packet(s) cut short by the snaplen{res.snaplen ? ` (${res.snaplen} bytes)` : ''}: the missing bytes are not in the file. Recapture with <span className="whitespace-nowrap font-bold">tcpdump -s 0</span>.
          </p>
        )}
        {res?.warnings.map((w) => <p key={w} className="shrink-0 text-xs text-amber-300">{w}</p>)}
        {filterError && <p role="alert" className="shrink-0 text-xs font-bold text-rose-300">Filter not applied: {filterError}</p>}

        {capture && view === 'statistics' && <Statistics packets={shown} t0={t0} onFilter={applyFilter} />}

        {capture && view === 'packets' && (
          <div className="flex min-h-[22rem] flex-1 flex-col border border-slate-700 bg-slate-950">
            <SplitPane
              vertical
              initial={0.5}
              min={90}
              left={(
                <div className="min-h-0 flex-1 overflow-auto">
                  <PacketList rows={rows} selected={current} onSelect={setSelected} onMove={move} timeOf={timeOf} />
                  {!shown.length && <p className="px-3 py-6 text-center text-slate-300">No packet matches this filter. Clear it or check the spelling.</p>}
                </div>
              )}
              right={current && (
                <SplitPane
                  initial={0.45}
                  left={(
                    <div>
                      <div className="sticky top-0 z-10 flex min-h-[28px] items-center justify-between gap-2 border-b border-slate-700 bg-slate-900 px-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Packet {current.index} details</span>
                        {fieldFilter && <button type="button" onClick={() => applyFilter(fieldFilter)} className="rounded border border-cyan-500/40 px-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/10">Apply as filter</button>}
                      </div>
                      <DetailTree layers={layers} selection={selection} onSelect={setField} />
                    </div>
                  )}
                  right={(
                    <div className="min-w-0 overflow-x-auto">
                      <HexPane data={current.data} range={selection?.range} onPick={(o) => setField(fieldAtOffset(layers, o))} />
                    </div>
                  )}
                />
              )}
            />
          </div>
        )}
        {capture && view === 'packets' && pageCount > 1 && (
          <div className="flex shrink-0 items-center justify-end gap-2 text-xs text-slate-300">
            <ToolbarButton label="Prev" disabled={curPage === 0} onClick={() => move((curPage - 1) * PAGE_SIZE - shown.indexOf(current))} />
            <span>page {curPage + 1} / {pageCount}</span>
            <ToolbarButton label="Next" disabled={curPage >= pageCount - 1} onClick={() => move((curPage + 1) * PAGE_SIZE - shown.indexOf(current))} />
          </div>
        )}
      </ProductShell>
    </div>
  );
}
