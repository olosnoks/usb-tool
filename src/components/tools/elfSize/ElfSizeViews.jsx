import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FileDown, Search } from 'lucide-react';
import { DataTable, ToolbarButton } from '../../common/product';
import {
  aggregateMap, buildTree, capItems, demangle, diffRows, filterSymbols, formatBytes, formatDelta,
  groupByNamespace, layoutTree, toCsv,
} from '../../../utils/elfSize.js';

export const FIELD = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400';

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const downloadMarkdown = (name, text) => download(name, text, 'text/markdown');
const downloadCsv = (name, rows, cols) => download(name, toCsv(rows, cols), 'text/csv');
const stem = (name) => name.replace(/\.[^.]+$/, '');
const hexAddr = (n) => `0x${n.toString(16).padStart(8, '0')}`;
const pctOf = (n, total) => (total ? `${((n / total) * 100).toFixed(1)}%` : '-');

export function deltaTone(n) {
  return n > 0 ? 'text-rose-300' : n < 0 ? 'text-emerald-300' : 'text-slate-300';
}
export function Delta({ n }) {
  return <span className={`whitespace-nowrap font-bold tabular-nums ${deltaTone(n)}`}>{formatDelta(n)}</span>;
}

/** A size with a bar proportional to the largest row. */
function SizeCell({ size, max }) {
  return (
    <div className="ml-auto w-24">
      <div className="whitespace-nowrap font-bold tabular-nums text-slate-100">{formatBytes(size)}</div>
      <div className="h-1 rounded-sm bg-slate-800">
        <div className="h-full rounded-sm bg-cyan-400" style={{ width: `${max ? Math.max(1, (size / max) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

const Name = ({ children, title }) => <span title={title} className="block min-w-[10rem] break-all text-slate-100">{children}</span>;

/** Sorting by any column: returns the sorted rows and a header factory. */
function useSort(rows, initialKey, initialDir = -1) {
  const [sort, setSort] = useState({ key: initialKey, dir: initialDir });
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const x = a[sort.key];
    const y = b[sort.key];
    const cmp = typeof x === 'string' ? x.localeCompare(y) : (x ?? 0) - (y ?? 0);
    return cmp * sort.dir;
  }), [rows, sort]);
  const head = (key, label, firstDir = -1) => (
    <button
      type="button"
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : firstDir }))}
      className="inline-flex items-center gap-1 font-bold uppercase tracking-wider hover:text-slate-50"
    >
      {label}
      {sort.key === key && (sort.dir < 0 ? <ArrowDown className="h-3 w-3" aria-hidden="true" /> : <ArrowUp className="h-3 w-3" aria-hidden="true" />)}
    </button>
  );
  return [sorted, head];
}

function Filter({ label, value, onChange, placeholder }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950 px-2">
      <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-56 bg-transparent py-1 text-xs text-slate-100 outline-none placeholder:text-slate-400" />
    </span>
  );
}

function Select({ label, value, onChange, options, className = '' }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} ${className}`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

const Bar = ({ children }) => <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
const Note = ({ children }) => <p className="text-xs text-slate-300">{children}</p>;
const Frame = ({ children }) => <div className="min-w-0 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/90">{children}</div>;
export const Missing = ({ children }) => <p className="rounded-lg border border-dashed border-slate-700 bg-slate-950/70 px-4 py-6 text-center text-xs text-slate-300">{children}</p>;

/* ---------------- Symbols ---------------- */

export function SymbolsView({ elf, other }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [bind, setBind] = useState('all');
  const [region, setRegion] = useState('all');
  const [sectionSel, setSection] = useState('all');
  const [topN, setTopN] = useState('200');
  const [byNs, setByNs] = useState(false);
  const [pretty, setPretty] = useState(true);

  const sectionNames = useMemo(() => [...new Set((elf?.symbols || []).map((s) => s.section))].sort(), [elf]);
  // A section picked for an earlier file must not silently empty the table for a new one.
  const section = sectionNames.includes(sectionSel) ? sectionSel : 'all';
  const rows = useMemo(() => {
    if (!elf) return [];
    let change = null;
    if (other) {
      const asRows = (e) => e.symbols.map((s) => ({ key: s.name, size: s.size }));
      change = new Map(diffRows(asRows(elf), asRows(other)).map((r) => [r.key, r.delta]));
    }
    return filterSymbols(elf.symbols, { query, type, bind, region, section })
      .map((s, i) => ({ ...s, id: i, shown: (pretty ? demangle(s.name) : s.name) || '(unnamed)', delta: change?.get(s.name) ?? 0 }));
  }, [elf, other, query, type, bind, region, section, pretty]);
  const namespaces = useMemo(() => (byNs ? groupByNamespace(rows) : []), [byNs, rows]);
  const [sorted, head] = useSort(rows, 'size');
  if (!elf) return <Missing>Load an ELF file for build A to browse its symbol table. A map file alone has no symbol sizes.</Missing>;

  const limit = topN === 'all' ? Infinity : Number(topN);
  const total = rows.reduce((a, s) => a + s.size, 0);
  const max = rows.reduce((a, s) => Math.max(a, s.size), 0);
  const exportCsv = () => downloadCsv(`${stem(elf.name)}-symbols.csv`, byNs ? namespaces : sorted, byNs
    ? [{ key: 'name', label: 'namespace' }, { key: 'size', label: 'size' }, { key: 'count', label: 'symbols' }]
    : [{ key: 'shown', label: 'name' }, { key: 'name', label: 'raw name' }, { key: 'size', label: 'size' }, { key: 'typeName', label: 'type' }, { key: 'bindName', label: 'bind' }, { key: 'section', label: 'section' }, { key: 'region', label: 'region' }, { key: 'value', label: 'value' }]);

  const columns = [
    { key: 'size', label: head('size', 'Size'), align: 'right', width: '7rem', render: (s) => <SizeCell size={s.size} max={max} /> },
    { key: 'name', label: head('shown', 'Name', 1), render: (s) => <Name title={s.name}>{s.shown}</Name> },
    ...(other ? [{ key: 'delta', label: head('delta', 'Change in B'), align: 'right', render: (s) => (s.delta ? <Delta n={s.delta} /> : <span className="text-slate-400">same</span>) }] : []),
    { key: 'typeName', label: head('typeName', 'Type', 1) },
    { key: 'bindName', label: head('bindName', 'Bind', 1) },
    { key: 'section', label: head('section', 'Section', 1) },
    { key: 'region', label: head('region', 'Region', 1) },
    { key: 'value', label: head('value', 'Address', 1), render: (s) => <span className="tabular-nums">{hexAddr(s.value)}</span> },
  ];
  const all = (label, list) => [['all', label], ...list.map((v) => [v, v])];

  return (
    <>
      <Bar>
        <Filter label="Filter symbols" value={query} onChange={setQuery} placeholder="filter by name" />
        <Select label="Symbol type" value={type} onChange={setType} options={all('all types', ['FUNC', 'OBJECT', 'NOTYPE', 'TLS', 'IFUNC', 'COMMON', 'SECTION', 'FILE'])} />
        <Select label="Symbol binding" value={bind} onChange={setBind} options={all('all bindings', ['GLOBAL', 'LOCAL', 'WEAK'])} />
        <Select label="Region" value={region} onChange={setRegion} options={all('all regions', ['FLASH', 'RAM', 'DEBUG', 'ABS', 'UNDEF', 'COMMON', 'OTHER'])} />
        <Select label="Section" value={section} onChange={setSection} options={all('all sections', sectionNames)} className="max-w-[11rem]" />
        <Select label="Show top" value={topN} onChange={setTopN} options={['50', '200', '1000', 'all'].map((n) => [n, `top ${n}`])} />
        <label className="inline-flex items-center gap-1 text-xs text-slate-200"><input type="checkbox" checked={pretty} onChange={(e) => setPretty(e.target.checked)} /> demangle C++</label>
        <label className="inline-flex items-center gap-1 text-xs text-slate-200"><input type="checkbox" checked={byNs} onChange={(e) => setByNs(e.target.checked)} /> group by namespace</label>
        <span className="ml-auto"><ToolbarButton icon={FileDown} label="Export CSV" onClick={exportCsv} /></span>
      </Bar>
      <Note><b className="text-slate-100">{rows.length}</b> matching symbols, <b className="text-slate-100">{formatBytes(total)}</b> total.{rows.length > limit && !byNs ? ` Showing the first ${limit} in the current order.` : ''}</Note>
      <Frame>
        {byNs ? (
          <DataTable
            dense
            maxHeight="30rem"
            rows={namespaces.slice(0, limit)}
            rowKey="name"
            empty="No symbols match the filter."
            columns={[
              { key: 'size', label: 'Size', align: 'right', width: '7rem', render: (g) => <SizeCell size={g.size} max={namespaces[0]?.size} /> },
              { key: 'name', label: 'Namespace' },
              { key: 'count', label: 'Symbols', align: 'right' },
              { key: 'share', label: 'Share', align: 'right', render: (g) => pctOf(g.size, total) },
            ]}
          />
        ) : (
          <DataTable dense maxHeight="30rem" rows={sorted.slice(0, limit)} rowKey="id" columns={columns} empty="No symbols match the filter." />
        )}
      </Frame>
    </>
  );
}

/* ---------------- Objects ---------------- */

export function ObjectsView({ map }) {
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState(null);
  const agg = useMemo(() => (map ? aggregateMap(map) : { byLibrary: [], byObject: [] }), [map]);
  const q = query.trim().toLowerCase();
  const picked = agg.byLibrary.some((g) => g.name === library) ? library : null;
  const libRows = useMemo(() => agg.byLibrary.filter((g) => !q || g.name.toLowerCase().includes(q)), [agg, q]);
  const objRows = useMemo(() => agg.byObject.filter((g) => (!q || g.name.toLowerCase().includes(q)) && (!picked || g.library === picked)), [agg, q, picked]);
  const [libs, libHead] = useSort(libRows, 'size');
  const [objs, objHead] = useSort(objRows, 'size');
  if (!map) return <Missing>Load a GNU ld .map file for build A to see sizes per library and object file. An ELF alone does not record which file each byte came from.</Missing>;
  const total = agg.byLibrary.reduce((a, g) => a + g.size, 0);
  const columns = (head, max) => [
    { key: 'size', label: head('size', 'Size'), align: 'right', width: '7rem', render: (g) => <SizeCell size={g.size} max={max} /> },
    { key: 'name', label: head('name', 'File', 1), render: (g) => <Name>{g.name}</Name> },
    { key: 'share', label: '%', align: 'right', render: (g) => pctOf(g.size, total) },
    { key: 'count', label: head('count', 'Parts'), align: 'right' },
  ];
  return (
    <>
      <Bar>
        <Filter label="Filter objects" value={query} onChange={setQuery} placeholder="filter by library or object" />
        <Note>{formatBytes(total)} from {map.inputs.length} input sections. Click a library to list only its objects.</Note>
        <span className="ml-auto">
          <ToolbarButton icon={FileDown} label="Export object CSV" onClick={() => downloadCsv(`${stem(map.name)}-objects.csv`, objs, [{ key: 'name', label: 'file' }, { key: 'library', label: 'library' }, { key: 'size', label: 'size' }, { key: 'count', label: 'input sections' }])} />
        </span>
      </Bar>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 @4xl:grid-cols-2">
        <Frame>
          <h3 className="border-b border-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-100">By library</h3>
          <DataTable dense maxHeight="24rem" rows={libs.slice(0, 500)} rowKey="name" columns={columns(libHead, agg.byLibrary[0]?.size)} selectedKey={picked} onRowClick={(g) => setLibrary(picked === g.name ? null : g.name)} empty="Nothing matches." />
        </Frame>
        <Frame>
          <h3 className="break-all border-b border-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-100">{picked ? `Objects in ${picked}` : 'By object file'}</h3>
          <DataTable dense maxHeight="24rem" rows={objs.slice(0, 500)} rowKey="name" columns={columns(objHead, agg.byObject[0]?.size)} empty="Nothing matches." />
        </Frame>
      </div>
      {(libs.length > 500 || objs.length > 500) && <Note>Showing the first 500 rows; use the filter or export CSV for everything.</Note>}
    </>
  );
}

/* ---------------- Treemap ---------------- */

const TILE_HUES = [
  'bg-cyan-500/30 border-cyan-400/60', 'bg-violet-500/30 border-violet-400/60', 'bg-amber-500/25 border-amber-400/60',
  'bg-emerald-500/25 border-emerald-400/60', 'bg-sky-500/30 border-sky-400/60', 'bg-pink-500/25 border-pink-400/60',
  'bg-indigo-500/35 border-indigo-400/60', 'bg-teal-500/30 border-teal-400/60',
];
const CHANGE_TILES = {
  grew: ['bg-rose-500/45 border-rose-300', 'grew'],
  added: ['bg-amber-500/50 border-amber-300', 'new in B'],
  shrank: ['bg-emerald-500/40 border-emerald-300', 'shrank'],
  same: ['bg-slate-800 border-slate-600', 'unchanged'],
};
const MAX_TILES = 600;
const VW = 1000;
const VH = 440;

/** Treemap items of one build from its ELF symbols or its map input sections. */
function treeItems(slot, source) {
  if (source === 'elf') {
    return (slot.elf?.symbols || []).filter((s) => s.size > 0 && s.region !== 'DEBUG').map((s) => ({
      value: s.size, path: [s.region, s.section, demangle(s.name) || '(unnamed)'], region: s.region, group: s.section, id: s.name,
    }));
  }
  return (slot.map?.inputs || []).map((i) => ({
    value: i.size, path: i.member ? [i.section, i.library, i.member] : [i.section, i.library], region: i.region, group: i.library, id: `${i.section}\u0000${i.file}`,
  }));
}

function sumById(items) {
  const m = new Map();
  for (const i of items) m.set(i.id, (m.get(i.id) || 0) + i.value);
  return m;
}

export function TreemapView({ a, b, initialGrowth = false }) {
  const [source, setSource] = useState('elf');
  const [regionSel, setRegionSel] = useState('all');
  const [growth, setGrowth] = useState(initialGrowth);
  const [picked, setPicked] = useState(null);
  const sources = ['elf', 'map'].filter((k) => a[k]);
  const src = sources.includes(source) ? source : sources[0];
  const canGrow = !!(src && b[src]);
  const showGrowth = growth && canGrow;
  const slot = showGrowth ? b : a;
  const items = useMemo(() => (src ? treeItems(slot, src) : []), [slot, src]);
  const before = useMemo(() => (showGrowth ? sumById(treeItems(a, src)) : null), [a, src, showGrowth]);
  const after = useMemo(() => (showGrowth ? sumById(items) : null), [items, showGrowth]);
  const regions = useMemo(() => [...new Set(items.map((i) => i.region))].sort(), [items]);
  const region = regions.includes(regionSel) ? regionSel : 'all';
  if (!src) return <Missing>Load an ELF or a map file for build A to draw the treemap.</Missing>;

  const filtered = items.filter((i) => region === 'all' || i.region === region);
  const total = filtered.reduce((s, i) => s + i.value, 0);
  const capped = capItems(filtered, MAX_TILES);
  // Leaves are looked up by their tree key to recover the item they came from.
  const byKey = new Map(capped.map((i) => [`\u0001${i.path.join('\u0001')}`, i]));
  const tiles = layoutTree(buildTree(capped), 0, 0, VW, VH).filter((r) => r.depth > 0 && r.leaf && r.w > 0 && r.h > 0);
  const groups = [...new Set(filtered.map((i) => i.group))].sort();
  const changeOf = (item) => {
    if (!item?.id) return 'same';
    if (!before.has(item.id)) return 'added';
    const d = after.get(item.id) - before.get(item.id);
    return d > 0 ? 'grew' : d < 0 ? 'shrank' : 'same';
  };
  const tone = (item) => {
    if (!item || item.other) return 'bg-slate-800 border-slate-600';
    return showGrowth ? CHANGE_TILES[changeOf(item)][0] : TILE_HUES[groups.indexOf(item.group) % TILE_HUES.length];
  };
  const selected = picked ? tiles.find((t) => t.key === picked) : null;
  const selectedItem = selected && byKey.get(selected.key);

  return (
    <>
      <Bar>
        {sources.length > 1 && (
          <Select label="Treemap source" value={src} onChange={setSource} options={[['elf', 'ELF symbols: region > section > symbol'], ['map', 'Map inputs: section > library > object']]} />
        )}
        <Select label="Region filter" value={region} onChange={setRegionSel} options={[['all', 'all regions'], ...regions.map((r) => [r, r])]} />
        <ToolbarButton label="Highlight growth" active={showGrowth} disabled={!canGrow} title={canGrow ? 'Draw build B and colour what changed since build A' : 'Load the same kind of file for build B first'} onClick={() => setGrowth((g) => !g)} />
        <Note>Build {showGrowth ? 'B' : 'A'}: <b className="text-slate-100">{formatBytes(total)}</b> in {filtered.length} items{filtered.length > MAX_TILES ? `, ${MAX_TILES - 1} largest drawn` : ''}</Note>
      </Bar>
      <div role="status" className="min-h-[1.75rem] rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200">
        {selected ? (
          <span className="break-all">
            {selected.key.split('\u0001').slice(1).join(' › ')}: <b className="text-slate-50">{formatBytes(selected.value)}</b> ({pctOf(selected.value, total)})
            {showGrowth && selectedItem?.id && <> · change <Delta n={after.get(selectedItem.id) - (before.get(selectedItem.id) || 0)} /></>}
          </span>
        ) : 'Click a box for its full path and size. Box area is proportional to bytes.'}
      </div>
      {tiles.length === 0 ? <Missing>Nothing to draw for this selection.</Missing> : (
        <div data-testid="elf-treemap" role="group" aria-label="Size treemap" className="relative h-80 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
          {tiles.map((t) => {
            const item = byKey.get(t.key);
            const label = `${t.key.split('\u0001').slice(1).join(' > ')}: ${formatBytes(t.value)}`;
            return (
              <button
                key={t.key}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => setPicked(t.key)}
                style={{ left: `${(t.x / VW) * 100}%`, top: `${(t.y / VH) * 100}%`, width: `${(t.w / VW) * 100}%`, height: `${(t.h / VH) * 100}%` }}
                className={`absolute overflow-hidden border text-left leading-tight hover:brightness-125 ${tone(item)} ${picked === t.key ? 'z-10 ring-2 ring-slate-100' : ''}`}
              >
                {t.w > 60 && t.h > 20 && (
                  <span className="block truncate px-1 text-xs font-bold text-slate-50">{t.name}</span>
                )}
                {t.w > 60 && t.h > 40 && <span className="block truncate px-1 text-xs text-slate-200">{formatBytes(t.value)}</span>}
              </button>
            );
          })}
        </div>
      )}
      <ul aria-label="Legend" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-200">
        {(showGrowth ? Object.values(CHANGE_TILES) : groups.slice(0, TILE_HUES.length).map((g, i) => [TILE_HUES[i], g])).map(([cls, label]) => (
          <li key={label} className="inline-flex min-w-0 items-center gap-1.5"><span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-sm border ${cls}`} /><span className="break-all">{label}</span></li>
        ))}
        {!showGrowth && groups.length > TILE_HUES.length && <li className="text-slate-300">colours repeat after {TILE_HUES.length}</li>}
      </ul>
    </>
  );
}

/* ---------------- Sections ---------------- */

export function SectionsView({ elf, map }) {
  const table = (title, rows, columns, empty) => (
    <Frame>
      <h3 className="break-all border-b border-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
      <DataTable dense maxHeight="22rem" rows={rows} rowKey={(r, i) => i} columns={columns} empty={empty} />
    </Frame>
  );
  const addr = (key, label) => ({ key, label, render: (r) => <span className="tabular-nums">{hexAddr(r[key])}</span> });
  const bytes = (key, label) => ({ key, label, align: 'right', render: (r) => (r[key] ? formatBytes(r[key]) : '-') });
  return (
    <>
      {elf && (
        <>
          <Note>{elf.bits}-bit {elf.endian} {elf.machineName} {elf.typeName}, {elf.symbols.length} symbols ({elf.symbolTableName || 'no symbol table'}). FLASH image {formatBytes(elf.flashBytes)}, static RAM {formatBytes(elf.ramBytes)}.</Note>
          {table(`Loaded sections (${elf.name})`, elf.sections.filter((s) => s.index > 0 && (s.loaded || s.size > 0)), [
            { key: 'name', label: 'Section' }, { key: 'typeName', label: 'Type' }, { key: 'flagStr', label: 'Flags' }, { key: 'region', label: 'Region' },
            addr('addr', 'Address'), addr('lma', 'LMA'), bytes('size', 'Size'), bytes('flashBytes', 'Flash'), bytes('ramBytes', 'RAM'),
          ], 'No sections.')}
          {elf.segments.length > 0 && table('Program headers', elf.segments, [
            { key: 'index', label: '#' }, { key: 'typeName', label: 'Type' }, { key: 'flagStr', label: 'Flags' },
            addr('vaddr', 'Virtual addr'), addr('paddr', 'Physical (LMA)'), bytes('filesz', 'File size'), bytes('memsz', 'Mem size'),
          ])}
        </>
      )}
      {map && (
        <>
          {map.regions.length === 0 && <Missing>This map has no &quot;Memory Configuration&quot; block, so there are no region usage bars.</Missing>}
          {map.regions.length > 0 && table(`Memory regions (${map.name})`, map.regions, [
            { key: 'name', label: 'Region' }, addr('origin', 'Origin'), bytes('length', 'Length'), { key: 'attributes', label: 'Attr' }, bytes('used', 'Used'),
            { key: 'usedPct', label: '%', align: 'right', render: (r) => `${r.usedPct.toFixed(1)}%` },
          ])}
          {table('Output sections', map.outputSections.filter((s) => s.size), [
            { key: 'name', label: 'Section' }, addr('addr', 'Address'), addr('lma', 'Load address'), bytes('size', 'Size'),
            { key: 'region', label: 'Region (run)' }, { key: 'lmaRegion', label: 'Region (load)' },
          ], 'No output sections found.')}
          {!map.hasLinkerMap && <p className="text-xs text-amber-300">No &quot;Linker script and memory map&quot; header; input-section detail may be missing.</p>}
        </>
      )}
    </>
  );
}

/* ---------------- Compare ---------------- */

const KINDS = { sections: ['sections (ELF)', 'section'], symbols: ['symbols (ELF)', 'symbol'], objects: ['object files (map)', 'object'], libraries: ['libraries (map)', 'library'] };

export function CompareView({ a, b }) {
  const [what, setWhat] = useState('symbols');
  const [filter, setFilter] = useState('changed');
  const [query, setQuery] = useState('');
  const [minDelta, setMinDelta] = useState('0');
  const hasB = !!(b.elf || b.map);
  const diffs = useMemo(() => {
    const out = {};
    if (a.elf && b.elf) {
      const sec = (e) => e.sections.filter((s) => s.loaded).map((s) => ({ key: s.name, size: s.size }));
      const sym = (e) => e.symbols.filter((s) => s.size > 0).map((s) => ({ key: s.name, size: s.size }));
      out.symbols = diffRows(sym(a.elf), sym(b.elf));
      out.sections = diffRows(sec(a.elf), sec(b.elf));
    }
    if (a.map && b.map) {
      const oa = aggregateMap(a.map);
      const ob = aggregateMap(b.map);
      const rows = (l) => l.map((g) => ({ key: g.name, size: g.size }));
      out.objects = diffRows(rows(oa.byObject), rows(ob.byObject));
      out.libraries = diffRows(rows(oa.byLibrary), rows(ob.byLibrary));
    }
    return out;
  }, [a, b]);

  const available = Object.keys(KINDS).filter((k) => diffs[k]);
  const active = diffs[what] ? what : available[0];
  const all = (active && diffs[active]) || [];
  if (!(a.elf || a.map) || !hasB) return <Missing>Load build A (old) and build B (new) to compare. Symbol diffs need an ELF in both; object diffs need a map in both.</Missing>;
  if (!active) return <Missing>Nothing to compare yet: load an ELF in both builds (symbols and sections) and/or a map in both (objects and libraries).</Missing>;

  const q = query.trim().toLowerCase();
  const min = Number(minDelta) || 0;
  const shown = all.filter((r) => (filter === 'all' || r.status === filter || (filter === 'changed' && r.status !== 'same'))
    && Math.abs(r.delta) >= min && (!q || r.key.toLowerCase().includes(q) || demangle(r.key).toLowerCase().includes(q)));
  const max = all.reduce((m, r) => Math.max(m, Math.abs(r.delta)), 0);
  const grown = all.reduce((s, r) => s + Math.max(0, r.delta), 0);
  const freed = all.reduce((s, r) => s + Math.min(0, r.delta), 0);
  const exportCsv = () => downloadCsv(`compare-${active}.csv`, shown, [
    { key: 'key', label: KINDS[active][1] }, { key: 'before', label: 'build A bytes' }, { key: 'after', label: 'build B bytes' }, { key: 'delta', label: 'delta bytes' }, { key: 'status', label: 'status' },
  ]);

  return (
    <>
      <Bar>
        <Select label="Compare what" value={active} onChange={setWhat} options={available.map((k) => [k, KINDS[k][0]])} />
        <Select label="Change filter" value={filter} onChange={setFilter} options={['changed', 'grew', 'shrank', 'added', 'removed', 'all'].map((v) => [v, v])} />
        <label className="inline-flex items-center gap-1 text-xs text-slate-300">min change <input aria-label="Minimum delta" value={minDelta} onChange={(e) => setMinDelta(e.target.value)} className={`w-20 ${FIELD}`} /> B</label>
        <Filter label="Filter compare" value={query} onChange={setQuery} placeholder="filter by name" />
        <span className="ml-auto"><ToolbarButton icon={FileDown} label="Export CSV" onClick={exportCsv} /></span>
      </Bar>
      <Note>{shown.length} of {all.length} rows, largest growth first. Grown <Delta n={grown} />, freed <Delta n={freed} />, net <Delta n={grown + freed} />.</Note>
      <Frame>
        <DataTable
          dense
          maxHeight="30rem"
          rows={shown.slice(0, 1000)}
          rowKey="key"
          empty="No rows match."
          columns={[
            {
              key: 'delta', label: 'Change', align: 'right', width: '8rem', render: (r) => (
                <div className="ml-auto w-28">
                  <Delta n={r.delta} />
                  <div className="h-1 rounded-sm bg-slate-800"><div className={`h-full rounded-sm ${r.delta > 0 ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${max ? (Math.abs(r.delta) / max) * 100 : 0}%` }} /></div>
                </div>
              ),
            },
            { key: 'key', label: KINDS[active][1], render: (r) => <Name title={r.key}>{demangle(r.key) || '(unnamed)'}</Name> },
            { key: 'status', label: 'Status', render: (r) => <span className={r.status === 'added' ? 'font-bold text-amber-300' : deltaTone(r.delta)}>{r.status}</span> },
            { key: 'before', label: 'A', align: 'right', render: (r) => formatBytes(r.before) },
            { key: 'after', label: 'B', align: 'right', render: (r) => formatBytes(r.after) },
          ]}
        />
      </Frame>
      {shown.length > 1000 && <Note>Showing the first 1000 rows; export CSV for all.</Note>}
    </>
  );
}
