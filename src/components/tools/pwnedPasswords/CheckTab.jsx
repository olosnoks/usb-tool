import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Copy, Check, KeyRound } from 'lucide-react';
import { ToolbarButton } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import { proxiedFetch, getProxyUrl } from '../../../utils/netClient';
import { checkEntries, makeRangeFetcher, parseRangeBody } from '../../../utils/breachCheck';
import { estimateStrength, generatePassword } from '../../../utils/pwnedStrength';
import { SAMPLE_PASSWORD, sampleRangeBody, sampleFetchRange } from '../../../data/samples/pwned-passwordsSample';
import { FIELD, SECRET_ATTRS, Heading, StrengthMeter, Verdict, SentStrip, verdictOf } from './views';

// The sample result is built on the spot from the made-up range body, so it is ready on first paint.
const sampleRow = () => {
  const table = parseRangeBody(sampleRangeBody('29019'));
  return {
    prefix: '29019', returned: table.size, decoys: [...table.values()].filter((n) => n === 0).length,
    count: table.get('2AEB008871FAAC7476AE90B3C0DE3FDABF6'),
  };
};

export const LAMPS = {
  idle: { state: 'idle', label: 'Ready' },
  busy: { state: 'busy', label: 'Checking' },
  clear: { state: 'ready', label: 'Not found' },
  exposed: { state: 'error', label: 'Found in breaches' },
  severe: { state: 'error', label: 'Found in breaches' },
  error: { state: 'error', label: 'Check failed' },
  sample: { state: 'idle', label: 'SAMPLE' },
};

const ADVICE = [
  'Use a different password for every account, so one leak opens one door.',
  'Let a password manager make and remember them.',
  'Turn on two-factor authentication or a passkey wherever it is offered.',
  'If a password shows up here, change it on every site that used it.',
];

function Generator() {
  const [value, setValue] = useState('');
  const [copied, setCopied] = useState(false);
  const make = () => { setValue(generatePassword()); setCopied(false); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); } catch { /* clipboard blocked: the text is selectable */ }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <ToolbarButton icon={KeyRound} label="Suggest a password" onClick={make} />
      {value && (
        <>
          <code data-testid="pw-suggestion" className="select-all break-all rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-emerald-300">{value}</code>
          <ToolbarButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy'} onClick={copy} />
        </>
      )}
    </div>
  );
}

export default function CheckTab({ onLogMessage, onStatus, initialSample = false }) {
  const [password, setPassword] = useState(initialSample ? SAMPLE_PASSWORD : '');
  const [show, setShow] = useState(false);
  const [sample, setSample] = useState(initialSample);
  const [row, setRow] = useState(() => (initialSample ? sampleRow() : null));
  const [busy, setBusy] = useState(false);
  const controller = useRef(null);
  const strength = useMemo(() => estimateStrength(password), [password]);
  const proxy = getProxyUrl();

  useEffect(() => () => controller.current?.abort(), []);
  const lamp = busy ? 'busy' : sample ? 'sample' : verdictOf(row).key;
  useEffect(() => { onStatus?.(LAMPS[lamp]); }, [lamp, onStatus]);

  // Any edit makes the old verdict stale.
  const change = (value) => {
    controller.current?.abort();
    controller.current = null;
    setBusy(false); setRow(null); setSample(false); setPassword(value);
  };

  const check = async (value, isSample) => {
    if (!value) return;
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    setBusy(true); setRow(null);
    const { results } = await checkEntries([{ password: value }], {
      signal: ac.signal,
      fetchRange: isSample ? sampleFetchRange : makeRangeFetcher(proxiedFetch),
    });
    if (controller.current !== ac) return;
    controller.current = null;
    setBusy(false);
    const result = results[0];
    if (!result) return;
    setRow(result);
    // The log gets the outcome only: no password, mask, length or prefix.
    if (!isSample) onLogMessage?.(`Pwned Passwords: single check: ${result.count < 0 ? 'request failed' : result.count > 0 ? `found ${result.count} times` : 'not found'}`);
  };

  const loadExample = () => {
    change(SAMPLE_PASSWORD);
    setSample(true);
    setRow(sampleRow());
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {sample && <DemoBanner>Made-up password and made-up range response: nothing was sent anywhere. Edit the field to run a real check.</DemoBanner>}

      <div className="flex min-w-0 flex-wrap items-stretch gap-2">
        <div className="relative min-w-0 flex-1 basis-64">
          <input
            {...SECRET_ATTRS}
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !sample) check(password, false); }}
            aria-label="Password to check"
            data-testid="pw-single-input"
            placeholder="Type or paste a password"
            className={`${FIELD} h-12 w-full pl-3 pr-12 text-lg`}
          />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-300 hover:text-slate-50">
            {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        <button type="button" onClick={() => check(password, false)} disabled={!password || busy || sample}
          title={sample ? 'This is the example. Edit the field to run a real check.' : undefined}
          className={`h-12 rounded-md px-8 text-base font-bold uppercase tracking-wider disabled:opacity-40 ${sample ? 'border border-slate-700 text-slate-300' : 'bg-rose-400 text-slate-950 hover:bg-rose-300'}`}>
          Check
        </button>
        {sample
          ? <button type="button" onClick={() => change('')} className="h-12 rounded-md bg-rose-400 px-4 font-bold uppercase text-slate-950 hover:bg-rose-300">Clear example</button>
          : (
            <>
              <button type="button" onClick={loadExample} className="h-12 rounded-md border border-slate-700 px-3 font-bold uppercase text-slate-200 hover:bg-slate-800">Load example</button>
              {password && <button type="button" onClick={() => change('')} className="h-12 px-2 font-bold uppercase text-slate-300 hover:text-slate-50">Clear</button>}
            </>
          )}
      </div>

      <div className="grid min-w-0 gap-4 @md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <Verdict row={row} busy={busy} />
          <SentStrip row={row} proxy={proxy} sample={sample} />
          <section>
            <Heading>What to do</Heading>
            <ul className="list-disc space-y-0.5 pl-4 text-slate-200">{ADVICE.map((a) => <li key={a}>{a}</li>)}</ul>
            <Generator />
          </section>
        </div>
        <StrengthMeter strength={strength} breached={!!row && row.count > 0} />
      </div>
    </div>
  );
}
