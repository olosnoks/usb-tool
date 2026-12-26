// Presentation parts of the CMSIS-DAP debugger (embedded debugger front end layout).
import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { CORTEX_REG_NAMES } from '../../../utils/cmsisDapDriver';
import { WATCH_TYPES, FRAME_REGS } from '../../../utils/cortexDebug';
import { h8, FIELD, BTN, BTN_GO, TH, LABEL, SAMPLE_REASON } from './ui';

export function Tabs({ tabs, value, onChange, label, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-slate-700 bg-slate-900 px-1">
      <div role="tablist" aria-label={label} className="flex flex-wrap">
        {tabs.map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
            className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${value === id ? 'border-violet-400 text-violet-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {text}
          </button>
        ))}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2 py-1 pr-1">{children}</div>}
    </div>
  );
}

export function PaneTitle({ children, note }) {
  return (
    <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-2 border-b border-slate-700 bg-slate-900 px-3 py-1.5">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{children}</h3>
      {note && <span className="text-xs text-slate-300">{note}</span>}
    </div>
  );
}

/** Probe and target card: DAP_Info, debug port IDs and the run state lamp. */
export function TargetCard({ info, state, pcSymbol, pc }) {
  const caps = info.capabilities || {};
  const rows = [
    ['Core', info.core], ['DPIDR', h8(info.dpidr)], ['AP IDR', info.apIdr === undefined ? '--' : h8(info.apIdr)], ['CPUID', h8(info.cpuid)],
    ['Probe', info.probe], ['Vendor', info.vendor], ['Serial', info.serial], ['Probe FW', info.firmware],
    ['Link', info.transport], ['SWD clock', info.clockHz ? `${info.clockHz / 1e6} MHz` : ''], ['Packet', info.packetSize ? `${info.packetSize} bytes` : ''],
    ['Probe can', Object.entries({ SWD: caps.swd, JTAG: caps.jtag, 'SWO UART': caps.swoUart }).filter(([, v]) => v).map(([k]) => k).join(', ')]
  ];
  const halted = state === 'halted';
  return (
    <section aria-label="Probe and target">
      <PaneTitle>Probe and target</PaneTitle>
      <div className={`flex items-center gap-2 border-b border-slate-800 px-3 py-2 ${halted ? 'bg-amber-500/10' : 'bg-emerald-500/10'}`} data-run-state={state}>
        <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${halted ? 'bg-amber-400' : 'animate-pulse-fast bg-emerald-400'}`} />
        <span className={`font-display text-lg font-bold uppercase tracking-wider ${halted ? 'text-amber-300' : 'text-emerald-300'}`}>{halted ? 'Halted' : 'Running'}</span>
        {halted && pc !== undefined && <span className="ml-auto truncate text-slate-100" title={pcSymbol}>{pcSymbol || h8(pc)}</span>}
      </div>
      <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 px-3 py-2">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-slate-300">{k}</dt>
            <dd className="truncate text-slate-100" title={String(v)}>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}

const flags = (xpsr) => ['N', 'Z', 'C', 'V'].map((f, i) => [f, (xpsr >>> (31 - i)) & 1]);

/** Core register grid. Click a value to edit it while halted. */
export function CoreRegisters({ registers, previous, halted, editable, symbolFor, onWrite }) {
  const [editing, setEditing] = useState(null); // { index, text }
  const commit = () => {
    const e = editing;
    setEditing(null);
    onWrite(e.index, e.text);
  };
  const xpsr = registers[16];
  return (
    <section aria-label="Core registers">
      <PaneTitle note={!registers.length ? 'halt to read' : !halted ? 'from the last halt' : editable ? 'click to edit' : 'read only'}>Core registers</PaneTitle>
      <div className="grid grid-cols-2 gap-px bg-slate-800">
        {CORTEX_REG_NAMES.map((name, i) => {
          const val = registers[i];
          const changed = previous[i] !== undefined && val !== undefined && previous[i] !== val;
          const symbol = val !== undefined && (i === 14 || i === 15) ? symbolFor(val) : '';
          return (
            <div key={name} data-register={name} data-changed={changed || undefined} className={`min-w-0 px-2 py-0.5 ${changed ? 'bg-amber-500/20' : 'bg-slate-950'}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="text-slate-300">{name.replace(/ \(.*\)/, '')}</span>
                {editing?.index === i ? (
                  <input autoFocus aria-label={`New value for ${name}`} value={editing.text} onChange={(e) => setEditing({ index: i, text: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }} onBlur={() => setEditing(null)}
                    className={`${FIELD} w-24 py-0`} />
                ) : (
                  <button type="button" disabled={!editable || val === undefined} onClick={() => setEditing({ index: i, text: h8(val) })}
                    className={`font-bold tabular-nums enabled:hover:text-violet-200 ${changed ? 'text-amber-200' : halted ? 'text-slate-100' : 'text-slate-300'}`}>
                    {val === undefined ? '--' : h8(val)}
                  </button>
                )}
              </div>
              {symbol && <div className="truncate text-right text-emerald-300" title={symbol}>{symbol}</div>}
            </div>
          );
        })}
      </div>
      {xpsr !== undefined && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5">
          {flags(xpsr).map(([f, on]) => (
            <span key={f} className={`rounded border px-1.5 font-bold ${on ? 'border-violet-400 bg-violet-500/30 text-violet-100' : 'border-slate-700 text-slate-300'}`}>{f}={on}</span>
          ))}
          <span className="text-slate-300">{(xpsr & 0x1ff) ? `in exception ${xpsr & 0x1ff}${(xpsr & 0x1ff) === 3 ? ' (HardFault)' : ''}` : 'thread mode'}</span>
        </div>
      )}
    </section>
  );
}

