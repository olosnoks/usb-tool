import React, { useState, useEffect, useRef } from 'react';
import { Bug, Cpu, Usb, Play, Pause, RotateCcw, CornerDownRight, FileCode, Unplug, FlaskConical, AlertTriangle } from 'lucide-react';
import { CmsisDapClient } from '../../utils/cmsisDapDriver';
import { readBytes, resolveAddress, parseHex32, formatWatch, WATCH_TYPES } from '../../utils/cortexDebug';
import { useSessionError } from '../../utils/sessionLog';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  createSampleClient, sampleWords, SAMPLE_INFO, SAMPLE_REGISTERS, SAMPLE_WATCHES, SAMPLE_SVD
} from '../../data/samples/cmsis-dapSample';
import DebugFeaturesPanel from './cmsis/DebugFeaturesPanel';
import PeripheralsPanel from './cmsis/PeripheralsPanel';
import { Tabs, TargetCard, CoreRegisters, MemoryView, WatchView, FaultView } from './cmsis/views';
import { h8, FIELD, SAMPLE_REASON } from './cmsis/ui';

const DATA_TABS = [['memory', 'Memory'], ['periph', 'Peripherals'], ['watch', 'Watch'], ['fault', 'Fault analyzer']];
const PAGE_WORDS = 64;

