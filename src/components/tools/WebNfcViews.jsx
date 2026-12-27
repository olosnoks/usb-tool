import React, { useState } from 'react';
import {
  AppWindow, ArrowDown, ArrowUp, Braces, Check, Contact, Copy, Download, Eye, EyeOff, FileQuestion, Link2,
  Mail, MapPin, MessageSquare, Nfc, Newspaper, Phone, Plus, Type, Wifi, X,
} from 'lucide-react';
import { useAccent } from '../common/product';
import { COMPOSER_KINDS, TAG_TYPES, WSC_AUTH, WSC_ENC, hasSecret, hexToBytes, safeHex } from '../../utils/webNfc.js';

/** Presentation pieces of the Web NFC tool. State that touches a tag lives in the workbench. */

export const FIELD = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-400';
export const BTN = 'inline-flex min-h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 transition hover:bg-slate-800 active:scale-95 disabled:pointer-events-none disabled:opacity-40';
export const BTN_DANGER = 'inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-md border border-rose-500/50 bg-rose-500/10 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-rose-200 transition hover:bg-rose-500/25 disabled:pointer-events-none disabled:opacity-40';
const HEAD = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

export function PrimaryButton({ icon: Icon, children, big, ...props }) {
  const a = useAccent();
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-bold uppercase tracking-wide transition active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${a.solid} ${a.glow} ${big ? 'min-h-[44px] w-full px-4 py-2 text-sm' : 'min-h-[32px] px-3 py-1 text-xs'}`}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function CopyButton({ text, label = 'Copy', disabled, title }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(text));
      setCopied(true);
      setTimeout(() => setCopied(false), 1000);
    } catch { setCopied(false); }
  };
  return (
    <button type="button" onClick={copy} disabled={disabled} title={title} className={BTN}>
      {copied ? <Check size={12} /> : <Copy size={12} />} {label}
    </button>
  );
}

/** Offset / hex / ASCII rows, 8 bytes wide so they fit a phone. Masked bytes stay masked in both columns. */
export function HexDump({ hex, maxHeight = 180, label }) {
  const rows = [];
  for (let i = 0; i < hex.length; i += 16) rows.push(hex.slice(i, i + 16).match(/../g) || []);
  const ascii = (b) => {
    const n = parseInt(b, 16);
    if (Number.isNaN(n)) return '\u2022';
    return n >= 32 && n < 127 ? String.fromCharCode(n) : '.';
  };
  return (
    <div role="group" aria-label={label || 'Raw bytes'} className="overflow-auto rounded-md border border-slate-800 bg-slate-950 px-2 py-1.5 font-mono text-xs leading-5" style={{ maxHeight }}>
      {rows.map((bytes, i) => (
        <div key={i} className="flex gap-3 whitespace-pre">
          <span className="text-slate-400">{(i * 8).toString(16).padStart(4, '0')}</span>
          <span className="w-[23ch] shrink-0 text-slate-100">{bytes.join(' ')}</span>
          <span className="text-emerald-300">{bytes.map(ascii).join('')}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scan target
// ---------------------------------------------------------------------------

/** The big "hold a tag to the phone" target. `active` animates it; `compact` once a tag is shown. */
export function ScanPad({ active, compact, title, hint, children }) {
  const a = useAccent();
  const size = compact ? 'h-16 w-16' : 'h-36 w-36';
  return (
    <div data-scan-pad data-active={active ? 'true' : 'false'} className={`flex items-center gap-3 rounded-2xl border bg-slate-950/80 text-center ${a.border} ${compact ? 'flex-row p-3 text-left @md:flex-col @md:text-center' : 'flex-col px-4 py-5'}`}>
      <div className={`relative flex shrink-0 items-center justify-center ${size}`}>
        <span aria-hidden="true" className={`absolute inset-0 rounded-full border-2 ${a.border} ${active ? 'animate-ping' : ''}`} />
        <span aria-hidden="true" className={`absolute inset-[12%] rounded-full border ${a.border}`} />
        <span className={`flex h-2/3 w-2/3 items-center justify-center rounded-full ${a.bg} ${a.text} ${a.glow}`}>
          <Nfc className={compact ? 'h-6 w-6' : 'h-12 w-12'} aria-hidden="true" />
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="font-display text-lg font-bold uppercase leading-tight tracking-wide text-slate-50">{title}</div>
        <div className="text-xs leading-snug text-slate-300">{hint}</div>
        {children && <div className="flex w-full flex-col gap-2 pt-1">{children}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

function recordLook(rec) {
  switch (rec.kind) {
    case 'text': return { icon: Type, name: rec.mediaType === 'text/vcard' ? 'Contact card' : 'Text', ...(rec.mediaType === 'text/vcard' ? { icon: Contact } : {}) };
    case 'uri': {
      const u = rec.uri || '';
      if (u.startsWith('tel:')) return { icon: Phone, name: 'Phone number' };
      if (u.startsWith('mailto:')) return { icon: Mail, name: 'Email' };
      if (u.startsWith('sms:')) return { icon: MessageSquare, name: 'SMS' };
      if (u.startsWith('geo:')) return { icon: MapPin, name: 'Location' };
      return { icon: Link2, name: 'Link' };
    }
    case 'wsc': return { icon: Wifi, name: 'Wi-Fi network' };
    case 'json': return { icon: Braces, name: 'JSON' };
    case 'android-app': return { icon: AppWindow, name: 'App launch' };
    case 'smart-poster': return { icon: Newspaper, name: 'Smart poster' };
    case 'external': return { icon: FileQuestion, name: 'External type' };
    case 'empty': return { icon: FileQuestion, name: 'Empty' };
    default: return { icon: FileQuestion, name: 'Data' };
  }
}

function Pairs({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className="break-all font-mono text-slate-100">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function RecordBody({ rec, revealed }) {
  switch (rec.kind) {
    case 'text':
      return (
        <>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-100">{rec.text || '(empty text)'}</pre>
          {rec.note && <div className="text-xs text-amber-300">{rec.note}</div>}
        </>
      );
    case 'uri':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 break-all font-mono text-sm text-slate-50">{rec.uri}</span>
          <CopyButton text={rec.uri} />
        </div>
      );
    case 'json':
      return <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-slate-100">{rec.text}</pre>;
    case 'wsc': {
      const w = rec.wsc;
      const key = !w.networkKey ? '(none)' : revealed ? w.networkKey : '\u2022'.repeat(8);
      return <Pairs rows={[['SSID', w.ssid], ['Auth', w.authName], ['Encryption', w.encryptionName], ['Network key', key]]} />;
    }
    case 'android-app':
      return <Pairs rows={[['Package', rec.pkg]]} />;
    case 'external':
      return <Pairs rows={[['External type', rec.externalType]]} />;
    case 'empty':
      return <div className="text-xs text-slate-300">Empty record (TNF 0)</div>;
    default:
      return <div className="text-xs text-slate-300">{rec.note || 'No decoder for this type. The payload is shown as raw bytes.'}</div>;
  }
}

/** One NDEF record: number, type, decoded content and raw bytes. */
export function RecordRow({ rec, index, openRaw = false, nested = false }) {
  const a = useAccent();
  const [revealed, setRevealed] = useState(false);
  const [raw, setRaw] = useState(openRaw);
  const look = recordLook(rec);
  const Icon = look.icon;
  const secret = rec.kind !== 'smart-poster' && hasSecret(rec);
  const badges = [rec.recordType, rec.mediaType, rec.lang && `lang ${rec.lang}`, rec.kind === 'text' && rec.encoding, rec.id && `id ${rec.id}`]
    .filter(Boolean);
  const download = () => downloadBlob(`nfc-record-${index + 1}.bin`, new Blob([hexToBytes(rec.hex || '')], { type: rec.mediaType || 'application/octet-stream' }));
  return (
    <li data-record className={`flex gap-2.5 border-b border-slate-800 px-3 py-2.5 last:border-b-0 ${nested ? 'bg-slate-900/50' : ''}`}>
      <div className="flex shrink-0 flex-col items-center gap-1">
        <span className={`flex h-8 w-8 items-center justify-center rounded-md border ${a.border} ${a.bg} ${a.text}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="font-mono text-[11px] text-slate-400">#{index + 1}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-50">{look.name}</span>
          <span className="min-w-0 break-all font-mono text-[11px] text-slate-400">{badges.join(' · ')}</span>
          <span className="ml-auto whitespace-nowrap font-mono text-xs text-slate-300">{rec.size} B</span>
        </div>
        {rec.kind === 'smart-poster' ? (
          <ul className="overflow-hidden rounded-md border border-slate-800">
            {rec.records.map((r, i) => <RecordRow key={i} rec={r} index={i} nested />)}
          </ul>
        ) : <RecordBody rec={rec} revealed={revealed} />}
        {rec.kind !== 'smart-poster' && rec.size > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-expanded={raw} onClick={() => setRaw((v) => !v)} className="text-xs font-bold text-emerald-300 hover:text-emerald-200">
              {raw ? 'Hide' : 'Show'} raw bytes
            </button>
            {secret && (
              <button type="button" onClick={() => setRevealed((v) => !v)} className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200">
                {revealed ? <EyeOff size={12} /> : <Eye size={12} />} {revealed ? 'Hide password' : 'Show password'}
              </button>
            )}
            {(rec.kind === 'binary' || rec.kind === 'unknown' || rec.kind === 'external') && (
              <button type="button" onClick={download} disabled={secret && !revealed} className="inline-flex items-center gap-1 text-xs font-bold text-slate-200 hover:text-slate-50 disabled:opacity-40">
                <Download size={12} /> Download payload
              </button>
            )}
          </div>
        )}
        {raw && rec.kind !== 'smart-poster' && rec.size > 0 && <HexDump hex={revealed ? rec.hex : safeHex(rec)} label={`Record ${index + 1} payload bytes`} />}
      </div>
    </li>
  );
}

