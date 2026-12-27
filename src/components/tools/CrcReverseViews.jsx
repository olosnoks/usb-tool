// CRC Reverse panes: catalogue table, matched-model card with C code, candidate and
// sample tables and the frame byte map. Presentation only.
import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { DataTable, Panel, Readout, ToolbarButton } from '../common/product';
import { cName, crcOf, generateC, hexOf, parseModel, revengString, wireBytes } from '../../utils/crcReverse.js';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-amber-400 disabled:opacity-60';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';

export const hexBytes = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
export const hx = (value, width) => `0x${hexOf(value, width).toUpperCase()}`;
const yn = (b) => (b ? 'true' : 'false');
const orderName = (order) => (order === 'be' ? 'big-endian' : order === 'le' ? 'little-endian' : '--');

/** Editable text fields for a catalogue-style model. */
export const fieldsOf = (m) => ({
  width: String(m.width),
  poly: hx(m.poly, m.width),
  init: hx(m.init, m.width),
  refin: !!m.refin,
  refout: !!m.refout,
  xorout: hx(m.xorout, m.width),
});

export function CopyButton({ label, text }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(String(text));
        setDone(true);
        setTimeout(() => setDone(false), 900);
      }}
      className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-slate-50"
    >
      {done ? <Check className="h-3 w-3" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />} {label}
    </button>
  );
}

