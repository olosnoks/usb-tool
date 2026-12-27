import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Search, Copy, Check, Usb, FlaskConical, FolderOpen, Download, RefreshCw, GitCompare, Terminal, XCircle } from 'lucide-react';
import {
  describeDevice, toTextReport, requestAnyUsbDevice, listGrantedUsbDevices,
  fetchRawDescriptors, toLsusbText, toHex
} from '../../utils/usbDescriptors';
import {
  lampStatus, isSameDevice, buildDescriptorTree, blobOf, decodeFields,
  rawFromFile, summaryFromRaw, diffDescriptors, idOf
} from '../../utils/usbInspectorTree';
import { sampleRaw } from '../../data/samples/usb-inspectorSample';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState, DataTable } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { DescriptorTree, HexPane, Pane } from './UsbInspectorViews';
import { useSessionError } from '../../utils/sessionLog';

// usb.ids is optional: names appear when the lazy chunk loads, and are simply
// absent if it does not.
async function lookupNames(vid, pid) {
  try {
    const { lookupProduct } = await import('../../utils/usbIds');
    const r = await lookupProduct(vid, pid);
    return r ? { vendor: r.vendor, product: r.product } : null;
  } catch (e) {
    return null;
  }
}

const sourceOfSample = () => {
  const raw = sampleRaw();
  return { kind: 'sample', raw, summary: summaryFromRaw(raw), label: 'Sample device' };
};

