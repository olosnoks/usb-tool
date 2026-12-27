import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  Usb, Unplug, Cpu, FolderOpen, Upload, CheckCheck, Download, Eraser, Power, RotateCcw, FlaskConical, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import {
  PICOBOOT_USB_FILTERS, PicobootConnection, PicobootError, XIP_BASE, MAX_FLASH_WINDOW, FLASH_SECTOR_SIZE, PICOBOOT_EXCLUSIVE,
  chipFromPid, findPicobootInterface, formatRange, parseNum, parseUf2Flash, planFlashSegments, familyName, familyMatchesChip,
  parseBinaryInfo, loadBinaryInfo, imageReader, readVectors, binaryInfoPins, readFlash, detectFlashSize, sectorRange,
  eraseFlash, programFlash, compareFlash,
} from '../../utils/picoboot';
import { ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog';
import { SAMPLE_CHIP, SAMPLE_DEVICE, SAMPLE_FILE_NAME, SAMPLE_FLASH_SIZE, buildSampleFile, buildSampleFlash } from '../../data/samples/picobootSample';
import { FIELD, FileDetails, FlashMap, HexView, LABEL, Phases, PinTable, ProgramInfo, fmtBytes, hex } from './PicobootViews';

const SCAN_BYTES = 64 * 1024; // flash read on connect for the vectors and binary_info
const SAMPLE_REASON = 'Sample device: nothing is sent to hardware.';
const TABS = [['info', 'Program info'], ['pins', 'Pins'], ['file', 'File'], ['bytes', 'Flash bytes']];

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A chosen .uf2 or .bin, parsed once. BIN offsets are applied when planning. */
export function openImage(name, buffer) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.uf2')) {
    const u = parseUf2Flash(buffer);
    const head = u.segments[0].offset === 0 ? u.segments[0].data.subarray(0, SCAN_BYTES) : null;
    const info = head ? parseBinaryInfo(head, { readAt: imageReader(u.segments) }) : null;
    return { name, kind: 'uf2', size: buffer.byteLength, ...u, info };
  }
  if (!lower.endsWith('.bin')) throw new PicobootError('Only .bin and .uf2 are accepted here. Convert Intel HEX first.');
  const data = new Uint8Array(buffer);
  if (!data.length) throw new PicobootError('The file is empty.');
  const info = parseBinaryInfo(data.subarray(0, SCAN_BYTES), { readAt: imageReader([{ offset: 0, data }]) });
  return { name, kind: 'bin', size: data.length, data, families: [], info };
}

/** What the sample board would report, run through the same parsers as a real one. */
function sampleDevice() {
  const flash = buildSampleFlash();
  const head = flash.subarray(0, SCAN_BYTES);
  return {
    chip: SAMPLE_CHIP, ...SAMPLE_DEVICE, flashSize: SAMPLE_FLASH_SIZE, head,
    vectors: readVectors(head, SAMPLE_CHIP),
    info: parseBinaryInfo(head, { readAt: imageReader([{ offset: 0, data: flash }]) }),
  };
}

const sampleFile = () => openImage(SAMPLE_FILE_NAME, buildSampleFile().buffer);

