import React, { useState } from 'react';
import { Copy, ExternalLink, X } from 'lucide-react';

// Views of the CT Search report (utils/crtsh.js buildReport).

const day = (s) => (s ? s.slice(0, 10) : '--');
const PAGE = 500;

export function Badge({ tone, children, title }) {
  const tones = {
    bad: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
    warn: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
    note: 'border-teal-500/50 bg-teal-500/10 text-teal-300',
  };
  return <span title={title} className={`whitespace-nowrap rounded-sm border px-1 text-[10px] font-bold uppercase ${tones[tone]}`}>{children}</span>;
}

export function Flags({ item, expected }) {
  const issuers = item.issuers || [item.issuer];
  const wildcard = item.wildcard ?? item.names?.some((n) => n.startsWith('*.'));
  return (
    <span className="inline-flex flex-wrap gap-1">
      {item.expired && <Badge tone="bad">expired</Badge>}
      {!item.expired && item.daysLeft != null && item.daysLeft <= 30 && <Badge tone="warn">expires in {item.daysLeft}d</Badge>}
      {wildcard && <Badge tone="note" title="Appears as a wildcard name">wildcard</Badge>}
      {expected.size > 0 && issuers.some((i) => !expected.has(i)) && <Badge tone="bad" title="Issued by a CA you did not tick as expected">unexpected CA</Badge>}
    </span>
  );
}

/** One ruled line of figures. */
export function SummaryStrip({ report }) {
  const items = [
    ['Certificates', report.certs.length, `${report.rowCount} log record(s)`],
    ['Unique names', report.names.length, `${report.names.filter((n) => n.wildcard).length} wildcard`],
    ['Issuers', report.issuers.length, report.issuers[0] ? `top: ${report.issuers[0].issuer}` : ''],
    ['Expired names', report.names.filter((n) => n.expired).length, `${report.names.filter((n) => matchExpiring(n)).length} expire within 30 d`],
  ];
  return (
    <dl data-testid="ct-summary" className="grid shrink-0 grid-cols-2 border-y border-slate-700 bg-slate-950/70 @[900px]:grid-cols-5">
      {items.map(([label, value, hint]) => (
        <div key={label} className="min-w-0 border-b border-r border-slate-800 px-3 py-1 @[900px]:border-b-0">
          <dt className="text-xs font-bold uppercase tracking-wider text-slate-300">{label}</dt>
          <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="font-display text-3xl font-bold tabular-nums leading-tight text-teal-300">{value}</span>
            <span className="truncate text-xs text-slate-300" title={hint}>{hint}</span>
          </dd>
        </div>
      ))}
      <div className="col-span-2 min-w-0 px-3 py-1 @[900px]:col-span-1">
        <dt className="text-xs font-bold uppercase tracking-wider text-slate-300">Issued between</dt>
        <dd className="pt-1 text-sm font-bold tabular-nums text-slate-100">{day(report.range.from)} <span className="text-teal-300">to</span> {day(report.range.to)}</dd>
      </div>
    </dl>
  );
}
const matchExpiring = (n) => !n.expired && n.daysLeft != null && n.daysLeft <= 30;

const MAX_MONTHS = 96;

