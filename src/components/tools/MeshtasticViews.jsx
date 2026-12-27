/** Panes of the Meshtastic client: nodes, messages, map, channels, packets, config, logs. */
import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { Download, Lock, MapPin, MessageSquare, Send, Trash2 } from 'lucide-react';
import { DataTable, EmptyState, ToolbarButton, SplitPane } from '../common/product';
import { BROADCAST_NUM, TEXT_PAYLOAD_LIMIT, configJson, deviceRoleName, nodeIdFromNum } from '../../utils/meshtastic.js';
import {
  compassPoint, conversationKey, filterSortNodes, formatDistance, keyLabel, loraSummary, niceStep,
  presetChannelName, projectNodes,
} from '../../utils/meshtastic/view.js';

const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-teal-400 disabled:opacity-50';
const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
const PANE = 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80';
const HEAD = 'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 bg-slate-900 px-2 py-1';

export const fmtTime = (ms) => new Date(ms).toTimeString().split(' ')[0];

export function formatDuration(secs) {
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
  return `${Math.floor(secs / 86400)}d`;
}
export const formatAge = (secs) => (secs === null || secs === undefined ? '—' : `${formatDuration(secs)} ago`);

export function formatBattery(level) {
  if (level === undefined || level === null) return '—';
  // Meshtastic reports values above 100 when the node is on external power.
  if (level > 100) return 'external power';
  return `${level}%`;
}

