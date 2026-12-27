import React from 'react';
import { Copy, Download, Eye, Play, RefreshCw, Send, Trash2, Cpu } from 'lucide-react';
import { DataTable, EmptyState, Panel, Readout, ToolbarButton, Chip } from '../common/product';
import { csqQuality, rsrpQuality, rsrqQuality, smsLength, smsPartCount, QUICK_COMMANDS } from '../../utils/atModem.js';
import { signalStats } from '../../utils/atModemReport.js';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-emerald-400 disabled:opacity-60';
const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';

const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v);

/** 0 to 5 bars from RSRP when there is one, else from RSSI. Rough guide only. */
export function signalBars(rsrp, rssi) {
  const [v, steps] = typeof rsrp === 'number' ? [rsrp, [-80, -90, -100, -110]] : [rssi, [-70, -80, -90, -100]];
  if (typeof v !== 'number') return 0;
  const i = steps.findIndex((s) => v >= s);
  return i === -1 ? 1 : 5 - i;
}

function Bars({ count }) {
  const heights = ['h-3', 'h-5', 'h-7', 'h-9', 'h-11'];
  return (
    <div role="img" aria-label={`Signal ${count} of 5 bars`} data-testid="at-bars" data-bars={count} className="flex items-end gap-1">
      {heights.map((h, i) => <span key={h} className={`w-2.5 rounded-sm ${h} ${i < count ? 'bg-emerald-400' : 'bg-slate-800'}`} />)}
    </div>
  );
}

/** Always-visible module status: bars, operator, registration and the radio readouts. */
export function StatusBand({ identity, signal, operator, reg }) {
  const cell = signal?.cell;
  const rssi = signal?.csq?.dbm ?? null;
  const rsrp = signal?.cesq?.rsrpDbm ?? cell?.rsrp ?? null;
  const rsrq = signal?.cesq?.rsrqDb ?? cell?.rsrq ?? null;
  const sinr = cell?.sinr ?? null;
  const rat = (operator && !operator.error && operator.actText) || cell?.rat || cell?.system;
  return (
    <section aria-label="Module status" className="grid shrink-0 grid-cols-2 gap-2 @md:grid-cols-[minmax(23rem,2.2fr)_repeat(4,minmax(0,1fr))]">
      <div className="col-span-2 flex min-w-0 items-center gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 @md:col-span-1">
        <Bars count={signalBars(rsrp, rssi)} />
        <div className="min-w-0">
          <div className="truncate text-base font-bold text-slate-50">{(operator && !operator.error && operator.operator) || 'No operator read'}</div>
          <div className="text-slate-300">{rat || 'Access technology unknown'}{cell?.band ? ` · ${cell.band}` : ''}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {[['CREG', 'CS'], ['CGREG', 'PS'], ['CEREG', 'LTE']].map(([k, name]) => (
              <Chip key={k} accent={reg[k]?.registered ? 'emerald' : reg[k] ? 'amber' : 'sky'}>
                {name} {reg[k] ? (reg[k].registered ? (reg[k].stat === 5 ? 'roaming' : 'home') : 'no') : '?'}
              </Chip>
            ))}
            <Chip accent={identity?.sim === 'READY' ? 'emerald' : identity ? 'amber' : 'sky'}>SIM {identity?.sim || '?'}</Chip>
          </div>
        </div>
      </div>
      <Readout size="sm" label="RSRP" value={rsrp} unit="dBm" hint={rsrp === null ? 'not read' : rsrpQuality(rsrp)} />
      <Readout size="sm" label="RSRQ" value={rsrq} unit="dB" hint={rsrq === null ? 'not read' : rsrqQuality(rsrq)} />
      <Readout size="sm" label="RSSI" value={rssi} unit="dBm" hint={rssi === null ? 'not read' : csqQuality(rssi)} />
      <Readout size="sm" label="SINR" value={sinr} hint={sinr === null ? 'not read' : 'as reported'} />
    </section>
  );
}

