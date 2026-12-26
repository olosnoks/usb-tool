import React from 'react';
import { formatDelta, entryBytes, hexDumpRows } from '../../utils/consoleTools';

// SGR foreground colours, readable on the dark log background.
const ANSI_COLORS = {
  30: 'text-slate-400', 31: 'text-rose-400', 32: 'text-emerald-400', 33: 'text-amber-400',
  34: 'text-sky-400', 35: 'text-violet-400', 36: 'text-teal-300', 37: 'text-slate-100',
  90: 'text-slate-400', 91: 'text-rose-300', 92: 'text-emerald-300', 93: 'text-amber-300',
  94: 'text-sky-300', 95: 'text-violet-300', 96: 'text-teal-200', 97: 'text-slate-50',
};

/** Split text with SGR sequences into [{ text, className }]. */
export function parseAnsi(text) {
  const parts = [];
  const regex = /\x1B\[[0-9;]*m/g;
  let last = 0;
  let style = {};
  let match;
  const push = (t) => parts.push({ text: t, className: Object.values(style).join(' ') });
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) push(text.slice(last, match.index));
    for (const code of match[0].slice(2, -1).split(';')) {
      if (code === '0' || code === '') style = {};
      else if (code === '1') style.weight = 'font-bold';
      else if (code === '2') style.dim = 'opacity-70';
      else if (code === '4') style.underline = 'underline';
      else if (ANSI_COLORS[code]) style.color = ANSI_COLORS[code];
    }
    last = regex.lastIndex;
  }
  if (last < text.length) push(text.slice(last));
  return parts;
}

const DIR = {
  rx: ['RX', 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'],
  tx: ['TX', 'border-amber-500/40 bg-amber-500/10 text-amber-300'],
  sys: ['SYS', 'border-slate-600 bg-slate-800 text-slate-200'],
};
function DirTag({ type }) {
  const [label, look] = DIR[type] || DIR.sys;
  return <span className={`inline-block w-8 shrink-0 select-none rounded border text-center text-[10px] font-bold ${look}`}>{label}</span>;
}

const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';
const TD = 'px-2 py-0.5 align-top';

function StreamRows({ entries, showTimestamps, highlightFor, renderHighlight, currentMatchId }) {
  return (
    <div className="py-1">
      {entries.map((entry) => (
        <div
          key={entry.id}
          data-row={entry.id}
          className={`flex items-start gap-2 px-2 leading-5 hover:bg-slate-800/60 ${highlightFor(entry.text)} ${entry.id === currentMatchId ? 'ring-1 ring-inset ring-amber-400' : ''}`}
        >
          {showTimestamps && <span className="shrink-0 select-none tabular-nums text-slate-400">{entry.timestamp}</span>}
          <DirTag type={entry.type} />
          <span className={`min-w-0 flex-1 whitespace-pre-wrap break-all ${entry.type === 'sys' ? 'italic text-slate-300' : 'text-slate-100'}`}>
            {parseAnsi(String(entry.text ?? '').replace(/\r?\n$/, '')).map((part, i) => (
              <span key={i} className={part.className}>{renderHighlight(part.text)}</span>
            ))}
          </span>
          {entry.partial && <span title="No line ending received yet" className="shrink-0 select-none text-amber-300">&#8943;</span>}
        </div>
      ))}
    </div>
  );
}

function TimelineRows({ entries, showTimestamps, renderHighlight, currentMatchId }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          {showTimestamps && <th className={TH}>TIME</th>}
          <th className={TH}>&#916;t (DELTA)</th>
          <th className={TH}>DIR</th>
          <th className={TH}>LEN</th>
          <th className={TH}>ASCII PAYLOAD</th>
          <th className={`${TH} hidden @3xl:table-cell`}>HEX BYTES</th>
        </tr>
      </thead>
      <tbody>
        {entries.length === 0 && <tr><td colSpan="6" className="p-6 text-center text-slate-300">No rows match.</td></tr>}
        {entries.map((entry) => {
          const bytes = entryBytes(entry);
          return (
            <tr key={entry.id} data-row={entry.id} className={`border-b border-slate-800/70 even:bg-slate-900/50 ${entry.id === currentMatchId ? 'bg-amber-500/15' : ''}`}>
              {showTimestamps && <td className={`${TD} tabular-nums text-slate-400`}>{entry.timestamp}</td>}
              <td className={`${TD} whitespace-nowrap text-right font-bold tabular-nums text-emerald-300`}>{formatDelta(entry.deltaMs)}</td>
              <td className={TD}><DirTag type={entry.type} /></td>
              <td className={`${TD} whitespace-nowrap tabular-nums text-slate-300`}>{bytes.length} B</td>
              <td className={`${TD} break-all text-slate-100`}>{renderHighlight(String(entry.text ?? '').replace(/\x1B\[[0-9;]*m/g, ''))}</td>
              <td className={`${TD} hidden max-w-[16rem] truncate text-slate-300 @3xl:table-cell`}>
                {bytes.slice(0, 12).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')}{bytes.length > 12 ? ' \u2026' : ''}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function HexRows({ entries, showTimestamps, currentMatchId }) {
  const rows = hexDumpRows(entries, 16).slice(-2000);
  return (
    <table className="w-full border-collapse whitespace-nowrap" data-testid="terminal-hexlog">
      <thead>
        <tr>
          {showTimestamps && <th className={TH}>Time</th>}
          <th className={TH}>Dir</th>
          <th className={TH}>Offset</th>
          <th className={TH}>Hex</th>
          <th className={TH}>ASCII</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-row={r.entryId} className={`even:bg-slate-900/50 ${r.entryId === currentMatchId ? 'bg-amber-500/15' : ''}`}>
            {showTimestamps && <td className={`${TD} tabular-nums text-slate-400`}>{r.timestamp}</td>}
            <td className={TD}><DirTag type={r.type} /></td>
            <td className={`${TD} tabular-nums text-slate-300`}>{r.offset.toString(16).padStart(6, '0').toUpperCase()}</td>
            <td className={`${TD} whitespace-pre ${r.type === 'tx' ? 'text-amber-300' : 'text-emerald-300'}`}>{r.hex}</td>
            <td className={`${TD} whitespace-pre text-slate-100`}>{r.ascii}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The scrolling log in any of its four views. */
export function LogBody({ containerRef, onScroll, viewMode, empty, ...rows }) {
  const View = viewMode === 'delta' ? TimelineRows : viewMode === 'hex' ? HexRows : StreamRows;
  return (
    <div ref={containerRef} onScroll={onScroll} className="relative min-h-[64px] flex-1 basis-0 select-text overflow-auto text-xs">
      {empty ? <div className="flex min-h-full flex-col p-2">{empty}</div> : <View {...rows} />}
    </div>
  );
}
