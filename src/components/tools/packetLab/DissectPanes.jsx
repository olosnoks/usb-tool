// The three working panes of the dissect view: layer tree, hex pane and byte inspector.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Check } from 'lucide-react';
import { hexByte } from '../../../utils/packetDissect';
import { applyTemplate, checksumTable, formatBytes, interpret } from '../../../utils/packetInput';
import { BAR, BTN, HEAD, INPUT, tab } from './ui';

const STATUS = { ok: 'text-emerald-300', bad: 'text-rose-300', skip: 'text-slate-300' };

const ancestors = (nodes, id, trail = []) => {
  for (const n of nodes) {
    if (n.id === id) return trail;
    const found = ancestors(n.children, id, [...trail, n.id]);
    if (found) return found;
  }
  return null;
};

export function DissectionTree({ tree, selectedId, onSelect, resetKey }) {
  // Layers start open and their sub-groups closed; the set holds what was toggled.
  const [toggled, setToggled] = useState(() => new Set());
  useEffect(() => setToggled(new Set()), [resetKey]);
  const forced = useMemo(() => new Set(ancestors(tree, selectedId) || []), [tree, selectedId]);

  const render = (node, depth) => {
    const has = node.children.length > 0;
    const open = has && (forced.has(node.id) || (depth === 0) !== toggled.has(node.id));
    const selected = node.id === selectedId;
    return (
      <li key={node.id} role="treeitem" aria-expanded={has ? open : undefined} aria-selected={selected}>
        <div className={`flex items-start gap-1 border-l-2 pr-2 ${selected ? 'border-indigo-400 bg-indigo-500/20' : 'border-transparent hover:bg-slate-800/60'}`} style={{ paddingLeft: depth * 14 + 2 }}>
          {has ? (
            <button type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`} className="shrink-0 py-0.5 text-slate-300 hover:text-slate-50"
              onClick={() => setToggled((s) => { const next = new Set(s); if (!next.delete(node.id)) next.add(node.id); return next; })}>
              {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          ) : <span className="w-3.5 shrink-0" />}
          <button type="button" onClick={() => onSelect(node)} className="min-w-0 flex-1 break-words py-0.5 text-left">
            {node.bits && <span className="mr-2 whitespace-nowrap text-indigo-300">{node.bits}</span>}
            <span className={depth === 0 ? 'font-bold uppercase tracking-wide text-slate-50' : 'text-slate-300'}>{node.name}</span>
            {node.value !== '' && <span className={`${node.status ? STATUS[node.status] : 'text-slate-100'}`}>{depth === 0 ? ' · ' : ': '}{node.value}</span>}
          </button>
        </div>
        {open && <ul role="group">{node.children.map((c) => render(c, depth + 1))}</ul>}
      </li>
    );
  };

  return <ul role="tree" aria-label="Dissection tree" className="min-h-0 flex-1 overflow-auto py-1 text-xs leading-5">{tree.map((n) => render(n, 0))}</ul>;
}

const HEX_LIMIT = 4096;

export function HexPane({ bytes, selection, onPick }) {
  const [width, setWidth] = useState(16);
  const box = useRef(null);
  // Bring the first selected byte into view without scrolling anything outside the pane.
  useEffect(() => {
    const el = box.current?.querySelector(`[data-offset="${selection?.start}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top - box.current.getBoundingClientRect().top;
    if (top < 0 || top > box.current.clientHeight - el.offsetHeight) box.current.scrollTop += top - 8;
  }, [selection?.start, bytes, width]);
  const shown = bytes.subarray(0, HEX_LIMIT);
  const rows = [];
  for (let o = 0; o < shown.length; o += width) rows.push(o);
  const inSel = (i) => selection && i >= selection.start && i < selection.end;
  const cell = (i, content, w) => (
    <button key={i} type="button" data-offset={i} tabIndex={-1} onClick={(e) => onPick(i, e.shiftKey)}
      className={`${w} shrink-0 text-center ${inSel(i) ? 'bg-indigo-400 font-bold text-slate-950' : 'text-slate-100 hover:bg-slate-700'}`}>
      {content}
    </button>
  );
  return (
    <>
      <div className={BAR}>
        <span className={HEAD}>Bytes</span>
        <span className="text-xs text-slate-300">{bytes.length} B{bytes.length > HEX_LIMIT ? `, first ${HEX_LIMIT} shown` : ''} · shift-click extends</span>
        <span className="ml-auto flex gap-1">
          {[8, 16].map((n) => <button key={n} type="button" aria-pressed={width === n} className={tab(width === n)} onClick={() => setWidth(n)}>{n}/row</button>)}
        </span>
      </div>
      <div ref={box} aria-label="Hex pane" className="min-h-0 flex-1 overflow-auto p-2 text-xs leading-5">
        {rows.map((o) => (
          <div key={o} className="flex items-center whitespace-nowrap">
            <span className="w-12 shrink-0 text-indigo-300">{o.toString(16).padStart(4, '0').toUpperCase()}</span>
            <span className="flex">
              {Array.from({ length: width }, (_, k) => o + k).map((i) => (
                <React.Fragment key={i}>
                  {i - o === width / 2 && <span className="w-2 shrink-0" />}
                  {i < shown.length ? cell(i, hexByte(shown[i]), 'w-[2.6ch]') : <span className="w-[2.6ch] shrink-0" />}
                </React.Fragment>
              ))}
            </span>
            <span className="ml-3 flex border-l border-slate-700 pl-2">
              {Array.from(shown.subarray(o, o + width), (b, k) => cell(o + k, b >= 32 && b < 127 ? String.fromCharCode(b) : '·', 'w-[1ch]'))}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function CopyButton({ label, text }) {
  const [state, setState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('ok'); } catch { setState('fail'); }
    setTimeout(() => setState(''), 1500);
  };
  return (
    <button type="button" className={BTN} onClick={copy}>
      {state === 'ok' ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
      {state === 'fail' ? 'Blocked' : label}
    </button>
  );
}

const TH = 'sticky top-0 bg-slate-900 px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-slate-300';
const TD = 'break-all px-2 py-0.5 align-top';

function Values({ bytes, selection }) {
  const start = selection?.start ?? 0;
  const len = selection ? selection.end - selection.start : 1;
  const sel = bytes.subarray(start, start + len);
  return (
    <div className="space-y-2 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <CopyButton label="Hex" text={formatBytes(sel, 'hex')} />
        <CopyButton label="C array" text={formatBytes(sel, 'c')} />
        <CopyButton label="Base64" text={formatBytes(sel, 'base64')} />
        <CopyButton label="ASCII" text={formatBytes(sel, 'ascii')} />
      </div>
      <div aria-label="Bit view" className="flex flex-wrap gap-x-4 gap-y-1">
        {Array.from(sel.subarray(0, 8), (b, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            <span className="text-slate-300">+{i}</span>
            <span className="flex gap-px">
              {b.toString(2).padStart(8, '0').split('').map((bit, k) => (
                <span key={k} title={`bit ${7 - k}`} className={`w-3.5 rounded-sm border text-center ${bit === '1' ? 'border-indigo-400 bg-indigo-500/30 font-bold text-slate-50' : 'border-slate-700 text-slate-300'} ${k === 4 ? 'ml-1' : ''}`}>{bit}</span>
              ))}
            </span>
          </span>
        ))}
      </div>
      <table className="w-full border-collapse text-xs">
        <thead><tr><th className={TH}>As</th><th className={TH}>Big-endian</th><th className={TH}>Little-endian</th></tr></thead>
        <tbody>
          {interpret(bytes, start, len).map((r) => (
            <tr key={r.label} className="border-b border-slate-800">
              <td className={`${TD} whitespace-nowrap text-slate-300`}>{r.label}</td>
              <td className={`${TD} text-slate-100`}>{r.be}</td>
              <td className={`${TD} text-slate-100`}>{r.le}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Checksums({ bytes, checks, selection, onSelectRange }) {
  const picked = selection && selection.end - selection.start > 1;
  const start = picked ? selection.start : 0;
  const end = picked ? selection.end : bytes.length;
  return (
    <div className="space-y-2 p-2">
      {checks.length === 0 ? <p className="text-slate-300">No checksum field was found in this frame.</p> : (
        <table className="w-full border-collapse" aria-label="Frame checksums">
          <thead><tr><th className={TH}>In the frame</th><th className={TH}>Stored</th><th className={TH}>Computed</th><th className={TH}>Result</th></tr></thead>
          <tbody>
            {checks.map((c) => (
              <tr key={`${c.name}-${c.off}`} className="cursor-pointer border-b border-slate-800 hover:bg-slate-800/60" onClick={() => onSelectRange(c.off, c.off + c.len)}>
                <td className={TD}>{c.name}</td>
                <td className={TD}>{c.found}</td>
                <td className={TD}>{c.expected}</td>
                <td className={`${TD} font-bold ${STATUS[c.status]}`}>{c.status === 'ok' ? 'PASS' : c.status === 'bad' ? 'FAIL' : `not checked${c.note ? `: ${c.note}` : ''}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-slate-300">
        Over offsets {start} to {end - 1} ({end - start} B){picked ? '' : ', the whole frame: select a byte range to narrow it'}. &quot;Follows&quot; says the next bytes hold the value.
      </p>
      <table className="w-full border-collapse" aria-label="Checksum calculator">
        <thead><tr><th className={TH}>Algorithm</th><th className={TH}>Value</th><th className={TH}>LE bytes</th><th className={TH}>Follows</th></tr></thead>
        <tbody>
          {checksumTable(bytes, start, end).map((r) => (
            <tr key={r.id} className="border-b border-slate-800">
              <td className={TD}>{r.name}</td>
              <td className={`${TD} text-slate-50`}>{r.hex}</td>
              <td className={TD}>{r.le}</td>
              <td className={`${TD} font-bold text-emerald-300`}>{r.match}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DEFAULT_TEMPLATE = 'u8 type; u8 flags; u16be length; u32le value';

function Template({ bytes, selection, onSelectRange }) {
  const [text, setText] = useState(DEFAULT_TEMPLATE);
  const start = selection?.start ?? 0;
  let rows = [];
  let error = '';
  try { rows = applyTemplate(text, bytes, start); } catch (e) { error = e.message; }
  return (
    <div className="space-y-2 p-2">
      <textarea aria-label="Struct template" rows={2} value={text} onChange={(e) => setText(e.target.value)} className={`${INPUT} w-full resize-y font-mono`} />
      <p className="text-slate-300">Applied from offset {start}. Types: u8 i8 u16 u32 u64 i16 i32 f32 f64 (add be or le), char[n], bytes[n], mac, ipv4.</p>
      {error ? <p role="alert" className="text-rose-300">{error}</p> : (
        <table className="w-full border-collapse">
          <thead><tr><th className={TH}>Off</th><th className={TH}>Field</th><th className={TH}>Type</th><th className={TH}>Value</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="cursor-pointer border-b border-slate-800 hover:bg-slate-800/60" onClick={() => r.off < bytes.length && onSelectRange(r.off, Math.min(bytes.length, r.off + r.len), true)}>
                <td className={`${TD} text-indigo-300`}>{r.off}</td>
                <td className={TD}>{r.name}</td>
                <td className={`${TD} text-slate-300`}>{r.type}</td>
                <td className={`${TD} text-slate-50`}>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Inspector({ bytes, checks, selection, onSelectRange }) {
  const [view, setView] = useState('values');
  // A template keeps its own start: choosing one of its rows must not move it.
  const [anchor, setAnchor] = useState(selection);
  const select = (start, end, keep) => { if (!keep) setAnchor({ start, end }); onSelectRange(start, end); };
  useEffect(() => { if (view !== 'template') setAnchor(selection); }, [selection, view]);
  const bad = checks.filter((c) => c.status === 'bad').length;
  return (
    <>
      <div className={BAR} role="tablist" aria-label="Inspector">
        {[['values', 'Values & bits'], ['checksums', `Checksum / CRC${bad ? ` (${bad} fail)` : ''}`], ['template', 'Struct template']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={tab(view === id)} onClick={() => setView(id)}>{label}</button>
        ))}
        <span className="ml-auto text-xs text-slate-300">{selection ? `offset ${selection.start} · ${selection.end - selection.start} B` : 'no selection'}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto text-xs">
        {view === 'values' && <Values bytes={bytes} selection={selection} />}
        {view === 'checksums' && <Checksums bytes={bytes} checks={checks} selection={selection} onSelectRange={select} />}
        {view === 'template' && <Template bytes={bytes} selection={anchor} onSelectRange={(s, e) => select(s, e, true)} />}
      </div>
    </>
  );
}
