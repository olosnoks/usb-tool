import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Cpu, Download, Eraser, FlaskConical, FolderOpen, Play, RefreshCw, Unplug, Upload, Usb, Zap,
} from 'lucide-react';
import { ProductShell, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { AvrIspClient, AVR_CHIP_DATABASE, fuseHazards, toIntelHex, uploadViaBootloader, ARDUINO_BOARDS, eepromAfterErase, watchUnplug } from '../../utils/avrIspDriver';
import { avrdudeCommands, checkIntelHex, clockWarning, fuseBytesFor } from '../../utils/avrIspFuses';
import { SerialLink } from '../../utils/serialLink';
import { parseIntelHex } from '../../utils/firmwareParser';
import { confirmAction, record } from '../../utils/sessionLog';
import { SAMPLE_CHIP, SAMPLE_EEPROM_FILE, SAMPLE_FLASH_FILE, SAMPLE_FUSES } from '../../data/samples/avr-ispSample';
import {
  Action, BTN, CommandLines, FIELD, FileRow, FusePanel, HexBuffer, LABEL, LogView, SignatureReadout, bytesText, hex2, parseByte,
} from './AvrIspViews';

const SAMPLE_REASON = 'Sample MCU: nothing is sent to hardware.';
const TABS = [['buffer', 'Buffer'], ['cmd', 'Command line'], ['log', 'Log']];
const CHIPS = Object.entries(AVR_CHIP_DATABASE).sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { numeric: true }));

const draftOf = (f) => (f ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, `0x${hex2(v)}`])) : {});

function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const readAs = (file, how) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('the file could not be read'));
  reader[how](file);
});

// Intel HEX text or a raw binary, chosen by file name.
async function readImageFile(file) {
  if (/\.bin$/i.test(file.name)) {
    const data = new Uint8Array(await readAs(file, 'readAsArrayBuffer'));
    if (!data.length) throw new Error('the file is empty');
    return { name: file.name, data, startAddress: 0 };
  }
  const text = await readAs(file, 'readAsText');
  checkIntelHex(text);
  const parsed = parseIntelHex(text);
  return { name: file.name, data: parsed.data, startAddress: parsed.startAddress };
}

