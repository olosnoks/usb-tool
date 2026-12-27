import React from 'react';
import { Copy, Download, Trash2, Upload } from 'lucide-react';
import { DataTable, EmptyState, Readout, ToolbarButton } from '../common/product';
import { BANDWIDTHS_HZ, TXPOWER_MIN_DBM, TXPOWER_MAX_DBM } from '../../utils/rnodeLora.js';
import { hexDump } from '../../utils/rnodeLoraSession.js';

export const SF_OPTIONS = [5, 6, 7, 8, 9, 10, 11, 12];
const CR_OPTIONS = [5, 6, 7, 8];
export const REGION_NOTE = 'Legal limits on frequency, TX power and duty cycle depend on your region. Check yours before using the radio.';

export const fmt = (v, d = 0) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '-' : Number(v).toFixed(d));
export const fmtHz = (hz) => (hz ? `${(hz / 1e6).toFixed(3)} MHz` : '-');
export const fmtBw = (hz) => (hz ? `${(hz / 1000).toFixed(hz % 1000 ? 2 : 1)} kHz` : '-');

const INPUT = 'w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none';
const LABEL = 'flex min-w-0 flex-col gap-0.5 text-xs text-slate-300';

/** A pane with a slim title bar; no card stacking inside it. */
export function Section({ title, actions, children, className = '' }) {
  return (
    <section className={`min-w-0 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-cyber-card ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-1.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">{title}</h3>
        {actions}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="flex min-w-0 flex-wrap gap-1">
      {tabs.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={`border-b-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${value === id ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Rows({ items }) {
  return (
    <dl className="min-w-0 text-xs">
      {items.map(([k, v, tone]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-slate-800/60 py-0.5 last:border-0">
          <dt className="text-slate-300">{k}</dt>
          <dd className={`break-all text-right font-mono ${tone || 'text-slate-100'}`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Message({ tone = 'amber', children }) {
  const look = tone === 'rose' ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-200';
  return <div role={tone === 'rose' ? 'alert' : 'note'} className={`rounded-md border px-2.5 py-1.5 text-xs ${look}`}>{children}</div>;
}

/** The device card, laid out as a strip across the top. */
export function DeviceCard({ device }) {
  const { info, eeprom, radioOn } = device;
  const provisioned = !eeprom ? 'not read' : eeprom.provisioned ? (eeprom.checksumOk ? 'provisioned, checksum OK' : 'provisioned, CHECKSUM MISMATCH') : 'not provisioned';
  const provTone = !eeprom ? 'text-slate-300' : eeprom.provisioned && eeprom.checksumOk ? 'text-emerald-300' : 'text-rose-300';
  const items = [
    ['Model', eeprom ? `${eeprom.productName} (0x${eeprom.model.toString(16).padStart(2, '0')})` : '-'],
    ['Firmware', info.fwVersion ?? '-'],
    ['Hardware rev', eeprom ? eeprom.hwRev : '-'],
    ['Platform / MCU', `${info.platform ? info.platform.name : '-'} / ${info.mcu ? info.mcu.name : '-'}`],
    ['Board code', info.board === null ? '-' : `0x${info.board.toString(16).padStart(2, '0')}`],
    ['EEPROM', provisioned, provTone],
    ['Radio', radioOn === null ? 'unknown' : radioOn ? 'on' : 'off', radioOn ? 'text-emerald-300' : 'text-slate-100'],
  ];
  return (
    <dl aria-label="Device" className="flex shrink-0 flex-wrap gap-x-6 gap-y-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs">
      {items.map(([k, v, tone]) => (
        <div key={k} className="min-w-0">
          <dt className="text-slate-300">{k}</dt>
          <dd className={`font-mono font-bold ${tone || 'text-slate-100'}`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RadioPanel({ form, setForm, errors, pending, sent, reported }) {
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const echoed = [
    reported.frequency !== undefined && fmtHz(reported.frequency),
    reported.bandwidth !== undefined && fmtBw(reported.bandwidth),
    reported.sf !== undefined && `SF${reported.sf}`,
    reported.cr !== undefined && `4/${reported.cr}`,
    reported.txPower !== undefined && `${reported.txPower} dBm`,
  ].filter(Boolean).join(' · ');
  return (
    <Section title="Radio settings" actions={pending && <span className="text-xs font-bold uppercase text-amber-300">Not applied</span>}>
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-1.5 @xs:grid-cols-3">
          <label className={LABEL}>Frequency MHz
            <input className={INPUT} inputMode="decimal" value={form.freqMhz} onChange={set('freqMhz')} aria-label="Frequency MHz" />
          </label>
          <label className={LABEL}>Bandwidth
            <select className={INPUT} value={form.bwHz} onChange={(e) => setForm({ ...form, bwHz: Number(e.target.value) })} aria-label="Bandwidth">
              {BANDWIDTHS_HZ.map((b) => <option key={b} value={b}>{fmtBw(b)}</option>)}
            </select>
          </label>
          <label className={LABEL}>Spreading
            <select className={INPUT} value={form.sf} onChange={(e) => setForm({ ...form, sf: Number(e.target.value) })} aria-label="Spreading factor">
              {SF_OPTIONS.map((s) => <option key={s} value={s}>SF{s}</option>)}
            </select>
          </label>
          <label className={LABEL}>Coding rate
            <select className={INPUT} value={form.cr} onChange={(e) => setForm({ ...form, cr: Number(e.target.value) })} aria-label="Coding rate">
              {CR_OPTIONS.map((c) => <option key={c} value={c}>4/{c}</option>)}
            </select>
          </label>
          <label className={LABEL}>TX power dBm
            <input type="number" min={TXPOWER_MIN_DBM} max={TXPOWER_MAX_DBM} className={INPUT} value={form.txPower} onChange={set('txPower')} aria-label="TX power dBm" />
          </label>
        </div>
        {errors.length > 0 && <Message tone="rose">{errors.join(' ')}</Message>}
        <p className="text-xs text-amber-200">{REGION_NOTE}</p>
        <Rows items={[
          ['Last applied by this tool', sent ? `${fmtHz(sent.freqHz)} · ${fmtBw(sent.bwHz)} · SF${sent.sf} · 4/${sent.cr} · ${sent.txPowerDbm} dBm (${sent.at})` : 'none yet'],
          ['Echoed by device', echoed || 'nothing yet'],
        ]}
        />
      </div>
    </Section>
  );
}

/** Computed from the settings in the form; no hardware involved. */
export function Computed({ result, payload, onPayload, duty }) {
  return (
    <Section
      title="Computed link"
      actions={(
        <label className="flex items-center gap-1.5 text-xs text-slate-300">Payload bytes
          <input type="number" min="0" max="255" className={`${INPUT} !w-16`} value={payload} onChange={(e) => onPayload(e.target.value)} aria-label="Payload bytes for time on air" />
        </label>
      )}
    >
      {result.error ? <Message tone="rose">{result.error}</Message> : (
        <div className="grid grid-cols-2 gap-1.5 @xs:grid-cols-3">
          <Readout size="sm" label="Bit rate" value={fmt(result.bitrate, 0)} unit="bps" />
          <Readout size="sm" label="Time on air" value={fmt(result.toa.totalMs, 1)} unit="ms" />
          <Readout size="sm" label="Sensitivity" value={fmt(result.sens, 1)} unit="dBm" />
          <Readout size="sm" label="Path loss max" value={fmt(result.lb.maxPathLossDb, 1)} unit="dB" />
          <Readout size="sm" label="Free space" value={fmt(result.lb.rangeKm, result.lb.rangeKm < 10 ? 2 : 0)} unit="km" />
          <Readout size="sm" label="Msgs / hour" value={Number(duty) === 100 ? 'no cap' : result.duty.maxMessagesPerHour} />
        </div>
      )}
    </Section>
  );
}

function Spark({ values, label, unit }) {
  const has = values.length > 1;
  const min = has ? Math.min(...values) : 0;
  const max = has ? Math.max(...values) : 0;
  const span = max - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - ((v - min) / span) * 24).toFixed(1)}`).join(' ');
  return (
    <figure className="min-w-0 rounded-md border border-slate-800 bg-slate-950 px-2 py-1">
      <figcaption className="flex justify-between gap-2 text-xs text-slate-300">
        <span>{label}, last {values.length}</span>
        <span className="font-mono text-slate-100">{has ? `${min} to ${max} ${unit}` : '-'}</span>
      </figcaption>
      <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="h-7 w-full text-cyan-300" role="img" aria-label={`${label} trend`}>
        {has && <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      </svg>
    </figure>
  );
}

export function Meters({ device }) {
  const c = device.channel;
  return (
    <div className="shrink-0 space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5 @sm:grid-cols-4">
        <Readout size="sm" label="RSSI" value={device.rssi === null ? null : fmt(device.rssi)} unit="dBm" />
        <Readout size="sm" label="SNR" value={device.snr === null ? null : fmt(device.snr, 2)} unit="dB" />
        <Readout size="sm" label="Channel load" value={c ? fmt(c.shortLoadPct, 2) : null} unit="%" hint={c ? `long ${fmt(c.longLoadPct, 2)}%` : 'poll channel stats'} />
        <Readout size="sm" label="Noise floor" value={c ? c.noiseFloor : null} unit="dBm" hint={c ? (c.interference === null ? 'no interference' : `interference ${c.interference} dBm`) : 'poll channel stats'} />
      </div>
      <div className="grid gap-1.5 @sm:grid-cols-2">
        <Spark values={device.rssiSamples} label="RSSI" unit="dBm" />
        <Spark values={device.snrSamples} label="SNR" unit="dB" />
      </div>
      <p className="flex flex-wrap gap-x-4 text-xs text-slate-300">
        <span>Airtime short / long <b className="font-mono text-slate-100">{c ? `${fmt(c.shortAirtimePct, 2)}% / ${fmt(c.longAirtimePct, 2)}%` : '-'}</b></span>
        <span>Device RX <b className="font-mono text-slate-100">{device.deviceRx ?? '-'}</b></span>
        <span>Device TX <b className="font-mono text-slate-100">{device.deviceTx ?? '-'}</b></span>
        <span>Errors <b className={`font-mono ${device.errors.length ? 'text-rose-300' : 'text-slate-100'}`}>{device.errors.length ? device.errors.slice(-3).join(' | ') : 'none'}</b></span>
      </p>
    </div>
  );
}

export function PacketPane({ packets, selected, onSelect, onExport, onClear }) {
  if (!packets.length) {
    return <EmptyState title="No packets received" body="Connect an RNode, apply radio settings and switch the radio on. Packets the modem hears on those settings are listed here with their hex. Or press Load sample." />;
  }
  const current = packets.find((p) => p.n === selected) || packets[packets.length - 1];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-300">{packets.length} packets held, newest first</span>
        <span className="flex gap-1">
          <ToolbarButton icon={Download} label="Export CSV" onClick={onExport} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} />
        </span>
      </div>
      <DataTable
        dense
        maxHeight="9rem"
        rowKey="n"
        selectedKey={current.n}
        onRowClick={(p) => onSelect(p.n)}
        rows={[...packets].reverse()}
        columns={[
          { key: 'n', label: '#', align: 'right', width: '3rem' },
          { key: 't', label: 'Time' },
          { key: 'length', label: 'Len', align: 'right' },
          { key: 'rssi', label: 'RSSI', align: 'right', render: (p) => fmt(p.rssi) },
          { key: 'snr', label: 'SNR', align: 'right', render: (p) => fmt(p.snr, 2) },
          { key: 'preview', label: 'ASCII', render: (p) => <span className="block max-w-[16rem] truncate">{p.bytes.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')}</span> },
        ]}
      />
      <div data-testid="rnode-hex" className="overflow-x-auto rounded-md border border-slate-800 bg-slate-950 p-2 font-mono text-xs">
        <div className="mb-1 text-slate-300">Packet #{current.n}: {current.length} bytes</div>
        {hexDump(current.bytes).map((r) => (
          <div key={r.offset} className="flex gap-3 whitespace-pre">
            <span className="text-slate-400">{r.offset}</span>
            <span className="w-[47ch] shrink-0 text-slate-100">{r.hex}</span>
            <span className="text-cyan-300">{r.ascii}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LogPane({ log, onClear }) {
  const tone = { err: 'text-rose-300', ok: 'text-emerald-300', tx: 'text-cyan-300' };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-300">Frames sent (TX) and replies decoded</span>
        <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} />
      </div>
      <div className="space-y-0.5 font-mono text-xs">
        {log.length === 0 && <div className="text-slate-300">No traffic yet.</div>}
        {log.map((l, i) => (
          <div key={i} className={`break-all ${tone[l.kind] || 'text-slate-100'}`}><span className="text-slate-400">{l.t}</span> {l.text}</div>
        ))}
      </div>
    </div>
  );
}

export function EepromPane({ device, onUseStored }) {
  const { eeprom, eepromError } = device;
  return (
    <div className="space-y-2">
      {eepromError && <Message tone="rose">{eepromError}</Message>}
      {!eeprom ? (
        <EmptyState title="EEPROM not read" body='Press "Read EEPROM" to decode the provisioned product, serial and stored radio config.' />
      ) : (
        <div className="grid gap-x-6 gap-y-3 @md:grid-cols-2">
          <Rows items={[
            ['Provisioned', eeprom.provisioned ? 'yes (info lock 0x73)' : 'no'],
            ['Product', `${eeprom.productName} (0x${eeprom.product.toString(16).padStart(2, '0')})`],
            ['Model', `0x${eeprom.model.toString(16).padStart(2, '0')}`],
            ['Hardware revision', eeprom.hwRev],
            ['Serial (raw)', eeprom.serialHex],
            ['Made (raw)', eeprom.madeHex],
            ['Checksum (MD5 of product..made)', eeprom.checksumOk ? 'matches' : 'MISMATCH', eeprom.checksumOk ? 'text-emerald-300' : 'text-rose-300'],
            ['Signature block', eeprom.signaturePresent ? '128 bytes present (not verified here)' : 'blank'],
          ]}
          />
          <div className="space-y-2">
            <Rows items={[
              ['Stored config valid', eeprom.configValid ? 'yes' : 'no'],
              ['Stored frequency', eeprom.configValid ? fmtHz(eeprom.config.freqHz) : '-'],
              ['Stored bandwidth', eeprom.configValid ? fmtBw(eeprom.config.bwHz) : '-'],
              ['Stored SF', eeprom.configValid ? `SF${eeprom.config.sf}` : '-'],
              ['Stored CR', eeprom.configValid ? `4/${eeprom.config.cr}` : '-'],
              ['Stored TX power', eeprom.configValid ? `${eeprom.config.txPowerDbm} dBm` : '-'],
            ]}
            />
            <ToolbarButton icon={Upload} label="Copy stored config to form" disabled={!eeprom.configValid} onClick={onUseStored} title="Fills the form only; nothing is sent" />
          </div>
        </div>
      )}
      <p className="text-xs text-slate-300">Read only. EEPROM provisioning, signing and firmware flashing are not done by this tool; use the app&apos;s Firmware Flasher.</p>
    </div>
  );
}

export function ConfigPane({ text, onCopy, note }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-300">RNodeInterface block for the Reticulum config file, from the form</span>
        <ToolbarButton icon={Copy} label="Copy block" disabled={!text} onClick={onCopy} />
      </div>
      {note && <p role="status" className="text-xs text-emerald-300">{note}</p>}
      {text
        ? <pre data-testid="rnode-config" className="overflow-x-auto rounded-md border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-100">{text}</pre>
        : <Message tone="rose">Fix the radio settings first.</Message>}
    </div>
  );
}

export function CalcView({ f, setF, result }) {
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((s) => ({ ...s, [k]: v }));
  };
  const field = (label, key, aria, props = {}) => (
    <label className={LABEL}>{label}<input type="number" className={INPUT} value={f[key]} onChange={set(key)} aria-label={aria} {...props} /></label>
  );
  const maxToa = result.error ? 1 : Math.max(...result.perSf.map((r) => r.toa));
  return (
    <div className="flex min-w-0 flex-col gap-3 @md:flex-row @md:items-start">
      <div className="@container min-w-0 space-y-3 @md:w-[22rem] @md:shrink-0">
        <Section title="Modulation">
          <div className="grid grid-cols-2 gap-2">
            <label className={LABEL}>Spreading factor
              <select className={INPUT} value={f.sf} onChange={set('sf')} aria-label="Calc spreading factor">
                {SF_OPTIONS.map((s) => <option key={s} value={s}>SF{s}</option>)}
              </select>
            </label>
            <label className={LABEL}>Bandwidth
              <select className={INPUT} value={f.bwHz} onChange={set('bwHz')} aria-label="Calc bandwidth">
                {BANDWIDTHS_HZ.map((b) => <option key={b} value={b}>{fmtBw(b)}</option>)}
              </select>
            </label>
            <label className={LABEL}>Coding rate
              <select className={INPUT} value={f.cr} onChange={set('cr')} aria-label="Calc coding rate">
                {CR_OPTIONS.map((c) => <option key={c} value={c}>4/{c}</option>)}
              </select>
            </label>
            <label className={LABEL}>Low data rate opt.
              <select className={INPUT} value={f.ldro} onChange={set('ldro')} aria-label="LDRO">
                <option value="auto">auto (&gt;16 ms symbol)</option>
                <option value="on">on</option>
                <option value="off">off</option>
              </select>
            </label>
            {field('Payload (bytes)', 'payload', 'Payload bytes', { min: 0, max: 255 })}
            {field('Preamble (symbols)', 'preamble', 'Preamble', { min: 0 })}
            <label className="flex items-center gap-2 text-xs text-slate-200"><input type="checkbox" checked={f.implicit} onChange={set('implicit')} /> Implicit header</label>
            <label className="flex items-center gap-2 text-xs text-slate-200"><input type="checkbox" checked={f.crc} onChange={set('crc')} /> Payload CRC on</label>
          </div>
        </Section>
        <Section title="Link budget">
          <div className="grid grid-cols-2 gap-2">
            {field('Frequency (MHz)', 'freqMhz', 'Frequency')}
            {field('TX power (dBm)', 'txPower', 'TX power')}
            {field('TX antenna (dBi)', 'txGain', 'TX gain', { step: 0.1 })}
            {field('RX antenna (dBi)', 'rxGain', 'RX gain', { step: 0.1 })}
            {field('Cable loss (dB)', 'cable', 'Cable loss', { step: 0.1 })}
            {field('Noise figure (dB)', 'nf', 'Noise figure', { step: 0.5 })}
            {field('Fade margin (dB)', 'fade', 'Fade margin', { step: 1 })}
            <label className={LABEL}>Duty cycle
              <select className={INPUT} value={f.duty} onChange={set('duty')} aria-label="Duty cycle">
                <option value="1">1% (EU868 default)</option>
                <option value="0.1">0.1%</option>
                <option value="10">10% (869.4-869.65 MHz)</option>
                <option value="100">no limit (100%)</option>
              </select>
            </label>
          </div>
          <div className="mt-2"><Message>{REGION_NOTE}</Message></div>
        </Section>
      </div>

      <div className="@container min-w-0 flex-1 space-y-3">
        {result.error ? <Message tone="rose">{result.error}</Message> : (
          <>
            {result.warn && <Message>{result.warn}</Message>}
            <div className="grid grid-cols-2 gap-1.5 @sm:grid-cols-4">
              <Readout label="Time on air" value={fmt(result.toa.totalMs, 2)} unit="ms" />
              <Readout label="Bit rate" value={fmt(result.bitrate, 0)} unit="bps" />
              <Readout label="Sensitivity (est.)" value={fmt(result.sens, 1)} unit="dBm" />
              <Readout label="Free-space range" value={fmt(result.lb.rangeKm, result.lb.rangeKm < 10 ? 2 : 0)} unit="km" />
              <Readout size="sm" label="Symbol time" value={fmt(result.symbolMs, 3)} unit="ms" />
              <Readout size="sm" label="LDRO in use" value={result.toa.ldro ? 'on' : 'off'} />
              <Readout size="sm" label="Max path loss" value={fmt(result.lb.maxPathLossDb, 1)} unit="dB" />
              <Readout size="sm" label="Max msgs / hour" value={Number(f.duty) === 100 ? 'unlimited' : result.duty.maxMessagesPerHour} />
            </div>
            <Section title="Time on air by spreading factor">
              <table className="w-full font-mono text-xs">
                <thead className="text-left text-slate-300">
                  <tr><th className="w-12 pb-1">SF</th><th className="pb-1 text-right">ToA (ms)</th><th className="w-2/5 pb-1" aria-hidden="true" /><th className="pb-1 text-right">Msgs/h at duty</th></tr>
                </thead>
                <tbody>
                  {result.perSf.map((r) => (
                    <tr key={r.sf} className={`border-t border-slate-800/70 ${r.sf === Number(f.sf) ? 'bg-cyan-500/10 text-cyan-300' : 'text-slate-100'}`}>
                      <td className="py-0.5">SF{r.sf}</td>
                      <td className="py-0.5 text-right">{fmt(r.toa, 2)}</td>
                      <td className="px-3 py-0.5" aria-hidden="true"><div className="h-2 rounded-sm bg-cyan-400/70" style={{ width: `${Math.max(1, (r.toa / maxToa) * 100)}%` }} /></td>
                      <td className="py-0.5 text-right">{Number(f.duty) === 100 ? '-' : r.perHour}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
            <Section title="Detail">
              <Rows items={[
                ['Preamble time', `${fmt(result.toa.preambleMs, 2)} ms`],
                ['Payload symbols', result.toa.payloadSymbols],
                ['Payload time', `${fmt(result.toa.payloadMs, 2)} ms`],
                ['Duty-cycle budget per hour', `${fmt(result.duty.allowedMsPerHour / 1000, 0)} s (${f.duty}%)`],
                ['Minimum off time after one message', Number(f.duty) === 100 ? 'none' : `${fmt(result.duty.minOffTimeMs / 1000, 2)} s`],
                ['Path loss at 1 km (free space)', `${fmt(result.lb.fsplAt1kmDb, 2)} dB`],
              ]}
              />
            </Section>
          </>
        )}
        <p className="text-xs text-slate-300">
          Time on air follows Semtech AN1200.13. Sensitivity is the -174 + 10log10(BW) + NF + SNR-limit estimate, not a datasheet value.
          Range is free-space only and is an upper bound. The calculator runs offline and does not use the device.
        </p>
      </div>
    </div>
  );
}