const pct = (v) => (v === undefined || v === null ? '—' : `${Number(v).toFixed(1)}%`);
const db = (v) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(1)} dB`);

export function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// One colour per node number. Static strings so Tailwind emits them.
const HUES = ['text-teal-300', 'text-amber-300', 'text-sky-300', 'text-rose-300', 'text-violet-300', 'text-emerald-300', 'text-orange-300', 'text-pink-300'];
const hueOf = (num) => HUES[(num ^ (num >>> 8)) % HUES.length];
const HEX = 'M0 -15 L13 -7.5 L13 7.5 L0 15 L-13 7.5 L-13 -7.5 Z';

/** The node's badge: a hexagon in its colour; routers carry a mast on top. */
export function NodeGlyph({ node, size = 28 }) {
  return (
    <svg viewBox="-17 -20 34 37" width={size} height={size} aria-hidden="true" className={`shrink-0 ${hueOf(node.num)}`}>
      <path d={HEX} fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth={node.isMe ? 3 : 1.5} />
      {String(node.role || '').startsWith('ROUTER') && <path d="M0 -15 V-20 M-4 -19 H4" stroke="currentColor" strokeWidth="2" />}
      <text textAnchor="middle" y="4" fontSize="10" fontWeight="700" fill="currentColor">{(node.shortName || node.id.slice(-4)).slice(0, 4)}</text>
    </svg>
  );
}

function Signal({ snr }) {
  if (snr === null || snr === undefined) return <span className="text-slate-400">—</span>;
  const bars = snr >= 5 ? 4 : snr >= -3 ? 3 : snr >= -10 ? 2 : 1;
  const hue = bars >= 3 ? 'bg-emerald-400' : bars === 2 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className="inline-flex h-3 items-end gap-px">
        {['h-1', 'h-1.5', 'h-2.5', 'h-3'].map((h, i) => <span key={h} className={`w-1 ${h} ${i < bars ? hue : 'bg-slate-700'}`} />)}
      </span>
      <span className="tabular-nums text-slate-100">{db(snr)}</span>
    </span>
  );
}

function Battery({ level }) {
  if (level === null || level === undefined) return <span className="text-slate-400">—</span>;
  if (level > 100) return <span className="whitespace-nowrap text-sky-300">external power</span>;
  const hue = level > 50 ? 'bg-emerald-400' : level > 20 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2 w-8 rounded-sm border border-slate-600"><span className={`block h-full ${hue}`} style={{ width: `${level}%` }} /></span>
      <span className="tabular-nums text-slate-100">{level}%</span>
    </span>
  );
}

const hopsText = (n) => (n.isMe ? 'self' : n.hopsAway === null || n.hopsAway === undefined ? '—' : n.hopsAway === 0 ? 'direct' : String(n.hopsAway));

function Fact({ label, children }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-800/70 py-0.5">
      <dt className="text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-right text-slate-100">{children}</dd>
    </div>
  );
}

function NodeDetail({ node, onMessage, onShowMap }) {
  return (
    <aside aria-label="Node details" className={PANE}>
      <div className={HEAD}><h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Node details</h3></div>
      {!node ? <p className="p-3 text-slate-300">Select a node to see its details.</p> : (
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <div className="mb-2 flex items-center gap-3">
            <NodeGlyph node={node} size={52} />
            <div className="min-w-0">
              <div className="break-words text-sm font-bold text-slate-50">{node.longName || '(no name yet)'}</div>
              <div className="text-teal-300">{node.id}{node.isMe ? ' · this device' : ''}</div>
            </div>
          </div>
          <dl>
            <Fact label="Hardware">{node.hwModel !== undefined ? node.hwName : '—'}</Fact>
            <Fact label="Role">{node.role || '—'}</Fact>
            <Fact label="Last heard">{formatAge(node.ageSecs)}</Fact>
            <Fact label="Hops">{hopsText(node)}{node.viaMqtt ? ' (via MQTT)' : ''}</Fact>
            <Fact label="SNR">{db(node.snr)}</Fact>
            <Fact label="Battery">{formatBattery(node.battery)}{node.voltage !== null ? ` · ${node.voltage.toFixed(2)} V` : ''}</Fact>
            <Fact label="Position">{node.position ? `${node.position.lat.toFixed(5)}, ${node.position.lon.toFixed(5)}` : '—'}</Fact>
            <Fact label="Altitude">{node.position?.altitude !== null && node.position ? `${node.position.altitude} m` : '—'}</Fact>
            <Fact label="From me">{node.distance !== null ? `${formatDistance(node.distance)} ${compassPoint(node.bearing)} (${Math.round(node.bearing)}°)` : '—'}</Fact>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            {!node.isMe && <ToolbarButton icon={MessageSquare} label="Message" onClick={() => onMessage(node.num)} />}
            {node.position && <ToolbarButton icon={MapPin} label="Show on map" onClick={() => onShowMap(node.num)} />}
          </div>
        </div>
      )}
    </aside>
  );
}

export function NodesView({ nodes, selected, onSelect, query, onQuery, sort, onSort, onExport, onMessage, onShowMap, empty }) {
  if (nodes.length === 0) {
    return <EmptyState title="No nodes yet" body="Plug a Meshtastic radio into USB, then Connect & sync to read its node database. Or load the sample device to look around." action={empty} />;
  }
  const rows = filterSortNodes(nodes, query, sort);
  const sorter = (key, text) => (
    <button type="button" onClick={() => onSort(key)} aria-pressed={sort === key} className={`font-bold uppercase ${sort === key ? 'text-teal-300' : 'hover:text-slate-50'}`}>
      {text}{sort === key ? ' ▾' : ''}
    </button>
  );
  const columns = [
    { key: 'short', label: 'Node', render: (n) => <NodeGlyph node={n} /> },
    {
      key: 'name', label: sorter('name', 'Name'), render: (n) => (
        <span className="block min-w-[9rem]">
          <span className="font-bold text-slate-50">{n.longName || '(no name yet)'}</span>
          {n.isMe && <span className="ml-1 rounded bg-teal-500/20 px-1 text-[10px] font-bold text-teal-300">ME</span>}
          <span className="block text-slate-400">{n.id}</span>
        </span>
      ),
    },
    { key: 'heard', label: sorter('heard', 'Heard'), render: (n) => <span className="whitespace-nowrap">{formatAge(n.ageSecs)}</span> },
    { key: 'snr', label: sorter('snr', 'SNR'), render: (n) => <Signal snr={n.snr} /> },
    { key: 'hops', label: sorter('hops', 'Hops'), render: hopsText },
    { key: 'batt', label: sorter('battery', 'Battery'), render: (n) => <Battery level={n.battery} /> },
    { key: 'dist', label: sorter('distance', 'Distance'), align: 'right', render: (n) => <span className="whitespace-nowrap">{n.isMe ? '—' : formatDistance(n.distance)}</span> },
  ];
  return (
    <SplitPane
      initial={0.72}
      min={230}
      left={(
        <section aria-label="Node list" className={`${PANE} min-h-[16rem]`}>
          <div className={HEAD}>
            <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Filter by name, id, hardware, role" aria-label="Filter nodes" className={`${FIELD} w-64 max-w-full`} />
            <span className="text-slate-300">{rows.length} of {nodes.length}</span>
            <span className="ml-auto"><ToolbarButton icon={Download} label="Export nodes (JSON)" onClick={onExport} /></span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <DataTable dense columns={columns} rows={rows} rowKey="num" selectedKey={selected} onRowClick={(n) => onSelect(n.num)} empty="No node matches the filter." />
          </div>
        </section>
      )}
      right={<NodeDetail node={nodes.find((n) => n.num === selected) || null} onMessage={onMessage} onShowMap={onShowMap} />}
    />
  );
}

const STATUS_STYLE = { sent: 'text-amber-300', acked: 'text-emerald-300', failed: 'text-rose-300' };

export function MessagesView({
  session, conversations, activeKey, onOpen, peers, channels, target, setTarget, channelIndex, setChannelIndex,
  draft, setDraft, onSend, canSend, sendReason,
}) {
  const channelName = (index) => {
    const c = channels.find((x) => x.index === index);
    return c?.name || (c?.role === 1 || index === 0 ? presetChannelName(session.config.lora) || 'Primary' : `Channel ${index}`);
  };
  const peerName = (num) => session.nodes.get(num)?.user?.long_name || nodeIdFromNum(num);
  const thread = session.messages.filter((m) => conversationKey(m) === activeKey);
  const bytes = new TextEncoder().encode(draft).length;
  const channelOptions = channels.filter((c) => c.role !== 0);
  const end = useRef(null);
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [activeKey, thread.length]);

  return (
    <SplitPane
      initial={0.28}
      min={190}
      left={(
        <nav aria-label="Conversations" className={PANE}>
          <div className={HEAD}><h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Threads</h3></div>
          <div className="max-h-44 min-h-0 flex-1 overflow-auto @md:max-h-none">
            {conversations.map((c) => (
              <button key={c.key} type="button" aria-pressed={c.key === activeKey} onClick={() => onOpen(c)} className={`flex w-full items-center gap-2 border-b border-slate-800/70 px-2 py-1.5 text-left ${c.key === activeKey ? 'bg-teal-500/15' : 'hover:bg-slate-800/60'}`}>
                <span aria-hidden="true" className="w-4 text-center font-bold text-teal-300">{c.direct ? '@' : '#'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-slate-100">{c.direct ? peerName(c.ref) : channelName(c.ref)}</span>
                  <span className="block truncate text-slate-400">{c.last ? c.last.text : c.direct ? 'direct message' : `channel ${c.ref}`}</span>
                </span>
                {c.unread > 0 && <span aria-label={`${c.unread} unread`} className="rounded-full bg-teal-400 px-1.5 text-xs font-bold text-slate-950">{c.unread}</span>}
              </button>
            ))}
          </div>
          <label className="flex shrink-0 flex-col gap-1 border-t border-slate-800 p-2">
            <span className={LABEL}>Send to</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
              <option value="broadcast">Broadcast on channel</option>
              {peers.map((p) => <option key={p.num} value={String(p.num)}>{p.longName || p.id} ({p.id})</option>)}
            </select>
            {target === 'broadcast' && (
              <select aria-label="Channel" value={channelIndex} onChange={(e) => setChannelIndex(Number(e.target.value))} className={FIELD}>
                {(channelOptions.length ? channelOptions : [{ index: 0 }]).map((c) => <option key={c.index} value={c.index}>Channel {c.index} {channelName(c.index)}</option>)}
              </select>
            )}
          </label>
        </nav>
      )}
      right={(
        <section aria-label="Message thread" className={`${PANE} min-h-[18rem]`}>
          <div className={HEAD}>
            <h3 className="text-sm font-bold text-slate-50">{target === 'broadcast' ? `# ${channelName(channelIndex)}` : `@ ${peerName(Number(target))}`}</h3>
            <span className="text-slate-400">{target === 'broadcast' ? `broadcast on channel ${channelIndex}` : `direct message, sent with channel ${channelIndex}`}</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
            {thread.length === 0 && <p className="m-auto text-slate-300">No text messages in this thread yet.</p>}
            {thread.map((m) => {
              const mine = m.direction === 'out';
              return (
                <div key={`${m.id}-${m.from}-${m.direction}-${m.time}`} className={`flex max-w-[85%] flex-col ${mine ? 'items-end self-end' : 'items-start self-start'}`}>
                  <div className="text-slate-400">
                    <b className={mine ? 'text-teal-300' : hueOf(m.from)}>{mine ? 'you' : peerName(m.from)}</b> · {fmtTime(m.time)}
                    {m.snr !== null && !mine ? ` · SNR ${Number(m.snr).toFixed(1)}` : ''}
                  </div>
                  <div className={`whitespace-pre-wrap break-words rounded-lg border px-3 py-1.5 text-sm text-slate-50 ${mine ? 'border-teal-500/40 bg-teal-500/15' : 'border-slate-700 bg-slate-900'}`}>{m.text}</div>
                  {mine && (
                    <div className={`font-bold ${STATUS_STYLE[m.status] || 'text-slate-300'}`}>
                      {m.status}{m.error ? ` (${m.error})` : ''}
                      {m.status === 'acked' && m.direct && m.ackFrom === session.myNum ? ' by your radio only: relayed, not confirmed by the recipient' : ''}
                    </div>
                  )}
                </div>
              );
            })}
            <span ref={end} />
          </div>
          <div className="shrink-0 border-t border-slate-800 bg-slate-900 p-2">
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(); } }}
                rows={2}
                aria-label="Message"
                placeholder="Message (Enter sends, Shift+Enter for a new line)"
                className={`${FIELD} min-w-0 flex-1 resize-none`}
              />
              <ToolbarButton variant="primary" icon={Send} label="Send" onClick={onSend} disabled={!draft.trim() || !canSend} title={sendReason} />
            </div>
            <div className={`mt-1 ${bytes > TEXT_PAYLOAD_LIMIT ? 'font-bold text-amber-300' : 'text-slate-400'}`}>
              {bytes} / {TEXT_PAYLOAD_LIMIT} bytes{bytes > TEXT_PAYLOAD_LIMIT ? ': longer than one mesh packet, the radio is likely to reject it' : ''}
              {sendReason ? <span className="text-amber-300"> · {sendReason}</span> : ''}
            </div>
          </div>
        </section>
      )}
    />
  );
}

