import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Aperture, Camera, Download, FlaskConical, Folder, FolderOpen, HardDrive, Image as ImageIcon, LayoutGrid, List,
  Loader2, Power, RefreshCw, Trash2, Upload, Usb, Film, FileText, Maximize2, BatteryMedium, X
} from 'lucide-react';
import JSZip from 'jszip';
import { PtpDevice, requestPtpDevice, objectFormatName, PTP_OP, PTP_PROP } from '../../utils/ptpDriver';
import { PtpSession, arrangeFiles, connectError, fileKind, ptpStatus } from '../../utils/ptpSession';
import { exifRows } from '../../utils/ptpExif';
import { PTP_SAMPLE } from '../../data/samples/ptpSample';
import { confirmAction, useSessionError } from '../../utils/sessionLog';
import { DemoBanner } from '../common/DemoNotice';
import { ProductShell, EmptyState, Toolbar, ToolbarButton, ToolbarSeparator, Chip, useAccent } from '../common/product';

const fmtBytes = (n) => {
  if (n === undefined || n === null) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
};
const fmtDate = (s) => {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(s || '');
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : s || '—';
};
const SAMPLE_REASON = 'Sample device: there is no camera to talk to';
const KIND_LABEL = { all: 'All', jpeg: 'JPEG', raw: 'RAW', video: 'Video', other: 'Other' };
const KIND_ICON = { video: Film, other: FileText, raw: ImageIcon, jpeg: ImageIcon };

