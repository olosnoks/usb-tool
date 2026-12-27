// The analyser screen of USB Protocol RE: display-filter bar and virtualised packet list on top, decoded
// detail tree and hex pane below. Only the visible rows are rendered, so 100k+ transfers stay smooth.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FilterX } from 'lucide-react';
import { SplitPane, ToolbarButton } from '../../common/product';
import { XFER_NAMES } from '../../../utils/usbrea/model';
import { hex } from '../../../utils/usbrea/bytes';
import { ascii, find_descriptors } from '../../../utils/usbrea/setupDecode';
import { addr, detail_tree, frame_notes, hex_filter_error, packet_bytes, packet_info, to_csv } from '../../../utils/usbrea/analyserView';
import { download, field, ROLE } from './ui';

const ROW_H = 22;
const COLS = 'grid-cols-[48px_66px_minmax(0,1fr)] @md:grid-cols-[52px_78px_118px_74px_44px_minmax(0,1fr)]';
const EMPTY_FILTER = { device: '', endpoint: '', direction: '', type: '', hex: '', show: '' };

export function hexdump(data) {
  const lines = [];
  for (let o = 0; o < data.length; o += 16) {
    const chunk = data.subarray(o, o + 16);
    lines.push(`${o.toString(16).padStart(4, '0')}  ${hex(chunk, ' ').padEnd(47)}  ${ascii(chunk, 16)}`);
  }
  return lines.join('\n') || '(no data)';
}

/** Filter transfers; exported for tests. `f` = { device, endpoint, direction, type, hex, frames? (Set) }. */
export function filter_transfers(transfers, f) {
  const needle = (f.hex || '').toLowerCase().replace(/[^0-9a-f]/g, '');
  const ep = f.endpoint === '' || f.endpoint == null ? null : Number(f.endpoint);
  return transfers.filter((t) => {
    if (f.frames && !f.frames.has(t.frame)) return false;
    if (f.device !== '' && f.device != null && t.device !== Number(f.device)) return false;
    if (ep !== null && (t.endpoint & 0x7f) !== ep) return false;
    if (f.direction === 'in' && !t.is_in) return false;
    if (f.direction === 'out' && !t.is_out) return false;
    if (f.type !== '' && f.type != null && t.xfer_type !== Number(f.type)) return false;
    if (needle && !hex(t.data).includes(needle) && !(t.setup && hex(t.setup).includes(needle))) return false;
    return true;
  });
}

function TreeNode({ n, depth, open, toggle, selected, select }) {
  const kids = n.children?.length;
  const isOpen = open[n.id] ?? depth === 0;
  return (
    <li role="treeitem" aria-expanded={kids ? isOpen : undefined} aria-selected={selected === n.id}>
      <div
        className={`flex cursor-pointer items-start gap-1 py-0.5 pr-2 ${selected === n.id ? 'bg-indigo-500/25' : 'hover:bg-slate-800/70'}`}
        style={{ paddingLeft: 4 + depth * 14 }}
        onClick={() => { select(n.id); if (kids) toggle(n.id, !isOpen); }}
      >
        <span className="mt-0.5 w-3.5 shrink-0 text-slate-300">
          {kids ? (isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />) : null}
        </span>
        <span className="min-w-0 break-words">
          <span className={depth === 0 ? 'font-bold text-slate-100' : 'text-slate-300'}>{n.label}</span>
          {n.value && <span className={n.kind ? `ml-2 rounded px-1 ${ROLE[n.kind] || ''}` : 'ml-2 text-slate-100'}>{n.value}</span>}
        </span>
      </div>
      {kids && isOpen ? (
        <ul role="group">
          {n.children.map((c) => <TreeNode key={c.id} n={c} depth={depth + 1} open={open} toggle={toggle} selected={selected} select={select} />)}
        </ul>
      ) : null}
    </li>
  );
}

const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children || [])]);

