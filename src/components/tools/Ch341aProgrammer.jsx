import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck, Cpu, Download, Eraser, FileUp, FlaskConical, PenLine, Power, ScanSearch, Square, Usb, BookOpen, SquareDashed } from 'lucide-react';
import { Ch341aClient, EEPROM_DATABASE, diffBuffers } from '../../utils/ch341aDriver';
import {
  addrStr, checksumReport, checksums, chipMap, findBytes, formatSize, hexStr, loadImage, parseByte, parseNumber, parsePattern
} from '../../utils/ch341aBuffer';
import { lampFor, nextAction, verifyReference, watchUnplug, wouldLose } from '../../utils/ch341aSession';
import { SAMPLE_CHIP, buildSampleBackup, buildSampleImage, sampleStatus } from '../../data/samples/ch341aSample';
import { ProductShell, ToolbarButton, SplitPane, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { BUTTON, FIELD, ChipCard, ChipMap, HexEditor, OpButton, StatusBits, Tabs } from './ch341a/Ch341aViews';
import { confirmAction, record, useSessionError } from '../../utils/sessionLog';

const SAMPLE_REASON = 'Sample device: there is no hardware to act on';

const saveBlob = (parts, name, type) => {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const readBytes = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(new Uint8Array(r.result));
  r.onerror = () => reject(new Error(`Could not read ${file.name}.`));
  r.readAsArrayBuffer(file);
});
const makeClient = (logger) => new Ch341aClient(logger);

const SAMPLE_COMPARE = 'Sample backup against the buffer';
const sampleImageState = () => {
  const bytes = buildSampleImage();
  return { data: bytes, original: bytes, name: 'sample-image.bin', origin: 'sample', saved: false };
};

