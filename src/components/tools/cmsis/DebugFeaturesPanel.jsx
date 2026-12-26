import React, { useState, useEffect, useRef } from 'react';
import { HardDrive, Download, Play, Square, Upload, Trash2, Send } from 'lucide-react';
import { parseFlm, readPack, flmSectors, loadFirmwareImage, itmText, parseHex32, resolveAddress } from '../../../utils/cortexDebug';
import { packStore } from '../../../utils/packStore';
import { SAMPLE_RTT, SAMPLE_SWO, SAMPLE_UNITS } from '../../../data/samples/cmsis-dapSample';
import { Tabs } from './views';
import { h8, FIELD, BTN, BTN_GO, BTN_DANGER, TH, LABEL, SAMPLE_REASON } from './ui';

import { confirmAction } from '../../../utils/sessionLog';
const parseHex = parseHex32;
const parseNum = (s) => {
  const t = String(s).trim();
  const v = /^0x/i.test(t) ? parseInt(t, 16) : Number(t.replace(/k$/i, '')) * (/k$/i.test(t) ? 1024 : 1);
  if (!Number.isFinite(v)) throw new Error(`"${s}" is not a number.`);
  return v;
};
// eslint-disable-next-line no-control-regex
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const MAX_LOG = 200_000;

const TABS = [['rtt', 'RTT'], ['swo', 'SWO / ITM'], ['flash', 'Flash'], ['bp', 'Break / Watch'], ['dump', 'Dump'], ['log', 'Log']];
const input = FIELD;
const btn = BTN;
const note = 'text-slate-300';

/**
 * The console dock of the CMSIS-DAP debugger: RTT, SWO, flash programming,
 * hardware breakpoints, memory dumps and the session log. With `sample` it shows
 * the labelled sample target's canned output and disables hardware actions. `busyRef` is shared with the parent so background
 * polling never interleaves with other probe commands.
 */
