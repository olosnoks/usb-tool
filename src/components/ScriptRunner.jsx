import React, { useState, useRef, useEffect } from 'react';
import { Bot, FlaskConical, Play, RotateCcw, Save, Square, StepForward, Upload } from 'lucide-react';
import { alertSynth } from '../utils/audioAlert';
import { useSerial } from '../context/SerialContext';
import { createRxBuffer } from '../utils/serialExpect';
import {
  runScript, runRepeated, normalizeStep, buildJUnit, buildCsv, buildTextReport, loadSuites, saveSuite, deleteSuite,
  exportSuiteJson, parseSuiteJson, moveStep, duplicateStep,
} from '../utils/scriptModel';
import { parseScript, stepsToScript } from '../utils/scriptText';
import { appendTranscript, lampFor, summarize } from '../utils/scriptRunnerPanel';
import { SAMPLE_SCRIPT, SAMPLE_SUITE_NAME, createSampleDevice } from '../data/samples/automationSample';
import { EmptyState, ProductShell, SplitPane, ToolbarButton, ToolbarSeparator, Toolbar } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import { FIELD, LABEL, ScriptEditor, StepForm, StepList, Transcript } from './ScriptRunnerViews';

const TEMPLATE_SUITES = [
  {
    name: 'AT Command Modem Test',
    steps: [
      { id: '1', send: 'AT\r\n', expect: 'OK', timeoutMs: 1000 },
      { id: '2', send: 'ATE0\r\n', expect: 'OK', timeoutMs: 1000 },
      { id: '3', send: 'AT+CSQ\r\n', expect: '+CSQ:', timeoutMs: 2000 }
    ]
  },
  {
    name: 'MicroPython REPL Handshake',
    steps: [
      { id: '1', send: '\x03\x03', expect: '>>>', timeoutMs: 1500 },
      { id: '2', send: 'import sys; print(sys.platform)\r\n', expect: 'esp', timeoutMs: 1500 }
    ]
  },
  {
    name: 'U-Boot Bootloader Interrupt',
    steps: [
      { id: '1', send: '\x20\x20\x20', expect: '=>', timeoutMs: 2000 },
      { id: '2', send: 'version\r\n', expect: 'U-Boot', timeoutMs: 1500 }
    ]
  }
];
const PRESET_LABELS = ['AT modem', 'MicroPython', 'U-Boot'];