/** initialSample / initialTab exist for tests. */
export default function PicobootWorkbench({ onLogMessage, initialSample = false, initialTab = 'info' }) {
  const [sample, setSample] = useState(initialSample);
  const [hardware, setHardware] = useState(null); // what the connected board reported
  const [sampleData, setSampleData] = useState(() => (initialSample ? sampleDevice() : null));
  const [file, setFile] = useState(() => (initialSample ? sampleFile() : null));
  const [tab, setTab] = useState(initialTab);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState({});
  const [result, setResult] = useState(null);
  const [rangeOffset, setRangeOffset] = useState('0x000000');
  const [rangeLength, setRangeLength] = useState('0x010000');
  const [writeOffset, setWriteOffset] = useState('0x000000');
  const [log, setLog] = useState([]);
  const [error, setError] = useState('');
  const [lost, setLost] = useState(false);
  const busyRef = useRef(false);
  const connRef = useRef(null);
  const deviceRef = useRef(null);
  const fileInput = useRef(null);

  const webUsbAvailable = typeof navigator !== 'undefined' && !!navigator.usb;
  const insecure = typeof window !== 'undefined' && window.isSecureContext === false;

  const addLog = useCallback((text, level = 'info') => {
    setLog((prev) => [...prev.slice(-199), { ts: new Date().toLocaleTimeString(), text, level }]);
    if (typeof onLogMessage === 'function') onLogMessage(`[PICOBOOT] ${text}`, level);
  }, [onLogMessage]);

  const drop = useCallback(() => {
    const c = connRef.current;
    connRef.current = null;
    deviceRef.current = null;
    setHardware(null);
    setResult(null);
    return c;
  }, []);

  useEffect(() => () => { connRef.current?.close().catch(() => {}); }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.usb?.addEventListener) return undefined;
    const onGone = (e) => {
      if (!deviceRef.current || e.device !== deviceRef.current) return;
      drop();
      setLost(true);
      setProgress({});
      addLog('The board was unplugged.', 'warn');
    };
    navigator.usb.addEventListener('disconnect', onGone);
    return () => navigator.usb.removeEventListener('disconnect', onGone);
  }, [addLog, drop]);

  /** One operation at a time over the single bulk pipe. */
  const run = async (label, fn) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    setError('');
    try {
      await fn();
    } catch (err) {
      const msg = err?.message || String(err);
      setError(`${label} failed: ${msg}`);
      addLog(`${label} failed: ${msg}`, 'error');
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const phase = (id) => (done, total) => setProgress((p) => ({ ...p, [id]: { done, total } }));
  const warn = (m) => addLog(m, 'warn');

  const scan = async (c, chip) => {
    const head = await readFlash(c, 0, SCAN_BYTES);
    const info = await loadBinaryInfo(head, (offset, length) => readFlash(c, offset, length));
    const flashSize = await detectFlashSize(c);
    return { head, info, flashSize, vectors: readVectors(head, chip) };
  };

  const connect = () => run('Connect', async () => {
    let dev;
    try {
      dev = await navigator.usb.requestDevice({ filters: PICOBOOT_USB_FILTERS });
    } catch (e) {
      if (e?.name === 'NotFoundError') { addLog('No device chosen.'); return; }
      throw e;
    }
    const found = findPicobootInterface(dev);
    if (!found) throw new PicobootError('This device has no PICOBOOT vendor interface. Put the board in BOOTSEL mode (hold BOOTSEL while plugging in).');
    const chip = chipFromPid(dev.productId);
    const c = new PicobootConnection(dev, found);
    await c.open();
    let read;
    try {
      try { await c.resetInterface(); } catch (e) { warn(`Interface reset request not accepted (${e.message}); continuing.`); }
      await c.exclusiveAccess(PICOBOOT_EXCLUSIVE.EXCLUSIVE);
      read = await scan(c, chip);
    } catch (e) {
      await c.close();
      throw e;
    }
    connRef.current = c;
    deviceRef.current = dev;
    setLost(false);
    setProgress({});
    setHardware({ chip, productId: dev.productId, ...found, ...read });
    addLog(`Connected: ${chip ?? 'unknown chip'} PID ${hex(dev.productId, 4)}, interface ${found.interfaceNumber} (bulk OUT ${found.outEndpoint}, IN ${found.inEndpoint}).`);
    addLog(read.flashSize ? `Flash looks like ${fmtBytes(read.flashSize)} (address wrap-around).` : 'Flash size could not be told from its contents.');
  });

  const disconnect = async () => {
    const c = drop();
    setProgress({});
    if (c) await c.close();
    addLog('Disconnected and released the PICOBOOT interface.');
  };

  const refresh = async () => {
    const c = connRef.current;
    const read = await scan(c, hardware.chip);
    setHardware((h) => h && { ...h, ...read });
  };

  const rescan = () => run('Rescan', async () => { await refresh(); addLog('Flash read again.'); });

  const toggleSample = () => {
    setError('');
    setLost(false);
    setResult(null);
    setProgress({});
    if (sample) {
      setSample(false);
      setSampleData(null);
      setFile((f) => (f?.name === SAMPLE_FILE_NAME ? null : f));
    } else {
      setSample(true);
      setSampleData(sampleDevice());
      setFile((f) => f || sampleFile());
    }
  };

  const takeFile = async (picked) => {
    if (!picked || busyRef.current) return;
    setResult(null);
    setProgress({});
    setError('');
    try {
      const next = openImage(picked.name, await picked.arrayBuffer());
      setFile(next);
      setTab('file');
      addLog(`Opened ${next.name} (${fmtBytes(next.size)}).`);
    } catch (e) {
      setFile(null);
      setError(`${picked.name}: ${e.message}`);
      addLog(`${picked.name}: ${e.message}`, 'error');
    }
  };

  const device = sample ? sampleData : hardware;
  const connected = !sample && !!hardware;

  const plan = useMemo(() => {
    if (!file) return null;
    try {
      let segments = file.segments;
      if (file.kind === 'bin') {
        const offset = parseNum(writeOffset);
        if (offset === null) throw new PicobootError('Enter a valid write offset (hex with 0x, or decimal).');
        if (offset + file.data.length > MAX_FLASH_WINDOW) throw new PicobootError('The file runs past 16 MB at that offset.');
        segments = [{ offset, data: file.data }];
      }
      return { ...planFlashSegments(segments), segments, error: null };
    } catch (e) {
      return { error: e.message };
    }
  }, [file, writeOffset]);

  const usable = plan && !plan.error ? plan : null;
  const wrongFamily = device && file && !familyMatchesChip(device.chip, file.families)
    ? `This UF2 is built for ${file.families.map(familyName).join(', ')}, not ${device.chip}.` : '';
  const lastByte = usable ? Math.max(...usable.erases.map((e) => e.start + e.size)) : 0;
  const tooBig = device?.flashSize && lastByte > device.flashSize
    ? `The file reaches ${hex(lastByte)}, past the ${fmtBytes(device.flashSize)} of flash detected. Addresses past the end wrap to the start.` : '';

  const ranges = (list) => list.map((r) => formatRange(XIP_BASE + r.start, r.size)).join('\n');

  const load = () => {
    if (!usable || wrongFamily) return undefined;
    if (!confirmAction(`Erase and overwrite flash with ${file.name}?\n\nAddress range(s) erased:\n${ranges(usable.erases)}\n\nBytes in these sectors that the file does not cover are lost.${tooBig ? `\n\nWARNING: ${tooBig}` : ''}`)) return undefined;
    return run('Load', async () => {
      setProgress({});
      setResult(null);
      addLog(`Loading ${file.name}: erase ${fmtBytes(usable.eraseBytes)}, program ${fmtBytes(usable.writeBytes)}.`);
      await programFlash(connRef.current, usable, { onErase: phase('erase'), onProgram: phase('program'), onWarn: warn });
      report(await compareFlash(connRef.current, usable.writes, phase('verify')));
      await refresh();
    });
  };

  const report = (r) => {
    const next = r.mismatches === 0
      ? { ok: true, text: `Verify OK: ${fmtBytes(r.total)} match.` }
      : { ok: false, text: `Verify FAILED: ${r.mismatches} byte(s) differ, first at ${hex(XIP_BASE + r.first, 8)}.` };
    setResult(next);
    addLog(next.text, next.ok ? 'info' : 'error');
  };

  const verify = () => usable && run('Verify', async () => {
    setProgress({});
    setResult(null);
    report(await compareFlash(connRef.current, usable.segments, phase('verify')));
  });

  const readRange = () => {
    const offset = parseNum(rangeOffset);
    const length = parseNum(rangeLength);
    if (offset === null || length === null || length <= 0) throw new PicobootError('Enter a valid offset and a length greater than zero (hex or decimal).');
    if (offset + length > MAX_FLASH_WINDOW) throw new PicobootError('Range runs past 16 MB.');
    return { offset, length };
  };

  const save = () => run('Save', async () => {
    const { offset, length } = readRange();
    setProgress({});
    addLog(`Reading ${formatRange(XIP_BASE + offset, length)}.`);
    const bytes = await readFlash(connRef.current, offset, length, phase('read'));
    download(bytes, `flash_${hex(offset)}_${length}.bin`);
    addLog(`Saved ${fmtBytes(length)} as a .bin file.`);
  });

  const erase = () => {
    let range;
    try {
      const { offset, length } = readRange();
      range = sectorRange(offset, length);
    } catch (e) {
      setError(e.message);
      return undefined;
    }
    if (!confirmAction(`Erase flash ${formatRange(XIP_BASE + range.start, range.size)} (${fmtBytes(range.size)}, ${range.size / FLASH_SECTOR_SIZE} sectors)?\n\nThis cannot be undone. Save the range first if you need it.`)) return undefined;
    return run('Erase', async () => {
      setProgress({});
      setResult(null);
      await eraseFlash(connRef.current, [range], { onProgress: phase('erase'), onWarn: warn });
      addLog(`Erased ${formatRange(XIP_BASE + range.start, range.size)}.`);
      await refresh();
    });
  };

  const reboot = (target) => run('Reboot', async () => {
    const c = connRef.current;
    if (target === 'bootsel' && hardware.chip !== 'RP2350') throw new PicobootError('Reboot to BOOTSEL is only wired for RP2350. On RP2040 use the BOOTSEL button.');
    addLog(target === 'bootsel' ? 'Rebooting back into BOOTSEL...' : 'Rebooting to the application...');
    const r = await c.reboot(hardware.chip, target);
    drop();
    setProgress({});
    addLog(r.disconnectedAfterCommand ? 'Reboot sent. The device disconnected as expected; connect again to continue.' : 'Reboot command acknowledged.');
  });

  const lamp = sample ? { state: 'idle', label: 'SAMPLE' }
    : busy ? { state: 'busy', label: `${busy}...` }
      : lost ? { state: 'offline', label: 'Unplugged' }
      : error ? { state: 'error', label: connected ? 'Error' : 'Not connected: error' }
        : connected ? { state: 'ready', label: `BOOTSEL ${hardware.chip ?? ''}` }
          : { state: 'offline', label: 'Not connected' };

  const blocked = sample ? SAMPLE_REASON : !connected ? 'Connect a board in BOOTSEL mode first.' : busy ? `${busy} is running.` : '';
  const loadBlocked = blocked || (!file ? 'Open a .uf2 or .bin first.' : plan.error || wrongFamily);
  const program = device?.info?.program?.binaryEnd ? device.info.program.binaryEnd - XIP_BASE : 0;
  const scale = device?.flashSize || Math.max(2 * 1024 * 1024, 2 ** Math.ceil(Math.log2(lastByte || 1)));
  const pins = useMemo(() => binaryInfoPins(device?.info?.entries ?? [], device?.chip), [device]);
  const act = (title) => ({ disabled: !!blocked, title: blocked || title });

  return (
    <ProductShell
      title="Picoboot"
      subtitle="RP2040 / RP2350 flash over the BOOTSEL USB interface"
      icon={Cpu}
      accent="rose"
      surface="grid"
      brand="PICO-BOOT"
      status={lamp}
      actions={(
        <>
          {!sample && !connected && (
            <ToolbarButton variant="primary" icon={Usb} label="Connect PICOBOOT (WebUSB)" onClick={connect} disabled={!!busy || !webUsbAvailable} title="Choose a board that is in BOOTSEL mode" />
          )}
          {connected && <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} disabled={!!busy} />}
          {!connected && (
            <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} disabled={!!busy} />
          )}
        </>
      )}
      toolbar={(
        <Toolbar>
          <ToolbarButton variant={connected && !usable ? 'primary' : 'ghost'} icon={FolderOpen} label="Open file" onClick={() => fileInput.current?.click()} disabled={!!busy} />
          <ToolbarSeparator />
          <ToolbarButton variant={connected && usable ? 'primary' : 'ghost'} icon={Upload} label="Load" onClick={load} disabled={!!loadBlocked} title={loadBlocked || 'Erase, program and verify the open file'} />
          <ToolbarButton icon={CheckCheck} label="Verify" onClick={verify} disabled={!!(blocked || !usable)} title={blocked || 'Compare flash with the open file'} />
          <ToolbarButton icon={Download} label="Save flash" onClick={save} {...act('Save the range below to a .bin')} />
          <ToolbarButton variant="danger" icon={Eraser} label="Erase" onClick={erase} {...act('Erase the range below')} />
          <ToolbarSeparator />
          <ToolbarButton icon={Power} label="Reboot" onClick={() => reboot('app')} {...act('Reboot into the program')} />
          <ToolbarButton icon={Power} label="To BOOTSEL" onClick={() => reboot('bootsel')} disabled={!!blocked || device?.chip !== 'RP2350'} title={blocked || 'RP2350 only'} />
          <ToolbarButton icon={RotateCcw} label="Rescan" onClick={rescan} {...act('Read the program information again')} />
        </Toolbar>
      )}
      footer={(
        <>
          <span className="rounded border border-amber-500/50 px-1.5 font-bold text-amber-300">UNTESTED ON HARDWARE</span>
          <span>Nothing is written until you confirm Load or Erase</span>
          <span>The mass-storage (UF2 drive) interface is left to your system</span>
        </>
      )}
    >
      <input ref={fileInput} data-testid="picoboot-file" type="file" accept=".bin,.uf2" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; takeFile(f); }} />

      {sample && <DemoBanner className="shrink-0">Sample device: an invented RP2040 board and program. Nothing comes from hardware, and board actions are off.</DemoBanner>}
      {!webUsbAvailable && !sample && (
        <p className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
          WebUSB is not available here. Use Chrome, Edge or Opera on a desktop{insecure ? ' over HTTPS (this page is not a secure context)' : ''}. Opening files still works.
        </p>
      )}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {/* Device card */}
      <section aria-label="Device" className="flex shrink-0 flex-wrap items-stretch gap-x-6 gap-y-3 border-b border-slate-700 pb-3">
        <div aria-hidden="true" className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-md border-2 border-dashed border-slate-500">
          <div className="flex h-14 w-14 flex-col items-center justify-center rounded-sm bg-slate-800 shadow-lg shadow-black/60">
            <span className="h-1.5 w-1.5 self-start rounded-full bg-slate-500" />
            <span className={`font-display text-sm font-bold ${device ? 'text-rose-300' : 'text-slate-400'}`}>{device?.chip ?? '----'}</span>
          </div>
        </div>
        <Stat label="Chip" value={device ? device.chip ?? 'unknown' : null} note={device ? `USB 2e8a:${device.productId.toString(16).padStart(4, '0')}` : 'no board'} />
        <Stat label="Flash" value={device?.flashSize ? fmtBytes(device.flashSize) : null} note={device ? (device.flashSize ? 'from address wrap' : 'cannot tell (blank?)') : 'no board'} />
        <Stat label="State" value={device ? 'BOOTSEL' : null} note={device ? `interface ${device.interfaceNumber}, OUT ${device.outEndpoint} / IN ${device.inEndpoint}` : 'hold BOOTSEL while plugging in'} />
        <Stat
          label="Program"
          value={device?.info?.program?.name ?? null}
          note={device?.info?.program?.version ? `version ${device.info.program.version}` : 'from binary_info'}
        />
        {device && (
          <div className="min-w-0 text-xs">
            <div className={LABEL}>Vectors at {hex(XIP_BASE + device.vectors.offset, 8)}</div>
            <div className="text-slate-100">SP {hex(device.vectors.sp, 8)} <span className={device.vectors.spInRam ? 'text-emerald-300' : 'text-amber-300'}>{device.vectors.spInRam ? 'in RAM' : 'not RAM'}</span></div>
            <div className="text-slate-100">reset {hex(device.vectors.reset, 8)} <span className={device.vectors.resetInFlash ? 'text-emerald-300' : 'text-amber-300'}>{device.vectors.resetInFlash ? 'in flash' : 'not in flash'}</span></div>
          </div>
        )}
      </section>

      <FlashMap
        total={scale}
        scaleNote={device?.flashSize ? `${fmtBytes(scale)} flash` : `drawn for ${fmtBytes(scale)} until a board gives its size`}
        program={program}
        erases={usable?.erases ?? []}
        writes={usable?.writes ?? []}
      />

      <div className="flex min-h-[20rem] shrink-0 flex-col @md:h-[22rem]">
        <SplitPane
          initial={0.56}
          min={240}
          left={(
            <div className="flex min-h-0 flex-1 flex-col">
              <div role="tablist" aria-label="Picoboot views" className="flex shrink-0 flex-wrap border-b border-slate-700">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-rose-400 text-rose-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div role="tabpanel" className="min-h-0 flex-1 overflow-auto">
                {tab === 'info' && <ProgramInfo info={device?.info} emptyText="Hold BOOTSEL, plug the board in and press Connect. Or open a file, or try the sample device." />}
                {tab === 'pins' && <PinTable rows={pins} />}
                {tab === 'file' && <FileDetails file={file} plan={usable} />}
                {tab === 'bytes' && <HexView bytes={device?.head} />}
              </div>
            </div>
          )}
          right={(
            <div className="space-y-3">
              <div>
                <div className={`${LABEL} mb-1`}>File slot</div>
                <button
                  type="button"
                  data-testid="picoboot-slot"
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); takeFile(e.dataTransfer.files?.[0]); }}
                  disabled={!!busy}
                  className={`flex w-full min-w-0 flex-col items-start gap-0.5 rounded-md border-2 border-dashed px-3 py-2 text-left text-xs ${file ? 'border-rose-500/50 bg-rose-500/10' : 'border-slate-600 bg-slate-950 hover:border-slate-400'}`}
                >
                  <span className="break-all text-sm font-bold text-slate-50">{file ? file.name : 'Drop a .uf2 or .bin here'}</span>
                  <span className="text-slate-300">
                    {file
                      ? `${fmtBytes(file.size)} · ${file.kind === 'uf2' ? file.families.map(familyName).join(', ') || 'no family id' : 'raw binary'}`
                      : 'or click to choose one'}
                  </span>
                  {usable && <span className="text-slate-100">{formatRange(XIP_BASE + usable.writes[0].offset, usable.writes[0].data.length)}{usable.writes.length > 1 ? ` + ${usable.writes.length - 1} more` : ''}</span>}
                </button>
                {file?.kind === 'bin' && (
                  <label className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                    Load .bin at offset
                    <input value={writeOffset} onChange={(e) => { setWriteOffset(e.target.value); setResult(null); }} disabled={!!busy} className={`${FIELD} w-28`} aria-label="BIN load offset" />
                  </label>
                )}
                {[plan?.error, wrongFamily, tooBig].filter(Boolean).map((m) => <p key={m} className="mt-1 text-xs font-bold text-amber-300">{m}</p>)}
              </div>
              <div>
                <div className={`${LABEL} mb-1`}>Range for Save and Erase</div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <label className="flex items-center gap-1">offset<input value={rangeOffset} onChange={(e) => setRangeOffset(e.target.value)} disabled={!!busy} className={`${FIELD} w-24`} aria-label="Range offset" /></label>
                  <label className="flex items-center gap-1">length<input value={rangeLength} onChange={(e) => setRangeLength(e.target.value)} disabled={!!busy} className={`${FIELD} w-24`} aria-label="Range length" /></label>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <ToolbarButton label="Whole flash" disabled={!device?.flashSize} title="Set the range to the detected flash" onClick={() => { setRangeOffset('0x000000'); setRangeLength(hex(device.flashSize)); }} />
                  <ToolbarButton label="Program only" disabled={!program} title="Set the range to the program on the board" onClick={() => { setRangeOffset('0x000000'); setRangeLength(hex(program)); }} />
                </div>
              </div>
              <div>
                <div className={`${LABEL} mb-1`}>Progress</div>
                <Phases progress={progress} />
                {result && (
                  <p className={`mt-1 flex items-center gap-2 text-xs font-bold ${result.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {result.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />} {result.text}
                  </p>
                )}
                {blocked && <p className="mt-1 text-xs text-amber-200">{blocked}</p>}
              </div>
            </div>
          )}
        />
      </div>

      <section aria-label="Log" className="shrink-0 rounded-md border border-slate-800 bg-slate-950 px-2 py-1.5">
        <div className={LABEL}>Log</div>
        <div className="max-h-28 overflow-auto text-xs leading-5">
          {log.length === 0 && <div className="text-slate-400">No activity yet.</div>}
          {log.map((l, i) => (
            <div key={i} className={l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-slate-200'}>
              <span className="text-slate-400">{l.ts}</span> {l.text}
            </div>
          ))}
        </div>
      </section>
    </ProductShell>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="min-w-0">
      <div className={LABEL}>{label}</div>
      <div className={`font-display text-2xl font-bold ${value ? 'text-slate-50' : 'text-slate-600'}`}>{value ?? '--'}</div>
      <div className="text-xs text-slate-300">{note}</div>
    </div>
  );
}
