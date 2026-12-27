// JWT Inspector panes: annotated JSON, validity timeline, findings, signature
// lamp and the colour-coded token. Presentation only.
import React from 'react';
import { Copy, ShieldCheck, ShieldQuestion, ShieldX } from 'lucide-react';
import { CLAIM_INFO, HEADER_INFO, TIME_CLAIMS, formatDate } from '../../utils/jwtFindings';

export const PARTS = [
  { name: 'Header', text: 'text-rose-300', swatch: 'bg-rose-400' },
  { name: 'Payload', text: 'text-violet-300', swatch: 'bg-violet-400' },
  { name: 'Signature', text: 'text-sky-300', swatch: 'bg-sky-400' },
];

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400';

export function Section({ title, swatch, actions, children, className = '' }) {
  return (
    <section className={`flex min-w-0 shrink-0 flex-col border-b border-slate-700 last:border-b-0 ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 px-3 py-1.5">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
          {swatch && <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${swatch}`} />}
          {title}
        </h3>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </header>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function CopyButton({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-slate-50">
      <Copy className="h-3 w-3" aria-hidden="true" /> {label}
    </button>
  );
}

export function TokenColours({ parts }) {
  return (
    <div data-testid="jwt-colours" className="max-h-20 overflow-auto break-all border-t border-slate-800 px-3 py-2 font-mono text-xs leading-relaxed">
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="font-bold text-slate-100">.</span>}
          <span className={PARTS[Math.min(i, 2)].text}>{p}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

/** One line per member, with what it means (and the date for time claims) beside it. */
export function AnnotatedJson({ value, kind, tone }) {
  const info = kind === 'header' ? HEADER_INFO : CLAIM_INFO;
  const entries = Object.entries(value);
  return (
    <div className="max-h-80 overflow-auto py-1.5 font-mono text-xs leading-5">
      <div className="px-3 text-slate-300">{'{'}</div>
      {entries.map(([k, v], i) => {
        const date = kind === 'payload' && TIME_CLAIMS.includes(k) ? formatDate(v) : '';
        const body = JSON.stringify(v, null, 2);
        return (
          <div key={k} className="flex flex-wrap items-start gap-x-4 px-3 hover:bg-slate-800/50">
            <pre className="min-w-0 whitespace-pre-wrap break-all pl-4">
              <span className={tone}>{JSON.stringify(k)}</span>
              <span className="text-slate-300">: </span>
              <span className="text-slate-100">{body.replace(/\n/g, '\n    ')}</span>
              <span className="text-slate-300">{i < entries.length - 1 ? ',' : ''}</span>
            </pre>
            {(date || Object.prototype.hasOwnProperty.call(info, k)) && (
              <span className="ml-auto text-right font-sans text-slate-400">
                {date && <span className="mr-2 font-mono font-bold text-amber-300">{date}</span>}
                {Object.prototype.hasOwnProperty.call(info, k) ? info[k] : ''}
              </span>
            )}
          </div>
        );
      })}
      <div className="px-3 text-slate-300">{'}'}</div>
    </div>
  );
}

const WINDOW = {
  valid: { label: 'In window', cls: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300', bar: 'bg-emerald-500/40' },
  expired: { label: 'Expired', cls: 'border-rose-500/50 bg-rose-500/10 text-rose-300', bar: 'bg-rose-500/40' },
  early: { label: 'Not yet valid', cls: 'border-amber-500/50 bg-amber-500/10 text-amber-300', bar: 'bg-amber-500/40' },
  open: { label: 'No expiry', cls: 'border-amber-500/50 bg-amber-500/10 text-amber-300', bar: 'bg-amber-500/40' },
};

export function WindowLamp({ state }) {
  const s = WINDOW[state];
  return <span data-testid="jwt-window-lamp" className={`rounded border px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${s.cls}`}>{s.label}</span>;
}

/** Claims that land close together share one label ("iat · nbf"). */
function groupMarks(marks) {
  const groups = [];
  for (const m of [...marks].sort((a, b) => a.at - b.at)) {
    const last = groups[groups.length - 1];
    if (last && m.at - last.at < 10) last.label += ` · ${m.claim}`;
    else groups.push({ at: m.at, label: m.claim });
  }
  return groups;
}

export function Timeline({ line, checks }) {
  return (
    <div className="px-3 py-2">
      {line.marks.length === 0 ? (
        <p className="text-xs text-slate-300">No iat, nbf or exp claim to place on a timeline.</p>
      ) : (
        <div aria-hidden="true" className="relative mt-5 mb-6 h-2 rounded-full bg-slate-800">
          <div
            className={`absolute inset-y-0 rounded-full ${WINDOW[line.state].bar}`}
            style={{ left: `${line.window.from}%`, width: `${Math.max(0, line.window.to - line.window.from)}%` }}
          />
          {line.marks.map((m) => <div key={m.claim} className="absolute -top-1 h-4 w-0.5 bg-slate-200" style={{ left: `${m.at}%` }} />)}
          {groupMarks(line.marks).map((g) => (
            <span
              key={g.label}
              className={`absolute top-4 whitespace-nowrap text-xs text-slate-200 ${g.at < 20 ? '' : g.at > 80 ? '-translate-x-full' : '-translate-x-1/2'}`}
              style={{ left: `${g.at}%` }}
            >
              {g.label}
            </span>
          ))}
          <div className="absolute -top-2 h-6 w-0.5 bg-violet-300" style={{ left: `${line.now}%` }}>
            <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs font-bold text-violet-300">now</span>
          </div>
        </div>
      )}
      {checks.length > 0 && (
        <table className="w-full border-collapse text-xs">
          <tbody>
            {checks.map((c) => (
              <tr key={`${c.claim}-${c.detail}`} className="border-t border-slate-800 align-top">
                <td className="py-0.5 pr-3 font-bold text-slate-300">{c.label} <span className="font-normal text-slate-400">({c.claim})</span></td>
                <td className="break-all py-0.5 pr-3 text-slate-100">{c.when}</td>
                <td className={`py-0.5 text-right ${c.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {c.ok ? 'OK' : 'FAIL'}: {c.detail}{c.human ? ` (${c.human})` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const SEVERITY = {
  high: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
  medium: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  info: 'border-slate-600 bg-slate-800 text-slate-200',
};

export function Findings({ items }) {
  if (!items.length) return <p className="px-3 py-2 text-xs text-slate-300">No risky settings found.</p>;
  return (
    <ul data-testid="jwt-findings" className="divide-y divide-slate-800">
      {items.map((f) => (
        <li key={`${f.title}-${f.detail}`} className="flex items-start gap-2 px-3 py-1.5 text-xs">
          <span className={`w-16 shrink-0 rounded border px-1 py-px text-center font-bold uppercase ${SEVERITY[f.severity]}`}>{f.severity}</span>
          <p className="min-w-0 break-words text-slate-300"><b className="text-slate-100">{f.title}.</b> {f.detail}</p>
        </li>
      ))}
    </ul>
  );
}

const LAMPS = {
  verified: { label: 'Verified', icon: ShieldCheck, cls: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300' },
  invalid: { label: 'Invalid', icon: ShieldX, cls: 'border-rose-500/60 bg-rose-500/10 text-rose-300' },
  unchecked: { label: 'Not checked', icon: ShieldQuestion, cls: 'border-slate-600 bg-slate-900 text-slate-200' },
};

export function SignatureLamp({ state, reason }) {
  const l = LAMPS[state];
  const Icon = l.icon;
  return (
    <div data-testid="jwt-signature-lamp" data-state={state} aria-live="polite" className={`flex items-center gap-3 rounded-lg border-2 px-3 py-2 ${l.cls}`}>
      <Icon className="h-9 w-9 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <div className="font-display text-2xl font-bold uppercase leading-tight tracking-wider">{l.label}</div>
        <div className="break-words text-xs text-slate-200">{reason}</div>
      </div>
    </div>
  );
}

export function KeyTable({ set }) {
  return (
    <div className="max-h-28 overflow-auto rounded border border-slate-800">
      <table data-testid="jwt-keys" className="w-full border-collapse text-xs">
        <thead>
          <tr className="text-left text-slate-300">
            <th className="px-2 py-0.5">kid</th><th className="px-2 py-0.5">kty</th><th className="px-2 py-0.5">type</th><th className="px-2 py-0.5 text-right">used</th>
          </tr>
        </thead>
        <tbody>
          {set.keys.map((k) => (
            <tr key={k.index} className={`border-t border-slate-800 ${k.selected ? 'bg-violet-500/10 text-slate-50' : 'text-slate-300'}`}>
              <td className="break-all px-2 py-0.5">{k.kid || '(none)'}</td>
              <td className="px-2 py-0.5">{k.kty}</td>
              <td className="px-2 py-0.5">{k.detail}</td>
              <td className="px-2 py-0.5 text-right font-bold text-violet-300">{k.selected ? 'selected' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
