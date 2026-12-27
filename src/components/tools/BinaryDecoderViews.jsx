import React from 'react';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { useAccent, ToolbarButton, DataTable } from '../common/product';
import { toHex, toBase64 } from '../../utils/binaryDecoder.js';
import { describeNode } from '../../utils/binaryDecoder/tree.js';

/** Display pieces of the Binary Payload Decoder: field tree, hex view, inspector and frame list. */

export const PAGE = 2048;
export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-indigo-400 focus:outline-none';

const MODE_LABELS = { bytes: 'bytes', string: 'string', message: 'nested message', packed: 'packed varints' };

const TYPE_TONE = {
  varint: 'text-emerald-300', uint: 'text-emerald-300', int: 'text-emerald-300', int32: 'text-emerald-300', int64: 'text-emerald-300', negint: 'text-emerald-300', bignum: 'text-emerald-300',
  fixed32: 'text-cyan-300', fixed64: 'text-cyan-300', float: 'text-cyan-300', double: 'text-cyan-300',
  string: 'text-amber-300', str: 'text-amber-300', text: 'text-amber-300',
  bytes: 'text-rose-300', bin: 'text-rose-300', binary: 'text-rose-300', ext: 'text-rose-300',
  message: 'text-violet-300', map: 'text-violet-300', array: 'text-violet-300', document: 'text-violet-300', packed: 'text-violet-300', group: 'text-violet-300', sequence: 'text-violet-300',
};

export function copyText(t) {
  navigator.clipboard?.writeText(String(t));
}

