import React, { useState } from 'react';
import { ArrowLeftRight, ClipboardCopy, FileDown, FlaskConical, GitCompare, Layers, LayoutGrid, List, Ruler, Rows3, Trash2, Upload } from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { isElf, parseElf, parseMapFile, formatBytes, parseSize, regionUsage, sizeReport } from '../../utils/elfSize.js';
import { sampleBuilds } from '../../data/samples/elf-sizeSample.js';
import { CompareView, Delta, FIELD, ObjectsView, SectionsView, SymbolsView, TreemapView, downloadMarkdown } from './elfSize/ElfSizeViews.jsx';

/**
 * ELF / GNU ld map size profiler. Fully offline: files are read in the browser and never uploaded.
 * Slot A is the primary (old) build; slot B is the comparison (new) build. Each slot takes an
 * ELF and/or a GNU ld .map file (detected by content, not by extension).
 */

const TABS = [
  ['treemap', 'Treemap', LayoutGrid],
  ['symbols', 'Symbols', List],
  ['objects', 'Objects', Layers],
  ['sections', 'Sections', Rows3],
  ['compare', 'Compare', GitCompare],
];
const SLOT_LABEL = { A: 'Build A (primary)', B: 'Build B (compare)' };
const emptySlot = () => ({ elf: null, map: null, errors: [] });
const emptySlots = () => ({ A: emptySlot(), B: emptySlot() });
const isLoaded = (s) => !!(s.elf || s.map);

function sampleSlots() {
  const data = sampleBuilds();
  const slot = (d) => ({
    elf: { name: d.elfName, fileSize: d.elfBytes.length, ...parseElf(d.elfBytes) },
    map: { name: d.mapName, fileSize: d.mapText.length, ...parseMapFile(d.mapText) },
    errors: [],
  });
  return { A: slot(data.A), B: slot(data.B) };
}

/** Parse one user file into { elf } or { map }. Throws with a readable message. */
export function readBuildFile(name, size, bytes) {
  if (isElf(bytes)) return { elf: { name, fileSize: size, ...parseElf(bytes) } };
  if (/\.(bin|hex|uf2|dfu)$/i.test(name)) throw new Error('a flashable image has no size information; load the .elf or the .map from the build folder');
  return { map: { name, fileSize: size, ...parseMapFile(new TextDecoder().decode(bytes)) } };
}

