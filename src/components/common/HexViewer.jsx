import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Binary, Check, Copy, FileSearch, FlaskConical, Trash2 } from 'lucide-react';
import { DemoBanner } from './DemoNotice';
import { formatBytes } from '../../utils/packetInput';
import { SAMPLE_STREAM } from '../../data/samples/packet-analyzerSample';
import { BAR, BTN, HEAD, INPUT, PANE, PRIMARY, tab } from '../tools/packetLab/ui';

const SAMPLE_ITEMS = Array.from(SAMPLE_STREAM, (byte, offset) => ({ offset, byte, type: 'rx' }));

/** Live hex / ASCII view of the shared serial stream: items are { offset, byte, type: 'rx' | 'tx' }. */
export default function HexViewer({ byteStream = [], onClear, maxDisplayBytes = 2048, onDissect, onStatus }) {
  const [rowWidth, setRowWidth] = useState(16);
  const [hovered, setHovered] = useState(null);
  const [searchHex, setSearchHex] = useState('');
  const [autoFollow, setAutoFollow] = useState(true);
  const [copied, setCopied] = useState('');
  const [sample, setSample] = useState(false);
  const box = useRef(null);

  const source = sample ? SAMPLE_ITEMS : byteStream;
  const shown = useMemo(() => source.slice(-maxDisplayBytes), [source, maxDisplayBytes]);

  useEffect(() => {
    if (autoFollow && !sample && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, autoFollow, sample]);

  const status = sample ? { state: 'busy', label: 'SAMPLE' } : shown.length ? { state: 'ready', label: `${shown.length} bytes` } : { state: 'idle', label: 'No bytes' };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const out = [];
    for (let i = 0; i < shown.length; i += rowWidth) out.push(shown.slice(i, i + rowWidth));
    return out;
  }, [shown, rowWidth]);

  const matches = useMemo(() => {
    const needle = searchHex.replace(/\s+/g, '').toUpperCase();
    const found = new Set();
    if (!needle) return found;
    const hay = formatBytes(shown.map((b) => b.byte), 'hex').replace(/ /g, '');
    for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
      if (i % 2) continue; // a match must start on a byte boundary
      for (let m = 0; m < Math.ceil(needle.length / 2); m++) if (shown[i / 2 + m]) found.add(shown[i / 2 + m].offset);
    }
    return found;
  }, [shown, searchHex]);

  const copy = async (format) => {
    try {
      await navigator.clipboard.writeText(formatBytes(shown.map((b) => b.byte), format));
      setCopied(format);
    } catch { setCopied('blocked'); }
    setTimeout(() => setCopied(''), 1500);
  };

  const received = () => Uint8Array.from(shown.filter((b) => b.type !== 'tx').map((b) => b.byte));
  const cell = (item) => {
    const look = matches.has(item.offset) ? 'bg-amber-400 font-bold text-slate-950'
      : hovered?.offset === item.offset ? 'bg-indigo-400 font-bold text-slate-950'
        : item.type === 'tx' ? 'text-amber-300' : 'text-slate-100';
    return look;
  };

  return (
    <div className="flex min-h-[20rem] flex-1 flex-col gap-2">
      {sample && <DemoBanner className="shrink-0 !py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Built-in example bytes. Nothing here came from a serial port.</DemoBanner>}
      <section className={`${PANE} flex-1`} aria-label="Byte stream">
        <div className={BAR}>
          <span className={HEAD}>Hex / ASCII stream</span>
          <span className="text-slate-300">{shown.length} bytes{source.length > shown.length ? ` (newest ${maxDisplayBytes})` : ''}</span>
          <span className="flex gap-1">
            {[8, 16].map((n) => <button key={n} type="button" aria-pressed={rowWidth === n} className={tab(rowWidth === n)} onClick={() => setRowWidth(n)}>{n}-Byte</button>)}
          </span>
          <input aria-label="Search hex bytes" placeholder="Search hex (e.g. AA 01)" value={searchHex} onChange={(e) => setSearchHex(e.target.value)} className={`${INPUT} w-48`} />
          {searchHex.trim() && <span className="text-slate-300">{matches.size} bytes matched</span>}
          <span className="ml-auto flex flex-wrap items-center gap-1">
            <button type="button" className={BTN} aria-pressed={autoFollow} title="Auto-scroll on incoming bytes" onClick={() => setAutoFollow(!autoFollow)}><ArrowDown className={`h-3.5 w-3.5 ${autoFollow ? 'text-indigo-300' : ''}`} />Follow</button>
            {[['hex', 'HEX'], ['c', 'C[]'], ['ascii', 'ASCII']].map(([format, label]) => (
              <button key={format} type="button" className={BTN} disabled={!shown.length} onClick={() => copy(format)} title={`Copy as ${label}`}>
                {copied === format ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}{label}
              </button>
            ))}
            {copied === 'blocked' && <span className="text-rose-300">Clipboard blocked</span>}
            <button type="button" className={BTN} onClick={() => setSample(!sample)}><FlaskConical className="h-3.5 w-3.5 text-amber-300" />{sample ? 'Leave sample' : 'Load sample bytes'}</button>
            {onDissect && <button type="button" className={PRIMARY} disabled={!shown.some((b) => b.type !== 'tx')} onClick={() => onDissect(received())} title="Send the received bytes to the dissector as one frame"><FileSearch className="h-3.5 w-3.5" />Dissect RX</button>}
            {onClear && !sample && <button type="button" className={BTN} disabled={!byteStream.length} onClick={onClear} title="Clear the shared hex buffer"><Trash2 className="h-3.5 w-3.5 text-rose-300" />Clear</button>}
          </span>
        </div>
        <div ref={box} className="min-h-0 flex-1 overflow-auto p-2 text-xs leading-5">
          {!rows.length ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-slate-300">
              <Binary className="h-8 w-8 text-indigo-300" />
              <span className="text-sm font-bold text-slate-100">No bytes yet</span>
              <span>Connect a serial device in the header: every byte sent and received appears here.</span>
            </div>
          ) : rows.map((row) => (
            <div key={row[0].offset} className="flex items-center whitespace-nowrap hover:bg-slate-900">
              <span className="w-20 shrink-0 select-none text-indigo-300">{row[0].offset.toString(16).padStart(8, '0').toUpperCase()}</span>
              <span className="flex">
                {Array.from({ length: rowWidth }, (_, i) => row[i]).map((item, i) => (
                  <React.Fragment key={i}>
                    {i === rowWidth / 2 && <span className="w-2" />}
                    {item
                      ? <span onMouseEnter={() => setHovered(item)} onMouseLeave={() => setHovered(null)} className={`w-[2.8ch] text-center ${cell(item)}`}>{(item.byte & 255).toString(16).padStart(2, '0').toUpperCase()}</span>
                      : <span className="w-[2.8ch]" />}
                  </React.Fragment>
                ))}
              </span>
              <span className="ml-3 flex border-l border-slate-700 pl-2">
                {row.map((item) => <span key={item.offset} className={`w-[1ch] ${cell(item)}`}>{item.byte >= 32 && item.byte <= 126 ? String.fromCharCode(item.byte) : '·'}</span>)}
              </span>
            </div>
          ))}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 border-t border-slate-800 bg-slate-950 px-2 py-1 text-slate-300">
          {hovered ? (
            <>
              <span>Offset <strong className="text-slate-50">0x{hovered.offset.toString(16).toUpperCase()}</strong></span>
              <span>Dec <strong className="text-slate-50">{hovered.byte}</strong></span>
              <span>Bin <strong className="text-slate-50">{(hovered.byte & 255).toString(2).padStart(8, '0')}</strong></span>
              <span>{hovered.type === 'tx' ? 'sent' : 'received'}</span>
            </>
          ) : <span>Hover a byte for its offset and value</span>}
          <span className="ml-auto text-slate-100">white = RX</span>
          <span className="text-amber-300">amber = TX</span>
        </div>
      </section>
    </div>
  );
}
