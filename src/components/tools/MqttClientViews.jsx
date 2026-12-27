/** Panes of the MQTT Client workbench. All state lives in MqttClientWorkbench. */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Copy, Eraser, Send, Trash2 } from 'lucide-react';
import { DataTable, ToolbarButton } from '../common/product';
import { hexDump, payloadToText, prettyJson } from '../../utils/mqttClient.js';
import { looksBinary, numericSeries, previewText } from '../../utils/mqttClientView.js';

export const FIELD = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none disabled:opacity-60';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

export const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour12: false });

const RetBadge = () => (
  <span className="shrink-0 rounded border border-violet-500/50 bg-violet-500/15 px-1 text-[10px] font-bold text-violet-300" title="Delivered as a retained message">RET</span>
);

export function PaneHead({ title, children }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-2.5 py-1.5">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

export function TopicTree({ rows, total, selected, collapsed, onToggle, onSelect, onCollapseAll, onExpandAll, search, onSearch }) {
  return (
    <section aria-label="Topic tree" className="flex h-80 shrink-0 flex-col border border-slate-800 bg-slate-950/60 @md:h-auto @md:min-h-0 @md:flex-1">
      <PaneHead title={`Topic tree (${total})`}>
        <ToolbarButton icon={ChevronsUpDown} title="Expand all" onClick={onExpandAll} />
        <ToolbarButton icon={ChevronsDownUp} title="Collapse all" onClick={onCollapseAll} />
      </PaneHead>
      <input aria-label="Filter messages" placeholder="filter topic or payload" value={search} onChange={(e) => onSearch(e.target.value)} className={`${FIELD} m-1.5 shrink-0`} />
      <div className="min-h-0 flex-1 overflow-auto pb-1">
        {rows.length === 0 && (
          <p className="px-2.5 py-2 text-xs text-slate-400">{total ? 'No topics match the filter.' : 'No topics yet. Only incoming messages build the tree.'}</p>
        )}
        {rows.map((r) => {
          const open = !collapsed.has(r.path);
          const on = selected === r.path;
          return (
            <div key={r.path} style={{ paddingLeft: 6 + r.depth * 14 }} className={`flex min-w-0 items-center gap-1 pr-2 text-xs ${on ? 'bg-sky-500/15' : 'hover:bg-slate-800/60'}`}>
              {r.hasChildren ? (
                <button type="button" onClick={() => onToggle(r.path)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${r.path}`} className="shrink-0 text-slate-300 hover:text-slate-50">
                  {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
              ) : <span className="w-3.5 shrink-0" />}
              <button type="button" data-topic={r.path} title={r.path} onClick={() => onSelect(r)} className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 text-left">
                <span className={`max-w-[60%] shrink-0 truncate font-bold ${on ? 'text-sky-200' : 'text-slate-100'}`}>{r.name || '(empty level)'}</span>
                {r.entry?.last.retain && <RetBadge />}
                {r.entry && <span className="min-w-0 flex-1 truncate text-emerald-300">= {previewText(r.entry.last.payload)}</span>}
                <span className="ml-auto shrink-0 pl-1 tabular-nums text-slate-300" title={r.hasChildren ? `${r.topics} topics, ${r.messages} messages` : `${r.messages} messages`}>
                  {r.hasChildren ? `${r.topics}t ${r.messages}m` : r.messages}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const FILTER_CHIPS = ['#', 'homeassistant/#', 'tele/#', 'stat/#', 'zigbee2mqtt/#', '$SYS/#'];
const SUB_COLOR = { active: 'text-emerald-300', example: 'text-amber-300', pending: 'text-amber-300', failed: 'text-rose-300', refused: 'text-rose-300' };

export function Subscriptions({ subs, filter, qos, onFilter, onQos, onAdd, onRemove, disabledReason }) {
  return (
    <section aria-label="Subscriptions" className="flex shrink-0 flex-col border border-slate-800 bg-slate-950/60">
      <PaneHead title={`Subscriptions (${subs.length})`} />
      <div className="flex gap-1 p-1.5">
        <input aria-label="Topic filter" placeholder="topic/filter/#" value={filter} disabled={!!disabledReason} onChange={(e) => onFilter(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onAdd()} spellCheck={false} className={`${FIELD} flex-1`} />
        <select aria-label="Subscribe QoS" value={qos} disabled={!!disabledReason} onChange={(e) => onQos(Number(e.target.value))} className={FIELD}>
          <option value={0}>QoS 0</option><option value={1}>QoS 1</option><option value={2}>QoS 2</option>
        </select>
        <ToolbarButton label="Subscribe" onClick={onAdd} disabled={!!disabledReason} title={disabledReason || undefined} />
      </div>
      <div className="flex flex-wrap gap-1 px-1.5 pb-1.5">
        {FILTER_CHIPS.map((f) => (
          <button key={f} type="button" disabled={!!disabledReason} onClick={() => onFilter(f)} className="rounded border border-slate-700 px-1.5 text-xs text-slate-300 hover:border-sky-500/60 hover:text-sky-300 disabled:opacity-50">{f}</button>
        ))}
      </div>
      <div className="max-h-24 overflow-auto border-t border-slate-800">
        {subs.length === 0 && <p className="px-2.5 py-1.5 text-xs text-slate-400">No subscriptions. They are sent again after each connect.</p>}
        {subs.map((s) => (
          <div key={s.filter} className="flex min-w-0 items-center gap-2 border-b border-slate-800/70 px-2.5 py-0.5 text-xs">
            <span className="min-w-0 flex-1 truncate font-bold text-sky-300" title={s.filter}>{s.filter}</span>
            <span className="shrink-0 text-slate-300">QoS {s.qos}{s.granted !== null && s.granted !== undefined ? `, granted ${s.granted}` : ''}</span>
            <span className={`shrink-0 ${SUB_COLOR[s.status] || 'text-slate-400'}`}>{s.status}</span>
            <button type="button" onClick={() => onRemove(s.filter)} disabled={!!disabledReason} aria-label={`Unsubscribe ${s.filter}`} className="shrink-0 text-slate-300 hover:text-rose-300 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function PayloadView({ bytes, mode }) {
  if (bytes.length === 0) return <p className="text-xs italic text-slate-400">Empty payload</p>;
  const pre = 'whitespace-pre-wrap break-all font-mono text-xs leading-relaxed';
  if (mode === 'hex') return <pre className="whitespace-pre font-mono text-xs leading-relaxed text-slate-100">{hexDump(bytes)}</pre>;
  if (mode === 'json' || mode === 'auto') {
    const pretty = prettyJson(bytes);
    if (pretty !== null) return <pre data-payload="json" className={`${pre} text-emerald-200`}>{pretty}</pre>;
  }
  if (mode === 'auto' && looksBinary(bytes)) return <pre className="whitespace-pre font-mono text-xs text-slate-100">{hexDump(bytes)}</pre>;
  return (
    <>
      {mode === 'json' && <p className="mb-1 text-xs text-amber-300">Not valid JSON; showing the text.</p>}
      <pre data-payload="text" className={`${pre} text-slate-100`}>{payloadToText(bytes)}</pre>
    </>
  );
}

const num = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3))));

export function HistoryChart({ history }) {
  const [field, setField] = useState(undefined);
  const { fields, field: chosen, points } = numericSeries(history, field);
  if (points.length < 2) {
    return <p className="px-2.5 py-2 text-xs text-slate-400">{points.length ? 'One numeric value so far; the chart starts at two.' : 'No numbers in this topic, so there is nothing to chart.'}</p>;
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const t0 = points[0].time;
  const span = points[points.length - 1].time - t0;
  const x = (p, i) => (span > 0 ? (p.time - t0) / span : i / (points.length - 1)) * 300;
  const y = (v) => (max === min ? 40 : 74 - ((v - min) / (max - min)) * 68);
  return (
    <div className="shrink-0 px-2.5 py-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
        {(fields.length > 1 || chosen) && (
          <select aria-label="Chart field" value={chosen} onChange={(e) => setField(e.target.value)} className={`${FIELD} py-0.5`}>
            {fields.map((f) => <option key={f} value={f}>{f || 'value'}</option>)}
          </select>
        )}
        <span>min <b className="text-slate-100">{num(min)}</b></span>
        <span>max <b className="text-slate-100">{num(max)}</b></span>
        <span>last <b className="text-sky-300">{num(values[values.length - 1])}</b></span>
      </div>
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label={`History of ${chosen || 'value'}`} className="mt-1 h-20 w-full border-b border-l border-slate-700 text-sky-300">
        <path d="M0 6H300M0 40H300M0 74H300" className="stroke-slate-800" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points.map((p, i) => `${x(p, i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} />
      </svg>
    </div>
  );
}

const Stat = ({ label, children }) => (
  <span className="flex items-baseline gap-1.5"><span className={LABEL}>{label}</span><b className="text-sm tabular-nums text-slate-100">{children}</b></span>
);

/** The selected topic: value, flags, numeric chart and earlier values. */
export function TopicDetail({ topic, message, latest, history, count, mode, onMode, onPick, onCopy, onUse, onClearRetained, clearReason }) {
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-800 px-2.5 py-1.5">
        <h3 data-testid="mqtt-selected" className="min-w-0 flex-1 basis-48 break-all text-sm font-bold text-sky-200">{topic}</h3>
        <ToolbarButton icon={Copy} label="Copy" title="Copy this value" onClick={() => onCopy(payloadToText(message.payload))} />
        <ToolbarButton icon={Send} label="Use in publish" onClick={onUse} />
        <ToolbarButton icon={Eraser} label="Clear retained" variant="danger" onClick={onClearRetained} disabled={!!clearReason} title={clearReason || 'Publish an empty retained message to this topic'} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800 px-2.5 py-1">
        <Stat label="Messages">{count}</Stat>
        <Stat label="QoS">{message.qos}</Stat>
        <Stat label="Retained">{message.retain ? 'yes' : 'no'}</Stat>
        <Stat label="Size">{message.payload.length} B</Stat>
        <Stat label={message.direction === 'out' ? 'Sent' : 'Received'}>{fmtTime(message.time)}</Stat>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto @sm:grid-cols-2 @sm:overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-col border-slate-800 @sm:border-r">
          <div className="flex shrink-0 items-center justify-between gap-2 px-2.5 pt-1.5">
            <span className={LABEL}>{latest ? 'Latest value' : 'Selected message'}</span>
            <select aria-label="Payload view" value={mode} onChange={(e) => onMode(e.target.value)} className={`${FIELD} py-0.5`}>
              <option value="auto">auto</option><option value="text">text</option><option value="json">JSON</option><option value="hex">hex</option>
            </select>
          </div>
          <div className="min-h-[4rem] flex-1 overflow-auto px-2.5 py-1.5"><PayloadView bytes={message.payload} mode={mode} /></div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col @sm:overflow-auto">
          <HistoryChart key={topic} history={history} />
          <div className="shrink-0 border-t border-slate-800">
            <DataTable
              dense
              rowKey="seq"
              selectedKey={message.seq}
              onRowClick={(m) => onPick(m.seq)}
              empty="No earlier values in the log."
              rows={[...history].reverse().slice(0, 100)}
              columns={[
                { key: 'time', label: 'Time', render: (m) => fmtTime(m.time) },
                { key: 'qos', label: 'QoS' },
                { key: 'value', label: 'Value', render: (m) => <span className="line-clamp-1 break-all">{m.retain ? '[RET] ' : ''}{previewText(m.payload)}</span> },
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublishPanel({ value, onChange, onPublish, primary, disabledReason, result }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 p-2">
      <input aria-label="Publish topic" placeholder="topic (no + or #)" value={value.topic} onChange={set('topic')} spellCheck={false} className={FIELD} />
      <textarea aria-label="Publish payload" placeholder={value.format === 'hex' ? 'de ad be ef' : 'payload'} value={value.payload} onChange={set('payload')} spellCheck={false} className={`${FIELD} min-h-[3.5rem] flex-1 resize-none`} />
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-300">
        <select aria-label="Payload format" value={value.format} onChange={set('format')} className={FIELD}>
          <option value="text">text</option><option value="hex">hex</option>
        </select>
        <select aria-label="Publish QoS" value={value.qos} onChange={(e) => onChange({ ...value, qos: Number(e.target.value) })} className={FIELD}>
          <option value={0}>QoS 0</option><option value={1}>QoS 1</option><option value={2}>QoS 2</option>
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={value.retain} onChange={set('retain')} /> retain</label>
        <ToolbarButton icon={Send} label="Publish" variant={primary ? 'primary' : 'ghost'} onClick={onPublish} disabled={!!disabledReason} title={disabledReason || undefined} />
        {disabledReason && <span className="text-slate-400">{disabledReason}</span>}
        {result && <span role="status" className={result.ok ? 'text-emerald-300' : 'text-rose-300'}>{result.text}</span>}
      </div>
    </div>
  );
}

export function MessageLog({ messages, selectedSeq, onPick, empty }) {
  return (
    <DataTable
      dense
      rowKey="seq"
      selectedKey={selectedSeq}
      onRowClick={onPick}
      empty={empty}
      rows={messages}
      columns={[
        { key: 'time', label: 'Time', render: (m) => fmtTime(m.time) },
        { key: 'direction', label: 'Dir', render: (m) => <span className={`font-bold ${m.direction === 'out' ? 'text-amber-300' : 'text-slate-300'}`}>{m.direction === 'out' ? 'OUT' : 'IN'}</span> },
        { key: 'topic', label: 'Topic', render: (m) => <span className="break-all text-sky-300">{m.topic}</span> },
        { key: 'qos', label: 'QoS' },
        { key: 'retain', label: 'Ret', render: (m) => (m.retain ? <RetBadge /> : '') },
        { key: 'payload', label: 'Payload', width: '45%', render: (m) => <span className="line-clamp-1 break-all">{previewText(m.payload)}</span> },
      ]}
    />
  );
}

export function SessionLog({ lines }) {
  if (!lines.length) return <p className="p-2.5 text-xs text-slate-400">Nothing yet. Connects, subscriptions and errors are listed here.</p>;
  return (
    <div className="space-y-0.5 p-2.5 text-xs">
      {[...lines].reverse().map((l, i) => (
        <div key={`${l.t}-${i}`} className={l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-slate-200'}>
          <span className="text-slate-400">{fmtTime(l.t)}</span> {l.text}
        </div>
      ))}
    </div>
  );
}

const HINTS = [
  {
    title: 'Home Assistant',
    body: 'The MQTT integration reads discovery configs under homeassistant/<component>/.../config and the state topics those configs name. Subscribe to homeassistant/# to see discovery.',
    filters: ['homeassistant/#'],
  },
  {
    title: 'Tasmota',
    body: 'Telemetry is on tele/<topic>/SENSOR and tele/<topic>/LWT (Online or Offline), results on stat/<topic>/RESULT. Commands go to cmnd/<topic>/<Command>, for example cmnd/plug/POWER with ON, OFF or TOGGLE.',
    filters: ['tele/#', 'stat/#'],
  },
  {
    title: 'zigbee2mqtt',
    body: 'Device state is JSON under zigbee2mqtt/<friendly name>, bridge information under zigbee2mqtt/bridge/#. Control a device by publishing {"state":"ON"} to zigbee2mqtt/<friendly name>/set.',
    filters: ['zigbee2mqtt/#'],
  },
];

export function Guide({ onPick, disabledReason }) {
  return (
    <div className="space-y-2 p-2.5 text-xs">
      {HINTS.map((h) => (
        <div key={h.title}>
          <span className="font-bold text-slate-100">{h.title}. </span>
          <span className="leading-snug text-slate-300">{h.body} </span>
          {h.filters.map((f) => (
            <button key={f} type="button" disabled={!!disabledReason} onClick={() => onPick(f)} className="mr-1 rounded border border-slate-700 px-1.5 text-sky-300 hover:border-sky-500/60 disabled:opacity-50">use {f}</button>
          ))}
        </div>
      ))}
    </div>
  );
}