/** The memory budget: one bar per region for build A, with build B's change. */
export function Budget({ a, b, limits, onLimit }) {
  const rows = regionUsage(a, limits);
  const other = regionUsage(b, limits);
  const fromElf = rows[0]?.source === 'elf';
  if (!rows.length) return null;
  return (
    <section aria-label="Memory budget" className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/90">
      {rows.map((r) => {
        const pct = r.length ? (r.used / r.length) * 100 : null;
        const next = other.find((x) => x.name === r.name && x.source === r.source);
        const change = next ? next.used - r.used : null;
        const tone = pct > 90 ? ['bg-rose-400', 'text-rose-300'] : pct > 75 ? ['bg-amber-400', 'text-amber-300'] : ['bg-cyan-400', 'text-cyan-300'];
        const width = (n) => `${Math.max(0, Math.min(100, (n / r.length) * 100))}%`;
        return (
          <div key={r.name} data-region={r.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 px-3 py-2 last:border-b-0">
            <span className="w-24 break-all text-sm font-bold uppercase tracking-wider text-slate-100">{r.name}</span>
            <span className={`w-20 text-2xl font-bold tabular-nums ${pct === null ? 'text-slate-300' : tone[1]}`}>{pct === null ? '—' : `${pct.toFixed(1)}%`}</span>
            <div className="min-w-[10rem] flex-1">
              {pct === null ? (
                <span className="text-xs text-slate-300">No limit set: type this part&apos;s {r.name} size to get a usage bar.</span>
              ) : (
                <div role="meter" aria-label={`${r.name} usage`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="relative h-4 overflow-hidden rounded border border-slate-700 bg-slate-900">
                  <div className={`absolute inset-y-0 left-0 ${tone[0]}`} style={{ width: width(r.used) }} />
                  {change > 0 && <div title="Growth in build B" className="absolute inset-y-0 bg-rose-500/70" style={{ left: width(r.used), width: width(Math.min(change, r.length - r.used)) }} />}
                  {change < 0 && <div title="Freed in build B" className="absolute inset-y-0 bg-emerald-500/80" style={{ left: width(next.used), width: width(-change) }} />}
                </div>
              )}
              <div className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-slate-300">
                <span><b className="tabular-nums text-slate-100">{formatBytes(r.used)}</b>{r.length ? ` of ${formatBytes(r.length)}` : ' used'}</span>
                {r.length !== null && (r.used > r.length
                  ? <b className="text-rose-300">OVER by {formatBytes(r.used - r.length)}</b>
                  : <span>{formatBytes(r.length - r.used)} free</span>)}
              </div>
            </div>
            {change !== null && (
              <span className="w-40 text-xs text-slate-300">
                B: <Delta n={change} />
                {r.length && next.used > r.length ? <b className="block text-rose-300">B does not fit</b> : <span className="block tabular-nums">{formatBytes(next.used)}{r.length ? ` (${((next.used / r.length) * 100).toFixed(1)}%)` : ''}</span>}
              </span>
            )}
            {fromElf && (
              <label className="flex items-center gap-1 text-xs text-slate-300">
                limit
                <input
                  aria-label={`${r.name} limit`}
                  value={limits[r.name]}
                  onChange={(e) => onLimit(r.name, e.target.value)}
                  placeholder="e.g. 512K"
                  className={`w-24 ${FIELD} ${limits[r.name] && !parseSize(limits[r.name]) ? 'border-rose-400' : ''}`}
                />
              </label>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** initialSample / initialTab exist for tests. */
export default function ElfSizeWorkbench({ onLogMessage, initialSample = false, initialTab = 'treemap' }) {
  const [slots, setSlots] = useState(() => (initialSample ? sampleSlots() : emptySlots()));
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState({ FLASH: '', RAM: '' });
  const [notice, setNotice] = useState('');
  const { A: a, B: b } = slots;
  const any = isLoaded(a) || isLoaded(b);
  const errors = [...a.errors, ...b.errors];

  const loadInto = async (key, fileList) => {
    setBusy(true);
    setNotice('');
    const found = {};
    const failed = [];
    for (const f of Array.from(fileList || [])) {
      try {
        Object.assign(found, readBuildFile(f.name, f.size, new Uint8Array(await f.arrayBuffer())));
      } catch (e) {
        failed.push(`${f.name}: ${e.message}`);
      }
    }
    // Sample data never mixes with user files.
    const good = found.elf || found.map;
    setSlots((s) => {
      const base = sample && good ? emptySlots() : s;
      return { ...base, [key]: { ...base[key], ...found, errors: failed } };
    });
    if (good) setSample(false);
    setBusy(false);
    if (failed.length) onLogMessage?.(`ELF/map load failed: ${failed.join('; ')}`, 'error');
    else if (good) onLogMessage?.(`Loaded ${[found.elf?.name, found.map?.name].filter(Boolean).join(' + ')} as build ${key}`, 'info');
  };

  const loadExample = () => {
    setSlots(sampleSlots());
    setSample(true);
    setNotice('');
    setTab('treemap');
  };
  const clear = (key) => setSlots((s) => ({ ...s, [key]: emptySlot() }));
  const clearAll = () => { setSlots(emptySlots()); setSample(false); setNotice(''); };
  const swap = () => setSlots((s) => ({ A: s.B, B: s.A }));

  const report = () => sizeReport(a, b, { limits, sample });
  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setNotice('Report copied');
    } catch {
      setNotice('The browser blocked the clipboard; use Save report');
    }
  };

  const status = busy ? { state: 'busy', label: 'Reading' }
    : errors.length ? { state: 'error', label: 'Load failed' }
      : sample ? { state: 'idle', label: 'SAMPLE' }
        : any ? { state: 'ready', label: isLoaded(a) && isLoaded(b) ? 'A + B loaded' : `Build ${isLoaded(a) ? 'A' : 'B'} loaded` }
          : { state: 'idle', label: 'No build' };

  const slotStrip = (key) => {
    const s = slots[key];
    const primary = key === 'A' && !any;
    return (
      <div
        data-slot={key}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); loadInto(key, e.dataTransfer.files); }}
        className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-2"
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-lg font-bold ${key === 'A' ? 'border-cyan-400/60 text-cyan-300' : 'border-violet-400/60 text-violet-300'}`}>{key}</span>
        <div className="min-w-[8rem] flex-1 text-xs font-bold uppercase tracking-wider text-slate-100">{SLOT_LABEL[key]}</div>
        <label className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wide focus-within:ring-2 focus-within:ring-cyan-300 ${primary ? 'border-transparent bg-cyan-400 text-slate-950 hover:bg-cyan-300' : 'border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
          <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Choose ELF and/or .map
          <input
            type="file"
            multiple
            accept=".elf,.axf,.out,.map,.txt,.o"
            className="sr-only"
            aria-label={`Load files for build ${key}`}
            onChange={(e) => { loadInto(key, e.target.files); e.target.value = ''; }}
          />
        </label>
        <ToolbarButton icon={Trash2} title={`Clear build ${key}`} disabled={!isLoaded(s) && !s.errors.length} onClick={() => clear(key)} />
        <div className="w-full break-all text-xs text-slate-300">
          {s.elf && <div>ELF: {s.elf.name} ({formatBytes(s.elf.fileSize)})</div>}
          {s.map && <div>MAP: {s.map.name} ({formatBytes(s.map.fileSize)})</div>}
          {!isLoaded(s) && <div>{key === 'A' ? 'Drop an ELF and/or .map here' : 'Optional: drop the newer build here'}</div>}
        </div>
        {s.errors.map((er) => <p key={er} role="alert" className="w-full break-all text-xs text-rose-300">{er}</p>)}
      </div>
    );
  };

  // The sample notice sits in the fixed strip so it cannot be scrolled out of view.
  const toolbar = (
    <div className="flex flex-col gap-1.5">
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      <ToolbarButton icon={FlaskConical} label="Load example" title="Two made-up versions of a small firmware" onClick={loadExample} />
      <ToolbarButton icon={ArrowLeftRight} label="Swap A/B" disabled={!any} onClick={swap} />
      <ToolbarButton icon={Trash2} label="Clear all" disabled={!any && !errors.length} onClick={clearAll} />
      <ToolbarSeparator />
      <ToolbarButton icon={ClipboardCopy} label="Copy report" variant={isLoaded(a) ? 'primary' : 'ghost'} title="Markdown summary of build A and the change to build B" disabled={!isLoaded(a)} onClick={copyReport} />
      <ToolbarButton icon={FileDown} label="Save report" disabled={!isLoaded(a)} onClick={() => downloadMarkdown('size-report.md', report())} />
      {notice && <span role="status" className="text-xs text-slate-200">{notice}</span>}
    </div>
      {sample && <DemoBanner className="!py-1.5">Made-up example firmware (&quot;weather-node&quot; v1.4.0 and v1.5.0). It is not a real build.</DemoBanner>}
    </div>
  );

  return (
    <ProductShell
      title="ELF / Map Size Analyzer"
      subtitle="Where did the flash and RAM go?"
      icon={Ruler}
      accent="cyan"
      surface="grid"
      brand="MAP-SIZE"
      status={status}
      toolbar={toolbar}
      footer={<span>Files are read in this browser only and never uploaded.</span>}
    >
      <div className="grid shrink-0 grid-cols-1 gap-2 @3xl:grid-cols-2">
        {slotStrip('A')}
        {slotStrip('B')}
      </div>
      {!any ? (
        <EmptyState
          icon={Ruler}
          title="Load a firmware build"
          body="Load an ELF (.elf, .axf, .out) and/or a GNU ld map (.map) for build A. You get FLASH and RAM budgets, a treemap, symbol and object tables, and a diff once build B is loaded."
          action={<ToolbarButton icon={FlaskConical} label="Load example build" onClick={loadExample} />}
        />
      ) : (
        <>
          <Budget a={a} b={b} limits={limits} onLimit={(name, value) => setLimits((l) => ({ ...l, [name]: value }))} />
          <div role="tablist" className="flex shrink-0 flex-wrap gap-1 border-b border-slate-700">
            {TABS.map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          {!isLoaded(a) && tab !== 'compare' ? (
            <p className="rounded-lg border border-dashed border-slate-700 px-4 py-6 text-center text-xs text-slate-300">Build A is empty. Load it, or press Swap A/B to look at the build you loaded.</p>
          ) : (
            <>
              {tab === 'treemap' && <TreemapView a={a} b={b} />}
              {tab === 'symbols' && <SymbolsView elf={a.elf} other={b.elf} />}
              {tab === 'objects' && <ObjectsView map={a.map} />}
              {tab === 'sections' && <SectionsView elf={a.elf} map={a.map} />}
              {tab === 'compare' && <CompareView a={a} b={b} />}
            </>
          )}
        </>
      )}
    </ProductShell>
  );
}
