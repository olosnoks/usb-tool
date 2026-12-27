import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Lock, LockOpen, Trash2 } from 'lucide-react';
import { DataTable, Panel, ToolbarButton } from '../common/product';
import { STEPS, deviceHref, signalBars } from '../../utils/improvSession';
import { IMPROV_STATE } from '../../utils/improvSerial';

export const FIELD = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-cyan-400';
const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

export function Stepper({ step, failed }) {
  return (
    <ol aria-label="Provisioning steps" className="flex min-w-0 shrink-0 items-center gap-1 @md:gap-2">
      {STEPS.map((name, i) => {
        const done = i < step || (i === step && i === STEPS.length - 1);
        const current = i === step;
        const tone = current && failed ? 'border-rose-400 bg-rose-500/20 text-rose-200'
          : done ? 'border-cyan-400 bg-cyan-400 text-slate-950'
            : current ? 'border-cyan-300 bg-cyan-500/15 text-cyan-200 shadow-[0_0_14px_-2px] shadow-cyan-500/70'
              : 'border-slate-700 bg-slate-950 text-slate-400';
        return (
          <li key={name} aria-current={current ? 'step' : undefined} className={`flex items-center gap-2 ${i < STEPS.length - 1 ? 'flex-1' : ''} ${current ? 'shrink-0 @lg:shrink' : 'min-w-0'}`}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${tone}`}>
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={`whitespace-nowrap text-xs font-bold uppercase tracking-wide ${current ? 'text-cyan-200' : done ? 'text-slate-100' : 'text-slate-400'} ${current ? '' : 'hidden @lg:inline'}`}>{name}</span>
            {i < STEPS.length - 1 && <span aria-hidden="true" className={`h-0.5 min-w-2 flex-1 rounded ${i < step ? 'bg-cyan-400' : 'bg-slate-700'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

const STATE_TEXT = {
  [IMPROV_STATE.STOPPED]: 'Improv stopped',
  [IMPROV_STATE.AUTH_REQUIRED]: 'Authorization required',
  [IMPROV_STATE.READY]: 'Ready to provision',
  [IMPROV_STATE.PROVISIONING]: 'Provisioning',
  [IMPROV_STATE.PROVISIONED]: 'Provisioned'
};

function Row({ name, value }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-800 py-1">
      <dt className="shrink-0 text-slate-300">{name}</dt>
      <dd className={`min-w-0 break-all text-right font-bold ${value ? 'text-slate-100' : 'text-slate-400'}`}>{value || '--'}</dd>
    </div>
  );
}

function NameEditor({ id, label, value, onSave, disabled }) {
  const [draft, setDraft] = useState(null);
  const text = draft ?? value ?? '';
  return (
    <form className="flex items-center gap-1.5 py-1" onSubmit={(e) => { e.preventDefault(); if (text && text !== value) onSave(text).then(() => setDraft(null)); }}>
      <label htmlFor={id} className="w-20 shrink-0 text-slate-300">{label}</label>
      <input id={id} value={text} onChange={(e) => setDraft(e.target.value)} disabled={!!disabled} title={disabled || undefined} className={`${FIELD} flex-1 disabled:opacity-60`} />
      <button type="submit" disabled={!!disabled || !text || text === value} title={disabled || `Write the ${label.toLowerCase()} to the device`} className="rounded-md border border-slate-700 px-2 py-1 font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40">Set</button>
    </form>
  );
}

/** The device's identity plate, with its names and network state where the firmware offers them. */
export function IdentityCard({ info, deviceState, mode, names, onReadNames, onRename, disabled }) {
  const [firmware, version, chip, name, os, osVersion] = info || [];
  const net = names?.network;
  return (
    <section aria-label="Device identity" className="shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
      <div className="border-b border-slate-700 bg-slate-950 px-3 py-2">
        <div className={LABEL}>Device</div>
        <div className="break-all font-display text-2xl font-bold text-slate-50">{name || (info ? 'Unnamed device' : 'Not identified')}</div>
        <div className="text-cyan-300">{mode === 'improv' ? (STATE_TEXT[deviceState] || 'State not reported') : 'Text console: no identity is exchanged'}</div>
      </div>
      {mode === 'improv' && (
        <div className="px-3 py-2">
          <dl>
            <Row name="Firmware" value={firmware} />
            <Row name="Version" value={version} />
            <Row name="Chip" value={chip} />
            {os && <Row name="OS" value={[os, osVersion].filter(Boolean).join(' ')} />}
            {net && <Row name="Network" value={`${net.online ? 'Online' : 'Offline'}${net.interfaces.length ? ` (${net.interfaces.join(', ')})` : ''}`} />}
          </dl>
          {!names && (
            <button type="button" onClick={onReadNames} disabled={!!disabled} title={disabled || 'Get hostname, device name and network state'} className="mt-2 w-full rounded-md border border-slate-700 px-2 py-1 font-bold uppercase tracking-wide text-slate-200 hover:bg-slate-800 disabled:opacity-40">
              Read names and network
            </button>
          )}
          {names && (
            <div className="mt-1">
              {names.deviceName !== null && <NameEditor id="improv-device-name" label="Name" value={names.deviceName} onSave={(v) => onRename('deviceName', v)} disabled={disabled} />}
              {names.hostname !== null && <NameEditor id="improv-hostname" label="Hostname" value={names.hostname} onSave={(v) => onRename('hostname', v)} disabled={disabled} />}
              {names.deviceName === null && names.hostname === null && !net && <p className="text-slate-300">This firmware does not offer names or network state.</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function ResultCard({ url, sample, onCopy, onRedo }) {
  const href = url ? deviceHref(url) : null;
  return (
    <section aria-label="Result" className="shrink-0 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/10 p-3">
      <div className="flex items-center gap-2 font-display text-xl font-bold uppercase text-emerald-300"><Check className="h-5 w-5" /> On the network</div>
      <div className="mt-1 text-slate-300">Device address</div>
      <div data-testid="improv-url" className="break-all text-sm font-bold text-slate-50">{url || 'none returned'}</div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {url && <ToolbarButton icon={Copy} label="Copy" onClick={() => onCopy(url)} />}
        <ToolbarButton label="Change network" onClick={onRedo} />
      </div>
      {sample && <p className="mt-1 text-amber-200">Sample address: it opens nothing.</p>}
      {url && !href && <p className="mt-1 text-amber-200">Not a web address, so there is no link.</p>}
    </section>
  );
}

export const openLink = (url) => (
  <a href={deviceHref(url)} target="_blank" rel="noreferrer" className="inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-md bg-cyan-400 px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-cyan-300">
    <ExternalLink className="h-3.5 w-3.5" /> Open device page
  </a>
);

function Bars({ rssi }) {
  const n = signalBars(rssi);
  const tone = n >= 3 ? 'bg-emerald-400' : n === 2 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <span aria-label={`Signal ${n} of 4`} className="inline-flex h-3.5 items-end gap-0.5">
      {['h-1', 'h-2', 'h-2.5', 'h-3.5'].map((h, i) => <span key={h} aria-hidden="true" className={`w-1 rounded-sm ${h} ${i < n ? tone : 'bg-slate-700'}`} />)}
    </span>
  );
}

export function NetworkTable({ networks, scanned, selected, onSelect }) {
  return (
    <DataTable
      dense
      maxHeight="15rem"
      rows={networks}
      rowKey="ssid"
      selectedKey={selected}
      onRowClick={(n) => onSelect(n)}
      empty={scanned ? 'The device reported no networks.' : 'No scan yet. Networks the device can see appear here.'}
      columns={[
        { key: 'signal', label: 'Signal', width: '4rem', render: (n) => <Bars rssi={n.rssi} /> },
        { key: 'ssid', label: 'Network', render: (n) => <span className="break-all font-bold text-slate-100">{n.ssid}</span> },
        { key: 'rssi', label: 'dBm', align: 'right' },
        {
          key: 'secure', label: 'Security', align: 'right',
          render: (n) => (n.secure
            ? <span className="inline-flex items-center gap-1 text-slate-200"><Lock className="h-3.5 w-3.5" aria-hidden="true" />Locked</span>
            : <span className="inline-flex items-center gap-1 text-amber-300"><LockOpen className="h-3.5 w-3.5" aria-hidden="true" />Open</span>)
        }
      ]}
    />
  );
}

const CHECK = { ok: 'text-emerald-300', bad: 'text-rose-300', none: 'text-slate-300' };

export function ProtocolLog({ entries, onClear, onSave }) {
  const [hex, setHex] = useState(true);
  const bad = entries.filter((e) => e.check === 'bad').length;
  const columns = [
    { key: 'time', label: 'Time', width: '7rem' },
    { key: 'dir', label: 'Dir', width: '3rem', render: (e) => <span className={`font-bold ${e.dir === 'TX' ? 'text-cyan-300' : 'text-violet-300'}`}>{e.dir}</span> },
    { key: 'label', label: 'Type', width: '5rem' },
    { key: 'detail', label: 'Contents', render: (e) => <span className="break-all">{e.detail}</span> },
    { key: 'check', label: 'Sum', width: '3.5rem', render: (e) => <span className={`font-bold ${CHECK[e.check]}`}>{e.check === 'none' ? '--' : e.check.toUpperCase()}</span> },
    ...(hex ? [{ key: 'hex', label: 'Bytes', render: (e) => <span className="block max-w-[22rem] truncate text-slate-300" title={e.hex}>{e.hex}</span> }] : [])
  ];
  return (
    <Panel
      title={`Protocol log (${entries.length}${bad ? `, ${bad} bad checksum` : ''})`}
      padded={false}
      className="shrink-0"
      actions={(
        <>
          <ToolbarButton label="Bytes" active={hex} onClick={() => setHex((v) => !v)} />
          <ToolbarButton icon={Download} label="Save" onClick={onSave} disabled={!entries.length} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={onClear} disabled={!entries.length} />
        </>
      )}
    >
      <DataTable dense maxHeight="13rem" rows={entries} rowKey="id" columns={columns} empty="Nothing sent or received yet. Passwords are masked here." />
    </Panel>
  );
}