/** Leaflet map of nodes with a GPS fix. Leaflet is imported only when this mode mounts. */
function TileMap({ positioned }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const layerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const L = (await import('leaflet')).default;
        if (cancelled || !containerRef.current) return;
        const map = L.map(containerRef.current, { worldCopyJump: true }).setView([20, 0], 2);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        mapRef.current = map;
        leafletRef.current = L;
        layerRef.current = L.layerGroup().addTo(map);
        setReady(true);
      } catch (err) {
        if (!cancelled) setMapError(err?.message || 'Map failed to load');
      }
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) mapRef.current.remove();
      mapRef.current = null;
      leafletRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // The view refits only when a position changes, not on every re-render, so that
  // panning and zooming are left alone while packets arrive.
  const fixes = JSON.stringify(positioned.map((n) => [n.position.lat, n.position.lon, n.longName, n.id, n.isMe]));
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    const L = leafletRef.current;
    if (!ready || !map || !layer || !L) return;
    layer.clearLayers();
    const points = [];
    for (const n of positioned) {
      const { lat, lon } = n.position;
      points.push([lat, lon]);
      L.circleMarker([lat, lon], { radius: 6, color: n.isMe ? '#22d3ee' : '#34d399', weight: 2, fillOpacity: 0.5 })
        .bindTooltip(`${n.longName || n.id} (${n.id})`)
        .addTo(layer);
    }
    if (points.length) map.fitBounds(points, { maxZoom: 12, padding: [20, 20] });
    // `fixes` stands for the parts of `positioned` that are drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fixes]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {mapError && <div role="alert" className="p-2 text-rose-300">{mapError}</div>}
      <div ref={containerRef} className="isolate min-h-[18rem] w-full flex-1" />
    </div>
  );
}

