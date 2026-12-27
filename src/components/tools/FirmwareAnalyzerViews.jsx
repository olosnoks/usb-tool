import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileArchive, Scissors, ScanSearch } from 'lucide-react';
import { Chip, DataTable, ToolbarButton } from '../common/product';
import {
  CATEGORY_LABELS, DECOMPRESS_FORMATS, HIGH_ENTROPY, STRING_KINDS, classifyEntropy, classifyString, confidenceOf,
  describeHit, formatOffset, overviewSegments, parseOffset
} from '../../utils/firmwareAnalyzer.js';

export const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1048576).toFixed(2)} MiB`);

export const INPUT = 'min-h-[28px] min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-emerald-400';
const PAGE = 500;

const CATEGORY = {
  boot: { bar: 'bg-sky-400', text: 'text-sky-300' },
  filesystem: { bar: 'bg-emerald-400', text: 'text-emerald-300' },
  compression: { bar: 'bg-amber-400', text: 'text-amber-300' },
  container: { bar: 'bg-indigo-400', text: 'text-indigo-300' },
  executable: { bar: 'bg-violet-400', text: 'text-violet-300' },
  crypto: { bar: 'bg-rose-400', text: 'text-rose-300' },
  image: { bar: 'bg-pink-400', text: 'text-pink-300' },
  text: { bar: 'bg-slate-400', text: 'text-slate-200' }
};
const CONFIDENCE = {
  high: { text: 'text-emerald-300', bars: 3 },
  medium: { text: 'text-amber-300', bars: 2 },
  low: { text: 'text-rose-300', bars: 1 }
};

export function Confidence({ hit }) {
  const level = confidenceOf(hit);
  const c = CONFIDENCE[level];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${c.text}`}>
      <span aria-hidden="true" className="inline-flex items-end gap-px">
        {[1, 2, 3].map((i) => <span key={i} className={`w-1 ${['h-1.5', 'h-2', 'h-3'][i - 1]} ${i <= c.bars ? 'bg-current' : 'bg-slate-700'}`} />)}
      </span>
      {level}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Entropy graph
// ---------------------------------------------------------------------------

/** One SVG path of bars per entropy class, at most `columns` bars (each the peak of its blocks). */
export function entropyPaths(values, columns = 1000) {
  const cols = Math.min(columns, values.length);
  const paths = { low: '', medium: '', high: '' };
  const w = 1000 / Math.max(1, cols);
  for (let x = 0; x < cols; x++) {
    const from = Math.floor((x * values.length) / cols);
    const to = Math.max(from + 1, Math.floor(((x + 1) * values.length) / cols));
    let v = 0;
    for (let i = from; i < to; i++) v = Math.max(v, values[i]);
    const h = Math.max(1, (v / 8) * 100);
    paths[classifyEntropy(v)] += `M${(x * w).toFixed(2)} 100v${(-h).toFixed(2)}h${w.toFixed(2)}v${h.toFixed(2)}z`;
  }
  return paths;
}

