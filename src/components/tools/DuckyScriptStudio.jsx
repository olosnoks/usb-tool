import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard, Play, Square, Copy, Check, Download, Bot, FolderOpen, BookOpen, AlertTriangle, XCircle,
} from 'lucide-react';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, DataTable, Chip } from '../common/product';
import { getFlipperDriver } from '../../utils/flipperDriver';
import {
  DUCKY_PRESETS, parseDuckyScript, toArduino, toCircuitPython, buildTimeline, simulatorStateAt,
  formatDuration, flipperFileName, uploadScriptToFlipper, FLIPPER_DIR,
} from '../../utils/duckyScript';
import DuckyEditor from './ducky/DuckyEditor';
import DuckySimulator from './ducky/DuckySimulator';

const SCRIPT_KEY = 'usbtool.ducky.script';
const NAME_KEY = 'usbtool.ducky.filename';
const MAX_FILE = 256 * 1024;

const load = (key, fallback) => {
  try { return globalThis.localStorage?.getItem(key) ?? fallback; } catch { return fallback; }
};
const store = (key, value) => {
  try { globalThis.localStorage?.setItem(key, value); } catch { /* private mode or full */ }
};

const REFERENCE = [
  ['Text', [['STRING text', 'Type the text'], ['STRINGLN text', 'Type it, then Enter'], ['REM note', 'Comment']]],
  ['Timing', [['DELAY 500', 'Wait, in ms'], ['DEFAULT_DELAY 200', 'Wait after every later line'], ['REPEAT 3', 'Run the line above again']]],
  ['Modifiers', [['GUI r', 'Windows / Command key'], ['CTRL ALT DELETE', 'Combine before one key'], ['CTRL-SHIFT ESC', 'Hyphen form'], ['ALT F4', 'Alt chord'], ['SHIFT TAB', 'Shift chord']]],
  ['Keys', [['ENTER', ''], ['TAB', ''], ['ESC', ''], ['SPACE', ''], ['BACKSPACE', ''], ['DELETE', ''], ['UPARROW', 'also UP'], ['DOWNARROW', 'also DOWN'], ['HOME', 'and END'], ['PAGEUP', 'and PAGEDOWN'], ['CAPSLOCK', ''], ['F5', 'F1 to F12']]],
];

