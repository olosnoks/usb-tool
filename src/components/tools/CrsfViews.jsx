import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Pencil, Play, TerminalSquare } from 'lucide-react';
import { DataTable } from '../common/product';
import { PARAM_TYPE, CRSF_BROADCAST, ADDRESS_NAMES, decodeTelemetry, createCrsfParser } from '../../utils/crsfProtocol';
import { formatTime, frameName, HIST_LIMIT } from '../../utils/crsfTelemetry';

export const hex2 = (n) => `0x${n.toString(16).padStart(2, '0').toUpperCase()}`;
const clamp = (v) => Math.max(0, Math.min(1, v));
const HEAD = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300';

/** One section of the telemetry screen: a heading strip and content, no box of its own. */
export function Cell({ title, aside, className = '', children }) {
  return (
    <section className={`flex min-w-0 flex-col bg-slate-950 ${className}`}>
      <h3 className={HEAD}><span>{title}</span>{aside && <span className="font-normal normal-case tracking-normal text-slate-300">{aside}</span>}</h3>
      <div className="min-h-0 flex-1 p-2">{children}</div>
    </section>
  );
}

/** 240-degree dial. `frac` is 0..1; `warnAt` marks the alarm threshold. */
export function Gauge({ label, value, unit, frac, warnAt, alarm, note }) {
  const R = 44;
  const point = (f) => {
    const a = ((150 + 240 * clamp(f)) * Math.PI) / 180;
    return [60 + R * Math.cos(a), 56 + R * Math.sin(a)];
  };
  const arc = (from, to) => {
    const [x1, y1] = point(from);
    const [x2, y2] = point(to);
    return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 ${(to - from) * 240 > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };
  const has = value !== null && value !== undefined;
  const mark = warnAt !== undefined ? point(warnAt) : null;
  return (
    <div className="flex min-w-0 flex-col items-center">
      <svg viewBox="0 0 120 90" className="w-full max-w-[170px]" role="img" aria-label={`${label}: ${has ? `${value} ${unit}` : 'no data'}`}>
        <path d={arc(0, 1)} fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" className="text-slate-800" />
        {has && frac > 0.001 && <path d={arc(0, clamp(frac))} fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" className={alarm ? 'text-rose-400' : 'text-pink-400'} />}
        {mark && <circle cx={mark[0]} cy={mark[1]} r="3" fill="currentColor" className="text-amber-300" />}
        <text x="60" y="61" textAnchor="middle" fill="currentColor" className={`font-mono text-[28px] font-bold ${alarm ? 'text-rose-300' : 'text-slate-50'}`}>{has ? value : '--'}</text>
        <text x="60" y="76" textAnchor="middle" fill="currentColor" className="text-[11px] text-slate-300">{unit}</text>
      </svg>
      <div className="-mt-1 text-xs font-bold uppercase tracking-wider text-slate-100">{label}</div>
      {note && <div className="text-xs text-slate-300">{note}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, alarm }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{label}</div>
      <div className={`truncate text-base font-bold tabular-nums ${alarm ? 'text-rose-300' : 'text-slate-50'}`}>{value}</div>
      {sub && <div className="truncate text-xs text-slate-300">{sub}</div>}
    </div>
  );
}

/** Artificial horizon. Positive pitch is nose up, positive roll is right wing down. */
export function Horizon({ attitude }) {
  const pitch = attitude ? Math.max(-45, Math.min(45, attitude.pitchDeg)) : 0;
  const roll = attitude ? attitude.rollDeg : 0;
  return (
    <svg viewBox="-50 -50 100 100" className="h-32 w-32 shrink-0" role="img" aria-label={attitude ? `Attitude: pitch ${attitude.pitchDeg.toFixed(1)}, roll ${attitude.rollDeg.toFixed(1)} degrees` : 'Attitude: no data'}>
      <clipPath id="crsf-horizon"><circle r="47" /></clipPath>
      <g clipPath="url(#crsf-horizon)">
        {attitude ? (
          <g transform={`rotate(${-roll}) translate(0 ${pitch})`}>
            <rect x="-100" y="-150" width="200" height="150" fill="currentColor" className="text-sky-500/60" />
            <rect x="-100" y="0" width="200" height="150" fill="currentColor" className="text-amber-700/60" />
            {[-30, -15, 0, 15, 30].map((d) => <line key={d} x1={d ? -9 : -60} x2={d ? 9 : 60} y1={-d} y2={-d} stroke="currentColor" strokeWidth={d ? 0.8 : 1.2} className="text-slate-100" />)}
          </g>
        ) : <rect x="-50" y="-50" width="100" height="100" fill="currentColor" className="text-slate-900" />}
      </g>
      <circle r="47" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-600" />
      <path d="M-26 0 H-9 L0 7 L9 0 H26" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-pink-300" />
    </svg>
  );
}

/** 16 channels as a handset's channel monitor: bars out from the 1500 us centre. */
export function ChannelMonitor({ us }) {
  return (
    <div className="grid grid-flow-col grid-cols-2 grid-rows-8 gap-x-4 gap-y-0.5">
      {Array.from({ length: 16 }, (_, i) => {
        const v = us?.[i];
        const off = v === undefined ? 0 : (clamp((v - 988) / 1024) - 0.5) * 100;
        return (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-9 shrink-0 text-slate-300">CH{i + 1}</span>
            <span className="relative h-2.5 min-w-0 flex-1 rounded-sm bg-slate-800">
              <span className="absolute inset-y-0 rounded-sm bg-pink-400" style={{ left: `${50 + Math.min(0, off)}%`, width: `${Math.abs(off)}%` }} />
              <span className="absolute inset-y-[-2px] left-1/2 w-px bg-slate-400" />
            </span>
            <span className="w-9 shrink-0 text-right tabular-nums text-slate-100">{v ?? '----'}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Link quality (0..100) and RSSI (-120..0 dBm) over the last link frames. */
export function LinkTrend({ hist }) {
  const W = 600;
  const H = 120;
  const pts = (pick) => hist.map((h, i) => `${((i / Math.max(1, hist.length - 1)) * W).toFixed(1)},${(H - clamp(pick(h)) * H).toFixed(1)}`).join(' ');
  return (
    <div className="flex h-full min-h-[8rem] flex-col gap-1">
      {hist.length < 2 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-300">The chart fills as link statistics arrive.</div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full flex-1 bg-slate-900/60" role="img" aria-label="Link quality and RSSI trend">
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="currentColor" className="text-slate-700" vectorEffect="non-scaling-stroke" />)}
          <polyline points={pts((h) => (h.rssi + 120) / 120)} fill="none" stroke="currentColor" className="text-cyan-300" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <polyline points={pts((h) => h.lq / 100)} fill="none" stroke="currentColor" className="text-pink-400" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="flex flex-wrap justify-between gap-x-3 text-xs">
        <span className="text-pink-300">LQ 0 to 100%</span>
        <span className="text-cyan-300">RSSI -120 to 0 dBm (active antenna)</span>
        <span className="text-slate-300">{hist.length}/{HIST_LIMIT} samples</span>
      </div>
    </div>
  );
}

const rangeText = (p) => {
  if (p.type === PARAM_TYPE.TEXT_SELECTION) return `${p.options.length} options`;
  if (p.min !== undefined && p.max !== undefined) return `${p.min} … ${p.max}`;
  return p.note || '';
};

const INPUT = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs text-slate-100 disabled:opacity-60';
const WRITE_BTN = 'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-bold disabled:opacity-40';

/** The device's parameters as its folder tree, edited in place. */
export function ParamTree({ rows, collapsed, onToggle, drafts, onDraft, onWrite, disabled, reason }) {
  const columns = [
    { key: 'num', label: '#', width: '2.5rem', render: ({ param: p }) => <span className="text-slate-300">{p.paramNum}</span> },
    {
      key: 'name', label: 'Parameter', render: ({ param: p, depth }) => {
        const isFolder = p.type === PARAM_TYPE.FOLDER;
        const Arrow = collapsed.has(p.paramNum) ? ChevronRight : ChevronDown;
        return (
          <span className="flex items-center gap-1" style={{ paddingLeft: depth * 18 }}>
            {isFolder ? (
              <button type="button" onClick={() => onToggle(p.paramNum)} aria-expanded={!collapsed.has(p.paramNum)} className="flex items-center gap-1 font-bold text-amber-300">
                <Arrow className="h-3.5 w-3.5" aria-hidden="true" /><Folder className="h-3.5 w-3.5" aria-hidden="true" />{p.name}
              </button>
            ) : (
              <span className="flex items-center gap-1 text-slate-100">
                {p.type === PARAM_TYPE.COMMAND && <TerminalSquare className="h-3.5 w-3.5 text-pink-300" aria-hidden="true" />}{p.name}
              </span>
            )}
            {p.hidden && <span className="text-[10px] uppercase text-slate-400">hidden</span>}
          </span>
        );
      },
    },
    {
      key: 'value', label: 'Value', render: ({ param: p }) => (
        <span className="flex items-center gap-1.5">
          {p.type === PARAM_TYPE.FOLDER && <span className="text-slate-300">{p.children.length} item(s)</span>}
          {(p.type === PARAM_TYPE.INFO || p.type === PARAM_TYPE.STRING) && <span className="text-slate-100">{p.value}</span>}
          {p.type === PARAM_TYPE.COMMAND && <span className="text-slate-300">{p.info} (status {p.status})</span>}
          {p.type === PARAM_TYPE.TEXT_SELECTION && (
            <select aria-label={p.name} value={drafts[p.paramNum] ?? String(p.value)} disabled={disabled} onChange={(e) => onDraft(p.paramNum, e.target.value)} className={INPUT}>
              {p.options.map((o, i) => <option key={i} value={i}>{o}</option>)}
            </select>
          )}
          {p.writable && p.type <= PARAM_TYPE.FLOAT && (
            <input type="number" aria-label={p.name} value={drafts[p.paramNum] ?? String(p.value ?? '')} step={p.type === PARAM_TYPE.FLOAT ? p.step || 0.1 : 1}
              disabled={disabled} onChange={(e) => onDraft(p.paramNum, e.target.value)} className={`w-24 ${INPUT}`} />
          )}
          {p.raw && <span className="text-slate-300">{p.raw.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</span>}
          {p.unit && <span className="text-slate-300">{p.unit}</span>}
        </span>
      ),
    },
    { key: 'range', label: 'Range', render: ({ param: p }) => <span className="text-slate-300" title={p.options?.join(' / ')}>{rangeText(p)}</span> },
    { key: 'type', label: 'Type', render: ({ param: p }) => <span className="text-slate-300">{p.typeName}</span> },
    {
      key: 'act', label: '', align: 'right', render: ({ param: p }) => {
        if (!p.writable) return null;
        const run = p.type === PARAM_TYPE.COMMAND;
        const Icon = run ? Play : Pencil;
        return (
          <button type="button" onClick={() => onWrite(p)} disabled={disabled} title={reason || undefined}
            className={`${WRITE_BTN} ${run ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-slate-600 bg-slate-900 text-slate-100'}`}>
            <Icon className="h-3 w-3" aria-hidden="true" /> {run ? 'RUN' : 'WRITE'}
          </button>
        );
      },
    },
  ];
  return <DataTable dense columns={columns} rows={rows} rowKey={(r) => r.param.paramNum} />;
}

/** Field-by-field view of one logged frame. */
function FrameDetail({ entry }) {
  const bytes = Uint8Array.from(entry.hex.split(' '), (h) => parseInt(h, 16));
  const [frame] = createCrsfParser().push(bytes);
  if (!frame) return null;
  const decoded = entry.dir === 'rx' ? decodeTelemetry(frame)?.data : null;
  const h = (from, to) => entry.hex.split(' ').slice(from, to).join(' ');
  const extended = frame.type >= 0x28 && frame.payload.length >= 2;
  const addr = (a) => `${hex2(a)} ${a === CRSF_BROADCAST ? 'Broadcast' : ADDRESS_NAMES[a] || 'unknown'}`;
  const fields = [
    ['Sync', h(0, 1), addr(bytes[0])],
    ['Length', h(1, 2), `${bytes[1]} bytes follow`],
    ['Type', h(2, 3), frameName(frame.type)],
    ...(extended ? [['Destination', h(3, 4), addr(bytes[3])], ['Origin', h(4, 5), addr(bytes[4])]] : []),
    ['Payload', h(extended ? 5 : 3, -1) || '(empty)', `${frame.payload.length - (extended ? 2 : 0)} bytes`],
    ['CRC-8', h(-1), 'valid (polynomial 0xD5)'],
  ];
  const text = decoded === null || decoded === undefined ? null
    : typeof decoded === 'string' ? decoded
      : Object.entries(decoded).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(' ') : v}`).join('\n');
  return (
    <div className="grid gap-3 bg-slate-950 p-3 text-xs @md:grid-cols-[2fr_1fr]">
      <table className="w-full self-start">
        <tbody>
          {fields.map(([name, hex, note]) => (
            <tr key={name} className="border-b border-slate-800/70 align-top">
              <th scope="row" className="py-0.5 pr-3 text-left font-bold uppercase text-slate-300">{name}</th>
              <td className="break-all pr-3 text-pink-300">{hex}</td>
              <td className="text-slate-300">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {text && <pre className="overflow-auto whitespace-pre-wrap break-all text-slate-100">{text}</pre>}
    </div>
  );
}

export function FrameLog({ log, hideRc, typeFilter, initialSelected = null }) {
  const [selected, setSelected] = useState(initialSelected);
  const rows = log.filter((e) => !(hideRc && e.type === 0x16) && (typeFilter === '' || e.type === Number(typeFilter))).reverse();
  const current = rows.find((e) => e.id === selected) || null;
  const columns = [
    { key: 'at', label: 'Time', width: '7rem', render: (e) => <span className="tabular-nums text-slate-300">{formatTime(e.at)}</span> },
    { key: 'dir', label: 'Dir', width: '3rem', render: (e) => <b className={e.dir === 'tx' ? 'text-amber-300' : 'text-cyan-300'}>{e.dir.toUpperCase()}</b> },
    { key: 'type', label: 'Frame', width: '9rem', render: (e) => <span className="whitespace-nowrap text-slate-100">{frameName(e.type)}</span> },
    { key: 'len', label: 'Len', align: 'right', width: '3rem' },
    { key: 'hex', label: 'Bytes', render: (e) => <span className="block max-w-[34rem] truncate text-slate-300">{e.hex}</span> },
  ];
  return (
    <div className="flex min-h-[20rem] flex-1 flex-col overflow-hidden border border-slate-800">
      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable dense columns={columns} rows={rows} rowKey="id" selectedKey={selected} onRowClick={(e) => setSelected(e.id)} empty="No frames yet." />
      </div>
      <div className="max-h-[45%] shrink-0 overflow-auto border-t-2 border-slate-700">
        {current ? <FrameDetail entry={current} /> : <p className="p-2 text-xs text-slate-300">Select a frame to see its fields and decoded values.</p>}
      </div>
    </div>
  );
}

