// Read-only preview of the selected file: decoded fields, text or hex.
import React, { useState } from 'react';
import { decodeFlipperFile } from '../../../../utils/flipperFormats';
import { formatHexDump, isPrintableText } from '../../../../utils/flipperDriver';

const HEX_LIMIT = 4096;
const TEXT_LIMIT = 100000;

/** Timings as a square wave: high while the carrier was on. */
function Waveform({ timings }) {
  const total = timings.reduce((n, t) => n + Math.abs(t), 0) || 1;
  let x = 0;
  let d = '';
  for (const t of timings) {
    const y = t > 0 ? 4 : 36;
    d += `${d ? 'L' : 'M'}${((x / total) * 1000).toFixed(1)} ${y}`;
    x += Math.abs(t);
    d += `L${((x / total) * 1000).toFixed(1)} ${y}`;
  }
  return (
    <svg role="img" aria-label={`Waveform of the first ${timings.length} timings`} viewBox="0 0 1000 40" preserveAspectRatio="none" className="h-14 w-full rounded border border-slate-800 bg-slate-950 text-orange-300">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Heading = ({ children }) => <h4 className="pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-slate-300 first:pt-0">{children}</h4>;

function Pairs({ rows }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.line}-${r.key}`} className="border-b border-slate-800/70 align-top">
            <th scope="row" className="w-2/5 py-0.5 pr-2 text-left font-normal text-slate-400">{r.key}</th>
            <td className="break-all py-0.5 font-bold text-slate-100">{r.value}{r.note && <span className="ml-2 font-normal text-orange-300">{r.note}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Decoded({ data }) {
  return (
    <div data-testid="flipper-decoded">
      {data.errors.length > 0 && (
        <p role="alert" className="mb-2 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-200">
          {data.errors.length} line(s) not understood. Line {data.errors[0].line}: {data.errors[0].message}.
        </p>
      )}
      <Heading>{data.kind}</Heading>
      <Pairs rows={data.fields} />
      {data.raw && (
        <>
          <Heading>Raw timings</Heading>
          <p className="pb-1 text-slate-300">
            {data.raw.count} values, {(data.raw.totalUs / 1000).toFixed(1)} ms in total, pulses {data.raw.minUs} to {data.raw.maxUs} µs
          </p>
          <Waveform timings={data.timings} />
        </>
      )}
      {data.signals.length > 0 && (
        <>
          <Heading>Signals ({data.signals.length})</Heading>
          <table className="w-full border-collapse">
            <thead><tr className="border-b border-slate-700 text-left text-slate-400">{['Name', 'Protocol', 'Address', 'Command'].map((h) => <th key={h} scope="col" className="py-0.5 pr-2 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {data.signals.map((s) => (
                <tr key={s.line} className="border-b border-slate-800/70 align-top text-slate-100">
                  <td className="break-all py-0.5 pr-2 font-bold">{s.name}</td><td className="pr-2">{s.protocol}</td>
                  <td className="pr-2">{s.address}</td><td>{s.command}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {data.memory.length > 0 && (
        <>
          <Heading>Memory ({data.memory.length})</Heading>
          <Pairs rows={data.memory} />
        </>
      )}
    </div>
  );
}

export default function FilePreview({ name, bytes, initialView }) {
  const [wanted, setView] = useState(initialView || null);
  const printable = isPrintableText(bytes);
  const text = printable ? new TextDecoder('utf-8').decode(bytes) : '';
  const decoded = printable ? decodeFlipperFile(name, text) : null;
  const views = [decoded && ['decoded', 'Decoded'], printable && ['text', 'Text'], ['hex', 'Hex']].filter(Boolean);
  const view = views.some(([id]) => id === wanted) ? wanted : views[0][0];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div role="tablist" className="flex items-center gap-1 border-b border-slate-800 px-2 pt-1">
        {views.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`border-b-2 px-2 py-1 text-xs font-bold uppercase ${view === id ? 'border-orange-400 text-orange-300' : 'border-transparent text-slate-300 hover:text-slate-100'}`}>
            {label}
          </button>
        ))}
        <span className="ml-auto text-slate-400">{printable ? 'text' : 'binary'}, {bytes.length} bytes</span>
      </div>
      <div className="min-h-0 flex-1 select-text overflow-auto p-2">
        {view === 'decoded' && <Decoded data={decoded} />}
        {view === 'text' && (
          <pre className="whitespace-pre-wrap break-all text-xs leading-5 text-slate-100">
            {text.slice(0, TEXT_LIMIT) || '(empty file)'}
            {text.length > TEXT_LIMIT && '\n[preview cut here; Download saves the whole file]'}
          </pre>
        )}
        {view === 'hex' && <pre className="overflow-x-auto text-xs leading-5 text-slate-100">{formatHexDump(bytes, HEX_LIMIT)}</pre>}
      </div>
    </div>
  );
}
