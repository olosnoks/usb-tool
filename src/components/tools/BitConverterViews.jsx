import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { ToolbarButton, DataTable } from '../common/product';
import {
  FLOAT_FORMATS, floatFormat, decodeFloat, encodeFloatText, exactDecimal, floatFromBytes, floatSpecials,
  parseNumber, parseDecimal, parseHexBytes, parseQFormat, qInfo, qFromRaw, qFromReal,
  parseFieldSpec, getField, setField, fieldMax, fieldMask, genCMacros,
  hexOf, toUnsigned, aluOp, inspectBytes,
} from '../../utils/bitConverter.js';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-violet-400 aria-[invalid=true]:border-rose-500';
export const LABEL = 'text-xs font-bold uppercase tracking-wide text-slate-400';

// Field colours, shared by the bit grid, the layout strip and the field table.
export const FIELD_HUES = [
  { cell: 'border-violet-400/80 bg-violet-500/20', text: 'text-violet-300' },
  { cell: 'border-sky-400/80 bg-sky-500/20', text: 'text-sky-300' },
  { cell: 'border-emerald-400/80 bg-emerald-500/20', text: 'text-emerald-300' },
  { cell: 'border-amber-400/80 bg-amber-500/20', text: 'text-amber-300' },
  { cell: 'border-rose-400/80 bg-rose-500/20', text: 'text-rose-300' },
  { cell: 'border-teal-400/80 bg-teal-500/20', text: 'text-teal-300' },
];
export const hueOf = (i) => FIELD_HUES[i % FIELD_HUES.length];

export const hexBytes = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
const showNumber = (v) => (Object.is(v, -0) ? '-0' : String(v));

export function copyText(text) {
  try {
    navigator.clipboard?.writeText(String(text)).catch(() => {});
  } catch {
    /* clipboard not available */
  }
}

export function CopyBtn({ text, label }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-violet-300"
      onClick={() => { copyText(text); setDone(true); setTimeout(() => setDone(false), 900); }}
    >
      {done ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </button>
  );
}

/** Key / value line of a property list. */
function KV({ k, v, copyable = true }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-800/70 py-1">
      <span className="shrink-0 text-slate-400">{k}</span>
      <span className="flex min-w-0 items-start gap-1.5 text-right text-slate-100">
        <span className="min-w-0 break-all">{String(v)}</span>
        {copyable && <CopyBtn text={v} label={`Copy ${k}`} />}
      </span>
    </div>
  );
}

