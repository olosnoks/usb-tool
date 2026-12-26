import React from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { DataTable } from '../../common/product';
import { COMMON_DTCS } from '../../../utils/canBusDriver';
import { UDS_DIDS } from '../../../utils/canTools';
import { Check, FIELD, Head, KEY, KEY_DANGER, KEY_WARN, LABEL } from './shared';

const GAUGES = [
  ['rpm', 'Engine speed', 'rpm', 0, 8000, 0x0c],
  ['speed', 'Vehicle speed', 'km/h', 0, 240, 0x0d],
  ['temp', 'Coolant', '°C', -40, 150, 0x05],
  ['load', 'Engine load', '%', 0, 100, 0x04],
  ['throttle', 'Throttle', '%', 0, 100, 0x11],
  ['voltage', 'Module voltage', 'V', 8, 18, 0x42]
];

/** A 240 degree dial. */
export function Gauge({ label, unit, min, max, value, pid }) {
  const known = typeof value === 'number';
  const share = known ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const arc = 'M 18 84 A 44 44 0 1 1 94 84'; // 240 degrees around (56, 62)
  const length = (240 / 360) * 2 * Math.PI * 44;
  return (
    <figure className="flex min-w-0 flex-col items-center" data-gauge={label}>
      <svg viewBox="0 0 112 96" className="w-full max-w-[9.5rem]" aria-hidden="true">
        <path d={arc} fill="none" stroke="currentColor" strokeWidth="8" className="text-slate-800" />
        <path d={arc} fill="none" stroke="currentColor" strokeWidth="8" strokeDasharray={`${(share * length).toFixed(1)} 400`} className="text-pink-400" />
        <text x="56" y="66" textAnchor="middle" fill="currentColor" className="text-[21px] font-bold text-slate-100">{known ? value : value === 'n/a' ? 'n/a' : '--'}</text>
        <text x="56" y="80" textAnchor="middle" fill="currentColor" className="text-[11px] text-slate-400">{unit}</text>
      </svg>
      <figcaption className="text-center text-xs text-slate-300">{label} <span className="text-slate-400">({pid.toString(16).toUpperCase().padStart(2, '0')})</span></figcaption>
      {known && <span className="sr-only">{value} {unit}</span>}
    </figure>
  );
}

