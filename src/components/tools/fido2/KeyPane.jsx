import React from 'react';
import { Check, X } from 'lucide-react';
import { useAccent } from '../../common/product';
import { Section, Tag, Grid } from './parts';
import { OPTION_HELP } from './fido2Report';

const show = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));
const fw = (v) => (v == null ? null : `${v} (0x${v.toString(16)})`);
const TRANSPORTS = ['usb', 'nfc', 'ble', 'smart-card', 'hybrid', 'internal'];

/** The left column: the key itself, its identity and its PIN counters. */
export function KeyCard({ ctap, info, retries }) {
  const a = useAccent();
  const pin = info?.options?.clientPin;
  const pinState = pin === true ? 'PIN set' : pin === false ? 'No PIN set' : 'No PIN support';
  const transports = info?.transports || [];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* a drawing of a generic USB key, carrying the model name */}
      <div className="flex shrink-0 items-stretch" data-testid="fido2-key-card">
        <div className={`min-w-0 flex-1 rounded-l-2xl rounded-r-md border-2 bg-slate-950 p-3 ${a.border} ${a.glow}`}>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 ${a.border}`}>
              <span className={`h-4 w-4 rounded-full bg-current ${a.text}`} />
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold leading-tight text-slate-50">{info?.aaguidName || (info ? 'Unnamed model' : 'U2F security key')}</div>
              <div className="text-xs text-slate-300">
                {info?.firmwareVersion != null ? `Firmware 0x${info.firmwareVersion.toString(16)} · ` : ''}Device {ctap.deviceVersion}
              </div>
            </div>
          </div>
          {info?.aaguid && (
            <div className="mt-2 text-xs text-slate-300">
              AAGUID <span className="break-all font-bold text-slate-100">{info.aaguid}</span>
            </div>
          )}
        </div>
        <div aria-hidden="true" className="my-4 w-6 shrink-0 rounded-r-md border-2 border-l-0 border-slate-600 bg-slate-800" />
      </div>

      {info && (
        <>
          <Section title="PIN and attempts" aside={pinState}>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded border border-slate-700 bg-slate-700">
              {[['PIN tries left', retries?.pinRetries], ['UV tries left', retries?.uvRetries], ['Free passkey slots', info.remainingDiscoverableCredentials]].map(([label, v]) => (
                <div key={label} className="bg-slate-950 px-2 py-1.5">
                  <div className={`text-3xl font-bold tabular-nums leading-tight ${v == null ? 'text-slate-400' : a.text}`}>{v ?? '—'}</div>
                  <div className="text-xs text-slate-300">{label}</div>
                </div>
              ))}
            </div>
            {retries?.powerCycleState && <p className="mt-1 text-xs text-amber-200">Unplug the key and plug it back in before the next PIN attempt.</p>}
          </Section>

          <Section title="Transports">
            <div className="flex flex-wrap gap-1.5">
              {TRANSPORTS.filter((t) => ['usb', 'nfc', 'ble'].includes(t) || transports.includes(t)).map((t) => (
                <span key={t} className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs uppercase ${transports.includes(t) ? `${a.border} ${a.bg} font-bold text-slate-100` : 'border-slate-800 text-slate-400 line-through'}`}>{t}</span>
              ))}
              {!transports.length && <span className="text-xs text-slate-300">not reported</span>}
            </div>
          </Section>

          <Section title="Protocol versions">
            <div className="flex flex-wrap gap-1.5">{info.versions.map((v) => <Tag key={v}>{v}</Tag>)}</div>
          </Section>

          <Section title="Extensions">
            <div className="flex flex-wrap gap-1.5">
              {info.extensions.map((v) => <Tag key={v} on={false}>{v}</Tag>)}
              {!info.extensions.length && <span className="text-xs text-slate-300">none reported</span>}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

/** The right column: options, algorithms and limits as tables. */
export function KeyTables({ ctap, info }) {
  if (!info) {
    return (
      <div className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
        This key is U2F-only (CTAPHID version {ctap.protocolVersion}, firmware {ctap.deviceVersion}): it has no CTAP2 / CBOR support, so there is no AAGUID, options or algorithm list to read.
      </div>
    );
  }
  const options = Object.entries(info.options);
  const limits = [
    ['CTAPHID version', ctap.protocolVersion],
    ['Max message size (bytes)', info.maxMsgSize],
    ['PIN/UV protocols', info.pinUvAuthProtocols.join(', ')],
    ['Min PIN length', info.minPinLength],
    ['Force PIN change', info.forcePinChange],
    ['Max credentials in list', info.maxCredentialCountInList],
    ['Max credential ID length', info.maxCredentialIdLength],
    ['Max credBlob (bytes)', info.maxCredBlobLength],
    ['Max large blob array (bytes)', info.maxSerializedLargeBlobArray],
    ['Remaining discoverable credentials', info.remainingDiscoverableCredentials],
    ['RP IDs for min PIN length', info.maxRpIdsForSetMinPinLength],
    ['Firmware version', fw(info.firmwareVersion)],
    ['Attestation formats', info.attestationFormats.join(', ')],
    ['Certifications', Object.entries(info.certifications).map(([k, v]) => `${k}: ${v}`).join(', ')]
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Section title="Options" aside={`${options.filter(([, v]) => v).length} of ${options.length} true`}>
        {options.length ? (
          <Grid
            head={['Option', 'Value', 'Meaning']}
            rows={options.map(([k, v]) => [k, (
              <span key="v" className={`inline-flex items-center gap-1 ${v ? 'text-emerald-300' : 'text-slate-300'}`}>
                {v ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <X aria-hidden="true" className="h-3.5 w-3.5" />}{String(v)}
              </span>
            ), OPTION_HELP[k] || 'Vendor or newer option'])}
          />
        ) : <p className="text-xs text-slate-300">The key reported no options.</p>}
      </Section>
      <Section title="Algorithms" aside="in the key's order of preference">
        {info.algorithms.length
          ? <Grid head={['Name', 'COSE id', 'Type']} rows={info.algorithms.map((a) => [a.name || show(a.alg), show(a.alg), show(a.type)])} />
          : <p className="text-xs text-slate-300">Not reported (CTAP 2.0 keys are ES256).</p>}
      </Section>
      <Section title="Limits and details">
        <Grid head={['Field', 'Value']} rows={limits.map(([k, v]) => [k, show(v)])} />
      </Section>
    </div>
  );
}