export default function Ch341aProgrammer({ createClient = makeClient, initialSample = false }) {
  const [log, setLog] = useState([]);
  const note = (text, level = 'info') => {
    setLog((l) => [...l.slice(-199), { at: new Date().toTimeString().slice(0, 8), text, level }]);
    record('CH341A', level, text);
  };
  const [client] = useState(() => createClient((msg) => note(msg.replace('[CH341A] ', ''))));
  const [connected, setConnected] = useState(false);
  const [unplugged, setUnplugged] = useState(false);
  const [sample, setSample] = useState(initialSample);
  const [iface, setIface] = useState('spi');
  const [chip, setChip] = useState(initialSample ? SAMPLE_CHIP : null);
  const [status, setStatus] = useState(initialSample ? sampleStatus : null);
  const [eepromType, setEepromType] = useState('24C02');
  const [eepromAddr, setEepromAddr] = useState('50');
  const [image, setImage] = useState(initialSample ? sampleImageState : null); // { data, original, name, origin: 'chip'|'file'|'sample', saved, onChip }
  const [undo, setUndo] = useState([]);
  const [compare, setCompare] = useState(initialSample ? () => ({ label: SAMPLE_COMPARE, ref: buildSampleBackup() }) : null); // { label, ref? (marks the buffer), fixed? }
  const [busy, setBusy] = useState(null); // { label, cancellable }
  const [percent, setPercent] = useState(0);
  const [result, setResult] = useState(null); // { ok, text }
  const [offset, setOffset] = useState(0);
  const [tab, setTab] = useState('status');
  const [start, setStart] = useState('');
  const [length, setLength] = useState('');
  const [goTo, setGoTo] = useState('');
  const [query, setQuery] = useState('');
  const [queryMode, setQueryMode] = useState('text');
  const [fill, setFill] = useState({ from: '', to: '', value: 'FF' });
  const [srInput, setSrInput] = useState('00');
  const [sums, setSums] = useState(null);
  const [error, setError] = useSessionError('CH341A');

  const fileInput = useRef(null);
  const compareInput = useRef(null);
  const compareTarget = useRef('buffer');
  const abort = useRef({ aborted: false });
  const running = useRef(false);

  const i2c = iface === 'i2c';
  const eeprom = EEPROM_DATABASE[eepromType];
  const data = image?.data || null;

  const modified = useMemo(() => {
    if (!image) return 0;
    let n = 0;
    for (let i = 0; i < image.data.length; i++) if (image.data[i] !== image.original[i]) n++;
    return n;
  }, [image]);
  const diff = useMemo(() => {
    if (!compare) return null;
    if (compare.fixed) return compare.fixed;
    return data ? diffBuffers(data, compare.ref) : null;
  }, [compare, data]);
  const cells = useMemo(() => (data ? chipMap(data, compare?.ref || null) : []), [data, compare]);

  // Checksums of a large image take a moment: compute them after typing pauses.
  useEffect(() => {
    setSums(null);
    if (!data) return undefined;
    const t = setTimeout(() => setSums(checksums(data)), 120);
    return () => clearTimeout(t);
  }, [data]);

  const clearBuffer = () => { setImage(null); setUndo([]); setCompare(null); setOffset(0); };

  const showImage = (bytes, name, origin) => {
    setImage({ data: bytes, original: bytes, name, origin, saved: false });
    setUndo([]); setCompare(null); setOffset(0);
  };

  const release = async () => {
    abort.current.aborted = true;
    setConnected(false); setChip(null); setStatus(null); setResult(null);
    await client.disconnect();
  };

  useEffect(() => () => { abort.current.aborted = true; if (client.connected) client.disconnect(); }, [client]);

  useEffect(() => watchUnplug(typeof navigator !== 'undefined' ? navigator.usb : null, client, () => {
    release();
    setUnplugged(true);
    setError('The programmer was unplugged. The buffer is kept; reconnect to carry on.');
  }), [client]);

  // One programmer job: progress, cancel, and errors on the result line.
  const job = async (label, fn, { cancellable = true } = {}) => {
    if (running.current) return;
    running.current = true;
    abort.current = { aborted: false };
    setBusy({ label, cancellable }); setPercent(0); setError(''); setResult(null);
    try {
      const done = await fn((pct) => setPercent(Math.round(pct)), abort.current);
      if (done) { setResult(done); note(done.text, done.ok ? 'ok' : 'warn'); }
    } catch (err) {
      // After an unplug the unplug message is the one to keep.
      setError((prev) => (prev.startsWith('The programmer was unplugged') ? prev : err.message));
      setLog((l) => [...l.slice(-199), { at: new Date().toTimeString().slice(0, 8), text: `${label}: ${err.message}`, level: 'error' }]);
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  /** Ask before an edited buffer or an unsaved chip read is thrown away. */
  const mayDiscard = (then) => !wouldLose(image, modified)
    || confirmAction(`The buffer has ${modified ? `${modified} edited bytes` : 'a chip read'} that you have not saved. Discard it and ${then}?`);

  const need = (value, message) => { if (!value) throw new Error(message); return value; };

  /** The chip area the range fields select, checked against the chip size. */
  const spiRange = (fallbackLength) => {
    const size = need(chip, 'Press Detect first, so the chip size is known.').sizeBytes;
    const from = parseNumber(start, 'Start', 0);
    const len = parseNumber(length, 'Length', fallbackLength ?? (size ? size - from : null));
    if (len === null) throw new Error('The chip size is unknown: type a Length.');
    if (len <= 0 || (size && from + len > size)) throw new Error(`Range ${addrStr(from)} + ${len} bytes does not fit the chip (${size} bytes).`);
    return { from, len };
  };
  const ee = () => client.eeprom(eepromType, parseInt(eepromAddr, 16) || 0x50);
  const frac = (progress) => (f) => progress(f * 100);

  const connect = () => job('Connecting', async () => {
    try {
      await client.connect();
    } catch (err) {
      if (err.name === 'NotFoundError') return null; // the user closed the device chooser
      throw new Error(`Connection failed: ${err.message}. On Windows the CH341A needs the WinUSB driver (Zadig).`);
    }
    setConnected(true); setUnplugged(false);
    if (i2c) return { ok: true, text: 'Programmer connected.' };
    return identify();
  }, { cancellable: false });

  const identify = async () => {
    setChip(null); setStatus(null);
    setImage((i) => i && { ...i, onChip: false }); // it may be another chip now
    const found = await client.readJedecId();
    setChip(found);
    setStatus(await client.readStatus());
    return { ok: true, text: `Detected ${found.manufacturer} ${found.model}, ${formatSize(found.sizeBytes)}.` };
  };

  const detect = () => job('Detecting', identify, { cancellable: false });

  const read = () => job('Reading', async (progress, signal) => {
    if (modified && !mayDiscard('read the chip')) return null;
    if (i2c) {
      showImage(await ee().read(frac(progress), signal), `${eepromType}-read`, 'chip');
      return { ok: true, text: `Read ${eeprom.size} bytes from the ${eepromType}. A missing chip reads as all FF.` };
    }
    const { from, len } = spiRange();
    const bytes = await client.readFlash(from, len, progress, signal);
    showImage(bytes, `${chip.model}-read`, 'chip');
    return { ok: true, text: `Read ${len} bytes from ${addrStr(from)}. Save it before changing the chip.` };
  });

  const write = () => job('Writing', async (progress, signal) => {
    need(data, 'Open a file or read the chip first.');
    if (i2c) {
      const bytes = data.subarray(0, eeprom.size);
      if (!confirmAction(`Write ${bytes.length} bytes to the ${eepromType}?${data.length > eeprom.size ? `\n\nThe buffer holds ${data.length} bytes; only the first ${eeprom.size} fit.` : ''}`)) return null;
      await ee().write(bytes, frac(progress), signal);
      setImage((i) => i && { ...i, onChip: bytes.length === i.data.length });
      return { ok: true, text: `Wrote and verified ${bytes.length} bytes in the ${eepromType}.` };
    }
    const size = need(chip, 'Press Detect first, so the chip size is known.').sizeBytes;
    const from = parseNumber(start, 'Start', 0);
    const len = parseNumber(length, 'Length', data.length);
    if (len <= 0 || len > data.length) throw new Error(`Length must be 1 to ${data.length}, the size of the buffer.`);
    if (size && from + len > size) throw new Error(`The data (${len} bytes at ${addrStr(from)}) is larger than the chip (${size} bytes).`);
    const volts = chip.voltage === 1.8 ? '\n\nThis is a 1.8 V chip: continue only with a 1.8 V adapter.' : '';
    if (!confirmAction(`Write ${len} bytes to the ${chip.model} from address ${addrStr(from)}?\n\nSectors that differ are erased and reprogrammed, then verified. Keep a backup dump of the original contents.${volts}`)) return null;
    const r = await client.writeFlash(from, data.subarray(0, len), progress, signal);
    setStatus(await client.readStatus());
    setImage((i) => i && { ...i, original: i.data, onChip: len === i.data.length });
    setUndo([]);
    return { ok: true, text: `Write verified: ${r.erased} sectors and ${r.blocks} blocks erased, ${r.programmed} pages programmed, ${r.skipped} sectors already matched.` };
  });

  const verify = () => job('Verifying', async (progress, signal) => {
    need(data, 'Open a file or read the chip first.');
    let from = 0;
    let onChip;
    let wanted;
    if (i2c) {
      onChip = await ee().read(frac(progress), signal);
      wanted = data.subarray(0, onChip.length);
      onChip = onChip.subarray(0, wanted.length);
    } else {
      const r = spiRange(data.length);
      from = r.from;
      wanted = data.subarray(0, Math.min(r.len, data.length));
      onChip = await client.readFlash(from, wanted.length, progress, signal);
    }
    const d = diffBuffers(wanted, onChip);
    setCompare({ label: 'Buffer against the chip', ref: verifyReference(data, onChip) });
    setImage((i) => i && { ...i, onChip: !d.bytes && wanted.length === i.data.length });
    setTab('compare');
    return d.bytes
      ? { ok: false, text: `Verify failed: ${d.bytes} bytes differ, first at chip address ${addrStr(from + d.ranges[0].start)}.` }
      : { ok: true, text: `Verify OK: ${wanted.length} bytes match the chip.` };
  });

  const blankCheck = () => job('Blank check', async (progress, signal) => {
    let r;
    if (i2c) {
      const bytes = await ee().read(frac(progress), signal);
      const i = bytes.findIndex((b) => b !== 0xff);
      r = i < 0 ? { blank: true } : { blank: false, address: i, value: bytes[i] };
    } else {
      const { from, len } = spiRange();
      r = await client.blankCheck(from, len, progress, signal);
    }
    return r.blank
      ? { ok: true, text: 'Blank: every byte checked is FF.' }
      : { ok: false, text: `Not blank: ${hexStr(r.value)} at ${addrStr(r.address)}.` };
  });

  const erase = () => {
    if (i2c) {
      if (!confirmAction(`Erase the ${eepromType}? All ${eeprom.size} bytes are overwritten with FF. Save a dump first.`)) return;
      job('Erasing', async (progress, signal) => {
        setImage((i) => i && { ...i, onChip: false });
        await ee().write(new Uint8Array(eeprom.size).fill(0xff), frac(progress), signal);
        return { ok: true, text: `${eepromType} filled with FF and verified.` };
      });
      return;
    }
    const warn = status?.protected ? '\n\nBlock protection is on: the chip will probably ignore the erase. Unprotect it first.' : '';
    if (!confirmAction(`Erase the WHOLE ${chip?.model || 'chip'}? Every byte becomes FF. Save a dump first.${warn}`)) return;
    job('Chip erase (up to a few minutes, cannot be cancelled)', async () => {
      setImage((i) => i && { ...i, onChip: false });
      await client.eraseChip();
      const s = await client.readStatus();
      setStatus(s);
      return s.protected
        ? { ok: false, text: 'Erase sent, but block protection is on so it was probably ignored. Run Blank check.' }
        : { ok: true, text: 'Chip erase finished. Run Blank check to confirm.' };
    }, { cancellable: false });
  };

  const readStatus = () => job('Reading status', async () => { setStatus(await client.readStatus()); return null; }, { cancellable: false });
  const unprotect = () => job('Clearing block protection', async () => { setStatus(await client.unprotect()); return { ok: true, text: 'Block protection cleared.' }; }, { cancellable: false });
  const writeStatus = () => {
    let v;
    try { v = parseByte(srInput, 'SR1'); } catch (err) { setError(err.message); return; }
    if (!confirmAction(`Write status register 1 = 0x${hexStr(v)}? Setting SRP0 with WP# low can lock the register until power-off.`)) return;
    job('Writing status register', async () => { setStatus(await client.writeStatus(v)); return { ok: true, text: `SR1 written with 0x${hexStr(v)}.` }; }, { cancellable: false });
  };

  const save = () => {
    const stem = (image.origin === 'sample' ? 'SAMPLE' : chip?.model || (i2c ? eepromType : 'spi')).replace(/[^\w.-]+/g, '_');
    saveBlob([data], `bios-dump-${stem}-${Date.now()}.bin`, 'application/octet-stream');
    setImage((i) => ({ ...i, saved: true }));
  };

  const openFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!mayDiscard(`open ${file.name}`)) return;
    setError(''); setResult(null);
    try {
      const loaded = loadImage(file.name, await readBytes(file));
      showImage(loaded.data, file.name, 'file');
      setResult({ ok: true, text: `${file.name}: ${loaded.note}` });
      note(`Opened ${file.name}. ${loaded.note}`);
    } catch (err) { setError(err.message); }
  };

  const compareFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const target = compareTarget.current;
    await job(`Comparing ${file.name}`, async (progress, signal) => {
      const other = loadImage(file.name, await readBytes(file)).data;
      if (target === 'chip') {
        const size = i2c ? eeprom.size : need(chip, 'Press Detect first.').sizeBytes;
        const onChip = i2c ? await ee().read(frac(progress), signal) : await client.readFlash(0, Math.min(other.length, size || other.length), progress, signal);
        setCompare({ label: `${file.name} against the chip`, fixed: diffBuffers(other, onChip) });
      } else {
        need(data, 'Nothing in the buffer to compare with.');
        setCompare({ label: `${file.name} against the buffer`, ref: other });
      }
      return null;
    });
  };
  const pickCompare = (target) => { compareTarget.current = target; compareInput.current.click(); };

  const edit = (at, value) => {
    if (data[at] === value) return;
    const next = data.slice();
    next[at] = value;
    setUndo((u) => [...u.slice(-199), { at, prev: data.slice(at, at + 1) }]);
    setImage((i) => ({ ...i, data: next, saved: false, onChip: false }));
  };
  const undoLast = () => {
    const last = undo[undo.length - 1];
    const next = data.slice();
    next.set(last.prev, last.at);
    setUndo(undo.slice(0, -1));
    setImage((i) => ({ ...i, data: next, saved: false, onChip: false }));
    setOffset(last.at);
  };
  const applyFill = (e) => {
    e.preventDefault();
    try {
      const from = parseNumber(fill.from, 'Fill from', 0);
      const to = parseNumber(fill.to, 'Fill to', data.length - 1);
      const value = parseByte(fill.value, 'Fill value');
      if (from > to || to >= data.length) throw new Error(`Fill range must lie within 0 to ${addrStr(data.length - 1)}.`);
      const next = data.slice();
      next.fill(value, from, to + 1);
      setUndo((u) => [...u.slice(-199), { at: from, prev: data.slice(from, to + 1) }]);
      setImage((i) => ({ ...i, data: next, saved: false, onChip: false }));
      setOffset(from); setError('');
    } catch (err) { setError(err.message); }
  };
  const jumpTyped = (e) => {
    e.preventDefault();
    try {
      // The offset column is hex, so a bare number here is hex too.
      const t = goTo.trim();
      const at = parseNumber(/^0x/i.test(t) || !t ? t : `0x${t}`, 'Go to', 0);
      if (at >= data.length) throw new Error(`Go to: the buffer ends at ${addrStr(data.length - 1)}.`);
      setOffset(at); setError('');
    } catch (err) { setError(err.message); }
  };
  const findNext = (e) => {
    e.preventDefault();
    try {
      const pattern = parsePattern(query, queryMode);
      const at = findBytes(data, pattern, offset + 1);
      if (at < 0) throw new Error(`"${query}" is not in the buffer.`);
      setOffset(at); setError('');
    } catch (err) { setError(err.message); }
  };

  const toggleSample = async () => {
    setError(''); setResult(null);
    if (!mayDiscard(sample ? 'leave the sample device' : 'load the sample device')) return;
    if (sample) {
      setSample(false); setChip(null); setStatus(null); clearBuffer(); setLog([]);
      return;
    }
    if (connected) await release();
    setSample(true); setUnplugged(false); setIface('spi'); setStart(''); setLength('');
    setChip(SAMPLE_CHIP); setStatus(sampleStatus());
    setImage(sampleImageState()); setUndo([]); setOffset(0);
    setCompare({ label: SAMPLE_COMPARE, ref: buildSampleBackup() });
  };

  const changeIface = (next) => {
    if (next === iface) return;
    setIface(next); setCompare(null); setResult(null); setError('');
    setImage((i) => i && { ...i, onChip: false });
  };

  const next = nextAction({ sample, connected, needsDetect: !i2c && !chip, image, modified, verified: !!image?.onChip });
  const hw = !connected || !!busy;
  const reason = sample ? SAMPLE_REASON : !connected ? 'Connect the programmer first' : undefined;
  const noChip = !i2c && !chip;

  const lamp = lampFor({ sample, unplugged, busy, percent, error, connected });

  const actions = (
    <>
      <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Load sample'} active={sample} disabled={!!busy} onClick={toggleSample} />
      {connected
        ? <ToolbarButton icon={Power} label="Disconnect" onClick={release} />
        : <ToolbarButton icon={Usb} label="Connect CH341A" variant={next === 'connect' ? 'primary' : 'ghost'} disabled={sample || !!busy} title={sample ? SAMPLE_REASON : undefined} onClick={connect} />}
    </>
  );

  const rangeOff = i2c || !!busy;
  const toolbar = (
    <div className="flex flex-col gap-1.5">
      <div role="toolbar" aria-label="Programmer operations" className="flex flex-wrap items-end gap-1.5">
        <OpButton icon={ScanSearch} label="Detect" primary={next === 'detect'} disabled={hw || i2c} title={i2c ? '24Cxx EEPROMs have no ID: choose the type' : reason || 'Read the JEDEC ID and status registers'} onClick={detect} />
        <OpButton icon={BookOpen} label="Read" primary={next === 'read'} disabled={hw || noChip} title={reason || 'Read the chip into the buffer'} onClick={read} />
        <OpButton icon={Eraser} label="Erase" danger disabled={hw || noChip} title={reason || (i2c ? 'Fill the EEPROM with FF' : 'Erase the whole chip')} onClick={erase} />
        <OpButton icon={SquareDashed} label="Blank check" disabled={hw || noChip} title={reason || 'Check that every byte is FF'} onClick={blankCheck} />
        <OpButton icon={PenLine} label="Write" primary={next === 'write'} disabled={hw || noChip || !data} title={reason || 'Program the buffer into the chip, then verify'} onClick={write} />
        <OpButton icon={CheckCheck} label="Verify" disabled={hw || noChip || !data} title={reason || 'Compare the chip with the buffer'} onClick={verify} />
        <span aria-hidden="true" className="mx-1 h-12 w-px bg-slate-700" />
        <OpButton icon={FileUp} label="Open file" disabled={!!busy} title="Open .bin, .rom or Intel .hex" onClick={() => fileInput.current.click()} />
        <OpButton icon={Download} label="Save .bin" primary={next === 'save' && !!data} disabled={!data || !!busy} title="Save the buffer to a file" onClick={save} />
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <div role="group" aria-label="Chip interface" className="flex overflow-hidden rounded border border-slate-600">
            {[['spi', 'SPI 25xx'], ['i2c', 'I2C 24Cxx']].map(([id, text]) => (
              <button key={id} type="button" aria-pressed={iface === id} disabled={!!busy} onClick={() => changeIface(id)}
                className={`px-2 py-1 text-xs font-bold ${iface === id ? 'bg-emerald-500/20 text-emerald-200' : 'text-slate-300 hover:text-slate-50'}`}>{text}</button>
            ))}
          </div>
          {i2c ? (
            <>
              <label className="flex items-center gap-1 text-slate-300">Type
                <select aria-label="EEPROM type" value={eepromType} disabled={!!busy} onChange={(e) => setEepromType(e.target.value)} className={FIELD}>
                  {Object.entries(EEPROM_DATABASE).map(([k, v]) => <option key={k} value={k}>{k} ({formatSize(v.size)})</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1 text-slate-300">Address 0x
                <input aria-label="I2C address" value={eepromAddr} onChange={(e) => setEepromAddr(e.target.value)} className={`${FIELD} w-12`} />
              </label>
            </>
          ) : (
            <>
              <label className="flex items-center gap-1 text-slate-300">Start
                <input aria-label="Range start" placeholder="0" value={start} disabled={rangeOff} onChange={(e) => setStart(e.target.value)} className={`${FIELD} w-24`} />
              </label>
              <label className="flex items-center gap-1 text-slate-300">Length
                <input aria-label="Range length" placeholder="all" value={length} disabled={rangeOff} onChange={(e) => setLength(e.target.value)} className={`${FIELD} w-24`} />
              </label>
            </>
          )}
        </div>
      </div>
      <div className="flex min-h-[1.75rem] items-center gap-3" aria-live="polite">
        <div className="h-2 w-40 shrink-0 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-label="Operation progress" aria-valuenow={busy ? percent : 0} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-emerald-400" style={{ width: `${busy ? percent : result?.ok ? 100 : 0}%` }} />
        </div>
        <span data-testid="result" className={`min-w-0 flex-1 text-xs font-bold ${error ? 'text-rose-300' : result && !result.ok ? 'text-amber-300' : result ? 'text-emerald-300' : 'text-slate-300'}`}>
          {busy ? `${busy.label}: ${percent}%` : error || result?.text || (sample ? 'Sample device loaded. Hardware operations are off.' : connected ? 'Ready.' : 'Connect a CH341A, open a file, or load the sample device.')}
        </span>
        {busy?.cancellable && <button type="button" className={BUTTON} onClick={() => { abort.current.aborted = true; }}><Square className="h-3.5 w-3.5" /> Cancel</button>}
      </div>
      <input ref={fileInput} type="file" data-testid="ch341a-file" accept=".bin,.rom,.hex,.ihx,.eep" className="hidden" onChange={openFile} />
      <input ref={compareInput} type="file" data-testid="ch341a-compare" accept=".bin,.rom,.hex,.ihx,.eep" className="hidden" onChange={compareFile} />
    </div>
  );

  const editorPane = data ? (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <b data-testid="buffer-name" className="min-w-0 truncate text-sm text-slate-100">{image.name}</b>
        <span className="text-slate-300">{formatSize(data.length)}{modified ? <b className="ml-2 text-amber-300">{modified} bytes edited</b> : null}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <form onSubmit={jumpTyped} className="flex items-center gap-1">
            <input aria-label="Go to offset" placeholder="offset (hex)" value={goTo} onChange={(e) => setGoTo(e.target.value)} className={`${FIELD} w-28`} />
            <button type="submit" className={BUTTON}>Go</button>
          </form>
          <form onSubmit={findNext} className="flex items-center gap-1">
            <input aria-label="Find in buffer" placeholder={queryMode === 'text' ? 'text' : '55 AA'} value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} w-28`} />
            <select aria-label="Find mode" value={queryMode} onChange={(e) => setQueryMode(e.target.value)} className={FIELD}>
              <option value="text">Text</option>
              <option value="hex">Hex</option>
            </select>
            <button type="submit" className={BUTTON}>Find next</button>
          </form>
        </div>
      </div>
      <ChipMap cells={cells} offset={offset} onJump={setOffset} />
      <HexEditor data={data} original={image.original} reference={compare?.ref} offset={Math.min(offset, data.length - 1)} onSelect={setOffset} onEdit={edit} onUndo={undoLast} canUndo={undo.length > 0} disabled={!!busy} />
      <form onSubmit={applyFill} className="flex shrink-0 flex-wrap items-center gap-2 text-slate-300">
        <span className="font-bold text-slate-100">Fill</span>
        <label className="flex items-center gap-1">from<input aria-label="Fill from" placeholder="0" value={fill.from} onChange={(e) => setFill({ ...fill, from: e.target.value })} className={`${FIELD} w-24`} /></label>
        <label className="flex items-center gap-1">to<input aria-label="Fill to" placeholder="end" value={fill.to} onChange={(e) => setFill({ ...fill, to: e.target.value })} className={`${FIELD} w-24`} /></label>
        <label className="flex items-center gap-1">with<input aria-label="Fill value" value={fill.value} onChange={(e) => setFill({ ...fill, value: e.target.value })} className={`${FIELD} w-12`} /></label>
        <button type="submit" className={BUTTON} disabled={!!busy}>Fill buffer</button>
      </form>
    </>
  ) : (
    <EmptyState
      icon={Cpu}
      title="Empty buffer"
      body={<>Plug in a CH341A programmer (jumper on the SPI/I2C position), seat the chip in the socket or clip with pin 1 matched, then connect and press Read. Or open a .bin / .hex image to inspect it without hardware.</>}
      action={(
        <>
          <button type="button" className={BUTTON} onClick={() => fileInput.current.click()}><FileUp className="h-3.5 w-3.5" /> Open an image</button>
          <button type="button" className={BUTTON} onClick={toggleSample}><FlaskConical className="h-3.5 w-3.5" /> Try the sample chip</button>
        </>
      )}
    />
  );

  const sidePane = (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[['status', 'Status register'], ['compare', 'Compare'], ['sums', 'Checksums'], ['log', 'Log']]} />
      <div role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-2">
        {tab === 'status' && (i2c ? <p className="text-slate-300">24Cxx EEPROMs have no status register. Write protection is the chip&apos;s WP pin.</p> : (
          <>
            <div className={`font-bold ${!status ? 'text-slate-300' : status.protected ? 'text-amber-300' : 'text-emerald-300'}`}>
              {!status ? 'Not read yet. Detect reads it.' : status.protected ? 'Blocks are write-protected: writes and erases there are ignored.' : 'No block protection.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={BUTTON} disabled={hw} title={reason} onClick={readStatus}>Read status</button>
              <button type="button" className={BUTTON} disabled={hw} title={reason} onClick={unprotect}>Unprotect</button>
              <label className="flex items-center gap-1 text-slate-300">SR1 0x<input aria-label="New SR1 value" value={srInput} onChange={(e) => setSrInput(e.target.value)} className={`${FIELD} w-12`} /></label>
              <button type="button" className={BUTTON} disabled={hw} title={reason} onClick={writeStatus}>Write SR1</button>
            </div>
            <StatusBits status={status} />
          </>
        ))}
        {tab === 'compare' && (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BUTTON} disabled={!data || !!busy} onClick={() => pickCompare('buffer')}>File vs buffer</button>
              <button type="button" className={BUTTON} disabled={hw || noChip} title={reason} onClick={() => pickCompare('chip')}>File vs chip</button>
              {compare && <button type="button" className={BUTTON} onClick={() => setCompare(null)}>Clear</button>}
            </div>
            {diff ? (
              <>
                <div data-testid="diff-summary" className={`font-bold ${diff.bytes || diff.sizeDiffers ? 'text-amber-300' : 'text-emerald-300'}`}>
                  {compare.label}: {diff.bytes ? `${diff.bytes} bytes differ in ${diff.ranges.length} range(s)` : 'identical'}{diff.sizeDiffers ? ' (sizes differ)' : ''}
                </div>
                <table className="w-full border-collapse text-xs">
                  <thead><tr className="border-b border-slate-700 text-left text-slate-300"><th className="py-1">From</th><th>To</th><th className="text-right">Bytes</th></tr></thead>
                  <tbody>
                    {diff.ranges.slice(0, 200).map((r) => (
                      <tr key={r.start} className="border-b border-slate-800 text-slate-100">
                        <td className="py-0.5"><button type="button" className="text-emerald-300 underline" disabled={!data || r.start >= data.length} onClick={() => setOffset(r.start)}>{addrStr(r.start)}</button></td>
                        <td>{addrStr(r.end - 1)}</td>
                        <td className="text-right">{r.end - r.start}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : <p className="text-slate-300">Nothing compared yet. Pick a file, or press Verify to compare the chip with the buffer. Differences turn red in the hex view.</p>}
          </>
        )}
        {tab === 'sums' && (data ? (
          <>
            <dl className="space-y-1.5">
              {[['CRC-32', sums?.crc32], ['SUM-16', sums?.sum16], ['MD5', sums?.md5], ['SHA-1', sums?.sha1], ['SHA-256', sums?.sha256], ['Size', `${data.length} bytes`], ['Blank (FF)', sums ? `${sums.blankPercent}%` : undefined]].map(([k, v]) => (
                <div key={k} className="border-b border-slate-800 pb-1">
                  <dt className="text-xs text-slate-400">{k}</dt>
                  <dd data-testid={`sum-${k}`} className="break-all text-sm font-bold text-slate-100">{v || 'computing...'}</dd>
                </div>
              ))}
            </dl>
            <button type="button" className={`${BUTTON} self-start`} disabled={!sums} onClick={() => saveBlob([checksumReport({ name: image.name, chip: i2c ? null : chip, data, sums })], `${image.name}.checksums.txt`, 'text/plain')}>Save report</button>
          </>
        ) : <p className="text-slate-300">Read a chip or open a file to see its checksums.</p>)}
        {tab === 'log' && (log.length ? (
          <ol className="space-y-0.5">
            {log.map((l, i) => (
              <li key={i} className={`flex gap-2 ${l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-slate-100'}`}>
                <span className="shrink-0 text-slate-400">{l.at}</span><span className="min-w-0 break-words">{l.text}</span>
              </li>
            ))}
          </ol>
        ) : <p className="text-slate-300">Operations are logged here and in the session log.</p>)}
      </div>
    </>
  );

  return (
    <ProductShell
      title="CH341A Programmer"
      subtitle="25-series SPI NOR flash and 24-series I2C EEPROM over WebUSB"
      icon={Cpu}
      accent="emerald"
      surface="grid"
      brand="SPI-PROG"
      status={lamp}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span>USB 1A86:5512</span>
          <span>{i2c ? 'I2C 100 kHz' : 'SPI mode 0'}</span>
          <span>{data ? `Buffer ${data.length} B, CRC-32 ${sums?.crc32 || '...'}` : 'Buffer empty'}</span>
          {!i2c && <span>Write goes to {start.trim() || '0'}</span>}
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">This chip, its contents and the backup it is compared with are invented. Editing, search, compare and saving work; hardware operations are off.</DemoBanner>}
      <ChipCard iface={iface} chip={chip} eeprom={eeprom} eepromType={eepromType} />
      <SplitPane initial={0.64} min={240} left={editorPane} right={sidePane} />
    </ProductShell>
  );
}
