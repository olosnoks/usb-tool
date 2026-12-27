import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug, Check, Copy, Cpu, Download, FlaskConical, FolderOpen, Radio, Trash2, X,
} from 'lucide-react';
import { useOptionalSerial } from '../../context/SerialContext';
import {
  decodeBacktrace, formatReport, prepareElf, extractLatestPanic, parsePanic, splitPanics, splitCores,
} from '../../utils/espBacktrace.js';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { SAMPLE_CRASH_LOG, SAMPLE_ELF_NAME, sampleElfBytes } from '../../data/samples/esp-backtraceSample.js';
import {
  CauseBanner, CallStack, Registers, StackScan, AddressLookup, Notes,
} from './EspBacktraceViews';

/**
 * ESP32 / ESP8266 crash decoder. Offline: crash text + the firmware .elf -> function
 * names and file:line for the backtrace, registers and stack-dump code candidates.
 * Crash text comes from a paste or from the shared serial port (the last panic block
 * received while the port is connected).
 */

const RX_LIMIT = 200000;
const SAMPLE_REASON = 'Example loaded: exit the example to use the serial port.';
const LINE_STATUS = {
  full: { text: 'file:line available', cls: 'text-emerald-300' },
  partial: { text: 'file:line partly available', cls: 'text-amber-300' },
  'function-only': { text: 'function names only', cls: 'text-amber-300' },
  none: { text: 'no line info (no .debug_line)', cls: 'text-amber-300' },
};

/** The status lamp for the current state. SAMPLE wins over everything. */
export function espLamp({ sample, busy, elfError, result, recognised, hasElf }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (busy) return { state: 'busy', label: 'Reading ELF' };
  if (elfError) return { state: 'error', label: 'Bad ELF' };
  if (!result) return { state: 'idle', label: hasElf ? 'ELF ready' : 'No crash loaded' };
  if (!recognised) return { state: 'error', label: 'Not a crash dump' };
  if (result.notes.some((n) => n.includes('will not match'))) return { state: 'error', label: 'Wrong ELF' };
  return hasElf ? { state: 'ready', label: 'Decoded' } : { state: 'idle', label: 'Addresses only' };
}