export function ObdView({ values, live, onLive, busy, onReadInfo, onScanPids, onReadDtcs, onClearDtcs, vin, ecus, pids, dtcs, dtcStatus, scanning, blocked }) {
  const off = { disabled: !!blocked, title: blocked || undefined };
  const columns = [
    { key: 'code', label: 'Code', render: (d) => <b className="text-rose-300">{d.code}</b> },
    { key: 'status', label: 'Status', render: (d) => <span className={d.status === 'Stored' ? 'text-rose-300' : 'text-amber-300'}>{d.status}</span> },
    { key: 'text', label: 'Description', render: (d) => <span className="text-slate-100">{COMMON_DTCS[d.code] || 'Vehicle Manufacturer Specific Code'}</span> }
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Head title="Live data" note="mode 01, polled one PID at a time">
        <button type="button" className={live ? KEY_WARN : KEY} aria-pressed={live} onClick={onLive} {...off}>{live ? 'Stop live gauges' : 'Start live gauges'}</button>
      </Head>
      <div className="grid grid-cols-2 gap-2 rounded border border-slate-800 bg-slate-950 p-2 @sm:grid-cols-3 @lg:grid-cols-6">
        {GAUGES.map(([key, label, unit, min, max, pid]) => <Gauge key={key} label={label} unit={unit} min={min} max={max} pid={pid} value={values[key]} />)}
      </div>
      <div className="grid min-w-0 gap-4 @md:grid-cols-[1.4fr_1fr]">
        <div className="flex min-w-0 flex-col gap-2">
          <Head title="Trouble codes" note={dtcStatus}>
            <button type="button" className={KEY} onClick={onReadDtcs} {...off} disabled={!!blocked || scanning}><RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} /> Read codes</button>
            <button type="button" className={KEY_DANGER} onClick={onClearDtcs} {...off} disabled={!!blocked || scanning || !dtcs.length}>Clear codes (04)</button>
          </Head>
          <DataTable dense columns={columns} rows={dtcs} rowKey={(d) => `${d.status}-${d.code}`} empty={dtcStatus === null ? 'Not read yet. Read codes queries modes 03, 07 and 0A.' : 'No trouble codes reported.'} />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Head title="Vehicle and ECU">
            <button type="button" className={KEY} onClick={onReadInfo} {...off} disabled={!!blocked || !!busy}>{busy === 'info' ? 'Reading...' : 'Read VIN & ECU info'}</button>
          </Head>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-testid="can-vehicle-info">
            <dt className={LABEL}>VIN</dt>
            <dd className="break-all font-bold text-pink-300">{vin || '--'}</dd>
            {(ecus || []).map((e) => (
              <React.Fragment key={e.ecu}>
                <dt className={LABEL}>ECU {e.ecu.toString(16).toUpperCase()}</dt>
                <dd className="text-slate-100">{e.name || 'name not reported'}{e.calibrationIds.length > 0 && <span className="block text-slate-300">CAL ID {e.calibrationIds.join(', ')}</span>}</dd>
              </React.Fragment>
            ))}
            {ecus && ecus.length === 0 && <><dt className={LABEL}>ECU</dt><dd className="text-slate-300">No calibration ID or name reported.</dd></>}
          </dl>
          <Head title="Supported PIDs" note={pids ? `${pids.length}` : ''}>
            <button type="button" className={KEY} onClick={onScanPids} {...off} disabled={!!blocked || !!busy}>{busy === 'pids' ? 'Scanning...' : 'Scan PIDs'}</button>
          </Head>
          {pids ? (
            <table className="w-full text-xs">
              <tbody>
                {pids.map((r) => (
                  <tr key={r.pid} className="border-b border-slate-800">
                    <td className="py-0.5 pr-2 font-bold text-pink-300">{r.pid.toString(16).toUpperCase().padStart(2, '0')}</td>
                    <td className="py-0.5 text-slate-300">{r.name}</td>
                    <td className="py-0.5 text-right font-bold tabular-nums text-slate-100">{String(r.value)} {r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-xs text-slate-300">Not scanned yet.</p>}
        </div>
      </div>
    </div>
  );
}

const Row = ({ label, children }) => (
  <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1.5">
    <span className={`${LABEL} w-32`}>{label}</span>
    {children}
  </div>
);

/** UDS: services on the left, the response console on the right. */
export function UdsView({ u, set, act, busy, log, blocked }) {
  const off = { disabled: !!blocked || !!busy, title: blocked || undefined };
  const input = (field, label, width, extra = {}) => (
    <input aria-label={label} title={label} value={u[field]} onChange={(e) => set(field, e.target.value)} className={`${FIELD} ${width}`} {...extra} />
  );
  return (
    <div className="grid min-h-0 min-w-0 flex-1 gap-3 @md:grid-cols-[1.35fr_1fr]">
      <div className="flex min-w-0 flex-col gap-2 @md:overflow-auto">
        <Head title="UDS (ISO 14229) over ISO-TP" note="one ECU, by physical IDs" />
        {blocked && <p className="text-xs text-amber-300">Requests are off: {blocked}</p>}
        <Row label="Addressing">
          <span className="text-xs text-slate-300">request</span>{input('tx', 'Request ID', 'w-20 !text-pink-300')}
          <span className="text-xs text-slate-300">response</span>{input('rx', 'Response ID', 'w-20 !text-pink-300')}
          <Check label="29-bit IDs" checked={u.extended} onChange={(v) => set('extended', v)} />
          <Check label="TesterPresent keep-alive" checked={u.testerPresent} disabled={!!blocked} onChange={(v) => set('testerPresent', v)} />
        </Row>
        <Row label="Session (10)">
          <button type="button" className={KEY} {...off} onClick={() => act.session(0x01, 'Default')}>Default</button>
          <button type="button" className={KEY} {...off} onClick={() => act.session(0x03, 'Extended')}>Extended</button>
        </Row>
        <Row label="Read">
          <button type="button" className={KEY} {...off} onClick={act.ident}>Identification</button>
          <button type="button" className={KEY} {...off} onClick={act.dtcs}>DTCs (19 02)</button>
          {input('did', 'DID to read', 'w-16', { list: 'can-uds-dids' })}
          <datalist id="can-uds-dids">
            {Object.entries(UDS_DIDS).map(([did, name]) => <option key={did} value={Number(did).toString(16).toUpperCase()}>{name}</option>)}
          </datalist>
          <button type="button" className={KEY} {...off} onClick={act.readDid}>Read DID</button>
        </Row>
        <Row label="Memory (23)">
          {input('memAddr', 'Start address (hex)', 'w-32', { placeholder: 'address (hex)' })}
          {input('memSize', 'Bytes (decimal)', 'w-14')}
          <button type="button" className={KEY} {...off} onClick={act.memRead}>Read memory</button>
        </Row>
        <Row label="Raw request">
          {input('raw', 'Raw request bytes', 'w-44', { onKeyDown: (e) => { if (e.key === 'Enter' && !blocked && !busy) act.raw(); } })}
          <button type="button" className={KEY} {...off} onClick={act.raw}><Send className="h-3.5 w-3.5" /> Send</button>
        </Row>
        <p className="pt-1 text-xs font-bold uppercase tracking-wide text-amber-300">Services that act on the ECU (each asks for confirmation before it is sent)</p>
        <Row label="Clear and reset">
          <button type="button" className={KEY_DANGER} {...off} onClick={act.clear}>Clear DTCs (14)</button>
          <button type="button" className={KEY_DANGER} {...off} onClick={act.reset}>ECU reset (11 01)</button>
        </Row>
        <Row label="Routine (31)">
          <select aria-label="Routine action" value={u.routineType} onChange={(e) => set('routineType', e.target.value)} className={FIELD}>
            <option value={1}>start</option><option value={2}>stop</option><option value={3}>request results</option>
          </select>
          {input('routineId', 'Routine ID (hex)', 'w-16')}
          {input('routineOpt', 'Option bytes (hex)', 'w-36', { placeholder: 'option bytes' })}
          <button type="button" className={KEY_WARN} {...off} onClick={act.routine}>Run</button>
        </Row>
        <Row label="Write DID (2E)">
          {input('writeDid', 'DID to write', 'w-16')}
          {input('writeData', 'Data bytes (hex)', 'w-48', { placeholder: 'data bytes (hex)' })}
          <button type="button" className={KEY_DANGER} {...off} onClick={act.write}>Write</button>
        </Row>
        <Row label="Security (27)">
          {input('secLevel', 'Odd request-seed level', 'w-12')}
          <button type="button" className={KEY} {...off} onClick={act.seed}>Request seed</button>
          {u.seed && <span className="text-xs text-slate-300">seed <b className="text-pink-300">{u.seed}</b></span>}
          {input('key', 'Key (hex) you computed', 'w-44', { placeholder: 'key you computed (hex)' })}
          <button type="button" className={KEY_WARN} {...off} onClick={act.sendKey}>Send key</button>
        </Row>
        <p className="text-xs text-slate-300">This tool never computes, guesses or brute-forces keys: enter the key your own algorithm or the vendor's documentation gives. Wrong keys count against the ECU's attempt limit.</p>
        <Row label="Comm control (28)">
          {input('commType', 'Communication type (hex, 01 = normal messages)', 'w-12')}
          <button type="button" className={KEY_WARN} {...off} onClick={() => act.comm(0x00)}>Enable (00)</button>
          <button type="button" className={KEY_DANGER} {...off} onClick={() => act.comm(0x03)}>Disable (03)</button>
        </Row>
        <Row label="DTC setting (85)">
          <select aria-label="DTC setting" value={u.dtcSetting} onChange={(e) => set('dtcSetting', e.target.value)} className={FIELD}>
            <option value="01">on (01)</option><option value="02">off (02)</option>
          </select>
          <button type="button" className={KEY_WARN} {...off} onClick={act.dtcSetting}>Apply</button>
        </Row>
      </div>
      <div className="flex min-h-[220px] min-w-0 flex-col gap-2">
        <Head title="Console" note={busy ? 'waiting for the ECU...' : ''}>
          <button type="button" className={KEY} disabled={!log.length} onClick={act.clearLog}>Clear console</button>
        </Head>
        <div className="relative min-h-[180px] flex-1 rounded border border-slate-800 bg-slate-950">
          <div className="absolute inset-0 overflow-auto p-2 text-xs" data-testid="can-uds-log">
            {log.length === 0 && <div className="text-slate-300">Requests and responses appear here.</div>}
            {log.map((l, i) => (
              <div key={i} className={l.kind === 'error' ? 'text-rose-300' : l.kind === 'ok' ? 'text-emerald-300' : 'text-slate-100'}>
                <span className="text-slate-400">{l.time} {l.dir}</span> {l.text}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
