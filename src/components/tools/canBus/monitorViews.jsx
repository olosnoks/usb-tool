import React, { useEffect, useRef } from 'react';
import { DataTable } from '../../common/product';
import { decodeFrame } from '../../../utils/canTools';
import { hexByte, hexBytes, hexId, frameKey } from '../../../utils/canBusAnalysis';
import { Head, Plot } from './shared';

const HOT_MS = 600;
const signalText = (s) => `${s.name}=${s.text ?? s.value}${s.unit && s.text == null ? ` ${s.unit}` : ''}`;
const typeText = (f) => `${f.isExtended ? '29b' : '11b'}${f.fd ? (f.brs ? ' FD/BRS' : ' FD') : ''}${f.rtr ? ' RTR' : ''}`;

/** Data bytes; the ones that changed recently are lit. */
export function Bytes({ frame, now }) {
  if (frame.rtr) return <span className="text-slate-300">remote request, {frame.dlc} byte{frame.dlc === 1 ? '' : 's'}</span>;
  return (
    <span className="inline-flex flex-wrap gap-x-0.5 gap-y-0.5 font-bold tabular-nums">
      {Array.from(frame.data).map((b, i) => {
        const hot = frame.hot?.[i] !== undefined && now - frame.hot[i] < HOT_MS;
        return <span key={i} data-hot={hot || undefined} className={`rounded-sm px-0.5 ${hot ? 'bg-pink-400 text-slate-950' : 'text-slate-100'}`}>{hexByte(b)}</span>;
      })}
    </span>
  );
}

function Scroller({ follow, depend, children }) {
  const box = useRef(null);
  useEffect(() => {
    const el = box.current?.firstElementChild;
    if (follow && el) el.scrollTop = el.scrollHeight;
  }, [follow, depend]);
  return (
    <div className="relative min-h-[260px] flex-1 rounded border border-slate-800 bg-slate-950/80">
      <div ref={box} className="absolute inset-0">{children}</div>
    </div>
  );
}

/** Chronological view: one row per frame. */
export function TraceView({ rows, dbc, t0, follow, selected, onSelect, empty }) {
  const columns = [
    { key: 't', label: 'Time s', align: 'right', render: (f) => ((f.t - t0) / 1000).toFixed(3) },
    { key: 'dir', label: 'Dir', render: (f) => <span className={f.tx ? 'font-bold text-amber-300' : 'text-slate-300'}>{f.tx ? 'Tx' : 'Rx'}</span> },
    { key: 'id', label: 'ID', render: (f) => <span className="font-bold text-pink-300">{hexId(f)}</span> },
    { key: 'dlc', label: 'DLC', align: 'right', render: (f) => f.dlc },
    { key: 'data', label: 'Data', render: (f) => <span className="whitespace-nowrap font-bold tabular-nums text-slate-100">{f.rtr ? 'RTR' : hexBytes(f.data)}</span> },
    {
      key: 'dec', label: 'Decoded', render: (f) => {
        const d = dbc && !f.rtr ? decodeFrame(dbc, f) : null;
        if (!d) return <span className="text-slate-400">{f.isExtended ? typeText(f) : ''}</span>;
        return <span className="block max-w-[26rem] truncate"><b className="text-emerald-300">{d.name}</b> <span className="text-slate-300">{d.signals.map(signalText).join('  ')}</span></span>;
      }
    }
  ];
  return (
    <Scroller follow={follow} depend={rows.length ? rows[rows.length - 1].seq : 0}>
      <DataTable dense columns={columns} rows={rows} rowKey="seq" onRowClick={(f) => onSelect(frameKey(f))} empty={empty} />
    </Scroller>
  );
}

