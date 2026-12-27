import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowRightLeft, Check, Combine, Copy, Crop, Download, FileCode, FlaskConical,
  FolderOpen, GitCompare, Hammer, MoveHorizontal, PaintBucket, Scissors, ShieldAlert, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { Chip, EmptyState, ProductShell, SplitPane, Toolbar, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  FirmwareError, FORMAT_INFO, OUTPUT_FORMATS, UF2_FAMILIES, parseFirmware, parseNumber, parseUF2, describeImage,
  convertImage, verifyOutput, cropImage, relocateImage, splitImageAt, splitImageBySegment, mergeImages,
} from '../../utils/firmwareConvert.js';
import { compareImages } from '../../utils/firmwareConvertView.js';
import { sampleFiles } from '../../data/samples/firmware-converterSample.js';
import {
  FIELD, LABEL, Field, SectionTitle, MemoryMap, HexView, SegmentTable, Uf2Table, DiffTable, OutputPreview,
  hx, hx32, fmtBytes,
} from './FirmwareConverterViews';

/**
 * Firmware File Converter & Inspector. Fully offline: files are read in the browser and
 * never uploaded. Inspect a .bin / .hex / .srec / .uf2 / .elf file (memory map, hex view,
 * CRC-32 and SHA-256, start address, UF2 blocks, warnings), crop, relocate, fill, split,
 * merge or compare it, and write it back out as .bin, Intel HEX, S-record or UF2. Each
 * output is re-read and compared with the source before it can be downloaded.
 */

const IN_OPTIONS = [['auto', 'Auto-detect'], ['bin', 'Raw binary (.bin)'], ['hex', 'Intel HEX'], ['srec', 'Motorola S-record'], ['uf2', 'UF2'], ['elf', 'ELF']];
const PAYLOAD_OPTIONS = ['32', '64', '128', '256', '476'];
const ACCEPT = '.bin,.hex,.ihx,.srec,.s19,.s28,.s37,.mot,.uf2,.elf,.axf,.out';
const OPS = [
  ['convert', 'Convert', ArrowRightLeft], ['relocate', 'Relocate', MoveHorizontal], ['fill', 'Fill', PaintBucket],
  ['crop', 'Crop', Crop], ['split', 'Split', Scissors], ['merge', 'Merge', Combine], ['compare', 'Compare', GitCompare],
];

const attempt = (fn) => {
  try { return { value: fn(), error: '' }; } catch (e) { return { value: null, error: e.message || String(e) }; }
};

let fileSeq = 0;
const newFile = (name, bytes, extra = {}) => ({
  id: `f${++fileSeq}`, name, size: bytes.length, bytes, format: 'auto', base: '0x00000000', inMerge: true, sample: false, ...extra,
});
const exampleFiles = () => sampleFiles().map((f) => newFile(f.name, f.bytes, { inMerge: f.inMerge, sample: true }));

/** One loaded file plus its parsed image, or why it could not be read. */
export function parseEntry(file) {
  const base = attempt(() => parseNumber(file.base));
  const res = attempt(() => {
    const image = parseFirmware(file.bytes, { format: file.format, filename: file.name, baseAddress: base.value ?? 0 });
    // A bad base must not silently place a raw binary at address 0.
    if (image.meta.format === 'bin' && base.error) throw new FirmwareError(`Base address: ${base.error}`);
    return image;
  });
  return { ...file, image: res.value, error: res.error };
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function firmwareLamp({ sample, files, error, outputs }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!files) return { state: 'idle', label: 'No file' };
  if (error) return { state: 'error', label: 'Check input' };
  if (outputs) return outputs.every((o) => o.verify.ok) ? { state: 'ready', label: 'Verified' } : { state: 'error', label: 'Verify failed' };
  return { state: 'ready', label: 'Loaded' };
}