/** Two ways to draw the positions. The tile map is opt-in and never used for the sample. */
export function MapView({ nodes, selected, onSelect, sample }) {
  const [mode, setMode] = useState('plot');
  const tiles = !sample && mode === 'tiles';
  const box = useRef(null);
  const [size, setSize] = useState({ w: 800, h: 460 });
  const placed = nodes.filter((n) => n.position);
  const has = placed.length > 0 && !tiles;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [has]);

  const modes = (
    <div className={HEAD}>
      <div role="group" aria-label="Map mode" className="flex gap-1">
        <ToolbarButton label="Plot" active={!tiles} onClick={() => setMode('plot')} />
        <ToolbarButton label="Map" active={tiles} onClick={() => setMode('tiles')} disabled={sample} title={sample ? 'The sample mesh stays on the plot: no network requests' : 'OpenStreetMap tiles'} />
      </div>
      <span className={tiles ? 'font-bold text-amber-300' : 'text-slate-300'}>Map loads tiles from OpenStreetMap, so it sends the viewed area to that server.</span>
    </div>
  );
  if (tiles) {
    return (
      <section aria-label="Node map" className={`${PANE} min-h-[22rem]`}>
        {modes}
        <TileMap positioned={placed} />
        <div className="border-t border-slate-800 px-2 py-1 text-slate-300">
          {placed.length} node{placed.length === 1 ? '' : 's'} with a GPS fix. Nodes without a fix are not plotted.
        </div>
      </section>
    );
  }
  if (!has) {
    return (
      <section aria-label="Node map" className={`${PANE} min-h-[22rem]`}>
        {modes}
        <EmptyState icon={MapPin} title="No positions to plot" body="Nodes appear here once the radio reports a GPS or fixed position for them. The plot downloads no map tiles." />
      </section>
    );
  }

  // My node first, so it is the projection's reference point.
  const ordered = [...placed].sort((a, b) => b.isMe - a.isMe);
  const { points, metresPerPixel } = projectNodes(ordered, size.w, size.h);
  const step = niceStep(metresPerPixel * 120);
  const gap = step / metresPerPixel;
  const me = points.find((p) => p.node.isMe);
  const sel = points.find((p) => p.node.num === selected);
  const lines = (length) => Array.from({ length: Math.ceil(length / gap) + 1 }, (_, i) => i * gap);
  return (
    <section aria-label="Node map" className={`${PANE} min-h-[22rem]`}>
      {modes}
      <div className={HEAD}>
        <span className="font-bold text-slate-100">{placed.length} node{placed.length === 1 ? '' : 's'} with a position</span>
        <span className="text-slate-300">{nodes.length - placed.length} without · grid {formatDistance(step)} · plotted from positions only, no map tiles</span>
        {sel && me && sel !== me && sel.node.distance !== null && (
          <span className="ml-auto font-bold text-teal-300">{sel.node.longName || sel.node.id}: {formatDistance(sel.node.distance)} {compassPoint(sel.node.bearing)}</span>
        )}
      </div>
      <div ref={box} className="relative min-h-0 flex-1">
        <svg viewBox={`0 0 ${size.w} ${size.h}`} className="absolute inset-0 h-full w-full" role="img" aria-label="Node positions, north up">
          <g stroke="currentColor" className="text-slate-800">
            {lines(size.w).map((x) => <line key={`x${x}`} x1={x} x2={x} y1="0" y2={size.h} />)}
            {lines(size.h).map((y) => <line key={`y${y}`} y1={y} y2={y} x1="0" x2={size.w} />)}
          </g>
          {me && sel && sel !== me && <line x1={me.x} y1={me.y} x2={sel.x} y2={sel.y} stroke="currentColor" strokeWidth="2" strokeDasharray="6 4" className="text-teal-300" />}
          {points.map((p) => (
            <g key={p.node.num} transform={`translate(${p.x} ${p.y})`} className={`cursor-pointer ${hueOf(p.node.num)}`} onClick={() => onSelect(p.node.num)}>
              <title>{`${p.node.longName || p.node.id} (${p.node.id})`}</title>
              {p.node.num === selected && <circle r="22" fill="none" stroke="currentColor" strokeWidth="2" />}
              <path d={HEX} className="fill-slate-950" />
              <path d={HEX} fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={p.node.isMe ? 3 : 1.5} />
              <text textAnchor="middle" y="4" fontSize="10" fontWeight="700" fill="currentColor">{(p.node.shortName || p.node.id.slice(-4)).slice(0, 4)}</text>
              <text textAnchor="middle" y="30" fontSize="12" strokeWidth="4" paintOrder="stroke" className="fill-slate-200 stroke-slate-950">{p.node.isMe ? 'you' : formatDistance(p.node.distance)}</text>
            </g>
          ))}
          <g className="text-slate-200" stroke="currentColor" fill="currentColor">
            <path d={`M16 ${size.h - 16} h${gap} M16 ${size.h - 22} v12 M${16 + gap} ${size.h - 22} v12`} strokeWidth="2" fill="none" />
            <text x={16 + gap / 2} y={size.h - 24} textAnchor="middle" fontSize="12" stroke="none">{formatDistance(step)}</text>
            <path d={`M${size.w - 24} 40 v-22 m-6 8 l6 -8 6 8`} strokeWidth="2" fill="none" />
            <text x={size.w - 24} y="56" textAnchor="middle" fontSize="12" stroke="none">N</text>
          </g>
        </svg>
      </div>
    </section>
  );
}