function HexPane({ bytes, setupLength, leaves, highlight, onPick }) {
  const roles = [];
  for (const n of leaves) if (n.kind && n.range) for (let i = n.range[0]; i < n.range[1]; i++) roles[i] = n.kind;
  const rows = [];
  for (let o = 0; o < Math.min(bytes.length, 4096); o += 16) rows.push(o);
  const lit = (i) => highlight && i >= highlight[0] && i < highlight[1];
  const look = (i) => (lit(i) ? 'bg-indigo-400 text-slate-950' : ROLE[roles[i]] || (i < setupLength ? 'text-indigo-300' : 'text-slate-100'));
  return (
    <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-xs leading-5" data-testid="hex-pane">
      {rows.map((o) => {
        const chunk = Array.from(bytes.subarray(o, o + 16));
        return (
          <div key={o} className="flex gap-3 whitespace-pre">
            <span className="text-slate-400">{o.toString(16).padStart(4, '0')}</span>
            <span className="flex">
              {chunk.map((b, i) => (
                <button key={i} type="button" tabIndex={-1} onClick={() => onPick(o + i)} className={`w-[2.6ch] rounded-sm text-center ${look(o + i)} ${i === 8 ? 'ml-[1ch]' : ''}`}>
                  {b.toString(16).padStart(2, '0')}
                </button>
              ))}
            </span>
            <span className="flex">
              {chunk.map((b, i) => <span key={i} className={lit(o + i) ? 'bg-indigo-400 text-slate-950' : 'text-slate-300'}>{b >= 32 && b < 127 ? String.fromCharCode(b) : '.'}</span>)}
            </span>
          </div>
        );
      })}
      {!bytes.length && <div className="text-slate-300">This packet carries no bytes.</div>}
      {bytes.length > 4096 && <div className="text-slate-300">First 4096 of {bytes.length.toLocaleString()} bytes shown.</div>}
    </div>
  );
}

const paneTitle = 'shrink-0 border-b border-slate-800 bg-slate-900 px-2 py-1 text-xs font-bold uppercase tracking-wider text-slate-300';

