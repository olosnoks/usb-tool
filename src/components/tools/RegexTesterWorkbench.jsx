import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Check, Copy, Crosshair, Download, FileUp, FlaskConical, Link2, Plus, Regex, RotateCcw, Trash2,
} from 'lucide-react';
import { DataTable, EmptyState, ProductShell, ToolbarButton } from '../common/product';
import {
  ENGINE_LABEL, DEFAULT_TIMEOUT_MS, LANGUAGES, PATTERN_LIBRARY, EXAMPLE,
  normalizeFlags, createRegexRunner, timeoutMessage, caseVerdict, locateError,
  explainPattern, generateCode, decodeState, encodeState, buildPermalink,
  groupNames, matchRows, matchesToCsv, matchesToJson,
} from '../../utils/regexTools.js';
import { ExplainTree, FIELD, HighlightEditor, MATCH_DOT, PaneHead, QuickReference } from './regex/RegexViews';

/**
 * Regex tester laid out like a regex debugger, fully client-side. Matching runs
 * in a Web Worker with a timeout, so a catastrophic-backtracking pattern shows a
 * message instead of freezing the tab. The engine is the browser's own RegExp.
 */

const FLAGS = [
  { f: 'g', label: 'global', desc: 'find all matches' },
  { f: 'i', label: 'ignore case', desc: 'case-insensitive' },
  { f: 'm', label: 'multiline', desc: '^ and $ match at line breaks' },
  { f: 's', label: 'dotall', desc: '. matches newlines' },
  { f: 'u', label: 'unicode', desc: 'full unicode' },
  { f: 'y', label: 'sticky', desc: 'each match must start where the last one ended' },
  { f: 'v', label: 'unicode sets', desc: 'unicode with set notation (replaces u)' },
  { f: 'd', label: 'indices', desc: 'ask for group positions in the generated code' },
];

const MODES = [['matches', 'Matches'], ['matchAll', 'matchAll (all)'], ['split', 'Split']];
const TIMEOUTS = [[500, '0.5 s'], [2000, '2 s'], [5000, '5 s'], [10000, '10 s']];
const TABS = [['matches', 'Match list'], ['subst', 'Substitution'], ['tests', 'Unit tests'], ['code', 'Code generator']];
const EXPECT = [['match', 'should match'], ['nomatch', 'should not match'], ['any', 'any']];
const MAX_ROWS = 300;
const MAX_FILE_BYTES = 1024 * 1024;

const BLANK = { pattern: '', flags: 'g', text: '', replacement: '', mode: 'matches', cases: [] };

function linkedState() {
  try { return typeof window !== 'undefined' ? decodeState(window.location.hash) : null; } catch { return null; }
}

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function caseState(result, expect) {
  if (!result) return { label: 'waiting', lamp: 'bg-slate-600', text: 'text-slate-300' };
  if (result.timedOut) return { label: 'TIMEOUT', lamp: 'bg-amber-400', text: 'text-amber-300' };
  const verdict = caseVerdict(result.count, expect);
  if (verdict === true) return { label: 'PASS', lamp: 'bg-emerald-400', text: 'text-emerald-300' };
  if (verdict === false) return { label: 'FAIL', lamp: 'bg-rose-400', text: 'text-rose-300' };
  return { label: result.count ? 'match' : 'no match', lamp: 'bg-slate-400', text: 'text-slate-200' };
}

