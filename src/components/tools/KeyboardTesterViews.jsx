// Views for the Keyboard Tester: the drawn test board, event log, keymap board,
// keycode picker and switch-matrix grid. State lives in KeyboardTesterWorkbench.
import React, { useState } from 'react';
import { DataTable } from '../common/product';
import { decodeKeycode } from '../../utils/keyboardVia';
import { keyLegend, keycodeGroups } from '../../utils/keyboardVia/definition';

const LOCATION = ['standard', 'left', 'right', 'numpad'];
export const hex4 = (n) => `0x${n.toString(16).toUpperCase().padStart(4, '0')}`;

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400';
export const BUTTON = 'inline-flex min-h-[28px] items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-100 hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40';
export const PRIMARY = 'inline-flex min-h-[28px] items-center gap-1.5 rounded-md border border-transparent bg-pink-400 px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-950 hover:bg-pink-300 disabled:pointer-events-none disabled:opacity-40';

/** A row of mutually exclusive options. */
export function Segmented({ label, value, options, onChange }) {
  return (
    <span role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-700">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`min-h-[28px] px-2.5 text-xs font-bold ${value === id ? 'bg-pink-500/20 text-pink-200' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}
        >
          {text}
        </button>
      ))}
    </span>
  );
}

const unit = (n) => `calc(var(--u) * ${n})`;

function capClass({ held, chatter, tested }) {
  if (held) return 'border-pink-200 bg-pink-400 text-slate-950 translate-y-px';
  if (chatter) return 'border-amber-300 bg-amber-500/30 text-amber-100 shadow-[0_2px_0] shadow-amber-700';
  if (tested) return 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-[0_2px_0] shadow-emerald-800';
  return 'border-slate-600 bg-slate-800 text-slate-200 shadow-[0_2px_0] shadow-slate-950';
}

function TestCap({ item, state }) {
  const count = state.counts[item.c] || 0;
  const chatter = state.chatter[item.c] || 0;
  const held = state.down[item.c] !== undefined;
  const tested = !!state.ever[item.c];
  return (
    <div style={{ width: unit(item.w), height: unit(1) }} className="shrink-0 p-[1.5px]">
      <div
        data-key={item.c}
        data-held={held || undefined}
        data-tested={tested || undefined}
        title={`${item.c}${count ? ` - ${count} press(es)` : ' - not pressed yet'}${chatter ? ` - ${chatter} chatter` : ''}`}
        style={{ fontSize: 'clamp(9px, calc(var(--u) * 0.29), 13px)' }}
        className={`relative flex h-full select-none items-center justify-center overflow-hidden rounded-[5px] border font-bold ${capClass({ held, chatter, tested })}`}
      >
        {item.l}
        {count > 0 && <span className="absolute bottom-0 right-0.5 hidden text-[9px] leading-none @md:block">{count}</span>}
      </div>
    </div>
  );
}

function Block({ rows, state }) {
  return (
    <div>
      {rows.map((row, ri) => (
        <div key={ri} className="flex" style={{ height: unit(1) }}>
          {row.map((it, i) => (it.c
            ? <TestCap key={i} item={it} state={state} />
            : <div key={i} className="shrink-0" style={{ width: unit(it.w) }} />))}
        </div>
      ))}
    </div>
  );
}

/** The drawn keyboard. Key size follows the width of the tool window. */
export function TestBoard({ layout, state }) {
  const units = 15 + (layout.nav ? 3.4 : 0) + (layout.numpad ? 4.4 : 0);
  return (
    <div className="@container w-full">
      <div
        style={{ '--units': units }}
        className="flex flex-wrap items-start justify-center [--u:calc((100cqw-4px)/15.1)] @md:[--u:min(2.9rem,calc((100cqw-8px)/var(--units)))]"
        data-board
      >
        <Block rows={layout.main} state={state} />
        {layout.nav && <div style={{ marginLeft: unit(0.4) }}><Block rows={layout.nav} state={state} /></div>}
        {layout.numpad && <div style={{ marginLeft: unit(0.4) }}><Block rows={layout.numpad} state={state} /></div>}
      </div>
    </div>
  );
}

const ms = (v) => (v === null || v === undefined ? '' : v.toFixed(1));

export function EventLog({ state }) {
  const columns = [
    { key: 'seq', label: '#', align: 'right' },
    { key: 'type', label: 'Type', render: (e) => <span className={e.type === 'down' ? 'font-bold text-pink-300' : 'text-slate-300'}>{e.type}{e.repeat ? ' (repeat)' : ''}</span> },
    { key: 'code', label: 'Code' },
    { key: 'key', label: 'Key', render: (e) => JSON.stringify(e.key) },
    { key: 'location', label: 'Side', render: (e) => LOCATION[e.location] || e.location },
    { key: 't', label: 'Time ms', align: 'right', render: (e) => ms(e.t) },
    { key: 'deltaMs', label: '+ ms', align: 'right', render: (e) => ms(e.deltaMs) },
    { key: 'holdMs', label: 'Held ms', align: 'right', render: (e) => ms(e.holdMs) },
    { key: 'flag', label: 'Flag', render: (e) => (e.chatter ? <span className="font-bold text-amber-300">CHATTER {e.gapMs} ms</span> : '') }
  ];
  return (
    <DataTable
      dense
      maxHeight="17rem"
      columns={columns}
      rows={state.log.slice(-150).reverse()}
      rowKey="seq"
      empty="No events yet."
    />
  );
}