const ROLES = ['DISABLED', 'PRIMARY', 'SECONDARY'];

export function ChannelsView({ channels, lora }) {
  if (channels.length === 0) return <EmptyState title="No channels received yet" body="Channels arrive with the config sync." />;
  const columns = [
    { key: 'index', label: '#', render: (c) => <b className="text-teal-300">{c.index}</b> },
    { key: 'name', label: 'Name', render: (c) => <span className="font-bold text-slate-50">{c.name || (c.role === 1 ? `${presetChannelName(lora) || 'Primary'} (default primary)` : '—')}</span> },
    { key: 'role', label: 'Role', render: (c) => ROLES[c.role] || c.role },
    { key: 'key', label: 'Key', render: (c) => <span className="inline-flex items-center gap-1 whitespace-nowrap"><Lock aria-hidden="true" className="h-3 w-3 text-slate-400" />{keyLabel(c.pskBytes)}</span> },
    { key: 'up', label: 'Uplink', render: (c) => (c.uplink ? 'yes' : 'no') },
    { key: 'down', label: 'Downlink', render: (c) => (c.downlink ? 'yes' : 'no') },
    { key: 'prec', label: 'Position bits', align: 'right', render: (c) => c.positionPrecision ?? '—' },
  ];
  return (
    <section aria-label="Channel list" className={PANE}>
      <div className={HEAD}><span className="text-slate-300">Keys are always masked. Only their length is read; key bytes are never shown, logged or exported.</span></div>
      <div className="min-h-0 flex-1 overflow-auto"><DataTable columns={columns} rows={channels} rowKey="index" /></div>
    </section>
  );
}