export default function PacketBrowser({ transfers, ids, notes = null, names = {}, baseName = 'capture', selected, onSelect }) {
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(340);
  const [own, setOwn] = useState(null);
  const [node, setNode] = useState(null);
  const [open, setOpen] = useState({});
  const list = useRef(null);
  const sel = selected !== undefined ? selected : own;
  const select = (frame) => { setOwn(frame); setNode(null); onSelect?.(frame); };

  const t0 = useMemo(() => {
    let m = Infinity;
    for (const t of transfers) if (t.ts < m) m = t.ts;
    return Number.isFinite(m) ? m : 0;
  }, [transfers]);
  const devices = useMemo(() => [...new Set(transfers.map((t) => t.device))].sort((a, b) => a - b), [transfers]);
  const marks = useMemo(() => frame_notes(notes), [notes]);
  const commandNames = notes ? notes.commands.map((c) => c.name) : [];
  const rows = useMemo(() => {
    let frames = null;
    if (flt.show === 'marked') frames = new Set(marks.keys());
    else if (flt.show) frames = new Set(notes?.commands.find((c) => c.name === flt.show)?.frames ?? []);
    return filter_transfers(transfers, { ...flt, frames });
  }, [transfers, flt, marks, notes]);
  const descriptors = useMemo(() => new Map(find_descriptors(transfers).map((d) => [d.frame, d])), [transfers]);
  const idOf = (d) => {
    const i = ids instanceof Map ? ids.get(d) : ids?.[d];
    return i && i[0] != null ? `${i[0].toString(16).padStart(4, '0')}:${i[1].toString(16).padStart(4, '0')}` : null;
  };

  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight || 340));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // like Wireshark: when the filter hides the selected packet, the first listed one is shown instead
  const found = sel == null ? -1 : rows.findIndex((t) => t.frame === sel);
  const selIndex = sel == null || !rows.length ? -1 : Math.max(0, found);
  const current = selIndex < 0 ? null : rows[selIndex];
  // bring a packet chosen elsewhere (Commands, Descriptors) into view
  useEffect(() => {
    const el = list.current;
    if (!el || selIndex < 0) return;
    const top = selIndex * ROW_H;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - ROW_H) el.scrollTop = Math.max(0, top - ROW_H * 3);
  }, [sel, selIndex]);

  const move = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (!step || !rows.length) return;
    e.preventDefault();
    select(rows[Math.min(rows.length - 1, Math.max(0, selIndex + step))].frame);
  };

  const first = Math.max(0, Math.floor(scroll / ROW_H) - 5);
  const last = Math.min(rows.length, first + Math.ceil(height / ROW_H) + 10);
  const set = (k) => (e) => { setFlt((p) => ({ ...p, [k]: e.target.value })); setScroll(0); if (list.current) list.current.scrollTop = 0; };
  const tree = current ? detail_tree(current, {
    t0, prev: selIndex > 0 ? rows[selIndex - 1] : null, note: marks.get(current.frame), descriptor: descriptors.get(current.frame),
    ids: idOf(current.device), name: names[current.device],
  }) : [];
  const flat = flatten(tree);
  const highlight = flat.find((n) => n.id === node)?.range ?? null;
  const pick = (i) => {
    const hit = flat.filter((n) => n.range && i >= n.range[0] && i < n.range[1]).sort((a, b) => (a.range[1] - a.range[0]) - (b.range[1] - b.range[0]))[0];
    if (!hit) return;
    setNode(hit.id);
    const parents = tree.filter((n) => flatten([n]).includes(hit));
    setOpen((p) => ({ ...p, ...Object.fromEntries(parents.map((n) => [n.id, true])) }));
  };
  const badHex = hex_filter_error(flt.hex);
  const filtered = Object.values(flt).some(Boolean);

  const listPane = (
    <div className="flex min-h-0 flex-1 flex-col border border-slate-700 bg-slate-950">
      <div className={`grid ${COLS} shrink-0 gap-2 border-b border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold uppercase tracking-wide text-slate-300`}>
        <span>No.</span>
        <span>Time</span>
        <span className="hidden @md:block">Source → Dest</span>
        <span className="hidden @md:block">Type</span>
        <span className="hidden @md:block">Len</span>
        <span>Info</span>
      </div>
      <div ref={list} tabIndex={0} onKeyDown={move} role="grid" aria-label="Packet list" className="min-h-0 flex-1 overflow-y-auto focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-400" onScroll={(e) => setScroll(e.currentTarget.scrollTop)} data-testid="packet-list">
        <div style={{ height: rows.length * ROW_H, position: 'relative' }}>
          {rows.slice(first, last).map((t, i) => {
            const n = marks.get(t.frame);
            let tone = 'text-slate-200';
            if (n?.command) tone = 'bg-indigo-500/15 text-indigo-100';
            else if (n?.reply) tone = 'bg-emerald-500/10 text-emerald-200';
            else if (t.xfer_type === 2) tone = 'bg-sky-500/10 text-sky-200';
            const device = `${addr(t)}`;
            return (
              <div
                key={t.frame}
                onClick={() => select(t.frame)}
                role="row"
                aria-selected={current?.frame === t.frame}
                data-frame={t.frame}
                style={{ position: 'absolute', top: (first + i) * ROW_H, height: ROW_H, left: 0, right: 0 }}
                className={`grid ${COLS} cursor-pointer items-center gap-2 whitespace-nowrap border-b border-slate-800/60 px-2 font-mono text-xs ${current?.frame === t.frame ? 'bg-indigo-400 font-bold text-slate-950' : `${tone} hover:bg-slate-800`}`}
              >
                <span>{t.frame}</span>
                <span className="tabular-nums">{(t.ts - t0).toFixed(4)}</span>
                <span className="hidden @md:block">{t.is_in ? `${device} → host` : `host → ${device}`}</span>
                <span className="hidden @md:block">{t.kind}</span>
                <span className="hidden tabular-nums @md:block">{t.data.length}</span>
                <span className="truncate">{t.is_in ? '← ' : '→ '}{packet_info(t, n)}</span>
              </div>
            );
          })}
        </div>
        {!rows.length && <div className="p-4 text-center text-xs text-slate-300">No packet matches the filter.</div>}
      </div>
    </div>
  );

  const detailPane = (
    <div className="flex min-h-[140px] flex-1 flex-col border border-slate-700 bg-slate-950">
      <div className={paneTitle}>Packet details</div>
      {current ? (
        <ul role="tree" className="min-h-0 flex-1 overflow-auto py-1 font-mono text-xs">
          {tree.map((n) => <TreeNode key={n.id} n={n} depth={0} open={{ cmd: true, reply: true, setup: false, frame: false, urb: false, ...open }} toggle={(id, v) => setOpen((p) => ({ ...p, [id]: v }))} selected={node} select={setNode} />)}
        </ul>
      ) : <div className="p-3 text-xs text-slate-300">Select a packet to decode it.</div>}
    </div>
  );
  const hexPane = (
    <div className="flex min-h-[120px] flex-1 flex-col border border-slate-700 bg-slate-950">
      <div className={paneTitle}>Bytes{current ? ` · frame ${current.frame}${current.setup ? ' (setup + data)' : ''}` : ''}</div>
      {current
        ? <HexPane bytes={packet_bytes(current)} setupLength={current.setup?.length || 0} leaves={flat} highlight={highlight} onPick={pick} />
        : <div className="p-3 text-xs text-slate-300">Hex and ASCII of the selected packet.</div>}
    </div>
  );

  return (
    <div className="flex min-h-[560px] flex-1 flex-col gap-2 @md:min-h-[420px]">
      <div className="flex flex-wrap items-center gap-1.5" role="search" aria-label="Display filter">
        <input value={flt.hex} onChange={set('hex')} className={`${field} min-w-0 flex-1 basis-44 ${badHex ? 'border-rose-400' : ''}`} placeholder="Filter by hex bytes, e.g. 5a 00 10" aria-label="Hex filter" />
        <select value={flt.show} onChange={set('show')} className={field} aria-label="Command filter">
          <option value="">All packets</option>
          <option value="marked" disabled={!notes}>Explained only</option>
          {commandNames.map((n) => <option key={n} value={n}>cmd: {n}</option>)}
        </select>
        <select value={flt.device} onChange={set('device')} className={field} aria-label="Device filter">
          <option value="">All devices</option>
          {devices.map((d) => <option key={d} value={d}>#{d}{idOf(d) ? ` ${idOf(d)}` : ''}</option>)}
        </select>
        <input value={flt.endpoint} onChange={set('endpoint')} className={`${field} w-16`} placeholder="EP" inputMode="numeric" aria-label="Endpoint filter" />
        <select value={flt.direction} onChange={set('direction')} className={field} aria-label="Direction filter">
          <option value="">In + Out</option><option value="in">IN only</option><option value="out">OUT only</option>
        </select>
        <select value={flt.type} onChange={set('type')} className={field} aria-label="Type filter">
          <option value="">All types</option>
          {Object.entries(XFER_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <ToolbarButton icon={FilterX} title="Clear filter" disabled={!filtered} onClick={() => { setFlt(EMPTY_FILTER); setScroll(0); }} />
        <ToolbarButton icon={Download} label="CSV" title="Export the listed packets as CSV" disabled={!rows.length} onClick={() => download(`${baseName}_packets.csv`, to_csv(rows, marks, t0), 'text/csv')} />
        <span className="text-xs text-slate-300">{rows.length.toLocaleString()} of {transfers.length.toLocaleString()} packets</span>
        {badHex && <span role="alert" className="text-xs text-rose-300">Hex filter: {badHex}</span>}
      </div>
      <SplitPane
        vertical
        initial={0.45}
        min={120}
        left={listPane}
        right={<SplitPane initial={0.55} min={200} left={detailPane} right={hexPane} />}
      />
    </div>
  );
}