const sameKey = (a, row, col) => !!a && a.row === row && a.col === col;

function KeymapCap({ code, row, col, selected, onSelect, style, className = '' }) {
  const d = decodeKeycode(code);
  return (
    <button
      type="button"
      data-matrix={`${row},${col}`}
      aria-pressed={selected}
      title={`row ${row} col ${col}: ${d.label} (${hex4(code)})`}
      onClick={() => onSelect({ row, col })}
      style={style}
      className={`p-[1.5px] ${className}`}
    >
      <span
        style={{ fontSize: 'clamp(9px, calc(var(--u) * 0.26), 12px)' }}
        className={`flex h-full w-full items-center justify-center overflow-hidden break-words rounded-[5px] border px-0.5 text-center font-bold leading-tight ${
          selected ? 'border-pink-100 bg-pink-400 text-slate-950'
            : code === 1 ? 'border-slate-700 bg-slate-900 text-slate-400'
              : 'border-slate-600 bg-slate-800 text-slate-100 shadow-[0_2px_0] shadow-slate-950 hover:border-pink-400'}`}
      >
        {keyLegend(code)}
      </span>
    </button>
  );
}

/** One layer drawn as the physical keyboard when the definition has key shapes, else by matrix position. */
export function KeymapBoard({ layer, geometry, selected, onSelect }) {
  const cols = layer[0]?.length || 1;
  const width = geometry ? geometry.width : cols;
  return (
    <div className="@container w-full overflow-x-auto">
      <div
        style={{ '--units': width, width: unit(width), height: unit(geometry ? geometry.height : layer.length) }}
        className="relative mx-auto [--u:max(22px,min(3.1rem,calc((100cqw-4px)/var(--units))))]"
        data-keymap={geometry ? 'physical' : 'matrix'}
      >
        {geometry
          ? geometry.keys.filter((k) => layer[k.row]?.[k.col] !== undefined).map((k) => (
            <KeymapCap
              key={`${k.row},${k.col}`}
              code={layer[k.row][k.col]} row={k.row} col={k.col}
              selected={sameKey(selected, k.row, k.col)} onSelect={onSelect}
              className="absolute"
              style={{
                left: unit(k.x), top: unit(k.y), width: unit(k.w), height: unit(k.h),
                ...(k.r ? { transform: `rotate(${k.r}deg)`, transformOrigin: `${unit(k.rx - k.x)} ${unit(k.ry - k.y)}` } : {})
              }}
            />
          ))
          : layer.map((r, ri) => r.map((code, ci) => (
            <KeymapCap
              key={`${ri},${ci}`}
              code={code} row={ri} col={ci}
              selected={sameKey(selected, ri, ci)} onSelect={onSelect}
              className="absolute"
              style={{ left: unit(ci), top: unit(ri), width: unit(1), height: unit(1) }}
            />
          )))}
      </div>
    </div>
  );
}

/** Tabbed grid of keycodes. Picking one only fills the "new keycode" field. */
export function KeycodePicker({ layers, value, onPick }) {
  const [tab, setTab] = useState('basic');
  const groups = keycodeGroups(layers);
  const group = groups.find((g) => g.id === tab) || groups[0];
  return (
    <div data-picker className="min-w-0 border-t border-slate-800 pt-2">
      <div role="tablist" aria-label="Keycode groups" className="flex flex-wrap gap-x-1 border-b border-slate-800">
        {groups.map((g) => (
          <button
            key={g.id} type="button" role="tab" aria-selected={g.id === group.id} onClick={() => setTab(g.id)}
            className={`border-b-2 px-2 py-1 text-xs font-bold ${g.id === group.id ? 'border-pink-400 text-pink-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1 py-2">
        {group.codes.map((code) => {
          const { label } = decodeKeycode(code);
          return (
            <button
              key={code} type="button" title={`${label} (${hex4(code)})`} onClick={() => onPick(label)}
              className={`h-9 min-w-[2.75rem] rounded border px-1.5 text-xs font-bold ${value === label ? 'border-pink-200 bg-pink-500/30 text-pink-100' : 'border-slate-600 bg-slate-800 text-slate-100 hover:border-pink-400'}`}
            >
              {keyLegend(code) || 'None'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Switch matrix with row and column numbers: held now, seen since the last clear, or never. */
export function MatrixGrid({ rows, cols, matrix, seen }) {
  const template = { gridTemplateColumns: `2rem repeat(${cols}, minmax(1.5rem, 2.75rem))` };
  return (
    <div className="overflow-x-auto">
      <div className="grid w-max min-w-full justify-center gap-[3px]" style={template} data-matrix-grid>
        <span />
        {Array.from({ length: cols }, (_, c) => <span key={c} className="text-center text-xs text-slate-300">C{c}</span>)}
        {Array.from({ length: rows }, (_, r) => (
          <React.Fragment key={r}>
            <span className="self-center text-xs text-slate-300">R{r}</span>
            {Array.from({ length: cols }, (__, c) => {
              const on = !!matrix?.[r]?.[c];
              const was = !!seen?.[r]?.[c];
              return (
                <span
                  key={c}
                  data-switch={on ? 'on' : was ? 'seen' : 'off'}
                  title={`row ${r} col ${c}: ${on ? 'pressed' : was ? 'was pressed' : 'not seen'}`}
                  className={`h-9 rounded border ${on ? 'border-pink-100 bg-pink-400' : was ? 'border-emerald-400/70 bg-emerald-500/30' : 'border-slate-700 bg-slate-900'}`}
                />
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
