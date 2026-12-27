import React, { useState } from 'react';
import { AlertTriangle, Copy, Cpu, FlaskConical, FolderOpen, Info, OctagonAlert, X } from 'lucide-react';
import { EmptyState } from '../common/product';
import { clockPresetsFor, clockSource, fuseBits, fuseBytesFor, fuseSummary, hasFuseLayout, withClock } from '../../utils/avrIspFuses';

export const hex2 = (n) => (n ?? 0).toString(16).padStart(2, '0').toUpperCase();
export const sigText = (sig) => (sig == null ? '-- -- --' : [(sig >> 16) & 0xff, (sig >> 8) & 0xff, sig & 0xff].map(hex2).join(' '));
export const bytesText = (n) => (n >= 1024 && n % 1024 === 0 ? `${n / 1024} KB` : `${n} B`);
export const parseByte = (text) => (/^\s*(0x)?[0-9a-f]{1,2}\s*$/i.test(text ?? '') ? parseInt(String(text).trim().replace(/^0x/i, ''), 16) : null);

export const BTN = 'inline-flex min-h-[28px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-100 hover:border-amber-500/60 hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40';
export const FIELD = 'min-h-[28px] min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

/** A button that says why it is disabled. */
export function Action({ label, reason, onClick, icon: Icon, className = '' }) {
  return (
    <span title={reason || undefined} className="inline-flex">
      <button type="button" className={`${BTN} w-full ${className}`} disabled={!!reason} title={reason || undefined} onClick={onClick}>
        {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
        {label}
      </button>
    </span>
  );
}

const MATCH = {
  none: ['bg-slate-600', 'text-slate-300', 'Not read'],
  auto: ['bg-emerald-400 shadow-[0_0_8px_2px] shadow-emerald-400/60', 'text-emerald-300', 'Detected'],
  match: ['bg-emerald-400 shadow-[0_0_8px_2px] shadow-emerald-400/60', 'text-emerald-300', 'Match'],
  mismatch: ['bg-rose-400 shadow-[0_0_8px_2px] shadow-rose-400/60', 'text-rose-300', 'Mismatch'],
  unknown: ['bg-amber-400 shadow-[0_0_8px_2px] shadow-amber-400/60', 'text-amber-300', 'Not in chip list'],
  sample: ['bg-amber-400', 'text-amber-300', 'Sample'],
};

export function SignatureReadout({ signature, state }) {
  const [dot, text, label] = MATCH[state];
  return (
    <div className="min-w-0">
      <div className={LABEL}>Signature</div>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="avr-signature" className="font-mono text-xl font-bold tabular-nums tracking-wider text-slate-50">{sigText(signature)}</span>
        <span data-testid="avr-match" data-match={state} className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase ${text}`}>
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          {label}
        </span>
      </div>
    </div>
  );
}

/** One memory (flash or EEPROM): the loaded file and what can be done with it. */
export function FileRow({ memory, file, size, accept, onFile, onClear, inputRef, children, problem }) {
  return (
    <div className="grid grid-cols-1 items-center gap-2 border-b border-slate-800 px-3 py-2 @3xl:grid-cols-[6.5rem_minmax(0,1fr)_auto]">
      <div>
        <div className="font-display text-base font-bold uppercase tracking-wider text-slate-50">{memory}</div>
        <div className="text-xs text-slate-400">{size ? bytesText(size) : 'size unknown'}</div>
      </div>
      <div className="min-w-0">
        <div className="flex min-w-0 gap-1.5">
          <div className={`flex min-h-[28px] min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md border bg-slate-950 px-2 ${problem ? 'border-rose-500/60' : 'border-slate-700'}`}>
            {file ? (
              <>
                <span className="max-w-full truncate text-xs font-bold text-slate-100">{file.name}</span>
                <span className="shrink-0 text-xs text-slate-300">{file.data.length} B at 0x{file.startAddress.toString(16)}</span>
                {size ? <span className="ml-auto shrink-0 text-xs text-slate-300">{Math.round(((file.startAddress + file.data.length) / size) * 1000) / 10}% used</span> : null}
              </>
            ) : <span className="truncate text-xs text-slate-400">No file: open a .hex or .bin</span>}
          </div>
          <input ref={inputRef} type="file" accept={accept} className="hidden" data-testid={`avr-file-${memory.toLowerCase()}`} onChange={onFile} />
          <button type="button" className={BTN} onClick={() => inputRef.current?.click()} aria-label={`Open ${memory} file`}>
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />Open
          </button>
          {file && <button type="button" className={BTN} onClick={onClear} aria-label={`Unload ${memory} file`}><X className="h-3.5 w-3.5" aria-hidden="true" /></button>}
        </div>
        {problem && <div className="mt-1 text-xs font-bold text-rose-300">{problem}</div>}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

export function WarningList({ hazards, clock }) {
  if (!hazards.length && !clock) return null;
  return (
    <div role="alert" data-testid="avr-warnings" className="border-b border-slate-800">
      {hazards.map((h) => (
        <div key={h} className="flex items-start gap-2 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200">
          <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          <span>Can brick the chip: {h}</span>
        </div>
      ))}
      {clock && (
        <div className={`flex items-start gap-2 px-3 py-1.5 text-xs font-bold ${clock.level === 'danger' ? 'bg-rose-500/15 text-rose-200' : 'bg-amber-500/10 text-amber-200'}`}>
          {clock.level === 'danger' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          <span>{clock.text}</span>
        </div>
      )}
    </div>
  );
}

function FuseByte({ chip, id, label, current, draft, onDraft }) {
  const value = parseByte(draft);
  const changed = value != null && current != null && value !== current;
  return (
    <div className="min-w-0 border-b border-slate-800">
      <div className="flex flex-wrap items-center gap-2 bg-slate-900/70 px-3 py-1.5">
        <h4 className="w-24 font-display text-sm font-bold uppercase tracking-wider text-slate-50">{label}</h4>
        <input
          aria-label={`${label} hex`}
          value={draft ?? ''}
          onChange={(e) => onDraft(e.target.value)}
          spellCheck={false}
          className={`w-16 rounded border bg-slate-950 px-1.5 py-0.5 text-center text-base font-bold ${value == null ? 'border-rose-500 text-rose-300' : 'border-slate-700 text-amber-300'}`}
        />
        <span className="text-xs tabular-nums tracking-widest text-slate-300">{value == null ? '--------' : value.toString(2).padStart(8, '0')}</span>
        <span className={`ml-auto text-xs ${changed ? 'font-bold text-amber-300' : 'text-slate-300'}`}>
          {value == null ? 'Enter 00-FF' : changed ? `chip 0x${hex2(current)}, not written` : `chip 0x${hex2(current)}`}
        </span>
      </div>
      {fuseSummary(chip, id, value).map((t) => <div key={t} className="px-3 pt-1 text-xs font-bold text-slate-100">{t}</div>)}
      {id === 'lfuse' && clockPresetsFor(chip).length > 0 && (
        <label className="flex items-center gap-2 px-3 pt-1 text-xs text-slate-300">
          Set clock
          <select
            aria-label="Clock source preset"
            className={`${FIELD} flex-1`}
            value={value == null ? '' : clockSource(chip, { lfuse: value }).value}
            disabled={value == null}
            onChange={(e) => onDraft(`0x${hex2(withClock(chip, value, Number(e.target.value)))}`)}
          >
            {value != null && !clockPresetsFor(chip).some(([v]) => v === clockSource(chip, { lfuse: value }).value) && (
              <option value={clockSource(chip, { lfuse: value }).value}>{clockSource(chip, { lfuse: value }).label}</option>
            )}
            {clockPresetsFor(chip).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </label>
      )}
      <ul className="py-1">
        {fuseBits(chip, id).map((b) => {
          const programmed = value != null && (value & b.mask) === 0;
          const differs = changed && ((value ^ current) & b.mask) !== 0;
          return (
            <li key={b.bit} className={differs ? 'bg-amber-500/15' : ''}>
              <label className="grid grid-cols-[1rem_1rem_6.5rem_minmax(0,1fr)] items-center gap-2 px-3 py-px hover:bg-slate-800/60">
                <input
                  type="checkbox"
                  aria-label={`${label} ${b.name} programmed`}
                  checked={programmed}
                  disabled={value == null || !b.used}
                  onChange={() => onDraft(`0x${hex2(value ^ b.mask)}`)}
                  className="accent-amber-500"
                />
                <span className="text-xs tabular-nums text-slate-400">{b.bit}</span>
                <span className={`text-xs font-bold ${b.used ? 'text-slate-100' : 'text-slate-400'}`}>{b.name}</span>
                <span className="truncate text-xs text-slate-300" title={b.meaning}>{b.meaning}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function FusePanel({ chip, fuses, draft, onDraft, actions, warnings, onSample }) {
  return (
    <section aria-label="Fuses and lock bits" className="@container min-w-0 rounded-lg border border-slate-800 bg-cyber-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <h3 className={LABEL}>Fuses and lock bits</h3>
        <span className="text-xs text-slate-300">Ticked = programmed (bit is 0)</span>
      </header>
      {!fuses || !chip?.name ? (
        <div className="flex p-3">
          <EmptyState
            icon={Cpu}
            title="No chip read yet"
            body="Run ArduinoISP on an Arduino, wire pins 10/11/12/13 to the target’s RESET, MOSI, MISO and SCK, add VCC and GND, then press Connect programmer. Or explore with the sample MCU."
            action={<button type="button" className={BTN} onClick={onSample}><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />Load sample MCU</button>}
          />
        </div>
      ) : (
        <>
          {!hasFuseLayout(chip) && <p className="border-b border-slate-800 px-3 py-1.5 text-xs text-amber-200">No full bit table for {chip.name}: only the bits from the chip list are named. Check the datasheet.</p>}
          <WarningList {...warnings} />
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 px-3 py-2">{actions}</div>
          <div className="grid grid-cols-1 gap-x-px @4xl:grid-cols-2">
            {fuseBytesFor(chip).map(([id, label]) => (
              <FuseByte key={id} chip={chip} id={id} label={label} current={fuses[id]} draft={draft[id]} onDraft={(v) => onDraft(id, v)} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const PAGE = 512;

export function HexBuffer({ sources }) {
  const [picked, setPicked] = useState('');
  const [page, setPage] = useState(0);
  const source = sources.find((s) => s.id === picked) || sources[0];
  if (!source) return <p className="p-4 text-xs text-slate-300">The buffer is empty. Open a .hex or .bin file, or read a memory from the chip, and its bytes show here.</p>;
  const { data, startAddress } = source.image;
  const pages = Math.ceil(data.length / PAGE);
  const at = Math.min(page, pages - 1);
  const rows = [];
  for (let off = at * PAGE; off < Math.min(data.length, (at + 1) * PAGE); off += 16) rows.push(off);
  const sum = data.reduce((a, b) => (a + b) & 0xffff, 0);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-1.5">
        <select aria-label="Buffer source" className={FIELD} value={source.id} onChange={(e) => { setPicked(e.target.value); setPage(0); }}>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span className="text-xs text-slate-300">{data.length} B, sum 0x{sum.toString(16).padStart(4, '0').toUpperCase()}</span>
        <span className="ml-auto flex items-center gap-1.5 text-xs text-slate-300">
          <button type="button" className={BTN} disabled={at === 0} onClick={() => setPage(at - 1)}>Prev</button>
          {at + 1}/{pages}
          <button type="button" className={BTN} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button>
        </span>
      </div>
      <div data-testid="avr-hexdump" className="overflow-x-auto px-3 py-1 text-xs leading-5">
        {rows.map((off) => {
          const row = Array.from(data.subarray(off, off + 16));
          return (
            <div key={off} className="flex gap-2 whitespace-pre even:bg-slate-900/50">
              <span className="text-amber-300">{(startAddress + off).toString(16).padStart(5, '0').toUpperCase()}</span>
              <span className="w-[47ch] shrink-0 text-slate-100">{row.map(hex2).join(' ')}</span>
              <span className="text-slate-300">{row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CommandLines({ commands }) {
  const [copied, setCopied] = useState('');
  const copy = async (c) => {
    try {
      await navigator.clipboard.writeText(c.command);
      setCopied(c.label);
    } catch {
      setCopied('');
    }
  };
  return (
    <div>
      <p className="border-b border-slate-800 px-3 py-1.5 text-xs text-slate-300">The same jobs in avrdude. Replace &lt;port&gt; with your serial port. This tool does not run avrdude.</p>
      <ul>
        {commands.map((c) => (
          <li key={c.label} className="border-b border-slate-800/70 px-3 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className={LABEL}>{c.label}</span>
              <button type="button" className={BTN} onClick={() => copy(c)} aria-label={`Copy ${c.label} command`}>
                <Copy className="h-3 w-3" aria-hidden="true" />{copied === c.label ? 'Copied' : 'Copy'}
              </button>
            </div>
            <code className="block break-all text-xs text-slate-100">{c.command}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TONE = { info: 'text-slate-100', ok: 'text-emerald-300', error: 'text-rose-300' };

export function LogView({ entries }) {
  if (!entries.length) return <p className="p-4 text-xs text-slate-300">Nothing yet. Every step the programmer takes is listed here.</p>;
  return (
    <ol data-testid="avr-log" className="px-3 py-1">
      {entries.map((e) => (
        <li key={e.n} className="flex gap-2 border-b border-slate-800/60 py-0.5 text-xs">
          <span className="shrink-0 tabular-nums text-slate-400">{e.time}</span>
          <span className={`break-words ${TONE[e.level]}`}>{e.text}</span>
        </li>
      ))}
    </ol>
  );
}
