import React, { useState } from 'react';
import { ShieldCheck, Cookie, Link2, Fingerprint, ArrowDownToLine, ExternalLink, Upload, GitCompare, TriangleAlert, FileText } from 'lucide-react';
import { EmptyState, DataTable, Chip } from '../../common/product';
import { HEADER_INFO, TECH_NOTES, TECH_HINT, STATUS_WORD, cookieFix } from '../../../utils/webAnalyzerReport.js';

// Report sections of the Web Analyzer.

export const TONE = {
  good: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  warn: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  bad: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
  absent: 'border-orange-500/50 bg-orange-500/10 text-orange-300',
  hidden: 'border-slate-600 bg-slate-800 text-slate-300',
};
const SEV = { High: TONE.bad, Medium: TONE.absent, Low: TONE.warn, Info: TONE.hidden };
export const statusTone = (s) => (typeof s !== 'number' ? 'text-slate-300' : s >= 400 ? 'text-rose-300' : s >= 300 ? 'text-amber-300' : 'text-emerald-300');

export function Badge({ tone, children }) {
  return <span className={`inline-block min-w-[4.5rem] rounded border px-1.5 py-0.5 text-center text-[11px] font-bold tracking-wider ${tone}`}>{children}</span>;
}

export function Heading({ icon: Icon, children, aside }) {
  return (
    <div className="mb-1 mt-1 flex flex-wrap items-center gap-2 border-b border-slate-700 pb-1">
      {Icon && <Icon size={14} className="text-emerald-300" aria-hidden="true" />}
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{children}</h3>
      {aside && <span className="ml-auto text-xs text-slate-400">{aside}</span>}
    </div>
  );
}

function Url({ href, children }) {
  return /^https?:/i.test(href)
    ? <a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-slate-100 hover:text-emerald-300 hover:underline">{children || href}</a>
    : <span className="break-all text-slate-100">{children || href}</span>;
}