/** initialSample / initialTab exist for tests. */
export default function AvrIspWorkbench({ initialSample = false, initialTab = 'buffer' }) {
  const [log, setLog] = useState([]);
  const logCount = useRef(0);
  const addLog = (text, level = 'info') => {
    const n = ++logCount.current;
    setLog((l) => [...l.slice(-199), { n, time: new Date().toLocaleTimeString([], { hour12: false }), text, level }]);
  };
  const [client] = useState(() => new AvrIspClient(() => {}));
  client.logger = (m) => { addLog(m); record('AVR ISP', 'info', m); };

  const [mode, setMode] = useState('isp'); // 'isp' | 'bootloader'
  const [mcu, setMcu] = useState(initialSample ? String(SAMPLE_CHIP.signature) : ''); // '' = auto
  const [sample, setSample] = useState(initialSample);
  const [connected, setConnected] = useState(false);
  const [lost, setLost] = useState('');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null); // { ok, text }
  const [programmer, setProgrammer] = useState(null);
  const [chipInfo, setChipInfo] = useState(null);
  const [fuses, setFuses] = useState(null); // what the chip holds
  const [draft, setDraft] = useState(initialSample ? draftOf(SAMPLE_FUSES) : {});
  const [flashFile, setFlashFile] = useState(initialSample ? SAMPLE_FLASH_FILE : null);
  const [eepFile, setEepFile] = useState(initialSample ? SAMPLE_EEPROM_FILE : null);
  const [readback, setReadback] = useState({});
  const [problems, setProblems] = useState({});
  const [board, setBoard] = useState('uno');
  const [baud, setBaud] = useState(ARDUINO_BOARDS.uno.baud);
  const [preserveEeprom, setPreserveEeprom] = useState(false);
  const [hexOut, setHexOut] = useState(true);
  const [tab, setTab] = useState(initialTab);
  const flashInput = useRef(null);
  const eepInput = useRef(null);

  const clearChip = () => {
    setConnected(false);
    setProgrammer(null);
    setChipInfo(null);
    setFuses(null);
    setDraft({});
    setReadback({});
  };

  useEffect(() => {
    client.onDisconnect = clearChip;
    const stop = watchUnplug(typeof navigator !== 'undefined' ? navigator.serial : null, client, (reason) => {
      setLost(reason);
      addLog(reason, 'error');
      clearChip();
    });
    return () => {
      stop();
      client.onDisconnect = null;
      if (client.isConnected) client.disconnect().catch(() => {});
    };
  }, [client]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- what is on screen -----------------------------------------------------
  const view = sample ? { chip: SAMPLE_CHIP, fuses: SAMPLE_FUSES } : { chip: chipInfo, fuses };
  const boardChip = AVR_CHIP_DATABASE[ARDUINO_BOARDS[board].signature];
  const selected = mcu ? AVR_CHIP_DATABASE[Number(mcu)] : null;
  const chip = mode === 'bootloader' ? boardChip : (view.chip?.flashSize ? view.chip : selected);
  let match = 'none';
  if (sample) match = 'sample';
  else if (view.chip) {
    if (mcu && Number(mcu) !== view.chip.signature) match = 'mismatch';
    else if (!view.chip.flashSize) match = 'unknown';
    else match = mcu ? 'match' : 'auto';
  }

  const fitProblem = (file, size, what) => (file && size && file.startAddress + file.data.length > size
    ? `Ends at 0x${(file.startAddress + file.data.length).toString(16)}, past the ${chip.name}’s ${bytesText(size)} of ${what}.` : '');
  const flashFit = fitProblem(flashFile, chip?.flashSize, 'flash');
  const eepFit = fitProblem(eepFile, chip?.eepromSize, 'EEPROM');

  // Why a hardware action is not possible right now ('' when it is).
  let offline = '';
  if (sample) offline = SAMPLE_REASON;
  else if (!connected) offline = 'Connect the programmer first.';
  else if (busy) offline = 'Busy.';
  const readReason = offline || (!view.chip?.flashSize ? 'No recognised chip: read the signature.' : '');
  const writeReason = readReason || (match === 'mismatch' ? `The chip is a ${view.chip.name}, not the selected ${selected?.name}. Change the MCU selection.` : '');

  // ---- fuse editing ----------------------------------------------------------
  const next = view.chip && view.fuses
    ? Object.fromEntries(fuseBytesFor(view.chip).map(([k]) => [k, parseByte(draft[k])]))
    : null;
  const draftValid = !!next && Object.values(next).every((v) => v != null);
  const fuseChanged = draftValid && ['lfuse', 'hfuse', 'efuse'].some((k) => k in next && next[k] !== view.fuses[k]);
  const lockChanged = draftValid && next.lock !== view.fuses.lock;
  const full = draftValid ? { ...view.fuses, ...next } : null;
  const hazards = full ? fuseHazards(view.chip, full) : [];
  const clock = full ? clockWarning(view.chip, view.fuses, full) : null;

  // ---- operations ------------------------------------------------------------
  const run = async (label, fn) => {
    setBusy(label);
    setProgress(0);
    setResult(null);
    setLost('');
    addLog(`${label}...`);
    try {
      await fn();
    } catch (err) {
      setResult({ ok: false, text: err.message });
      addLog(err.message, 'error');
      record('AVR ISP', 'error', err.message);
    } finally {
      setBusy('');
    }
  };
  const done = (text) => { setResult({ ok: true, text }); addLog(text, 'ok'); };
  const fraction = (f) => setProgress(Math.round(f * 100));

  const identify = async () => {
    setChipInfo(null);
    setFuses(null);
    const info = await client.readSignature();
    setChipInfo(info);
    const f = await client.readFuses();
    setFuses(f);
    setDraft(draftOf(f));
    done(`Signature ${[info.signature >> 16, (info.signature >> 8) & 0xff, info.signature & 0xff].map(hex2).join(' ')}: ${info.name}.`);
  };

  const connect = () => run('Connecting to the programmer', async () => {
    const info = await client.connectHardware();
    setProgrammer(info);
    setConnected(true);
    await identify();
  });

  const disconnect = async () => {
    await client.disconnect();
    clearChip();
    setResult(null);
  };

  const enterSample = () => {
    setSample(true);
    setMode('isp');
    setResult(null);
    setLost('');
    setMcu(String(SAMPLE_CHIP.signature));
    setDraft(draftOf(SAMPLE_FUSES));
    setFlashFile((f) => f || SAMPLE_FLASH_FILE);
    setEepFile((f) => f || SAMPLE_EEPROM_FILE);
  };
  const leaveSample = () => {
    setSample(false);
    setMcu('');
    setDraft({});
    setFlashFile((f) => (f?.sample ? null : f));
    setEepFile((f) => (f?.sample ? null : f));
  };

  const openFile = (memory, set) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const image = await readImageFile(file);
      set(image);
      setProblems((p) => ({ ...p, [memory]: '' }));
      addLog(`Opened ${file.name}: ${image.data.length} bytes at 0x${image.startAddress.toString(16)}.`);
    } catch (err) {
      set(null);
      const text = `${file.name} was not loaded: ${err.message}`;
      setProblems((p) => ({ ...p, [memory]: text }));
      addLog(text, 'error');
    }
  };

  // What the chip erase in the next step does to the EEPROM, from the fuses.
  const eraseNote = async () => {
    const impact = await client.eraseImpact();
    setFuses(await client.readFuses());
    return impact.status === 'preserved'
      ? impact.text
      : `WARNING: ${impact.text}${preserveEeprom ? '\n\n"Keep EEPROM" is on: it is read first and written back afterwards.' : '\n\nTick "Keep EEPROM" to dump it first and restore it after the erase.'}`;
  };

  const writeFlash = () => run('Writing flash', async () => {
    const note = await eraseNote();
    if (!confirmAction(`Erase the ${view.chip.name} and write ${flashFile.name}?\n\n${note}`)) return;
    const r = await client.flashImage(flashFile, { onProgress: setProgress, preserveEeprom });
    done(`${flashFile.name} written and verified (${r.bytes} bytes).`);
  });

  const readFlash = () => run('Reading flash', async () => {
    const data = await client.readFlash({ onProgress: fraction });
    const name = `${view.chip.name.toLowerCase()}-flash.${hexOut ? 'hex' : 'bin'}`;
    setReadback((r) => ({ ...r, flash: { name, data, startAddress: 0 } }));
    setTab('buffer');
    if (hexOut) download(name, toIntelHex(data, 0), 'text/plain');
    else download(name, data);
    done(`Read ${data.length} bytes of flash and saved ${name}.`);
  });

  const verifyFlash = () => run('Verifying flash', async () => {
    const r = await client.verifyFlash(flashFile, { onProgress: fraction });
    if (!r.ok) throw new Error(`Flash differs from ${flashFile.name}: first difference at 0x${r.firstMismatch.toString(16)} (file 0x${hex2(r.expected)}, chip 0x${hex2(r.actual)}).`);
    done(`Flash matches ${flashFile.name} (${r.checked} bytes compared).`);
  });

  const writeEeprom = () => run('Writing EEPROM', async () => {
    if (!confirmAction(`Write ${eepFile.data.length} bytes from ${eepFile.name} into the EEPROM of the ${view.chip.name} at 0x${eepFile.startAddress.toString(16)}? Only bytes that differ are written, then everything is read back.`)) return;
    const r = await client.writeEeprom(eepFile.data, { start: eepFile.startAddress, onProgress: fraction });
    done(`EEPROM written and verified (${r.bytes} bytes, ${r.written} changed).`);
  });

  const readEeprom = () => run('Reading EEPROM', async () => {
    const data = await client.readEeprom({ onProgress: fraction });
    const name = `${view.chip.name.toLowerCase()}-eeprom.${hexOut ? 'eep' : 'bin'}`;
    setReadback((r) => ({ ...r, eeprom: { name, data, startAddress: 0 } }));
    setTab('buffer');
    if (hexOut) download(name, toIntelHex(data, 0, { skipBlank: false }), 'text/plain');
    else download(name, data);
    done(`Read ${data.length} bytes of EEPROM and saved ${name}.`);
  });

  const verifyEeprom = () => run('Verifying EEPROM', async () => {
    const back = await client.readEeprom({ onProgress: fraction });
    const bad = eepFile.data.findIndex((b, i) => back[eepFile.startAddress + i] !== b);
    if (bad >= 0) throw new Error(`EEPROM differs from ${eepFile.name}: first difference at 0x${(eepFile.startAddress + bad).toString(16)} (file 0x${hex2(eepFile.data[bad])}, chip 0x${hex2(back[eepFile.startAddress + bad])}).`);
    done(`EEPROM matches ${eepFile.name} (${eepFile.data.length} bytes compared).`);
  });

  const writeFuses = () => run('Writing fuses', async () => {
    const values = `L=0x${hex2(full.lfuse)} H=0x${hex2(full.hfuse)}${view.chip.noEfuse ? '' : ` E=0x${hex2(full.efuse)}`}`;
    const risks = [...hazards, ...(clock?.level === 'danger' ? [clock.text] : [])];
    const question = risks.length
      ? `DANGER: these fuse values can brick the ${view.chip.name} or lock you out of it:\n\n${risks.join('\n\n')}\n\nWrite ${values} anyway?`
      : `Write ${values} to the ${view.chip.name}?${clock ? `\n\n${clock.text}` : ''}`;
    if (!confirmAction(question)) return;
    const back = await client.writeFuses(full, { allowHazards: hazards.length > 0 });
    setFuses(back);
    setDraft((d) => ({ ...draftOf(back), lock: d.lock }));
    done(`Fuses written and read back: ${values}.`);
  });

  const writeLock = () => run('Writing lock bits', async () => {
    if (!confirmAction(`Write lock byte 0x${hex2(full.lock)} to the ${view.chip.name}?\n\nLocked memory cannot be read back or rewritten as before. Only a chip erase clears lock bits, and it erases the flash too.`)) return;
    const back = await client.writeLock(full.lock);
    setFuses(back);
    setDraft((d) => ({ ...d, lock: `0x${hex2(back.lock)}` }));
    done(`Lock byte written and read back: 0x${hex2(back.lock)}.`);
  });

  const burn = () => run('Burning bootloader', async () => {
    const f = view.chip.defaultFuses;
    if (!confirmAction(`Burn ${flashFile.name} as the bootloader?\n\nThis erases the chip, sets fuses L=0x${hex2(f.lfuse)} H=0x${hex2(f.hfuse)} E=0x${hex2(f.efuse)} and lock 0x${hex2(f.lock)}. The low fuse also selects the clock: the board must have the crystal it expects.`)) return;
    await client.burnBootloader(flashFile, setProgress);
    const back = await client.readFuses();
    setFuses(back);
    setDraft(draftOf(back));
    done('Bootloader written, verified and protected.');
  });

  const erase = () => run('Erasing chip', async () => {
    const note = await eraseNote();
    if (!confirmAction(`Erase all flash on the ${view.chip.name} and clear its lock bits?\n\n${note}`)) return;
    await client.chipErase({ preserveEeprom, onProgress: setProgress });
    const back = await client.readFuses();
    setFuses(back);
    setDraft((d) => ({ ...d, lock: `0x${hex2(back.lock)}` }));
    done(`Chip erased${preserveEeprom ? ', EEPROM restored' : ''}.`);
  });

  const upload = () => run('Uploading through the bootloader', async () => {
    const b = ARDUINO_BOARDS[board];
    if (!confirmAction(`Upload ${flashFile.name} to ${b.name} at ${baud} baud through its bootloader?\n\nThe board is reset with DTR. No fuses are touched and no chip erase is issued.`)) return;
    const link = await SerialLink.request({ name: 'Arduino bootloader upload', release: () => {} }, { baudRate: Number(baud) });
    try {
      const r = await uploadViaBootloader(link, flashFile, { board: b, onProgress: setProgress, log: (m) => addLog(m) });
      done(`${flashFile.name} uploaded and verified (${r.bytes} bytes). The sketch is starting.`);
    } finally {
      await link.close();
    }
  });

  // ---- header ----------------------------------------------------------------
  let status = { state: 'offline', label: 'Not connected' };
  if (sample) status = { state: 'idle', label: 'Sample' };
  else if (busy) status = { state: 'busy', label: busy };
  else if (lost) status = { state: 'offline', label: 'Unplugged' };
  else if (result && !result.ok) status = { state: 'error', label: 'Failed' };
  else if (mode === 'bootloader') status = { state: 'idle', label: 'Port asked at upload' };
  else if (connected) status = match === 'mismatch' ? { state: 'error', label: 'Wrong chip' } : { state: 'ready', label: 'Programmer ready' };

  // Exactly one primary action, chosen by state.
  let primary;
  if (mode === 'bootloader') {
    primary = flashFile
      ? <ToolbarButton variant="primary" icon={Upload} label="Upload sketch" onClick={upload} disabled={!!busy || !!sample} />
      : <ToolbarButton variant="primary" icon={FolderOpen} label="Open sketch" onClick={() => flashInput.current?.click()} />;
  } else if (!connected && !sample) {
    primary = <ToolbarButton variant="primary" icon={Usb} label="Connect programmer" onClick={connect} disabled={!!busy} />;
  } else if (sample || !flashFile) {
    primary = <ToolbarButton variant="primary" icon={FolderOpen} label="Open flash file" onClick={() => flashInput.current?.click()} />;
  } else {
    primary = <ToolbarButton variant="primary" icon={Play} label="Program!" onClick={writeFlash} disabled={!!writeReason || !!flashFit} title={writeReason || flashFit} />;
  }

  const actions = (
    <>
      {primary}
      {connected && mode === 'isp' && (
        <>
          <ToolbarButton icon={RefreshCw} label="Read chip" onClick={() => run('Reading signature', identify)} disabled={!!busy} />
          <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} disabled={!!busy} />
        </>
      )}
      {!connected && <ToolbarButton icon={FlaskConical} label={sample ? 'Leave sample' : 'Sample MCU'} onClick={sample ? leaveSample : enterSample} disabled={!!busy} active={sample} />}
    </>
  );

  const buffers = [
    flashFile && { id: 'flash', label: `Flash file: ${flashFile.name}`, image: flashFile },
    eepFile && mode === 'isp' && { id: 'eeprom', label: `EEPROM file: ${eepFile.name}`, image: eepFile },
    readback.flash && { id: 'flash-read', label: 'Flash read from chip', image: readback.flash },
    readback.eeprom && { id: 'eeprom-read', label: 'EEPROM read from chip', image: readback.eeprom },
  ].filter(Boolean);

  const commands = avrdudeCommands({ mode, chip, baud, flashName: flashFile?.name, eepromName: eepFile?.name, fuses: full });
  const usedBy = chip?.flashSize;

  const footer = (
    <>
      <span>{mode === 'bootloader' ? `STK500v1 bootloader, ${baud} baud` : `STK500v1, 19200 baud${programmer ? `, programmer HW v${programmer.hw} FW ${programmer.sw}` : ''}`}</span>
      <div className="ml-auto flex min-w-0 flex-1 basis-56 items-center gap-2">
        <span className="shrink-0 font-bold text-slate-200">{busy || 'Idle'}</span>
        <div role="progressbar" aria-label="Progress" aria-valuenow={busy ? progress : 0} aria-valuemin={0} aria-valuemax={100} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
          <div className="h-full bg-amber-400" style={{ width: `${busy ? progress : 0}%` }} />
        </div>
        <span className="w-10 shrink-0 text-right tabular-nums">{busy ? progress : 0}%</span>
      </div>
    </>
  );

  return (
    <ProductShell title="AVR ISP" subtitle="Programmer for 8-bit AVR: flash, EEPROM, fuses and lock bits" icon={Cpu} accent="amber" surface="paper" brand="AVR-ISP" status={status} actions={actions} footer={footer}>
      {sample && <DemoBanner>Sample MCU: a made-up ATmega328P with default fuses and invented files. Nothing was read from a chip, and nothing can be written.</DemoBanner>}

      <div className="shrink-0 rounded-lg border border-slate-800 bg-cyber-card">
        <div className="grid grid-cols-1 items-end gap-3 border-b border-slate-800 px-3 py-2 @md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <label className="min-w-0">
            <span className={`block ${LABEL}`}>Programmer (-c)</span>
            <select aria-label="Programmer" className={`${FIELD} w-full`} value={mode} disabled={!!busy || connected || sample} title={connected ? 'Disconnect to change the programmer.' : undefined} onChange={(e) => { setMode(e.target.value); setResult(null); }}>
              <option value="isp">Arduino as ISP / STK500v1 (stk500v1)</option>
              <option value="bootloader">Arduino bootloader over serial (arduino)</option>
            </select>
          </label>
          {mode === 'isp' ? (
            <label className="min-w-0">
              <span className={`block ${LABEL}`}>MCU (-p)</span>
              <select aria-label="MCU" className={`${FIELD} w-full`} value={mcu} disabled={!!busy || sample} onChange={(e) => setMcu(e.target.value)}>
                <option value="">Auto: use the signature</option>
                {CHIPS.map(([sig, c]) => <option key={sig} value={sig}>{c.name}</option>)}
              </select>
            </label>
          ) : (
            <div className="flex min-w-0 gap-2">
              <label className="min-w-0 flex-1">
                <span className={`block ${LABEL}`}>Board</span>
                <select aria-label="Board" className={`${FIELD} w-full`} value={board} disabled={!!busy} onChange={(e) => { setBoard(e.target.value); setBaud(ARDUINO_BOARDS[e.target.value].baud); }}>
                  {Object.entries(ARDUINO_BOARDS).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
                </select>
              </label>
              <label>
                <span className={`block ${LABEL}`}>Baud (-b)</span>
                <select aria-label="Baud rate" className={FIELD} value={baud} disabled={!!busy} onChange={(e) => setBaud(Number(e.target.value))}>
                  {[115200, 57600, 38400, 19200].map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
            </div>
          )}
          {mode === 'isp' && <SignatureReadout signature={view.chip?.signature} state={match} />}
        </div>

        {chip && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-slate-800 bg-slate-900/50 px-3 py-1 text-xs text-slate-300">
            <span><b className="text-amber-300">{chip.name}</b> {chip.family}</span>
            <span>Flash <b className="text-slate-100">{bytesText(chip.flashSize)}</b></span>
            <span>EEPROM <b className="text-slate-100">{bytesText(chip.eepromSize)}</b></span>
            <span>Page <b className="text-slate-100">{chip.pageSize} B</b></span>
            {view.fuses && mode === 'isp' && <span>{eepromAfterErase(chip, view.fuses).text}</span>}
          </div>
        )}
        {match === 'mismatch' && <div className="border-b border-slate-800 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200">The chip answers as {view.chip.name}, but {selected?.name} is selected. Writing is blocked until they agree.</div>}
        {match === 'unknown' && <div className="border-b border-slate-800 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200">This signature is not in the chip list, so the chip cannot be read or programmed.</div>}

        <FileRow memory="Flash" file={flashFile} size={usedBy} accept=".hex,.ihx,.bin" inputRef={flashInput} onFile={openFile('flash', setFlashFile)} onClear={() => setFlashFile(null)} problem={problems.flash || flashFit}>
          {mode === 'isp' && (
            <>
              <Action label="Read" icon={Download} reason={readReason} onClick={readFlash} />
              <Action label="Write" reason={writeReason || (!flashFile && 'Open a flash file first.') || flashFit} onClick={writeFlash} />
              <Action label="Verify" reason={readReason || (!flashFile && 'Open a flash file first.') || flashFit} onClick={verifyFlash} />
            </>
          )}
        </FileRow>

        {mode === 'isp' && (
          <>
            <FileRow memory="EEPROM" file={eepFile} size={chip?.eepromSize} accept=".eep,.hex,.ihx,.bin" inputRef={eepInput} onFile={openFile('eeprom', setEepFile)} onClear={() => setEepFile(null)} problem={problems.eeprom || eepFit}>
              <Action label="Read" icon={Download} reason={readReason} onClick={readEeprom} />
              <Action label="Write" reason={writeReason || (!eepFile && 'Open an EEPROM file first.') || eepFit} onClick={writeEeprom} />
              <Action label="Verify" reason={readReason || (!eepFile && 'Open an EEPROM file first.') || eepFit} onClick={verifyEeprom} />
            </FileRow>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
              <Action label="Chip erase" icon={Eraser} reason={writeReason} onClick={erase} className="border-rose-500/50 text-rose-300" />
              <Action label="Burn as bootloader" icon={Zap} reason={writeReason || (!flashFile && 'Open the bootloader .hex as the flash file first.') || (!view.chip?.defaultFuses && 'The Arduino fuse defaults for this chip are not known.') || flashFit} onClick={burn} />
              <label className="flex items-center gap-1.5 text-xs text-slate-200">
                <input type="checkbox" className="accent-amber-500" checked={preserveEeprom} onChange={(e) => setPreserveEeprom(e.target.checked)} />
                Keep EEPROM across an erase
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-200">
                <input type="checkbox" className="accent-amber-500" checked={hexOut} onChange={(e) => setHexOut(e.target.checked)} />
                Save reads as Intel HEX (else .bin)
              </label>
            </div>
          </>
        )}
      </div>

      {(result || lost) && (
        <div role="status" data-testid="avr-result" className={`flex shrink-0 items-start gap-2 rounded-md border px-3 py-1.5 text-xs font-bold ${result?.ok && !lost ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300'}`}>
          {result?.ok && !lost ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span>{lost || result.text}</span>
        </div>
      )}

      <div className="grid shrink-0 grid-cols-1 items-start gap-3 @5xl:grid-cols-2">
        {mode === 'isp' ? (
          <FusePanel
            chip={view.chip}
            fuses={view.fuses}
            draft={draft}
            onDraft={(k, v) => setDraft((d) => ({ ...d, [k]: v }))}
            warnings={{ hazards, clock }}
            onSample={enterSample}
            actions={(
              <>
                <Action label="Write fuses" reason={writeReason || (!draftValid && 'Every byte must be 00-FF.') || (!fuseChanged && 'No fuse has been changed.')} onClick={writeFuses} />
                <Action label="Write lock bits" reason={writeReason || (!draftValid && 'Every byte must be 00-FF.') || (!lockChanged && 'The lock byte has not been changed.')} onClick={writeLock} />
                <button type="button" className={BTN} disabled={!view.fuses} onClick={() => setDraft(draftOf(view.fuses))}>Revert edits</button>
                {view.chip?.defaultFuses && (
                  <button type="button" className={BTN} onClick={() => setDraft((d) => ({ ...d, ...draftOf({ lfuse: view.chip.defaultFuses.lfuse, hfuse: view.chip.defaultFuses.hfuse, efuse: view.chip.defaultFuses.efuse }) }))}>
                    Arduino defaults
                  </button>
                )}
              </>
            )}
          />
        ) : (
          <section aria-label="Bootloader upload" className="rounded-lg border border-slate-800 bg-cyber-card p-3 text-xs leading-relaxed text-slate-200">
            <h3 className={`mb-2 ${LABEL}`}>Upload through the bootloader</h3>
            <p>Like <code>avrdude -c arduino</code>: the board is reset with the serial DTR line, then pages are written and read back. No programmer is needed, and fuses, lock bits and the chip erase command are never touched.</p>
            <table className="mt-2 w-full">
              <tbody>
                {[['Board', ARDUINO_BOARDS[board].name], ['Chip', boardChip.name], ['Room for the sketch', `${ARDUINO_BOARDS[board].appLimit} B`], ['Default baud', ARDUINO_BOARDS[board].baud]].map(([k, v]) => (
                  <tr key={k} className="border-b border-slate-800"><th scope="row" className="py-1 pr-3 text-left font-normal text-slate-300">{k}</th><td className="py-1 text-slate-100">{v}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-slate-300">Open the sketch .hex (Arduino IDE: Sketch, Export Compiled Binary), not a bootloader. Mega 2560 (STK500v2) and Leonardo or Micro (AVR109) bootloaders are not supported.</p>
          </section>
        )}

        <section aria-label="Buffer, command line and log" className="min-w-0 rounded-lg border border-slate-800 bg-cyber-card">
          <div role="tablist" className="flex border-b border-slate-800">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 px-3 py-2 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="max-h-[44rem] overflow-auto">
            {tab === 'buffer' && <HexBuffer sources={buffers} />}
            {tab === 'cmd' && <CommandLines commands={commands} />}
            {tab === 'log' && <LogView entries={log} />}
          </div>
        </section>
      </div>
    </ProductShell>
  );
}