export function EntropyGraph({ profile, onPick, className = 'h-40', label = 'Entropy profile', marker }) {
  const paths = useMemo(() => (profile ? entropyPaths(profile.values) : null), [profile]);
  if (!profile) return <div className={`${className} rounded border border-slate-800 bg-slate-950`} />;
  const pick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(0.999999, Math.max(0, (e.clientX - rect.left) / rect.width));
    onPick?.(Math.floor(frac * profile.values.length) * profile.blockSize);
  };
  const line = 100 - (HIGH_ENTROPY / 8) * 100;
  return (
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" onClick={pick} role="img" aria-label={label}
      className={`block w-full shrink-0 cursor-crosshair rounded border border-slate-800 bg-slate-950 ${className}`}>
      <path d={paths.low} className="fill-emerald-500" />
      <path d={paths.medium} className="fill-amber-400" />
      <path d={paths.high} className="fill-rose-400" />
      <line x1="0" x2="1000" y1={line} y2={line} className="stroke-slate-400" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      {marker !== undefined && marker !== null && (
        <line x1={(marker / profile.length) * 1000} x2={(marker / profile.length) * 1000} y1="0" y2="100" className="stroke-slate-50" vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// File overview strip, drawn to scale
// ---------------------------------------------------------------------------

export function OverviewMap({ size, hits, selected, onSelect, profile, onPickBlock, marker }) {
  const segments = useMemo(() => overviewSegments(hits, size), [hits, size]);
  const lanes = Math.max(1, ...segments.map((s) => s.lane + 1));
  const categories = [...new Set(segments.map((s) => s.hit.category))];
  const pct = (n) => `${(n / size) * 100}%`;
  return (
    <div data-testid="fw-overview" className="shrink-0 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span className="font-bold uppercase tracking-wider text-slate-100">File map</span>
        {categories.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 text-slate-300">
            <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${CATEGORY[c].bar}`} />{CATEGORY_LABELS[c]}
          </span>
        ))}
      </div>
      <div className="relative rounded border border-slate-700 bg-slate-950" style={{ height: `${lanes * 18 + 4}px` }}>
        {segments.map((s) => {
          const index = hits.indexOf(s.hit);
          const width = ((s.end - s.start) / size) * 100;
          return (
            <button key={index} type="button" onClick={() => onSelect(index)}
              title={`${formatOffset(s.start)} ${s.hit.name} (${fmtBytes(s.end - s.start)})`}
              aria-label={`${s.hit.name} at ${formatOffset(s.start)}`}
              style={{ left: pct(s.start), width: pct(s.end - s.start), minWidth: 3, top: `${s.lane * 18 + 2}px`, height: 16 }}
              className={`absolute overflow-hidden whitespace-nowrap rounded-sm border-l border-slate-950 text-left text-[11px] font-bold leading-4 text-slate-950 ${CATEGORY[s.hit.category].bar} ${index === selected ? 'z-10 outline outline-2 outline-slate-50' : 'opacity-85 hover:opacity-100'}`}>
              {width > 7 ? <span className="px-1">{s.hit.name}</span> : null}
            </button>
          );
        })}
      </div>
      <EntropyGraph profile={profile} onPick={onPickBlock} marker={marker} className="h-9" label="Entropy along the file" />
      <div className="flex justify-between tabular-nums text-slate-300">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{formatOffset(Math.round(size * f))}</span>)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Signature table and hit inspector
// ---------------------------------------------------------------------------

export function SignatureView({ hits, truncated = [], selected, onSelect }) {
  const [filter, setFilter] = useState('');
  const [hideLow, setHideLow] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return hits
      .map((hit, index) => ({ hit, index }))
      .filter(({ hit }) => !hideLow || confidenceOf(hit) !== 'low')
      .filter(({ hit }) => !q || `${hit.name} ${hit.id} ${hit.categoryLabel} ${hit.fields.map((f) => f.join(' ')).join(' ')}`.toLowerCase().includes(q));
  }, [hits, filter, hideLow]);
  const columns = [
    { key: 'offset', label: 'Offset', width: 92, render: ({ hit }) => (<><div className="text-emerald-300">{formatOffset(hit.offset)}</div><div className="text-slate-400">{hit.offset}</div></>) },
    { key: 'type', label: 'Type / description', render: ({ hit }) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-slate-50">
          <span aria-hidden="true" title={hit.categoryLabel} className={`h-2 w-2 shrink-0 rounded-sm ${CATEGORY[hit.category].bar}`} />
          <span>{hit.name}</span>
        </div>
        <div className="line-clamp-2 break-all text-slate-300">{describeHit(hit)}</div>
      </div>
    ) },
    { key: 'size', label: 'Size', align: 'right', width: 78, render: ({ hit }) => (hit.size ? <span className="whitespace-nowrap" title={`${hit.size} bytes`}>{fmtBytes(hit.size)}</span> : '-') },
    { key: 'confidence', label: 'Confidence', width: 92, render: ({ hit }) => <Confidence hit={hit} /> }
  ];
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <input className={`${INPUT} min-w-[12rem] flex-1`} placeholder="Filter by type, field or value" aria-label="Filter signatures" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={hideLow} onChange={(e) => setHideLow(e.target.checked)} /> Hide low confidence</label>
        <span className="tabular-nums text-slate-300">{rows.length} of {hits.length} shown</span>
      </div>
      {truncated.length > 0 && <div className="shrink-0 text-amber-300">Capped: {truncated.map((t) => `${t.name} (${t.limit})`).join(', ')}</div>}
      <div className="max-h-[420px] min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950/60 @md:max-h-none">
        <DataTable columns={columns} rows={rows.slice(0, limit)} rowKey="index" selectedKey={selected} onRowClick={(r) => onSelect(r.index)} dense
          empty={hits.length ? 'No hit matches the filter.' : 'No known signature matched. The Entropy and Strings tabs may still show structure.'} />
        {rows.length > limit && <button type="button" className="w-full py-1 text-emerald-300 underline" onClick={() => setLimit((l) => l + PAGE)}>Show more ({rows.length - limit} left)</button>}
      </div>
    </>
  );
}

export function HitInspector({ hit, range, onCarve, onDecompress, onScanRegion, busy, note }) {
  if (!hit) {
    return <div className="shrink-0 rounded border border-dashed border-slate-700 p-3 text-slate-300">Select a signature, on the map or in the table, to see its header fields and bytes.</div>;
  }
  return (
    <div data-testid="fw-inspector" className="shrink-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-sm font-bold ${CATEGORY[hit.category].text}`}>{hit.name}</span>
        <Chip>{hit.categoryLabel}</Chip>
        <Confidence hit={hit} />
      </div>
      <div className="text-slate-300">
        Region <b className="text-slate-50">{formatOffset(range.start)}</b> to <b className="text-slate-50">{formatOffset(range.end)}</b>, {fmtBytes(range.end - range.start)} (end set by {range.basis})
      </div>
      <dl className="grid max-h-52 grid-cols-[auto_1fr] gap-x-3 overflow-auto rounded border border-slate-800 bg-slate-950 px-2 py-1">
        {hit.fields.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="whitespace-nowrap text-slate-300">{k}</dt>
            <dd className={`break-all ${v === 'MISMATCH' ? 'text-rose-300' : 'text-slate-50'}`}>{String(v)}</dd>
          </React.Fragment>
        ))}
      </dl>
      {hit.notes.map((n, i) => <div key={i} className="text-amber-300">{n}</div>)}
      <div className="flex flex-wrap items-center gap-1.5">
        <ToolbarButton icon={Scissors} label="Carve" title="Download this region as a file" onClick={onCarve} />
        {(hit.id === 'gzip' || hit.id === 'zlib') && <ToolbarButton icon={FileArchive} label="Decompress" onClick={onDecompress} disabled={busy} />}
        <ToolbarButton icon={ScanSearch} label="Scan region" title="Analyze only this region, as its own image" onClick={onScanRegion} disabled={busy} />
      </div>
      {note && <div role="status" className="text-emerald-300">{note}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hex pane
// ---------------------------------------------------------------------------

const inside = (range, i) => !!range && i >= range.start && i < range.end;

export function HexDump({ bytes, start = 0, length = 256, region, mark }) {
  const rows = [];
  const end = Math.min(bytes.length, start + length);
  for (let r = Math.max(0, start); r < end; r += 16) {
    const cells = [];
    const chars = [];
    for (let i = r; i < r + 16; i++) {
      const present = i < end;
      const v = present ? bytes[i] : 0;
      const tone = inside(mark, i) ? 'bg-amber-400 text-slate-950' : inside(region, i) ? 'bg-emerald-500/20 text-emerald-200' : '';
      cells.push(<span key={i} className={tone || (v === 0 || v === 0xff ? 'text-slate-400' : 'text-slate-100')}>{present ? v.toString(16).padStart(2, '0') : '  '}</span>, (i - r) === 7 ? '  ' : ' ');
      chars.push(<span key={i} className={tone || 'text-slate-300'}>{!present ? ' ' : v >= 0x20 && v <= 0x7e ? String.fromCharCode(v) : '.'}</span>);
    }
    rows.push(
      <div key={r} className="whitespace-pre">
        <span className="text-emerald-300">{r.toString(16).toUpperCase().padStart(8, '0')}</span>{'  '}{cells}{' '}{chars}
      </div>
    );
  }
  return <div className="w-max min-w-full text-xs leading-5 tracking-tight">{rows}</div>;
}

export function HexPane({ bytes, offset, onOffset, region, mark }) {
  const [length, setLength] = useState(512);
  const [text, setText] = useState(null); // what is being typed; null = follow `offset`
  const max = Math.max(0, bytes.length - 1);
  const go = (n) => { setText(null); onOffset(Math.min(max, Math.max(0, n))); };
  const submit = () => {
    const n = parseOffset(text);
    if (n !== null && n <= max) go(n);
  };
  const bad = text !== null && !(parseOffset(text) !== null && parseOffset(text) <= max);
  return (
    <div className="flex min-h-[200px] flex-1 flex-col gap-1">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <span className="font-bold uppercase tracking-wider text-slate-100">Hex</span>
        <input className={`${INPUT} w-28 ${bad ? '!border-rose-500' : ''}`} aria-label="Hex offset" aria-invalid={bad} title="Decimal or 0x hex, then Enter"
          value={text ?? formatOffset(offset)} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} onBlur={submit} />
        <ToolbarButton icon={ChevronLeft} title="Previous page" onClick={() => go(offset - length)} disabled={offset <= 0} />
        <ToolbarButton icon={ChevronRight} title="Next page" onClick={() => go(offset + length)} disabled={offset + length > max} />
        <select className={INPUT} aria-label="Bytes per page" value={length} onChange={(e) => setLength(Number(e.target.value))}>
          {[256, 512, 1024, 4096].map((n) => <option key={n} value={n}>{n} bytes</option>)}
        </select>
        {bad && <span className="text-rose-300">Not an offset inside the file.</span>}
      </div>
      <div data-testid="fw-hex" className="min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950 p-1.5">
        <HexDump bytes={bytes} start={offset} length={length} region={region} mark={mark} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs on the left
// ---------------------------------------------------------------------------

export function EntropyView({ profile, summary, regions, onPick, onBlockSize, busy }) {
  return (
    <div className="space-y-2">
      <EntropyGraph profile={profile} onPick={onPick} className="h-48" />
      <p className="text-slate-300">
        <span className="text-emerald-300">Green</span>: below 6 bits per byte (code, text, tables). <span className="text-amber-300">Amber</span>: 6 to {HIGH_ENTROPY}. <span className="text-rose-300">Red</span>: {HIGH_ENTROPY} and above, likely compressed or encrypted. Blocks under 1024 bytes read low and seldom reach red. Click the plot to see that block in the hex pane.
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex items-center gap-1.5 text-slate-300">Block size
          <select className={INPUT} aria-label="Block size" value={profile?.blockSize || ''} disabled={busy} onChange={(e) => onBlockSize(Number(e.target.value))}>
            {[256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536].map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        {summary && <span className="tabular-nums text-slate-100">{summary.blocks} blocks · min {summary.min} · max {summary.max} · mean {summary.mean} · {summary.highBlocks} high</span>}
      </div>
      <DataTable dense rowKey="start" maxHeight={220} onRowClick={(r) => onPick(r.start)} empty={`No region at or above ${HIGH_ENTROPY} bits per byte.`}
        rows={regions.slice(0, 200)}
        columns={[
          { key: 'start', label: 'High-entropy from', render: (r) => <span className="text-rose-300">{formatOffset(r.start)}</span> },
          { key: 'end', label: 'To', render: (r) => formatOffset(r.end) },
          { key: 'len', label: 'Length', align: 'right', render: (r) => fmtBytes(r.end - r.start) },
          { key: 'mean', label: 'Mean', align: 'right', render: (r) => r.meanEntropy.toFixed(3) }
        ]} />
      {regions.length > 200 && <div className="text-slate-300">First 200 of {regions.length} regions.</div>}
    </div>
  );
}

export function StringsView({ strings, options, onOptions, onExtract, onExport, onPick, busy }) {
  const [filter, setFilter] = useState('');
  const [kind, setKind] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const tagged = useMemo(() => (strings ? strings.strings.map((s) => ({ ...s, kinds: classifyString(s.text) })) : []), [strings]);
  const counts = useMemo(() => Object.fromEntries(STRING_KINDS.map(([id]) => [id, tagged.filter((s) => s.kinds.includes(id)).length])), [tagged]);
  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return tagged.filter((s) => (kind === 'all' || s.kinds.includes(kind)) && (!q || s.text.toLowerCase().includes(q)));
  }, [tagged, filter, kind]);
  const set = (patch) => onOptions({ ...options, ...patch });
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-slate-300">
        <label className="flex items-center gap-1">Min length
          <input type="number" min={1} max={256} aria-label="Minimum string length" className={`${INPUT} w-16`} value={options.minLen} onChange={(e) => set({ minLen: e.target.value })} />
        </label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={options.ascii} onChange={(e) => set({ ascii: e.target.checked })} /> ASCII</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={options.utf16} onChange={(e) => set({ utf16: e.target.checked })} /> UTF-16LE</label>
        <ToolbarButton label={strings ? 'Re-extract' : 'Extract strings'} active onClick={onExtract} disabled={busy || (!options.ascii && !options.utf16)} />
        {strings && <ToolbarButton icon={Download} label="Export all (TXT)" onClick={onExport} />}
      </div>
      {!strings && <p className="text-slate-300">Strings are extracted when you ask: ASCII runs and UTF-16LE runs of at least the minimum length. Matches that look like credentials, URLs, addresses or paths get their own filter.</p>}
      {strings && (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            {[['all', 'All'], ...STRING_KINDS].map(([id, label]) => (
              <ToolbarButton key={id} label={`${label} ${id === 'all' ? tagged.length : counts[id]}`} active={kind === id} onClick={() => { setKind(id); setLimit(PAGE); }} />
            ))}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <input className={`${INPUT} flex-1`} placeholder="Filter strings" aria-label="Filter strings" value={filter} onChange={(e) => { setFilter(e.target.value); setLimit(PAGE); }} />
            <span className="tabular-nums text-slate-300">{rows.length} match{strings.truncated ? ' (limit reached)' : ''}</span>
          </div>
          <div data-testid="fw-strings" className="max-h-[420px] min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950/60 @md:max-h-none">
            <DataTable dense rowKey={(s) => `${s.offset}-${s.encoding}`} onRowClick={(s) => onPick({ start: s.offset, end: s.offset + s.text.length * (s.encoding === 'ascii' ? 1 : 2) })}
              rows={rows.slice(0, limit)} empty="No string matches."
              columns={[
                { key: 'offset', label: 'Offset', width: 80, render: (s) => <span className="text-emerald-300">{formatOffset(s.offset)}</span> },
                { key: 'encoding', label: 'Enc', width: 64 },
                { key: 'text', label: 'String', render: (s) => <span className={`whitespace-pre-wrap break-all ${s.kinds.includes('credential') ? 'text-rose-300' : 'text-slate-100'}`}>{s.text}</span> }
              ]} />
            {rows.length > limit && <button type="button" className="w-full py-1 text-emerald-300 underline" onClick={() => setLimit((l) => l + PAGE)}>Show more ({rows.length - limit} left)</button>}
          </div>
        </>
      )}
    </>
  );
}

export function SearchView({ query, onQuery, onSearch, result, onPick }) {
  return (
    <>
      <form className="flex shrink-0 flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); onSearch(); }}>
        <select className={INPUT} aria-label="Search mode" value={query.mode} onChange={(e) => onQuery({ ...query, mode: e.target.value })}>
          <option value="text">Text</option>
          <option value="hex">Hex bytes</option>
        </select>
        <input className={`${INPUT} flex-1`} aria-label="Search the image" placeholder={query.mode === 'hex' ? '1f 8b 08 ?? (?? matches any byte)' : 'Exact text, case-sensitive'}
          value={query.text} onChange={(e) => onQuery({ ...query, text: e.target.value })} />
        <button type="submit" className="min-h-[28px] rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 font-bold uppercase tracking-wide text-emerald-300">Find</button>
      </form>
      {result?.error && <div role="alert" className="text-rose-300">{result.error}</div>}
      {!result && <p className="text-slate-300">Search the whole image for a byte pattern or for text. Choose a match to see it in the hex pane.</p>}
      {result?.offsets && (
        <>
          <div className="shrink-0 text-slate-300"><b className="text-slate-50">{result.offsets.length}</b> match{result.offsets.length === 1 ? '' : 'es'}{result.truncated ? ' (stopped at the limit)' : ''}</div>
          <div className="max-h-[420px] min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-950/60 @md:max-h-none">
            <DataTable dense rowKey="offset" empty="Nothing found." onRowClick={(r) => onPick({ start: r.offset, end: r.offset + result.length })}
              rows={result.offsets.map((offset) => ({ offset }))}
              columns={[
                { key: 'offset', label: 'Offset', width: 96, render: (r) => <span className="text-emerald-300">{formatOffset(r.offset)}</span> },
                { key: 'context', label: 'Bytes from the match', render: (r) => <span className="break-all">{result.context(r.offset)}</span> }
              ]} />
          </div>
        </>
      )}
    </>
  );
}

const stopReason = (error) => (/junk|after (the )?end|trailing/i.test(error)
  ? 'Stream ended and other data follows it'
  : `Stopped early (${error}), so the output may be partial`);

export function DecompressView({ form, onForm, onRun, result, busy, onDownload, onScan }) {
  return (
    <div className="space-y-2">
      <p className="text-slate-300">Decompress a stream that starts at an offset, using the browser&apos;s DecompressionStream. Output decoded before a fault or trailing data is kept.</p>
      <div className="flex flex-wrap items-center gap-2 text-slate-300">
        <select className={INPUT} aria-label="Stream format" value={form.format} onChange={(e) => onForm({ ...form, format: e.target.value })}>
          {Object.entries(DECOMPRESS_FORMATS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        Start offset
        <input className={`${INPUT} w-28`} aria-label="Decompress offset" value={form.offset} onChange={(e) => onForm({ ...form, offset: e.target.value })} />
        <ToolbarButton icon={FileArchive} label="Decompress" active onClick={onRun} disabled={busy} />
      </div>
      {result && !result.data && <div role="alert" className="text-rose-300">{result.error}</div>}
      {result?.data && (
        <>
          <div role="status" className={result.complete ? 'text-emerald-300' : 'text-amber-300'}>
            {result.complete ? 'Complete' : stopReason(result.error)}. Output {fmtBytes(result.outputBytes)} from {formatOffset(result.offset)}.
          </div>
          <div className="flex flex-wrap gap-1.5">
            <ToolbarButton icon={Download} label="Download output" onClick={onDownload} disabled={!result.outputBytes} />
            <ToolbarButton icon={ScanSearch} label="Scan output" title="Analyze the decompressed bytes as a new image" onClick={onScan} disabled={!result.outputBytes || busy} />
          </div>
          <div data-testid="fw-output" className="max-h-64 overflow-auto rounded border border-slate-800 bg-slate-950 p-1.5"><HexDump bytes={result.data} length={256} /></div>
        </>
      )}
    </div>
  );
}

export function ReportView({ markdown, onJson, onMarkdown }) {
  return (
    <>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        <ToolbarButton icon={Download} label="Download JSON" onClick={onJson} />
        <ToolbarButton icon={Download} label="Download Markdown" onClick={onMarkdown} />
      </div>
      <p className="shrink-0 text-slate-300">Hits with their header fields and notes, the entropy summary and the string count. No image bytes and no string text.</p>
      <pre className="max-h-[420px] min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-2 text-slate-200 @md:max-h-none">{markdown}</pre>
    </>
  );
}
