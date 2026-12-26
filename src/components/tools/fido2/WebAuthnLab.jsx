import React, { useEffect, useState } from 'react';
import { Check, X, Minus, Copy } from 'lucide-react';
import { SplitPane, EmptyState, ToolbarButton, useAccent } from '../../common/product';
import { checkCapabilities, registerCredential, authenticateCredential, verifyCeremony, currentRpId } from '../../../utils/webauthnLab';
import { loadAaguidNames, aaguidName } from '../../../utils/fido2Driver';
import {
  SAMPLE_REGISTRATION, SAMPLE_ASSERTION, SAMPLE_REGISTRATION_CHECKS, SAMPLE_ASSERTION_CHECKS
} from '../../../data/samples/fido2Sample';
import { Section, Tag } from './parts';
import Tree from './Fido2Tree';

const select = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100';

function Step({ n, title, done, children }) {
  const a = useAccent();
  return (
    <li className="flex gap-2.5">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${done ? a.solid : `${a.border} ${a.text}`}`}>
        {done ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-2 border-b border-slate-800 pb-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h4>
        {children}
      </div>
    </li>
  );
}

function Checks({ checks }) {
  return (
    <ul className="grid grid-cols-1 gap-x-4 @lg:grid-cols-2" data-testid="fido2-checks">
      {checks.map((c) => (
        <li key={c.id} className="flex items-start gap-1.5 border-b border-slate-800 py-1 text-xs">
          {c.ok === true ? <Check aria-label="passed" className="h-4 w-4 shrink-0 text-emerald-300" />
            : c.ok === false ? <X aria-label="failed" className="h-4 w-4 shrink-0 text-rose-300" />
              : <Minus aria-label="not checked" className="h-4 w-4 shrink-0 text-slate-300" />}
          <span className="min-w-0"><span className="font-bold text-slate-100">{c.label}</span> <span className="break-all text-slate-300">{c.detail}</span></span>
        </li>
      ))}
    </ul>
  );
}

/** Guided register / authenticate flow through navigator.credentials, with the decoded result beside it. */
export default function WebAuthnLab({ sample = false }) {
  const [caps, setCaps] = useState(null);
  const [discoverable, setDiscoverable] = useState(false);
  const [uv, setUv] = useState('discouraged');
  const [attestation, setAttestation] = useState('direct');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [reg, setReg] = useState(null); // { rawId, description, checks }
  const [auth, setAuth] = useState(null); // { description, checks }
  const [view, setView] = useState('reg');
  let rpId = '';
  try { rpId = currentRpId(); } catch (e) { rpId = ''; }

  useEffect(() => { checkCapabilities().then(setCaps); }, []);

  const origin = () => (typeof location !== 'undefined' ? location.origin : '');

  const register = async () => {
    setError('');
    if (discoverable && !window.confirm('A discoverable (resident) credential permanently uses one of the limited credential slots on your key until you delete it. Create it anyway?')) return;
    setBusy('register');
    try {
      const r = await registerCredential({ discoverable, confirmed: discoverable, userVerification: uv, attestation });
      const checks = await verifyCeremony({ ceremony: 'create', response: r.credential.response, challenge: r.challenge, rpId: r.rpId, origin: origin() });
      const made = r.description.attestation?.authData?.attestedCredential;
      if (made && !made.aaguidName && !/^[0-]+$/.test(made.aaguid)) { await loadAaguidNames(); made.aaguidName = aaguidName(made.aaguid); }
      setReg({ rawId: r.rawId, description: r.description, checks });
      setAuth(null);
      setView('reg');
    } catch (err) { setError(`${err.name || 'Error'}: ${err.message}`); }
    finally { setBusy(''); }
  };

  const authenticate = async () => {
    setError('');
    setBusy('auth');
    try {
      const r = await authenticateCredential({ credentialId: reg?.rawId, userVerification: uv });
      const previous = auth && auth.description.id === reg?.description.id
        ? auth.description.authData?.signCount
        : reg?.description.attestation?.authData?.signCount;
      const checks = await verifyCeremony({
        ceremony: 'get', response: r.credential.response, challenge: r.challenge, rpId: r.rpId, origin: origin(),
        registered: reg?.description, credentialId: r.credential.id, previousSignCount: reg ? previous : null
      });
      setAuth({ description: r.description, checks });
      setView('auth');
    } catch (err) { setError(`${err.name || 'Error'}: ${err.message}`); }
    finally { setBusy(''); }
  };

  const registration = sample ? { description: SAMPLE_REGISTRATION, checks: SAMPLE_REGISTRATION_CHECKS } : reg;
  const assertion = sample ? { description: SAMPLE_ASSERTION, checks: SAMPLE_ASSERTION_CHECKS } : auth;
  const shown = view === 'auth' ? assertion : registration;
  const webauthn = caps ? caps.webauthn : typeof window !== 'undefined' && !!window.PublicKeyCredential;
  const canAuth = !sample && webauthn && !busy && (!!reg || discoverable);

  const flow = (
    <ol className="space-y-3 pr-1">
      <Step n="1" title="Check this browser" done={!!caps?.webauthn}>
        <div className="flex flex-wrap gap-1.5">
          {!caps && <span className="text-xs text-slate-300">Checking WebAuthn support...</span>}
          {caps && <Tag on={caps.webauthn}>WebAuthn: {String(caps.webauthn)}</Tag>}
          {caps?.platformAuthenticator != null && <Tag on={caps.platformAuthenticator}>platform authenticator: {String(caps.platformAuthenticator)}</Tag>}
          {caps?.conditionalMediation != null && <Tag on={caps.conditionalMediation}>conditional UI: {String(caps.conditionalMediation)}</Tag>}
          {caps?.webauthn && caps.clientCapabilities == null && <Tag on={false}>getClientCapabilities() not offered</Tag>}
        </div>
        {caps?.clientCapabilities && (
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-200">
              Client capabilities: {Object.values(caps.clientCapabilities).filter(Boolean).length} of {Object.keys(caps.clientCapabilities).length} available
            </summary>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {Object.entries(caps.clientCapabilities).map(([k, v]) => <Tag key={k} on={v}>{k}: {String(v)}</Tag>)}
            </div>
          </details>
        )}
      </Step>
      <Step n="2" title="Register a test credential" done={!!registration}>
        <p className="text-xs text-slate-300">
          Relying party ID: <span className="font-bold text-slate-100">{rpId || 'this page\u2019s hostname'}</span>. It is always this page, so the credential only works here.
        </p>
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5 text-xs text-slate-300">
          <label htmlFor="fido2-uv">User verification</label>
          <select id="fido2-uv" value={uv} onChange={(e) => setUv(e.target.value)} className={select}>
            <option value="discouraged">discouraged</option><option value="preferred">preferred</option><option value="required">required</option>
          </select>
          <label htmlFor="fido2-att">Attestation</label>
          <select id="fido2-att" value={attestation} onChange={(e) => setAttestation(e.target.value)} className={select}>
            <option value="direct">direct</option><option value="indirect">indirect</option><option value="none">none</option><option value="enterprise">enterprise</option>
          </select>
        </div>
        <label className="flex items-start gap-1.5 text-xs text-slate-200">
          <input type="checkbox" className="mt-0.5" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} />
          <span>Discoverable (resident) credential <span className="text-amber-300">(uses a key slot)</span></span>
        </label>
        <ToolbarButton variant={registration && !sample ? 'ghost' : 'primary'} onClick={register} disabled={sample || !webauthn || !!busy}
          title={sample ? 'Disabled while the sample device is shown' : undefined}
          label={busy === 'register' ? 'Touch your key...' : 'Register test credential'} />
      </Step>
      <Step n="3" title="Authenticate with it" done={!!assertion}>
        <ToolbarButton variant={registration && !sample ? 'primary' : 'ghost'} onClick={authenticate} disabled={!canAuth}
          title={sample ? 'Disabled while the sample device is shown' : undefined}
          label={busy === 'auth' ? 'Touch your key...' : 'Authenticate'} />
        <p className="text-xs text-slate-300">
          {sample ? 'Sample device is on: both buttons are disabled and the results shown are sample data.'
            : reg ? 'Asks for exactly the credential made in step 2.'
              : 'Enabled after step 2, or tick "Discoverable" to let the key offer a stored credential.'}
        </p>
      </Step>
      {error && <li role="alert" className="break-words rounded border border-rose-500/50 bg-rose-500/10 p-2 text-xs font-bold text-rose-200">{error}</li>}
    </ol>
  );

  const result = shown ? (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1.5">
        <ToolbarButton label="Registration" active={view === 'reg'} onClick={() => setView('reg')} />
        <ToolbarButton label="Assertion" active={view === 'auth'} disabled={!assertion} onClick={() => setView('auth')} />
        <span className="flex-1" />
        <ToolbarButton icon={Copy} label="Copy JSON" onClick={() => navigator.clipboard?.writeText(JSON.stringify(shown.description, null, 2))} />
      </div>
      <Section title="Relying-party checks" aside="attestation signature not verified"><Checks checks={shown.checks} /></Section>
      <Section title={view === 'auth' ? 'Decoded assertion' : 'Decoded attestation'}><Tree value={shown.description} /></Section>
    </div>
  ) : (
    <EmptyState title="Nothing decoded yet" body="Register a test credential (step 2). The attestation format, certificate chain, flags, sign count and public key appear here as a tree." />
  );

  return (
    <div id="webauthn-lab" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <SplitPane initial={0.36} min={280} left={flow} right={result} />
    </div>
  );
}
