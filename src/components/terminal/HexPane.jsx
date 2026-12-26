import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Check, Copy, Trash2 } from 'lucide-react';
import { BTN, BTN_ON, BTN_OFF, FIELD, SEGMENT, segment } from './styles';

const hex2 = (b) => (b & 0xff).toString(16).padStart(2, '0').toUpperCase();
const printable = (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '\u00b7');

/** Offsets of every byte covered by a match of the hex string `query`. */
export function findHexMatches(bytes, query) {
  const needle = query.replace(/\s+/g, '').toUpperCase();
  const hits = new Set();
  if (!needle) return hits;
  const hay = bytes.map((b) => hex2(b.byte)).join('');
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
    if (i % 2) continue; // only matches that start on a byte boundary
    for (let k = 0; k < Math.ceil(needle.length / 2); k++) if (bytes[i / 2 + k]) hits.add(bytes[i / 2 + k].offset);
  }
  return hits;
}

/** The side pane: the raw RX + TX byte stream with a byte inspector. */
export default function HexPane({ byteStream = [], onClear, maxBytes = 1536 }) {
  const [width, setWidth] = useState(8);
  const [query, setQuery] = useState('');
  const [follow, setFollow] = useState(true);
  const [picked, setPicked] = useState(null);
  const [copied, setCopied] = useState('');
  const box = useRef(null);

  const bytes = useMemo(() => byteStream.slice(-maxBytes), [byteStream, maxBytes]);
  const matches = useMemo(() => findHexMatches(bytes, query), [bytes, query]);
  const rows = useMemo(() => {
    const out = [];
    for (let i = 0; i < bytes.length; i += width) out.push(bytes.slice(i, i + width));
    return out;
  }, [bytes, width]);

  useEffect(() => { if (follow && box.current) box.current.scrollTop = box.current.scrollHeight; }, [bytes, follow, width]);

  const copy = (kind) => {
    const text = kind === 'hex'
      ? bytes.map((b) => hex2(b.byte)).join(' ')
      : `const uint8_t data[] = {\n  ${bytes.map((b) => `0x${hex2(b.byte)}`).join(', ')}\n};`;
    navigator.clipboard?.writeText(text);
    setCopied(kind);
    setTimeout(() => setCopied(''), 2000);
  };

  return (
    <div data-testid="terminal-hexpane" className="@container flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/80 px-2 py-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-100">Byte stream</span>
        <span className="text-xs text-emerald-300">{bytes.length} bytes</span>
        <div className={`${SEGMENT} ml-auto`}>
          {[8, 16].map((w) => <button key={w} type="button" onClick={() => setWidth(w)} aria-pressed={width === w} className={segment(width === w)}>{w}-Byte</button>)}
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find hex (55 AA)" aria-label="Find hex bytes" className={`${FIELD} min-w-0 flex-1 basis-32`} />
        <button type="button" onClick={() => setFollow(!follow)} aria-pressed={follow} title="Follow new bytes" aria-label="Follow new bytes" className={`${BTN} ${follow ? BTN_ON : BTN_OFF}`}><ArrowDown className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={() => copy('hex')} disabled={!bytes.length} title="Copy as Hex String" className={`${BTN} ${BTN_OFF}`}>{copied === 'hex' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}HEX</button>
        <button type="button" onClick={() => copy('c')} disabled={!bytes.length} title="Copy as C-Array" className={`${BTN} ${BTN_OFF}`}>{copied === 'c' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}C[]</button>
        {onClear && <button type="button" onClick={onClear} title="Clear Hex Stream Buffer" aria-label="Clear Hex Stream Buffer" className={`${BTN} ${BTN_OFF}`}><Trash2 className="h-3.5 w-3.5" /></button>}
      </div>
      <div ref={box} className="min-h-0 flex-1 basis-0 select-text overflow-auto py-1 text-xs leading-5">
        {rows.length === 0 && <p className="px-3 py-8 text-center text-slate-300">No bytes yet. Received and sent bytes appear here.</p>}
        {rows.map((row) => (
          <div key={row[0].offset} className="flex items-center gap-2 whitespace-nowrap px-2 hover:bg-slate-800/60">
            <span className="select-none tabular-nums text-slate-400">{row[0].offset.toString(16).padStart(6, '0').toUpperCase()}</span>
            <span className={`grid ${width === 8 ? 'grid-cols-8' : 'grid-cols-[repeat(16,minmax(0,1fr))]'} gap-x-1`}>
              {row.map((b) => (
                <button
                  key={b.offset}
                  type="button"
                  onClick={() => setPicked(b)}
                  className={`w-[1.1rem] text-center ${
                    matches.has(b.offset) ? 'bg-amber-400 font-bold text-slate-950'
                      : picked?.offset === b.offset ? 'bg-emerald-400 font-bold text-slate-950'
                        : b.type === 'tx' ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {hex2(b.byte)}
                </button>
              ))}
            </span>
            {width === 8 && <span className="whitespace-pre border-l border-slate-700 pl-2 text-slate-100">{row.map((b) => printable(b.byte)).join('')}</span>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-slate-800 bg-slate-900/80 px-2 py-1 text-xs text-slate-300">
        {picked ? (
          <span data-testid="byte-inspector">
            Offset <b className="text-slate-100">0x{picked.offset.toString(16).toUpperCase()}</b> {picked.type.toUpperCase()} · hex <b className="text-slate-100">0x{hex2(picked.byte)}</b> · dec <b className="text-slate-100">{picked.byte}</b> · bin <b className="text-slate-100">{(picked.byte & 0xff).toString(2).padStart(8, '0')}</b> · ASCII <b className="text-slate-100">{picked.byte >= 32 && picked.byte <= 126 ? `'${String.fromCharCode(picked.byte)}'` : 'non-printing'}</b>
          </span>
        ) : <span>Click a byte to inspect it.</span>}
        <span className="ml-auto"><span className="text-emerald-300">RX</span> / <span className="text-amber-300">TX</span></span>
      </div>
    </div>
  );
}
