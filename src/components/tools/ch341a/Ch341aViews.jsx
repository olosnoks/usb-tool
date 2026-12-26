// Presentation parts of the CH341A programmer (chip programmer layout).
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react';
import { addrStr, formatSize, hexStr } from '../../../utils/ch341aBuffer';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none disabled:opacity-40';
export const BUTTON = 'inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-600 px-2 py-1 text-xs font-bold text-slate-100 hover:border-emerald-400 hover:text-emerald-200 disabled:pointer-events-none disabled:opacity-40';

/** The big operation keys across the top of the programmer. */
export function OpButton({ icon: Icon, label, onClick, primary, danger, disabled, title }) {
  let look = 'border-slate-700 bg-slate-950 text-slate-100 hover:border-emerald-400 hover:text-emerald-200';
  if (danger) look = 'border-rose-500/50 bg-slate-950 text-rose-300 hover:bg-rose-500/20';
  if (primary) look = 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-[0_0_22px_-6px] shadow-emerald-500/60 hover:bg-emerald-300';
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} data-primary={primary || undefined}
      className={`flex min-w-[4.75rem] flex-col items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-bold transition active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${look}`}>
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function Field({ label, children, tone = 'text-slate-100' }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className={`truncate text-sm font-bold ${tone}`}>{children}</dd>
    </div>
  );
}

/** Chip identification strip: the package drawing and what the chip said. */
export function ChipCard({ iface, chip, eeprom, eepromType }) {
  const i2c = iface === 'i2c';
  const name = i2c ? eepromType : chip?.model;
  const volts = i2c ? null : chip?.voltage;
  return (
    <section aria-label="Chip identification" className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-700 pb-2.5">
      <div className="flex items-center gap-1" aria-hidden="true">
        <span className="flex flex-col gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className="h-1 w-2 bg-slate-500" />)}</span>
        <span className="relative flex h-10 w-24 items-center justify-center rounded-sm border border-slate-600 bg-slate-900 text-[10px] font-bold text-slate-300">
          <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full bg-slate-500" />
          {name ? name.split(' ')[0].slice(0, 12) : '????'}
        </span>
        <span className="flex flex-col gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className="h-1 w-2 bg-slate-500" />)}</span>
      </div>
      <div className="min-w-0">
        <div className="text-xs text-slate-400">{i2c ? 'I2C EEPROM (chosen by you)' : chip ? chip.manufacturer : 'No chip identified'}</div>
        <div data-testid="chip-name" className={`truncate font-display text-xl font-bold ${name ? 'text-emerald-300' : 'text-slate-400'}`}>{name || '--'}</div>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1">
        <Field label="Size">{i2c ? formatSize(eeprom.size) : chip ? formatSize(chip.sizeBytes) : '--'}</Field>
        <Field label="Page / erase">{i2c ? `${eeprom.page} B / none` : chip ? `${chip.pageSize} B / ${chip.sectorSize / 1024} KB` : '--'}</Field>
        {!i2c && <Field label="JEDEC ID">{chip ? hexStr(chip.jedecId, 6).match(/../g).join(' ') : '--'}</Field>}
        <Field label="Supply" tone={volts === 3.3 ? 'text-slate-100' : chip && !i2c ? 'text-amber-300' : 'text-slate-100'}>
          {i2c ? 'see datasheet' : !chip ? '--' : volts ? `${volts} V` : 'unknown'}
        </Field>
        {!i2c && chip?.guessed && <Field label="Database" tone="text-amber-300">not listed{chip.sizeFrom ? `, size from ${chip.sizeFrom}` : ''}</Field>}
      </dl>
      {!i2c && chip && volts === 1.8 && (
        <p role="alert" className="w-full rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 text-xs font-bold text-amber-200">
          1.8 V chip. A bare CH341A drives 3.3 V or more and can destroy it: use a 1.8 V adapter.
        </p>
      )}
    </section>
  );
}

const PAGE = 2048;
const CELL = { blank: 'bg-slate-800', data: 'bg-emerald-500/60', diff: 'bg-rose-400' };

