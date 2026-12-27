import React, { useState, useEffect } from 'react';
import { BookOpen, Cpu, Search, ExternalLink, ListChecks, X, Copy, Check, PlugZap } from 'lucide-react';
import {
  ProductShell, Toolbar, ToolbarButton, SplitPane, EmptyState, DataTable, Chip
} from './common/product';
import { USB_CHIP_DATABASE, identifyUsbDevice, shortChipLabel, identifyUsbChip } from '../utils/usbDatabase';
import { parseVidPid, formatVidPid, searchIds, lookupClass, usbIdsVersion } from '../utils/usbIds';
import {
  CATEGORIES, buildResults, categoryLabel, linuxDriverOf, identifyDeviceList, deviceListCsv, EXAMPLE_DEVICE_LIST
} from '../utils/chipLookup';

const hex4 = (n) => Number(n).toString(16).padStart(4, '0');
const CLASS_QUERY = /^class\s+([0-9a-f]{2})(?:[:\s/]+([0-9a-f]{2}))?(?:[:\s/]+([0-9a-f]{2}))?$/i;
const EXAMPLES = ['10c4:ea60', 'ch340', 'ftdi', 'USB\\VID_0403&PID_6001', 'class 08:06:50'];
const HIT_LIMIT = 200;

/** udev rule that gives the logged-in user access to a device (lsusb-style ids). */
export function udevRule(vid, pid) {
  return `SUBSYSTEM=="usb", ATTRS{idVendor}=="${hex4(vid)}", ATTRS{idProduct}=="${hex4(pid)}", MODE="0660", TAG+="uaccess"`;
}

/** Windows hardware id, as shown in Device Manager. */
export function hardwareId(vid, pid) {
  return `USB\\VID_${hex4(vid).toUpperCase()}&PID_${hex4(pid).toUpperCase()}`;
}

function CopyBtn({ text, label }) {
  const [done, setDone] = useState(false);
  return (
    <ToolbarButton
      icon={done ? Check : Copy}
      label={done ? 'Copied' : label}
      active={done}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); } catch (e) { /* clipboard blocked */ }
      }}
    />
  );
}

const Id = ({ value }) => <span className="whitespace-nowrap text-xs font-bold uppercase text-sky-300">{value}</span>;