export function Errors({ errors }) {
  if (!errors?.length) return null;
  return (
    <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
      {errors.map((e, i) => <div key={i}>{e}</div>)}
    </div>
  );
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Algorithm name, then `extra` (what the table is about), then the Rocksoft parameters. */
const columnsFor = (extra) => [
  { key: 'name', label: 'Algorithm', render: (r) => <span className="whitespace-nowrap font-bold">{r.name}</span> },
  extra,
  { key: 'width', label: 'Width', align: 'right' },
  { key: 'poly', label: 'Poly', render: (r) => r.poly ?? '--' },
  { key: 'init', label: 'Init', render: (r) => r.init ?? '--' },
  { key: 'refin', label: 'RefIn', render: (r) => (r.refin === undefined ? '--' : yn(r.refin)) },
  { key: 'refout', label: 'RefOut', render: (r) => (r.refout === undefined ? '--' : yn(r.refout)) },
  { key: 'xorout', label: 'XorOut', render: (r) => r.xorout ?? '--' },
];

const RESULT_COLUMNS = columnsFor({
  key: 'result',
  label: 'Result',
  render: (r) => (
    <span className="flex items-center gap-1.5 whitespace-nowrap font-bold">
      <span className={r.match ? 'text-emerald-300' : 'text-amber-300'}>{r.result}</span>
      {r.match && <span className="rounded-sm border border-emerald-500/50 px-1 text-[10px] uppercase text-emerald-300">{r.match === 'swapped' ? 'match LE' : 'match'}</span>}
    </span>
  ),
});

export function ResultTable({ rows, selectedKey, onSelect }) {
  return (
    <div data-testid="crc-results">
      <DataTable dense maxHeight={560} columns={RESULT_COLUMNS} rows={rows} rowKey="key" selectedKey={selectedKey} onRowClick={(r) => onSelect(r.key)} empty="No algorithm matches the filter." />
    </div>
  );
}

const CANDIDATE_COLUMNS = columnsFor({ key: 'order', label: 'Order', render: (r) => <span className="whitespace-nowrap">{orderName(r.order)}</span> });
CANDIDATE_COLUMNS.push({ key: 'found', label: 'Found by', render: (r) => <span className="whitespace-nowrap">{r.found}</span> });

export function CandidateTable({ candidates, selectedKey, onSelect }) {
  const rows = candidates.map((c) => ({
    key: c.key,
    name: c.label,
    width: c.width,
    ...(c.model && {
      poly: hx(c.model.poly, c.width),
      init: hx(c.model.init, c.width),
      refin: c.model.refin,
      refout: c.model.refout,
      xorout: hx(c.model.xorout, c.width),
    }),
    order: c.byteOrder,
    found: c.found,
  }));
  return (
    <div data-testid="crc-candidates">
      <DataTable dense maxHeight={240} columns={CANDIDATE_COLUMNS} rows={rows} rowKey="key" selectedKey={selectedKey} onRowClick={(r) => onSelect(r.key)} />
    </div>
  );
}

/** The message samples with their stored checksums, checked against the selected candidate. */
export function SampleTable({ samples, order, candidate, compute }) {
  const columns = [
    { key: 'line', label: 'Line', align: 'right' },
    { key: 'payload', label: 'Payload', render: (r) => <span className="break-all">{r.payload}</span> },
    { key: 'len', label: 'Len', align: 'right' },
    { key: 'stored', label: 'Stored', render: (r) => <span className="whitespace-nowrap font-bold text-amber-300">{r.stored}</span> },
    ...(candidate ? [{
      key: 'computed',
      label: 'Computed',
      render: (r) => <span className={`whitespace-nowrap font-bold ${r.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{r.computed} {r.ok ? 'OK' : 'BAD'}</span>,
    }] : []),
  ];
  const rows = samples.map((s) => {
    const row = { line: s.line, payload: hexBytes(s.payload), len: s.payload.length, stored: hexBytes(s.checksum) };
    if (!candidate) return row;
    const computed = hexBytes(wireBytes(compute(s.payload), s.checksum.length * 8, order));
    return { ...row, computed, ok: computed === row.stored };
  });
  return (
    <div data-testid="crc-samples">
      <DataTable dense maxHeight={320} columns={columns} rows={rows} rowKey="line" />
    </div>
  );
}

function Param({ label, value, onChange, width = 'w-full' }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className={LABEL}>{label}</span>
      <input value={value} readOnly={!onChange} onChange={onChange ? (e) => onChange(e.target.value) : undefined} aria-label={`Model ${label}`} spellCheck={false} className={`${FIELD} ${width}`} />
    </label>
  );
}

function Flag({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-1.5">
      <input type="checkbox" checked={checked} disabled={!onChange} onChange={onChange ? (e) => onChange(e.target.checked) : undefined} className="accent-amber-400" />
      <span className={LABEL}>{label}</span>
    </label>
  );
}

/**
 * The matched-model card: parameters (editable when onEdit is given), the value of
 * the current input, the bytes it puts on the wire and C source for the model.
 */
export function ModelCard({ title, fields, bytes, onEdit, actions, note }) {
  const [table, setTable] = useState(false);
  let model = null;
  let error = '';
  try { model = parseModel(fields); } catch (e) { error = e.message; }
  const set = onEdit ? (key) => (v) => onEdit({ ...fields, [key]: v }) : () => undefined;
  const value = model && bytes ? crcOf(bytes, model) : null;
  const named = title === 'Custom model' || title === 'Unnamed model' ? '' : title;
  const code = model ? generateC(model, { name: named, table }) : '';
  const reveng = model ? revengString(model, named) : '';
  return (
    <Panel title="Model" className="shrink-0" actions={actions}>
      <div data-testid="crc-model" className="flex min-w-0 flex-col gap-3">
        <div className="font-display text-xl font-bold tracking-wide text-slate-50">{title}</div>
        {note && <div className="text-xs text-amber-300">{note}</div>}
        <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
          <Param label="Width" value={fields.width} onChange={set('width')} />
          <Param label="Poly" value={fields.poly} onChange={set('poly')} />
          <Param label="Init" value={fields.init} onChange={set('init')} />
          <Param label="XorOut" value={fields.xorout} onChange={set('xorout')} />
        </div>
        <div className="flex flex-wrap gap-4">
          <Flag label="RefIn" checked={fields.refin} onChange={set('refin')} />
          <Flag label="RefOut" checked={fields.refout} onChange={set('refout')} />
        </div>
        <Errors errors={error ? [error] : []} />
        {value !== null && (
          <>
            <Readout label="CRC of the input" value={hx(value, model.width)} size="md" />
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <span><span className={LABEL}>On the wire, big-endian </span><b data-testid="crc-wire-be" className="text-slate-100">{hexBytes(wireBytes(value, model.width))}</b></span>
              <span><span className={LABEL}>Little-endian </span><b data-testid="crc-wire-le" className="text-slate-100">{hexBytes(wireBytes(value, model.width, 'le'))}</b></span>
            </div>
          </>
        )}
        {model && (
          <>
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className={LABEL}>RevEng parameters</span>
                <CopyButton label="Copy parameters" text={reveng} />
              </div>
              <div className="break-all rounded border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-200">{reveng}</div>
            </div>
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className={LABEL}>C code</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <ToolbarButton label="Bitwise" active={!table} onClick={() => setTable(false)} />
                  <ToolbarButton label="Table" active={table} onClick={() => setTable(true)} />
                  <CopyButton label="Copy C" text={code} />
                  <ToolbarButton icon={Download} label=".c" title="Download the C file" onClick={() => download(`${cName(named)}.c`, code)} />
                </div>
              </div>
              <pre data-testid="crc-code" className="max-h-72 overflow-auto rounded border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs leading-relaxed text-slate-200">{code}</pre>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

/** The frame as byte cells: covered range, stored checksum and bytes left out. */
export function ByteMap({ frame, start, end }) {
  return (
    <div data-testid="crc-bytemap" className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {Array.from(frame, (b, i) => {
          const look = i >= end
            ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
            : start !== undefined && i >= start
              ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
              : 'border-slate-700 bg-slate-950 text-slate-300';
          return (
            <span key={i} className={`flex w-10 flex-col items-center rounded border py-0.5 ${look}`}>
              <b className="text-sm">{hexBytes([b])}</b>
              <span className="text-[10px] text-slate-400">{i}</span>
            </span>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 text-xs text-slate-300">
        <span><span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" />covered by the checksum</span>
        <span><span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-rose-400" />stored checksum</span>
        <span><span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-slate-600" />not covered</span>
      </div>
    </div>
  );
}
