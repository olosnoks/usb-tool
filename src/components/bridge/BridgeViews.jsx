import React, { useState } from 'react';
import { ArrowRight, Plug, Plus, Send, Trash2 } from 'lucide-react';
import { ToolbarButton } from '../common/product';
import { AB, BA, clockTime, makeRule, parsePayload, toHex, visibleText } from '../../utils/serialBridge';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100 outline-none focus:border-sky-400 disabled:opacity-50';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

/** Direction colours: A to B wears the tool accent, B to A amber. */
export const DIR = {
  [AB]: { label: 'A▶B', text: 'text-sky-300', row: 'bg-sky-500/10 border-l-sky-400', chip: 'border-sky-500/50 text-sky-300' },
  [BA]: { label: 'A◀B', text: 'text-amber-300', row: 'bg-amber-500/10 border-l-amber-400', chip: 'border-amber-500/50 text-amber-300' }
};

const FLAGS = {
  modified: 'border-violet-500/60 text-violet-300',
  dropped: 'border-rose-500/60 text-rose-300',
  failed: 'border-rose-500/60 text-rose-300',
  injected: 'border-emerald-500/60 text-emerald-300'
};

const BAUDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];

export const framing = (b) => {
  const c = b?.serialConfig || {};
  return `${c.dataBits || 8}-${String(c.parity || 'none')[0].toUpperCase()}-${c.stopBits || 1}`;
};