export default function HardwareIntelligenceModal({ isOpen, onClose, portInfo }) {
  const [view, setView] = useState('lookup');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selected, setSelected] = useState(null);     // { key, vid, pid }
  const [recent, setRecent] = useState([]);
  const [idsInfo, setIdsInfo] = useState(null);       // usb.ids version, once the chunk has loaded
  const [idsError, setIdsError] = useState('');
  const [found, setFound] = useState({ query: '', hits: [] });
  const [classResult, setClassResult] = useState(null);
  const [detail, setDetail] = useState(null);         // merged data for `selected`
  const [listText, setListText] = useState('');
  const [list, setList] = useState(null);             // decoded pasted list

  const vendorId = portInfo?.usbVendorId;
  const productId = portInfo?.usbProductId;
  // A PID of 0x0000 is valid, so compare against null.
  const port = vendorId != null && productId != null
    ? { key: formatVidPid(vendorId, productId), vid: vendorId, pid: productId }
    : null;

  // The usb.ids chunk is only fetched once the window is first opened.
  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    usbIdsVersion().then((v) => { if (live) setIdsInfo(v); }).catch((e) => { if (live) setIdsError(e.message || 'usb.ids failed to load'); });
    return () => { live = false; };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && port) setSelected(port);
  }, [isOpen, port?.key]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    const q = query.trim();
    setClassResult(null);
    const cm = CLASS_QUERY.exec(q);
    if (!q || cm) setFound({ query: q, hits: [] });
    if (!q) return undefined;
    (async () => {
      try {
        if (cm) {
          const parts = [cm[1], cm[2], cm[3]].filter(Boolean).map((x) => parseInt(x, 16));
          const r = await lookupClass(parts[0], parts[1] ?? null, parts[2] ?? null);
          if (live) setClassResult({ parts, r });
          return;
        }
        const hits = await searchIds(q, HIT_LIMIT);
        if (live) setFound({ query: q, hits });
      } catch (e) { if (live) setIdsError(e.message || 'usb.ids lookup failed'); }
    })();
    return () => { live = false; };
  }, [isOpen, query]);

  useEffect(() => {
    if (!isOpen || !selected) { setDetail(null); return undefined; }
    let live = true;
    identifyUsbDevice(selected.vid, selected.pid ?? undefined).then((r) => {
      if (live) setDetail({ ...r, forKey: selected.key });
    });
    return () => { live = false; };
  }, [isOpen, selected?.key]);

  if (!isOpen) return null;

  const isClass = CLASS_QUERY.test(query.trim());
  const rows = isClass ? [] : buildResults(query, category, found.query === query.trim() ? found.hits : []);

  const open = (row) => {
    setSelected({ key: row.key, vid: row.vid, pid: row.pid });
    setRecent((r) => [row, ...r.filter((x) => x.key !== row.key)].slice(0, 6));
  };

  // Typing only filters; a complete VID:PID also opens its spec sheet.
  const search = (text) => {
    setQuery(text);
    const id = parseVidPid(text.trim());
    if (id && id.pid != null) setSelected({ key: formatVidPid(id.vid, id.pid), ...id });
    else if (!port) setSelected(null);
  };

  const submit = async (e) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q || isClass) return;
    let hits = found.query === q ? found.hits : [];
    if (!hits.length) {
      try { hits = await searchIds(q, HIT_LIMIT); } catch (err) { setIdsError(err.message); }
      setFound({ query: q, hits });
    }
    const top = buildResults(q, category, hits)[0];
    if (top) open(top);
  };

  const decode = async (text = listText) => {
    try { setList(await identifyDeviceList(text)); } catch (e) { setIdsError(e.message || 'lookup failed'); }
  };

  const openFromList = (row) => {
    setView('lookup'); setCategory('all'); setQuery(row.key);
    open({ key: row.key, vid: row.vid, pid: row.pid, name: row.info.chip, vendor: row.info.manufacturer });
  };

  const status = idsError
    ? { state: 'error', label: 'Index failed' }
    : idsInfo ? { state: 'ready', label: `usb.ids ${idsInfo.version}` } : { state: 'busy', label: 'Loading index' };

  const toolbar = (
    <Toolbar>
      <ToolbarButton icon={Search} label="Part lookup" active={view === 'lookup'} onClick={() => setView('lookup')} />
      <ToolbarButton icon={ListChecks} label="Paste device list" active={view === 'list'} onClick={() => setView('list')} />
      <a href="./wiki/index.html?tool=intel-modal" target="_blank" rel="noopener noreferrer" className="ml-auto flex items-center gap-1.5 px-2 text-xs font-bold text-slate-300 hover:text-sky-300">
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> How-to
      </a>
    </Toolbar>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 font-mono backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Chip Intelligence" className="h-[92vh] w-full max-w-6xl rounded-xl bg-cyber-dark" onClick={(e) => e.stopPropagation()}>
        <ProductShell
          title="Chip Intelligence"
          subtitle="USB part and device-ID catalogue"
          icon={Cpu}
          accent="sky"
          surface="paper"
          brand="CHIP-DB"
          status={status}
          actions={<ToolbarButton icon={X} title="Close" onClick={onClose} />}
          toolbar={toolbar}
          footer={(
            <>
              <span>Check the VCCIO voltage jumper before wiring a 3.3 V microcontroller.</span>
              {idsInfo && <span>Names: usb.ids {idsInfo.version} (BSD-3-Clause).</span>}
              <span>{Object.keys(USB_CHIP_DATABASE).length} parts with hardware notes.</span>
            </>
          )}
        >
          {idsError && <div role="alert" className="shrink-0 text-xs text-rose-300">usb.ids: {idsError}</div>}
          {view === 'lookup' ? (
            <>
              <form onSubmit={submit} className="flex shrink-0 flex-wrap items-stretch gap-2">
                <div className="relative min-w-0 flex-1 basis-60">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-sky-300" aria-hidden="true" />
                  <input
                    data-testid="chip-search"
                    type="text"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    aria-label="Search by VID:PID, hardware ID, chip, vendor or class"
                    placeholder="VID:PID, hardware ID, chip, vendor or class 02:02:01"
                    className="h-10 w-full rounded-md border border-sky-500/50 bg-slate-950 pl-10 pr-3 text-sm text-slate-100 outline-none placeholder:text-slate-400 focus:border-sky-300"
                  />
                </div>
                <button type="submit" className="h-10 rounded-md bg-sky-400 px-5 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-sky-300">Look up</button>
              </form>

              <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                <span className="text-slate-400">{recent.length ? 'Recent' : 'Try'}</span>
                {(recent.length ? recent.map((r) => r.key) : EXAMPLES).map((x) => (
                  <button key={x} type="button" onClick={() => { setCategory('all'); search(x); }} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-slate-200 hover:border-sky-500/60">{x}</button>
                ))}
              </div>

              <div role="group" aria-label="Part category" className="flex shrink-0 flex-wrap items-center gap-1 border-y border-slate-800 py-1.5">
                {CATEGORIES.map((c) => (
                  <ToolbarButton key={c.id} label={c.label} active={category === c.id} onClick={() => setCategory(c.id)} />
                ))}
                <span data-testid="result-count" className="ml-auto text-xs text-slate-300">
                  {rows.length}{found.hits.length >= HIT_LIMIT && category === 'all' ? '+' : ''} result{rows.length === 1 ? '' : 's'}
                </span>
              </div>

              {port && (
                <div className="flex shrink-0 flex-wrap items-center gap-2 border-l-2 border-emerald-400 bg-emerald-500/10 px-3 py-1.5 text-xs text-slate-100">
                  <PlugZap className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  <span>Connected serial port <b className="uppercase">{port.key}</b> ({shortChipLabel(identifyUsbChip(port.vid, port.pid))})</span>
                  <ToolbarButton label="Show part" onClick={() => setSelected(port)} />
                </div>
              )}

              <SplitPane
                initial={0.52}
                min={300}
                left={(
                  <div className={`${rows.length > 5 ? 'h-72' : ''} shrink-0 @md:h-auto @md:min-h-0 @md:flex-1 @md:shrink`}>
                    <DataTable
                      maxHeight="100%"
                      rows={rows}
                      rowKey="key"
                      selectedKey={selected?.key}
                      onRowClick={open}
                      empty={isClass ? 'Class codes have no parts list; see the sheet.'
                        : category !== 'all' ? 'No part with hardware notes matches in this category. Choose All to search usb.ids.' : 'Nothing matches.'}
                      columns={[
                        { key: 'key', label: 'VID:PID', width: '6.5rem', render: (r) => <Id value={r.key} /> },
                        {
                          key: 'name', label: 'Part', render: (r) => (
                            <span className="block text-xs">
                              <span className="block text-slate-100">{r.name}</span>
                              <span className="block text-slate-400">{r.vendor}</span>
                            </span>
                          )
                        },
                        {
                          key: 'source', label: 'Data', width: '4.5rem',
                          render: (r) => r.source === 'curated' ? <Chip>notes</Chip> : <span className="text-xs text-slate-400">{r.source === 'none' ? 'not found' : 'name'}</span>
                        }
                      ]}
                    />
                  </div>
                )}
                right={classResult || isClass ? <ClassSheet result={classResult} />
                  : selected ? <SpecSheet selected={selected} data={detail?.forKey === selected.key ? detail : null} onVendor={() => { setCategory('all'); search(hex4(selected.vid)); setSelected(null); }} />
                    : <EmptyState icon={Cpu} title="No part selected" body="Type a VID:PID, a Windows hardware ID or a chip name, or click a row. Unplugged boards work too: the ID is all that is needed." />}
              />
            </>
          ) : (
            <DeviceList text={listText} setText={setListText} list={list} setList={setList} decode={decode} onOpen={openFromList} />
          )}
        </ProductShell>
      </div>
    </div>
  );
}

