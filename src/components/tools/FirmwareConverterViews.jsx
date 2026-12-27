import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { ToolbarButton } from '../common/product';
import { crc32, parseNumber } from '../../utils/firmwareConvert.js';
import { ROW_BYTES, findBytes, hexRowModel, parsePattern } from '../../utils/firmwareConvertView.js';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-400 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wide text-slate-300';
const TD = 'whitespace-nowrap px-2 py-0.5';
const TR = 'border-b border-slate-800/70 even:bg-slate-900/50';
const ROW_LIMIT = 200;
const PAGE = 32;

export const hx = (n, width) => `0x${n.toString(16).toUpperCase().padStart(width ?? (n > 0xffffffff ? 16 : 8), '0')}`;
export const hx32 = (n) => hx(n >>> 0, 8);
const h2 = (b) => b.toString(16).padStart(2, '0').toUpperCase();
export const fmtBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MiB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KiB` : `${n} B`);

export function Field({ label, children }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

export function SectionTitle({ children, extra }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-1">
      <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">{children}</h3>
      {extra}
    </div>
  );
}

/**
 * Address-space map. lanes: [{ id, label, segments, strong }]. To scale: every lane shares one
 * axis from the lowest to the highest address. Compact: gaps are squeezed to a fixed width.
 */
export function MemoryMap({ lanes, compact, onPick }) {
  const edges = [];
  for (const l of lanes) for (const s of l.segments) edges.push([s.address, s.address + s.data.length]);
  if (!edges.length) return null;
  edges.sort((a, b) => a[0] - b[0]);
  const used = [];
  for (const [a, b] of edges) {
    const last = used[used.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else used.push([a, b]);
  }
  const lo = used[0][0];
  const hi = used[used.length - 1][1];

  // Position of an address along the axis, 0..1.
  let at = (x) => (x - lo) / (hi - lo);
  if (compact && used.length > 1) {
    const data = used.reduce((n, [a, b]) => n + (b - a), 0);
    const gap = data * 0.06;
    const total = data + gap * (used.length - 1);
    at = (x) => {
      let off = 0;
      for (let i = 0; i < used.length; i++) {
        const [a, b] = used[i];
        if (x <= b) return (off + Math.max(0, x - a)) / total;
        off += b - a + gap;
      }
      return 1;
    };
  }
  const pct = (v) => `${(v * 100).toFixed(3)}%`;
  // Gaps are the holes inside one lane's own data, not the space other files occupy.
  const gapsIn = (segments) => segments.slice(1, 400).map((s, i) => [segments[i].address + segments[i].data.length, s.address]);

  return (
    <div data-testid="fwc-map" className="space-y-1">
      {lanes.map((lane) => (
        <div key={lane.id} className="flex items-center gap-2">
          <span className={`w-28 shrink-0 truncate text-xs ${lane.strong ? 'font-bold text-sky-300' : 'text-slate-300'}`} title={lane.label}>{lane.label}</span>
          <div className={`relative min-w-0 flex-1 overflow-hidden border border-slate-700 bg-slate-950 ${lane.strong ? 'h-9' : 'h-4'}`}>
            {lane.strong && gapsIn(lane.segments).map(([a, b]) => (
              <span
                key={a}
                title={`Gap ${hx(a)} to ${hx(b)}: ${(b - a).toLocaleString()} bytes`}
                className="absolute inset-y-0 flex items-center justify-center overflow-hidden whitespace-nowrap text-xs text-slate-400 text-slate-400 bg-[repeating-linear-gradient(135deg,transparent_0_4px,color-mix(in_srgb,currentColor_25%,transparent)_4px_6px)]"
                style={{ left: pct(at(a)), width: pct(Math.max(0, at(b) - at(a))) }}
              >
                {at(b) - at(a) > 0.14 ? `gap ${fmtBytes(b - a)}` : ''}
              </span>
            ))}
            {lane.segments.slice(0, 400).map((s) => (
              <button
                key={s.address}
                type="button"
                onClick={onPick ? () => onPick(s.address) : undefined}
                title={`${hx(s.address)} to ${hx(s.address + s.data.length)} (end not included), ${s.data.length.toLocaleString()} bytes`}
                aria-label={`Segment at ${hx(s.address)}`}
                className={`absolute inset-y-0 overflow-hidden whitespace-nowrap border-r border-slate-950 px-1 text-left text-xs font-bold text-slate-950 ${lane.strong ? 'bg-sky-400 hover:bg-sky-300' : 'bg-slate-500 hover:bg-slate-400'}`}
                style={{ left: pct(at(s.address)), width: pct(at(s.address + s.data.length) - at(s.address)), minWidth: 3 }}
              >
                {lane.strong && at(s.address + s.data.length) - at(s.address) > 0.1 ? fmtBytes(s.data.length) : ''}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex justify-between pl-[7.5rem] text-xs tabular-nums text-slate-400">
        <span>{hx(lo)}</span>
        <span>{compact && used.length > 1 ? 'gaps squeezed' : 'to scale'}</span>
        <span>{hx(hi)}</span>
      </div>
    </div>
  );
}

/** Hex and ASCII dump of an image, with go-to-address and find. `marks` are address runs to tint. */
export function HexView({ image, jump, marks = [] }) {
  const model = useMemo(() => hexRowModel(image), [image]);
  const [top, setTop] = useState(0);
  const [goto, setGoto] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('hex');
  const [hit, setHit] = useState(null);
  const [note, setNote] = useState('');

  useEffect(() => { setTop(0); setHit(null); setNote(''); }, [image]);
  useEffect(() => { if (jump) setTop(model.rowOf(jump.address)); }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = model.rows(top, PAGE);
  const go = (e) => {
    e.preventDefault();
    try { setTop(model.rowOf(parseNumber(goto))); setNote(''); } catch (err) { setNote(err.message); }
  };
  const find = (e) => {
    e.preventDefault();
    try {
      const pattern = parsePattern(query, mode);
      const found = findBytes(image, pattern, hit ? hit.address + 1 : 0);
      if (!found) { setHit(null); setNote('No match in this image'); return; }
      setHit({ address: found.address, length: pattern.length });
      setTop(Math.max(0, model.rowOf(found.address) - 2));
      setNote(`Match at ${hx(found.address)}${found.wrapped ? ' (wrapped to the start)' : ''}`);
    } catch (err) {
      setNote(err.message);
    }
  };
  const tint = (a) => {
    if (hit && a >= hit.address && a < hit.address + hit.length) return 'bg-sky-400 text-slate-950';
    return marks.some((m) => a >= m.start && a < m.start + m.length) ? 'bg-amber-500/30 text-amber-200' : '';
  };

  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <form onSubmit={go} className="flex items-center gap-1">
          <input value={goto} onChange={(e) => setGoto(e.target.value)} placeholder="0x08001000" aria-label="Go to address" className={`${FIELD} w-28`} />
          <button type="submit" className="rounded border border-slate-700 px-2 py-1 text-xs font-bold uppercase text-slate-200 hover:bg-slate-800">Go</button>
        </form>
        <form onSubmit={find} className="flex items-center gap-1">
          <select value={mode} onChange={(e) => { setMode(e.target.value); setHit(null); }} aria-label="Find mode" className={FIELD}>
            <option value="hex">Hex</option>
            <option value="text">Text</option>
          </select>
          <input value={query} onChange={(e) => { setQuery(e.target.value); setHit(null); }} placeholder={mode === 'hex' ? 'DE AD BE EF' : 'text'} aria-label="Find bytes" className={`${FIELD} w-36`} />
          <button type="submit" className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-xs font-bold uppercase text-slate-200 hover:bg-slate-800">
            <Search className="h-3 w-3" /> Find
          </button>
        </form>
        <span className="ml-auto flex items-center gap-1 text-xs tabular-nums text-slate-300">
          <ToolbarButton icon={ChevronLeft} title="Previous page" onClick={() => setTop(Math.max(0, top - PAGE))} disabled={top <= 0} />
          rows {model.total ? top + 1 : 0}-{Math.min(model.total, top + PAGE)} of {model.total.toLocaleString()}
          <ToolbarButton icon={ChevronRight} title="Next page" onClick={() => setTop(top + PAGE)} disabled={top + PAGE >= model.total} />
        </span>
      </div>
      {note && <div role="status" className="text-xs text-sky-300">{note}</div>}
      <div className="overflow-x-auto border border-slate-800 bg-slate-950 py-1" data-testid="fwc-hex">
        {rows.map((r) => (
          <div key={r.address} className={`flex w-max items-center gap-3 px-2 text-xs leading-5 ${r.skipped ? 'border-t border-dashed border-amber-500/60' : ''}`}>
            <span className="tabular-nums text-sky-300">{hx(r.address)}</span>
            <span className="flex">
              {r.cells.map((b, i) => (
                <span key={i} className={`w-[1.45rem] text-center ${i === ROW_BYTES / 2 ? 'ml-2' : ''} ${b === null ? 'text-slate-600' : b === 0 || b === 0xff ? 'text-slate-400' : 'text-slate-100'} ${tint(r.address + i)}`}>
                  {b === null ? '··' : h2(b)}
                </span>
              ))}
            </span>
            <span className="whitespace-pre text-slate-300">
              {r.cells.map((b) => (b === null ? ' ' : b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SegmentTable({ segments, onPick }) {
  return (
    <>
      <table className="w-full border-collapse text-xs tabular-nums">
        <thead>
          <tr>{['#', 'Start', 'End (excl.)', 'Size', 'Gap after', 'CRC-32'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {segments.slice(0, ROW_LIMIT).map((s, i) => {
            const end = s.address + s.data.length;
            const gap = segments[i + 1] ? segments[i + 1].address - end : 0;
            return (
              <tr key={s.address} className={TR}>
                <td className={`${TD} text-slate-400`}>{i}</td>
                <td className={TD}><button type="button" onClick={() => onPick(s.address)} className="font-bold text-sky-300 underline-offset-2 hover:underline">{hx(s.address)}</button></td>
                <td className={`${TD} text-slate-200`}>{hx(end)}</td>
                <td className={`${TD} text-slate-200`}>{s.data.length.toLocaleString()}</td>
                <td className={`${TD} ${gap ? 'text-amber-300' : 'text-slate-400'}`}>{gap ? gap.toLocaleString() : '-'}</td>
                <td className={`${TD} text-slate-200`}>{crc32(s.data).toString(16).toUpperCase().padStart(8, '0')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {segments.length > ROW_LIMIT && <p className="p-1 text-xs text-slate-300">Showing the first {ROW_LIMIT} of {segments.length} segments.</p>}
    </>
  );
}

export function Uf2Table({ blocks }) {
  return (
    <>
      <table className="w-full border-collapse text-xs tabular-nums">
        <thead>
          <tr>{['#', 'Target', 'Payload', 'Flags', 'Family', 'Block'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {blocks.slice(0, ROW_LIMIT).map((b) => (
            <tr key={b.index} className={`${TR} text-slate-200`}>
              <td className={`${TD} text-slate-400`}>{b.index}</td>
              <td className={`${TD} text-sky-300`}>{hx32(b.targetAddress)}</td>
              <td className={TD}>{b.payloadSize}</td>
              <td className={TD}>{hx32(b.flags)}</td>
              <td className={TD}>{b.familyId === null ? '-' : hx32(b.familyId)}</td>
              <td className={TD}>{b.blockNo}/{b.numBlocks}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {blocks.length > ROW_LIMIT && <p className="p-1 text-xs text-slate-300">Showing the first {ROW_LIMIT} of {blocks.length} blocks.</p>}
    </>
  );
}

const KIND = { changed: 'Changed', onlyA: 'Only in result', onlyB: 'Only in other' };

export function DiffTable({ diff, otherName, onPick }) {
  return (
    <div className="space-y-1.5" data-testid="fwc-diff">
      <p className="text-xs text-slate-200">
        {diff.identical
          ? `The result and ${otherName} hold identical data.`
          : `Against ${otherName}: ${diff.changed.toLocaleString()} byte(s) changed, ${diff.onlyA.toLocaleString()} only in the result, ${diff.onlyB.toLocaleString()} only in the other file, ${diff.same.toLocaleString()} the same.`}
      </p>
      {!diff.identical && (
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead>
            <tr>{['Address', 'Length', 'Difference'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {diff.ranges.slice(0, ROW_LIMIT).map((r) => (
              <tr key={r.start} className={TR}>
                <td className={TD}><button type="button" onClick={() => onPick(r.start)} className="font-bold text-sky-300 underline-offset-2 hover:underline">{hx(r.start)}</button></td>
                <td className={`${TD} text-slate-200`}>{r.length.toLocaleString()}</td>
                <td className={`${TD} ${r.kind === 'changed' ? 'text-amber-300' : 'text-slate-200'}`}>{KIND[r.kind]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {diff.runs > ROW_LIMIT && <p className="text-xs text-slate-300">Showing the first {ROW_LIMIT} of {diff.runs.toLocaleString()} differing runs.</p>}
    </div>
  );
}

/** The start of a built output file: text lines for HEX and S-record, a byte dump otherwise. */
export function OutputPreview({ output }) {
  const text = /\.(hex|srec)$/.test(output.name);
  let body;
  if (text) {
    const lines = new TextDecoder().decode(output.bytes.subarray(0, 20000)).split('\n');
    body = lines.slice(0, 200).join('\n');
  } else {
    const out = [];
    for (let i = 0; i < Math.min(output.bytes.length, 1024); i += ROW_BYTES) {
      out.push(`${i.toString(16).toUpperCase().padStart(6, '0')}  ${Array.from(output.bytes.subarray(i, i + ROW_BYTES), h2).join(' ')}`);
    }
    body = out.join('\n');
  }
  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-300">First {text ? '200 lines' : '1 KiB (file offsets)'} of <span className="text-slate-100">{output.name}</span></p>
      <pre className="overflow-x-auto border border-slate-800 bg-slate-950 p-2 text-xs leading-5 text-slate-100" data-testid="fwc-preview">{body}</pre>
    </div>
  );
}
