import React, { useEffect, useRef, useState } from 'react';
import { Eraser, SquareTerminal } from 'lucide-react';

/**
 * REPL console. `disabledReason` turns the prompt off; `running` means lines go
 * to the running script's input().
 */
export default function ConsolePane({ text, disabledReason, running, onSend, onInterrupt, onSoftReset, onClear }) {
  const [line, setLine] = useState('');
  const history = useRef([]);
  const pos = useRef(0);
  const out = useRef(null);

  useEffect(() => { if (out.current) out.current.scrollTop = out.current.scrollHeight; }, [text]);

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (line.trim() && history.current.at(-1) !== line) history.current.push(line);
      pos.current = history.current.length;
      onSend(line);
      setLine('');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      pos.current = Math.max(0, Math.min(history.current.length, pos.current + (e.key === 'ArrowUp' ? -1 : 1)));
      setLine(history.current[pos.current] || '');
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && e.target.selectionStart === e.target.selectionEnd) {
      e.preventDefault();
      onInterrupt();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'd' && !running) {
      e.preventDefault();
      onSoftReset();
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-slate-950">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-900 px-2.5 py-1">
        <SquareTerminal className="h-3.5 w-3.5 text-pink-300" />
        <span className="text-xs font-bold uppercase tracking-wider text-slate-100">REPL console</span>
        <span className="min-w-0 flex-1 truncate text-xs text-slate-400">{running ? 'script running: typed lines go to input()' : 'Up/Down history, Ctrl-C interrupt, Ctrl-D soft reset'}</span>
        <button type="button" onClick={onClear} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-slate-50">
          <Eraser className="h-3 w-3" /> Clear
        </button>
      </div>
      <pre ref={out} data-testid="repl-output" className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all px-3 py-2 text-xs leading-5 text-slate-100">
        {text || <span className="text-slate-400">Board output appears here.</span>}
      </pre>
      <div className="flex shrink-0 items-center gap-2 border-t border-slate-800 px-3 py-1.5">
        <span className="font-bold text-pink-300">&gt;&gt;&gt;</span>
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={!!disabledReason}
          aria-label="REPL input"
          spellCheck="false"
          placeholder={disabledReason || 'type Python and press Enter'}
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-50 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );
}
