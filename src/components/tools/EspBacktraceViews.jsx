// Views for the ESP Backtrace decoder: cause banner, call stack, registers, stack scan,
// address lookup and notes. Display only; decoding lives in utils/espBacktrace.js.
import React, { useState } from 'react';
import { AlertTriangle, FileCode2 } from 'lucide-react';
import { DataTable, ToolbarButton } from '../common/product';
import { lookupAddress } from '../../utils/espBacktrace.js';

export const hex = (n) => (n === null || n === undefined ? '' : `0x${(n >>> 0).toString(16).padStart(8, '0')}`);
const offsetText = (s) => (s.offset ? `+0x${s.offset.toString(16)}` : '');
/** Last two path segments: enough to recognise a file; the full path is on hover. */
export const shortPath = (p) => String(p || '').split(/[\\/]/).slice(-2).join('/');

const Dim = ({ children }) => <span className="text-slate-400">{children}</span>;

function Symbol({ s, noElf }) {
  if (!s?.func) return <Dim>{noElf ? 'no ELF' : '??'}</Dim>;
  return (
    <span className="break-all">
      <span className="font-bold text-slate-100">{s.func}</span>
      <span className="text-slate-400">{offsetText(s)}</span>
    </span>
  );
}

function Location({ s }) {
  if (!s?.file) return <Dim>-</Dim>;
  return (
    <span className="break-all text-emerald-300" title={`${s.file}:${s.line}`}>
      {shortPath(s.file)}:<b>{s.line}</b>
    </span>
  );
}

/** Exception name in large type, what it means in plain words, and the key numbers. */
export function CauseBanner({ result }) {
  const c = result.cause;
  const facts = [
    ['Arch', `${result.arch}${result.chip ? ` (${result.chip})` : ''}`],
    result.core !== null && result.core !== undefined && ['Core', result.core],
    c && c.code !== null && c.code !== undefined && ['Code', c.code],
    result.faultAddress !== null && result.faultAddress !== undefined && [`Fault address (${result.faultRegister})`, hex(result.faultAddress)],
    result.reset && ['Reset reason', `${result.reset.name}${result.reset.boot ? ` / ${result.reset.boot}` : ''}`],
  ].filter(Boolean);
  const mismatch = result.notes.find((n) => n.includes('will not match'));
  return (
    <div data-testid="esp-cause" className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[11px] font-bold uppercase tracking-widest text-slate-300">Exception</span>
        <h3 className="break-all font-display text-xl font-bold tracking-wide text-rose-300">
          {c ? c.name : 'No cause printed'}
        </h3>
      </div>
      {c?.explanation && <p className="mt-0.5 text-xs leading-relaxed text-slate-100">{c.explanation}</p>}
      {result.faultHint && <p className="mt-0.5 text-xs font-bold leading-relaxed text-amber-300">{result.faultHint}</p>}
      {result.assert && (
        <p className="mt-0.5 break-all text-xs text-slate-100">
          assert at {result.assert.file}:{result.assert.line} in {result.assert.func}{result.assert.expr ? ` (${result.assert.expr})` : ''}
        </p>
      )}
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
        {facts.map(([k, v]) => (
          <div key={k} className="flex gap-1.5">
            <dt className="text-slate-400">{k}</dt>
            <dd className="break-all font-bold text-slate-100">{v}</dd>
          </div>
        ))}
      </dl>
      {mismatch && <p role="alert" className="mt-1 flex items-start gap-1.5 text-xs text-amber-300"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{mismatch}</p>}
    </div>
  );
}

export function CallStack({ frames, hasElf, selected, onSelect, corrupted }) {
  const frame = frames.find((f) => f.index === selected) || frames[0];
  const columns = [
    { key: 'index', label: '#', width: '2.5rem', render: (f) => <Dim>{f.index}</Dim> },
    {
      key: 'func',
      label: 'Function',
      render: (f) => (
        <>
          <Symbol s={f} noElf={!hasElf} />
          <span className="block @md:hidden"><Location s={f} /></span>
        </>
      ),
    },
    { key: 'file', label: 'File:line', render: (f) => <Location s={f} /> },
    { key: 'pc', label: 'Address', width: '7rem', render: (f) => <span className="whitespace-nowrap text-rose-300">{hex(f.pc)}</span> },
    { key: 'role', label: 'From', width: '6rem', render: (f) => <span className="text-slate-300">{f.role}</span> },
  ];
  return (
    <>
      {/* Narrow windows keep # and Function only; file:line moves under the name. */}
      <div className="min-h-0 flex-1 overflow-auto [&_td:nth-child(n+3)]:hidden [&_th:nth-child(n+3)]:hidden @md:[&_td:nth-child(n+3)]:table-cell @md:[&_th:nth-child(n+3)]:table-cell">
        <DataTable columns={columns} rows={frames} rowKey="index" selectedKey={frame?.index} onRowClick={(f) => onSelect(f.index)} empty="No code addresses in this crash text." />
        {corrupted && <p className="border-t border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">Backtrace CORRUPTED: the chip could not walk the stack past the last frame shown.</p>}
      </div>
      {frame && (
        <dl data-testid="esp-frame-detail" className="grid shrink-0 grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 border-t border-slate-700 bg-slate-950 px-3 py-2 text-xs">
          <dt className="text-slate-400">Frame {frame.index}</dt>
          <dd className="break-all text-slate-100">{frame.func ? `${frame.func}${offsetText(frame)}` : 'no function at this address'}{frame.mangled ? <span className="text-slate-400"> · {frame.mangled}</span> : null}</dd>
          <dt className="text-slate-400">Source</dt>
          <dd className="break-all text-emerald-300">{frame.file ? `${frame.file}:${frame.line}` : <Dim>no line information</Dim>}</dd>
          <dt className="text-slate-400">Address</dt>
          <dd className="break-all text-slate-100">
            {hex(frame.pc)}
            {frame.lookup !== frame.pc ? <span className="text-slate-300"> → looked up {hex(frame.lookup)} ({frame.index === 0 ? 'exact PC register' : 'call site'})</span> : <span className="text-slate-400"> (looked up as printed)</span>}
          </dd>
        </dl>
      )}
    </>
  );
}

