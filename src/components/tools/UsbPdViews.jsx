// The panes of the PD Trigger faceplate. UsbPdWorkbench owns the state.
import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSearch, HardDrive, Plus, RotateCcw, Upload, Zap } from 'lucide-react';
import { EmptyState, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { NVM_CURRENTS, decodeNvm, encodeNvmPdos, nvmFromText, nvmToText } from '../../utils/usbPdDriver';
import { decodePdText, hex32 } from '../../utils/usbPdMessages';
import { logStats, logToCsv, nvmDiff } from '../../utils/usbPdPanel';
import { EXAMPLE_MESSAGES } from '../../data/samples/usb-pdSample';

export const FIELD = 'rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-300';

export function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Ruled data table with a sticky header; scrolls sideways in a narrow window. */
export function Grid({ head, rows, empty }) {
  return (
    <div className="min-w-0 shrink-0 overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="sticky top-0 whitespace-nowrap border-b border-slate-600 bg-slate-900 px-2 py-1 text-left font-bold uppercase tracking-wide text-slate-300">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-row={r.key} className={`border-b border-slate-800 ${r.active ? 'bg-amber-500/10' : ''}`}>
              {r.cells.map((c, i) => (
                <td key={i} className={`px-2 py-1 align-top tabular-nums ${r.dim ? 'text-slate-400' : 'text-slate-100'}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="px-2 py-3 text-xs text-slate-300">{empty}</p>}
    </div>
  );
}

function Heading({ children, note }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-slate-700 pb-1">
      <h3 className="font-display text-base font-bold uppercase tracking-wider text-amber-300">{children}</h3>
      {note && <span className="text-xs text-slate-300">{note}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- Contract

export function ContractView({ status, chipId }) {
  if (!status) {
    return (
      <EmptyState
        icon={Zap}
        title="No trigger board on the bench"
        body="Wire an STUSB4500 board to a Bus Pirate, plug a USB-C charger into the board, then press Connect. Or load the sample device to look around."
      />
    );
  }
  const { rdo, sink } = status;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 @lg:grid-cols-5">
      <div className="min-w-0 space-y-2 @lg:col-span-3">
        <Heading note="what the board asks for; the highest number the charger offers wins">Sink PDOs</Heading>
        <Grid
          head={['Slot', 'Voltage', 'Current', 'Power', 'State']}
          rows={sink.pdos.map((p, i) => ({
            key: `pdo${i + 1}`, dim: i >= sink.count,
            cells: [`PDO${i + 1}`, `${p.voltageV.toFixed(2)} V`, `${p.currentA.toFixed(2)} A`, `${(p.voltageV * p.currentA).toFixed(1)} W`, i < sink.count ? 'enabled' : 'off']
          }))}
        />
      </div>
      <div className="min-w-0 space-y-2 @lg:col-span-2">
        <Heading note={chipId ? `chip ID 0x${chipId.toString(16)}` : ''}>Request object</Heading>
        <Grid
          head={['Field', 'Value']}
          empty="No contract: nothing has been requested from a charger."
          rows={rdo ? [
            ['RDO raw', hex32(status.rdoRaw)],
            ['Source PDO taken', `#${rdo.position}`],
            ['Operating current', `${rdo.operatingCurrentA.toFixed(2)} A`],
            ['Maximum current', `${rdo.maxCurrentA.toFixed(2)} A`],
            ['Capability mismatch', rdo.capabilityMismatch ? 'yes' : 'no']
          ].map(([k, v]) => ({ key: k, cells: [k, v] })) : []}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Source capabilities / decoder

export function DecoderView({ text, kind, onText, onKind, onRequest, requestBlocked }) {
  const result = useMemo(() => {
    if (!text.trim()) return { messages: [] };
    try { return { messages: decodePdText(text, kind) }; } catch (e) { return { messages: [], error: e.message }; }
  }, [text, kind]);

  return (
    <div className="min-w-0 space-y-3">
      <p className="text-xs text-slate-300">
        The STUSB4500 does not expose the charger&apos;s list. Paste messages copied from a PD analyser to see the source capabilities, a request or a cable e-marker. This decodes your text only.
      </p>
      <Toolbar>
        <span className={LABEL}>Examples</span>
        {EXAMPLE_MESSAGES.map((e) => (
          <ToolbarButton key={e.id} label={e.label} onClick={() => { onKind(e.kind); onText(e.text); }} />
        ))}
        <ToolbarSeparator />
        <label className="flex items-center gap-1 text-xs text-slate-300">
          Words without a header are
          <select value={kind} onChange={(e) => onKind(e.target.value)} className={FIELD} aria-label="Message kind">
            <option value="source">source capabilities</option>
            <option value="sink">sink capabilities</option>
            <option value="request">a request</option>
            <option value="identity">an identity reply</option>
          </select>
        </label>
        <ToolbarButton label="Clear" onClick={() => onText('')} disabled={!text} />
      </Toolbar>
      <textarea
        data-testid="pd-decoder-input"
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={4}
        spellCheck={false}
        placeholder="One message per line, e.g. 0801912C 0002D12C   or bytes with header: A1 21 2C 91 01 08 2C D1 02 00"
        className={`${FIELD} w-full font-mono leading-relaxed placeholder:text-slate-400`}
      />
      {result.error && <p role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1.5 text-xs text-rose-200">{result.error}</p>}
      {result.messages.map((m) => (
        <div key={m.line} className="min-w-0 space-y-1.5">
          <Heading note={[`line ${m.line}`, m.meta].filter(Boolean).join(', ')}>{m.name}</Heading>
          {m.pdos ? (
            <Grid
              head={['#', 'Type', 'Voltage', 'Limit', 'Power', 'Raw', 'Flags', ...(m.kind === 'source' ? [''] : [])]}
              rows={m.pdos.map((p) => {
                const askable = m.kind === 'source' && p.type === 'Fixed' && p.voltageV >= 5 && p.voltageV <= 20;
                return {
                  key: `${m.line}-${p.position}`,
                  cells: [p.position, p.type, p.range, p.limit, p.powerW === undefined ? '-' : `${p.powerW} W`, hex32(p.raw), p.flags.join(', '),
                    ...(m.kind === 'source' ? [askable ? (
                      <ToolbarButton
                        label={`Request ${p.voltageV} V`}
                        disabled={!!requestBlocked(p.voltageV)}
                        title={requestBlocked(p.voltageV)}
                        onClick={() => onRequest(p.voltageV)}
                      />
                    ) : 'not on this chip'] : [])]
                };
              })}
            />
          ) : m.fields ? (
            <Grid head={['Field', 'Value']} rows={m.fields.map(([k, v]) => ({ key: k, cells: [k, v] }))} />
          ) : (
            <p className="text-xs text-slate-300">Control message: it carries no data objects.</p>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Meter log

function Trace({ log, field, label, unit, digits }) {
  const values = log.map((s) => s[field]);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 600},${66 - ((v - lo) / span) * 60}`).join(' ');
  return (
    <figure className="min-w-0 rounded border border-slate-700 bg-slate-950 p-2">
      <figcaption className="flex flex-wrap justify-between gap-2 text-xs">
        <span className={LABEL}>{label}</span>
        <span className="tabular-nums text-slate-100">{lo.toFixed(digits)} to {hi.toFixed(digits)} {unit}</span>
      </figcaption>
      <svg viewBox="0 0 600 72" preserveAspectRatio="none" className="h-16 w-full text-amber-300" role="img" aria-label={`${label} trace`}>
        <line x1="0" x2="600" y1="36" y2="36" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="4 4" />
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}

export function MeterView({ meter, log, sample, connected, disabledReason, onAttach, onDetach, onReset }) {
  const [type, setType] = useState('auto');
  const [addr, setAddr] = useState('40');
  const [shunt, setShunt] = useState('100');
  const stats = logStats(log);

  return (
    <div className="min-w-0 space-y-3">
      <Toolbar>
        <label className="flex items-center gap-1 text-xs text-slate-300">Sensor
          <select value={meter?.type || type} onChange={(e) => setType(e.target.value)} disabled={!!meter} className={FIELD}>
            <option value="auto">auto-detect</option>
            <option value="INA219">INA219</option>
            <option value="INA226">INA226</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-300">I2C 0x
          <input value={meter ? meter.addr.toString(16) : addr} onChange={(e) => setAddr(e.target.value)} disabled={!!meter} className={`${FIELD} w-14`} aria-label="Meter address" />
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-300">Shunt
          <input value={meter ? meter.shuntOhms * 1000 : shunt} onChange={(e) => setShunt(e.target.value)} disabled={!!meter} className={`${FIELD} w-16`} aria-label="Shunt milliohms" /> mΩ
        </label>
        {meter ? (
          <ToolbarButton label="Remove meter" onClick={onDetach} disabled={sample} />
        ) : (
          <ToolbarButton
            icon={Plus}
            label="Add meter"
            disabled={!connected}
            onClick={() => onAttach({ type, addr: /^[0-9a-f]{1,2}$/i.test(addr.trim()) ? parseInt(addr, 16) : NaN, shuntOhms: Number(shunt) / 1000 })}
          />
        )}
        <ToolbarSeparator />
        <ToolbarButton icon={RotateCcw} label="Reset log" onClick={onReset} disabled={!log.length || sample} />
        <ToolbarButton icon={Download} label="Export CSV" onClick={() => download(`pd-log-${Date.now()}.csv`, logToCsv(log), 'text/csv')} disabled={!log.length || sample} />
      </Toolbar>
      {disabledReason && <p className="text-xs text-amber-200">{disabledReason}</p>}
      {!stats ? (
        <p className="rounded border border-dashed border-slate-700 px-3 py-4 text-xs leading-relaxed text-slate-300">
          No measurements. The STUSB4500 has no voltmeter. Put an INA219 or INA226 breakout in series with the board&apos;s output, on the same SDA and SCL wires, and add it here to log real volts, amps, mAh and Wh.
        </p>
      ) : (
        <>
          <Grid
            head={['Reading', 'Minimum', 'Average', 'Maximum']}
            rows={[['Voltage (V)', stats.voltageV], ['Current (A)', stats.currentA], ['Power (W)', stats.powerW]].map(([k, r]) => ({
              key: k, cells: [k, r.min.toFixed(3), r.avg.toFixed(3), r.max.toFixed(3)]
            }))}
          />
          <p className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-300">
            <span>Charge <b className="text-base tabular-nums text-amber-300">{stats.mAh.toFixed(2)} mAh</b></span>
            <span>Energy <b className="text-base tabular-nums text-amber-300">{stats.mWh.toFixed(1)} mWh</b></span>
            <span>Time <b className="text-base tabular-nums text-slate-100">{stats.seconds.toFixed(0)} s</b></span>
            <span>Samples <b className="text-base tabular-nums text-slate-100">{stats.count}</b></span>
          </p>
          <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
            <Trace log={log} field="voltageV" label="Volts" unit="V" digits={2} />
            <Trace log={log} field="currentA" label="Amps" unit="A" digits={2} />
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- NVM

const PDO_BYTES = ['3:2', '3:4', '3:5', '4:0', '4:1', '4:2', '4:3'];

export const formFromNvm = (decoded) => ({
  pdoCount: decoded.pdoCount || 1,
  pdos: decoded.pdos.map((p) => ({ voltageV: p.voltageV, currentA: p.currentA ?? 1.5 }))
});

function HexDump({ sectors, changed }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="border-collapse text-xs tabular-nums">
        <thead>
          <tr>
            <th className="px-2 text-left font-bold text-slate-300">SECTOR</th>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <th key={i} className="px-1.5 font-bold text-slate-300">{i}</th>)}
          </tr>
        </thead>
        <tbody>
          {sectors.map((s, n) => (
            <tr key={n}>
              <th className="px-2 text-left font-normal text-slate-300">{n}</th>
              {Array.from(s, (b, i) => (
                <td
                  key={i}
                  data-changed={changed.includes(`${n}:${i}`) || undefined}
                  className={`border border-slate-800 px-1.5 py-0.5 ${
                    changed.includes(`${n}:${i}`) ? 'bg-rose-500/25 font-bold text-rose-200' : PDO_BYTES.includes(`${n}:${i}`) ? 'bg-amber-500/10 text-amber-200' : 'text-slate-100'
                  }`}
                >
                  {b.toString(16).padStart(2, '0')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NvmView({ nvm, sample, connected, working, onRead, onWrite, onRestore, onError }) {
  const [form, setForm] = useState(null);
  const [compare, setCompare] = useState(null); // { name, sectors }
  const restoreRef = useRef(null);
  const verifyRef = useRef(null);
  const [seen, setSeen] = useState(null);
  if (nvm !== seen) { // a new read: start the editor from what the chip holds
    setSeen(nvm);
    setForm(nvm ? formFromNvm(decodeNvm(nvm.sectors)) : null);
    setCompare(null);
  }

  let planned = null;
  let formError = '';
  if (nvm && form) {
    try { planned = encodeNvmPdos(nvm.sectors, form); } catch (e) { formError = e.message; }
  }
  const pending = planned ? nvmDiff(nvm.sectors, planned) : [];
  const mismatch = nvm && compare ? nvmDiff(nvm.sectors, compare.sectors) : null;

  const pick = async (e, then) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { then(file.name, nvmFromText(await file.text())); } catch (err) { setCompare(null); onError(err.message); }
  };
  const setPdo = (i, key, value) => setForm((f) => ({ ...f, pdos: f.pdos.map((p, k) => (k === i ? { ...p, [key]: Number(value) } : p)) }));

  const writeBlocked = sample ? 'Writing is off for the sample device.'
    : !connected ? 'Connect a board to write.'
      : nvm && !nvm.match.ok ? `Writing is off: ${nvm.match.reason} Power-cycle the board, reconnect and read again.` : formError;

  return (
    <div className="min-w-0 space-y-3">
      <Toolbar>
        <ToolbarButton icon={HardDrive} label={working === 'read' ? 'Reading' : 'Read NVM'} onClick={onRead} disabled={!connected || !!working} />
        <ToolbarButton icon={Download} label="Backup" disabled={!nvm || sample} onClick={() => download(`stusb4500-nvm-${Date.now()}.txt`, nvmToText(nvm.sectors))} />
        <ToolbarButton icon={FileSearch} label="Verify file" disabled={!nvm} onClick={() => verifyRef.current?.click()} />
        <ToolbarButton icon={Upload} label="Restore file" variant="danger" disabled={!connected || !!working} onClick={() => restoreRef.current?.click()} />
        <input ref={verifyRef} data-testid="pd-verify-file" type="file" accept=".txt" className="hidden" onChange={(e) => pick(e, (name, sectors) => setCompare({ name, sectors }))} />
        <input ref={restoreRef} type="file" accept=".txt" className="hidden" onChange={(e) => pick(e, onRestore)} />
      </Toolbar>
      {sample && <p className="text-xs text-amber-200">Sample device: read, backup, restore and write are off. Verify file compares against the sample image.</p>}
      {!nvm ? (
        <p className="rounded border border-dashed border-slate-700 px-3 py-4 text-xs leading-relaxed text-slate-300">
          The NVM holds what the board asks for at power-up. {connected ? 'Press Read NVM to see it.' : 'Connect a board, then press Read NVM.'}
        </p>
      ) : (
        <>
          <p role="status" className={`text-xs ${nvm.match.ok ? 'text-emerald-300' : 'text-amber-200'}`}>
            {sample ? 'Sample image, not read from a chip.' : nvm.match.ok ? 'Layout verified: the NVM matches the power-up PDOs.' : `Layout not verified, writing disabled: ${nvm.match.reason}`}
          </p>
          {mismatch && (
            <p role="status" className={`text-xs font-bold ${mismatch.length ? 'text-rose-300' : 'text-emerald-300'}`}>
              {mismatch.length
                ? `${compare.name} differs from the ${sample ? 'sample image' : 'chip'} in ${mismatch.length} byte(s), sector:byte ${mismatch.join(', ')}.`
                : `${compare.name} matches the ${sample ? 'sample image' : 'chip'}: all 40 bytes are identical.`}
            </p>
          )}
          <div className="grid min-w-0 grid-cols-1 gap-4 @lg:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Heading note="amber: PDO fields, red: will change">Image</Heading>
              <HexDump sectors={planned || nvm.sectors} changed={pending} />
            </div>
            {form && (
              <div className="min-w-0 space-y-2">
                <Heading note="applies at the next power-up">Power-up PDOs</Heading>
                <label className="flex items-center gap-2 text-xs text-slate-300">PDOs enabled
                  <select value={form.pdoCount} onChange={(e) => setForm({ ...form, pdoCount: Number(e.target.value) })} className={FIELD}>
                    {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <Grid
                  head={['Slot', 'Volts', 'Amps']}
                  rows={form.pdos.map((p, i) => ({
                    key: `nvm${i + 1}`, dim: i >= form.pdoCount,
                    cells: [
                      `PDO${i + 1}`,
                      i === 0 ? '5 V (fixed by USB-PD)' : (
                        <input type="number" min="5" max="20" step="0.05" value={p.voltageV} onChange={(e) => setPdo(i, 'voltageV', e.target.value)} className={`${FIELD} w-24`} aria-label={`PDO${i + 1} volts`} />
                      ),
                      <select value={p.currentA} onChange={(e) => setPdo(i, 'currentA', e.target.value)} className={FIELD} aria-label={`PDO${i + 1} amps`}>
                        {NVM_CURRENTS.filter(Boolean).map((c) => <option key={c} value={c}>{c} A</option>)}
                      </select>
                    ]
                  }))}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <ToolbarButton
                    variant={sample ? 'ghost' : 'primary'}
                    label={working === 'write' ? 'Writing' : 'Write NVM'}
                    disabled={!!writeBlocked || !!working || !pending.length}
                    onClick={() => onWrite(form)}
                  />
                  <span className="text-xs text-slate-300">{writeBlocked || (pending.length ? `${pending.length} byte(s) will change, then be read back and compared.` : 'No changes yet.')}</span>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Wiring

export function WiringView() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 @lg:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <Heading note="I2C address 0x28">Bus Pirate to STUSB4500</Heading>
        <Grid
          head={['Bus Pirate', 'Board', 'Note']}
          rows={[['MOSI', 'SDA', 'data'], ['CLK', 'SCL', 'clock, 100 kHz'], ['GND', 'GND', 'common ground'], ['Vpu', '3.3 V', 'powers the pull-ups only']].map((r) => ({ key: r[0], cells: r }))}
        />
        <p className="text-xs text-slate-300">The Bus Pirate supplies stay off: the board is powered by the charger.</p>
      </div>
      <div className="min-w-0 space-y-2">
        <Heading note="optional, 0x40 to 0x4F">INA219 / INA226 meter</Heading>
        <Grid
          head={['Meter', 'Connect to']}
          rows={[['VIN+', 'board output +'], ['VIN-', 'your load +'], ['GND', 'board GND, load - and Bus Pirate GND'], ['VCC', '3.3 V'], ['SDA / SCL', 'the same two wires as the board']].map((r) => ({ key: r[0], cells: r }))}
        />
        <p className="text-xs text-slate-300">Check the module&apos;s voltage and current ratings before using 20 V or high current.</p>
      </div>
    </div>
  );
}
