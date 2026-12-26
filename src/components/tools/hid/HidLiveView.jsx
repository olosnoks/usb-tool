import React, { useEffect, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import { reportRateStats, hexDump, samplesToCsv } from '../../../utils/hidInspector';
import { DataTable, Readout, ToolbarButton } from '../../common/product';
import { PaneTitle, downloadText, fileStem } from './hidUi';

const PADS = [[0x30, 0x31, 'X / Y'], [0x32, 0x35, 'Z / Rz'], [0x33, 0x34, 'Rx / Ry']];
const isButton = (f) => f.type === 'value' && f.bits === 1;
const isHat = (f) => f.type === 'value' && f.page === 0x01 && f.usage === 0x39;
const share = (v, min, max) => (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0);

function RateMeter({ log, live, total }) {
  const [, tick] = useState(0);
  // A silent device must fall back to "--", so re-read the clock twice a second.
  useEffect(() => {
    if (!live) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [live]);
  const ref = live ? performance.now() : log[log.length - 1]?.t ?? 0;
  const times = log.filter((e) => ref - e.t < 3000 && e.t <= ref + 1).map((e) => e.t);
  const rate = reportRateStats(times);
  const gaps = times.slice(-81).map((t, i, a) => (i ? t - a[i - 1] : null)).slice(1);
  const top = Math.max(...gaps, 1);
  return (
    <div className="flex flex-wrap items-stretch gap-3 px-3 py-2">
      <div className="w-40"><Readout label="Report rate" value={rate ? rate.rateHz.toFixed(0) : null} unit="Hz" /></div>
      <dl className="grid grid-cols-[auto_auto] content-center gap-x-3 text-xs">
        {[['Mean', rate?.meanMs], ['Jitter', rate?.jitterMs], ['Min', rate?.minMs], ['Max', rate?.maxMs]].map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-slate-400">{k}</dt>
            <dd className="text-right font-bold tabular-nums text-slate-100">{v === undefined ? '--' : `${v.toFixed(2)} ms`}</dd>
          </React.Fragment>
        ))}
      </dl>
      <figure className="flex min-w-[10rem] flex-1 flex-col">
        <div className="flex min-h-[48px] flex-1 items-end gap-px border-b border-slate-700" aria-hidden="true">
          {gaps.map((g, i) => <span key={i} className="flex-1 bg-violet-400/80" style={{ height: `${(g / top) * 100}%` }} />)}
        </div>
        <figcaption className="flex justify-between text-xs text-slate-400">
          <span>Interval, last {gaps.length}</span><span>{total} reports</span>
        </figcaption>
      </figure>
    </div>
  );
}

