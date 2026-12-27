import React, { useState } from 'react';
import { Copy, Check, ChevronDown, ChevronRight } from 'lucide-react';
import { ToolbarButton, useAccent } from '../../common/product';
import { maskedHex, accountMask, redactText } from '../../../utils/smartcardSession.js';
import { toHex } from '../../../utils/smartcardTools.js';

export const FIELD = 'min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';
export const HEADING = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-1.5';

const SW_TONE = { success: 'text-emerald-300', warning: 'text-amber-300', error: 'text-rose-300' };
export const swTone = (kind) => SW_TONE[kind] || 'text-slate-100';

export function ErrorLine({ children }) {
  return <div role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-200">{children}</div>;
}

export function CopyButton({ text, label = 'Copy', disabled, onCopied, variant }) {
  const [done, setDone] = useState(false);
  return (
    <ToolbarButton
      icon={done ? Check : Copy}
      label={label}
      variant={variant}
      disabled={disabled}
      onClick={() => {
        try { navigator.clipboard?.writeText(String(text)); } catch { /* clipboard unavailable */ }
        setDone(true);
        setTimeout(() => setDone(false), 900);
        onCopied?.();
      }}
    />
  );
}

export function Field({ label, value, onChange, width = 'w-20', type = 'text', placeholder }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className={LABEL}>{label}</span>
      <input type={type} autoComplete="off" spellCheck={false} className={`${FIELD} ${width}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/**
 * A hex or trace input. While it holds a PIN or a payment account number it
 * shows a masked, read-only copy; `reveal` uncovers account numbers only.
 */
export function GuardedArea({ label, value, onChange, reveal, rows = 3, placeholder }) {
  const r = redactText(value);
  const locked = r.secrets || (r.accounts && !reveal);
  const shown = !locked ? value : reveal ? maskPinsOnly(value) : r.text;
  return (
    <div className="min-w-0">
      <textarea
        aria-label={label}
        rows={rows}
        spellCheck={false}
        autoComplete="off"
        readOnly={locked}
        placeholder={placeholder}
        className={`${FIELD} w-full resize-y leading-relaxed ${locked ? 'border-amber-500/50' : ''}`}
        value={shown}
        onChange={(e) => onChange(e.target.value)}
      />
      {locked && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
          <span>Masked view (read-only): {r.secrets ? 'PIN or key data' : 'account data'} is hidden.</span>
          <button type="button" className="font-bold underline" onClick={() => onChange('')}>Clear field</button>
        </div>
      )}
    </div>
  );
}

// With account numbers revealed, PIN and key data fields stay hidden.
function maskPinsOnly(value) {
  return String(value).split('\n').map((line) => (redactText(line).secrets ? redactText(line).text : line)).join('\n');
}

export function KV({ k, children }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 border-b border-slate-800/60 py-0.5 text-xs last:border-0">
      <span className="text-slate-400">{k}</span>
      <span className="break-words text-slate-100">{children === null || children === undefined || children === '' ? '-' : children}</span>
    </div>
  );
}

// ---------------------------------------------------------------- TLV tree

const ACCOUNT_TAGS = new Set(['57', '9F6B', '56', '9F1F', '9F20']);

export function tlvValueText(node, reveal) {
  if (reveal) return node.hex;
  if (ACCOUNT_TAGS.has(node.tag)) return maskedHex(node.value, new Set(node.value.keys()));
  if (node.tag === '5A') return maskedHex(node.value, new Set(Array.from(node.value.keys()).slice(0, -2)));
  return maskedHex(node.value, accountMask(node.value));
}

function TlvNode({ node, depth, reveal }) {
  const [open, setOpen] = useState(true);
  const a = useAccent();
  const kids = node.constructed && node.children.length > 0;
  const value = !node.constructed && node.hex ? tlvValueText(node, reveal) : '';
  const printable = value && !value.includes('*') && node.value.length >= 3 && node.value.every((c) => c >= 0x20 && c < 0x7f);
  return (
    <li>
      <div className="flex min-w-0 items-start gap-2 py-0.5" style={{ paddingLeft: depth * 16 }}>
        {kids ? (
          <button type="button" onClick={() => setOpen(!open)} aria-label={open ? 'Collapse' : 'Expand'} className="mt-0.5 shrink-0 text-slate-300">
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : <span className="w-3 shrink-0" />}
        <span className={`shrink-0 font-bold ${a.text}`}>{node.tag}</span>
        <span className="shrink-0 text-slate-400">[{node.length}]</span>
        <div className="min-w-0 flex-1">
          <span className="text-slate-100">{node.name || <span className="text-slate-400">{node.tagClass} tag</span>}</span>
          {node.truncated && <span className="ml-2 text-amber-300">truncated</span>}
          {value && <div className="break-all text-slate-300">{value}{printable && <span className="ml-2 text-emerald-300">&quot;{String.fromCharCode(...node.value)}&quot;</span>}</div>}
        </div>
        <span className="shrink-0 text-[11px] text-slate-400">@{node.offset}</span>
      </div>
      {open && kids && <ul>{node.children.map((c, i) => <TlvNode key={`${c.offset}-${i}`} node={c} depth={depth + 1} reveal={reveal} />)}</ul>}
    </li>
  );
}

export function TlvTree({ result, reveal }) {
  return (
    <div className="min-w-0 text-xs">
      <ul>{result.nodes.map((n, i) => <TlvNode key={`${n.offset}-${i}`} node={n} depth={0} reveal={reveal} />)}</ul>
      {result.errors.map((e, i) => <ErrorLine key={i}>{e}</ErrorLine>)}
    </div>
  );
}

export const spaced = (bytes) => toHex(bytes);
