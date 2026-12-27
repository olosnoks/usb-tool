import React from 'react';
import { DataTable, EmptyState } from '../common/product';
import { Cpu, FileCode } from 'lucide-react';
import { XIP_BASE, familyName, formatRange } from '../../utils/picoboot';

export const hex = (n, w = 6) => `0x${(n >>> 0).toString(16).padStart(w, '0')}`;
export const fmtBytes = (n) => (n >= 1 << 20 ? `${+(n / (1 << 20)).toFixed(2)} MB` : n >= 1024 ? `${+(n / 1024).toFixed(1)} KB` : `${n} B`);

export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';
export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100';

/** Name/value pairs from a program's binary_info. */
function Fields({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v], i) => (
        <React.Fragment key={`${k}${i}`}>
          <dt className="text-slate-300">{k}</dt>
          <dd className="break-words font-bold text-slate-100">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function ProgramInfo({ info, emptyText }) {
  if (!info) return <EmptyState icon={Cpu} title="No program read" body={emptyText} />;
  if (!info.found) {
    return <p className="p-2 text-xs text-slate-200">No binary_info header found in the first 64 KB. The flash may be blank, or the program was not built with the pico-sdk.</p>;
  }
  const p = info.program;
  return (
    <div className="space-y-3 p-2">
      <Fields rows={[
        ['name', p.name], ['version', p.version], ['build date', p.buildDate], ['description', p.description], ['url', p.url],
        ['binary', p.binaryEnd ? `${formatRange(0, p.binaryEnd - XIP_BASE)} (${fmtBytes(p.binaryEnd - XIP_BASE)})` : null],
        ['board', p.board], ['SDK', p.sdkVersion], ['boot2', p.boot2],
        ['build', p.attributes?.join(', ')], ['features', p.features?.join(', ')],
      ]}
      />
      <p className="text-xs text-slate-400">
        binary_info header at {hex(info.headerOffset)}, {info.entries.length} entries{p.otherEntries ? `, ${p.otherEntries} of a type not decoded` : ''}.
      </p>
    </div>
  );
}

export function PinTable({ rows }) {
  return (
    <DataTable
      dense
      rowKey="pin"
      rows={rows}
      empty="The program declares no pins in binary_info."
      columns={[
        { key: 'pin', label: 'GPIO', width: 64, align: 'right' },
        { key: 'func', label: 'Function', width: 110 },
        { key: 'labels', label: 'Name in program', render: (r) => r.labels.join(', ') },
      ]}
    />
  );
}

export function FileDetails({ file, plan }) {
  if (!file) return <EmptyState icon={FileCode} title="No file open" body="Open a .uf2 or .bin to see its address ranges, target family and program information. No board is needed for that." />;
  return (
    <div className="space-y-3 p-2">
      <Fields rows={[
        ['file', file.name],
        ['format', file.kind === 'uf2' ? `UF2, ${file.blocks} blocks${file.skipped ? ` (${file.skipped} not written)` : ''}` : 'raw binary'],
        ['target family', file.kind === 'uf2' ? file.families.map(familyName).join(', ') || 'no family id' : 'none (a .bin carries no family)'],
        ['data', fmtBytes(plan?.dataBytes ?? file.size)],
      ]}
      />
      {plan && !plan.error && (
        <DataTable
          dense
          rowKey="id"
          rows={[
            ...plan.erases.map((e) => ({ id: `e${e.start}`, what: 'erase', range: formatRange(XIP_BASE + e.start, e.size), size: fmtBytes(e.size) })),
            ...plan.writes.map((w) => ({ id: `w${w.offset}`, what: 'program', range: formatRange(XIP_BASE + w.offset, w.data.length), size: fmtBytes(w.data.length) })),
          ]}
          columns={[
            { key: 'what', label: 'Step' },
            { key: 'range', label: 'Address range' },
            { key: 'size', label: 'Size', align: 'right' },
          ]}
        />
      )}
      {file.info?.found && (
        <div>
          <div className={`${LABEL} mb-1`}>Program in this file</div>
          <Fields rows={[['name', file.info.program.name], ['version', file.info.program.version], ['build date', file.info.program.buildDate], ['board', file.info.program.board]]} />
        </div>
      )}
    </div>
  );
}

export function HexView({ bytes }) {
  if (!bytes) return <p className="p-2 text-xs text-slate-300">Flash bytes appear here after a board is read.</p>;
  const rows = [];
  for (let i = 0; i < Math.min(512, bytes.length); i += 16) {
    const chunk = Array.from(bytes.subarray(i, i + 16));
    rows.push(`${hex(XIP_BASE + i, 8)}  ${chunk.map((b) => b.toString(16).padStart(2, '0')).join(' ')}  ${chunk.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')}`);
  }
  return <pre className="overflow-x-auto p-2 text-xs leading-5 text-slate-100">{rows.join('\n')}</pre>;
}

/** Flash drawn to scale: what is on the board, what the file covers, what gets erased. */
export function FlashMap({ total, scaleNote, program, erases, writes }) {
  const pct = (n) => `${Math.min(100, (n / total) * 100)}%`;
  const block = (start, size, className, key) => (
    <span key={key} className={`absolute inset-y-0 min-w-[2px] ${className}`} style={{ left: pct(start), width: pct(Math.min(size, total - start)) }} />
  );
  const lane = (label, children, note) => (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2 @lg:grid-cols-[4.5rem_minmax(0,1fr)_13rem]">
      <span className="text-xs font-bold uppercase text-slate-300">{label}</span>
      <div className="relative h-5 overflow-hidden rounded-sm border border-slate-700 bg-slate-950">{children}</div>
      <span className="col-start-2 text-xs text-slate-200 @lg:col-start-auto">{note}</span>
    </div>
  );
  const fileBytes = writes.reduce((n, w) => n + w.data.length, 0);
  return (
    <section aria-label="Flash usage" data-testid="picoboot-flashmap" className="shrink-0 space-y-1.5">
      <div className="flex flex-wrap justify-between gap-2">
        <span className={LABEL}>Flash map, to scale</span>
        <span className="text-xs text-slate-300">{scaleNote}</span>
      </div>
      {lane('On board', program ? block(0, program, 'bg-sky-500/70', 'p') : null,
        program ? `${fmtBytes(program)} program (${((program / total) * 100).toFixed(1)}%)` : 'program size not known')}
      {lane('File', [
        ...erases.map((e) => block(e.start, e.size, 'bg-rose-500/30', `e${e.start}`)),
        ...writes.map((w) => block(w.offset, w.data.length, 'bg-rose-400', `w${w.offset}`)),
      ], fileBytes ? `${fmtBytes(fileBytes)} to program` : 'no file')}
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 @lg:grid-cols-[4.5rem_minmax(0,1fr)_13rem]">
        <span />
        <div className="flex justify-between text-xs text-slate-400">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{hex(XIP_BASE + total * f, 8)}</span>).filter((_, i) => i % 2 === 0)}
        </div>
      </div>
    </section>
  );
}

const PHASES = [['erase', 'Erase'], ['program', 'Program'], ['verify', 'Verify'], ['read', 'Read']];

export function Phases({ progress }) {
  return (
    <div className="space-y-1" data-testid="picoboot-phases">
      {PHASES.map(([id, label]) => {
        const p = progress[id];
        const share = p?.total ? Math.round((p.done / p.total) * 100) : 0;
        return (
          <div key={id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_7rem] items-center gap-2 text-xs">
            <span className="text-slate-300">{label}</span>
            <div role="progressbar" aria-label={label} aria-valuenow={share} className="h-2 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-rose-400" style={{ width: `${share}%` }} />
            </div>
            <span className="text-right tabular-nums text-slate-200">{p ? `${share}% ${fmtBytes(p.total)}` : '--'}</span>
          </div>
        );
      })}
    </div>
  );
}
