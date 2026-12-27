import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Eye, EyeOff, Lock } from 'lucide-react';
import { DataTable, SplitPane } from '../common/product';
import {
  SECRET_MASK, buildGattModel, hex16, toHex, utf8Preview,
} from '../../utils/btsnoop.js';

/** Views of the Bluetooth HCI log viewer: packet list, layer tree, hex pane, GATT, connections, devices. */

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

// Full static class strings per layer: row tint, badge, tree marker.
export const LAYERS = {
  cmd: { label: 'HCI_CMD', row: 'bg-amber-500/10', text: 'text-amber-300', bar: 'bg-amber-400' },
  evt: { label: 'HCI_EVT', row: '', text: 'text-slate-300', bar: 'bg-slate-400' },
  adv: { label: 'LE_ADV', row: 'bg-teal-500/10', text: 'text-teal-300', bar: 'bg-teal-400' },
  acl: { label: 'ACL', row: 'bg-sky-500/10', text: 'text-sky-300', bar: 'bg-sky-400' },
  l2cap: { label: 'L2CAP', row: 'bg-indigo-500/10', text: 'text-indigo-300', bar: 'bg-indigo-400' },
  att: { label: 'ATT', row: 'bg-emerald-500/10', text: 'text-emerald-300', bar: 'bg-emerald-400' },
  smp: { label: 'SMP', row: 'bg-rose-500/10', text: 'text-rose-300', bar: 'bg-rose-400' },
  sig: { label: 'L2CAP_SIG', row: 'bg-violet-500/10', text: 'text-violet-300', bar: 'bg-violet-400' },
  sco: { label: 'SCO', row: 'bg-pink-500/10', text: 'text-pink-300', bar: 'bg-pink-400' },
  iso: { label: 'ISO', row: 'bg-orange-500/10', text: 'text-orange-300', bar: 'bg-orange-400' },
  unknown: { label: 'UNKNOWN', row: 'bg-rose-500/20', text: 'text-rose-300', bar: 'bg-rose-400' },
};

/** The highest protocol layer of a packet: its colour and Protocol column. */
export function topLayer(pk) {
  if (pk.att) return 'att';
  if (pk.smp) return 'smp';
  if (pk.sig) return 'sig';
  if (pk.l2cap) return 'l2cap';
  if (pk.adv?.length) return 'adv';
  return LAYERS[pk.type] ? pk.type : 'unknown';
}

/** The Info column: the decoded top layer without the ACL/L2CAP prefix. */
export function infoText(pk) {
  const upper = pk.att || pk.smp || pk.sig;
  if (!upper) return pk.summary;
  return pk.l2cap.fragments > 1 ? `${upper.summary} (${pk.l2cap.fragments} fragments)` : upper.summary;
}

/**
 * The layer tree of one packet. Each layer says which bytes it covers, either in the
 * packet itself (buf 'packet') or in the reassembled L2CAP payload (buf 'sdu').
 */
export function packetLayers(pk) {
  const end = pk.h4.length;
  const node = (key, title, buf, start, stop, fields, sub = []) => ({ key, title, buf, start, end: stop, fields, sub });
  const layers = [node('h4', `HCI H4 — ${pk.direction === 'sent' ? 'host to controller' : 'controller to host'}`, 'packet', 0, Math.min(1, end), [
    ['Packet indicator', toHex(pk.h4.subarray(0, 1)) || '(none)'],
    ['Time', `${(pk.relUs / 1e6).toFixed(6)} s`],
    ['Captured length', `${end} bytes${pk.origLen > end ? ` (original ${pk.origLen})` : ''}`],
  ])];
  if (pk.type === 'cmd' || pk.type === 'evt') {
    layers.push({ ...node('hci', `${pk.type === 'cmd' ? 'HCI Command' : 'HCI Event'} — ${pk.name}`, 'packet', 1, end, pk.fields, pk.sub), color: topLayer(pk) });
    return layers;
  }
  if (pk.type !== 'acl') {
    layers.push({ ...node(pk.type, pk.name, 'packet', 1, end, pk.fields, pk.sub), color: topLayer(pk) });
    return layers;
  }
  layers.push({ ...node('acl', `HCI ACL — handle ${hex16(pk.handle ?? 0)}`, 'packet', 1, Math.min(5, end), pk.fields), color: 'acl' });
  const s = pk.l2cap;
  if (!s) {
    if (pk.fragment) {
      layers.push({
        ...node('frag', 'L2CAP fragment', 'packet', Math.min(5, end), end, [
          ['State', pk.fragment.state],
          ...(pk.fragment.state === 'partial' ? [['Bytes so far', `${pk.fragment.got} of ${pk.fragment.total ?? 'unknown'}`]] : []),
        ]),
        color: 'l2cap',
      });
    }
    return layers;
  }
  const whole = s.fragments === 1;
  layers.push({
    ...node('l2cap', `L2CAP — CID ${hex16(s.cid)} ${s.cidName}`, 'packet', 5, whole ? Math.min(9, end) : end, [
      ['Channel', `${hex16(s.cid)} ${s.cidName}`],
      ['Payload length', `${s.length} bytes`],
      ['Fragments', whole ? '1' : `${s.fragments} (packets ${s.firstNo}-${s.lastNo})`],
    ]),
    color: 'l2cap',
  });
  const upper = pk.att || pk.smp || pk.sig;
  if (upper) {
    const key = pk.att ? 'att' : pk.smp ? 'smp' : 'sig';
    const title = `${pk.att ? 'ATT' : pk.smp ? 'Security Manager' : 'L2CAP Signalling'} — ${upper.name}`;
    layers.push({ ...node(key, title, whole ? 'packet' : 'sdu', whole ? 9 : 0, whole ? 9 + s.length : s.length, upper.fields), color: key });
  }
  return layers;
}

