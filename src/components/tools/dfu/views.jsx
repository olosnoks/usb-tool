import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { DataTable } from '../../common/product';
import { addr, fmtSize, hex, id4 } from '../../../utils/dfuImage';

export const FIELD =
  'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-cyan-200 disabled:opacity-50';
export const SMALL =
  'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40';
const HEADING = 'text-xs font-bold uppercase tracking-wider text-slate-300';

// --- Device card -------------------------------------------------------------

function Cell({ label, children, wide }) {
  return (
    <div className={`min-w-0 border-l border-slate-800 px-3 first:border-l-0 first:pl-0 ${wide ? 'min-w-[11rem] flex-1' : ''}`}>
      <div className="text-xs text-slate-400">{label}</div>
      <div className="truncate text-sm font-bold tabular-nums text-slate-100">{children}</div>
    </div>
  );
}

export function DeviceCard({ device, info, dfuStatus, mode, note }) {
  const attrs = info?.attributes || {};
  const flags = [
    ['DNLOAD', attrs.canDownload],
    ['UPLOAD', attrs.canUpload],
    ['MANIFEST-TOLERANT', attrs.manifestationTolerant],
    ['WILL-DETACH', attrs.willDetach]
  ];
  const bad = dfuStatus && (dfuStatus.status !== 0 || dfuStatus.stateText === 'dfuERROR');
  return (
    <section aria-label="DFU device" className="shrink-0 border-y border-slate-800 bg-slate-950/70 px-3 py-2">
      <div className="flex flex-wrap items-center gap-y-2">
        <Cell label="VID:PID">
          <span className="text-cyan-300">{device ? `${id4(device.vendorId)}:${id4(device.productId)}` : '----:----'}</span>
        </Cell>
        <Cell label="Product" wide>
          {device ? device.productName || 'Unnamed DFU device' : 'No device'}
        </Cell>
        <Cell label="DFU version">{info ? (info.bcdDFU ? hex(info.bcdDFU, 4) : 'not stated') : '--'}</Cell>
        <Cell label="Protocol">{info ? mode : '--'}</Cell>
        <Cell label="Transfer size">{info ? `${info.transferSize} B` : '--'}</Cell>
        <Cell label="State">
          <span data-testid="dfu-state" className={`inline-flex items-center gap-1.5 ${bad ? 'text-rose-300' : ''}`}>
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${!dfuStatus ? 'bg-slate-600' : bad ? 'bg-rose-400' : 'bg-emerald-400'}`}
            />
            {dfuStatus ? dfuStatus.stateText : '--'}
          </span>
        </Cell>
        <Cell label="Status">
          <span className={bad ? 'text-rose-300' : ''}>{dfuStatus ? dfuStatus.statusText : '--'}</span>
        </Cell>
      </div>
      {info && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
          {flags.map(([name, on]) => (
            <span
              key={name}
              title={on ? 'Reported by the device' : 'Not reported'}
              className={`rounded border px-1.5 text-[10px] font-bold ${on ? 'border-cyan-500/40 text-cyan-300' : 'border-slate-800 text-slate-400 line-through'}`}
            >
              {name}
            </span>
          ))}
          <span className="ml-1">interface #{info.interfaceNumber}</span>
          {note && <span className="text-slate-400">{note}</span>}
        </div>
      )}
    </section>
  );
}

// --- Memory map --------------------------------------------------------------

const SECTOR_LOOK = {
  idle: 'border-slate-700 bg-slate-800/80 text-slate-200',
  image: 'border-cyan-400 bg-cyan-500/30 text-slate-50',
  erasing: 'border-amber-300 bg-amber-500/60 text-slate-50 animate-pulse',
  erased: 'border-amber-500 bg-amber-500/25 text-amber-100',
  written: 'border-cyan-300 bg-cyan-500/60 text-slate-50',
  verified: 'border-emerald-400 bg-emerald-500/40 text-emerald-50',
  failed: 'border-rose-400 bg-rose-500/50 text-rose-50',
  read: 'border-violet-400 bg-violet-500/35 text-violet-50'
};

const LEGEND = [
  ['idle', 'untouched'],
  ['image', 'file covers it'],
  ['erased', 'erased'],
  ['written', 'written'],
  ['verified', 'verified'],
  ['read', 'read back'],
  ['failed', 'failed']
];

export const rwe = (s) => `${s.readable ? 'R' : '-'}${s.writable ? 'W' : '-'}${s.erasable ? 'E' : '-'}`;

export function MemoryMap({ alternates, selectedIndex, onSelectAlt, disabled, states, covered, picked, onToggle }) {
  const alt = alternates[selectedIndex];
  const region = alt?.region;
  return (
    <div className="flex min-w-0 flex-col gap-2 @md:flex-row">
      <div role="listbox" aria-label="Alt settings" className="flex shrink-0 flex-col @md:w-56">
        {alternates.map((a, i) => (
          <button
            key={a.alternate}
            type="button"
            role="option"
            aria-selected={i === selectedIndex}
            disabled={disabled}
            onClick={() => onSelectAlt(i)}
            title={a.name}
            className={`flex items-baseline gap-2 border-l-2 px-2 py-1 text-left text-xs ${
              i === selectedIndex ? 'border-cyan-400 bg-cyan-500/10 text-slate-50' : 'border-slate-800 text-slate-300 hover:bg-slate-800/60'
            }`}
          >
            <span className="font-bold text-cyan-300">alt {a.alternate}</span>
            <span className="min-w-0 flex-1 truncate">{a.region?.name || a.name || '(unnamed)'}</span>
            {a.region && <span className="text-slate-400">{fmtSize(a.region.end - a.region.start)}</span>}
          </button>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        {region ? (
          <>
            <div className="mb-1 flex flex-wrap justify-between gap-x-3 text-xs text-slate-300">
              <span>
                <b className="text-slate-100">{region.name}</b> {addr(region.start)} to {addr(region.end - 1)}
              </span>
              <span>
                {region.sectors.length} sector{region.sectors.length === 1 ? '' : 's'}
              </span>
            </div>
            <div data-testid="dfu-map" className="flex min-w-0 flex-wrap gap-px">
              {region.sectors.map((s, i) => {
                const state = states[`${alt.alternate}:${s.start}`] || (covered.has(`${alt.alternate}:${s.start}`) ? 'image' : 'idle');
                const isPicked = picked.has(s.start);
                return (
                  <button
                    key={s.start}
                    type="button"
                    disabled={disabled || !s.erasable}
                    aria-pressed={isPicked}
                    data-sector-state={state}
                    onClick={() => onToggle(s.start)}
                    title={`Sector ${i}: ${addr(s.start)}, ${fmtSize(s.size)}, ${rwe(s)}, ${state}${s.erasable ? '' : ' (not erasable)'}`}
                    style={{ flexGrow: Math.sqrt(s.size), flexBasis: 60 }}
                    className={`border px-1 py-0.5 text-left text-xs leading-tight ${SECTOR_LOOK[state]} ${
                      isPicked ? 'outline outline-2 -outline-offset-2 outline-rose-300' : ''
                    }`}
                  >
                    <span className="block truncate font-bold">{fmtSize(s.size)}</span>
                    <span className="block truncate text-[10px]">
                      {i} {rwe(s)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-300">
              {LEGEND.map(([k, label]) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 border ${SECTOR_LOOK[k]}`} />
                  {label}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="border border-dashed border-slate-700 p-3 text-xs text-slate-300">
            {alt?.layoutError
              ? `Layout not understood: ${alt.layoutError}`
              : 'This alt setting reports no DfuSe memory layout, so there are no sectors to draw.'}
          </p>
        )}
      </div>
    </div>
  );
}

