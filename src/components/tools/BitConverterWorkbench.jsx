import React, { useState } from 'react';
import { Binary, Copy, FlaskConical, RotateCcw } from 'lucide-react';
import { ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  WIDTHS, analyzeNumber, evalExpression, hexOf, toUnsigned, toSigned, toggleBit, getBit,
  parseFieldSpec, rotl, rotr,
} from '../../utils/bitConverter.js';
import { SAMPLE } from '../../data/samples/bit-converterSample.js';
import {
  LABEL, CopyBtn, copyText, Err, hueOf, NumberView, FieldsView, FloatView, FixedView, ByteView, AluView,
} from './BitConverterViews';

/**
 * Bits & Numbers: a programmer's calculator for firmware and register work. One register value
 * drives the four-radix display and the bit grid; the panes on the right explain it (number
 * views, bit fields, IEEE floats, Q format, data inspector, ALU). Fully offline.
 */

const TABS = [
  ['number', 'Number'],
  ['bits', 'Bits & fields'],
  ['float', 'Float'],
  ['fixed', 'Fixed-point'],
  ['data', 'Data view'],
  ['bitwise', 'Calculate'],
];

const DEFAULTS = {
  value: 0xdeadbeefn,
  fields: 'EN[0] MODE[3:1] DIV[11:4]',
  prefix: 'REG',
  float: { fmt: 'single', src: 'dec', dec: '0.1', bits: '0x3DCCCCCD', bytes: 'CD CC CC 3D', endian: 'LE' },
  fixed: { q: 'Q1.15', mode: 'real', real: '0.5', raw: '0x4000', rounding: 'nearest', overflow: 'saturate' },
  data: { bytes: 'DE AD BE EF 48 69 21 00', off: '0' },
  alu: { a: '0xF0', b: '0x3C', op: 'and' },
};

const sampleInputs = () => ({
  value: SAMPLE.value,
  fields: SAMPLE.fields,
  prefix: SAMPLE.prefix,
  float: { ...DEFAULTS.float, dec: SAMPLE.decimal, bytes: SAMPLE.floatBytes },
  fixed: { ...DEFAULTS.fixed, q: SAMPLE.q, real: SAMPLE.real },
  data: { bytes: SAMPLE.bytes, off: '0' },
  alu: { a: SAMPLE.operandA, b: SAMPLE.operandB, op: SAMPLE.op },
});

const group = (s, n) => s.replace(new RegExp(`\\B(?=(.{${n}})+$)`, 'g'), ' ');