const download = (text, name, type) => {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

const getStorage = () => { try { return window.localStorage; } catch { return null; } };

const sampleSuite = () => ({ name: SAMPLE_SUITE_NAME, steps: parseScript(SAMPLE_SCRIPT).steps, draft: SAMPLE_SCRIPT });
const startSuite = () => ({ name: 'Custom Test Suite', steps: TEMPLATE_SUITES[0].steps.map(normalizeStep), draft: null });

/** initialSample exists for tests and deep links. */
export default function ScriptRunner({ isConnected, onSendString, onLogMessage, initialSample = false }) {
  const { subscribeRx, sendRawBytes, setSignals, reconfigureActivePort, activeBoardId, baudRate, serialConfig } = useSerial();

  const [sample, setSample] = useState(initialSample);
  // { name, steps, draft }: draft is the script text as typed (null = generate it).
  const [suite, setSuite] = useState(initialSample ? sampleSuite : startSuite);
  const ownSuite = useRef(initialSample ? startSuite() : null); // kept while the sample suite is loaded
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState('script');
  const [run, setRun] = useState(null); // { mode: 'run'|'step', index, n, total, stopping }
  const [results, setResults] = useState({});
  const [tally, setTally] = useState({});
  const [outcome, setOutcome] = useState(''); // '' | passed | failed | stopped | paused
  const [timing, setTiming] = useState({ durationMs: 0, runs: 0, runsPassed: 0 });
  const [repeat, setRepeat] = useState(1);
  const [transcript, setTranscript] = useState([]);
  const [savedSuites, setSavedSuites] = useState(() => loadSuites(getStorage()));
  const [error, setError] = useState('');

  const tokenRef = useRef(null); // the run in progress
  const stepState = useRef({ vars: {}, device: null, startedAt: 0 });
  const rxBufferRef = useRef(null);
  if (!rxBufferRef.current) rxBufferRef.current = createRxBuffer();
  const importRef = useRef(null);

  const { name: suiteName, steps } = suite;
  const parsed = suite.draft === null ? null : parseScript(suite.draft);
  const scriptText = suite.draft === null ? stepsToScript(steps) : suite.draft;
  const errors = parsed?.errors || [];
  const lines = parsed ? parsed.lines : steps.map((_, i) => i + 1);
  const isRunning = !!run;

  const note = (entry) => setTranscript((t) => appendTranscript(t, entry));

  // Accumulate every received chunk (unbatched) for assertions and the
  // transcript. Only the port the run started on counts.
  useEffect(() => {
    if (!subscribeRx) return undefined;
    const dec = new TextDecoder();
    return subscribeRx((bytes, boardId) => {
      const token = tokenRef.current;
      if (!token || token.sample || (boardId && token.boardId && boardId !== token.boardId)) return;
      rxBufferRef.current.append(dec.decode(bytes, { stream: true }));
      note({ t: Date.now() - token.startedAt, dir: 'rx', step: token.step, bytes: Array.from(bytes) });
    });
  }, [subscribeRx]);

  const stopRun = (why) => {
    const token = tokenRef.current;
    if (!token || !token.active) return;
    token.active = false;
    note({ t: Date.now() - token.startedAt, dir: 'sys', text: why });
    onLogMessage?.(`[TEST RUNNER] ${why}`, 'sys');
    setRun((r) => r && { ...r, stopping: true });
  };

  // The port went away, or another board became active, in the middle of a run.
  useEffect(() => {
    const token = tokenRef.current;
    if (!token || token.sample) return;
    if (!isConnected) stopRun('Port closed during the run.');
    else if (token.boardId !== activeBoardId) stopRun('Active port changed during the run.');
  }, [isConnected, activeBoardId]);

  useEffect(() => () => { if (tokenRef.current) tokenRef.current.active = false; }, []);

  const resetResults = () => {
    setResults({});
    setTally({});
    setOutcome('');
    setTiming({ durationMs: 0, runs: 0, runsPassed: 0 });
    stepState.current = { vars: {}, device: null, startedAt: 0 };
  };

  const loadSuite = (next) => {
    setSuite({ draft: null, ...next });
    setSelected(0);
    setError('');
    setTranscript([]);
    resetResults();
  };

  const toggleSample = () => {
    if (isRunning) return;
    if (sample) {
      loadSuite(ownSuite.current || startSuite());
      ownSuite.current = null;
    } else {
      ownSuite.current = suite;
      loadSuite(sampleSuite());
    }
    setSample(!sample);
  };

  const makeIo = (token, list) => {
    const buffer = rxBufferRef.current;
    const t = () => Date.now() - token.startedAt;
    const simulated = (text) => note({ t: t(), dir: 'sys', step: token.step, text: `${text} (simulated)` });
    return {
      buffer,
      isActive: () => token.active,
      // Exact bytes (escapes already resolved); fall back to the text path.
      send: async (bytes) => {
        note({ t: t(), dir: 'tx', step: token.step, bytes: Array.from(bytes) });
        if (token.sample) {
          const answer = token.device.reply(new TextDecoder().decode(bytes));
          if (answer) {
            const step = token.step;
            setTimeout(() => {
              if (!token.active) return;
              buffer.append(answer.text);
              note({ t: t(), dir: 'rx', step, bytes: Array.from(new TextEncoder().encode(answer.text)) });
            }, answer.delayMs);
          }
          return;
        }
        if (sendRawBytes) await sendRawBytes(bytes);
        else await onSendString?.(new TextDecoder().decode(bytes), '');
      },
      setSignals: async (sig) => {
        if (token.sample) simulated(`Set ${'dataTerminalReady' in sig ? 'DTR' : 'RTS'} ${Object.values(sig)[0] ? 'high' : 'low'}`);
        else await setSignals?.(sig);
      },
      setBaud: async (baud) => {
        if (token.sample) { simulated(`Set baud ${baud}`); return; }
        if (!reconfigureActivePort) throw new Error('baud change not available');
        await reconfigureActivePort({ baudRate: baud });
      },
      onUpdate: (id, r) => {
        const index = list.findIndex((s) => s.id === id);
        token.step = index + 1;
        setResults((prev) => ({ ...prev, [id]: r }));
        setRun((cur) => cur && { ...cur, index });
        // Live elapsed time; step mode adds up its own.
        if (!token.single) setTiming((x) => ({ ...x, durationMs: t() }));
        if (r.status === 'fail') note({ t: t(), dir: 'sys', step: index + 1, text: `FAIL: ${r.error || 'failed'}` });
        if (token.sample) return;
        if (r.status === 'pass') onLogMessage?.(`[TEST PASS] Step ${index + 1} (+${r.timeMs}ms)`, 'sys');
        if (r.status === 'fail') onLogMessage?.(`[TEST FAIL] Step ${index + 1}: ${r.error || 'failed'}`, 'sys');
      },
    };
  };

  const canRun = (sample || isConnected) && steps.length > 0 && errors.length === 0;
  const blockedReason = !sample && !isConnected ? 'Connect a port, or dry run against the sample device.'
    : errors.length ? 'Fix the script errors first.' : steps.length === 0 ? 'The suite has no steps.' : '';

  const newToken = (extra) => ({ active: true, sample, boardId: activeBoardId, startedAt: Date.now(), step: 0, ...extra });

  const runSuite = async () => {
    if (!canRun || tokenRef.current) return;
    const token = newToken();
    tokenRef.current = token;
    resetResults();
    setTranscript([]);
    setRun({ mode: 'run', index: 0, n: 1, total: repeat });
    if (!token.sample) onLogMessage?.(`[TEST RUNNER] Starting test suite: "${suiteName}" (${steps.length} steps)...`, 'sys');
    const io = makeIo(token, steps);
    try {
      const out = await runRepeated(steps, io, {
        repeat,
        onRunStart: (n, total) => {
          if (token.sample) token.device = createSampleDevice();
          setResults({});
          setRun((r) => r && { ...r, n, total });
          if (total > 1) note({ t: Date.now() - token.startedAt, dir: 'sys', text: `Run ${n} of ${total}` });
        },
        onRunEnd: () => setTiming((x) => ({ ...x, durationMs: Date.now() - token.startedAt })),
      });
      const done = out.runs.filter((r) => !r.aborted);
      const runsPassed = done.filter((r) => r.passed).length;
      setTally(out.tally);
      setTiming({ durationMs: out.durationMs, runs: done.length, runsPassed });
      const result = out.aborted ? 'stopped' : runsPassed === done.length ? 'passed' : 'failed';
      setOutcome(result);
      if (result === 'passed') alertSynth.playSuccessChime();
      if (result === 'failed') alertSynth.playWarningChirp();
      if (!token.sample) onLogMessage?.(`[TEST RUNNER] Suite ${result}: ${runsPassed}/${done.length} runs passed.`, 'sys');
    } catch (e) {
      setError(`The run failed: ${e.message}`);
    } finally {
      tokenRef.current = null;
      setRun(null);
    }
  };

  // Run the selected step only, then move the selection to where the suite goes next.
  const stepOnce = async () => {
    if (!canRun || tokenRef.current) return;
    const state = stepState.current;
    if (!state.startedAt || outcome !== 'paused') {
      resetResults();
      setTranscript([]);
      stepState.current = { vars: {}, device: sample ? createSampleDevice() : null, startedAt: Date.now() };
    }
    const { vars, device, startedAt } = stepState.current;
    const token = newToken({ startedAt, device, single: true });
    tokenRef.current = token;
    const index = Math.min(selected, steps.length - 1);
    setRun({ mode: 'step', index, n: 1, total: 1 });
    const began = Date.now();
    try {
      const out = await runScript(steps, makeIo(token, steps), { startIndex: index, single: true, initialVars: vars, gapMs: 0 });
      stepState.current.vars = out.vars;
      setTiming((x) => ({ ...x, durationMs: x.durationMs + (Date.now() - began) }));
      if (out.aborted) setOutcome('stopped');
      else if (out.nextIndex === null) setOutcome(out.passed ? '' : 'failed');
      else { setOutcome('paused'); setSelected(out.nextIndex); }
    } catch (e) {
      setError(`The step failed: ${e.message}`);
    } finally {
      tokenRef.current = null;
      setRun(null);
    }
  };

  // Any edit makes the old results stale.
  const editSteps = (nextSteps) => {
    setSuite((s) => ({ ...s, steps: nextSteps, draft: null }));
    resetResults();
  };
  const editScript = (draft) => {
    const next = parseScript(draft);
    setSuite((s) => ({ ...s, draft, steps: next.errors.length ? s.steps : next.steps }));
    setSelected((i) => Math.min(i, Math.max(0, next.steps.length - 1)));
    resetResults();
  };
  const updateStep = (id, field, value) => editSteps(steps.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  const addStep = () => {
    const step = normalizeStep({ id: String(Date.now()), send: 'AT\\r\\n', expect: 'OK', timeoutMs: 1000 });
    editSteps([...steps, step]);
    setSelected(steps.length);
    setTab('step');
  };
  const move = (delta) => {
    const next = moveStep(steps, selected, delta);
    if (next !== steps) { editSteps(next); setSelected(selected + delta); }
  };

  const handleSaveSuite = () => {
    try { setSavedSuites(saveSuite(getStorage(), suiteName, steps)); } catch (e) { setError(`Could not save: ${e.message}`); }
  };
  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (/^\s*\{/.test(text)) loadSuite(parseSuiteJson(text));
      else {
        loadSuite({ name: file.name.replace(/\.[^.]+$/, ''), steps: parseScript(text).steps, draft: text });
        setTab('script');
      }
    } catch (err) {
      setError(`Could not import ${file.name}: ${err.message}`);
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  const summary = { ...summarize(steps, results), ...timing };
  const hasResults = Object.keys(results).length > 0;
  const fileBase = `${sample ? 'sample_' : ''}test_report_${suiteName.replace(/[^\w.-]+/g, '_') || 'suite'}`;
  const reportName = sample ? `${suiteName} [SIMULATED]` : suiteName;
  const port = sample ? 'sample device (simulated)' : `${baudRate} bps ${serialConfig?.dataBits}-${String(serialConfig?.parity || 'none')[0].toUpperCase()}-${serialConfig?.stopBits}`;
  const exports = [
    ['Report', () => download(buildTextReport({ suite: suiteName, steps, results, summary, port, transcript, simulated: sample }), `${fileBase}.txt`, 'text/plain')],
    ['JSON', () => download(JSON.stringify({
      suite: suiteName, simulated: sample, timestamp: new Date().toISOString(), port, summary, tally,
      steps: steps.map((s) => ({ ...s, result: results[s.id] || { status: 'untested' } })), transcript,
    }, null, 2), `${fileBase}.json`, 'application/json')],
    ['JUnit XML', () => download(buildJUnit(reportName, steps, results), `${fileBase}.xml`, 'application/xml')],
    ['CSV', () => download(`${sample ? '# SIMULATED dry run\r\n' : ''}${buildCsv(steps, results)}`, `${fileBase}.csv`, 'text/csv')],
  ];

  const lamp = lampFor({ sample, isConnected, run, outcome, total: steps.length });
  const counters = [
    ['Passed', summary.passed, summary.passed ? 'text-emerald-300' : 'text-slate-300'],
    ['Failed', summary.failed, summary.failed ? 'text-rose-300' : 'text-slate-300'],
    ['Not run', summary.pending, 'text-slate-200'],
    ['Seconds', (summary.durationMs / 1000).toFixed(2), 'text-violet-300'],
    ...(repeat > 1 || summary.runs > 1 ? [['Runs passed', `${summary.runsPassed}/${run?.total ?? summary.runs}`, 'text-slate-100']] : []),
  ];

  return (
    <ProductShell
      title="Test Runner"
      subtitle="Send / expect suites against a serial device"
      icon={Bot}
      accent="violet"
      surface="flat"
      brand="RUNBOOK"
      status={lamp}
      actions={(
        <ToolbarButton
          variant={!sample && !isConnected ? 'primary' : 'ghost'}
          icon={FlaskConical}
          label={sample ? 'Exit sample' : 'Dry run against sample device'}
          onClick={toggleSample}
          disabled={isRunning}
        />
      )}
      toolbar={(
        <Toolbar>
          <ToolbarButton variant={canRun && !isRunning ? 'primary' : 'ghost'} icon={Play} label={sample ? 'Dry run' : 'Run'} onClick={runSuite} disabled={!canRun || isRunning} title={blockedReason || 'Run every step from the top'} />
          <ToolbarButton variant={isRunning ? 'danger' : 'ghost'} icon={Square} label="Stop" onClick={() => stopRun('Stopped by user.')} disabled={!isRunning || run.stopping} />
          <ToolbarButton icon={StepForward} label="Step" onClick={stepOnce} disabled={!canRun || isRunning} title={blockedReason || 'Run the selected step only'} />
          <ToolbarButton icon={RotateCcw} label="Reset" onClick={() => { resetResults(); setTranscript([]); setSelected(0); }} disabled={isRunning || (!hasResults && !transcript.length)} />
          <label className="flex items-center gap-1.5">
            <span className={LABEL}>Repeat</span>
            <input aria-label="Repeat suite" type="number" min="1" max="1000" value={repeat} disabled={isRunning} onChange={(e) => setRepeat(Math.min(1000, Math.max(1, Math.floor(Number(e.target.value) || 1))))} className={`${FIELD} w-16`} />
          </label>
          <ToolbarSeparator />
          <span className={LABEL}>Export</span>
          {exports.map(([label, fn]) => <ToolbarButton key={label} label={label} onClick={fn} disabled={isRunning || !hasResults} />)}
        </Toolbar>
      )}
      footer={(
        <>
          <span>{sample ? 'Sample device: port controls are off' : `Port settings: ${isConnected ? port : 'not connected'}`}</span>
          <span>Runs only while this tab is open</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0 !p-1.5">Dry run against sample device: an invented modem answers. No port is used.</DemoBanner>
      )}
      {error && <div role="alert" className="shrink-0 border-l-4 border-rose-400 bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-200">{error}</div>}

      <div aria-label="Run summary" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-y border-slate-800 bg-slate-950 px-3 py-1.5">
        {counters.map(([label, value, tone]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <span data-testid={`sum-${label.toLowerCase().replace(' ', '-')}`} className={`font-mono text-2xl font-bold tabular-nums leading-none ${tone}`}>{value}</span>
            <span className={LABEL}>{label}</span>
          </div>
        ))}
        <div aria-hidden="true" className="flex min-w-[8rem] flex-1 gap-0.5">
          {steps.map((s) => {
            const st = results[s.id]?.status;
            return <span key={s.id} className={`h-2 flex-1 ${st === 'pass' ? 'bg-emerald-400' : st === 'fail' ? 'bg-rose-400' : st === 'running' ? 'bg-amber-400' : st === 'aborted' ? 'bg-amber-700' : 'bg-slate-700'}`} />;
          })}
        </div>
      </div>

      <div className="flex min-w-0 shrink-0 flex-col @md:min-h-[14rem] @md:flex-[3] @md:basis-0">
        <SplitPane
          initial={0.46}
          min={260}
          left={(
            <section aria-label="Script editor" className="flex min-h-[18rem] min-w-0 flex-1 flex-col border border-slate-800 bg-cyber-card @md:min-h-0">
              <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-800 bg-slate-900 px-2 py-1">
                <input aria-label="Suite name" value={suiteName} onChange={(e) => setSuite((s) => ({ ...s, name: e.target.value }))} disabled={isRunning} className={`${FIELD} flex-1 basis-32 font-bold`} />
                <select
                  aria-label="Load suite"
                  value=""
                  disabled={isRunning}
                  onChange={(e) => {
                    const [kind, key] = [e.target.value.slice(0, 1), e.target.value.slice(2)];
                    if (kind === 'p') { const t = TEMPLATE_SUITES[Number(key)]; loadSuite({ name: t.name, steps: t.steps.map(normalizeStep) }); }
                    else if (savedSuites[key]) loadSuite({ name: key, steps: savedSuites[key].map(normalizeStep) });
                  }}
                  className={`${FIELD} w-24`}
                >
                  <option value="">Load...</option>
                  <optgroup label="Presets">{PRESET_LABELS.map((l, i) => <option key={l} value={`p:${i}`}>{l}</option>)}</optgroup>
                  {Object.keys(savedSuites).length > 0 && <optgroup label="Saved in this browser">{Object.keys(savedSuites).map((n) => <option key={n} value={`s:${n}`}>{n}</option>)}</optgroup>}
                </select>
                <ToolbarButton icon={Save} title="Save suite in this browser" onClick={handleSaveSuite} disabled={isRunning || sample || !suiteName.trim() || errors.length > 0} />
                <ToolbarButton icon={Upload} title="Import suite (.json or .txt script)" onClick={() => importRef.current?.click()} disabled={isRunning} />
                <input ref={importRef} data-testid="suite-import" type="file" accept=".json,.txt,application/json,text/plain" onChange={handleImport} className="hidden" />
              </div>
              <div role="tablist" aria-label="Editor" className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-slate-800 px-1">
                {[['script', 'Script'], ['step', 'Step settings']].map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 px-2 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-violet-400 text-violet-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{label}</button>
                ))}
                <span className="ml-auto flex">
                  <ToolbarButton label="Export suite" onClick={() => download(exportSuiteJson(suiteName, steps), `${suiteName.replace(/[^\w.-]+/g, '_') || 'suite'}.json`, 'application/json')} disabled={errors.length > 0} />
                  {savedSuites[suiteName] && <ToolbarButton label="Delete saved" onClick={() => setSavedSuites(deleteSuite(getStorage(), suiteName))} disabled={isRunning} />}
                </span>
              </div>
              {tab === 'script' ? (
                <ScriptEditor text={scriptText} errors={errors} lines={lines} steps={steps} results={results} onChange={editScript} disabled={isRunning} />
              ) : (
                <StepForm
                  step={steps[selected]}
                  index={selected}
                  steps={steps}
                  result={results[steps[selected]?.id]}
                  disabled={isRunning || errors.length > 0}
                  onChange={updateStep}
                  onMove={move}
                  onDuplicate={() => { editSteps(duplicateStep(steps, selected)); setSelected(selected + 1); }}
                  onRemove={() => { editSteps(steps.filter((_, i) => i !== selected)); setSelected(Math.max(0, selected - 1)); }}
                />
              )}
            </section>
          )}
          right={(
            <StepList steps={steps} results={results} tally={tally} selected={selected} onSelect={(i) => { setSelected(i); setTab('step'); }} onAdd={addStep} disabled={isRunning || errors.length > 0} />
          )}
        />
      </div>

      <Transcript
        entries={transcript}
        onClear={() => setTranscript([])}
        empty={!sample && !isConnected ? (
          <EmptyState title="No port connected" body="Press CONNECT in the header to run this suite on a device, or use Dry run against sample device to try it without hardware. You can write and save suites either way." />
        ) : (
          <p className="p-3 text-xs text-slate-300">Press {sample ? 'Dry run' : 'Run'} or Step. Every byte sent and received during the run is listed here with its time.</p>
        )}
      />
    </ProductShell>
  );
}
