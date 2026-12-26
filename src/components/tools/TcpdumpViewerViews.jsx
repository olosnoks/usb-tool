import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { DataTable } from '../common/product';
import { conversations, conversationFilter, endpoints, protocolTree, timeHistogram } from '../../utils/pcap';

/** Panes and statistics of the PCAP viewer (TcpdumpViewerWorkbench). */

const HEX_LIMIT = 4096;
const STAT_ROWS = 500;

// Full static class strings so Tailwind emits them.
const TINT = {
  TCP: 'bg-violet-500/10',
  UDP: 'bg-sky-500/10',
  DNS: 'bg-cyan-500/15',
  HTTP: 'bg-emerald-500/15',
  TLS: 'bg-indigo-500/20',
  ARP: 'bg-amber-500/15',
  DHCP: 'bg-teal-500/15',
  ICMP: 'bg-pink-500/15',
  ICMPv6: 'bg-pink-500/15',
  802.11: 'bg-orange-500/10',
};
export const rowTint = (p) => (p.analysis ? 'bg-rose-500/25' : TINT[p.proto] || '');

export function fmtEndpoint(addr, port) {
  if (!addr) return '';
  if (!port) return addr;
  return addr.includes(':') ? `[${addr}]:${port}` : `${addr}:${port}`;
}
export const sourceOf = (p) => (p.src ? fmtEndpoint(p.src, p.sport) : p.ethSrc || '-');
export const destOf = (p) => (p.dst ? fmtEndpoint(p.dst, p.dport) : p.ethDst || '-');