export default function DebugFeaturesPanel({ client, guard, busyRef, targetState, setTargetState, setError, onSymbols, onPack, log: logLines = [], sample = false }) {
  const [tab, setTab] = useState('rtt');

  // RTT
  const [rttStart, setRttStart] = useState('0x20000000');
  const [rttSize, setRttSize] = useState('64k');
  const [rttAddr, setRttAddr] = useState('');
  const [rtt, setRtt] = useState(sample ? SAMPLE_RTT : null); // { address, up, down }
  const [rttLogs, setRttLogs] = useState(sample ? { 0: SAMPLE_RTT.text } : {});
  const [rttChannel, setRttChannel] = useState(0);
  const [rttInput, setRttInput] = useState('');
  const [rttEol, setRttEol] = useState('\n');
  const [scanProgress, setScanProgress] = useState(0);

  // SWO
  const [cpuHz, setCpuHz] = useState('72000000');
  const [swoBaud, setSwoBaud] = useState('2000000');
  const [stm32, setStm32] = useState(true);
  const [swo, setSwo] = useState(null);
  const [swoText, setSwoText] = useState(sample ? SAMPLE_SWO : {});
  const [swoStats, setSwoStats] = useState({ packets: 0, overflows: 0, other: 0 });

  // Flash
  const [pack, setPack] = useState(null); // readPack() result + file name
  const [packDevice, setPackDevice] = useState('');
  const [packAlgo, setPackAlgo] = useState('');
  const [flm, setFlm] = useState(null);
  const [ramBase, setRamBase] = useState('0x20000000');
  const [ramSize, setRamSize] = useState('0x4000');
  const [image, setImage] = useState(null); // { name, bytes }
  const [binBase, setBinBase] = useState('0x08000000');
  const [chipErase, setChipErase] = useState(false);
  const [verify, setVerify] = useState(true);
  const [runAfter, setRunAfter] = useState(true);
  const [flashProgress, setFlashProgress] = useState(null);
  const [flashResult, setFlashResult] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const algoInput = useRef(null);
  const imageInput = useRef(null);

  // Breakpoints
  const [units, setUnits] = useState(sample ? SAMPLE_UNITS : null);
  const [bpAddr, setBpAddr] = useState('0x08000100');
  const [bpSymbol, setBpSymbol] = useState('');
  const [savedAlgos, setSavedAlgos] = useState([]);
  const [wpAddr, setWpAddr] = useState('0x20000000');
  const [wpSize, setWpSize] = useState(4);
  const [wpAccess, setWpAccess] = useState('write');
  const [, setBpTick] = useState(0);

  // Dump
  const [dumpAddr, setDumpAddr] = useState('0x08000000');
  const [dumpLen, setDumpLen] = useState('64k');
  const [dumpProgress, setDumpProgress] = useState(null);

  const append = (setter, key, text) => setter((prev) => {
    const next = ((prev[key] || '') + text);
    return { ...prev, [key]: next.length > MAX_LOG ? next.slice(-MAX_LOG) : next };
  });

  // Poll RTT / SWO while running, skipping ticks when another probe action is in progress.
  useEffect(() => {
    if (sample || (!rtt && !swo)) return undefined;
    const t = setInterval(async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        if (rtt) {
          for (const { channel, bytes } of await client.rttPoll()) append(setRttLogs, channel, stripAnsi(new TextDecoder().decode(bytes)));
        }
        if (swo) {
          const packets = await client.readSwo();
          if (packets.length) {
            for (const [port, text] of Object.entries(itmText(packets))) append(setSwoText, port, text);
            setSwoStats((s) => ({
              packets: s.packets + packets.filter((p) => p.type === 'stimulus').length,
              overflows: s.overflows + packets.filter((p) => p.type === 'overflow').length,
              other: s.other + packets.filter((p) => p.type !== 'stimulus' && p.type !== 'overflow' && p.type !== 'sync').length
            }));
          }
        }
      } catch (e) {
        setError(`${swo ? 'SWO' : 'RTT'} stopped: ${e.message}`);
        setRtt(null);
        setSwo(null);
        client.stopSwo();
      } finally {
        busyRef.current = false;
      }
    }, 100);
    return () => clearInterval(t);
  }, [rtt, swo]);

  useEffect(() => () => { client.stopSwo(); }, []);
  useEffect(() => { onPack?.(pack); }, [pack]);
  useEffect(() => { Promise.all([packStore.list('pack'), packStore.list('flm')]).then(([a, b]) => setSavedAlgos([...a.map((n) => ({ kind: 'pack', name: n })), ...b.map((n) => ({ kind: 'flm', name: n }))])); }, []);

  const startRtt = () => guard('rtt', async () => {
    setScanProgress(0);
    const r = await client.findRtt({
      address: rttAddr.trim() ? parseHex(rttAddr) : undefined,
      start: parseHex(rttStart),
      size: parseNum(rttSize),
      onProgress: setScanProgress
    });
    setRtt(r);
    setRttChannel(r.up[0]?.index ?? 0);
    setRttAddr(h8(r.address));
  });

  const sendRtt = () => guard('rtt-write', async () => {
    const data = new TextEncoder().encode(rttInput + rttEol);
    const n = await client.rttWrite(rtt.down[0].index, data);
    if (n < data.length) setError(`Only ${n} of ${data.length} bytes fit in the RTT down buffer; the target is not reading it.`);
    setRttInput('');
  });

  const startSwo = () => guard('swo', async () => {
    const s = await client.startSwo({ cpuHz: parseNum(cpuHz), baud: parseNum(swoBaud), stm32 });
    setSwo(s);
    setSwoText({});
    setSwoStats({ packets: 0, overflows: 0, other: 0 });
  });

  const stopSwo = () => guard('swo', async () => {
    await client.stopSwo();
    setSwo(null);
  });

  const onAlgoFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await loadAlgoBytes(file.name, bytes, true);
    } catch (err) {
      setError(`Could not load ${file.name}: ${err.message}`);
    }
  };

  const loadSavedAlgo = async (value) => {
    if (!value) return;
    const [kind, ...rest] = value.split(':');
    const name = rest.join(':');
    setError('');
    try {
      const bytes = await packStore.load(kind, name);
      if (!bytes) throw new Error('it is not in the browser store any more');
      await loadAlgoBytes(name, bytes, false);
    } catch (err) {
      setError(`Could not load ${name}: ${err.message}`);
    }
  };

  const loadAlgoBytes = async (fileName, bytes, persist) => {
    {
      const file = { name: fileName };
      if (/\.(pack|zip)$/i.test(file.name)) {
        const p = await readPack(bytes);
        if (!p.algorithms.length) throw new Error('The pack contains no .FLM flash algorithms.');
        setPack({ ...p, fileName: file.name });
        setFlm(null);
        setPackDevice('');
        setPackAlgo(p.algorithms[0]);
        if (!p.devices.length) await choosePackAlgo(p, p.algorithms[0]);
      } else {
        setPack(null);
        const f = parseFlm(bytes);
        setFlm(f);
        setBinBase(h8(f.devAddr));
      }
      if (persist) {
        const kind = /\.(pack|zip)$/i.test(file.name) ? 'pack' : 'flm';
        if (await packStore.save(kind, file.name, bytes)) {
          setSavedAlgos((a) => (a.some((x) => x.kind === kind && x.name === file.name) ? a : [...a, { kind, name: file.name }]));
        }
      }
    }
  };

  const choosePackAlgo = async (p, path, algoInfo) => {
    const f = parseFlm(await p.load(path));
    setFlm(f);
    setPackAlgo(path);
    setBinBase(h8(f.devAddr));
    if (algoInfo?.ramStart) setRamBase(h8(algoInfo.ramStart));
    if (algoInfo?.ramSize) setRamSize(`0x${algoInfo.ramSize.toString(16).toUpperCase()}`);
  };

  const onPackDevice = async (name) => {
    setPackDevice(name);
    const dev = pack.devices.find((d) => d.name === name);
    const algo = dev?.algorithms.find((a) => a.default) || dev?.algorithms[0];
    if (!algo) { setError(`${name} lists no flash algorithm.`); return; }
    try { await choosePackAlgo(pack, algo.path, algo); } catch (err) { setError(err.message); }
  };

  const onImageFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setVerifyResult(null);
    setFlashResult('');
    setImage({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  };

  // What the loaded file would put where; a parse error is shown in place of the table.
  let layout = null;
  if (image) {
    try { layout = { segments: loadFirmwareImage(image.name, image.bytes, parseHex(binBase)) }; }
    catch (e) { layout = { error: `${image.name}: ${e.message}` }; }
  }

  const doVerify = () => guard('verify', async () => {
    const segments = loadFirmwareImage(image.name, image.bytes, parseHex(binBase));
    setVerifyResult(null);
    setFlashProgress({ phase: 'verify', frac: 0 });
    try {
      setVerifyResult(await client.verifyImage(segments, (frac) => setFlashProgress({ phase: 'verify', frac })));
    } finally {
      setFlashProgress(null);
    }
  });

  // Flashing and erasing reset the core, which drops the RTT and SWO sessions.
  const endStreams = () => { setRtt(null); setSwo(null); };

  const doFlash = () => guard('flash', async () => {
    if (!flm || !image) throw new Error('Load a flash algorithm and a firmware file first.');
    const segments = loadFirmwareImage(image.name, image.bytes, parseHex(binBase));
    if (image.bytes[0] === 0x7f && image.bytes[1] === 0x45 && image.bytes[2] === 0x4c && image.bytes[3] === 0x46) {
      try { onSymbols?.(image.bytes, image.name); } catch (e) { /* no symbol table: addresses stay numeric */ }
    }
    const total = segments.reduce((n, s) => n + s.data.length, 0);
    const ranges = segments.map((s) => `${h8(s.addr)}-${h8(s.addr + s.data.length - 1)}`).join(', ');
    if (!confirmAction(`Program ${image.name} (${total} bytes at ${ranges}) into ${flm.name}?\n\n${chipErase ? 'The WHOLE chip is erased first.' : 'Only the sectors the image touches are erased.'}`)) return;
    setFlashResult('');
    setVerifyResult(null);
    endStreams();
    setFlashProgress({ phase: 'load', frac: 0 });
    try {
      const r = await client.flash(flm, segments, {
        ramBase: parseHex(ramBase),
        ramSize: parseNum(ramSize),
        chipErase,
        verify,
        run: runAfter,
        onProgress: (phase, frac) => setFlashProgress({ phase, frac })
      });
      setTargetState(client.targetState);
      setFlashResult(`Done: erased ${chipErase ? 'chip' : `${r.sectors} sector(s)`}, wrote ${r.pages} page(s)${verify ? ', verified' : ''}${runAfter ? ', target running.' : '.'}`);
    } finally {
      setFlashProgress(null);
      setTargetState(client.targetState);
    }
  });

  const doMassErase = () => guard('mass-erase', async () => {
    if (!flm) throw new Error('Load a flash algorithm first: mass erase uses its EraseChip().');
    if (!confirmAction(`MASS ERASE the whole ${flm.name} (${flm.devSize / 1024} KB)?\n\nThe core is reset and halted first. All firmware on the chip is lost.`)) return;
    setFlashResult('');
    endStreams();
    setFlashProgress({ phase: 'erase', frac: 0 });
    try {
      await client.massErase(flm, { ramBase: parseHex(ramBase), ramSize: parseNum(ramSize), onProgress: (phase, frac) => setFlashProgress({ phase, frac }) });
      setFlashResult('Done: the whole chip is erased.');
    } finally {
      setFlashProgress(null);
      setTargetState(client.targetState);
    }
  });

  const doNrfUnlock = () => guard('unlock', async () => {
    if (!confirmAction('Unlock an nRF52 by ERASEALL through its CTRL-AP?\n\nThis wipes ALL flash, UICR and RAM of the chip. It is the only way into a read-protected nRF52.')) return;
    endStreams();
    await client.nrf52Unlock();
    setTargetState(client.targetState);
    setFlashResult('Done: nRF52 erased through the CTRL-AP and reset.');
  });

  const addBpSymbol = () => guard('bp', async () => { await client.breakAtSymbol(bpSymbol.trim()); setUnits(await client.ensureDebugUnits()); setBpTick((t) => t + 1); });

  const initUnits = () => guard('bp', async () => setUnits(await client.ensureDebugUnits()));
  const addBp = () => guard('bp', async () => { await client.setBreakpoint(resolveAddress(bpAddr, client.symbols)); setUnits(await client.ensureDebugUnits()); setBpTick((t) => t + 1); });
  const removeBp = (a) => guard('bp', async () => { await client.clearBreakpoint(a); setBpTick((t) => t + 1); });
  const addWp = () => guard('bp', async () => { await client.setWatchpoint(parseHex(wpAddr), { size: Number(wpSize), access: wpAccess }); setUnits(await client.ensureDebugUnits()); setBpTick((t) => t + 1); });
  const removeWp = (a) => guard('bp', async () => { await client.clearWatchpoint(a); setBpTick((t) => t + 1); });

  const doDump = () => guard('dump', async () => {
    const addr = parseHex(dumpAddr);
    const len = parseNum(dumpLen);
    if (len <= 0 || len > 16 * 1024 * 1024) throw new Error('Dump between 1 byte and 16 MB.');
    setDumpProgress(0);
    try {
      const data = await client.dump(addr, len, setDumpProgress);
      const url = URL.createObjectURL(new Blob([data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `dump-${h8(addr)}-${len}.bin`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDumpProgress(null);
    }
  });

  const caps = client.probe?.capabilities;
  const log = rttLogs[rttChannel] || '';
  const why = sample ? SAMPLE_REASON : undefined;
  const term = 'h-40 overflow-auto whitespace-pre-wrap break-all rounded border border-slate-700 bg-slate-950 p-2 text-emerald-200';

  return (
    <section aria-label="Debug console" className="flex min-w-0 flex-col">
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Debug console" />
      <div className="p-2">
        {tab === 'rtt' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={LABEL}>Search RAM</span>
              <input aria-label="RTT search start" value={rttStart} onChange={(e) => setRttStart(e.target.value)} className={`${input} w-28`} />
              <span className={note}>size</span>
              <input aria-label="RTT search size" value={rttSize} onChange={(e) => setRttSize(e.target.value)} className={`${input} w-16`} />
              <span className={note}>or block at</span>
              <input aria-label="RTT control block address" value={rttAddr} onChange={(e) => setRttAddr(e.target.value)} placeholder="auto" className={`${input} w-28`} />
              {!rtt || sample ? (
                <button onClick={startRtt} disabled={sample} title={why} className={BTN_GO}><Play className="h-3.5 w-3.5" /> Start RTT</button>
              ) : (
                <button onClick={() => setRtt(null)} className={btn}><Square className="h-3.5 w-3.5" /> Stop</button>
              )}
              {scanProgress > 0 && scanProgress < 1 && !rtt && <span className={note}>scanning {Math.round(scanProgress * 100)}%</span>}
            </div>
            {rtt ? (
              <>
                <div className="flex flex-wrap items-center gap-1">
                  <span className={note}>Control block {h8(rtt.address)}{sample ? ' (sample lines)' : ''}</span>
                  {rtt.up.map((c) => (
                    <button key={c.index} onClick={() => setRttChannel(c.index)} className={`rounded border px-2 py-0.5 ${rttChannel === c.index ? 'border-violet-400 text-violet-200' : 'border-slate-700 text-slate-300'}`}>
                      {c.index}: {c.name || 'unnamed'} ({c.size} B)
                    </button>
                  ))}
                  <button onClick={() => setRttLogs((p) => ({ ...p, [rttChannel]: '' }))} className={`${btn} ml-auto`}><Trash2 className="h-3 w-3" /> Clear</button>
                </div>
                <pre data-rtt-log className={term}>{log || '(waiting for output)'}</pre>
                {rtt.down.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="RTT input" value={rttInput} disabled={sample} onChange={(e) => setRttInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendRtt()} placeholder={sample ? why : `send to down channel ${rtt.down[0].index}${rtt.down[0].name ? ` (${rtt.down[0].name})` : ''}`} className={`${input} min-w-0 flex-1`} />
                    <select aria-label="Line ending" value={rttEol} onChange={(e) => setRttEol(e.target.value)} className={input}>
                      <option value={'\n'}>LF</option><option value={'\r\n'}>CRLF</option><option value={'\r'}>CR</option><option value="">none</option>
                    </select>
                    <button onClick={sendRtt} disabled={sample} title={why} className={btn}><Send className="h-3.5 w-3.5" /> Send</button>
                  </div>
                )}
              </>
            ) : <p className={note}>SEGGER RTT: printf-style output and input through debug memory reads, with no UART or SWO pin. The firmware must include RTT (SEGGER_RTT.c, or rtt-target / defmt-rtt in Rust). Start it while the core runs.</p>}
          </div>
        )}

        {tab === 'swo' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={LABEL}>Core clock Hz</span>
              <input aria-label="Core clock in Hz" value={cpuHz} onChange={(e) => setCpuHz(e.target.value)} className={`${input} w-28`} />
              <span className={LABEL}>SWO baud</span>
              <input aria-label="SWO baud" value={swoBaud} onChange={(e) => setSwoBaud(e.target.value)} className={`${input} w-24`} />
              <label className="flex items-center gap-1 text-slate-200"><input type="checkbox" checked={stm32} onChange={(e) => setStm32(e.target.checked)} className="accent-violet-500" /> STM32: enable TRACESWO pin</label>
              {!swo ? (
                <button onClick={startSwo} disabled={sample} title={why} className={BTN_GO}><Play className="h-3.5 w-3.5" /> Start SWO</button>
              ) : (
                <button onClick={stopSwo} className={btn}><Square className="h-3.5 w-3.5" /> Stop</button>
              )}
            </div>
            {caps && !caps.swoUart && <p className="text-amber-300">{client.info?.probe || 'This probe'} does not report SWO UART support.</p>}
            {swo && <p className={note}>Probe at {swo.baud} baud, TPIU prescaler {swo.prescaler}; {swoStats.packets} stimulus writes, {swoStats.overflows} overflows, {swoStats.other} other packets</p>}
            {Object.keys(swoText).length === 0 && <p className={note}>{swo ? 'Waiting for ITM data. If nothing arrives, check the core clock: the baud rate is derived from it.' : 'ITM stimulus output over the SWO pin. Needs a Cortex-M3/M4/M7/M33, the SWO pin wired to the probe, and a probe that captures SWO in UART mode.'}</p>}
            {Object.entries(swoText).map(([port, text]) => (
              <div key={port}>
                <div className={LABEL}>Stimulus port {port}{sample ? ' (sample)' : ''}</div>
                <pre className={term}>{text}</pre>
              </div>
            ))}
          </div>
        )}

        {tab === 'flash' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={LABEL}>1. Algorithm</span>
              <button onClick={() => algoInput.current?.click()} className={btn}><Upload className="h-3.5 w-3.5" /> Open .pack / .FLM</button>
              <input ref={algoInput} data-dap-algo type="file" accept=".pack,.zip,.flm,.FLM" className="hidden" onChange={onAlgoFile} />
              {savedAlgos.length > 0 && (
                <select aria-label="Saved algorithms" value="" onChange={(e) => loadSavedAlgo(e.target.value)} className={input}>
                  <option value="">saved in this browser ({savedAlgos.length})</option>
                  {savedAlgos.map((a) => <option key={`${a.kind}:${a.name}`} value={`${a.kind}:${a.name}`}>{a.name}</option>)}
                </select>
              )}
              {pack && pack.devices.length > 0 && (
                <select aria-label="Device" value={packDevice} onChange={(e) => onPackDevice(e.target.value)} className={input}>
                  <option value="">choose device ({pack.devices.length})</option>
                  {pack.devices.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                </select>
              )}
              {pack && (
                <select aria-label="Flash algorithm" value={packAlgo} onChange={(e) => choosePackAlgo(pack, e.target.value).catch((err) => setError(err.message))} className={input}>
                  {pack.algorithms.map((a) => <option key={a} value={a}>{a.split('/').pop()}</option>)}
                </select>
              )}
              <span className={note}>RAM</span>
              <input aria-label="Algorithm RAM address" value={ramBase} onChange={(e) => setRamBase(e.target.value)} className={`${input} w-28`} />
              <span className={note}>size</span>
              <input aria-label="Algorithm RAM size" value={ramSize} onChange={(e) => setRamSize(e.target.value)} className={`${input} w-20`} />
            </div>
            {flm && (
              <p className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100">
                <span className="font-bold text-violet-300">{flm.name}</span>: {h8(flm.devAddr)} to {h8(flm.devAddr + flm.devSize - 1)} ({flm.devSize / 1024} KB), page {flm.pageSize} B, {flmSectors(flm).length} sectors, erased value 0x{flm.emptyValue.toString(16).toUpperCase()}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className={LABEL}>2. Firmware</span>
              <button onClick={() => imageInput.current?.click()} className={btn}><Upload className="h-3.5 w-3.5" /> Open .bin / .hex / .elf</button>
              <input ref={imageInput} data-dap-image type="file" accept=".bin,.hex,.ihx,.elf,.axf,.out" className="hidden" onChange={onImageFile} />
              {image && <span className="text-slate-100">{image.name} ({image.bytes.length} B)</span>}
              {image && !/\.(hex|ihx|elf|axf|out)$/i.test(image.name) && (
                <>
                  <span className={note}>load at</span>
                  <input aria-label="Load address" value={binBase} onChange={(e) => setBinBase(e.target.value)} className={`${input} w-28`} />
                </>
              )}
            </div>
            {layout?.error && <p role="alert" className="text-rose-300">{layout.error}</p>}
            {layout?.segments && (
              <table className="w-full max-w-md border-collapse">
                <thead><tr><th className={TH}>Segment</th><th className={TH}>Start</th><th className={TH}>End</th><th className={TH}>Bytes</th></tr></thead>
                <tbody>
                  {layout.segments.map((g, i) => (
                    <tr key={g.addr} className="border-b border-slate-800 text-slate-100"><td className="px-2">{i}</td><td className="px-2 text-violet-300">{h8(g.addr)}</td><td className="px-2">{h8(g.addr + g.data.length - 1)}</td><td className="px-2">{g.data.length}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex flex-wrap items-center gap-3 text-slate-200">
              <span className={LABEL}>3. Program</span>
              <label className="flex items-center gap-1"><input type="checkbox" checked={chipErase} onChange={(e) => setChipErase(e.target.checked)} className="accent-rose-500" /> erase whole chip</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} className="accent-violet-500" /> verify</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={runAfter} onChange={(e) => setRunAfter(e.target.checked)} className="accent-violet-500" /> reset and run after</label>
              <button onClick={doFlash} disabled={sample || !flm || !image || !!layout?.error || !!flashProgress} title={why} className={BTN_GO}><HardDrive className="h-3.5 w-3.5" /> Program flash</button>
              <button onClick={doVerify} disabled={sample || !layout?.segments || !!flashProgress} title={why || 'Compare the target with the file; nothing is erased or written'} className={btn}>Verify only</button>
              <button onClick={doMassErase} disabled={sample || !flm || !!flashProgress} title={why || "Run the loaded algorithm's EraseChip() and nothing else"} className={BTN_DANGER}>Mass erase</button>
              <button onClick={doNrfUnlock} disabled={sample || !!flashProgress} title={why || 'nRF52 only: ERASEALL through the CTRL-AP (access port 1)'} className={BTN_DANGER}>Unlock nRF52</button>
            </div>
            {sample && <p className="text-amber-300">{SAMPLE_REASON} You can open files to see their layout; programming stays off.</p>}
            {flashProgress && (
              <div className="flex items-center gap-2">
                <span className="w-16 uppercase text-slate-200">{flashProgress.phase}</span>
                <div role="progressbar" aria-label="Flash progress" aria-valuenow={Math.round(flashProgress.frac * 100)} className="h-2 flex-1 rounded bg-slate-800"><div className="h-2 rounded bg-violet-400" style={{ width: `${Math.round(flashProgress.frac * 100)}%` }} /></div>
                <span className="w-10 text-right tabular-nums text-slate-200">{Math.round(flashProgress.frac * 100)}%</span>
              </div>
            )}
            {flashResult && <p className="font-bold text-emerald-300">{flashResult}</p>}
            {verifyResult && (verifyResult.mismatches
              ? <p role="alert" className="font-bold text-rose-300">{verifyResult.mismatches} of {verifyResult.bytes} bytes differ. First at {h8(verifyResult.first.addr)}: file 0x{verifyResult.first.expected.toString(16)}, target 0x{verifyResult.first.actual.toString(16)}.</p>
              : <p className="font-bold text-emerald-300">Verified: all {verifyResult.bytes} bytes match the file.</p>)}
            {!flm && !image && <p className={note}>Flash is programmed with the chip vendor&apos;s CMSIS-Pack algorithm, which runs from target RAM. Open the .pack (keil.arm.com/packs) or a single .FLM, then the firmware.</p>}
          </div>
        )}

        {tab === 'bp' && (
          <div className="flex flex-col gap-2">
            {!units ? (
              <button onClick={initUnits} className={`${BTN_GO} self-start`}>Enable breakpoint units</button>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={LABEL}>Break at</span>
                  <input aria-label="Breakpoint address" value={bpAddr} onChange={(e) => setBpAddr(e.target.value)} className={`${input} w-28`} />
                  <button onClick={addBp} disabled={sample} title={why} className={btn}>Add</button>
                  <span className={note}>or symbol</span>
                  <input aria-label="Breakpoint symbol" value={bpSymbol} onChange={(e) => setBpSymbol(e.target.value)} list="elf-symbols" placeholder={client.symbols ? 'main' : 'load an ELF first'} disabled={!client.symbols || sample} className={`${input} w-32`} />
                  <datalist id="elf-symbols">{(client.symbols || []).filter((x) => x.func).slice(0, 5000).map((x) => <option key={x.name + x.addr} value={x.name} />)}</datalist>
                  <button onClick={addBpSymbol} disabled={sample || !client.symbols || !bpSymbol.trim()} title={why} className={btn}>Break at symbol</button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={LABEL}>Watch</span>
                  <input aria-label="Watchpoint address" value={wpAddr} onChange={(e) => setWpAddr(e.target.value)} className={`${input} w-28`} />
                  <select aria-label="Watchpoint size" value={wpSize} onChange={(e) => setWpSize(e.target.value)} className={input}>
                    <option value={1}>1 byte</option><option value={2}>2 bytes</option><option value={4}>4 bytes</option>
                  </select>
                  <select aria-label="Watchpoint access" value={wpAccess} onChange={(e) => setWpAccess(e.target.value)} className={input}>
                    <option value="write">on write</option><option value="read">on read</option><option value="readwrite">on read/write</option>
                  </select>
                  <button onClick={addWp} disabled={sample} title={why} className={btn}>Add</button>
                </div>
                <table className="w-full border-collapse">
                  <thead><tr>{['Kind', 'Address', 'Condition', 'Symbol', ''].map((c) => <th key={c} className={TH}>{c}</th>)}</tr></thead>
                  <tbody>
                    {(client.breakpoints?.active || []).map((a) => (
                      <tr key={`b${a}`} className="border-b border-slate-800 text-slate-100"><td className="px-2 py-0.5 font-bold text-rose-300">break</td><td className="px-2">{h8(a)}</td><td className="px-2">on fetch</td><td className="px-2 text-emerald-300">{client.symbolFor(a)}</td>
                        <td className="px-2 text-right"><button onClick={() => removeBp(a)} disabled={sample} aria-label={`Remove breakpoint ${h8(a)}`} className="text-slate-300 hover:text-rose-300 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button></td></tr>
                    ))}
                    {(client.watchpoints?.active || []).map((w) => (
                      <tr key={`w${w.addr}`} className="border-b border-slate-800 text-slate-100"><td className="px-2 py-0.5 font-bold text-amber-300">watch</td><td className="px-2">{h8(w.addr)}</td><td className="px-2">{w.size} B on {w.access}</td><td className="px-2 text-emerald-300">{client.symbolFor(w.addr)}</td>
                        <td className="px-2 text-right"><button onClick={() => removeWp(w.addr)} disabled={sample} aria-label={`Remove watchpoint ${h8(w.addr)}`} className="text-slate-300 hover:text-rose-300 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button></td></tr>
                    ))}
                  </tbody>
                </table>
                <p className={note}>{units.breakpoints} breakpoint and {units.watchpoints} watchpoint comparators.{targetState === 'halted' ? ' Resume steps over a breakpoint at the current PC before running.' : ''}</p>
              </>
            )}
          </div>
        )}

        {tab === 'dump' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={LABEL}>From</span>
              <input aria-label="Dump start address" value={dumpAddr} onChange={(e) => setDumpAddr(e.target.value)} className={`${input} w-28`} />
              <span className={LABEL}>Length</span>
              <input aria-label="Dump length" value={dumpLen} onChange={(e) => setDumpLen(e.target.value)} className={`${input} w-24`} />
              <button onClick={doDump} disabled={sample || dumpProgress !== null} title={why} className={BTN_GO}><Download className="h-3.5 w-3.5" /> Dump to file</button>
              {dumpProgress !== null && <span className="text-slate-200">{Math.round(dumpProgress * 100)}%</span>}
            </div>
            <p className={note}>Saves a range of target memory (flash, RAM or peripherals) to a .bin file, up to 16 MB. Read-protected chips return errors or zeros.</p>
          </div>
        )}

        {tab === 'log' && (
          <pre className={term}>{sample ? 'Sample target: no probe, so there is no probe log.' : logLines.join('\n') || '(no probe messages yet)'}</pre>
        )}
      </div>
    </section>
  );
}