/** `idKey` keeps a revealed password from carrying over to the next tag shown. */
export function RecordList({ records, idKey = '', openFirst = false }) {
  return (
    <ul className="min-w-0">
      {records.map((r, i) => <RecordRow key={`${idKey}-${i}`} rec={r} index={i} openRaw={openFirst && i === 0} />)}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Tag card and history
// ---------------------------------------------------------------------------

export function TagCard({ tag, sample }) {
  const a = useAccent();
  const stats = [['Records', tag.records.length], [tag.sizeLabel || 'NDEF size', `${tag.size} B`], ['Read at', new Date(tag.at).toLocaleTimeString()]];
  return (
    <section data-tag-card aria-label="Tag" className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-cyber-card">
      <header className={`border-b border-slate-800 px-3 py-2.5 ${a.bg}`}>
        <div className={HEAD}>{sample ? 'Example tag · serial number' : 'Tag serial number'}</div>
        <div className={`break-all font-mono text-xl font-bold ${a.text}`}>{tag.serialNumber || 'not provided by the browser'}</div>
        <dl className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1">
          {stats.map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-1.5">
              <dt className="text-xs text-slate-300">{k}</dt>
              <dd className="font-mono text-sm font-bold text-slate-50">{v}</dd>
            </div>
          ))}
        </dl>
      </header>
      {tag.records.length === 0
        ? <div className="px-3 py-4 text-xs text-slate-300">The tag holds no NDEF records.</div>
        : <RecordList records={tag.records} idKey={tag.id} openFirst />}
    </section>
  );
}

