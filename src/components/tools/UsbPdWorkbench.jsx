import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, FlaskConical, Power, RefreshCw, Unplug, Zap } from 'lucide-react';
import { ProductShell, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { UsbPdClient, nvmFromText } from '../../utils/usbPdDriver';
import { PD_PRESETS, addSample, contractVoltage, lampStatus, limitReason } from '../../utils/usbPdPanel';
import { SAMPLE_CHIP_ID, SAMPLE_METER, SAMPLE_NVM_TEXT, SAMPLE_READINGS, SAMPLE_SOURCE_CAPS, SAMPLE_STATUS } from '../../data/samples/usb-pdSample';
import { confirmAction, useSessionError, record } from '../../utils/sessionLog';
import { ContractView, DecoderView, FIELD, LABEL, MeterView, NvmView, WiringView } from './UsbPdViews';

const TABS = [['contract', 'Contract & PDOs'], ['caps', 'Source capabilities'], ['log', 'Meter log'], ['nvm', 'NVM memory'], ['wiring', 'Wiring']];
const LIMITS = [5, 9, 12, 15, 20];
const SAMPLE_REASON = 'Sample device: nothing is sent to hardware.';

function sampleState() {
  const sectors = nvmFromText(SAMPLE_NVM_TEXT);
  return {
    status: SAMPLE_STATUS,
    log: SAMPLE_READINGS.reduce((log, { t, ...r }) => addSample(log, r, t), []),
    nvm: { sectors, match: { ok: true } }
  };
}

/** initialSample / initialTab exist for tests and deep links. */
export default function UsbPdWorkbench({ initialSample = false, initialTab = 'contract' }) {
  const [client] = useState(() => new UsbPdClient((m) => record('USB-PD', 'info', m)));
  const [error, setError] = useSessionError('USB-PD');
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [lost, setLost] = useState('');
  const [busy, setBusy] = useState(''); // '' | 'Negotiating' | 'Reading NVM' | 'Writing NVM'
  const [readError, setReadError] = useState(false);
  const [status, setStatus] = useState(null);
  const [nvm, setNvm] = useState(null);
  const [meter, setMeter] = useState(null);
  const [log, setLog] = useState([]);
  const [volts, setVolts] = useState('9');
  const [amps, setAmps] = useState('1.5');
  const [limit, setLimit] = useState(20);
  const [capsText, setCapsText] = useState(initialSample ? SAMPLE_SOURCE_CAPS : '');
  const [capsKind, setCapsKind] = useState('source');

  const clearReadings = () => { setStatus(null); setNvm(null); setMeter(null); setLog([]); setReadError(false); setBusy(''); };

  useEffect(() => {
    client.onLost = (reason) => {
      setConnected(false);
      clearReadings();
      setLost(reason);
      setError(`Connection lost: ${reason}.`);
    };
    return () => { client.onLost = null; if (client.isConnected) client.disconnect(); };
  }, [client, setError]);

  const refresh = useCallback(async () => {
    try {
      setStatus(await client.readHardwareStatus());
      setReadError(false);
      if (client.meter) {
        const reading = await client.readMeter();
        setLog((l) => addSample(l, reading, Date.now()));
      }
    } catch (e) {
      if (!client.isConnected) return;
      setReadError(true);
      setError(`Reading the board failed: ${e.message}`);
    }
  }, [client, setError]);

  useEffect(() => {
    if (!connected || busy) return undefined;
    let pending = false;
    const poll = async () => {
      if (pending) return;
      pending = true;
      await refresh();
      pending = false;
    };
    poll();
    const timer = setInterval(poll, 1500);
    return () => clearInterval(timer);
  }, [connected, busy, refresh]);

  const connect = async () => {
    setError('');
    setLost('');
    setConnecting(true);
    try {
      await client.connectHardware();
      setConnected(true);
    } catch (err) {
      setError(`Connection failed: ${err.message}`);
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    await client.disconnect();
    setConnected(false);
    clearReadings();
    setError('');
  };

  const toggleSample = () => {
    setError('');
    setLost('');
    if (sample) {
      setSample(false);
      setCapsText((t) => (t === SAMPLE_SOURCE_CAPS ? '' : t));
    } else {
      setSample(true);
      setCapsKind('source');
      setCapsText((t) => t || SAMPLE_SOURCE_CAPS);
    }
  };

  // What the panes show: the sample set, or what was read from the hardware.
  const shown = sample ? sampleState() : null;
  const view = sample
    ? { status: shown.status, nvm: shown.nvm, meter: SAMPLE_METER, log: shown.log, chipId: SAMPLE_CHIP_ID }
    : { status, nvm, meter, log, chipId: client.chipId };
  // Sample NVM must keep its identity between renders, or the editor would reset.
  const [sampleNvm] = useState(() => sampleState().nvm);
  if (sample) view.nvm = sampleNvm;

  const requestBlocked = (v) => {
    if (sample) return SAMPLE_REASON;
    if (!connected) return 'Connect a board first.';
    if (busy) return `${busy}.`;
    return limitReason(v, limit);
  };

  const request = async (v) => {
    const voltage = Number(v);
    const current = Number(amps);
    const blocked = requestBlocked(voltage);
    if (blocked) { setError(blocked); return; }
    if (!confirmAction(`Ask the charger for ${voltage} V at up to ${current} A? Whatever is connected to the board's output will get that voltage.`)) return;
    setBusy('Negotiating');
    setError('');
    try {
      await client.requestHardwareVoltage(voltage, current);
      await new Promise((r) => setTimeout(r, 600)); // let the new contract settle
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const job = async (label, fn) => {
    setBusy(label);
    setError('');
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const readNvm = () => job('Reading NVM', async () => setNvm(await client.readNvm()));
  const writeNvm = (form) => {
    const summary = form.pdos.slice(0, form.pdoCount).map((p, i) => `PDO${i + 1}: ${i ? p.voltageV : 5} V / ${p.currentA} A`).join('\n');
    if (!confirmAction(`Write these power-up PDOs to the STUSB4500 NVM?\n\n${summary}\n\nAfter the next power-up the board asks for the highest of these. Check its output with a meter before connecting anything, and keep the backup to restore.`)) return;
    job('Writing NVM', async () => { await client.writeNvmPdos(form); setNvm(await client.readNvm()); });
  };
  const restoreNvm = (name, sectors) => {
    if (!confirmAction(`Write the backup ${name} back into the NVM? It replaces all 40 bytes.`)) return;
    job('Writing NVM', async () => { await client.restoreNvm(sectors); setNvm(await client.readNvm()); });
  };
  const attachMeter = (options) => job('Adding meter', async () => { setMeter(await client.attachMeter(options)); setLog([]); });
  const detachMeter = () => { client.detachMeter(); setMeter(null); setLog([]); };

  const lamp = lampStatus({ sample, connecting, connected, lost: !!lost, busy, readError, attached: view.status?.attached });

  // Front panel numbers: measured when there is a meter, else what the contract says.
  const reading = view.log[view.log.length - 1];
  const contract = contractVoltage(view.status);
  const rdo = view.status?.attached ? view.status.rdo : null;
  const volt = reading ? reading.voltageV : contract?.voltageV;
  const amp = reading ? reading.currentA : rdo?.maxCurrentA;
  const watt = reading ? reading.powerW : (contract?.voltageV && rdo ? contract.voltageV * rdo.maxCurrentA : null);
  const num = (n, d) => (n === null || n === undefined ? null : n.toFixed(d));

  return (
    <ProductShell
      title="PD Trigger"
      subtitle="STUSB4500 USB-PD sink through a Bus Pirate"
      icon={Zap}
      accent="amber"
      surface="brushed"
      brand="PD-4500"
      status={lamp}
      actions={(
        <>
          {!sample && !connected && (
            <ToolbarButton variant="primary" icon={Power} label={connecting ? 'Connecting' : 'Connect'} onClick={connect} disabled={connecting} title="STUSB4500 at I2C 0x28 through a Bus Pirate v3/v4" />
          )}
          {!sample && connected && (
            <>
              <ToolbarButton icon={RefreshCw} label="Read" onClick={refresh} disabled={!!busy} />
              <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} disabled={busy === 'Writing NVM'} />
            </>
          )}
          {!connected && (
            <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} disabled={connecting} />
          )}
        </>
      )}
      footer={(
        <>
          <span>Fixed voltages 5-20 V, no PPS or EPR</span>
          <span>Requests live in RAM; NVM changes only from the NVM tab</span>
          <span>{reading ? `Readings from ${view.meter?.type}` : 'No meter: the panel shows the negotiated contract, not a measurement'}</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0">Sample device: invented, static readings. Nothing comes from a board or charger, and hardware controls are off.</DemoBanner>
      )}
      {error && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {/* Front panel */}
      <section aria-label="Front panel" className="shrink-0 rounded-xl border-2 border-slate-700 bg-slate-900 p-2 shadow-lg shadow-black/50">
        <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
          <Display label="Voltage" unit="V" value={num(volt, 2)} source={reading ? 'measured' : contract ? (contract.voltageV ? 'contract' : contract.reason) : 'no contract'} />
          <Display label="Current" unit="A" value={num(amp, 2)} source={reading ? 'measured' : rdo ? 'negotiated maximum' : 'no contract'} />
          <Display label="Power" unit="W" value={num(watt, 1)} source={reading ? 'measured' : watt ? 'contract budget' : 'no contract'} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 py-2">
          <Led on={!!view.status?.attached} label="Source" />
          <Led on={!!rdo} label={rdo ? `Contract: source PDO #${rdo.position}` : 'Contract'} />
          <Led on={!!rdo?.capabilityMismatch} label="Mismatch" tone="bg-rose-400" />
          <Led on={!!view.meter} label={view.meter ? `${view.meter.type} meter` : 'Meter'} />
          {sample && <span className="rounded border border-amber-500/50 px-1.5 text-xs font-bold text-amber-300">SAMPLE</span>}
        </div>
        {rdo?.capabilityMismatch && (
          <p className="px-1 pb-2 text-xs text-amber-200">Capability mismatch: the charger could not meet any requested voltage above 5 V, so the board took 5 V.</p>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-slate-700 pt-2 @lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0">
            <div className={LABEL}>Output keys</div>
            <div className="mt-1 grid grid-cols-5 gap-1.5">
              {PD_PRESETS.map((v) => {
                const active = contract?.voltageV === v;
                const blocked = requestBlocked(v);
                return (
                  <button
                    key={v}
                    type="button"
                    data-testid={`pd-key-${v}`}
                    aria-pressed={active}
                    disabled={!!blocked}
                    title={blocked || `Request ${v} V`}
                    onClick={() => { setVolts(String(v)); request(v); }}
                    className={`flex flex-col items-center gap-1 rounded-md border-b-4 border-x border-t px-1 py-1.5 font-display text-xl font-bold transition active:translate-y-0.5 ${
                      active ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                    } ${v > limit ? 'line-through opacity-40' : 'disabled:opacity-60'}`}
                  >
                    <span aria-hidden="true" className={`h-1 w-6 rounded-full ${active ? 'bg-amber-300' : 'bg-slate-600'}`} />
                    {v} V
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className={LABEL}>Sink slots</span>
              {(view.status?.sink.pdos || [null, null, null]).map((p, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={!p}
                  title="Copy this slot into the set fields"
                  onClick={() => { setVolts(String(p.voltageV)); setAmps(String(p.currentA)); }}
                  className={`rounded border px-2 py-1 text-xs tabular-nums disabled:opacity-50 ${
                    p && i < view.status.sink.count ? 'border-amber-500/50 bg-amber-500/10 text-amber-200' : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  M{i + 1} {p ? `${p.voltageV} V ${p.currentA} A${i < view.status.sink.count ? '' : ' off'}` : '--'}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <div className={LABEL}>Set output</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <input value={volts} onChange={(e) => setVolts(e.target.value)} className={`${FIELD} w-20 text-base font-bold`} aria-label="Volts to request" /> V at
              <input value={amps} onChange={(e) => setAmps(e.target.value)} className={`${FIELD} w-20 text-base font-bold`} aria-label="Amps to request" /> A
              <ToolbarButton variant={connected && tab !== 'nvm' ? 'primary' : 'ghost'} label="Request" disabled={!connected || !!busy} onClick={() => request(volts)} />
            </div>
            <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              Output limit
              <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className={FIELD} aria-label="Output limit">
                {LIMITS.map((v) => <option key={v} value={v}>{v} V</option>)}
              </select>
              <span>keys above it are locked in this tool</span>
            </label>
            {!connected && <p className="mt-1 text-xs text-amber-200">{sample ? SAMPLE_REASON : 'Connect a board to use the keys.'}</p>}
          </div>
        </div>
      </section>

      <div role="tablist" aria-label="PD Trigger panes" className="flex shrink-0 flex-wrap gap-x-1 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex min-w-0 shrink-0 flex-col">
        {tab === 'contract' && <ContractView status={view.status} chipId={view.chipId} />}
        {tab === 'caps' && <DecoderView text={capsText} kind={capsKind} onText={setCapsText} onKind={setCapsKind} onRequest={request} requestBlocked={requestBlocked} />}
        {tab === 'log' && (
          <MeterView
            meter={view.meter}
            log={view.log}
            sample={sample}
            connected={connected && !busy}
            disabledReason={sample ? SAMPLE_REASON : ''}
            onAttach={attachMeter}
            onDetach={detachMeter}
            onReset={() => setLog([])}
          />
        )}
        {tab === 'nvm' && (
          <NvmView
            nvm={view.nvm}
            sample={sample}
            connected={connected}
            working={busy === 'Reading NVM' ? 'read' : busy === 'Writing NVM' ? 'write' : busy}
            onRead={readNvm}
            onWrite={writeNvm}
            onRestore={restoreNvm}
            onError={setError}
          />
        )}
        {tab === 'wiring' && <WiringView />}
      </div>
    </ProductShell>
  );
}

function Display({ label, unit, value, source }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 shadow-inner shadow-black/70">
      <div className={LABEL}>{label}</div>
      <div className="flex items-baseline justify-end gap-2">
        <span data-testid={`pd-readout-${unit}`} className={`font-mono text-5xl font-bold leading-none tabular-nums ${value === null ? 'text-slate-600' : 'text-amber-300'}`}>
          {value === null ? '--.--' : value}
        </span>
        <span className="w-5 font-display text-2xl font-bold text-slate-300">{unit}</span>
      </div>
      <div className="mt-0.5 text-right text-xs text-slate-300">{source}</div>
    </div>
  );
}

function Led({ on, label, tone = 'bg-emerald-400' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${on ? 'text-slate-100' : 'text-slate-400'}`}>
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full border border-slate-600 ${on ? tone : 'bg-slate-800'}`} />
      {label}
    </span>
  );
}
