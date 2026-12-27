import React from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { Chip, DataTable, Readout } from '../common/product';
import {
  I2C_DEVICES,
  devicesAtAddress,
  formatAddress,
  formatAddressList,
  formatValue,
  matchIdReads,
  reservedMeaning,
  toReadByte,
  toWriteByte,
} from '../../utils/i2cAddressDb.js';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-indigo-400';
export const HEAD = 'flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 bg-slate-900/80 px-3 py-1.5';
export const TITLE = 'text-xs font-bold uppercase tracking-wider text-slate-100';
export const BOX = 'shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80';

const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');

const HATCH = 'bg-[repeating-linear-gradient(135deg,transparent_0_4px,currentColor_4px_5px)]';

function Key({ className, children }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`inline-block h-3 w-4 rounded-sm border ${className}`} />
      {children}
    </span>
  );
}

/**
 * The scanner chart: 8 rows of 16 addresses. `found` maps address -> { inUse } from the pasted
 * scan; `category` dims addresses that have no part of that type.
 */
export function AddressChart({ selected, onSelect, found, category }) {
  return (
    <div className="px-2 py-2">
      <div className="grid grid-cols-[1.75rem_repeat(16,minmax(0,1fr))] gap-px @md:gap-0.5" data-testid="i2c-chart">
        <div />
        {Array.from({ length: 16 }, (_, c) => (
          <div key={c} className="pb-0.5 text-center text-xs font-bold text-slate-400">{c.toString(16).toUpperCase()}</div>
        ))}
        {Array.from({ length: 128 }, (_, addr) => {
          const reserved = reservedMeaning(addr);
          const parts = devicesAtAddress(addr);
          const n = category ? parts.filter((d) => d.category === category).length : parts.length;
          const hit = found.get(addr);
          let look = 'border-slate-800 text-slate-400 hover:border-slate-500';
          if (n > 0) look = 'border-indigo-500/30 bg-indigo-500/10 text-slate-100 hover:border-indigo-300';
          if (reserved) look = 'border-amber-500/30 text-amber-300 hover:border-amber-300';
          if (hit) look = hit.inUse
            ? 'border-amber-300 bg-amber-400 font-bold text-slate-950'
            : 'border-indigo-300 bg-indigo-400 font-bold text-slate-950';
          if (selected === addr) look += ' z-10 outline outline-2 outline-offset-1 outline-slate-50';
          const what = reserved || `${n} ${category ? `${category} ` : ''}part${n === 1 ? '' : 's'} in database`;
          const title = `${formatAddress(addr)} - ${what}${hit ? (hit.inUse ? ' - in use by a driver' : ' - found in scan') : ''}`;
          return (
            <React.Fragment key={addr}>
              {addr % 16 === 0 && <div className="self-center text-xs font-bold text-slate-400">{hex2(addr)}</div>}
              <button
                type="button"
                onClick={() => onSelect(addr)}
                title={title}
                aria-label={title}
                aria-pressed={selected === addr}
                data-found={hit ? 'true' : undefined}
                className={`relative flex h-9 min-w-0 flex-col items-center justify-center overflow-hidden rounded border text-xs leading-none ${look}`}
              >
                {reserved && !hit && <span aria-hidden="true" className={`pointer-events-none absolute inset-0 opacity-20 ${HATCH}`} />}
                <span className="relative">{hit?.inUse ? 'UU' : hex2(addr)}</span>
                {!reserved && n > 0 && <span className={`relative mt-0.5 hidden text-[10px] @md:block ${hit ? 'text-slate-900' : 'text-indigo-300'}`}>{n}p</span>}
              </button>
            </React.Fragment>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
        <Key className="border-indigo-300 bg-indigo-400">found in scan</Key>
        <Key className="border-amber-300 bg-amber-400">UU: held by a driver</Key>
        <Key className="border-indigo-500/50 bg-indigo-500/10">has known parts (count)</Key>
        <Key className="border-slate-700">no entry</Key>
        <Key className="border-amber-500/50 bg-amber-500/20">reserved by the I2C spec</Key>
      </div>
    </div>
  );
}

/** One address: its bus bytes, the candidate parts and their ID checks. */
export function AddressInspector({ address, hit, category, reads, onRead }) {
  if (address === null) {
    return (
      <div className={`${BOX} px-4 py-8 text-center`}>
        <div className="font-display text-lg font-bold tracking-wide text-slate-100">No address selected</div>
        <p className="mt-1 text-xs text-slate-300">Click an address to see the parts that use it.</p>
      </div>
    );
  }
  const reserved = reservedMeaning(address);
  const all = devicesAtAddress(address);
  const parts = category ? all.filter((d) => d.category === category) : all;
  const matches = matchIdReads(parts, reads);
  const registers = [...new Set(parts.filter((d) => d.idCheck).map((d) => d.idCheck.reg))].sort((a, b) => a - b);
  const rank = (d) => (matches[d.id] === true ? 0 : matches[d.id] === false ? 3 : d.idCheck ? 1 : 2);
  const sorted = [...parts].sort((a, b) => rank(a) - rank(b));
  return (
    <div className={BOX} data-testid="i2c-inspector">
      <div className="grid grid-cols-3 gap-2 p-2">
        <Readout label="7-bit" value={formatAddress(address)} size="md" />
        <Readout label="Write byte" value={formatAddress(toWriteByte(address))} size="md" />
        <Readout label="Read byte" value={formatAddress(toReadByte(address))} size="md" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
        {hit && <Chip>{hit.inUse ? 'in use by a driver' : 'found in scan'}</Chip>}
        {reserved && <Chip accent="amber">reserved</Chip>}
        <span className="text-xs text-slate-300">{parts.length} candidate part{parts.length === 1 ? '' : 's'}{category ? ` in ${category}` : ''}</span>
      </div>
      {reserved && (
        <p className="flex items-start gap-1.5 border-t border-slate-800 px-3 py-2 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {reserved}
        </p>
      )}
      {!reserved && parts.length === 0 && (
        <p className="border-t border-slate-800 px-3 py-2 text-xs text-slate-300">
          No {category ? `${category} ` : ''}part in this database uses this address.
        </p>
      )}
      {registers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 bg-indigo-500/5 px-3 py-2">
          <span className={TITLE}>ID match</span>
          {registers.map((reg) => (
            <label key={reg} className="flex items-center gap-1 text-xs text-slate-300">
              reg {formatAddress(reg)} read
              <input
                value={reads[reg] || ''}
                onChange={(e) => onRead(reg, e.target.value)}
                placeholder="0x??"
                aria-label={`Value read from register ${formatAddress(reg)}`}
                className={`w-20 ${FIELD}`}
              />
            </label>
          ))}
        </div>
      )}
      <ul>
        {sorted.map((d) => (
          <li key={d.id} className={`border-t border-slate-800 px-3 py-1.5 ${matches[d.id] === true ? 'bg-emerald-500/10' : ''} ${matches[d.id] === false ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-sm font-bold text-slate-50">{d.part}</span>
              {d.idCheck ? (
                <span className="flex items-center gap-1 text-xs text-slate-300">
                  {matches[d.id] === true && <Check className="h-3.5 w-3.5 text-emerald-300" aria-label="matches" />}
                  {matches[d.id] === false && <X className="h-3.5 w-3.5 text-rose-300" aria-label="does not match" />}
                  reg <b className="text-indigo-300">{formatAddress(d.idCheck.reg)}</b> = <b className="text-emerald-300">{formatValue(d.idCheck.expect, d.idCheck.width)}</b>
                </span>
              ) : <span className="text-xs text-slate-400">no ID register listed</span>}
            </div>
            <div className="text-xs text-slate-300">{d.func}</div>
            <div className="text-xs text-slate-400">
              {d.mfr} · {d.category} · address from {d.src === 'adafruit' ? 'the Adafruit list' : 'a datasheet'}
              {d.addr.length > 1 ? ` · ${formatAddressList(d.addr)}` : ''}
            </div>
            {d.alt && <div className="text-xs text-slate-400">{d.alt}</div>}
            {d.idCheck?.note && <div className="text-xs text-slate-400">{d.idCheck.note}</div>}
            {d.note && <div className="text-xs text-amber-300">{d.note}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The parts table. */
export function PartsTable({ parts, onPick }) {
  return (
    <DataTable
      dense
      maxHeight="100%"
      rowKey="id"
      rows={parts}
      onRowClick={(d) => onPick(d.addr[0])}
      empty={`No match in ${I2C_DEVICES.length} parts.`}
      columns={[
        { key: 'part', label: 'Part', render: (d) => <span className="font-bold text-slate-50">{d.part}</span> },
        { key: 'addr', label: 'Address(es)', render: (d) => <span className="text-indigo-300">{formatAddressList(d.addr)}</span> },
        { key: 'id', label: 'ID check', render: (d) => (d.idCheck ? <span className="whitespace-nowrap text-emerald-300">{formatAddress(d.idCheck.reg)} = {formatValue(d.idCheck.expect, d.idCheck.width)}</span> : <span className="text-slate-400">-</span>) },
        { key: 'func', label: 'Function', render: (d) => <span className="hidden @3xl:inline">{d.func}</span> },
        { key: 'mfr', label: 'Maker', render: (d) => <span className="hidden @5xl:inline">{d.mfr}</span> },
        { key: 'category', label: 'Type', render: (d) => <span className="hidden @md:inline">{d.category}</span> },
      ]}
    />
  );
}

/** Seven address bits and the R/W bit, as they go out on SDA. */
export function BitStrip({ address, rw }) {
  const byte = rw ? toReadByte(address) : toWriteByte(address);
  return (
    <div className="flex items-end gap-1" aria-label={`${rw ? 'Read' : 'Write'} byte bits`}>
      <span className="w-12 pb-1.5 text-xs font-bold uppercase text-slate-300">{rw ? 'Read' : 'Write'}</span>
      {byte.toString(2).padStart(8, '0').split('').map((bit, i) => (
        <span key={i} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          <span className="text-xs text-slate-400">{i < 7 ? `A${6 - i}` : 'R/W'}</span>
          <span className={`w-full rounded border py-1 text-center text-lg font-bold ${i < 7 ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>{bit}</span>
        </span>
      ))}
      <span className="w-12 pb-1.5 text-right text-sm font-bold text-slate-100">{formatAddress(byte)}</span>
    </div>
  );
}
