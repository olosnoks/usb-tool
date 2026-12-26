import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAccent } from '../../common/product';

const FLAGS = [['UP', 'user present'], ['UV', 'user verified'], ['BE', 'backup eligible'], ['BS', 'backed up'], ['AT', 'attested data'], ['ED', 'extension data']];

/** The six authenticatorData flag bits as lamps. */
function FlagLamps({ flags }) {
  const a = useAccent();
  return (
    <span className="flex flex-wrap gap-1">
      {FLAGS.map(([k, name]) => (
        <span key={k} title={name} className={`rounded border px-1.5 text-xs ${flags[k] ? `${a.border} ${a.bg} font-bold text-slate-50` : 'border-slate-800 text-slate-400'}`}>
          {k} {flags[k] ? 1 : 0}
        </span>
      ))}
    </span>
  );
}

const isBranch = (v) => v !== null && typeof v === 'object' && !(v instanceof Uint8Array) && Object.keys(v).length > 0;

function Node({ name, value }) {
  const [open, setOpen] = useState(true);
  if (name === 'flags' && value && 'raw' in value) {
    return (
      <li className="flex flex-wrap items-center gap-2 py-0.5 pl-5">
        <span className="text-slate-300">flags 0x{value.raw.toString(16).padStart(2, '0')}</span>
        <FlagLamps flags={value} />
      </li>
    );
  }
  if (!isBranch(value)) {
    const empty = value === null || value === undefined || (typeof value === 'object' && !Object.keys(value).length);
    return (
      <li className="flex min-w-0 gap-2 py-px pl-5">
        <span className="shrink-0 text-slate-300">{name}</span>
        <span className={`min-w-0 break-all ${empty ? 'text-slate-400' : 'font-bold text-slate-100'}`}>{empty ? 'none' : String(value)}</span>
      </li>
    );
  }
  return (
    <li className="min-w-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 py-px font-bold text-slate-100 hover:text-slate-50">
        {open ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
        {name}
      </button>
      {open && <Tree value={value} nested />}
    </li>
  );
}

/** A decoded structure as a collapsible tree. */
export default function Tree({ value, nested }) {
  return (
    <ul className={`min-w-0 text-xs ${nested ? 'ml-2 border-l border-slate-700 pl-1' : ''}`}>
      {Object.entries(value).map(([k, v]) => <Node key={k} name={Array.isArray(value) ? `[${k}]` : k} value={v} />)}
    </ul>
  );
}