export function SectorTable({ region, alternate, states, covered }) {
  const rows = (region?.sectors || []).map((s, i) => ({ ...s, i }));
  return (
    <DataTable
      dense
      rows={rows}
      rowKey="start"
      empty="No sector layout."
      columns={[
        { key: 'i', label: '#' },
        { key: 'start', label: 'Address', render: (s) => addr(s.start) },
        { key: 'size', label: 'Size', align: 'right', render: (s) => fmtSize(s.size) },
        { key: 'rwe', label: 'Access', render: (s) => rwe(s) },
        {
          key: 'state',
          label: 'State',
          render: (s) => states[`${alternate}:${s.start}`] || (covered.has(`${alternate}:${s.start}`) ? 'image' : '-')
        }
      ]}
    />
  );
}

// --- File details ------------------------------------------------------------

export function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-xs">
      {rows.filter(Boolean).map(([k, v, tone]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-400">{k}</dt>
          <dd className={`min-w-0 break-all ${tone || 'text-slate-100'}`}>{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function Section({ title, children, actions }) {
  return (
    <section className="min-w-0">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1">
        <h3 className={HEADING}>{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

// --- Hex pane ----------------------------------------------------------------

const PAGE = 256;

/** sources: [{ key, label, address, data }]; compare: (address) => byte | undefined */
export function HexPane({ sources, sourceKey, onSource, compare, onSave, jump }) {
  const source = sources.find((s) => s.key === sourceKey) || sources[0];
  const [page, setPage] = useState(0);
  const [goto, setGoto] = useState('');
  useEffect(() => setPage(0), [source?.key, source?.data]);
  useEffect(() => {
    if (jump && source && jump.address >= source.address) setPage(Math.floor((jump.address - source.address) / PAGE));
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!source) return <p className="p-3 text-xs text-slate-300">Open a file or upload from the device to see bytes here.</p>;
  const pages = Math.max(1, Math.ceil(source.data.length / PAGE));
  const at = Math.min(page, pages - 1) * PAGE;
  const rows = [];
  for (let o = at; o < Math.min(source.data.length, at + PAGE); o += 16) rows.push(o);
  const go = (e) => {
    e.preventDefault();
    const n = parseInt(goto.replace(/^0x/i, ''), 16);
    if (Number.isFinite(n) && n >= source.address && n < source.address + source.data.length) {
      setPage(Math.floor((n - source.address) / PAGE));
    }
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <select aria-label="Hex source" value={source.key} onChange={(e) => onSource(e.target.value)} className={FIELD}>
          {sources.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <form onSubmit={go}>
          <input aria-label="Go to address" value={goto} onChange={(e) => setGoto(e.target.value)} placeholder={addr(source.address)} className={`${FIELD} w-28`} />
        </form>
        <button type="button" className={SMALL} aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at / PAGE - 1)}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={SMALL} aria-label="Next page" disabled={at + PAGE >= source.data.length} onClick={() => setPage(at / PAGE + 1)}>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <span className="text-xs text-slate-300">
          page {at / PAGE + 1}/{pages}
        </span>
        {source.saveable && (
          <button type="button" className={SMALL} onClick={onSave}>
            <Download className="h-3.5 w-3.5" /> Save .bin
          </button>
        )}
      </div>
      <pre data-testid="dfu-hex" className="overflow-x-auto border border-slate-800 bg-slate-950 p-2 text-xs leading-5 text-slate-200">
        {rows.map((o) => {
          const bytes = Array.from(source.data.subarray(o, o + 16));
          return (
            <div key={o} className="whitespace-pre">
              <span className="text-cyan-300">{addr(source.address + o)}</span>
              {'  '}
              {bytes.map((b, i) => {
                const other = compare?.(source.address + o + i);
                return (
                  <span key={i} className={other !== undefined && other !== b ? 'bg-rose-500/40 text-rose-100' : b === 0xff ? 'text-slate-400' : ''}>
                    {b.toString(16).padStart(2, '0').toUpperCase()}
                    {i === 7 ? '  ' : ' '}
                  </span>
                );
              })}
              {' '.repeat((16 - bytes.length) * 3)}
              {bytes.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}
            </div>
          );
        })}
      </pre>
    </div>
  );
}

// --- Log ---------------------------------------------------------------------

const LOG_TONE = { err: 'text-rose-300', ok: 'text-emerald-300', info: 'text-slate-300' };

export function LogPane({ log }) {
  if (!log.length) return <p className="p-3 text-xs text-slate-300">No activity yet.</p>;
  return (
    <div data-testid="dfu-log" className="space-y-0.5 text-xs">
      {log.map((entry, i) => (
        <div key={i} className={LOG_TONE[entry.kind] || LOG_TONE.info}>
          <span className="text-slate-400">{entry.ts}</span> {entry.msg}
        </div>
      ))}
    </div>
  );
}