export default function UsbDescriptorExplorer({ viewSwitch, sample: sampleProp, onSampleChange, onOpenConsole, initialSample = false }) {
  const [ownSample, setOwnSample] = useState(initialSample);
  const sample = sampleProp ?? ownSample;
  const setSample = onSampleChange || setOwnSample;
  const [live, setLive] = useState(null); // a device or a file: { kind, summary, raw, label }
  const [names, setNames] = useState(null);
  const [granted, setGranted] = useState([]);
  const [error, setError] = useSessionError('USB Descriptors');
  const [copied, setCopied] = useState(false);
  const [unplugged, setUnplugged] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState('device');
  const [fieldKey, setFieldKey] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [comparing, setComparing] = useState(false);
  const deviceRef = useRef(null);
  const fileRef = useRef(null);

  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;
  const sampleSource = useMemo(() => (sample ? sourceOfSample() : null), [sample]);
  const source = sampleSource || live;
  const info = source?.summary || null;
  const raw = source?.raw || null;

  const refreshGranted = useCallback(async () => { setGranted(await listGrantedUsbDevices()); }, []);
  useEffect(() => { refreshGranted(); }, [refreshGranted]);

  // Hotplug: keep the allowed list fresh and notice when the inspected device is
  // unplugged (its descriptors stay readable on screen).
  useEffect(() => {
    if (!webUsbAvailable) return undefined;
    const onConnect = () => { refreshGranted(); };
    const onDisconnect = (e) => {
      refreshGranted();
      if (isSameDevice(e, deviceRef.current)) setUnplugged(true);
    };
    navigator.usb.addEventListener('connect', onConnect);
    navigator.usb.addEventListener('disconnect', onDisconnect);
    return () => {
      navigator.usb.removeEventListener('connect', onConnect);
      navigator.usb.removeEventListener('disconnect', onDisconnect);
    };
  }, [webUsbAvailable, refreshGranted]);

  const select = (id) => { setSelectedId(id); setFieldKey(null); setComparing(false); };

  const inspect = async (device) => {
    setError('');
    setNames(null);
    setUnplugged(false);
    select('device');
    deviceRef.current = device;
    const show = (r) => setLive({ kind: 'device', summary: describeDevice(device), raw: r, label: device.productName });
    try {
      show(null);
      setLoading(true);
      lookupNames(device.vendorId, device.productId).then((n) => { if (deviceRef.current === device) setNames(n); });
      // Read-only: standard GET_DESCRIPTOR control reads. Opens the device if
      // needed so string descriptors can be read, then closes it again.
      const r = await fetchRawDescriptors(device);
      // After open() Chrome refreshes the cached strings, so describe again.
      if (deviceRef.current === device) show(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const pickDevice = async () => {
    setError('');
    try {
      const device = await requestAnyUsbDevice();
      await refreshGranted();
      await inspect(device);
    } catch (err) {
      if (!/No device selected|cancel/i.test(err.message)) setError(err.message);
    }
  };

  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const r = rawFromFile(new Uint8Array(await file.arrayBuffer()));
      const summary = summaryFromRaw(r);
      deviceRef.current = null;
      setSample(false);
      setUnplugged(false);
      setNames(null);
      select('device');
      setLive({ kind: 'file', raw: r, summary, label: file.name });
      if (r.device) lookupNames(r.device.vendorId, r.device.productId).then(setNames);
    } catch (err) {
      setError(`${file.name}: ${err.message}`);
    }
  };

  const toggleSample = () => {
    setError('');
    select('device');
    setSample(!sample);
  };

  const shownNames = sample ? null : names;
  const rows = useMemo(() => buildDescriptorTree(info, raw), [info, raw]);
  const row = rows.find((r) => r.id === selectedId) || rows[0];
  const fields = useMemo(() => decodeFields(row, raw, shownNames || {}), [row, raw, shownNames]);
  const field = fields.find((f) => f.key === fieldKey);
  const blob = blobOf(raw, row?.blob);
  const start = field ? field.offset : row?.bytes ? row.offset : null;
  const end = field ? field.offset + field.size : row?.bytes ? row.offset + row.bytes.length : null;
  const diff = useMemo(() => (comparing && baseline && info ? diffDescriptors(baseline, { summary: info, raw }) : null), [comparing, baseline, info, raw]);
  const notes = raw ? [...(raw.notes || []), ...raw.configs.flatMap((c) => c.parsed.notes), ...(raw.bos?.parsed.notes || [])] : [];
  const canCompare = !!baseline && !!info;

  const copyReport = async () => {
    try {
      const body = raw?.device?.vendorId != null ? toLsusbText(raw, shownNames || {}) : toTextReport(info);
      await navigator.clipboard.writeText(sample ? `# SAMPLE DEVICE (not read from hardware)\n${body}` : body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) { setError('The browser blocked the clipboard.'); }
  };

  const exportJson = () => {
    const blobOut = {
      tool: 'skons-usb-tool descriptor explorer',
      sample: sample || undefined,
      exportedAt: new Date().toISOString(),
      names: shownNames,
      summary: info,
      raw: raw && {
        deviceHex: raw.deviceBytes ? toHex(raw.deviceBytes) : null,
        device: raw.device,
        qualifier: raw.qualifier && { hex: toHex(raw.qualifier.bytes), parsed: raw.qualifier.parsed },
        configurations: raw.configs.map((c) => ({ index: c.index, hex: toHex(c.bytes), parsed: c.parsed })),
        bos: raw.bos && { hex: toHex(raw.bos.bytes), parsed: raw.bos.parsed },
        strings: raw.strings,
        notes: raw.notes
      }
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(blobOut, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `usb-descriptors-${info.vendorIdHex}-${info.productIdHex}${sample ? '-sample' : ''}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const sampleWhy = 'Leave the sample device to use hardware';
  const status = lampStatus({ sample, unplugged: live?.kind === 'device' && unplugged, busy: loading && 'Reading', error, device: live?.kind === 'device', file: live?.kind === 'file' });
  const title = info ? [info.manufacturerName, info.productName].filter(Boolean).join(' ') || [shownNames?.vendor, shownNames?.product].filter(Boolean).join(' ') || 'Unnamed device' : '';

  const openButton = (variant) => <ToolbarButton variant={variant} icon={FolderOpen} label="Open file" title="Open a descriptors file: binary, hex dump or JSON export" onClick={() => fileRef.current?.click()} />;
  const sampleButton = <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Load sample device'} onClick={toggleSample} />;
  const inspectButton = (variant) => (
    <ToolbarButton variant={variant} icon={Search} label={info ? 'Inspect' : 'Inspect a USB device'} onClick={pickDevice}
      disabled={sample || !webUsbAvailable} title={sample ? sampleWhy : !webUsbAvailable ? 'WebUSB needs Chrome or Edge' : undefined} />
  );

  return (
    <ProductShell
      title="USB Explorer" subtitle="Descriptor tree viewer: read-only, standard GET_DESCRIPTOR requests" icon={Usb}
      accent="cyan" surface="grid" brand="USB-SCOPE" status={status}
      actions={info
        ? <ToolbarButton variant="primary" icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy as lsusb -v'} onClick={copyReport} />
        : inspectButton('primary')}
      toolbar={(
        <Toolbar>
          {viewSwitch}
          {viewSwitch && <ToolbarSeparator />}
          {info && inspectButton('ghost')}
          {info && openButton('ghost')}
          {sampleButton}
          {live?.kind === 'device' && !sample && (
            <ToolbarButton icon={RefreshCw} label="Re-read" onClick={() => inspect(deviceRef.current)} disabled={loading || unplugged} />
          )}
          {info && <ToolbarButton icon={Download} label="JSON" onClick={exportJson} />}
          {info && <ToolbarButton icon={GitCompare} label="Pin" title="Pin these descriptors for compare" onClick={() => setBaseline({ summary: info, raw, label: source.label || idOf(info) })} />}
          {canCompare && <ToolbarButton icon={GitCompare} label="Compare" active={comparing} onClick={() => setComparing(!comparing)} />}
          {onOpenConsole && info && (
            <ToolbarButton icon={Terminal} label="To console" onClick={() => onOpenConsole(deviceRef.current)}
              disabled={live?.kind !== 'device' && !sample} title={live?.kind === 'file' && !sample ? 'A file has no device to talk to' : 'Open this device in the raw console'} />
          )}
        </Toolbar>
      )}
      footer={(
        <>
          <span>Never writes: no control OUT, no endpoint transfers</span>
          {info && <span>{info.configurationCount} configuration(s), {info.highlights.endpointCount} endpoint(s)</span>}
          {baseline && <span>Pinned: {baseline.label}</span>}
        </>
      )}
    >
      <input ref={fileRef} type="file" className="hidden" data-testid="usb-inspector-file" onChange={openFile} />
      {sample && <DemoBanner className="shrink-0">Sample device: a made-up composite board. Hardware actions are disabled while it is loaded.</DemoBanner>}
      {!webUsbAvailable && <p role="alert" className="shrink-0 border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">WebUSB needs a Chromium browser (Chrome/Edge) over HTTPS or localhost. Files and the sample device still work.</p>}
      {error && <p role="alert" className="shrink-0 border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300">{error}</p>}
      {live?.kind === 'device' && unplugged && !sample && <p role="alert" className="shrink-0 border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">This device was unplugged. The descriptors below are what was read before it disconnected.</p>}

      {granted.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-300">Previously allowed:</span>
          {granted.map((d, i) => (
            <button key={i} type="button" onClick={() => inspect(d)} disabled={sample} title={sample ? sampleWhy : undefined}
              className="border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-100 hover:border-cyan-500/60 disabled:opacity-40">
              {d.productName || `${d.vendorId?.toString(16).padStart(4, '0')}:${d.productId?.toString(16).padStart(4, '0')}`}
            </button>
          ))}
        </div>
      )}

      {!info ? (
        <EmptyState icon={Usb} title="No device in the tree"
          body="Plug in a USB device and pick it with Inspect a USB device. No hardware at hand? Load the sample device, or open a descriptors file (a Linux sysfs 'descriptors' file, a hex dump, or a JSON export from this tool)."
          action={<>{sampleButton}{openButton('ghost')}</>} />
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border border-slate-800 bg-slate-950 px-3 py-1.5">
            <span data-testid="usb-inspector-id" className="font-display text-3xl font-bold tabular-nums text-cyan-300">{idOf(info)}</span>
            <div className="min-w-0 flex-1 basis-48">
              <div className="truncate text-sm font-bold text-slate-100">{title}</div>
              <div className="truncate text-xs text-slate-300">
                {shownNames ? `usb.ids: ${[shownNames.vendor, shownNames.product].filter(Boolean).join(' / ')}` : `Serial: ${info.serialNumber || 'not reported'}`}
              </div>
            </div>
            {[['USB', info.usbVersion], ['Device', info.deviceVersion], ['Class', info.className], ['Power', raw?.configs[0] ? `${raw.configs[0].parsed.maxPowerMa} mA` : '--']].map(([k, v]) => (
              <div key={k} className="text-xs">
                <div className="uppercase tracking-widest text-slate-300">{k}</div>
                <div className="font-bold text-slate-100">{v || '--'}</div>
              </div>
            ))}
          </div>

          {notes.length > 0 && (
            <ul className="max-h-16 shrink-0 overflow-auto border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs text-amber-200">
              {notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}

          <SplitPane initial={0.4} min={240}
            left={(
              <Pane title="Device tree" className="max-h-80 min-h-0 flex-1 @md:max-h-none">
                <DescriptorTree rows={rows} selectedId={row?.id} onSelect={select} />
              </Pane>
            )}
            right={diff ? (
              <Pane title={`Compare with ${baseline.label}: ${diff.length} difference(s)`} className="min-h-[14rem] flex-1">
                <DataTable dense rows={diff} rowKey="key" empty={<span className="text-xs text-slate-300">No differences. The descriptors are identical.</span>}
                  columns={[
                    { key: 'change', label: 'Change', render: (r) => <span className={`text-xs font-bold ${r.change === 'added' ? 'text-emerald-300' : r.change === 'removed' ? 'text-rose-300' : 'text-amber-300'}`}>{r.change}</span> },
                    { key: 'where', label: 'Descriptor', render: (r) => <span className="text-xs text-slate-100">{r.where} <span className="text-slate-300">{r.field}</span></span> },
                    { key: 'before', label: 'Pinned', render: (r) => <span className="break-all text-xs text-slate-300">{r.before || '--'}</span> },
                    { key: 'after', label: 'Current', render: (r) => <span className="break-all text-xs text-slate-100">{r.after || '--'}</span> }
                  ]} />
              </Pane>
            ) : (
              <>
                <Pane title={`${row.label} descriptor`} className="min-h-[14rem] flex-1 @md:min-h-[8rem]">
                  <DataTable dense rows={fields} rowKey="key" selectedKey={fieldKey} onRowClick={(f) => f.offset != null && setFieldKey(f.key)}
                    columns={[
                      { key: 'offset', label: 'Off', render: (f) => <span className="text-xs text-slate-300">{f.offset == null ? '--' : f.offset}</span> },
                      { key: 'field', label: 'Field', render: (f) => <span className="text-xs font-bold text-slate-100">{f.field}</span> },
                      { key: 'hex', label: 'Raw', render: (f) => <span className="break-all text-xs text-cyan-300">{f.hex}</span> },
                      { key: 'meaning', label: 'Meaning', render: (f) => <span className="break-all text-xs text-slate-100">{f.meaning}</span> }
                    ]} />
                </Pane>
                <Pane title={blob ? `Hex: ${row.blob} (${blob.length} bytes)` : 'Hex'} className="h-40 shrink-0">
                  <HexPane bytes={blob} start={start} end={end} />
                </Pane>
              </>
            )}
          />
        </>
      )}
    </ProductShell>
  );
}
