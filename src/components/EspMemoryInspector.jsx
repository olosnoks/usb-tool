import React, { useEffect, useRef, useState } from 'react';
import { Cpu, Download, FileUp, FlaskConical, Search, ShieldCheck, TableProperties } from 'lucide-react';
import {
  downloadBin,
  dumpFlashViaStub,
  identifyEsp,
  readPartitionTable,
  verifyFlashRegion,
  isWebSerialSupported,
  fullFlashLength,
  formatBytes,
  ESP_BAUD_RATES
} from '../utils/espFlashDump';
import { decodeEfuses, securityState } from '../utils/espEfuse';
import { SAMPLE_CHIP, SAMPLE_TABLE, SAMPLE_VIEW_LIMIT, sampleFlash } from '../data/samples/esp-dumpSample';
import { useSessionError } from '../utils/sessionLog';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import {
  BUTTON, PRIMARY, FIELD, ChipCard, Decoded, EfuseTable, FlashMap, HexViewer, SaveButton, SectionTitle, flashRegions, hex
} from './espDump/views';

const MAX_FILE = 32 * 1024 * 1024;

async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** "20480", "0x5000", "20K" or "4M" -> bytes; NaN for anything else. */
export function parseSize(text) {
  const s = String(text).trim();
  if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
  const m = /^(\d+)\s*([km]?)b?$/i.exec(s);
  if (!m) return NaN;
  return Number(m[1]) * ({ '': 1, k: 1024, m: 1048576 }[m[2].toLowerCase()]);
}

const parseOffset = (text) => (/^\s*(0x)?[0-9a-f]+\s*$/i.test(text) ? parseInt(text, 16) : NaN);
const offsetText = (n) => hex(n, 8);

const presetsFor = (chip, table) => {
  const boot = chip?.bootloaderOffset ?? 0x1000;
  const nvs = table?.partitions.find((p) => p.typeName === 'data' && p.subtypeName === 'nvs');
  return [
    { name: 'Bootloader Partition', offset: boot, length: 0x8000 - boot },
    { name: 'Partition Table', offset: 0x8000, length: 0x1000 },
    { name: 'NVS Storage (Credentials)', offset: nvs?.offset ?? 0x9000, length: nvs?.size ?? 0x5000 }
  ];
};

const TABS = [['efuse', 'eFuses'], ['hex', 'Hex'], ['decoded', 'Decoded']];

