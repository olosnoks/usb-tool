// Chrome of the Android device manager: shell, device strip, left navigation,
// console and the dense controls both modes share.
import React, { useEffect, useRef } from 'react';
import { Smartphone, Terminal, Zap, X, FlaskConical } from 'lucide-react';
import { ProductShell } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';

export const INPUT = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-500/60';
export const SAMPLE_REASON = 'Sample device: there is no phone to talk to.';

const VARIANTS = {
  primary: 'border-transparent bg-emerald-400 text-slate-950 hover:bg-emerald-300',
  ghost: 'border-slate-700 bg-slate-900 text-slate-100 hover:border-slate-500 hover:bg-slate-800',
  danger: 'border-rose-500/50 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25',
  warn: 'border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/25'
};

export function Btn({ variant = 'ghost', icon: Icon, spin, children, className = '', ...rest }) {
  return (
    <button type="button" {...rest}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded border px-2.5 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${className}`}>
      {Icon && <Icon aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${spin ? 'animate-spin' : ''}`} />}
      {children}
    </button>
  );
}

/** A tool strip above a pane's content. */
export function Bar({ children, className = '' }) {
  return <div className={`flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/60 px-2 py-1.5 ${className}`}>{children}</div>;
}

export function Heading({ children, right }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-2 py-1 text-xs font-bold uppercase tracking-widest text-emerald-300">
      <span>{children}</span>{right}
    </div>
  );
}

/** Dense table. columns: [{ key, label, align, className, render(row) }]. */
export function DroidTable({ columns, rows, rowKey, onRowClick, selected, empty }) {
  return (
    <div className="min-h-[9rem] min-w-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`sticky top-0 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 font-bold uppercase tracking-wider text-slate-300 ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.className?.includes('hidden') ? c.className : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = row[rowKey];
            const on = selected === key;
            return (
              <tr key={key} aria-selected={onRowClick ? on : undefined} onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`border-b border-slate-800/70 ${onRowClick ? 'cursor-pointer' : ''} ${on ? 'bg-emerald-500/15' : 'even:bg-slate-900/40 hover:bg-slate-800/60'}`}>
                {columns.map((c) => (
                  <td key={c.key} className={`px-2 py-1 align-middle text-slate-100 ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.className || ''}`}>{c.render ? c.render(row) : row[c.key]}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-300">{empty}</p>}
    </div>
  );
}

/** name/value rows in as many columns as fit. */
export function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 px-2 @md:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-3 border-b border-slate-800/70 py-1">
          <dt className="shrink-0 text-slate-300">{k}</dt>
          <dd className="min-w-0 break-all text-right font-semibold text-slate-100">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function ModeSwitch({ mode, onMode }) {
  return (
    <div role="group" aria-label="Device mode" className="flex shrink-0 overflow-hidden rounded border border-slate-700">
      {[['adb', 'ADB', Terminal], ['fastboot', 'Fastboot', Zap]].map(([id, label, Icon]) => (
        <button key={id} type="button" aria-pressed={mode === id} onClick={() => onMode?.(id)}
          disabled={!onMode && mode !== id}
          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${mode === id ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-950 text-slate-300 hover:text-slate-50 disabled:opacity-40'}`}>
          <Icon aria-hidden="true" className="h-3.5 w-3.5" />{label}
        </button>
      ))}
    </div>
  );
}

function Console({ log, onClear }) {
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [log]);
  return (
    <section aria-label="Console" className="flex h-20 shrink-0 flex-col rounded border border-slate-800 bg-slate-950">
      <Heading right={<button type="button" onClick={onClear} disabled={!log.length} className="text-xs font-bold text-slate-300 hover:text-slate-50 disabled:opacity-40">Clear</button>}>Console</Heading>
      <div ref={box} className="min-h-0 flex-1 overflow-auto px-2 py-1">
        {log.length === 0 && <p className="text-slate-300">Actions and device replies are listed here.</p>}
        {log.map((e, i) => (
          <div key={i} className="flex gap-2">
            <span className="shrink-0 text-slate-400">{e.ts}</span>
            <span className={`min-w-0 break-words ${e.kind === 'err' ? 'text-rose-300' : e.kind === 'ok' ? 'text-emerald-300' : 'text-slate-200'}`}>{e.msg}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The whole window. `facts` is the device strip ([label, value]); `nav` is
 * [[id, label, Icon]]. When `empty` is given it replaces navigation and panes.
 */
export function DeviceManager({ mode, onMode, status, actions, footer, sample, facts, nav, tab, onTab, empty, progress, onCancel, notices, log, onClearLog, children }) {
  return (
    <ProductShell title="Android Device Manager" subtitle="ADB and fastboot over WebUSB" icon={Smartphone} accent="emerald" surface="flat" brand="DROID-LINK"
      status={status} actions={actions} footer={footer}>
      {sample && <DemoBanner className="shrink-0">Sample device: everything below is made up, and actions that need a phone are disabled.</DemoBanner>}
      {notices}
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5">
        {sample && <FlaskConical aria-label="Sample" className="h-4 w-4 text-amber-300" />}
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <div className="text-xs text-slate-300">{label}</div>
            <div className="truncate text-sm font-bold text-slate-50">{value || '—'}</div>
          </div>
        ))}
        <div className="ml-auto"><ModeSwitch mode={mode} onMode={onMode} /></div>
      </div>
      {progress && (
        <div className="flex shrink-0 items-center gap-2" role="progressbar" aria-valuenow={progress.pct ?? undefined}>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 text-xs text-slate-100"><span className="truncate">{progress.label}</span><span>{progress.pct == null ? '' : `${progress.pct}%`}</span></div>
            <div className="h-1.5 overflow-hidden rounded bg-slate-800"><div className="h-full bg-emerald-400" style={{ width: `${progress.pct ?? 100}%` }} /></div>
          </div>
          {onCancel && <Btn variant="danger" icon={X} onClick={onCancel}>Cancel</Btn>}
        </div>
      )}
      {empty ? <div className="flex shrink-0 flex-col @md:flex-1">{empty}</div> : (
        <div className="flex min-w-0 shrink-0 flex-col overflow-hidden rounded border border-slate-800 bg-cyber-card @md:min-h-[240px] @md:flex-1 @md:shrink @md:flex-row">
          <nav aria-label="Sections" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-950 @md:w-36 @md:flex-col @md:flex-nowrap @md:overflow-auto @md:border-b-0 @md:border-r">
            {nav.map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => onTab(id)} aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center gap-2 border-b-2 px-3 py-1.5 text-xs font-bold @md:border-b-0 @md:border-l-2 ${tab === id ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300' : 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`}>
                <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{label}
              </button>
            ))}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">{children}</div>
        </div>
      )}
      <Console log={log} onClear={onClearLog} />
    </ProductShell>
  );
}
