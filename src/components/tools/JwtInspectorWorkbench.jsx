import React, { useEffect, useMemo, useState } from 'react';
import { CloudDownload, Copy, Download, FlaskConical, KeyRound, PenLine, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  decodeJwt, decodeJwe, cleanToken, analyzeClaims, verifyJwt, signJwt, describeJwks, isSupportedAlg, SIGN_ALGS,
  fetchJwks, fetchJwksForIssuer,
} from '../../utils/jwt.js';
import { proxiedFetch, describeNetworkError } from '../../utils/netClient.js';
import { findings, timeline, parseAt } from '../../utils/jwtFindings.js';
import { EXAMPLES } from '../../data/samples/jwt-inspectorSample.js';
import {
  PARTS, FIELD, Section, CopyButton, TokenColours, AnnotatedJson, WindowLamp, Timeline, Findings, SignatureLamp, KeyTable,
} from './JwtInspectorViews';

/**
 * JWT inspector (token debugger), fully client-side. Decode header and payload,
 * check time claims and expected iss/aud/sub, and verify the signature with a
 * key the user pastes (HS secret, PEM, certificate, JWK or JWKS). A JWKS is fetched
 * from iss or jku only on an explicit button press, behind a warning. Tokens and
 * keys never reach the Session Log.
 */

const ENCODINGS = [['text', 'Text'], ['hex', 'Hex'], ['base64', 'Base64'], ['base64url', 'Base64url']];
const AREA = `w-full resize-y ${FIELD}`;

const copy = (text) => navigator.clipboard?.writeText(text);
const pretty = (v) => JSON.stringify(v, null, 2);