/** Header lamp for the debugger's state. Sample data never reads as connected. */
export function dapLamp({ sample, unplugged, busy, connected, targetState, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (busy === 'connect') return { state: 'busy', label: 'Attaching' };
  if (unplugged) return { state: 'offline', label: 'Probe unplugged' };
  if (!connected) return error ? { state: 'error', label: 'Attach failed' } : { state: 'idle', label: 'No probe' };
  return targetState === 'halted' ? { state: 'busy', label: 'Halted' } : { state: 'ready', label: 'Running' };
}

/** Call `onGone` when the browser reports that this probe was unplugged. Returns the remover. */
export function watchUnplug(transport, onGone, nav = typeof navigator !== 'undefined' ? navigator : null) {
  const bus = transport?.kind === 'hid' ? nav?.hid : nav?.usb;
  if (!bus?.addEventListener || !transport?.device) return () => {};
  const listener = (e) => { if (e.device === transport.device) onGone(); };
  bus.addEventListener('disconnect', listener);
  return () => bus.removeEventListener('disconnect', listener);
}

/** Wait for a background poll (RTT, SWO, state) to finish so a click is never dropped. */
export async function claimProbe(busyRef, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (busyRef.current) {
    if (Date.now() > deadline) throw new Error('The probe is still busy with the previous command.');
    await new Promise((r) => setTimeout(r, 5));
  }
  busyRef.current = true;
}

const sampleMemory = (address) => sampleWords(address, PAGE_WORDS).map((value, i) => ({ address: address + i * 4, value }));
const sampleWatchList = () => SAMPLE_WATCHES.map((w, i) => ({ ...w, id: i + 1 }));
function sampleWatchValues(client) {
  return Object.fromEntries(sampleWatchList().map((w) => {
    const address = client.symbolAddress(w.expr);
    const word = sampleWords(address & ~3, 1)[0] >>> ((address & 3) * 8);
    return [w.id, { address, ...formatWatch([0, 8, 16, 24].map((s) => (word >>> s) & 0xff).slice(0, WATCH_TYPES[w.type]), w.type) }];
  }));
}
const sampleRegisterValues = () => Object.fromEntries(
  [0x40020000, 0x40020010, 0x40020014, 0x40000000, 0x40000024, 0x4000002c, 0x40004400, 0x40004408, 0x4000440c].map((a) => [a, sampleWords(a, 1)[0]])
);

/** State a fresh view starts from: empty, or the sample snapshot. */
function initialView(sample) {
  if (!sample) return { regs: { cur: [], prev: [] }, mem: { words: [], prev: [] }, address: '0x20000000', watches: [], values: {} };
  return {
    regs: { cur: SAMPLE_REGISTERS, prev: [] },
    mem: { words: sampleMemory(0x20000000), prev: [] },
    address: '0x20000000',
    watches: sampleWatchList(),
    values: sampleWatchValues(sample)
  };
}

export default function CmsisDapDebugger({ initialSample = false }) {
  const [log, setLog] = useState([]);
  const [hardware] = useState(() => new CmsisDapClient((m) => setLog((l) => [...l.slice(-199), m])));
  const [sample, setSample] = useState(() => (initialSample ? createSampleClient() : null));
  const [start] = useState(() => initialView(sample));
  const client = sample || hardware;

  const [isConnected, setIsConnected] = useState(false);
  const [unplugged, setUnplugged] = useState(false);
  const [targetState, setTargetState] = useState(sample ? 'halted' : 'disconnected'); // 'running' | 'halted'
  const [regs, setRegs] = useState(start.regs);
  const [mem, setMem] = useState(start.mem);
  const [memAddress, setMemAddress] = useState(start.address);
  const [write, setWrite] = useState({ address: '0x20000000', value: '0x12345678' });
  const [watches, setWatches] = useState(start.watches);
  const [watchValues, setWatchValues] = useState(start.values);
  const [live, setLive] = useState(false);
  const [fault, setFault] = useState(null);
  const [dataTab, setDataTab] = useState('memory');
  const [pack, setPack] = useState(null);

  const [underReset, setUnderReset] = useState(false);
  const [clockHz, setClockHz] = useState(1_000_000);
  const [symbolInfo, setSymbolInfo] = useState(null); // { name, count } of the loaded ELF
  const elfRef = useRef(null);
  const [error, setError] = useSessionError('CMSIS-DAP');
  const [busy, setBusy] = useState('');
  const busyRef = useRef(false);   // the probe is in use (user action or background poll)
  const actionRef = useRef(false); // a user action is running or waiting
  const watchRef = useRef(watches);
  watchRef.current = watches;
  const addressRef = useRef(memAddress);
  addressRef.current = memAddress;
  const nextWatchId = useRef(100);

  const active = isConnected || !!sample;

  // Run one probe action at a time and show failures inline.
  const guard = async (label, fn) => {
    if (actionRef.current) return undefined;
    actionRef.current = true;
    setBusy(label);
    setError('');
    try {
      await claimProbe(busyRef);
      try {
        return await fn();
      } finally {
        busyRef.current = false;
      }
    } catch (err) {
      setError(err.message);
      return undefined;
    } finally {
      actionRef.current = false;
      setBusy('');
    }
  };

  const showRegs = (next) => setRegs((r) => ({ cur: next, prev: r.cur }));

  const readMemoryNow = async (address) => {
    const addr = (address ?? resolveAddress(addressRef.current, client.symbols)) & ~3;
    const words = await client.readMemory(addr >>> 0, PAGE_WORDS);
    setMem((m) => ({ words, prev: m.words }));
  };

  const readWatchesNow = async (list = watchRef.current) => {
    const next = {};
    for (const w of list) {
      try {
        const address = resolveAddress(w.expr, client.symbols);
        next[w.id] = { address, ...formatWatch(await readBytes(client.target, address, WATCH_TYPES[w.type]), w.type) };
      } catch (e) {
        next[w.id] = { error: e.message };
      }
    }
    setWatchValues((old) => Object.fromEntries(Object.entries(next).map(([id, v]) => [id, { ...v, changed: old[id]?.value !== undefined && old[id].value !== v.value }])));
  };

  // Everything on screen that a halt or step changes.
  const refreshViews = async () => {
    setFault(null);
    await readWatchesNow();
    await readMemoryNow();
  };

  const clearSession = () => {
    const empty = initialView(null);
    setRegs(empty.regs);
    setMem(empty.mem);
    setWatchValues({});
    setFault(null);
    setLive(false);
    setTargetState('disconnected');
  };

  const handleConnectHardware = (kind) => guard('connect', async () => {
    setUnplugged(false);
    await hardware.connectHardware({ kind, underReset, clockHz });
    setIsConnected(true);
    setTargetState(hardware.targetState);
    setRegs({ cur: [], prev: [] });
    if (hardware.targetState === 'halted') showRegs(await hardware.readRegisters());
    try {
      await readWatchesNow();
      await readMemoryNow();
    } catch (e) { setError(`Connected, but reading ${addressRef.current} failed: ${e.message}`); }
  });

  const handleDisconnect = async () => {
    await hardware.disconnect();
    setIsConnected(false);
    clearSession();
  };

  const loadSample = () => {
    const s = createSampleClient();
    const view = initialView(s);
    setError('');
    setUnplugged(false);
    setSample(s);
    setRegs(view.regs);
    setMem(view.mem);
    setMemAddress(view.address);
    setWatches(view.watches);
    setWatchValues(view.values);
    setFault(null);
    setTargetState('halted');
  };

  const leaveSample = () => {
    setSample(null);
    setError('');
    setWatches([]);
    clearSession();
  };

  // Release the probe when the tool closes or the host switches tabs.
  useEffect(() => () => { hardware.disconnect().catch(() => {}); }, []);

  useEffect(() => {
    if (!isConnected) return undefined;
    return watchUnplug(hardware.probe?.transport, () => {
      setUnplugged(true);
      setError('The probe was unplugged.');
      setIsConnected(false);
      clearSession();
      hardware.disconnect().catch(() => {});
    });
  }, [isConnected]);

  const loadSymbols = (bytes, name) => {
    const count = client.loadSymbols(bytes, name);
    setSymbolInfo({ name, count });
    return count;
  };

  const onElfFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const count = loadSymbols(new Uint8Array(await file.arrayBuffer()), file.name);
      if (!count) setError(`${file.name} has no function or object symbols (stripped?). Addresses stay numeric.`);
      else await guard('symbols', () => readWatchesNow());
    } catch (err) {
      setError(`Could not read symbols from ${file.name}: ${err.message}`);
    }
  };

  const handleHalt = () => guard('halt', async () => {
    showRegs(await hardware.halt());
    setTargetState('halted');
    await refreshViews();
  });

  const handleResume = () => guard('resume', async () => {
    await hardware.resume();
    setTargetState('running');
    setFault(null);
  });

  const handleStep = () => guard('step', async () => {
    showRegs(await hardware.step());
    setTargetState('halted');
    await refreshViews();
  });

  const handleReset = (halt) => guard('reset', async () => {
    const next = await hardware.reset({ halt });
    setTargetState(hardware.targetState);
    setFault(null);
    if (next) {
      showRegs(next);
      await refreshViews();
    }
  });

  const handleReadMemory = () => guard('read', () => readMemoryNow());
  const handlePage = (delta) => guard('read', async () => {
    const addr = (mem.words[0].address + delta) >>> 0;
    await readMemoryNow(addr);
    setMemAddress(h8(addr));
  });

  const handleWriteMemory = () => guard('write', async () => {
    const address = resolveAddress(write.address, client.symbols);
    const value = parseHex32(write.value);
    const back = await hardware.writeMemoryWord(address, value);
    if (back !== value) setError(`Wrote ${h8(value)} but read back ${h8(back)}: read-only memory, flash, or a peripheral register.`);
    await readMemoryNow();
  });

  const handleWriteRegister = (index, text) => guard('write-reg', async () => {
    await hardware.writeRegister(index, parseHex32(text));
    showRegs(await hardware.readRegisters());
  });

  const addWatch = (expr, type) => {
    const item = { id: nextWatchId.current++, expr, type };
    const list = [...watches, item];
    setWatches(list);
    guard('watch', () => readWatchesNow(list));
  };
  const removeWatch = (id) => setWatches((l) => l.filter((w) => w.id !== id));

  const analyzeFault = () => guard('fault', async () => setFault(await client.readFaultReport(regs.cur)));

  // While a real core runs, notice when it halts by itself (breakpoint, fault).
  useEffect(() => {
    if (!isConnected || targetState !== 'running') return undefined;
    let ticks = 0;
    const t = setInterval(async () => {
      if (busyRef.current || actionRef.current) return;
      busyRef.current = true;
      try {
        if ((await hardware.pollState()) === 'halted') {
          setTargetState('halted');
          showRegs(await hardware.readRegisters());
          await refreshViews();
        } else if (live && ++ticks % 2 === 0) {
          await readWatchesNow();
        }
      } catch (e) {
        if (hardware.connected) setError(`Lost the target: ${e.message}`);
      } finally {
        busyRef.current = false;
      }
    }, 250);
    return () => clearInterval(t);
  }, [isConnected, targetState, live]);

  const halted = targetState === 'halted';
  const off = !!sample || !!busy;
  const reason = sample ? SAMPLE_REASON : undefined;
  const info = sample ? SAMPLE_INFO : hardware.info;
  const pc = regs.cur[15];
  const symbolFor = (a) => client.symbolFor(a);
  const symbols = sample ? { name: 'sample.elf', count: client.symbols.length } : symbolInfo;

  const actions = sample ? (
    <ToolbarButton variant="primary" label="Leave sample" onClick={leaveSample} />
  ) : isConnected ? (
    <ToolbarButton icon={Unplug} label="Disconnect" variant="danger" onClick={handleDisconnect} />
  ) : (
    <>
      <ToolbarButton variant="primary" icon={Usb} label={busy === 'connect' ? 'Attaching...' : 'Connect probe'} onClick={() => handleConnectHardware('usb')} disabled={!!busy} title="CMSIS-DAP v2 over WebUSB: Raspberry Pi Debug Probe, recent DAPLink" />
      <ToolbarButton icon={Cpu} label="HID probe" onClick={() => handleConnectHardware('hid')} disabled={!!busy} title="CMSIS-DAP v1 over WebHID: older DAPLink firmware, micro:bit v1" />
      <ToolbarButton icon={FlaskConical} label="Load sample target" onClick={loadSample} disabled={!!busy} />
    </>
  );

  const toolbar = (
    <Toolbar>
      {active ? (
        <>
          <ToolbarButton icon={Pause} label="Halt" variant={!sample && !halted ? 'primary' : 'ghost'} onClick={handleHalt} disabled={off || halted} title={reason} />
          <ToolbarButton icon={Play} label="Resume" variant={!sample && halted ? 'primary' : 'ghost'} onClick={handleResume} disabled={off || !halted} title={reason} />
          <ToolbarButton icon={CornerDownRight} label="Step" onClick={handleStep} disabled={off || !halted} title={reason || 'One instruction, interrupts masked'} />
          <ToolbarSeparator />
          <ToolbarButton icon={RotateCcw} label="Reset + halt" onClick={() => handleReset(true)} disabled={off} title={reason || 'System reset (AIRCR.SYSRESETREQ), halted at the first instruction'} />
          <ToolbarButton label="Reset + run" onClick={() => handleReset(false)} disabled={off} title={reason} />
          <ToolbarSeparator />
          <input ref={elfRef} data-dap-elf type="file" accept=".elf,.axf,.out" className="hidden" onChange={onElfFile} />
          <ToolbarButton icon={FileCode} label={symbols ? `ELF: ${symbols.name} (${symbols.count} symbols)` : 'Load ELF symbols'} onClick={() => elfRef.current?.click()} disabled={!!sample} title={reason || 'Show addresses as main+0x12 and watch variables by name'} />
        </>
      ) : (
        <>
          <label className="flex items-center gap-1.5 text-slate-200">
            SWD clock
            <select value={clockHz} onChange={(e) => setClockHz(Number(e.target.value))} className={FIELD}>
              {[100_000, 500_000, 1_000_000, 4_000_000, 10_000_000].map((hz) => <option key={hz} value={hz}>{hz >= 1e6 ? `${hz / 1e6} MHz` : `${hz / 1e3} kHz`}</option>)}
            </select>
          </label>
          <ToolbarSeparator />
          <label className="flex items-center gap-1.5 text-slate-200" title="Hold nRESET low while attaching, then halt at the reset vector: reaches chips that sleep or remap their SWD pins">
            <input type="checkbox" checked={underReset} onChange={(e) => setUnderReset(e.target.checked)} className="accent-violet-500" /> connect under reset
          </label>
        </>
      )}
    </Toolbar>
  );

  return (
    <ProductShell
      title="CMSIS-DAP Debugger"
      subtitle="Cortex-M over SWD: run control, registers, memory, peripherals, RTT, SWO and flash"
      icon={Bug}
      accent="violet"
      surface="flat"
      brand="DAP-LINK"
      status={dapLamp({ sample: !!sample, unplugged, busy, connected: isConnected, targetState, error })}
      actions={actions}
      toolbar={toolbar}
      footer={active && info ? <><span>{info.core}</span><span>{info.probe}</span><span>{sample ? 'sample snapshot, read only' : info.transport}</span></> : null}
    >
      {sample && <DemoBanner className="shrink-0">A made-up Cortex-M4 halted in its HardFault handler. Hardware actions are disabled.</DemoBanner>}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 p-2 font-bold text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {!active && (
        <EmptyState
          icon={Bug}
          title="No target attached"
          body={(
            <>
              <p>Plug in a CMSIS-DAP probe (Raspberry Pi Debug Probe, DAPLink, micro:bit, MCU-Link, EDBG), wire it to the powered target, then Connect probe. ST-Link and J-Link are not CMSIS-DAP.</p>
              <table className="mx-auto mt-3 border-collapse text-left">
                <thead><tr><th className="border-b border-slate-700 px-3 py-1 text-slate-200">Probe pin</th><th className="border-b border-slate-700 px-3 py-1 text-slate-200">Target pin</th><th className="border-b border-slate-700 px-3 py-1 text-slate-200">Needed for</th></tr></thead>
                <tbody className="text-slate-300">
                  {[['SWDIO', 'SWDIO', 'always'], ['SWCLK', 'SWCLK', 'always'], ['GND', 'GND', 'always'], ['nRESET', 'NRST / RUN', 'connect under reset'], ['SWO', 'TRACESWO', 'SWO trace only']].map((r) => (
                    <tr key={r[0]} className="border-b border-slate-800">{r.map((c, i) => <td key={i} className="px-3 py-0.5">{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        />
      )}

      {active && info && (
        <div className="grid shrink-0 gap-px overflow-hidden rounded-lg border border-slate-700 bg-slate-700 @lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col bg-slate-950">
            <TargetCard info={info} state={targetState} pc={pc} pcSymbol={pc === undefined ? '' : symbolFor(pc)} />
            <CoreRegisters registers={regs.cur} previous={regs.prev} halted={halted} editable={halted && !sample && !busy} symbolFor={symbolFor} onWrite={handleWriteRegister} />
          </div>
          <div className="flex min-w-0 flex-col gap-px bg-slate-700">
            <section aria-label="Target data" className="min-w-0 bg-slate-950">
              <Tabs tabs={DATA_TABS} value={dataTab} onChange={setDataTab} label="Target data" />
              {dataTab === 'memory' && (
                <MemoryView address={memAddress} onAddress={setMemAddress} onGo={handleReadMemory} onPage={handlePage}
                  words={mem.words} previous={mem.prev} symbolFor={symbolFor} write={write} onWriteChange={setWrite}
                  onWrite={handleWriteMemory} canWrite={!off} writeReason={reason} />
              )}
              {/* Kept mounted so a loaded SVD and its values survive tab switches. */}
              <div className={dataTab === 'periph' ? '' : 'hidden'}>
                <PeripheralsPanel key={sample ? 'sample' : 'hw'} client={client} guard={guard} setError={setError} pack={pack} sample={!!sample}
                  initialSvd={sample ? { text: SAMPLE_SVD, name: 'sample.svd' } : undefined} initialValues={sample ? sampleRegisterValues() : undefined} />
              </div>
              {dataTab === 'watch' && (
                <WatchView items={watches} values={watchValues} onAdd={addWatch} onRemove={removeWatch} onRefresh={() => guard('watch', () => readWatchesNow())}
                  live={live} onLive={setLive} sample={!!sample} />
              )}
              {dataTab === 'fault' && (
                <FaultView report={fault} onAnalyze={analyzeFault} canAnalyze={halted && !busy} halted={halted} symbolFor={symbolFor} />
              )}
            </section>
            <div className="min-w-0 flex-1 bg-slate-950">
              <DebugFeaturesPanel
                key={sample ? 'sample' : 'hw'}
                sample={!!sample}
                client={client}
                guard={guard}
                busyRef={busyRef}
                targetState={targetState}
                setTargetState={setTargetState}
                setError={setError}
                onSymbols={loadSymbols}
                onPack={setPack}
                log={log}
              />
            </div>
          </div>
        </div>
      )}
    </ProductShell>
  );
}