function saveBlob(name, parts) {
  const url = URL.createObjectURL(new Blob(parts));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Download one file into a picked folder (streamed), or through the browser's downloads. */
async function saveFile(dev, dir, handle, info, onProgress) {
  const name = info.filename || `object_${handle}`;
  if (dir) {
    const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try { await dev.downloadObject(handle, info.compressedSize, (d) => out.write(d), { onProgress }); }
    finally { await out.close(); }
  } else {
    const parts = [];
    await dev.downloadObject(handle, info.compressedSize, (d) => parts.push(d), { onProgress });
    saveBlob(name, parts);
  }
}

export default function PtpWorkbench({ session: given } = {}) {
  const [error, setError] = useSessionError('PTP');
  const errorRef = useRef(setError);
  errorRef.current = setError;
  const [session] = useState(() => given || new PtpSession({ onError: (m) => errorRef.current(m) }));
  const s = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [kind, setKind] = useState('all');
  const [sort, setSort] = useState('newest');
  const [view, setView] = useState('grid');
  const [tab, setTab] = useState('camera');
  const [autoSave, setAutoSave] = useState(false);
  const dirRef = useRef(null);
  const fileRef = useRef(null);
  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;

  const isSample = s.phase === 'sample';
  const live = s.phase === 'ready';
  const hasDevice = live || isSample;
  const shownError = s.error || error;

  // Stop polling and release the camera when the tool is closed; notice an unplug.
  useEffect(() => {
    const onGone = (e) => { if (session.dev?.transport?.device === e.device) session.lost(); };
    navigator.usb?.addEventListener?.('disconnect', onGone);
    return () => {
      navigator.usb?.removeEventListener?.('disconnect', onGone);
      session.disconnect();
    };
  }, [session]);

  useEffect(() => { if (s.focus !== null) session.readExif(s.focus); }, [session, s.focus, s.items]);

  // Tethered auto-save: every new shot is copied to the computer as it arrives.
  useEffect(() => {
    session.onNewShot = autoSave ? async (h, info) => {
      try { await saveFile(session.dev, dirRef.current, h, info); session.set({ notice: `Saved ${info.filename} to the computer.` }); }
      catch (e) { session.fail(`Auto-save of ${info.filename} failed: ${e.message}`); }
    } : null;
    return () => { session.onNewShot = null; };
  }, [session, autoSave]);
  useEffect(() => { if (!live) setAutoSave(false); }, [live]);

  const loaded = useMemo(() => s.handles.filter((h) => s.items[h]).map((h) => ({ handle: h, info: s.items[h] })), [s.handles, s.items]);
  const counts = useMemo(() => {
    const c = { all: loaded.length, jpeg: 0, raw: 0, video: 0, other: 0 };
    loaded.forEach((o) => { c[fileKind(o.info)] += 1; });
    return c;
  }, [loaded]);
  const files = useMemo(() => arrangeFiles(loaded, { kind, sort }), [loaded, kind, sort]);
  const remaining = s.handles.length - loaded.length;
  const focused = s.focus !== null && s.items[s.focus] ? { handle: s.focus, info: s.items[s.focus] } : null;
  const busy = !!s.busy;
  const offline = isSample ? SAMPLE_REASON : undefined;
  const canCapture = session.supports(PTP_OP.InitiateCapture);

  const connect = async () => {
    setError('');
    try {
      const transport = await requestPtpDevice();
      await session.connect(new PtpDevice(transport));
    } catch (err) {
      if (err?.name !== 'NotFoundError') setError(connectError(err)); // NotFoundError: picker closed
    }
  };
  const loadSample = () => { setError(''); setKind('all'); setTab('camera'); session.loadSample(PTP_SAMPLE); };
  const exit = () => { setError(''); session.disconnect(); };

  const toggleAutoSave = async (on) => {
    if (on && window.showDirectoryPicker) {
      try { dirRef.current = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch (e) { if (e.name !== 'AbortError') setError(e.message); return; }
    } else dirRef.current = null;
    setAutoSave(on);
  };

  /** Save several files: into a folder you pick (Chrome/Edge) or as one zip. */
  const downloadMany = async (pick) => {
    let dir = null;
    if (window.showDirectoryPicker) {
      try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch (e) { if (e.name !== 'AbortError') setError(e.message); return; }
    }
    await session.run('download', async () => {
      const list = await pick();
      if (!list.length) return;
      const zip = !dir && list.length > 1 ? new JSZip() : null;
      for (const [i, o] of list.entries()) {
        const onProgress = (done, total) => session.set({ progress: { done: i, total: list.length, label: `${o.info.filename} ${Math.round((done / total) * 100)}%` } });
        session.set({ progress: { done: i, total: list.length, label: o.info.filename } });
        if (zip) {
          const parts = [];
          await session.dev.downloadObject(o.handle, o.info.compressedSize, (d) => parts.push(d), { onProgress });
          zip.file(o.info.filename || `object_${o.handle}`, new Blob(parts));
        } else await saveFile(session.dev, dir, o.handle, o.info, onProgress);
      }
      if (zip) saveBlob(`${s.info?.model || 'camera'}-photos.zip`, [await zip.generateAsync({ type: 'blob' })]);
      session.set({ notice: `Saved ${list.length} file(s).` });
    });
  };
  const downloadSelected = () => downloadMany(async () => loaded.filter((o) => s.selected.has(o.handle)));
  const downloadAll = () => downloadMany(() => session.everything());

  const deleteSelected = () => {
    if (!confirmAction(`Delete ${s.selected.size} file(s) from the camera? This cannot be undone.`)) return;
    session.remove([...s.selected]);
  };

  const upload = async (file) => {
    if (!file) return;
    if (confirmAction(`Copy "${file.name}" (${fmtBytes(file.size)}) to the camera storage?`)) {
      await session.upload(file.name, new Uint8Array(await file.arrayBuffer()));
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const headerActions = hasDevice ? (
    <ToolbarButton
      icon={isSample ? X : Power}
      label={isSample ? 'Exit sample' : 'Disconnect'}
      onClick={exit}
      variant="ghost"
    />
  ) : null;

  const footer = hasDevice ? (
    <>
      <span className="text-xs text-slate-300">{[s.info.manufacturer, s.info.model].filter(Boolean).join(' ')}</span>
      <span className="text-xs text-slate-400">Firmware {s.info.deviceVersion || '—'}</span>
      <span className="text-xs text-slate-400">Serial {s.info.serialNumber || '—'}</span>
      <span className="ml-auto text-xs text-slate-300">
        {loaded.length} of {s.handles.length} file(s) loaded{s.selected.size ? ` · ${s.selected.size} selected` : ''}
      </span>
    </>
  ) : null;

  const toolbar = hasDevice ? (
    <Toolbar>
      {Object.keys(KIND_LABEL).map((k) => (
        <ToolbarButton key={k} label={`${KIND_LABEL[k]} ${counts[k]}`} active={kind === k} onClick={() => setKind(k)} />
      ))}
      <ToolbarSeparator />
      <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort files" className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100">
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="name">By name</option>
        <option value="size">Largest first</option>
      </select>
      <ToolbarButton icon={LayoutGrid} title="Thumbnail grid" active={view === 'grid'} onClick={() => setView('grid')} />
      <ToolbarButton icon={List} title="Detail list" active={view === 'list'} onClick={() => setView('list')} />
      <ToolbarSeparator />
      <ToolbarButton label="Select all" onClick={() => session.select(files.map((o) => o.handle))} disabled={!files.length} />
      <ToolbarButton label="Clear" onClick={() => session.select([])} disabled={!s.selected.size} />
      <ToolbarButton icon={RefreshCw} label="Refresh" onClick={() => session.run('list', () => session.relist())} disabled={!live || busy} title={offline} />
      {(isSample || (live && s.info.operationsSupported.includes(PTP_OP.SendObject) && s.info.operationsSupported.includes(PTP_OP.SendObjectInfo))) && (
        <>
          <input ref={fileRef} type="file" className="hidden" aria-label="File to upload" onChange={(e) => upload(e.target.files?.[0])} />
          <ToolbarButton icon={Upload} label="Upload" onClick={() => fileRef.current?.click()} disabled={!live || busy} title={offline || 'Copy a file from this computer to the camera'} />
        </>
      )}
    </Toolbar>
  ) : null;

  return (
    <ProductShell
      title="PTP / MTP Camera"
      subtitle="Tethered capture and import over USB"
      icon={Camera}
      accent="orange"
      surface="carbon"
      brand="TETHER-1"
      status={ptpStatus(s)}
      actions={headerActions}
      toolbar={toolbar}
      footer={footer}
    >
      {isSample && <DemoBanner className="shrink-0">Placeholder pictures, no hardware. Camera actions are disabled.</DemoBanner>}
      {!webUsbAvailable && !isSample && (
        <div className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          WebUSB needs a Chromium browser (Chrome or Edge) over HTTPS or localhost.
        </div>
      )}
      {shownError && (
        <div role="alert" className="shrink-0 rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{shownError}</div>
      )}

      {!hasDevice ? (
        <EmptyState
          icon={s.phase === 'connecting' ? Loader2 : Camera}
          title={s.phase === 'connecting' ? 'Opening the camera...' : 'Plug in a camera'}
          body={(
            <>
              <p>Connect a camera or phone by USB, switch it on and unlock it. On a phone choose <b className="text-slate-200">Transfer photos / PTP</b> in the USB notification.</p>
              <p className="mt-1">No camera at hand? The sample device fills every panel with invented data.</p>
            </>
          )}
          action={(
            <>
              <ToolbarButton icon={Usb} label="Connect camera" variant="primary" onClick={connect} disabled={!webUsbAvailable || s.phase === 'connecting'} />
              <ToolbarButton icon={FlaskConical} label="Sample device" onClick={loadSample} />
            </>
          )}
        />
      ) : (
        <div className="-mx-3 -mb-3 flex shrink-0 flex-col border-t border-slate-800 @lg:min-h-0 @lg:flex-1 @lg:shrink">
          <div className="flex flex-col @lg:min-h-0 @lg:flex-1 @lg:flex-row @lg:overflow-hidden">
            <Rail s={s} session={session} />
            <main className="order-1 flex min-w-0 shrink-0 flex-col @lg:order-2 @lg:min-h-0 @lg:flex-1 @lg:shrink">
              <Loupe s={s} session={session} focused={focused} live={live} offline={offline} />
              <div className="order-1 bg-slate-950/70 p-2 @lg:order-2 @lg:min-h-[120px] @lg:flex-1 @lg:overflow-auto">
                {files.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-300">
                    {busy ? 'Reading the card...' : loaded.length ? `No ${KIND_LABEL[kind]} files among the loaded files.` : 'No files in this folder.'}
                  </p>
                ) : view === 'grid' ? <Grid files={files} s={s} session={session} /> : <FileList files={files} s={s} session={session} />}
                {remaining > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 py-2 text-xs text-slate-300">
                    <span>{remaining} more not loaded yet. Sorting and filters cover loaded files.</span>
                    <ToolbarButton label="Load more" onClick={() => session.run('list', () => session.loadMore())} disabled={busy} />
                    <ToolbarButton label="Load all" onClick={() => session.run('list', () => session.loadMore(remaining))} disabled={busy} />
                  </div>
                )}
              </div>
            </main>
            <SidePanel s={s} session={session} tab={tab} setTab={setTab} focused={focused} live={live} offline={offline} />
          </div>

          <CaptureBar
            s={s} busy={busy} live={live} offline={offline} canCapture={canCapture || isSample}
            onCapture={() => session.capture()}
            autoSave={autoSave} onAutoSave={toggleAutoSave}
            onDownloadSelected={downloadSelected} onDownloadAll={downloadAll}
            onDelete={deleteSelected} canDelete={session.supports(PTP_OP.DeleteObject)}
          />
        </div>
      )}
    </ProductShell>
  );
}

const PaneTitle = ({ children, right }) => (
  <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-2 py-1">
    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">{children}</h3>
    {right}
  </div>
);

function Rail({ s, session }) {
  const a = useAccent();
  const open = (id) => (s.sample ? session.openFolder(id) : session.run('list', () => session.openFolder(id)));
  const known = new Set(s.folders.map((f) => f.handle));
  const rows = [];
  const walk = (parent, depth) => s.folders
    .filter((f) => (parent === 0 ? !known.has(f.parent) : f.parent === parent))
    .forEach((f) => { rows.push({ ...f, depth }); if (depth < 8) walk(f.handle, depth + 1); });
  walk(0, 1);
  const row = (id, label, depth, Icon) => (
    <button
      key={id} type="button" onClick={() => open(id)} disabled={!!s.busy} aria-current={s.folderId === id}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
      className={`flex w-full items-center gap-2 py-1 pr-2 text-left text-xs ${s.folderId === id ? `${a.bg} ${a.text} font-bold` : 'text-slate-200 hover:bg-slate-800'}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{label}</span>
    </button>
  );
  return (
    <nav aria-label="Storage and folders" className="order-2 flex shrink-0 flex-col border-slate-800 bg-slate-950 @lg:order-1 @lg:w-52 @lg:overflow-auto @lg:border-r">
      <PaneTitle>Storage</PaneTitle>
      {s.storages.length === 0 && <p className="px-2 py-2 text-xs text-slate-300">No storage reported. Unlock the phone or insert a card.</p>}
      {s.storages.map((st) => {
        const used = st.maxCapacity ? Math.min(100, Math.round((1 - st.freeSpace / st.maxCapacity) * 100)) : null;
        return (
          <div key={st.id} className="space-y-1 px-2 py-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
              <HardDrive className={`h-4 w-4 shrink-0 ${a.text}`} aria-hidden="true" />
              <span className="truncate">{st.description || `Store ${st.id.toString(16)}`}{st.volumeLabel ? ` · ${st.volumeLabel}` : ''}</span>
            </div>
            {used !== null && (
              <>
                <div className="h-1.5 overflow-hidden rounded bg-slate-800"><div className={`h-full bg-current ${a.text}`} style={{ width: `${used}%` }} /></div>
                <div className="text-xs text-slate-300">{fmtBytes(st.freeSpace)} free of {fmtBytes(st.maxCapacity)}</div>
              </>
            )}
            {st.readOnly && <Chip accent="amber">read-only</Chip>}
          </div>
        );
      })}
      <PaneTitle>Folders</PaneTitle>
      <div className="py-1">
        {row('all', 'All files', 0, ImageIcon)}
        {row('root', 'Card root', 0, HardDrive)}
        {rows.map((f) => row(f.handle, f.name, f.depth, s.folderId === f.handle ? FolderOpen : Folder))}
      </div>
    </nav>
  );
}

function Loupe({ s, session, focused, live, offline }) {
  if (!focused) return <div className="order-2 flex h-16 shrink-0 items-center justify-center border-b border-slate-800 bg-slate-950 text-xs text-slate-300 @lg:order-1 @lg:h-24">Select a file to view it.</div>;
  const { handle, info } = focused;
  const full = s.preview?.handle === handle ? s.preview.url : null;
  const src = full || s.thumbs[handle];
  const Icon = KIND_ICON[fileKind(info)];
  return (
    <figure data-testid="ptp-loupe" className="relative order-2 m-0 flex h-44 shrink-0 flex-col border-b border-t border-slate-800 bg-slate-950 @lg:order-1 @lg:h-[42%] @lg:min-h-[130px] @lg:border-t-0">
      <div className="flex min-h-0 flex-1 items-center justify-center p-2">
        {src ? <img src={src} alt={info.filename} className="h-full w-full object-contain" /> : <Icon className="h-12 w-12 text-slate-400" aria-hidden="true" />}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-800 bg-slate-900/80 px-2 py-1 text-xs">
        <b className="text-slate-100">{info.filename || `#${handle}`}</b>
        <span className="text-slate-300">{info.imagePixWidth ? `${info.imagePixWidth}×${info.imagePixHeight}` : objectFormatName(info.objectFormat)}</span>
        <span className="text-slate-300">{fmtBytes(info.compressedSize)}</span>
        <span className="text-slate-300">{src && !full ? 'thumbnail' : ''}</span>
        <span className="ml-auto">
          <ToolbarButton
            icon={s.busy === 'preview' ? Loader2 : Maximize2} label="Full view"
            onClick={() => session.loadPreview(handle)}
            disabled={!live || !!s.busy || fileKind(info) !== 'jpeg'}
            title={offline || (fileKind(info) !== 'jpeg' ? 'Only JPEG files can be shown full size' : 'Fetch the whole picture from the camera')}
          />
        </span>
      </figcaption>
    </figure>
  );
}

function Check({ checked, onChange, label }) {
  return <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} className="h-4 w-4 accent-orange-400" />;
}

function Grid({ files, s, session }) {
  const a = useAccent();
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2 p-0">
      {files.map(({ handle, info }) => {
        const Icon = KIND_ICON[fileKind(info)];
        const selected = s.selected.has(handle);
        return (
          <li key={handle} data-testid="ptp-tile" className={`relative overflow-hidden rounded-md border-2 ${selected ? `${a.border} ${a.bg}` : s.focus === handle ? 'border-slate-300' : 'border-transparent'}`}>
            <button type="button" onClick={() => session.focus(handle)} className="block w-full text-left">
              <span className="flex aspect-[3/2] items-center justify-center bg-slate-900">
                {s.thumbs[handle] ? <img src={s.thumbs[handle]} alt="" className="h-full w-full object-cover" /> : <Icon className="h-7 w-7 text-slate-400" aria-hidden="true" />}
              </span>
              <span className="block truncate px-1 py-0.5 text-xs text-slate-100">{info.filename || `#${handle}`}</span>
            </button>
            <span className="absolute left-1 top-1 flex rounded bg-slate-950/80 p-0.5"><Check checked={selected} onChange={() => session.toggle(handle)} label={`Select ${info.filename}`} /></span>
            {fileKind(info) !== 'jpeg' && <span className="pointer-events-none absolute right-1 top-1 rounded bg-slate-950/90 px-1 text-[10px] font-bold uppercase text-slate-100">{fileKind(info)}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function FileList({ files, s, session }) {
  const a = useAccent();
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse whitespace-nowrap text-left text-xs">
        <thead className="text-slate-300">
          <tr className="border-b border-slate-700">
            {['', 'Name', 'Format', 'Size', 'Dimensions', 'Captured'].map((h, i) => <th key={h || i} scope="col" className="px-2 py-1 font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {files.map(({ handle, info }) => (
            <tr key={handle} onClick={() => session.focus(handle)} className={`cursor-pointer border-b border-slate-800 text-slate-100 ${s.focus === handle ? a.bg : 'hover:bg-slate-800/60'}`}>
              <td className="px-2 py-1" onClick={(e) => e.stopPropagation()}><Check checked={s.selected.has(handle)} onChange={() => session.toggle(handle)} label={`Select ${info.filename}`} /></td>
              <td className="px-2 py-1">{info.filename || `#${handle}`}</td>
              <td className="px-2 py-1 text-slate-300">{objectFormatName(info.objectFormat)}</td>
              <td className="px-2 py-1 text-right tabular-nums">{fmtBytes(info.compressedSize)}</td>
              <td className="px-2 py-1 text-slate-300">{info.imagePixWidth ? `${info.imagePixWidth}×${info.imagePixHeight}` : '—'}</td>
              <td className="px-2 py-1 text-slate-300">{fmtDate(info.captureDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Row = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-2 py-1 text-xs">
    <span className="text-slate-300">{label}</span>
    <span className="min-w-0 break-all text-right font-semibold text-slate-100">{children}</span>
  </div>
);

function SidePanel({ s, session, tab, setTab, focused, live, offline }) {
  const a = useAccent();
  const tabs = [['camera', 'Camera'], ['file', 'File info'], ['events', 'Events']];
  const canSet = session.supports(PTP_OP.SetDevicePropValue);
  const exif = focused ? s.exif[focused.handle] : null;
  return (
    <aside className="order-3 flex shrink-0 flex-col border-t border-slate-800 bg-slate-950 @lg:w-72 @lg:min-h-0 @lg:border-l @lg:border-t-0">
      <div role="tablist" className="flex shrink-0 border-b border-slate-800 bg-slate-900/80">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`flex-1 border-b-2 px-2 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? `border-current ${a.text}` : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'camera' && (
          <>
            <div className="flex items-center gap-2 px-2 py-2">
              <BatteryMedium className={`h-5 w-5 ${a.text}`} aria-hidden="true" />
              <span className="text-xs text-slate-300">Battery</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                {s.battery !== null && <div className={`h-full ${s.battery < 20 ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${s.battery}%` }} />}
              </div>
              <b className="tabular-nums text-slate-100">{s.battery === null ? 'not reported' : `${s.battery}%`}</b>
            </div>
            <PaneTitle right={(
              <button type="button" onClick={() => session.run('prop', () => session.refreshProps())} disabled={!live || !!s.busy} title={offline || 'Read the settings again'} aria-label="Read settings again" className="text-slate-200 disabled:opacity-40">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}>Camera settings</PaneTitle>
            {s.props.filter((p) => p.code !== PTP_PROP.BatteryLevel).map((p) => (
              <Row key={p.code} label={p.name}>
                {p.writable && p.options && canSet ? (
                  <select value={p.value} disabled={!live || !!s.busy} title={offline} aria-label={p.name} onChange={(e) => session.setProp(p.code, e.target.value)}
                    className="max-w-[11rem] rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-xs font-semibold text-slate-100 disabled:opacity-60">
                    {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : <>{p.display}{!p.writable && <span className="ml-1 text-xs font-normal text-slate-400">read-only</span>}</>}
              </Row>
            ))}
            {s.props.length === 0 && <p className="px-2 py-2 text-xs text-slate-300">This device reports no camera settings.</p>}
          </>
        )}
        {tab === 'file' && (focused ? (
          <>
            <PaneTitle>File</PaneTitle>
            <Row label="Name">{focused.info.filename || `#${focused.handle}`}</Row>
            <Row label="Format">{objectFormatName(focused.info.objectFormat)}</Row>
            <Row label="Size">{fmtBytes(focused.info.compressedSize)}</Row>
            <Row label="Dimensions">{focused.info.imagePixWidth ? `${focused.info.imagePixWidth}×${focused.info.imagePixHeight}` : '—'}</Row>
            <Row label="Captured">{fmtDate(focused.info.captureDate)}</Row>
            <Row label="Protected">{focused.info.protectionStatus ? 'yes' : 'no'}</Row>
            <Row label="Object handle">0x{focused.handle.toString(16)}</Row>
            <PaneTitle>EXIF</PaneTitle>
            {exif && exifRows(exif.fields).map(([k, v]) => <Row key={k} label={k}>{v}</Row>)}
            {exif?.warning && <p className="px-2 py-2 text-xs text-amber-200">{exif.warning}</p>}
            {!exif && <p className="px-2 py-2 text-xs text-slate-300">{fileKind(focused.info) === 'jpeg' ? 'Press Full view to read EXIF from this picture.' : 'EXIF is read from JPEG files only.'}</p>}
          </>
        ) : <p className="px-2 py-2 text-xs text-slate-300">Select a file.</p>)}
        {tab === 'events' && (
          <>
            <label className="flex items-center gap-2 px-2 py-2 text-xs text-slate-100">
              <Check checked={s.listening} onChange={(e) => session.listen(e.target.checked)} label="Listen for camera events" />
              Listen for camera events
            </label>
            {!live && <p className="px-2 pb-1 text-xs text-slate-400">{offline || 'Not connected.'}</p>}
            {s.events.length === 0 && <p className="px-2 py-2 text-xs text-slate-300">Press the shutter or change a setting on the camera and it appears here.</p>}
            <ol className="m-0 list-none p-0">
              {s.events.map((ev, i) => (
                <li key={i} className="flex gap-2 border-b border-slate-800/80 px-2 py-1 text-xs">
                  <time className="tabular-nums text-slate-400">{ev.at}</time>
                  <span className={`font-bold ${a.text}`}>{ev.name}</span>
                  <span className="break-all text-slate-300">{ev.params.map((x) => `0x${x.toString(16)}`).join(', ')}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </aside>
  );
}

function CaptureBar({ s, busy, live, offline, canCapture, onCapture, autoSave, onAutoSave, onDownloadSelected, onDownloadAll, onDelete, canDelete }) {
  const a = useAccent();
  const value = (code) => s.props.find((p) => p.code === code)?.display;
  const dials = [['Shutter', PTP_PROP.ExposureTime], ['Aperture', PTP_PROP.FNumber], ['ISO', PTP_PROP.ExposureIndex], ['EV', PTP_PROP.ExposureBiasCompensation]];
  const n = s.selected.size;
  // One primary action: the shutter, or Download when the camera cannot be fired remotely.
  const download = canCapture ? 'ghost' : 'primary';
  return (
    <div className="sticky -bottom-3 z-10 shrink-0 border-t border-slate-700 bg-slate-900 @lg:static">
      {(s.progress || s.notice) && (
        <div role="status" className="flex items-center gap-2 border-b border-slate-800 px-3 py-1 text-xs text-slate-100">
          {s.progress ? (
            <>
              <span className="truncate">{s.progress.label}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded bg-slate-800"><span className={`block h-full bg-current ${a.text}`} style={{ width: `${(s.progress.done / s.progress.total) * 100}%` }} /></span>
              <span className="tabular-nums">{s.progress.done} / {s.progress.total}</span>
            </>
          ) : <span className="text-emerald-300">{s.notice}</span>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2">
        <dl className="m-0 hidden gap-4 @md:flex">
          {dials.map(([label, code]) => (
            <div key={label}>
              <dt className="text-xs text-slate-300">{label}</dt>
              <dd className="m-0 font-display text-2xl font-bold tabular-nums leading-tight text-slate-50">{value(code)?.replace(/^ISO /, '') || '--'}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-center gap-3">
          {canCapture && (
            <button type="button" onClick={onCapture} disabled={!live || busy} title={offline || 'Take a picture'} aria-label="Capture"
              className={`flex h-14 w-14 items-center justify-center rounded-full border-4 border-slate-200 disabled:opacity-40 ${a.solid} ${a.glow} active:scale-95`}>
              {s.busy === 'capture' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Aperture className="h-7 w-7" />}
            </button>
          )}
          <div className="space-y-1">
            <div className="hidden text-xs font-bold uppercase tracking-widest text-slate-100 @md:block">{canCapture ? 'Capture' : 'No remote shutter'}</div>
            <label className="flex items-center gap-1.5 text-xs text-slate-300" title={offline}>
              <input type="checkbox" checked={autoSave} disabled={!live} onChange={(e) => onAutoSave(e.target.checked)} className="h-3.5 w-3.5 accent-orange-400" />
              <span>Auto-save<span className="hidden @md:inline"> new shots</span></span>
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ToolbarButton icon={Download} label={<><span className="hidden @md:inline">Download </span>{n ? `${n} selected` : 'selected'}</>} variant={n ? download : 'ghost'} onClick={onDownloadSelected} disabled={!live || busy || !n} title={offline} />
          <ToolbarButton icon={Download} label={<><span className="hidden @md:inline">Download </span>all</>} variant={n ? 'ghost' : download} onClick={onDownloadAll} disabled={!live || busy || !s.handles.length} title={offline} />
          {(canDelete || offline) && <ToolbarButton icon={Trash2} label={<span className="hidden @md:inline">Delete</span>} variant="danger" onClick={onDelete} disabled={!live || busy || !n} title={offline || 'Delete the selected files'} />}
        </div>
      </div>
    </div>
  );
}
