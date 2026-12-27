import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode, FileText, Folder, FolderOpen, HardDrive } from 'lucide-react';
import { fmtSize, joinPath } from '../../utils/micropythonSession';

/**
 * The board's filesystem: folders load when opened. `tree` is { folder: entries }.
 * Dropped files go to the folder they land on.
 */
export default function FileTree({ tree, expanded, selected, onSelect, onToggle, onOpen, onDropFiles }) {
  const [over, setOver] = useState(null);

  const dropProps = (dir) => (onDropFiles ? {
    onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); setOver(dir); },
    onDragLeave: () => setOver(null),
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setOver(null); onDropFiles(Array.from(e.dataTransfer.files), dir); },
  } : {});

  const row = (path, depth, { name, isDir, size }) => {
    const open = isDir && expanded.has(path);
    const Icon = isDir ? (open ? FolderOpen : Folder) : /\.(m?py)$/i.test(name) ? FileCode : FileText;
    const active = selected === path;
    return (
      <li key={path} role="treeitem" aria-expanded={isDir ? open : undefined} aria-selected={active}>
        <button
          type="button"
          data-path={path}
          {...(isDir ? dropProps(path) : {})}
          onClick={() => { onSelect(path); if (isDir) onToggle(path); else onOpen(path); }}
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          className={`flex w-full items-center gap-1.5 py-1 pr-2 text-left text-xs ${active ? 'bg-pink-500/20 text-slate-50' : 'text-slate-100 hover:bg-slate-800/70'} ${over === path ? 'outline outline-1 outline-pink-400' : ''}`}
        >
          {isDir ? (open ? <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" /> : <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />) : <span className="w-3 shrink-0" />}
          <Icon className={`h-3.5 w-3.5 shrink-0 ${isDir ? 'text-pink-300' : 'text-slate-300'}`} />
          <span className={`min-w-0 flex-1 truncate ${isDir ? 'font-bold' : ''}`}>{name}</span>
          <span className="shrink-0 tabular-nums text-slate-400">{isDir ? '' : fmtSize(size)}</span>
        </button>
        {open && <ul role="group">{children(path, depth + 1)}</ul>}
      </li>
    );
  };

  const children = (dir, depth) => {
    const entries = tree[dir];
    const pad = { paddingLeft: `${depth * 14 + 24}px` };
    if (!entries) return <li style={pad} className="py-1 text-xs text-slate-400">loading...</li>;
    if (!entries.length) return <li style={pad} className="py-1 text-xs italic text-slate-400">empty folder</li>;
    return entries.map((e) => row(joinPath(dir, e.name), depth, e));
  };

  return (
    <ul role="tree" aria-label="Device files" {...dropProps('/')} className="min-h-0 flex-1 overflow-auto py-1">
      <li role="treeitem" aria-selected={selected === '/'}>
        <button type="button" onClick={() => onSelect('/')} className={`flex w-full items-center gap-1.5 px-1.5 py-1 text-left text-xs font-bold uppercase tracking-wide ${selected === '/' ? 'bg-pink-500/20 text-slate-50' : 'text-slate-200 hover:bg-slate-800/70'}`}>
          <HardDrive className="h-3.5 w-3.5 text-pink-300" /> / (device flash)
        </button>
        <ul role="group">{children('/', 1)}</ul>
      </li>
    </ul>
  );
}

/** Used/free bar from os.statvfs. */
export function SpaceBar({ info }) {
  if (!info?.total) return <div className="text-xs text-slate-400">Free space: unknown</div>;
  const used = Math.max(0, info.total - info.free);
  const pct = Math.min(100, Math.round((used / info.total) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-xs">
        <span className="font-bold text-slate-100">{fmtSize(info.free)} free</span>
        <span className="text-slate-300">{fmtSize(used)} of {fmtSize(info.total)} used</span>
      </div>
      <div role="progressbar" aria-label="Flash used" aria-valuenow={pct} className="h-2 overflow-hidden rounded-sm bg-slate-800">
        <div className={`h-2 ${pct > 90 ? 'bg-rose-400' : 'bg-pink-400'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
