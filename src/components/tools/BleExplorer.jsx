import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Bluetooth, BluetoothSearching, Power, ShieldAlert, Loader2, RefreshCw, Plus, X, Download,
  FlaskConical, FolderOpen, FileJson, FileText
} from 'lucide-react';
import {
  buildGattTree,
  readAllValues,
  isPairingError,
  parseCharacteristicValue,
  bytesToHex,
  canonicalUuid,
  STANDARD_SERVICE_UUIDS,
  VENDOR_SERVICES
} from '../../utils/bleDriver';
import { BleSerialPort, BLE_UART_SERVICE_UUIDS } from '../../utils/bleSerial';
import { useSerial } from '../../context/SerialContext';
import { ProductShell, Panel, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { DfuPanel } from './ble/BleWriteAndDfu';
import { DeviceCard, GattTree, CharacteristicPane, Dock, PairingHelp } from './ble/BleViews';
import { record } from '../../utils/sessionLog';
import {
  gattToJson,
  gattToMarkdown,
  notificationsToCsv,
  numericValue,
  pushBounded,
  teardownSubscriptions,
  releaseBleSession,
  NOTIFY_HISTORY_CAP
} from '../../utils/bleExport';
import { parseGattJson, filterTree, GATT_IMPORT_MAX_BYTES } from '../../utils/bleView';
import { buildBleSample, SAMPLE_BLE_RSSI } from '../../data/samples/bleSample';
import pkg from '../../../package.json';

function downloadText(text, filename, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Custom service UUIDs the user added, kept between visits.
const CUSTOM_KEY = 'bleExplorer.customServices';
const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function loadCustomServices() {
  try {
    const list = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    return Array.isArray(list) ? list.filter((u) => typeof u === 'string' && FULL_UUID.test(u)) : [];
  } catch {
    return [];
  }
}

/** Normalize user input ("ffe0", "0xFFE0", or a 128-bit UUID) or return null. */
export function normalizeServiceInput(text) {
  const u = canonicalUuid(String(text || '').trim());
  return FULL_UUID.test(u) ? u : null;
}

/**
 * Every service the browser should grant access to. Web Bluetooth hides any
 * service not listed here, so this covers all SIG services, common vendor
 * services, the BLE UART profiles and whatever the user added.
 */
export function buildOptionalServices(custom = []) {
  const all = [
    ...STANDARD_SERVICE_UUIDS.map((n) => canonicalUuid(n)),
    ...Object.keys(VENDOR_SERVICES),
    ...BLE_UART_SERVICE_UUIDS,
    ...custom
  ];
  return [...new Set(all)];
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function bleLamp({ source, status, busy, reading }) {
  if (source === 'sample') return { state: 'idle', label: 'SAMPLE' };
  if (status === 'warning') return { state: 'error', label: 'Error' };
  if (busy) return { state: 'busy', label: 'Discovering' };
  if (status === 'connecting') return { state: 'busy', label: 'Connecting' };
  if (source === 'file') return { state: 'idle', label: 'File' };
  if (status !== 'online') return { state: 'offline', label: 'Offline' };
  return reading ? { state: 'busy', label: 'Reading' } : { state: 'ready', label: 'Connected' };
}

// The heart rate measurement has the longest canned history, so the sample opens on it.
const SAMPLE_SELECTED = `${canonicalUuid(0x180d)}|${canonicalUuid(0x2a37)}`;
const SAMPLE_STATUS = 'Sample device: static values, nothing comes from hardware.';

/** initialSample / initialSelected exist for tests and deep links. */
export default function BleExplorer({ initialSample = false, initialSelected = null }) {
  const [init] = useState(() => (initialSample ? buildBleSample() : null));
  const [device, setDevice] = useState(init?.device ?? null);
  const [server, setServer] = useState(null);
  const [tree, setTree] = useState(init?.tree ?? []); // services with characteristics (+ descriptors)
  const [values, setValues] = useState(init?.values ?? {}); // characteristic uuid or "char/desc" -> value | { error }
  const [status, setStatus] = useState('offline');
  const [statusMsg, setStatusMsg] = useState(init ? SAMPLE_STATUS : 'No BLE device connected');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [lastRead, setLastRead] = useState(null);
  const [log, setLog] = useState([]);
  const [customServices, setCustomServices] = useState(loadCustomServices);
  const [customInput, setCustomInput] = useState('');
  // Set when the device asked for pairing (or dropped the link mid-read, which
  // is how many devices react to an unencrypted read of a protected value).
  const [pairingHint, setPairingHint] = useState(null);
  // Where the tree on screen came from: a live device, the sample, or a saved export.
  const [source, setSource] = useState(init ? 'sample' : 'live');
  const [fileInfo, setFileInfo] = useState(null); // { name, exportedAt, sample }
  const [selectedKey, setSelectedKey] = useState(initialSelected ?? (init ? SAMPLE_SELECTED : null)); // `${service}|${characteristic}`
  const [filter, setFilter] = useState('');
  const fileRef = useRef(null);
  const lastDeviceRef = useRef(null);
  const readingRef = useRef(false);
  const { connectBle, isConnected: serialConnected, transportType: serialTransport } = useSerial();

  // Live notify subscriptions: uuid -> { characteristic, handler }
  const notifyRefs = useRef({});
  // Bounded per-characteristic notification history (uuid -> entries), shown via historyTick.
  const historyRef = useRef(init?.history ?? {});
  const [, setHistoryTick] = useState(0);
  // The gattserverdisconnected listener, kept so it can be removed.
  const disconnectListenerRef = useRef(null);
  // Advertisement watching (Chromium only, behind a flag in some versions).
  const [adv, setAdv] = useState(null);
  const [advWatching, setAdvWatching] = useState(false);
  const advRef = useRef(null); // { dev, handler, abort }
  const serialLiveRef = useRef(false);

  const bleAvailable = typeof navigator !== 'undefined' && 'bluetooth' in navigator;

  const addLog = useCallback((msg, kind = 'info') => {
    record('BLE', kind, msg);
    const ts = new Date().toLocaleTimeString();
    setLog((prev) => [...prev.slice(-199), { ts, msg, kind }]);
  }, []);

  const stopAdvertisements = useCallback(() => {
    const cur = advRef.current;
    advRef.current = null;
    if (!cur) return;
    try { cur.dev.removeEventListener('advertisementreceived', cur.handler); } catch { /* ignore */ }
    try { cur.abort.abort(); } catch { /* ignore */ }
  }, []);

  const teardownNotifications = useCallback(() => {
    teardownSubscriptions(notifyRefs.current);
    notifyRefs.current = {};
  }, []);

  const clearHistory = () => {
    historyRef.current = {};
    setHistoryTick((t) => t + 1);
  };

  const resetState = () => {
    teardownNotifications();
    stopAdvertisements();
    setAdv(null);
    setAdvWatching(false);
    if (disconnectListenerRef.current) {
      const { dev, fn } = disconnectListenerRef.current;
      try { dev.removeEventListener('gattserverdisconnected', fn); } catch { /* ignore */ }
      disconnectListenerRef.current = null;
    }
    setDevice(null);
    setServer(null);
    setTree([]);
    setValues({});
    setLastRead(null);
    clearHistory();
    setSource('live');
    setFileInfo(null);
    setSelectedKey(null);
    setFilter('');
    setStatus('offline');
    setStatusMsg('No BLE device connected');
  };

  // Read every readable characteristic and every descriptor, showing each
  // value as it arrives.
  const readEverything = async (gattTree) => {
    setReading(true);
    readingRef.current = true;
    try {
      const all = await readAllValues(gattTree, (key, v) => {
        setValues((prev) => ({ ...prev, [key]: { ...v, notifying: prev[key]?.notifying } }));
      });
      const errors = Object.values(all).filter((v) => v.error);
      const locked = errors.filter((v) => isPairingError(v.error)).length;
      setLastRead(new Date());
      addLog(`Read ${Object.keys(all).length - errors.length} value(s)${errors.length ? `, ${errors.length} refused by the device` : ''}.`, errors.length ? 'info' : 'ok');
      if (locked) {
        setPairingHint('protected');
        addLog(`${locked} value(s) need the device to be paired first.`, 'err');
      }
    } finally {
      setReading(false);
      readingRef.current = false;
    }
  };

  // --- Connect ------------------------------------------------------------
  const handleConnect = async () => {
    if (!bleAvailable) {
      setStatus('warning');
      setStatusMsg('Web Bluetooth is unavailable (use Chrome/Edge over HTTPS).');
      return;
    }
    try {
      setStatus('connecting');
      setStatusMsg('Requesting device… pick one in the browser chooser.');
      // acceptAllDevices lets any peripheral appear; optionalServices must be
      // declared up-front or GATT access to those services is blocked.
      // The browser silently drops blocklisted services (e.g. HID) from this list.
      const dev = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: buildOptionalServices(customServices)
      });
      // A different device (or leaving the sample / a file) starts from a clean slate.
      if (dev !== lastDeviceRef.current || source !== 'live') {
        resetState();
      }
      lastDeviceRef.current = dev;
      setPairingHint(null);
      setValues({});
      if (disconnectListenerRef.current) {
        const prev = disconnectListenerRef.current;
        try { prev.dev.removeEventListener('gattserverdisconnected', prev.fn); } catch { /* ignore */ }
      }
      const onGattDisconnected = () => {
        if (lastDeviceRef.current !== dev) return; // user disconnected or picked another device
        // Dropping the link while values are being read is the usual sign the
        // device wants an encrypted (paired) connection.
        const midRead = readingRef.current;
        addLog(midRead ? 'Device disconnected while reading values: it probably needs pairing.' : 'Device disconnected.', 'err');
        if (midRead) setPairingHint('dropped');
        // Subscriptions die with the link; forget them so Subscribe works after a reconnect.
        teardownNotifications();
        setValues((all) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.notifying ? { ...v, notifying: false } : v])));
        // Keep what was already read on screen; Reconnect picks up from here.
        setServer(null);
        setStatus('offline');
        setStatusMsg(`${dev.name || 'Device'} disconnected. Values below are from the last read.`);
      };
      dev.addEventListener('gattserverdisconnected', onGattDisconnected);
      disconnectListenerRef.current = { dev, fn: onGattDisconnected };
      await connectTo(dev);
    } catch (err) {
      setBusy(false);
      // Closing the chooser is not a fault.
      setStatus(err.name === 'NotFoundError' ? 'offline' : 'warning');
      setStatusMsg(err.message || 'Connection cancelled');
      addLog(`Connect failed: ${err.message}`, 'err');
    }
  };

  // Connect GATT to a device already picked in the chooser.
  const connectTo = async (dev) => {
    setStatus('connecting');
    setStatusMsg('Connecting GATT…');
    const gatt = await dev.gatt.connect();

    setBusy(true);
    const gattTree = await buildGattTree(gatt);
    setBusy(false);

    setDevice(dev);
    setServer(gatt);
    setTree(gattTree);
    setSource('live');

    setStatus('online');
    setStatusMsg(`${dev.name || 'Unnamed device'} • ${gattTree.length} service(s)`);
    const totalChars = gattTree.reduce((a, s) => a + s.characteristics.length, 0);
    addLog(
      `Connected to ${dev.name || dev.id} — ${gattTree.length} services, ${totalChars} characteristics.`,
      'ok'
    );
    await readEverything(gattTree);
  };

  const handleReconnect = async () => {
    const dev = lastDeviceRef.current;
    if (!dev) return handleConnect();
    try {
      addLog(`Reconnecting to ${dev.name || dev.id}…`, 'info');
      await connectTo(dev);
    } catch (err) {
      setBusy(false);
      setStatus('warning');
      setStatusMsg(err.message || 'Reconnect failed');
      addLog(`Reconnect failed: ${err.message}`, 'err');
    }
  };

  const handleDisconnect = () => {
    const dev = lastDeviceRef.current;
    lastDeviceRef.current = null; // so the disconnect event is not reported as a drop
    setPairingHint(null);
    try {
      if (!server?.connected && dev?.gatt?.connected) dev.gatt.disconnect();
      if (server?.connected) server.disconnect();
    } catch {
      /* ignore */
    }
    addLog('Disconnected.', 'info');
    resetState();
  };

  // --- Characteristic actions --------------------------------------------
  const handleToggleNotify = async (ch) => {
    const existing = notifyRefs.current[ch.uuid];
    try {
      if (existing) {
        await ch._ref.stopNotifications();
        ch._ref.removeEventListener('characteristicvaluechanged', existing.handler);
        delete notifyRefs.current[ch.uuid];
        addLog(`Unsubscribed from ${ch.name}.`, 'info');
        setValues((v) => ({ ...v, [ch.uuid]: { ...(v[ch.uuid] || {}), notifying: false } }));
        return;
      }
      const handler = (e) => {
        const parsed = parseCharacteristicValue(ch.uuid, e.target.value);
        const now = Date.now();
        const list = historyRef.current[ch.uuid] || (historyRef.current[ch.uuid] = []);
        pushBounded(list, {
          ts: now,
          characteristic: ch.uuid,
          name: ch.name,
          hex: parsed.hex,
          decoded: parsed.decoded ? `${parsed.decoded.label}: ${parsed.decoded.text}` : '',
          numeric: numericValue(parsed)
        }, NOTIFY_HISTORY_CAP);
        setHistoryTick((t) => t + 1);
        setValues((v) => ({ ...v, [ch.uuid]: { ...parsed, ts: Date.now(), notifying: true } }));
      };
      await ch._ref.startNotifications();
      ch._ref.addEventListener('characteristicvaluechanged', handler);
      notifyRefs.current[ch.uuid] = { characteristic: ch._ref, handler };
      setValues((v) => ({ ...v, [ch.uuid]: { ...(v[ch.uuid] || {}), notifying: true } }));
      addLog(`Subscribed to ${ch.name} notifications.`, 'ok');
    } catch (err) {
      addLog(`Notify ${ch.name} failed: ${err.message}`, 'err');
    }
  };

  const handleRead = async (ch) => {
    try {
      const parsed = parseCharacteristicValue(ch.uuid, await ch._ref.readValue());
      setValues((v) => ({ ...v, [ch.uuid]: { ...parsed, ts: Date.now(), notifying: v[ch.uuid]?.notifying } }));
      addLog(`Read ${ch.name}: ${parsed.hex || '(empty)'}`, 'ok');
    } catch (err) {
      setValues((v) => ({ ...v, [ch.uuid]: { error: err.message, ts: Date.now() } }));
      if (isPairingError(err.message)) setPairingHint('protected');
      addLog(`Read ${ch.name} failed: ${err.message}`, 'err');
    }
  };

  const showSnapshot = (kind, snap, message) => {
    lastDeviceRef.current = null;
    setPairingHint(null);
    resetState();
    setSource(kind);
    setDevice(snap.device);
    setTree(snap.tree);
    setValues(snap.values);
    historyRef.current = snap.history || {};
    setHistoryTick((t) => t + 1);
    setStatusMsg(message);
  };

  const handleSample = () => {
    showSnapshot('sample', buildBleSample(), SAMPLE_STATUS);
    setSelectedKey(SAMPLE_SELECTED);
    addLog('Loaded the sample device.', 'info');
  };

  const handleOpenFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > GATT_IMPORT_MAX_BYTES) throw new Error('File is larger than 2 MB: not a GATT export.');
      const snap = parseGattJson(await file.text());
      showSnapshot('file', snap, `Saved export ${file.name}: read-only.`);
      setFileInfo({ name: file.name, exportedAt: snap.exportedAt, sample: snap.sample });
      addLog(`Opened GATT export ${file.name} (${snap.tree.length} services).`, 'ok');
    } catch (err) {
      setStatus('warning');
      setStatusMsg(`${file.name}: ${err.message}`);
      addLog(`Open ${file.name} failed: ${err.message}`, 'err');
    }
  };

  const saveCustom = (list) => {
    setCustomServices(list);
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
  };

  const handleAddCustom = () => {
    const u = normalizeServiceInput(customInput);
    if (!u) {
      addLog(`"${customInput}" is not a service UUID. Use 4 hex digits (ffe0) or a full 128-bit UUID.`, 'err');
      return;
    }
    if (!customServices.includes(u)) saveCustom([...customServices, u]);
    setCustomInput('');
    addLog(`Added service ${u}. ${device ? 'Disconnect and connect again so the browser grants access to it.' : 'It will be requested on the next connect.'}`, 'ok');
  };

  // Hand a UART-style service to the Terminal (and every serial tool) as a port.
  const handleUseAsSerial = async (service) => {
    if (!device) return;
    // Our own subscriptions on this service would double-deliver notifications.
    for (const ch of service.characteristics) {
      const sub = notifyRefs.current[ch.uuid];
      if (sub) {
        try { await ch._ref.stopNotifications(); } catch { /* ignore */ }
        ch._ref.removeEventListener('characteristicvaluechanged', sub.handler);
        delete notifyRefs.current[ch.uuid];
        setValues((v) => ({ ...v, [ch.uuid]: { ...(v[ch.uuid] || {}), notifying: false } }));
      }
    }
    addLog(`Opening ${service.name} as a serial port. Its output now shows in the Terminal.`, 'ok');
    await connectBle(new BleSerialPort(device, { serviceUuid: service.uuid }));
  };

  serialLiveRef.current = serialConnected && serialTransport === 'ble';

  // Unmount: stop notifications, drop listeners and release the GATT link, so
  // navigating to another tool never leaves the device connected.
  useEffect(() => () => {
    stopAdvertisements();
    const dev = lastDeviceRef.current;
    lastDeviceRef.current = null; // so the disconnect event is not reported as a drop
    const subs = notifyRefs.current;
    notifyRefs.current = {};
    const listener = disconnectListenerRef.current;
    disconnectListenerRef.current = null;
    // A link handed to the Terminal as a serial port belongs to that session now.
    releaseBleSession({ subs, device: dev, disconnectListener: listener, keepLink: serialLiveRef.current });
  }, [teardownNotifications, stopAdvertisements]);

  const advSupported = !!device && typeof device.watchAdvertisements === 'function';

  const handleWatchAdvertisements = async () => {
    if (!advSupported || advRef.current) return;
    const abort = new AbortController();
    const handler = (e) => {
      const mfg = [];
      if (e.manufacturerData && typeof e.manufacturerData.forEach === 'function') {
        e.manufacturerData.forEach((dv, id) => mfg.push({ companyId: id, hex: bytesToHex(dv) }));
      }
      setAdv({
        ts: Date.now(),
        rssi: typeof e.rssi === 'number' ? e.rssi : null,
        txPower: typeof e.txPower === 'number' ? e.txPower : null,
        manufacturerData: mfg
      });
    };
    advRef.current = { dev: device, handler, abort };
    device.addEventListener('advertisementreceived', handler);
    try {
      await device.watchAdvertisements({ signal: abort.signal });
      setAdvWatching(true);
      addLog('Watching advertisements for the selected device.', 'ok');
    } catch (err) {
      stopAdvertisements();
      addLog(`Advertisement watching failed: ${err.message}`, 'err');
    }
  };

  const handleStopAdvertisements = () => {
    stopAdvertisements();
    setAdvWatching(false);
  };

  const handleExportGatt = (kind) => {
    if (!tree.length) return;
    const isSample = source === 'sample' || !!fileInfo?.sample;
    const opts = { toolVersion: pkg.version, sample: isSample };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const base = `gatt_${isSample ? 'SAMPLE_' : ''}${(device?.name || 'device').replace(/[^\w-]+/g, '_')}_${stamp}`;
    if (kind === 'json') {
      downloadText(JSON.stringify(gattToJson(device, tree, values, opts), null, 2), `${base}.json`, 'application/json');
    } else {
      downloadText(gattToMarkdown(device, tree, values, opts), `${base}.md`, 'text/markdown');
    }
    addLog(`Exported GATT tree as ${kind === 'json' ? 'JSON' : 'Markdown'}.`, 'ok');
  };

  const historyTotal = Object.values(historyRef.current).reduce((a, l) => a + l.length, 0);
  const handleDownloadCsv = () => {
    if (!historyTotal) return;
    downloadText(notificationsToCsv(historyRef.current), `ble_notifications_${source === 'sample' ? 'SAMPLE_' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}.csv`, 'text/csv');
  };

  const totalChars = tree.reduce((a, s) => a + s.characteristics.length, 0);
  const totalDescs = tree.reduce((a, s) => a + s.characteristics.reduce((b, c) => b + (c.descriptors?.length || 0), 0), 0);

  // --- Render -------------------------------------------------------------
  const connected = source === 'live' && status === 'online';
  const connecting = status === 'connecting';
  const offlineReason = source === 'sample'
    ? 'Sample device: nothing can be sent. Exit the sample to use hardware.'
    : source === 'file'
      ? 'Saved export: read-only, there is no device behind it.'
      : connected ? '' : 'Not connected. Reconnect to read, subscribe or write.';

  const lamp = bleLamp({ source, status, busy, reading });

  // The selected characteristic (first one in the tree until the user picks).
  const flat = tree.flatMap((s) => s.characteristics.map((c) => ({ service: s, ch: c, key: `${s.uuid}|${c.uuid}` })));
  const selected = flat.find((x) => x.key === selectedKey) || flat[0] || null;
  const shownTree = filterTree(tree, filter);
  const shownAdv = source === 'sample' ? { ...SAMPLE_BLE_RSSI, manufacturerData: [] } : adv;
  const lastDevice = lastDeviceRef.current;
  const canReconnect = source === 'live' && !connected && !!lastDevice && !connecting;
  const blocked = connected || connecting || busy;

  const connectButton = (variant) => (
    <ToolbarButton
      variant={variant}
      icon={connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : BluetoothSearching}
      label="Scan & Connect"
      onClick={handleConnect}
      disabled={!bleAvailable || connecting || source === 'sample'}
      title={source === 'sample' ? 'Exit the sample first' : !bleAvailable ? 'Web Bluetooth is not available in this browser' : 'Pick a device in the browser chooser'}
    />
  );

  const actions = (
    <>
      {source !== 'live' ? (
        <ToolbarButton variant="primary" icon={X} label={source === 'sample' ? 'Exit sample' : 'Close file'} onClick={resetState} />
      ) : connected ? (
        <>
          <ToolbarButton variant="primary" icon={<RefreshCw className={`h-3.5 w-3.5 ${reading ? 'animate-spin' : ''}`} />} label={reading ? 'Reading…' : 'Re-read all'} onClick={() => readEverything(tree)} disabled={reading} />
          <ToolbarButton variant="danger" icon={Power} label="Disconnect" onClick={handleDisconnect} />
        </>
      ) : canReconnect ? (
        <>
          <ToolbarButton variant="primary" icon={RefreshCw} label={`Reconnect ${lastDevice.name || 'device'}`} onClick={handleReconnect} />
          {connectButton('ghost')}
          <ToolbarButton icon={Power} label="Forget" onClick={handleDisconnect} />
        </>
      ) : (
        connectButton('primary')
      )}
    </>
  );

  const toolbar = (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <ToolbarButton icon={FlaskConical} label="Sample device" onClick={handleSample} disabled={blocked || source === 'sample'} title={blocked ? 'Disconnect first' : 'Explore with made-up data'} />
      <ToolbarButton icon={FolderOpen} label="Open JSON" onClick={() => fileRef.current?.click()} disabled={blocked} title={blocked ? 'Disconnect first' : 'View a saved GATT export'} />
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" data-testid="ble-open-input" onChange={handleOpenFile} />
      <ToolbarSeparator />
      <ToolbarButton icon={FileJson} label="Export JSON" onClick={() => handleExportGatt('json')} disabled={tree.length === 0} />
      <ToolbarButton icon={FileText} label="Export Markdown" onClick={() => handleExportGatt('markdown')} disabled={tree.length === 0} />
      <ToolbarButton icon={Download} label="CSV" onClick={handleDownloadCsv} disabled={!historyTotal} title="Download the notification history as CSV" />
      <ToolbarSeparator />
      <input
        aria-label="Custom service UUID"
        value={customInput}
        onChange={(e) => setCustomInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') handleAddCustom(); }}
        placeholder="Custom service UUID: ffe0"
        className="min-w-[12rem] flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400"
      />
      <ToolbarButton icon={Plus} label="Add service" onClick={handleAddCustom} />
      {customServices.map((u) => (
        <span key={u} className="flex max-w-full items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-200">
          <span className="truncate">{u}</span>
          <button title="Remove" onClick={() => saveCustom(customServices.filter((x) => x !== u))} className="text-slate-400 hover:text-rose-300">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );

  const footer = (
    <>
      <span className="min-w-0 break-words" data-testid="ble-status">{statusMsg}</span>
      {lastRead && <span>Last read {lastRead.toLocaleTimeString()}</span>}
      {log.length > 0 && <span className="min-w-0 truncate text-slate-400">{log[log.length - 1].msg}</span>}
    </>
  );

  return (
    <ProductShell
      title="Bluetooth LE Explorer"
      subtitle="GATT client: services, characteristics, values and notifications"
      icon={Bluetooth}
      accent="sky"
      surface="flat"
      brand="GATT-SCOPE"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={footer}
    >
      {!bleAvailable && source === 'live' && (
        <div className="flex shrink-0 items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            Web Bluetooth isn&apos;t available here. Use a Chromium browser (Chrome, Edge) over HTTPS
            or localhost. Safari and Firefox do not support it. The sample device and saved exports still work.
          </span>
        </div>
      )}
      {(source === 'sample' || fileInfo?.sample) && (
        <DemoBanner className="shrink-0">Sample peripheral with made-up values. Nothing here comes from a connected device; connect and write are off.</DemoBanner>
      )}
      {pairingHint && <PairingHelp reason={pairingHint} deviceName={lastDevice?.name} onDismiss={() => setPairingHint(null)} />}

      {tree.length === 0 ? (
        <EmptyState
          icon={busy || connecting ? <Loader2 className="h-8 w-8 animate-spin" /> : BluetoothSearching}
          title={busy ? 'Discovering services…' : connecting ? 'Waiting for the device…' : 'No peripheral connected'}
          body={(
            <div className="space-y-2">
              <p>Power the peripheral, keep it advertising and not connected to another host, then press <b className="text-slate-200">Scan &amp; Connect</b> and pick it in the browser&apos;s chooser.</p>
              <p>All Bluetooth SIG services and common vendor services (Nordic UART, HM-10, Microchip, Flipper, DFU) are requested automatically. Add any other service UUID before connecting.</p>
              <p>A web page is a GATT client only: it cannot list or sniff nearby advertisers.</p>
            </div>
          )}
          action={(
            <>
              <ToolbarButton icon={FlaskConical} label="Load sample" onClick={handleSample} disabled={blocked} />
              <ToolbarButton icon={FolderOpen} label="Open a saved export" onClick={() => fileRef.current?.click()} disabled={blocked} />
            </>
          )}
        />
      ) : (
        <>
          <DeviceCard
            device={device}
            tree={tree}
            source={source}
            connected={connected}
            fileInfo={fileInfo}
            adv={shownAdv}
            advSupported={advSupported}
            advWatching={advWatching}
            onWatch={handleWatchAdvertisements}
            onStopWatch={handleStopAdvertisements}
          />
          <div className="flex min-h-[26rem] flex-1 flex-col">
            <SplitPane
              initial={0.44}
              min={240}
              left={(
                <GattTree
                  tree={shownTree}
                  values={values}
                  selectedKey={selected?.key}
                  onSelect={setSelectedKey}
                  filter={filter}
                  onFilter={setFilter}
                  onUseAsSerial={handleUseAsSerial}
                  serialBusy={serialConnected && serialTransport === 'ble'}
                  offlineReason={offlineReason}
                />
              )}
              right={selected && (
                <CharacteristicPane
                  key={selected.key}
                  service={selected.service}
                  ch={selected.ch}
                  val={values[selected.ch.uuid]}
                  values={values}
                  history={historyRef.current[selected.ch.uuid]}
                  offlineReason={offlineReason}
                  onRead={handleRead}
                  onToggleNotify={handleToggleNotify}
                  onWritten={() => { if (selected.ch.properties.read) readEverything(tree); }}
                  addLog={addLog}
                />
              )}
            />
          </div>
          <Dock
            history={historyRef.current}
            log={log}
            onDownloadCsv={handleDownloadCsv}
            dfu={source === 'live' && tree.some((s) => s.short === 0xfe59)
              ? <DfuPanel key={device?.id} tree={tree} addLog={addLog} />
              : null}
          />
        </>
      )}
    </ProductShell>
  );
}
