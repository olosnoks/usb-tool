// Views of the ESP Partition & NVS Editor: flash map, partition grid, namespace tree,
// value table and entry inspector. State lives in EspPartitionEditorWorkbench.
import React from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Folder, KeyRound, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Panel, ToolbarButton, useAccent } from '../common/product';
import {
  flashMap, subtypesFor, subtypeName, TYPE_APP, TYPE_DATA
} from '../../utils/espNvs/partitionTable.js';
import { entryHexRows, pageCells, pageOfOffset } from '../../utils/espNvs/editor.js';
import { printableText } from '../../utils/espNvs.js';

export const MASK = '••••••••';
export const FIELD = 'min-h-[26px] rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-slate-100 focus:border-amber-400 focus:outline-none';

export const fmtHex = (n) => `0x${n.toString(16).toUpperCase()}`;
export const fmtBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(n % 1048576 ? 2 : 0)} MiB` : n >= 1024 ? `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} KiB` : `${n} B`);

const SEG = {
  boot: 'bg-slate-600 text-slate-50',
  table: 'bg-violet-500/80 text-slate-50',
  app: 'bg-sky-500/80 text-slate-950',
  data: 'bg-emerald-500/80 text-slate-950',
  gap: 'border border-dashed border-slate-600 bg-slate-950 text-slate-400'
};
const LEGEND = [['boot', 'bootloader'], ['table', 'table'], ['app', 'app'], ['data', 'data'], ['gap', 'free']];

function Lane({ label, segments, overlaps, from, to, flashSize }) {
  const span = to - from;
  const box = (s, e) => ({ left: `${(100 * (s - from)) / span}%`, width: `max(2px, ${(100 * (e - s)) / span}%)` });
  const inside = (x) => x.end > from && x.start < to;
  const clip = (x) => box(Math.max(x.start, from), Math.min(x.end, to));
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-xs text-slate-300">
        <span className="font-bold uppercase tracking-wider">{label}</span>
        <span className="tabular-nums">{fmtHex(from)} to {fmtHex(to)}</span>
      </div>
      <div className="relative h-7 overflow-hidden rounded-md border border-slate-700 bg-slate-950" role="img" aria-label={`Flash map, ${label}`}>
        {segments.filter(inside).map((s, i) => {
          const share = (Math.min(s.end, to) - Math.max(s.start, from)) / span;
          return (
            <div
              key={i}
              title={`${s.label} ${fmtHex(s.start)}-${fmtHex(s.end)} (${fmtBytes(s.end - s.start)})`}
              style={clip(s)}
              className={`absolute inset-y-0 flex items-center justify-center overflow-hidden border-r border-slate-950 text-xs font-bold ${SEG[s.kind]}`}
            >
              {share > 0.07 ? <span className="truncate px-1">{s.kind === 'boot' ? 'boot' : s.kind === 'table' ? 'table' : s.kind === 'gap' ? 'free' : s.label}</span> : null}
            </div>
          );
        })}
        {overlaps.filter(inside).map((o, i) => (
          <div key={`o${i}`} data-overlap title={`Overlap ${fmtHex(o.start)}-${fmtHex(o.end)}`} style={clip(o)} className="absolute inset-y-0 flex items-center justify-center overflow-hidden border-x-2 border-rose-200 bg-rose-600 text-xs font-bold text-slate-50">
            {(o.end - o.start) / span > 0.07 ? 'OVERLAP' : null}
          </div>
        ))}
        {flashSize && flashSize < to && flashSize > from ? (
          <div title="Past the end of flash" style={{ left: `${(100 * (flashSize - from)) / span}%`, right: 0 }} className="absolute inset-y-0 border-l-2 border-rose-400 bg-rose-500/25" />
        ) : null}
      </div>
    </div>
  );
}

/** Two to-scale lanes: the whole chip, and the first 64 KiB where the small partitions live. */
export function FlashMap({ resolved, flashSize, overlaps, gaps, onFill, stats }) {
  const map = flashMap(resolved, flashSize);
  return (
    <Panel title={`Flash map (${flashSize ? `${fmtBytes(flashSize)} chip` : `${fmtBytes(map.total)} span, chip size not set`})`} actions={stats} className="shrink-0">
      <div className="space-y-1.5">
        <Lane label="Whole flash" segments={map.segments} overlaps={overlaps} from={0} to={map.total} flashSize={flashSize} />
        {map.total > 0x10000 && <Lane label="First 64 KiB (zoom)" segments={map.segments} overlaps={overlaps} from={0} to={0x10000} />}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300">
          {LEGEND.map(([k, label]) => (
            <span key={k} className="inline-flex items-center gap-1.5"><i className={`inline-block h-2.5 w-2.5 rounded-sm ${SEG[k]}`} />{label}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-600" />overlap</span>
          <span aria-hidden="true" className="h-4 w-px bg-slate-700" />
          {gaps.length === 0 && <span>No free space in this span.</span>}
          {gaps.map((g) => (
            <button
              key={g.start}
              type="button"
              onClick={() => onFill(g)}
              title="Add a data partition that fills this free space"
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-dashed border-slate-600 px-2 text-xs text-slate-100 hover:border-amber-400 hover:text-amber-300"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />Fill {fmtBytes(g.end - g.start)} at {fmtHex(g.start)}
            </button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

const COLS = ['#', 'Name', 'Type', 'SubType', 'Offset', 'Size', 'End', 'Enc', 'RO', 'Check', ''];
const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1.5 text-left text-xs font-bold uppercase tracking-wider text-slate-300';

export function PartitionGrid({ rows, numeric, resolved, issues, onUpdate, onType, onRemove }) {
  return (
    <table className="w-full min-w-[720px] border-collapse text-xs text-slate-100">
      <thead><tr>{COLS.map((h, i) => <th key={i} scope="col" className={TH}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => {
          const mine = issues.filter((x) => x.row === i);
          const bad = mine.some((x) => x.severity === 'error');
          const num = numeric[i];
          const at = resolved[i];
          const end = at && num.size ? at.offset + num.size : null;
          const table = subtypesFor(r.type);
          const names = Object.keys(table);
          const current = subtypeName(r.type, r.subtype);
          const auto = r.offText.trim() === '';
          return (
            <tr key={r.id} className={`border-b border-slate-800 ${bad ? 'bg-rose-500/15' : 'even:bg-slate-900/50'}`}>
              <td className="px-2 py-0.5 text-slate-400">{i + 1}</td>
              <td className="px-1 py-0.5"><input aria-label="Name" className={`${FIELD} w-32 font-bold`} value={r.name} onChange={(e) => onUpdate(r.id, { name: e.target.value })} /></td>
              <td className="px-1 py-0.5">
                <select aria-label="Type" className={FIELD} value={r.type} onChange={(e) => onType(r.id, Number(e.target.value))}>
                  <option value={TYPE_APP}>app</option>
                  <option value={TYPE_DATA}>data</option>
                  {r.type !== TYPE_APP && r.type !== TYPE_DATA && <option value={r.type}>{fmtHex(r.type)}</option>}
                </select>
              </td>
              <td className="px-1 py-0.5">
                <select aria-label="Subtype" className={`${FIELD} w-28`} value={r.subtype} onChange={(e) => onUpdate(r.id, { subtype: Number(e.target.value) })}>
                  {names.map((k) => <option key={k} value={table[k]}>{k}</option>)}
                  {!names.includes(current) && <option value={r.subtype}>{`0x${r.subtype.toString(16)}`}</option>}
                </select>
              </td>
              <td className="px-1 py-0.5">
                <input
                  aria-label="Offset"
                  placeholder={auto && at ? fmtHex(at.offset) : 'auto'}
                  title={auto ? 'Blank offset: placed automatically after the previous partition' : undefined}
                  className={`${FIELD} w-28 placeholder:text-amber-300`}
                  value={r.offText}
                  onChange={(e) => onUpdate(r.id, { offText: e.target.value })}
                />
              </td>
              <td className="px-1 py-0.5">
                <input aria-label="Size" className={`${FIELD} w-24`} value={r.sizeText} title={num.size ? `${fmtBytes(num.size)} (${fmtHex(num.size)})` : undefined} onChange={(e) => onUpdate(r.id, { sizeText: e.target.value })} />
              </td>
              <td className="px-2 py-0.5 tabular-nums text-slate-300">{end !== null ? fmtHex(end) : '--'}</td>
              <td className="px-2 py-0.5"><input aria-label="Encrypted" type="checkbox" className="h-4 w-4 accent-amber-400" checked={r.encrypted} onChange={(e) => onUpdate(r.id, { encrypted: e.target.checked })} /></td>
              <td className="px-2 py-0.5"><input aria-label="Read-only" type="checkbox" className="h-4 w-4 accent-amber-400" checked={r.readonly} onChange={(e) => onUpdate(r.id, { readonly: e.target.checked })} /></td>
              <td className="px-2 py-0.5 font-bold" title={mine.map((x) => x.message).join('\n') || undefined}>
                {bad ? <span className="text-rose-300">ERROR</span> : mine.length ? <span className="text-amber-300">WARN</span> : <span className="text-emerald-300">OK</span>}
              </td>
              <td className="px-1 py-0.5">
                <button type="button" aria-label="Remove partition" title="Remove partition" className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300" onClick={() => onRemove(r.id)}><Trash2 className="h-3.5 w-3.5" /></button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Namespace tree: namespaces with their keys, then the pages with their state. */
export function NamespaceTree({ nvs, closed, onToggle, namespace, onNamespace, selected, onSelect }) {
  const a = useAccent();
  const groups = [...new Set(nvs.values.map((v) => v.namespace))];
  const row = 'flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs';
  return (
    <ul className="space-y-0.5" aria-label="Namespaces">
      <li>
        <button type="button" onClick={() => onNamespace(null)} className={`${row} font-bold ${namespace === null ? `${a.bg} ${a.text}` : 'text-slate-100 hover:bg-slate-800'}`}>
          All namespaces <span className="ml-auto text-slate-400">{nvs.values.length}</span>
        </button>
      </li>
      {groups.map((g) => {
        const keys = nvs.values.filter((v) => v.namespace === g);
        const open = !closed.has(g);
        return (
          <li key={g}>
            <div className="flex items-center">
              <button type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${g}`} aria-expanded={open} onClick={() => onToggle(g)} className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-800">
                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
              <button type="button" onClick={() => onNamespace(g)} className={`${row} font-bold ${namespace === g ? `${a.bg} ${a.text}` : 'text-slate-100 hover:bg-slate-800'}`}>
                <Folder className={`h-3.5 w-3.5 shrink-0 ${a.text}`} aria-hidden="true" />
                <span className="truncate">{g || '(none)'}</span>
                <span className="ml-auto text-slate-400">{keys.length}</span>
              </button>
            </div>
            {open && (
              <ul className="ml-5 border-l border-slate-800 pl-1">
                {keys.map((v) => {
                  const id = v.location.absOffset;
                  return (
                    <li key={id}>
                      <button type="button" onClick={() => onSelect(id)} className={`${row} ${selected === id ? `${a.bg} ${a.text}` : 'text-slate-300 hover:bg-slate-800'}`}>
                        {v.sensitive ? <KeyRound className="h-3 w-3 shrink-0 text-amber-300" aria-label="credential" /> : <span className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{v.key}</span>
                        <span className="ml-auto shrink-0 text-slate-400">{v.type}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const CELL = { written: 'bg-emerald-400', erased: 'bg-rose-500/60', empty: 'bg-slate-800', illegal: 'bg-amber-500' };

/** Entry-state bitmap of every used page, like the page layout nvs_tool.py prints. */
export function PageMaps({ nvs, highlight }) {
  const used = nvs.pages.filter((p) => p.stateName !== 'empty');
  const empty = nvs.pages.length - used.length;
  return (
    <div className="space-y-2">
      {used.map((p) => (
        <div key={p.index}>
          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-300">
            <span className="font-bold text-slate-100">Page {p.index} {p.stateName}</span>
            <span>seq {p.seq} · v{p.version === 0xfe ? 2 : p.version === 0xff ? 1 : p.version} · <span className={p.crcOk ? '' : 'font-bold text-rose-300'}>header CRC {p.crcOk ? 'ok' : 'bad'}</span> · {p.written} written, {p.erased} erased</span>
          </div>
          <div className="mt-1 grid gap-px" style={{ gridTemplateColumns: 'repeat(42, minmax(0, 1fr))' }} role="img" aria-label={`Page ${p.index} entry map`}>
            {pageCells(nvs, p.index).map((c, i) => {
              const on = highlight && highlight.page === p.index && i >= highlight.first && i < highlight.first + highlight.span;
              return <i key={i} title={`entry ${i}: ${c.state}${c.key ? ` (${c.key})` : ''}`} className={`h-2 rounded-[1px] ${on ? 'bg-amber-300' : CELL[c.state] || CELL.empty}`} />;
            })}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-x-3 text-xs text-slate-300">
        {[['written', 'written'], ['erased', 'erased'], ['empty', 'unused']].map(([k, l]) => <span key={k} className="inline-flex items-center gap-1.5"><i className={`h-2.5 w-2.5 ${CELL[k]}`} />{l}</span>)}
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 bg-amber-300" />selected</span>
        <span>{empty} empty page{empty === 1 ? '' : 's'}</span>
      </div>
    </div>
  );
}

const hex = (bytes, n) => Array.from(bytes.subarray(0, n), (b) => b.toString(16).padStart(2, '0')).join(' ');

/** Display text of a value; credentials stay masked unless revealed. */
export function shownValue(v, revealed, limit = 16) {
  if (v.sensitive && !revealed) return MASK;
  if (v.kind === 'blob' || v.kind === 'unknown') {
    if (!v.valid) return '<invalid>';
    return v.raw.length > limit ? `${hex(v.raw, limit)} ...` : hex(v.raw, limit);
  }
  return v.value;
}

export function RevealButton({ on, label, onClick }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className="shrink-0 rounded p-1 text-amber-300 hover:bg-amber-500/20">
      {on ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
    </button>
  );
}

/** Everything about the selected value, with the editor and the raw entry bytes. */
export function EntryInspector({ value: v, view, revealed, onReveal, editing, onEdit, onChange, onSave, onCancel }) {
  const hide = !!v.sensitive && !revealed;
  const text = !hide && (v.kind === 'blob' || v.kind === 'unknown') && v.valid ? printableText(v.raw) : null;
  const page = pageOfOffset(v.location.absOffset);
  return (
    <Panel
      title={`${v.namespace}/${v.key}`}
      className="shrink-0"
      actions={(
        <>
          {v.sensitive && <ToolbarButton icon={revealed ? EyeOff : Eye} label={revealed ? 'Hide' : 'Reveal'} onClick={onReveal} />}
          {v.editable && !editing && <ToolbarButton icon={Pencil} label="Edit value" onClick={onEdit} />}
        </>
      )}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
          <span>type <b className="text-slate-100">{v.type}</b></span>
          <span>size <b className="text-slate-100">{v.size} B</b></span>
          <span>page <b className="text-slate-100">{page}</b>, entry <b className="text-slate-100">{v.entryIndex}</b>, span <b className="text-slate-100">{v.location.span}</b></span>
          <span className={v.valid ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'}>{v.valid ? 'CRC valid' : 'invalid'}</span>
          {v.sensitive && <span className="font-bold text-amber-300">{v.sensitive}</span>}
        </div>
        {editing ? (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                aria-label="New value"
                autoFocus
                type={hide ? 'password' : 'text'}
                autoComplete="off"
                className={`${FIELD} min-w-0 flex-1`}
                value={editing.text}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') onSave(); if (e.key === 'Escape') onCancel(); }}
              />
              <ToolbarButton icon={Save} label="Save value" variant="primary" onClick={onSave} />
              <ToolbarButton label="Cancel" onClick={onCancel} />
            </div>
            <div className="text-xs text-slate-300">{v.editKind === 'string' ? `The new text must be exactly ${v.size - 1} bytes.` : 'Decimal or 0x hex, range-checked for the stored type.'}</div>
            {editing.error && <div role="alert" className="text-xs font-bold text-rose-300">{editing.error}</div>}
          </div>
        ) : (
          <div className="break-all rounded-md border border-slate-800 bg-slate-950 px-2 py-1.5 text-sm text-slate-100">{shownValue(v, revealed, 96) || <span className="text-slate-400">(empty)</span>}</div>
        )}
        {text ? <div className="text-xs text-slate-300">As text: <span className="break-all text-slate-100">{text}</span></div> : null}
        {!v.editable && v.readOnlyReason && <div className="text-xs text-slate-300">Read-only: {v.readOnlyReason}.</div>}
        {v.notes.length > 0 && <div className="text-xs text-slate-300">{v.notes.join('; ')}</div>}
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300">{v.location.span > 1 ? `Entries ${v.entryIndex} to ${v.entryIndex + v.location.span - 1}` : `Entry ${v.entryIndex}`}{hide ? ' (value bytes hidden)' : ''}</div>
          <pre className="mt-0.5 overflow-x-auto rounded-md border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs leading-relaxed text-slate-100">
            {entryHexRows(view, v, hide).map((r) => `${r.offset.toString(16).padStart(5, '0')}  ${r.hex}`).join('\n')}
          </pre>
        </div>
      </div>
    </Panel>
  );
}
