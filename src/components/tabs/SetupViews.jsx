import React from 'react';
import { Check, Copy, Download, ExternalLink, Plus, X } from 'lucide-react';
import { ToolbarButton, DataTable, Chip } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { ADAPTERS, DRIVERS, EXAMPLE_LSUSB, OS_LIST, STATUS_LABELS } from '../../data/setupDrivers.js';
import { UDEV_GROUPS, UDEV_MODES, UDEV_RELOAD_COMMAND, UDEV_RULES_FILE, UDEV_RULES_PATH, UDEV_VENDORS } from '../../data/udevRules.js';
import { SYMPTOMS } from '../../utils/setupKit.js';

export const FIELD = 'min-h-[28px] min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 focus:border-orange-400 focus:outline-none';
const HEAD = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-1.5 text-xs font-bold uppercase tracking-wider text-orange-300';

/** A command line (or block) with its own copy button. What is shown is what is copied. */
export function Command({ text, copied, onCopy, testId }) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-md border border-slate-800 bg-slate-950 py-1 pl-2 pr-1">
      <pre data-testid={testId} className="min-w-0 flex-1 select-all whitespace-pre-wrap break-words py-0.5 text-xs text-slate-100">{text}</pre>
      <button
        type="button"
        onClick={() => onCopy(text)}
        aria-label={`Copy: ${text.split('\n')[0]}`}
        title="Copy"
        className="shrink-0 rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-orange-300"
      >
        {copied === text ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

export function TroubleshootView({ symptom, onSymptom, steps, done, onToggle, port, onPort, showPort, onGoto, onCopyAll, copied, onCopy, title }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 @md:min-h-0 @md:flex-1 @md:flex-row">
      <nav aria-label="Symptoms" className="flex shrink-0 flex-col gap-1 @md:w-64 @md:overflow-auto">
        <div className={HEAD}>1. What is wrong?</div>
        {SYMPTOMS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={symptom === s.id}
            onClick={() => onSymptom(s.id)}
            className={`rounded-md border-l-4 px-2.5 py-1.5 text-left ${
              symptom === s.id ? 'border-orange-400 bg-orange-500/15' : 'border-slate-700 hover:bg-slate-800/70'
            }`}
          >
            <span className="block text-sm font-bold text-slate-100">{s.label}</span>
            <span className="block text-xs text-slate-300">{s.hint}</span>
          </button>
        ))}
      </nav>
      <section aria-label="Checklist" className="flex min-w-0 flex-1 flex-col gap-2 @md:overflow-auto">
        <div className={HEAD}>
          <span>2. {title}</span>
          <span className="text-slate-300">{done.size} of {steps.length} done</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showPort && (
            <label className="flex min-w-0 items-center gap-2 text-xs text-slate-300">
              Port name
              <input className={`${FIELD} w-56`} value={port} onChange={(e) => onPort(e.target.value)} />
            </label>
          )}
          <ToolbarButton variant="primary" icon={copied === 'all' ? Check : Copy} label={copied === 'all' ? 'Copied' : 'Copy checklist'} onClick={onCopyAll} />
        </div>
        <ol className="divide-y divide-slate-800">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3 py-2">
              <label className="flex shrink-0 flex-col items-center gap-1">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full border font-bold ${
                  done.has(i) ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300' : 'border-orange-500/50 text-orange-300'
                }`}>{i + 1}</span>
                <input type="checkbox" className="h-4 w-4 accent-orange-400" aria-label={`Done: ${s.title}`} checked={done.has(i)} onChange={() => onToggle(i)} />
              </label>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <h3 className="text-sm font-bold text-slate-100">{s.title}</h3>
                <p className="text-xs leading-relaxed text-slate-300">{s.body}</p>
                {s.commands.map((c) => <Command key={c} text={c} copied={copied} onCopy={onCopy} />)}
                {s.goto && (
                  <button type="button" onClick={() => onGoto(s.goto)} className="self-start text-xs font-bold text-orange-300 underline underline-offset-2">
                    Open {{ rules: 'udev rules', matrix: 'driver matrix', identify: 'identify' }[s.goto]}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function RulesView({ os, picked, onPick, custom, customText, onCustomText, customKind, onCustomKind, onAdd, onRemove, customError,
  allVendors, onAllVendors, options, onOptions, rules, command, onDownload, copied, onCopy }) {
  const set = (k, v) => onOptions({ ...options, [k]: v });
  return (
    <div className="flex min-w-0 flex-col gap-3 @md:min-h-0 @md:flex-1 @md:flex-row">
      <section aria-label="Adapters" className="flex min-w-0 shrink-0 flex-col gap-2 @md:w-[25rem] @md:overflow-auto">
        <div className={HEAD}><span>1. Choose adapters</span><span className="text-slate-300">{allVendors ? `${UDEV_VENDORS.length} vendors` : `${picked.size + custom.length} chosen`}</span></div>
        <label className="flex items-center gap-2 text-xs text-slate-100">
          <input type="checkbox" className="h-4 w-4 accent-orange-400" checked={allVendors} onChange={(e) => onAllVendors(e.target.checked)} />
          All common serial vendors (recommended start)
        </label>
        <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); onAdd(); }}>
          <input aria-label="Custom VID:PID" placeholder="VID:PID, e.g. 10c4:ea60" className={`${FIELD} flex-1`} value={customText} onChange={(e) => onCustomText(e.target.value)} />
          <select aria-label="Custom device type" className={FIELD} value={customKind} onChange={(e) => onCustomKind(e.target.value)}>
            <option value="tty">serial port</option>
            <option value="usb">raw USB</option>
            <option value="hidraw">HID</option>
          </select>
          <ToolbarButton icon={Plus} label="Add" onClick={onAdd} />
        </form>
        {customError && <p role="alert" className="text-xs text-rose-300">{customError}</p>}
        {custom.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {custom.map((c) => (
              <li key={`${c.vid}:${c.pid}:${c.kind}`} className="flex items-center gap-1 rounded-md border border-orange-500/40 bg-orange-500/10 py-0.5 pl-2 pr-1 text-xs text-slate-100">
                {c.vid}{c.pid ? `:${c.pid}` : ' (all products)'} <span className="text-slate-300">{c.kind}</span>
                <button type="button" aria-label={`Remove ${c.vid}:${c.pid || '*'}`} onClick={() => onRemove(c)} className="rounded p-0.5 hover:bg-slate-800"><X className="h-3 w-3" /></button>
              </li>
            ))}
          </ul>
        )}
        <DataTable
          dense
          rowKey="key"
          rows={ADAPTERS}
          columns={[
            { key: 'on', label: '', width: 28, render: (a) => <input type="checkbox" className="h-3.5 w-3.5 accent-orange-400" aria-label={`Include ${a.key}`} checked={picked.has(a.key)} onChange={() => onPick(a.key)} /> },
            { key: 'key', label: 'VID:PID', render: (a) => <span className="whitespace-nowrap text-slate-100">{a.key}</span> },
            { key: 'name', label: 'Chip', render: (a) => <span className="text-slate-300">{a.name}{a.kind === 'usb' ? ' (raw USB)' : ''}</span> },
          ]}
        />
      </section>
      <section aria-label="Rules file" className="flex min-w-0 flex-1 flex-col gap-2 @md:overflow-auto">
        <div className={HEAD}><span>2. Options and file</span><span className="normal-case text-slate-300">{UDEV_RULES_PATH}</span></div>
        {os !== 'linux' && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">udev exists only on Linux. You can still build a file here to copy to a Linux machine.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
          <label className="flex items-center gap-2">Group
            <select className={FIELD} value={options.group} onChange={(e) => set('group', e.target.value)}>
              {UDEV_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">Mode
            <select className={FIELD} value={options.mode} onChange={(e) => set('mode', e.target.value)}>
              {UDEV_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-orange-400" checked={options.uaccess} onChange={(e) => set('uaccess', e.target.checked)} />uaccess</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-orange-400" checked={options.mmIgnore} onChange={(e) => set('mmIgnore', e.target.checked)} />ignore in ModemManager</label>
          <ToolbarButton variant="primary" icon={Download} label="Download rules file" disabled={!rules} onClick={onDownload} />
        </div>
        {options.group === 'plugdev' && <p className="text-xs text-amber-200">plugdev exists on Debian and Ubuntu; many other distributions do not have it, and udev then ignores the GROUP setting.</p>}
        {!rules ? (
          <p className="rounded-md border border-dashed border-slate-700 p-6 text-center text-sm text-slate-300">Tick an adapter or add a VID:PID to write a rule.</p>
        ) : (
          <>
            <div className="shrink-0"><Command testId="udev-rules" text={rules} copied={copied} onCopy={onCopy} /></div>
            <div className={HEAD}>3. Install and reload</div>
            <p className="text-xs text-slate-300">With the downloaded file:</p>
            <Command text={`sudo cp ~/Downloads/${UDEV_RULES_FILE} ${UDEV_RULES_PATH}`} copied={copied} onCopy={onCopy} />
            <Command text={UDEV_RELOAD_COMMAND} copied={copied} onCopy={onCopy} />
            <p className="text-xs text-slate-300">Or without downloading, paste this one block. Then unplug the device and plug it in again.</p>
            <div className="shrink-0"><Command testId="udev-command" text={command} copied={copied} onCopy={onCopy} /></div>
            <p className="text-xs text-slate-300">If you installed this app&apos;s older 99-usb-serial-tools.rules, delete it: a file that late cannot grant uaccess.</p>
          </>
        )}
      </section>
    </div>
  );
}

const STATUS_STYLE = {
  builtin: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  install: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  varies: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
};
const Status = ({ value }) => <span className={`whitespace-nowrap rounded border px-1.5 py-px text-xs font-bold ${STATUS_STYLE[value]}`}>{STATUS_LABELS[value]}</span>;

export function MatrixView({ os, filter, onFilter, selected, onSelect, onUseInRules }) {
  const q = filter.trim().toLowerCase();
  const rows = DRIVERS.filter((d) => !q || [d.name, d.vendor, d.module || '', ...d.ids].join(' ').toLowerCase().includes(q));
  const sel = rows.find((d) => d.id === selected) || rows[0];
  return (
    <div className="flex min-w-0 flex-col gap-3 @md:min-h-0 @md:flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Filter drivers" placeholder="Filter by chip, VID:PID or module" className={`${FIELD} w-72`} value={filter} onChange={(e) => onFilter(e.target.value)} />
        <span className="text-xs text-slate-300">{rows.length} of {DRIVERS.length} chip families</span>
      </div>
      <div className="min-h-0 min-w-0 overflow-auto @md:flex-1">
        <DataTable
          dense
          rowKey="id"
          rows={rows}
          selectedKey={sel?.id}
          onRowClick={(d) => onSelect(d.id)}
          empty="No chip family matches that filter."
          columns={[
            { key: 'name', label: 'Chip', render: (d) => <span className="font-bold text-slate-100">{d.name}</span> },
            { key: 'ids', label: 'VID:PID', render: (d) => <span className="text-slate-300">{d.ids.join(' ')}</span> },
            { key: 'module', label: 'Linux module', render: (d) => d.module || <span className="text-slate-300">none</span> },
            ...OS_LIST.map((o) => ({
              key: o.id,
              label: o.id === os ? `> ${o.label}` : o.label,
              render: (d) => <Status value={d[o.id].status} />,
            })),
          ]}
        />
      </div>
      {sel && (
        <section aria-label="Driver notes" className="flex shrink-0 flex-col gap-1.5 border-t border-orange-500/40 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-100">{sel.name}</h3>
            <Chip>{sel.vendor}</Chip>
            {sel.url && (
              <a href={sel.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-bold text-orange-300 underline underline-offset-2">
                {sel.url.includes('zadig') ? 'Zadig' : 'Driver / docs page'} <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <ToolbarButton icon={Plus} label="Make a udev rule" onClick={() => onUseInRules(sel.ids)} />
          </div>
          <p className="text-xs text-slate-300">{sel.description}</p>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs @md:grid-cols-2">
            {OS_LIST.map((o) => (
              <div key={o.id} className={`flex gap-2 rounded px-1.5 py-0.5 ${o.id === os ? 'bg-orange-500/10' : ''}`}>
                <dt className="w-20 shrink-0 font-bold text-slate-100">{o.label}</dt>
                <dd className="text-slate-300">{sel[o.id].note}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

export function IdentifyView({ os, text, onText, results, ran, onIdentify, onUseInRules }) {
  const sample = text === EXAMPLE_LSUSB;
  const hint = {
    linux: 'lsusb or sudo dmesg output',
    windows: 'Device Manager > Properties > Details > Hardware Ids',
    macos: 'ids written as vid:pid, for example 10c4:ea60',
    chromeos: 'lines from chrome://device-log containing vid:pid',
  }[os];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {sample && <DemoBanner>Example lsusb output typed into this app. It is not from your computer.</DemoBanner>}
      <label className="flex flex-col gap-1 text-xs text-slate-300">
        Paste {hint}
        <textarea rows={6} className={`${FIELD} w-full font-mono`} value={text} onChange={(e) => onText(e.target.value)} placeholder="Bus 001 Device 004: ID vvvv:pppp ..." />
      </label>
      <div className="flex flex-wrap gap-2">
        <ToolbarButton variant="primary" label="Identify" disabled={!text.trim()} onClick={onIdentify} />
        <ToolbarButton label="Load example" onClick={() => onText(EXAMPLE_LSUSB)} />
        <ToolbarButton label="Clear" disabled={!text} onClick={() => onText('')} />
        {results.some((r) => r.adapter) && <ToolbarButton label="Make udev rules for these" onClick={() => onUseInRules(results.filter((r) => r.adapter).map((r) => r.key))} />}
      </div>
      {ran && results.length === 0 && <p role="alert" className="text-xs text-rose-300">No VID:PID found in that text. Include a line such as ID 10c4:ea60 or USB\VID_10C4&amp;PID_EA60.</p>}
      {results.length > 0 && (
        <DataTable
          rowKey="key"
          rows={results}
          columns={[
            { key: 'line', label: 'Line', align: 'right', width: 48 },
            { key: 'key', label: 'VID:PID', render: (r) => <span className="font-bold text-slate-100">{r.key}</span> },
            { key: 'chip', label: 'Chip' },
            { key: 'status', label: `Driver on ${OS_LIST.find((o) => o.id === os).label}`, render: (r) => (r.driver ? <Status value={r.driver[os].status} /> : <span className="text-slate-300">unknown</span>) },
            { key: 'note', label: 'Note', render: (r) => <span className="text-slate-300">{r.driver ? r.driver[os].note : 'Not in the driver matrix.'}</span> },
          ]}
        />
      )}
    </div>
  );
}

export function BrowserView({ caps, granted, onCheckGranted }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <DataTable
        rowKey="id"
        rows={caps}
        columns={[
          { key: 'label', label: 'API', render: (c) => <span className="whitespace-nowrap font-bold text-slate-100">{c.label}</span> },
          { key: 'ok', label: 'State', render: (c) => <span className={`whitespace-nowrap font-bold ${c.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{c.ok ? 'Available' : 'Not available'}</span> },
          { key: 'reason', label: 'Why', render: (c) => <span className="text-slate-300">{c.reason}</span> },
          { key: 'use', label: 'Used by', render: (c) => <span className="text-slate-300">{c.use}</span> },
        ]}
      />
      <div className={HEAD}>Devices this site may already use</div>
      <p className="text-xs text-slate-300">Lists only devices you granted before and that are plugged in now. It never opens the browser&apos;s device chooser.</p>
      <div><ToolbarButton variant="primary" label="Check granted devices" onClick={onCheckGranted} /></div>
      {granted && (granted.length === 0
        ? <p className="text-xs text-slate-300">None. Grant a device with CONNECT in the header (or in the tool that uses it), then check again.</p>
        : (
          <DataTable
            rowKey={(r, i) => `${r.api}-${r.key}-${i}`}
            rows={granted}
            columns={[
              { key: 'api', label: 'API' },
              { key: 'key', label: 'VID:PID' },
              { key: 'name', label: 'Device' },
              { key: 'module', label: 'Linux module', render: (r) => r.driver?.module || '-' },
            ]}
          />
        ))}
    </div>
  );
}

