import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Cpu, FolderOpen, FlaskConical, Scissors, Square } from 'lucide-react';
import { EmptyState, ProductShell, SplitPane, ToolbarButton, useAccent } from '../common/product';
import { DemoBanner } from '../common/DemoNotice.jsx';
import {
  scanSignatures, entropyProfile, entropySummary, highEntropyRegions, autoBlockSize, extractStrings,
  carveRangeForHit, carveBytes, decompressStream, buildReport, reportToMarkdown, formatOffset, parseOffset,
  parseSearchPattern, findAll, asciiOf
} from '../../utils/firmwareAnalyzer.js';
import { buildExampleImage, EXAMPLE_IMAGE_NAME } from '../../data/samples/firmware-analyzerSample.js';
import {
  DecompressView, EntropyView, HexPane, HitInspector, OverviewMap, ReportView, SearchView, SignatureView,
  StringsView, fmtBytes
} from './FirmwareAnalyzerViews.jsx';

/**
 * Firmware Image Analyzer: signature scan, to-scale file map, entropy, strings,
 * byte search, hex, carving and gzip/zlib decompression. Everything runs on the
 * file you pick, in this browser; nothing is uploaded. String text and search
 * terms are never written to the Session Log.
 */

const MAX_BYTES = 64 * 1024 * 1024;
const TABS = [['signatures', 'Signatures'], ['entropy', 'Entropy'], ['strings', 'Strings'], ['search', 'Search'], ['decompress', 'Decompress'], ['report', 'Report']];
const BUSY_LABEL = { load: 'Reading', scan: 'Scanning', entropy: 'Entropy', strings: 'Strings', decompress: 'Decompressing' };