export function HeadersView({ report }) {
  return (
    <div>
      <Heading icon={ShieldCheck} aside="Graded on header values, not only presence">Security headers</Heading>
      <ul className="divide-y divide-slate-800">
        {report.grade.headers.map((h) => {
          const info = HEADER_INFO[h.header];
          return (
            <li key={h.header} data-header={h.header} data-status={h.status} className="grid gap-x-3 gap-y-1 py-2 @md:grid-cols-[5rem_15rem_1fr]">
              <div><Badge tone={TONE[h.status]}>{STATUS_WORD[h.status]}</Badge></div>
              <div className="min-w-0">
                <div className="break-words font-bold text-slate-100">{info.name}</div>
                <div className="text-slate-300">{info.what}</div>
              </div>
              <div className="min-w-0 space-y-1">
                {h.value && <code className="block break-all rounded bg-slate-950 px-2 py-1 text-slate-200">{h.value}</code>}
                <div className="break-words text-slate-200">{h.reason}</div>
                {h.status !== 'good' && h.status !== 'hidden' && (
                  <div className="break-words text-slate-300"><span className="font-bold text-emerald-300">Fix </span><code className="text-slate-200">{info.fix}</code></div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function FindingsView({ report }) {
  return (
    <div>
      <Heading icon={TriangleAlert} aside={report.passive.note}>Passive findings</Heading>
      <ul className="divide-y divide-slate-800">
        {report.passive.alerts.map((a) => (
          <li key={a.desc} className="grid gap-x-3 gap-y-1 py-2 @md:grid-cols-[5rem_6rem_1fr]">
            <div><Badge tone={SEV[a.severity]}>{a.severity}</Badge></div>
            <div className="text-slate-300">{a.cwe ? `CWE-${a.cwe}` : ''}</div>
            <div className="min-w-0 break-words">
              <div className="text-slate-100">{a.desc}</div>
              {a.fix && <div className="text-slate-300"><span className="font-bold text-emerald-300">Fix </span>{a.fix}</div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const Flag = ({ on, label }) => <Badge tone={on ? TONE.good : TONE.bad}>{label || (on ? 'yes' : 'NO')}</Badge>;

export function CookiesView({ report, onPaste }) {
  if (!report.cookies.length) {
    return (
      <EmptyState
        icon={Cookie}
        title={report.cookieNote === 'No cookies were set.' ? 'No cookies' : 'No cookie data'}
        body={report.cookieNote}
        action={<button type="button" onClick={onPaste} className="rounded-md border border-slate-600 px-3 py-1.5 text-xs font-bold uppercase text-slate-100 hover:bg-slate-800">Paste headers instead</button>}
      />
    );
  }
  return (
    <div>
      <Heading icon={Cookie} aside="Cookie values are never exported">Cookies</Heading>
      <DataTable
        rows={report.cookies}
        rowKey={(c, i) => `${c.name}-${i}`}
        columns={[
          { key: 'name', label: 'Name', render: (c) => <span className="break-all font-bold text-slate-100">{c.name}</span> },
          { key: 'secure', label: 'Secure', render: (c) => <Flag on={c.secure} /> },
          { key: 'httpOnly', label: 'HttpOnly', render: (c) => <Flag on={c.httpOnly} /> },
          { key: 'sameSite', label: 'SameSite', render: (c) => <Flag on={!!c.sameSite && !(/^none$/i.test(c.sameSite) && !c.secure)} label={c.sameSite || 'NONE SET'} /> },
          { key: 'scope', label: 'Scope', render: (c) => <span className="text-slate-200">{c.domain || 'host only'} {c.path}</span> },
          { key: 'life', label: 'Lifetime', render: (c) => <span className="text-slate-200">{c.session ? 'session' : c.maxAge ? `${c.maxAge} s` : c.expires}</span> },
        ]}
      />
      <Heading icon={TriangleAlert}>Problems and fixes</Heading>
      {report.cookies.every((c) => c.ok) && <p className="py-2 text-slate-200">Every cookie has Secure, HttpOnly and SameSite.</p>}
      <ul className="divide-y divide-slate-800">
        {report.cookies.flatMap((c, i) => c.warnings.map((w) => (
          <li key={`${i}-${w}`} className="grid gap-x-3 py-1.5 @md:grid-cols-[10rem_1fr_18rem]">
            <span className="break-all font-bold text-slate-100">{c.name}</span>
            <span className="text-slate-200">{w}</span>
            <span className="text-emerald-300">{cookieFix(w)}</span>
          </li>
        )))}
      </ul>
    </div>
  );
}

const FILTERS = [
  ['all', 'All', () => true], ['link', 'Links', (r) => r.type === 'link'], ['script', 'Scripts', (r) => r.type === 'script'],
  ['style', 'Stylesheets', (r) => r.type === 'style'], ['image', 'Images', (r) => r.type === 'image'],
  ['external', 'Third-party', (r) => r.external], ['problem', 'Problems', (r) => r.notes.length > 0],
];

export function ResourcesView({ report }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const test = FILTERS.find(([id]) => id === filter)[2];
  const rows = report.rows.filter((r) => test(r) && r.url.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="space-y-3">
      <div>
        <Heading icon={Link2} aside={`${rows.length} of ${report.rows.length}`}>Links and resources</Heading>
        <div className="flex flex-wrap items-center gap-1 py-1.5">
          {FILTERS.map(([id, label, fn]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded border px-2 py-1 text-xs font-bold ${filter === id ? TONE.good : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
              {label} {report.rows.filter(fn).length}
            </button>
          ))}
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by URL" aria-label="Filter resources by URL" className="ml-auto min-w-[10rem] rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100" />
        </div>
        <DataTable
          dense maxHeight="22rem" rows={rows} rowKey={(r) => `${r.type} ${r.url}`} empty="Nothing matches this filter."
          columns={[
            { key: 'type', label: 'Type', width: '5rem', render: (r) => <span className="text-slate-300">{r.type}</span> },
            { key: 'url', label: 'URL', render: (r) => <Url href={r.url} /> },
            { key: 'origin', label: 'Origin', width: '6rem', render: (r) => <span className={r.external ? 'text-amber-300' : 'text-slate-300'}>{r.external ? 'third' : 'same'}</span> },
            { key: 'notes', label: 'Notes', width: '10rem', render: (r) => <span className="text-rose-300">{r.notes.join(', ')}</span> },
          ]}
        />
      </div>
      <div className="grid gap-3 @lg:grid-cols-2">
        <div className="min-w-0">
          <Heading icon={ExternalLink} aside={`${report.thirdParty.length} host(s)`}>Third-party hosts</Heading>
          <DataTable
            dense rows={report.thirdParty} rowKey="host" empty="Every file comes from the page's own host."
            columns={[
              { key: 'host', label: 'Host', render: (t) => <span className="break-all text-slate-100">{t.host}</span> },
              { key: 'script', label: 'Scripts', align: 'right' },
              { key: 'style', label: 'Styles', align: 'right' },
              { key: 'image', label: 'Images', align: 'right' },
            ]}
          />
        </div>
        <div className="min-w-0">
          <Heading icon={FileText} aside={`${report.forms.length} form(s)`}>Forms</Heading>
          {report.forms.length === 0 && <p className="py-2 text-slate-300">No forms on this page.</p>}
          <ul className="divide-y divide-slate-800">
            {report.forms.map((f, i) => (
              <li key={i} className="py-1.5">
                <div className="break-all"><span className={`font-bold ${f.method === 'POST' ? 'text-amber-300' : 'text-emerald-300'}`}>{f.method}</span> <span className="text-slate-100">{f.action}</span></div>
                <div className="break-words text-slate-300">{f.inputs.map((x) => `${x.name || '(unnamed)'}:${x.type}`).join(' · ') || 'no inputs'}</div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function TechView({ report }) {
  if (!report.tech.length) return <EmptyState icon={Fingerprint} title="No technologies matched" body="Nothing in the headers, markup, cookie names or script URLs matched the signature set." />;
  return (
    <div>
      <Heading icon={Fingerprint} aside="Heuristic: the evidence is what matched">Technologies</Heading>
      <DataTable
        rows={report.tech}
        rowKey="name"
        columns={[
          { key: 'name', label: 'Technology', render: (t) => <span className="font-bold text-slate-100">{t.name}</span> },
          { key: 'category', label: 'Category', render: (t) => <Chip>{t.category}</Chip> },
          { key: 'evidence', label: 'Evidence', render: (t) => <code className="break-all text-slate-200">{t.evidence}</code> },
          { key: 'about', label: 'What it means', render: (t) => <span className="text-slate-300">{TECH_NOTES[t.category]} {TECH_HINT[t.category] || ''}</span> },
        ]}
      />
    </div>
  );
}

export function RedirectsView({ report }) {
  const hidden = !report.redirects && report.mode === 'direct';
  return (
    <div>
      <Heading icon={ArrowDownToLine} aside={`${report.chain.length - 1} redirect(s)`}>Redirect chain</Heading>
      <ol className="space-y-1 py-2">
        {report.chain.map((h) => (
          <li key={h.step} className="flex min-w-0 gap-3 border-l-2 border-emerald-500/40 pl-3">
            <span className="w-5 shrink-0 text-right text-slate-400">{h.step}</span>
            <span className={`w-10 shrink-0 font-bold ${statusTone(h.status)}`}>{h.status ?? '?'}</span>
            <span className="min-w-0">
              <span className="break-all text-slate-100">{h.url}</span>
              {h.note && <span className={`block ${h.tone === 'bad' ? 'text-rose-300' : h.tone === 'warn' ? 'text-amber-300' : 'text-emerald-300'}`}>{h.note}</span>}
            </span>
          </li>
        ))}
      </ol>
      {hidden && <p className="text-slate-300">A direct browser fetch follows redirects without showing the steps between. The bundled proxy reports each hop with its status.</p>}
    </div>
  );
}

export function RawView({ report }) {
  const pairs = (title, obj) => (
    <div className="min-w-0">
      <Heading icon={FileText} aside={`${Object.keys(obj).length}`}>{title}</Heading>
      {Object.keys(obj).length === 0 && <p className="py-2 text-slate-300">None.</p>}
      <dl className="divide-y divide-slate-800">
        {Object.entries(obj).map(([k, v]) => (
          <div key={k} className="grid gap-x-3 py-1 @md:grid-cols-[14rem_1fr]">
            <dt className="break-all font-bold text-emerald-300">{k}</dt>
            <dd className="break-all text-slate-100">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return <div className="space-y-3">{pairs('Response headers', report.headers)}{pairs('Meta tags', report.meta)}</div>;
}

const List = ({ label, items, tone }) => (items.length ? <div className="break-all"><span className={`font-bold ${tone}`}>{label} </span><span className="text-slate-100">{items.join(', ')}</span></div> : null);

export function ChangesView({ diff, error, onFile }) {
  const picker = (
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-600 px-3 py-1.5 text-xs font-bold uppercase text-slate-100 hover:bg-slate-800">
      <Upload size={14} aria-hidden="true" /> Open earlier report (.json)
      <input type="file" accept=".json,application/json" className="sr-only" data-testid="wa-previous" onChange={onFile} />
    </label>
  );
  const problem = error && <div role="alert" className={`rounded border p-2 ${TONE.bad}`}>{error}</div>;
  if (!diff) return <div className="space-y-2">{problem}<EmptyState icon={GitCompare} title="Compare with an earlier run" body="Open a JSON export from before a change to see which headers, cookies, technologies and third-party hosts are different now." action={picker} /></div>;
  const sets = [['Cookies', diff.cookies], ['Technologies', diff.tech], ['Third-party hosts', diff.hosts]];
  return (
    <div className="space-y-3">
      {problem}
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-slate-300">Grade <span className="text-2xl font-bold text-slate-100">{diff.grade[0]}</span> → <span className="text-2xl font-bold text-emerald-300">{diff.grade[1]}</span></div>
        <div className="min-w-0 break-all text-slate-300">against {diff.target} {diff.generatedAt && `from ${diff.generatedAt.slice(0, 10)}`}</div>
        <div className="ml-auto">{picker}</div>
      </div>
      <Heading icon={GitCompare} aside={`${diff.headers.length} changed`}>Header changes</Heading>
      {diff.headers.length === 0 && <p className="text-slate-200">No header changed.</p>}
      <ul className="divide-y divide-slate-800">
        {diff.headers.map((d) => (
          <li key={d.header} className="grid gap-x-3 gap-y-1 py-2 @md:grid-cols-[15rem_12rem_1fr]">
            <span className="font-bold text-slate-100">{HEADER_INFO[d.header]?.name || d.header}</span>
            <span className="flex items-center gap-1"><Badge tone={TONE[d.from?.status] || TONE.hidden}>{STATUS_WORD[d.from?.status] || 'NEW'}</Badge> → <Badge tone={TONE[d.to.status]}>{STATUS_WORD[d.to.status]}</Badge></span>
            <span className="min-w-0 break-all">
              <span className="block text-slate-400">before: {d.from?.value || '(none)'}</span>
              <span className="block text-slate-100">now: {d.to.value || '(none)'}</span>
            </span>
          </li>
        ))}
      </ul>
      {sets.map(([title, s]) => (
        <div key={title}>
          <Heading>{title}</Heading>
          {!s.added.length && !s.removed.length && <p className="py-1 text-slate-300">No change.</p>}
          <List label="Added" items={s.added} tone="text-amber-300" />
          <List label="Removed" items={s.removed} tone="text-emerald-300" />
        </div>
      ))}
    </div>
  );
}