export const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1048576).toFixed(1)} MiB`);

const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';

/** The packet list. `timeOf(packet)` gives the Time column text. Arrow keys move the selection. */
export function PacketList({ rows, selected, onSelect, onMove, timeOf }) {
  const table = useRef(null);
  // Only a change of selection scrolls, so other re-renders leave the reader's scroll position alone.
  useEffect(() => {
    table.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [selected?.index]);
  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 20, PageUp: -20 }[e.key];
    if (!step) return;
    e.preventDefault();
    onMove(step);
  };
  return (
    <table ref={table} tabIndex={0} onKeyDown={onKeyDown} aria-label="Packet list" className="w-full border-collapse text-xs text-slate-100 outline-none focus-visible:ring-1 focus-visible:ring-cyan-400">
      <thead>
        <tr>
          {['No.', 'Time', 'Source', 'Destination', 'Protocol', 'Length', 'Info'].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const on = selected?.index === p.index;
          return (
            <tr
              key={p.index}
              data-packet={p.index}
              aria-selected={on}
              onClick={() => onSelect(p)}
              className={`cursor-pointer scroll-mt-7 border-b border-slate-800/60 ${on ? 'bg-cyan-400 font-bold text-slate-950' : `${rowTint(p)} hover:bg-slate-700/60`}`}
            >
              <td className="px-2 py-0.5 text-right tabular-nums">{p.index}</td>
              <td className="whitespace-nowrap px-2 py-0.5 tabular-nums">{timeOf(p)}</td>
              <td className="whitespace-nowrap px-2 py-0.5">{sourceOf(p)}</td>
              <td className="whitespace-nowrap px-2 py-0.5">{destOf(p)}</td>
              <td className="px-2 py-0.5 font-bold">{p.proto || p.l3}</td>
              <td className="px-2 py-0.5 text-right tabular-nums">{p.origlen}</td>
              <td className="whitespace-nowrap px-2 py-0.5">
                {p.analysis && <span className={`mr-1 font-bold uppercase ${on ? '' : 'text-rose-300'}`}>[{p.analysis.join(', ')}]</span>}
                {p.info || ''}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const sameRange = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/** The packet detail tree. Picking a layer or field highlights its bytes in the hex pane. */
export function DetailTree({ layers, selection, onSelect }) {
  const [closed, setClosed] = useState(() => new Set(['Frame']));
  const toggle = (name) => setClosed((s) => {
    const next = new Set(s);
    if (!next.delete(name)) next.add(name);
    return next;
  });
  const tree = useRef(null);
  // A field picked from the hex pane may be out of view.
  useEffect(() => {
    tree.current?.querySelector('[data-picked]')?.scrollIntoView?.({ block: 'nearest' });
  }, [selection?.layer, selection?.field]);
  return (
    <ul ref={tree} role="tree" aria-label="Packet details" className="text-xs">
      {layers.map((l) => {
        const open = !closed.has(l.name);
        const layerOn = selection?.layer === l.name && !selection.field;
        return (
          <li key={l.name} role="treeitem" aria-expanded={open}>
            <div className={`flex items-center gap-1 border-b border-slate-800/60 ${layerOn ? 'bg-cyan-500/25' : 'bg-slate-900/60'}`}>
              <button type="button" onClick={() => toggle(l.name)} aria-label={`${open ? 'Collapse' : 'Expand'} ${l.name}`} className="p-1 text-slate-300 hover:text-slate-50">
                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
              <button type="button" onClick={() => onSelect({ layer: l.name, range: l.range })} className="flex-1 py-0.5 text-left font-bold text-cyan-300">{l.name}</button>
            </div>
            {open && (
              <ul role="group">
                {l.fields.map(([k, v, range]) => {
                  const on = selection?.layer === l.name && selection.field === k;
                  return (
                    <li key={k} role="treeitem">
                      <button type="button" data-picked={on || undefined} onClick={() => onSelect({ layer: l.name, field: k, value: v, range })} className={`block w-full break-all py-0.5 pl-7 pr-2 text-left ${on ? 'bg-cyan-500/25' : 'hover:bg-slate-800/70'}`}>
                        <span className="text-slate-300">{k}: </span><span className="text-slate-50">{String(v)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The smallest field (else layer) whose byte range holds `offset`. */
export function fieldAtOffset(layers, offset) {
  let best = null;
  for (const l of layers) {
    if (l.name === 'Frame') continue;
    const candidates = [{ layer: l.name, range: l.range }, ...l.fields.map(([k, v, range]) => ({ layer: l.name, field: k, value: v, range }))];
    for (const c of candidates) {
      if (!c.range || offset < c.range[0] || offset >= c.range[0] + c.range[1]) continue;
      if (!best || c.range[1] < best.range[1] || (c.range[1] === best.range[1] && c.field && !best.field)) best = c;
    }
  }
  return best;
}

/** Hex and ASCII dump with one highlighted range. Clicking a byte picks its field in the tree. */
export function HexPane({ data, range, onPick }) {
  const shown = data.subarray(0, HEX_LIMIT);
  const inRange = (i) => !!range && i >= range[0] && i < range[0] + range[1];
  const pick = (e) => {
    const o = e.target.getAttribute?.('data-o');
    if (o !== null && o !== undefined) onPick(Number(o));
  };
  const rows = [];
  for (let at = 0; at < shown.length; at += 16) {
    const chunk = Array.from(shown.subarray(at, at + 16));
    rows.push(
      <div key={at} className="flex whitespace-pre leading-5">
        <span className="mr-3 select-none text-slate-400">{at.toString(16).padStart(4, '0')}</span>
        <span className="mr-3 inline-block w-[49ch]">
          {chunk.map((b, k) => (
            <React.Fragment key={k}>
              <span data-o={at + k} className={inRange(at + k) ? 'bg-cyan-400 font-bold text-slate-950' : 'cursor-pointer text-slate-100'}>{b.toString(16).padStart(2, '0')}</span>
              {k === 7 ? '  ' : ' '}
            </React.Fragment>
          ))}
        </span>
        <span>
          {chunk.map((b, k) => (
            <span key={k} data-o={at + k} className={inRange(at + k) ? 'bg-cyan-400 font-bold text-slate-950' : 'cursor-pointer text-slate-300'}>{b >= 32 && b < 127 ? String.fromCharCode(b) : '.'}</span>
          ))}
        </span>
      </div>,
    );
  }
  return (
    // Keyboard users select bytes from the tree; the click here is the reverse shortcut.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div onClick={pick} aria-label="Packet bytes" className="w-max min-w-full p-2 font-mono text-xs">
      {rows}
      {data.length > HEX_LIMIT && <p className="pt-1 text-amber-300">Showing the first {HEX_LIMIT} of {data.length} captured bytes.</p>}
    </div>
  );
}

function Section({ title, aside, children }) {
  return (
    <section className="min-w-0 border-t border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-2 py-1">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Segment = ({ options, value, onChange }) => (
  <div className="flex gap-1">
    {options.map(([id, label]) => (
      <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`rounded border px-2 py-0.5 text-xs font-bold uppercase ${value === id ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300' : 'border-slate-700 text-slate-300 hover:text-slate-50'}`}>{label}</button>
    ))}
  </div>
);