/** Certificates issued per month (by not-before date). Click a bar to filter the tables. */
export function Timeline({ timeline, month, onMonth, expected }) {
  const shown = timeline.slice(-MAX_MONTHS);
  const max = Math.max(1, ...shown.map((m) => m.issuers.length));
  return (
    <figure data-testid="ct-timeline" className="shrink-0">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="font-bold uppercase tracking-wider text-slate-300">Certificates issued per month</span>
        <span className="text-slate-300">
          {timeline.length > MAX_MONTHS && `latest ${MAX_MONTHS} of ${timeline.length} months, `}peak {max}
          {expected.size > 0 && <>, <span className="text-rose-300">red = unexpected CA</span></>}
        </span>
      </figcaption>
      <div className="mt-1 flex h-16 items-stretch gap-px border-b border-slate-600">
        {shown.map((m) => {
          const bad = expected.size ? m.issuers.filter((i) => !expected.has(i)).length : 0;
          const label = `${m.month}: ${m.issuers.length} certificate(s)`;
          return (
            <button key={m.month} type="button" aria-label={label} title={label} aria-pressed={month === m.month}
              onClick={() => onMonth(month === m.month ? '' : m.month)}
              className={`flex min-w-0 flex-1 flex-col justify-end hover:bg-slate-800/70 ${month === m.month ? 'bg-teal-500/20' : ''}`}>
              {bad > 0 && <span className="block w-full bg-rose-400" style={{ height: `${(bad / max) * 100}%` }} />}
              <span className={`block w-full ${month && month !== m.month ? 'bg-teal-500/40' : 'bg-teal-400'}`} style={{ height: `${((m.issuers.length - bad) / max) * 100}%` }} />
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-xs tabular-nums text-slate-300">
        <span>{shown[0]?.month}</span>
        {shown.length > 2 && <span>{shown[Math.floor((shown.length - 1) / 2)].month}</span>}
        <span>{shown.at(-1)?.month}</span>
      </div>
    </figure>
  );
}

const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-600 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wide text-slate-300';

/** Sticky-header table; `cls` hides a column in narrow windows. */
function Grid({ testId, columns, rows, rowKey, selected, onSelect, empty }) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <div className="max-h-[52vh] min-h-[9rem] shrink-0 overflow-auto border border-slate-800 bg-slate-950/80">
      <table data-testid={testId} className="w-full border-collapse text-xs text-slate-100">
        <thead>
          <tr>{columns.map((c) => <th key={c.label} scope="col" className={`${TH} ${c.cls || ''}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((row) => {
            const key = row[rowKey];
            return (
              <tr key={key} tabIndex={onSelect ? 0 : undefined} aria-selected={onSelect ? selected === key : undefined}
                onClick={onSelect ? () => onSelect(row) : undefined}
                onKeyDown={onSelect ? (e) => { if (e.key === 'Enter') onSelect(row); } : undefined}
                className={`border-b border-slate-800/70 ${onSelect ? 'cursor-pointer' : ''} ${selected === key ? 'bg-teal-500/15' : 'even:bg-slate-900/50 hover:bg-slate-800/70'}`}>
                {columns.map((c) => <td key={c.label} className={`px-2 py-1 align-top ${c.cls || ''}`}>{c.render(row)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-3 py-6 text-center text-slate-300">{empty}</p>}
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)} className="w-full py-1 text-xs font-bold text-teal-300 hover:bg-slate-900">
          Show {Math.min(PAGE, rows.length - limit)} more of {rows.length - limit} hidden rows
        </button>
      )}
    </div>
  );
}

export function NamesTable({ rows, selected, onSelect, expected }) {
  return (
    <Grid testId="ct-names" rows={rows} rowKey="host" selected={selected} onSelect={onSelect} empty="No names match the filters."
      columns={[
        { label: 'Hostname', render: (n) => (
          <>
            <span className="break-all font-bold">{n.host}</span>
            <span className="mt-0.5 block @[760px]:hidden"><Flags item={n} expected={expected} /></span>
          </>
        ) },
        { label: 'First seen', cls: 'hidden whitespace-nowrap tabular-nums @[640px]:table-cell', render: (n) => day(n.firstSeen) },
        { label: 'Last seen', cls: 'whitespace-nowrap tabular-nums', render: (n) => day(n.lastSeen) },
        { label: 'Issuer (latest)', cls: 'hidden @[480px]:table-cell', render: (n) => n.issuer },
        { label: 'Certs', cls: 'hidden tabular-nums @[900px]:table-cell', render: (n) => n.certCount },
        { label: 'Flags', cls: 'hidden @[760px]:table-cell', render: (n) => <Flags item={n} expected={expected} /> },
      ]} />
  );
}

export function CertTable({ rows, selected, onSelect, expected }) {
  return (
    <Grid testId="ct-certs" rows={rows} rowKey="key" selected={selected} onSelect={onSelect} empty="No certificates match the filters."
      columns={[
        { label: 'Common name', render: (c) => (
          <>
            <span className="break-all font-bold">{c.commonName || c.names[0]}</span>
            <span className="mt-0.5 block @[1000px]:hidden"><Flags item={c} expected={expected} /></span>
          </>
        ) },
        { label: 'Issuer', cls: 'hidden @[480px]:table-cell', render: (c) => c.issuer },
        { label: 'Not before', cls: 'hidden whitespace-nowrap tabular-nums @[640px]:table-cell', render: (c) => day(c.notBefore) },
        { label: 'Not after', cls: 'whitespace-nowrap tabular-nums', render: (c) => <span className={c.expired ? 'text-rose-300' : ''}>{day(c.notAfter)}</span> },
        { label: 'SANs', cls: 'hidden tabular-nums @[720px]:table-cell', render: (c) => c.sanCount },
        { label: 'Serial', cls: 'hidden max-w-[10rem] truncate text-slate-300 @[900px]:table-cell', render: (c) => <span title={c.serial}>{c.serial || '--'}</span> },
        { label: 'Flags', cls: 'hidden @[1000px]:table-cell', render: (c) => <Flags item={c} expected={expected} /> },
      ]} />
  );
}

export function IssuerTable({ rows, expected, onToggle, onShow }) {
  return (
    <Grid testId="ct-issuers" rows={rows} rowKey="issuer" empty="No issuers."
      columns={[
        { label: 'Expected', render: (i) => <input type="checkbox" className="h-4 w-4 accent-teal-500" aria-label={`Expect ${i.issuer}`} checked={expected.has(i.issuer)} onChange={() => onToggle(i.issuer)} /> },
        { label: 'Issuer', render: (i) => (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="font-bold">{i.issuer}</span>
            {expected.size > 0 && !expected.has(i.issuer) && <Badge tone="bad">unexpected</Badge>}
          </span>
        ) },
        { label: 'Certs', cls: 'tabular-nums', render: (i) => i.count },
        { label: 'First issued', cls: 'hidden whitespace-nowrap tabular-nums @[560px]:table-cell', render: (i) => day(i.first) },
        { label: 'Last issued', cls: 'hidden whitespace-nowrap tabular-nums @[560px]:table-cell', render: (i) => day(i.last) },
        { label: '', render: (i) => <button type="button" onClick={() => onShow(i.issuer)} className="whitespace-nowrap font-bold text-teal-300 underline">show certs</button> },
      ]} />
  );
}

/** The selected certificate. `links` is false for example data, whose ids are not on crt.sh. */
export function CertDetail({ cert, host, others, onSelect, onClose, links, expected }) {
  const fields = [
    ['Issuer', cert.issuerName || cert.issuer],
    ['Serial', cert.serial || '--'],
    ['Not before', day(cert.notBefore)],
    ['Not after', `${day(cert.notAfter)}${cert.daysLeft == null ? '' : cert.expired ? ' (expired)' : ` (${cert.daysLeft} days left)`}`],
    ['Logged', cert.loggedAt ? cert.loggedAt.slice(0, 16).replace('T', ' ') + ' UTC' : '--'],
    ['Log records', cert.entries],
  ];
  return (
    <aside data-testid="ct-detail" className="min-w-0 self-start border border-teal-500/40 bg-slate-950/90">
      <header className="flex items-start justify-between gap-2 border-b border-slate-800 bg-teal-500/10 px-2.5 py-1.5">
        <div className="min-w-0">
          <h3 className="break-all text-sm font-bold text-slate-50">{host || cert.commonName || cert.names[0]}</h3>
          <Flags item={cert} expected={expected} />
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="text-slate-300 hover:text-slate-50"><X className="h-4 w-4" /></button>
      </header>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-2.5 py-2">
        {fields.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-slate-300">{k}</dt>
            <dd className="break-words text-slate-100">{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <div className="border-t border-slate-800 px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold uppercase tracking-wide text-slate-300">Names on this certificate ({cert.sanCount})</h4>
          <button type="button" title="Copy the names" aria-label="Copy the names" onClick={() => navigator.clipboard?.writeText(cert.names.join('\n'))?.catch(() => {})} className="text-teal-300"><Copy className="h-3.5 w-3.5" /></button>
        </div>
        <ul className="mt-1 max-h-32 overflow-auto">
          {cert.names.map((n) => <li key={n} className="break-all text-slate-100">{n}</li>)}
        </ul>
      </div>
      {others.length > 0 && (
        <div className="border-t border-slate-800 px-2.5 py-2">
          <h4 className="font-bold uppercase tracking-wide text-slate-300">Other certificates for this name</h4>
          <ul className="mt-1 max-h-32 overflow-auto">
            {others.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={() => onSelect(c.key)} className="w-full text-left tabular-nums text-slate-100 hover:text-teal-300">{day(c.notBefore)} to {day(c.notAfter)} · {c.issuer}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="border-t border-slate-800 px-2.5 py-2">
        {links && cert.certId != null ? (
          <a href={`https://crt.sh/?id=${encodeURIComponent(cert.certId)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-teal-300 underline">
            Open record {cert.certId} on crt.sh <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : (
          <span className="text-slate-300">No crt.sh link: {links ? 'the record has no id' : 'this is example data'}.</span>
        )}
      </div>
    </aside>
  );
}
