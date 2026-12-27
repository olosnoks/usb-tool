// Dissect view of the Packet & Protocol Lab: input rail, frame list, layer tree,
// hex pane and inspector. Every row comes from bytes the user supplied (paste,
// file, serial RX) or from the clearly labelled built-in sample.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Binary, Download, FileSearch, FlaskConical, FolderOpen, Trash2 } from 'lucide-react';
import { useSerial } from '../../context/SerialContext';
import { DemoBanner } from '../common/DemoNotice';
import { DataTable, EmptyState } from '../common/product';
import { LINKS, PCAP_LINKTYPE, dissect, nodeAt } from '../../utils/packetDissect';
import { captureToFrames, compileDisplayFilter, framesToCsv, framesToPcap, makeFrame, protocolCounts, serialToFrame, wlanSummary } from '../../utils/packetFrames';
import { parseInput } from '../../utils/packetInput';
import { cutFrames } from '../../utils/packetFraming';
import { parsePcap } from '../../utils/pcap';
import { SAMPLE_PACKETS } from '../../data/samples/packet-analyzerSample';
import { DissectionTree, HexPane, Inspector } from './packetLab/DissectPanes';
import { BAR, BTN, HEAD, INPUT, PANE, PRIMARY, downloadBlob, tab } from './packetLab/ui';

export const MAX_FRAMES = 20000;
const PAGE = 500;
const MAX_FILE = 64 * 1024 * 1024;
const LIVE_WINDOW_MS = 5000;

const CAPTURE_MAGIC = [0xa1b2c3d4, 0xd4c3b2a1, 0xa1b23c4d, 0x4d3cb2a1, 0x0a0d0d0a];

/** File bytes -> { frames, total, note }. Throws with a readable message. */
export function framesFromFile(name, bytes) {
  const magic = bytes.length >= 4 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) : 0;
  const fromCapture = (data) => {
    const cap = parsePcap(data, MAX_FRAMES);
    return { frames: captureToFrames(cap.packets), total: cap.totalPackets, note: cap.warnings.join(' ') };
  };
  if (CAPTURE_MAGIC.includes(magic) || /\.(pcap|pcapng|cap)$/i.test(name)) return fromCapture(bytes);
  const isText = bytes.subarray(0, 4096).every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127));
  if (isText && !/\.bin$/i.test(name)) {
    const parsed = parseInput(new TextDecoder().decode(bytes));
    if (parsed.capture) return fromCapture(parsed.capture);
    return { frames: parsed.frames.slice(0, MAX_FRAMES).map((b, i) => makeFrame(b, { id: i + 1, origin: 'pcap' })), total: parsed.frames.length, note: `Read as ${parsed.label}.` };
  }
  if (!bytes.length) throw new Error('the file is empty');
  return { frames: [makeFrame(bytes, { id: 1, origin: 'pcap' })], total: 1, note: 'Binary file read as a single frame.' };
}

const sampleFrames = () => SAMPLE_PACKETS.map((p, i) => makeFrame(p.bytes, { id: i + 1, origin: 'demo', link: p.link, timeMs: p.timeMs, t0Ms: SAMPLE_PACKETS[0].timeMs }));

const protoColor = (f) => {
  if (f.bad || f.error) return 'text-rose-300';
  if (f.protos.has('eapol')) return 'text-amber-300';
  if (f.protos.has('wlan')) return 'text-indigo-300';
  if (f.protos.has('tcp') || f.protos.has('udp')) return 'text-emerald-300';
  if (f.protos.has('modbus') || f.protos.has('nmea')) return 'text-cyan-300';
  return 'text-slate-100';
};

const nowrap = (v) => <span className="whitespace-nowrap">{v}</span>;
const COLUMNS = [
  { key: 'id', label: 'No', align: 'right' },
  { key: 'time', label: 'Time', render: (f) => nowrap(f.time.slice(3)) },
  { key: 'source', label: 'Source', render: (f) => nowrap(f.source || '-') },
  { key: 'dest', label: 'Destination', render: (f) => nowrap(f.dest || '-') },
  { key: 'protocol', label: 'Protocol', render: (f) => <span className={`whitespace-nowrap font-bold ${protoColor(f)}`}>{f.protocol}</span> },
  { key: 'length', label: 'Len', align: 'right' },
  { key: 'rssi', label: 'dBm', align: 'right', render: (f) => f.rssi || '' },
  { key: 'info', label: 'Info', render: (f) => <span className="block max-w-[26rem] truncate" title={f.info}>{f.info}</span> },
];

