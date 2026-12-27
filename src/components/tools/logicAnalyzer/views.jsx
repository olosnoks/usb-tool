import React, { useState } from 'react';
import { Download, Plus, Trash2, Wand2 } from 'lucide-react';
import { DECODERS, i2cTransactions, measureChannel } from '../../../utils/logicDecoders';
import { DataTable, ToolbarButton } from '../../common/product';
import { channelClass, fmtHz, fmtTime } from './format';

const PARAM_CHOICES = {
  parity: ['none', 'even', 'odd', 'mark', 'space'],
  dataBits: [5, 6, 7, 8, 9],
  stopBits: [1, 1.5, 2],
  mode: [0, 1, 2, 3],
  wordSize: [8, 16, 32],
  order: ['GRB', 'RGB', 'BRG'],
  protocol: ['nec', 'rc5'],
  bitrate: [125000, 250000, 500000, 1000000]
};

export const field = 'rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100 focus:border-teal-500 focus:outline-none';
const KIND_TEXT = { error: 'text-rose-300', control: 'text-emerald-300', data: 'text-teal-200' };

/** The decoder stack (one row each under the channels) and the selected one's settings. */
export function DecoderSettings({ results, activeKey, channels, onSelect, onAdd, onRemove, onPart, onStack, onGuessBaud, hasData }) {
  const active = results.find((r) => r.key === activeKey) || results[0];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Protocol decoders</h3>
        <label className="flex items-center gap-1 text-slate-300">
          <Plus className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
          <select aria-label="Add decoder" value="" onChange={(e) => e.target.value && onAdd(e.target.value)} className={field}>
            <option value="">Add decoder</option>
            {Object.entries(DECODERS).map(([id, d]) => <option key={id} value={id}>{d.label}</option>)}
          </select>
        </label>
      </div>
      <ul className="divide-y divide-slate-800 border-y border-slate-800">
        {results.map((r) => (
          <li key={r.key} className={`flex items-center gap-2 px-1 ${r.key === active?.key ? 'bg-teal-500/15' : ''}`}>
            <button type="button" onClick={() => onSelect(r.key)} aria-pressed={r.key === active?.key} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1 text-left">
              <span className="truncate font-bold text-slate-100">{DECODERS[r.id].label}</span>
              <span className="whitespace-nowrap text-slate-300">
                {r.items.length} items{r.stackDef ? ` · ${r.stacked.length} stacked` : ''}
                {r.errors ? <span className="text-rose-300"> · {r.errors} errors</span> : null}
              </span>
            </button>
            <button type="button" onClick={() => onRemove(r.key)} aria-label={`Remove ${DECODERS[r.id].label} decoder`} className="p-1 text-slate-400 hover:text-rose-300">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        {!results.length && <li className="px-1 py-2 text-slate-300">No decoder. Add one to label the traffic.</li>}
      </ul>
      {active && (
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
          {Object.entries(active.channelsMap).map(([role, ch]) => (
            <React.Fragment key={role}>
              <label htmlFor={`la-role-${role}`} className="font-bold uppercase text-slate-300">{role}</label>
              <select id={`la-role-${role}`} value={ch} onChange={(e) => onPart('channels', role, Number(e.target.value))} className={field}>
                {role === 'miso' || role === 'cs' ? <option value={-1}>none</option> : null}
                {channels.map((c) => <option key={c.id} value={c.id}>D{c.id}{c.name !== `D${c.id}` ? ` ${c.name}` : ''}</option>)}
              </select>
            </React.Fragment>
          ))}
          {Object.entries(active.params).map(([key, value]) => (
            <React.Fragment key={key}>
              <label htmlFor={`la-param-${key}`} className="text-slate-300">{key}</label>
              {typeof value === 'boolean' ? (
                <input id={`la-param-${key}`} type="checkbox" checked={value} onChange={(e) => onPart('params', key, e.target.checked)} className="justify-self-start accent-teal-500" />
              ) : PARAM_CHOICES[key] ? (
                <select id={`la-param-${key}`} value={value} onChange={(e) => onPart('params', key, typeof value === 'number' ? Number(e.target.value) : e.target.value)} className={field}>
                  {PARAM_CHOICES[key].map((o) => <option key={o} value={o}>{key === 'bitrate' ? `${o / 1000} kbit/s` : o}</option>)}
                </select>
              ) : (
                <input id={`la-param-${key}`} type="number" value={value} onChange={(e) => onPart('params', key, Number(e.target.value))} className={`w-full ${field}`} />
              )}
            </React.Fragment>
          ))}
          {DECODERS[active.id].stack && (
            <>
              <label htmlFor="la-stack" className="font-bold uppercase text-slate-300">Stack</label>
              <select id="la-stack" value={active.stackDef ? active.stackDef.id : ''} onChange={(e) => onStack(e.target.value)} className={field}>
                <option value="">none</option>
                {DECODERS[active.id].stack.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </>
          )}
          {active.stackDef && Object.entries(active.stackDef.params).map(([key, value]) => (
            <React.Fragment key={key}>
              <label htmlFor={`la-stackparam-${key}`} className="text-slate-300">{key}</label>
              <input id={`la-stackparam-${key}`} type="number" value={active.params[key] ?? value} onChange={(e) => onPart('params', key, Number(e.target.value))} className={`w-full ${field}`} />
            </React.Fragment>
          ))}
          {active.id === 'uart' && (
            <ToolbarButton icon={Wand2} label="Auto-baud" onClick={onGuessBaud} disabled={!hasData} title="Guess the baud rate from the shortest pulses" />
          )}
        </div>
      )}
    </div>
  );
}

const textOf = (items) => items.filter((d) => d.type === 'uart')
  .map((d) => (d.byte === 10 || d.byte === 13 || d.byte === 9 || (d.byte >= 32 && d.byte < 127) ? String.fromCharCode(d.byte) : `\\x${d.byte.toString(16).padStart(2, '0')}`))
  .join('');

function StreamView({ result }) {
  if (!result?.items.length) return <p className="p-3 text-slate-300">Nothing decoded yet.</p>;
  if (result.id === 'i2c') {
    return (
      <div className="p-2 leading-relaxed">
        {i2cTransactions(result.items).map((t, i) => (
          <div key={i} className={t.nacked ? 'text-rose-300' : 'text-slate-100'}>
            {t.read ? 'READ ' : 'WRITE'} 0x{t.addr.toString(16).toUpperCase().padStart(2, '0')}{t.name ? ` (${t.name})` : ''}: {t.bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') || '-'}{!t.ack ? ' [address NACK]' : ''}
          </div>
        ))}
      </div>
    );
  }
  if (result.id === 'uart') return <pre className="whitespace-pre-wrap break-all p-2 text-sm leading-relaxed text-amber-200">{textOf(result.items)}</pre>;
  if (result.id === 'ws2812') {
    return (
      <div className="flex flex-wrap gap-1 p-2">
        {result.items.filter((d) => d.type === 'led').map((d, i) => (
          // The LED's own colour is data, not theme.
          <span key={i} title={d.label} className="h-6 w-6 rounded border border-slate-700" style={{ background: `rgb(${d.r},${d.g},${d.b})` }} />
        ))}
      </div>
    );
  }
  return <p className="p-3 text-slate-300">The stream view covers I2C, UART and WS2812. Use the table for {DECODERS[result.id].label}.</p>;
}

function Measurements({ samples, rate, channels, cursorA, cursorB }) {
  const [between, setBetween] = useState(false);
  const from = Math.max(0, Math.min(cursorA, cursorB));
  const to = Math.min(samples.length, Math.max(cursorA, cursorB) + 1);
  const span = between ? samples.subarray(from, to) : samples;
  const rows = channels.map((c) => ({ ...c, m: measureChannel(span, c.id, rate) }));
  const us = (v) => (v === null || v === undefined ? '-' : fmtTime(v / 1e6));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-2 py-1 text-slate-300">
        <span>Range:</span>
        <ToolbarButton label="Whole capture" active={!between} onClick={() => setBetween(false)} />
        <ToolbarButton label="Cursor A to B" active={between} onClick={() => setBetween(true)} />
        <span>{fmtTime(span.length / rate)}</span>
      </div>
      <DataTable
        dense
        rowKey="id"
        rows={rows}
        columns={[
          { key: 'ch', label: 'Ch', render: (r) => <span className={`font-bold ${channelClass(r.id).text}`}>D{r.id}</span> },
          { key: 'name', label: 'Name' },
          { key: 'edges', label: 'Edges', align: 'right', render: (r) => `${r.m.edges}${r.m.level !== null ? ` (stuck ${r.m.level ? 'high' : 'low'})` : ''}` },
          { key: 'freq', label: 'Freq', align: 'right', render: (r) => (r.m.frequency ? fmtHz(r.m.frequency) : '-') },
          { key: 'duty', label: 'Duty', align: 'right', render: (r) => (r.m.duty !== null ? `${r.m.duty.toFixed(1)}%` : '-') },
          { key: 'min', label: 'Min pulse', align: 'right', render: (r) => us(r.m.minPulseUs) },
          { key: 'max', label: 'Max pulse', align: 'right', render: (r) => us(r.m.maxPulseUs) }
        ]}
      />
      <p className="px-2 py-1 text-slate-300">Frequency and duty assume a regular signal; for bursty traffic, use the cursors.</p>
    </>
  );
}

const TABS = [['table', 'Decoded data'], ['stream', 'Stream'], ['measure', 'Measurements']];

/** Decoded table (click a row to jump), text stream and channel measurements. */
export function ResultsPane({ result, rate, samples, channels, cursorA, cursorB, onJump, onCsv }) {
  const [tab, setTab] = useState('table');
  const [layer, setLayer] = useState('stacked');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const useStack = !!result?.stackDef && layer === 'stacked';
  const all = result ? (useStack ? result.stacked : result.items) : [];
  const needle = filter.trim().toLowerCase();
  const matches = all.map((it, i) => ({ ...it, i })).filter((it) => !needle || `${it.type} ${it.label}`.toLowerCase().includes(needle));
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-1">
        {TABS.map(([id, label]) => <ToolbarButton key={id} label={label} active={tab === id} onClick={() => setTab(id)} />)}
        {tab === 'table' && (
          <>
            {result?.stackDef && (
              <select aria-label="Table layer" value={layer} onChange={(e) => { setLayer(e.target.value); setSelected(null); }} className={field}>
                <option value="stacked">{result.stackDef.label}</option>
                <option value="base">{DECODERS[result.id].label} (raw)</option>
              </select>
            )}
            <input aria-label="Filter decoded data" placeholder="Filter (e.g. 0x76, NACK)" value={filter} onChange={(e) => setFilter(e.target.value)} className={`w-44 ${field}`} />
            <span className="text-slate-300">{needle ? `${matches.length} of ${all.length}` : `${all.length} rows`}</span>
            <ToolbarButton icon={Download} label="CSV" onClick={() => onCsv(all, useStack ? result.stackDef.id : result.id)} disabled={!all.length} title="Export these rows as CSV" />
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'table' && (
          <>
            <DataTable
              dense
              rowKey="i"
              rows={matches.slice(0, 2000)}
              selectedKey={selected}
              onRowClick={(row) => { setSelected(row.i); onJump(row.start); }}
              empty={needle ? 'No row matches the filter.' : samples.length ? 'Nothing decoded on these channels. Check the channel mapping and options.' : 'Capture or open a file to decode.'}
              columns={[
                { key: 'time', label: 'Time', render: (r) => fmtTime(r.start / rate) },
                { key: 'dur', label: 'Duration', render: (r) => fmtTime((r.end - r.start) / rate) },
                { key: 'type', label: 'Type' },
                { key: 'label', label: 'Decoded', render: (r) => <span className={`font-bold ${KIND_TEXT[r.kind] || KIND_TEXT.data}`}>{r.label}</span> }
              ]}
            />
            {matches.length > 2000 && <p className="px-2 py-1 text-slate-300">Showing the first 2000 of {matches.length}; export CSV for all.</p>}
          </>
        )}
        {tab === 'stream' && <StreamView result={result} />}
        {tab === 'measure' && <Measurements samples={samples} rate={rate} channels={channels} cursorA={cursorA} cursorB={cursorB} />}
      </div>
    </div>
  );
}
