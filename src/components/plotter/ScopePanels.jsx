import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { DataTable } from '../common/product';
import { TRACE_COLORS, fmtHz, fmtNum, fmtSeconds } from './scopeColors';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs text-slate-100 outline-none focus:border-teal-400 disabled:opacity-40';

/** One block of the control panel beside the screen. */
export function Knobs({ title, aside, children }) {
  return (
    <section className="border-b border-slate-800 px-2.5 py-2 last:border-b-0">
      <header className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-widest text-teal-300">{title}</h3>
        {aside && <span className="text-xs tabular-nums text-slate-300">{aside}</span>}
      </header>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">{children}</div>
    </section>
  );
}

export function Knob({ label, wide, children }) {
  return (
    <label className={`flex min-w-0 flex-col gap-0.5 text-xs text-slate-300 ${wide ? 'col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}

const optional = (v) => (v === '' ? undefined : Number(v));

/** Per-channel strip: enable, colour, name, value, conversion, per-division scale, position, filter. */
export function ChannelStrip({ channels, onToggle, onChange }) {
  const num = (c, key, label, placeholder, title) => (
    <input type="number" step="any" value={c.cfg[key] ?? ''} placeholder={placeholder} title={title}
      onChange={(e) => onChange(c.ch, { [key]: optional(e.target.value) })} aria-label={`${label} for ${c.label}`} className={`${FIELD} h-[22px] w-16 !py-0`} />
  );
  const columns = [
    {
      key: 'on', label: 'On', width: 34, render: (c) => (
        <button type="button" onClick={() => onToggle(c.ch)} aria-label={`Toggle ${c.label}`} aria-pressed={c.shown}
          className={c.shown ? TRACE_COLORS[c.color].text : 'text-slate-500'}>
          {c.shown ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      )
    },
    {
      key: 'color', label: 'Colour', width: 56, render: (c) => (
        <button type="button" onClick={() => onChange(c.ch, { color: (c.color + 1) % TRACE_COLORS.length })}
          aria-label={`Colour for ${c.label}: ${TRACE_COLORS[c.color].name}`} title="Next colour"
          className={`h-4 w-9 rounded-sm ${TRACE_COLORS[c.color].bg}`} />
      )
    },
    {
      key: 'name', label: 'Name', render: (c) => (
        <input value={c.cfg.name || ''} placeholder={c.defaultLabel} maxLength={24} onChange={(e) => onChange(c.ch, { name: e.target.value })}
          aria-label={`Name for channel ${c.ch}`} className={`${FIELD} h-[22px] w-24 !py-0 font-bold`} />
      )
    },
    { key: 'last', label: 'Value', align: 'right', render: (c) => <span className={`font-bold ${TRACE_COLORS[c.color].text}`}>{fmtNum(c.m?.last)}{c.cfg.unit ? ` ${c.cfg.unit}` : ''}</span> },
    { key: 'scale', label: 'Scale', render: (c) => num(c, 'scale', 'Scale', 'x1', 'Multiply every value') },
    { key: 'offset', label: 'Offset', render: (c) => num(c, 'offset', 'Offset', '+0', 'Added after the scale') },
    {
      key: 'unit', label: 'Unit', render: (c) => (
        <input value={c.cfg.unit || ''} placeholder="unit" maxLength={12} onChange={(e) => onChange(c.ch, { unit: e.target.value })} aria-label={`Unit for ${c.label}`} className={`${FIELD} h-[22px] w-12 !py-0`} />
      )
    },
    { key: 'vdiv', label: '/div', render: (c) => num(c, 'vdiv', 'Units per division', 'auto', 'Own vertical scale; blank follows the shared axis') },
    { key: 'pos', label: 'Pos', render: (c) => num(c, 'pos', 'Position in divisions', '0', 'Move the trace up or down, in divisions') },
    {
      key: 'avg', label: 'Filter', render: (c) => (
        <select value={c.cfg.avg || 0} onChange={(e) => onChange(c.ch, { avg: Number(e.target.value) || undefined })} aria-label={`Filter for ${c.label}`} className={`${FIELD} h-[22px] !py-0`}>
          <option value={0}>off</option>
          {[2, 4, 8, 16, 32, 64].map((n) => <option key={n} value={n}>avg {n}</option>)}
        </select>
      )
    }
  ];
  return <DataTable dense columns={columns} rows={channels} rowKey="ch" />;
}

export function Measurements({ channels }) {
  const cell = (key, label, format = fmtNum) => ({ key, label, align: 'right', render: (c) => format(c.m?.[key]) });
  const columns = [
    { key: 'label', label: 'Channel', render: (c) => <span className={`font-bold ${TRACE_COLORS[c.color].text}`}>{c.label}</span> },
    cell('min', 'Min'), cell('max', 'Max'), cell('vpp', 'Pk-Pk'), cell('mean', 'Mean'), cell('rms', 'RMS'),
    cell('freq', 'Freq', fmtHz), cell('period', 'Period', fmtSeconds),
    { key: 'unit', label: 'Unit', render: (c) => c.cfg.unit || '' }
  ];
  return <DataTable dense columns={columns} rows={channels} rowKey="ch" />;
}
