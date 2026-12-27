import React, { useState, useRef, useEffect } from 'react';
import { AlertTriangle, Cpu, Download, FlaskConical, Play, Power, Search, Square, Trash2, Upload, Usb, X } from 'lucide-react';
import { ProductShell, SplitPane, DataTable, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { confirmAction } from '../../utils/sessionLog';
import {
  Ice40Programmer,
  WebUsbFtdiTransport,
  BOARD_PRESETS,
  CLOCK_CHOICES_HZ,
  inspectBitstream,
  parseAddress,
  planErase,
  rangeProblem,
  ProgrammerCancelledError
} from '../../utils/fpgaProgrammer';
import {
  buildSampleBitstream, sampleLog, samplePhases, SAMPLE_CABLE, SAMPLE_FILE_NAME, SAMPLE_FLASH
} from '../../data/samples/fpga-programmerSample';
import {
  OPERATIONS, FIELD, BTN, HEAD, PhaseBars, FlashMap, HeaderView, HexView, hex, hex6, kb
} from './FpgaProgrammerViews';

const TOOL = 'FPGA Programmer';
const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';
const MAX_FILE = 16 * 1024 * 1024;
const TABS = [['map', 'Flash map'], ['header', 'Bitstream header'], ['hex', 'Hex']];
const RUN_LABEL = { program: 'Program flash', sram: 'Program SRAM', verify: 'Verify flash', read: 'Read flash', erase: 'Erase flash' };

/** The status lamp for the current state. SAMPLE wins over everything. */
export function fpgaLamp({ sample, busy, lost, error, result, connected }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (busy) return { state: 'busy', label: busy };
  if (lost) return { state: 'offline', label: 'Cable unplugged' };
  if (error) return { state: 'error', label: 'Error' };
  if (result && !result.ok) return { state: 'error', label: result.short || 'Failed' };
  if (!connected) return { state: 'offline', label: 'Not connected' };
  return { state: 'ready', label: result ? result.short : 'Ready' };
}

/** Text of the confirmation shown before the flash is changed. */
export function confirmText({ op, fileName, offset, length, flash, mismatch }) {
  const plan = planErase(offset, length);
  const start = plan[0].addr;
  const end = plan[plan.length - 1].addr + plan[plan.length - 1].size;
  const chip = flash?.id ? `the ${flash.manufacturer} SPI flash (JEDEC ${flash.id})` : 'the SPI flash';
  const what = op === 'program'
    ? `Write ${fileName} (${length.toLocaleString()} bytes) to ${chip} at ${hex6(offset)}?`
    : `Erase ${length.toLocaleString()} bytes of ${chip} from ${hex6(offset)}?`;
  return [
    what,
    `This overwrites everything from ${hex6(start)} to ${hex6(end - 1)} (${kb(end - start)}), including any design or data stored there.`,
    'There is no undo. Use Read flash first to keep a copy.',
    ...(mismatch ? [`Warning: ${mismatch}`] : [])
  ].join('\n');
}

const sampleFile = () => {
  const bytes = buildSampleBitstream();
  return { name: SAMPLE_FILE_NAME, bytes, info: inspectBitstream(bytes), sample: true };
};

const download = (name, parts, type) => {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** initialSample / initialOp exist for tests and deep links. */
export default function FpgaProgrammerWorkbench({ onLogMessage, initialSample = false, initialOp = 'program' }) {
  const [presetId, setPresetId] = useState(BOARD_PRESETS[0].id);
  const [clockHz, setClockHz] = useState(15e6);
  const [op, setOp] = useState(initialOp);
  const [offsetText, setOffsetText] = useState('0');
  const [lengthText, setLengthText] = useState('');
  const [sample, setSample] = useState(initialSample);
  const [cable, setCable] = useState(''); // product name while connected
  const [lost, setLost] = useState(false);
  const [flash, setFlash] = useState(initialSample ? SAMPLE_FLASH : null);
  const [cdone, setCdone] = useState(null);
  const [result, setResult] = useState(null); // { ok, text, short }
  const [file, setFile] = useState(() => (initialSample ? sampleFile() : null));
  const [dump, setDump] = useState(null); // { bytes, offset }
  const [busy, setBusy] = useState('');
  const [phases, setPhases] = useState(() => (initialSample ? samplePhases() : {}));
  const [current, setCurrent] = useState('');
  const [log, setLog] = useState(() => (initialSample ? sampleLog(sampleFile().bytes.length) : []));
  const [error, setError] = useState('');
  const [tab, setTab] = useState('map');
  const programmerRef = useRef(null);
  const transportRef = useRef(null);
  const busyRef = useRef(false);
  const goneRef = useRef(false);
  const markRef = useRef(0);
  const jobRef = useRef('');
  const logBox = useRef(null);

  const connected = cable !== '';
  const preset = BOARD_PRESETS.find((p) => p.id === presetId) || BOARD_PRESETS[0];
  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;
  const offset = parseAddress(offsetText);
  const offsetValid = Number.isInteger(offset);
  const needsFile = op === 'program' || op === 'sram' || op === 'verify';
  const good = !!file?.info?.ok;
  const typedLength = lengthText.trim() === '' ? null : parseAddress(lengthText);

  // Bytes the chosen operation covers. Read defaults to the rest of the flash, erase to the file size.
  let length = 0;
  if (needsFile) length = good ? file.bytes.length : 0;
  else if (typedLength !== null) length = typedLength;
  else if (op === 'read' && flash?.capacityBytes && offsetValid) length = Math.max(0, flash.capacityBytes - offset);
  else length = good ? file.bytes.length : 0;

  const rangeError = op === 'sram' ? ''
    : !offsetValid ? 'The flash offset is not a number.'
      : length ? rangeProblem(offset, length, flash?.capacityBytes || 0)
        : Number.isNaN(typedLength) || typedLength === 0 ? 'The length must be a number above 0.' : '';

  const die = file?.info?.header?.die;
  const mismatch = good && die && preset.die && die !== preset.die
    ? `the file is built for iCE40 ${file.info.header.device}, but the board preset is ${preset.name}.`
    : '';

  const blocker = sample ? SAMPLE_REASON
    : !connected ? 'Connect the cable first.'
      : needsFile && !file ? 'Open a .bin bitstream first.'
        : needsFile && !good ? 'The chosen file is not an iCE40 bitstream.'
          : rangeError ? rangeError
            : !needsFile && !length ? 'Type a length in bytes.' : '';

  const addLog = (text, level = 'info') => {
    setLog((prev) => [...prev.slice(-299), { ts: new Date().toLocaleTimeString(), text, level }]);
    if (onLogMessage) onLogMessage(text, level);
  };

  useEffect(() => {
    if (logBox.current) logBox.current.scrollTop = logBox.current.scrollHeight;
  }, [log]);

  const forget = () => {
    setCable('');
    setFlash(null);
    setCdone(null);
    setResult(null);
    setPhases({});
    setCurrent('');
    setDump(null);
  };

  // Closing the tool window lets a running job finish, then releases the board.
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      if (!busyRef.current && programmerRef.current) {
        programmerRef.current.close().catch(() => {});
        programmerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!connected || !navigator.usb?.addEventListener) return undefined;
    const gone = (e) => {
      if (e.device !== transportRef.current?.device) return;
      const p = programmerRef.current;
      programmerRef.current = null;
      p?.cancel();
      p?.transport.close().catch(() => {});
      forget();
      setLost(true);
      setError('The cable was unplugged. Plug it in and connect again. A flash write that was running is incomplete.');
      addLog('Cable unplugged.', 'error');
    };
    navigator.usb.addEventListener('disconnect', gone);
    return () => navigator.usb.removeEventListener('disconnect', gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  const onProgress = ({ stage, fraction }) => {
    let id = '';
    if (stage.startsWith('Erasing')) id = 'erase';
    else if (stage.startsWith('Programming')) id = 'program';
    else if (stage.startsWith('Blank')) id = 'blank';
    else if (stage.startsWith('Reading')) id = jobRef.current === 'read' ? 'read' : 'verify';
    else if (stage === 'SRAM: resetting FPGA') id = 'reset';
    else if (stage.startsWith('SRAM')) id = 'clock';
    else return;
    const now = Date.now();
    const spent = now - markRef.current;
    markRef.current = now;
    setCurrent(id);
    setPhases((prev) => ({
      ...prev,
      ...(id === 'clock' ? { reset: { ...prev.reset, fraction: 1 } } : null),
      [id]: { fraction, ms: (prev[id]?.ms || 0) + spent }
    }));
  };

  const connect = async () => {
    if (busyRef.current || connected || sample) return;
    busyRef.current = true;
    setBusy('Connecting');
    setError('');
    setLost(false);
    let transport = null;
    try {
      transport = await WebUsbFtdiTransport.request();
      const programmer = new Ice40Programmer(transport, { log: (text) => addLog(text), onProgress });
      await programmer.connect({ clockHz });
      programmerRef.current = programmer;
      transportRef.current = transport;
      setCable(transport.device?.productName || 'FTDI cable');
      addLog(`Connected: ${preset.chip} (${preset.name}), interface A.`);
    } catch (err) {
      programmerRef.current = null;
      if (transport) await transport.close();
      if (err.name === 'NotFoundError') addLog('No device chosen.');
      else {
        setError(err.message);
        addLog(err.message, 'error');
      }
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const disconnect = async () => {
    const p = programmerRef.current;
    programmerRef.current = null;
    forget();
    setError('');
    if (p) {
      try { await p.close(); } catch (e) { /* ignore */ }
      addLog('Disconnected. CRESET released.');
    }
  };

  /** Run one programmer job with the busy state; errors go to the error line and the log. */
  const run = async (label, job, fn) => {
    const p = programmerRef.current;
    if (busyRef.current || !p) return;
    busyRef.current = true;
    jobRef.current = job;
    markRef.current = Date.now();
    setBusy(label);
    setError('');
    setResult(null);
    setPhases({});
    setCurrent('');
    try {
      await p.setClock(clockHz);
      await fn(p);
    } catch (err) {
      if (programmerRef.current !== p) return; // unplugged: already reported
      if (err instanceof ProgrammerCancelledError) {
        addLog('Stopped by user.');
        setResult({ ok: false, short: 'Stopped', text: job === 'program' || job === 'erase' || job === 'sram' ? 'Stopped. The FPGA is held in reset or not configured: run the job again or power-cycle the board.' : 'Stopped. Nothing was changed.' });
      } else {
        setError(err.message);
        addLog(err.message, 'error');
      }
    } finally {
      busyRef.current = false;
      setBusy('');
      if (goneRef.current) p.close().catch(() => {});
    }
  };

  const detect = () => run('Detecting flash', 'detect', async (p) => {
    setFlash(null);
    setFlash(await p.detectFlash());
  });

  const jobs = {
    sram: () => run('Loading SRAM', 'sram', async (p) => {
      setCdone(null);
      const r = await p.programSram(file.bytes, { clockHz });
      setCdone(r.cdone);
      setResult(r.cdone
        ? { ok: true, short: 'CDONE high', text: 'SRAM loaded and CDONE is high: the FPGA is running this design until power-off.' }
        : { ok: false, short: 'CDONE low', text: 'CDONE stayed low: the FPGA did not start. Check the target die and the wiring.' });
    }),
    verify: () => run('Verifying flash', 'verify', async (p) => {
      const r = await p.verifyFlash(file.bytes, { offset });
      setResult(r.ok
        ? { ok: true, short: 'Verify OK', text: `Verify OK: ${r.checked.toLocaleString()} bytes match the file.` }
        : { ok: false, short: 'Verify failed', text: `Verify FAILED at ${hex(r.mismatchAt)} after ${r.checked.toLocaleString()} matching bytes.` });
    }),
    read: () => run('Reading flash', 'read', async (p) => {
      const bytes = await p.dumpFlash({ offset, length, clockHz });
      setFlash(p.flash);
      setDump({ bytes, offset });
      setTab('hex');
      setResult({ ok: true, short: 'Read done', text: `Read ${bytes.length.toLocaleString()} bytes from ${hex6(offset)}. Save them with "Save .bin".` });
    }),
    program: () => run('Programming flash', 'program', async (p) => {
      const info = await p.detectFlash(); // fresh, so the confirmation names the chip that is there now
      setFlash(info);
      const problem = rangeProblem(offset, file.bytes.length, info.capacityBytes);
      if (problem) throw new Error(problem);
      if (!confirmAction(confirmText({ op: 'program', fileName: file.name, offset, length: file.bytes.length, flash: info, mismatch }), TOOL)) {
        addLog('Programming cancelled. The flash was not changed.');
        return;
      }
      await p.programFlash(file.bytes, { offset, clockHz });
      setCdone(null);
      setResult({ ok: true, short: 'Verified', text: `Programmed and verified ${file.bytes.length.toLocaleString()} bytes at ${hex6(offset)}. The FPGA boots from flash.` });
    }),
    erase: () => run('Erasing flash', 'erase', async (p) => {
      const info = await p.detectFlash();
      setFlash(info);
      const problem = rangeProblem(offset, length, info.capacityBytes);
      if (problem) throw new Error(problem);
      if (!confirmAction(confirmText({ op: 'erase', offset, length, flash: info }), TOOL)) {
        addLog('Erase cancelled. The flash was not changed.');
        return;
      }
      const r = await p.eraseFlash({ offset, length, clockHz });
      setResult({ ok: true, short: 'Erased', text: `Erased and blank-checked ${hex6(r.start)} to ${hex6(r.end - 1)}.` });
    })
  };

  const stop = () => {
    programmerRef.current?.cancel();
    addLog('Stop requested; the current USB transfer finishes first.');
  };

  // A new target or range makes the last job's bars and result stale.
  const clearJob = () => {
    setResult(null);
    setPhases({});
    setCurrent('');
    setError('');
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > MAX_FILE) {
      setError(`${f.name} is ${(f.size / 1048576).toFixed(1)} MB; a bitstream for 3-byte flash addressing is at most 16 MB.`);
      return;
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const info = inspectBitstream(bytes);
    setFile({ name: f.name, bytes, info });
    setCdone(null);
    clearJob();
    if (info.ok) addLog(`Loaded ${f.name}: ${bytes.length} bytes, sync at ${hex(info.syncOffset)}${info.header.device ? `, built for iCE40 ${info.header.device}` : ''}.`);
    else addLog(`${f.name} is not an iCE40 bitstream: ${info.reason}`, 'error');
    info.warnings.forEach((w) => addLog(w));
  };

  const enterSample = () => {
    if (connected || busy) return;
    const s = sampleFile();
    setSample(true);
    setLost(false);
    setError('');
    setResult(null);
    setDump(null);
    setCdone(null);
    setFile(s);
    setFlash(SAMPLE_FLASH);
    setPhases(samplePhases());
    setOp('program');
    setOffsetText('0');
    setLengthText('');
    setPresetId(BOARD_PRESETS[0].id);
    setLog(sampleLog(s.bytes.length));
  };

  const exitSample = () => {
    setSample(false);
    setFile((f) => (f?.sample ? null : f));
    forget();
    setLog([]);
  };

  const operation = OPERATIONS.find((o) => o.id === op) || OPERATIONS[0];
  const lamp = fpgaLamp({ sample, busy, lost, error, result, connected });
  const flashKnown = flash?.id;

  const chainRow = [{
    n: 1,
    device: preset.name,
    cable: sample ? SAMPLE_CABLE : cable || 'not connected',
    id: flashKnown ? flash.id : '--',
    flash: flashKnown ? flash.manufacturer : 'not read',
    size: flash?.capacityBytes ? kb(flash.capacityBytes) : '--',
    cdone: cdone === null ? '--' : cdone ? 'HIGH' : 'LOW',
    op: operation.label
  }];

  const actions = (
    <>
      {sample ? (
        <ToolbarButton icon={X} label="Exit sample" onClick={exitSample} />
      ) : (
        <ToolbarButton icon={FlaskConical} label="Sample device" onClick={enterSample} disabled={connected || !!busy} title={connected ? 'Disconnect first.' : 'Explore with made-up data'} />
      )}
      {!connected ? (
        <ToolbarButton
          icon={Usb}
          label="Connect FTDI (WebUSB)"
          variant={sample ? 'ghost' : 'primary'}
          onClick={connect}
          disabled={sample || !webUsbAvailable || !!busy}
          title={sample ? SAMPLE_REASON : !webUsbAvailable ? 'WebUSB is not available in this browser.' : undefined}
        />
      ) : (
        <ToolbarButton icon={Power} label="Disconnect" onClick={disconnect} disabled={!!busy} />
      )}
    </>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <label className="flex min-w-0 items-center gap-1.5">
        <span className={HEAD}>Board</span>
        <select value={presetId} onChange={(e) => { setPresetId(e.target.value); clearJob(); }} disabled={connected || !!busy} className={FIELD}>
          {BOARD_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className={HEAD}>SPI clock</span>
        <select value={clockHz} onChange={(e) => setClockHz(Number(e.target.value))} disabled={!!busy} className={FIELD}>
          {CLOCK_CHOICES_HZ.map((hz) => <option key={hz} value={hz}>{hz / 1e6} MHz</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      <ToolbarButton icon={Search} label="Detect flash" onClick={detect} disabled={!connected || !!busy} title={sample ? SAMPLE_REASON : !connected ? 'Connect the cable first.' : 'Read the JEDEC ID'} />
      <span className="min-w-0 flex-1 basis-64 text-slate-300">{preset.notes}</span>
    </div>
  );

  return (
    <ProductShell
      title="FPGA Programmer"
      subtitle="Lattice iCE40 over FTDI MPSSE"
      icon={Cpu}
      accent="violet"
      surface="grid"
      brand="ICE-PROG"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span className="flex items-center gap-1.5 text-amber-300">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Written without hardware access: not tested on a real board. Check the pin mapping and keep a flash backup.
          </span>
          <span className="hidden @md:inline">Pins: SCK 0, MOSI 1, MISO 2, CS 4, CDONE 6, CRESET 7 (ADBUS)</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample device: the board, flash chip, progress and log are made up. Hardware actions are off.</DemoBanner>}
      {!webUsbAvailable && !sample && (
        <div className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 p-2 text-rose-300">
          WebUSB is not available in this browser. Use Chrome or Edge over HTTPS or localhost. Bitstream inspection still works.
        </div>
      )}
      {error && <div role="alert" className="shrink-0 break-words rounded border border-rose-500/40 bg-rose-500/10 p-2 text-rose-300">{error}</div>}

      <section aria-label="Device chain" data-testid="fpga-chain" className="shrink-0 overflow-hidden rounded-md border border-slate-800">
        <DataTable
          rowKey="n"
          selectedKey={1}
          columns={[
            { key: 'n', label: '#', width: 28 },
            { key: 'device', label: 'Device' },
            { key: 'cable', label: 'Cable' },
            { key: 'id', label: 'JEDEC ID' },
            { key: 'flash', label: 'Flash maker' },
            { key: 'size', label: 'Capacity' },
            { key: 'cdone', label: 'CDONE' },
            { key: 'op', label: 'Operation' }
          ]}
          rows={chainRow}
        />
      </section>

      <div data-testid="fpga-file" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-y border-slate-800 bg-slate-900/60 px-2 py-1.5">
        <span className={HEAD}>Bitstream</span>
        <label className={`${BTN} ${busy ? 'pointer-events-none opacity-40' : ''}`}>
          <Upload aria-hidden="true" className="h-3.5 w-3.5" /> Open .bin
          <input type="file" accept=".bin,.asc,.hex,application/octet-stream" aria-label="Bitstream file" className="sr-only" onChange={onFile} disabled={!!busy} />
        </label>
        {file ? (
          <>
            <span className="min-w-0 break-all text-sm font-bold text-slate-100">{file.name}</span>
            <span className="text-slate-200">{file.bytes.length.toLocaleString()} bytes</span>
            {good ? (
              <>
                <span className="text-slate-200">{file.info.header.device ? `iCE40 ${file.info.header.device}` : 'die not identified'}</span>
                <span className="text-emerald-300">Sync word at {hex(file.info.syncOffset)}</span>
              </>
            ) : <span className="text-rose-300">{file.info.reason}</span>}
          </>
        ) : (
          <span className="text-slate-300">No bitstream. Open an icepack .bin (not .asc or .hex).</span>
        )}
      </div>
      {mismatch && (
        <div role="alert" className="shrink-0 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-300">
          Target mismatch: {mismatch}
        </div>
      )}

      <div className="shrink-0 @md:flex @md:h-[15.5rem] @md:flex-col">
        <SplitPane
          initial={0.52}
          min={300}
          left={(
            <div className="space-y-2">
              <div role="radiogroup" aria-label="Operation" className="flex flex-wrap gap-1">
                {OPERATIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={o.id === op}
                    disabled={!!busy}
                    onClick={() => { setOp(o.id); clearJob(); setTab('map'); }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-bold disabled:opacity-40 ${o.id === op ? 'border-violet-500/60 bg-violet-500/15 text-violet-300' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="text-slate-300">{operation.hint}</p>
              {op !== 'sram' && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className="flex items-center gap-1.5">
                    <span className={HEAD}>Offset</span>
                    <input value={offsetText} onChange={(e) => { setOffsetText(e.target.value); clearJob(); }} disabled={!!busy} aria-label="Flash offset" aria-invalid={!offsetValid} className={`${FIELD} w-28`} />
                  </label>
                  {(op === 'read' || op === 'erase') && (
                    <label className="flex items-center gap-1.5">
                      <span className={HEAD}>Length</span>
                      <input
                        value={lengthText}
                        onChange={(e) => { setLengthText(e.target.value); clearJob(); }}
                        disabled={!!busy}
                        aria-label="Length in bytes"
                        placeholder={op === 'read' && flash?.capacityBytes ? 'rest of flash' : 'file size'}
                        className={`${FIELD} w-28`}
                      />
                    </label>
                  )}
                  {(op === 'read' || op === 'erase') && flash?.capacityBytes > 0 && (
                    <button type="button" className={BTN} disabled={!!busy} onClick={() => { setOffsetText('0'); setLengthText(hex(flash.capacityBytes)); clearJob(); }}>
                      Whole flash
                    </button>
                  )}
                  <span className="text-slate-400">decimal or 0x hex</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="fpga-run"
                  onClick={jobs[op]}
                  disabled={!!blocker || !!busy}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-transparent bg-violet-400 px-4 py-1 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-violet-300 disabled:pointer-events-none disabled:opacity-40"
                >
                  {op === 'erase' ? <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
                  {RUN_LABEL[op]}
                </button>
                <ToolbarButton icon={Square} label="Stop" variant="danger" onClick={stop} disabled={!busy || busy === 'Connecting'} />
                {dump && (
                  <ToolbarButton icon={Download} label="Save .bin" onClick={() => download(`flash-${hex6(dump.offset)}-${dump.bytes.length}.bin`, [dump.bytes], 'application/octet-stream')} />
                )}
                {!busy && blocker && <span data-testid="fpga-blocker" className="min-w-0 text-slate-300">{blocker}</span>}
              </div>
              <PhaseBars ids={operation.phases} phases={phases} current={current} failed={!busy && !!(error || (result && !result.ok))} />
              {result && (
                <div role="status" className={`rounded border p-2 ${result.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300'}`}>
                  {result.text}
                </div>
              )}
            </div>
          )}
          right={(
            <div className="flex min-h-0 flex-1 flex-col rounded-md border border-slate-800 bg-slate-950/70">
              <div role="tablist" className="flex shrink-0 flex-wrap border-b border-slate-800">
                {TABS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-bold ${tab === id ? 'border-violet-400 text-violet-300' : 'border-transparent text-slate-300 hover:text-slate-100'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {tab === 'map' && (
                  <FlashMap
                    op={op}
                    offset={offset}
                    length={rangeError ? 0 : length}
                    capacityBytes={flash?.capacityBytes || 0}
                    payload={good ? file.bytes : null}
                  />
                )}
                {tab === 'header' && <HeaderView file={file} />}
                {tab === 'hex' && <HexView file={file} dump={dump} />}
              </div>
            </div>
          )}
        />
      </div>

      <section aria-label="Output log" className="flex min-h-[10.5rem] flex-1 flex-col rounded-md border border-slate-800 bg-slate-950">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-2 py-1">
          <h3 className={HEAD}>Output</h3>
          <div className="flex gap-1.5">
            <button type="button" className={BTN} disabled={!log.length} onClick={() => download('fpga-programmer-log.txt', [log.map((l) => `${l.ts} ${l.text}`).join('\n')], 'text/plain')}>Save log</button>
            <button type="button" className={BTN} disabled={!log.length || !!busy} onClick={() => setLog([])}>Clear</button>
          </div>
        </header>
        <div ref={logBox} data-testid="fpga-log" className="min-h-0 flex-1 basis-0 overflow-y-auto px-2 py-1 leading-5">
          {log.length === 0 && <div className="text-slate-300">Nothing yet. Open a bitstream, or connect an iCEstick, iCEBreaker, UPduino or Alchitry Cu.</div>}
          {log.map((l, i) => (
            <div key={i} className={l.level === 'error' ? 'text-rose-300' : 'text-slate-200'}>
              <span className="text-slate-400">{l.ts}</span> {l.text}
            </div>
          ))}
        </div>
      </section>
    </ProductShell>
  );
}