function Props({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr]">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="border-b border-slate-800 py-1 pr-4 text-slate-400">{k}</dt>
          <dd className="break-all border-b border-slate-800 py-1 text-right font-bold text-slate-100">{dash(v)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

const Err = ({ children }) => (children ? <p role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-rose-200">{children}</p> : null);
const Note = ({ children }) => (children ? <p role="status" className="text-emerald-200">{children}</p> : null);

export function ModulePane({ identity, off, onIdentify }) {
  return (
    <Panel title="Identify module" icon={Cpu} actions={<ToolbarButton icon={Cpu} label="Identify" onClick={onIdentify} disabled={!!off} title={off || 'ATI, CGMI, CGMM, CGMR, CGSN, CIMI, CCID, CPIN?'} />}>
      {!identity ? (
        <EmptyState icon={Cpu} title="No module read yet" body="Connect the module's AT port, then press Read modem. To look around without hardware, press Load sample." />
      ) : (
        <div className="space-y-3">
          <Props rows={[
            ['Manufacturer', identity.manufacturer], ['Model', identity.model], ['Revision', identity.revision],
            ['IMEI', identity.imei], ['IMSI (SIM)', identity.imsi], ['ICCID (SIM)', identity.iccid],
            ['SIM state (CPIN?)', identity.sim || identity.simError],
            ['Family from reply text', identity.family === 'unknown' ? 'not recognised' : identity.family],
          ]} />
          <p className="text-slate-400">IMEI, IMSI and ICCID identify you. The exported report masks them unless you tick "IDs in report".</p>
          <div>
            <div className={LABEL}>ATI raw reply</div>
            <Err>{identity.atiError}</Err>
            <pre className="whitespace-pre-wrap break-all rounded border border-slate-800 bg-slate-950 p-2 text-slate-100">{identity.ati.join('\n') || '(no lines)'}</pre>
          </div>
        </div>
      )}
    </Panel>
  );
}

export function SignalChart({ points }) {
  if (points.length < 2) {
    return <div className="flex h-32 items-center justify-center rounded border border-slate-800 bg-slate-950 px-3 text-center text-slate-400">Read the signal twice or more, or turn on polling, to draw the chart.</div>;
  }
  const W = 600;
  const H = 160;
  const x = (i) => (i / (points.length - 1)) * W;
  const y = (v) => H - ((Math.min(-40, Math.max(-120, v)) + 120) / 80) * H;
  const series = (key, color) => {
    const pts = points.map((p, i) => [i, p[key]]).filter(([, v]) => typeof v === 'number');
    if (pts.length < 2) return null;
    return <polyline fill="none" className={color} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" points={pts.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />;
  };
  return (
    <div>
      <div className="flex gap-1.5">
        <div aria-hidden="true" className="flex flex-col justify-between text-right text-[11px] text-slate-400"><span>-40</span><span>-60</span><span>-80</span><span>-100</span><span>-120</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="RSSI and RSRP over time, -120 to -40 dBm" className="h-40 min-w-0 flex-1 rounded border border-slate-800 bg-slate-950">
          {[-100, -80, -60].map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="text-slate-800" stroke="currentColor" />)}
          {series('rssi', 'text-sky-400')}
          {series('rsrp', 'text-emerald-400')}
        </svg>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-slate-300">
        <span><b className="text-sky-300">RSSI</b> from CSQ</span>
        <span><b className="text-emerald-300">RSRP</b> from CESQ or cell info</span>
        <span>dBm, oldest to newest</span>
      </div>
    </div>
  );
}

export function SignalPane({ signal, history, off, cellCommand, onRead, onClear, onCsv }) {
  const cell = signal?.cell;
  const stats = [['RSSI dBm', 'rssi'], ['RSRP dBm', 'rsrp'], ['RSRQ dB', 'rsrq']].map(([name, key]) => ({ name, ...signalStats(history, key) }));
  return (
    <>
      <Panel
        title={`Signal log (${history.length})`}
        actions={(
          <>
            <ToolbarButton icon={RefreshCw} label="Read now" onClick={onRead} disabled={!!off} title={off || `AT+CSQ, AT+CESQ${cellCommand ? `, ${cellCommand}` : ''}`} />
            <ToolbarButton icon={Download} label="CSV" onClick={onCsv} disabled={!history.length} title="Save the signal log as CSV" />
            <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} disabled={!history.length} />
          </>
        )}
      >
        <div className="space-y-2">
          <SignalChart points={history} />
          <DataTable
            dense
            rowKey="name"
            rows={stats}
            columns={[['name', 'Series'], ['last', 'Last'], ['min', 'Min'], ['avg', 'Avg'], ['max', 'Max']].map(([key, label], i) => ({ key, label, align: i ? 'right' : 'left', render: (r) => dash(r[key]) }))}
          />
        </div>
      </Panel>
      <Panel title="Serving cell">
        <div className="space-y-2">
          <Err>{signal?.csqError && `CSQ: ${signal.csqError}`}</Err>
          <Err>{signal?.cesqError && `CESQ: ${signal.cesqError}`}</Err>
          <Err>{signal?.cellError && `Cell info: ${signal.cellError}`}</Err>
          {cell ? (
            <Props rows={[
              ['System', cell.rat || cell.system], ['Operator (MCC-MNC)', cell.mcc && cell.mnc ? `${cell.mcc}-${cell.mnc}` : null],
              ['Cell ID', cell.cellId], ['TAC / LAC', cell.tac], ['Band', cell.band], ['EARFCN', cell.earfcn], ['PCI', cell.pci],
              ['CSQ index / BER', signal.csq ? `${signal.csq.rssi} / ${signal.csq.berText ?? '?'}` : null],
              ['Read at', signal.at],
            ]} />
          ) : (
            <p className="text-slate-400">{cellCommand ? `No serving cell read yet (${cellCommand}).` : 'Serving cell is read for SIMCom and Quectel only. Change Vendor if that is what you have.'}</p>
          )}
        </div>
      </Panel>
    </>
  );
}

export function NetworkPane({ reg, operator, off, onRead }) {
  const rows = [['CREG', '2G/3G voice'], ['CGREG', 'GPRS data'], ['CEREG', 'LTE']].map(([k, what]) => ({ k, what, r: reg[k] }));
  return (
    <>
      <Panel title="Registration" actions={<ToolbarButton icon={RefreshCw} label="Read" onClick={onRead} disabled={!!off} title={off || 'AT+CREG?, CGREG?, CEREG?, COPS?'} />}>
        <DataTable
          rowKey="k"
          rows={rows}
          columns={[
            { key: 'k', label: 'Query' },
            { key: 'what', label: 'Domain' },
            { key: 'state', label: 'State', render: ({ r }) => (r ? <span className={r.registered ? 'font-bold text-emerald-300' : 'font-bold text-amber-300'}>{r.error || r.statusText}</span> : 'not read') },
            { key: 'lac', label: 'LAC/TAC', render: ({ r }) => dash(r?.lac) },
            { key: 'ci', label: 'Cell', render: ({ r }) => dash(r?.ci) },
          ]}
        />
        <p className="mt-2 text-slate-400">Unsolicited +CREG / +CGREG / +CEREG lines update this table as they arrive.</p>
      </Panel>
      <Panel title="Operator">
        <Err>{operator?.error}</Err>
        {operator && !operator.error ? (
          <Props rows={[['Operator', operator.operator || 'none registered'], ['Access technology', operator.actText], ['Selection mode', operator.modeText]]} />
        ) : !operator && <p className="text-slate-400">Press Read to query the current operator. This is not a network scan.</p>}
      </Panel>
    </>
  );
}

export function ApnPane({ contexts, attached, form, onForm, message, off, onRead, onSet }) {
  const list = Array.isArray(contexts) ? contexts : [];
  return (
    <>
      <Panel title="PDP contexts" actions={<ToolbarButton icon={RefreshCw} label="Read" onClick={onRead} disabled={!!off} title={off || 'AT+CGDCONT?, CGATT?, CGACT?, CGPADDR'} />}>
        <Err>{contexts?.error}</Err>
        <p className="mb-2 text-slate-300">
          Packet service: <b className={attached ? 'text-emerald-300' : 'text-slate-100'}>{attached === null ? 'not read' : attached ? 'attached' : 'detached'}</b>
        </p>
        <DataTable
          rowKey="cid"
          rows={list}
          onRowClick={(c) => onForm({ cid: c.cid, type: ['IP', 'IPV6', 'IPV4V6'].includes(c.type) ? c.type : 'IP', apn: c.apn })}
          selectedKey={Number(form.cid)}
          empty={contexts === null ? 'Not read yet.' : 'No contexts stored.'}
          columns={[
            { key: 'cid', label: 'CID' },
            { key: 'type', label: 'Type' },
            { key: 'apn', label: 'APN', render: (c) => c.apn || '(empty)' },
            { key: 'active', label: 'State', render: (c) => (c.active === undefined ? '—' : <b className={c.active ? 'text-emerald-300' : 'text-slate-300'}>{c.active ? 'active' : 'inactive'}</b>) },
            { key: 'ip', label: 'IP address', render: (c) => dash(c.ip) },
          ]}
        />
      </Panel>
      <Panel title="Set APN">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className={LABEL}>Context id</span>
            <input className={`${FIELD} w-20`} type="number" min="1" max="16" value={form.cid} onChange={(e) => onForm({ ...form, cid: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1"><span className={LABEL}>PDP type</span>
            <select className={FIELD} value={form.type} onChange={(e) => onForm({ ...form, type: e.target.value })}>
              {['IP', 'IPV6', 'IPV4V6'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex min-w-40 flex-1 flex-col gap-1"><span className={LABEL}>APN</span>
            <input className={FIELD} data-testid="at-apn" value={form.apn} placeholder="from your SIM provider" maxLength={100} onChange={(e) => onForm({ ...form, apn: e.target.value })} />
          </label>
          <ToolbarButton icon={Send} label="Set APN" onClick={onSet} disabled={!!off} title={off || 'AT+CGDCONT=cid,"type","apn"'} />
        </div>
        <div className="mt-2 space-y-1">
          <Note>{message}</Note>
          <p className="text-slate-400">Click a row to copy it into the form. Setting an APN does not attach or activate data, and AT+CGDCONT has no user or password.</p>
        </div>
      </Panel>
    </>
  );
}

export function SmsPane({ messages, open, newSms, form, status, off, onForm, onLoad, onOpen, onReadIndex, onDelete, onSend, onDismiss }) {
  const length = smsLength(form.body);
  const parts = smsPartCount(form.body);
  return (
    <>
      {newSms && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-200">
          <b>New message stored at index {newSms.index} (+CMTI).</b>
          <ToolbarButton icon={Eye} label="Read it" onClick={() => onReadIndex(newSms.index)} disabled={!!off} title={off} />
          <ToolbarButton label="Dismiss" onClick={onDismiss} />
        </div>
      )}
      <Panel
        title="SMS inbox"
        padded={false}
        actions={(
          <>
            <ToolbarButton icon={RefreshCw} label="Load" onClick={onLoad} disabled={!!off} title={off || 'AT+CMGF=1, AT+CMGL="ALL"'} />
            <input className={`${FIELD} w-20`} inputMode="numeric" aria-label="Message index" placeholder="index" value={form.index} onChange={(e) => onForm({ ...form, index: e.target.value })} />
            <ToolbarButton label="Read index" onClick={() => onReadIndex(form.index)} disabled={!!off || form.index === ''} title={off} />
            <ToolbarButton icon={Trash2} variant="danger" label="Delete index" onClick={() => onDelete(form.index)} disabled={!!off || form.index === ''} title={off} />
          </>
        )}
      >
        <DataTable
          dense
          maxHeight="14rem"
          rowKey="index"
          rows={messages || []}
          onRowClick={onOpen}
          selectedKey={open?.index}
          empty={messages === null ? 'Not loaded. Press Load.' : 'No messages stored.'}
          columns={[
            { key: 'index', label: '#', align: 'right' },
            { key: 'status', label: 'Status', render: (m) => <span className={`whitespace-nowrap ${m.status === 'REC UNREAD' ? 'font-bold text-emerald-300' : ''}`}>{m.status}</span> },
            { key: 'sender', label: 'Number', render: (m) => <span className="whitespace-nowrap">{m.sender || 'unknown'}</span> },
            { key: 'body', label: 'Message', render: (m) => <span className="line-clamp-1 break-all">{m.body || '(empty)'}</span> },
          ]}
        />
        {open && (
          <div className="border-t border-slate-700 bg-slate-950 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-300">#{open.index} {open.status} · <b className="text-slate-100">{open.sender || 'unknown'}</b> · {open.timestamp || 'no time stamp'}</span>
              <ToolbarButton icon={Trash2} variant="danger" label="Delete" onClick={() => onDelete(open.index)} disabled={!!off} title={off} />
            </div>
            <pre className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-50">{open.body || '(empty body)'}</pre>
          </div>
        )}
      </Panel>
      <Panel title="Send (text mode)">
        <div className="space-y-2">
          <label className="flex flex-wrap items-center gap-2"><span className={`${LABEL} w-16`}>To</span>
            <input className={`${FIELD} flex-1`} value={form.to} placeholder="+15550100" onChange={(e) => onForm({ ...form, to: e.target.value })} />
          </label>
          <label className="flex flex-wrap items-start gap-2"><span className={`${LABEL} w-16 pt-1`}>Text</span>
            <textarea className={`${FIELD} min-h-[4.5rem] flex-1`} value={form.body} onChange={(e) => onForm({ ...form, body: e.target.value })} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={parts > 1 ? 'text-amber-300' : 'text-slate-400'}>{length} characters, {parts} part(s){parts > 1 ? '; many modules reject more than 160 in text mode' : ''}</span>
            <ToolbarButton icon={Send} label="Send SMS" onClick={onSend} disabled={!!off} title={off || 'Sends to the number above; there is no confirm step'} />
          </div>
          <Note>{status}</Note>
        </div>
      </Panel>
    </>
  );
}

export function GnssPane({ gnss, status, off, vendor, onStart, onRead, onStop, onCopy }) {
  const speed = gnss?.speedKmh ?? gnss?.speed;
  return (
    <Panel
      title="GNSS receiver"
      actions={(
        <>
          <ToolbarButton icon={Play} label="Start" onClick={onStart} disabled={!!off} title={off || (vendor === 'quectel' ? 'AT+QGPS=1' : 'AT+CGPS=1')} />
          <ToolbarButton icon={RefreshCw} label="Read fix" onClick={onRead} disabled={!!off} title={off || (vendor === 'quectel' ? 'AT+QGPSLOC=2' : 'AT+CGPSINFO')} />
          <ToolbarButton label="Stop" onClick={onStop} disabled={!!off} title={off || (vendor === 'quectel' ? 'AT+QGPSEND' : 'AT+CGPS=0')} />
        </>
      )}
    >
      <div className="space-y-2">
        <Note>{status}</Note>
        {!gnss && <p className="text-slate-400">No fix read yet. Start the receiver, wait outdoors for a minute or more, then Read fix.</p>}
        {gnss && !gnss.fix && <p className="text-amber-200">No fix yet. Keep the antenna in open sky.</p>}
        {gnss?.fix && (
          <>
            <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
              <Readout label="Latitude" value={gnss.lat} unit="°" />
              <Readout label="Longitude" value={gnss.lon} unit="°" />
            </div>
            <ToolbarButton icon={Copy} label="Copy coordinates" onClick={onCopy} />
            <Props rows={[
              ['Altitude (m)', gnss.alt], [vendor === 'quectel' ? 'Speed (km/h)' : 'Speed (knots)', speed], ['Course (°)', gnss.course ?? gnss.cog],
              ['Date (ddmmyy)', gnss.date], ['UTC time (hhmmss)', gnss.utc],
              ...(gnss.satellites !== undefined ? [['Satellites', gnss.satellites]] : []),
              ...(gnss.fixType ? [['Fix type', gnss.fixType]] : []),
            ]} />
            <div>
              <div className={LABEL}>Raw reply</div>
              <pre className="whitespace-pre-wrap break-all rounded border border-slate-800 bg-slate-950 p-2 text-slate-100">{gnss.raw}</pre>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

export function CommandsPane({ off, last, custom, onCustom, onQuick, onRunList, lastError }) {
  return (
    <>
      <Panel title="Quick commands">
        <div className="space-y-2">
          {[...new Set(QUICK_COMMANDS.map((q) => q.group))].map((group) => (
            <div key={group} className="flex flex-wrap items-center gap-1">
              <span className={`${LABEL} w-20`}>{group}</span>
              {QUICK_COMMANDS.filter((q) => q.group === group).map((q) => (
                <button key={q.cmd} type="button" onClick={() => onQuick(q.cmd)} disabled={!!off} title={off || q.cmd} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200 hover:border-emerald-400 disabled:opacity-50">{q.label}</button>
              ))}
            </div>
          ))}
          {last && (
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="font-bold text-emerald-300">&gt; {last.cmd}</div>
              {last.lines.map((l, i) => <div key={i} className="break-all text-slate-100">{l}</div>)}
              <div className={last.ok ? 'text-emerald-300' : 'text-rose-300'}>{last.ok ? 'OK' : lastError}</div>
            </div>
          )}
        </div>
      </Panel>
      <Panel title="Your command list" actions={<ToolbarButton icon={Play} label="Run list" onClick={onRunList} disabled={!!off} title={off || 'Runs in order, stops at the first failure'} />}>
        <textarea className={`${FIELD} min-h-[8rem] w-full`} aria-label="Your command list" value={custom} onChange={(e) => onCustom(e.target.value)} spellCheck={false} />
        <p className="mt-1 text-slate-400">One command per line; # starts a comment. Saved in this browser, except lines holding a PIN or password.</p>
      </Panel>
    </>
  );
}

export function ConsoleDock({ log, logRef, off, input, onInput, onKey, onSend, onCopy, onClear }) {
  return (
    <section aria-label="AT console" className="flex min-h-[18rem] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1">
        <h3 className="mr-auto text-xs font-bold uppercase tracking-wider text-slate-100">AT console and URC log</h3>
        <ToolbarButton icon={Copy} label="Copy" onClick={onCopy} disabled={!log.length} />
        <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} disabled={!log.length} />
      </header>
      <div ref={logRef} className="min-h-0 flex-1 basis-0 overflow-auto p-2 leading-relaxed">
        {log.length === 0 && <div className="text-slate-400">No traffic yet. Every command and reply appears here; unsolicited lines are marked URC.</div>}
        {log.map((e) => (
          <div key={e.id} className="whitespace-pre-wrap break-all">
            <span className="text-slate-400">{e.ts} </span>
            {e.dir === 'tx' && <span className="font-bold text-emerald-300">&gt; {e.text}</span>}
            {e.dir === 'rx' && <span className="text-slate-100">{e.text}</span>}
            {e.dir === 'urc' && <span className="text-amber-300">URC {e.text}</span>}
            {e.dir === 'sys' && <span className="text-rose-300">[{e.text}]</span>}
          </div>
        ))}
      </div>
      <div className="flex shrink-0 gap-1.5 border-t border-slate-800 p-2">
        <input className={`${FIELD} flex-1`} placeholder={off || 'AT+CSQ  (Enter sends, arrows recall)'} value={input} onChange={(e) => onInput(e.target.value)} onKeyDown={onKey} disabled={!!off} aria-label="AT command" />
        <ToolbarButton icon={Send} label="Send" onClick={onSend} disabled={!!off || !input.trim()} title={off} />
      </div>
    </section>
  );
}