function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function OpenButton({ onFile, primary, label }) {
  const a = useAccent('emerald');
  return (
    <label className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wide focus-within:ring-2 focus-within:ring-emerald-400 ${primary ? `border-transparent ${a.solid} ${a.glow}` : 'border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" /> {label}
      <input type="file" className="sr-only" aria-label={label} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}

const emptyDoc = (image) => ({
  image, scan: null, profile: null, strings: null, selected: null, offset: 0, mark: null,
  search: null, output: null, form: { format: 'gzip', offset: '0' }, note: ''
});

/** `initialDoc` lets a test render the loaded layout without a browser. */
export default function FirmwareAnalyzerWorkbench({ onLogMessage, initialDoc = null }) {
  const log = (text, level) => onLogMessage?.(text, level);
  const [doc, setDoc] = useState(initialDoc ? { ...emptyDoc(initialDoc.image), ...initialDoc } : null);
  const [parents, setParents] = useState([]); // images this one was cut or unpacked from
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('signatures');
  const [stringOptions, setStringOptions] = useState({ minLen: 6, ascii: true, utf16: true });
  const [query, setQuery] = useState({ mode: 'text', text: '' });
  const jobRef = useRef(null);

  const patch = (p) => setDoc((d) => (d ? { ...d, ...p } : d));
  useEffect(() => () => jobRef.current?.abort(), []);

  // One job at a time: a new one cancels the old, and only the current job may
  // write results, so a slow scan can never land on a file loaded after it.
  const startJob = (kind) => {
    jobRef.current?.abort();
    const ac = new AbortController();
    jobRef.current = ac;
    setBusy(kind);
    setProgress(0);
    setError('');
    const live = () => jobRef.current === ac && !ac.signal.aborted;
    return {
      signal: ac.signal,
      live,
      onProgress: (f) => { if (live()) setProgress(f); },
      end: () => { if (jobRef.current === ac) { jobRef.current = null; setBusy(null); } },
      fail: (what, e) => {
        if (jobRef.current !== ac) return;
        setError(e?.name === 'AbortError' ? `${what} cancelled.` : `${what} failed: ${e?.message || e}`);
      }
    };
  };

  const analyze = async (image) => {
    const job = startJob('scan');
    setDoc(emptyDoc(image));
    setTab('signatures');
    try {
      const scan = await scanSignatures(image.bytes, { signal: job.signal, onProgress: job.onProgress });
      if (!job.live()) return;
      const first = scan.hits[0];
      patch({ scan, selected: first ? 0 : null, offset: first ? first.offset - (first.offset % 16) : 0 });
      setBusy('entropy');
      setProgress(0);
      const profile = await entropyProfile(image.bytes, { blockSize: autoBlockSize(image.bytes.length), signal: job.signal, onProgress: job.onProgress });
      if (!job.live()) return;
      patch({ profile });
      log(`Analyzed ${image.name}: ${scan.hits.length} signature hit(s).`, 'info');
    } catch (e) {
      job.fail('Analysis', e);
    } finally {
      job.end();
    }
  };

  const loadFile = async (picked) => {
    if (!picked) return;
    if (picked.size > MAX_BYTES) {
      setError(`That file is ${fmtBytes(picked.size)}. The limit is ${fmtBytes(MAX_BYTES)} so the browser can hold it in memory.`);
      return;
    }
    if (picked.size === 0) {
      setError(`${picked.name} is empty (0 bytes).`);
      return;
    }
    const job = startJob('load');
    try {
      const bytes = new Uint8Array(await picked.arrayBuffer());
      if (!job.live()) return;
      job.end();
      setParents([]);
      await analyze({ name: picked.name, bytes, sample: false });
    } catch (e) {
      job.fail('Reading the file', e);
      job.end();
    }
  };

  const loadExample = async () => {
    const job = startJob('load');
    try {
      const bytes = await buildExampleImage();
      if (!job.live()) return;
      job.end();
      setParents([]);
      await analyze({ name: EXAMPLE_IMAGE_NAME, bytes, sample: true });
    } catch (e) {
      job.fail('Building the example', e);
      job.end();
    }
  };

  const openChild = async (name, bytes) => {
    setParents((p) => [...p, doc]);
    await analyze({ name, bytes, sample: doc.image.sample });
  };
  const goBack = () => {
    jobRef.current?.abort();
    jobRef.current = null;
    setBusy(null);
    setError('');
    setDoc(parents[parents.length - 1]);
    setParents((p) => p.slice(0, -1));
  };
  const cancel = () => { jobRef.current?.abort(); };

  const image = doc?.image ?? null;
  const bytes = image?.bytes ?? null;
  const hits = useMemo(() => doc?.scan?.hits ?? [], [doc?.scan]);
  const hit = doc && doc.selected !== null ? hits[doc.selected] ?? null : null;
  const range = hit ? carveRangeForHit(hit, hits, bytes.length) : null;

  const show = (offset, mark = null) => patch({ offset: offset - (offset % 16), mark });
  const selectHit = (index) => patch({ selected: index, offset: hits[index].offset - (hits[index].offset % 16), mark: null, note: '' });

  const regionName = () => `${image.name}.${formatOffset(hit.offset).toLowerCase()}.${hit.id.replace(/[^a-z0-9-]/gi, '')}.bin`;
  const onCarve = () => {
    const data = carveBytes(bytes, range.start, range.end);
    if (data.length === 0) return;
    download(regionName(), data);
    patch({ note: `Carved ${fmtBytes(data.length)} from ${formatOffset(range.start)} to ${formatOffset(range.end)} (end set by ${range.basis}).` });
    log(`Carved ${data.length} bytes at ${formatOffset(range.start)} from ${image.name}.`, 'info');
  };

  const onStrings = async () => {
    const job = startJob('strings');
    const minLen = Math.max(1, Math.floor(Number(stringOptions.minLen)) || 6);
    try {
      const r = await extractStrings(bytes, { minLen, ascii: stringOptions.ascii, utf16: stringOptions.utf16, maxResults: 20000, signal: job.signal, onProgress: job.onProgress });
      if (job.live()) patch({ strings: { strings: r.strings, truncated: r.truncated, minLength: minLen } });
    } catch (e) {
      job.fail('String extraction', e);
    } finally {
      job.end();
    }
  };

  const onBlockSize = async (blockSize) => {
    const job = startJob('entropy');
    try {
      const profile = await entropyProfile(bytes, { blockSize, signal: job.signal, onProgress: job.onProgress });
      if (job.live()) patch({ profile });
    } catch (e) {
      job.fail('Entropy', e);
    } finally {
      job.end();
    }
  };

  const onSearch = () => {
    const parsed = parseSearchPattern(query.text, query.mode);
    if (parsed.error) { patch({ search: { error: parsed.error } }); return; }
    const found = findAll(bytes, parsed.pattern);
    patch({
      search: {
        ...found,
        length: parsed.pattern.length,
        context: (o) => {
          const slice = bytes.subarray(o, o + Math.max(16, Math.min(32, parsed.pattern.length)));
          return query.mode === 'text' ? asciiOf(slice) : Array.from(slice, (v) => v.toString(16).padStart(2, '0')).join(' ');
        }
      }
    });
    if (found.offsets.length) show(found.offsets[0], { start: found.offsets[0], end: found.offsets[0] + parsed.pattern.length });
  };

  const runDecompress = async (form) => {
    const offset = parseOffset(form.offset);
    if (offset === null || offset >= bytes.length) {
      patch({ form, output: { error: 'Enter an offset inside the file.' } });
      return;
    }
    const job = startJob('decompress');
    patch({ form, output: null });
    try {
      const r = await decompressStream(bytes.subarray(offset), form.format);
      if (!job.live()) return;
      // `data` is kept even when the stream stopped early: partial output is still useful.
      patch({ output: r.complete || r.outputBytes ? { offset, ...r } : { error: r.error } });
    } catch (e) {
      if (job.live()) patch({ output: { error: e?.message || String(e) } });
    } finally {
      job.end();
    }
  };

  const summary = useMemo(() => (doc?.profile ? entropySummary(doc.profile) : null), [doc?.profile]);
  const regions = useMemo(() => (doc?.profile ? highEntropyRegions(doc.profile) : []), [doc?.profile]);
  const report = useMemo(() => {
    if (tab !== 'report' || !doc?.scan) return null;
    return buildReport({
      fileName: doc.image.name,
      size: doc.image.bytes.length,
      hits: doc.scan.hits,
      truncated: doc.scan.truncated,
      entropy: doc.profile,
      strings: doc.strings ? { count: doc.strings.strings.length, truncated: doc.strings.truncated, minLength: doc.strings.minLength } : null
    });
  }, [tab, doc?.image, doc?.scan, doc?.profile, doc?.strings]);

  const status = busy
    ? { state: 'busy', label: `${BUSY_LABEL[busy]}${busy === 'decompress' || busy === 'load' ? '' : ` ${Math.round(progress * 100)}%`}` }
    : error ? { state: 'error', label: 'Error' }
      : !doc ? { state: 'idle', label: 'No image' }
        : image.sample ? { state: 'idle', label: 'SAMPLE' }
          : { state: 'ready', label: doc.scan ? 'Scanned' : 'Not scanned' };

  const actions = (
    <>
      {doc && <OpenButton onFile={loadFile} label="Open image" />}
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} disabled={!!busy} />
      {busy && busy !== 'decompress' && <ToolbarButton icon={Square} label="Cancel" variant="primary" onClick={cancel} />}
      {!busy && doc && <ToolbarButton icon={Scissors} label="Carve selected" variant="primary" onClick={onCarve} disabled={!hit} title={hit ? `Download the selected region (${fmtBytes(range.end - range.start)})` : 'Select a signature first'} />}
    </>
  );

  const footer = doc ? (
    <>
      <span className="min-w-0 truncate text-slate-100" title={image.name}>{image.name}</span>
      <span>{fmtBytes(bytes.length)} <span className="hidden @md:inline">({bytes.length} B)</span></span>
      <span>Signatures <b className="tabular-nums text-slate-50">{doc.scan ? hits.length : '...'}</b></span>
      <span>Mean entropy <b className="tabular-nums text-slate-50">{summary ? summary.mean : '...'}</b></span>
      <span>High blocks <b className="tabular-nums text-slate-50">{summary ? `${summary.highBlocks}/${summary.blocks}` : '...'}</b></span>
    </>
  ) : <span>Offline: the file is read in this browser. Nothing is uploaded.</span>;

  return (
    <div className="h-full min-h-0" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); loadFile(e.dataTransfer?.files?.[0]); }}>
      <ProductShell title="Firmware Image Analyzer" subtitle="Signature scan, entropy, strings, hex and carving" icon={Cpu}
        accent="emerald" surface="scanline" brand="FW-SCAN" status={status} actions={actions} footer={footer}>
        {image?.sample && <DemoBanner className="shrink-0 !py-1">Made-up example image: no device, vendor or key in it is real.</DemoBanner>}
        {error && <div role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-rose-200">{error}</div>}
        {!doc ? (
          <EmptyState icon={Cpu} title="Drop a firmware image here"
            body={<span className="text-slate-300">A flash dump or vendor update: .bin, .img, .trx, .squashfs, .ubi, .elf, .hex or any other file up to {fmtBytes(MAX_BYTES)}. It is scanned for known headers. Nothing is uploaded.</span>}
            action={<OpenButton onFile={loadFile} primary label="Choose firmware file" />} />
        ) : (
          <>
            {parents.length > 0 && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <ToolbarButton icon={ArrowLeft} label="Back" title="Return to the parent image" onClick={goBack} />
                <span className="min-w-0 break-all text-slate-300">{[...parents.map((p) => p.image.name), image.name].join(' › ')}</span>
              </div>
            )}
            <OverviewMap size={bytes.length} hits={hits} selected={doc.selected} onSelect={selectHit} profile={doc.profile}
              onPickBlock={(o) => show(o)} marker={doc.offset} />
            <div className="flex min-h-[520px] flex-1 flex-col">
              <SplitPane initial={0.5} min={300}
                left={(
                  <>
                    <div role="tablist" className="flex shrink-0 flex-wrap gap-x-1 border-b border-slate-800">
                      {TABS.map(([id, label]) => (
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                          className={`-mb-px border-b-2 px-2 py-1 font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {tab === 'signatures' && <SignatureView key={`${image.name}-${bytes.length}`} hits={hits} truncated={doc.scan?.truncated} selected={doc.selected} onSelect={selectHit} />}
                    {tab === 'entropy' && <EntropyView profile={doc.profile} summary={summary} regions={regions} onPick={(o) => show(o)} onBlockSize={onBlockSize} busy={!!busy} />}
                    {tab === 'strings' && (
                      <StringsView strings={doc.strings} options={stringOptions} onOptions={setStringOptions} busy={!!busy} onExtract={onStrings}
                        onPick={(m) => show(m.start, m)}
                        onExport={() => download(`${image.name}.strings.txt`, doc.strings.strings.map((s) => `${formatOffset(s.offset)}\t${s.encoding}\t${s.text}`).join('\n'), 'text/plain')} />
                    )}
                    {tab === 'search' && <SearchView query={query} onQuery={setQuery} onSearch={onSearch} result={doc.search} onPick={(m) => show(m.start, m)} />}
                    {tab === 'decompress' && (
                      <DecompressView form={doc.form} onForm={(form) => patch({ form })} onRun={() => runDecompress(doc.form)} result={doc.output} busy={!!busy}
                        onDownload={() => download(`${image.name}.${formatOffset(doc.output.offset).toLowerCase()}.decompressed.bin`, doc.output.data)}
                        onScan={() => openChild(`${formatOffset(doc.output.offset).toLowerCase()}.decompressed`, doc.output.data)} />
                    )}
                    {tab === 'report' && report && (
                      <ReportView markdown={reportToMarkdown(report)}
                        onJson={() => download(`${image.name}.report.json`, JSON.stringify(report, null, 2), 'application/json')}
                        onMarkdown={() => download(`${image.name}.report.md`, reportToMarkdown(report), 'text/markdown')} />
                    )}
                  </>
                )}
                right={(
                  <>
                    <HitInspector hit={hit} range={range} busy={!!busy} note={doc.note} onCarve={onCarve}
                      onScanRegion={() => openChild(regionName(), carveBytes(bytes, range.start, range.end))}
                      onDecompress={() => { setTab('decompress'); runDecompress({ format: hit.id === 'gzip' ? 'gzip' : 'deflate', offset: formatOffset(hit.offset) }); }} />
                    <HexPane bytes={bytes} offset={doc.offset} onOffset={(o) => patch({ offset: o })} region={range} mark={doc.mark} />
                  </>
                )}
              />
            </div>
          </>
        )}
      </ProductShell>
    </div>
  );
}