/** Packets-over-time chart, protocol hierarchy and the conversation / endpoint tables. */
export function Statistics({ packets, t0, onFilter }) {
  const [unit, setUnit] = useState('packets');
  const [table, setTable] = useState('conversations');
  if (!packets.length) return <p className="p-4 text-center text-slate-300">No packets match the filter, so there is nothing to summarise.</p>;

  const hist = timeHistogram(packets, 60);
  const peak = Math.max(...hist.bins.map((b) => b[unit]));
  const bytes = packets.reduce((n, p) => n + p.origlen, 0);
  const span = hist.width * hist.bins.length;
  const tree = protocolTree(packets);
  const rows = table === 'conversations' ? conversations(packets) : endpoints(packets);
  const figures = [
    ['Packets', packets.length.toLocaleString()],
    ['Bytes on wire', fmtBytes(bytes)],
    ['Duration', `${span.toFixed(3)} s`],
    ['Average rate', span > 0 ? `${fmtBytes(Math.round(bytes / span))}/s` : '-'],
  ];
  const num = (key, label) => ({ key, label, align: 'right' });
  const columns = table === 'conversations'
    ? [{ key: 'proto', label: 'Protocol' }, { key: 'a', label: 'Address A' }, { key: 'b', label: 'Address B' }, num('packets', 'Packets'), num('bytes', 'Bytes'), { key: 'duration', label: 'Duration (s)', align: 'right', render: (c) => c.duration.toFixed(3) }]
    : [{ key: 'address', label: 'Address' }, num('packets', 'Packets'), num('bytes', 'Bytes'), num('txPackets', 'Tx packets'), num('txBytes', 'Tx bytes'), num('rxPackets', 'Rx packets'), num('rxBytes', 'Rx bytes')];

  return (
    <div className="flex min-w-0 flex-col">
      <dl className="grid grid-cols-2 gap-px bg-slate-800 @md:grid-cols-4">
        {figures.map(([k, v]) => (
          <div key={k} className="bg-slate-950 px-3 py-2">
            <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{k}</dt>
            <dd className="font-display text-2xl font-bold tabular-nums text-slate-50">{v}</dd>
          </div>
        ))}
      </dl>

      <Section title={`${unit === 'packets' ? 'Packets' : 'Bytes'} over time`} aside={<Segment options={[['packets', 'Packets'], ['bytes', 'Bytes']]} value={unit} onChange={setUnit} />}>
        <div role="img" aria-label={`${unit} over time, peak ${peak} per slice`} className="flex h-28 items-end gap-px bg-slate-950 px-2 pt-2">
          {hist.bins.map((b, i) => (
            <div
              key={i}
              title={`${(hist.start - t0 + i * hist.width).toFixed(3)} s: ${b.packets} packets, ${b.bytes} bytes`}
              style={{ height: b[unit] ? `${Math.max(3, (b[unit] / peak) * 100)}%` : '1px' }}
              className={`min-w-0 flex-1 ${b[unit] ? 'bg-cyan-400' : 'bg-slate-700'}`}
            />
          ))}
        </div>
        <div className="flex justify-between bg-slate-950 px-2 pb-1 text-xs tabular-nums text-slate-300">
          <span>{(hist.start - t0).toFixed(1)} s</span>
          <span>peak {unit === 'bytes' ? fmtBytes(peak) : `${peak} packets`} per {hist.width.toFixed(3)} s</span>
          <span>{(hist.start - t0 + span).toFixed(1)} s</span>
        </div>
      </Section>

      <Section title="Protocol hierarchy">
        <table className="w-full border-collapse text-xs text-slate-100">
          <thead><tr>{['Protocol', '% of packets', 'Packets', 'Bytes'].map((h) => <th key={h} scope="col" className={`${TH} !static`}>{h}</th>)}</tr></thead>
          <tbody>
            {tree.map((n) => {
              const pct = (n.packets / packets.length) * 100;
              return (
                <tr key={n.key} className="border-b border-slate-800/60">
                  <td className="whitespace-nowrap px-2 py-0.5" style={{ paddingLeft: `${0.5 + n.depth * 1.1}rem` }}>{n.name}</td>
                  <td className="w-2/5 px-2 py-0.5">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 bg-slate-800"><div className="h-full bg-cyan-400" style={{ width: `${pct}%` }} /></div>
                      <span className="w-12 text-right tabular-nums">{pct.toFixed(1)}</span>
                    </div>
                  </td>
                  <td className="px-2 py-0.5 tabular-nums">{n.packets}</td>
                  <td className="px-2 py-0.5 tabular-nums">{n.bytes}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section
        title={table === 'conversations' ? `${rows.length} conversations` : `${rows.length} endpoints`}
        aside={<Segment options={[['conversations', 'Conversations'], ['endpoints', 'Endpoints']]} value={table} onChange={setTable} />}
      >
        <p className="px-2 py-1 text-xs text-slate-300">Click a row to filter the packet list to it.{rows.length > STAT_ROWS && ` The first ${STAT_ROWS} are listed.`}</p>
        <DataTable
          dense
          columns={columns}
          rows={rows.slice(0, STAT_ROWS)}
          rowKey={table === 'conversations' ? 'key' : 'address'}
          onRowClick={(r) => onFilter(table === 'conversations' ? conversationFilter(r) : `host ${r.address}`)}
        />
      </Section>
    </div>
  );
}