function Pill({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-md border px-2 py-0.5 text-xs ${active ? 'border-rose-500/40 bg-rose-500/10 font-bold text-rose-300' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
    >
      {children}
    </button>
  );
}

/** initialSample / initialTab exist for tests. */
export default function EspBacktraceWorkbench({ onLogMessage, initialSample = false, initialTab = 'stack' }) {
  const serial = useOptionalSerial();
  const subscribeRx = serial?.subscribeRx;
  const rxRef = useRef('');
  const fileRef = useRef(null);
  const [rxChars, setRxChars] = useState(0);
  const [serialMsg, setSerialMsg] = useState('');
  const [panicText, setPanicText] = useState('');
  const [userElf, setUserElf] = useState(null); // {prepared, name, size}
  const [elfError, setElfError] = useState('');
  const [elfBusy, setElfBusy] = useState(false);
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [pick, setPick] = useState({ crash: null, core: null });
  const [frameIndex, setFrameIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  // Buffer serial text while mounted (only fills while the shared port is connected).
  useEffect(() => {
    if (!subscribeRx) return undefined;
    const dec = new TextDecoder();
    const unsub = subscribeRx((bytes) => {
      rxRef.current = (rxRef.current + dec.decode(bytes, { stream: true })).slice(-RX_LIMIT);
      setRxChars(rxRef.current.length);
    });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, [subscribeRx]);

  // The example is held apart from the user's own text and ELF, so it can never mix with them.
  const sampleElf = useMemo(() => {
    if (!sample) return null;
    const bytes = sampleElfBytes();
    return { prepared: prepareElf(bytes), name: SAMPLE_ELF_NAME, size: bytes.length };
  }, [sample]);
  const elf = sample ? sampleElf : userElf;
  const prepared = elf?.prepared || null;
  const text = sample ? SAMPLE_CRASH_LOG : panicText;

  const resetView = () => { setPick({ crash: null, core: null }); setFrameIndex(0); };

  const blocks = useMemo(() => splitPanics(text), [text]);
  const crashNames = useMemo(() => blocks.map((b) => parsePanic(b).cause?.name || 'register dump'), [blocks]);
  const crashIndex = Math.min(pick.crash ?? blocks.length - 1, blocks.length - 1);
  const block = blocks.length > 1 ? blocks[crashIndex] : text;
  const cores = useMemo(() => splitCores(block), [block]);
  const bannerCore = useMemo(() => parsePanic(block).core, [block]);
  const wanted = pick.core ?? bannerCore;
  const core = cores.find((c) => c.core === wanted) || cores[0];

  const result = useMemo(() => {
    if (!core.text.trim()) return null;
    const r = decodeBacktrace(core.text, prepared);
    return core.core === null ? r : { ...r, core: core.core };
  }, [core.text, core.core, prepared]);
  const reportText = useMemo(() => (result ? formatReport(result) : ''), [result]);
  const recognised = !!result && (result.kind !== 'unknown' || result.arch !== 'unknown' || result.frames.length > 0);

  const loadElf = async (file) => {
    if (!file) return;
    setElfBusy(true);
    setElfError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const p = prepareElf(bytes);
      setUserElf({ prepared: p, name: file.name, size: file.size });
      setSample(false);
      resetView();
      onLogMessage?.(`ESP backtrace: loaded ${file.name} (${p.summary.functionCount} functions, line info: ${p.lineInfo})`, 'info');
    } catch (err) {
      setElfError(`${file.name}: ${err.message}`);
    } finally {
      setElfBusy(false);
    }
  };

  const useLatestFromSerial = () => {
    const found = extractLatestPanic(rxRef.current);
    if (!found.found) {
      setSerialMsg(rxRef.current.length
        ? 'No panic block in the serial text buffered so far.'
        : 'Nothing buffered yet. Connect the serial port in the taskbar; text is captured while it is open.');
      return;
    }
    setPanicText(found.text);
    resetView();
    setSerialMsg('Loaded the most recent panic block from the serial buffer.');
    onLogMessage?.('ESP backtrace: loaded latest panic block from serial', 'info');
  };

  const clearBuffer = () => {
    rxRef.current = '';
    setRxChars(0);
    setSerialMsg('Serial buffer cleared.');
  };

  const toggleSample = () => { setSample((v) => !v); resetView(); setSerialMsg(''); setElfError(''); };

  const copy = () => {
    if (!navigator.clipboard) { setSerialMsg('The clipboard is not available here: use Save report.'); return; }
    navigator.clipboard.writeText(reportText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }, () => setSerialMsg('Copy was blocked by the browser: use Save report.'));
  };

  const save = () => {
    const url = URL.createObjectURL(new Blob([reportText], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = sample ? 'esp-crash-example.txt' : 'esp-crash-report.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const chooseElf = () => fileRef.current?.click();
  const actions = recognised
    ? <ToolbarButton variant="primary" icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy report'} onClick={copy} />
    : prepared
      ? <ToolbarButton variant="primary" icon={Radio} label="Use latest from serial" onClick={useLatestFromSerial} />
      : <ToolbarButton variant="primary" icon={FolderOpen} label="Choose .elf file" onClick={chooseElf} />;

  const toolbar = (
    <div role="toolbar" className="flex min-w-0 flex-wrap items-center gap-1.5">
      {(recognised || !prepared) && (
        <ToolbarButton icon={Radio} label="Use latest from serial" onClick={useLatestFromSerial} disabled={sample} title={sample ? SAMPLE_REASON : 'Load the last crash received on the serial port'} />
      )}
      <ToolbarButton icon={X} label="Clear buffer" onClick={clearBuffer} disabled={sample} title={sample ? SAMPLE_REASON : 'Forget the buffered serial text'} />
      <ToolbarSeparator />
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit example' : 'Load example'} onClick={toggleSample} active={sample} />
      <ToolbarSeparator />
      <ToolbarButton icon={Download} label="Save report" onClick={save} disabled={!recognised} />
      <ToolbarButton icon={Trash2} label="Clear text" onClick={() => { setPanicText(''); setSerialMsg(''); resetView(); }} disabled={sample || !panicText} />
    </div>
  );

  const lineStatus = prepared ? LINE_STATUS[prepared.lineInfo] : null;

  const elfSlot = (
    <section
      aria-label="ELF slot"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); loadElf(e.dataTransfer.files?.[0]); }}
      className={`shrink-0 rounded-lg border px-3 py-2 ${elf ? 'border-slate-700 bg-slate-950' : 'border-dashed border-slate-700 bg-slate-950/50'}`}
    >
      <div className="flex items-center gap-2">
        <Cpu className={`h-5 w-5 shrink-0 ${elf ? 'text-rose-300' : 'text-slate-400'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-300">Firmware ELF</div>
          <div className="break-all text-xs font-bold text-slate-100">{elfBusy ? 'Reading...' : elf ? elf.name : 'No ELF loaded'}</div>
        </div>
        <ToolbarButton icon={FolderOpen} label={elf ? 'Replace' : 'Open'} onClick={chooseElf} disabled={elfBusy} title="Open a firmware .elf" />
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".elf,.axf,application/octet-stream"
        aria-label="Firmware ELF file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => { loadElf(e.target.files?.[0]); e.target.value = ''; }}
      />
      {elf ? (
        <p className="mt-1 text-xs text-slate-300">
          {prepared.summary.arch} · {prepared.summary.functionCount} functions · {(elf.size / 1024).toFixed(elf.size < 10240 ? 1 : 0)} KiB · <span className={lineStatus.cls}>{lineStatus.text}</span>
        </p>
      ) : (
        <p className="mt-1 text-xs text-slate-300">Drop the .elf of the build that crashed here. Without it you only get raw addresses.</p>
      )}
      {prepared?.lineNote && <p className="mt-1 text-xs text-amber-300">{prepared.lineNote}</p>}
      {elfError && !sample && <p role="alert" className="mt-1 break-all text-xs text-rose-300">{elfError}</p>}
    </section>
  );

  const textPane = (
    <section className="flex min-h-[14rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-1.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Crash text</h3>
        <span className="text-xs text-slate-400">{sample ? 'example, read only' : `${rxChars.toLocaleString('en-US')} chars buffered`}</span>
      </header>
      <textarea
        aria-label="Crash text"
        value={text}
        readOnly={sample}
        onChange={(e) => { setPanicText(e.target.value); resetView(); }}
        spellCheck={false}
        wrap="off"
        placeholder={'Paste crash text here.\n\nGuru Meditation, Backtrace,\nException (n), abort(), assert,\nor a whole serial log.'}
        className="min-h-0 w-full flex-1 resize-none bg-transparent px-3 py-2 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-400 focus:outline-none"
      />
      <p role="status" className="shrink-0 border-t border-slate-800 px-3 py-1.5 text-xs text-slate-300">
        {serialMsg || (serial?.isConnected
          ? 'Serial port connected: "Use latest from serial" loads the last crash received.'
          : 'Connect the serial port in the taskbar to capture crashes live.')}
      </p>
    </section>
  );

  const tabs = result && [
    ['stack', 'Call stack', result.frames.length],
    ['registers', 'Registers', result.registers.length],
    ['scan', 'Stack scan', result.candidates.length],
    ['lookup', 'Lookup'],
    ['notes', 'Notes', result.notes.length],
  ];

  const decoded = !result ? (
    <EmptyState
      icon={Bug}
      title="No crash to decode"
      body="Paste crash text on the left, or capture it from the serial port, then open the matching .elf to turn addresses into function names and file:line."
      action={<ToolbarButton icon={FlaskConical} label="Load example crash" onClick={toggleSample} />}
    />
  ) : !recognised ? (
    <EmptyState
      icon={Bug}
      title="Not a crash dump"
      body={<p role="status">No ESP panic markers were recognised in this text. Expected a Guru Meditation Error, Backtrace:, abort() was called, a Fatal exception / Exception (n) block, or a register dump.</p>}
    />
  ) : (
    <>
      {(blocks.length > 1 || cores.length > 1) && (
        <div data-testid="esp-threads" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
          {blocks.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-300">Crashes in log</span>
              {crashNames.map((name, i) => (
                <Pill key={blocks[i] + i} active={i === crashIndex} onClick={() => { setPick({ crash: i, core: null }); setFrameIndex(0); }}>
                  #{i + 1} {name}
                </Pill>
              ))}
            </div>
          )}
          {cores.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-300">Core</span>
              {cores.map((c) => (
                <Pill key={c.core} active={c.core === core.core} onClick={() => { setPick({ crash: crashIndex, core: c.core }); setFrameIndex(0); }}>
                  Core {c.core}
                </Pill>
              ))}
            </div>
          )}
        </div>
      )}
      <CauseBanner result={result} />
      <section className="flex min-h-[18rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-cyber-card">
        <div role="tablist" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900/70">
          {tabs.map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-current text-rose-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
            >
              {label}{count !== undefined && <span className={id === 'notes' && count ? 'ml-1 text-amber-300' : 'ml-1 text-slate-400'}>{count}</span>}
            </button>
          ))}
        </div>
        {tab === 'stack' && <CallStack frames={result.frames} hasElf={!!prepared} selected={frameIndex} onSelect={setFrameIndex} corrupted={result.backtraceCorrupted} />}
        {tab === 'registers' && <Registers registers={result.registers} hasElf={!!prepared} />}
        {tab === 'scan' && <StackScan candidates={result.candidates} hasElf={!!prepared} />}
        {tab === 'lookup' && <AddressLookup key={sample ? 'sample' : 'user'} prepared={prepared} />}
        {tab === 'notes' && <Notes notes={result.notes} />}
      </section>
    </>
  );

  return (
    <ProductShell
      title="ESP Backtrace Decoder"
      subtitle="ESP32 and ESP8266 crash dumps to function names and file:line"
      icon={Bug}
      accent="rose"
      surface="scanline"
      brand="TRACE-DEC"
      status={espLamp({ sample, busy: elfBusy, elfError, result, recognised, hasElf: !!prepared })}
      actions={actions}
      toolbar={toolbar}
      footer={<><span>Runs offline: crash text and ELF never leave this browser.</span><span>Use the .elf from the same build that crashed.</span></>}
    >
      {sample && <DemoBanner className="shrink-0">Made-up example firmware and crash log. Nothing here came from a real device.</DemoBanner>}
      <SplitPane
        initial={0.36}
        min={260}
        left={<>{elfSlot}{textPane}</>}
        right={decoded}
      />
    </ProductShell>
  );
}
