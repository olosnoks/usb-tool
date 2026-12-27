import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, FlaskConical, Hash, ListChecks, MapPin, Play, Search, Square, Copy, Trash2 } from 'lucide-react';
import {
  ProductShell, Panel, SplitPane, EmptyState, DataTable, Toolbar, ToolbarButton, ToolbarSeparator,
} from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  CRC_CATALOGUE, SIMPLE_SUMS, findCrcModel, allChecksums, matchExpected, bytesFromInput, crcOf, parseModel,
  parseSampleText, reverseCrc, locateCrc,
} from '../../utils/crcReverse.js';
import { CALC_EXAMPLE, REVERSE_EXAMPLE, LOCATE_EXAMPLE } from '../../data/samples/crc-reverseSample.js';
import {
  FIELD, LABEL, hx, fieldsOf, hexBytes, Errors, ResultTable, CandidateTable, SampleTable, ModelCard, ByteMap,
} from './CrcReverseViews';

/**
 * CRC calculator and model finder. Fully offline: nothing here touches hardware.
 * Tabs: Calculator (every catalogue CRC and simple sum of an input, plus a custom model),
 * Reverse (solve the model from sample frames), Locate (find which byte range a CRC at the
 * end of a frame covers).
 */

const TABS = [
  ['calc', 'Calculator', Calculator],
  ['reverse', 'Reverse', Hash],
  ['locate', 'Locate', Search],
];
const WIDTHS = [1, 2, 3, 4, 8];
const EMPTY_CALC = { text: '', mode: 'hex', expected: '' };
const EMPTY_REVERSE = { text: '', layout: 'tail', tailBytes: 2 };
const EMPTY_LOCATE = { frame: '', checksumBytes: 2 };
const AREA = `w-full resize-y ${FIELD}`;
const DEFAULT_MODEL = 'CRC-16/MODBUS';

const same = (a, b) => Object.keys(b).every((k) => a[k] === b[k]);

/** One row per distinct model: the catalogue and the brute force often find the same one. */
export function mergeCandidates(list) {
  const out = new Map();
  for (const c of list) {
    const model = c.source === 'sum' ? null : { width: c.width, poly: c.poly, init: c.init, refin: c.refin, refout: c.refout, xorout: c.xorout };
    const key = model
      ? [c.byteOrder, c.width, c.poly, c.init, c.refin, c.refout, c.xorout].join('|')
      : `${c.byteOrder}|sum|${c.name}`;
    const found = c.source === 'known-poly' ? 'known poly' : c.source === 'brute' ? 'brute force' : c.source;
    const had = out.get(key);
    if (had) {
      if (!had.found.includes(found)) had.found = `${had.found} + ${found}`;
      had.determined = had.determined || c.determined;
    } else {
      out.set(key, { key, model, width: c.width, byteOrder: c.byteOrder, name: c.name, label: c.name || 'Unnamed model', found, determined: c.determined, revEng: c.revEng });
    }
  }
  return [...out.values()];
}

/** Locate hits with the widest checksum and the longest range first: the least likely to be chance. */
export const rankMatches = (matches) => [...matches].sort((a, b) => b.width - a.width || a.start - b.start);