/** Overwrite view: one row per ID, updated in place. */
export function ByIdView({ rows, dbc, now, selected, onSelect, empty }) {
  const columns = [
    {
      key: 'id', label: 'ID', render: (m) => (
        <span className="whitespace-nowrap">
          <b className="text-pink-300">{hexId(m)}</b>
          {dbc && <span className="ml-2 text-emerald-300">{decodeFrame(dbc, m)?.name}</span>}
        </span>
      )
    },
    { key: 'dlc', label: 'DLC', align: 'right', render: (m) => m.dlc },
    { key: 'data', label: 'Data', render: (m) => <Bytes frame={m} now={now} /> },
    { key: 'period', label: 'Period ms', align: 'right', render: (m) => (m.periodMs ? Math.round(m.periodMs) : '--') },
    { key: 'rate', label: 'Hz', align: 'right', render: (m) => (m.periodMs ? (1000 / m.periodMs).toFixed(m.periodMs > 100 ? 1 : 0) : '--') },
    { key: 'count', label: 'Count', align: 'right', render: (m) => <span className="text-slate-100">{m.count}</span> }
  ];
  return (
    <Scroller>
      <DataTable dense columns={columns} rows={rows} rowKey={frameKey} selectedKey={selected} onRowClick={(m) => onSelect(frameKey(m))} empty={empty} />
    </Scroller>
  );
}

/** The selected ID: bits of the last frame and its decoded signals. */
export function Inspector({ message, dbc, now }) {
  if (!message) return <p className="text-xs text-slate-300">Select a row to see its bits and decoded signals.</p>;
  const dec = dbc && !message.rtr ? decodeFrame(dbc, message) : null;
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="can-inspector">
      <Head title={`ID ${hexId(message)}`} note={`${typeText(message)}${dec ? ` · ${dec.name}` : ''}`} />
      {message.rtr ? <Bytes frame={message} now={now} /> : (
        <table className="w-full border-collapse text-center text-xs tabular-nums">
          <thead>
            <tr className="text-slate-400">
              <th className="px-1 text-left font-bold">Byte</th>
              {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => <th key={b} className="font-bold">b{b}</th>)}
              <th className="px-1 font-bold">Hex</th>
            </tr>
          </thead>
          <tbody>
            {Array.from(message.data.slice(0, 16)).map((v, i) => (
              <tr key={i} className="border-t border-slate-800">
                <td className="px-1 text-left text-slate-300">{i}</td>
                {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => (
                  <td key={b} className={(v >> b) & 1 ? 'bg-pink-500/25 font-bold text-pink-200' : 'text-slate-400'}>{(v >> b) & 1}</td>
                ))}
                <td className="px-1 font-bold text-slate-100">{hexByte(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {dec && dec.signals.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {dec.signals.map((s) => (
            <React.Fragment key={s.name}>
              <dt className="text-slate-300">{s.name}</dt>
              <dd className="text-right font-bold tabular-nums text-slate-100">{s.text ?? s.value} <span className="font-normal text-slate-400">{s.unit}</span></dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {!dec && <p className="text-xs text-slate-300">{dbc ? 'The DBC has no message with this ID.' : 'Load a DBC to decode signals.'}</p>}
    </div>
  );
}

/** DBC signal panel: live values, range and a small plot each. */
export function SignalsView({ series, selected, onSelect }) {
  const current = series.find((s) => s.key === selected) || series[0];
  const columns = [
    { key: 'message', label: 'Message', render: (s) => <span><b className="text-pink-300">{hexId(s)}</b> <span className="text-slate-300">{s.message}</span></span> },
    { key: 'name', label: 'Signal', render: (s) => <span className="text-slate-100">{s.name}</span> },
    { key: 'value', label: 'Value', align: 'right', render: (s) => <b className="text-slate-100">{s.text ?? s.value}</b> },
    { key: 'unit', label: 'Unit', render: (s) => s.unit },
    { key: 'min', label: 'Min', align: 'right', render: (s) => s.min },
    { key: 'max', label: 'Max', align: 'right', render: (s) => s.max },
    { key: 'plot', label: 'History', render: (s) => <Plot values={s.series} height={18} /> }
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {current && (
        <div className="shrink-0 rounded border border-slate-800 bg-slate-950 p-2" data-testid="can-signal-plot">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-300">{current.message} · {current.name}</span>
            <span className="text-2xl font-bold tabular-nums text-pink-300">{current.text ?? current.value} <span className="text-xs text-slate-400">{current.unit}</span></span>
          </div>
          <Plot values={current.series} height={70} className="w-full text-pink-300" />
          <div className="flex justify-between text-xs tabular-nums text-slate-400"><span>min {current.min}</span><span>max {current.max}</span></div>
        </div>
      )}
      <Scroller>
        <DataTable dense columns={columns} rows={series} rowKey="key" selectedKey={current?.key} onRowClick={(s) => onSelect(s.key)} empty="No frame in this capture matches a message in the DBC." />
      </Scroller>
    </div>
  );
}