export default function EspMemoryInspector({ onLogMessage }) {
  // Every chip action goes through esptool-js, which opens and owns its own
  // port (the Terminal's read loop would deadlock a shared one). The port chosen
  // once is reused so the picker isn't shown for every action.
  const chosenPort = useRef(null);
  const fileInput = useRef(null);
  const startedAt = useRef(0);
  const [sample, setSample] = useState(false);
  const [info, setInfo] = useState(null);
  const [table, setTable] = useState(null);
  const [tableError, setTableError] = useState('');
  const [loaded, setLoaded] = useState(null); // { bytes, offset, source: 'chip'|'file'|'sample', label, sha, cut }
  const [verify, setVerify] = useState(null);
  const [baud, setBaud] = useState(115200);
  const [busy, setBusy] = useState(''); // '' | 'identify' | 'table' | 'dump' | 'verify'
  const [offsetInput, setOffsetInput] = useState('0x00009000');
  const [sizeInput, setSizeInput] = useState('20480');
  const [progress, setProgress] = useState({ percent: 0, bytesRead: 0, totalBytes: 0, rate: 0 });
  const [stage, setStage] = useState('');
  const [tab, setTab] = useState('efuse');
  const [unplugged, setUnplugged] = useState(false);
  const [error, setError] = useSessionError('Silicon Dump');
  const webSerial = isWebSerialSupported();
  const flash = info?.flash || null;

  useEffect(() => {
    const serial = typeof navigator !== 'undefined' ? navigator.serial : null;
    if (!serial?.addEventListener) return undefined;
    const gone = (e) => {
      const port = e.port || e.target;
      if (!chosenPort.current || port !== chosenPort.current) return;
      chosenPort.current = null;
      setUnplugged(true);
      onLogMessage?.('[ESP RE] The serial port was unplugged.', 'sys');
    };
    serial.addEventListener('disconnect', gone);
    return () => serial.removeEventListener('disconnect', gone);
  }, [onLogMessage]);

  const report = ({ stage: text, pct, bytesRead, totalBytes }) => {
    if (text != null) setStage(text);
    if (pct == null) return;
    if (!bytesRead) startedAt.current = Date.now();
    const seconds = (Date.now() - startedAt.current) / 1000;
    setProgress((p) => ({
      percent: Math.round(pct),
      bytesRead: bytesRead ?? p.bytesRead,
      totalBytes: totalBytes ?? p.totalBytes,
      rate: bytesRead && seconds > 0 ? bytesRead / seconds : p.rate
    }));
  };
  const common = () => ({ port: chosenPort.current || undefined, baudrate: baud, report, onLog: onLogMessage });

  /** Run one chip session; handles the port picker, errors and the busy state. */
  const session = async (kind, label, fn) => {
    setBusy(kind); setStage(''); setError(''); setUnplugged(false);
    try {
      const res = await fn(common());
      if (res?.cancelled) { onLogMessage?.('[ESP RE] Cancelled: no port selected.', 'sys'); return null; }
      if (res?.port) chosenPort.current = res.port;
      return res;
    } catch (err) {
      const msg = err?.message || String(err);
      const hint = /failed to open|already open|in use/i.test(msg)
        ? ' The port is in use. Disconnect it in the Terminal (and close other serial tabs), then try again.' : '';
      const retry = baud > 115200 ? ' You can retry at 115200 baud.' : '';
      onLogMessage?.(`[ESP RE] ${label} failed: ${msg}`, 'sys');
      setError(`${label} failed: ${msg}${hint}${retry}`);
      return null;
    } finally {
      setBusy('');
    }
  };

  const readChip = async () => {
    const res = await session('identify', 'Identify', (o) => identifyEsp({ ...o, readTable: true }));
    if (!res) return;
    setInfo(res.info);
    setTable(res.table || null);
    setTableError(res.tableError || '');
    setLoaded(null); setVerify(null); setTab('efuse');
  };

  const rereadTable = async () => {
    const res = await session('table', 'Partition table read', (o) => readPartitionTable(o));
    if (!res) return;
    setTable(res.table);
    setTableError('');
    onLogMessage?.(`[ESP RE] Partition table: ${res.table.partitions.length} entries.`, 'sys');
  };

  const show = async (bytes, offset, source, label, cut = false) => {
    const next = { bytes, offset, source, label, sha: null, cut };
    setLoaded(next); setVerify(null); setTab('hex');
    const sha = await sha256Hex(bytes);
    setLoaded((current) => (current === next ? { ...next, sha } : current));
  };

  const runDump = async (offset, length) => {
    if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(length) || length <= 0) {
      setError('Enter a hex start offset (0x9000) and a size above zero (20480, 0x5000, 20K or 4M).');
      return;
    }
    if (flash?.sizeBytes && offset + length > flash.sizeBytes) {
      setError(`Range ${hex(offset)} + ${length} bytes runs past the detected ${formatBytes(flash.sizeBytes)} flash.`);
      return;
    }
    setProgress({ percent: 0, bytesRead: 0, totalBytes: length, rate: 0 });
    const res = await session('dump', 'Dump', (o) => dumpFlashViaStub({ startOffset: offset, length, ...o }));
    if (res) await show(res.data, offset, 'chip', `${formatBytes(res.data.length)} from ${hex(offset)}`);
  };

  const setRange = (offset, length) => {
    setOffsetInput(offsetText(offset));
    setSizeInput(String(length));
    setError('');
  };

  const viewSample = (region) => {
    setRange(region.offset, region.size);
    const bytes = sampleFlash(region.offset, region.size);
    show(bytes, region.offset, 'sample', `sample ${region.name}`, region.size > SAMPLE_VIEW_LIMIT);
  };

  const dumpRegion = (region) => {
    setRange(region.offset, region.size);
    runDump(region.offset, region.size);
  };

  const fullBackup = () => {
    try {
      const length = fullFlashLength(flash);
      setRange(0, length);
      runDump(0, length);
    } catch (err) {
      setError(err.message);
    }
  };

  const clearResults = () => {
    setInfo(null); setTable(null); setTableError(''); setLoaded(null); setVerify(null);
    setError(''); setUnplugged(false); setTab('efuse'); setStage('');
    setProgress({ percent: 0, bytesRead: 0, totalBytes: 0, rate: 0 });
  };

  const loadSample = () => {
    clearResults();
    setSample(true);
    setInfo(SAMPLE_CHIP);
    setTable(SAMPLE_TABLE);
  };
  const exitSample = () => {
    clearResults();
    setSample(false);
    setOffsetInput('0x00009000'); setSizeInput('20480');
  };

  const openFile = async (file) => {
    if (!file) return;
    if (fileInput.current) fileInput.current.value = '';
    if (!file.size || file.size > MAX_FILE) {
      setError(file.size ? 'That file is larger than 32 MB.' : 'That file is empty.');
      return;
    }
    if (sample) exitSample();
    setError('');
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Dumps saved by this tool carry their offset in the name.
    const named = /_0x([0-9a-f]+)_\d+B/i.exec(file.name);
    const offset = named ? parseInt(named[1], 16) : 0;
    setRange(offset, bytes.length);
    await show(bytes, offset, 'file', file.name);
  };

  const runVerify = async () => {
    const target = loaded;
    const res = await session('verify', 'Verify', (o) => verifyFlashRegion({ data: target.bytes, offset: target.offset, ...o }));
    if (res) setVerify({ match: res.match, chipMd5: res.chipMd5, localMd5: res.localMd5, offset: target.offset });
  };

  const working = !!busy;
  const hardwareOff = sample ? 'Exit the sample chip to use hardware' : !webSerial ? 'Web Serial is not available in this browser' : '';
  const hardwareDisabled = working || !!hardwareOff;
  const status = sample ? { state: 'idle', label: 'SAMPLE' }
    : busy === 'dump' ? { state: 'busy', label: `Dumping ${progress.percent}%` }
      : busy ? { state: 'busy', label: busy === 'verify' ? 'Verifying' : 'Reading chip' }
        : unplugged ? { state: 'offline', label: 'Unplugged' }
          : error ? { state: 'error', label: 'Error' }
            : info ? { state: 'ready', label: 'Chip read' }
              : { state: 'offline', label: webSerial ? 'No chip' : 'No Web Serial' };

  const security = info ? securityState(info.family, info.efuse, info.securityInfo) : null;
  const efuseRows = info ? decodeEfuses(info.family, info.efuse) : [];
  const regions = table ? flashRegions(table, info?.bootloaderOffset) : null;
  const offsetNum = parseOffset(offsetInput);
  const sizeNum = parseSize(sizeInput);
  const eta = busy === 'dump' && progress.rate ? Math.ceil((progress.totalBytes - progress.bytesRead) / progress.rate) : null;

  const readButton = (
    <button type="button" className={info ? BUTTON : PRIMARY} onClick={readChip} disabled={hardwareDisabled}
      title={hardwareOff || 'Connects through esptool-js (its own port prompt) and reads identity, eFuses and the partition table'}>
      <Search className="h-3.5 w-3.5" />{busy === 'identify' ? 'Reading chip...' : 'Read chip'}
    </button>
  );

  return (
    <ProductShell
      title="Silicon Memory Dump"
      subtitle="ESP chip identity, eFuses, flash map and read-only dumps"
      icon={Cpu}
      accent="rose"
      surface="scanline"
      brand="SILICON"
      status={status}
      actions={readButton}
      toolbar={(
        <Toolbar>
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            Baud
            <select value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={working} className={FIELD}>
              {ESP_BAUD_RATES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          <ToolbarSeparator />
          <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={sample ? exitSample : loadSample} disabled={working} active={sample} />
          <ToolbarButton icon={FileUp} label="Open .bin" onClick={() => fileInput.current?.click()} disabled={working} title="Look at a dump you saved earlier" />
          <input ref={fileInput} type="file" accept=".bin,application/octet-stream" className="hidden" data-testid="dump-file-input"
            onChange={(e) => openFile(e.target.files?.[0])} />
          <ToolbarSeparator />
          <ToolbarButton icon={TableProperties} label="Read partition table" onClick={rereadTable} disabled={hardwareDisabled} title={hardwareOff || 'Read the table at 0x8000 again'} />
        </Toolbar>
      )}
      footer={(
        <>
          <span>Read-only: no eFuse burning, no flash writes</span>
          <span className="ml-auto">Faster baud falls back to 115200 if it fails</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample chip: the MAC, eFuses, partition table and bytes are made up. Hardware actions are off.</DemoBanner>}
      {!webSerial && !sample && <p className="shrink-0 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">Web Serial is not available here. Use desktop Chrome, Edge or Brave to reach a chip. Sample device and Open .bin still work.</p>}
      {unplugged && <p className="shrink-0 rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">The serial port was unplugged. What is on screen was read earlier; plug the board in and pick the port again.</p>}
      {error && <p role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">{error}</p>}

      {info && <ChipCard info={info} security={security} />}
      {!info && !loaded && (
        <div className="flex shrink-0 flex-col">
          <EmptyState icon={Cpu} title="No chip read yet"
            body="Plug an ESP board in by USB and press Read chip. If it does not answer, hold BOOT while you tap RESET. No board? Open the sample device."
            action={<button type="button" className={BUTTON} onClick={loadSample}><FlaskConical className="h-3.5 w-3.5" />Load sample chip</button>} />
        </div>
      )}

      <div className="flex min-h-[30rem] flex-1 flex-col">
        <SplitPane
          initial={0.47}
          min={300}
          left={(
            <>
              <section aria-label="Dump job" className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
                <SectionTitle>Dump job</SectionTitle>
                <div className="flex flex-col gap-2 p-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {presetsFor(info, table).map((p) => (
                      <button key={p.name} type="button" className={BUTTON} onClick={() => setRange(p.offset, p.length)} title={`${hex(p.offset)}, ${formatBytes(p.length)}`}>{p.name}</button>
                    ))}
                    <button type="button" className={BUTTON} onClick={fullBackup} disabled={!flash?.sizeBytes || hardwareDisabled}
                      title={hardwareOff || (flash?.sizeBytes ? `0x0 to ${formatBytes(flash.sizeBytes)} (detected)` : 'Read the chip first so the flash size is known')}>
                      Full Flash Backup
                    </button>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs text-slate-300">Start offset (hex)
                      <input className={`${FIELD} mt-0.5 block w-32`} value={offsetInput} onChange={(e) => setOffsetInput(e.target.value)} />
                    </label>
                    <label className="text-xs text-slate-300">Size (bytes)
                      <input className={`${FIELD} mt-0.5 block w-32`} value={sizeInput} onChange={(e) => setSizeInput(e.target.value)} />
                    </label>
                    <button type="button" className={info ? PRIMARY : BUTTON} onClick={() => runDump(offsetNum, sizeNum)} disabled={hardwareDisabled}
                      title={hardwareOff || 'Uploads esptool’s RAM stub, reads the flash and downloads a .bin'}>
                      <Download className="h-3.5 w-3.5" />{busy === 'dump' ? `Reading (${progress.percent}%)` : 'Dump to .bin'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    {Number.isFinite(offsetNum) && sizeNum > 0 ? `Range ${hex(offsetNum)} to ${hex(offsetNum + sizeNum - 1)} (${formatBytes(sizeNum)})` : 'Range is not valid'}
                    {hardwareOff && ` · ${hardwareOff}`}
                  </p>
                  {(working || progress.bytesRead > 0) && (
                    <div data-testid="dump-progress">
                      <div className="h-2 overflow-hidden rounded bg-slate-800" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Dump progress">
                        <div className="h-full bg-rose-400" style={{ width: `${progress.percent}%` }} />
                      </div>
                      <div className="mt-0.5 flex flex-wrap justify-between gap-2 text-xs text-slate-200">
                        <span>{stage || (working ? 'Working...' : 'Done')}</span>
                        <span>{progress.bytesRead.toLocaleString()} / {progress.totalBytes.toLocaleString()} bytes
                          {progress.rate ? ` · ${(progress.rate / 1024).toFixed(1)} KB/s` : ''}{eta ? ` · ${eta} s left` : ''}</span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section aria-label="Flash map" className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
                <SectionTitle aside={table && <span className={`text-xs ${table.md5.present && !table.md5.valid ? 'text-rose-300' : 'text-slate-300'}`}>
                  MD5 entry: {table.md5.present ? (table.md5.valid ? 'valid' : 'DOES NOT MATCH') : 'not present'}</span>}>
                  Flash map
                </SectionTitle>
                {regions ? (
                  <FlashMap regions={regions} flashSize={flash?.sizeBytes} selectedOffset={loaded?.offset}
                    action={sample ? 'View' : 'Dump'} onAction={sample ? viewSample : dumpRegion}
                    actionDisabled={!sample && hardwareDisabled} disabledReason={!sample ? hardwareOff : ''} />
                ) : (
                  <p className="p-3 text-xs text-slate-300">{tableError ? `No partition table: ${tableError}` : 'The partition table at 0x8000 appears here after Read chip.'}</p>
                )}
                {table?.warnings.map((w) => <p key={w} className="px-2.5 py-1 text-xs text-amber-300">{w}</p>)}
              </section>
            </>
          )}
          right={(
            <section aria-label="Inspector" className="flex min-h-[26rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
              <div role="tablist" aria-label="Inspector views" className="flex shrink-0 border-b border-slate-700 bg-slate-900">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={`border-b-2 px-4 py-1.5 text-xs font-bold ${tab === id ? 'border-rose-400 text-rose-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {tab !== 'efuse' && loaded && (
                <div className="shrink-0 border-b border-slate-800 px-2 py-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-100">{loaded.label}</span>
                    <span className="text-slate-300">{loaded.bytes.length.toLocaleString()} bytes{loaded.cut ? ' (first 64 KB of the region)' : ''}</span>
                    <span className="ml-auto flex gap-1.5">
                      <button type="button" className={BUTTON} onClick={runVerify} disabled={hardwareDisabled || loaded.source === 'sample'}
                        title={hardwareOff || `Compare these bytes with the flash at ${hex(loaded.offset)} (MD5, read-only)`}>
                        <ShieldCheck className="h-3.5 w-3.5" />Verify on chip
                      </button>
                      <SaveButton disabled={loaded.source === 'sample'} title={loaded.source === 'sample' ? 'Sample bytes are not saved' : 'Download these bytes'}
                        onClick={() => downloadBin(loaded.bytes, loaded.offset)} />
                    </span>
                  </div>
                  <div className="mt-0.5 break-all text-xs text-slate-300">SHA-256 <span className="text-slate-100" data-testid="dump-sha">{loaded.sha || 'computing...'}</span></div>
                  {verify && (
                    <div role="status" className={`mt-0.5 text-xs font-bold ${verify.match ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {verify.match ? `Verified: the flash at ${hex(verify.offset)} matches (MD5 ${verify.chipMd5}).`
                        : `Different: chip MD5 ${verify.chipMd5}, these bytes ${verify.localMd5}.`}
                    </div>
                  )}
                </div>
              )}
              <div className="flex min-h-0 flex-1 flex-col overflow-auto">
                {tab === 'efuse' && (efuseRows.length ? <EfuseTable rows={efuseRows} /> : (
                  <p className="p-3 text-xs text-slate-300">
                    {info ? `No eFuse map for ${info.family || info.chip}: maps cover ESP32, ESP32-S3 and ESP32-C3. The lamps use the ROM security info where the chip offers it.`
                      : 'The decoded eFuse table appears here after Read chip.'}
                  </p>
                ))}
                {tab !== 'efuse' && !loaded && <p className="p-3 text-xs text-slate-300">No bytes yet. {sample ? 'Press View on a partition in the flash map.' : 'Dump a range or press Open .bin.'}</p>}
                {tab === 'hex' && loaded && <HexViewer bytes={loaded.bytes} base={loaded.offset} />}
                {tab === 'decoded' && loaded && <Decoded bytes={loaded.bytes} />}
              </div>
            </section>
          )}
        />
      </div>
    </ProductShell>
  );
}
