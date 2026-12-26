// Panes of the BLE explorer: device card, GATT tree, characteristic detail and
// the notification / log dock. Presentation only; state lives in BleExplorer.
import React, { useState } from 'react';
import {
  Bell, BellOff, Cpu, Download, KeyRound, Network, RefreshCw, Search, SlidersHorizontal, Tag,
  TerminalSquare, X
} from 'lucide-react';
import { Panel, DataTable, ToolbarButton, Chip } from '../../common/product';
import { looksLikeUart, uartProfileFor } from '../../../utils/bleSerial';
import { utf8Text, notifyRate } from '../../../utils/bleView';
import { WriteComposer } from './BleWriteAndDfu';

const PROPS = [
  ['read', 'Read', 'R', 'sky'],
  ['write', 'Write', 'W', 'amber'],
  ['writeWithoutResponse', 'Write without response', 'WNR', 'amber'],
  ['notify', 'Notify', 'N', 'emerald'],
  ['indicate', 'Indicate', 'I', 'violet']
];

export const hex16 = (n) => `0x${n.toString(16).padStart(4, '0')}`;
const shortId = (x) => (x.short != null ? hex16(x.short) : `${x.uuid.slice(0, 8)}…`);
const clock = (ts) => {
  const d = new Date(ts);
  return `${d.toLocaleTimeString([], { hour12: false })}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};

const summary = (val) => {
  if (!val) return '';
  if (val.error) return 'refused';
  if (val.decoded) return val.decoded.text;
  return val.hex ?? '';
};

export function DeviceCard({ device, tree, source, connected, fileInfo, adv, advSupported, advWatching, onWatch, onStopWatch }) {
  const chars = tree.reduce((a, s) => a + s.characteristics.length, 0);
  const descs = tree.reduce((a, s) => a + s.characteristics.reduce((b, c) => b + (c.descriptors?.length || 0), 0), 0);
  const link = source === 'sample' ? 'Sample' : source === 'file' ? 'From file' : connected ? 'Linked' : 'Link down';
  const dot = connected ? 'bg-emerald-400' : source === 'live' ? 'bg-slate-600' : 'bg-amber-400';
  const stat = (label, value) => (
    <div className="whitespace-nowrap text-xs">
      <span className="uppercase tracking-wider text-slate-400">{label}</span>{' '}
      <span className="text-sm font-bold tabular-nums text-slate-100">{value}</span>
    </div>
  );
  return (
    <section className="shrink-0 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2" data-testid="ble-device">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-52">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
            <span className="truncate font-display text-lg font-bold text-slate-50">{device?.name || '(no name)'}</span>
            <span className="whitespace-nowrap text-xs font-bold uppercase text-slate-300">{link}</span>
          </div>
          <div className="break-all text-xs text-slate-400">ID <span className="text-slate-200">{device?.id || 'unknown'}</span></div>
          {fileInfo && (
            <div className="break-all text-xs text-slate-400">{fileInfo.name}{fileInfo.exportedAt ? ` · exported ${fileInfo.exportedAt.slice(0, 19).replace('T', ' ')} UTC` : ''}</div>
          )}
        </div>
        {stat('RSSI', adv?.rssi != null ? `${adv.rssi} dBm` : '--')}
        {stat('TX power', adv?.txPower != null ? `${adv.txPower} dBm` : '--')}
        {stat('Services', tree.length)}
        {stat('Chars', chars)}
        {stat('Desc', descs)}
      </div>
      {source === 'live' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2 text-xs" data-testid="ble-adv">
          <span className="uppercase tracking-wider text-slate-400">Advertisements</span>
          {!advSupported && (
            <span className="text-slate-300">
              Advertisement watching is not supported in this browser (watchAdvertisements is missing; in Chrome it may be behind
              chrome://flags/#enable-experimental-web-platform-features), so RSSI is not available.
            </span>
          )}
          {advSupported && (advWatching
            ? <ToolbarButton label="Stop watching" active onClick={onStopWatch} />
            : <ToolbarButton label="Watch advertisements" onClick={onWatch} />)}
          {advSupported && !adv && <span className="text-slate-300">{advWatching ? 'Waiting for the next advertisement from this device…' : 'Not watching.'}</span>}
          {adv && (
            <span className="break-all text-slate-200">
              {new Date(adv.ts).toLocaleTimeString()} ·{' '}
              {adv.manufacturerData.length === 0
                ? 'No manufacturer data in this advertisement.'
                : adv.manufacturerData.map((m) => `manufacturer 0x${m.companyId.toString(16).padStart(4, '0')}: ${m.hex || '(empty)'}`).join(' · ')}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

export function GattTree({ tree, values, selectedKey, onSelect, filter, onFilter, onUseAsSerial, serialBusy, offlineReason }) {
  return (
    <Panel
      title="GATT server"
      icon={Network}
      padded={false}
      className="min-h-[18rem] flex-1"
      actions={(
        <label className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-1.5">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <input aria-label="Filter services and characteristics" value={filter} onChange={(e) => onFilter(e.target.value)} placeholder="name or UUID" className="w-28 bg-transparent py-0.5 text-xs text-slate-100 outline-none placeholder:text-slate-400" />
        </label>
      )}
    >
      {tree.length === 0 && <div className="p-3 text-xs text-slate-300">Nothing matches the filter.</div>}
      <ul role="tree" aria-label="GATT tree">
        {tree.map((service) => (
          <li key={service.uuid} role="treeitem" aria-expanded="true">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-y border-slate-800 bg-slate-900/80 px-2 py-1">
              <span className="text-xs font-bold text-slate-50">{service.name}</span>
              <span className="text-xs text-sky-300" title={service.uuid}>{shortId(service)}</span>
              <span className="text-xs text-slate-400">{service.assigned ? 'SIG-assigned' : 'vendor-specific'}</span>
              {looksLikeUart(service.uuid, service.characteristics) && (
                <button
                  onClick={() => onUseAsSerial(service)}
                  disabled={serialBusy || !!offlineReason}
                  title={offlineReason || (uartProfileFor(service.uuid)
                    ? 'Open this UART service in the Terminal and the other serial tools'
                    : 'This service has a notifying and a writable characteristic. Open it as a serial port')}
                  className="ml-auto flex items-center gap-1 rounded border border-sky-500/50 px-1.5 py-0.5 text-xs text-sky-300 hover:bg-sky-500/10 disabled:opacity-40"
                >
                  <TerminalSquare className="h-3.5 w-3.5" />
                  {serialBusy ? 'Serial port open' : 'Use as serial port'}
                </button>
              )}
            </div>
            <ul role="group">
              {service.characteristics.length === 0 && <li className="px-3 py-1 text-xs text-slate-400">No characteristics exposed.</li>}
              {service.characteristics.map((ch) => {
                const key = `${service.uuid}|${ch.uuid}`;
                const on = key === selectedKey;
                const val = values[ch.uuid];
                return (
                  <li key={ch.uuid} role="treeitem" aria-selected={on}>
                    <button
                      onClick={() => onSelect(key)}
                      className={`block w-full border-l-2 py-1 pl-3 pr-2 text-left ${on ? 'border-sky-400 bg-sky-500/10' : 'border-transparent hover:bg-slate-800/60'}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-100">{ch.name}</span>
                        {PROPS.filter(([k]) => ch.properties[k]).map(([k, label, letter, accent]) => (
                          <span key={k} title={label}><Chip accent={accent}>{letter}</Chip></span>
                        ))}
                      </span>
                      <span className="flex gap-2 text-xs">
                        <span className="text-slate-400">{shortId(ch)}</span>
                        <span className={`min-w-0 flex-1 truncate text-right ${val?.error ? 'text-rose-300' : 'text-sky-200'}`}>
                          {val?.notifying ? '● ' : ''}{summary(val)}
                        </span>
                      </span>
                    </button>
                    {ch.descriptors?.map((d) => (
                      <button key={d.uuid} onClick={() => onSelect(key)} className="flex w-full items-center gap-1.5 py-0.5 pl-7 pr-2 text-left text-xs text-slate-300 hover:bg-slate-800/60">
                        <Tag className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1 truncate">{d.name}</span>
                        {d.short != null && <span className="text-slate-400">{hex16(d.short)}</span>}
                      </button>
                    ))}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Plot({ list }) {
  const points = (list || []).filter((r) => r.numeric != null).slice(-120);
  if (points.length < 2) return null;
  const nums = points.map((r) => r.numeric);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const t0 = points[0].ts;
  const dt = points[points.length - 1].ts - t0 || 1;
  const pts = points.map((r) => `${(((r.ts - t0) / dt) * 100).toFixed(2)},${(36 - ((r.numeric - min) / span) * 32).toFixed(2)}`).join(' ');
  return (
    <div className="flex gap-2">
      <div className="flex flex-col justify-between py-0.5 text-right text-xs tabular-nums text-slate-300"><span>{max}</span><span>{min}</span></div>
      <div className="min-w-0 flex-1">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`sparkline ${min} to ${max}`} className="h-24 w-full rounded border border-slate-800 bg-slate-950 text-sky-300">
          {[4, 20, 36].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.15" vectorEffect="non-scaling-stroke" />)}
          <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="flex justify-between text-xs text-slate-400"><span>{new Date(t0).toLocaleTimeString()}</span><span>{new Date(t0 + dt).toLocaleTimeString()}</span></div>
      </div>
    </div>
  );
}

const Row = ({ label, children }) => (
  <div className="flex gap-3 border-b border-slate-800/70 py-1">
    <dt className="w-16 shrink-0 text-xs uppercase text-slate-400">{label}</dt>
    <dd className="min-w-0 flex-1 break-all text-xs text-slate-100">{children}</dd>
  </div>
);

export function CharacteristicPane({ service, ch, val, values, history, offlineReason, onRead, onToggleNotify, onWritten, addLog }) {
  const canRead = ch.properties.read;
  const canNotify = ch.properties.notify || ch.properties.indicate;
  const canWrite = ch.properties.write || ch.properties.writeWithoutResponse;
  const rate = notifyRate(history);
  const text = val && !val.error ? utf8Text(val.hex) : null;
  const headline = val && !val.error && val.hex != null ? (val.decoded?.text ?? val.formatted?.text ?? (val.hex || '(empty)')) : null;
  const note = !val
    ? canRead ? 'Not read yet.' : canNotify ? 'Not readable. Subscribe to see its values.' : 'Not readable (write-only).'
    : val.hex == null && !val.error ? (canNotify ? 'Waiting for the first notification.' : 'Not readable (write-only).') : null;

  return (
    <Panel
      title="Characteristic"
      icon={SlidersHorizontal}
      className="min-h-[18rem] flex-1"
      actions={(
        <>
          {canRead && <ToolbarButton icon={RefreshCw} label="Read" onClick={() => onRead(ch)} disabled={!!offlineReason} title={offlineReason || 'Read this value again'} />}
          {canNotify && (
            <ToolbarButton
              icon={val?.notifying ? BellOff : Bell}
              label={val?.notifying ? 'Unsubscribe' : 'Subscribe'}
              active={!!val?.notifying}
              onClick={() => onToggleNotify(ch)}
              disabled={!!offlineReason}
              title={offlineReason || (val?.notifying ? 'Unsubscribe' : 'Subscribe')}
            />
          )}
        </>
      )}
    >
      <div className="space-y-3" data-testid="ble-detail">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-sm font-bold text-slate-50">{ch.name}</h3>
            {ch.short != null && <span className="text-xs text-sky-300">{hex16(ch.short)}</span>}
          </div>
          <div className="break-all text-xs text-slate-400">{ch.uuid} · in {service.name}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {PROPS.filter(([k]) => ch.properties[k]).map(([k, label, , accent]) => <Chip key={k} accent={accent}>{label}</Chip>)}
          </div>
        </div>

        {val?.error && <div className="rounded border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-200">Read refused: {val.error}</div>}
        {note && <div className="text-xs text-slate-300">{note}</div>}
        {headline != null && (
          <div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
              <div className="text-xs uppercase tracking-wider text-slate-400">
                {val.decoded?.label || val.formatted?.label || 'Raw value'}{val.notifying ? ' · live' : ''}
              </div>
              <div className="break-all text-2xl font-bold leading-tight text-sky-300">{headline}</div>
            </div>
        {history?.length > 0 && (
          <div className="mt-2 space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-4 text-xs">
              <span className="font-bold uppercase tracking-wider text-slate-200">Notifications</span>
              <span className="text-slate-300">{history.length} received</span>
              <span className="text-slate-300" data-testid="ble-rate">{rate != null ? `${rate.toFixed(rate < 1 ? 2 : 1)} /s` : '-- /s'}</span>
            </div>
            <Plot list={history} />
          </div>
        )}

            <dl className="mt-1">
              <Row label="Hex">{val.hex || '(empty)'}</Row>
              <Row label="UTF-8">{text ?? <span className="text-slate-400">not text ({val.ascii || 'empty'})</span>}</Row>
              {val.formatted && val.formatted !== val.decoded && <Row label="Format">{val.formatted.text}</Row>}
              {val.numbers?.length > 0 && (
                <Row label="Numbers">{val.numbers.map(([k, n]) => <span key={k} className="mr-3 whitespace-nowrap"><span className="text-slate-400">{k}</span> {String(n)}</span>)}</Row>
              )}
              <Row label="Length">{val.byteLength} byte{val.byteLength === 1 ? '' : 's'}{val.ts ? ` · ${new Date(val.ts).toLocaleTimeString()}` : ''}</Row>
            </dl>
          </div>
        )}

        {canWrite && <WriteComposer ch={ch} addLog={addLog} onWritten={onWritten} disabledReason={offlineReason} />}

        {ch.descriptors?.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-200">Descriptors</div>
            {ch.descriptors.map((d) => {
              const dv = values[`${ch.uuid}/${d.uuid}`];
              return (
                <div key={d.uuid} className="border-b border-slate-800/70 py-1 text-xs">
                  <div className="text-slate-100">{d.name} {d.short != null && <span className="text-sky-300">{hex16(d.short)}</span>}</div>
                  {dv?.error ? <div className="text-rose-300">{dv.error}</div>
                    : dv ? <div className="break-all text-slate-300">{dv.text ? `${dv.text} · ` : ''}hex {dv.hex || '(empty)'}</div>
                    : <div className="text-slate-400">no value</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}

const SHOWN = 200;

export function Dock({ history, log, onDownloadCsv, dfu }) {
  const [tab, setTab] = useState('notify');
  const rows = Object.values(history).flat().sort((a, b) => b.ts - a.ts);
  const tabs = [['notify', `Notification history (${rows.length})`], ['log', 'Session log'], ...(dfu ? [['dfu', 'Firmware (DFU)']] : [])];
  const active = tabs.some(([id]) => id === tab) ? tab : 'notify';
  return (
    <section className="flex h-56 shrink-0 flex-col rounded-lg border border-slate-800 bg-cyber-card" data-testid="ble-history">
      <div role="tablist" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-800 px-2 py-1">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={active === id} onClick={() => setTab(id)} className={`flex items-center gap-1 border-b-2 px-2 py-0.5 text-xs font-bold uppercase ${active === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {id === 'dfu' && <Cpu className="h-3.5 w-3.5" />}{label}
          </button>
        ))}
        {active === 'notify' && (
          <span className="ml-auto">
            <ToolbarButton icon={Download} label="Download CSV" onClick={onDownloadCsv} disabled={!rows.length} />
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {active === 'notify' && (
          <DataTable
            dense
            rows={rows.slice(0, SHOWN)}
            rowKey={(r, i) => `${r.characteristic}-${r.ts}-${i}`}
            empty="No notifications yet. Select a characteristic with the N or I chip and press Subscribe."
            columns={[
              { key: 'ts', label: 'Time', render: (r) => <span className="whitespace-nowrap">{clock(r.ts)}</span> },
              { key: 'name', label: 'Characteristic' },
              { key: 'hex', label: 'Hex', render: (r) => <span className="break-all">{r.hex || '(empty)'}</span> },
              { key: 'decoded', label: 'Decoded' }
            ]}
          />
        )}
        {active === 'log' && (
          <div className="space-y-0.5 p-2 text-xs">
            {log.length === 0 && <div className="text-slate-300">No activity yet.</div>}
            {[...log].reverse().map((e, i) => (
              <div key={i} className={e.kind === 'err' ? 'text-rose-300' : e.kind === 'ok' ? 'text-emerald-300' : 'text-slate-200'}>
                <span className="text-slate-400">{e.ts}</span> {e.msg}
              </div>
            ))}
          </div>
        )}
        {/* Stays mounted so an update in progress survives a tab change. */}
        {dfu && <div className={`p-2 ${active === 'dfu' ? '' : 'hidden'}`}>{dfu}</div>}
      </div>
    </section>
  );
}

// Web Bluetooth has no API for a page to send a passkey: the code is entered in
// the browser's or the operating system's pairing prompt. This explains how.
export function PairingHelp({ reason, deviceName, onDismiss }) {
  const name = deviceName || 'the device';
  const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  const isMac = typeof navigator !== 'undefined' && /Mac OS X/i.test(navigator.userAgent);
  return (
    <div className="shrink-0 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-amber-300">
          <KeyRound className="h-4 w-4" />
          {reason === 'dropped' ? `${name} dropped the connection while values were being read` : `Some values on ${name} need pairing`}
        </div>
        <button onClick={onDismiss} title="Dismiss" className="text-amber-300 hover:text-amber-200"><X className="h-3.5 w-3.5" /></button>
      </div>
      <p>
        The device wants an encrypted, paired link, often with a PIN or passkey. Browsers don&apos;t let a web page enter
        that code, so pair it once with the computer, then reconnect here:
      </p>
      <ol className="ml-5 list-decimal space-y-1">
        <li>Some browser versions show their own pairing prompt when you reconnect. If one appears, type the code there.</li>
        <li>
          {isWindows ? (
            <>Otherwise open <a href="ms-settings:bluetooth" className="underline text-amber-300">Windows Bluetooth settings</a> → <b>Add device</b> → <b>Bluetooth</b>, pick {name} and enter its code.</>
          ) : isMac ? (
            <>Otherwise open <b>System Settings → Bluetooth</b>, click <b>Connect</b> next to {name} and enter its code.</>
          ) : (
            <>Otherwise pair {name} in your system&apos;s Bluetooth settings (or <code>bluetoothctl pair</code>) and enter its code.</>
          )}
        </li>
        <li>Click <b>Reconnect</b> above. Reads now go over the encrypted link.</li>
      </ol>
      <p>
        Common default codes are 000000, 123456 or 1234; devices with a screen show the code to type.
        If {name} is already paired and still refuses, remove it from the system&apos;s Bluetooth list and pair again.
      </p>
    </div>
  );
}