function download(output) {
  const blob = new Blob([output.bytes], { type: output.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = output.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(text));
      setDone(true);
      setTimeout(() => setDone(false), 1000);
    } catch { /* clipboard blocked: the value stays selectable */ }
  };
  return (
    <button type="button" onClick={copy} aria-label={`Copy ${label}`} title={`Copy ${label}`} className="shrink-0 text-slate-300 hover:text-sky-300">
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function VerifyBadge({ verify }) {
  const c = verify.checks;
  const mark = (v) => (v === true ? 'ok' : v === false ? 'FAIL' : 'n/a');
  const detail = `data ${mark(c.data)} · base ${mark(c.base)} · start ${mark(c.start)} · family ${mark(c.family)}`;
  return verify.ok ? (
    <span className="inline-flex items-center gap-1 text-xs text-emerald-300" title={detail}>
      <ShieldCheck size={13} /> re-read and matches the source
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs text-rose-300" title={detail}>
      <ShieldAlert size={13} /> verification failed ({detail})
    </span>
  );
}

const Stat = ({ label, value, wide }) => (
  <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
    <div className={LABEL}>{label}</div>
    <div className="break-words text-sm font-bold tabular-nums text-slate-100">{value}</div>
  </div>
);

export default function FirmwareConverterWorkbench({ onLogMessage, initialSample = false }) {
  const [files, setFiles] = useState(() => (initialSample ? exampleFiles() : []));
  const [activeId, setActiveId] = useState(null);
  const [merged, setMerged] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [op, setOp] = useState('convert');
  const [tab, setTab] = useState('hex');
  const [compact, setCompact] = useState(false);
  const [jump, setJump] = useState(null);
  const [offset, setOffset] = useState('0');
  const [cropFrom, setCropFrom] = useState('');
  const [cropTo, setCropTo] = useState('');
  const [compareId, setCompareId] = useState('');
  const [outFormat, setOutFormat] = useState('hex');
  const [fillText, setFillText] = useState('FF');
  const [fillGaps, setFillGaps] = useState(false);
  const [recordSize, setRecordSize] = useState('16');
  const [srecHeader, setSrecHeader] = useState('');
  const [uf2Payload, setUf2Payload] = useState('256');
  const [uf2Family, setUf2Family] = useState('auto');
  const [uf2Custom, setUf2Custom] = useState('0xe48bff56');
  const [splitMode, setSplitMode] = useState('none');
  const [splitAddr, setSplitAddr] = useState('0x08000000');
  const [result, setResult] = useState(null); // { outputs, notes }
  const [previewName, setPreviewName] = useState('');
  const [outError, setOutError] = useState('');
  const [loadError, setLoadError] = useState('');
  const picker = useRef(null);

  const log = (text, level = 'info') => onLogMessage?.(text, level);

  const offsetRes = useMemo(() => attempt(() => parseNumber(offset)), [offset]);
  const fromRes = useMemo(() => attempt(() => (cropFrom.trim() ? parseNumber(cropFrom) : null)), [cropFrom]);
  const toRes = useMemo(() => attempt(() => (cropTo.trim() ? parseNumber(cropTo) : null)), [cropTo]);
  const fillRes = useMemo(() => attempt(() => {
    const n = parseNumber(/^0x/i.test(fillText.trim()) ? fillText : `0x${fillText.trim()}`);
    if (n < 0 || n > 255) throw new FirmwareError('Fill byte must be 00 to FF');
    return n;
  }), [fillText]);
  const splitRes = useMemo(() => attempt(() => parseNumber(splitAddr)), [splitAddr]);

  const parsed = useMemo(() => files.map(parseEntry), [files]);
  const active = parsed.find((p) => p.id === activeId) ?? parsed[0] ?? null;
  const picked = parsed.filter((p) => p.inMerge);
  const canMerge = picked.length > 1;
  const isMerged = merged && canMerge;

  // Source: the selected file, or every file ticked for merging (all must parse).
  const sourceRes = useMemo(() => {
    if (!isMerged) return { value: active?.image ?? null, error: active?.error ? `${active.name}: ${active.error}` : '' };
    const bad = picked.filter((p) => p.error);
    if (bad.length) return { value: null, error: `Merge: ${bad.map((p) => `${p.name}: ${p.error}`).join('; ')}. Untick the file or fix it.` };
    const r = attempt(() => mergeImages(picked.map((p) => p.image)));
    return { value: r.value, error: r.error ? `Merge: ${r.error}` : '' };
  }, [parsed, activeId, isMerged]); // eslint-disable-line react-hooks/exhaustive-deps

  // Crop (source addresses), then relocate.
  const workRes = useMemo(() => {
    if (!sourceRes.value) return { value: null, error: '' };
    if (fromRes.error) return { value: null, error: `Crop start: ${fromRes.error}` };
    if (toRes.error) return { value: null, error: `Crop end: ${toRes.error}` };
    if (offsetRes.error) return { value: null, error: `Offset: ${offsetRes.error}` };
    return attempt(() => {
      const cropped = fromRes.value === null && toRes.value === null ? sourceRes.value : cropImage(sourceRes.value, fromRes.value, toRes.value);
      return offsetRes.value ? relocateImage(cropped, offsetRes.value) : cropped;
    });
  }, [sourceRes, fromRes, toRes, offsetRes]);
  const working = workRes.value;
  const info = useMemo(() => (working ? describeImage(working) : null), [working]);

  const other = parsed.find((p) => p.id === compareId && p.image) ?? null;
  const diff = useMemo(() => (working && other ? compareImages(working, other.image) : null), [working, other]);

  // Outputs belong to the settings they were built with; drop them when anything changes.
  useEffect(() => {
    setResult(null);
    setOutError('');
    setTab((t) => (t === 'output' ? 'hex' : t));
  }, [working, outFormat, fillText, fillGaps, recordSize, srecHeader, uf2Payload, uf2Family, uf2Custom, splitMode, splitAddr]);

  const addFiles = async (fileList) => {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    setLoadError('');
    const added = [];
    for (const f of list) {
      try {
        added.push(newFile(f.name, new Uint8Array(await f.arrayBuffer())));
      } catch (e) {
        setLoadError(`Could not read ${f.name}: ${e.message || e}`);
      }
    }
    if (!added.length) return;
    // Example files never mix with the user's own.
    setFiles((prev) => [...prev.filter((p) => !p.sample), ...added]);
    setActiveId(added[0].id);
    setMerged(false);
    log(`Loaded ${added.length} file(s) for firmware inspection`, 'info');
  };

  const reset = (next = []) => {
    setFiles(next);
    setActiveId(null);
    setMerged(false);
    setCompareId('');
    setOffset('0');
    setCropFrom('');
    setCropTo('');
    setSplitMode('none');
    setLoadError('');
    setTab('hex');
  };
  const loadExample = () => { reset(exampleFiles()); log('Loaded the made-up example firmware files', 'info'); };

  const patchFile = (id, patch) => setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const removeFile = (id) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (activeId === id) setActiveId(null);
    if (compareId === id) setCompareId('');
  };

  const familyOption = () => {
    if (uf2Family === 'auto' || uf2Family === 'none') return uf2Family;
    return parseNumber(uf2Family === 'custom' ? uf2Custom : uf2Family);
  };

  const sourceName = isMerged ? 'merged' : (active?.name || 'firmware').replace(/\.[^.]+$/, '');

  const build = () => {
    setResult(null);
    setOutError('');
    try {
      if (!working) throw new FirmwareError('Load a file first');
      if (fillRes.error) throw new FirmwareError(`Fill: ${fillRes.error}`);
      const fill = fillRes.value;
      const family = outFormat === 'uf2' ? familyOption() : 'auto';
      let parts;
      if (splitMode === 'address') {
        if (splitRes.error) throw new FirmwareError(`Split address: ${splitRes.error}`);
        parts = splitImageAt(working, splitRes.value);
      } else if (splitMode === 'segment') parts = splitImageBySegment(working);
      else parts = [working];
      const notes = [];
      const written = parts.filter((p) => p.segments.length);
      if (splitMode === 'address' && written.length < 2) notes.push(`All the data is on one side of ${hx(splitRes.value)}, so only one file was written.`);
      const outputs = written.map((img, i) => {
        const header = srecHeader || working.meta?.srecHeader || '';
        const out = convertImage(img, outFormat, { fill, fillGaps, recordSize: Number(recordSize), header, payloadSize: Number(uf2Payload), family });
        const verify = verifyOutput(img, outFormat, out.bytes, { fill, fillGaps, family });
        const suffix = written.length > 1 ? `.part${i + 1}` : '';
        const name = `${sourceName}${suffix}.${out.ext}`;
        if (outFormat === 'uf2' && parseUF2(out.bytes).warnings.some((w) => w.includes('misaligned'))) {
          notes.push(`${name} has blocks whose address or length is not a multiple of 4; many UF2 bootloaders reject those. Tick Fill gaps or relocate.`);
        }
        return { name, bytes: out.bytes, mime: out.mime, verify, blocks: out.blocks ?? null };
      });
      if (!outputs.length) throw new FirmwareError('Nothing to write (the split left no data)');
      setResult({ outputs, notes });
      setPreviewName(outputs[0].name);
      const failed = outputs.filter((r) => !r.verify.ok);
      log(failed.length ? `Output verification failed for ${failed.length} file(s)` : `Built ${outputs.length} output file(s)`, failed.length ? 'warn' : 'info');
    } catch (e) {
      setOutError(e.message || String(e));
    }
  };

  const outputs = result?.outputs ?? null;
  const sample = files.some((f) => f.sample);
  const error = loadError || sourceRes.error || workRes.error;
  const status = firmwareLamp({ sample, files: files.length, error, outputs });
  const warnings = working?.warnings ?? [];
  const uf2Blocks = working?.meta?.uf2Blocks ?? null;
  const fileFormat = info?.format ? (FORMAT_INFO[info.format]?.label.replace(/ \(.*\)$/, '') ?? 'Merged') : '-';
  const used = {
    relocate: offset.trim() !== '0' && offset.trim() !== '',
    fill: fillGaps,
    crop: !!(cropFrom.trim() || cropTo.trim()),
    split: splitMode !== 'none',
    merge: isMerged,
    compare: !!other,
  };
  const pick = (address) => { setTab('hex'); setJump({ address }); };

  const lanes = working ? [
    { id: 'result', label: 'Result', segments: working.segments, strong: true },
    ...(parsed.length > 1 ? parsed.filter((p) => p.image).map((p) => ({ id: p.id, label: p.name, segments: p.image.segments })) : []),
  ] : [];

  const opControls = {
    convert: (
      <>
        <Field label="Output format">
          <select value={outFormat} onChange={(e) => setOutFormat(e.target.value)} className={FIELD} aria-label="Output format">
            {OUTPUT_FORMATS.map((f) => <option key={f} value={f}>{FORMAT_INFO[f].label}</option>)}
          </select>
        </Field>
        {(outFormat === 'hex' || outFormat === 'srec') && (
          <Field label="Bytes per record">
            <select value={recordSize} onChange={(e) => setRecordSize(e.target.value)} className={FIELD} aria-label="Bytes per record">
              {['8', '16', '32', '64'].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        )}
        {outFormat === 'srec' && (
          <Field label="S0 header">
            <input value={srecHeader} onChange={(e) => setSrecHeader(e.target.value)} maxLength={60} placeholder={working?.meta?.srecHeader || 'optional text'} className={`${FIELD} w-44`} aria-label="S0 header" />
          </Field>
        )}
        {outFormat === 'uf2' && (
          <>
            <Field label="Payload">
              <select value={uf2Payload} onChange={(e) => setUf2Payload(e.target.value)} className={FIELD} aria-label="UF2 payload">
                {PAYLOAD_OPTIONS.map((n) => <option key={n} value={n}>{n} bytes</option>)}
              </select>
            </Field>
            <Field label="Family">
              <select value={uf2Family} onChange={(e) => setUf2Family(e.target.value)} className={`${FIELD} max-w-[13rem]`} aria-label="UF2 family">
                <option value="auto">Keep source family (if exactly one)</option>
                <option value="none">No family ID</option>
                {UF2_FAMILIES.map((f) => <option key={f.id} value={`0x${f.id.toString(16).padStart(8, '0')}`}>{f.name} {hx32(f.id)}</option>)}
                <option value="custom">Custom hex</option>
              </select>
            </Field>
            {uf2Family === 'custom' && (
              <input value={uf2Custom} onChange={(e) => setUf2Custom(e.target.value)} className={`${FIELD} w-28`} aria-label="Custom family" spellCheck={false} />
            )}
          </>
        )}
        <span className="text-xs text-slate-400">
          {outFormat === 'bin' && `Starts at ${info ? hx(info.start) : 'the lowest address'}; the address is not stored in the file.`}
          {outFormat === 'uf2' && 'No start address field. Gaps are omitted unless filled.'}
          {outFormat === 'hex' && 'Type 04 upper addresses, type 05 start address.'}
          {outFormat === 'srec' && 'S1, S2 or S3 chosen from the highest address.'}
        </span>
      </>
    ),
    relocate: (
      <>
        <Field label="Offset">
          <input value={offset} onChange={(e) => setOffset(e.target.value)} className={`${FIELD} w-36`} spellCheck={false} aria-label="Offset" />
        </Field>
        <span className="text-xs text-slate-400">Added to every address and the start address. Decimal, 0x hex or negative.</span>
      </>
    ),
    fill: (
      <>
        <Field label="Fill byte">
          <input value={fillText} onChange={(e) => setFillText(e.target.value)} className={`${FIELD} w-16`} spellCheck={false} aria-label="Fill byte" />
        </Field>
        <label className="flex items-center gap-1.5 text-xs text-slate-100">
          <input type="checkbox" checked={fillGaps} onChange={(e) => setFillGaps(e.target.checked)} />
          Fill gaps (write a contiguous image)
        </label>
        <span className="text-xs text-slate-400">{fillRes.error || 'Applies to the output files. Raw .bin always fills gaps.'}</span>
      </>
    ),
    crop: (
      <>
        <Field label="Keep from">
          <input value={cropFrom} onChange={(e) => setCropFrom(e.target.value)} placeholder="lowest" className={`${FIELD} w-32`} spellCheck={false} aria-label="Crop from" />
        </Field>
        <Field label="Up to">
          <input value={cropTo} onChange={(e) => setCropTo(e.target.value)} placeholder="highest" className={`${FIELD} w-32`} spellCheck={false} aria-label="Crop to" />
        </Field>
        <span className="text-xs text-slate-400">End address is not included. Uses source addresses, before relocation.</span>
      </>
    ),
    split: (
      <>
        <Field label="Split">
          <select value={splitMode} onChange={(e) => setSplitMode(e.target.value)} className={FIELD} aria-label="Split mode">
            <option value="none">No split</option>
            <option value="address">At an address (two files)</option>
            <option value="segment">One file per segment</option>
          </select>
        </Field>
        {splitMode === 'address' && (
          <Field label="At">
            <input value={splitAddr} onChange={(e) => setSplitAddr(e.target.value)} className={`${FIELD} w-32`} spellCheck={false} aria-label="Split address" />
          </Field>
        )}
        <span className="text-xs text-slate-400">{splitMode === 'address' && splitRes.error ? splitRes.error : 'Takes effect when you build.'}</span>
      </>
    ),
    merge: (
      <>
        <button
          type="button"
          onClick={() => setMerged((m) => !m)}
          disabled={!canMerge}
          aria-pressed={isMerged}
          className="rounded border border-sky-500/50 bg-sky-500/10 px-2.5 py-1 text-xs font-bold uppercase text-sky-200 disabled:opacity-40"
        >
          {isMerged ? 'Back to one file' : `Merge ${picked.length} ticked files`}
        </button>
        <span className="text-xs text-slate-400">{canMerge ? 'Files are combined in list order; a later file wins where they overlap.' : 'Tick at least two files in the list.'}</span>
      </>
    ),
    compare: (
      <>
        <Field label="Compare the result with">
          <select value={compareId} onChange={(e) => { setCompareId(e.target.value); if (e.target.value) setTab('diff'); }} className={`${FIELD} max-w-[16rem]`} aria-label="Compare with">
            <option value="">Nothing</option>
            {parsed.filter((p) => p.image).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <span className="text-xs text-slate-400">Differing bytes are tinted in the hex view.</span>
      </>
    ),
  };

  const toolbar = files.length ? (
    <div className="space-y-1.5">
      <Toolbar>
        {OPS.map(([id, label, icon]) => (
          <ToolbarButton key={id} icon={icon} label={used[id] ? `${label} •` : label} active={op === id} onClick={() => setOp(id)} />
        ))}
      </Toolbar>
      <div className="flex min-h-[30px] flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-800 pt-1.5">{opControls[op]}</div>
    </div>
  ) : null;

  const actions = (
    <>
      <Chip>OFFLINE</Chip>
      <ToolbarButton icon={FolderOpen} label="Open" onClick={() => picker.current?.click()} />
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
      {files.length > 0 && <ToolbarButton icon={X} label="Clear" onClick={() => reset()} />}
      {files.length > 0 && (
        <ToolbarButton icon={Hammer} label={splitMode === 'none' ? 'Build output' : 'Build outputs'} variant={outputs ? 'ghost' : 'primary'} onClick={build} disabled={!working} title={working ? undefined : 'There is no readable image to build from'} />
      )}
    </>
  );

  const left = (
    <>
      <section className="space-y-1">
        <SectionTitle extra={<span className="text-xs text-slate-400">tick = in merge</span>}>Input files</SectionTitle>
        <ul>
          {parsed.map((p) => {
            const selected = !isMerged && p.id === active?.id;
            const s = p.image?.segments;
            return (
              <li key={p.id} className={`flex items-start gap-2 border-b border-slate-800 py-1 pl-1 ${selected || (isMerged && p.inMerge) ? 'bg-sky-500/10' : ''}`}>
                <input type="checkbox" className="mt-1" checked={p.inMerge} onChange={(e) => patchFile(p.id, { inMerge: e.target.checked })} aria-label={`Include ${p.name} in merge`} />
                <button type="button" onClick={() => { setActiveId(p.id); setMerged(false); }} aria-pressed={selected} className="min-w-0 flex-1 text-left">
                  <span className="block break-all font-bold text-slate-100">{p.name}</span>
                  {p.error ? (
                    <span className="block break-words text-rose-300">{p.error}</span>
                  ) : (
                    <span className="block text-slate-300">
                      <span className="text-sky-300">{FORMAT_INFO[p.image.meta.format]?.label.replace(/ \(.*\)$/, '')}</span> · {fmtBytes(p.size)}
                      {s.length > 0 && <span className="block tabular-nums">{hx(s[0].address)} to {hx(s[s.length - 1].address + s[s.length - 1].data.length)}</span>}
                    </span>
                  )}
                </button>
                <button type="button" onClick={() => removeFile(p.id)} aria-label={`Remove ${p.name}`} className="mt-0.5 text-slate-300 hover:text-rose-300"><Trash2 size={13} /></button>
              </li>
            );
          })}
        </ul>
        {active && !isMerged && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Field label="Read as">
              <select value={active.format} onChange={(e) => patchFile(active.id, { format: e.target.value })} className={FIELD} aria-label="Input format">
                {IN_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            {(active.format === 'bin' || active.image?.meta.format === 'bin' || active.error.startsWith('Base')) && (
              <Field label="Base address">
                <input value={active.base} onChange={(e) => patchFile(active.id, { base: e.target.value })} className={`${FIELD} w-32`} spellCheck={false} aria-label="Base address" />
              </Field>
            )}
          </div>
        )}
      </section>

      <section className="space-y-1.5">
        <SectionTitle extra={outputs?.length > 1 && (
          <ToolbarButton icon={Download} label="Download all" variant="primary" onClick={() => outputs.filter((o) => o.verify.ok).forEach(download)} />
        )}
        >
          Output
        </SectionTitle>
        {outError && <div role="alert" className="break-words text-rose-300">{outError}</div>}
        {!outputs && !outError && <p className="text-slate-300">Nothing built yet. Press <b className="text-slate-100">Build output</b>: each file is re-read and compared before it can be downloaded.</p>}
        {outputs?.map((o) => (
          <div key={o.name} className="space-y-1 border-b border-slate-800 pb-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <button type="button" onClick={() => { setPreviewName(o.name); setTab('output'); }} className="break-all font-bold text-sky-300 underline-offset-2 hover:underline" title="Preview this file">{o.name}</button>
              <span className="text-slate-300">{fmtBytes(o.bytes.length)}{o.blocks !== null && ` · ${o.blocks} block(s)`}</span>
              <span className="ml-auto">
                <ToolbarButton icon={Download} label="Download" variant={outputs.length === 1 && o.verify.ok ? 'primary' : 'ghost'} onClick={() => download(o)} disabled={!o.verify.ok} title={o.verify.ok ? 'Download' : 'Not downloadable: the re-read did not match the source'} />
              </span>
            </div>
            <VerifyBadge verify={o.verify} />
          </div>
        ))}
        {result?.notes.map((n) => <p key={n} className="break-words text-amber-300">{n}</p>)}
        {outputs?.some((o) => o.verify.checks.data === null) && (
          <p className="text-slate-300">Some checks could not run because the address span is too large to expand.</p>
        )}
      </section>

      {info && (
        <section className="space-y-1.5">
          <SectionTitle>Checksums</SectionTitle>
          {[['CRC-32', info.crc32], ['SHA-256', info.sha256]].map(([label, value]) => (
            <div key={label} className="flex items-start gap-2">
              <span className={`${LABEL} w-16 shrink-0`}>{label}</span>
              <span className="min-w-0 flex-1 break-all tabular-nums text-slate-100">{value || '-'}</span>
              {value && <CopyButton text={value} label={label} />}
            </div>
          ))}
          <p className="text-slate-400">Over the {info.digestBasis}.</p>
        </section>
      )}
    </>
  );

  const tabs = [
    ['hex', 'Hex view'],
    ['segments', `Segments (${info?.segmentCount ?? 0})`],
    ['warnings', `Warnings (${warnings.length})`],
    ...(uf2Blocks ? [['uf2', `UF2 blocks (${uf2Blocks.length})`]] : []),
    ...(other ? [['diff', diff?.identical ? 'Differences (0)' : `Differences (${diff?.runs ?? 0})`]] : []),
    ...(outputs ? [['output', 'Output file']] : []),
  ];
  const shownTab = tabs.some(([id]) => id === tab) ? tab : 'hex';
  const preview = outputs?.find((o) => o.name === previewName) ?? outputs?.[0];

  const right = !info ? (
    <EmptyState icon={AlertTriangle} title="Nothing to show" body={error || 'This file could not be read. Pick another file, or change how it is read.'} />
  ) : (
    <>
      <div className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-1 @3xl:grid-cols-4">
        <Stat label="Format" value={fileFormat} />
        <Stat label="Data" value={`${info.dataBytes.toLocaleString()} B`} />
        <Stat label="Segments / gaps" value={`${info.segmentCount} / ${info.gaps.length} (${fmtBytes(info.gapBytes)})`} />
        <Stat label="Start address" value={info.startAddress === null ? 'none' : `${hx(info.startAddress)}${info.startKind ? ` ${info.startKind}` : ''}`} />
        <Stat label="Address range" value={info.span ? `${hx(info.start)} to ${hx(info.end)}` : '-'} wide />
        {info.familyIds.length > 0 && (
          <Stat label="UF2 family" wide value={info.familyIds.map((f) => `${hx32(f)}${UF2_FAMILIES.find((x) => x.id === f)?.name ? ` (${UF2_FAMILIES.find((x) => x.id === f).name})` : ''}`).join(', ')} />
        )}
      </div>

      <section className="shrink-0 space-y-1">
        <SectionTitle extra={(
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} /> Squeeze gaps
          </label>
        )}
        >
          Memory map
        </SectionTitle>
        <MemoryMap lanes={lanes} compact={compact} onPick={pick} />
      </section>

      <div role="tablist" className="flex shrink-0 flex-wrap gap-1 border-b border-slate-700">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={shownTab === id}
            onClick={() => setTab(id)}
            className={`border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${shownTab === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-100'} ${id === 'warnings' && warnings.length ? '!text-amber-300' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="shrink-0">
        {shownTab === 'hex' && <HexView image={working} jump={jump} marks={diff?.ranges} />}
        {shownTab === 'segments' && <SegmentTable segments={working.segments} onPick={pick} />}
        {shownTab === 'warnings' && (warnings.length ? (
          <ul className="space-y-1">
            {warnings.map((w) => <li key={w} className="flex gap-2 text-amber-200"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{w}</li>)}
          </ul>
        ) : <p className="text-emerald-300">No warnings.</p>)}
        {shownTab === 'uf2' && <Uf2Table blocks={uf2Blocks} />}
        {shownTab === 'diff' && diff && <DiffTable diff={diff} otherName={other.name} onPick={pick} />}
        {shownTab === 'output' && preview && <OutputPreview output={preview} />}
      </div>
    </>
  );

  return (
    <div
      className="h-full min-h-0"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
    >
      <ProductShell
        title="Firmware File Converter"
        subtitle="Hex-file utility: inspect, patch, merge and convert images"
        icon={FileCode}
        accent="sky"
        surface="brushed"
        brand="HEX-CONV"
        status={status}
        actions={actions}
        toolbar={toolbar}
        footer={(
          <>
            <span>Files stay in this browser. Nothing is uploaded or flashed.</span>
            {info && <span className="ml-auto tabular-nums">{isMerged ? `${picked.length} files merged` : active?.name} · CRC-32 {info.crc32}</span>}
          </>
        )}
      >
        <input ref={picker} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        {sample && <DemoBanner className="shrink-0">Example files made up by this tool. They are not firmware for any real device and nothing here came from hardware.</DemoBanner>}
        {files.length > 0 && error && <div role="alert" className="shrink-0 break-words rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-rose-300">{error}</div>}
        {!files.length && loadError && <div role="alert" className="text-rose-300">{loadError}</div>}
        {dragging && <div className="shrink-0 rounded border border-dashed border-sky-400 bg-sky-500/10 px-2 py-2 text-center text-sky-200">Release to add the files</div>}
        {files.length === 0 ? (
          <EmptyState
            icon={FileCode}
            title="Drop firmware files here"
            body="Load a file to see its segment map, memory map, hex view, checksums and warnings. Raw .bin, Intel HEX, S-record, UF2 and ELF are read; several files can be merged or compared."
            action={(
              <>
                <ToolbarButton icon={FolderOpen} label="Choose file(s)" variant="primary" onClick={() => picker.current?.click()} />
                <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
              </>
            )}
          />
        ) : (
          <SplitPane initial={0.3} min={240} left={left} right={right} />
        )}
      </ProductShell>
    </div>
  );
}