/** Each byte of the report: offset, hex value (amber when it just changed) and one lamp per bit (7 to 0). */
function ByteStrip({ entry }) {
  return (
    <div data-hid-bytes className="flex flex-wrap gap-1 px-3 py-2">
      {Array.from(entry.bytes, (b, i) => (
        <div key={i} title={`byte ${i} = ${b} (${b.toString(2).padStart(8, '0')})`} className={`rounded border px-1 py-0.5 text-center ${entry.changed[i] ? 'border-amber-500/70 bg-amber-500/15' : 'border-slate-800 bg-slate-950'}`}>
          <div className="text-[10px] text-slate-400">{i}</div>
          <div className={`text-sm font-bold ${entry.changed[i] ? 'text-amber-300' : 'text-slate-100'}`}>{b.toString(16).padStart(2, '0')}</div>
          <div className="flex gap-px" aria-hidden="true">
            {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => <span key={bit} className={`h-1.5 w-[3px] ${(b >> bit) & 1 ? 'bg-violet-300' : 'bg-slate-700'}`} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Stick({ x, y, label }) {
  return (
    <figure className="text-center">
      <div className="relative h-20 w-20 rounded-full border border-slate-600 bg-slate-950">
        <span className="absolute inset-x-0 top-1/2 h-px bg-slate-700" />
        <span className="absolute inset-y-0 left-1/2 w-px bg-slate-700" />
        <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-300 shadow-[0_0_10px_2px] shadow-violet-500/70" style={{ left: `${share(x.value, x.min, x.max) * 100}%`, top: `${share(y.value, y.min, y.max) * 100}%` }} />
      </div>
      <figcaption className="mt-1 text-xs text-slate-300">{label} <b className="tabular-nums text-slate-100">{x.value}, {y.value}</b></figcaption>
    </figure>
  );
}

function Hat({ f }) {
  const steps = f.max - f.min + 1;
  const pressed = f.value >= f.min && f.value <= f.max;
  const angle = ((f.value - f.min) * 360) / steps;
  return (
    <figure className="text-center">
      <div className="relative h-20 w-20 rounded-full border border-slate-600 bg-slate-950">
        {pressed ? (
          <span className="absolute left-1/2 top-1/2 h-8 w-1.5 origin-bottom rounded bg-violet-300" style={{ transform: `translate(-50%, -100%) rotate(${angle}deg)` }} />
        ) : <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-500" />}
      </div>
      <figcaption className="mt-1 text-xs text-slate-300">Hat <b className="text-slate-100">{pressed ? (f.physical ? `${f.physical.value}${f.physical.unit}` : f.value) : 'released'}</b></figcaption>
    </figure>
  );
}

function AxisRow({ f, range, history }) {
  const pct = share(f.value, f.min, f.max) * 100;
  const zero = share(0, f.min, f.max) * 100; // signed ranges grow from their centre
  const points = history.map((v, i) => `${(i / Math.max(1, history.length - 1)) * 100},${20 - share(v, f.min, f.max) * 18 - 1}`).join(' ');
  return (
    <li className="grid grid-cols-[5.5rem_minmax(3rem,1fr)_3.5rem] items-center gap-x-2 px-3 py-0.5 @[1100px]:grid-cols-[6rem_minmax(5rem,1fr)_3.5rem_4rem_6rem_5rem]">
      <span className="truncate text-slate-300">{f.label}</span>
      <span className="relative h-3 rounded-sm border border-slate-700 bg-slate-950">
        <span className="absolute inset-y-0 bg-violet-400" style={{ left: `${Math.min(zero, pct)}%`, width: `${Math.abs(pct - zero)}%` }} />
        {range && <span className="absolute -inset-y-0.5 border-x-2 border-amber-300" style={{ left: `${share(range[0], f.min, f.max) * 100}%`, width: `${(share(range[1], f.min, f.max) - share(range[0], f.min, f.max)) * 100}%` }} />}
      </span>
      <b className="text-right tabular-nums text-slate-100">{f.value}</b>
      <span className="hidden text-right tabular-nums text-slate-300 @[1100px]:block">{f.physical ? `${f.physical.value} ${f.physical.unit}` : ''}</span>
      <span className="hidden tabular-nums text-slate-300 @[1100px]:block" title="Lowest and highest value seen">{range ? `${range[0]}..${range[1]}` : ''}</span>
      <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="hidden h-4 w-full text-violet-300 @[1100px]:block" aria-hidden="true">
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </li>
  );
}

function Controls({ entry, log, ranges }) {
  const fields = entry.fields.map((f, i) => ({ ...f, i }));
  const buttons = fields.filter(isButton);
  const hats = fields.filter(isHat);
  const axes = fields.filter((f) => f.type === 'value' && !isButton(f) && !isHat(f));
  const arrays = fields.filter((f) => f.type === 'array');
  const usage = (u) => axes.find((f) => f.page === 0x01 && f.usage === u);
  const pads = PADS.map(([x, y, label]) => ({ x: usage(x), y: usage(y), label })).filter((p) => p.x && p.y);
  const recent = log.filter((e) => e.reportId === entry.reportId).slice(-60);
  return (
    <>
      {(buttons.length > 0 || arrays.length > 0 || pads.length > 0 || hats.length > 0) && <PaneTitle>Buttons and sticks</PaneTitle>}
      {buttons.length > 0 && (
        <ul className="flex flex-wrap gap-1 px-3 py-2">
          {buttons.map((f) => (
            <li key={f.i} data-on={!!f.value} className={`flex h-7 min-w-[1.75rem] items-center justify-center rounded-full border px-1.5 text-xs font-bold ${f.value ? 'border-violet-300 bg-violet-400 text-slate-950 shadow-[0_0_10px_1px] shadow-violet-500/70' : 'border-slate-700 bg-slate-950 text-slate-300'}`} title={f.label}>
              {f.label.replace(/^Button /, '')}
            </li>
          ))}
        </ul>
      )}
      {arrays.map((f) => (
        <div key={f.i} className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="text-slate-300">{f.label} held:</span>
          {f.active.length ? f.active.map((n, k) => <span key={k} className="rounded border border-violet-400 bg-violet-500/20 px-2 py-0.5 font-bold text-violet-200">{n}</span>) : <span className="text-slate-400">nothing</span>}
        </div>
      ))}
      {(pads.length > 0 || hats.length > 0) && (
        <div className="flex flex-wrap items-start gap-5 px-3 py-2">
          {pads.map((p) => <Stick key={p.label} {...p} />)}
          {hats.map((f) => <Hat key={f.i} f={f} />)}
        </div>
      )}
      {axes.length > 0 && (
        <>
          <PaneTitle right={<span className="text-xs text-slate-400">amber brackets = range seen</span>}>Values</PaneTitle>
          <ul className="py-1">
            {axes.map((f) => <AxisRow key={f.i} f={f} range={ranges[`${entry.reportId}:${f.i}`]} history={recent.map((e) => e.fields[f.i]?.value ?? 0)} />)}
          </ul>
        </>
      )}
    </>
  );
}

const LOG_COLUMNS = [
  { key: 't', label: 'Time ms', align: 'right', width: '6rem', render: (e) => <span className="text-xs">{e.t.toFixed(1)}</span> },
  { key: 'gap', label: 'Delta', align: 'right', width: '4.5rem', render: (e) => <span className="text-xs">{e.gap === null ? '' : e.gap.toFixed(1)}</span> },
  { key: 'reportId', label: 'ID', align: 'right', width: '3rem', render: (e) => <span className="text-xs">{e.reportId}</span> },
  {
    key: 'hex', label: 'Data (changed bytes marked)',
    render: (e) => (
      <span className="flex flex-wrap gap-x-1.5 text-xs">
        {Array.from(e.bytes, (b, i) => <span key={i} className={e.changed[i] ? 'font-bold text-amber-300' : 'text-slate-200'}>{b.toString(16).padStart(2, '0')}</span>)}
      </span>
    )
  }
];

export default function HidLiveView({ state, monitor }) {
  const view = state.paused || state;
  const { log, latest } = view;
  const ids = Object.keys(latest).map(Number).sort((a, b) => a - b);
  const id = latest[state.reportId] ? state.reportId : ids[0];
  const entry = latest[id];
  const exportCsv = () => downloadText(`${fileStem(state.meta)}-report${id}.csv`, samplesToCsv(log.filter((e) => e.reportId === id)), 'text/csv');
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <PaneTitle
        right={(
          <>
            {ids.map((i) => (
              <button key={i} type="button" aria-pressed={i === id} onClick={() => monitor.selectReport(i)} className={`rounded border px-2 py-0.5 text-xs font-bold ${i === id ? 'border-violet-400 bg-violet-500/20 text-violet-200' : 'border-slate-700 text-slate-300'}`}>ID {i}</button>
            ))}
            <ToolbarButton icon={state.paused ? Play : Pause} label={state.paused ? 'Resume' : 'Freeze'} active={!!state.paused} disabled={!entry} onClick={monitor.togglePause} title="Freeze the display; reports are still collected" />
            <ToolbarButton icon={RotateCcw} title="Reset the seen ranges" disabled={!entry} onClick={monitor.resetRanges} />
          </>
        )}
      >
        Live report
      </PaneTitle>
      {!entry ? (
        <p className="px-4 py-6 text-center text-slate-300">Waiting for the first input report. Press a button or move a stick.</p>
      ) : (
        <>
          <RateMeter log={log} total={state.total} live={state.phase === 'open' && !state.paused && !state.playing} />
          <div className="px-3 text-xs text-slate-300">Report {entry.reportId}, {entry.bytes.length} bytes: <span className="font-bold text-slate-100">{hexDump(entry.bytes)}</span></div>
          {entry.unknownId && <div className="px-3 py-1 text-amber-300">Report id {entry.reportId} is not in this device&apos;s descriptor, so it is shown raw and not decoded.</div>}
          <ByteStrip entry={entry} />
          <Controls entry={entry} log={log} ranges={state.ranges} />
          <PaneTitle right={(
            <>
              <ToolbarButton icon={Download} label="CSV" title={`Export the logged report ${id} samples`} onClick={exportCsv} />
              <ToolbarButton icon={Trash2} label="Clear" onClick={monitor.clearLog} />
            </>
          )}
          >
            Report log
          </PaneTitle>
          <DataTable dense maxHeight={220} columns={LOG_COLUMNS} rows={log.slice(-60).reverse()} rowKey="seq" empty="No reports yet." />
        </>
      )}
    </div>
  );
}