/** Field values with the key bytes put back, for the "Reveal keys" switch. */
export function revealFields(fields, secrets, bytes) {
  return fields.map(([k, v]) => {
    if (v === SECRET_MASK) {
      const r = secrets.find((x) => x.label === k);
      return r ? [k, toHex(bytes.subarray(r.start, r.end))] : [k, v];
    }
    if (k === 'Parameters' && String(v).includes('**')) {
      return [k, toHex(bytes.subarray(bytes[0] === 0x01 ? 4 : 3))];
    }
    return [k, v];
  });
}

// ---------------------------------------------------------------------------
// Packet list
// ---------------------------------------------------------------------------

const TH = 'sticky top-0 z-10 whitespace-nowrap border-b border-slate-700 bg-slate-900 px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-300';
const TD = 'whitespace-nowrap px-2 py-0.5 align-top';

export function PacketList({ packets, selected, onSelect }) {
  const step = (e) => {
    const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const at = packets.findIndex((p) => p.no === selected);
    const next = packets[Math.min(packets.length - 1, Math.max(0, at + dir))];
    if (!next) return;
    onSelect(next.no);
    e.currentTarget.querySelector(`[data-no="${next.no}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-md border border-slate-800 bg-slate-950/70" tabIndex={0} onKeyDown={step} aria-label="Packet list" data-testid="bt-packet-list">
      <table className="w-full border-collapse text-xs text-slate-100">
        <thead>
          <tr>
            <th className={TH}>No.</th>
            <th className={`${TH} hidden @sm:table-cell`}>Time s</th>
            <th className={`${TH} hidden @5xl:table-cell`} title="Time since the previous listed packet">Δ ms</th>
            <th className={TH}>Dir</th>
            <th className={TH}>Protocol</th>
            <th className={`${TH} hidden @3xl:table-cell`}>Handle</th>
            <th className={`${TH} hidden @4xl:table-cell`}>Len</th>
            <th className={`${TH} w-full`}>Info</th>
          </tr>
        </thead>
        <tbody>
          {packets.map((p, i) => {
            const layer = LAYERS[topLayer(p)];
            const on = p.no === selected;
            const failed = p.att?.op === 0x01;
            const hasSecret = p.secrets.length > 0 || p.sduSecrets.length > 0;
            const info = infoText(p);
            return (
              <tr
                key={p.no}
                data-no={p.no}
                aria-selected={on}
                onClick={() => onSelect(p.no)}
                className={`cursor-pointer border-b border-slate-900 ${on ? 'bg-sky-500/30 text-slate-50' : `${failed ? 'bg-rose-500/20' : layer.row} hover:bg-slate-800`}`}
              >
                <td className={`${TD} tabular-nums text-slate-300`}>
                  <span aria-hidden="true" className={`mr-1.5 inline-block h-2.5 w-1 rounded-sm align-middle ${layer.bar}`} />
                  {p.no}
                </td>
                <td className={`${TD} hidden tabular-nums @sm:table-cell`}>{(p.relUs / 1e6).toFixed(6)}</td>
                <td className={`${TD} hidden tabular-nums text-slate-300 @5xl:table-cell`}>{i ? ((p.relUs - packets[i - 1].relUs) / 1000).toFixed(3) : '0.000'}</td>
                <td className={`${TD} font-bold ${p.direction === 'sent' ? 'text-amber-300' : 'text-sky-300'}`} title={p.direction === 'sent' ? 'Host to controller' : 'Controller to host'}>
                  {p.direction === 'sent'
                    ? <ArrowRight className="mr-1 inline h-3 w-3" aria-hidden="true" />
                    : <ArrowLeft className="mr-1 inline h-3 w-3" aria-hidden="true" />}
                  {p.direction === 'sent' ? 'TX' : 'RX'}
                </td>
                <td className={`${TD} font-bold ${layer.text}`}>{layer.label}</td>
                <td className={`${TD} hidden text-slate-300 @3xl:table-cell`}>{p.handle === null ? '' : hex16(p.handle)}</td>
                <td className={`${TD} hidden tabular-nums text-slate-300 @4xl:table-cell`}>{p.h4.length}</td>
                <td className="w-full max-w-0 truncate px-2 py-0.5" title={p.summary}>
                  {hasSecret && <Lock className="mr-1 inline h-3 w-3 text-amber-300" aria-label="Carries key material (masked)" />}
                  {info}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {packets.length === 0 && <div className="px-3 py-6 text-center text-slate-300">No packets match the filter.</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layer tree and hex pane
// ---------------------------------------------------------------------------

function Fields({ fields }) {
  if (!fields?.length) return null;
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-0.5 py-0.5">
      {fields.map(([k, v], i) => (
        <React.Fragment key={`${k}-${i}`}>
          <dt className="text-slate-300">{k}</dt>
          <dd className={`min-w-0 break-all ${v === SECRET_MASK ? 'text-amber-300' : 'text-slate-50'}`}>{String(v)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function SubNode({ node }) {
  return (
    <div className="mt-1 border-l border-slate-700 pl-2">
      <div className="font-bold text-sky-200">{node.title}</div>
      <Fields fields={node.fields} />
      {(node.sub || []).map((c, i) => <SubNode key={i} node={c} />)}
    </div>
  );
}

/** Lower layers start folded so the fields of the top protocol are on screen. */
export function startsOpen(key, layers) {
  if (key === 'h4') return false;
  if (key !== 'acl' && key !== 'l2cap') return true;
  return !layers.some((l) => l.key === 'att' || l.key === 'smp' || l.key === 'sig');
}

function LayerTree({ layers, picked, onPick, toggled, onToggle }) {
  return (
    <div role="tree" aria-label="Decoded layers" className="space-y-px">
      {layers.map((l) => {
        const color = LAYERS[l.color] || LAYERS.evt;
        const open = startsOpen(l.key, layers) !== toggled.has(l.key);
        return (
          <div key={l.key} role="treeitem" aria-expanded={open}>
            <div className={`flex items-center gap-1 ${picked === l.key ? 'bg-sky-500/25' : 'bg-slate-900/80'}`}>
              <button type="button" onClick={() => onToggle(l.key)} className="p-1 text-slate-300 hover:text-slate-50" aria-label={`${open ? 'Collapse' : 'Expand'} ${l.title}`}>
                {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              </button>
              <span aria-hidden="true" className={`h-3 w-1 rounded-sm ${color.bar}`} />
              <button type="button" onClick={() => onPick(l.key)} className={`min-w-0 flex-1 py-0.5 text-left font-bold ${color.text}`} title="Highlight these bytes">
                {l.title}
              </button>
            </div>
            {open && (
              <div className="pb-1 pl-7 pr-2">
                <Fields fields={l.fields} />
                {(l.sub || []).map((n, i) => <SubNode key={i} node={n} />)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 16 bytes per row. Bytes inside `secrets` print as •• unless revealed. */
export function HexPane({ bytes, secrets = [], reveal = false, range }) {
  const rows = [];
  for (let o = 0; o < bytes.length; o += 16) rows.push(o);
  const hidden = (i) => !reveal && secrets.some((r) => i >= r.start && i < r.end);
  const lit = (i) => range && i >= range.start && i < range.end;
  const hex = (i) => (hidden(i) ? '••' : bytes[i].toString(16).padStart(2, '0'));
  const ascii = (i) => (hidden(i) ? '•' : bytes[i] >= 0x20 && bytes[i] < 0x7f ? String.fromCharCode(bytes[i]) : '.');
  const look = (i) => (lit(i) ? 'bg-sky-500/30 text-slate-50' : hidden(i) ? 'text-amber-300' : 'text-slate-200');
  return (
    <div className="overflow-auto whitespace-pre text-xs leading-5" data-testid="bt-hex">
      {rows.slice(0, 256).map((o) => {
        const idx = Array.from({ length: Math.min(16, bytes.length - o) }, (_, i) => o + i);
        return (
          <div key={o} className="flex gap-3">
            <span className="text-slate-400">{o.toString(16).padStart(4, '0')}</span>
            <span className="inline-block w-[49ch] shrink-0">
              {idx.map((i) => <span key={i} className={`${look(i)} ${i % 16 === 8 ? 'ml-[1ch]' : ''}`}>{hex(i)} </span>)}
            </span>
            <span>{idx.map((i) => <span key={i} className={look(i)}>{ascii(i)}</span>)}</span>
          </div>
        );
      })}
      {rows.length > 256 && <div className="text-slate-300">Only the first 4096 bytes are shown.</div>}
    </div>
  );
}

const PANE = 'min-h-0 flex-1 overflow-auto rounded-md border border-slate-800 bg-slate-950/80';
const PANE_HEAD = 'sticky left-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300';

export function PacketDetail({ pk, connection }) {
  const [picked, setPicked] = useState(null);
  const [toggled, setToggled] = useState(() => new Set());
  const [revealNo, setRevealNo] = useState(null);
  const [bufChoice, setBufChoice] = useState({ no: null, buf: 'packet' });
  const layers = useMemo(() => (pk ? packetLayers(pk) : []), [pk]);

  if (!pk) {
    return <div className={`${PANE} p-3 text-slate-300`}>Select a packet to see its decoded layers and bytes.</div>;
  }
  const reveal = revealNo === pk.no;
  const hasSecret = pk.secrets.length > 0 || pk.sduSecrets.length > 0;
  const hasSdu = pk.l2cap && pk.l2cap.fragments > 1;
  const buf = hasSdu && bufChoice.no === pk.no ? bufChoice.buf : 'packet';
  const bytes = buf === 'sdu' ? pk.l2capPayload : pk.h4;
  const secrets = buf === 'sdu' ? pk.sduSecrets : pk.secrets;
  const range = layers.find((l) => l.key === picked && l.buf === buf) || null;
  const shownLayers = reveal
    ? layers.map((l) => {
      const upper = l.key === 'smp';
      if (upper) return { ...l, fields: revealFields(l.fields, pk.sduSecrets, pk.l2capPayload) };
      return { ...l, fields: revealFields(l.fields, pk.secrets, pk.h4) };
    })
    : layers;

  const pick = (key) => {
    setPicked((p) => (p === key ? null : key));
    const l = layers.find((x) => x.key === key);
    if (hasSdu && l) setBufChoice({ no: pk.no, buf: l.buf });
  };
  const toggle = (key) => setToggled((c) => {
    const next = new Set(c);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <SplitPane
      initial={0.52}
      left={(
        <div className={PANE} data-testid="bt-detail">
          <div className={PANE_HEAD}>
            <span>Packet #{pk.no}{connection ? ` · conn ${connection.id} ${hex16(connection.handle)}` : ''}</span>
            {hasSecret && (
              <button
                type="button"
                aria-pressed={reveal}
                onClick={() => setRevealNo(reveal ? null : pk.no)}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 uppercase ${reveal ? 'border-rose-500/50 bg-rose-500/15 text-rose-300' : 'border-amber-500/50 bg-amber-500/10 text-amber-300'}`}
              >
                {reveal ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {reveal ? 'Hide keys' : 'Reveal keys'}
              </button>
            )}
          </div>
          <LayerTree layers={shownLayers} picked={picked} onPick={pick} toggled={toggled} onToggle={toggle} />
        </div>
      )}
      right={(
        <div className={PANE}>
          <div className={PANE_HEAD}>
            <span>{buf === 'sdu' ? `Reassembled L2CAP payload · ${bytes.length} bytes` : `Packet bytes · ${bytes.length}`}</span>
            {hasSdu && (
              <span className="flex gap-1">
                {[['packet', 'Packet'], ['sdu', 'Reassembled']].map(([v, label]) => (
                  <button key={v} type="button" aria-pressed={buf === v} onClick={() => setBufChoice({ no: pk.no, buf: v })} className={`rounded border px-1.5 py-0.5 uppercase ${buf === v ? 'border-sky-500/50 bg-sky-500/15 text-sky-300' : 'border-slate-700 text-slate-300'}`}>
                    {label}
                  </button>
                ))}
              </span>
            )}
          </div>
          <div className="p-2">
            <HexPane bytes={bytes} secrets={secrets} reveal={reveal} range={range} />
          </div>
        </div>
      )}
    />
  );
}

