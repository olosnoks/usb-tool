// SD card file manager: folder tree, file table and preview. The component stays
// mounted for a whole session, so the folders already read survive tab changes.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive, ArrowUp, ChevronDown, ChevronRight, Download, FileText, Folder, FolderPlus, HardDrive, Pencil, RefreshCw, Trash2, Upload, X,
} from 'lucide-react';
import { DataTable, ToolbarButton, ToolbarSeparator } from '../../../common/product';
import { formatFileSize, isPrintableText, mimeForFileName } from '../../../../utils/flipperDriver';
import {
  formatStamp, isStorageRoot, joinPath, nameProblem, parentPath, saveBytes, walkFolder, zipFiles,
} from '../../../../utils/flipperFiles';
import { confirmAction } from '../../../../utils/sessionLog';
import FilePreview from './FilePreview';

const ROOTS = ['/ext', '/int'];
const STAMP_LIMIT = 60;

export default function FilesView({ fs, active, reason, initial, onBusy }) {
  const [cwd, setCwd] = useState(initial?.cwd || '/ext');
  const [dirs, setDirs] = useState(initial?.dirs || {});
  const [open, setOpen] = useState(() => new Set(initial?.open || ['/ext']));
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [selected, setSelected] = useState(initial?.selected || null);
  const [bytes, setBytes] = useState(initial?.bytes || null);
  const [readError, setReadError] = useState(null);
  const [stamps, setStamps] = useState(initial?.stamps || {});
  const [sort, setSort] = useState({ key: 'name', dir: 1 });
  const [form, setForm] = useState(null); // { kind: 'folder' | 'rename', item?, value }
  const [busy, setBusy] = useState(null); // text of the running transfer
  const [notice, setNotice] = useState(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef(null);
  const wanted = useRef(null);
  const cancelled = useRef(false);
  const stampRun = useRef({ stop: false, done: Promise.resolve() });
  const readOnly = Boolean(reason);
  const locked = readOnly || Boolean(busy);

  const items = dirs[cwd] || [];

  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);

  const load = useCallback(async (path) => {
    setLoading(true);
    setListError(null);
    try {
      const list = await fs.list(path);
      setDirs((d) => ({ ...d, [path]: list }));
      return list;
    } catch (err) {
      setListError(`Could not read ${path}: ${err.message}`);
      return null;
    } finally {
      setLoading(false);
    }
  }, [fs]);

  useEffect(() => {
    if (active && !dirs[cwd]) load(cwd);
  }, [active, cwd]); // eslint-disable-line react-hooks/exhaustive-deps

  // Modification times are one request per file, and not every firmware has it:
  // fetch them quietly after the listing and give up at the first failure.
  useEffect(() => {
    if (!active || busy || !fs.stamp) return undefined;
    const run = { stop: false, done: null };
    const missing = items.filter((i) => !i.isDir && stamps[i.path] === undefined).slice(0, STAMP_LIMIT);
    run.done = (async () => {
      for (const item of missing) {
        if (run.stop) return;
        try {
          const value = await fs.stamp(item.path);
          setStamps((s) => ({ ...s, [item.path]: value }));
        } catch { return; }
      }
    })();
    stampRun.current = run;
    return () => { run.stop = true; };
  }, [active, busy, items]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = (path) => {
    setCwd(path);
    setForm(null);
    setListError(null);
    setOpen((o) => new Set([...o, path, parentPath(path)]));
  };

  const select = async (item) => {
    if (busy) return;
    if (item.isDir) { goTo(item.path); return; }
    setSelected(item);
    setBytes(null);
    setReadError(null);
    wanted.current = item.path;
    try {
      stampRun.current.stop = true;
      const data = await fs.read(item.path);
      if (wanted.current === item.path) setBytes(data);
    } catch (err) {
      if (wanted.current === item.path) setReadError(err.message);
    }
  };

  const clearSelection = () => { wanted.current = null; setSelected(null); setBytes(null); setReadError(null); };

  /** Run one transfer at a time, after any timestamp request has finished. */
  const transfer = async (text, work) => {
    setBusy(text);
    setNotice(null);
    cancelled.current = false;
    stampRun.current.stop = true;
    try {
      await stampRun.current.done;
      const done = await work();
      if (done) setNotice({ type: 'ok', text: done });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const forget = (path) => {
    const gone = (p) => p === path || p.startsWith(`${path}/`);
    setDirs((d) => Object.fromEntries(Object.entries(d).filter(([p]) => !gone(p))));
    setStamps((s) => Object.fromEntries(Object.entries(s).filter(([p]) => !gone(p))));
    if (selected && gone(selected.path)) clearSelection();
  };

  const remove = (item) => {
    const what = item.isDir ? `folder "${item.name}" and everything in it` : `file "${item.name}"`;
    if (locked || !confirmAction(`Delete ${what} from the Flipper? This cannot be undone.`)) return;
    transfer(`Deleting ${item.name}`, async () => {
      await fs.remove(item.path);
      forget(item.path);
      await load(cwd);
      return `Deleted ${item.name}.`;
    });
  };

  const submitForm = (e) => {
    e.preventDefault();
    const name = form.value.trim();
    if (form.kind === 'rename' && name === form.item.name) { setForm(null); return; }
    const siblings = items.map((i) => i.name).filter((n) => n !== form.item?.name);
    const problem = nameProblem(name, siblings);
    if (problem) { setNotice({ type: 'error', text: problem }); return; }
    const { kind, item } = form;
    setForm(null);
    if (kind === 'folder') {
      transfer(`Creating ${name}`, async () => {
        await fs.mkdir(joinPath(cwd, name));
        await load(cwd);
        return `Created folder ${name}.`;
      });
    } else {
      transfer(`Renaming ${item.name}`, async () => {
        await fs.rename(item.path, joinPath(cwd, name));
        forget(item.path);
        await load(cwd);
        return `Renamed ${item.name} to ${name}.`;
      });
    }
  };

  const upload = (list) => {
    const files = Array.from(list || []);
    if (locked || !files.length) return;
    const chosen = files.filter((file) => {
      const clash = items.find((i) => i.name.toLowerCase() === file.name.toLowerCase());
      if (clash?.isDir) return false;
      if (clash && !confirmAction(`"${clash.name}" already exists in ${cwd}. Replace it?`)) return false;
      return file.size <= 1048576
        || confirmAction(`"${file.name}" is ${(file.size / 1048576).toFixed(1)} MB. Large uploads over serial are slow. Continue?`);
    });
    if (!chosen.length) return;
    transfer('Uploading', async () => {
      let total = 0;
      for (let i = 0; i < chosen.length; i++) {
        setBusy(`Uploading ${chosen[i].name} (${i + 1} of ${chosen.length})`);
        const data = new Uint8Array(await chosen[i].arrayBuffer());
        await fs.write(joinPath(cwd, chosen[i].name), data);
        total += data.length;
      }
      clearSelection();
      setStamps({});
      await load(cwd);
      return `Uploaded ${chosen.length === 1 ? chosen[0].name : `${chosen.length} files`} (${total} bytes).`;
    });
  };

  const download = () => {
    if (!selected || !bytes) return;
    saveBytes(selected.name, bytes, mimeForFileName(selected.name, isPrintableText(bytes)));
  };

  const backup = () => transfer('Listing folder', async () => {
    const stop = () => cancelled.current;
    const files = await walkFolder(fs.list, cwd, stop);
    if (!files.length) return `${cwd} has no files to back up.`;
    const size = files.reduce((n, f) => n + (f.sizeBytes || 0), 0);
    if ((files.length > 200 || size > 1048576)
      && !confirmAction(`Back up ${files.length} files (${formatFileSize(size)}) from ${cwd}? Over serial this can take several minutes.`)) return null;
    const result = await zipFiles(fs.read, cwd, files, {
      isCancelled: stop,
      onProgress: (i, n, f) => setBusy(`Backing up ${i} of ${n}: ${f.name}`),
    });
    saveBytes(`flipper${cwd.replace(/\//g, '-')}-backup.zip`, result.bytes, 'application/zip');
    if (result.failed.length) {
      throw new Error(`Saved ${result.count} files; ${result.failed.length} left out. ${result.failed[0].path}: ${result.failed[0].message}`);
    }
    return `Saved a zip of ${result.count} files from ${cwd}.`;
  });

  const sorted = [...items].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    const value = (i) => (sort.key === 'size' ? i.sizeBytes : sort.key === 'date' ? stamps[i.path] || 0 : i.name.toLowerCase());
    const x = value(a), y = value(b);
    return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
  });

  const header = (key, label) => (
    <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }))} className="font-bold uppercase tracking-wider hover:text-orange-300">
      {label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
    </button>
  );

  const tree = (path, depth) => {
    const children = (dirs[path] || []).filter((i) => i.isDir);
    const expanded = open.has(path);
    const Chevron = expanded ? ChevronDown : ChevronRight;
    return (
      <li key={path} role="treeitem" aria-expanded={expanded} aria-selected={cwd === path}>
        <div className={`flex items-center ${cwd === path ? 'bg-orange-500/15 text-orange-300' : 'text-slate-100 hover:bg-slate-800/60'}`} style={{ paddingLeft: depth * 12 }}>
          <button
            type="button"
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${path}`}
            onClick={() => {
              setOpen((o) => { const n = new Set(o); if (expanded) n.delete(path); else n.add(path); return n; });
              if (!expanded && !dirs[path] && !busy) load(path);
            }}
            className="p-1 text-slate-300"
          >
            <Chevron className="h-3 w-3" />
          </button>
          <button type="button" onClick={() => !busy && goTo(path)} className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 pr-2 text-left">
            {depth ? <Folder className="h-3.5 w-3.5 shrink-0 text-orange-300" /> : <HardDrive className="h-3.5 w-3.5 shrink-0 text-orange-300" />}
            <span className="truncate">{depth ? path.slice(path.lastIndexOf('/') + 1) : path}</span>
          </button>
        </div>
        {expanded && children.length > 0 && <ul role="group">{children.map((c) => tree(c.path, depth + 1))}</ul>}
      </li>
    );
  };

  if (!active) return null;

  const crumbs = cwd.split('/').filter(Boolean).map((part, i, all) => ({ part, path: `/${all.slice(0, i + 1).join('/')}` }));
  const why = reason || (busy ? 'Wait for the transfer to finish' : undefined);

  return (
    <div
      className={`flex min-h-[24rem] min-w-0 flex-1 flex-col rounded-lg border bg-slate-950/70 ${dragging ? 'border-orange-400' : 'border-slate-800'}`}
      onDragOver={(e) => { if (!locked) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}
    >
      <input type="file" multiple ref={picker} data-testid="flipper-upload" className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />

      <div role="toolbar" aria-label="File actions" className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 px-2 py-1.5">
        <ToolbarButton icon={ArrowUp} title="Up one folder" disabled={isStorageRoot(cwd) || Boolean(busy)} onClick={() => goTo(parentPath(cwd))} />
        <ToolbarButton icon={RefreshCw} title="Reload folder" disabled={loading || Boolean(busy)} onClick={() => { setStamps({}); load(cwd); }} />
        <nav aria-label="Path" className="mr-auto flex min-w-0 flex-wrap items-center">
          {crumbs.map((c) => (
            <button key={c.path} type="button" onClick={() => !busy && goTo(c.path)} className="rounded px-1 font-bold text-slate-100 hover:text-orange-300">/{c.part}</button>
          ))}
        </nav>
        <ToolbarButton icon={Upload} label="Upload" variant={readOnly ? 'ghost' : 'primary'} disabled={locked} title={why || 'Copy files from this computer into the folder'} onClick={() => picker.current?.click()} />
        <ToolbarButton icon={FolderPlus} label="New folder" disabled={locked} title={why} onClick={() => setForm({ kind: 'folder', value: '' })} />
        <ToolbarSeparator />
        <ToolbarButton icon={Download} label="Download" disabled={!bytes} title={bytes ? 'Save the selected file' : 'Select a file first'} onClick={download} />
        <ToolbarButton icon={Pencil} label="Rename" disabled={locked || !selected} title={why || 'Rename the selected file'} onClick={() => setForm({ kind: 'rename', item: selected, value: selected.name })} />
        <ToolbarButton icon={Trash2} label="Delete" variant="danger" disabled={locked || !selected} title={why || 'Delete the selected file'} onClick={() => remove(selected)} />
        <ToolbarSeparator />
        <ToolbarButton icon={Archive} label="Back up folder" disabled={Boolean(busy)} title="Download this folder and everything in it as a zip" onClick={backup} />
      </div>

      {form && (
        <form onSubmit={submitForm} className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1.5">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-slate-300">
            {form.kind === 'folder' ? `New folder in ${cwd}` : `Rename ${form.item.name} to`}
            <input autoFocus value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-orange-400 focus:outline-none" />
          </label>
          <button type="submit" className="rounded-md border border-orange-500/50 bg-orange-500/15 px-2.5 py-1 font-bold uppercase text-orange-300">{form.kind === 'folder' ? 'Create' : 'Rename'}</button>
          <button type="button" aria-label="Cancel" onClick={() => setForm(null)} className="p-1 text-slate-300"><X className="h-4 w-4" /></button>
        </form>
      )}

      {(busy || notice || listError) && (
        <div role="status" className={`flex items-center gap-2 border-b border-slate-800 px-3 py-1.5 ${listError || notice?.type === 'error' ? 'bg-rose-500/10 text-rose-300' : busy ? 'bg-amber-500/10 text-amber-200' : 'bg-emerald-500/10 text-emerald-300'}`}>
          <span className="min-w-0 flex-1 break-all">{busy || listError || notice.text}</span>
          {busy && /^(Listing|Backing)/.test(busy) && <button type="button" onClick={() => { cancelled.current = true; }} className="font-bold uppercase underline">Cancel</button>}
          {!busy && <button type="button" aria-label="Dismiss" onClick={() => { setNotice(null); setListError(null); }}><X className="h-3.5 w-3.5" /></button>}
        </div>
      )}

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 overflow-auto @md:grid-cols-[11rem_minmax(0,1fr)] @lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] @lg:grid-rows-[minmax(0,1fr)] @lg:overflow-hidden">
        <nav aria-label="Folders" className="max-h-40 overflow-auto border-b border-slate-800 py-1 @md:max-h-72 @md:border-r @lg:max-h-none @lg:border-b-0">
          <ul role="tree">{ROOTS.map((r) => tree(r, 0))}</ul>
        </nav>
        <div className="min-w-0 overflow-auto border-b border-slate-800 @lg:border-b-0 @lg:border-r">
          <DataTable
            dense
            rows={sorted}
            rowKey="path"
            selectedKey={selected?.path}
            onRowClick={select}
            empty={loading ? 'Reading the folder...' : listError ? 'The folder could not be read.' : 'This folder is empty. Upload a file or drop one here.'}
            columns={[
              {
                key: 'name', label: header('name', 'Name'),
                render: (i) => (
                  <span className="flex min-w-0 items-center gap-1.5 font-bold text-slate-100">
                    {i.isDir ? <Folder className="h-3.5 w-3.5 shrink-0 text-orange-300" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
                    <span className="break-all">{i.name}</span>
                  </span>
                ),
              },
              { key: 'size', label: header('size', 'Size'), align: 'right', render: (i) => <span className="whitespace-nowrap">{i.isDir ? '' : formatFileSize(i.sizeBytes)}</span> },
              { key: 'date', label: header('date', 'Modified'), render: (i) => <span className="whitespace-nowrap tabular-nums">{formatStamp(stamps[i.path])}</span> },
              {
                key: 'actions', label: <span className="sr-only">Actions</span>, align: 'right',
                render: (i) => (i.isDir ? (
                  <span className="whitespace-nowrap">
                    <button type="button" disabled={locked} title={why || `Rename folder ${i.name}`} aria-label={`Rename folder ${i.name}`} onClick={(e) => { e.stopPropagation(); setForm({ kind: 'rename', item: i, value: i.name }); }} className="p-0.5 text-slate-300 hover:text-orange-300 disabled:opacity-40"><Pencil className="h-3 w-3" /></button>
                    <button type="button" disabled={locked} title={why || `Delete folder ${i.name}`} aria-label={`Delete folder ${i.name}`} onClick={(e) => { e.stopPropagation(); remove(i); }} className="p-0.5 text-slate-300 hover:text-rose-300 disabled:opacity-40"><Trash2 className="h-3 w-3" /></button>
                  </span>
                ) : null),
              },
            ]}
          />
        </div>
        <section aria-label="Preview" className="flex min-h-[16rem] min-w-0 flex-col @md:col-span-2 @lg:col-span-1 @lg:min-h-0">
          {selected ? (
            <>
              <div className="break-all border-b border-slate-800 px-2 py-1 font-bold text-orange-300">{selected.path}</div>
              {readError && <p role="alert" className="p-3 text-rose-300">Could not read the file: {readError}</p>}
              {!readError && !bytes && <p className="p-3 text-slate-300">Reading...</p>}
              {bytes && <FilePreview key={selected.path} name={selected.name} bytes={bytes} />}
            </>
          ) : (
            <p className="m-auto max-w-xs p-4 text-center text-slate-300">Select a file to see its decoded fields, text or hex. Nothing is changed by looking.</p>
          )}
        </section>
      </div>
      {readOnly && <p className="border-t border-slate-800 px-3 py-1 text-amber-300">{reason}</p>}
    </div>
  );
}
