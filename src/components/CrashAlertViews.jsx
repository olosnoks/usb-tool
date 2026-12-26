/** Presentational parts of Crash & Panic Alerts: annunciator tiles and the detail panes. */
import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, Plus, Trash2 } from 'lucide-react';
import { DataTable, ToolbarButton } from './common/product';
import { CUSTOM_ID, SIGNATURES, incidentText } from '../utils/alertsEngine';
import { hasDecode } from '../utils/alertsDecode';

export const TILES = [...SIGNATURES, { id: CUSTOM_ID, label: 'Custom rule', hint: 'Your own patterns' }];
export const sigLabel = (id) => TILES.find((t) => t.id === id)?.label || id;

export function formatTime(inc) {
  if (inc.t === null) return `line ${inc.line}`;
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  if (inc.source === 'sample') return `T+${pad(Math.floor(inc.t / 60000))}:${pad(Math.floor(inc.t / 1000) % 60)}.${pad(inc.t % 1000, 3)}`;
  const d = new Date(inc.t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

const TILE_LOOK = {
  alarm: 'border-rose-400 bg-rose-500/20 text-slate-50 shadow-[0_0_24px_-4px] shadow-rose-500/80',
  latched: 'border-amber-400/70 bg-amber-500/20 text-amber-200',
  clear: 'border-slate-700 bg-slate-950 text-slate-300',
  off: 'border-dashed border-slate-800 bg-slate-950/40 text-slate-400'
};

/** One annunciator window: flashes until acknowledged, then stays lit until cleared. */
export function AlarmTile({ label, hint, state, count, last, selected, onClick, testId }) {
  const word = { alarm: 'ALARM', latched: 'ACKED', clear: 'CLEAR', off: 'OFF' }[state];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
      data-state={state}
      className={`relative isolate flex min-h-[52px] min-w-0 flex-col justify-between overflow-hidden rounded-md border-2 px-2 py-1 text-left transition ${TILE_LOOK[state]} ${selected ? 'outline outline-2 outline-offset-1 outline-slate-100' : ''}`}
    >
      {state === 'alarm' && <span aria-hidden="true" className="absolute inset-0 -z-10 animate-pulse bg-rose-500/50" />}
      <span className="flex items-start justify-between gap-1">
        <span className="text-xs font-bold uppercase leading-tight tracking-wide">{label}</span>
        <span className="font-display text-xl font-bold leading-none tabular-nums">{count}</span>
      </span>
      <span className="flex items-end justify-between gap-1 text-xs">
        <span className="truncate">{last || hint}</span>
        <span className="text-[10px] font-bold tracking-widest">{word}</span>
      </span>
    </button>
  );
}

export function IncidentList({ rows, decoded, selectedId, onSelect, onAck }) {
  return (
    <DataTable
      dense
      rowKey="id"
      selectedKey={selectedId}
      onRowClick={(r) => onSelect(r.id)}
      rows={rows}
      empty="No incident matches this tile."
      columns={[
        { key: 'time', label: 'Time', width: '7rem', render: (r) => <span className="whitespace-nowrap tabular-nums">{formatTime(r)}</span> },
        {
          key: 'sig', label: 'Alarm', render: (r) => (
            <span className="block min-w-0">
              <span className={`block font-bold uppercase ${r.acked ? 'text-amber-200' : 'text-rose-300'}`}>{sigLabel(r.sigId)}</span>
              <span className="block break-words text-slate-300">{decoded.get(r.id)?.cause || r.signature}</span>
            </span>
          )
        },
        {
          key: 'ack', label: 'State', align: 'right', width: '5rem', render: (r) => (r.acked
            ? <span className="text-slate-300">{r.source === 'file' ? 'file' : 'acked'}</span>
            : (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onAck(r.id); }}
                className="rounded border border-rose-500/60 bg-rose-500/15 px-2 py-0.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
              >
                ACK
              </button>
            ))
        }
      ]}
    />
  );
}