/** initialTab and initialExample exist for tests. */
export default function CrcReverseWorkbench({ onLogMessage, initialTab = 'calc', initialExample = false }) {
  const [tab, setTab] = useState(initialTab);

  // Calculator
  const [calc, setCalc] = useState(initialExample ? CALC_EXAMPLE : EMPTY_CALC);
  const [filter, setFilter] = useState('');
  const [widthFilter, setWidthFilter] = useState('all');
  const [pick, setPick] = useState(null); // selected algorithm name, or 'custom'
  const [custom, setCustom] = useState(null); // model fields typed by the user

  // Reverse
  const [rev, setRev] = useState(initialExample ? REVERSE_EXAMPLE : EMPTY_REVERSE);
  const [orders, setOrders] = useState({ be: true, le: true });
  const [solved, setSolved] = useState(null); // { for, res }
  const [candidateKey, setCandidateKey] = useState(null);

  // Locate
  const [loc, setLoc] = useState(initialExample ? LOCATE_EXAMPLE : EMPTY_LOCATE);
  const [located, setLocated] = useState(null); // { for, res, frame, error }
  const [matchIndex, setMatchIndex] = useState(0);

  const [progress, setProgress] = useState(null);
  const [running, setRunning] = useState('');
  const cancelRef = useRef(false);
  useEffect(() => () => { cancelRef.current = true; }, []);

  // ---- calculator -------------------------------------------------------
  const input = useMemo(() => {
    if (!calc.text) return { bytes: null, error: '' };
    try { return { bytes: bytesFromInput(calc.text, calc.mode), error: '' }; }
    catch (e) { return { bytes: null, error: e.message }; }
  }, [calc.text, calc.mode]);
  const list = useMemo(() => (input.bytes ? allChecksums(input.bytes) : []), [input]);
  const wanted = useMemo(() => {
    try { return { ...matchExpected(list, calc.expected), error: '' }; }
    catch (e) { return { expected: null, matches: [], swapped: [], error: `Expected value: ${e.message}` }; }
  }, [list, calc.expected]);

  const rows = useMemo(() => {
    const direct = new Set(wanted.matches.map((m) => m.name));
    const swapped = new Set(wanted.swapped.map((m) => m.name));
    const all = list.map((c) => {
      const m = c.family === 'CRC' ? findCrcModel(c.name) : null;
      return {
        key: c.name,
        name: c.name,
        family: c.family,
        width: c.width,
        ...(m && { poly: hx(m.poly, m.width), init: hx(m.init, m.width), refin: m.refin, refout: m.refout, xorout: hx(m.xorout, m.width) }),
        result: hx(c.value, c.width),
        match: direct.has(c.name) ? 'direct' : swapped.has(c.name) ? 'swapped' : '',
      };
    });
    const rank = { direct: 0, swapped: 1, '': 2 };
    return all
      .filter((r) => !filter || r.name.toLowerCase().includes(filter.toLowerCase()))
      .filter((r) => widthFilter === 'all' || (widthFilter === 'sum' ? r.family === 'Sum' : r.family === 'CRC' && r.width === Number(widthFilter)))
      .sort((a, b) => rank[a.match] - rank[b.match]);
  }, [list, wanted, filter, widthFilter]);

  const firstMatch = wanted.matches[0]?.name || wanted.swapped[0]?.name;
  const chosen = pick || firstMatch || DEFAULT_MODEL;
  const chosenSum = SIMPLE_SUMS.find((s) => s.name === chosen);
  const chosenRow = list.find((c) => c.name === chosen);
  const chosenFields = chosen === 'custom' && custom ? custom : fieldsOf(findCrcModel(chosen) || findCrcModel(DEFAULT_MODEL));

  let customValue = null;
  if (custom && input.bytes) {
    try {
      const m = parseModel(custom);
      customValue = { width: m.width, result: hx(crcOf(input.bytes, m), m.width) };
    } catch { /* the card shows why */ }
  }
  const tableRows = custom
    ? [{ key: 'custom', name: 'Custom model', width: custom.width, poly: custom.poly, init: custom.init, refin: custom.refin, refout: custom.refout, xorout: custom.xorout, result: customValue?.result ?? '--', match: customValue && wanted.expected !== null && BigInt(customValue.result) === wanted.expected ? 'direct' : '' }, ...rows]
    : rows;
  const copyValue = chosen === 'custom' ? customValue?.result : chosenRow && hx(chosenRow.value, chosenRow.width);

  const editModel = (fields) => { setCustom(fields); setPick('custom'); };
  // A catalogue model opens as its own row; anything else becomes the custom model.
  const openInCalculator = (c) => {
    if (c.name && findCrcModel(c.name)) setPick(c.name);
    else editModel(fieldsOf(c.model));
    setFilter('');
    setWidthFilter('all');
    setTab('calc');
  };

  // ---- reverse ------------------------------------------------------------
  const parsed = useMemo(() => parseSampleText(rev.text, { layout: rev.layout, tailBytes: rev.tailBytes }), [rev]);
  const chosenOrders = Object.keys(orders).filter((k) => orders[k]);
  const revKey = [rev.text, rev.layout, rev.tailBytes, chosenOrders.join()].join('\u0000');
  const result = solved && solved.for === revKey ? solved.res : null;
  const candidates = useMemo(() => {
    if (!result) return [];
    const field = (parsed.samples[0]?.checksum.length || 0) * 8;
    const rank = (c) => (c.model ? (c.name ? 0 : 1) : 2) * 2 + (c.width === field ? 0 : 1);
    return mergeCandidates(result.candidates).sort((a, b) => rank(a) - rank(b));
  }, [result, parsed]);
  const candidate = candidates.find((c) => c.key === candidateKey) || candidates[0];
  const computeFor = (c) => (payload) => (c.model
    ? crcOf(payload, c.model)
    : BigInt(SIMPLE_SUMS.find((s) => s.name === c.name).fn(payload)));
  const canSolve = parsed.samples.length > 0 && parsed.errors.length === 0 && chosenOrders.length > 0;

  const solve = async () => {
    if (!canSolve || running) return;
    cancelRef.current = false;
    setRunning('reverse');
    setSolved(null);
    setCandidateKey(null);
    try {
      const res = await reverseCrc(parsed.samples, {
        orders: chosenOrders,
        bruteWidths: [8, 16],
        known32: true,
        onProgress: setProgress,
        isCancelled: () => cancelRef.current,
      });
      setSolved({ for: revKey, res });
      onLogMessage?.(`CRC reverse: ${mergeCandidates(res.candidates).length} model(s) for ${parsed.samples.length} sample(s)${res.cancelled ? ' (cancelled)' : ''}`, 'info');
    } catch (e) {
      setSolved({ for: revKey, res: { candidates: [], notes: [`Error: ${e.message}`], cancelled: false } });
    } finally {
      setRunning('');
      setProgress(null);
    }
  };

  // ---- locate ---------------------------------------------------------------
  const locKey = `${loc.frame}\u0000${loc.checksumBytes}`;
  const found = located && located.for === locKey ? located : null;
  const matches = useMemo(() => (found?.res ? rankMatches(found.res.matches) : []), [found]);
  const match = matches[matchIndex] || matches[0];
  const frame = useMemo(() => {
    try { return { bytes: bytesFromInput(loc.frame, 'hex'), error: '' }; }
    catch (e) { return { bytes: new Uint8Array(0), error: e.message }; }
  }, [loc.frame]);

  const locate = async () => {
    if (!frame.bytes.length || running) return;
    cancelRef.current = false;
    setRunning('locate');
    setLocated(null);
    setMatchIndex(0);
    try {
      const res = await locateCrc(frame.bytes, { k: loc.checksumBytes, onProgress: setProgress, isCancelled: () => cancelRef.current });
      setLocated({ for: locKey, res });
      onLogMessage?.(`CRC locate: ${res.matches.length} match(es) in a ${frame.bytes.length}-byte frame${res.cancelled ? ' (cancelled)' : ''}`, 'info');
    } catch (e) {
      setLocated({ for: locKey, error: e.message });
    } finally {
      setRunning('');
      setProgress(null);
    }
  };

  // ---- shell state ------------------------------------------------------------
  const example = tab === 'calc' ? same(calc, CALC_EXAMPLE) : tab === 'reverse' ? same(rev, REVERSE_EXAMPLE) : same(loc, LOCATE_EXAMPLE);
  const hasInput = tab === 'calc' ? !!calc.text : tab === 'reverse' ? !!rev.text.trim() : !!loc.frame.trim();
  const inputError = tab === 'calc' ? input.error || wanted.error : tab === 'reverse' ? parsed.errors[0] : frame.error || found?.error;

  const loadExample = () => {
    if (tab === 'calc') { setCalc(CALC_EXAMPLE); setPick(null); setFilter(''); setWidthFilter('all'); }
    else if (tab === 'reverse') setRev(REVERSE_EXAMPLE);
    else setLoc(LOCATE_EXAMPLE);
  };
  const clear = () => {
    if (tab === 'calc') { setCalc(EMPTY_CALC); setPick(null); setCustom(null); setFilter(''); setWidthFilter('all'); }
    else if (tab === 'reverse') { setRev(EMPTY_REVERSE); setSolved(null); }
    else { setLoc(EMPTY_LOCATE); setLocated(null); }
  };

  let status;
  if (running) status = { state: 'busy', label: 'Searching' };
  else if (inputError) status = { state: 'error', label: 'Bad input' };
  else if (example) status = { state: 'idle', label: 'SAMPLE' };
  else if (!hasInput) status = { state: 'idle', label: 'No input' };
  else if (tab === 'calc') {
    const n = wanted.matches.length + wanted.swapped.length;
    status = wanted.expected === null
      ? { state: 'ready', label: `${input.bytes?.length ?? 0} bytes` }
      : n ? { state: 'ready', label: `${n} match${n === 1 ? '' : 'es'}` } : { state: 'error', label: 'No match' };
  } else {
    const n = tab === 'reverse' ? (result ? candidates.length : null) : (found?.res ? matches.length : null);
    status = n === null ? { state: 'idle', label: 'Ready to search' }
      : n ? { state: 'ready', label: `${n} ${tab === 'reverse' ? 'model' : 'match'}${n === 1 ? '' : tab === 'reverse' ? 's' : 'es'}` } : { state: 'error', label: 'No match' };
  }

  let action;
  if (running) action = <ToolbarButton variant="danger" icon={Square} label="Cancel" onClick={() => { cancelRef.current = true; }} />;
  else if (!hasInput) action = <ToolbarButton variant="primary" icon={FlaskConical} label="Load example" onClick={loadExample} />;
  else if (tab === 'calc') action = <ToolbarButton variant="primary" icon={Copy} label="Copy result" disabled={!copyValue || !input.bytes} onClick={() => navigator.clipboard?.writeText(copyValue)} />;
  else if (tab === 'reverse') action = <ToolbarButton variant="primary" icon={Play} label="Find model" disabled={!canSolve} onClick={solve} />;
  else action = <ToolbarButton variant="primary" icon={MapPin} label="Locate CRC" disabled={!!frame.error} onClick={locate} />;

  const toolbar = (
    <Toolbar>
      {TABS.map(([id, label, Icon]) => <ToolbarButton key={id} icon={Icon} label={label} active={tab === id} onClick={() => setTab(id)} />)}
      <ToolbarSeparator />
      {hasInput && <ToolbarButton icon={FlaskConical} label="Load example" disabled={!!running} onClick={loadExample} />}
      <ToolbarButton icon={Trash2} label="Clear" disabled={!hasInput || !!running} onClick={clear} />
    </Toolbar>
  );

  const pct = progress?.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <ProductShell
      title="CRC Reverse"
      subtitle="Calculate checksums, find the model behind them"
      icon={ListChecks}
      accent="amber"
      surface="carbon"
      brand="CRC-LAB"
      status={status}
      actions={action}
      toolbar={toolbar}
      footer={(
        <>
          <span>{CRC_CATALOGUE.length} CRC models from the RevEng catalogue, {SIMPLE_SUMS.length} simple sums</span>
          <span>Runs entirely in your browser</span>
        </>
      )}
    >
      {example && (
        <DemoBanner className="shrink-0">Example input made up for this tool. It was not captured from any device.</DemoBanner>
      )}
      {running && (
        <div className="flex shrink-0 items-center gap-3 text-xs text-slate-300" data-testid="crc-progress">
          <div className="h-2 flex-1 overflow-hidden rounded bg-slate-900">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="w-44 truncate">{progress?.stage} {pct}%</span>
        </div>
      )}

      {tab === 'calc' && (
        <>
          <div className="flex shrink-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <label className="flex items-center gap-1.5"><span className={LABEL}>Input</span>
                <select value={calc.mode} onChange={(e) => setCalc({ ...calc, mode: e.target.value })} className={FIELD} aria-label="Input encoding">
                  <option value="hex">Hex bytes</option>
                  <option value="ascii">ASCII text</option>
                </select>
              </label>
              <input value={calc.expected} onChange={(e) => setCalc({ ...calc, expected: e.target.value })} placeholder="Expected value (hex, optional)" aria-label="Expected checksum" className={`${FIELD} w-60`} />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name" aria-label="Filter algorithms" className={`${FIELD} w-40`} />
              <select value={widthFilter} onChange={(e) => setWidthFilter(e.target.value)} className={FIELD} aria-label="Filter by width">
                <option value="all">All widths</option>
                {[...new Set(CRC_CATALOGUE.map((m) => m.width))].sort((a, b) => a - b).map((w) => <option key={w} value={w}>CRC-{w}</option>)}
                <option value="sum">Simple sums</option>
              </select>
              {input.bytes && <span className="text-xs text-slate-300">{input.bytes.length} byte(s)</span>}
              {wanted.expected !== null && input.bytes && (
                <span className="text-xs text-slate-300">
                  Matches: {wanted.matches.length} as written, {wanted.swapped.length} with the bytes swapped.
                </span>
              )}
            </div>
            <textarea value={calc.text} onChange={(e) => setCalc({ ...calc, text: e.target.value })} rows={2} spellCheck={false} aria-label="Input bytes" placeholder={calc.mode === 'hex' ? 'Bytes in hex, e.g. 01 03 00 00 00 02' : 'Text, encoded as UTF-8'} className={AREA} />
            <Errors errors={[input.error, wanted.error].filter(Boolean)} />
          </div>
          {!input.bytes && !custom ? (
            <EmptyState icon={Calculator} title="Nothing to checksum yet" body="Type or paste the message bytes above, or press Load example. Every catalogue CRC and simple sum is calculated as you type. Add the checksum you saw as the expected value to find which one made it." />
          ) : (
            <SplitPane
              initial={0.6}
              min={300}
              left={(
                <Panel title={`Results (${tableRows.length})`} className="shrink-0" padded={false}
                  actions={<ToolbarButton label="New custom model" onClick={() => editModel(fieldsOf(findCrcModel(chosen) || findCrcModel(DEFAULT_MODEL)))} />}>
                  <ResultTable rows={tableRows} selectedKey={chosen} onSelect={setPick} />
                </Panel>
              )}
              right={chosenSum ? (
                <Panel title="Model" className="shrink-0">
                  <div className="font-display text-xl font-bold tracking-wide text-slate-50">{chosenSum.name}</div>
                  <p className="mt-2 text-xs text-slate-300">A simple sum, not a CRC: it has no polynomial, initial value or reflection, so there are no parameters or C code to show. Its value here is <b className="text-amber-300">{chosenRow ? hx(chosenRow.value, chosenRow.width) : '--'}</b>.</p>
                </Panel>
              ) : (
                <ModelCard title={chosen === 'custom' ? 'Custom model' : chosen} fields={chosenFields} bytes={input.bytes} onEdit={editModel}
                  note={chosen === 'custom' ? '' : 'Edit any parameter to make a custom model.'} />
              )}
            />
          )}
        </>
      )}

      {tab === 'reverse' && (
        <SplitPane
          initial={0.45}
          min={300}
          left={(
            <>
              <Panel title="Message samples" className="shrink-0">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <label className="flex items-center gap-1.5"><span className={LABEL}>Layout</span>
                      <select value={rev.layout} disabled={!!running} onChange={(e) => setRev({ ...rev, layout: e.target.value })} className={FIELD} aria-label="Sample layout">
                        <option value="tail">frame (checksum at tail)</option>
                        <option value="separate">payload:checksum</option>
                      </select>
                    </label>
                    {rev.layout === 'tail' && (
                      <label className="flex items-center gap-1.5"><span className={LABEL}>Checksum bytes</span>
                        <select value={rev.tailBytes} disabled={!!running} onChange={(e) => setRev({ ...rev, tailBytes: Number(e.target.value) })} className={FIELD} aria-label="Checksum bytes">
                          {WIDTHS.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </label>
                    )}
                    <span className={LABEL}>Byte order</span>
                    {['be', 'le'].map((o) => (
                      <label key={o} className="flex items-center gap-1 text-xs text-slate-200">
                        <input type="checkbox" className="accent-amber-400" disabled={!!running} checked={orders[o]} onChange={(e) => setOrders((s) => ({ ...s, [o]: e.target.checked }))} />
                        {o === 'be' ? 'big-endian' : 'little-endian'}
                      </label>
                    ))}
                  </div>
                  <textarea
                    value={rev.text}
                    disabled={!!running}
                    onChange={(e) => setRev({ ...rev, text: e.target.value })}
                    rows={7}
                    spellCheck={false}
                    aria-label="Sample frames"
                    placeholder={rev.layout === 'tail'
                      ? 'One frame per line, hex. The last checksum bytes are the stored CRC.\n01 03 00 00 00 02 C4 0B\n01 06 00 01 00 7B 98 29\nLines starting with # are ignored.'
                      : 'One sample per line as payloadHex:checksumHex\n0102030405:AABB'}
                    className={AREA}
                  />
                  <Errors errors={parsed.errors} />
                  <div className="text-xs text-slate-300">{parsed.samples.length} sample(s). The search needs at least 2; 3 or more, with some of equal length, rule out chance matches.</div>
                </div>
              </Panel>
              {parsed.samples.length > 0 && (
                <Panel title="Samples and checksums" className="shrink-0" padded={false}>
                  <SampleTable samples={parsed.samples} order={candidate?.byteOrder} candidate={candidate} compute={candidate && computeFor(candidate)} />
                </Panel>
              )}
            </>
          )}
          right={!result ? (
            <EmptyState
              icon={Search}
              title={running === 'reverse' ? 'Searching for the model' : 'No model yet'}
              body={solved ? 'The samples or options changed. Press Find model again.' : 'Paste two or more messages that end in a known checksum, then press Find model. The catalogue, the simple sums, every 8 and 16 bit polynomial and the common 32 bit ones are tried.'}
            />
          ) : (
            <>
              <Panel title={`Candidate models (${candidates.length})`} className="shrink-0" padded={false}>
                {candidates.length > 0 ? (
                  <CandidateTable candidates={candidates} selectedKey={candidate.key} onSelect={setCandidateKey} />
                ) : (
                  <div className="px-3 py-4 text-xs text-amber-300">
                    {result.cancelled ? 'Nothing found before the search was cancelled.' : 'No model fits every sample. Try the other byte order, another checksum length, or cut leading bytes the checksum may not cover.'}
                  </div>
                )}
                <div className="border-t border-slate-800 px-3 py-2 text-xs text-slate-400">
                  {result.cancelled && <div className="text-amber-300">Cancelled: results are partial.</div>}
                  {result.notes.map((n, i) => <div key={i}>{n}</div>)}
                </div>
              </Panel>
              {candidate?.model && (
                <ModelCard
                  title={candidate.label}
                  fields={fieldsOf(candidate.model)}
                  bytes={parsed.samples[0]?.payload}
                  note={candidate.determined ? 'Value shown is for the first sample.' : 'init/xorout not fully determined: add samples of other lengths.'}
                  actions={(
                    <>
                      <ToolbarButton label="Open in calculator" onClick={() => {
                        setCalc({ text: hexBytes(parsed.samples[0].payload), mode: 'hex', expected: '' });
                        openInCalculator(candidate);
                      }} />
                      <ToolbarButton icon={Copy} label="Copy all" onClick={() => navigator.clipboard?.writeText(candidates.map((c) => c.revEng || c.name).join('\n'))} />
                    </>
                  )}
                />
              )}
              {candidate && !candidate.model && (
                <Panel title="Model" className="shrink-0">
                  <div className="font-display text-xl font-bold text-slate-50">{candidate.label}</div>
                  <p className="mt-1 text-xs text-slate-300">A simple sum of width {candidate.width}; it matches every sample. It has no CRC parameters.</p>
                </Panel>
              )}
            </>
          )}
        />
      )}

      {tab === 'locate' && (
        <>
          <Panel title="Frame" className="shrink-0">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <label className="flex items-center gap-1.5"><span className={LABEL}>Checksum bytes</span>
                  <select value={loc.checksumBytes} disabled={!!running} onChange={(e) => setLoc({ ...loc, checksumBytes: Number(e.target.value) })} className={FIELD} aria-label="Checksum bytes for locate">
                    {WIDTHS.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <span className="text-xs text-slate-300">The last bytes are the stored checksum. Every range ending just before them is tested, in both byte orders.</span>
              </div>
              <textarea value={loc.frame} disabled={!!running} onChange={(e) => setLoc({ ...loc, frame: e.target.value })} rows={2} spellCheck={false} aria-label="Frame to locate" placeholder="Frame hex, e.g. AA 55 10 20 30 40 50 60 41 6D" className={AREA} />
              <Errors errors={[frame.error || found?.error].filter(Boolean)} />
              {frame.bytes.length > loc.checksumBytes && frame.bytes.length <= 1024 && (
                <ByteMap frame={frame.bytes} start={match?.start} end={frame.bytes.length - loc.checksumBytes} />
              )}
            </div>
          </Panel>
          {!found?.res ? (
            <EmptyState icon={MapPin} title="Which bytes does the CRC cover?" body="Paste one whole frame that ends in its checksum, set the checksum length and press Locate CRC. Start markers or length bytes that are left out show up as a later start." />
          ) : (
            <SplitPane
              initial={0.55}
              min={300}
              left={(
                <Panel title={`Matches (${matches.length})`} className="shrink-0" padded={false}>
                  {found.res.cancelled && <div className="px-3 py-2 text-xs text-amber-300">Cancelled: results are partial.</div>}
                  <DataTable
                    dense
                    maxHeight={320}
                    rowKey="i"
                    selectedKey={matches.indexOf(match)}
                    onRowClick={(r) => setMatchIndex(r.i)}
                    empty="No catalogue CRC or simple sum over any range of this frame matches the trailing bytes."
                    columns={[
                      { key: 'name', label: 'Algorithm' },
                      { key: 'order', label: 'Order' },
                      { key: 'range', label: 'Covers bytes' },
                      { key: 'len', label: 'Len', align: 'right' },
                    ]}
                    rows={matches.map((m, i) => ({
                      i,
                      name: m.name,
                      order: loc.checksumBytes === 1 ? '--' : m.byteOrder === 'be' ? 'big-endian' : 'little-endian',
                      range: `${m.start}..${m.end - 1}`,
                      len: m.end - m.start,
                    }))}
                  />
                </Panel>
              )}
              right={match && match.source === 'catalogue' ? (
                <ModelCard title={match.name} fields={fieldsOf(findCrcModel(match.name))} bytes={frame.bytes.slice(match.start, match.end)} note={`Value of bytes ${match.start}..${match.end - 1}.`} />
              ) : match ? (
                <Panel title="Model" className="shrink-0">
                  <div className="font-display text-xl font-bold text-slate-50">{match.name}</div>
                  <p className="mt-1 text-xs text-slate-300">A simple sum over bytes {match.start}..{match.end - 1}. It has no CRC parameters.</p>
                </Panel>
              ) : null}
            />
          )}
        </>
      )}
    </ProductShell>
  );
}