function Networks({ frames }) {
  const { networks, probes } = useMemo(() => wlanSummary(frames), [frames]);
  if (!networks.length && !probes.length) return <p className="p-3 text-slate-300">No 802.11 frames are loaded.</p>;
  return (
    <div className="space-y-2">
      <DataTable
        dense rowKey="bssid" rows={networks} empty="No access point or network address seen"
        columns={[
          { key: 'ssid', label: 'SSID', render: (n) => n.ssid || '(not seen)' },
          { key: 'bssid', label: 'BSSID', render: (n) => nowrap(n.bssid) },
          { key: 'channel', label: 'Ch', align: 'right', render: (n) => n.channel || '-' },
          { key: 'security', label: 'Security', render: (n) => n.security || '-' },
          { key: 'beacons', label: 'Beacons', align: 'right' },
          { key: 'frames', label: 'Frames', align: 'right' },
          { key: 'clients', label: 'Stations', align: 'right', render: (n) => n.clients.length },
          { key: 'handshake', label: 'EAPOL messages seen', render: (n) => (n.handshake.length ? n.handshake.map((h) => <span key={h.station} className={`block whitespace-nowrap ${h.complete ? 'text-emerald-300' : 'text-amber-300'}`}>{h.station.slice(-8)}: M{h.messages.join(' M')}{h.complete ? ' (all four)' : ''}</span>) : '-') },
        ]}
      />
      {probes.length > 0 && (
        <DataTable
          dense rowKey="station" rows={probes}
          columns={[
            { key: 'station', label: 'Probing station', render: (p) => nowrap(p.station) },
            { key: 'count', label: 'Probes', align: 'right' },
            { key: 'ssids', label: 'Names asked for', render: (p) => p.ssids.join(', ') },
          ]}
        />
      )}
    </div>
  );
}

