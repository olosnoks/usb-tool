// Tool-specific pieces of the USB Explorer: descriptor tree, hex pane, pane header.
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAccent } from '../common/product';

export function PaneHeader({ title, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-2 py-1">
      <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">{title}</h3>
      {children}
    </div>
  );
}

/** A square-cornered pane: no card stacking, just a ruled region. */
export function Pane({ title, actions, className = '', children }) {
  return (
    <section className={`flex min-w-0 flex-col border border-slate-800 bg-slate-950/80 ${className}`}>
      <PaneHeader title={title}>{actions}</PaneHeader>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}

/** rows: depth-annotated, in order. A row with deeper rows after it can be folded. */
export function DescriptorTree({ rows, selectedId, onSelect }) {
  const a = useAccent();
  const [folded, setFolded] = useState(() => new Set());
  const toggle = (id) => setFolded((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  let hideBelow = Infinity;
  return (
    <ul role="tree" aria-label="Descriptor tree" className="py-1">
      {rows.map((row, i) => {
        if (row.depth > hideBelow) return null;
        hideBelow = folded.has(row.id) ? row.depth : Infinity;
        const parent = rows[i + 1]?.depth > row.depth;
        const selected = row.id === selectedId;
        return (
          <li key={row.id} role="treeitem" aria-selected={selected} aria-expanded={parent ? !folded.has(row.id) : undefined}
            style={{ paddingLeft: `${row.depth * 14 + 4}px` }}
            className={`flex items-center gap-1 pr-2 ${selected ? a.bg : 'hover:bg-slate-800/60'}`}>
            {parent ? (
              <button type="button" onClick={() => toggle(row.id)} aria-label={`${folded.has(row.id) ? 'Expand' : 'Collapse'} ${row.label}`} className="shrink-0 text-slate-300">
                {folded.has(row.id) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            ) : <span className="w-3.5 shrink-0" />}
            <button type="button" onClick={() => onSelect(row.id)} className="flex min-w-0 flex-1 items-baseline gap-2 py-0.5 text-left text-xs">
              <span className={`shrink-0 whitespace-nowrap font-bold ${selected ? a.text : 'text-slate-100'}`}>{row.label}</span>
              <span className="truncate text-slate-300">{row.meta}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Hex + ASCII with the byte range [start, end) highlighted. */
export function HexPane({ bytes, start, end }) {
  const a = useAccent();
  const box = useRef(null);
  const [per, setPer] = useState(16);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setPer(entry.contentRect.width < 520 ? 8 : 16));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  // Scroll the highlight into view inside this pane only.
  useEffect(() => {
    const el = box.current?.querySelector('[data-hit]');
    const scroller = box.current?.parentElement;
    if (!el || !scroller) return;
    const delta = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (delta < 0 || delta > scroller.clientHeight - 20) scroller.scrollTop += delta - 8;
  }, [bytes, start, per]);
  const rows = [];
  for (let o = 0; bytes && o < bytes.length; o += per) rows.push(o);
  const hit = (i) => start != null && i >= start && i < end;
  return (
    <div ref={box} className="p-2 font-mono text-xs leading-5">
      {!bytes && <p className="text-slate-300">No raw bytes for this entry. It comes from what the browser cached, or from a decoded string.</p>}
      {rows.map((o) => (
        <div key={o} className="flex whitespace-pre">
          <span className="mr-3 text-slate-400">{o.toString(16).padStart(4, '0')}</span>
          {Array.from({ length: per }, (_, k) => (
            <span key={k} data-hit={hit(o + k) ? '' : undefined} className={`w-[2.5ch] text-center ${k === 8 ? 'ml-2' : ''} ${hit(o + k) ? `${a.bg} ${a.text} font-bold` : 'text-slate-200'}`}>
              {o + k < bytes.length ? bytes[o + k].toString(16).padStart(2, '0') : '  '}
            </span>
          ))}
          <span className="ml-3 text-slate-300">
            {Array.from(bytes.subarray(o, o + per), (v, k) => (
              <span key={k} className={hit(o + k) ? `${a.bg} ${a.text}` : undefined}>{v >= 0x20 && v < 0x7f ? String.fromCharCode(v) : '.'}</span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
