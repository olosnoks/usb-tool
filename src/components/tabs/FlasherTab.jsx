import React, { useEffect, useRef, useState } from 'react';
import { Combine, Cpu, FilePlus2, FlaskConical, HardDrive, Library, Plus, ScanSearch, Square, Zap } from 'lucide-react';
import { useSerial } from '../../context/SerialContext';
import { loadFirmwareFile } from '../../utils/firmwareParser';
import { EspBootloaderClient, FlashAbortedError } from '../../utils/espLoader';
import { PARTITION_PRESETS } from '../../utils/partitionPresets';
import {
  ASSUMED_FLASH, MAX_ROWS, applyFlashParams, formatAddr, formatSize, mergeImages, parseOffset, placeFiles, planImages
} from '../../utils/flasherPlan';
import { SAMPLE_CHIP, sampleRows } from '../../data/samples/flasherSample';
import { confirmAction } from '../../utils/sessionLog';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, EmptyState, useAccent, ACCENTS } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import CloudFirmwareCatalog from '../flasher/CloudFirmwareCatalog';
import { ChipHeader, Console, FIELD, FlashMap, FlashOptions, Heading, ImageTable, Messages, SMALL_BUTTON } from '../flasher/FlasherViews';

const presetRows = (preset) => preset.partitions.map((p, i) => ({
  id: `${preset.id}-${i}`, label: p.label, offset: p.offset, enabled: p.defaultEnabled !== false, fileInfo: null
}));

const DEFAULT_OPTIONS = {
  protocol: 'esp-rom', mode: 'keep', freq: 'keep', size: 'keep', eraseAll: false,
  baud: 115200, compress: true, blockSize: 1024, resetMs: 150, bootMs: 50, delayMs: 10
};

/**
 * Firmware Flasher: a flash download tool for ESP chips. `initialSample` opens
 * it in sample mode (used by tests).
 */