function downloadJson(name, value) {
  const url = URL.createObjectURL(new Blob([pretty(value)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function lampFor({ sample, hasToken, error, jwe, verifying, result }) {
  if (verifying) return { state: 'busy', label: 'Verifying' };
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!hasToken) return { state: 'idle', label: 'No token' };
  if (jwe) return { state: 'idle', label: 'Encrypted (JWE)' };
  if (error) return { state: 'error', label: 'Not a JWT' };
  if (result?.ok) return { state: 'ready', label: 'Verified' };
  if (result?.checked) return { state: 'error', label: 'Invalid signature' };
  return { state: 'idle', label: 'Not checked' };
}

/** The Session Log line for a verify: a known algorithm name and the outcome, nothing from the token or key. */
export function verifyLogLine(res) {
  const name = isSupportedAlg(res.alg) ? res.alg : 'unsupported alg';
  return `JWT verify (${name}): ${res.ok ? 'signature valid' : 'not verified'}`;
}

/** initialToken / initialKey / initialSample exist for tests. */
export default function JwtInspectorWorkbench({ onLogMessage, initialToken = '', initialKey = '', initialSample = false }) {
  const [tab, setTab] = useState('decode');
  const [token, setToken] = useState(initialToken);
  const [key, setKey] = useState(initialKey);
  const [jwksBusy, setJwksBusy] = useState(false);
  const [jwksMsg, setJwksMsg] = useState('');
  const [secretEnc, setSecretEnc] = useState('text');
  const [sampleToken, setSampleToken] = useState(initialSample ? initialToken : '');
  const [verifyState, setVerifyState] = useState(null); // { for, res }
  const [verifying, setVerifying] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [at, setAt] = useState('');
  const [expIss, setExpIss] = useState('');
  const [expAud, setExpAud] = useState('');
  const [expSub, setExpSub] = useState('');
  const [leeway, setLeeway] = useState('0');

  // Sign tab
  const [sAlg, setSAlg] = useState('HS256');
  const [sHeader, setSHeader] = useState('{\n  "typ": "JWT"\n}');
  const [sPayload, setSPayload] = useState(() => pretty({ sub: 'demo-user-42', name: 'Demo User', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }));
  const [sKey, setSKey] = useState('');
  const [sEnc, setSEnc] = useState('text');
  const [signed, setSigned] = useState('');
  const [signError, setSignError] = useState('');
  const [signing, setSigning] = useState(false);

  // Keep "expires in" live.
  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const hasToken = cleanToken(token) !== '';
  const decoded = useMemo(() => {
    if (!cleanToken(token)) return { value: null, jwe: null, error: '' };
    try { return { value: decodeJwt(token), jwe: null, error: '' }; }
    catch (e) {
      if (e.code !== 'JWE') return { value: null, jwe: null, error: e.message };
      try { return { value: null, jwe: decodeJwe(token), error: e.message }; }
      catch (inner) { return { value: null, jwe: null, error: inner.message }; }
    }
  }, [token]);
  const { value, jwe } = decoded;
  const header = value?.header;
  const alg = header?.alg;
  const isHmac = /^HS/.test(typeof alg === 'string' ? alg : '');

  const when = parseAt(at, nowSec);
  const checks = value ? analyzeClaims(value.payload, when.sec, { leeway, iss: expIss, aud: expAud, sub: expSub }) : [];
  const line = value ? timeline(value.payload, when.sec, leeway) : null;
  const risks = useMemo(() => findings(value, { nowSec: when.sec, key, secretEncoding: secretEnc }), [value, when.sec, key, secretEnc]);
  const keySet = useMemo(() => (value ? describeJwks(key, value.header) : null), [value, key]);

  // A verify result only counts for the exact token + key + encoding it was computed from.
  const inputKey = `${token}\u0000${key}\u0000${secretEnc}`;
  const result = verifyState && verifyState.for === inputKey ? verifyState.res : null;
  const unsigned = typeof alg === 'string' && alg.toLowerCase() === 'none';
  const signature = result?.ok ? 'verified' : result?.checked || unsigned ? 'invalid' : 'unchecked';
  const signatureReason = result?.reason
    || (unsigned ? `"alg":"${alg}" is an unsigned token: there is no signature to trust.`
      : !key.trim() ? 'Paste the key, then verify. Decoding alone proves nothing.' : 'Press Verify signature to check it with this key.');
  const sample = hasToken && token === sampleToken;

  const loadExample = async (id) => {
    const made = await EXAMPLES.find((x) => x.id === id).build(Math.floor(Date.now() / 1000));
    setToken(made.token); setKey(made.key); setSampleToken(made.token); setSecretEnc('text'); setAt(''); setTab('decode');
  };

  const clearAll = () => {
    setToken(''); setKey(''); setSampleToken(''); setVerifyState(null); setAt(''); setExpIss(''); setExpAud(''); setExpSub(''); setLeeway('0');
  };

  const doVerify = async () => {
    if (!value) return;
    const forKey = inputKey;
    setVerifying(true);
    const res = await verifyJwt(value, key, { secretEncoding: secretEnc });
    setVerifyState({ for: forKey, res });
    setVerifying(false);
    onLogMessage?.(verifyLogLine(res));
  };

  const doSign = async () => {
    setSigning(true); setSignError(''); setSigned('');
    try {
      setSigned(await signJwt({ alg: sAlg, header: sHeader, payload: sPayload, key: sKey, secretEncoding: sEnc }));
      onLogMessage?.(`JWT sign (${sAlg}): ok`);
    } catch (e) {
      setSignError(e.message);
      onLogMessage?.(`JWT sign (${sAlg}): failed`);
    }
    setSigning(false);
  };

  const useSigned = () => {
    setToken(signed); setSampleToken('');
    if (/^HS/.test(sAlg)) { setKey(sKey); setSecretEnc(sEnc); } else setKey('');
    setTab('decode');
  };

  const exportDecoded = value
    ? { header: value.header, ...(value.nested ? { nestedToken: value.nested } : { payload: value.payload }), signature: value.signature }
    : jwe ? { header: jwe.header, segments: jwe.segments } : null;

  const status = tab === 'sign'
    ? (signing ? { state: 'busy', label: 'Signing' } : signError ? { state: 'error', label: 'Sign failed' } : signed ? { state: 'ready', label: 'Signed' } : { state: 'idle', label: 'Ready to sign' })
    : lampFor({ sample, hasToken, error: decoded.error, jwe, verifying, result });

  const toolbar = (
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      <ToolbarButton icon={Search} label="Decode" active={tab === 'decode'} onClick={() => setTab('decode')} />
      <ToolbarButton icon={PenLine} label="Sign" active={tab === 'sign'} onClick={() => setTab('sign')} />
      <ToolbarSeparator />
      <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-300"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Load example</span>
      {EXAMPLES.map((x) => <ToolbarButton key={x.id} label={x.label} onClick={() => loadExample(x.id)} />)}
      <ToolbarSeparator />
      <ToolbarButton icon={Download} label="Export" title="Download the decoded header and payload as JSON (no key)" disabled={!exportDecoded} onClick={() => downloadJson('jwt-decoded.json', exportDecoded)} />
      <ToolbarButton icon={Trash2} label="Clear" disabled={!token && !key} onClick={clearAll} />
    </div>
  );

  // Key fetching is the only thing in this tool that touches the network, and only on a click.
  const jkuUrl = typeof value?.header?.jku === 'string' ? value.header.jku : '';
  const issUrl = typeof value?.payload?.iss === 'string' && /^https:\/\//i.test(value.payload.iss) ? value.payload.iss : '';
  const fetchKeys = async (from) => {
    setJwksBusy(true); setJwksMsg('');
    try {
      if (from === 'jku') {
        const doc = await fetchJwks(jkuUrl, proxiedFetch);
        setKey(JSON.stringify(doc, null, 2));
        setJwksMsg(`Loaded ${doc.keys.length} key(s) from the token's own jku. A pass with these keys proves nothing about who issued the token.`);
      } else {
        const { jwks, url } = await fetchJwksForIssuer(issUrl, proxiedFetch);
        setKey(JSON.stringify(jwks, null, 2));
        setJwksMsg(`Loaded ${jwks.keys.length} key(s) from ${url}.`);
      }
    } catch (e) { setJwksMsg(describeNetworkError(e)); }
    setJwksBusy(false);
  };
  const keyPlaceholder = isHmac ? 'HMAC shared secret (or an "oct" JWK)' : 'PEM public key or certificate, JWK, or JWKS (picked by the token kid)';

  const left = (
    <div className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
      <Section title="Encoded token" actions={value && <span className="flex gap-2 text-xs">{PARTS.map((p) => <span key={p.name} className={p.text}>{p.name}</span>)}</span>}>
        <div className="px-3 py-2">
          <textarea
            aria-label="Encoded token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            spellCheck={false}
            rows={hasToken ? 2 : 8}
            placeholder="Paste a JWT (header.payload.signature). A leading Bearer is ignored."
            className={`break-all ${AREA}`}
          />
          {decoded.error && <p role="alert" className="mt-1 rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-300">{decoded.error}</p>}
        </div>
        {(value || jwe) && <TokenColours parts={(value || jwe).parts} />}
      </Section>

      {value && (
        <Section title="Signature" swatch={PARTS[2].swatch} actions={<span className="text-xs text-slate-300">alg <b className="text-slate-50">{alg === undefined ? '(none given)' : String(alg)}</b></span>}>
          <div className="flex flex-col gap-2 px-3 py-2">
            <SignatureLamp state={signature} reason={signatureReason} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <label htmlFor="jwt-key" className="font-bold uppercase tracking-wider">{isHmac ? 'Secret' : 'Public key'}</label>
              {isHmac && (
                <select value={secretEnc} onChange={(e) => setSecretEnc(e.target.value)} aria-label="Secret encoding" className={FIELD}>
                  {ENCODINGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}
              <span className="ml-auto">the key stays in this page</span>
            </div>
            <textarea id="jwt-key" aria-label="Verification key" value={key} onChange={(e) => setKey(e.target.value)} spellCheck={false} rows={3} placeholder={keyPlaceholder} className={AREA} />
            {!isHmac && !sample && (jkuUrl || issUrl) && (
              <div className="flex flex-col gap-1.5 rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5" data-jwks-fetch>
                <div className="flex flex-wrap items-center gap-2">
                  {issUrl && <ToolbarButton icon={CloudDownload} label="Fetch JWKS from iss" title={`Look up the keys published by ${issUrl}`} onClick={() => fetchKeys('iss')} disabled={jwksBusy} />}
                  {jkuUrl && <ToolbarButton icon={CloudDownload} label="Fetch JWKS from jku (untrusted)" title={`Fetch ${jkuUrl}`} onClick={() => fetchKeys('jku')} disabled={jwksBusy} />}
                </div>
                <p className="text-xs text-amber-200">
                  These addresses come from the token itself, so whoever made the token chose them. Fetching sends a request from this
                  browser (or your CORS proxy) to that server. Only trust the result if you already know the address belongs to the issuer.
                </p>
                {jwksMsg && <p className="text-xs text-slate-200" role="status">{jwksMsg}</p>}
              </div>
            )}
            {keySet && <KeyTable set={keySet} />}
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton icon={KeyRound} label="Verify signature" variant="primary" onClick={doVerify} disabled={verifying} />
              {result?.notes?.length > 0 && <span className="text-xs text-slate-300">{result.notes.join(' ')}</span>}
            </div>
          </div>
        </Section>
      )}
    </div>
  );

  const right = !hasToken ? (
    <EmptyState
      icon={ShieldCheck}
      title="Paste or load a token"
      body="Paste a JWT on the left, or load a made-up example signed with a fake demo key. The header and payload are decoded here, the time claims are placed on a timeline, and risky settings are listed. Nothing is sent anywhere."
      action={<ToolbarButton icon={FlaskConical} label="Load example token" variant="primary" onClick={() => loadExample('valid')} />}
    />
  ) : (
    <div className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
      {!value && !jwe && <p className="px-3 py-4 text-xs text-slate-300">Nothing to show: fix the token on the left.</p>}
      {jwe && (
        <>
          <Section title="Protected header" swatch={PARTS[0].swatch} actions={<CopyButton label="Copy header" onClick={() => copy(pretty(jwe.header))} />}>
            <AnnotatedJson value={jwe.header} kind="header" tone={PARTS[0].text} />
          </Section>
          <Section title="Encrypted segments">
            <table data-testid="jwt-jwe" className="w-full border-collapse text-xs">
              <tbody>
                {jwe.segments.map((s) => (
                  <tr key={s.name} className="border-t border-slate-800">
                    <td className="px-3 py-1 text-slate-300">{s.name}</td>
                    <td className="px-3 py-1 text-right tabular-nums text-slate-100">{s.bytes} bytes</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-xs text-slate-300">The claims are encrypted. This tool does not decrypt JWE.</p>
          </Section>
        </>
      )}
      {value && (
        <>
          <Section title="Validity" actions={<WindowLamp state={line.state} />}>
            <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
              <input value={at} onChange={(e) => setAt(e.target.value)} placeholder="evaluate at: now" aria-label="Evaluate at time" className={`w-56 ${FIELD}`} />
              <label className="inline-flex items-center gap-1 text-xs text-slate-300">leeway
                <input type="number" min="0" value={leeway} onChange={(e) => setLeeway(e.target.value)} aria-label="Leeway seconds" className={`w-16 ${FIELD}`} /> s
              </label>
              <input value={expIss} onChange={(e) => setExpIss(e.target.value)} placeholder="expected iss" aria-label="Expected issuer" className={`w-40 flex-1 ${FIELD}`} />
              <input value={expAud} onChange={(e) => setExpAud(e.target.value)} placeholder="expected aud" aria-label="Expected audience" className={`w-40 flex-1 ${FIELD}`} />
              <input value={expSub} onChange={(e) => setExpSub(e.target.value)} placeholder="expected sub" aria-label="Expected subject" className={`w-32 flex-1 ${FIELD}`} />
            </div>
            {when.error && <p role="alert" className="px-3 pt-1 text-xs text-amber-300">{when.error}</p>}
            <Timeline line={line} checks={checks} />
          </Section>
          <Section title="Header" swatch={PARTS[0].swatch} actions={<CopyButton label="Copy header" onClick={() => copy(pretty(value.header))} />}>
            <AnnotatedJson value={value.header} kind="header" tone={PARTS[0].text} />
          </Section>
          {value.nested ? (
            <Section title="Payload: nested token" swatch={PARTS[1].swatch} actions={<CopyButton label="Copy inner token" onClick={() => copy(value.nested)} />}>
              <p className="max-h-24 overflow-auto break-all px-3 py-2 text-xs text-violet-300">{value.nested}</p>
              <div className="px-3 pb-2">
                <ToolbarButton icon={Search} label="Open inner token" onClick={() => { if (sample) setSampleToken(value.nested); setToken(value.nested); }} />
              </div>
            </Section>
          ) : (
            <Section title="Payload" swatch={PARTS[1].swatch} actions={<CopyButton label="Copy payload" onClick={() => copy(pretty(value.payload))} />}>
              <AnnotatedJson value={value.payload} kind="payload" tone={PARTS[1].text} />
            </Section>
          )}
          <Section title={`Findings (${risks.length})`}>
            <Findings items={risks} />
          </Section>
        </>
      )}
    </div>
  );

  const sIsHmac = /^HS/.test(sAlg);
  const signLeft = (
    <div className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
      <Section title="Header" swatch={PARTS[0].swatch} actions={<span className="text-xs text-slate-300">alg is set from the selector</span>}>
        <div className="px-3 py-2"><textarea aria-label="Header JSON" value={sHeader} onChange={(e) => setSHeader(e.target.value)} spellCheck={false} rows={5} className={AREA} /></div>
      </Section>
      <Section title="Payload" swatch={PARTS[1].swatch}>
        <div className="px-3 py-2"><textarea aria-label="Payload JSON" value={sPayload} onChange={(e) => setSPayload(e.target.value)} spellCheck={false} rows={11} className={AREA} /></div>
      </Section>
    </div>
  );
  const signRight = (
    <div className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
      <Section title="Signing key" swatch={PARTS[2].swatch}>
        <div className="flex flex-col gap-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <label htmlFor="jwt-sign-alg" className="font-bold uppercase tracking-wider">Algorithm</label>
            <select id="jwt-sign-alg" value={sAlg} onChange={(e) => { setSAlg(e.target.value); setSigned(''); setSignError(''); }} className={FIELD}>
              {SIGN_ALGS.map((a) => <option key={a} value={a}>{a}</option>)}
              <option value="none">none (unsigned, testing only)</option>
            </select>
            {sIsHmac && (
              <select value={sEnc} onChange={(e) => setSEnc(e.target.value)} aria-label="Signing secret encoding" className={FIELD}>
                {ENCODINGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            )}
          </div>
          {sAlg === 'none' ? (
            <p className="rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-300">An unsigned token has an empty signature. Use it only to test that your own verifier rejects it.</p>
          ) : (
            <textarea
              aria-label="Signing key"
              value={sKey}
              onChange={(e) => setSKey(e.target.value)}
              spellCheck={false}
              rows={6}
              placeholder={sIsHmac ? 'HMAC shared secret (or an "oct" JWK)' : 'PKCS#8 PEM private key (BEGIN PRIVATE KEY) or private JWK'}
              className={AREA}
            />
          )}
          <div><ToolbarButton icon={PenLine} label={signing ? 'Signing…' : 'Sign token'} variant="primary" onClick={doSign} disabled={signing} /></div>
          {signError && <p role="alert" className="rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-300">{signError}</p>}
        </div>
      </Section>
      {signed && (
        <Section title="Signed token" actions={<CopyButton label="Copy token" onClick={() => copy(signed)} />}>
          <TokenColours parts={signed.split('.')} />
          <div className="px-3 pb-2 pt-1"><ToolbarButton icon={Copy} label="Open in decoder" onClick={useSigned} /></div>
        </Section>
      )}
    </div>
  );

  return (
    <ProductShell
      title="JWT Inspector"
      subtitle="Decode, check and verify JSON Web Tokens"
      icon={KeyRound}
      accent="violet"
      surface="paper"
      brand="TOKEN-DBG"
      status={status}
      toolbar={toolbar}
      footer={<span>Runs entirely in your browser. Tokens and keys are never uploaded, fetched or written to the Session Log.</span>}
    >
      {sample && tab === 'decode' && (
        <DemoBanner className="shrink-0">Made-up example token, signed with a fake demo key. It grants access to nothing.</DemoBanner>
      )}
      {tab === 'decode'
        ? <SplitPane key="decode" initial={0.4} min={280} left={left} right={right} />
        : <SplitPane key="sign" initial={0.5} min={280} left={signLeft} right={signRight} />}
    </ProductShell>
  );
}