/** One side of the tap: port choice, line settings, link state and counters. */
export function PortPane({ side, board, boards, stats, sample, locked, primaryConnect, onPick, onUpdate, onConnect }) {
  const tone = side === 'A' ? DIR[AB] : DIR[BA];
  const linked = !sample && board?.isConnected;
  const state = sample ? 'sample' : !board ? 'no port' : board.isConnected ? 'connected' : board.isConnecting ? 'connecting' : 'disconnected';
  const lineLocked = sample || !board || board.isConnected || board.isConnecting;
  const setConfig = (patch) => onUpdate(board.id, { serialConfig: { dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', ...board.serialConfig, ...patch } });
  const sel = (label, value, options, onChange) => (
    <select aria-label={`${label} for ${board?.name || `port ${side}`}`} value={value} disabled={lineLocked} onChange={(e) => onChange(e.target.value)} className={FIELD}>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className={`rounded border-2 px-2 font-display text-lg font-bold ${tone.chip}`}>{side}</span>
        {sample ? (
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-100">{board.name}</span>
        ) : (
          <select aria-label={`Port ${side}`} value={board?.id || ''} disabled={locked || !boards.length} onChange={(e) => onPick(e.target.value)} className={`${FIELD} min-w-0 flex-1 text-sm font-bold`}>
            {!board && <option value="">No port</option>}
            {boards.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.baudRate})</option>)}
          </select>
        )}
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${linked ? 'bg-emerald-400' : state === 'connecting' ? 'animate-pulse bg-amber-400' : 'border border-slate-500 bg-slate-800'}`} />
          {state}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {board ? (
          <>
            {sel('Baud rate', board.baudRate, [...new Set([...BAUDS, Number(board.baudRate)])].filter(Boolean).sort((a, b) => a - b).map((r) => [r, r]), (v) => onUpdate(board.id, { baudRate: Number(v) }))}
            {sel('Data bits', board.serialConfig?.dataBits || 8, [[8, '8 bit'], [7, '7 bit']], (v) => setConfig({ dataBits: Number(v) }))}
            {sel('Parity', board.serialConfig?.parity || 'none', [['none', 'No parity'], ['even', 'Even'], ['odd', 'Odd']], (v) => setConfig({ parity: v }))}
            {sel('Stop bits', board.serialConfig?.stopBits || 1, [[1, '1 stop'], [2, '2 stop']], (v) => setConfig({ stopBits: Number(v) }))}
            {!sample && !board.isConnected && (
              <ToolbarButton variant={primaryConnect ? 'primary' : 'ghost'} icon={Plug} label="Connect" onClick={() => onConnect(board.id)} disabled={board.isConnecting} title={`Choose the serial device for port ${side}`} />
            )}
          </>
        ) : <span className="text-xs text-slate-300">Add a second serial port to fill this side.</span>}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-xs text-slate-300">
        <span><span className={`font-mono text-2xl font-bold tabular-nums ${tone.text}`}>{stats.bytes.toLocaleString('en-US')}</span> bytes sent by {side}</span>
        <span className="tabular-nums"><b className="text-slate-100">{stats.frames}</b> frames</span>
        <span className="tabular-nums"><b className="text-slate-100">{stats.rate}</b> B/s</span>
      </div>
    </div>
  );
}

/** The merged timeline: one row per frame, coloured and indented by direction. */
export function Timeline({ frames, view, selectedId, onSelect }) {
  const th = 'sticky top-0 z-10 border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';
  return (
    <table className="w-full table-fixed border-collapse text-xs" aria-label="Traffic timeline">
      <thead>
        <tr>
          <th scope="col" className={`${th} hidden w-28 @sm:table-cell`}>Time</th>
          <th scope="col" className={`${th} hidden w-20 text-right @lg:table-cell`}>Gap ms</th>
          <th scope="col" className={`${th} w-14`}>Dir</th>
          <th scope="col" className={`${th} w-12 text-right`}>Len</th>
          <th scope="col" className={th}>Data</th>
        </tr>
      </thead>
      <tbody>
        {frames.map((f) => {
          const d = DIR[f.dir];
          return (
            <tr
              key={f.id}
              tabIndex={0}
              data-dir={f.dir}
              aria-selected={selectedId === f.id}
              onClick={() => onSelect(f.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(f.id); } }}
              className={`cursor-pointer border-b border-l-4 border-b-slate-800 align-top ${d.row} ${selectedId === f.id ? 'outline outline-2 -outline-offset-2 outline-sky-300' : 'hover:brightness-125'}`}
            >
              <td className="hidden px-2 py-0.5 tabular-nums text-slate-300 @sm:table-cell">{clockTime(f.t)}</td>
              <td className="hidden px-2 py-0.5 text-right tabular-nums text-slate-300 @lg:table-cell">{f.deltaMs === null ? '' : `+${f.deltaMs < 10 ? f.deltaMs.toFixed(1) : Math.round(f.deltaMs)}`}</td>
              <td className={`px-2 py-0.5 font-bold ${d.text}`}>{d.label}</td>
              <td className="px-2 py-0.5 text-right tabular-nums text-slate-300">{f.bytes.length}</td>
              <td className={`break-all py-0.5 pr-2 ${f.dir === BA ? 'pl-6' : 'pl-2'}`}>
                <div className={view === 'both' ? '@lg:grid @lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @lg:gap-x-3' : ''}>
                <div className="min-w-0">
                {f.flag && <span className={`mr-1.5 rounded border px-1 text-[10px] font-bold uppercase ${FLAGS[f.flag]}`}>{f.flag}</span>}
                {view !== 'hex' && <span className={`whitespace-pre-wrap font-bold ${f.flag === 'dropped' ? 'text-slate-400 line-through' : 'text-slate-100'}`}>{visibleText(f.bytes)}</span>}
                </div>
                {view !== 'ascii' && <span className={`block tabular-nums ${view === 'hex' ? 'text-slate-100' : d.text}`}>{toHex(f.bytes)}</span>}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function HexDump({ bytes }) {
  const rows = [];
  for (let i = 0; i < bytes.length; i += 8) rows.push(bytes.slice(i, i + 8));
  return (
    <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs leading-5">
      {rows.map((row, i) => (
        <div key={i}>
          <span className="text-slate-400">{(i * 8).toString(16).padStart(4, '0')}  </span>
          <span className="text-slate-100">{toHex(row).padEnd(23)}  </span>
          <span className="text-sky-300">{Array.from(row, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}</span>
        </div>
      ))}
    </pre>
  );
}

export function FrameInspector({ frame, onUse }) {
  if (!frame) return <p className="text-xs leading-relaxed text-slate-300">Select a row in the timeline to see its bytes, offsets and timing here.</p>;
  const d = DIR[frame.dir];
  const rows = [
    ['Frame', `#${frame.n}`],
    ['Direction', frame.dir === AB ? 'A to B' : 'B to A'],
    ['First byte at', clockTime(frame.t)],
    ['Length', `${frame.bytes.length} bytes in ${frame.chunks} chunk${frame.chunks === 1 ? '' : 's'}`],
    ['Spread', `${(frame.end - frame.t).toFixed(1)} ms`],
    ['Idle before', frame.deltaMs === null ? 'first frame' : `${frame.deltaMs.toFixed(1)} ms`]
  ];
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-xs">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-b border-slate-800">
              <th scope="row" className="py-0.5 pr-2 text-left font-normal text-slate-300">{k}</th>
              <td className={`py-0.5 text-right tabular-nums ${k === 'Direction' ? `font-bold ${d.text}` : 'text-slate-100'}`}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={LABEL}>Received bytes</div>
      <HexDump bytes={frame.bytes} />
      {frame.sent && (
        <>
          <div className={LABEL}>Forwarded instead</div>
          {frame.sent.length ? <HexDump bytes={frame.sent} /> : <p className="text-xs text-rose-300">Nothing was forwarded.</p>}
        </>
      )}
      <div><ToolbarButton label="Copy to inject field" onClick={() => onUse(frame)} /></div>
    </div>
  );
}