const PAGE = 256;

/** Hex and ASCII view, 16 bytes per row, in 8, 16 or 32 bit units. */
export function MemoryView({ address, onAddress, onGo, onPage, words, previous, symbolFor, write, onWriteChange, onWrite, canWrite, writeReason }) {
  const [width, setWidth] = useState(8);
  const unit = width / 8;
  const bytesOf = (list) => list.flatMap((w) => [0, 8, 16, 24].map((s) => (w.value >>> s) & 0xff));
  const bytes = bytesOf(words);
  const old = previous.length && previous[0]?.address === words[0]?.address ? bytesOf(previous) : null;
  const rows = [];
  for (let i = 0; i < bytes.length; i += 16) rows.push(i);
  const base = words[0]?.address ?? 0;
  const hex = (at) => {
    let s = '';
    for (let k = unit - 1; k >= 0; k--) s += (bytes[at + k] ?? 0).toString(16).padStart(2, '0');
    return s.toUpperCase();
  };
  const changed = (at, n) => !!old && bytes.slice(at, at + n).some((b, k) => b !== old[at + k]);
  return (
    <div className="flex min-w-0 flex-col">
      <form className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5" onSubmit={(e) => { e.preventDefault(); onGo(); }}>
        <label className={LABEL} htmlFor="dap-mem-address">Address</label>
        <input id="dap-mem-address" data-dap-address value={address} onChange={(e) => onAddress(e.target.value)} placeholder="0x20000000 or symbol" className={`${FIELD} w-44`} />
        <button type="submit" className={BTN}><RefreshCw className="h-3.5 w-3.5" /> Read</button>
        <button type="button" className={BTN} onClick={() => onPage(-PAGE)} disabled={!words.length} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <button type="button" className={BTN} onClick={() => onPage(PAGE)} disabled={!words.length} aria-label="Next page"><ChevronRight className="h-3.5 w-3.5" /></button>
        <div role="group" aria-label="Unit width" className="ml-auto flex">
          {[8, 16, 32].map((w) => (
            <button key={w} type="button" aria-pressed={width === w} onClick={() => setWidth(w)}
              className={`border px-2 py-1 font-bold first:rounded-l last:rounded-r ${width === w ? 'border-violet-400 bg-violet-500/20 text-violet-200' : 'border-slate-600 text-slate-300'}`}>{w}-bit</button>
          ))}
        </div>
      </form>
      <div className="max-h-56 overflow-auto">
        <table className="w-full border-collapse whitespace-nowrap tabular-nums">
          <thead><tr><th className={TH}>Address</th><th className={TH}>Hex (little endian)</th><th className={TH}>ASCII</th><th className={TH}>Symbol</th></tr></thead>
          <tbody>
            {rows.map((at) => (
              <tr key={at} className="even:bg-slate-900/50">
                <td className="px-2 text-violet-300">{h8(base + at)}</td>
                <td className="px-2">
                  {Array.from({ length: 16 / unit }, (_, u) => at + u * unit).map((o) => (
                    <button key={o} type="button" title={`${h8(base + o)}: use as write address`} onClick={() => onWriteChange({ ...write, address: h8((base + o) & ~3) })}
                      className={`px-[3px] hover:bg-violet-500/30 ${(o - at) === 8 ? 'ml-2' : ''} ${changed(o, unit) ? 'bg-amber-500/30 font-bold text-amber-200' : hex(o).replace(/0/g, '') ? 'text-slate-100' : 'text-slate-400'}`}>
                      {hex(o)}
                    </button>
                  ))}
                </td>
                <td className="border-l border-slate-800 px-2 text-emerald-300">{bytes.slice(at, at + 16).map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('')}</td>
                <td className="max-w-[10rem] truncate px-2 text-slate-300">{symbolFor(base + at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="px-3 py-6 text-center text-slate-300">Nothing read yet. Enter an address and press Read.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-2 py-1.5">
        <span className={LABEL}>Write 32-bit</span>
        <input aria-label="Write address" value={write.address} onChange={(e) => onWriteChange({ ...write, address: e.target.value })} className={`${FIELD} w-28`} />
        <input aria-label="Write value" value={write.value} onChange={(e) => onWriteChange({ ...write, value: e.target.value })} className={`${FIELD} w-28`} />
        <button type="button" className={BTN} onClick={onWrite} disabled={!canWrite} title={writeReason}>Write</button>
      </div>
    </div>
  );
}

/** Watched variables and addresses, refreshed on every halt and optionally while running. */
export function WatchView({ items, values, onAdd, onRemove, onRefresh, live, onLive, sample }) {
  const [expr, setExpr] = useState('');
  const [type, setType] = useState('u32');
  return (
    <div className="flex flex-col">
      <form className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5" onSubmit={(e) => { e.preventDefault(); if (expr.trim()) { onAdd(expr.trim(), type); setExpr(''); } }}>
        <input data-dap-watch aria-label="Watch expression" value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="symbol or 0x address" className={`${FIELD} w-52`} />
        <select aria-label="Watch type" value={type} onChange={(e) => setType(e.target.value)} className={FIELD}>
          {Object.keys(WATCH_TYPES).map((t) => <option key={t}>{t}</option>)}
        </select>
        <button type="submit" className={BTN_GO} disabled={!expr.trim()}><Plus className="h-3.5 w-3.5" /> Add watch</button>
        <button type="button" className={BTN} onClick={onRefresh} disabled={!items.length}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        <label className="ml-auto flex items-center gap-1 text-slate-200" title={sample ? SAMPLE_REASON : 'Re-read twice a second while the core runs'}>
          <input type="checkbox" checked={live} disabled={sample} onChange={(e) => onLive(e.target.checked)} className="accent-violet-500" /> live while running
        </label>
      </form>
      <div className="max-h-80 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>{['Expression', 'Address', 'Type', 'Value', 'Hex', ''].map((c) => <th key={c} className={TH}>{c}</th>)}</tr></thead>
          <tbody>
            {items.map((w) => {
              const v = values[w.id] || {};
              return (
                <tr key={w.id} className={`border-b border-slate-800 ${v.changed ? 'bg-amber-500/20' : ''}`}>
                  <td className="px-2 py-1 font-bold text-slate-100">{w.expr}</td>
                  <td className="px-2 text-violet-300">{v.address === undefined ? '--' : h8(v.address)}</td>
                  <td className="px-2 text-slate-300">{w.type}</td>
                  <td className={`px-2 font-bold tabular-nums ${v.error ? 'text-rose-300' : 'text-slate-100'}`}>{v.error || (v.value ?? '--')}</td>
                  <td className="px-2 text-slate-300">{v.hex || ''}</td>
                  <td className="px-2 text-right"><button type="button" aria-label={`Remove ${w.expr}`} onClick={() => onRemove(w.id)} className="text-slate-300 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!items.length && <p className="px-3 py-6 text-center text-slate-300">No watches. Add a global variable by name (load an ELF first) or a RAM address.</p>}
      </div>
    </div>
  );
}

/** Fault status registers, decoded, plus the exception frame stacked on entry. */
export function FaultView({ report, onAnalyze, canAnalyze, halted, symbolFor }) {
  const address = (name, valid) => (report?.flags.CFSR?.some((f) => f.name === valid) ? h8(report.status[name]) : 'not valid');
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5">
        <button type="button" className={BTN_GO} onClick={onAnalyze} disabled={!canAnalyze} title={canAnalyze ? undefined : 'Halt the CPU first.'}>Analyze fault</button>
        <span className="text-slate-300">{halted ? 'Reads the SCB fault registers and, inside a handler, the stacked frame.' : 'Halt the CPU to analyze.'}</span>
      </div>
      {!report ? <p className="px-3 py-6 text-center text-slate-300">No report yet. Halt in the fault handler (or set a breakpoint there), then Analyze fault.</p> : (
        <div className="grid max-h-80 gap-px overflow-auto bg-slate-800 @lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="bg-slate-950">
            {Object.entries(report.flags).map(([name, list]) => (
              <div key={name} className="border-b border-slate-800 px-3 py-1.5">
                <div className="flex gap-2"><span className="w-14 font-bold text-violet-300">{name}</span><span className="text-slate-100">{h8(report.status[name])}</span></div>
                {list.length ? list.map((f) => (
                  <div key={f.name} className="flex gap-2 pl-4"><span className={`w-28 shrink-0 font-bold ${name === 'DFSR' ? 'text-slate-100' : 'text-rose-300'}`}>{f.name}</span><span className="text-slate-300">{f.text}</span></div>
                )) : <div className="pl-4 text-slate-300">no flags set</div>}
              </div>
            ))}
            {!report.full && <p className="px-3 py-1.5 text-slate-300">This core (ARMv6-M or ARMv8-M Baseline) has no CFSR, HFSR or fault address registers.</p>}
          </div>
          <div className="bg-slate-950 px-3 py-1.5">
            {report.full && <p className="text-slate-300">BFAR <span className="text-slate-100">{address('BFAR', 'BFARVALID')}</span><br />MMFAR <span className="text-slate-100">{address('MMFAR', 'MMARVALID')}</span></p>}
            {report.frame ? (
              <>
                <p className={`mt-2 ${LABEL}`}>Stacked frame ({report.frame.stack} {h8(report.frame.sp)})</p>
                {FRAME_REGS.map((r) => (
                  <div key={r} className="flex gap-2"><span className="w-10 text-slate-300">{r}</span><span className="text-slate-100">{h8(report.frame.regs[r])}</span>
                    {(r === 'PC' || r === 'LR') && <span className="truncate text-emerald-300">{symbolFor(report.frame.regs[r])}</span>}</div>
                ))}
                <p className="mt-1 text-slate-300">Correct when halted at handler entry, before the handler pushes anything.</p>
              </>
            ) : <p className="mt-2 text-slate-300">LR is not an EXC_RETURN value, so no stacked frame is shown.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
