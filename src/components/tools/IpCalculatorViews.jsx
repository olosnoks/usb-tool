import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { DataTable } from '../common/product';
import { binaryView } from '../../utils/ipcalc.js';

// Pieces of the subnet planner that the product kit has no equivalent for.

export const copyText = (t) => navigator.clipboard?.writeText(String(t));

export const FIELD = 'min-h-[28px] rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

/** A count that may be a BigInt: grouped, or "2^n" once it stops being readable. */
export function formatCount(n) {
  const b = BigInt(n);
  if (b > 10n ** 15n) {
    const log = b.toString(2).length - 1;
    if (b === 1n << BigInt(log)) return `2^${log}`;
  }
  return b.toLocaleString('en-US');
}

export function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={() => { copyText(value); setCopied(true); setTimeout(() => setCopied(false), 1000); }}
      className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-amber-300"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export const ErrorLine = ({ children }) => (
  <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{children}</div>
);

/** A heading rule that separates regions without boxing them. */
export function Section({ title, aside, children }) {
  return (
    <section className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 pb-1">
        <h3 className={LABEL}>{title}</h3>
        {aside && <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-slate-400">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** The results sheet: large values in a ruled grid, one copy button each. */
export function ReadoutSheet({ items }) {
  return (
    <dl className="grid shrink-0 grid-cols-1 gap-px overflow-hidden rounded-md border border-slate-800 bg-slate-800 @sm:grid-cols-2 @lg:grid-cols-4">
      {items.map(({ label, value, accent, long }) => (
        <div key={label} className={`min-w-0 bg-slate-950 px-3 py-2 ${long ? '@sm:col-span-2' : ''}`}>
          <dt className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
            {label}
            <CopyButton value={value} label={label} />
          </dt>
          <dd className={`break-all font-bold tabular-nums leading-tight ${String(value).length > 18 ? 'text-base' : 'text-2xl'} ${accent ? 'text-amber-300' : 'text-slate-100'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Every bit of the address, network bits amber and host bits sky. Click a bit to end the prefix there. */
export function BitView({ report, onPrefix }) {
  const bits = report.version === 4 ? 32 : 128;
  const size = report.version === 4 ? 8 : 16;
  const all = binaryView(report.address, bits).network.split(report.version === 4 ? '.' : ':');
  const text = binaryView(report.address, report.prefix);
  const sep = report.version === 4 ? '.' : ':';
  const joiner = text.network && text.host && report.prefix % size === 0 ? sep : '';
  const octetText = report.address.split('.');
  return (
    <div>
      <div
        className={`grid gap-x-3 gap-y-2 ${report.version === 4 ? 'grid-cols-2 @md:grid-cols-4' : 'grid-cols-1 @sm:grid-cols-2 @xl:grid-cols-4'}`}
        aria-label={`Binary view: ${text.network}${joiner}${text.host}`}
      >
        {all.map((group, g) => (
          <div key={g} className="min-w-0">
            <div className="flex">
              {group.split('').map((bit, i) => {
                const index = g * size + i;
                const network = index < report.prefix;
                return (
                  <button
                    type="button"
                    key={i}
                    data-bit={network ? 'network' : 'host'}
                    title={`End the prefix after bit ${index + 1} (/${index + 1})`}
                    onClick={() => onPrefix(index + 1)}
                    className={`h-6 min-w-0 flex-1 border-y border-r text-center text-xs font-bold first:border-l ${
                      network ? 'border-amber-500/50 bg-amber-500/20 text-amber-200' : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                    } ${index === report.prefix - 1 ? 'border-r-2 border-r-slate-50' : ''}`}
                  >
                    {bit}
                  </button>
                );
              })}
            </div>
            <div className="mt-0.5 text-center text-xs text-slate-400">
              {report.version === 4 ? octetText[g] : parseInt(group, 2).toString(16).padStart(4, '0')}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-200"><span className="h-3 w-3 rounded-sm bg-amber-500/60" />{report.prefix} network bits</span>
        <span className="inline-flex items-center gap-1.5 text-xs text-sky-200"><span className="h-3 w-3 rounded-sm bg-sky-500/50" />{bits - report.prefix} host bits</span>
        <input
          type="range"
          min="0"
          max={bits}
          value={report.prefix}
          aria-label="Prefix length slider"
          onChange={(e) => onPrefix(Number(e.target.value))}
          className="min-w-[10rem] flex-1 accent-amber-400"
        />
      </div>
    </div>
  );
}

const TONES = {
  used: 'bg-amber-400/80', alt: 'bg-amber-600/70', other: 'bg-sky-400/70', free: 'bg-slate-800',
};

/**
 * Blocks drawn to scale on a common axis [start, start + size).
 * segments: [{ start, size, tone, title, label }] with BigInt positions.
 */
export function SpaceBar({ start, size, segments, label }) {
  const pct = (n) => Number((n * 1000000n) / size) / 10000;
  return (
    <div role="img" aria-label={label} className="relative h-8 w-full shrink-0 overflow-hidden rounded-md border border-slate-700 bg-slate-950">
      {segments.map((s, i) => (
        <div
          key={i}
          data-segment={s.tone}
          title={s.title}
          style={{ left: `${pct(s.start - start)}%`, width: `${pct(s.size)}%` }}
          className={`absolute inset-y-0 flex items-center justify-center overflow-hidden border-r border-slate-950 text-xs font-bold ${TONES[s.tone] || TONES.used} ${s.tone === 'free' ? 'text-slate-300' : 'text-slate-950'}`}
        >
          {s.label && pct(s.size) >= 7 ? <span className="truncate px-1">{s.label}</span> : null}
        </div>
      ))}
    </div>
  );
}

/** Address blocks as a table. `lead` columns come before the block columns. */
export function BlockTable({ rows, lead = [], trail = [] }) {
  const v4 = rows.every((r) => r.version === 4);
  const columns = [
    ...lead,
    { key: 'cidr', label: 'Subnet', render: (r) => <span className="whitespace-nowrap font-bold text-amber-200">{r.cidr}</span> },
    { key: 'first', label: v4 ? 'First host' : 'First address' },
    { key: 'last', label: v4 ? 'Last host' : 'Last address' },
    ...(v4 ? [{ key: 'broadcast', label: 'Broadcast' }] : []),
    { key: 'hosts', label: v4 ? 'Hosts' : 'Addresses', align: 'right', render: (r) => formatCount(r.hosts) },
    ...trail,
    { key: 'copy', label: '', width: 32, render: (r) => <CopyButton value={r.cidr} label={r.cidr} /> },
  ];
  return <DataTable dense columns={columns} rows={rows} rowKey="cidr" />;
}
