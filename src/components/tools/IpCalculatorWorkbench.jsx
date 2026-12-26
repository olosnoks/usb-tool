import React, { useState } from 'react';
import { Copy, FileDown, FlaskConical, Link2, Minus, Network, Plus, X } from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton, ToolbarSeparator, DataTable, Chip } from '../common/product';
import {
  computeCidr, vlsm, aggregate, rangeToCidrs, cidrRelation, normalizeAddressInput, addressForms,
  specialRangesWithin, splitPlan, prefixForSubnetCount, prefixForSubnetHosts, blockInfo, freeBlocks,
  parseCidrList, coveringSupernet, parseRequirements, ipv4ToStr,
} from '../../utils/ipcalc.js';
import {
  BitView, BlockTable, CopyButton, ErrorLine, FIELD, LABEL, ReadoutSheet, Section, SpaceBar, copyText, formatCount,
} from './IpCalculatorViews';

/**
 * IPv4 / IPv6 subnet planner, fully client-side. One address bar drives the
 * results sheet, the splitter and VLSM; Summarise, Range and Overlap have their
 * own inputs.
 */

const EXAMPLES = ['192.168.1.10/24', '172.16.5.4/20', '100.64.1.1/10', '2001:db8:abcd:12::1/64', '::1/128'];
const TABS = [['calc', 'Results'], ['split', 'Split'], ['vlsm', 'VLSM'], ['aggregate', 'Summarise'], ['contains', 'Overlap'], ['range', 'Range']];
const EXAMPLE = {
  address: '192.168.1.10/24',
  vlsm: 'Office: 100\nServers: 50\nPrinters: 10',
  list: '# branch routes\n10.20.0.0/24\n10.20.1.0/24\n10.20.2.0/25\n10.20.2.128/25\n10.20.3.0/24\n10.20.8.0 255.255.255.0',
  rangeA: '10.0.0.1',
  rangeB: '10.0.0.200',
  netA: '10.0.0.0/16',
  netB: '10.0.5.0/24',
};
const BLANK = { address: '', vlsm: '', list: '', rangeA: '', rangeB: '', netA: '', netB: '' };
const USES_ADDRESS = ['calc', 'split', 'vlsm'];