function SpecTable({ rows }) {
  return (
    <table className="w-full border-collapse text-xs">
      <tbody>
        {rows.map(([label, value, tone]) => (
          <tr key={label} className="border-b border-slate-800">
            <th scope="row" className="w-28 py-1.5 pr-3 text-left align-top font-normal text-slate-400">{label}</th>
            <td className={`break-words py-1.5 align-top ${tone || 'text-slate-100'}`}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SpecSheet({ selected, data, onVendor }) {
  if (!data) return <div className="text-xs text-slate-300">Looking up {selected.key.toUpperCase()}...</div>;
  const { vid, pid, key } = selected;
  const vendorOnly = pid == null;
  const vendor = data.vendorName || (data.curated ? data.manufacturer : null);
  const curated = data.curated && !vendorOnly;
  const product = data.productName || (curated ? data.chip : null);
  const source = curated ? (data.vendorName ? 'Curated hardware notes + usb.ids' : 'Curated hardware notes')
    : data.vendorName ? 'usb.ids name only' : 'Not found in usb.ids or the curated list';
  const driver = linuxDriverOf(key);
  const V = hex4(vid).toUpperCase();
  const P = vendorOnly ? '' : hex4(pid).toUpperCase();
  const muted = 'text-slate-300';
  const spec = [
    ['Vendor', vendor || 'Unknown vendor'],
    ['Product', vendorOnly ? 'Vendor entry (no product ID)' : product || '(product not listed)'],
    ['Vendor ID', `0x${V}`],
    ...(vendorOnly ? [] : [['Product ID', `0x${P}`]]),
    ['Part class', categoryLabel(key) || 'Not classified', categoryLabel(key) ? undefined : muted],
    ['Logic voltage', curated ? data.voltage : 'unknown for this product', curated ? 'text-amber-300' : muted],
    ['Auto-reset', curated ? data.autoReset : 'unknown for this product', curated ? 'text-emerald-300' : muted],
    ['Linux driver', driver || 'Not recorded', driver ? undefined : muted],
    ['Driver notes', curated ? data.notes : 'No curated notes. Check the datasheet before wiring.', curated ? undefined : muted],
    ['Data source', source, muted]
  ];
  return (
    <article data-testid="spec-sheet" className="flex min-w-0 flex-col gap-2 border-t-2 border-sky-400 pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-2xl font-bold tracking-wider text-sky-300">{key.toUpperCase()}</span>
        {curated && <Chip>{categoryLabel(key) || 'part'}</Chip>}
      </div>
      <h3 className="text-sm font-bold text-slate-100">{curated ? data.chip : product ? `${vendor} ${product}` : vendor || 'Unknown device'}</h3>
      <Toolbar>
        <CopyBtn text={key} label={vendorOnly ? 'Copy VID' : 'Copy VID:PID'} />
        {!vendorOnly && <CopyBtn text={hardwareId(vid, pid)} label="Copy hardware ID" />}
        {!vendorOnly && <CopyBtn text={udevRule(vid, pid)} label="Copy udev rule" />}
        <CopyBtn text={spec.map(([l, v]) => `${l}: ${v}`).join('\n')} label="Copy spec sheet" />
        <ToolbarButton label="All products from this vendor" onClick={onVendor} />
      </Toolbar>
      <SpecTable rows={spec} />
      {!vendorOnly && (
        <div className="rounded border border-slate-800 bg-slate-950 p-2 text-xs">
          <div className="text-slate-400">udev rule</div>
          <code className="block break-all text-slate-200">{udevRule(vid, pid)}</code>
          <div className="mt-1.5 text-slate-400">Windows hardware ID</div>
          <code className="block break-all text-slate-200">{hardwareId(vid, pid)}</code>
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-xs">
        <a href={`https://devicehunt.com/view/type/usb/vendor/${V}${vendorOnly ? '' : `/device/${P}`}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sky-300 hover:underline">
          <ExternalLink className="h-3 w-3" aria-hidden="true" /> Device Hunt
        </a>
        <a href={`https://www.the-sz.com/products/usbid/index.php?v=${V}${vendorOnly ? '' : `&p=${P}`}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sky-300 hover:underline">
          <ExternalLink className="h-3 w-3" aria-hidden="true" /> the-sz.com
        </a>
      </div>
    </article>
  );
}

function ClassSheet({ result }) {
  if (!result) return <div className="text-xs text-slate-300">Looking up class code...</div>;
  const hex2 = (n) => (n == null ? '--' : n.toString(16).padStart(2, '0'));
  const { parts, r } = result;
  return (
    <article data-testid="class-sheet" className="flex flex-col gap-2 border-t-2 border-sky-400 pt-2">
      <span className="text-2xl font-bold tracking-wider text-sky-300">CLASS {parts.map(hex2).join(':')}</span>
      {r ? (
        <SpecTable rows={[
          ['Class', `${hex2(parts[0])}  ${r.class}`],
          ['Subclass', parts[1] == null ? 'not given' : `${hex2(parts[1])}  ${r.subclass || 'not listed'}`],
          ['Protocol', parts[2] == null ? 'not given' : `${hex2(parts[2])}  ${r.protocol || 'not listed'}`]
        ]} />
      ) : <p className="text-xs text-slate-200">Not in usb.ids.</p>}
    </article>
  );
}

function DeviceList({ text, setText, list, setList, decode, onOpen }) {
  return (
    <>
      <p className="shrink-0 text-xs text-slate-300">
        Paste output from <b className="text-slate-100">lsusb</b>, Device Manager hardware IDs, <b className="text-slate-100">usbipd list</b>, udev rules or dmesg. One device per line. Nothing is uploaded.
      </p>
      <textarea
        data-testid="device-list-input"
        aria-label="Pasted device list"
        value={text}
        onChange={(e) => { setText(e.target.value); setList(null); }}
        placeholder="Bus 001 Device 004: ID 10c4:ea60"
        spellCheck={false}
        className="h-40 shrink-0 resize-y rounded-md border border-slate-700 bg-slate-950 p-2 text-xs leading-relaxed text-slate-100 outline-none placeholder:text-slate-400 focus:border-sky-400"
      />
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" disabled={!text.trim()} onClick={() => decode()} className="h-9 rounded-md bg-sky-400 px-5 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-sky-300 disabled:opacity-40">Identify devices</button>
        <ToolbarButton label="Load example" onClick={() => { setText(EXAMPLE_DEVICE_LIST); setList(null); }} />
        <ToolbarButton label="Clear" disabled={!text} onClick={() => { setText(''); setList(null); }} />
        {list?.rows.length > 0 && (
          <>
            <CopyBtn text={deviceListCsv(list.rows)} label="Copy CSV" />
            <CopyBtn text={[...new Set(list.rows.map((r) => udevRule(r.vid, r.pid)))].join('\n')} label="Copy all udev rules" />
          </>
        )}
      </div>
      {!list ? (
        <EmptyState icon={ListChecks} title="No list decoded" body="Paste your device list above (or load the example), then press Identify devices." />
      ) : (
        <>
          <div data-testid="list-summary" className="shrink-0 text-xs text-slate-200">
            {list.rows.length} device{list.rows.length === 1 ? '' : 's'} identified, {list.skipped.length} line{list.skipped.length === 1 ? '' : 's'} skipped. Click a row for its spec sheet.
          </div>
          {list.skipped.length > 0 && (
            <ul className="shrink-0 text-xs text-amber-300">
              {list.skipped.slice(0, 8).map((s) => <li key={s.line} className="break-all">Line {s.line}: no VID:PID found in &quot;{s.text.slice(0, 80)}&quot;</li>)}
              {list.skipped.length > 8 && <li>and {list.skipped.length - 8} more</li>}
            </ul>
          )}
          <DataTable
            rows={list.rows}
            rowKey="line"
            onRowClick={onOpen}
            empty="No VID:PID found in the pasted text."
            columns={[
              { key: 'line', label: 'Line', width: '3rem', render: (r) => <span className="text-xs text-slate-400">{r.line}</span> },
              { key: 'key', label: 'VID:PID', width: '6.5rem', render: (r) => <Id value={r.key} /> },
              {
                key: 'name', label: 'Device', render: (r) => (
                  <span className="block text-xs">
                    <span className="block text-slate-100">{r.info.curated ? r.info.chip : r.info.vendorName ? `${r.info.vendorName} ${r.info.productName || '(product not listed)'}` : 'Not found'}</span>
                    {r.info.curated && <span className="block text-slate-400">{r.info.manufacturer}</span>}
                  </span>
                )
              },
              { key: 'v', label: 'Voltage', render: (r) => <span className={`text-xs ${r.info.curated ? 'text-amber-300' : 'text-slate-400'}`}>{r.info.curated ? r.info.voltage : 'unknown'}</span> }
            ]}
          />
        </>
      )}
    </>
  );
}
