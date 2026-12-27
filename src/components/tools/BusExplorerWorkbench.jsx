import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Cable, FlaskConical, Play, Plug, Trash2, Unplug, Download } from 'lucide-react';
import { EmptyState, ProductShell, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { BusExplorerClient, I2C_SPEEDS, SPI_MODES, SPI_SPEEDS, identifyI2cDevice } from '../../utils/busExplorerDriver';
import { parseBusScript, scriptWriteRisk } from '../../utils/busExplorerScript';
import { SAMPLE_ADDRESSES, SAMPLE_LOG, createSampleBus } from '../../data/samples/bus-explorerSample';
import { confirmAction, useSessionError } from '../../utils/sessionLog';
import { FIELD, LABEL, TransactionLog, WiringTable, download, hx, logText } from './bus/BusViews';
import I2cWorkspace from './bus/I2cWorkspace';
import SpiWorkspace from './bus/SpiWorkspace';

const LOG_CAP = 500;
export const SAMPLE_REASON = 'Sample device: exit the sample to use hardware.';

/** The status lamp for the current state. SAMPLE wins over everything. */
export function busLamp({ sample, lost, connected, busy, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (lost) return { state: 'offline', label: 'Adapter lost' };
  if (busy) return { state: 'busy', label: busy };
  if (error) return { state: 'error', label: 'Bus error' };
  return connected ? { state: 'ready', label: 'Adapter ready' } : { state: 'offline', label: 'No adapter' };
}

const sampleEntries = () => SAMPLE_LOG.map((e, i) => ({ ...e, n: i + 1 })).reverse();
const sampleIdents = {
  0x68: { name: 'MPU-6050', reg: 0x75, value: 0x68, n: 1 },
  0x76: { name: 'BME280', reg: 0xd0, value: 0x60, n: 1 },
  0x40: { name: 'INA219 (reset config)', reg: 0x00, value: 0x399f, n: 2 }
};

/** initialSample / initialMode / initialAddress / initialTab exist for tests and deep links. */
export default function BusExplorerWorkbench({ initialSample = false, initialMode = 'i2c', initialAddress = 0x68, initialTab = 'registers' }) {
  const [client] = useState(() => new BusExplorerClient(console.log));
  const [connected, setConnected] = useState(false);
  const [sample, setSample] = useState(initialSample);
  const [mode, setMode] = useState(initialMode);
  const [settings, setSettings] = useState(client.settings);
  const [found, setFound] = useState(initialSample ? SAMPLE_ADDRESSES : []);
  const [idents, setIdents] = useState(initialSample ? sampleIdents : {});
  const [scanned, setScanned] = useState(initialSample);
  const [selected, setSelected] = useState(initialSample ? initialAddress : null);
  const [probing, setProbing] = useState(null);
  const [probeIds, setProbeIds] = useState(true);
  const [busy, setBusy] = useState('');
  const [lost, setLost] = useState('');
  const [error, setError] = useSessionError('Bus Explorer');
  const [log, setLog] = useState(initialSample ? sampleEntries : []);
  const [command, setCommand] = useState(initialMode === 'spi' ? '[0x9F r:3]' : '[0xD0 0x75 [0xD1 r]');
  const [logOpen, setLogOpen] = useState(true);
  const seq = useRef(100);
  const lock = useRef(false);
  const ready = connected || sample;

  /** One bus job at a time. Returns false when the job failed. */
  const guard = async (label, fn) => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(label);
    setError('');
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      lock.current = false;
      setBusy('');
    }
  };

  const clearBus = () => { setFound([]); setIdents({}); setScanned(false); setSelected(null); };

  useEffect(() => {
    client.onTransaction = (entry) => {
      seq.current += 1;
      const n = seq.current;
      setLog((list) => [{ ...entry, n }, ...list].slice(0, LOG_CAP));
    };
    client.onLost = (reason) => {
      setConnected(false);
      setSettings({ ...client.settings });
      clearBus();
      setLost(`Connection lost: ${reason}. Plug the Bus Pirate back in and connect again.`);
    };
    return () => {
      client.onTransaction = null;
      client.onLost = null;
      if (client.isConnected) client.disconnect().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const connect = () => guard('Connecting', async () => {
    setLost('');
    await client.connectHardware();
    if (mode === 'spi') await client.setBus('spi');
    setConnected(true);
    clearBus();
    setLog([]);
    setSettings({ ...client.settings });
  });

  const disconnect = () => guard('Disconnecting', async () => {
    await client.disconnect();
    setSettings({ ...client.settings });
    setConnected(false);
    clearBus();
  });

  const toggleSample = () => {
    setError('');
    setLost('');
    if (sample) {
      setSample(false);
      clearBus();
      setLog([]);
      return;
    }
    setSample(true);
    setFound(SAMPLE_ADDRESSES);
    setIdents(sampleIdents);
    setScanned(true);
    setSelected(0x68);
    setLog(sampleEntries());
  };

  const pickMode = (next) => {
    setMode(next);
    setCommand(next === 'spi' ? '[0x9F r:3]' : '[0xD0 0x75 [0xD1 r]');
    if (connected && !sample) guard(`Switching to ${next.toUpperCase()}`, () => client.setBus(next));
  };

  const scan = () => guard('Scanning', async () => {
    let hits;
    let read;
    if (sample) {
      const bus = createSampleBus();
      hits = SAMPLE_ADDRESSES;
      read = bus.read;
      seq.current += 1;
      setLog((list) => [{ ...sampleEntries().at(-1), at: Date.now(), n: seq.current }, ...list].slice(0, LOG_CAP));
    } else {
      try {
        hits = [...await client.scanI2cBus((a) => setProbing(a))];
      } finally {
        setProbing(null);
      }
      read = client.sensorBus().read;
    }
    const names = {};
    if (probeIds) {
      for (const a of hits) {
        const m = await identifyI2cDevice(read, a);
        if (m) names[a] = m;
      }
    }
    setFound(hits);
    setIdents(names);
    setScanned(true);
    setSelected((s) => (hits.includes(s) ? s : hits[0] ?? null));
  });

  const set = (changes) => guard('Applying settings', async () => {
    if (client.busType !== mode) await client.setBus(mode);
    setSettings({ ...await client.configure(changes) });
  });

  const togglePower = () => {
    if (!settings.power && !confirmAction('Turn the Bus Pirate supplies ON?\nBoth the 3V3 and the 5V pins go live. Check which one the target is wired to: 5 V will damage a 3.3 V part.', 'Bus Explorer')) return;
    set({ power: !settings.power });
  };

  const run = (e) => {
    e?.preventDefault();
    if (!connected || sample) return;
    guard('Running command', async () => {
      const ops = parseBusScript(command);
      const risk = scriptWriteRisk(ops, mode);
      if (risk && !confirmAction(`This command does ${risk}. Run it?`, 'Bus Explorer')) return;
      // A register read may have moved the adapter back to I2C behind the SPI view.
      if (client.busType !== mode) await client.setBus(mode);
      await client.runScript(ops);
    });
  };

  const why = sample ? SAMPLE_REASON : connected ? undefined : 'Connect a Bus Pirate first.';
  const hwOff = sample || !connected || !!busy;
  const status = busLamp({ sample, lost: !!lost, connected, busy, error });
  const speeds = mode === 'i2c' ? I2C_SPEEDS : SPI_SPEEDS;
  const speedKey = mode === 'i2c' ? 'i2cSpeed' : 'spiSpeed';
  const toggle = (on) => `rounded-md border px-2 py-1 text-xs font-bold uppercase disabled:opacity-50 ${on ? 'border-amber-400 bg-amber-500/25 text-amber-200' : 'border-slate-700 bg-slate-950 text-slate-300'}`;

  const actions = (
    <>
      {!ready && <ToolbarButton variant="primary" icon={Plug} label={busy === 'Connecting' ? 'Connecting...' : 'Connect Bus Pirate'} onClick={connect} disabled={!!busy} />}
      {connected && !sample && <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} disabled={!!busy} />}
      {sample && <ToolbarButton icon={Plug} label="Connect" disabled title={SAMPLE_REASON} />}
      {!connected && <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} disabled={!!busy} />}
    </>
  );

  const toolbar = (
    <div role="group" aria-label="Adapter and bus settings" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="flex items-center gap-1.5 text-xs"><Cable className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" /><b className="text-slate-100">Bus Pirate v3/v4</b><span className="text-slate-400">115200</span></span>
      <ToolbarSeparator />
      <div role="group" aria-label="Bus mode" className="flex items-center gap-1">
        <span className={`${LABEL} mr-1`}>Mode</span>
        {['i2c', 'spi'].map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => pickMode(m)} disabled={!!busy}
            className={`rounded-md border px-3 py-1 text-xs font-bold uppercase ${mode === m ? 'border-sky-400 bg-sky-500/25 text-slate-50' : 'border-slate-700 bg-slate-950 text-slate-300 hover:text-slate-50'}`}>
            {m}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1.5"><span className={LABEL}>Clock</span>
        <select aria-label="Bus speed" value={settings[speedKey]} disabled={sample || !!busy} title={why && sample ? why : undefined} onChange={(e) => set({ [speedKey]: Number(e.target.value) })} className={FIELD}>
          {speeds.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {mode === 'spi' && (
        <label className="flex items-center gap-1.5"><span className={LABEL}>SPI</span>
          <select aria-label="SPI mode" value={settings.spiMode} disabled={sample || !!busy} onChange={(e) => set({ spiMode: Number(e.target.value) })} className={FIELD}>
            {SPI_MODES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      )}
      <ToolbarSeparator />
      <button type="button" aria-pressed={settings.power} disabled={hwOff} title={why || 'Switches the 3V3 and 5V supply pins together'} onClick={togglePower} className={toggle(settings.power)}>Power {settings.power ? 'ON' : 'off'}</button>
      <button type="button" aria-pressed={settings.pullups} disabled={hwOff} title={why || 'On-board pull-ups, fed from the VPU pin on v3'} onClick={() => set({ pullups: !settings.pullups })} className={toggle(settings.pullups)}>Pull-ups {settings.pullups ? 'ON' : 'off'}</button>
    </div>
  );

  return (
    <ProductShell
      title="Bus Probe"
      subtitle="I2C scanner, register map, sensor readouts and SPI flash station for a Bus Pirate"
      icon={Cable}
      accent="sky"
      surface="brushed"
      brand="BUS-PROBE"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span className="flex items-center gap-1.5 text-amber-300"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Check the target voltage before wiring: POWER drives 3.3 V and 5 V pins.</span>
          <span className="ml-auto tabular-nums">{mode.toUpperCase()} · {speeds.find((o) => o.value === settings[speedKey])?.label} · {log.length} logged · {log.filter((e) => !e.ok).length} errors</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0 !py-1">Sample bus with invented registers. No serial port is used; power, writes, transfers and dumps are off.</DemoBanner>}
      {lost && <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">{lost}</div>}
      {error && <div role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">{error}</div>}
      {(settings.power || settings.pullups) && !sample && (
        <div role="note" className="shrink-0 rounded border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-200">
          {settings.power && <p><b>Supplies ON.</b> The 3V3 and 5V pins are both live.</p>}
          {settings.pullups && <p><b>Pull-ups ON.</b> On a v3 they pull to whatever is on the VPU pin: wire VPU to the target voltage, or they do nothing.</p>}
        </div>
      )}

      {ready ? (
        <div className="flex flex-col @md:min-h-0 @md:shrink-0 @md:grow @md:basis-[27rem]">
          <div className={mode === 'i2c' ? 'contents' : 'hidden'}>
            <I2cWorkspace
              active={mode === 'i2c'} client={client} sample={sample} sampleReason={SAMPLE_REASON} found={found} idents={idents} selected={selected}
              onSelect={setSelected} onScan={scan} probing={probing} scanned={scanned} probeIds={probeIds} onProbeIds={setProbeIds}
              guard={guard} busy={busy} initialTab={initialTab}
            />
          </div>
          <div className={mode === 'spi' ? 'contents' : 'hidden'}>
            <SpiWorkspace key={String(sample)} client={client} sample={sample} sampleReason={SAMPLE_REASON} guard={guard} busy={busy} />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 @md:flex-row">
          <EmptyState
            icon={Cable}
            title="No adapter on the bus"
            body="Plug in a Bus Pirate v3 or v4, wire it to the target, then press Connect Bus Pirate and pick its serial port. No hardware? The sample device fills every panel."
            action={<ToolbarButton icon={FlaskConical} label="Explore the sample bus" onClick={toggleSample} />}
          />
          <div className="min-w-0 shrink-0 rounded-lg border border-slate-800 bg-slate-950/70 p-3 @md:w-80">
            <WiringTable mode={mode} />
          </div>
        </div>
      )}

      {ready && (
        <section className="flex shrink-0 flex-col rounded border border-slate-700 bg-slate-950" aria-label="Command line and transaction log">
          <form onSubmit={run} className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1">
            <label className="flex min-w-0 flex-1 basis-64 items-center gap-2">
              <span className="font-bold text-sky-300">{mode.toUpperCase()}&gt;</span>
              <input aria-label="Bus command" value={command} onChange={(e) => setCommand(e.target.value)} spellCheck={false} className={`${FIELD} min-w-0 flex-1`} />
            </label>
            <ToolbarButton icon={Play} label="Run" onClick={() => run()} disabled={hwOff} title={why || '[ start  ] stop  r:n read  %:ms wait'} />
            <ToolbarSeparator />
            <ToolbarButton icon={Download} label="Export" disabled={!log.length || sample} title={sample ? SAMPLE_REASON : 'Save the log as text'} onClick={() => download('bus-log.txt', logText(log), 'text/plain')} />
            <ToolbarButton icon={Trash2} label="Clear" disabled={!log.length} onClick={() => setLog([])} />
            <ToolbarButton label={logOpen ? 'Hide log' : 'Show log'} onClick={() => setLogOpen((o) => !o)} />
          </form>
          {logOpen && <div className="h-28 overflow-auto"><TransactionLog entries={log} /></div>}
        </section>
      )}
    </ProductShell>
  );
}