export function PacketsView({ session, onExport, onClear }) {
  const [port, setPort] = useState('all');
  const ports = [...new Set(session.packets.map((p) => p.port))].sort();
  const shown = session.packets.filter((p) => port === 'all' || p.port === port).slice(-400).reverse();
  if (session.packets.length === 0) return <EmptyState title="No packets yet" body="Every mesh packet the radio hands to the serial port is listed here, newest first." />;
  const name = (num) => (num === BROADCAST_NUM ? 'all' : session.nodes.get(num)?.user?.short_name || nodeIdFromNum(num));
  const nowrap = (v) => <span className="whitespace-nowrap">{v}</span>;
  const columns = [
    { key: 'n', label: '#', align: 'right' },
    { key: 'time', label: 'Time', render: (p) => fmtTime(p.time) },
    { key: 'from', label: 'From', render: (p) => <b className={hueOf(p.from)}>{name(p.from)}</b> },
    { key: 'to', label: 'To', render: (p) => name(p.to) },
    { key: 'port', label: 'Port', render: (p) => <span className={p.port === 'ENCRYPTED' ? 'text-amber-300' : 'text-teal-300'}>{p.port.replace(/_APP$/, '')}</span> },
    { key: 'ch', label: 'Ch', align: 'right', render: (p) => p.channel },
    { key: 'snr', label: 'SNR', align: 'right', render: (p) => (p.snr === null ? '—' : p.snr.toFixed(1)) },
    { key: 'rssi', label: 'RSSI', align: 'right', render: (p) => p.rssi ?? '—' },
    { key: 'hops', label: 'Hops', align: 'right', render: (p) => p.hops ?? '—' },
    { key: 'bytes', label: 'Bytes', align: 'right' },
    { key: 'info', label: 'Decoded', render: (p) => nowrap(p.info) },
  ];
  return (
    <section aria-label="Packet log" className={PANE}>
      <div className={HEAD}>
        <label className="flex items-center gap-1.5"><span className={LABEL}>Port</span>
          <select value={port} onChange={(e) => setPort(e.target.value)} className={FIELD}>
            <option value="all">All ports</option>
            {ports.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <span className="text-slate-300">{shown.length} of {session.packets.length} packets</span>
        <span className="ml-auto flex gap-1">
          <ToolbarButton icon={Download} label="Export CSV" onClick={() => onExport(session.packets)} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto"><DataTable dense columns={columns} rows={shown} rowKey="n" /></div>
    </section>
  );
}

export function TelemetryView({ session, nodes }) {
  const rows = nodes.filter((n) => n.deviceMetrics || session.telemetry.has(n.num))
    .map((n) => ({ ...n, rec: session.telemetry.get(n.num) }))
    .map((n) => ({ ...n, m: n.rec?.metrics || n.deviceMetrics || {} }));
  if (rows.length === 0) return <EmptyState title="No device telemetry yet" body="Nodes publish device metrics periodically." />;
  const meter = (v) => (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2 w-16 rounded-sm bg-slate-800"><span className="block h-full bg-teal-400" style={{ width: `${Math.min(100, (v || 0) * 4)}%` }} /></span>
      {pct(v)}
    </span>
  );
  const columns = [
    { key: 'node', label: 'Node', render: (n) => <span className="whitespace-nowrap font-bold text-slate-50">{n.longName || n.id}</span> },
    { key: 'batt', label: 'Battery', render: (n) => <Battery level={n.m.battery_level} /> },
    { key: 'volt', label: 'Voltage', align: 'right', render: (n) => (n.m.voltage !== undefined ? `${Number(n.m.voltage).toFixed(2)} V` : '—') },
    { key: 'cu', label: 'Channel util', render: (n) => meter(n.m.channel_utilization) },
    { key: 'au', label: 'Air util TX', render: (n) => meter(n.m.air_util_tx) },
    { key: 'up', label: 'Uptime', align: 'right', render: (n) => (n.m.uptime_seconds !== undefined ? formatDuration(n.m.uptime_seconds) : '—') },
    { key: 'src', label: 'Source', render: (n) => <span className="whitespace-nowrap text-slate-300">{n.rec ? `telemetry ${fmtTime(n.rec.receivedAt)}` : 'node info'}</span> },
  ];
  return (
    <section aria-label="Telemetry" className={PANE}>
      <div className="min-h-0 flex-1 overflow-auto"><DataTable columns={columns} rows={rows} rowKey="num" /></div>
    </section>
  );
}

export function ConfigView({ session }) {
  const [raw, setRaw] = useState(false);
  const count = Object.keys(session.config).length + Object.keys(session.moduleConfig).length;
  if (count === 0) return <EmptyState title="No config received yet" body="Device and radio settings arrive with the config sync. This tool reads them and does not write them." />;
  const json = configJson(session);
  const lora = loraSummary(session.config.lora);
  const named = (key, value) => (key === 'region' ? lora.region : key === 'modem_preset' ? lora.preset : key === 'role' ? deviceRoleName(value) : String(value));
  const sections = [...Object.entries(json.config), ...Object.entries(json.moduleConfig)];
  return (
    <section aria-label="Config (read-only)" className={PANE}>
      <div className={HEAD}>
        <span className="font-bold text-slate-100">Config (read-only)</span>
        {session.config.lora && <span className="text-teal-300">{lora.region} · {lora.preset}</span>}
        <span className="text-slate-300">Passwords and PINs are redacted; key sections are not decoded.</span>
        <span className="ml-auto"><ToolbarButton label={raw ? 'Summary' : 'Raw JSON'} onClick={() => setRaw((v) => !v)} /></span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {raw ? <pre className="text-xs text-slate-100">{JSON.stringify(json, null, 2)}</pre> : (
          <div className="gap-6 @2xl:columns-2 @6xl:columns-3">
            {sections.map(([name, values]) => (
              <div key={name} className="mb-4 break-inside-avoid">
                <h4 className="border-b border-teal-500/40 pb-0.5 font-bold uppercase tracking-wider text-teal-300">{name === 'lora' ? 'LoRa radio' : name}</h4>
                <dl>{Object.entries(values).filter(([k]) => k !== '_unknown').map(([k, v]) => <Fact key={k} label={k.replace(/_/g, ' ')}>{named(k, v)}</Fact>)}</dl>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function LogView({ session, onClear }) {
  if (session.logs.length === 0) return <EmptyState title="No device output yet" body="Debug text the firmware prints on the serial port and its log records appear here." />;
  return (
    <section aria-label="Device log" className={PANE}>
      <div className={HEAD}>
        <span className="text-slate-300">{session.logs.length} entries: device console text and decoded log records.</span>
        <span className="ml-auto"><ToolbarButton icon={Trash2} label="Clear" onClick={onClear} /></span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {session.logs.slice(-400).map((l, i) => (
          <div key={i} className={l.kind === 'sys' ? 'text-amber-300' : 'text-slate-100'}>
            <span className="text-slate-400">{fmtTime(l.time)} </span>
            {l.source ? <span className="text-teal-300">[{l.source}] </span> : null}
            {l.text}
          </div>
        ))}
      </div>
    </section>
  );
}
