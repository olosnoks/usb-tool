import React from 'react';
import { Circle, Download, FileText, Play, Plus, Repeat, Send, Square, Upload, X } from 'lucide-react';
import { DataTable } from '../../common/product';
import { decodeJ1939Frame, decodeJ1939Pgn, j1939PgnName } from '../../../utils/canTools';
import { hexByte, hexBytes } from '../../../utils/canBusAnalysis';
import { Check, FIELD, Head, KEY, KEY_DANGER, KEY_WARN, LABEL } from './shared';

/** Transmit list: each row can be sent once or cyclically. */
export function TransmitView({ rows, cyclic, onChange, onAdd, onRemove, onSend, onToggle, onStopAll, sent, blocked }) {
  const why = blocked || undefined;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Head title="Transmit list" note="Sending on a vehicle bus can move actuators, unlock doors or set fault codes. Only transmit on a bus you own.">
        <button type="button" className={KEY} onClick={onAdd}><Plus className="h-3.5 w-3.5" /> Add frame</button>
        <button type="button" className={KEY_WARN} onClick={onStopAll} disabled={!Object.keys(cyclic).length}><Square className="h-3.5 w-3.5" /> Stop all</button>
      </Head>
      {blocked && <p className="text-xs text-amber-300" data-testid="can-tx-blocked">Transmit is off: {blocked}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] border-collapse text-xs">
          <thead>
            <tr>
              {['ID (hex)', 'Flags', 'Data (hex bytes)', 'Every ms', 'Sent', ''].map((h, i) => (
                <th key={i} className="border-b border-slate-700 bg-slate-900 px-2 py-1 text-left font-bold uppercase tracking-wide text-slate-300">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, n) => {
              const running = !!cyclic[r.key];
              const set = (patch) => onChange(r.key, patch);
              return (
                <tr key={r.key} className={`border-b border-slate-800 ${running ? 'bg-pink-500/10' : ''}`}>
                  <td className="px-2 py-1"><input aria-label={`ID of frame ${n + 1}`} value={r.id} onChange={(e) => set({ id: e.target.value })} className={`${FIELD} w-24 font-bold uppercase !text-pink-300`} /></td>
                  <td className="px-2 py-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Check label="29-bit" checked={r.ext} onChange={(v) => set({ ext: v })} />
                      <Check label="RTR" checked={r.rtr} onChange={(v) => set({ rtr: v })} />
                      <Check label="FD" checked={r.fd} disabled={r.rtr} onChange={(v) => set({ fd: v })} title="Needs an FD data rate on the adapter strip" />
                      {r.fd && !r.rtr && <Check label="BRS" checked={r.brs} onChange={(v) => set({ brs: v })} />}
                    </span>
                  </td>
                  <td className="px-2 py-1">
                    {r.rtr
                      ? <label className="flex items-center gap-1 text-slate-300">request <input type="number" min="0" max="8" value={r.rtrDlc} onChange={(e) => set({ rtrDlc: e.target.value })} className={`${FIELD} w-14`} /> bytes</label>
                      : <input aria-label={`Data of frame ${n + 1}`} value={r.data} onChange={(e) => set({ data: e.target.value })} className={`${FIELD} w-full min-w-[13rem] uppercase`} />}
                  </td>
                  <td className="px-2 py-1"><input aria-label={`Period of frame ${n + 1}`} type="number" min="5" value={r.interval} onChange={(e) => set({ interval: e.target.value })} className={`${FIELD} w-20`} /></td>
                  <td className="px-2 py-1 text-right font-bold tabular-nums text-slate-100">{sent[r.key] || 0}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right">
                    <span className="inline-flex gap-1">
                      <button type="button" className={KEY} disabled={!!blocked} title={why} onClick={() => onSend(r)}><Send className="h-3.5 w-3.5" /> Send</button>
                      <button type="button" className={running ? KEY_WARN : KEY} disabled={!!blocked} title={why} aria-pressed={running} onClick={() => onToggle(r)}><Repeat className="h-3.5 w-3.5" /> {running ? 'Stop' : 'Cyclic'}</button>
                      <button type="button" className={KEY} aria-label={`Remove frame ${n + 1}`} onClick={() => onRemove(r.key)}><X className="h-3.5 w-3.5" /></button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="py-4 text-center text-xs text-slate-300">The list is empty. Add a frame.</p>}
      </div>
    </div>
  );
}

/** Record, export, open and replay. */
export function LogView({ recording, logCount, summary, onRecord, onStopRecord, onExport, onOpen, onView, hasFrames, replay, speed, setSpeed, loop, setLoop, onReplay, onStopReplay, blocked, recordBlocked, viewBlocked, dbc }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Head title="Record and export" />
      <div className="flex flex-wrap items-center gap-1.5">
        {!recording
          ? <button type="button" className={KEY_DANGER} disabled={!!recordBlocked} title={recordBlocked || undefined} onClick={onRecord}><Circle className="h-3.5 w-3.5 fill-current" /> Start recording</button>
          : <button type="button" className={KEY_DANGER} onClick={onStopRecord}><Square className="h-3.5 w-3.5" /> Stop ({logCount} frames)</button>}
        <button type="button" className={KEY} disabled={!hasFrames} onClick={() => onExport('candump')}><Download className="h-3.5 w-3.5" /> candump .log</button>
        <button type="button" className={KEY} disabled={!hasFrames} onClick={() => onExport('csv')}><Download className="h-3.5 w-3.5" /> CSV{dbc ? ' + signals' : ''}</button>
        <button type="button" className={KEY} onClick={onOpen}><Upload className="h-3.5 w-3.5" /> Open candump log</button>
        <button type="button" className={KEY} disabled={!hasFrames || !!viewBlocked} title={viewBlocked || undefined} onClick={onView}><FileText className="h-3.5 w-3.5" /> View in trace</button>
      </div>
      <p className="text-xs text-slate-100" data-testid="can-log-summary">{summary}</p>
      <Head title="Replay onto the bus" note="original spacing, scaled by speed" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5"><span className={LABEL}>Speed</span>
          <select value={speed} onChange={(e) => setSpeed(e.target.value)} className={FIELD}>
            {[0.25, 0.5, 1, 2, 4, 10].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <Check label="loop" checked={loop} onChange={setLoop} />
        {!replay
          ? <button type="button" className={KEY_WARN} disabled={!!blocked || !hasFrames} title={blocked || undefined} onClick={onReplay}><Play className="h-3.5 w-3.5" /> Replay onto bus</button>
          : <button type="button" className={KEY_WARN} onClick={onStopReplay}><Square className="h-3.5 w-3.5" /> Stop replay</button>}
      </div>
      {replay && (
        <div className="flex items-center gap-2 text-xs text-slate-100">
          <progress value={replay.done} max={replay.total} className="h-2 w-64 accent-pink-400" />
          <span className="tabular-nums">{replay.done} / {replay.total}</span>
        </div>
      )}
      {blocked && <p className="text-xs text-amber-300">Replay is off: {blocked}</p>}
      <p className="text-xs text-slate-300">On a vehicle, replayed frames can unlock doors, move gauges or set fault codes. Only replay onto buses you own.</p>
    </div>
  );
}

const signalLine = (signals) => (
  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-slate-300">
    {signals.map((sg, i) => (
      <span key={i}>{sg.name}: <span className={sg.value === null && !sg.text ? 'text-slate-400' : 'font-bold text-emerald-300'}>{sg.value !== null ? sg.value : sg.text}</span>{sg.value !== null && sg.unit ? ` ${sg.unit}` : ''}{sg.value !== null && sg.text ? ` (${sg.text})` : ''}</span>
    ))}
  </span>
);
const addr = (v) => v.toString(16).toUpperCase().padStart(2, '0');

export function J1939View({ messages, transfers, pgn, setPgn, da, setDa, sa, setSa, onRequest, blocked }) {
  const rows = messages
    .filter((m) => m.isExtended && !m.rtr)
    .map((m) => ({ m, d: decodeJ1939Frame(m) }))
    .sort((a, b) => a.d.pgn - b.d.pgn || a.d.sa - b.d.sa);
  const name = (d) => <span><b className="text-emerald-300">{d.acronym} </b><span className="text-slate-300">{d.name || 'unknown PGN'}</span></span>;
  const columns = [
    { key: 'pgn', label: 'PGN', render: ({ d }) => <b className="text-pink-300">{d.pgn}</b> },
    { key: 'name', label: 'Name', render: ({ d }) => name(d) },
    { key: 'sa', label: 'SA', render: ({ d }) => addr(d.sa) },
    { key: 'da', label: 'DA', render: ({ d }) => (d.pdu1 ? addr(d.da) : 'all') },
    { key: 'pri', label: 'Pri', align: 'right', render: ({ d }) => d.priority },
    { key: 'data', label: 'Data and signals', render: ({ m, d }) => <span><b className="text-slate-100">{Array.from(m.data).map(hexByte).join(' ')}</b>{d.signals.length > 0 && signalLine(d.signals)}</span> },
    { key: 'count', label: 'Count', align: 'right', render: ({ m }) => m.count }
  ];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Head title="J1939" note="29-bit IDs as priority, PGN and source address">
        <span className={LABEL}>Request PGN</span>
        <input aria-label="PGN to request" value={pgn} onChange={(e) => setPgn(e.target.value)} title="Decimal (65262) or hex (0xFEEE)" className={`${FIELD} w-24`} />
        <span className="text-xs text-slate-300">to</span>
        <input aria-label="Destination address" value={da} onChange={(e) => setDa(e.target.value)} title="Destination address (hex); FF = global" className={`${FIELD} w-12`} />
        <span className="text-xs text-slate-300">from</span>
        <input aria-label="Source address" value={sa} onChange={(e) => setSa(e.target.value)} title="Your source address (hex); F9 is the off-board diagnostic tool address" className={`${FIELD} w-12`} />
        <button type="button" className={KEY} disabled={!!blocked} title={blocked || undefined} onClick={onRequest}><Send className="h-3.5 w-3.5" /> Request</button>
      </Head>
      {transfers.length > 0 && (
        <div data-testid="can-j1939-tp" className="flex flex-col gap-1 rounded border border-pink-500/40 bg-pink-500/10 p-2 text-xs">
          <span className="font-bold uppercase tracking-wide text-slate-100">Multi-packet messages (reassembled)</span>
          {transfers.map((t) => (
            <div key={t.key} className="flex flex-wrap items-baseline gap-x-3">
              <b className="text-pink-300">{t.pgn}</b>
              {name(j1939PgnName(t.pgn))}
              <span className="text-slate-300">SA {addr(t.sa)} · {t.data.length} bytes in {t.packets} packets · {t.bam ? 'BAM' : 'RTS/CTS'}</span>
              {signalLine(decodeJ1939Pgn(t.pgn, t.data))}
              <span className="break-all text-slate-400">{hexBytes(t.data)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <DataTable dense columns={columns} rows={rows} rowKey={({ m }) => m.id} empty="No 29-bit frames yet. Start the capture on a J1939 or NMEA 2000 network, or open a log." />
      </div>
    </div>
  );
}
