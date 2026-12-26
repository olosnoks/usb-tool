import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FileCheck2, FilePlus2, FlaskConical, ListChecks, Download, Trash2, Copy, Ban, RotateCcw } from 'lucide-react';
import { ProductShell, Panel, ToolbarButton, ToolbarSeparator, Toolbar, SplitPane, EmptyState } from '../common/product';
import { decodeKey, ntlmHex } from '../../utils/hashSuite.js';
import {
  ALL_IDS, DEFAULT_ALGORITHMS, canHmac, hashSource, formatBytes, formatDigest,
  parseExpected, parseSums, evaluateSums, buildSumsExport, algoFromFileName,
} from '../../utils/hashCalculatorEngine.js';
import {
  EXAMPLE_FILES, EXAMPLE_SUMS, EXAMPLE_SUMS_NAME, EXAMPLE_TEXT, EXAMPLE_TEXT_SHA256,
} from '../../data/samples/hash-calculatorSample.js';
import {
  FIELD, LABEL, Segmented, VerifyStrip, ResultsTable, FileList, SumsTable, DropHint,
} from './HashCalculatorViews.jsx';

/**
 * File checksum and integrity verifier: digests of text or dropped files with
 * the MD5, SHA-1/2/3, RIPEMD-160, CRC-32 and Adler-32 families (MD4/NTLM too),
 * optional HMAC, verify-against-expected and SHA256SUMS lists. Nothing is uploaded.
 */

const inOrder = (ids) => ALL_IDS.filter((id) => ids.has(id));
const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

