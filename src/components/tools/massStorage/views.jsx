// Presentation parts of the Mass Storage Inspector (forensic imager layout).
import React from 'react';
import { ChevronDown, ChevronRight, Download, FileText, Folder, HardDrive, PieChart, Trash2, Eraser } from 'lucide-react';
import { DataTable } from '../../common/product';
import { badSectorMap } from '../../../utils/imaging';
import { fmtAttrs, fmtBytes, fmtDate } from '../../../utils/massStorageSession';

export const SMALL_BUTTON = 'inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-600 px-2 py-0.5 text-xs font-bold text-slate-100 hover:border-teal-400 hover:text-teal-200 disabled:opacity-40';
export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-teal-400 focus:outline-none';

export function Tabs({ tabs, value, onChange, label, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-slate-700 bg-slate-900 px-1">
      <div role="tablist" aria-label={label} className="flex">
        {tabs.map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
            className={`border-b-2 px-3 py-1.5 text-xs font-bold ${value === id ? 'border-teal-400 text-teal-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {text}
          </button>
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2 py-1 pr-1">{children}</div>
    </div>
  );
}

function TreeRow({ depth, icon: Icon, label, meta, selected, open, onToggle, onClick, dim }) {
  return (
    <div className={`flex items-center gap-1 py-0.5 pr-2 ${selected ? 'bg-teal-500/20' : 'hover:bg-slate-800/70'}`} style={{ paddingLeft: `${depth * 14 + 4}px` }}>
      {onToggle
        ? <button type="button" onClick={onToggle} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} className="text-slate-300">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button>
        : <span className="w-3.5 shrink-0" />}
      <button type="button" onClick={onClick} aria-current={selected || undefined} className={`flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs ${dim ? 'text-rose-300' : 'text-slate-100'}`}>
        <Icon className="h-3.5 w-3.5 shrink-0 text-teal-300" />
        <span className="truncate">{label}</span>
        {meta && <span className="ml-auto shrink-0 pl-2 text-slate-400">{meta}</span>}
      </button>
    </div>
  );
}

export const folderKey = (pi, path) => `${pi}:${path.map((p) => p.name).join('/')}`;

/** disk > partitions > folders, plus an "unallocated space" node for FAT volumes. */
export function EvidenceTree({ source, table, listings, collapsed, selected, onToggle, onSelect }) {
  const is = (part, path, free = false) => selected.part === part && !!selected.free === free && (part === null || folderKey(part, selected.path) === folderKey(part, path));
  const folders = (pi, path, depth) => (listings[folderKey(pi, path)] || []).filter((e) => e.isDir && !e.deleted).map((e) => {
    const next = [...path, { name: e.name, entry: e }];
    const key = folderKey(pi, next);
    const open = !!listings[key] && !collapsed[key];
    return (
      <React.Fragment key={key}>
        <TreeRow depth={depth} icon={Folder} label={e.name} selected={is(pi, next)} open={open}
          onToggle={() => (listings[key] ? onToggle(key) : onSelect({ part: pi, path: next }))} onClick={() => onSelect({ part: pi, path: next })} />
        {open && folders(pi, next, depth + 1)}
      </React.Fragment>
    );
  });
  return (
    <nav aria-label="Evidence tree" className="py-1">
      <TreeRow depth={0} icon={HardDrive} label={source.label} selected={is(null, [])} onClick={() => onSelect({ part: null, path: [] })} />
      {(table?.partitions || []).map((p, pi) => {
        const key = folderKey(pi, []);
        const browsable = /FAT/i.test(p.fs?.type || '');
        const open = !!listings[key] && !collapsed[key];
        const name = `${p.index ? `Partition ${p.index}` : 'Volume'}${p.fs?.label ? ` "${p.fs.label}"` : ''}`;
        return (
          <React.Fragment key={`${p.index}-${p.startLba}`}>
            <TreeRow depth={1} icon={PieChart} label={name} meta={p.fs?.type} selected={is(pi, [])} open={open}
              onToggle={browsable ? () => (listings[key] ? onToggle(key) : onSelect({ part: pi, path: [] })) : null} onClick={() => onSelect({ part: pi, path: [] })} />
            {open && folders(pi, [], 2)}
            {open && /^FAT/.test(p.fs?.type) && <TreeRow depth={2} icon={Eraser} label="Unallocated space" dim selected={is(pi, [], true)} onClick={() => onSelect({ part: pi, path: [], free: true })} />}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

export function Properties({ rows }) {
  return (
    <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 p-2 text-xs">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className="min-w-0 break-all text-slate-100">{v ?? '-'}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

const cell = (content, tone = '') => <span className={`text-xs ${tone}`}>{content}</span>;
const empty = (content) => <span className="text-xs text-slate-300">{content}</span>;

export function FileTable({ entries, selectedKey, onOpen, onSave, busy }) {
  const rows = entries.map((e, i) => ({ ...e, key: `${e.name}-${e.cluster}-${i}`, raw: e }));
  const tone = (r) => (r.deleted ? 'text-rose-300' : 'text-slate-100');
  return (
    <DataTable dense rowKey="key" rows={rows} selectedKey={selectedKey} onRowClick={(r) => onOpen(r.raw, r.key)} empty={empty('This folder is empty (or holds only deleted files, which are hidden).')}
      columns={[
        { key: 'name', label: 'Name', render: (r) => (
          <span className={`flex items-center gap-1.5 text-xs ${tone(r)}`}>
            {r.isDir ? <Folder className="h-3.5 w-3.5 shrink-0 text-teal-300" /> : r.deleted ? <Trash2 className="h-3.5 w-3.5 shrink-0" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
            <span className={r.deleted ? 'line-through decoration-rose-400/60' : ''}>{r.name}</span>
            {r.deleted && <span className="rounded border border-rose-400/60 px-1 text-[10px] font-bold uppercase">deleted</span>}
          </span>
        ) },
        { key: 'size', label: 'Size', align: 'right', render: (r) => cell(r.isDir ? '' : fmtBytes(r.size), tone(r)) },
        { key: 'modified', label: 'Modified (UTC)', render: (r) => cell(fmtDate(r.modified), 'whitespace-nowrap text-slate-300') },
        { key: 'attr', label: 'Attr', render: (r) => cell(fmtAttrs(r), 'text-slate-300') },
        { key: 'cluster', label: 'Cluster', align: 'right', render: (r) => cell(r.cluster, 'text-slate-300') },
        { key: 'act', label: '', align: 'right', render: (r) => (r.isDir ? null : (
          <button type="button" disabled={busy} className={SMALL_BUTTON} onClick={(ev) => { ev.stopPropagation(); onSave(r.raw); }}>
            <Download className="h-3 w-3" />{r.deleted ? 'RECOVER' : 'SAVE'}
          </button>
        )) }
      ]} />
  );
}

export function CarveTable({ carved, selectedKey, onOpen, onSave, busy }) {
  const rows = carved.files.map((f, i) => ({ ...f, key: `${f.offset}-${i}`, n: i + 1, raw: f }));
  return (
    <DataTable dense rowKey="key" rows={rows} selectedKey={selectedKey} onRowClick={(r) => onOpen(r.raw, r.key)}
      empty={empty('No JPEG, PNG, GIF, PDF, ZIP/Office, SQLite or MP4/MOV file with intact structure was found in the scanned area.')}
      columns={[
        { key: 'n', label: '#', render: (r) => cell(r.n, 'text-slate-300') },
        { key: 'type', label: 'Type', render: (r) => cell(<>{r.label} <span className="text-slate-300">.{r.ext}</span>{r.truncated && <span className="text-amber-300"> (end not found)</span>}</>, 'text-slate-100') },
        { key: 'offset', label: 'Disk offset', align: 'right', render: (r) => cell((carved.base + r.offset).toLocaleString(), 'text-slate-100') },
        { key: 'hex', label: 'Hex', align: 'right', render: (r) => cell(`0x${(carved.base + r.offset).toString(16)}`, 'text-slate-300') },
        { key: 'length', label: 'Size', align: 'right', render: (r) => cell(fmtBytes(r.length), 'text-slate-100') },
        { key: 'act', label: '', align: 'right', render: (r) => (
          <button type="button" disabled={busy} className={SMALL_BUTTON} onClick={(ev) => { ev.stopPropagation(); onSave(r.raw); }}><Download className="h-3 w-3" />SAVE</button>
        ) }
      ]} />
  );
}

function HexRows({ data, base, width, mark, className }) {
  const rows = [];
  for (let off = 0; off < data.length; off += width) rows.push(off);
  const hit = (i) => mark && base + i >= mark.offset && base + i < mark.offset + mark.length;
  const hi = 'rounded-sm bg-amber-400 text-slate-950';
  return (
    <div className={className}>
      {rows.map((off) => {
        const slice = Array.from(data.subarray(off, off + width));
        return (
          <div key={off} className="flex gap-3 whitespace-pre">
            <span className="text-slate-400">{(base + off).toString(16).padStart(8, '0')}</span>
            <span className="text-teal-200">
              {Array.from({ length: width }, (_, k) => (
                <React.Fragment key={k}>
                  <span className={k < slice.length && hit(off + k) ? hi : undefined}>{k < slice.length ? slice[k].toString(16).padStart(2, '0') : '  '}</span>
                  {k === 7 && width > 8 ? '  ' : ' '}
                </React.Fragment>
              ))}
            </span>
            <span className="text-slate-100">
              {slice.map((b, k) => <span key={k} className={hit(off + k) ? hi : undefined}>{b >= 32 && b <= 126 ? String.fromCharCode(b) : '·'}</span>)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Offset, hex and ASCII: 16 bytes a row when the pane is wide enough, else 8. */
export function HexView({ data, base = 0, mark = null }) {
  return (
    <div className="@container p-2 text-xs leading-snug" data-testid="hex-view">
      <HexRows data={data} base={base} width={16} mark={mark} className="hidden @[36rem]:block" />
      <HexRows data={data} base={base} width={8} mark={mark} className="@[36rem]:hidden" />
    </div>
  );
}

/** A strip across the imaged range: red unreadable, amber skipped without a read. */
export function BadSectorMap({ dump }) {
  const cells = badSectorMap(dump.badRanges, dump.startLba, dump.sectors, 100);
  return (
    <div className="space-y-1 text-xs">
      <div className="font-bold text-rose-300">{dump.badRanges.length} unreadable range{dump.badRanges.length === 1 ? '' : 's'} (zero-filled in the image)</div>
      <div className="flex h-3 overflow-hidden rounded border border-slate-700" title="Start of range on the left, end on the right">
        {cells.map((c, i) => <div key={i} className={`flex-1 ${c.bad ? 'bg-rose-500' : c.skipped ? 'bg-amber-500' : 'bg-emerald-900/60'}`} />)}
      </div>
      <div className="text-slate-300">Green read fine, red could not be read, amber was skipped without a read after repeated errors.</div>
      <div className="text-slate-100">
        {dump.badRanges.slice(0, 200).map((r, i) => (
          <div key={i}>LBA {r.startLba.toLocaleString()} - {(r.startLba + r.sectors - 1).toLocaleString()} ({r.sectors.toLocaleString()} sectors){r.skipped ? ' skipped' : ''} <span className="text-slate-300">{r.error}</span></div>
        ))}
        {dump.badRanges.length > 200 && <div className="text-slate-300">...and {dump.badRanges.length - 200} more in the downloaded log.</div>}
      </div>
    </div>
  );
}
