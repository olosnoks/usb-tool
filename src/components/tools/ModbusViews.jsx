import React, { useState } from 'react';
import { AlertTriangle, Check, Pencil, Send, X } from 'lucide-react';
import { ToolbarButton } from '../common/product';
import { buildRequest, rtuToAscii } from '../../utils/modbusDriver';
import { DATA_TYPES, WORD_ORDERS, encodeValue, typeWordCount } from '../../utils/modbusTypes';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-indigo-400 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
const TYPE_NAMES = { u16: 'u16', i16: 's16', u32: 'u32', i32: 's32', f32: 'float32', f64: 'float64', ascii: 'ascii' };
const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wide text-slate-300';
const TD = 'whitespace-nowrap px-2 py-0.5';

export function hexBytes(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export function Field({ label, children }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

/** A tiny line of the last values; flat history draws a flat line. */
export function Sparkline({ values, width = 64, height = 18, className = 'text-indigo-300' }) {
  if (!values || values.length < 2) return <span className="text-slate-500">--</span>;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (width - 2) + 1;
    const y = span ? height - 1 - ((v - min) / span) * (height - 2) : height / 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" aria-hidden="true" className={`inline-block align-middle ${className}`}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Holding / input registers: one row per value, with its type and order. */
export function RegisterGrid({ rows, history, changed, selected, onSelect, onFormat, onWrite }) {
  return (
    <table className="w-full border-collapse text-xs" data-testid="mb-grid">
      <thead>
        <tr>
          <th className={TH}>Addr</th>
          <th className={`${TH} hidden @6xl:table-cell`}>Register</th>
          <th className={TH}>Name</th>
          <th className={TH}>Type</th>
          <th className={`${TH} hidden @md:table-cell`}>Order</th>
          <th className={`${TH} hidden @md:table-cell`}>Raw hex</th>
          <th className={`${TH} text-right`}>Value</th>
          <th className={`${TH} hidden @[100rem]:table-cell`}>Trend</th>
          {onWrite && <th className={TH}><span className="sr-only">Write</span></th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.address}
            onClick={() => onSelect(r.address)}
            onDoubleClick={onWrite ? () => onWrite(r) : undefined}
            aria-selected={selected === r.address}
            className={`cursor-pointer border-b border-slate-800/70 ${selected === r.address ? 'bg-indigo-500/20' : 'even:bg-slate-900/50 hover:bg-slate-800/60'}`}
          >
            <td className={TD}>
              <button type="button" onClick={() => onSelect(r.address)} className="font-bold tabular-nums text-indigo-300">{r.address}</button>
            </td>
            <td className={`${TD} hidden tabular-nums text-slate-400 @6xl:table-cell`}>{r.registerNumber}</td>
            <td className={TD} onDoubleClick={(e) => e.stopPropagation()}>
              <input
                value={r.mapped ? r.label : ''}
                placeholder={`Register ${r.address}`}
                onChange={(e) => onFormat(r.address, { label: e.target.value === `Register ${r.address}` ? '' : e.target.value })}
                aria-label={`Name of register ${r.address}`}
                className="w-24 @md:w-32 rounded border border-transparent bg-transparent px-1 py-0.5 text-slate-100 outline-none placeholder:text-slate-300 hover:border-slate-700 focus:border-indigo-400 focus:bg-slate-950 @[100rem]:w-44"
              />
            </td>
            <td className={TD} onDoubleClick={(e) => e.stopPropagation()}>
              <select value={r.type} onChange={(e) => onFormat(r.address, { type: e.target.value, ...(e.target.value === 'ascii' ? { words: 4 } : {}) })} aria-label={`Type of register ${r.address}`} className={`${FIELD} py-0 pr-0`}>
                {DATA_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}
              </select>
            </td>
            <td className={`${TD} hidden @md:table-cell`} onDoubleClick={(e) => e.stopPropagation()}>
              <select value={r.wordOrder} onChange={(e) => onFormat(r.address, { wordOrder: e.target.value })} aria-label={`Byte order of register ${r.address}`} className={`${FIELD} py-0 pr-0`}>
                {WORD_ORDERS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </td>
            <td className="hidden px-2 py-0.5 tabular-nums text-slate-300 @md:table-cell"><span className="inline-block max-w-[10ch]">{r.words.map((w) => w.toString(16).padStart(4, '0').toUpperCase()).join(' ')}</span></td>
            <td className={`${TD} text-right text-sm font-bold tabular-nums ${changed.has(r.address) ? 'bg-amber-500/15 text-amber-200' : 'text-slate-50'}`}>
              {r.display}
            </td>
            <td className={`${TD} hidden @[100rem]:table-cell`}><Sparkline values={history[r.address]} /></td>
            {onWrite && (
              <td className={`${TD} w-6`}>
                {r.type !== 'ascii' && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onWrite(r); }} aria-label={`Write register ${r.address}`} title="Write this register" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300">
                    <Pencil className="h-3 w-3" />
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Coils / discrete inputs as a lamp board, eight to a row. */
export function BitGrid({ start, bits, numberOf, selected, onSelect, onWrite }) {
  return (
    <div className="grid grid-cols-2 gap-1 p-2 @sm:grid-cols-4 @5xl:grid-cols-8" data-testid="mb-bits">
      {bits.map((on, i) => {
        const address = start + i;
        return (
          <button
            key={address}
            type="button"
            onClick={() => onSelect(address)}
            onDoubleClick={onWrite ? () => onWrite({ address, on }) : undefined}
            aria-pressed={selected === address}
            className={`flex items-center gap-2 rounded border px-2 py-1 text-left text-xs ${selected === address ? 'border-indigo-400 bg-indigo-500/20' : 'border-slate-800 bg-slate-950 hover:border-slate-600'}`}
          >
            <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full border ${on ? 'border-emerald-300 bg-emerald-400 shadow-[0_0_8px_1px] shadow-emerald-400/70' : 'border-slate-600 bg-slate-800'}`} />
            <span className="min-w-0">
              <span className="block font-bold tabular-nums text-slate-100">{address} <span className={on ? 'text-emerald-300' : 'text-slate-400'}>{on ? 'ON' : 'OFF'}</span></span>
              <span className="block tabular-nums text-slate-400">{numberOf(address)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const CRC_BADGE = {
  ok: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  bad: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
  none: 'border-slate-700 bg-slate-900 text-slate-300'
};

/** Request / response pairs, newest first. */
export function TrafficLog({ entries, ascii }) {
  if (!entries.length) return <p className="p-3 text-xs text-slate-400">No frames yet. Each request and its reply appear here with the check result.</p>;
  const check = ascii ? 'LRC' : 'CRC';
  const wire = (bytes) => bytes.wire || (ascii ? rtuToAscii(bytes).trim() : hexBytes(bytes));
  return (
    <ol data-testid="mb-traffic" className="divide-y divide-slate-800">
      {entries.map((e) => {
        const crc = !e.rx ? 'none' : e.reason === 'crc' || e.reason === 'short' ? 'bad' : 'ok';
        const fc = String(e.fc).padStart(2, '0');
        return (
          <li key={e.n} className={`px-2 py-1.5 text-xs ${e.ok ? '' : 'bg-rose-500/5'}`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="tabular-nums text-slate-400">#{e.n} {new Date(e.at).toTimeString().slice(0, 8)}</span>
              <span className="font-bold text-slate-100">ID {e.slaveId} FC{fc}</span>
              <span className={`rounded border px-1 text-[11px] font-bold ${CRC_BADGE[crc]}`}>
                {crc === 'none' ? 'NO REPLY' : crc === 'bad' ? `${check} BAD` : `${check} OK`}
              </span>
              {e.reason === 'exception' && <span className="rounded border border-amber-500/50 bg-amber-500/10 px-1 text-[11px] font-bold text-amber-300">EXCEPTION {String(e.exceptionCode).padStart(2, '0')}</span>}
              <span className="ml-auto tabular-nums text-slate-400">{e.rx ? `${e.ms.toFixed(0)} ms` : ''}</span>
            </div>
            <div className="flex gap-2"><span className="w-6 shrink-0 font-bold text-indigo-300">Tx</span><span className="break-all text-slate-200">{wire(e.tx)}</span></div>
            <div className="flex gap-2"><span className="w-6 shrink-0 font-bold text-emerald-300">Rx</span><span className="break-all text-slate-200">{e.rx ? wire(e.rx) : '--'}</span></div>
            {!e.ok && <div className="pl-8 font-bold text-rose-300">{e.message}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** The selected value: trend with min / max, and the 16 bits of its first register. */
export function RegisterDetail({ row, series }) {
  if (!row) return <p className="p-3 text-xs text-slate-400">Select a register in the grid to see its trend and bits.</p>;
  const values = series || [];
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  const show = (v) => (v === null ? '--' : Number(v.toPrecision(7)));
  return (
    <div className="space-y-3 p-3 text-xs" data-testid="mb-detail">
      <div>
        <div className={LABEL}>Address {row.address} / register {row.registerNumber}</div>
        <div className="text-sm font-bold text-slate-100">{row.label}</div>
        <div className="font-mono text-2xl font-bold tabular-nums text-indigo-300">{row.display}</div>
      </div>
      <div className="rounded border border-slate-800 bg-slate-950 p-2">
        {values.length > 1
          ? <Sparkline values={values} width={400} height={64} className="block h-16 w-full text-indigo-300" />
          : <p className="py-6 text-center text-slate-400">Poll again to draw a trend.</p>}
        <div className="mt-1 flex flex-wrap justify-between gap-2 text-slate-300">
          <span>min <b className="tabular-nums text-slate-100">{show(min)}</b></span>
          <span>max <b className="tabular-nums text-slate-100">{show(max)}</b></span>
          <span>{values.length} samples</span>
        </div>
      </div>
      <div>
        <div className={LABEL}>Bits of register {row.address}</div>
        <div className="mt-1 grid grid-cols-8 gap-1">
          {Array.from({ length: 16 }, (_, i) => 15 - i).map((bit) => {
            const on = (row.words[0] >> bit) & 1;
            return (
              <div key={bit} className={`rounded border py-0.5 text-center ${on ? 'border-indigo-400 bg-indigo-500/25 text-slate-50' : 'border-slate-800 bg-slate-950 text-slate-300'}`}>
                <div className="font-bold">{on}</div>
                <div className="text-[10px] text-slate-400">b{bit}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const WRITE_FUNCTIONS = [[5, 'FC05 single coil'], [6, 'FC06 single register'], [15, 'FC15 multiple coils'], [16, 'FC16 multiple registers']];

/** Parse the dialog fields into request() arguments; throws with a readable message. */
export function parseWrite({ fc, address, value, type = 'u16', order = 'ABCD' }) {
  const addr = Number(String(address).trim());
  if (String(address).trim() === '' || !Number.isInteger(addr) || addr < 0 || addr > 65535) throw new Error('Address must be a whole number 0-65535');
  const parts = String(value).split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) throw new Error('Enter a value');
  const bit = (p, i) => {
    const t = p.toLowerCase();
    if (['1', 'on', 'true'].includes(t)) return true;
    if (['0', 'off', 'false'].includes(t)) return false;
    throw new Error(`Value ${i + 1} ("${p}") is not 0/1`);
  };
  const number = (p, i) => {
    const n = Number(p);
    if (!Number.isFinite(n)) throw new Error(`Value ${i + 1} ("${p}") is not a number`);
    const limits = { u16: [0, 65535], i16: [-32768, 32767], u32: [0, 4294967295], i32: [-2147483648, 2147483647] }[type];
    if (limits && (!Number.isInteger(n) || n < limits[0] || n > limits[1])) throw new Error(`Value ${i + 1} ("${p}") is outside ${TYPE_NAMES[type]}`);
    return n;
  };
  if ((fc === 5 || fc === 6) && parts.length > 1) throw new Error('This function writes one value');
  if (fc === 5) return { addr, arg: bit(parts[0], 0) };
  if (fc === 15) return { addr, arg: parts.map(bit) };
  if (fc === 6) {
    const n = Number(parts[0]);
    if (!Number.isInteger(n) || n < -32768 || n > 65535) throw new Error('Value must be -32768 to 65535');
    return { addr, arg: n & 0xFFFF };
  }
  return { addr, arg: parts.flatMap((p, i) => encodeValue(number(p, i), type, order)) };
}

/** The write dialog: fields, the exact frame that will be sent, and Send. */
export function WriteDialog({ initial, slaveId, ascii, blocked, onSend, onClose, feedback }) {
  const [form, setForm] = useState({ type: 'u16', order: 'ABCD', ...initial });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  let parsed = null;
  let preview = '';
  let problem = '';
  try {
    parsed = parseWrite(form);
    const { frame } = buildRequest(slaveId, form.fc, parsed.addr, parsed.arg);
    preview = ascii ? rtuToAscii(frame).trim() : hexBytes(frame);
  } catch (err) {
    problem = err.message;
  }
  const coil = form.fc === 5 || form.fc === 15;
  const failed = feedback.includes('FAILED');
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-3" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div role="dialog" aria-label="Write to slave" className="max-h-full w-full max-w-lg overflow-auto rounded-xl border border-indigo-500/50 bg-cyber-card shadow-2xl shadow-black">
        <div className="flex items-center justify-between border-b border-slate-800 bg-indigo-500/10 px-3 py-2">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-50">Write to slave {slaveId}</h3>
          <ToolbarButton icon={X} title="Close write dialog" onClick={onClose} />
        </div>
        <div className="space-y-3 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Field label="Function">
              <select value={form.fc} onChange={(e) => set({ fc: Number(e.target.value) })} className={FIELD}>
                {WRITE_FUNCTIONS.map(([fc, name]) => <option key={fc} value={fc}>{name}</option>)}
              </select>
            </Field>
            <Field label="Address">
              <input value={form.address} onChange={(e) => set({ address: e.target.value })} className={`${FIELD} w-24`} />
            </Field>
            {form.fc === 16 && (
              <>
                <Field label="Type">
                  <select value={form.type} onChange={(e) => set({ type: e.target.value })} className={FIELD}>
                    {DATA_TYPES.filter((t) => t !== 'ascii').map((t) => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}
                  </select>
                </Field>
                <Field label="Order">
                  <select value={form.order} onChange={(e) => set({ order: e.target.value })} className={FIELD}>
                    {WORD_ORDERS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
              </>
            )}
          </div>
          <label className="block">
            <span className={LABEL}>{coil ? (form.fc === 5 ? 'State (0 or 1)' : 'Bits, e.g. 1 0 1') : form.fc === 16 ? 'Values, space or comma separated' : 'Value (16-bit)'}</span>
            <input autoFocus value={form.value} onChange={(e) => set({ value: e.target.value })} data-testid="mb-write-value" className={`${FIELD} mt-1 w-full text-base font-bold`} />
          </label>
          <div className="rounded border border-slate-800 bg-slate-950 p-2">
            <div className={LABEL}>Frame to be sent{parsed && form.fc === 16 ? ` (${parsed.arg.length} registers, ${parsed.arg.length / typeWordCount(form.type)} values)` : ''}</div>
            {problem
              ? <div className="text-xs font-bold text-amber-300">{problem}</div>
              : <div data-testid="mb-write-preview" className="break-all text-xs font-bold text-slate-100">{preview}</div>}
          </div>
          {blocked && <p className="text-xs text-amber-200">{blocked}</p>}
          {feedback && (
            <p role="status" className={`flex items-center gap-1.5 text-xs font-bold ${failed ? 'text-rose-300' : 'text-emerald-300'}`}>
              {failed ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" />}
              {feedback}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <ToolbarButton label="Close" onClick={onClose} />
            <ToolbarButton variant="primary" icon={Send} label="Send write" disabled={!!blocked || !!problem} title={blocked || problem || 'Send this frame'} onClick={() => onSend(form.fc, parsed, form)} />
          </div>
        </div>
      </div>
    </div>
  );
}