// ---------------------------------------------------------------------------
// GATT, connections, devices
// ---------------------------------------------------------------------------

const SECTION = 'text-[11px] font-bold uppercase tracking-wider text-sky-300';

export function GattView({ analysis, connId, setConnId, onShowPacket }) {
  const conns = analysis.connections;
  const conn = conns.find((c) => c.id === connId) || null;
  const model = useMemo(() => (conn ? buildGattModel(conn) : null), [conn]);
  const [sel, setSel] = useState(null);

  if (!conn) return <div className="p-3 text-slate-300">No connections in this capture.</div>;
  const chosen = sel === null ? null : model.handles.find((h) => h.handle === sel) || null;
  const shortValue = (v) => {
    const t = utf8Preview(v);
    return `${toHex(v)}${t ? `  "${t}"` : ''}`;
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex items-center gap-2 text-slate-300">
          Connection
          <select className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100" value={conn.id} onChange={(e) => { setConnId(Number(e.target.value)); setSel(null); }}>
            {conns.map((c) => (
              <option key={c.id} value={c.id}>#{c.id} {c.transport} {hex16(c.handle)} {c.peerAddr || ''} ({c.attOps} ATT)</option>
            ))}
          </select>
        </label>
        {[['ATT MTU', model.mtu ?? '-'], ['Services', model.services.length], ['Characteristics', model.characteristics.length], ['Handles accessed', model.handles.length], ['ATT errors', model.errors.length]].map(([k, v]) => (
          <span key={k} className="text-slate-300">{k} <b className="text-sm text-slate-50">{v}</b></span>
        ))}
      </div>
      {conn.attOps === 0 ? (
        <div className="text-slate-300">No ATT traffic on this connection in the capture.</div>
      ) : (
        <>
          <div className={SECTION}>Attribute database (from discovery responses)</div>
          <div className="rounded-md border border-slate-800 bg-slate-950/70 p-2" role="tree" aria-label="GATT services">
            {model.services.map((s) => (
              <div key={`${s.startHandle}-${s.endHandle}`} role="treeitem" className="mb-1.5">
                <div className="flex flex-wrap gap-x-2">
                  <span className="font-bold text-emerald-300">{s.uuidName || (s.primary ? 'Primary service' : 'Secondary service')}</span>
                  <span className="text-slate-100">{s.uuid}</span>
                  <span className="text-slate-300">handles {hex16(s.startHandle)}-{hex16(s.endHandle)}</span>
                </div>
                <div className="ml-1 border-l border-slate-700 pl-3">
                  {s.characteristics.map((ch) => (
                    <div key={ch.declHandle} className="flex flex-wrap gap-x-2">
                      <span className="text-sky-200">{ch.uuidName || ch.uuid}</span>
                      <span className="text-slate-300">{hex16(ch.declHandle)} / value {hex16(ch.valueHandle)}</span>
                      <span className="text-amber-200">[{ch.props.join(', ') || 'none'}]</span>
                    </div>
                  ))}
                  {s.characteristics.length === 0 && <span className="text-slate-300">none discovered</span>}
                </div>
              </div>
            ))}
            {model.services.length === 0 && <div className="text-slate-300">No service discovery responses seen in this capture.</div>}
          </div>
          <div className={SECTION}>Per-handle access — click a row for every value</div>
          <div className="rounded-md border border-slate-800 bg-slate-950/70">
            <DataTable
              dense
              rows={model.handles}
              rowKey="handle"
              selectedKey={sel}
              onRowClick={(h) => setSel(h.handle)}
              empty="No reads, writes or notifications decoded."
              columns={[
                { key: 'handle', label: 'Handle', render: (h) => hex16(h.handle) },
                { key: 'name', label: 'Name', render: (h) => <span className="text-sky-200">{h.name || '-'}</span> },
                { key: 'reads', label: 'R', align: 'right' },
                { key: 'writes', label: 'W', align: 'right' },
                { key: 'notifies', label: 'N', align: 'right' },
                { key: 'indications', label: 'I', align: 'right' },
                { key: 'errors', label: 'Err', align: 'right' },
                { key: 'last', label: 'Last value (hex / UTF-8)', render: (h) => <span className="break-all">{h.last ? shortValue(h.last) : '-'}</span> },
              ]}
            />
          </div>
          {chosen && (
            <div className="rounded-md border border-sky-500/40 bg-slate-950 p-2" data-testid="bt-handle-values">
              <div className="mb-1 font-bold text-slate-100">{hex16(chosen.handle)} {chosen.name || ''}: {chosen.values.length} event(s)</div>
              {chosen.values.slice(0, 200).map((v, i) => (
                <div key={i} className="flex flex-wrap items-baseline gap-x-2 border-b border-slate-900 py-0.5">
                  <button type="button" onClick={() => onShowPacket(v.no)} className="text-sky-300 underline" title="Show this packet">#{v.no}</button>
                  <span className="text-slate-300">{v.dir === 'sent' ? 'TX' : 'RX'} {v.kind}</span>
                  <span className="break-all text-slate-50">{v.value ? shortValue(v.value) || '(empty)' : '(no value)'}</span>
                  {v.status && <span className="text-amber-300">[{v.status}]</span>}
                </div>
              ))}
            </div>
          )}
          <p className="text-slate-300">
            Descriptor handles are inferred from the handle range after each characteristic value unless a Find Information response named them.
          </p>
        </>
      )}
    </div>
  );
}

