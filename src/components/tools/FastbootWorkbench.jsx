import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Usb, AlertTriangle, ShieldAlert, Unlock, Lock, Power, RefreshCw, Upload, Trash2, Rocket, Info, Loader2, Package, Layers, Zap, FlaskConical
} from 'lucide-react';
import {
  FastbootDevice, FastbootUsbTransport, findFastbootInterface, requestFastbootDevice, summarizeVars
} from '../../utils/fastbootDriver';
import {
  isSparse, parseSparse, imageParts, resolvePartition, flashImage, readFactoryZip, flashFactory, checkRequirements, runLogical, logicalCommand
} from '../../utils/fastbootTools';
import { SAMPLE_FASTBOOT_VARS } from '../../data/samples/androidSample';
import { EmptyState } from '../common/product';
import { DeviceManager, Btn, Bar, Heading, DroidTable, Facts, INPUT, SAMPLE_REASON } from './android/droidUi';
import { droidStatus, watchUnplug, fmtBytes } from './android/deviceState';

import { confirmAction, record } from '../../utils/sessionLog';
const REBOOT_TARGETS = [
  { id: '', label: 'System (Android)' },
  { id: 'bootloader', label: 'Bootloader' },
  { id: 'fastboot', label: 'Fastbootd (userspace)' },
  { id: 'recovery', label: 'Recovery' }
];
const NAV = [
  ['info', 'Info', Info], ['flash', 'Flash', Zap], ['factory', 'Factory', Package], ['slots', 'Slots', Layers],
  ['unlock', 'Unlock', Unlock], ['reboot', 'Reboot', Power]
];
const sizeOf = (v) => (v ? fmtBytes(parseInt(v, String(v).startsWith('0x') ? 16 : 10)) : '—');
const connectError = (err) => {
  if (err?.name === 'NotFoundError') return 'No device was selected.';
  if (err?.name === 'SecurityError' || /claim|access denied|busy|in use/i.test(err?.message || '')) {
    return `Another program owns this device (a running fastboot command, or another tab). Close it and connect again. On Windows the bootloader also needs a WinUSB driver. (${err.message})`;
  }
  return err.message;
};