export default function HashCalculatorWorkbench({ onLogMessage }) {
  const [mode, setMode] = useState('text'); // 'text' | 'files'
  const [text, setText] = useState('');
  const [inputEnc, setInputEnc] = useState('text');
  const [showEmpty, setShowEmpty] = useState(false);
  const [files, setFiles] = useState([]);
  const [activeFile, setActiveFile] = useState(null);
  const [selected, setSelected] = useState(() => new Set(DEFAULT_ALGORITHMS));
  const [format, setFormat] = useState('hex');
  const [useHmac, setUseHmac] = useState(false);
  const [hmacKey, setHmacKey] = useState('');
  const [keyEnc, setKeyEnc] = useState('text');
  const [expectedText, setExpectedText] = useState('');
  const [sums, setSums] = useState(null); // { name, entries, errors }
  const [sumsAlgo, setSumsAlgo] = useState('SHA-256');
  const [textResult, setTextResult] = useState({ sig: '', res: {} });
  const [fileResults, setFileResults] = useState(() => new Map());
  const [progress, setProgress] = useState(null); // { name, done, total }
  const [stopped, setStopped] = useState(false);
  const [runId, setRunId] = useState(0);
  const [notice, setNotice] = useState('');
  const [example, setExample] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  const sumsInput = useRef(null);
  const abort = useRef(null);
  const cache = useRef(new WeakMap());
  const logRef = useRef(onLogMessage);
  logRef.current = onLogMessage;

  // ---- what has to be computed ------------------------------------------
  const { keyBytes, keyError } = useMemo(() => {
    if (!useHmac) return { keyBytes: null, keyError: '' };
    try { return { keyBytes: decodeKey(hmacKey, keyEnc), keyError: '' }; }
    catch (e) { return { keyBytes: null, keyError: e.message }; }
  }, [useHmac, hmacKey, keyEnc]);
  const keySig = useHmac ? JSON.stringify([keyEnc, hmacKey]) : '';

  const { textBytes, inputError } = useMemo(() => {
    try {
      return { textBytes: inputEnc === 'text' ? new TextEncoder().encode(text) : decodeKey(text, inputEnc), inputError: '' };
    } catch (e) {
      return { textBytes: null, inputError: e.message.replace(/^Key is/, 'Input is').replace('Hex key', 'Hex input') };
    }
  }, [text, inputEnc]);

  const expected = useMemo(() => parseExpected(expectedText), [expectedText]);

  // selected, plus whatever the verify box and the checksum list call for
  const wanted = useMemo(() => {
    const ids = new Set(selected);
    expected?.algorithms?.forEach((id) => ids.add(id));
    sums?.entries.forEach((e) => e.algorithms.forEach((id) => ids.add(id)));
    if (mode !== 'text' || inputEnc !== 'text') ids.delete('NTLM');
    return inOrder(ids).filter((id) => !useHmac || canHmac(id));
  }, [selected, expected, sums, mode, inputEnc, useHmac]);
  const wantedSig = wanted.join();

  const textSig = JSON.stringify([keySig, inputEnc, text]);
  const textActive = mode === 'text' && (text !== '' || showEmpty);

  useEffect(() => {
    if (!textActive || !textBytes || keyError) return undefined;
    const ctl = new AbortController();
    (async () => {
      const res = await hashSource(textBytes, wanted, { keyBytes, signal: ctl.signal });
      if (wanted.includes('NTLM')) res.NTLM = { hex: ntlmHex(text) };
      if (!ctl.signal.aborted) setTextResult({ sig: textSig, res });
    })().catch((e) => { if (e.name !== 'AbortError') setNotice(e.message); });
    return () => ctl.abort();
  }, [textActive, textSig, wantedSig]);

  useEffect(() => {
    setStopped(false);
    if (!files.length || keyError) { setProgress(null); return undefined; }
    const ctl = new AbortController();
    abort.current = ctl;
    const timer = setTimeout(async () => {
      let hashed = 0;
      try {
        for (const file of files) {
          let entry = cache.current.get(file);
          if (!entry || entry.keySig !== keySig) entry = { keySig, res: {} };
          const todo = wanted.filter((id) => id !== 'NTLM' && !entry.res[id]);
          if (!todo.length) { cache.current.set(file, entry); continue; }
          let shown = 0;
          try {
            const res = await hashSource(file, todo, {
              keyBytes,
              signal: ctl.signal,
              onProgress: (done, total) => {
                if (done < total && Date.now() - shown > 100) { shown = Date.now(); setProgress({ name: file.name, done, total }); }
              },
            });
            entry = { keySig, res: { ...entry.res, ...res } };
          } catch (e) {
            if (e.name === 'AbortError') return;
            entry = { keySig, res: {}, error: e.message || String(e) };
          }
          hashed += 1;
          cache.current.set(file, entry);
          setFileResults((m) => new Map(m).set(file, entry));
        }
        // entries already cached still need publishing after a key change back
        setFileResults(new Map(files.map((f) => [f, cache.current.get(f)])));
        if (hashed) logRef.current?.(`Hashed ${hashed} file${hashed === 1 ? '' : 's'}${keyBytes ? ' with HMAC' : ''}`);
      } finally {
        if (!ctl.signal.aborted) setProgress(null);
      }
    }, 150);
    return () => { clearTimeout(timer); ctl.abort(); setProgress(null); };
  }, [files, wantedSig, keySig, keyError, runId]);

  // ---- derived view ------------------------------------------------------
  const resultOf = (file) => {
    const r = fileResults.get(file);
    return r && r.keySig === keySig ? r : undefined;
  };
  const current = files.includes(activeFile) ? activeFile : files[0] || null;
  // the file named by a pasted sums line wins over the selection
  const target = mode === 'files' ? (files.find((f) => f.name === expected?.name) || current) : null;
  const targetResult = target ? resultOf(target) : undefined;
  const results = keyError ? {} : mode === 'text'
    ? (textActive && textResult.sig === textSig ? textResult.res : {})
    : (targetResult?.res || {});
  const hasTarget = mode === 'text' ? textActive && !inputError : !!target;

  const busy = !!progress || (hasTarget && !keyError && !stopped && !targetResult?.error && wanted.some((id) => !results[id]));

  let verdict = 'none';
  let detail = 'Case, spaces and colons are ignored. The algorithm is detected from the length.';
  if (expected?.error) { verdict = 'invalid'; detail = expected.error; }
  else if (expected) {
    const fits = expected.algorithms.filter((id) => !useHmac || canHmac(id));
    if (!fits.length) {
      verdict = 'invalid';
      detail = `${expected.hex.length} hex digits does not fit any ${useHmac ? 'HMAC ' : ''}algorithm here.`;
    } else {
      detail = `Length fits: ${fits.join(', ')}.`;
      const hit = fits.find((id) => results[id]?.hex === expected.hex);
      if (!hasTarget) detail += ' Add a file or type text to compare.';
      else if (hit) { verdict = 'match'; detail = `${useHmac ? 'HMAC-' : ''}${hit} of ${target ? target.name : 'the text'} matches.`; }
      else if (targetResult?.error) { verdict = 'invalid'; detail = `${target.name}: ${targetResult.error}`; }
      else if (fits.every((id) => results[id]?.hex || results[id]?.error || (id === 'NTLM' && (mode !== 'text' || inputEnc !== 'text')))) {
        verdict = 'mismatch';
        detail += ` None of them equals ${target ? target.name : 'the text'}.`;
      } else if (!stopped) verdict = 'pending';
    }
  }

  const report = sums ? evaluateSums(sums.entries, files, resultOf, { useHmac }) : null;
  const count = (s) => report?.rows.filter((r) => r.status === s).length || 0;
  const statusByFile = new Map(report?.rows.filter((r) => r.file).map((r) => [r.file, r.status]));
  const expectedStatus = (f) => {
    if (!expected?.algorithms?.length) return null;
    return expected.algorithms.some((id) => resultOf(f)?.res?.[id]?.hex === expected.hex) ? 'pass' : null;
  };

  const exportable = wanted.filter((id) => id !== 'NTLM');
  const exportAlgo = exportable.includes(sumsAlgo) ? sumsAlgo : (exportable.includes('SHA-256') ? 'SHA-256' : exportable[0]);
  const exportEntries = files.map((f) => ({ name: f.name, hex: resultOf(f)?.res?.[exportAlgo]?.hex })).filter((e) => e.hex);
  const exportReady = exportAlgo && exportEntries.length > 0;
  const sumsExport = exportAlgo ? buildSumsExport(exportEntries, exportAlgo, { hmac: useHmac }) : null;

  // ---- actions -----------------------------------------------------------
  const addFiles = (list) => {
    if (!list.length) return;
    setFiles((old) => [...old.filter((f) => !list.some((n) => sameFile(f, n))), ...list]);
    setActiveFile(list[0]);
    setMode('files');
    setNotice('');
  };
  const loadSums = async (file) => {
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('is larger than 2 MB; that is not a checksum list.');
      const parsed = parseSums(await file.text(), file.name);
      if (!parsed.entries.length && !parsed.errors.length) throw new Error('has no checksum lines.');
      setSums({ name: file.name, ...parsed });
      setMode('files');
      setNotice('');
    } catch (e) { setNotice(`${file.name} ${e.message}`); }
  };
  const pick = (e, then) => {
    const list = Array.from(e.target.files || []);
    // Reset so choosing the same file again fires another change event.
    try { e.target.value = ''; } catch { /* some test environments forbid it */ }
    if (list.length) then(list);
  };
  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer?.files || []);
    const lists = list.filter((f) => algoFromFileName(f.name));
    if (lists[0]) loadSums(lists[0]);
    addFiles(list.filter((f) => !lists.includes(f)));
  };
  const clearAll = () => {
    setFiles([]); setFileResults(new Map()); setSums(null); setText(''); setShowEmpty(false);
    setExpectedText(''); setExample(false); setNotice(''); setMode('text');
  };
  const loadExample = () => {
    clearAll();
    const made = EXAMPLE_FILES.map((f) => new File([f.text], f.name, { lastModified: 0 }));
    addFiles(made);
    setSums({ name: EXAMPLE_SUMS_NAME, ...parseSums(EXAMPLE_SUMS, EXAMPLE_SUMS_NAME) });
    setText(EXAMPLE_TEXT);
    setInputEnc('text');
    setExample(true);
  };
  const toggle = (id) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const download = () => {
    const url = URL.createObjectURL(new Blob([sumsExport.text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = sumsExport.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const cancel = () => { abort.current?.abort(); setProgress(null); setStopped(true); };

  const pct = progress ? Math.floor((progress.done / progress.total) * 100) : 0;
  let status = { state: 'idle', label: 'No input' };
  if (keyError || inputError) status = { state: 'error', label: keyError ? 'Key error' : 'Input error' };
  else if (stopped) status = { state: 'idle', label: 'Cancelled' };
  else if (busy) status = { state: 'busy', label: progress ? `Hashing ${pct}%` : 'Hashing' };
  else if (verdict === 'match') status = { state: 'ready', label: 'Match' };
  else if (verdict === 'mismatch') status = { state: 'error', label: 'Mismatch' };
  else if (mode === 'files' && report && (count('fail') || count('error'))) status = { state: 'error', label: `${count('fail') + count('error')} failed` };
  else if (hasTarget) status = { state: 'ready', label: 'Hashed' };

  const nothing = !hasTarget && !files.length && !sums && mode === 'text';

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={FilePlus2} label="Add files" variant="primary" onClick={() => fileInput.current?.click()} />
      <ToolbarButton icon={ListChecks} label="Import SUMS" onClick={() => sumsInput.current?.click()} title="Check files against a SHA256SUMS / MD5SUMS list" />
      <ToolbarButton icon={Download} label="Export SUMS" onClick={download} disabled={!exportReady} title={exportReady ? `Download ${sumsExport.fileName}` : 'Add files first'} />
      <select value={exportAlgo || ''} onChange={(e) => setSumsAlgo(e.target.value)} aria-label="Checksum algorithm" title="Algorithm written to the list" className={FIELD}>
        {exportable.map((id) => <option key={id} value={id}>{useHmac ? `HMAC-${id}` : id}</option>)}
      </select>
      <ToolbarButton icon={Copy} label="Copy list" onClick={() => navigator.clipboard?.writeText(sumsExport.text)} disabled={!exportReady} title={exportReady ? `Copy as ${sumsExport.fileName}` : 'Add files first'} />
      <ToolbarSeparator />
      <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
      <ToolbarButton icon={Trash2} label="Clear" onClick={clearAll} />
      <ToolbarSeparator />
      <Segmented label="Digest format" value={format} onChange={setFormat} options={[['hex', 'hex'], ['upper', 'HEX'], ['base64', 'Base64']]} />
      <input ref={fileInput} type="file" multiple className="hidden" data-testid="hash-file-input" onChange={(e) => pick(e, addFiles)} />
      <input ref={sumsInput} type="file" className="hidden" data-testid="hash-sums-input" onChange={(e) => pick(e, (l) => loadSums(l[0]))} />
    </Toolbar>
  );

  return (
    <ProductShell
      title="Hash & HMAC Calculator"
      subtitle="File checksum and integrity verifier"
      icon={FileCheck2}
      accent="emerald"
      surface="grid"
      brand="SUM-CHECK"
      status={status}
      toolbar={toolbar}
      footer={(
        <>
          <span>{mode === 'files' ? `${files.length} file${files.length === 1 ? '' : 's'}, ${formatBytes(files.reduce((n, f) => n + f.size, 0))}` : `${textBytes?.length ?? 0} bytes of input`}</span>
          {report && <span>{sums.name}: {count('pass')} pass, {count('fail')} fail, {count('missing')} missing</span>}
          <span className="ml-auto">Local only. MD5, MD4, SHA-1, CRC-32 and Adler-32 are checksums, not security.</span>
        </>
      )}
    >
      <div
        className={`flex min-h-0 flex-1 flex-col gap-3 ${dragging ? 'rounded-lg outline-dashed outline-2 outline-emerald-400' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
        onDrop={onDrop}
      >
        {example && <div className="shrink-0 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200">Example input: made-up files and a checksum list that is partly wrong on purpose. The digests are really computed.</div>}
        {notice && <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-300">{notice}</div>}

        <VerifyStrip value={expectedText} onChange={setExpectedText} verdict={verdict} detail={detail} />

        <div className="flex shrink-0 flex-wrap items-center gap-1" role="group" aria-label="Algorithms">
          <span className={LABEL}>Algorithms</span>
          {ALL_IDS.map((id) => {
            const on = wanted.includes(id);
            const why = useHmac && !canHmac(id) ? `${id} has no HMAC form` : id === 'NTLM' && (mode !== 'text' || inputEnc !== 'text') ? 'NTLM applies to typed text only' : '';
            const auto = on && !selected.has(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                disabled={!!why}
                title={why || (auto ? `${id} added by the verify box or checksum list` : undefined)}
                onClick={() => toggle(id)}
                className={`rounded border px-1 py-0.5 text-xs font-bold disabled:opacity-40 ${on ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'} ${auto ? 'border-dashed' : ''}`}
              >
                {id}
              </button>
            );
          })}
          <button type="button" onClick={() => setSelected(new Set(ALL_IDS))} className="px-1 text-xs font-bold text-slate-300 underline hover:text-emerald-300">All</button>
          <button type="button" onClick={() => setSelected(new Set(DEFAULT_ALGORITHMS))} className="px-1 text-xs font-bold text-slate-300 underline hover:text-emerald-300">Common</button>
        </div>

        {progress && (
          <div className="flex shrink-0 items-center gap-3 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1" data-testid="hash-progress">
            <span className="max-w-[14rem] truncate text-xs font-bold text-amber-200">{progress.name}</span>
            <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs tabular-nums text-amber-200">{formatBytes(progress.done)} / {formatBytes(progress.total)}</span>
            <ToolbarButton icon={Ban} label="Cancel" variant="danger" onClick={cancel} />
          </div>
        )}
        {stopped && (
          <div className="flex shrink-0 items-center gap-2 text-xs text-slate-300">
            Hashing cancelled. <ToolbarButton icon={RotateCcw} label="Resume" onClick={() => setRunId((n) => n + 1)} />
          </div>
        )}

        <div className="flex min-w-0 flex-col @md:min-h-[24rem] @md:flex-1">
        <SplitPane
          initial={0.34}
          min={220}
          left={(
            <>
              <Panel
                title="Input"
                padded={false}
                className="shrink-0"
                actions={<Segmented label="Input source" value={mode} onChange={setMode} options={[['text', 'Text'], ['files', `Files (${files.length})`]]} />}
              >
                {mode === 'text' ? (
                  <div className="flex flex-col gap-2 p-2">
                    <textarea
                      value={text}
                      onChange={(e) => { setText(e.target.value); setExample(false); }}
                      rows={7}
                      spellCheck={false}
                      aria-label="Text to hash"
                      placeholder="type or paste text to hash live"
                      className={`${FIELD} w-full resize-y`}
                    />
                    <label className="flex flex-wrap items-center gap-2">
                      <span className={LABEL}>Read as</span>
                      <select value={inputEnc} onChange={(e) => setInputEnc(e.target.value)} aria-label="Input encoding" className={FIELD}>
                        <option value="text">UTF-8 text</option>
                        <option value="hex">hex bytes</option>
                        <option value="base64">base64 bytes</option>
                      </select>
                    </label>
                    {inputError && <div role="alert" className="text-xs text-rose-300">{inputError}</div>}
                  </div>
                ) : (
                  <>
                    <FileList
                      files={files}
                      active={target}
                      onSelect={(f) => { setActiveFile(f); if (expected?.name) setExpectedText(''); }}
                      onRemove={(f) => setFiles((l) => l.filter((x) => x !== f))}
                      statusOf={(f) => (resultOf(f)?.error ? 'error' : statusByFile.get(f) || expectedStatus(f))}
                      digestOf={(f) => resultOf(f)?.error || (exportAlgo && resultOf(f)?.res?.[exportAlgo]?.hex ? `${exportAlgo} ${formatDigest(resultOf(f).res[exportAlgo].hex, format)}` : 'waiting')}
                    />
                    <DropHint>Drop files here (a SHA256SUMS file dropped with them is imported as the list) or use Add files.</DropHint>
                  </>
                )}
              </Panel>
              <Panel title="HMAC" className="shrink-0">
                <div className="flex flex-col gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-100">
                    <input type="checkbox" checked={useHmac} onChange={(e) => setUseHmac(e.target.checked)} />
                    HMAC mode (keyed)
                  </label>
                  <div className="flex gap-1">
                    <input
                      value={hmacKey}
                      onChange={(e) => setHmacKey(e.target.value)}
                      disabled={!useHmac}
                      spellCheck={false}
                      autoComplete="off"
                      placeholder="HMAC secret key"
                      aria-label="HMAC secret key"
                      className={`${FIELD} min-w-0 flex-1 disabled:opacity-50`}
                    />
                    <select value={keyEnc} onChange={(e) => setKeyEnc(e.target.value)} disabled={!useHmac} aria-label="Key encoding" className={`${FIELD} disabled:opacity-50`}>
                      <option value="text">text</option>
                      <option value="hex">hex</option>
                      <option value="base64">base64</option>
                    </select>
                  </div>
                  {keyError && <div role="alert" className="text-xs text-rose-300">Key error: {keyError}</div>}
                  {useHmac && !keyError && <div className="text-xs text-slate-300">Key: {keyBytes.length} bytes.</div>}
                </div>
              </Panel>
            </>
          )}
          right={(
            <>
              {nothing ? (
                <EmptyState
                  icon={FileCheck2}
                  title="Drop files to checksum"
                  body="Drop one or many files anywhere on this tool, or type text on the left. Paste a published checksum above to get a match or mismatch."
                  action={(
                    <>
                      <ToolbarButton label="Choose files" variant="ghost" onClick={() => fileInput.current?.click()} icon={FilePlus2} />
                      <ToolbarButton label="Hash the empty string" onClick={() => setShowEmpty(true)} />
                    </>
                  )}
                />
              ) : (
                <>
                  {report && mode === 'files' && (
                    <Panel
                      title={`Checksum list · ${sums.name} · ${count('pass')}/${report.rows.length} pass`}
                      padded={false}
                      className="shrink-0"
                      actions={<ToolbarButton label="Close list" onClick={() => setSums(null)} />}
                    >
                      <SumsTable report={report} errors={sums.errors} />
                    </Panel>
                  )}
                  <Panel title={`Digests${useHmac ? ' · HMAC' : ''} · ${mode === 'text' ? 'typed text' : target?.name || 'no file'}`} padded={false} className="shrink-0">
                    {targetResult?.error ? <div role="alert" className="p-3 text-xs text-rose-300">{targetResult.error}</div>
                      : !hasTarget ? <div className="p-3 text-xs text-slate-300">{mode === 'text' ? 'Type or paste text to see its digests.' : 'Add the files named in the list.'}</div>
                        : !wanted.length ? <div className="p-3 text-xs text-slate-300">No algorithm selected.</div>
                          : <ResultsTable ids={wanted} results={results} format={format} hmac={useHmac} expected={expected?.hex ? expected : null} />}
                  </Panel>
                </>
              )}
            </>
          )}
        />
        </div>
      </div>
    </ProductShell>
  );
}
