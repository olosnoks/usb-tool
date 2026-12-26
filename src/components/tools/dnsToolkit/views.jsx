// Views of the DNS Toolkit: records table, posture panels, reverse lookup,
// resolver comparison and dig-style text. Presentation only.
import React from 'react';
import { Copy, Check, Search, ShieldCheck } from 'lucide-react';
import { useAccent } from '../../common/product';
import { classifyTxt } from '../../../utils/mailDns.js';
import { digLines } from '../../../utils/dnsToolkitLookup.js';
import {
  describeSpfTerm, describeDmarc, dkimKeyInfo, parseSoa, describeCaa, describeDnssecRecord,
} from '../../../utils/dnsToolkitPosture.js';

export const FIELD = 'min-h-[30px] rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none';
export const GHOST = 'inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-slate-200 hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40';
const HEAD = 'sticky top-0 z-10 border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';
const TITLE = 'border-b border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300';

const GROUP_ORDER = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'SOA', 'CAA', 'TXT', 'DS', 'DNSKEY'];

const LAMP = {
  pass: ['bg-emerald-400', 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300', 'PASS'],
  warn: ['bg-amber-400', 'border-amber-500/50 bg-amber-500/10 text-amber-300', 'WARN'],
  fail: ['bg-rose-400', 'border-rose-500/50 bg-rose-500/10 text-rose-300', 'FAIL'],
  info: ['bg-slate-400', 'border-slate-600 bg-slate-900 text-slate-300', 'INFO'],
  unknown: ['border border-slate-400', 'border-dashed border-slate-500 text-slate-300', 'N/A'],
};

export function Lamp({ state }) {
  const [dot, pill, word] = LAMP[state] || LAMP.unknown;
  return (
    <span data-lamp={state} className={`inline-flex w-14 shrink-0 items-center justify-center gap-1.5 rounded border px-1 py-0.5 text-[11px] font-bold ${pill}`}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />{word}
    </span>
  );
}

export function CopyIcon({ id, copied, onCopy, text, label }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={() => onCopy(id, text)} className="rounded p-0.5 text-slate-300 hover:bg-slate-800 hover:text-slate-50">
      {copied === id ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

/** Records grouped by type, in dig column order. */
export function RecordsTable({ info, copied, onCopy, onReverse }) {
  const a = useAccent();
  const types = [...new Set(info.records.map((r) => r.type))].sort((x, y) => GROUP_ORDER.indexOf(x) - GROUP_ORDER.indexOf(y));
  const asked = info.types.filter((t) => !types.includes(t));
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-xs" aria-label="DNS records">
        <thead>
          <tr>{['Name', 'TTL', 'Class', 'Type', 'Data', ''].map((h) => <th key={h || 'copy'} scope="col" className={`${HEAD} ${h === 'Class' ? 'hidden @lg:table-cell' : ''}`}>{h}</th>)}</tr>
        </thead>
        {types.map((type) => {
          const rows = info.records.filter((r) => r.type === type);
          return (
            <tbody key={type}>
              <tr className={a.bg}>
                <th colSpan={5} scope="colgroup" className={`px-2 py-0.5 text-left text-[11px] font-bold uppercase tracking-widest ${a.text}`}>{type} <span className="text-slate-300">({rows.length})</span></th>
                <td className="px-1 text-right"><CopyIcon id={`g-${type}`} copied={copied} onCopy={onCopy} text={digLines(rows)} label={`Copy ${type} records as dig output`} /></td>
              </tr>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-slate-800/70 align-top even:bg-slate-900/40 hover:bg-slate-800/60">
                  <td className="min-w-[7rem] break-all px-2 py-0.5 text-slate-200 @lg:whitespace-nowrap @lg:break-normal">{r.name}</td>
                  <td className="px-2 py-0.5 text-right tabular-nums text-slate-300">{r.ttl ?? '-'}</td>
                  <td className="hidden px-2 py-0.5 text-slate-300 @lg:table-cell">{r.cls}</td>
                  <td className={`px-2 py-0.5 font-bold ${a.text}`}>{r.type}</td>
                  <td className="w-full min-w-[8rem] break-all px-2 py-0.5 text-slate-100 @lg:min-w-[12rem]">
                    {r.type === 'TXT' && <span className="mr-1.5 rounded border border-slate-700 px-1 text-[10px] font-bold uppercase text-slate-300">{classifyTxt(r.data)}</span>}
                    {(r.type === 'A' || r.type === 'AAAA') && onReverse
                      ? <button type="button" title={`Reverse lookup ${r.data}`} onClick={() => onReverse(r.data)} className="underline decoration-dotted underline-offset-2 hover:text-sky-300">{r.data}</button>
                      : r.data}
                  </td>
                  <td className="px-1 py-0.5 text-right"><CopyIcon id={`r-${type}-${i}`} copied={copied} onCopy={onCopy} text={digLines([r])} label="Copy as dig output" /></td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
      {asked.length > 0 && !info.nxdomain && <p className="px-2 py-1 text-xs text-slate-300">No records: {asked.join(', ')}</p>}
    </div>
  );
}

/** Compact verdict list beside the records. */
export function PostureRail({ title, rows, onOpen, empty }) {
  return (
    <section className="shrink-0">
      <h3 className={TITLE}>{title}</h3>
      {rows.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-300">{empty}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => onOpen(r.key)} className="flex w-full items-center gap-2 border-b border-slate-800/70 px-2 py-1 text-left hover:bg-slate-800/60">
              <Lamp state={r.state} />
              <span className="w-16 shrink-0 text-xs font-bold text-slate-100">{r.label}</span>
              <span className="min-w-0 truncate text-xs text-slate-300">{r.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pairs({ rows }) {
  return (
    <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs @lg:grid-cols-[minmax(6rem,auto)_minmax(0,auto)_minmax(0,1fr)]">
      {rows.map(([tag, value, meaning], i) => (
        <React.Fragment key={i}>
          <dt className="font-bold text-sky-300">{tag}</dt>
          <dd className="break-all text-slate-100">{value}</dd>
          <dd className="col-span-2 text-slate-300 @lg:col-span-1">{meaning}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

const Raw = ({ children }) => <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-slate-950 px-2 py-1 text-xs text-slate-200">{children}</pre>;

function SpfTree({ node, depth = 0 }) {
  return (
    <div style={{ paddingLeft: depth * 14 }} className="text-xs">
      <span className="font-bold text-slate-100">{node.kind ? `${node.kind}: ` : ''}{node.domain}</span>
      <span className="ml-2 break-all text-slate-300">{node.record || (node.missing ? 'no SPF record' : node.failed ? 'lookup failed' : '')}</span>
      {node.children?.map((c, i) => <SpfTree key={i} node={c} depth={depth + 1} />)}
    </div>
  );
}

function MailDetail({ row, info }) {
  const m = info.mail;
  if (row.key === 'spf' && m.spf) {
    return (
      <>
        <Raw>{m.spf.raw}</Raw>
        <Pairs rows={[...m.spf.mechanisms, ...(m.spf.all ? [`${m.spf.all.qualifier}all`] : [])].map((t, i) => [`term ${i + 1}`, t, describeSpfTerm(t)])} />
        <p className="mt-1 text-xs text-slate-300">DNS lookups (includes expanded): <span className="font-bold text-slate-100">{m.spf.lookups}/10</span>{m.spf.expansion?.voidLookups > 0 && ` · ${m.spf.expansion.voidLookups} void`}</p>
        {m.spf.expansion?.tree && <div className="mt-1 border-l border-slate-700 pl-2"><SpfTree node={m.spf.expansion.tree} /></div>}
      </>
    );
  }
  if (row.key === 'dmarc' && m.dmarc) return <><Raw>{m.dmarc.raw}</Raw><Pairs rows={describeDmarc(m.dmarc)} /></>;
  if (row.key === 'dkim') {
    return m.dkim.map((d) => {
      const k = dkimKeyInfo(d.raw);
      return (
        <div key={d.selector}>
          <Pairs rows={[[d.selector, `${k.type}${k.bits ? ` ${k.bits}-bit` : ''}`, k.revoked ? 'revoked (empty p=)' : k.testing ? 'testing mode (t=y)' : 'public key published']]} />
          <Raw>{d.raw}</Raw>
        </div>
      );
    });
  }
  if (row.key === 'mx' && info.mx.length) {
    const sorted = [...info.mx].sort((x, y) => parseInt(x.data, 10) - parseInt(y.data, 10));
    return <Pairs rows={sorted.map((r) => { const [pref, host] = r.data.split(/\s+/); const ips = m.mxIps.filter((x) => `${x.host}.` === host || x.host === host).map((x) => x.ip); return [`pref ${pref}`, host, ips.join(', ') || 'no IPv4 resolved here']; })} />;
  }
  if (row.key === 'mtasts' && m.mtaSts) {
    const p = m.mtaSts.policy;
    return <><Raw>{m.mtaSts.raw}</Raw>{p && <Pairs rows={[['mode', p.mode, p.mode === 'enforce' ? 'senders must use validated TLS' : 'failures are reported, mail is still delivered'], ['max_age', String(p.maxAge), 'seconds senders cache the policy'], ['mx', p.mx.join(', '), 'hosts allowed to receive']]} />}</>;
  }
  if (row.key === 'tlsrpt' && m.tlsRpt) return <Raw>{m.tlsRpt.raw}</Raw>;
  if (row.key === 'bimi' && m.bimi) return <><Raw>{m.bimi.raw}</Raw><Pairs rows={[['logo', m.bimi.logo || '(none)', 'SVG shown by supporting inboxes'], ['authority', m.bimi.authority || '(none)', 'verified mark certificate']]} /></>;
  if (row.key === 'dnsbl') {
    return (
      <Pairs rows={[
        ...m.dnsbl.map((d) => [d.ip, `${d.zone} → ${d.code}`, `listed (${d.host})`]),
        ...m.dnsblInconclusive.map((d) => [d.ip, `${d.zone}${d.code ? ` → ${d.code}` : ''}`, `inconclusive (${d.reason})`]),
      ]} />
    );
  }
  return null;
}

/** Full mail posture: every check with its verdict, reasons and parsed policy. */
export function MailView({ info, rows }) {
  return (
    <div>
      {rows.map((r) => (
        <article key={r.key} id={`dns-mail-${r.key}`} className="border-b border-slate-800 px-2 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Lamp state={r.state} />
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-100">{r.label}</h4>
            <span className="text-xs text-slate-200">{r.value}</span>
          </div>
          {r.notes.map((n, i) => <p key={i} className={`mt-1 break-words text-xs ${r.state === 'fail' ? 'text-rose-300' : r.state === 'warn' ? 'text-amber-300' : 'text-slate-300'}`}>{n}</p>)}
          <MailDetail row={r} info={info} />
        </article>
      ))}
    </div>
  );
}

/** DNSSEC, CAA, NS and SOA with explanations. */
export function ZoneView({ info, rows }) {
  const soa = info.soa[0] && parseSoa(info.soa[0].data);
  const dnssecRecords = info.records.filter((r) => r.type === 'DS' || r.type === 'DNSKEY');
  return (
    <div>
      {rows.map((r) => (
        <article key={r.key} className="border-b border-slate-800 px-2 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Lamp state={r.state} />
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-100">{r.label}</h4>
            <span className="text-xs text-slate-200">{r.value}</span>
          </div>
          {r.key !== 'caa' && r.notes.map((n, i) => <p key={i} className="mt-1 text-xs text-slate-300">{n}</p>)}
          {r.key === 'dnssec' && dnssecRecords.length > 0 && <Pairs rows={dnssecRecords.map((x) => [x.type, x.data.split(/\s+/).slice(0, 3).join(' '), describeDnssecRecord(x)])} />}
          {r.key === 'caa' && (info.caa.length
            ? <Pairs rows={info.caa.map((x) => ['CAA', x.data, describeCaa(x.data)])} />
            : r.notes.map((n, i) => <p key={i} className="mt-1 text-xs text-slate-300">{n}</p>))}
          {r.key === 'ns' && <Pairs rows={info.ns.map((x, i) => [`ns ${i + 1}`, x.data, `ttl ${x.ttl ?? '-'}`])} />}
        </article>
      ))}
      {soa && (
        <article className="px-2 py-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-100">SOA</h4>
          <Pairs rows={[
            ['primary', soa.mname, 'master name server'], ['contact', soa.contact, 'zone administrator'],
            ['serial', soa.serial, 'zone version'], ['refresh', `${soa.refresh} s`, 'secondaries check for changes'],
            ['retry', `${soa.retry} s`, 'wait after a failed check'], ['expire', `${soa.expire} s`, 'secondaries stop answering after'],
            ['minimum', `${soa.minimum} s`, 'negative-answer cache time'],
          ]} />
        </article>
      )}
    </div>
  );
}

/** A and NS as answered by each resolver side by side. */
export function CompareView({ checks }) {
  return (
    <div>
      {Object.entries(checks).map(([type, c]) => (
        <section key={type}>
          <h4 className={`flex flex-wrap items-center gap-2 ${TITLE}`}>
            <Lamp state={!c.comparable ? 'unknown' : c.agree ? 'pass' : 'warn'} />
            {type} across resolvers: {!c.comparable ? 'not enough answers to compare' : c.agree ? 'all agree' : 'differ'}
          </h4>
          {c.comparable && !c.agree && <p className="px-2 py-1 text-xs text-amber-300">Geo-DNS and load balancing commonly cause this; tampering or a stale cache are also possible.</p>}
          <table className="w-full border-collapse text-xs">
            <thead><tr><th scope="col" className={HEAD}>Resolver</th><th scope="col" className={HEAD}>Answer</th></tr></thead>
            <tbody>
              {c.groups.flatMap((g, gi) => g.resolvers.map((name) => (
                <tr key={name} className="border-b border-slate-800/70 align-top">
                  <td className="whitespace-nowrap px-2 py-1 font-bold text-slate-100">{name}{c.groups.length > 1 && <span className="ml-2 rounded border border-slate-600 px-1 text-[10px] text-slate-300">SET {String.fromCharCode(65 + gi)}</span>}</td>
                  <td className="break-all px-2 py-1 text-slate-200">{g.values.join('  ·  ') || '(empty)'}</td>
                </tr>
              )))}
              {c.failed.map((f) => (
                <tr key={f.resolver} className="border-b border-slate-800/70">
                  <td className="whitespace-nowrap px-2 py-1 font-bold text-slate-100">{f.resolver}</td>
                  <td className="px-2 py-1 text-rose-300">{f.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

export function ReverseView({ ip, onIp, busy, result, error, confirm, onLookup, onConfirm }) {
  const a = useAccent();
  return (
    <div className="p-2">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onLookup(); }}>
        <input aria-label="IP address for reverse lookup" value={ip} onChange={(e) => onIp(e.target.value)} placeholder="IPv4 or IPv6 address" className={`${FIELD} min-w-0 flex-1 basis-56`} />
        <button type="submit" disabled={busy || !ip.trim()} className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-3 text-xs font-bold uppercase tracking-wide disabled:opacity-40 ${a.solid}`}>
          <Search className="h-3.5 w-3.5" /> {busy ? 'Looking up…' : 'Look up PTR'}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
      {!result && !error && <p className="mt-2 text-xs text-slate-300">One PTR query for the address. Click an A or AAAA value in the records table to bring it here.</p>}
      {result && (
        <div className="mt-2">
          <p className="break-all text-xs text-slate-300">Query name <span className="text-slate-100">{result.arpa}</span> · {result.status}</p>
          {result.answers.length === 0 && <p className="mt-1 text-xs text-amber-300">No PTR record for {result.ip}.</p>}
          {result.answers.length > 0 && (
            <>
              <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-slate-950 px-2 py-1 text-xs text-slate-100">{digLines(result.answers)}</pre>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onConfirm} disabled={busy} className={GHOST}><ShieldCheck className="h-3.5 w-3.5" /> Confirm forward</button>
                {confirm && (
                  <span className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
                    <Lamp state={confirm.confirmed ? 'pass' : 'fail'} />
                    {confirm.host} {confirm.confirmed ? `resolves back to ${result.ip}` : `does not resolve back to ${result.ip}`} ({confirm.addresses.join(', ') || 'no address'})
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