export default function FastbootWorkbench({ initialTab = 'info', sample: sampleProp, onSample, onMode }) {
  const [dev, setDev] = useState(null);
  const [sampleState, setSampleState] = useState(false);
  const sample = sampleProp ?? sampleState;
  const setSample = onSample || setSampleState;
  const [tab, setTab] = useState(initialTab);
  const [failed, setFailed] = useState(false);
  const [unplugged, setUnplugged] = useState(false);
  const [lpName, setLpName] = useState('');
  const [lpSize, setLpSize] = useState('64M');
  const [oem, setOem] = useState('');
  const [varFilter, setVarFilter] = useState('');
  const rebootingRef = useRef(false);
  const [statusMsg, setStatusMsg] = useState('No fastboot device connected');
  const [summary, setSummary] = useState(null);
  const [vars, setVars] = useState(null);
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState([]);
  const [progress, setProgress] = useState(null);

  const [partition, setPartition] = useState('boot');
  const [slotChoice, setSlotChoice] = useState('current');
  const [image, setImage] = useState(null); // { name, data }
  const fileRef = useRef(null);

  // Factory image
  const [factory, setFactory] = useState(null); // plan + fileName
  const [skip, setSkip] = useState([]);
  const [wipe, setWipe] = useState(false);
  const [steps, setSteps] = useState([]);
  const zipRef = useRef(null);
  const devRef = useRef(null);
  useEffect(() => { devRef.current = dev; }, [dev]);

  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;

  const addLog = useCallback((msg, kind = 'info') => {
    record('Fastboot', kind, msg);
    const ts = new Date().toLocaleTimeString();
    setLog((prev) => [...prev.slice(-299), { ts, msg, kind }]);
  }, []);

  const refreshVars = async (device) => {
    const { vars: v } = await device.getAllVars();
    setVars(v);
    setSummary(summarizeVars(v));
  };

  /** After a reboot into the bootloader or fastbootd, find the same phone again (no new permission prompt needed). */
  const reconnect = async (timeoutMs = 90000) => {
    const old = devRef.current;
    if (!old) throw new Error('No device.');
    const serial = old.transport.device?.serialNumber;
    try { await old.close(); } catch (e) { /* already gone */ }
    addLog('Waiting for the device to come back in fastboot mode...', 'info');
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const devices = await navigator.usb.getDevices();
      const found = devices.find((d) => (!serial || d.serialNumber === serial) && (d.configurations || []).some((c) => findFastbootInterface(c)));
      if (!found) continue;
      try {
        const fresh = new FastbootDevice(new FastbootUsbTransport(found), { logger: addLog });
        await fresh.open();
        devRef.current = fresh;
        setDev(fresh);
        addLog('Reconnected.', 'ok');
        return fresh;
      } catch (e) { /* still enumerating */ }
    }
    throw new Error('The device did not come back in fastboot mode. Reconnect it manually and continue.');
  };

  const connect = async () => {
    setBusy('connect');
    try {
      const transport = await requestFastbootDevice();
      const device = new FastbootDevice(transport, { logger: addLog });
      await device.open();
      devRef.current = device;
      setSample(false);
      setFailed(false);
      setUnplugged(false);
      setDev(device);
      await refreshVars(device);
      setStatusMsg('Fastboot device connected');
      addLog('Connected to fastboot device.', 'ok');
    } catch (err) {
      const msg = connectError(err);
      setFailed(true);
      setStatusMsg(msg);
      addLog(`Connect failed: ${msg}`, 'err');
    } finally {
      setBusy('');
    }
  };

  const disconnect = async () => {
    try { await devRef.current?.close(); } catch (e) { /* ignore */ }
    devRef.current = null;
    setDev(null);
    setSummary(null);
    setVars(null);
    setStatusMsg('No fastboot device connected');
    addLog('Disconnected.', 'info');
  };

  // Release the WebUSB claim when the tool is closed or the mode is switched.
  useEffect(() => () => { devRef.current?.close?.().catch?.(() => {}); }, []);

  // Unplugging: drop the handle. Expected re-enumeration during a reboot is left to reconnect().
  useEffect(() => {
    if (!dev || typeof navigator === 'undefined') return undefined;
    return watchUnplug(navigator.usb, dev.transport?.device, () => {
      if (rebootingRef.current) return;
      addLog('The device was unplugged.', 'err');
      setUnplugged(true);
      setBusy('');
      setProgress(null);
      disconnect();
    });
  }, [dev]);

  const loadSample = () => {
    setSample(true);
    setFailed(false); setUnplugged(false);
    addLog('Sample device loaded. No phone is connected.', 'info');
  };

  const guard = async (label, fn, confirmMsg) => {
    if (!dev || busy) return;
    if (confirmMsg && !confirmAction(confirmMsg)) return;
    setBusy(label);
    rebootingRef.current = label === 'reboot' || label === 'factory';
    try {
      await fn();
    } catch (err) {
      addLog(`${label} failed: ${err.message}`, 'err');
    } finally {
      rebootingRef.current = false;
      setBusy('');
      setProgress(null);
    }
  };

  const handleSlot = (s) => guard('slot', async () => { await dev.setActiveSlot(s); await refreshVars(dev); addLog(`Active slot set to ${s}.`, 'ok'); });

  const handleLogical = (op) => {
    let command;
    try { command = logicalCommand(op, lpName, lpSize); } catch (e) { addLog(e.message, 'err'); return; }
    guard('logical', async () => {
      await runLogical(dev, op, lpName, lpSize);
      addLog(`Done: ${command}`, 'ok');
      await refreshVars(dev);
    }, `Run "${command}"? Changing logical partitions or a pending update can leave the phone unable to boot.`);
  };

  const handleOem = () => guard('oem', async () => {
    const { payload, info } = await dev.command(`oem ${oem.trim()}`);
    addLog(`oem ${oem.trim()}: ${[...info, payload].join(' ').trim() || 'OKAY'}`, 'ok');
  }, `Send "oem ${oem.trim()}" to the bootloader? OEM commands are vendor specific and some change or erase data.`);

  const handleUnlock = () => guard('unlock', async () => {
    const msg = await dev.unlock();
    addLog(`Unlock: ${msg}`, 'ok');
    addLog('If the phone shows an unlock prompt, approve it with the volume/power keys. This wipes user data.', 'info');
    await refreshVars(dev);
  }, 'Unlock the bootloader?\n\nThis ERASES ALL USER DATA on the device, and the phone will ask you to confirm on its own screen with the hardware keys. Only do this on a device you own and have backed up.');

  const handleLock = () => guard('lock', async () => {
    addLog(`Lock: ${await dev.lock()}`, 'ok');
    await refreshVars(dev);
  }, 'Re-lock the bootloader? This also wipes user data on most devices.');

  const pickFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setImage({ name: file.name, data: new Uint8Array(ev.target.result) });
      addLog(`Loaded ${file.name} (${ev.target.result.byteLength} bytes).`, 'info');
    };
    reader.readAsArrayBuffer(file);
  };

  const handleFlash = () => guard('flash', async () => {
    if (!image) throw new Error('Choose an image file first.');
    if (!partition.trim()) throw new Error('Enter a partition name.');
    const slots = slotChoice === 'both' ? ['a', 'b'] : slotChoice === 'current' ? [null] : [slotChoice];
    for (const slot of slots) {
      const target = await resolvePartition(dev, partition.trim(), slot);
      const n = await flashImage(dev, target, image.data, {
        onProgress: (p) => setProgress({ phase: 'download', percent: Math.round(p.fraction * 100), part: p.part, parts: p.parts })
      });
      addLog(`Flashed ${image.name} to ${target}${n > 1 ? ` in ${n} sparse pieces` : ''}.`, 'ok');
    }
  }, `Flash "${image?.name || '(no file)'}" to the "${partition}" partition${slotChoice === 'both' ? ' on both slots' : slotChoice !== 'current' ? ` (slot ${slotChoice})` : ''}? Flashing the wrong image to the wrong partition can brick the device.`);

  const onFactoryFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('zip');
    try {
      addLog(`Reading ${file.name} (${(file.size / 1048576).toFixed(0)} MB)...`, 'info');
      const plan = await readFactoryZip(new Uint8Array(await file.arrayBuffer()));
      setFactory({ ...plan, fileName: file.name });
      setSkip([]);
      setSteps([]);
    } catch (err) {
      addLog(`Could not read ${file.name}: ${err.message}${/allocation|memory|Array buffer/i.test(err.message) ? ' (too big for the browser: open the inner image-*.zip instead)' : ''}`, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleFactoryFlash = () => guard('factory', async () => {
    setSteps([]);
    await flashFactory(factory, {
      fb: () => devRef.current,
      reconnect,
      wipe,
      skip,
      onStep: (st) => { setSteps((prev) => [...prev, st]); addLog(st, 'info'); },
      onProgress: (f) => setProgress({ phase: 'download', percent: Math.round(f * 100) })
    });
    await refreshVars(devRef.current);
    addLog('Factory image flashed. Reboot to system when ready.', 'ok');
  }, `Flash ${factory?.fileName}?\n\nThis rewrites the bootloader, radio and system partitions${wipe ? ' and ERASES ALL USER DATA' : ''}. Use only an image built for this exact device, and keep the cable connected until it finishes.`);

  const handleErase = () => guard('erase', async () => {
    await dev.erase(partition.trim());
    addLog(`Erased ${partition}.`, 'ok');
  }, `Erase the "${partition}" partition? Its contents are lost.`);

  const handleBoot = () => guard('boot', async () => {
    if (!image) throw new Error('Choose an image file first.');
    addLog(`Booting ${image.name} without flashing...`, 'info');
    addLog(`Boot: ${await dev.bootImage(image.data, (pct) => setProgress({ phase: 'download', percent: pct }))}`, 'ok');
  }, `Boot "${image?.name || '(no file)'}" once without flashing it?`);

  const handleReboot = (target) => guard('reboot', async () => {
    addLog(`Rebooting to ${target || 'system'}...`, 'info');
    await dev.reboot(target);
    if (target === 'bootloader' || target === 'fastboot') {
      // Still a fastboot device afterwards: wait for it and carry on.
      const fresh = await reconnect();
      await refreshVars(fresh);
      return;
    }
    // After a reboot the USB endpoint is gone; drop the stale handle.
    await disconnect();
  });

  const connected = !!dev;
  const live = connected && !busy;
  const off = sample ? SAMPLE_REASON : undefined;
  const viewVars = sample ? SAMPLE_FASTBOOT_VARS : vars;
  const info = sample ? summarizeVars(SAMPLE_FASTBOOT_VARS) : summary;
  const unlocked = info?.unlocked === 'yes' || viewVars?.unlocked === 'yes';
  const userspace = viewVars?.['is-userspace'] === 'yes';
  const slot = info?.currentSlot?.replace(/^_/, '');
  const maxDownload = dev?.maxDownloadSize || (sample ? parseInt(SAMPLE_FASTBOOT_VARS['max-download-size'], 16) : 256 * 1024 * 1024);
  const partitions = (info?.partitionTypes || []).map((name) => ({ name, type: viewVars?.[`partition-type:${name}`], size: viewVars?.[`partition-size:${name}`] }));

  let imageInfo = null;
  if (image) {
    try {
      const sparse = isSparse(image.data);
      const raw = sparse ? parseSparse(image.data).rawSize : image.data.length;
      const parts = imageParts(image.data, maxDownload).length;
      imageInfo = [['Image', image.name], ['Format', sparse ? 'Android sparse image' : 'Raw image'], ['File size', fmtBytes(image.data.length)], ['Written size', fmtBytes(raw)], ['Transfer', parts > 1 ? `${parts} sparse pieces` : 'one download']];
    } catch (e) {
      imageInfo = [['Image', image.name], ['Problem', e.message]];
    }
  }

  const facts = [
    ['Product', info?.product],
    ['Serial', info?.serialno],
    ['Bootloader', info?.bootloaderVersion],
    ['Active slot', slot ? slot.toUpperCase() : null],
    ['Lock', info ? (unlocked ? 'UNLOCKED' : 'LOCKED') : null],
    ['Mode', userspace ? 'Fastbootd' : 'Fastboot']
  ];

  const actions = (
    <>
      {connected && <Btn icon={RefreshCw} spin={busy === 'refresh'} onClick={() => guard('refresh', () => refreshVars(dev))} disabled={!!busy}>Re-read vars</Btn>}
      {connected && <Btn variant="danger" icon={Power} onClick={disconnect}>Disconnect</Btn>}
      {sample && <Btn icon={FlaskConical} onClick={() => setSample(false)}>Exit sample</Btn>}
    </>
  );

  const empty = connected || sample ? null : (
    <EmptyState icon={Usb} title="Put a phone in fastboot mode"
      body={(
        <>
          Power it off, then hold Volume-Down + Power (keys vary by model), or run <code>adb reboot bootloader</code>. Plug it in and connect to read its
          variables, flash partitions or a factory image, switch slots, unlock a bootloader you own and reboot.
        </>
      )}
      action={(
        <>
          <Btn variant="primary" icon={busy === 'connect' ? Loader2 : Usb} spin={busy === 'connect'} onClick={connect} disabled={!webUsbAvailable || !!busy}>CONNECT FASTBOOT (WEBUSB)</Btn>
          <Btn icon={FlaskConical} onClick={loadSample}>Load sample device</Btn>
        </>
      )} />
  );

  const locked = !unlocked && <span className="text-amber-300">The bootloader is locked, so it will refuse this until you unlock it.</span>;
  const filePick = 'max-w-full text-xs text-slate-300 file:mr-2 file:rounded file:border file:border-slate-700 file:bg-slate-900 file:px-2 file:py-0.5 file:text-xs file:text-slate-100';
  const vf = varFilter.toLowerCase();

  const panes = {
    info: () => (
      <>
        <Heading>Bootloader</Heading>
        {info ? (
          <Facts rows={[['Product', info.product], ['Variant', info.variant], ['Serial', info.serialno], ['Bootloader', info.bootloaderVersion], ['Baseband', info.basebandVersion], ['Secure', info.secure], ['Lock state', unlocked ? 'unlocked' : 'locked'], ['Active slot', slot], ['Max download', sizeOf(info.maxDownloadSize)], ['Partitions', partitions.length || null]]} />
        ) : <p className="px-3 py-3 text-slate-300">Variables were not read. Press Re-read vars.</p>}
        <Heading right={<input aria-label="Filter variables" value={varFilter} onChange={(e) => setVarFilter(e.target.value)} placeholder="filter" className={`${INPUT} w-32 py-0.5 font-normal normal-case`} />}>All variables ({Object.keys(viewVars || {}).length})</Heading>
        <DroidTable rowKey="name" rows={Object.entries(viewVars || {}).map(([name, value]) => ({ name, value })).filter((r) => !vf || r.name.toLowerCase().includes(vf))} empty="No variables."
          columns={[{ key: 'name', label: 'Variable', className: 'break-all' }, { key: 'value', label: 'Value', className: 'break-all' }]} />
      </>
    ),

    flash: () => (
      <>
        <Bar>
          <label className="flex items-center gap-1.5 text-slate-300">Partition
            <input value={partition} onChange={(e) => setPartition(e.target.value)} list="fb-parts" className={`${INPUT} w-32`} />
          </label>
          <datalist id="fb-parts">
            {(info?.partitionTypes?.length ? info.partitionTypes : ['boot', 'recovery', 'system', 'vbmeta', 'userdata', 'dtbo', 'vendor_boot']).map((p) => <option key={p} value={p} />)}
          </datalist>
          {slot && (
            <label className="flex items-center gap-1.5 text-slate-300">Slot
              <select value={slotChoice} onChange={(e) => setSlotChoice(e.target.value)} className={INPUT}>
                <option value="current">current ({slot})</option>
                <option value="a">A</option>
                <option value="b">B</option>
                <option value="both">both</option>
              </select>
            </label>
          )}
        </Bar>
        <div className="space-y-2 p-3">
          <label className="flex flex-wrap items-center gap-2 text-slate-300">Image file
            <input type="file" ref={fileRef} onChange={pickFile} disabled={!!busy} className={filePick} />
          </label>
          {imageInfo ? <Facts rows={imageInfo} /> : <p className="text-slate-300">Choose a raw or Android sparse .img to see how it will be sent.</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <Btn variant="primary" icon={Upload} title={off} onClick={handleFlash} disabled={!live || !image}>{busy === 'flash' ? 'Flashing…' : 'Flash image'}</Btn>
            <Btn icon={Rocket} title={off || 'Run the image once without writing it'} onClick={handleBoot} disabled={!live || !image}>Boot once</Btn>
            <Btn variant="danger" icon={Trash2} title={off} onClick={handleErase} disabled={!live}>Erase {partition || 'partition'}</Btn>
          </div>
          {locked}
          {sample && <p className="text-amber-300">{SAMPLE_REASON} Choosing a file still shows its real format and size.</p>}
        </div>
        <Heading>Partitions</Heading>
        <DroidTable rowKey="name" rows={partitions} selected={partition} onRowClick={(p) => setPartition(p.name)} empty="The bootloader did not list partitions; type the name."
          columns={[{ key: 'name', label: 'Partition' }, { key: 'type', label: 'Type' }, { key: 'size', label: 'Size', align: 'right', render: (p) => sizeOf(p.size) }]} />
      </>
    ),

    factory: () => (
      <>
        <div className="space-y-2 p-3">
          <p className="max-w-2xl text-slate-200">Open a factory image zip or its inner <code className="text-emerald-300">image-*.zip</code>. Steps follow flash-all.sh: bootloader and radio with a reboot after each, boot images, then dynamic partitions in fastbootd. The zip is read into memory.</p>
          <label className="flex flex-wrap items-center gap-2 text-slate-300">Factory zip
            <input type="file" ref={zipRef} accept=".zip" onChange={onFactoryFile} disabled={!!busy} className={filePick} />
          </label>
          {factory && <p className="font-bold text-slate-100">{factory.fileName}</p>}
          {busy === 'zip' && <p className="text-amber-300">Reading…</p>}
        </div>
        {factory && (
          <>
            {factory.requirements.length > 0 && viewVars && (
              <>
                <Heading>Requirements</Heading>
                <ul className="px-3 py-1">
                  {checkRequirements(factory.requirements, viewVars).map((r) => (
                    <li key={r.name} className={r.ok ? 'text-emerald-300' : r.name === 'product' ? 'font-bold text-rose-300' : 'text-amber-300'}>
                      {r.ok ? '✓' : '✗'} {r.name}: needs {r.want}, device has {r.have ?? 'unknown'}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Heading>Images to flash</Heading>
            <div className="flex flex-wrap gap-1.5 px-3 py-2">
              {[...(factory.bootloader ? ['bootloader'] : []), ...(factory.radio ? ['radio'] : []), ...factory.images.map((i) => i.name)].map((name) => {
                const img = factory.images.find((i) => i.name === name);
                return (
                  <label key={name} className={`flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 ${skip.includes(name) ? 'text-slate-400 line-through' : 'text-slate-100'}`}>
                    <input type="checkbox" checked={!skip.includes(name)} onChange={(e) => setSkip((prev) => (e.target.checked ? prev.filter((x) => x !== name) : [...prev, name]))} />
                    {name}{img?.logical ? ' (fastbootd)' : ''}
                  </label>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 px-3 pb-3">
              <label className="flex items-center gap-1 text-rose-300"><input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} /> wipe user data (like flash-all.sh -w)</label>
              <Btn variant="primary" icon={Upload} title={off} onClick={handleFactoryFlash} disabled={!live || !unlocked}>{busy === 'factory' ? 'Flashing…' : 'Flash factory image'}</Btn>
              {!unlocked && <span className="text-amber-300">Unlock the bootloader first.</span>}
            </div>
            {steps.length > 0 && (
              <ol className="list-decimal space-y-0.5 px-8 pb-3 text-slate-100">
                {steps.map((st, i) => <li key={i} className={i === steps.length - 1 && busy === 'factory' ? 'text-emerald-300' : ''}>{st}</li>)}
              </ol>
            )}
          </>
        )}
      </>
    ),

    slots: () => (
      <>
        <Heading>A/B slots</Heading>
        {slot ? (
          <div className="shrink-0">
            <DroidTable rowKey="id" rows={['a', 'b'].map((id) => ({ id }))} empty=""
              columns={[
                { key: 'id', label: 'Slot', render: (r) => <span className="font-bold">slot {r.id.toUpperCase()}{r.id === slot && <span className="ml-2 text-emerald-300">ACTIVE</span>}</span> },
                { key: 'ok', label: 'Booted OK', render: (r) => viewVars?.[`slot-successful:${r.id}`] ?? '—' },
                { key: 'bad', label: 'Unbootable', render: (r) => viewVars?.[`slot-unbootable:${r.id}`] ?? '—' },
                { key: 'retry', label: 'Retries', render: (r) => viewVars?.[`slot-retry-count:${r.id}`] ?? '—' },
                { key: 'act', label: '', align: 'right', render: (r) => <Btn title={off} disabled={!live || r.id === slot} onClick={() => handleSlot(r.id)}>Set active</Btn> }
              ]} />
          </div>
        ) : <p className="px-3 py-3 text-slate-300">This device reports no slots (A-only).</p>}
        <Heading>Logical partitions (fastbootd)</Heading>
        <div className="space-y-2 p-3">
          {!userspace && <p className="text-amber-300">These need userspace fastboot. Use Reboot, then Fastbootd (userspace).</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-slate-300">Name <input value={lpName} onChange={(e) => setLpName(e.target.value)} placeholder="product_b" className={`${INPUT} w-32`} /></label>
            <label className="flex items-center gap-1.5 text-slate-300">Size <input value={lpSize} onChange={(e) => setLpSize(e.target.value)} className={`${INPUT} w-24`} /></label>
            <Btn title={off} disabled={!live || !userspace} onClick={() => handleLogical('create')}>Create</Btn>
            <Btn title={off} disabled={!live || !userspace} onClick={() => handleLogical('resize')}>Resize</Btn>
            <Btn variant="danger" title={off} disabled={!live || !userspace} onClick={() => handleLogical('delete')}>Delete</Btn>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-300">Pending system update:</span>
            <Btn variant="warn" title={off} disabled={!live || !userspace} onClick={() => handleLogical('snapshot-cancel')}>Cancel snapshot</Btn>
            <Btn title={off} disabled={!live || !userspace} onClick={() => handleLogical('snapshot-merge')}>Merge snapshot</Btn>
          </div>
        </div>
      </>
    ),

    unlock: () => (
      <>
        <Heading>Bootloader lock</Heading>
        <div className="space-y-3 p-3">
          <p className={`font-display text-3xl font-bold tracking-wider ${unlocked ? 'text-amber-300' : 'text-emerald-300'}`}>{unlocked ? 'BOOTLOADER UNLOCKED' : 'BOOTLOADER LOCKED'}</p>
          <div className="flex max-w-2xl items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Unlocking lets you flash custom images, but <b>erases all user data</b>, and the phone asks you to confirm on its own screen. It works only on a device you own and cannot bypass a screen-lock PIN or a Google or Samsung account lock.</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Btn variant="warn" icon={Unlock} title={off} onClick={handleUnlock} disabled={!live || unlocked}>{busy === 'unlock' ? 'Requesting…' : 'Unlock bootloader'}</Btn>
            <Btn icon={Lock} title={off} onClick={handleLock} disabled={!live || !unlocked}>Re-lock</Btn>
          </div>
        </div>
      </>
    ),

    reboot: () => (
      <>
        <Heading>Reboot</Heading>
        <div className="flex flex-wrap gap-1.5 p-3">
          {REBOOT_TARGETS.map((t, i) => <Btn key={t.label} variant={i === 0 ? 'primary' : 'ghost'} icon={Power} title={off} disabled={!live} onClick={() => handleReboot(t.id)}>{t.label}</Btn>)}
        </div>
        <Heading>OEM command</Heading>
        <div className="space-y-2 p-3">
          <p className="max-w-xl text-slate-200">Vendor-specific, as <code className="text-emerald-300">fastboot oem</code>. The reply appears in the console.</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-300">oem</span>
            <input aria-label="OEM command" value={oem} onChange={(e) => setOem(e.target.value)} placeholder="device-info" className={`${INPUT} w-56`} />
            <Btn title={off} disabled={!live || !oem.trim()} onClick={handleOem}>Send</Btn>
          </div>
        </div>
      </>
    )
  };

  return (
    <DeviceManager
      mode="fastboot" onMode={onMode} sample={sample} facts={facts} nav={NAV} tab={tab} onTab={setTab} empty={empty}
      status={droidStatus({ sample, connected, busy, failed, unplugged, mode: 'FASTBOOT' })}
      actions={actions} log={log} onClearLog={() => setLog([])}
      progress={progress && { pct: progress.percent, label: `Uploading to device${progress.parts > 1 ? ` (piece ${progress.part} of ${progress.parts})` : ''}` }}
      footer={<span className="min-w-0 break-words">{sample ? 'Sample device: no phone is connected.' : statusMsg}</span>}
      notices={!webUsbAvailable && (
        <div className="flex shrink-0 items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0" /> WebUSB needs a Chromium browser (Chrome/Edge) over HTTPS or localhost.
        </div>
      )}
    >
      {panes[tab]?.()}
    </DeviceManager>
  );
}
