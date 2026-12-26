import React, { useState, useRef, useEffect } from 'react';
import { isClearShortcut } from '../utils/consoleShortcuts';
import { useConsolePause, useOptionalSerial } from '../context/SerialContext';
import {
  computeDeltas, assembleLines, buildMatcher, textMatches, splitByMatches,
  matchHighlightRule, createDiskLogger, sendPaced, hexDumpRows, entryBytes, CTRL_KEYS
} from '../utils/consoleTools';
import { loadMacros, saveMacros, exportMacros, importMacros, expandEscapes, normalizeMacro } from '../utils/consoleMacros';
import {
  Trash2, Download, Search, ArrowDown, Pause, Play, Clock, CornerDownLeft,
  ChevronDown, ChevronUp, Save, Disc, StopCircle, FileSpreadsheet, Upload, X, Wrench
} from 'lucide-react';
import { LogBody } from './terminal/LogViews';
import { BTN, BTN_ON, BTN_OFF, FIELD, LABEL, SEGMENT, segment } from './terminal/styles';

export default function StreamConsole({
  entries = [],
  onClear,
  onSend,
  isConnected,
  boardId,            // enables disk logging (bytes come from subscribeRx for this board)
  subscribeRx: subscribeRxProp,
  onSendRaw,          // (Uint8Array) => Promise, enables Ctrl keys and send-file
  onSys,              // (text) => void, optional system-log hook
  initialViewMode = 'stream',
  lineEnding: lineEndingProp,      // optional: owned by a settings strip outside
  onLineEndingChange,
  disabledReason = '',             // why sending and capture are off (sample data)
  emptyState = null,               // shown while the log is empty
}) {
  const serialCtx = useOptionalSerial();
  const subscribeRx = subscribeRxProp || serialCtx?.subscribeRx;
  const [inputText, setInputText] = useState('');
  const [localEnding, setLocalEnding] = useState('\r\n');
  const lineEnding = lineEndingProp ?? localEnding;
  const setLineEnding = onLineEndingChange || setLocalEnding;
  const canSend = isConnected && !disabledReason;
  const [autoScroll, setAutoScroll] = useState(true);
  // Pause freezes the view on a snapshot of the log (new data keeps being
  // logged and streamed to disk); the flag is shared via SerialContext.
  const [isPaused, setIsPaused] = useConsolePause();
  const frozenRef = useRef(null);
  if (isPaused && !frozenRef.current) frozenRef.current = entries;
  if (!isPaused) frozenRef.current = null;
  const shownEntries = isPaused ? frozenRef.current : entries;
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [regexMode, setRegexMode] = useState(false);
  const [filterToMatches, setFilterToMatches] = useState(true);
  const [matchIdx, setMatchIdx] = useState(0);
  const [echoTx, setEchoTx] = useState(true);       // show sent data in the view
  const [rxEnding, setRxEnding] = useState('auto'); // line view: auto | lf | cr | crlf
  const [showTools, setShowTools] = useState(false);
  const [macros, setMacros] = useState(() => loadMacros());
  const [macroDraft, setMacroDraft] = useState({ name: '', text: '' });
  const [highlightRules, setHighlightRules] = useState(() => {
    try { return JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem('skons.console.highlights')) || '[]'); } catch (e) { return []; }
  });
  const [ruleDraft, setRuleDraft] = useState('');
  const [toolMsg, setToolMsg] = useState('');
  const [fileDelay, setFileDelay] = useState(10);
  const [fileUnit, setFileUnit] = useState('char');
  const [fileProgress, setFileProgress] = useState(null); // { sent, total } | null
  const fileAbortRef = useRef(null);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // View Mode: 'stream' (one row per chunk) | 'lines' (assembled lines) | 'delta' (Wireshark-style timing)
  const [viewMode, setViewMode] = useState(initialViewMode);
  const [directionFilter, setDirectionFilter] = useState('all'); // 'all', 'rx', 'tx'

  // Direct File System Access API disk streaming
  const [isDiskStreaming, setIsDiskStreaming] = useState(false);
  const [diskFileName, setDiskFileName] = useState('');
  const [diskMode, setDiskMode] = useState('raw'); // raw | text | hex
  const diskLoggerRef = useRef(null);
  const diskUnsubRef = useRef(null);

  const consoleContainerRef = useRef(null);

  // Auto-scroll effect
  useEffect(() => {
    // Scroll the log only: scrollIntoView would also move the surrounding window.
    const el = consoleContainerRef.current;
    if (autoScroll && !isPaused && el) el.scrollTop = el.scrollHeight;
  }, [entries, autoScroll, isPaused, viewMode]);

  // Direct-to-Disk logger: driven by the raw RX byte stream (subscribeRx), not by
  // the batched `entries` list, so every byte is written once, in order, even
  // when 200 chunks arrive in one render tick.
  const stopDiskLogging = async () => {
    if (diskUnsubRef.current) { diskUnsubRef.current(); diskUnsubRef.current = null; }
    const logger = diskLoggerRef.current;
    diskLoggerRef.current = null;
    setIsDiskStreaming(false);
    setDiskFileName('');
    if (logger) {
      await logger.close();
      if (logger.error) setToolMsg(`Disk log error: ${logger.error.message}`);
    }
  };

  const handleStartDiskStream = async () => {
    if (!window.showSaveFilePicker) {
      setToolMsg('File System Access API is not supported in this browser. Use Chrome, Edge, or Opera.');
      return;
    }
    if (!subscribeRx || !boardId) {
      setToolMsg('Disk logging is not available for this console.');
      return;
    }

    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: `serial-log-${new Date().toISOString().slice(0, 10)}.${diskMode === 'raw' ? 'bin' : 'log'}`,
        types: [{
          description: 'Serial Log Files',
          accept: { 'text/plain': ['.log', '.txt', '.bin'] }
        }]
      });

      const writable = await handle.createWritable();
      const logger = createDiskLogger(writable, { mode: diskMode });
      diskLoggerRef.current = logger;
      diskUnsubRef.current = subscribeRx((bytes, id) => {
        if (id === boardId) logger.write(bytes);
      });
      setDiskFileName(handle.name);
      setIsDiskStreaming(true);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('File stream open error:', err);
        setToolMsg(`Could not open log file: ${err.message}`);
      }
    }
  };

  const handleStopDiskStream = () => { stopDiskLogging(); };

  // Close the file when the port disconnects or the console unmounts.
  useEffect(() => {
    if (!isConnected && diskLoggerRef.current) stopDiskLogging();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected]);
  useEffect(() => () => {
    if (diskUnsubRef.current) diskUnsubRef.current();
    if (diskLoggerRef.current) diskLoggerRef.current.close();
  }, []);

  const handleScroll = () => {
    if (!consoleContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = consoleContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 40;
    if (!isAtBottom && autoScroll) setAutoScroll(false);
    else if (isAtBottom && !autoScroll) setAutoScroll(true);
  };

  const handleTransmit = (e) => {
    e?.preventDefault();
    if (!canSend) return;
    if (!inputText && lineEnding !== '\r\n' && lineEnding !== '\n') return;
    onSend(inputText, lineEnding);
    if (inputText.trim()) {
      setHistory(prev => [inputText, ...prev.slice(0, 49)]);
    }
    setHistoryIndex(-1);
    setInputText('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length > 0 && historyIndex < history.length - 1) {
        const nextIdx = historyIndex + 1;
        setHistoryIndex(nextIdx);
        setInputText(history[nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex > 0) {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setInputText(history[nextIdx]);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInputText('');
      }
    }
  };

  const handleExportLog = () => {
    const stamp = (t) => (showTimestamps ? `[${t}] ` : '');
    const mark = (type) => (type === 'rx' ? '<- ' : type === 'tx' ? '-> ' : '[SYS] ');
    const rawLines = viewMode === 'hex'
      ? hexDumpRows(baseRows).map((r) => `${stamp(r.timestamp)}${mark(r.type)}${r.offset.toString(16).padStart(8, '0')}  ${r.hex.padEnd(47)}  |${r.ascii}|`).join('\n')
      : baseRows.map((e) => `${stamp(e.timestamp)}${mark(e.type)}${e.text}`).join('\n');

    const blob = new Blob([rawLines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skons-serial-log-${new Date().toISOString().replace(/[:.]/g, '-')}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Rows for the active view. Deltas are real arrival differences (rawTime is
  // taken at ingest); unknown values show as a dash, never as invented numbers.
  const baseRows = viewMode === 'lines' ? assembleLines(shownEntries, rxEnding) : shownEntries;
  const entriesWithDeltas = computeDeltas(baseRows);
  const { re: searchRe, error: searchError } = buildMatcher(searchQuery, { regex: regexMode });

  const visibleRows = entriesWithDeltas.filter(e => {
    if (!echoTx && e.type === 'tx') return false;
    if (directionFilter === 'rx') return e.type === 'rx';
    if (directionFilter === 'tx') return e.type === 'tx';
    return true;
  });
  const matchingIds = searchRe ? visibleRows.filter(e => textMatches(searchRe, e.text)).map(e => e.id) : [];
  const filteredEntries = searchRe && filterToMatches
    ? visibleRows.filter(e => matchingIds.includes(e.id))
    : visibleRows;
  const currentMatchId = matchingIds.length ? matchingIds[((matchIdx % matchingIds.length) + matchingIds.length) % matchingIds.length] : null;

  const gotoMatch = (dir) => {
    if (!matchingIds.length) return;
    const next = (matchIdx + dir + matchingIds.length) % matchingIds.length;
    setMatchIdx(next);
    setAutoScroll(false);
    const el = consoleContainerRef.current?.querySelector(`[data-row="${matchingIds[next]}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
  };

  const handleExportCsvTimeline = () => {
    const csvHeader = 'Timestamp,Delta_ms,Direction,Length,ASCII,Hex\n';
    const csvRows = filteredEntries.map(e => {
      const hex = entryBytes(e)
        .map(b => b.toString(16).padStart(2, '0').toUpperCase())
        .join(' ');
      return `"${e.timestamp}","${e.deltaMs == null ? '' : '+' + e.deltaMs + 'ms'}","${e.type.toUpperCase()}","${entryBytes(e).length}","${e.text.replace(/"/g, '""')}","${hex}"`;
    }).join('\n');

    const blob = new Blob([csvHeader + csvRows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skons-serial-delta-timeline-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalMatchesCount = searchRe ? matchingIds.length : 0;

  const renderHighlight = (text) => {
    if (!searchRe || !text) return text;
    const parts = splitByMatches(text, searchRe);
    if (parts.length <= 1 && !parts[0].match) return text;
    return parts.map((part, i) => part.match ? (
      <mark key={i} className="bg-amber-400 text-slate-950 font-bold px-0.5 rounded shadow-amber-glow">
        {part.text}
      </mark>
    ) : part.text);
  };

  // --- tools: macros, highlight rules, Ctrl keys, send-file -----------------
  const persistMacros = (next) => { setMacros(next); saveMacros(next); };
  const runMacro = (m) => {
    if (!canSend || !onSend) return;
    onSend(m.ending === 'hex' ? m.text : expandEscapes(m.text), m.ending);
  };
  const addMacro = () => {
    const m = normalizeMacro({ name: macroDraft.name, text: macroDraft.text, ending: lineEnding });
    if (!m) { setToolMsg('A macro needs a name and text.'); return; }
    persistMacros([...macros, m]);
    setMacroDraft({ name: '', text: '' });
    setToolMsg('');
  };
  const handleExportMacros = () => {
    const blob = new Blob([exportMacros(macros)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'skons-console-macros.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  const handleImportMacros = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = importMacros(await file.text());
      persistMacros([...macros, ...imported]);
      setToolMsg(`Imported ${imported.length} macro(s).`);
    } catch (err) {
      setToolMsg(`Import failed: ${err.message}`);
    }
  };
  const saveRules = (next) => {
    setHighlightRules(next);
    try { localStorage.setItem('skons.console.highlights', JSON.stringify(next)); } catch (err) {}
  };
  const addRule = () => {
    const { re, error } = buildMatcher(ruleDraft, { regex: true });
    if (!re) { setToolMsg(error ? `Invalid regex: ${error}` : 'Enter a pattern.'); return; }
    const colors = ['bg-rose-500/20 text-rose-300', 'bg-amber-500/20 text-amber-300', 'bg-emerald-500/20 text-emerald-300', 'bg-cyan-500/20 text-cyan-300'];
    saveRules([...highlightRules, { id: `r-${Date.now()}`, pattern: ruleDraft, color: colors[highlightRules.length % colors.length] }]);
    setRuleDraft('');
    setToolMsg('');
  };
  const sendCtrl = (k) => { if (canSend && onSendRaw) onSendRaw(Uint8Array.from(k.bytes)); };
  const handleSendFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSendRaw || !canSend) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ctl = { aborted: false };
    fileAbortRef.current = ctl;
    setFileProgress({ sent: 0, total: bytes.length });
    if (onSys) onSys(`[SEND FILE] ${file.name}: ${bytes.length} bytes, ${fileUnit === 'line' ? 'per-line' : 'per-char'} delay ${fileDelay} ms`);
    try {
      const res = await sendPaced(bytes, {
        unit: fileUnit, delayMs: Number(fileDelay) || 0, sendRaw: onSendRaw, signal: ctl,
        onProgress: (sent, total) => setFileProgress({ sent, total })
      });
      if (onSys) onSys(res.cancelled ? `[SEND FILE] cancelled after ${res.sent}/${res.total} bytes` : `[SEND FILE] done, ${res.sent} bytes sent`);
    } catch (err) {
      setToolMsg(`Send file failed: ${err.message}`);
    } finally {
      fileAbortRef.current = null;
      setFileProgress(null);
    }
  };
  const cancelSendFile = () => { if (fileAbortRef.current) fileAbortRef.current.aborted = true; };

  const shownCount = filteredEntries.length;
  const captureReason = disabledReason || (!boardId ? 'Disk capture is not available for this console.' : '');

  return (
    <div
      tabIndex={-1}
      onKeyDown={(e) => {
        if (isClearShortcut(e)) {
          e.preventDefault();
          if (onClear) onClear();
        }
      }}
      data-testid="terminal-console"
      className="@container flex min-h-[320px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 outline-none"
    >
      {/* View toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/80 px-2 py-1.5">
        <div role="group" aria-label="Log view" className={SEGMENT}>
          {[['stream', 'STREAM'], ['lines', 'LINES'], ['hex', 'HEX'], ['delta', '\u0394t TIMELINE']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setViewMode(id)} aria-pressed={viewMode === id} className={segment(viewMode === id)}>{label}</button>
          ))}
        </div>
        <div role="group" aria-label="Direction filter" className={SEGMENT}>
          {['all', 'rx', 'tx'].map((dir) => (
            <button key={dir} type="button" onClick={() => setDirectionFilter(dir)} aria-pressed={directionFilter === dir} className={`${segment(directionFilter === dir)} uppercase`}>{dir}</button>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 basis-48 items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              aria-label="Search the log"
              placeholder={regexMode ? 'Regex...' : 'Search stream...'}
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setMatchIdx(0); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); gotoMatch(e.shiftKey ? -1 : 1); } }}
              title={searchError || undefined}
              className={`${FIELD} w-full pl-7 ${searchError ? 'border-rose-500' : ''}`}
            />
          </div>
          <button type="button" onClick={() => setRegexMode(!regexMode)} title="Regular expression search" aria-pressed={regexMode} className={`${BTN} ${regexMode ? BTN_ON : BTN_OFF}`}>.*</button>
          {searchQuery.trim() && (
            <>
              <span data-testid="search-count" className="whitespace-nowrap text-xs font-bold text-amber-300">
                {searchError ? 'ERR' : matchingIds.length ? `${(((matchIdx % matchingIds.length) + matchingIds.length) % matchingIds.length) + 1}/${totalMatchesCount}` : '0'}
              </span>
              <button type="button" onClick={() => gotoMatch(-1)} title="Previous match" aria-label="Previous match" className={`${BTN} ${BTN_OFF}`}><ChevronUp className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => gotoMatch(1)} title="Next match" aria-label="Next match" className={`${BTN} ${BTN_OFF}`}><ChevronDown className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => setFilterToMatches(!filterToMatches)} title="Show only matching rows" aria-pressed={filterToMatches} className={`${BTN} ${filterToMatches ? BTN_ON : BTN_OFF}`}>FILTER</button>
            </>
          )}
        </div>

        <button type="button" onClick={() => setShowTimestamps(!showTimestamps)} title="Toggle Timestamps" aria-label="Toggle Timestamps" aria-pressed={showTimestamps} className={`${BTN} ${showTimestamps ? BTN_ON : BTN_OFF}`}><Clock className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => setAutoScroll(!autoScroll)} title="Auto-scroll to bottom" aria-label="Auto-scroll to bottom" aria-pressed={autoScroll} className={`${BTN} ${autoScroll ? BTN_ON : BTN_OFF}`}><ArrowDown className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => setIsPaused(!isPaused)} title={isPaused ? 'Resume Live Stream' : 'Pause Stream Buffer'} aria-pressed={isPaused} className={`${BTN} ${isPaused ? 'border-amber-500/60 bg-amber-500/20 text-amber-300' : BTN_OFF}`}>
          {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          <span>{isPaused ? 'PAUSED' : 'PAUSE'}</span>
        </button>
        {viewMode === 'delta' ? (
          <button type="button" onClick={handleExportCsvTimeline} title="Export the timeline as CSV" className={`${BTN} ${BTN_OFF}`}><FileSpreadsheet className="h-3.5 w-3.5" /> CSV</button>
        ) : (
          <button type="button" onClick={handleExportLog} title="Export Session Log (.log)" className={`${BTN} ${BTN_OFF}`}><Download className="h-3.5 w-3.5" /> Export</button>
        )}
        <button type="button" onClick={onClear} title="Clear Terminal Buffer" aria-label="Clear Terminal Buffer" className={`${BTN} ${BTN_OFF}`}><Trash2 className="h-3.5 w-3.5" /></button>
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-1.5">
          <select value={diskMode} onChange={(e) => setDiskMode(e.target.value)} disabled={isDiskStreaming || !!captureReason} aria-label="Capture format" title="Disk log format: raw bytes, timestamped text, or timestamped hex" className={FIELD}>
            <option value="raw">RAW</option>
            <option value="text">TEXT+TS</option>
            <option value="hex">HEX+TS</option>
          </select>
          {isDiskStreaming ? (
            <>
              <button type="button" onClick={handleStopDiskStream} title="Stop streaming to disk" className={`${BTN} border-rose-500/50 bg-rose-500/10 text-rose-300`}><StopCircle className="h-3.5 w-3.5" /> Stop capture</button>
              <span className="flex min-w-0 items-center gap-1 font-bold text-emerald-300"><Disc className="h-3.5 w-3.5 shrink-0 animate-spin" /><span className="truncate">LOGGING TO DISK: {diskFileName}</span></span>
            </>
          ) : (
            <button type="button" onClick={handleStartDiskStream} disabled={!!captureReason} title={captureReason || 'Write every received byte to a file as it arrives'} className={`${BTN} ${BTN_OFF}`}><Save className="h-3.5 w-3.5" /> Capture to file</button>
          )}
          <span className="whitespace-nowrap text-xs text-slate-300">{shownCount} of {visibleRows.length} rows</span>
        </div>
      </div>

      <LogBody
        containerRef={consoleContainerRef}
        onScroll={handleScroll}
        viewMode={viewMode}
        entries={filteredEntries}
        showTimestamps={showTimestamps}
        highlightFor={(text) => matchHighlightRule(highlightRules, text)?.color || ''}
        renderHighlight={renderHighlight}
        currentMatchId={currentMatchId}
        empty={entries.length === 0 ? emptyState : null}
      />

      {showTools && (
        <div data-testid="terminal-tools" className="flex max-h-48 min-h-[56px] shrink flex-col gap-1.5 overflow-auto border-t border-slate-700 bg-slate-900/80 px-2 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className={LABEL}>Options</span>
            <label className="flex cursor-pointer items-center gap-1 text-slate-200" title="Show what you send in the console">
              <input type="checkbox" checked={echoTx} onChange={(e) => setEchoTx(e.target.checked)} />
              Local echo (show TX)
            </label>
            <label className="flex items-center gap-1 text-slate-300">
              RX line end
              <select value={rxEnding} onChange={(e) => setRxEnding(e.target.value)} className={FIELD}>
                <option value="auto">Auto (CR/LF/CRLF)</option>
                <option value="lf">LF</option>
                <option value="cr">CR</option>
                <option value="crlf">CRLF</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LABEL}>Send file</span>
            <select value={fileUnit} onChange={(e) => setFileUnit(e.target.value)} aria-label="Pacing unit" className={FIELD}>
              <option value="char">per char</option>
              <option value="line">per line</option>
            </select>
            <input type="number" min="0" value={fileDelay} onChange={(e) => setFileDelay(e.target.value)} aria-label="Delay in milliseconds" className={`${FIELD} w-20`} />
            <span className="text-slate-300">ms</span>
            {fileProgress ? (
              <>
                <span className="text-amber-300">{fileProgress.sent}/{fileProgress.total} B</span>
                <button type="button" onClick={cancelSendFile} className={`${BTN} border-rose-500/50 bg-rose-500/10 text-rose-300`}>Cancel</button>
              </>
            ) : (
              <label title={disabledReason || (!isConnected ? 'Connect a port first' : '')} className={`${BTN} ${BTN_OFF} ${canSend && onSendRaw ? 'cursor-pointer' : 'opacity-40'}`}>
                <Upload className="h-3.5 w-3.5" /> Choose file
                <input type="file" className="hidden" onChange={handleSendFile} disabled={!canSend || !onSendRaw} />
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LABEL}>New macro</span>
            <input value={macroDraft.name} onChange={(e) => setMacroDraft({ ...macroDraft, name: e.target.value })} placeholder="Name" aria-label="Macro name" className={`${FIELD} w-28`} />
            <input value={macroDraft.text} onChange={(e) => setMacroDraft({ ...macroDraft, text: e.target.value })} placeholder="Text (\r \n \xNN escapes ok)" aria-label="Macro text" className={`${FIELD} min-w-[8rem] flex-1`} />
            <button type="button" onClick={addMacro} className={`${BTN} ${BTN_ON}`}>Save macro</button>
            <button type="button" onClick={handleExportMacros} disabled={macros.length === 0} className={`${BTN} ${BTN_OFF}`}>Export</button>
            <label className={`${BTN} ${BTN_OFF} cursor-pointer`}>
              Import
              <input type="file" accept="application/json,.json" className="hidden" onChange={handleImportMacros} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={LABEL}>Highlight</span>
            {highlightRules.map((r) => (
              <span key={r.id} className={`flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 ${r.color}`}>
                {r.pattern}
                <button type="button" onClick={() => saveRules(highlightRules.filter((x) => x.id !== r.id))} title="Remove rule" aria-label={`Remove rule ${r.pattern}`}><X className="h-3 w-3" /></button>
              </span>
            ))}
            <input value={ruleDraft} onChange={(e) => setRuleDraft(e.target.value)} placeholder="regex (e.g. error|panic)" aria-label="Highlight pattern" className={`${FIELD} w-44`} />
            <button type="button" onClick={addRule} className={`${BTN} ${BTN_OFF}`}>Add rule</button>
          </div>
        </div>
      )}

      {toolMsg && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-2 py-1 text-xs text-amber-300">
          <span>{toolMsg}</span>
          <button type="button" onClick={() => setToolMsg('')} aria-label="Dismiss message" className="text-slate-300 hover:text-slate-100"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Macro bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-slate-700 bg-slate-900/80 px-2 py-1 text-xs">
        <span className={LABEL}>Keys</span>
        {CTRL_KEYS.map((k) => (
          <button key={k.label} type="button" onClick={() => sendCtrl(k)} disabled={!canSend || !onSendRaw} title={disabledReason || `Send ${k.label}`} className={`${BTN} ${BTN_OFF}`}>{k.label}</button>
        ))}
        <span className={`${LABEL} ml-2`}>Macros</span>
        {macros.length === 0 && <span className="text-slate-300">none saved</span>}
        {macros.map((m) => (
          <span key={m.id} className="flex items-stretch overflow-hidden rounded border border-emerald-500/40 bg-emerald-500/10">
            <button type="button" onClick={() => runMacro(m)} disabled={!canSend} title={disabledReason || m.text} className="px-2 py-0.5 font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50">{m.name}</button>
            <button type="button" onClick={() => persistMacros(macros.filter((x) => x.id !== m.id))} title="Delete macro" aria-label={`Delete macro ${m.name}`} className="px-1 text-slate-300 hover:text-rose-300"><X className="h-3 w-3" /></button>
          </span>
        ))}
        <button type="button" onClick={() => setShowTools(!showTools)} aria-pressed={showTools} title="Macros, highlight rules, send file, line-end options" className={`${BTN} ${showTools ? BTN_ON : BTN_OFF} ml-auto`}><Wrench className="h-3.5 w-3.5" /> TOOLS</button>
      </div>

      {/* Send bar */}
      <form onSubmit={handleTransmit} className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-slate-800 bg-slate-900/80 px-2 py-2">
        <input
          type="text"
          aria-label="Data to send"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={disabledReason || (isConnected ? 'Type a command, Enter to send...' : 'Connect a port to send data')}
          disabled={!canSend}
          className="min-w-0 flex-1 basis-40 rounded-md border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 outline-none placeholder:text-slate-400 focus:border-emerald-400 disabled:opacity-60"
        />
        <select
          aria-label="Send history"
          value=""
          disabled={history.length === 0}
          onChange={(e) => { if (e.target.value !== '') setInputText(history[Number(e.target.value)]); }}
          className={`${FIELD} w-24`}
        >
          <option value="">History</option>
          {history.map((h, i) => <option key={i} value={i}>{h}</option>)}
        </select>
        {!onLineEndingChange && <LineEndSelect value={lineEnding} onChange={setLineEnding} />}
        <button
          type="submit"
          disabled={!canSend}
          title={disabledReason || (!isConnected ? 'Connect a port first' : 'Send')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-4 py-1.5 text-xs font-bold tracking-wider ${canSend ? 'border-transparent bg-emerald-400 text-slate-950 hover:bg-emerald-300' : 'border-slate-700 text-slate-400'}`}
        >
          SEND <CornerDownLeft className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}

/** The TX line ending chooser; `hex` means "parse the text as hex bytes". */
export function LineEndSelect({ value, onChange }) {
  return (
    <select aria-label="TX line ending" value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
      <option value={'\r\n'}>CRLF (\r\n)</option>
      <option value={'\n'}>LF (\n)</option>
      <option value={'\r'}>CR (\r)</option>
      <option value="">None (Raw)</option>
      <option value="hex">Hex Bytes</option>
    </select>
  );
}