export const roleText = (r) => (r === 0 ? 'Central' : r === 1 ? 'Peripheral' : '-');
const endText = (c) => (c.status ? `failed: ${c.reason}` : c.reason || (c.endNo ? '-' : 'open at end of capture'));

export function ConnectionsView({ connections, onPick, onFilter }) {
  return (
    <div className="space-y-2">
      <DataTable
        dense
        rows={connections}
        rowKey="id"
        onRowClick={(c) => onPick(c.id)}
        empty="No connections seen in this capture."
        columns={[
          { key: 'id', label: '#' },
          { key: 'transport', label: 'Transport' },
          { key: 'handle', label: 'Handle', render: (c) => hex16(c.handle) },
          { key: 'role', label: 'Role', render: (c) => roleText(c.role) },
          { key: 'peer', label: 'Peer', render: (c) => c.peerAddr || '-' },
          { key: 'pkts', label: 'Start / end pkt', render: (c) => `${c.startNo} / ${c.endNo ?? 'open'}` },
          { key: 'interval', label: 'Interval', render: (c) => (c.interval === null ? '-' : `${(c.interval * 1.25).toFixed(2)} ms`) },
          { key: 'encrypted', label: 'Encrypted', render: (c) => (c.encrypted ? 'yes' : '-') },
          { key: 'packets', label: 'Pkts', align: 'right' },
          { key: 'attOps', label: 'ATT', align: 'right' },
          { key: 'end', label: 'End reason', render: endText },
          {
            key: 'follow',
            label: '',
            render: (c) => (
              <button type="button" onClick={(e) => { e.stopPropagation(); onFilter(c.id); }} className="whitespace-nowrap text-sky-300 underline">
                Follow packets
              </button>
            ),
          },
        ]}
      />
      <p className="text-slate-300">Click a connection to open its GATT view. The interval is the latest one the controller reported.</p>
    </div>
  );
}