export function HistoryList({ history, shownId, onSelect, onExport, onClear }) {
  const a = useAccent();
  return (
    <section aria-label="Scan history" className="min-w-0 rounded-xl border border-slate-800 bg-cyber-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5">
        <h3 className={HEAD}>Scan history ({history.length})</h3>
        <div className="flex gap-1.5">
          <button type="button" onClick={onExport} disabled={!history.length} className={BTN} title="Save the history as JSON. Wi-Fi passwords are left out."><Download size={12} /> JSON</button>
          <button type="button" onClick={onClear} disabled={!history.length} className={BTN}>Clear</button>
        </div>
      </header>
      {!history.length && <div className="px-3 py-3 text-xs text-slate-400">Each tag you read is listed here.</div>}
      <ul className="max-h-72 overflow-auto">
        {history.map((h) => (
          <li key={h.id} className="border-b border-slate-800 last:border-b-0">
            <button
              type="button"
              aria-pressed={h.id === shownId}
              onClick={() => onSelect(h.id)}
              className={`block w-full px-3 py-1.5 text-left font-mono text-xs ${h.id === shownId ? a.bg : 'hover:bg-slate-800/60'}`}
            >
              <span className="flex justify-between gap-2 text-slate-100">
                <span className="truncate">{h.serialNumber || 'no serial'}</span>
                <span className="shrink-0 text-slate-400">{new Date(h.at).toLocaleTimeString()}</span>
              </span>
              <span className="block truncate text-slate-300">{h.records.map((r) => r.recordType).join(', ') || 'no records'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

const KIND_ICON = { text: Type, url: Link2, wifi: Wifi, vcard: Contact, phone: Phone, email: Mail, sms: MessageSquare, geo: MapPin, json: Braces, android: AppWindow, 'raw-mime': FileQuestion, 'raw-external': FileQuestion };

// One entry per input field: key (spec field), label, input type, default value, optional placeholder/options.
const FIELD_DEFS = {
  text: [
    { key: 'text', label: 'Text', type: 'textarea', def: 'Hello from Web NFC' },
    { key: 'lang', label: 'Language (BCP-47)', type: 'text', def: 'en', ph: 'en' },
  ],
  url: [{ key: 'uri', label: 'URL (absolute)', type: 'text', def: 'https://example.com', ph: 'https://example.com', wide: true }],
  wifi: [
    { key: 'ssid', label: 'SSID (network name)', type: 'text', def: '' },
    { key: 'key', label: 'Passphrase (8-63; blank if open)', type: 'password', def: '' },
    { key: 'auth', label: 'Auth type', type: 'select', options: Object.keys(WSC_AUTH), def: 'wpa2' },
    { key: 'encryption', label: 'Encryption', type: 'select', options: Object.keys(WSC_ENC), def: 'aes' },
  ],
  vcard: [
    { key: 'name', label: 'Name', type: 'text', def: '' },
    { key: 'org', label: 'Organization', type: 'text', def: '' },
    { key: 'title', label: 'Title', type: 'text', def: '' },
    { key: 'phone', label: 'Phone', type: 'tel', def: '' },
    { key: 'email', label: 'Email', type: 'text', def: '' },
    { key: 'vurl', label: 'Website', type: 'text', def: '' },
  ],
  phone: [{ key: 'number', label: 'Phone number', type: 'tel', def: '', ph: '+1 555 0100', wide: true }],
  email: [
    { key: 'to', label: 'To', type: 'text', def: '', ph: 'name@example.com' },
    { key: 'subject', label: 'Subject (optional)', type: 'text', def: '' },
    { key: 'body', label: 'Message (optional)', type: 'textarea', def: '' },
  ],
  sms: [
    { key: 'number', label: 'Phone number', type: 'tel', def: '', ph: '+1 555 0100' },
    { key: 'body', label: 'Message (optional)', type: 'textarea', def: '' },
  ],
  geo: [
    { key: 'lat', label: 'Latitude', type: 'text', def: '', ph: '32.2988' },
    { key: 'lon', label: 'Longitude', type: 'text', def: '', ph: '-90.1848' },
  ],
  json: [{ key: 'text', label: 'JSON text', type: 'textarea', def: '{"hello":"world"}' }],
  android: [{ key: 'pkg', label: 'Android package name', type: 'text', def: 'com.example.app', ph: 'com.example.app', wide: true }],
  'raw-mime': [
    { key: 'mediaType', label: 'MIME type', type: 'text', def: 'application/x-test', ph: 'application/x-test', wide: true },
    { key: 'hex', label: 'Payload (hex)', type: 'textarea', def: '01 02 03' },
  ],
  'raw-external': [
    { key: 'type', label: 'External type (domain:name)', type: 'text', def: 'example.com:thing', ph: 'example.com:thing', wide: true },
    { key: 'hex', label: 'Payload (hex)', type: 'textarea', def: '01 02 03' },
  ],
};

export function defaultFields(kind) {
  const f = {};
  for (const d of FIELD_DEFS[kind] || []) f[d.key] = d.def;
  return f;
}

/** Converts a composer entry into the spec shape used by webNfc.js. */
export function toSpec(entry) {
  const f = entry.f;
  if (entry.kind === 'vcard') {
    return { kind: 'vcard', fields: { name: f.name, org: f.org, title: f.title, phone: f.phone, email: f.email, url: f.vurl } };
  }
  return { kind: entry.kind, ...f };
}

let nextEntry = 0;
export const newEntry = (kind, fields) => ({ id: `r${++nextEntry}`, kind, f: { ...defaultFields(kind), ...fields } });

export function ComposerRow({ entry, index, count, size, error, onChange, onRemove, onMove }) {
  const a = useAccent();
  const [showKey, setShowKey] = useState(false);
  const Icon = KIND_ICON[entry.kind] || FileQuestion;
  const setField = (key, value) => onChange({ ...entry, f: { ...entry.f, [key]: value } });
  const move = 'rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-slate-50 disabled:opacity-30';
  return (
    <li data-composer-row className="space-y-2 border-b border-slate-800 px-3 py-2.5 last:border-b-0">
      <div className="flex items-center gap-2">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${a.border} ${a.bg} ${a.text}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
        <span className="font-mono text-xs text-slate-400">#{index + 1}</span>
        <select
          value={entry.kind}
          aria-label={`Record ${index + 1} type`}
          onChange={(e) => onChange({ id: entry.id, kind: e.target.value, f: defaultFields(e.target.value) })}
          className={`${FIELD} min-w-0 max-w-[12rem] font-bold`}
        >
          {COMPOSER_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        {size != null && <span className="whitespace-nowrap font-mono text-xs text-slate-300">{size} B</span>}
        <span className="ml-auto flex">
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move record up" className={move}><ArrowUp size={14} /></button>
          <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move record down" className={move}><ArrowDown size={14} /></button>
          <button type="button" onClick={onRemove} aria-label="Remove record" className={move}><X size={14} /></button>
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
        {(FIELD_DEFS[entry.kind] || []).map((d) => (
          <label key={d.key} className={`block min-w-0 text-xs text-slate-300 ${d.type === 'textarea' || d.wide ? '@sm:col-span-2' : ''}`}>
            {d.label}
            {d.type === 'textarea' && (
              <textarea rows={2} value={entry.f[d.key] ?? ''} onChange={(e) => setField(d.key, e.target.value)} className={`${FIELD} mt-0.5`} spellCheck={false} />
            )}
            {d.type === 'select' && (
              <select value={entry.f[d.key] ?? ''} onChange={(e) => setField(d.key, e.target.value)} className={`${FIELD} mt-0.5`}>
                {d.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {(d.type === 'text' || d.type === 'tel') && (
              <input type={d.type} value={entry.f[d.key] ?? ''} placeholder={d.ph || ''} onChange={(e) => setField(d.key, e.target.value)} className={`${FIELD} mt-0.5`} spellCheck={false} autoComplete="off" />
            )}
            {d.type === 'password' && (
              <span className="mt-0.5 flex gap-1">
                <input type={showKey ? 'text' : 'password'} value={entry.f[d.key] ?? ''} onChange={(e) => setField(d.key, e.target.value)} className={FIELD} spellCheck={false} autoComplete="new-password" />
                <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? 'Hide passphrase' : 'Show passphrase'} className={BTN}>
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </span>
            )}
          </label>
        ))}
      </div>
      {error && <div className="text-xs text-amber-300">{error}</div>}
    </li>
  );
}

const QUICK_ADD = [['text', 'Text'], ['url', 'URL'], ['wifi', 'Wi-Fi'], ['vcard', 'Contact'], ['android', 'App'], ['phone', 'Phone'], ['email', 'Email'], ['sms', 'SMS'], ['geo', 'Location']];

export function AddRecordBar({ onAdd }) {
  return (
    <div role="group" aria-label="Add a record" className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 bg-slate-950/60 px-3 py-2">
      <span className={`${HEAD} mr-1`}>Add record</span>
      {QUICK_ADD.map(([kind, label]) => (
        <button key={kind} type="button" onClick={() => onAdd(kind)} className={BTN}><Plus size={12} /> {label}</button>
      ))}
    </div>
  );
}

/** Message size against the chosen tag's NDEF capacity. */
export function CapacityMeter({ cap, onTag }) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
        <span className={HEAD}>Target tag</span>
        <select value={cap.tag.id} onChange={(e) => onTag(e.target.value)} aria-label="Target tag type" className={`${FIELD} w-auto`}>
          {TAG_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.max} B)</option>)}
        </select>
      </label>
      <div className="flex items-baseline gap-2 font-mono">
        <span className={`text-4xl font-bold tabular-nums leading-none ${cap.fits ? 'text-emerald-300' : 'text-rose-300'}`}>{cap.size}</span>
        <span className="text-xs text-slate-300">of {cap.max} bytes</span>
      </div>
      <div role="meter" aria-label="Tag capacity used" aria-valuemin={0} aria-valuemax={cap.max} aria-valuenow={cap.size} className="h-3 overflow-hidden rounded-full border border-slate-700 bg-slate-950">
        <div className={`h-full ${cap.fits ? 'bg-emerald-400' : 'bg-rose-400'}`} style={{ width: `${cap.percent}%` }} />
      </div>
      <div className={`text-xs ${cap.fits ? 'text-slate-300' : 'text-rose-300'}`}>
        {!cap.size && 'Nothing to write yet.'}
        {cap.size > 0 && cap.fits && `${cap.free} bytes free. Smallest common tag that fits: ${cap.smallest.label}.`}
        {!cap.fits && (cap.smallest ? `${-cap.free} bytes too big for ${cap.tag.label}. Use ${cap.smallest.label} or larger.` : 'Too big for any common NTAG. Remove or shorten records.')}
      </div>
    </div>
  );
}