export function SectionBar({ title, children }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-l-2 border-violet-400 bg-slate-900 px-2 py-1 first:mt-0">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

export const Err = ({ children }) => (
  <div role="alert" className="mt-2 rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1.5 text-rose-300">{children}</div>
);
const Note = ({ children }) => <p className="mt-1 text-slate-400">{children}</p>;

function Field({ label, className = '', children }) {
  return (
    <label className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

/**
 * Text input that commits a parsed value on every valid keystroke and keeps its own draft
 * while being typed in. parse(text) returns { ok, value } or { ok: false }.
 */
function NumInput({ shown, parse, onCommit, className = '', ...rest }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      {...rest}
      value={draft ?? shown}
      spellCheck={false}
      aria-invalid={draft !== null && !parse(draft).ok}
      onChange={(e) => {
        setDraft(e.target.value);
        const r = parse(e.target.value);
        if (r.ok) onCommit(r.value);
      }}
      onBlur={() => setDraft(null)}
      className={`${FIELD} ${className}`}
    />
  );
}

/* ------------------------------------------------------------------- Number */

export function NumberView({ a }) {
  if (!a.ok) return <Note>Fix the entry to see the interpretations.</Note>;
  return (
    <div>
      <SectionBar title={'Interpretations by width (two\'s complement)'} />
      <DataTable
        dense
        rowKey="width"
        selectedKey={a.width}
        columns={[
          { key: 'width', label: 'Bits' },
          { key: 'unsigned', label: 'Unsigned', align: 'right', render: (w) => <span className="break-all">{w.unsigned.toString()}</span> },
          { key: 'signed', label: 'Signed', align: 'right', render: (w) => <span className="break-all">{w.signed.toString()}</span> },
          { key: 'hex', label: 'Hex', align: 'right', render: (w) => <span className="break-all">{w.hex}</span> },
        ]}
        rows={a.widths}
      />
      <SectionBar title="Byte order" />
      <KV k="bytes, big-endian" v={hexBytes(a.bytesBE)} />
      <KV k="bytes, little-endian" v={hexBytes(a.bytesLE)} />
      <KV k="byte-swapped value" v={`${a.swapped.toString()} (${a.swappedHex})`} />
      <KV k="ASCII view (big-endian)" v={`"${a.ascii}"`} />
      <SectionBar title="Bit counts" />
      <KV k="population count (ones)" v={a.popcount} copyable={false} />
      <KV k="bit length" v={a.bitLength} copyable={false} />
      <KV k="leading zeros" v={a.leadingZeros} copyable={false} />
      <KV k="trailing zeros" v={a.trailingZeros} copyable={false} />
      <KV k="next power of 2" v={`${a.nextPow2.toString()} (${hexOf(a.nextPow2, a.width)})`} />
      {!a.nextPow2Fits && <Note>The next power of 2 does not fit in {a.width} bits.</Note>}
    </div>
  );
}

/* ------------------------------------------------------------- Bits & fields */

/** The register drawn msb first, one block per field, unused ranges marked. */
function LayoutStrip({ fields, value, width }) {
  const order = [...fields].map((f, i) => ({ ...f, hue: hueOf(i) })).sort((x, y) => y.msb - x.msb);
  const blocks = [];
  let next = width - 1;
  for (const f of order) {
    if (f.msb < next) blocks.push({ key: `gap${next}`, msb: next, lsb: f.msb + 1 });
    blocks.push({ key: f.name, ...f });
    next = f.lsb - 1;
  }
  if (next >= 0) blocks.push({ key: `gap${next}`, msb: next, lsb: 0 });
  return (
    <div data-testid="bc-layout" className="mt-2 flex flex-wrap gap-0.5">
      {blocks.map((b) => (
        <div
          key={b.key}
          style={{ flexGrow: b.msb - b.lsb + 1 }}
          className={`min-w-[3.5rem] basis-0 rounded border px-1 py-1 text-center ${b.name ? b.hue.cell : 'border-dashed border-slate-700 bg-slate-950'}`}
        >
          <div className="text-slate-400">{b.msb === b.lsb ? b.msb : `${b.msb}:${b.lsb}`}</div>
          <div className={`truncate font-bold ${b.name ? b.hue.text : 'text-slate-400'}`} title={b.name || 'no field'}>{b.name || '-'}</div>
          <div className="truncate text-slate-100">{hexOf(getField(value, b.name ? b : { lsb: b.lsb, width: b.msb - b.lsb + 1 }), b.msb - b.lsb + 1)}</div>
        </div>
      ))}
    </div>
  );
}

export function FieldsView({ width, value, onValue, fieldText, onFieldText, prefix, onPrefix }) {
  const { fields, errors } = parseFieldSpec(fieldText, width);
  const macros = genCMacros(fields, { width, prefix });
  return (
    <div>
      <SectionBar title="Bitfields (C-style description)" />
      <textarea
        aria-label="Bitfield description"
        value={fieldText}
        onChange={(e) => onFieldText(e.target.value)}
        rows={2}
        spellCheck={false}
        className={`${FIELD} mt-1.5 w-full resize-y`}
        placeholder="EN[0] MODE[3:1] DIV[11:4]"
      />
      <Note>NAME[bit] or NAME[msb:lsb], separated by spaces or commas. Fields must not overlap.</Note>
      {errors.length > 0 && <Err>{errors.map((e) => <div key={e}>{e}</div>)}</Err>}
      {fields.length === 0 ? (
        <Note>Describe at least one field to see the register layout and C macros.</Note>
      ) : (
        <>
          <SectionBar title={`Register layout (${width} bits)`} />
          <LayoutStrip fields={fields} value={value} width={width} />
          <div className="mt-2 overflow-x-auto">
            <DataTable
              dense
              rowKey="name"
              rows={fields}
              columns={[
                { key: 'name', label: 'Field', render: (f, i) => <span className={`font-bold ${hueOf(i).text}`}>{f.name}</span> },
                { key: 'bits', label: 'Bits', render: (f) => `[${f.msb}:${f.lsb}]` },
                {
                  key: 'value', label: 'Value (edit)', render: (f) => (
                    <NumInput
                      aria-label={`${f.name} value`}
                      shown={getField(value, f).toString()}
                      parse={(t) => {
                        const p = parseNumber(t);
                        return p.ok && p.value >= 0n && p.value <= fieldMax(f) ? p : { ok: false };
                      }}
                      onCommit={(v) => { const r = setField(value, f, v, width); if (r.ok) onValue(r.value); }}
                      className="w-20 py-0"
                    />
                  ),
                },
                { key: 'hex', label: 'Hex', render: (f) => hexOf(getField(value, f), f.width) },
                { key: 'mask', label: 'Mask', render: (f) => <span className="break-all">0x{fieldMask(f).toString(16).toUpperCase()}</span> },
              ]}
            />
          </div>
          <SectionBar title="C macros">
            <label className="flex items-center gap-1.5">
              <span className={LABEL}>Prefix</span>
              <input aria-label="Macro prefix" value={prefix} onChange={(e) => onPrefix(e.target.value)} spellCheck={false} className={`${FIELD} w-28 py-0`} />
            </label>
            <CopyBtn text={macros} label="Copy C macros" />
          </SectionBar>
          <textarea
            readOnly
            aria-label="Generated C macros"
            value={macros}
            rows={Math.min(12, fields.length * 4 + 2)}
            wrap="off"
            className={`${FIELD} mt-1.5 w-full leading-snug`}
          />
          <Note>Uses uint32_t up to 32 bits and uint64_t above that. Include &lt;stdint.h&gt; in your C file.</Note>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- Float */

/** state: { fmt, src: 'dec'|'bits'|'bytes', dec, bits, bytes, endian } */
export function floatResult({ fmt, src, dec, bits, bytes, endian }) {
  const info = floatFormat(fmt);
  if (src === 'dec') {
    const enc = encodeFloatText(fmt, dec);
    return enc.ok ? { res: enc, enc } : { error: enc.error };
  }
  if (src === 'bits') {
    const p = parseNumber(bits);
    if (!p.ok) return { error: p.error };
    if (p.value < 0n || p.value >= 1n << BigInt(info.bits)) return { error: `${info.key} patterns are ${info.bits} bits` };
    return { res: decodeFloat(fmt, p.value) };
  }
  const p = parseHexBytes(bytes);
  if (!p.ok) return { error: p.error };
  const f = floatFromBytes(fmt, p.bytes, endian === 'LE');
  return f.ok ? { res: f } : { error: f.error };
}

function BitRun({ label, bits, cls }) {
  return (
    <div className={`min-w-0 rounded border px-1.5 py-1 ${cls}`}>
      <div className="text-slate-300">{label}</div>
      <div className="break-all text-sm font-bold text-slate-50">{bits}</div>
    </div>
  );
}

export function FloatView({ state, set, width, value, onSend }) {
  const info = floatFormat(state.fmt);
  const { res, enc, error } = floatResult(state);
  const specials = floatSpecials(state.fmt);
  const digits = res ? res.hex.slice(2).match(/../g).map((h) => parseInt(h, 16)) : [];
  const input = (label, key, src) => (
    <input
      aria-label={label}
      value={state[key]}
      onFocus={() => set({ src })}
      onChange={(e) => set({ src, [key]: e.target.value })}
      spellCheck={false}
      className={`${FIELD} w-full ${state.src === src ? 'border-violet-400' : ''}`}
    />
  );
  return (
    <div>
      <SectionBar title="IEEE 754 input">
        <select aria-label="Float format" value={state.fmt} onChange={(e) => set({ fmt: e.target.value })} className={`${FIELD} py-0`}>
          {Object.entries(FLOAT_FORMATS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
        </select>
        <ToolbarButton
          label="From display"
          title={`Decode the low ${info.bits} bits of the display value`}
          onClick={() => set({ src: 'bits', bits: hexOf(toUnsigned(value, width) & ((1n << BigInt(info.bits)) - 1n), info.bits) })}
        />
        <ToolbarButton label="To display" title="Put this bit pattern on the calculator display" disabled={!res} onClick={() => res && onSend(res.bits, info.bits)} />
      </SectionBar>
      <div className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5">
        <span className={LABEL}>Decimal</span>{input('Decimal input', 'dec', 'dec')}
        <span className={LABEL}>Bit pattern</span>{input('Bit pattern input', 'bits', 'bits')}
        <span className={LABEL}>Bytes</span>
        <span className="flex min-w-0 gap-1.5">
          {input('Byte input', 'bytes', 'bytes')}
          <select aria-label="Byte order" value={state.endian} onChange={(e) => set({ src: 'bytes', endian: e.target.value })} className={FIELD}>
            <option value="LE">little-endian</option>
            <option value="BE">big-endian</option>
          </select>
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className={LABEL}>Specials</span>
        {Object.keys(specials).map((name) => (
          <button key={name} type="button" onClick={() => set({ src: 'bits', bits: hexOf(specials[name], info.bits) })} className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-200 hover:border-violet-400 hover:text-violet-300">
            {name}
          </button>
        ))}
      </div>
      <Note>The box with the violet border drives the result (the one you used last).</Note>
      {error && <Err>{error}</Err>}
      {res && (
        <>
          <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
            <div className={LABEL}>Stored value</div>
            <div data-testid="bc-float-value" className="break-all text-3xl font-bold tabular-nums text-violet-300">{showNumber(res.value)}</div>
          </div>
          <div className="mt-2 grid grid-cols-[auto_auto_1fr] gap-1">
            <BitRun label="sign" bits={res.signBits} cls="border-amber-500/50 bg-amber-500/10" />
            <BitRun label={`exponent (bias ${res.bias})`} bits={res.expBits} cls="border-sky-500/50 bg-sky-500/10" />
            <BitRun label="mantissa" bits={res.mantBits} cls="border-emerald-500/50 bg-emerald-500/10" />
          </div>
          <div className="mt-1">
            <KV k="hex" v={res.hex} />
            <KV k="bytes, big-endian" v={hexBytes(digits)} />
            <KV k="bytes, little-endian" v={hexBytes([...digits].reverse())} />
            <KV k="sign / exponent field / mantissa field" v={`${res.sign} / ${res.expField} / ${res.mantField.toString()}`} copyable={false} />
            <KV k="unbiased exponent" v={res.unbiasedExponent === null ? 'n/a' : String(res.unbiasedExponent)} copyable={false} />
            <KV k="class" v={res.kind === 'nan' ? `NaN (${res.quiet ? 'quiet' : 'signaling'})` : res.kind} copyable={false} />
            <KV k="exact decimal" v={exactDecimal(res)} />
            {enc && (
              <>
                <KV k="exact" v={enc.exact ? 'yes' : enc.overflow ? 'no, too large: became infinity' : 'no, rounded to nearest'} copyable={false} />
                {enc.error !== null && (
                  <>
                    <KV k="error (stored - typed)" v={enc.error.toExponential(3)} copyable={false} />
                    <KV k="relative error" v={enc.relativeError === null ? 'n/a' : enc.relativeError.toExponential(3)} copyable={false} />
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- Fixed-point */

/** state: { q, mode: 'real'|'raw', real, raw, rounding, overflow } */
export function FixedView({ state, set, width, value, onSend }) {
  const q = parseQFormat(state.q);
  const info = q.ok ? qInfo(q) : null;
  let res = null;
  if (q.ok) {
    if (state.mode === 'real') {
      const p = parseDecimal(state.real);
      res = p.ok ? qFromReal(q, p.value, state) : p;
    } else res = qFromRaw(q, state.raw);
  }
  const canSend = res?.ok && [8, 16, 32, 64].some((w) => w >= q.width);
  return (
    <div>
      <SectionBar title="Q format">
        <ToolbarButton
          label="From display"
          title="Read the display value as a raw Q pattern"
          disabled={!q.ok}
          onClick={() => set({ mode: 'raw', raw: hexOf(toUnsigned(value, width) & ((1n << BigInt(q.width)) - 1n), q.width) })}
        />
        <ToolbarButton label="To display" title="Put the raw value on the calculator display" disabled={!canSend} onClick={() => canSend && onSend(toUnsigned(res.raw, q.width), q.width)} />
      </SectionBar>
      <div className="mt-1.5 flex flex-wrap items-end gap-2">
        <Field label="Format (Qm.n / UQm.n)">
          <input aria-label="Q format" value={state.q} onChange={(e) => set({ q: e.target.value })} spellCheck={false} className={`${FIELD} w-32`} />
        </Field>
        <Field label="Convert">
          <select aria-label="Conversion direction" value={state.mode} onChange={(e) => set({ mode: e.target.value })} className={FIELD}>
            <option value="real">real value to raw</option>
            <option value="raw">raw to real value</option>
          </select>
        </Field>
        {state.mode === 'real' ? (
          <>
            <Field label="Real value">
              <input aria-label="Real value" value={state.real} onChange={(e) => set({ real: e.target.value })} spellCheck={false} className={`${FIELD} w-32`} />
            </Field>
            <Field label="Rounding">
              <select aria-label="Rounding" value={state.rounding} onChange={(e) => set({ rounding: e.target.value })} className={FIELD}>
                <option value="nearest">nearest (ties to even)</option>
                <option value="truncate">truncate toward zero</option>
              </select>
            </Field>
            <Field label="Overflow">
              <select aria-label="Overflow" value={state.overflow} onChange={(e) => set({ overflow: e.target.value })} className={FIELD}>
                <option value="saturate">saturate</option>
                <option value="wrap">wrap</option>
              </select>
            </Field>
          </>
        ) : (
          <Field label="Raw value (hex or decimal)">
            <input aria-label="Raw value" value={state.raw} onChange={(e) => set({ raw: e.target.value })} spellCheck={false} className={`${FIELD} w-40`} />
          </Field>
        )}
      </div>
      {!q.ok && <Err>{q.error}</Err>}
      {res && !res.ok && <Err>{res.error}</Err>}
      {res?.ok && (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
              <div className={LABEL}>Raw</div>
              <div className="break-all text-3xl font-bold text-violet-300">{res.rawHex}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
              <div className={LABEL}>Real value</div>
              <div data-testid="bc-q-value" className="break-all text-3xl font-bold text-violet-300">{showNumber(res.value)}</div>
            </div>
          </div>
          <div className="mt-1">
            <KV k="raw (hex)" v={res.rawHex} />
            <KV k="raw (decimal)" v={res.raw.toString()} />
            <KV k="real value" v={String(res.value)} />
            {state.mode === 'real' && <KV k="error (value - input)" v={String(res.error)} copyable={false} />}
          </div>
          {state.mode === 'real' && res.overflowed && (
            <p className="mt-1 text-amber-300">The value is outside the range; result {state.overflow === 'saturate' ? 'saturated to the limit' : 'wrapped'}.</p>
          )}
          {state.mode === 'raw' && res.outOfRange && (
            <p className="mt-1 text-amber-300">The raw value is outside the {q.width}-bit range and was wrapped.</p>
          )}
        </>
      )}
      {info && (
        <>
          <SectionBar title={`Format ${info.label}`} />
          <KV k="total width" v={`${info.width} bits (${info.intBits} integer${info.signed ? ' incl. sign' : ''}, ${info.fracBits} fraction)`} copyable={false} />
          <KV k="range" v={`${info.minValue} .. ${info.maxValue}`} copyable={false} />
          <KV k="resolution (LSB)" v={String(info.resolution)} copyable={false} />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Data */

// Pair the LE and BE readings of each type on one row, like a hex editor's inspector.
function pairRows(rows) {
  const out = [];
  const byType = new Map();
  for (const r of rows) {
    const m = /^(.*?)\s*(?: (LE|BE)|(LE|BE) text)$/.exec(r.label);
    const order = m && (m[2] || m[3]);
    const type = m ? (m[3] ? `${m[1]} text` : m[1]).replace(/\s+/g, ' ') : r.label;
    if (!byType.has(type)) { byType.set(type, { type }); out.push(byType.get(type)); }
    byType.get(type)[order || 'both'] = r;
  }
  return out;
}

const cell = (r) => (!r ? '' : r.value === null ? <span className="text-slate-400">{r.note}</span> : <span className="break-all">{r.value}</span>);

export function ByteView({ bytesText, onBytesText, offText, onOffText, width, value }) {
  const bytes = parseHexBytes(bytesText);
  const off = parseNumber(offText);
  const offOk = off.ok && off.value >= 0n;
  const at = offOk ? Number(off.value) : 0;
  const rows = bytes.ok && offOk && bytes.bytes.length ? pairRows(inspectBytes(bytes.bytes, at)) : null;
  return (
    <div>
      <SectionBar title="Bytes">
        <ToolbarButton
          label="From display"
          title="Load the display value's bytes, big-endian"
          onClick={() => {
            const h = hexOf(toUnsigned(value, width), width).slice(2);
            onBytesText(h.match(/../g).join(' '));
          }}
        />
      </SectionBar>
      <textarea aria-label="Hex bytes" value={bytesText} onChange={(e) => onBytesText(e.target.value)} rows={2} spellCheck={false} placeholder="DE AD BE EF" className={`${FIELD} mt-1.5 w-full resize-y`} />
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          <span className={LABEL}>Offset</span>
          <input aria-label="Offset" value={offText} onChange={(e) => onOffText(e.target.value)} spellCheck={false} className={`${FIELD} w-20`} />
        </label>
        {bytes.ok && <span className="text-slate-400">{bytes.bytes.length} bytes (click one to inspect from it)</span>}
      </div>
      {!bytes.ok && <Err>{bytes.error}</Err>}
      {bytes.ok && !offOk && <Err>{off.ok ? 'Offset must be zero or positive' : off.error}</Err>}
      {bytes.ok && bytes.bytes.length > 0 && (
        <div className="mt-1.5 flex max-h-24 flex-wrap gap-0.5 overflow-auto">
          {bytes.bytes.slice(0, 256).map((b, i) => (
            <button key={i} type="button" aria-label={`byte ${i}`} onClick={() => onOffText(String(i))} className={`w-7 rounded border py-0.5 text-center ${i === at ? 'border-violet-400 bg-violet-500/25 text-slate-50' : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-500'}`}>
              {b.toString(16).toUpperCase().padStart(2, '0')}
            </button>
          ))}
          {bytes.bytes.length > 256 && <span className="self-center text-slate-400">first 256 shown; use Offset for the rest</span>}
        </div>
      )}
      {rows ? (
        <div className="mt-2">
          <DataTable
            dense
            rowKey="type"
            rows={rows}
            columns={[
              { key: 'type', label: `At offset ${at}`, render: (r) => <span className="whitespace-nowrap text-slate-300">{r.type}</span> },
              { key: 'le', label: 'Little-endian', render: (r) => cell(r.LE || r.both) },
              { key: 'be', label: 'Big-endian', render: (r) => cell(r.BE) },
            ]}
          />
        </div>
      ) : (
        bytes.ok && offOk && <Note>Paste hex bytes to read them as integers, floats, text and timestamps.</Note>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- Calculate */

export const OPS = [
  ['add', 'A + B'], ['sub', 'A - B'], ['mul', 'A * B'], ['div', 'A / B'], ['mod', 'A % B (remainder)'],
  ['and', 'A AND B'], ['or', 'A OR B'], ['xor', 'A XOR B'], ['not', 'NOT A'],
  ['shl', 'A << B (SHL)'], ['shr', 'A >> B (SHR, logical)'], ['sar', 'A >> B (SAR, arithmetic)'],
  ['rol', 'rotate A left by B'], ['ror', 'rotate A right by B'],
];

const FLAGS = [['c', 'CF', 'carry / borrow'], ['v', 'OF', 'signed overflow'], ['z', 'ZF', 'zero'], ['n', 'SF', 'sign']];

/** state: { a, b, op } */
export function AluView({ state, set, width, value, signed, onSend }) {
  const { a: aText, b: bText, op } = state;
  const unary = op === 'not';
  const shift = ['shl', 'shr', 'sar', 'rol', 'ror'].includes(op);
  const a = parseNumber(aText);
  const b = parseNumber(bText);
  let res = null;
  let error = null;
  if (!a.ok) error = `A: ${a.error}`;
  else if (!unary && !b.ok) error = `B: ${b.error}`;
  else {
    res = aluOp(op, a.value, unary ? 0n : b.value, width, { signed });
    if (!res.ok) { error = res.error; res = null; }
  }
  const shown = res ? (signed && res.flags.n ? res.result - (1n << BigInt(width)) : res.result) : null;
  return (
    <div>
      <SectionBar title="Calculate">
        <ToolbarButton label="A = display" title="Copy the display value into operand A" onClick={() => set({ a: hexOf(toUnsigned(value, width), width) })} />
        <ToolbarButton label="Result to display" title="Put the result on the calculator display" disabled={!res} onClick={() => res && onSend(res.result, width)} />
      </SectionBar>
      <div className="mt-1.5 flex flex-wrap items-end gap-2">
        <Field label="A">
          <input aria-label="Operand A" value={aText} onChange={(e) => set({ a: e.target.value })} spellCheck={false} className={`${FIELD} w-40`} />
        </Field>
        <Field label="Operation">
          <select aria-label="Operation" value={op} onChange={(e) => set({ op: e.target.value })} className={FIELD}>
            {OPS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        {!unary && (
          <Field label={shift ? 'B (count)' : 'B'}>
            <input aria-label="Operand B" value={bText} onChange={(e) => set({ b: e.target.value })} spellCheck={false} className={`${FIELD} w-40`} />
          </Field>
        )}
      </div>
      {error && <Err>{error}</Err>}
      {res && (
        <>
          <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
            <div className={LABEL}>Result at {width} bits</div>
            <div data-testid="bc-alu-result" className="break-all text-3xl font-bold text-violet-300">{hexOf(res.result, width)}</div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" data-testid="bc-flags">
            {FLAGS.map(([k, name, what]) => {
              const f = res.flags[k];
              return (
                <span key={k} data-flag={name} data-on={f === true} className={`rounded border px-2 py-1 ${f ? 'border-amber-400 bg-amber-500/20 text-amber-300' : 'border-slate-700 text-slate-400'}`}>
                  <b>{name} {f === null ? '-' : f ? 1 : 0}</b> {what}
                </span>
              );
            })}
          </div>
          <div className="mt-1">
            <KV k="hex" v={hexOf(res.result, width)} />
            <KV k="unsigned" v={res.result.toString()} />
            <KV k="signed" v={(res.flags.n ? res.result - (1n << BigInt(width)) : res.result).toString()} />
            <KV k="binary" v={'0b' + res.result.toString(2).padStart(width, '0')} />
            <KV k={`decimal (${signed ? 'signed' : 'unsigned'} mode)`} v={shown.toString()} copyable={false} />
          </div>
        </>
      )}
      <Note>Operands are cut to the low {width} bits. / and % follow the Signed / Unsigned switch and truncate toward zero. Shifts of {width} or more give 0 (or sign fill for SAR); rotates use the count modulo {width}.</Note>
    </div>
  );
}