export function ContextView({ incident, copied, onCopy, onSave }) {
  const lines = [...incident.before.map((t) => [t, false]), [incident.trigger, true], ...incident.after.map((t) => [t, false])];
  const first = incident.line - incident.before.length;
  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-2 py-1.5">
        <span className="mr-auto text-xs text-slate-300">{incident.before.length} before, {incident.after.length} after. Matched <span className="text-rose-300">{incident.signature}</span></span>
        <ToolbarButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy dump'} onClick={() => onCopy(incidentText(incident))} />
        <ToolbarButton icon={Download} label="Save dump" onClick={() => onSave(incident)} />
      </div>
      <ol data-testid="alerts-context" className="min-w-0 py-1 text-xs leading-5">
        {lines.map(([text, hit], i) => (
          <li key={i} className={`flex gap-2 px-2 ${hit ? 'bg-rose-500/20 text-rose-100' : 'text-slate-100'}`}>
            <span className="w-8 shrink-0 select-none text-right tabular-nums text-slate-400">{first + i}</span>
            <span className="min-w-0 whitespace-pre-wrap break-all">{text || ' '}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const Fact = ({ label, children }) => (
  <div className="grid grid-cols-[7rem_1fr] gap-2 border-b border-slate-800/70 px-3 py-1">
    <dt className="text-slate-400">{label}</dt>
    <dd className="min-w-0 break-words text-slate-100">{children}</dd>
  </div>
);

export function DecodeView({ decode, symbolSource, onLoadElf, onCopy, copied }) {
  return (
    <div data-testid="alerts-decode" className="flex min-w-0 flex-col gap-2 py-1">
      <div className="flex flex-wrap items-center gap-2 px-3 py-1">
        <span className="mr-auto text-xs text-slate-300">Function names: <span className="text-slate-100">{symbolSource || 'none, load your .elf'}</span></span>
        <ToolbarButton icon={FileCode2} label="Load ELF" onClick={onLoadElf} />
      </div>
      {!hasDecode(decode) && <p className="px-3 py-3 text-slate-300">Nothing to decode: this dump carries no cause, registers or addresses. See the Context tab.</p>}
      <dl>
        {decode.cause && <Fact label="Cause"><span className="font-bold text-rose-300">{decode.cause}</span>{decode.core !== null && ` on core ${decode.core}`}</Fact>}
        {decode.explanation && <Fact label="Meaning">{decode.explanation}</Fact>}
        {decode.resetReason && <Fact label="Reset reason">{decode.resetReason}</Fact>}
        {decode.notes.map((n) => <Fact key={n} label="Note"><span className="text-amber-200">{n}</span></Fact>)}
      </dl>
      {decode.frames.length > 0 && (
        <DataTable
          dense
          rowKey={(_, i) => i}
          rows={decode.frames}
          columns={[
            { key: 'n', label: 'Frame', width: '4rem', render: (_, i) => `#${i}` },
            { key: 'pc', label: 'PC' },
            { key: 'symbol', label: 'Function', render: (f) => (f.symbol ? <span className="font-bold text-slate-50">{f.symbol}</span> : <span className="text-slate-400">not resolved</span>) },
            { key: 'sp', label: 'SP', render: (f) => f.sp || '' }
          ]}
        />
      )}
      {decode.symbolic.length > 0 && (
        <ul className="border-b border-slate-800 px-3 py-1 text-slate-100">{decode.symbolic.map((s) => <li key={s}>{s}</li>)}</ul>
      )}
      {decode.registers.length > 0 && (
        <div className="grid grid-cols-2 gap-x-4 px-3 py-1 @lg:grid-cols-3">
          {decode.registers.map((r) => (
            <div key={r.name} className="flex min-w-0 flex-wrap items-baseline gap-x-2 border-b border-slate-800/70 py-0.5">
              <span className="w-20 text-slate-400">{r.name}</span>
              <span className="tabular-nums text-slate-100">{r.value}</span>
              {r.symbol && <span className="truncate text-rose-300">{r.symbol}</span>}
            </div>
          ))}
        </div>
      )}
      {decode.command && (
        <div className="mx-3 flex flex-col gap-1 rounded border border-slate-800 bg-slate-950 p-2">
          <span className="text-slate-400">For file and line numbers, run this against your build:</span>
          <code className="break-all text-slate-100">{decode.command}</code>
          <span><ToolbarButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy command'} onClick={() => onCopy(decode.command)} /></span>
        </div>
      )}
    </div>
  );
}

const Box = ({ checked, onChange, label }) => (
  <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} className="h-4 w-4 accent-current text-rose-400" />
);

export function RulesView({ rules, onSignature, onCustom, onAdd, onRemove, onReset, warning }) {
  const [text, setText] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (onAdd(text.trim())) setText('');
  };
  const rows = [
    ...SIGNATURES.map((s) => ({ key: s.id, name: s.label, patterns: s.patterns, opts: rules.signatures[s.id] })),
    ...rules.custom.map((c) => ({ key: `custom:${c.pattern}`, name: 'Custom', patterns: [c.pattern], opts: c, custom: true }))
  ];
  const set = (row, patch) => (row.custom ? onCustom(row.patterns[0], patch) : onSignature(row.key, patch));
  return (
    <div className="flex min-w-0 flex-col">
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="New custom pattern"
          placeholder="+ text or /regex/i"
          className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none focus:border-rose-400"
        />
        <button type="submit" className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-bold uppercase text-slate-100 hover:bg-slate-800">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add rule
        </button>
        <button type="button" onClick={onReset} className="rounded-md px-2 py-1 text-xs text-slate-300 underline hover:text-slate-50">Restore defaults</button>
      </form>
      {warning && <p role="alert" className="px-3 py-1 text-amber-300">{warning}</p>}
      <DataTable
        dense
        rowKey="key"
        rows={rows}
        columns={[
          { key: 'armed', label: 'Armed', width: '3.5rem', render: (r) => (r.custom ? <span className="text-slate-300">on</span> : <Box checked={r.opts.armed} onChange={(v) => set(r, { armed: v })} label={`Arm ${r.name}`} />) },
          {
            key: 'name', label: 'Signature', render: (r) => (
              <span className="block min-w-0">
                <span className="block font-bold text-slate-100">{r.name}</span>
                <span className="block break-all text-slate-300">{r.patterns.join('  |  ')}</span>
              </span>
            )
          },
          { key: 'sound', label: 'Sound', width: '3.5rem', render: (r) => <Box checked={r.opts.sound} onChange={(v) => set(r, { sound: v })} label={`Sound for ${r.name} ${r.custom ? r.patterns[0] : ''}`.trim()} /> },
          { key: 'pause', label: 'Pause', width: '3.5rem', render: (r) => <Box checked={r.opts.pause} onChange={(v) => set(r, { pause: v })} label={`Pause for ${r.name} ${r.custom ? r.patterns[0] : ''}`.trim()} /> },
          {
            key: 'del', label: '', width: '2.5rem', render: (r) => r.custom && (
              <button type="button" onClick={() => onRemove(r.patterns[0])} aria-label={`Remove rule ${r.patterns[0]}`} className="text-slate-300 hover:text-rose-300">
                <Trash2 className="h-4 w-4" />
              </button>
            )
          }
        ]}
      />
    </div>
  );
}