export function downloadBlob(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** A titled pane: a header strip over its content, without a card inside a card. */
export function Pane({ title, actions, children, className = '' }) {
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80 ${className}`}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-1.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-300">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/** The decoded field tree as a table: field, type, value, offset and length. */
export function FieldTree({ rows, selected, onSelect, onToggle }) {
  const a = useAccent();
  const th = 'sticky top-0 z-10 border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';
  return (
    <table data-testid="field-tree" className="w-full border-collapse text-xs">
      <thead>
        <tr>
          <th className={th}>Field</th>
          <th className={th}>Type</th>
          <th className={th}>Value</th>
          <th className={`${th} hidden text-right @md:table-cell`}>Offset</th>
          <th className={`${th} hidden text-right @md:table-cell`}>Len</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          if (row.more) {
            return (
              <tr key={row.path}>
                <td colSpan={5} className="px-2 py-1 text-slate-300" style={{ paddingLeft: row.depth * 14 + 8 }}>
                  ... {row.more} more not shown (use Export JSON for everything)
                </td>
              </tr>
            );
          }
          const { node, path, depth, role, hasKids, open } = row;
          const d = describeNode(node);
          const isSel = path === selected;
          return (
            <tr
              key={path}
              data-path={path}
              aria-selected={isSel}
              tabIndex={0}
              onClick={() => onSelect(path)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(path); }
                if (hasKids && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); onToggle(path, e.key === 'ArrowRight'); }
              }}
              className={`cursor-pointer border-b border-slate-800/70 align-top ${isSel ? a.bg : 'even:bg-slate-900/40 hover:bg-slate-800/60'}`}
            >
              <td className="whitespace-nowrap px-1 py-0.5" style={{ paddingLeft: depth * 14 + 4 }}>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); if (hasKids) onToggle(path, !open); }}
                  className="inline-block w-4 align-middle text-slate-300"
                  aria-label={hasKids ? (open ? 'Collapse' : 'Expand') : undefined}
                  tabIndex={hasKids ? 0 : -1}
                >
                  {hasKids && (open ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
                </button>
                <span className={role ? 'text-slate-300' : `font-bold ${a.text}`}>{role || d.label}</span>
              </td>
              <td className={`whitespace-nowrap px-2 py-0.5 ${TYPE_TONE[d.type] || 'text-slate-300'}`}>{d.type}</td>
              <td className="w-full break-all px-2 py-0.5 text-slate-100">
                {d.value}
                {node.note && <span className="ml-2 text-slate-400">{node.note}</span>}
                {node.error && <span className="block text-rose-300">{node.error}</span>}
              </td>
              <td className="hidden px-2 py-0.5 text-right tabular-nums text-slate-300 @md:table-cell">{node.offset}</td>
              <td className="hidden px-2 py-0.5 text-right tabular-nums text-slate-300 @md:table-cell">{node.length}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const chunk = (start, length) => Array.from({ length }, (_, i) => start + i);

/**
 * Hex and ASCII dump, 2 KB per page. The selected field is highlighted, its key and
 * length bytes in a second colour. Clicking a byte calls onByte(offset).
 */
export function HexView({ bytes, sel, header = 0, page = 0, setPage, onByte }) {
  const pages = Math.max(1, Math.ceil(bytes.length / PAGE));
  const current = Math.min(page, pages - 1);
  const first = current * PAGE;
  const last = Math.min(bytes.length, first + PAGE);
  const tone = (i) => {
    if (!sel || i < sel.offset || i >= sel.offset + sel.length) return 'text-slate-100';
    return i < sel.offset + header ? 'bg-amber-500/30 text-amber-200' : 'bg-indigo-500/40 text-slate-50';
  };
  const cell = (i, ascii) => {
    if (i >= bytes.length) return <span key={i} className={`inline-block ${ascii ? 'w-[1ch]' : 'w-[2.6ch]'}`} />;
    const b = bytes[i];
    const text = ascii ? (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.') : b.toString(16).padStart(2, '0');
    return (
      <span
        key={i}
        data-byte={ascii ? undefined : i}
        onClick={onByte ? () => onByte(i) : undefined}
        className={`inline-block whitespace-pre text-center ${ascii ? 'w-[1ch]' : 'w-[2.6ch]'} ${onByte ? 'cursor-pointer hover:bg-slate-700' : ''} ${tone(i)}`}
      >
        {text}
      </span>
    );
  };
  const rows = [];
  for (let row = first; row < last; row += 16) {
    rows.push(
      <div key={row} className="flex items-start gap-3 leading-5">
        <span className="shrink-0 text-slate-400">{row.toString(16).padStart(6, '0')}</span>
        <span className="flex min-w-0 flex-wrap gap-x-2">
          {[0, 8].map((g) => <span key={g} className="flex shrink-0">{chunk(row + g, 8).map((i) => cell(i, false))}</span>)}
        </span>
        <span className="flex min-w-0 flex-wrap">
          {[0, 8].map((g) => <span key={g} className="flex shrink-0">{chunk(row + g, 8).map((i) => cell(i, true))}</span>)}
        </span>
      </div>,
    );
  }
  return (
    <div data-testid="hex-view" className="min-w-0 px-3 py-2 font-mono text-xs">
      {pages > 1 && (
        <div className="mb-1 flex items-center gap-2 text-slate-300">
          <ToolbarButton label="Prev" onClick={() => setPage(current - 1)} disabled={current === 0} />
          <span>page {current + 1} / {pages}</span>
          <ToolbarButton label="Next" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} />
        </div>
      )}
      {rows}
    </div>
  );
}

/** Everything known about the selected field, with copy buttons. */
export function Inspector({ node, bytes, header, onMode }) {
  if (!node) {
    return <p className="px-3 py-3 text-xs text-slate-300">Click a row in the tree, or a byte in the hex view, to inspect that field.</p>;
  }
  const d = describeNode(node);
  const raw = bytes.subarray(node.offset, node.offset + node.length);
  const data = raw.subarray(header);
  const readings = node.meta && ['varint', 'fixed32', 'fixed64'].includes(node.type) ? node.value.split(' · ') : null;
  const options = node.meta?.options;
  const row = (k, v) => (
    <tr key={k} className="border-b border-slate-800/70 align-top">
      <th scope="row" className="whitespace-nowrap px-3 py-0.5 text-left font-normal text-slate-300">{k}</th>
      <td className="w-full break-all px-2 py-0.5 text-slate-100">{v}</td>
    </tr>
  );
  return (
    <div data-testid="field-inspector" className="min-w-0 text-xs">
      <table className="w-full border-collapse">
        <tbody>
          {row('Field', `${d.label} · ${d.type}${node.meta?.wireName ? ` · wire type ${node.meta.wire} (${node.meta.wireName})` : ''}`)}
          {row('Position', `offset ${node.offset} (0x${node.offset.toString(16)}), ${node.length} byte${node.length === 1 ? '' : 's'}${header ? `, ${header} of them key or header` : ''}`)}
          {readings ? readings.map((r) => row(r.slice(0, r.indexOf(' ')), r.slice(r.indexOf(' ') + 1))) : row('Value', d.value)}
          {row('Bytes', `${toHex(raw.subarray(0, 64), ' ')}${raw.length > 64 ? ' ...' : ''}`)}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        {options && options.length > 1 && (
          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="font-bold uppercase tracking-wider">Read as</span>
            <select aria-label={`Interpret field ${node.label} as`} value={node.meta.mode} onChange={(e) => onMode(node.offset, e.target.value)} className={FIELD}>
              {options.map((o) => <option key={o} value={o}>{MODE_LABELS[o]}</option>)}
            </select>
          </label>
        )}
        <ToolbarButton icon={Copy} label="Copy value" onClick={() => copyText(d.value)} />
        <ToolbarButton icon={Copy} label="Copy bytes" onClick={() => copyText(toHex(raw))} />
        {header > 0 && <ToolbarButton icon={Copy} label="Copy payload" title={`base64 ${toBase64(data)}`} onClick={() => copyText(toHex(data))} />}
      </div>
    </div>
  );
}

/** Frames found in a stream. `action(frame, index)` adds a last column. */
export function FrameTable({ frames, selected, onSelect, action }) {
  const columns = [
    { key: 'n', label: '#', render: (f) => f.index },
    { key: 'offset', label: 'Offset', align: 'right', render: (f) => f.offset },
    { key: 'length', label: 'Wire', align: 'right', render: (f) => f.length },
    { key: 'size', label: 'Data', align: 'right', render: (f) => f.payload?.length ?? 0 },
    { key: 'payload', label: 'Payload', width: '100%', render: (f) => <span className="break-all">{f.payload ? toHex(f.payload.subarray(0, 24), ' ') : ''}{f.payload?.length > 24 ? ' ...' : ''}</span> },
    {
      key: 'state',
      label: 'State',
      render: (f) => (f.error ? <span className="text-rose-300">{f.error}</span> : <span className="text-emerald-300">ok</span>),
    },
  ];
  if (action) columns.push({ key: 'action', label: '', render: (f) => action(f) });
  return (
    <DataTable
      dense
      columns={columns}
      rows={frames.map((f, index) => ({ ...f, index }))}
      rowKey="index"
      selectedKey={selected}
      onRowClick={onSelect ? (f) => onSelect(f.index) : undefined}
      maxHeight="9rem"
      empty="No frames found."
    />
  );
}