export default function FlasherTab({ initialSample = false } = {}) {
  const { isConnected, port, baudRate, addLog, sendRawBytes, borrowPort, activeBoard } = useSerial();
  const a = useAccent('orange');

  const [view, setView] = useState('download');
  const [presetId, setPresetId] = useState('esp32-classic');
  const [rows, setRows] = useState(() => (initialSample ? sampleRows() : presetRows(PARTITION_PRESETS[0])));
  const [sample, setSample] = useState(initialSample);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [chipInfo, setChipInfo] = useState(null);       // { chip, flashSize } read from the chip
  const [busy, setBusy] = useState('');                 // '' | 'read' | 'flash'
  const [state, setState] = useState('IDLE');
  const [results, setResults] = useState({});
  const [progress, setProgress] = useState(null);
  const [notice, setNotice] = useState(null);           // { bad, text }
  const [lines, setLines] = useState([]);
  const [wholeFlash, setWholeFlash] = useState(false);

  const abortRef = useRef(null);
  const beforeSample = useRef(null);
  const addInput = useRef(null);
  const lineId = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);
  // What was read from a chip says nothing about the next one plugged in.
  useEffect(() => { if (!isConnected) setChipInfo(null); }, [isConnected]);

  const set = (patch) => setOptions((o) => ({ ...o, ...patch }));
  const log = (text, type = 'sys') => {
    addLog(text, type);
    lineId.current += 1;
    const line = { id: lineId.current, time: new Date().toTimeString().slice(0, 8), text };
    setLines((l) => [...l.slice(-299), line]);
  };

  const info = sample ? SAMPLE_CHIP : chipInfo;
  const chosenSize = Number(options.size) || null;
  const flashSize = chosenSize || info?.flashSize || null;
  const rom = options.protocol === 'esp-rom';
  const plan = planImages(rows, { flashSize, chip: info?.chip || null, layout: rom });
  const hasFiles = rows.some((r) => r.fileInfo);

  const highest = Math.max(0, ...plan.active.map((i) => i.end || 0));
  const fullScale = Math.max(flashSize || ASSUMED_FLASH, highest);
  const scale = wholeFlash ? fullScale : Math.max(0x10000, Math.ceil(highest / 0x10000) * 0x10000);

  const clearRun = () => { setResults({}); setProgress(null); setNotice(null); setState('IDLE'); };
  const changeRow = (id, patch) => { clearRun(); setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))); };

  const leaveSample = () => {
    const back = beforeSample.current || presetRows(PARTITION_PRESETS.find((p) => p.id === presetId) || PARTITION_PRESETS[0]);
    beforeSample.current = null;
    setSample(false);
    setRows(back);
    clearRun();
    return back;
  };
  const enterSample = () => {
    beforeSample.current = rows;
    setRows(sampleRows());
    setSample(true);
    setView('download');
    clearRun();
  };

  const applyPreset = (id) => {
    const preset = PARTITION_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    beforeSample.current = null;
    setSample(false);
    setPresetId(id);
    setRows(presetRows(preset));
    clearRun();
    log(`[FLASHER] Applied "${preset.name}" memory partition preset.`);
  };

  const addRow = () => {
    if (rows.length >= MAX_ROWS) return;
    const top = plan.items.reduce((m, i) => Math.max(m, (i.offset || 0) + Math.max(i.size, 1)), 0);
    clearRun();
    setRows((r) => [...r, { id: `row-${Date.now()}`, label: `Image ${r.length + 1}`, offset: formatAddr(Math.ceil(top / 0x10000) * 0x10000), enabled: true, fileInfo: null }]);
  };

  // rowId null: place each file by its name; otherwise load into that row.
  const loadFiles = async (rowId, files) => {
    const loaded = [];
    const failed = [];
    for (const file of files) {
      try {
        const parsed = await loadFirmwareFile(file);
        if (!parsed.data.length) throw new Error('no data in the file');
        loaded.push({ name: file.name, ...parsed });
        log(`[FLASHER] Loaded "${file.name}" [${parsed.type}], ${parsed.size} bytes.`);
      } catch (err) {
        failed.push(`${file.name}: ${err.message}`);
        log(`[FLASHER ERROR] Failed to load "${file.name}": ${err.message}`);
      }
    }
    clearRun();
    if (loaded.length) {
      const base = sample ? leaveSample() : rows;
      if (rowId && base.some((r) => r.id === rowId)) {
        const file = loaded[0];
        setRows(base.map((r) => (r.id === rowId ? { ...r, fileInfo: file, enabled: true, offset: file.startAddress > 0 ? formatAddr(file.startAddress) : r.offset } : r)));
      } else {
        const placed = placeFiles(base, loaded);
        setRows(placed.rows);
        if (placed.skipped.length) failed.push(`No free row for ${placed.skipped.join(', ')} (limit ${MAX_ROWS}).`);
      }
    }
    if (failed.length) setNotice({ bad: true, text: failed.join(' ') });
  };

  // Firmware picked in the cloud catalog replaces the rows.
  const loadFromCatalog = ({ firmware, files }) => {
    beforeSample.current = null;
    setSample(false);
    setRows(files.map((f, i) => ({
      id: `cloud-${i}`,
      label: f.name.replace(/\.bin$/i, ''),
      offset: f.address || (i === 0 ? '0x0' : '0x10000'),
      enabled: true,
      fileInfo: { name: f.name, size: f.data.length, type: 'Raw Binary', data: f.data, startAddress: parseOffset(f.address || '0x0').value || 0 }
    })));
    clearRun();
    setView('download');
    log(`[FLASHER] Loaded ${firmware.name} (${files.length} image(s)) from the cloud catalog.`);
  };

  const saveMerged = () => {
    try {
      const data = mergeImages(plan.items);
      const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = sample ? 'sample-merged.bin' : 'merged-flash.bin';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice({ bad: false, text: `Saved ${link.download} (${formatSize(data.length)}): flash it at 0x0.` });
    } catch (err) {
      setNotice({ bad: true, text: err.message });
    }
  };

  // The terminal's read loop holds the port's reader: borrow the port for the ROM
  // client and hand it back at the terminal's baud rate afterwards.
  const withClient = async (fn) => {
    const run = borrowPort || ((f) => f(port));
    await run(async (p) => {
      const client = new EspBootloaderClient(p, log, { compress: options.compress });
      const terminalBaud = Number(activeBoard?.baudRate) || 115200;
      try {
        await client.connect(options.resetMs, options.bootMs, 8);
        setChipInfo({ chip: client.chip, flashSize: client.flashSize });
        await fn(client);
      } finally {
        try { await client.restoreBaud(terminalBaud); } catch (e) { log(`[ESP FLASHER] Could not restore ${terminalBaud} baud: ${e.message}`); }
        await client.release();
      }
    });
  };

  const readChip = async () => {
    if (!isConnected || sample || busy) return;
    setBusy('read');
    setState('SYNC');
    setNotice(null);
    try {
      await withClient((client) => client.hardwareResetToApp());
      setState('IDLE');
    } catch (err) {
      setState('FAIL');
      setNotice({ bad: true, text: err.message });
      log(`[ESP FLASHER ERROR] ${err.message}`);
    } finally {
      setBusy('');
    }
  };

  const reporter = (parts, startTime) => ({ partitionIndex, partitionPercent, aggregatePercent, writtenBytes, totalBytes }) => {
    const elapsed = (Date.now() - startTime) / 1000;
    const speed = elapsed > 0 ? writtenBytes / 1024 / elapsed : 0;
    const id = parts[partitionIndex].id;
    setResults((r) => ({ ...r, [id]: { state: 'writing', percent: partitionPercent } }));
    setProgress({
      index: partitionIndex, count: parts.length, percent: aggregatePercent, writtenBytes, totalBytes,
      speed: speed.toFixed(1), elapsed: Math.floor(elapsed), eta: speed > 0 ? Math.ceil((totalBytes - writtenBytes) / 1024 / speed) : 0
    });
  };

  const stopReason = !hasFiles ? 'Load at least one image file.'
    : sample ? 'Sample images are filler, not firmware: flashing is disabled.'
    : !isConnected ? 'Connect a serial port with CONNECT in the top bar.'
    : plan.errorCount > 0 ? 'Fix the errors listed under the table.'
    : plan.active.length === 0 ? 'Tick at least one row that has a file.'
    : rom && options.eraseAll && info?.chip === 'ESP8266' ? 'Erase-all is not available on the ESP8266.'
    : '';

  const startFlashing = async () => {
    if (stopReason || busy) return;
    const parts = plan.active.map((i) => ({ id: i.id, data: i.data, offset: i.offset, label: i.label, header: i.header }));
    if (rom && options.eraseAll && !confirmAction('Erase the WHOLE flash before writing?\nEverything on the chip is lost, including saved settings and filesystems.', 'Firmware Flasher')) return;
    if (!rom && !confirmAction('Raw UART stream: the bytes are written to the serial port with no protocol, no acknowledgement and no verification. Nothing can confirm the target received or stored them. Send anyway?', 'Firmware Flasher')) return;

    setBusy('flash');
    setResults({});
    setProgress(null);
    setNotice(null);
    const abort = new AbortController();
    abortRef.current = abort;
    const startTime = Date.now();
    let current = null;                          // row being written
    const report = reporter(parts, startTime);
    const onProgress = (p) => { current = parts[p.partitionIndex].id; report(p); };
    const mark = (id, next) => setResults((r) => ({ ...r, [id]: { percent: r[id]?.percent || 0, ...next } }));

    try {
      if (rom) {
        setState('SYNC');
        await withClient(async (client) => {
          const wrong = parts.filter((p) => p.header?.chip && !client.chip.startsWith('ESP32-family') && p.header.chip !== client.chip);
          if (wrong.length && !confirmAction(`${wrong.map((p) => `${p.label} is built for ${p.header.chip}`).join(', ')}, but the chip is a ${client.chip}.\nFlash anyway?`, 'Firmware Flasher')) {
            throw new FlashAbortedError('Cancelled: image built for a different chip.');
          }
          const size = options.size === 'detect' ? client.flashSize || 'keep' : options.size === 'keep' ? 'keep' : Number(options.size);
          const images = parts.map((p) => {
            const patched = applyFlashParams(p.data, p.offset, client.chip, { mode: options.mode, freq: options.freq, size });
            if (patched.changed) log(`[ESP FLASHER] ${p.label}: SPI flash settings written into the image header.`);
            return { ...p, data: patched.data };
          });
          if (options.baud > 115200) await client.negotiateBaud(options.baud);
          if (options.eraseAll) {
            if (abort.signal.aborted) throw new FlashAbortedError();
            setState('ERASE');
            await client.eraseFlash(client.flashSize || chosenSize);
          }
          setState('DOWNLOAD');
          await client.flashMultiplePartitions(images, options.blockSize, onProgress, abort.signal,
            (i, r) => mark(parts[i].id, { state: r.verified ? 'ok' : 'written', percent: 100 }));
          log(`[ESP FLASHER] Done: ${plan.total} bytes in ${parts.length} image(s) written to the ${client.chip}${client.isEsp8266 ? ' (not verified: the ESP8266 ROM has no MD5)' : ' and MD5-verified'}${client.lastWrite?.compressed ? ', compressed' : ''} at ${client.baud}${options.baud > client.baud && !client.isEsp8266 ? ` (fallback from ${options.baud})` : ''} baud in ${Math.floor((Date.now() - startTime) / 1000)}s. Chip reset into the application.`);
        });
        setState('FINISH');
      } else {
        setState('DOWNLOAD');
        const total = plan.total;
        let sent = 0;
        for (let i = 0; i < parts.length; i++) {
          const { id, data } = parts[i];
          current = id;
          for (let start = 0; start < data.length; start += options.blockSize) {
            if (abort.signal.aborted) throw new FlashAbortedError();
            const chunk = data.slice(start, start + options.blockSize);
            await sendRawBytes(chunk);
            sent += chunk.length;
            report({ partitionIndex: i, partitionPercent: Math.round((Math.min(start + chunk.length, data.length) / data.length) * 100), aggregatePercent: Math.round((sent / total) * 100), writtenBytes: sent, totalBytes: total });
            if (options.delayMs > 0) await new Promise((r) => setTimeout(r, options.delayMs));
          }
          mark(id, { state: 'sent', percent: 100 });
        }
        setState('SENT');
        log(`[RAW FLASHER] Sent ${sent} bytes (unverified: the target gave no acknowledgement, so this does not mean it was written).`);
      }
    } catch (err) {
      const stopped = err?.aborted || abort.signal.aborted;
      if (current) mark(current, { state: stopped ? 'stopped' : 'failed' });
      setState(stopped ? 'STOPPED' : 'FAIL');
      const text = stopped
        ? `${err.message || 'Flash stopped.'} The chip may hold a partial image, so flash again before relying on it.`
        : err.message;
      setNotice({ bad: !stopped, text });
      log(stopped ? `[ESP FLASHER] Aborted: ${text}` : `[ESP FLASHER ERROR] ${text}`);
    } finally {
      abortRef.current = null;
      setBusy('');
    }
  };

  const stop = () => {
    abortRef.current?.abort();
    log('[FLASHER] Stop requested by user.');
  };

  const lamp = sample ? { state: 'idle', label: 'SAMPLE' }
    : busy ? { state: 'busy', label: busy === 'read' ? 'Reading chip' : `${state} ${progress?.percent ?? 0}%` }
    : !isConnected ? { state: 'offline', label: 'No port' }
    : state === 'FAIL' ? { state: 'error', label: 'Failed' }
    : { state: 'ready', label: state === 'FINISH' ? 'Flashed and verified' : 'Port open' };

  const portInfo = port?.getInfo?.();
  const portText = sample ? 'Sample (no port)' : !isConnected ? 'Not connected'
    : portInfo?.usbVendorId ? `USB ${portInfo.usbVendorId.toString(16).padStart(4, '0')}:${(portInfo.usbProductId || 0).toString(16).padStart(4, '0')}` : 'Serial port';
  const facts = [
    ['Chip', info?.chip ? `${info.chip}${sample ? ' (sample)' : ''}` : 'Not read yet'],
    ['Flash', info?.flashSize ? formatSize(info.flashSize) : info ? 'Unknown' : 'Not read yet'],
    ['Port', portText],
    ['Baud', rom ? `${options.baud}` : `${baudRate || activeBoard?.baudRate || 115200}`, rom ? 'Rate used while flashing' : 'Terminal rate']
  ];

  const tab = (id, label, Icon) => (
    <ToolbarButton icon={Icon} label={label} active={view === id} onClick={() => setView(id)} />
  );
  const toolbar = (
    <Toolbar>
      {tab('download', 'Download', HardDrive)}
      {tab('catalog', 'Cloud catalog', Library)}
      <ToolbarSeparator />
      {view === 'download' && (
        <>
          <select aria-label="Layout preset" value={presetId} disabled={!!busy} onChange={(e) => applyPreset(e.target.value)} className={FIELD}>
            {PARTITION_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <ToolbarButton icon={FilePlus2} label="Add files" disabled={!!busy} onClick={() => addInput.current?.click()} />
          <ToolbarButton icon={Plus} label="Row" title="Add a row" disabled={!!busy || rows.length >= MAX_ROWS} onClick={addRow} />
          <ToolbarButton icon={Combine} label="Merge .bin" title="Save all ticked images as one file for offset 0x0" disabled={!!busy || plan.active.length === 0 || plan.errorCount > 0} onClick={saveMerged} />
          <ToolbarSeparator />
        </>
      )}
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Load sample'} active={sample} disabled={!!busy} onClick={sample ? leaveSample : enterSample} />
    </Toolbar>
  );

  const footer = view === 'download' ? (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 py-1">
      <button
        type="button"
        onClick={startFlashing}
        disabled={!!stopReason || !!busy}
        title={stopReason || 'Write the ticked images'}
        className={`inline-flex items-center gap-2 rounded-md px-8 py-2.5 font-display text-lg font-bold uppercase tracking-[0.2em] disabled:cursor-not-allowed ${hasFiles && !stopReason ? `${a.solid} ${a.glow}` : 'border border-slate-700 bg-slate-900 text-slate-400'}`}
      >
        <Zap className="h-5 w-5" /> Start
      </button>
      <button type="button" onClick={stop} disabled={busy !== 'flash'} className={SMALL_BUTTON}>
        <Square className="h-3.5 w-3.5" /> Stop
      </button>
      <div className="min-w-[14rem] flex-1">
        <div className="flex justify-between gap-2 text-xs">
          <span className="min-w-0 text-slate-200" data-testid="start-reason">
            {progress ? `Image ${progress.index + 1}/${progress.count} · ${formatSize(progress.writtenBytes)} / ${formatSize(progress.totalBytes)} · ${progress.speed} KB/s · ${progress.elapsed}s · ETA ${progress.eta}s`
              : stopReason || `Ready: ${plan.active.length} image(s), ${formatSize(plan.total)}.`}
          </span>
          <span className="text-base font-bold tabular-nums text-orange-300">{progress?.percent ?? 0}%</span>
        </div>
        <div role="progressbar" aria-label="Total progress" aria-valuenow={progress?.percent ?? 0} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-sm border border-slate-700 bg-slate-900">
          <div className="h-full bg-orange-400" style={{ width: `${progress?.percent ?? 0}%` }} />
        </div>
      </div>
    </div>
  ) : null;

  return (
    <ProductShell
      title="Firmware Flasher"
      subtitle="ESP32 / ESP8266 flash download tool"
      icon={HardDrive}
      accent="orange"
      surface="carbon"
      brand="FLASH-PRO"
      status={lamp}
      toolbar={toolbar}
      footer={footer}
    >
      <input ref={addInput} data-testid="add-files-input" type="file" multiple accept=".bin,.hex,.uf2" className="hidden" onChange={(e) => { if (e.target.files?.length) loadFiles(null, [...e.target.files]); e.target.value = ''; }} />
      {sample && (
        <DemoBanner className="shrink-0">
          Sample chip and generated filler images. Nothing comes from a device and flashing is disabled. Tick &quot;Storage (misplaced)&quot; to see an overlap.
        </DemoBanner>
      )}
      {notice && (
        <div role={notice.bad ? 'alert' : 'status'} className={`shrink-0 rounded-md border px-3 py-1.5 text-xs ${notice.bad ? 'border-rose-500/50 bg-rose-500/15 text-rose-200' : 'border-slate-600 bg-slate-900 text-slate-200'}`}>{notice.text}</div>
      )}

      {view === 'catalog' ? (
        <CloudFirmwareCatalog onSelectFirmwareForFlashing={loadFromCatalog} />
      ) : (
        <>
          <ChipHeader facts={facts} state={state}>
            <button type="button" onClick={readChip} disabled={!isConnected || sample || !!busy} title={sample ? 'Disabled in sample mode' : !isConnected ? 'Connect a serial port first' : 'Reset into the bootloader, read chip and flash size, reset back'} className={SMALL_BUTTON}>
              <ScanSearch className="h-3.5 w-3.5" /> Read chip
            </button>
          </ChipHeader>

          <ImageTable
            rows={rows}
            items={plan.items}
            results={results}
            busy={!!busy}
            onChange={changeRow}
            onRemove={(id) => { clearRun(); setRows((r) => (r.length > 1 ? r.filter((x) => x.id !== id) : r)); }}
            onClear={(id) => changeRow(id, { fileInfo: null })}
            onFile={loadFiles}
          />
          <Messages items={plan.items} />

          {hasFiles ? (
            <>
              <Heading
                right={(
                  <>
                    <span>{formatSize(plan.total)} in {plan.active.length} image(s); flash {flashSize ? formatSize(flashSize) : `${formatSize(ASSUMED_FLASH)} assumed`}</span>
                    <button type="button" className={SMALL_BUTTON} aria-pressed={wholeFlash} onClick={() => setWholeFlash((v) => !v)}>{wholeFlash ? 'Fit to images' : 'Whole flash'}</button>
                  </>
                )}
              >
                Flash map
              </Heading>
              <FlashMap items={plan.items} overlaps={plan.overlaps} table={plan.table} scale={scale} />
            </>
          ) : (
            <div className="flex shrink-0">
              <EmptyState
                icon={Cpu}
                title="No firmware loaded"
                body="Add .bin, .hex or .uf2 files, or pick a cloud build. To flash, plug in the board and press CONNECT."
                action={(
                  <>
                    <button type="button" onClick={() => addInput.current?.click()} className={`rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wide ${ACCENTS.orange.solid}`}>Choose files</button>
                    <button type="button" onClick={enterSample} className={SMALL_BUTTON}>Load sample set</button>
                    <button type="button" onClick={() => setView('catalog')} className={SMALL_BUTTON}>Browse catalog</button>
                  </>
                )}
              />
            </div>
          )}

          <div className="flex shrink-0 flex-col gap-3 @md:flex-row">
            <section className="flex min-w-0 flex-col gap-2 @md:w-1/2">
              <Heading>Flash options</Heading>
              <FlashOptions options={options} set={set} busy={!!busy} />
            </section>
            <section className="flex min-w-0 flex-col gap-2 @md:flex-1">
              <Heading right={<button type="button" className={SMALL_BUTTON} onClick={() => setLines([])} disabled={!lines.length}>Clear</button>}>Console</Heading>
              <Console lines={lines} />
            </section>
          </div>
        </>
      )}
    </ProductShell>
  );
}