export function Registers({ registers, hasElf }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <DataTable
        dense
        rowKey="name"
        rows={registers}
        empty="No register dump in this text."
        columns={[
          { key: 'name', label: 'Register', width: '6rem', render: (r) => <b className="text-slate-300">{r.name}</b> },
          { key: 'hex', label: 'Value', width: '7rem', render: (r) => <span className="text-slate-100">{r.hex}</span> },
          {
            key: 'symbol',
            label: 'Points into code',
            render: (r) => (r.symbol
              ? <span className="flex flex-wrap gap-x-3"><Symbol s={r.symbol} noElf={!hasElf} /><Location s={r.symbol} />{r.isReturn && <Dim>return address</Dim>}</span>
              : null),
          },
        ]}
      />
    </div>
  );
}

export function StackScan({ candidates, hasElf }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <p className="px-3 py-1.5 text-xs text-slate-300">Stack-dump code candidates (not proven frames): words from a printed stack dump that point into the ELF&apos;s code. Some may be stale or plain data.</p>
      <DataTable
        dense
        rowKey="addr"
        rows={candidates}
        empty={hasElf ? 'No stack dump in this crash, or no word in it points into code. ESP32 (Xtensa) panics print a Backtrace line instead.' : 'Load the ELF to search a stack dump for code addresses.'}
        columns={[
          { key: 'hex', label: 'Word', width: '7rem', render: (c) => <span className="text-rose-300">{c.hex}</span> },
          { key: 'func', label: 'Function', render: (c) => <Symbol s={c} /> },
          { key: 'file', label: 'File:line', render: (c) => <Location s={c} /> },
        ]}
      />
    </div>
  );
}

/** addr2line by hand: any address against the loaded ELF. */
export function AddressLookup({ prepared, initial = '' }) {
  const [text, setText] = useState(initial);
  const [asked, setAsked] = useState(initial);
  const hit = asked ? lookupAddress(asked, prepared) : null;
  return (
    <div className="min-h-0 flex-1 overflow-auto p-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setAsked(text); }}>
        <input
          aria-label="Address to look up"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="0x400d0104"
          spellCheck={false}
          className="w-48 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
        />
        <ToolbarButton icon={FileCode2} label="Look up" variant="ghost" onClick={() => setAsked(text)} />
      </form>
      {!hit && <p className="mt-3 text-xs text-slate-300">Type any code address, for example from a log line or a watchdog message, to get its function and file:line.</p>}
      {hit?.error && <p role="alert" className="mt-3 text-xs text-amber-300">{hit.error}</p>}
      {hit && !hit.error && (
        <dl data-testid="esp-lookup" className="mt-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-slate-400">Address</dt>
          <dd className="text-slate-100">{hit.hex}{hit.mapped && <span className="text-slate-300"> (return address, mapped to its call site)</span>}</dd>
          <dt className="text-slate-400">Function</dt>
          <dd><Symbol s={hit} /></dd>
          <dt className="text-slate-400">File:line</dt>
          <dd className="break-all text-emerald-300">{hit.file ? `${hit.file}:${hit.line}` : <Dim>-</Dim>}</dd>
          {!hit.inExec && <><dt className="text-slate-400">Note</dt><dd className="text-amber-300">This address is not inside the ELF&apos;s executable sections.</dd></>}
        </dl>
      )}
    </div>
  );
}

export function Notes({ notes }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto p-3">
      {notes.length ? (
        <ul className="list-disc space-y-1 pl-4 text-xs text-amber-200">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      ) : <p className="text-xs text-slate-300">No warnings for this crash.</p>}
    </div>
  );
}
