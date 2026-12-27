import React, { useState } from 'react';
import { Check, Copy, X, FileUp, Minus, AlertTriangle, Loader2 } from 'lucide-react';
import { bitsOf, formatBytes, formatDigest } from '../../utils/hashCalculatorEngine.js';

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none placeholder:text-slate-400 focus:border-emerald-400';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-300';
const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wide text-slate-300';

export function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-700">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`px-2.5 py-1 text-xs font-bold ${value === v ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1000); };
  return (
    <button type="button" onClick={copy} aria-label={label} title={label} className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-300">
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

const VERDICTS = {
  none: { word: 'VERIFY', box: 'border-slate-700 bg-slate-950 text-slate-300', icon: Minus },
  pending: { word: 'HASHING', box: 'border-amber-500/50 bg-amber-500/10 text-amber-300', icon: Loader2 },
  match: { word: 'MATCH', box: 'border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_28px_-6px] shadow-emerald-500/70', icon: Check },
  mismatch: { word: 'MISMATCH', box: 'border-rose-400 bg-rose-500/20 text-rose-300 shadow-[0_0_28px_-6px] shadow-rose-500/70', icon: X },
  invalid: { word: 'CHECK INPUT', box: 'border-amber-500/50 bg-amber-500/10 text-amber-300', icon: AlertTriangle },
};

/** The "does it match?" strip: paste on the left, one big lamp on the right. */
export function VerifyStrip({ value, onChange, verdict, detail }) {
  const v = VERDICTS[verdict] || VERDICTS.none;
  const Icon = v.icon;
  return (
    <section aria-label="Verify" className="flex shrink-0 flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900/80 p-2 @md:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label className={LABEL} htmlFor="hash-expected">Verify against expected digest</label>
        <textarea
          id="hash-expected"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
          spellCheck={false}
          aria-label="Expected digest"
          placeholder="paste a checksum: hex, base64, sha256-…, or a whole SHA256SUMS line"
          className={`${FIELD} w-full resize-none text-sm`}
        />
        <div data-testid="expected-summary" className="min-h-[1rem] break-words text-xs text-slate-300">{detail}</div>
      </div>
      <div
        data-testid="verify-lamp"
        data-verdict={verdict}
        className={`flex shrink-0 items-center justify-center gap-2 rounded-lg border-2 px-3 py-2 @md:w-60 @md:flex-col @md:gap-1 ${v.box}`}
      >
        <Icon className={`h-8 w-8 ${verdict === 'pending' ? 'animate-spin' : ''}`} strokeWidth={3} />
        <span className="font-display text-2xl font-bold tracking-widest">{v.word}</span>
      </div>
    </section>
  );
}

const fmtMs = (ms) => (ms === undefined ? '' : ms < 1 ? '<1 ms' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`);

/** Algorithm, digest, time, size: one row per selected algorithm. */
export function ResultsTable({ ids, results, format, hmac, expected }) {
  // same-length rivals are not "failures" once one algorithm has matched
  const matched = !!expected && ids.some((id) => expected.algorithms.includes(id) && results?.[id]?.hex === expected.hex);
  return (
    <table className="w-full border-collapse text-xs" data-testid="hash-results">
      <thead>
        <tr>
          <th className={`${TH} w-[9.5rem]`}>Algorithm</th>
          <th className={TH}>Digest</th>
          <th className={`${TH} hidden text-right @lg:table-cell`}>Time</th>
          <th className={`${TH} hidden text-right @lg:table-cell`}>Size</th>
          <th className={TH}><span className="sr-only">Copy</span></th>
        </tr>
      </thead>
      <tbody>
        {ids.map((id) => {
          const r = results?.[id];
          const label = hmac ? `HMAC-${id}` : id;
          const fits = expected?.hex && expected.algorithms.includes(id);
          const status = fits && r?.hex ? (r.hex === expected.hex ? 'match' : matched ? null : 'mismatch') : null;
          return (
            <tr key={id} data-testid={`row-${label}`} className={`border-b border-slate-800/70 align-top ${status === 'match' ? 'bg-emerald-500/15' : status === 'mismatch' ? 'bg-rose-500/10' : 'even:bg-slate-900/50'}`}>
              <td className="whitespace-nowrap px-2 py-1.5 font-bold text-emerald-300">
                {label}
                {status === 'match' && <span className="block text-xs text-emerald-300">match</span>}
                {status === 'mismatch' && <span className="block text-xs text-rose-300">no match</span>}
              </td>
              <td className="break-all px-2 py-1.5 font-mono text-[13px] leading-snug text-slate-100">
                {r?.error ? <span className="text-rose-300">{r.error}</span> : r?.hex ? formatDigest(r.hex, format) : <span className="text-slate-400">…</span>}
              </td>
              <td className="hidden whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-300 @lg:table-cell">{fmtMs(r?.ms)}</td>
              <td className="hidden whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-300 @lg:table-cell">{bitsOf(id)} bit</td>
              <td className="px-2 py-1 text-right">{r?.hex && <CopyButton value={formatDigest(r.hex, format)} label={`Copy ${label}`} />}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const BADGE = {
  pass: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300',
  fail: 'border-rose-500/60 bg-rose-500/15 text-rose-300',
  error: 'border-rose-500/60 bg-rose-500/15 text-rose-300',
  missing: 'border-amber-500/60 bg-amber-500/10 text-amber-300',
  ambiguous: 'border-amber-500/60 bg-amber-500/10 text-amber-300',
  nokey: 'border-amber-500/60 bg-amber-500/10 text-amber-300',
  pending: 'border-slate-700 bg-slate-900 text-slate-300',
};
const BADGE_TEXT = { pass: 'PASS', fail: 'FAIL', error: 'ERROR', missing: 'MISSING', ambiguous: 'AMBIGUOUS', nokey: 'NEEDS KEY', pending: '…' };

export function Badge({ status }) {
  return <span className={`inline-block whitespace-nowrap rounded border px-1.5 text-xs font-bold ${BADGE[status]}`}>{BADGE_TEXT[status]}</span>;
}

/** The loaded files; the selected one is shown in the results table. */
export function FileList({ files, active, onSelect, onRemove, statusOf, digestOf }) {
  return (
    <ul className="divide-y divide-slate-800" aria-label="Files">
      {files.map((f, i) => {
        const status = statusOf(f);
        return (
          <li key={`${f.name}-${i}`} className={`flex items-center gap-2 px-2 py-1 ${f === active ? 'bg-emerald-500/10' : ''}`}>
            <button type="button" onClick={() => onSelect(f)} aria-current={f === active} className="min-w-0 flex-1 text-left">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-bold text-slate-100">{f.name}</span>
                <span className="shrink-0 text-xs text-slate-300">{formatBytes(f.size)}</span>
              </span>
              <span className="block truncate text-xs text-slate-300">{digestOf(f)}</span>
            </button>
            {status && <Badge status={status} />}
            <button type="button" onClick={() => onRemove(f)} aria-label={`Remove ${f.name}`} className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-rose-300"><X size={13} /></button>
          </li>
        );
      })}
    </ul>
  );
}

/** Per-line verdicts of an imported checksum list. */
export function SumsTable({ report, errors }) {
  return (
    <>
      {errors.map((e) => (
        <div key={e.line} role="alert" className="border-b border-slate-800 px-2 py-1 text-xs text-rose-300">Line {e.line}: {e.message}</div>
      ))}
      <table className="w-full border-collapse text-xs" data-testid="sums-table">
        <thead>
          <tr>
            <th className={TH}>Result</th>
            <th className={TH}>File in list</th>
            <th className={TH}>Listed digest</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((r) => (
            <tr key={r.line} className="border-b border-slate-800/70 align-top even:bg-slate-900/50">
              <td className="px-2 py-1"><Badge status={r.status} /></td>
              <td className="break-all px-2 py-1 font-bold text-slate-100">{r.name}</td>
              <td className="break-all px-2 py-1 text-slate-300">
                <span className="text-emerald-300">{r.matched || r.algorithms[0]}</span> {r.hex}
                {r.status === 'fail' && <span className="block text-rose-300">this file: {r.actual}</span>}
                {r.status === 'error' && <span className="block text-rose-300">{r.detail}</span>}
              </td>
            </tr>
          ))}
          {report.unlisted.map((f, i) => (
            <tr key={`u-${i}`} className="border-b border-slate-800/70">
              <td className="whitespace-nowrap px-2 py-1 text-xs font-bold text-slate-300">NOT LISTED</td>
              <td className="break-all px-2 py-1 text-slate-100" colSpan={2}>{f.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function DropHint({ children }) {
  return (
    <div className="flex flex-col items-center gap-1 px-3 py-4 text-center text-xs text-slate-300">
      <FileUp className="h-6 w-6 text-emerald-300" />
      {children}
    </div>
  );
}
