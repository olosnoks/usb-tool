import React from 'react';
import { ToolbarButton } from '../../common/product';
import { spiOpcode } from '../../../utils/busExplorerScript';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-400 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';
export const HEADING = 'text-xs font-bold uppercase tracking-wider text-slate-200';

export const hx = (v, w = 2) => v.toString(16).padStart(w, '0').toUpperCase();
export const hexLine = (bytes, max = 24) => {
  const list = Array.from(bytes || []);
  return list.slice(0, max).map((b) => hx(b)).join(' ') + (list.length > max ? ` … (+${list.length - max})` : '');
};
const printable = (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.');

export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A section title with its controls on the right. */
export function PaneHead({ title, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
      <h3 className={HEADING}>{title}</h3>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

export function TabStrip({ tabs, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="flex shrink-0 flex-wrap gap-1 border-b border-slate-700">
      {tabs.map(([key, text]) => (
        <button
          key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={`-mb-px border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-wide ${value === key ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Progress({ value, label, onCancel }) {
  return (
    <div className="flex shrink-0 items-center gap-2" data-testid="bus-progress">
      <span className="text-xs text-slate-200">{label}</span>
      <div role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full bg-sky-400" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-slate-100">{Math.round(value * 100)}%</span>
      {onCancel && <ToolbarButton variant="danger" label="Cancel" onClick={onCancel} />}
    </div>
  );
}

/** The classic i2cdetect grid: 8 rows of 16, found addresses lit. */
export function AddressGrid({ found, selected, onSelect, nameOf, probing }) {
  const cols = Array.from({ length: 16 }, (_, i) => i);
  return (
    <table className="w-full table-fixed border-collapse text-center text-xs" data-testid="bus-grid">
      <thead>
        <tr className="text-slate-400">
          <th className="w-8 py-0.5 text-left font-bold"><span className="sr-only">Row</span></th>
          {cols.map((c) => <th key={c} className="py-0.5 font-bold">{c.toString(16).toUpperCase()}</th>)}
        </tr>
      </thead>
      <tbody>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
          <tr key={row}>
            <th className="border-r border-slate-700 text-left font-bold text-slate-400">{row}0</th>
            {cols.map((col) => {
              const addr = (row << 4) | col;
              if (addr < 0x08 || addr > 0x77) return <td key={col} className="p-px text-slate-600" title="Reserved address">·</td>;
              const hit = found.includes(addr);
              const look = selected === addr && hit
                ? 'bg-sky-400 font-bold text-slate-950 shadow-[0_0_10px] shadow-sky-500/70'
                : hit ? 'border border-sky-400/70 bg-sky-500/20 font-bold text-sky-200 hover:bg-sky-500/40'
                  : probing === addr ? 'bg-amber-500/40 text-slate-50' : 'text-slate-500';
              return (
                <td key={col} className="p-px">
                  <button
                    type="button" disabled={!hit} onClick={() => onSelect(addr)} data-addr={hx(addr)} aria-pressed={selected === addr}
                    title={hit ? `0x${hx(addr)}: ${nameOf(addr)}` : `0x${hx(addr)}: no ACK`}
                    className={`h-6 w-full rounded-sm tabular-nums ${look}`}
                  >
                    {hit ? hx(addr) : '--'}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 16-column register map. values[r] is null until read. */
export function RegisterMap({ values, changed, selected, onSelect }) {
  const rows = [];
  for (let r = 0; r < 16; r++) {
    if (values.slice(r * 16, r * 16 + 16).some((v) => v !== null)) rows.push(r);
  }
  if (!rows.length) {
    return <p className="rounded border border-dashed border-slate-700 px-3 py-6 text-center text-slate-300">No registers read yet. Set a start and length, then press <b className="text-slate-100">Read registers</b>.</p>;
  }
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse whitespace-nowrap text-xs tabular-nums" data-testid="bus-regmap">
        <thead>
          <tr className="border-b border-slate-700 text-slate-400">
            <th className="pr-2 text-left font-bold">Reg</th>
            {Array.from({ length: 16 }, (_, i) => <th key={i} className="px-0.5 text-center font-bold">{hx(i)}</th>)}
            <th className="hidden pl-2 text-left font-bold @[72rem]:table-cell">ASCII</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r} className="even:bg-slate-900/60">
              <th className="pr-2 text-left font-bold text-sky-300">{hx(r * 16)}</th>
              {Array.from({ length: 16 }, (_, c) => {
                const reg = r * 16 + c;
                const v = values[reg];
                if (v === null) return <td key={c} className="px-0.5 text-center text-slate-600">··</td>;
                const look = selected === reg ? 'bg-sky-400 text-slate-950'
                  : changed.has(reg) ? 'bg-amber-400/30 text-amber-200 ring-1 ring-inset ring-amber-400'
                    : v === 0 || v === 0xff ? 'text-slate-400 hover:bg-slate-700' : 'text-slate-100 hover:bg-slate-700';
                return (
                  <td key={c} className="px-px text-center">
                    <button type="button" data-reg={hx(reg)} data-changed={changed.has(reg) || undefined} onClick={() => onSelect(reg)} className={`w-full rounded-sm px-0.5 py-px font-bold ${look}`}>{hx(v)}</button>
                  </td>
                );
              })}
              <td className="hidden pl-2 text-slate-300 @[72rem]:table-cell">{values.slice(r * 16, r * 16 + 16).map((v) => (v === null ? ' ' : printable(v))).join('')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Paged hex + ASCII view of a dump. */
export function HexDump({ data, offset, onOffset }) {
  const PAGE = 256;
  const last = Math.max(0, Math.floor((data.length - 1) / PAGE) * PAGE);
  const at = Math.min(offset, last);
  const lines = [];
  for (let o = at; o < Math.min(at + PAGE, data.length); o += 16) lines.push([o, Array.from(data.subarray(o, o + 16))]);
  return (
    <div className="min-w-0" data-testid="bus-hexdump">
      <div className="flex flex-wrap items-center gap-1.5 pb-1 text-xs text-slate-300">
        <ToolbarButton label="Prev" disabled={at === 0} onClick={() => onOffset(at - PAGE)} />
        <ToolbarButton label="Next" disabled={at >= last} onClick={() => onOffset(at + PAGE)} />
        <span className="tabular-nums">0x{hx(at, 6)} of 0x{hx(data.length, 6)} ({data.length.toLocaleString('en-US')} bytes)</span>
      </div>
      <div className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-1.5">
        {lines.map(([o, bytes]) => (
          <div key={o} className="flex gap-3 whitespace-pre text-xs leading-5 tabular-nums">
            <span className="text-sky-300">{hx(o, 6)}</span>
            <span className="text-slate-100">{bytes.map((b) => hx(b)).join(' ').padEnd(47, ' ')}</span>
            <span className="text-slate-400">{bytes.map(printable).join('')}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** MOSI over MISO, one column per clocked byte, like analyser lanes. */
export function SpiLanes({ tx, rx }) {
  const n = Math.max(tx.length, rx.length);
  if (!n) return <p className="rounded border border-dashed border-slate-700 px-3 py-4 text-center text-slate-300">No exchange yet. MOSI and MISO bytes line up here.</p>;
  const shown = Math.min(n, 64);
  const op = spiOpcode(tx[0]);
  const cell = 'border-l border-slate-800 px-1.5 py-1 text-center font-bold';
  return (
    <div className="min-w-0" data-testid="bus-lanes">
      <div className="overflow-x-auto rounded border border-slate-800 bg-slate-950">
        <table className="border-collapse whitespace-nowrap text-xs tabular-nums">
          <tbody>
            <tr className="text-slate-400">
              <th className="px-2 text-left font-bold">Byte</th>
              {Array.from({ length: shown }, (_, i) => <td key={i} className="border-l border-slate-800 px-1.5 text-center">{i}</td>)}
            </tr>
            <tr className="border-y border-slate-800">
              <th className="px-2 text-left font-bold text-sky-300">MOSI</th>
              {Array.from({ length: shown }, (_, i) => <td key={i} className={`${cell} ${i === 0 ? 'bg-sky-500/20 text-sky-200' : 'text-slate-100'}`}>{tx[i] === undefined ? '' : hx(tx[i])}</td>)}
            </tr>
            <tr>
              <th className="px-2 text-left font-bold text-emerald-300">MISO</th>
              {Array.from({ length: shown }, (_, i) => <td key={i} className={`${cell} text-emerald-200`}>{rx[i] === undefined ? '' : hx(rx[i])}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="pt-1 text-xs text-slate-300">
        {op ? <>Opcode <b className="text-slate-100">{hx(tx[0])}</b>: {op.name}</> : 'Not a 25-series opcode'}
        {n > shown && ` · first ${shown} of ${n} bytes shown`}
      </p>
    </div>
  );
}

const time = (at) => new Date(at).toISOString().slice(11, 23);

export function logText(entries) {
  return [...entries].reverse().map((e) => [
    new Date(e.at).toISOString(), e.bus, e.op, e.target || '',
    e.tx.length ? `TX ${hexLine(e.tx, Infinity)}` : '', e.rx.length ? `RX ${hexLine(e.rx, Infinity)}` : '',
    e.ok ? 'ok' : 'ERR', e.note || ''
  ].filter(Boolean).join('  ')).join('\n');
}

/** Newest first. */
export function TransactionLog({ entries }) {
  const th = 'sticky top-0 bg-slate-900 px-2 py-0.5 text-left text-xs font-bold uppercase text-slate-300';
  const td = 'px-2 py-px align-top';
  return (
    <table className="w-full border-collapse text-xs" data-testid="bus-log">
      <thead>
        <tr>{['Time', 'Bus', 'Op', 'Target', 'TX', 'RX / result'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.n} className="border-b border-slate-800/70 even:bg-slate-900/50">
            <td className={`${td} whitespace-nowrap tabular-nums text-slate-400`}>{time(e.at)}</td>
            <td className={`${td} font-bold ${e.bus === 'SPI' ? 'text-emerald-300' : 'text-sky-300'}`}>{e.bus}</td>
            <td className={`${td} whitespace-nowrap font-bold text-slate-100`}>{e.op}</td>
            <td className={`${td} whitespace-nowrap text-slate-300`}>{e.target}</td>
            <td className={`${td} break-all text-slate-100`}>{hexLine(e.tx, 12)}</td>
            <td className={`${td} break-all ${e.ok ? 'text-slate-100' : 'text-rose-300'}`}>
              {!e.ok && <b>ERR </b>}{e.rx.length ? hexLine(e.rx, 12) : ''}{e.note ? ` ${e.note}` : ''}
            </td>
          </tr>
        ))}
        {!entries.length && <tr><td colSpan={6} className="px-2 py-3 text-center text-slate-400">Every transaction on the bus is listed here.</td></tr>}
      </tbody>
    </table>
  );
}

const WIRES = {
  i2c: [['MOSI', 'SDA'], ['CLK', 'SCL'], ['GND', 'GND (always)'], ['3V3 or 5V', 'VCC, only if the Bus Pirate powers the target'], ['VPU', 'the target voltage, so pull-ups work (v3)']],
  spi: [['MOSI', 'DI / SI'], ['MISO', 'DO / SO'], ['CLK', 'CLK / SCK'], ['CS', 'CS / SS'], ['GND', 'GND (always)'], ['3V3', 'VCC of a 3.3 V part, only if the Bus Pirate powers it']]
};

export function WiringTable({ mode }) {
  return (
    <table className="w-full border-collapse text-left text-xs" data-testid="bus-wiring">
      <thead>
        <tr className="border-b border-slate-700 text-slate-300"><th className="py-1 pr-3 font-bold uppercase">Bus Pirate pin</th><th className="py-1 font-bold uppercase">{mode === 'spi' ? 'SPI target' : 'I2C target'}</th></tr>
      </thead>
      <tbody>
        {WIRES[mode].map(([a, b]) => (
          <tr key={a} className="border-b border-slate-800"><td className="py-1 pr-3 font-bold text-sky-300">{a}</td><td className="py-1 text-slate-100">{b}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