export default function PacketAnalyzerWorkbench({ onStatus, inject }) {
  const { isConnected, hexByteStream } = useSerial();
  const [frames, setFrames] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [nodeId, setNodeId] = useState(null);
  const [selection, setSelection] = useState(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const [listView, setListView] = useState('frames');
  const [text, setText] = useState('');
  const [pasteAs, setPasteAs] = useState('auto');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [followSerial, setFollowSerial] = useState(false);
  const [splitMode, setSplitMode] = useState('line');
  const [lastRxAt, setLastRxAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const nextOffset = useRef(0);
  const pending = useRef([]);
  const nextId = useRef(1);
  const serialT0 = useRef(0);
  const streamRef = useRef(hexByteStream);
  streamRef.current = hexByteStream;

  const isDemo = frames.some((f) => f.demo);
  const isLive = followSerial && isConnected && lastRxAt > 0 && now - lastRxAt < LIVE_WINDOW_MS;

  let status = { state: 'idle', label: 'IDLE' };
  if (isDemo) status = { state: 'busy', label: 'SAMPLE' };
  else if (followSerial && !isConnected) status = { state: 'offline', label: 'Serial offline' };
  else if (isLive) status = { state: 'ready', label: 'LIVE' };
  else if (followSerial) status = { state: 'busy', label: 'IDLE · waiting for bytes' };
  else if (error) status = { state: 'error', label: 'Input error' };
  else if (frames.length) status = { state: 'ready', label: `${frames.length} frame${frames.length === 1 ? '' : 's'}` };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  const { matches, filterError } = useMemo(() => {
    try { return { matches: frames.filter(compileDisplayFilter(filter)), filterError: '' }; } catch (e) { return { matches: frames, filterError: e.message }; }
  }, [frames, filter]);
  const pages = Math.max(1, Math.ceil(matches.length / PAGE));
  const at = Math.min(page, pages - 1);

  const frame = frames.find((f) => f.id === selectedId) || null;
  const detail = useMemo(() => (frame ? dissect(frame.raw, frame.link) : null), [frame?.raw, frame?.link]); // eslint-disable-line react-hooks/exhaustive-deps

  const openFrame = (f) => { setSelectedId(f?.id ?? null); setNodeId(null); setSelection(f ? { start: 0, end: Math.min(1, f.raw.length) } : null); };

  const show = (list, keepSelection) => {
    setFrames(list);
    nextId.current = list.reduce((m, f) => Math.max(m, f.id), 0) + 1;
    setError('');
    if (!keepSelection) { openFrame(list[0]); setPage(0); }
  };

  /** Add frames of bytes after the ones already loaded (the sample is replaced). */
  const append = (chunks, link, label, sample = false) => {
    if (sample && frames.some((f) => !f.demo)) { setError('Clear the list before adding a sample frame to it.'); return; }
    const keep = frames.filter((f) => f.demo === sample);
    const start = keep.reduce((m, f) => Math.max(m, f.id), 0) + 1;
    const t = Date.now();
    const added = chunks.slice(0, MAX_FRAMES - keep.length).map((b, i) => makeFrame(b, { id: start + i, origin: sample ? 'demo' : 'paste', link, timeMs: t, t0Ms: keep[0]?.timeMs ?? t }));
    if (!added.length) { setError(`The list is full (${MAX_FRAMES} frames). Clear it first.`); return; }
    show([...keep, ...added], true);
    openFrame(added[0]);
    setFilter('');
    setNote(label);
  };

  const decodePaste = () => {
    try {
      const parsed = parseInput(text);
      if (parsed.capture) {
        const r = framesFromFile('pasted.pcap', parsed.capture);
        show(r.frames);
        setNote(`Read as ${parsed.label}: ${r.frames.length} packets.`);
      } else append(parsed.frames, pasteAs, `Read as ${parsed.label}: ${parsed.frames.length} frame${parsed.frames.length === 1 ? '' : 's'} added.`);
    } catch (e) { setError(e.message); setNote(''); }
  };

  const injected = useRef(0);
  useEffect(() => {
    if (!inject || inject.nonce === injected.current) return;
    injected.current = inject.nonce;
    setListView('frames');
    append([inject.bytes], inject.link || 'auto', `Added 1 frame from the ${inject.from}.`, inject.sample);
  }, [inject]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpen = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_FILE) throw new Error('the file is larger than 64 MiB');
      const r = framesFromFile(file.name, new Uint8Array(await file.arrayBuffer()));
      setFollowSerial(false);
      serialT0.current = 0;
      show(r.frames);
      setFilter('');
      setNote(`${file.name}: ${r.frames.length} frames.${r.total > r.frames.length ? ` Only the first ${r.frames.length} of ${r.total} are loaded.` : ''}${r.note ? ` ${r.note}` : ''}`);
    } catch (err) {
      setError(`Could not open ${file.name}: ${err.message}`);
      setNote('');
    }
  };

  useEffect(() => {
    if (!followSerial) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [followSerial]);

  // Serial RX only, and only while following.
  useEffect(() => {
    if (!followSerial || !isConnected || !hexByteStream.length) return;
    // Clearing the shared buffer restarts its offsets at zero.
    if (hexByteStream[hexByteStream.length - 1].offset + 1 < nextOffset.current) nextOffset.current = 0;
    const fresh = hexByteStream.filter((h) => h.offset >= nextOffset.current);
    if (!fresh.length) return;
    nextOffset.current = fresh[fresh.length - 1].offset + 1;
    const rx = fresh.filter((h) => h.type !== 'tx').map((h) => h.byte);
    if (!rx.length) return;
    const t = Date.now();
    setLastRxAt(t);
    setNow(t);
    const { frames: cut, rest } = cutFrames([...pending.current, ...rx], splitMode, { maxBytes: splitMode === 'line' ? 512 : 4096 });
    pending.current = rest;
    if (!cut.length) return;
    if (!serialT0.current) serialT0.current = t;
    const made = cut.map((b) => serialToFrame(b, nextId.current++, t, serialT0.current, splitMode === 'line' ? 'auto' : splitMode));
    setFrames((prev) => [...prev, ...made].slice(-MAX_FRAMES));
  }, [hexByteStream, followSerial, isConnected, splitMode]);

  const toggleFollow = (on) => {
    if (on) {
      const s = streamRef.current;
      nextOffset.current = s.length ? s[s.length - 1].offset + 1 : 0; // not the backlog
      pending.current = [];
      serialT0.current = 0;
      setLastRxAt(0);
      setError('');
    }
    setFollowSerial(on);
  };

  const clearFrames = () => { show([]); setNote(''); setFilter(''); };
  const loadSample = () => {
    setFollowSerial(false);
    show(sampleFrames());
    setFilter('');
    setNote('');
  };

  const exportCsv = () => downloadBlob(isDemo ? 'pktlab_sample.csv' : 'skons_packet_capture.csv', framesToCsv(matches), 'text/csv');
  const exportPcap = () => {
    const r = framesToPcap(matches);
    if (!r.count) return;
    downloadBlob(isDemo ? 'pktlab_sample.pcap' : 'skons_packet_capture.pcap', r.bytes, 'application/vnd.tcpdump.pcap');
    setNote(`Wrote ${r.count} packet${r.count === 1 ? '' : 's'} (link type ${r.linktype}).${r.skipped ? ` ${r.skipped} row(s) of other types are not in the .pcap; use CSV for them.` : ''}`);
  };
  const hasPackets = matches.some((f) => PCAP_LINKTYPE[f.link] !== undefined);

  const selectNode = (n) => { setNodeId(n.id); setSelection({ start: n.off, end: n.off + Math.max(1, n.len) }); };
  const pickByte = (i, extend) => {
    if (extend && selection) {
      setSelection({ start: Math.min(selection.start, i), end: Math.max(selection.end, i + 1) });
      setNodeId(null);
    } else {
      setSelection({ start: i, end: i + 1 });
      setNodeId(detail ? nodeAt(detail.tree, i)?.id ?? null : null);
    }
  };
  const selectRange = (start, end) => { setSelection({ start, end }); setNodeId(null); };
  const decodeAs = (link) => {
    setFrames((prev) => prev.map((f) => (f.id === frame.id ? makeFrame(f.raw, { id: f.id, origin: f.origin, link, timeMs: f.timeMs, t0Ms: f.timeMs, origLen: f.length }) : f)).map((f) => (f.id === frame.id ? { ...f, time: frame.time } : f)));
    setNodeId(null);
  };

  const canDecode = text.trim().length > 0;

  return (
    <div className="flex flex-col gap-2 @md:min-h-0 @md:flex-1 @md:flex-row">
      <aside aria-label="Input" className={`${PANE} shrink-0 gap-2 overflow-y-auto p-2 @md:w-56`}>
        <div className="space-y-1.5">
          <h3 className={HEAD}>Paste bytes</h3>
          <textarea
            aria-label="Paste bytes"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            spellCheck={false}
            placeholder={'Hex, hex dump, Base64 or C array.\nBlank line = next frame.'}
            className={`${INPUT} w-full resize-y font-mono`}
          />
          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="shrink-0">Paste as</span>
            <select aria-label="Paste as" value={pasteAs} onChange={(e) => setPasteAs(e.target.value)} className={`${INPUT} flex-1`}>
              {LINKS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <button type="button" className={`${canDecode ? PRIMARY : BTN} w-full`} disabled={!canDecode} onClick={decodePaste}>
            <Binary className="h-3.5 w-3.5" />Decode bytes
          </button>
        </div>

        <div className="space-y-1.5">
          <h3 className={HEAD}>File</h3>
          <label className={`${!canDecode && !frames.length ? PRIMARY : BTN} w-full cursor-pointer`}>
            <FolderOpen className="h-3.5 w-3.5" />Open capture
            <input type="file" title=".pcap, .pcapng, hex text or .bin" accept=".pcap,.pcapng,.cap,.bin,.hex,.txt" onChange={handleOpen} className="sr-only" aria-label="Open capture" />
          </label>
        </div>

        <div className="space-y-1.5">
          <h3 className={HEAD}>Live serial</h3>
          <label className="flex items-center gap-1.5 text-slate-100">
            <input type="checkbox" checked={followSerial} disabled={isDemo || (!isConnected && !followSerial)} onChange={(e) => toggleFollow(e.target.checked)} />
            <span>Follow serial stream</span>
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="shrink-0">Split on</span>
            <select aria-label="Split serial on" value={splitMode} onChange={(e) => { pending.current = []; setSplitMode(e.target.value); }} className={`${INPUT} flex-1`}>
              <option value="line">Line feed</option>
              <option value="slip">SLIP END</option>
              <option value="cobs">COBS zero</option>
            </select>
          </label>
          <p className="text-slate-300">{isDemo ? 'Clear the sample to follow serial.' : !isConnected ? 'No serial port: connect one in the header.' : 'Received bytes only.'}</p>
        </div>

        <div className="space-y-1.5 @md:mt-auto">
          <h3 className={HEAD}>List</h3>
          <button type="button" className={`${BTN} w-full`} onClick={loadSample}><FlaskConical className="h-3.5 w-3.5 text-amber-300" />Load sample capture</button>
          <div className="grid grid-cols-3 gap-1 [&>button]:gap-1 [&>button]:px-1">
            <button type="button" className={BTN} disabled={!matches.length} onClick={exportCsv} title={`Export the ${matches.length} listed frames as CSV`}><Download className="h-3 w-3" />CSV</button>
            <button type="button" className={BTN} disabled={!hasPackets} onClick={exportPcap} title="Export the listed packets as .pcap">.pcap</button>
            <button type="button" className={BTN} disabled={!frames.length} onClick={clearFrames} title="Clear the list"><Trash2 className="h-3 w-3 shrink-0 text-rose-300" />Clear</button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col gap-2 @md:min-h-0 @md:flex-1">
        {isDemo && <DemoBanner className="shrink-0 !py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Built-in example frames with example.com names and documentation addresses. Nothing here was captured.</DemoBanner>}
        {error && <p role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-rose-200">{error}</p>}

        {!frames.length ? (
          <EmptyState
            icon={FileSearch}
            title="No frames loaded"
            body="Paste bytes, open a .pcap or .pcapng file, or follow the serial port. Frames: 0. Nothing is captured by the browser itself."
            action={<button type="button" className={BTN} onClick={loadSample}>Try the sample capture</button>}
          />
        ) : (
          <>
            <section className={`${PANE} h-64 shrink-0 @md:h-[28%] @md:min-h-[9rem]`} aria-label="Frame list">
              <div className={BAR}>
                <input
                  aria-label="Display filter"
                  value={filter}
                  onChange={(e) => { setFilter(e.target.value); setPage(0); }}
                  placeholder='Display filter: eapol, wlan.ssid == "Lab", tcp.port == 80'
                  spellCheck={false}
                  className={`${INPUT} flex-1 basis-56 ${filterError ? '!border-rose-500' : ''}`}
                />
                <span className="text-slate-300">Frames: <strong className="text-slate-50">{matches.length}</strong>{matches.length !== frames.length ? ` of ${frames.length}` : ''}</span>
                {pages > 1 && (
                  <span className="flex items-center gap-1 text-slate-300">
                    <button type="button" className={BTN} disabled={at === 0} onClick={() => setPage(at - 1)}>Prev</button>
                    {at + 1}/{pages}
                    <button type="button" className={BTN} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button>
                  </span>
                )}
                <span className="flex gap-1" role="tablist">
                  {[['frames', 'Frames'], ['networks', 'Networks'], ['protocols', 'Protocols']].map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={listView === id} className={tab(listView === id)} onClick={() => setListView(id)}>{label}</button>
                  ))}
                </span>
              </div>
              {(filterError || note) && <p className={`shrink-0 px-2 py-0.5 ${filterError ? 'text-rose-300' : 'text-slate-300'}`}>{filterError || note}</p>}
              <div className="min-h-0 flex-1 overflow-auto">
                {listView === 'frames' && <DataTable dense columns={COLUMNS} rows={matches.slice(at * PAGE, (at + 1) * PAGE)} rowKey="id" selectedKey={selectedId} onRowClick={openFrame} empty="No frame matches the filter" />}
                {listView === 'networks' && <Networks frames={matches} />}
                {listView === 'protocols' && (
                  <DataTable dense rowKey="protocol" rows={protocolCounts(matches)} columns={[{ key: 'protocol', label: 'Protocol' }, { key: 'frames', label: 'Frames', align: 'right' }, { key: 'bytes', label: 'Bytes', align: 'right' }]} />
                )}
              </div>
            </section>

            {frame && detail ? (
              <div className="flex flex-col gap-2 @md:min-h-0 @md:flex-1 @lg:flex-row">
                <section className={`${PANE} h-72 @md:h-auto @md:flex-1 @md:basis-0`} aria-label="Dissection">
                  <div className={BAR}>
                    <span className={HEAD}>Frame {frame.id}</span>
                    <span className="text-slate-300">{frame.length} B{frame.length > frame.raw.length ? ` (${frame.raw.length} captured)` : ''}</span>
                    <label className="ml-auto flex items-center gap-1 text-slate-300">
                      Decode as
                      <select aria-label="Decode as" value={frame.link} onChange={(e) => decodeAs(e.target.value)} className={INPUT}>
                        {LINKS.map(([id, label]) => <option key={id} value={id}>{id === 'auto' ? 'Auto detect' : label}</option>)}
                      </select>
                    </label>
                  </div>
                  <DissectionTree tree={detail.tree} selectedId={nodeId} onSelect={selectNode} resetKey={frame.id} />
                </section>
                <div className="flex flex-col gap-2 @md:min-h-0 @md:flex-1 @md:basis-0 @lg:w-[33rem] @lg:flex-none @lg:basis-auto">
                  <section className={`${PANE} h-48 @md:h-auto @md:flex-[2] @md:basis-0`}>
                    <HexPane bytes={frame.raw} selection={selection} onPick={pickByte} />
                  </section>
                  <section className={`${PANE} h-64 @md:h-auto @md:flex-[3] @md:basis-0`}>
                    <Inspector bytes={frame.raw} checks={detail.checks} selection={selection} onSelectRange={selectRange} />
                  </section>
                </div>
              </div>
            ) : <p className="text-slate-300">Select a frame to dissect it.</p>}
          </>
        )}
      </div>
    </div>
  );
}