export function DevicesView({ devices, onPick }) {
  return (
    <div className="space-y-2">
      <DataTable
        dense
        rows={devices}
        rowKey="addr"
        onRowClick={(d) => onPick(d.addr)}
        empty="No advertising reports or connections name a device."
        columns={[
          { key: 'addr', label: 'Address', render: (d) => <span className="whitespace-nowrap text-slate-50">{d.addr}</span> },
          { key: 'name', label: 'Name', render: (d) => <span className="text-sky-200">{d.name || '-'}</span> },
          { key: 'type', label: 'Type', render: (d) => ['Public', 'Random', 'Public identity', 'Random identity'][d.addrType] || '-' },
          { key: 'adverts', label: 'Adverts', align: 'right' },
          { key: 'rssi', label: 'RSSI min / max', render: (d) => (d.rssiMin === null ? '-' : `${d.rssiMin} / ${d.rssiMax} dBm`) },
          { key: 'company', label: 'Company', render: (d) => d.company || '-' },
          { key: 'services', label: 'Advertised services', render: (d) => d.services.join(', ') || '-' },
          { key: 'conns', label: 'Conn', render: (d) => d.connections.join(', ') || '-' },
        ]}
      />
      <p className="text-slate-300">Click a device to list only the packets that mention its address.</p>
    </div>
  );
}