function Reference({ onInsert }) {
  return (
    <div className="flex flex-col gap-2">
      {REFERENCE.map(([group, items]) => (
        <div key={group}>
          <h4 className="px-2 pb-0.5 text-xs font-bold uppercase tracking-widest text-pink-300">{group}</h4>
          {items.map(([cmd, note]) => (
            <button key={cmd} type="button" onClick={() => onInsert(cmd)} title={`Insert ${cmd}`} className="block w-full px-2 py-0.5 text-left hover:bg-slate-800">
              <span className="block text-xs font-bold text-slate-100">{cmd}</span>
              {note && <span className="block text-xs leading-tight text-slate-400">{note}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

const TABS = [['sim', 'Simulator'], ['flipper', 'Flipper .txt'], ['arduino', 'Arduino'], ['circuitpython', 'CircuitPython']];
const FILES = { flipper: 'txt', arduino: 'ino', circuitpython: 'py' };

export default function DuckyScriptStudio({ onLogMessage = () => {}, initialTab = 'sim' }) {
  const driver = getFlipperDriver();
  const [script, setScript] = useState(() => load(SCRIPT_KEY, DUCKY_PRESETS[0].script));
  const [fileName, setFileName] = useState(() => load(NAME_KEY, 'skon_script.txt'));
  const [tab, setTab] = useState(initialTab);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [cursorLine, setCursorLine] = useState(1);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [flipperReady, setFlipperReady] = useState(() => driver.isConnected && !driver.isDemo);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);

  const parsed = useMemo(() => parseDuckyScript(script), [script]);
  const timeline = useMemo(() => buildTimeline(script), [script]);
  const exported = useMemo(() => ({ arduino: toArduino(script), circuitpython: toCircuitPython(script) }), [script]);
  const sim = useMemo(() => simulatorStateAt(timeline, time), [timeline, time]);

  const errors = parsed.diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = parsed.diagnostics.length - errors;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const status = playing ? { state: 'busy', label: 'Simulating' }
    : uploading ? { state: 'busy', label: 'Uploading' }
      : !script.trim() ? { state: 'idle', label: 'No script' }
        : errors ? { state: 'error', label: plural(errors, 'error') }
          : warnings ? { state: 'idle', label: plural(warnings, 'warning') }
            : { state: 'ready', label: 'Script OK' };

  useEffect(() => { store(SCRIPT_KEY, script); setPlaying(false); setTime(0); }, [script]);
  useEffect(() => { store(NAME_KEY, fileName); }, [fileName]);

  useEffect(() => {
    if (!playing) return undefined;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const step = (now - last) * speed;
      last = now;
      setTime((t) => Math.min(timeline.duration, t + step));
    }, 40);
    return () => clearInterval(id);
  }, [playing, speed, timeline]);

  useEffect(() => { if (playing && time >= timeline.duration) setPlaying(false); }, [playing, time, timeline]);

  // The Flipper is connected in its own suite; this only watches for it.
  useEffect(() => {
    const id = setInterval(() => setFlipperReady(driver.isConnected && !driver.isDemo), 1000);
    return () => clearInterval(id);
  }, [driver]);

  const run = () => {
    if (playing) { setPlaying(false); return; }
    if (!timeline.events.length) return;
    setTab('sim');
    if (time >= timeline.duration) setTime(0);
    setPlaying(true);
  };
  const stepOnce = () => {
    setPlaying(false);
    const next = timeline.events.find((e) => e.start + e.duration > time);
    setTime(next ? next.start + next.duration : timeline.duration);
  };
  const seek = (t) => { setPlaying(false); setTime(t); };

  // Ask before throwing away a script that is not one of the examples.
  const replaceScript = (next) => {
    const precious = script.trim() && script !== next && !DUCKY_PRESETS.some((p) => p.script === script);
    if (precious && !window.confirm('Replace the script in the editor? Your current text will be lost.')) return false;
    setScript(next);
    setCursorLine(1);
    setNotice(null);
    return true;
  };

  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE) { setNotice({ error: true, text: `${file.name} is larger than 256 KB; that is not a keystroke script.` }); return; }
    const text = await file.text();
    const nul = text.indexOf('\0');
    if (nul >= 0) { setNotice({ error: true, text: `${file.name} is not a text file (zero byte at position ${nul}).` }); return; }
    if (replaceScript(text.replace(/\r\n?/g, '\n'))) {
      const name = flipperFileName(file.name);
      if (name) setFileName(name);
    }
  };

  const insert = (command) => {
    const lines = script.split('\n');
    const at = Math.min(cursorLine, lines.length) - 1;
    const replace = !lines[at].trim();
    lines.splice(replace ? at : at + 1, replace ? 1 : 0, command);
    setScript(lines.join('\n'));
    setCursorLine(at + (replace ? 1 : 2));
  };

  const goToLine = (line) => {
    const el = textareaRef.current;
    if (!el) return;
    const lines = el.value.split('\n');
    const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (lines[line - 1]?.length || 0));
    setCursorLine(line);
  };

  const out = tab === 'sim' ? null : tab === 'flipper' ? { code: script, skipped: [] } : exported[tab];
  const skippedText = out?.skipped.length ? `${plural(out.skipped.length, 'line')} skipped` : '';
  const acceptSkipped = () => !out.skipped.length || window.confirm(
    `${skippedText}. The export will not do what these lines say:\n\n${out.skipped.slice(0, 10).map((s) => `Line ${s.line}: ${s.text}`).join('\n')}\n\nContinue?`
  );

  const download = () => {
    if (!acceptSkipped()) return;
    const url = URL.createObjectURL(new Blob([out.code], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = tab === 'flipper' ? flipperFileName(fileName) || 'badusb_payload.txt' : `badusb_payload.${FILES[tab]}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copy = async () => {
    if (!acceptSkipped()) return;
    try {
      await navigator.clipboard.writeText(out.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ error: true, text: 'The browser blocked the clipboard. Use Download instead.' });
    }
  };

  const upload = async () => {
    setUploading(true);
    setNotice(null);
    try {
      const path = await uploadScriptToFlipper(driver, fileName, script, (q) => window.confirm(q), onLogMessage);
      if (path) setNotice({ text: `Saved to the Flipper at ${path}` });
    } catch (err) {
      setNotice({ error: true, text: `Upload failed: ${err.message}` });
    } finally {
      setUploading(false);
    }
  };

  const exampleButtons = DUCKY_PRESETS.map((p) => (
    <button key={p.name} type="button" onClick={() => { replaceScript(p.script); setExamplesOpen(false); }} className="block w-full rounded px-2 py-1.5 text-left hover:bg-slate-800">
      <span className="block text-xs font-bold text-slate-100">{p.name}</span>
      <span className="block text-xs text-slate-400">{p.desc}</span>
    </button>
  ));

  const toolbar = (
    <Toolbar>
      <ToolbarButton variant="primary" icon={playing ? Square : Play} label={playing ? 'Stop' : 'Run simulation'} onClick={run} disabled={!timeline.events.length} />
      <ToolbarSeparator />
      <ToolbarButton icon={BookOpen} label="Examples" active={examplesOpen} onClick={() => setExamplesOpen((v) => !v)} />
      <ToolbarButton icon={FolderOpen} label="Open .txt" onClick={() => fileRef.current?.click()} />
      <input ref={fileRef} type="file" accept=".txt,.ducky,text/plain" onChange={openFile} className="hidden" />
      <span className="ml-auto text-xs tabular-nums text-slate-300">
        {plural(parsed.commands.length, 'command')} <span className="text-slate-400">|</span> est. run {formatDuration(timeline.duration)}
      </span>
    </Toolbar>
  );

  return (
    <ProductShell
      title="BadUSB & Payload Studio"
      subtitle="DuckyScript editor, checker, keyboard simulator and exporter"
      icon={Keyboard}
      accent="pink"
      surface="scanline"
      brand="DUCKY-IDE"
      status={status}
      toolbar={toolbar}
      footer={(
        <>
          <span className="text-slate-300">Line {cursorLine} of {parsed.lines.length}</span>
          <span className={errors ? 'text-rose-300' : 'text-slate-300'}>{plural(errors, 'error')}, {plural(warnings, 'warning')}</span>
          <span className="text-slate-300">Autosaved in this browser</span>
          <span className="ml-auto text-amber-300">Keystrokes assume a US keyboard layout on the target</span>
        </>
      )}
    >
      {examplesOpen && (
        <div className="grid shrink-0 gap-1 rounded-lg border border-pink-500/40 bg-slate-950 p-1.5 @md:grid-cols-2">{exampleButtons}</div>
      )}
      {notice && (
        <div role="alert" className={`shrink-0 rounded-md border px-3 py-1.5 text-xs ${notice.error ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'}`}>
          {notice.text}
        </div>
      )}

      <div className="flex min-w-0 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-800 bg-cyber-card @md:min-h-[480px] @md:flex-1 @md:shrink @md:flex-row">
        <aside aria-label="Command reference" className="hidden w-48 shrink-0 overflow-auto border-r border-slate-800 py-2 @lg:block">
          <Reference onInsert={insert} />
        </aside>
        <div className="flex min-w-0 flex-col @md:min-h-0 @md:flex-1">
          <SplitPane
            initial={0.48}
            min={300}
            left={(
              <div className="flex h-[26rem] min-h-0 flex-col overflow-hidden @md:h-full">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1 text-xs">
                  <span className="font-bold text-slate-100">{fileName}</span>
                  <span className="text-slate-400">DuckyScript</span>
                </div>
                <DuckyEditor
                  value={script}
                  lines={script.split('\n')}
                  diagnostics={parsed.diagnostics}
                  activeLine={sim.event?.line}
                  cursorLine={cursorLine}
                  onChange={setScript}
                  onCursor={setCursorLine}
                  textareaRef={textareaRef}
                />
                <section aria-label="Problems" className="flex h-32 shrink-0 flex-col border-t border-slate-700">
                  <h3 className="flex shrink-0 items-center gap-2 bg-slate-900 px-3 py-1 text-xs font-bold uppercase tracking-widest text-slate-200">
                    Problems
                    <span className="flex items-center gap-1 text-rose-300"><XCircle className="h-3.5 w-3.5" aria-hidden="true" />{errors}</span>
                    <span className="flex items-center gap-1 text-amber-300"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{warnings}</span>
                  </h3>
                  <div className="min-h-0 flex-1 overflow-auto">
                    <DataTable
                      dense
                      rows={parsed.diagnostics}
                      rowKey={(d, i) => `${d.line}-${i}`}
                      onRowClick={(d) => goToLine(d.line)}
                      empty={<span className="text-xs text-slate-300">No problems found.</span>}
                      columns={[
                        { key: 'severity', label: 'Type', width: 64, render: (d) => <span className={d.severity === 'error' ? 'text-rose-300' : 'text-amber-300'}>{d.severity}</span> },
                        { key: 'line', label: 'Line', width: 44, align: 'right' },
                        { key: 'message', label: 'Message', render: (d) => <span className="text-slate-100">{d.message}</span> },
                      ]}
                    />
                  </div>
                </section>
              </div>
            )}
            right={(
              <div className="flex min-h-0 flex-col overflow-hidden border-slate-800 @md:h-full @md:border-l">
                <div role="tablist" aria-label="Output" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900">
                  {TABS.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={tab === id}
                      onClick={() => setTab(id)}
                      className={`border-b-2 px-2.5 py-1.5 text-xs font-bold ${tab === id ? 'border-pink-400 bg-slate-950 text-pink-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
                    >
                      {label}
                      {exported[id]?.skipped.length > 0 && (
                        <span title={`${plural(exported[id].skipped.length, 'line')} skipped`} className="ml-1 rounded bg-rose-500/20 px-1 text-rose-300">!{exported[id].skipped.length}</span>
                      )}
                    </button>
                  ))}
                </div>

                {tab === 'sim' ? (
                  <DuckySimulator
                    timeline={timeline}
                    state={sim}
                    time={time}
                    speed={speed}
                    onSpeed={setSpeed}
                    onSeek={seek}
                    onStep={stepOnce}
                    onReset={() => seek(0)}
                    emptyAction={<ToolbarButton icon={BookOpen} label="Load an example" onClick={() => setExamplesOpen(true)} />}
                  />
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-800 px-2 py-1.5">
                      <ToolbarButton icon={Download} label={`Download .${FILES[tab]}${skippedText ? ` - ${skippedText}` : ''}`} onClick={download} />
                      <ToolbarButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy'} onClick={copy} />
                      <span className="ml-auto">
                        {tab === 'flipper'
                          ? <Chip>script as written</Chip>
                          : <Chip accent={out.skipped.length ? 'rose' : 'emerald'}>{out.translated} of {out.total} commands translated</Chip>}
                      </span>
                    </div>

                    {tab === 'flipper' && (
                      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5 text-xs">
                        <label className="flex items-center gap-1.5 text-slate-300">
                          {FLIPPER_DIR}/
                          <input value={fileName} onChange={(e) => setFileName(e.target.value)} aria-label="File name on the Flipper" aria-invalid={!flipperFileName(fileName)} className="w-44 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100" />
                        </label>
                        <ToolbarButton icon={Bot} label="Send to Flipper" onClick={upload} disabled={!flipperReady || uploading || !flipperFileName(fileName)} />
                        <span className={flipperReady ? 'text-emerald-300' : 'text-slate-300'}>
                          {!flipperFileName(fileName) ? 'Use letters, numbers, spaces, . - _ in the name.'
                            : flipperReady ? 'Flipper connected. You are asked before anything is written.'
                              : 'No Flipper connected. Connect one in Flipper Zero Suite, then come back.'}
                        </span>
                      </div>
                    )}

                    {out.skipped.length > 0 && (
                      <ul aria-label="Skipped lines" className="max-h-24 shrink-0 overflow-auto border-b border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
                        {out.skipped.map((s) => <li key={s.line}>Line {s.line}: {s.reason}</li>)}
                      </ul>
                    )}

                    <div className="min-h-[14rem] flex-1 overflow-auto bg-slate-950 py-2">
                      <pre className="m-0 w-max min-w-full font-mono text-xs leading-5">
                        {out.code.split('\n').map((line, i) => (
                          <div key={i} className="flex h-5">
                            <span aria-hidden="true" className="w-10 shrink-0 select-none pr-3 text-right text-slate-400">{i + 1}</span>
                            <span className={`whitespace-pre pr-3 ${/^\s*(\/\/|#(?!include)|REM\b)/.test(line) ? 'text-slate-400' : 'text-slate-100'}`}>{line}</span>
                          </div>
                        ))}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}
          />
        </div>
      </div>

      <details className="shrink-0 rounded-lg border border-slate-800 bg-cyber-card @lg:hidden">
        <summary className="cursor-pointer px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-slate-200">Command reference</summary>
        <div className="max-h-52 overflow-auto pb-2"><Reference onInsert={insert} /></div>
      </details>
    </ProductShell>
  );
}
