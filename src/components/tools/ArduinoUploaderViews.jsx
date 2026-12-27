// Panes of the Arduino Bootloader Uploader: board facts, flash map, hex view,
// progress bars and the output console.
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { ToolbarButton, useAccent } from '../common/product';
import { PROTOCOL_AVR109 } from '../../utils/arduinoUploader';

export const hex = (n, width = 4) => `0x${n.toString(16).toUpperCase().padStart(width, '0')}`;
export const HEADING = 'text-xs font-bold uppercase tracking-wider text-slate-300';

export function BoardFacts({ board }) {
  const isAvr109 = board.protocol === PROTOCOL_AVR109;
  const rows = [
    ['Protocol', isAvr109 ? 'AVR109 (Caterina)' : 'STK500v1'],
    ['Bootloader', board.bootloader],
    ['Baud', isAvr109 ? `${board.baud} (touch: 1200)` : String(board.baud)],
    ['Signature', `${hex(board.signature, 6)}${isAvr109 ? ' (not readable)' : ''}`],
    ['Flash', `${board.flashSize} bytes`],
    ['Page', `${board.pageSize} bytes`],
    ['Sketch area', `0x0000 to ${hex(board.appLimit)}`]
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className="break-words text-slate-100">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** The whole flash as one bar: sketch, free sketch space, bootloader. */
export function FlashMap({ board, usage, hasImage }) {
  const a = useAccent();
  const boot = board.flashSize - board.appLimit;
  const pct = (n) => `${(n * 100) / board.flashSize}%`;
  return (
    <div className="shrink-0 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className={HEADING}>Flash map</span>
        <span className={hasImage && !usage.fits ? 'font-bold text-rose-300' : 'text-slate-100'}>
          {hasImage
            ? `Sketch uses ${usage.used} bytes (${usage.percent}%) of program storage. Maximum is ${usage.max} bytes.`
            : `${usage.max} bytes available for a sketch.`}
        </span>
      </div>
      <div
        role="img"
        aria-label={`Flash map: ${usage.used} of ${usage.max} sketch bytes used, ${boot} bytes of bootloader`}
        className="relative mt-1.5 h-5 overflow-hidden rounded border border-slate-700 bg-slate-900"
      >
        {hasImage && (
          <div
            className={`absolute inset-y-0 left-0 bg-current ${usage.fits ? a.text : 'text-rose-400'}`}
            style={{ width: pct(Math.min(usage.end, board.flashSize)), minWidth: 3 }}
          />
        )}
        <div className="absolute inset-y-0 right-0 border-l border-slate-500 bg-slate-600" style={{ width: pct(boot) }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-slate-400">
        <span>0x0000</span>
        <span>bootloader {hex(board.appLimit)} to {hex(board.flashSize - 1)}</span>
      </div>
    </div>
  );
}

const ROWS = 16;
const SPAN = ROWS * 16;

/**
 * Paged hex dump. `base` is the flash address of data[0]. `expected` (at
 * `expectedBase`) marks the bytes that differ from it.
 */
export function HexView({ data, base = 0, expected, expectedBase = 0, jumpTo = null }) {
  const [offset, setOffset] = useState(0);
  useEffect(() => { setOffset(jumpTo === null ? 0 : Math.max(0, Math.floor((jumpTo - base) / SPAN) * SPAN)); }, [data, jumpTo, base]);
  const at = offset < data.length ? offset : 0;
  const last = Math.max(0, Math.floor((data.length - 1) / SPAN) * SPAN);
  const differs = (i) => {
    if (!expected) return false;
    const j = base + i - expectedBase;
    return j >= 0 && j < expected.length && expected[j] !== data[i];
  };
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-slate-300">
        <ToolbarButton icon={ChevronLeft} title="Previous 256 bytes" onClick={() => setOffset(Math.max(0, at - SPAN))} disabled={at === 0} />
        <ToolbarButton icon={ChevronRight} title="Next 256 bytes" onClick={() => setOffset(Math.min(last, at + SPAN))} disabled={at >= last} />
        <span className="tabular-nums">
          {hex(base + at)} to {hex(base + Math.min(data.length, at + SPAN) - 1)} of {data.length} bytes
        </span>
      </div>
      <div className="overflow-x-auto">
        <table aria-label="Hex view" className="border-collapse whitespace-pre font-mono text-xs leading-5">
          <tbody>
            {Array.from({ length: Math.ceil(Math.min(SPAN, data.length - at) / 16) }, (_, r) => {
              const start = at + r * 16;
              const row = Array.from(data.subarray(start, start + 16));
              return (
                <tr key={start} className="even:bg-slate-900/50">
                  <th scope="row" className="pr-3 text-left font-bold text-slate-400">{hex(base + start)}</th>
                  <td className="pr-3 text-slate-100">
                    {row.map((b, i) => (
                      <span key={i} className={`${i === 8 ? 'ml-3' : i ? 'ml-1.5' : ''} ${differs(start + i) ? 'rounded-sm bg-rose-500/30 font-bold text-rose-200' : b === 0xff ? 'text-slate-400' : ''}`}>
                        {b.toString(16).toUpperCase().padStart(2, '0')}
                      </span>
                    ))}
                  </td>
                  <td className="text-slate-300">{row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const PHASES = [['write', 'Writing'], ['verify', 'Verifying'], ['read', 'Reading']];

/** avrdude-style progress: one bar per pass. bars: { phase: [done, total] } */
export function ProgressBars({ bars }) {
  const a = useAccent();
  return (
    <>
      {PHASES.filter(([k]) => bars[k]).map(([k, label]) => {
        const [done, total] = bars[k];
        const pct = total ? Math.round((done / total) * 100) : 0;
        return (
          <div key={k} className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-slate-300">{label}</span>
            <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-3 min-w-0 flex-1 overflow-hidden rounded-sm border border-slate-700 bg-slate-900">
              <div className={`h-full bg-current ${a.text}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="w-36 shrink-0 whitespace-nowrap text-right tabular-nums text-slate-100">{pct}% {done}/{total} pages</span>
          </div>
        );
      })}
    </>
  );
}

const STATUS_LOOK = {
  ok: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200',
  err: 'border-rose-500/60 bg-rose-500/10 text-rose-200',
  info: 'border-orange-500/50 bg-orange-500/10 text-orange-100'
};

/** The IDE's output panel: result line, progress and the running log. */
export function OutputConsole({ status, bars, lines, onCopy, onSave, onClear }) {
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines]);
  return (
    <section className="flex shrink-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1">
        <h3 className={HEADING}>Output</h3>
        <div className="flex items-center gap-1">
          <ToolbarButton icon={Copy} label="Copy" onClick={onCopy} disabled={!lines.length} />
          <ToolbarButton label="Save log" onClick={onSave} disabled={!lines.length} />
          <ToolbarButton label="Clear" onClick={onClear} disabled={!onClear || !lines.length} />
        </div>
      </div>
      {(status || bars) && (
        <div className="flex flex-col gap-1.5 px-3 pt-2">
          {status && <div role="status" className={`rounded border-l-4 px-2 py-1 leading-relaxed ${STATUS_LOOK[status.kind]}`}>{status.text}</div>}
          {bars && <ProgressBars bars={bars} />}
        </div>
      )}
      <pre ref={box} className="mt-2 h-24 overflow-auto whitespace-pre-wrap border-t border-slate-800 px-3 py-2 leading-relaxed text-slate-200">
        {lines.length ? lines.join('\n') : 'No activity yet.'}
      </pre>
    </section>
  );
}