/** `initial` and `initialTab` exist for tests. */
export default function RegexTesterWorkbench({ initial, initialTab = 'matches' }) {
  const init = useMemo(() => ({ ...BLANK, ...(initial || linkedState()) }), []);
  const [pattern, setPattern] = useState(init.pattern);
  const [flags, setFlags] = useState(init.flags);
  const [text, setText] = useState(init.text);
  const [replacement, setReplacement] = useState(init.replacement);
  const [mode, setMode] = useState(init.mode);
  const [cases, setCases] = useState(init.cases);
  const [timeoutMs, setTimeoutMs] = useState(DEFAULT_TIMEOUT_MS);
  const [lang, setLang] = useState('js');
  const [tab, setTab] = useState(initialTab);
  const [selected, setSelected] = useState(null);
  const [rowLimit, setRowLimit] = useState(MAX_ROWS);
  const [runCount, setRunCount] = useState(0);
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState({ matches: [], error: '' });
  const [caseResults, setCaseResults] = useState([]);
  const [running, setRunning] = useState(false);
  const runnerRef = useRef(null);
  const patternRef = useRef(null);
  const fileRef = useRef(null);

  if (!runnerRef.current) {
    runnerRef.current = createRegexRunner({
      timeoutMs: DEFAULT_TIMEOUT_MS,
      createWorker: typeof Worker !== 'undefined'
        ? () => new Worker(new URL('../../workers/regexWorker.js', import.meta.url), { type: 'module' })
        : undefined,
    });
  }
  useEffect(() => () => runnerRef.current?.dispose(), []);

  const toggleFlag = (f) => setFlags((s) => {
    if (s.includes(f)) return normalizeFlags(s.replace(f, ''));
    let next = s;
    if (f === 'u') next = next.replace('v', '');
    if (f === 'v') next = next.replace('u', '');
    return normalizeFlags(next + f);
  });

  // Run matching (worker + timeout) a moment after the last edit.
  useEffect(() => {
    let cancelled = false;
    const runner = runnerRef.current;
    runner.setTimeoutMs(timeoutMs);
    setRunning(true);
    setCaseResults([]);
    setSelected(null);
    setRowLimit(MAX_ROWS);
    const timer = setTimeout(async () => {
      // 'd' is always added here so the table can show where each group matched.
      const res = await runner.run({ pattern, flags: normalizeFlags(`${flags}d`), text, replacement, mode });
      if (cancelled || res.superseded) return;
      setResult(res);
      if (res.timedOut || res.error) { setRunning(false); return; }
      const out = [];
      for (const c of cases) {
        const r = await runner.run({ pattern, flags, text: c.text, mode: 'matches', maxMatches: 1 });
        if (cancelled || r.superseded) return;
        out.push(r.timedOut ? { timedOut: true } : { count: r.matches.length });
        setCaseResults([...out]);
      }
      setRunning(false);
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pattern, flags, text, replacement, mode, cases, timeoutMs, runCount]);

  const explanation = useMemo(() => explainPattern(pattern), [pattern]);
  // Syntax is checked here (compiling never backtracks), so the lamp is immediate.
  const syntax = useMemo(() => {
    if (!pattern) return null;
    try { new RegExp(pattern, flags); return null; } catch (e) { return { message: e.message, pos: locateError(pattern, flags) }; }
  }, [pattern, flags]);

  const timedOut = !!result.timedOut && !syntax;
  const problem = syntax ? syntax.message : timedOut ? timeoutMessage(result.timeoutMs || timeoutMs) : result.error;
  const matches = pattern && !problem && mode !== 'split' ? result.matches || [] : [];
  const rows = useMemo(() => matchRows(matches, groupNames(explanation.nodes)), [result, problem, mode, explanation]);
  const code = useMemo(() => {
    try { return generateCode(lang, { pattern, flags, text, replacement }); } catch (e) { return `// ${e.message}`; }
  }, [lang, pattern, flags, text, replacement]);
  const passed = cases.filter((c, i) => caseState(caseResults[i], c.expect).label === 'PASS').length;
  const judged = cases.filter((c) => c.expect !== 'any').length;

  const count = mode === 'split' ? result.split?.length || 0 : matches.length;
  const countText = `${count} ${mode === 'split' ? `part${count === 1 ? '' : 's'}` : `match${count === 1 ? '' : 'es'}`}`;
  const status = !pattern ? { state: 'idle', label: 'No pattern' }
    : syntax ? { state: 'error', label: 'Invalid pattern' }
      : timedOut ? { state: 'error', label: 'Timed out' }
        : result.error ? { state: 'error', label: 'Error' }
          : running ? { state: 'busy', label: 'Matching' }
            : { state: 'ready', label: countText };

  const copy = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('');
      setCopied(key);
      setTimeout(() => setCopied(''), 1200);
    } catch {
      setNotice('The browser did not allow copying. Select the text and copy it by hand.');
    }
  };

  const share = () => {
    const state = { pattern, flags, text, replacement, mode, cases };
    const link = buildPermalink(state, window.location);
    try { window.history.replaceState(null, '', `#${encodeState(state)}`); } catch { /* ignore */ }
    copy('share', link);
  };

  const load = (s) => {
    setPattern(s.pattern); setFlags(s.flags); setText(s.text); setReplacement(s.replacement);
    setMode(s.mode); setCases(s.cases); setNotice('');
  };

  const loadLibrary = (e) => {
    const p = PATTERN_LIBRARY[Number(e.target.value)];
    e.target.value = '';
    if (!p) return;
    setPattern(p.pattern); setFlags(p.flags); setText(p.sample); setMode('matches');
  };

  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setNotice(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB; the test editor takes files up to 1 MB.`); return; }
    try { setText(await file.text()); setNotice(''); } catch (err) { setNotice(`Could not read ${file.name}: ${err.message}`); }
  };

  const insert = (token) => {
    const el = patternRef.current;
    const from = el?.selectionStart ?? pattern.length;
    const to = el?.selectionEnd ?? from;
    setPattern(pattern.slice(0, from) + token + pattern.slice(to));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + token.length, from + token.length); });
  };

  const goToError = () => {
    const el = patternRef.current;
    if (!el) return;
    el.focus();
    if (syntax?.pos != null) el.setSelectionRange(syntax.pos, syntax.pos + 1);
  };

  const setCase = (i, patch) => setCases((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  // Exactly one primary button, chosen by the state the tool is in.
  const action = syntax ? { icon: Crosshair, label: 'Go to error', onClick: goToError }
    : timedOut ? { icon: RotateCcw, label: 'Run again', onClick: () => setRunCount((n) => n + 1) }
      : !pattern && !text ? { icon: FlaskConical, label: 'Load example', onClick: () => load(EXAMPLE) }
        : null;

  const toolbar = (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div className={`flex min-w-0 flex-1 basis-64 items-center rounded-md border bg-slate-950 font-mono text-sm ${problem ? 'border-rose-500' : 'border-slate-700 focus-within:border-pink-400'}`}>
          <span aria-hidden="true" className="pl-2 pr-1 text-base text-slate-400">/</span>
          <input
            ref={patternRef}
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            spellCheck={false}
            placeholder="regular expression"
            aria-label="Regular expression"
            aria-invalid={!!syntax}
            className="min-w-0 flex-1 bg-transparent py-1.5 text-pink-200 placeholder:text-slate-400 focus:outline-none"
          />
          <span aria-hidden="true" className="px-1 text-base text-slate-400">/</span>
          <input
            value={flags}
            onChange={(e) => setFlags(normalizeFlags(e.target.value))}
            spellCheck={false}
            aria-label="Flags"
            className="w-16 bg-transparent py-1.5 text-amber-300 focus:outline-none"
          />
          {pattern && (
            <span data-testid="regex-validity" className={`mr-1.5 flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold ${problem ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${problem ? 'bg-rose-400' : 'bg-emerald-400'}`} />
              {syntax ? (syntax.pos != null ? `error at ${syntax.pos + 1}` : 'error') : timedOut ? 'timeout' : 'valid'}
            </span>
          )}
        </div>
        <ToolbarButton icon={copied === 'pattern' ? Check : Copy} title="Copy /pattern/flags" disabled={!pattern} onClick={() => copy('pattern', `/${pattern}/${flags}`)} />
        <select onChange={loadLibrary} defaultValue="" aria-label="Pattern library" className={FIELD}>
          <option value="">Common patterns…</option>
          {PATTERN_LIBRARY.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {FLAGS.map(({ f, label, desc }) => (
          <button
            key={f}
            type="button"
            onClick={() => toggleFlag(f)}
            title={desc}
            aria-pressed={flags.includes(f)}
            className={`rounded border px-1.5 py-0.5 text-xs ${flags.includes(f) ? 'border-pink-500/60 bg-pink-500/15 font-bold text-pink-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
          >
            <span className="text-amber-300">{f}</span> {label}
          </button>
        ))}
        <span className="flex-1" />
        <label className="flex items-center gap-1 text-slate-300">Mode
          <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Mode" className={FIELD}>
            {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-slate-300">Timeout
          <select value={timeoutMs} onChange={(e) => setTimeoutMs(Number(e.target.value))} aria-label="Timeout" className={FIELD}>
            {TIMEOUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
    </div>
  );

  const matchList = mode === 'split' ? (
    <DataTable
      dense
      columns={[
        { key: 'n', label: '#', width: '4rem', render: (r) => r.n + 1 },
        { key: 'value', label: 'Part', render: (r) => (r.value === null ? <span className="text-slate-400">undefined</span> : <span className="whitespace-pre-wrap break-all">{JSON.stringify(r.value)}</span>) },
      ]}
      rows={(pattern && !problem ? result.split || [] : []).slice(0, rowLimit).map((value, n) => ({ n, value }))}
      rowKey="n"
      empty="Enter a pattern to split on."
    />
  ) : (
    <DataTable
      dense
      columns={[
        {
          key: 'match', label: 'Match', width: '5rem',
          render: (r) => (r.group === null
            ? <span className="flex items-center gap-1.5 font-bold"><span className={`h-2.5 w-2.5 rounded-sm ${MATCH_DOT[r.match % 2]}`} />{r.match + 1}</span>
            : null),
        },
        {
          key: 'label', label: 'Group',
          render: (r) => (r.group === null ? <span className="text-slate-300">full match</span>
            : <span className="pl-2 text-slate-300">{r.label}{r.name && <span className="ml-1.5 font-bold text-violet-300">{r.name}</span>}</span>),
        },
        { key: 'range', label: 'Range', render: (r) => (r.start === null ? <span className="text-slate-400">-</span> : <span className="whitespace-nowrap tabular-nums text-slate-300">{r.start}-{r.end}</span>) },
        {
          key: 'value', label: 'Value',
          render: (r) => (r.value === null ? <span className="text-slate-400">did not participate</span>
            : <span className={`whitespace-pre-wrap break-all ${r.group === null ? 'text-slate-50' : 'text-emerald-300'}`}>{JSON.stringify(r.value)}</span>),
        },
      ]}
      rows={rows.slice(0, rowLimit)}
      rowKey="key"
      onRowClick={(r) => setSelected(r.match)}
      selectedKey={selected === null ? null : `m${selected}`}
      empty={!pattern ? 'Enter a pattern to see matches.' : problem ? 'No results: fix the problem above.' : 'No matches.'}
    />
  );
  const totalRows = mode === 'split' ? result.split?.length || 0 : rows.length;

  return (
    <ProductShell
      title="Regex Tester"
      subtitle={`Debugger for ${ENGINE_LABEL} regular expressions`}
      icon={Regex}
      accent="pink"
      surface="grid"
      brand="REGEX-LAB"
      status={status}
      toolbar={toolbar}
      actions={(
        <>
          {action && <ToolbarButton variant="primary" icon={action.icon} label={action.label} onClick={action.onClick} />}
          {!action && !pattern && <ToolbarButton variant="primary" icon={FlaskConical} label="Load example" onClick={() => load(EXAMPLE)} />}
          <ToolbarButton
            icon={copied === 'share' ? Check : Link2}
            label="Share link"
            variant={!action && pattern ? 'primary' : 'ghost'}
            disabled={!pattern}
            title="Copy a link that restores the pattern, flags, text, replacement and unit tests"
            onClick={share}
          />
          <ToolbarButton icon={Trash2} title="Clear pattern, text and tests" disabled={!pattern && !text && !cases.length} onClick={() => load(BLANK)} />
        </>
      )}
      footer={(
        <>
          <span>Pattern: {pattern.length} chars</span>
          <span>Text: {text.length} chars</span>
          <span>{judged ? `Unit tests: ${passed}/${judged} passing` : 'No unit tests'}</span>
          <span className="ml-auto">Runs in this browser. Nothing is uploaded.</span>
        </>
      )}
    >
      {problem && (
        <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-950/60 px-2.5 py-1.5 text-xs text-rose-200">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="break-all">{problem}</span></div>
          {syntax?.pos != null && (
            <div data-testid="regex-error-position" className="ml-[22px] mt-1 break-all font-mono text-slate-200">
              Position {syntax.pos + 1}: {pattern.slice(Math.max(0, syntax.pos - 30), syntax.pos)}
              <mark className="rounded-sm bg-rose-500 px-0.5 font-bold text-slate-950">{pattern[syntax.pos]}</mark>
              {pattern.slice(syntax.pos + 1, syntax.pos + 30)}
            </div>
          )}
        </div>
      )}
      {result.truncated && !problem && <div className="shrink-0 text-xs text-amber-300">Stopped at the match limit; later matches are not shown.</div>}
      {notice && <div role="status" className="shrink-0 rounded border border-amber-500/50 bg-amber-950/50 px-2.5 py-1.5 text-xs text-amber-200">{notice}</div>}

      <div className="grid shrink-0 grid-cols-1 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 @3xl:min-h-[24rem] @3xl:flex-1 @3xl:shrink @3xl:grid-cols-[minmax(0,1fr)_19rem] @3xl:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col bg-slate-950">
          <PaneHead title="Test string">
            <span className="text-slate-300">{pattern && !problem ? countText : ''}</span>
            <span className="flex-1" />
            <ToolbarButton icon={FileUp} label="Open file" title="Load a text file (up to 1 MB) as the test string" onClick={() => fileRef.current?.click()} />
            <input ref={fileRef} type="file" data-testid="regex-file" aria-label="Test string file" accept=".txt,.log,.csv,.json,.xml,.md,.conf,.ini,text/*" className="hidden" onChange={openFile} />
          </PaneHead>
          <div className="flex h-44 shrink-0 flex-col @3xl:h-[42%] @3xl:min-h-[9rem]">
            <HighlightEditor text={text} matches={matches} selected={selected} onChange={setText} />
          </div>

          <div role="tablist" className="flex shrink-0 flex-wrap border-y border-slate-800 bg-slate-900/80">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-pink-400 text-pink-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
              >
                {label}
                {id === 'tests' && judged > 0 && <span className={`ml-1.5 ${passed === judged ? 'text-emerald-300' : 'text-rose-300'}`}>{passed}/{judged}</span>}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="flex min-h-[12rem] flex-1 flex-col overflow-auto @3xl:min-h-0">
            {tab === 'matches' && (!pattern && !text ? (
              <EmptyState title="Nothing to match yet" body="Type a pattern above and some text in the test string, choose one of the common patterns, or press Load example for a ready-made log parser with unit tests." />
            ) : (
              <>
                <div className="flex shrink-0 flex-wrap items-center gap-1 px-2 py-1">
                  <span className="text-slate-300">{mode === 'split' ? 'Split parts' : 'Click a row to locate the match'}</span>
                  <span className="flex-1" />
                  <ToolbarButton icon={copied === 'json' ? Check : Copy} label="Copy JSON" disabled={!matches.length} onClick={() => copy('json', matchesToJson(matches))} />
                  <ToolbarButton icon={Download} label="CSV" title="Download the match list as CSV" disabled={!matches.length} onClick={() => download(matchesToCsv(rows), 'regex-matches.csv', 'text/csv')} />
                </div>
                {matchList}
                {totalRows > rowLimit && (
                  <button type="button" onClick={() => setRowLimit((n) => n + MAX_ROWS)} className="shrink-0 py-1.5 text-pink-300 hover:underline">
                    Show more rows ({totalRows - rowLimit} hidden)
                  </button>
                )}
              </>
            ))}

            {tab === 'subst' && (
              <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-2">
                <input
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  spellCheck={false}
                  placeholder="replacement: $1, $<name>, $& (whole match), $$ (a dollar sign)"
                  aria-label="Replacement"
                  className={`${FIELD} w-full shrink-0`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-300">Result preview</span>
                  {!flags.includes('g') && mode !== 'matchAll' && <span className="text-amber-300">Only the first match is replaced: turn on the g flag to replace all.</span>}
                  <span className="flex-1" />
                  <ToolbarButton icon={copied === 'result' ? Check : Copy} label="Copy result" disabled={!pattern || !!problem || mode === 'split'} onClick={() => copy('result', result.replaced || '')} />
                </div>
                <pre data-testid="regex-replaced" className="min-h-[5rem] flex-1 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs leading-5 text-amber-100">
                  {mode === 'split' ? 'Substitution is off in Split mode.' : pattern && !problem ? result.replaced ?? '' : ''}
                </pre>
              </div>
            )}

            {tab === 'tests' && (
              <div className="p-2">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-slate-300">Each line is matched on its own with the pattern and flags above.</span>
                  <span className="flex-1" />
                  <ToolbarButton icon={Plus} label="Add test case" onClick={() => setCases((cs) => [...cs, { text: '', expect: 'match' }])} />
                </div>
                {!cases.length && <p className="py-4 text-center text-slate-400">No test cases. Add lines that should and should not match.</p>}
                {cases.map((c, i) => {
                  const s = caseState(caseResults[i], c.expect);
                  return (
                    <div key={i} data-testid="regex-case" className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 py-1">
                      <span className={`flex w-24 shrink-0 items-center gap-1.5 font-bold ${s.text}`}>
                        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${s.lamp}`} />{s.label}
                      </span>
                      <input value={c.text} onChange={(e) => setCase(i, { text: e.target.value })} spellCheck={false} aria-label={`Test case ${i + 1}`} className={`${FIELD} min-w-0 flex-1 basis-40`} />
                      <select value={c.expect} onChange={(e) => setCase(i, { expect: e.target.value })} aria-label={`Expectation for test case ${i + 1}`} className={FIELD}>
                        {EXPECT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <ToolbarButton icon={Trash2} title={`Remove test case ${i + 1}`} onClick={() => setCases((cs) => cs.filter((_, k) => k !== i))} />
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'code' && (
              <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language" className={FIELD}>
                    {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                  <ToolbarButton icon={copied === 'code' ? Check : Copy} label="Copy code" onClick={() => copy('code', code)} />
                  <span className="text-slate-300">Other engines differ; test the result there.</span>
                </div>
                <pre data-testid="regex-code" className="min-h-[6rem] flex-1 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs leading-5 text-slate-200">{code}</pre>
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col bg-slate-950">
          <PaneHead title="Explanation" />
          <div data-testid="regex-explain" className="max-h-64 min-h-0 overflow-auto p-2 @3xl:max-h-none @3xl:flex-[3]">
            {explanation.error && <div className="text-amber-300">Cannot explain: {explanation.error}</div>}
            {!pattern ? <span className="text-slate-400">Each part of your pattern is described here in plain words.</span> : <ExplainTree nodes={explanation.nodes} />}
          </div>
          <div className="border-t border-slate-800"><PaneHead title="Quick reference"><span className="text-slate-400">click to insert</span></PaneHead></div>
          <div className="max-h-64 min-h-0 overflow-auto p-1.5 @3xl:max-h-none @3xl:flex-[2]">
            <QuickReference onInsert={insert} />
          </div>
        </div>
      </div>
    </ProductShell>
  );
}