export function ChipMap({ cells, offset, onJump }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex h-4 min-w-[14rem] flex-1 gap-px" role="group" aria-label="Buffer map">
        {cells.map((c) => (
          <button key={c.start} type="button" tabIndex={-1} onClick={() => onJump(c.start)}
            title={`${addrStr(c.start)} to ${addrStr(c.end - 1)}: ${c.kind === 'diff' ? 'differs' : c.kind}`}
            aria-label={`Go to ${addrStr(c.start)} (${c.kind})`}
            className={`min-w-0 flex-1 ${CELL[c.kind]} ${offset >= c.start && offset < c.end ? 'ring-1 ring-slate-50' : ''}`} />
        ))}
      </div>
      <div className="flex gap-x-3 text-xs text-slate-300">
        {[['data', 'data'], ['blank', 'blank (FF)'], ['diff', 'differs']].map(([k, t]) => (
          <span key={k} className="flex items-center gap-1"><span className={`h-2 w-3 ${CELL[k]}`} />{t}</span>
        ))}
      </div>
    </div>
  );
}

/** Editable hex pane, 2 KB per page. Type two hex digits to overwrite the selected byte. */
export function HexEditor({ data, original, reference, offset, onSelect, onEdit, onUndo, canUndo, disabled }) {
  const box = useRef(null);
  const [wide, setWide] = useState(true);
  const [nibble, setNibble] = useState('');
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !box.current) return undefined;
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 560));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    setNibble('');
    const el = box.current;
    const cell = el?.querySelector(`[data-offset="${offset}"]`);
    if (!cell) return;
    const c = cell.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (c.top < b.top + 22 || c.bottom > b.bottom) el.scrollTop += c.top - b.top - 40;
  }, [offset, data]);

  const width = wide ? 16 : 8;
  const page = Math.floor(offset / PAGE);
  const pages = Math.ceil(data.length / PAGE);
  const first = page * PAGE;
  const rows = [];
  for (let at = first; at < Math.min(data.length, first + PAGE); at += width) rows.push(at);
  const move = (to) => onSelect(Math.max(0, Math.min(data.length - 1, to)));

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -width, ArrowDown: width, PageUp: -PAGE, PageDown: PAGE }[e.key];
    if (step) { e.preventDefault(); move(offset + step); return; }
    if (disabled || !/^[0-9a-f]$/i.test(e.key)) return;
    e.preventDefault();
    if (!nibble) { setNibble(e.key.toUpperCase()); return; }
    setNibble('');
    onEdit(offset, parseInt(nibble + e.key, 16));
    move(offset + 1);
  };

  const tone = (i) => {
    if (i === offset) return 'bg-emerald-400 font-bold text-slate-950';
    if (original && data[i] !== original[i]) return 'bg-amber-500/30 font-bold text-amber-200';
    if (reference && data[i] !== reference[i]) return 'bg-rose-500/30 text-rose-200';
    return data[i] === 0xff ? 'text-slate-400' : 'text-slate-100';
  };

  return (
    <div className="flex min-h-[12rem] flex-1 flex-col rounded-md border border-slate-700 bg-slate-950">
      <div ref={box} tabIndex={0} onKeyDown={onKeyDown} aria-label="Hex editor" data-testid="hex-editor"
        className="max-h-96 min-h-0 flex-1 basis-40 overflow-auto pb-1 text-xs leading-5 outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 @md:max-h-none">
        <div className="sticky top-0 z-10 flex w-max min-w-full gap-3 border-b border-slate-700 bg-slate-900 px-2 text-slate-300">
          <span className="w-14">Offset</span>
          <span className="flex">{Array.from({ length: width }, (_, i) => <span key={i} className={`w-[1.45rem] text-center ${i === 8 ? 'ml-2' : ''}`}>{hexStr(i)}</span>)}</span>
          <span>ASCII</span>
        </div>
        {rows.map((at) => (
          <div key={at} className="flex w-max gap-3 px-2 hover:bg-slate-900">
            <span className="w-14 text-emerald-300">{hexStr(at, 6)}</span>
            <span className="flex">
              {Array.from({ length: width }, (_, i) => at + i).map((i, col) => (
                i < data.length ? (
                  <button key={i} type="button" tabIndex={-1} data-offset={i} onClick={() => { onSelect(i); box.current?.focus({ preventScroll: true }); }}
                    className={`w-[1.45rem] text-center ${col === 8 ? 'ml-2' : ''} ${tone(i)}`}>
                    {i === offset && nibble ? `${nibble}_` : hexStr(data[i])}
                  </button>
                ) : <span key={i} className="w-[1.45rem]" />
              ))}
            </span>
            <span className="whitespace-pre">
              {Array.from(data.subarray(at, at + width), (b, k) => (
                <span key={k} className={tone(at + k)}>{b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'}</span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 px-2 py-1">
        <div className="flex items-center gap-1">
          <button type="button" className={BUTTON} disabled={page === 0} onClick={() => move(offset - PAGE)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <span className="text-xs text-slate-300">page {page + 1} of {pages}</span>
          <button type="button" className={BUTTON} disabled={page >= pages - 1} onClick={() => move(offset + PAGE)} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></button>
        </div>
        <span data-testid="cursor" className="text-xs text-slate-300">
          {addrStr(offset)} = <b className="text-slate-100">{hexStr(data[offset])}</b> ({data[offset]})
        </span>
        <button type="button" className={BUTTON} disabled={!canUndo || disabled} onClick={onUndo}><Undo2 className="h-3.5 w-3.5" /> Undo</button>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" aria-label="Programmer panels" className="flex shrink-0 flex-wrap border-b border-slate-700">
      {tabs.map(([id, text]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`border-b-2 px-3 py-1.5 text-xs font-bold ${value === id ? 'border-emerald-400 text-emerald-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

const BITS = [
  [1, '7', 'SRP0', (s) => s.srp0, 'register lock (with WP#)'],
  [1, '6', 'SEC', (s) => s.sec, 'protect in 4 KB units'],
  [1, '5', 'TB', (s) => s.tb, 'protect from bottom'],
  [1, '4:2', 'BP', (s) => s.bp, 'protected block size'],
  [1, '1', 'WEL', (s) => s.wel, 'write enable latch'],
  [1, '0', 'WIP', (s) => s.busy, 'erase or write running'],
  [2, '6', 'CMP', (s) => s.cmp, 'invert protected area'],
  [2, '1', 'QE', (s) => s.qe, 'quad I/O enabled'],
  [2, '0', 'SRP1', (s) => s.srp1, 'register lock 2'],
  [3, '2', 'WPS', (s) => s.wps, 'per-block lock mode']
];

export function StatusBits({ status }) {
  return (
    <>
      <div className="grid grid-cols-3 gap-px bg-slate-700">
        {[1, 2, 3].map((n) => (
          <div key={n} className="bg-slate-950 px-2 py-1">
            <div className="text-xs text-slate-400">SR{n}</div>
            <div className="text-lg font-bold text-emerald-300">{status ? hexStr(status[`sr${n}`]) : '--'}</div>
            <div className="text-xs text-slate-300">{status ? status[`sr${n}`].toString(2).padStart(8, '0') : '--------'}</div>
          </div>
        ))}
      </div>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-700 text-left text-slate-300"><th className="py-1">Reg.bit</th><th>Name</th><th>Val</th><th>Meaning</th></tr>
        </thead>
        <tbody>
          {BITS.map(([sr, bit, name, get, meaning]) => {
            const v = status ? Number(get(status)) : null;
            const warn = (name === 'BP' || name === 'SRP0') && v > 0;
            return (
              <tr key={name} className={`border-b border-slate-800 ${warn ? 'bg-amber-500/15 text-amber-200' : 'text-slate-100'}`}>
                <td className="py-0.5 text-slate-300">SR{sr}.{bit}</td>
                <td className="font-bold">{name}</td>
                <td>{v === null ? '-' : v}</td>
                <td className="text-slate-300">{meaning}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
