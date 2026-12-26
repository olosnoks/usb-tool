// Panes of the Certificate Inspector: chain strip, summary, field tree,
// findings and the PEM / report text views.
import React, { useState } from 'react';
import { AlertOctagon, AlertTriangle, ArrowDown, ArrowRight, Check, CheckCircle2, ChevronDown, ChevronRight, Copy, HelpCircle, Info, XCircle } from 'lucide-react';
import { matchHostname } from '../../utils/x509';
import { publicKeyLabel, shortName, validityInfo, roleOf, oidName } from '../../utils/certInspectModel';

export const FIELD = 'w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none';
const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

const TONE = {
  expired: { text: 'text-rose-300', bar: 'bg-rose-400', pill: 'border-rose-500/50 bg-rose-500/10 text-rose-300', dot: 'bg-rose-400' },
  notyet: { text: 'text-rose-300', bar: 'bg-rose-400', pill: 'border-rose-500/50 bg-rose-500/10 text-rose-300', dot: 'bg-rose-400' },
  soon: { text: 'text-amber-300', bar: 'bg-amber-400', pill: 'border-amber-500/50 bg-amber-500/10 text-amber-300', dot: 'bg-amber-400' },
  ok: { text: 'text-emerald-300', bar: 'bg-emerald-400', pill: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300', dot: 'bg-emerald-400' },
};

export function CopyButton({ value, label }) {
  const [state, setState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setState('ok'); } catch { setState('no'); }
    setTimeout(() => setState(''), 1500);
  };
  return (
    <button type="button" onClick={copy} aria-label={`Copy ${label}`} title={`Copy ${label}`} className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300 hover:border-sky-500 hover:text-sky-300">
      {state === 'ok' ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
      {state === 'ok' ? 'Copied' : state === 'no' ? 'Blocked' : 'Copy'}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Chain strip
// ---------------------------------------------------------------------------

function Link({ sig }) {
  const ok = sig?.ok === true;
  const bad = sig?.ok === false;
  const tone = ok ? 'text-emerald-300' : bad ? 'text-rose-300' : 'text-amber-300';
  const Icon = ok ? CheckCircle2 : bad ? XCircle : HelpCircle;
  const text = ok ? 'signature OK' : bad ? 'signature FAILED' : sig ? 'signature unchecked' : 'no issuer';
  return (
    <div data-chain-link className={`flex shrink-0 items-center justify-center gap-1 px-1 @md:w-24 @md:flex-col @md:gap-0 ${tone}`} title={sig?.reason || 'The issuer certificate was not supplied.'}>
      <Icon className="h-3.5 w-3.5" />
      <ArrowRight className="hidden h-4 w-4 @md:block" />
      <ArrowDown className="h-4 w-4 @md:hidden" />
      <span className="text-center text-[11px] font-bold leading-tight">{text}</span>
    </div>
  );
}

function ChainNode({ role, item, entry, selected, onSelect }) {
  const v = validityInfo(item.parsed);
  const tone = TONE[v.state];
  const problems = (entry?.notes || []).filter((n) => n.level !== 'info');
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-chain-node={role}
      className={`min-w-0 flex-1 rounded-md border px-2.5 py-1.5 text-left @md:min-w-[11rem] ${selected ? 'border-sky-400 bg-sky-500/10' : 'border-slate-700 bg-slate-950 hover:border-slate-500'}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className={`${LABEL} ${selected ? 'text-sky-300' : ''}`}>{role}</span>
        <span className="flex items-center gap-1">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${tone.dot}`} />
          <span className={`text-[11px] font-bold ${tone.text}`}>{v.label}</span>
        </span>
      </span>
      <span className="block truncate text-sm font-bold text-slate-100" title={item.parsed.subject}>{shortName(item.parsed.subject)}</span>
      <span className="block truncate text-slate-300">
        {publicKeyLabel(item.parsed.publicKey)} · {item.parsed.signatureAlgorithm}
      </span>
      {problems.length > 0 && <span className={`block truncate ${problems.some((n) => n.level === 'bad') ? 'text-rose-300' : 'text-amber-300'}`} title={problems.map((n) => n.text).join(' ')}>{problems.length === 1 ? problems[0].text : `${problems.length} issues: see Findings`}</span>}
    </button>
  );
}

export function ChainStrip({ items, chainInfo, selected, onSelect }) {
  const { chain, unused, problems, valid } = chainInfo;
  const last = chain[chain.length - 1];
  const headline = valid
    ? `Chain complete and every signature verifies (${chain.length} cert${chain.length === 1 ? '' : 's'}, leaf to root)`
    : items.length === 1 && last.issuerMissing
      ? 'Chain has problems: only one certificate, so the issuer signature cannot be checked'
      : 'Chain has problems';
  return (
    <section aria-label="Certificate chain" className="shrink-0 rounded-md border border-slate-800 bg-slate-900/60 p-2">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`inline-flex items-center gap-1.5 font-bold ${valid ? 'text-emerald-300' : 'text-amber-300'}`}>
          {valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{headline}
        </span>
        <span className="text-slate-400">No trust store is consulted.</span>
      </div>
      <div className="flex flex-col items-stretch gap-1 overflow-x-auto @md:flex-row">
        {chain.map((e, n) => (
          <React.Fragment key={e.index}>
            <ChainNode role={roleOf(chainInfo, e.index)} item={items[e.index]} entry={e} selected={selected === e.index} onSelect={() => onSelect(e.index)} />
            {n < chain.length - 1 && <Link sig={e.sig} />}
          </React.Fragment>
        ))}
        {last.issuerMissing && (
          <>
            <Link sig={null} />
            <div className="min-w-0 flex-1 rounded-md border border-dashed border-amber-500/50 px-2.5 py-1.5 @md:min-w-[11rem]">
              <span className={`${LABEL} text-amber-300`}>issuer not supplied</span>
              <span className="block truncate text-sm font-bold text-slate-200" title={last.parsed.issuer}>{shortName(last.parsed.issuer)}</span>
              <span className="block text-slate-300">Add its certificate to the input.</span>
            </div>
          </>
        )}
      </div>
      {unused.length > 0 && (
        <div className="mt-1.5 flex max-h-20 flex-wrap items-center gap-1.5 overflow-auto">
          <span className="text-slate-300">Not in the leaf&apos;s chain:</span>
          {unused.map((i) => (
            <button key={i} type="button" onClick={() => onSelect(i)} className={`rounded border px-2 py-0.5 ${selected === i ? 'border-sky-400 text-sky-300' : 'border-slate-700 text-slate-200 hover:border-slate-500'}`}>
              cert {i + 1}: {shortName(items[i].parsed.subject)}
            </button>
          ))}
        </div>
      )}
      {problems.length > 0 && items.length > 1 && (
        <ul className="mt-1.5 max-h-20 list-disc overflow-auto pl-4 text-rose-300">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function Item({ label, children }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 border-b border-slate-800/70 py-1">
      <dt className={LABEL}>{label}</dt>
      <dd className="min-w-0 break-words text-slate-100">{children}</dd>
    </div>
  );
}

export function Summary({ item, hostname, onHostname, checkName = true }) {
  const { parsed: p, fps, der } = item;
  const v = p.isCsr ? null : validityInfo(p);
  const tone = v && TONE[v.state];
  const match = checkName && hostname.trim() ? matchHostname(p, hostname) : null;
  const sans = p.subjectAltNames || [];
  const day = (d) => d.toISOString().slice(0, 10);
  return (
    <section aria-label="Summary" className="min-w-0 px-1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={LABEL}>{p.isCsr ? 'Certificate request for' : 'Issued to'}</div>
          <div className="break-all font-display text-2xl font-bold leading-tight text-slate-50">{shortName(p.subject)}</div>
        </div>
        {v && <span data-testid="cert-expiry-lamp" data-state={v.state} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest ${tone.pill}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${tone.dot}`} />{v.label}</span>}
      </div>

      {v && (
        <div className="my-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className={`text-lg font-bold tabular-nums ${tone.text}`}>{v.text}</span>
            <span className="text-slate-300">{p.validityDays} day validity</span>
          </div>
          <div role="progressbar" aria-label="Share of the validity period used" aria-valuenow={Math.round(v.percent)} aria-valuemin={0} aria-valuemax={100} className="my-1 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className={`h-full ${tone.bar}`} style={{ width: `${v.percent}%` }} />
          </div>
          <div className="flex justify-between tabular-nums text-slate-300">
            <span title={p.notBefore.toISOString()}>from {day(p.notBefore)}</span>
            <span title={p.notAfter.toISOString()}>to {day(p.notAfter)}</span>
          </div>
        </div>
      )}

      {!checkName && <p className="my-2 text-slate-300">Hostname checks apply to the leaf certificate. Select it in the chain.</p>}
      <div className={checkName ? 'my-2' : 'hidden'}>
        <input value={hostname} onChange={(e) => onHostname(e.target.value)} aria-label="Hostname to check" placeholder="check hostname or IP against this certificate" spellCheck={false} className={FIELD} />
        {match && (
          <p data-testid="cert-host-result" className={`mt-1 flex items-start gap-1.5 font-bold ${match.match ? 'text-emerald-300' : 'text-rose-300'}`}>
            {match.match ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-px h-3.5 w-3.5 shrink-0" />}
            <span className="break-all">{match.match ? `Match: ${match.matchedName} (${match.via})` : `No match: ${match.reason}`}</span>
          </p>
        )}
      </div>

      <dl>
        <Item label="Subject">{p.subject || '(empty)'}</Item>
        {!p.isCsr && <Item label="Issuer">{p.issuer}{p.selfSigned && <span className="ml-1 text-amber-300">(self-signed)</span>}</Item>}
        <Item label="Names (SAN)">
          {sans.length
            ? <span className="flex flex-wrap gap-1">{sans.map((n) => <span key={n} className="break-all rounded border border-slate-700 bg-slate-950 px-1.5">{n}</span>)}</span>
            : <span className="text-amber-300">none</span>}
        </Item>
        <Item label="Public key">{publicKeyLabel(p.publicKey)}{p.publicKey?.exponent ? ` (e=${p.publicKey.exponent})` : ''}</Item>
        <Item label="Signature">{p.signatureAlgorithm}</Item>
        {!p.isCsr && <Item label="Type">{p.isCA ? `Certificate authority${p.basicConstraints.pathLen != null ? `, pathlen ${p.basicConstraints.pathLen}` : ''}` : 'End entity (not a CA)'} · v{p.version}</Item>}
        {!p.isCsr && <Item label="Serial"><span className="break-all">{p.serial.toUpperCase()}</span></Item>}
        <Item label="DER size">{der.length} bytes</Item>
      </dl>

      <h3 className={`mb-1 mt-3 ${LABEL}`}>Fingerprints</h3>
      <ul className="space-y-1.5">
        {[['SHA-256', fps.sha256], ['SHA-1', fps.sha1], ['SHA-512', fps.sha512], ['MD5', fps.md5], ['SPKI pin (SHA-256, base64)', fps.pin]].map(([label, value]) => (
          <li key={label}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">{label}</span>
              <CopyButton value={value} label={label} />
            </div>
            <div data-fingerprint={label} className="break-all text-slate-100">{value}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Field tree
// ---------------------------------------------------------------------------

const OPEN_BY_DEFAULT = ['validity', 'subject', 'extensions', 'subjectAltName', 'requested extensions'];
const DEPTH_PAD = ['pl-1', 'pl-4', 'pl-8', 'pl-12', 'pl-16'];

const matches = (n, q) => `${n.label} ${n.value} ${n.oid || ''}`.toLowerCase().includes(q);
const prune = (nodes, q) => nodes.flatMap((n) => {
  if (matches(n, q)) return [n];
  const children = prune(n.children || [], q);
  return children.length ? [{ ...n, children }] : [];
});
const everyId = (nodes, out = []) => { nodes.forEach((n) => { if (n.children?.length) { out.push(n.id); everyId(n.children, out); } }); return out; };
const findNode = (nodes, id) => {
  for (const n of nodes) {
    if (n.id === id) return n;
    const hit = findNode(n.children || [], id);
    if (hit) return hit;
  }
  return null;
};

export function FieldTree({ tree, der }) {
  const [open, setOpen] = useState({});
  const [picked, setPicked] = useState(null);
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();
  const nodes = q ? prune(tree, q) : tree;
  const isOpen = (n, depth) => (q ? true : open[n.id] ?? (depth === 0 || OPEN_BY_DEFAULT.includes(n.label)));
  const node = picked ? findNode(tree, picked) : null;

  const rows = [];
  const walk = (list, depth) => list.forEach((n) => {
    const parent = !!n.children?.length;
    const expanded = parent && isOpen(n, depth);
    rows.push(
      <div key={n.id} role="treeitem" aria-expanded={parent ? expanded : undefined} aria-selected={picked === n.id} className={`flex min-w-0 items-start border-b border-slate-800/60 ${picked === n.id ? 'bg-sky-500/15' : 'hover:bg-slate-800/60'} ${DEPTH_PAD[Math.min(depth, 4)]}`}>
        {parent
          ? <button type="button" onClick={() => setOpen((o) => ({ ...o, [n.id]: !expanded }))} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${n.label}`} className="shrink-0 p-1 text-slate-300 hover:text-sky-300">{expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}</button>
          : <span className="w-5 shrink-0" />}
        <button type="button" onClick={() => setPicked(n.id)} className="flex min-w-0 flex-1 gap-2 py-0.5 pr-1 text-left">
          <span className="w-2/5 shrink-0 break-words text-slate-300">
            {n.label}
            {n.critical && <span className="ml-1 rounded border border-amber-500/50 px-1 text-[10px] font-bold uppercase text-amber-300">critical</span>}
          </span>
          <span className="min-w-0 flex-1 truncate text-slate-100">{expanded ? '' : n.value}</span>
        </button>
      </div>,
    );
    if (expanded) walk(n.children, depth + 1);
  });
  walk(nodes, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 p-1.5">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter fields" placeholder="filter fields, values or OIDs" className={`${FIELD} flex-1 basis-40`} />
        <button type="button" onClick={() => setOpen(Object.fromEntries(everyId(tree).map((id) => [id, true])))} className="rounded border border-slate-700 px-2 py-1 text-slate-200 hover:border-sky-500">Expand all</button>
        <button type="button" onClick={() => setOpen(Object.fromEntries(everyId(tree).map((id) => [id, false])))} className="rounded border border-slate-700 px-2 py-1 text-slate-200 hover:border-sky-500">Collapse all</button>
      </div>
      <div role="tree" aria-label="Certificate fields" className="min-h-0 flex-1 overflow-auto">
        {rows.length ? rows : <p className="p-3 text-slate-300">No field matches &quot;{filter}&quot;.</p>}
      </div>
      <div data-testid="cert-field-inspector" className="max-h-44 shrink-0 overflow-auto border-t border-slate-700 bg-slate-950 px-2 py-1.5">
        {node ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sky-300">{node.label}</span>
              <span className="flex items-center gap-2 text-slate-300">
                {node.start != null && <span>offset {node.start}, {node.end - node.start} bytes</span>}
                <CopyButton value={node.value} label="field value" />
              </span>
            </div>
            {node.oid && <div className="text-slate-300">OID <span className="text-slate-100">{node.oid}</span> ({oidName(node.oid)})</div>}
            {node.value && <div className="break-all text-slate-100">{node.value}</div>}
            {node.start != null && (
              <pre className="mt-1 whitespace-pre-wrap break-all text-slate-300">
                {Array.from(der.subarray(node.start, Math.min(node.end, node.start + 256)), (b) => b.toString(16).padStart(2, '0')).join(' ')}
                {node.end - node.start > 256 ? ' …' : ''}
              </pre>
            )}
          </>
        ) : <span className="text-slate-300">Select a field to see its OID, byte offset and raw DER bytes.</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Findings and text
// ---------------------------------------------------------------------------

const LEVEL = {
  bad: { icon: AlertOctagon, tone: 'text-rose-300', word: 'Problem' },
  warn: { icon: AlertTriangle, tone: 'text-amber-300', word: 'Warning' },
  info: { icon: Info, tone: 'text-sky-300', word: 'Note' },
  ok: { icon: CheckCircle2, tone: 'text-emerald-300', word: 'Passed' },
};

export function Findings({ findings }) {
  return (
    <ul className="min-h-0 flex-1 overflow-auto">
      {findings.map((f) => {
        const { icon: Icon, tone, word } = LEVEL[f.level];
        return (
          <li key={f.title + f.detail} data-level={f.level} className="flex gap-2 border-b border-slate-800/70 px-2 py-1.5">
            <span className={`flex w-20 shrink-0 items-start gap-1 font-bold ${tone}`}><Icon className="mt-px h-3.5 w-3.5 shrink-0" />{word}</span>
            <span className="min-w-0">
              <span className="block break-words font-bold text-slate-100">{f.title}</span>
              {f.detail && <span className="block break-words text-slate-300">{f.detail}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function TextView({ text, label }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex justify-end border-b border-slate-800 p-1.5"><CopyButton value={text} label={label} /></div>
      <pre data-testid="cert-text" className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all p-2 text-slate-200">{text}</pre>
    </div>
  );
}