function Segmented({ label, options, value, onChange }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={LABEL}>{label}</span>
      <span role="group" aria-label={label === 'Word' ? 'Register width' : label} className="inline-flex overflow-hidden rounded-md border border-slate-700">
        {options.map(([k, text]) => (
          <button
            key={k}
            type="button"
            aria-pressed={value === k}
            onClick={() => onChange(k)}
            className={`min-h-[26px] px-2.5 text-xs font-bold ${value === k ? 'bg-violet-500/25 text-violet-300' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}
          >
            {text}
          </button>
        ))}
      </span>
    </span>
  );
}

/** One radix line of the calculator display. */
function Radix({ name, text, copy, big }) {
  return (
    <div className="flex items-start gap-2 border-t border-slate-800/80 py-1">
      <span className="w-8 shrink-0 pt-0.5 font-bold text-slate-400">{name}</span>
      <span data-testid={`bc-${name.toLowerCase()}`} className={`min-w-0 flex-1 break-words text-right font-bold tabular-nums ${big ? 'text-3xl leading-tight text-violet-300' : 'text-sm text-slate-100'} ${text ? '' : '!text-slate-600'}`}>
        {text || '--'}
      </span>
      {text && <CopyBtn text={copy} label={`Copy ${name}`} />}
    </div>
  );
}

/** Clickable bits, sixteen to a row, msb first, tinted by the field they belong to. */
function BitGrid({ value, width, fields, onToggle }) {
  const rows = [];
  for (let top = width - 1; top >= 0; top -= 16) {
    const nibbles = [];
    for (let hi = top; hi > top - 16 && hi >= 0; hi -= 4) nibbles.push([hi, hi - 1, hi - 2, hi - 3]);
    rows.push(nibbles);
  }
  return (
    <div data-testid="bc-grid" className="flex flex-col gap-1">
      {rows.map((nibbles) => (
        <div key={nibbles[0][0]} className="grid grid-cols-4 gap-2">
          {nibbles.map((bits) => (
            <div key={bits[0]} className="grid grid-cols-4 gap-px">
              {bits.map((i) => {
                const on = getBit(value, i) === 1n;
                const f = fields.findIndex((x) => i >= x.lsb && i <= x.msb);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`bit ${i}`}
                    aria-pressed={on}
                    title={f >= 0 ? `bit ${i} (${fields[f].name})` : `bit ${i}`}
                    onClick={() => onToggle(i)}
                    className={`flex min-w-0 flex-col items-center rounded border py-0.5 leading-none hover:border-slate-300 ${f >= 0 ? hueOf(f).cell : 'border-slate-800 bg-slate-950'}`}
                  >
                    <span className={`text-base font-bold ${on ? 'text-slate-50' : 'text-slate-400'}`}>{on ? '1' : '0'}</span>
                    <span className="text-[10px] text-slate-400">{i}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** initialTab and initialSample exist for tests. */
export default function BitConverterWorkbench({ initialTab = 'number', initialSample = false }) {
  const [tab, setTab] = useState(initialTab);
  const [width, setWidth] = useState(32);
  const [signed, setSigned] = useState(false);
  const [s, setS] = useState(() => (initialSample ? sampleInputs() : DEFAULTS));
  // What is typed in the entry line; null means "show the value in hex".
  const [entry, setEntry] = useState(null);
  // Stays on until Reset: example input can survive in any view after other edits.
  const [sample, setSample] = useState(initialSample);

  const patch = (next) => setS((cur) => ({ ...cur, ...next }));
  const patchIn = (key) => (next) => setS((cur) => ({ ...cur, [key]: { ...cur[key], ...next } }));
  const setValue = (v) => { setEntry(null); patch({ value: v }); };
  const send = (bits, bitWidth) => {
    setWidth(WIDTHS.find((w) => w >= bitWidth));
    setValue(bits);
  };

  const entryText = entry ?? (s.value < 0n ? s.value.toString() : hexOf(s.value, width));
  const parsed = entry === null ? { ok: true, value: s.value } : evalExpression(entry);
  const a = parsed.ok ? analyzeNumber(String(s.value), width) : parsed;
  const value = toUnsigned(s.value, width);
  const fields = parseFieldSpec(s.fields, width).fields;
  const dec = signed ? toSigned(value, width).toString() : value.toString();
  const hex = hexOf(value, width);

  let status = { state: 'ready', label: 'Ready' };
  if (!parsed.ok) status = { state: 'error', label: 'Bad entry' };
  else if (sample) status = { state: 'idle', label: 'SAMPLE' };
  else if (a.truncated) status = { state: 'idle', label: 'Truncated' };

  const loadExample = () => {
    const next = sampleInputs();
    setS(next);
    setSample(true);
    setWidth(SAMPLE.width);
    setEntry(null);
    setTab('bits');
  };
  const reset = () => { setS(DEFAULTS); setSample(false); setWidth(32); setSigned(false); setEntry(null); };

  const all = (1n << BigInt(width)) - 1n;
  const keys = [
    ['NOT', 'Invert every bit', () => value ^ all],
    ['NEG', 'Two\'s complement negate', () => toUnsigned(-value, width)],
    ['<< 1', 'Shift left by one', () => toUnsigned(value << 1n, width)],
    ['>> 1', signed ? 'Arithmetic shift right by one (signed mode)' : 'Logical shift right by one (unsigned mode)', () => toUnsigned((signed ? toSigned(value, width) : value) >> 1n, width)],
    ['ROL', 'Rotate left by one', () => rotl(value, 1, width)],
    ['ROR', 'Rotate right by one', () => rotr(value, 1, width)],
    ['+1', 'Add one (wraps)', () => toUnsigned(value + 1n, width)],
    ['-1', 'Subtract one (wraps)', () => toUnsigned(value - 1n, width)],
    ['SWAP', 'Swap the byte order', () => (a.ok ? a.swapped : value)],
    ['<< 8', 'Shift left by one byte', () => toUnsigned(value << 8n, width)],
    ['SET', 'Set all bits', () => all],
    ['CLR', 'Clear all bits', () => 0n],
  ];

  const calculator = (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="rounded-lg border border-violet-500/40 bg-slate-950 px-2.5 pb-1 pt-2 shadow-inner shadow-black/60">
        <label className="flex items-center gap-2">
          <span className={LABEL}>Entry</span>
          <input
            aria-label="Number input"
            value={entryText}
            aria-invalid={!parsed.ok}
            spellCheck={false}
            placeholder="0x1F, 0b1010, -5 or (1<<4)|3"
            onChange={(e) => {
              setEntry(e.target.value);
              const r = evalExpression(e.target.value);
              if (r.ok) patch({ value: r.value });
            }}
            className="min-w-0 flex-1 border-b border-slate-700 bg-transparent py-0.5 text-right text-sm text-slate-100 outline-none focus:border-violet-400 aria-[invalid=true]:border-rose-500"
          />
        </label>
        <div className="mt-1.5">
          <Radix name="HEX" big text={parsed.ok ? `0x${group(hex.slice(2), 4)}` : ''} copy={hex} />
          <Radix name="DEC" text={parsed.ok ? (signed && dec.startsWith('-') ? `-${group(dec.slice(1), 3)}` : group(dec, 3)) : ''} copy={dec} />
          <Radix name="OCT" text={parsed.ok ? `0o${value.toString(8)}` : ''} copy={`0o${value.toString(8)}`} />
          <Radix name="BIN" text={parsed.ok ? group(value.toString(2).padStart(width, '0'), 4) : ''} copy={`0b${value.toString(2).padStart(width, '0')}`} />
        </div>
      </div>
      {!parsed.ok && <Err>{parsed.error}</Err>}
      {a.ok && a.truncated && (
        <p className="text-amber-300">The value does not fit in {width} bits. The {width}-bit views show the low {width} bits.</p>
      )}
      <BitGrid value={value} width={width} fields={tab === 'bits' ? fields : []} onToggle={(i) => setValue(toggleBit(value, i, width))} />
      <div role="group" aria-label="Register keys" className="grid grid-cols-4 gap-1 @md:grid-cols-6">
        {keys.map(([label, title, fn]) => (
          <button key={label} type="button" title={title} disabled={!parsed.ok} onClick={() => setValue(fn())} className="min-h-[36px] rounded-md border border-b-2 border-slate-700 bg-slate-900 text-xs font-bold text-slate-100 hover:border-violet-400 hover:text-violet-300 active:translate-y-px disabled:opacity-40">
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  const panes = (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div role="tablist" aria-label="Views" className="sticky top-0 z-20 flex shrink-0 flex-wrap border-b border-slate-800 bg-cyber-dark">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            type="button"
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === k ? 'border-violet-400 text-violet-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-2">
        {tab === 'number' && <NumberView a={a} />}
        {tab === 'bits' && (
          <FieldsView width={width} value={value} onValue={setValue} fieldText={s.fields} onFieldText={(v) => patch({ fields: v })} prefix={s.prefix} onPrefix={(v) => patch({ prefix: v })} />
        )}
        {tab === 'float' && <FloatView state={s.float} set={patchIn('float')} width={width} value={value} onSend={send} />}
        {tab === 'fixed' && <FixedView state={s.fixed} set={patchIn('fixed')} width={width} value={value} onSend={send} />}
        {tab === 'data' && (
          <ByteView bytesText={s.data.bytes} onBytesText={(v) => patchIn('data')({ bytes: v, off: '0' })} offText={s.data.off} onOffText={(v) => patchIn('data')({ off: v })} width={width} value={value} />
        )}
        {tab === 'bitwise' && <AluView state={s.alu} set={patchIn('alu')} width={width} value={value} signed={signed} onSend={send} />}
      </div>
    </div>
  );

  return (
    <ProductShell
      title="Bits & Numbers Converter"
      brand="PROG-CALC"
      accent="violet"
      surface="flat"
      icon={Binary}
      subtitle="Offline. Programmer's calculator for registers and raw data."
      status={status}
      actions={<ToolbarButton variant="primary" icon={Copy} label="Copy hex" disabled={!parsed.ok} onClick={() => copyText(hex)} />}
      toolbar={(
        <Toolbar>
          <Segmented label="Word" options={WIDTHS.map((w) => [w, String(w)])} value={width} onChange={setWidth} />
          <ToolbarSeparator />
          <Segmented label="Sign" options={[[false, 'Unsigned'], [true, 'Signed']]} value={signed} onChange={setSigned} />
          <ToolbarSeparator />
          <ToolbarButton icon={FlaskConical} label="Load example" onClick={loadExample} />
          <ToolbarButton icon={RotateCcw} label="Reset" onClick={reset} />
        </Toolbar>
      )}
      footer={<span>Everything is computed in your browser. Nothing is sent, stored or read from hardware.</span>}
    >
      {sample && (
        <DemoBanner className="shrink-0">{SAMPLE.name}. Made-up values typed in for you, not read from a device. Reset clears them.</DemoBanner>
      )}
      <SplitPane initial={0.45} min={300} left={calculator} right={panes} />
    </ProductShell>
  );
}