/** A full "#ip=..." link fragment, as written by "Copy link". */
function addressFromHash() {
  try {
    const m = window.location.hash.match(/^#ip=(.+)$/);
    return m ? decodeURIComponent(m[1]) : '';
  } catch { return ''; }
}

function attempt(fn) {
  try { return { value: fn(), error: '' }; } catch (e) { return { value: null, error: e.message }; }
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name.replace(/[^\w.-]+/g, '_');
  a.click();
  URL.revokeObjectURL(a.href);
}

const csv = (rows) => rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
const toJson = (data) => JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
const markdownTable = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

/** Label / value rows of the results sheet, used for display and every export. */
function reportRows(r) {
  return [
    ['Address', `${r.address}/${r.prefix}`],
    ['Network', r.network],
    r.broadcast ? ['Broadcast', r.broadcast] : ['Last address', r.lastHost],
    ['First host', r.firstHost],
    ['Last host', r.lastHost],
    [r.version === 4 ? 'Usable hosts' : 'Addresses', formatCount(r.version === 4 ? r.usableHosts : r.totalAddresses)],
    ['Total addresses', formatCount(r.totalAddresses)],
    r.netmask ? ['Netmask', r.netmask] : ['Prefix', `/${r.prefix}`],
    r.wildcard ? ['Wildcard', r.wildcard] : null,
  ].filter(Boolean);
}

function calcResult(input) {
  const r = computeCidr(input);
  const rows = [...reportRows(r), ['Class', r.classification.label], ...addressForms(r.address)];
  return {
    report: r,
    kind: 'report',
    name: `subnet-${r.cidr}`,
    md: [`# ${r.cidr}`, '', markdownTable(['Field', 'Value'], rows), ''].join('\n'),
    text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
    csv: csv([['field', 'value'], ...rows]),
    json: toJson(r),
  };
}

const BLOCK_HEAD = ['Subnet', 'First', 'Last', 'Broadcast', 'Hosts'];
const blockCells = (b) => [b.cidr, b.first, b.last, b.broadcast, b.hosts.toString()];

function listResult(name, blocks, extraHead = [], extra = () => []) {
  const rows = blocks.map((b) => [...extra(b), ...blockCells(b)]);
  return {
    kind: 'list',
    name,
    text: blocks.map((b) => b.cidr).join('\n'),
    md: `${markdownTable([...extraHead, ...BLOCK_HEAD], rows.map((r) => r.map((c) => String(c).replace(/\|/g, '\\|'))))}\n`,
    csv: csv([[...extraHead, ...BLOCK_HEAD], ...rows]),
    json: toJson(blocks.map(({ start, end, ...b }) => b)),
  };
}

const segmentsOf = (blocks, label) => blocks.map((b, i) => ({
  start: b.start, size: b.size, tone: i % 2 ? 'alt' : 'used', title: b.cidr, label: label ? label(b, i) : `/${b.prefix}`,
}));

// ---------- tabs ----------

function CalcSheet({ report, setAddress }) {
  const setPrefix = (p) => setAddress(`${report.address}/${p}`);
  const cls = report.classification;
  const special = specialRangesWithin(report.cidr);
  // IPv6 has no broadcast or host reservation, so first/last host would repeat other cells.
  const hidden = report.version === 4 ? ['Address'] : ['Address', 'First host', 'Last host', 'Total addresses'];
  const items = reportRows(report)
    .filter(([k]) => !hidden.includes(k))
    .map(([label, value]) => ({ label, value, accent: label === 'Network' || label === 'Usable hosts' || label === 'Addresses', long: report.version === 6 }));
  const common = [];
  for (let p = report.version === 4 ? 8 : 32; p <= report.bits; p += report.version === 4 ? 1 : 8) common.push(p);
  const prefixRows = common.map((p) => {
    const info = blockInfo(`${report.address}/${p}`);
    const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
    return { prefix: p, mask: report.version === 4 ? ipv4ToStr(mask) : info.cidr, hosts: info.hosts };
  });
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <Chip>IPv{report.version}</Chip>
        <span className="break-all font-display text-2xl font-bold tracking-wide text-slate-50">{report.cidr}</span>
        <span data-testid="ip-class" className={`rounded-md border px-2 py-1 text-xs font-bold ${
          cls.kind === 'public' ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200' : 'border-violet-500/50 bg-violet-500/10 text-violet-200'
        }`}
        >
          {cls.label}
        </span>
        {report.version === 4 && report.prefix === 31 && <span className="text-xs text-slate-300">Point-to-point link: both addresses usable (RFC 3021)</span>}
      </div>
      {special.length > 0 && (
        <p className="shrink-0 text-xs text-amber-200">This block also contains special ranges: {special.slice(0, 4).join('; ')}{special.length > 4 ? ` and ${special.length - 4} more` : ''}.</p>
      )}
      <ReadoutSheet items={items} />
      <Section title="Bit view" aside="Click a bit or drag to move the prefix boundary">
        <BitView report={report} onPrefix={setPrefix} />
      </Section>
      <div className="grid shrink-0 grid-cols-1 gap-4 @lg:grid-cols-[3fr_2fr]">
        <Section title="Address forms">
          <table className="w-full text-xs">
            <tbody>
              {addressForms(report.address).map(([k, v]) => (
                <tr key={k} className="border-b border-slate-800/70">
                  <th scope="row" className="w-36 py-1 pr-2 text-left align-top font-normal text-slate-300">{k}</th>
                  <td className="break-all py-1 text-slate-100">{v}</td>
                  <td className="w-8 text-right align-top"><CopyButton value={v} label={k} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="Prefix table" aside="Select a row to apply it">
          <DataTable
            dense
            maxHeight={190}
            rows={prefixRows}
            rowKey="prefix"
            selectedKey={report.prefix}
            onRowClick={(row) => setPrefix(row.prefix)}
            columns={[
              { key: 'prefix', label: 'Prefix', render: (r) => `/${r.prefix}` },
              { key: 'mask', label: report.version === 4 ? 'Mask' : 'Block' },
              { key: 'hosts', label: report.version === 4 ? 'Hosts' : 'Addresses', align: 'right', render: (r) => formatCount(r.hosts) },
            ]}
          />
        </Section>
      </div>
    </>
  );
}

const SPLIT_MODES = [['prefix', 'New prefix'], ['count', 'Subnet count'], ['hosts', 'Hosts per subnet']];

function SplitSheet({ split, mode, setMode, value, setValue, limit, setLimit }) {
  const plan = split.value;
  const parent = plan && plan.parent;
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className={LABEL}>Divide by</span>
        <div className="flex flex-wrap" role="group" aria-label="Split method">
          {SPLIT_MODES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => { setMode(id); setValue(''); }}
              className={`min-h-[28px] border px-2.5 py-1 text-xs first:rounded-l-md last:rounded-r-md ${mode === id ? 'border-amber-500/60 bg-amber-500/20 font-bold text-amber-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <input aria-label="Split value" value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" placeholder={split.placeholder} className={`w-24 ${FIELD}`} />
        <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-300">
          Show at most
          <input aria-label="Output limit" value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" className={`w-20 ${FIELD}`} />
        </label>
      </div>
      {split.error && <ErrorLine>{split.error}</ErrorLine>}
      {plan && (
        <>
          <p className="shrink-0 text-sm text-slate-100">
            <b className="text-amber-300">{formatCount(plan.total)}</b> subnets of <b className="text-amber-300">/{plan.prefix}</b>, {formatCount(plan.rows[0].hosts)} {parent.version === 4 ? 'usable hosts' : 'addresses'} each
            {plan.total > BigInt(plan.rows.length) && <span className="text-amber-200">. Showing the first {plan.rows.length.toLocaleString('en-US')}.</span>}
          </p>
          {plan.total <= 128n
            ? <SpaceBar label={`${parent.cidr} divided into ${plan.total} subnets`} start={parent.start} size={parent.size} segments={segmentsOf(plan.rows)} />
            : <p className="text-xs text-slate-400">Too many subnets to draw to scale (more than 128).</p>}
          <BlockTable rows={plan.rows} lead={[{ key: 'n', label: '#', align: 'right', width: 48, render: (_, i) => i + 1 }]} />
        </>
      )}
    </>
  );
}

function VlsmSheet({ plan, text, setText }) {
  const data = plan.value;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 @md:grid-cols-[15rem_1fr]">
      <Section title="Requirements">
        <textarea
          aria-label="Host requirements"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={'Office: 100\nServers: 50\nor just 100, 50, 10'}
          className={`w-full resize-y ${FIELD}`}
        />
        <p className="mt-1 text-xs text-slate-400">One segment per line. Largest is allocated first.</p>
      </Section>
      <div className="flex min-w-0 flex-col gap-3">
        {plan.error && <ErrorLine>{plan.error}</ErrorLine>}
        {!data && !plan.error && <p className="text-xs text-slate-300">List the hosts each segment needs to carve subnets out of the address above.</p>}
        {data && (
          <>
            <p className="text-sm text-slate-100">
              <b className="text-amber-300">{data.rows.length}</b> subnets use {formatCount(data.used)} of {formatCount(data.parent.size)} addresses ({Number((data.used * 1000n) / data.parent.size) / 10}%)
            </p>
            <SpaceBar
              label={`Allocation of ${data.parent.cidr}`}
              start={data.parent.start}
              size={data.parent.size}
              segments={[
                ...segmentsOf(data.rows, (b) => b.name || `/${b.prefix}`),
                ...data.free.map((b) => ({ start: b.start, size: b.size, tone: 'free', title: `Free ${b.cidr}`, label: 'free' })),
              ]}
            />
            <BlockTable
              rows={data.rows}
              lead={[{ key: 'name', label: 'Segment', render: (r, i) => r.name || `Subnet ${i + 1}` }]}
              trail={[{ key: 'requested', label: 'Needed', align: 'right' }]}
            />
            <p className="text-xs text-slate-300">
              <span className={LABEL}>Free space </span>
              {data.free.length ? data.free.map((b) => b.cidr).join(', ') : 'none'}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function SummariseSheet({ summary, text, setText }) {
  const data = summary.value;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 @md:grid-cols-[18rem_1fr]">
      <Section title="Pasted list">
        <textarea
          aria-label="CIDRs to aggregate"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder={'One CIDR per line\n10.0.0.0/25\n10.0.0.128/25'}
          className={`w-full resize-y ${FIELD}`}
        />
        <p className="mt-1 text-xs text-slate-400">Also takes &quot;address mask&quot; pairs and # comments.</p>
      </Section>
      <div className="flex min-w-0 flex-col gap-3">
        {summary.error && <ErrorLine>{summary.error}</ErrorLine>}
        {!data && !summary.error && <p className="text-xs text-slate-300">Paste routes or firewall entries to merge them into the fewest blocks that cover exactly the same addresses.</p>}
        {data && (
          <>
            <p className="text-sm text-slate-100"><b className="text-amber-300">{data.inputs}</b> entries summarise to <b className="text-amber-300">{data.blocks.length}</b> blocks</p>
            <BlockTable rows={data.blocks} />
            {data.supernets.map((s) => (
              <Section key={s.block.cidr} title={`Single supernet (IPv${s.block.version})`} aside={<CopyButton value={s.block.cidr} label="supernet" />}>
                <p className="mb-1.5 text-sm text-slate-100">
                  <b className="text-amber-300">{s.block.cidr}</b> covers everything, plus <b className={s.extra ? 'text-rose-300' : 'text-emerald-300'}>{formatCount(s.extra)}</b> addresses that are not in your list
                </p>
                <SpaceBar label={`Listed blocks inside ${s.block.cidr}`} start={s.block.start} size={s.block.size} segments={segmentsOf(s.members)} />
              </Section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function PairInputs({ a, b, setA, setB, labels, placeholders }) {
  return (
    <div className="grid shrink-0 grid-cols-1 gap-3 @md:grid-cols-2">
      {[[a, setA, labels[0], placeholders[0]], [b, setB, labels[1], placeholders[1]]].map(([v, set, label, ph]) => (
        <label key={label} className="flex min-w-0 flex-col gap-1">
          <span className={LABEL}>{label}</span>
          <input aria-label={label} value={v} onChange={(e) => set(e.target.value)} placeholder={ph} spellCheck={false} className={`w-full text-sm ${FIELD}`} />
        </label>
      ))}
    </div>
  );
}

const RELATION_TEXT = {
  equal: 'The two are identical', 'a-contains-b': 'A contains B', 'b-contains-a': 'B contains A',
  overlap: 'They partially overlap', disjoint: 'They share no addresses',
};

function OverlapSheet({ relation }) {
  const data = relation.value;
  if (relation.error) return <ErrorLine>{relation.error}</ErrorLine>;
  if (!data) return <p className="text-xs text-slate-300">Enter two networks, or a network and an address, to check a firewall rule or a route conflict.</p>;
  const { a, b, rel } = data;
  const sameFamily = a.version === b.version;
  const start = a.start < b.start ? a.start : b.start;
  const size = (a.end > b.end ? a.end : b.end) - start + 1n;
  return (
    <>
      <div role="status" className={`shrink-0 font-display text-3xl font-bold uppercase tracking-wide ${rel === 'disjoint' ? 'text-slate-100' : 'text-amber-300'}`}>
        {RELATION_TEXT[rel]}
      </div>
      {!sameFamily && <p className="text-xs text-slate-300">One is IPv4 and the other IPv6.</p>}
      {sameFamily && [['A', a, 'used'], ['B', b, 'other']].map(([name, x, tone]) => (
        <div key={name} className="flex items-center gap-3">
          <span className="w-4 shrink-0 text-sm font-bold text-slate-100">{name}</span>
          <div className="min-w-0 flex-1">
            <SpaceBar label={`${name}: ${x.cidr}`} start={start} size={size} segments={[{ start: x.start, size: x.size, tone, title: x.cidr }]} />
          </div>
        </div>
      ))}
      <BlockTable rows={a.cidr === b.cidr ? [a] : [a, b]} lead={[{ key: 'which', label: '', width: 32, render: (_, i) => (i ? 'B' : 'A') }]} />
    </>
  );
}

function RangeSheet({ range }) {
  if (range.error) return <ErrorLine>{range.error}</ErrorLine>;
  const data = range.value;
  if (!data) return <p className="text-xs text-slate-300">Enter the first and last address of a range to get the CIDR blocks that cover it exactly.</p>;
  const { blocks } = data;
  const start = blocks[0].start;
  const size = blocks[blocks.length - 1].end - start + 1n;
  return (
    <>
      <p className="shrink-0 text-sm text-slate-100">
        <b className="text-amber-300">{blocks.length}</b> CIDR blocks cover exactly <b className="text-amber-300">{formatCount(size)}</b> addresses
      </p>
      <SpaceBar label="CIDR blocks across the range" start={start} size={size} segments={segmentsOf(blocks)} />
      <BlockTable rows={blocks} />
    </>
  );
}

// ---------- shell ----------

export default function IpCalculatorWorkbench({ initialTab = 'calc', initialExample = false }) {
  const [tab, setTab] = useState(TABS.some(([id]) => id === initialTab) ? initialTab : 'calc');
  const [fields, setFields] = useState(() => (initialExample ? EXAMPLE : { ...BLANK, address: addressFromHash() }));
  const [mode, setMode] = useState('prefix');
  const [splitValue, setSplitValue] = useState('');
  const [limit, setLimit] = useState('1024');
  const set = (key) => (value) => setFields((f) => ({ ...f, [key]: value }));

  const address = normalizeAddressInput(fields.address);
  const calc = address ? attempt(() => calcResult(address)) : { value: null, error: '' };
  const report = calc.value && { ...calc.value.report, bits: calc.value.report.version === 4 ? 32 : 128 };

  // Split: the default is two more bits than the parent (four subnets).
  const defaultPrefix = report ? Math.min(report.bits, report.prefix + 2) : 26;
  const split = !report ? { value: null, error: '' } : attempt(() => {
    const cidr = `${report.address}/${report.prefix}`;
    const raw = splitValue.trim() || (mode === 'prefix' ? String(defaultPrefix) : mode === 'count' ? '4' : '50');
    if (!/^\/?\d+$/.test(raw)) throw new Error(`Enter a whole number, not "${raw}"`);
    const n = Number(raw.replace('/', ''));
    const prefix = mode === 'prefix' ? n : mode === 'count' ? prefixForSubnetCount(cidr, n) : prefixForSubnetHosts(cidr, n);
    return { ...splitPlan(cidr, prefix, Number(limit)), parent: blockInfo(cidr) };
  });
  split.placeholder = mode === 'prefix' ? String(defaultPrefix) : mode === 'count' ? '4' : '50';

  const vlsmPlan = !report || !fields.vlsm.trim() ? { value: null, error: '' } : attempt(() => {
    const reqs = parseRequirements(fields.vlsm);
    const parent = blockInfo(report.cidr);
    const rows = vlsm(report.cidr, reqs.map((r) => r.hosts)).map((r) => ({ ...blockInfo(r.cidr), requested: r.requested, name: reqs[r.index].name }));
    return { parent, rows, free: freeBlocks(report.cidr, rows.map((r) => r.cidr)).map(blockInfo), used: rows.reduce((n, r) => n + r.size, 0n) };
  });

  const summary = !fields.list.trim() ? { value: null, error: '' } : attempt(() => {
    const list = parseCidrList(fields.list);
    if (!list.length) return null;
    const blocks = aggregate(list).map(blockInfo);
    const supernets = [4, 6].map((version) => {
      const members = blocks.filter((b) => b.version === version);
      if (members.length < 2) return null;
      const block = blockInfo(coveringSupernet(list, version));
      return { block, members, extra: block.size - members.reduce((n, b) => n + b.size, 0n) };
    }).filter(Boolean);
    return { inputs: list.length, blocks, supernets };
  });

  const relation = !fields.netA.trim() || !fields.netB.trim() ? { value: null, error: '' } : attempt(() => {
    const a = normalizeAddressInput(fields.netA);
    const b = normalizeAddressInput(fields.netB);
    return { a: blockInfo(a), b: blockInfo(b), rel: cidrRelation(a, b) };
  });

  const range = !fields.rangeA.trim() || !fields.rangeB.trim() ? { value: null, error: '' } : attempt(() => ({
    blocks: rangeToCidrs(fields.rangeA, fields.rangeB).map(blockInfo),
  }));

  // What Copy and Export act on: the open tab's result.
  const results = {
    calc: () => calc.value,
    split: () => split.value && listResult(`split-${report.cidr}`, split.value.rows),
    vlsm: () => vlsmPlan.value && listResult(`vlsm-${report.cidr}`, vlsmPlan.value.rows, ['Segment', 'Needed'], (r) => [r.name, r.requested]),
    aggregate: () => summary.value && listResult('summary', summary.value.blocks),
    contains: () => relation.value && listResult('overlap', [relation.value.a, relation.value.b]),
    range: () => range.value && listResult('range', range.value.blocks),
  };
  const current = results[tab]();
  const errors = { calc: calc.error, split: calc.error || split.error, vlsm: calc.error || vlsmPlan.error, aggregate: summary.error, contains: relation.error, range: range.error };
  const error = errors[tab];

  const status = error
    ? { state: 'error', label: 'Invalid input' }
    : current
      ? { state: 'ready', label: report && USES_ADDRESS.includes(tab) ? `IPv${report.version} /${report.prefix}` : 'Computed' }
      : { state: 'idle', label: 'Awaiting input' };

  const loadExample = () => {
    setSplitValue('');
    if (tab === 'aggregate') set('list')(EXAMPLE.list);
    else if (tab === 'contains') setFields((f) => ({ ...f, netA: EXAMPLE.netA, netB: EXAMPLE.netB }));
    else if (tab === 'range') setFields((f) => ({ ...f, rangeA: EXAMPLE.rangeA, rangeB: EXAMPLE.rangeB }));
    else setFields((f) => ({ ...f, address: f.address.trim() && !calc.error ? f.address : EXAMPLE.address, vlsm: tab === 'vlsm' ? EXAMPLE.vlsm : f.vlsm }));
  };

  const stepPrefix = (d) => set('address')(`${report.address}/${Math.min(report.bits, Math.max(0, report.prefix + d))}`);
  const copyLink = () => copyText(`${window.location.origin}${window.location.pathname}?tool=ip-calculator#ip=${encodeURIComponent(address)}`);
  const clear = () => { setFields(BLANK); setSplitValue(''); };

  const actions = (
    <>
      <ToolbarButton icon={FlaskConical} label="Load example" variant={current ? 'ghost' : 'primary'} onClick={loadExample} />
      {current && <ToolbarButton icon={Copy} label={current.kind === 'report' ? 'Copy report' : 'Copy list'} variant="primary" onClick={() => copyText(current.text)} />}
    </>
  );

  const toolbar = (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label htmlFor="ipcalc-address" className={LABEL}>Network</label>
      <input
        id="ipcalc-address"
        value={fields.address}
        onChange={(e) => set('address')(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        aria-label="Address with prefix"
        aria-invalid={!!calc.error}
        placeholder="192.168.1.10/24, 10.0.0.1 255.255.255.0 or 2001:db8::/48"
        className={`min-w-0 flex-1 basis-64 text-lg font-bold ${FIELD} ${calc.error ? 'border-rose-500' : ''}`}
      />
      <div className="flex items-center gap-1">
        <ToolbarButton icon={Minus} title="Shorter prefix" disabled={!report} onClick={() => stepPrefix(-1)} />
        <span className="w-12 text-center text-sm font-bold tabular-nums text-amber-300">{report ? `/${report.prefix}` : '/--'}</span>
        <ToolbarButton icon={Plus} title="Longer prefix" disabled={!report} onClick={() => stepPrefix(1)} />
      </div>
      <ToolbarSeparator />
      <ToolbarButton icon={Link2} title="Copy link to this network" disabled={!report} onClick={copyLink} />
      <ToolbarButton icon={X} title="Clear all fields" onClick={clear} />
    </div>
  );

  const footer = (
    <>
      <span>Computed in this browser. Nothing is sent or looked up.</span>
      <span className="ml-auto hidden flex-wrap items-center gap-1 @md:flex">
        <span className="text-slate-400">Try</span>
        {EXAMPLES.map((e) => (
          <button key={e} type="button" onClick={() => set('address')(e)} className="rounded px-1.5 py-0.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-amber-300">{e}</button>
        ))}
      </span>
    </>
  );

  const needsAddress = USES_ADDRESS.includes(tab);

  return (
    <ProductShell title="IP / CIDR Calculator" subtitle="Subnet planner for IPv4 and IPv6" icon={Network} accent="amber" surface="flat" brand="SUBNET-CALC" status={status} actions={actions} toolbar={toolbar} footer={footer}>
      <div className="flex shrink-0 flex-wrap items-end gap-x-2 gap-y-1 border-b border-slate-800">
        <div role="tablist" aria-label="Subnet tools" className="flex flex-wrap">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wider ${tab === id ? 'border-amber-400 text-amber-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 pb-1">
          {['md', 'csv', 'json'].map((ext) => (
            <ToolbarButton
              key={ext}
              icon={FileDown}
              label={ext}
              title={`Export ${ext.toUpperCase()}`}
              disabled={!current}
              onClick={() => download(`${current.name}.${ext}`, current[ext], 'text/plain')}
            />
          ))}
        </div>
      </div>

      {needsAddress && calc.error && <ErrorLine>{calc.error}</ErrorLine>}
      {needsAddress && !report && !calc.error && (
        <EmptyState
          icon={Network}
          title="Type a network to plan"
          body="Enter an IPv4 or IPv6 address above with a prefix or netmask, such as 192.168.1.10/24. The sheet shows the network, host range, class and every bit; Split and VLSM carve it up."
        />
      )}

      {tab === 'calc' && report && <CalcSheet report={report} setAddress={set('address')} />}
      {tab === 'split' && report && <SplitSheet split={split} mode={mode} setMode={setMode} value={splitValue} setValue={setSplitValue} limit={limit} setLimit={setLimit} />}
      {tab === 'vlsm' && report && <VlsmSheet plan={vlsmPlan} text={fields.vlsm} setText={set('vlsm')} />}
      {tab === 'aggregate' && <SummariseSheet summary={summary} text={fields.list} setText={set('list')} />}
      {tab === 'contains' && (
        <>
          <PairInputs a={fields.netA} b={fields.netB} setA={set('netA')} setB={set('netB')} labels={['Network A', 'Network or address B']} placeholders={['10.0.0.0/16', '10.0.5.7']} />
          <OverlapSheet relation={relation} />
        </>
      )}
      {tab === 'range' && (
        <>
          <PairInputs a={fields.rangeA} b={fields.rangeB} setA={set('rangeA')} setB={set('rangeB')} labels={['Range start', 'Range end']} placeholders={['10.0.0.1', '10.0.0.200']} />
          <RangeSheet range={range} />
        </>
      )}
    </ProductShell>
  );
}