export function RulesPane({ rules, onRules, delayAB, delayBA, onDelay, sample }) {
  const [form, setForm] = useState({ dir: AB, action: 'replace', mode: 'text', match: '', replace: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = (e) => {
    e.preventDefault();
    try {
      onRules([...rules, { ...makeRule(form), id: `${Date.now()}-${rules.length}`, enabled: true, label: { match: form.match, replace: form.replace } }]);
      setError('');
      setForm((f) => ({ ...f, match: '', replace: '' }));
    } catch (err) { setError(err.message); }
  };
  const delay = (dir, value, label) => (
    <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
      {label}
      <span><input type="number" min="0" max="10000" aria-label={`Delay ${label} ms`} value={value} onChange={(e) => onDelay(dir, Math.min(10000, Math.max(0, Number(e.target.value) || 0)))} className={`${FIELD} w-20 text-right`} /> ms</span>
    </label>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className={LABEL}>Forwarding delay</div>
      {delay(AB, delayAB, 'A to B')}
      {delay(BA, delayBA, 'B to A')}
      <div className={`${LABEL} border-t border-slate-700 pt-2`}>Rewrite and drop rules</div>
      <p className="text-xs text-slate-300">Off until you add one. Matched per received chunk, only on the live bridge{sample ? ' (never on the sample)' : ''}.</p>
      <ul className="flex flex-col">
        {rules.map((r) => (
          <li key={r.id} className="flex items-center gap-2 border-b border-slate-800 py-1 text-xs">
            <input type="checkbox" checked={r.enabled} aria-label="Rule enabled" onChange={() => onRules(rules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))} />
            <span className={`font-bold ${r.dir === 'both' ? 'text-slate-100' : DIR[r.dir].text}`}>{r.dir === 'both' ? 'both' : DIR[r.dir].label}</span>
            <span className="min-w-0 flex-1 break-all text-slate-100">{r.action} {r.label.match}{r.action === 'replace' ? ` → ${r.label.replace || '(nothing)'}` : ''}</span>
            <ToolbarButton icon={Trash2} title="Remove rule" onClick={() => onRules(rules.filter((x) => x.id !== r.id))} />
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          <select aria-label="Rule direction" value={form.dir} onChange={set('dir')} className={FIELD}><option value={AB}>A to B</option><option value={BA}>B to A</option><option value="both">Both</option></select>
          <select aria-label="Rule action" value={form.action} onChange={set('action')} className={FIELD}><option value="replace">Replace</option><option value="drop">Drop chunk</option></select>
          <select aria-label="Rule format" value={form.mode} onChange={set('mode')} className={FIELD}><option value="text">Text</option><option value="hex">Hex</option></select>
        </div>
        <input aria-label="Rule match" placeholder="Match" value={form.match} onChange={set('match')} className={FIELD} />
        {form.action === 'replace' && <input aria-label="Rule replacement" placeholder="Replace with" value={form.replace} onChange={set('replace')} className={FIELD} />}
        <div><ToolbarButton icon={Plus} label="Add rule" onClick={add} /></div>
        {error && <p role="alert" className="text-xs font-bold text-rose-300">{error}</p>}
      </form>
    </div>
  );
}

export function StatsPane({ stats }) {
  const ms = (v) => (v === null ? '--' : v.toFixed(1));
  const row = (label, a, b) => (
    <tr className="border-b border-slate-800">
      <th scope="row" className="py-1 text-left font-normal text-slate-300">{label}</th>
      <td className="py-1 text-right tabular-nums text-sky-300">{a}</td>
      <td className="py-1 pl-3 text-right tabular-nums text-amber-300">{b}</td>
    </tr>
  );
  const s = stats;
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-xs">
        <thead><tr className={`${LABEL} border-b border-slate-700`}><th className="py-1 text-left">Traffic</th><th className="py-1 text-right">A to B</th><th className="py-1 text-right">B to A</th></tr></thead>
        <tbody>
          {row('Bytes', s[AB].bytes, s[BA].bytes)}
          {row('Chunks', s[AB].chunks, s[BA].chunks)}
          {row('Frames', s[AB].frames, s[BA].frames)}
        </tbody>
      </table>
      <div className={LABEL}>Turnaround: time to answer</div>
      <table className="w-full text-xs">
        <thead><tr className={`${LABEL} border-b border-slate-700`}><th className="py-1 text-left">ms</th><th className="py-1 text-right">A answers</th><th className="py-1 text-right">B answers</th></tr></thead>
        <tbody>
          {row('Replies', s.turnaround[AB].count, s.turnaround[BA].count)}
          {row('Fastest', ms(s.turnaround[AB].min), ms(s.turnaround[BA].min))}
          {row('Average', ms(s.turnaround[AB].avg), ms(s.turnaround[BA].avg))}
          {row('Slowest', ms(s.turnaround[AB].max), ms(s.turnaround[BA].max))}
        </tbody>
      </table>
      <p className="text-xs text-slate-400">Times are when the browser received each chunk, not line-level timing.</p>
    </div>
  );
}

const ENDINGS = { none: '', CR: '\\r', LF: '\\n', CRLF: '\\r\\n' };

/** Type bytes of your own towards one side. */
export function InjectBar({ draft, onDraft, onSend, blocked }) {
  let bytes = null;
  let error = '';
  if (draft.value) {
    try { bytes = parsePayload(draft.mode, draft.mode === 'text' ? draft.value + ENDINGS[draft.ending] : draft.value); }
    catch (e) { error = e.message; }
  }
  const set = (k) => (e) => onDraft({ ...draft, [k]: e.target.value });
  const why = blocked || error || (!bytes ? 'Type something to send.' : '');
  return (
    <form
      aria-label="Inject"
      onSubmit={(e) => { e.preventDefault(); if (!why) onSend(draft.dir, bytes); }}
      className="flex shrink-0 flex-col gap-1 border-t border-slate-700 bg-slate-900 p-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={LABEL}>Inject</span>
        <select aria-label="Inject towards" value={draft.dir} onChange={set('dir')} className={FIELD}><option value={AB}>to B (as A)</option><option value={BA}>to A (as B)</option></select>
        <select aria-label="Inject format" value={draft.mode} onChange={set('mode')} className={FIELD}><option value="text">Text</option><option value="hex">Hex</option></select>
        <input aria-label="Inject payload" value={draft.value} onChange={set('value')} placeholder={draft.mode === 'hex' ? '41 54 0D 0A' : 'AT  (escapes: \\r \\n \\xNN)'} className={`${FIELD} min-w-0 flex-1 basis-40`} />
        {draft.mode === 'text' && (
          <select aria-label="Line ending" value={draft.ending} onChange={set('ending')} className={FIELD}>
            {Object.keys(ENDINGS).map((k) => <option key={k} value={k}>{k === 'none' ? 'No ending' : k}</option>)}
          </select>
        )}
        <ToolbarButton icon={Send} label="Send" disabled={!!why} title={why || 'Send these bytes'} onClick={() => onSend(draft.dir, bytes)} />
      </div>
      <p className={`text-xs ${error ? 'font-bold text-rose-300' : 'text-slate-400'}`}>
        {error || (bytes ? `${bytes.length} bytes: ${toHex(bytes.slice(0, 16))}${bytes.length > 16 ? ' …' : ''}${blocked ? `. ${blocked}` : ''}` : blocked || 'Injected bytes are marked in the timeline and in exports.')}
      </p>
    </form>
  );
}

export function Wire({ active, delayAB, delayBA, mismatch }) {
  const line = (dir, delay, flip) => (
    <div className={`flex items-center gap-1 ${DIR[dir].text}`}>
      <span aria-hidden="true" className={`h-0.5 flex-1 bg-current ${active ? 'animate-pulse' : 'opacity-60'}`} />
      <ArrowRight aria-hidden="true" className={`h-4 w-4 shrink-0 ${flip ? 'order-first rotate-180' : ''}`} />
      <span className="whitespace-nowrap text-xs tabular-nums">{delay ? `+${delay} ms` : DIR[dir].label}</span>
    </div>
  );
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1 border-y border-slate-700 bg-slate-950 px-3 py-2 @lg:border-x @lg:border-y-0">
      {line(AB, delayAB, false)}
      <div className="rounded border border-sky-500/50 bg-slate-900 px-2 py-0.5 text-center text-xs font-bold uppercase tracking-widest text-slate-100">{active ? 'Relaying' : 'Tap open'}</div>
      {line(BA, delayBA, true)}
      {mismatch && <p className="text-center text-xs font-bold text-amber-300">{mismatch}</p>}
    </div>
  );
}
