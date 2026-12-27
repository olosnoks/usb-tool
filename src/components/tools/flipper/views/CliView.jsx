// Serial CLI console.
import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Save, Send } from 'lucide-react';
import { ToolbarButton } from '../../../common/product';

const QUICK = ['device_info', 'power info', 'storage info /ext', 'vibro 1', 'vibro 0', 'led r 255', 'led off', 'uptime', 'date'];
const TONE = { error: 'text-rose-300', success: 'text-emerald-300', warning: 'text-amber-300', tx: 'font-bold text-orange-300', rx: 'text-slate-100' };

export default function CliView({ logs, onSend, onClear, onSave, reason }) {
  const [input, setInput] = useState('');
  const box = useRef(null);
  const off = Boolean(reason);

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [logs]);

  const submit = (e) => {
    e.preventDefault();
    if (off || !input.trim()) return;
    onSend(input.trim());
    setInput('');
  };

  return (
    <div className="flex min-h-[22rem] min-w-0 flex-1 flex-col rounded-lg border border-slate-800 bg-slate-950">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 px-2 py-1.5">
        {QUICK.map((cmd) => (
          <button key={cmd} type="button" disabled={off} title={reason || `Run "${cmd}"`} onClick={() => onSend(cmd)} className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-100 hover:border-orange-400 disabled:cursor-not-allowed disabled:opacity-50">
            {cmd}
          </button>
        ))}
        <span className="ml-auto flex gap-1.5">
          <ToolbarButton icon={Save} label="Save log" onClick={onSave} disabled={!logs.length} />
          <ToolbarButton icon={Eraser} label="Clear" onClick={onClear} disabled={!onClear || !logs.length} />
        </span>
      </div>
      <div ref={box} role="log" aria-label="Console output" className="min-h-0 flex-1 select-text overflow-auto px-3 py-2 text-xs leading-5">
        {logs.length === 0 && <p className="text-slate-400">No output yet. Type a command below, or "help" for the list your firmware has.</p>}
        {logs.map((log, i) => (
          <div key={i} className="flex gap-2">
            <span className="select-none tabular-nums text-slate-400">{log.timestamp}</span>
            <span className={`min-w-0 whitespace-pre-wrap break-all ${TONE[log.type] || 'text-slate-300'}`}>{log.msg}</span>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-slate-800 px-2 py-2">
        <span aria-hidden="true" className="font-bold text-orange-300">&gt;:</span>
        <input
          aria-label="CLI command"
          value={input}
          disabled={off}
          onChange={(e) => setInput(e.target.value)}
          placeholder={reason || 'help'}
          className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:border-orange-400 focus:outline-none disabled:cursor-not-allowed"
        />
        <button type="submit" disabled={off || !input.trim()} title={reason} className="inline-flex items-center gap-1.5 rounded-md bg-orange-400 px-3 py-1.5 text-xs font-bold uppercase text-slate-950 hover:bg-orange-300 disabled:cursor-not-allowed disabled:opacity-40">
          <Send className="h-3.5 w-3.5" /> Send
        </button>
      </form>
    </div>
  );
}
