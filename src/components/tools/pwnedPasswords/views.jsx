import React from 'react';
import { ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX } from 'lucide-react';
import { STRENGTH_LABELS } from '../../../utils/pwnedStrength';
import { rangeUrl } from '../../../utils/breachCheck';

export const FIELD = 'rounded-md border border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none';

/** Keep the browser, spell-checkers and password managers from storing or uploading what is typed. */
export const SECRET_ATTRS = {
  autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false,
  'data-1p-ignore': true, 'data-lpignore': 'true', 'data-bwignore': true,
};

export function Heading({ children, right }) {
  return (
    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1">
      <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">{children}</h3>
      {right}
    </div>
  );
}

const STRENGTH_BAR = ['bg-rose-500', 'bg-rose-400', 'bg-amber-400', 'bg-emerald-400', 'bg-emerald-300'];
export const STRENGTH_TEXT = ['text-rose-300', 'text-rose-300', 'text-amber-300', 'text-emerald-300', 'text-emerald-300'];

export function StrengthMeter({ strength, breached }) {
  const none = !strength || !strength.length;
  return (
    <section data-testid="pw-strength">
      <Heading right={<span className="text-slate-300">local estimate, nothing sent</span>}>Strength</Heading>
      <div className="flex gap-1" aria-hidden="true">
        {STRENGTH_LABELS.map((l, i) => (
          <span key={l} className={`h-2 flex-1 rounded-sm ${!none && i <= strength.score ? STRENGTH_BAR[strength.score] : 'bg-slate-800'}`} />
        ))}
      </div>
      {none ? <p className="mt-1.5 text-slate-300">Type a password to see what makes it weak or strong.</p> : (
        <>
          <p className={`mt-1.5 text-base font-bold ${STRENGTH_TEXT[strength.score]}`}>
            {strength.label} <span className="text-xs font-normal text-slate-300">roughly {strength.bits} bits, {strength.length} characters</span>
          </p>
          {breached && <p className="font-bold text-rose-300">It is in breach data, so its strength no longer protects it.</p>}
          <ul className="mt-1 space-y-0.5">
            {strength.reasons.map((r) => (
              <li key={r.text} className="flex gap-2 text-slate-200">
                <span aria-label={r.good ? 'good' : 'problem'} className={`font-bold ${r.good ? 'text-emerald-300' : 'text-amber-300'}`}>{r.good ? '+' : '!'}</span>
                {r.text}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Severity of a finished check: how the verdict panel and lamp are coloured. */
export function verdictOf(row) {
  if (!row) return { key: 'idle', icon: ShieldQuestion, title: 'Not checked yet', note: 'Type a password and press Check.', box: 'border-slate-700 bg-slate-950/60', text: 'text-slate-200' };
  if (row.count < 0) return { key: 'error', icon: ShieldQuestion, title: 'Check failed', note: row.error, box: 'border-amber-500/50 bg-amber-500/10', text: 'text-amber-300' };
  if (row.count === 0) return { key: 'clear', icon: ShieldCheck, title: 'Not found', note: 'This password is not in the Pwned Passwords breach data. That does not by itself make it strong.', box: 'border-emerald-500/50 bg-emerald-500/10', text: 'text-emerald-300' };
  const times = `${row.count.toLocaleString('en-US')} time${row.count === 1 ? '' : 's'}`;
  if (row.count < 100) return { key: 'exposed', icon: ShieldAlert, title: `Seen ${times} in breaches`, note: 'It has leaked. Do not use it anywhere.', box: 'border-amber-500/60 bg-amber-500/10', text: 'text-amber-300' };
  return { key: 'severe', icon: ShieldX, title: `Seen ${times} in breaches`, note: 'Widely exposed. Attackers try passwords like this first. Change it everywhere you used it.', box: 'border-rose-500/60 bg-rose-500/15', text: 'text-rose-300' };
}

export function Verdict({ row, busy }) {
  const v = verdictOf(row);
  const Icon = v.icon;
  return (
    <div data-testid="pw-verdict" data-verdict={v.key} aria-live="polite" className={`flex items-center gap-4 rounded-lg border-2 px-4 py-4 ${v.box}`}>
      <Icon className={`h-14 w-14 shrink-0 ${v.text} ${busy ? 'animate-pulse' : ''}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className={`font-display text-3xl font-bold leading-tight tracking-wide ${v.text}`}>{busy ? 'Checking…' : v.title}</p>
        <p className="mt-0.5 text-xs text-slate-200">{busy ? 'Waiting for the list of matching hash endings.' : v.note}</p>
      </div>
    </div>
  );
}

const Cell = ({ label, children }) => (
  <div className="min-w-0 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1.5">
    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{label}</dt>
    <dd className="break-words text-sm font-bold text-slate-100">{children}</dd>
  </div>
);

export const proxyHost = (proxy) => {
  if (!proxy) return '';
  try { return new URL(proxy.replace('{url}', ''), 'http://local.invalid').host; } catch { return 'your proxy'; }
};

/** Exactly what left (or would leave) the browser for one password. */
export function SentStrip({ row, proxy, sample }) {
  const sent = row && row.prefix;
  const padding = !row || row.count < 0 ? 'requested' : row.decoys > 0 ? `on, ${row.decoys} decoys` : 'requested, no decoys seen';
  return (
    <section data-testid="pw-sent">
      <Heading right={<span className="text-slate-300">{sample ? 'sample: nothing was sent' : 'k-anonymity range request'}</span>}>What was sent</Heading>
      <dl className="grid grid-cols-2 gap-1.5 @lg:grid-cols-4">
        <Cell label={sample ? 'Prefix (not sent)' : 'Prefix sent'}><span className="text-lg tracking-[0.2em] text-rose-300">{sent || '-----'}</span></Cell>
        <Cell label="Stays here"><span className="tracking-widest">{'•'.repeat(10)}</span> <span className="text-xs font-normal text-slate-300">35 more</span></Cell>
        <Cell label="Suffixes returned">{sent && row.count >= 0 ? row.returned.toLocaleString('en-US') : '-'}</Cell>
        <Cell label="Padding">{sent ? padding : 'on'}</Cell>
      </dl>
      <p className="mt-1.5 break-all text-slate-300">
        {sent
          ? <>{sample ? 'A real check would send ' : ''}GET <span className="text-slate-100">{rangeUrl(row.prefix, 'sha1')}</span> with header <span className="text-slate-100">Add-Padding: true</span>{proxy && !sample ? <>, through your proxy <span className="text-slate-100">{proxyHost(proxy)}</span></> : null}. The password and the rest of its SHA-1 are compared on this page.</>
          : <>Only the first 5 hex characters of the password&apos;s SHA-1 are sent. The service replies with every ending that shares them, and the match is made here.</>}
      </p>
    </section>
  );
}
