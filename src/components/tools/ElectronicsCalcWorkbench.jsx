import React, { useState } from 'react';
import { Calculator, Copy, Download, FlaskConical, RotateCcw } from 'lucide-react';
import { ProductShell, ToolbarButton, ToolbarSeparator } from '../common/product';
import { E_SERIES_NAMES, hasSIPrefix } from '../../utils/electronicsCalc.js';
import { EXAMPLES, initialValues } from '../../data/samples/electronics-calcSample.js';
import { CALCS, GROUPS, UNITS, DEFAULT_UNIT, bandChoices, solveCalc, reportText, tableCsv } from './ElectronicsCalcModels.jsx';
import { BAND_HEX } from './ElectronicsCalcViews.jsx';

/**
 * Bench calculator suite: calculator list, inputs with unit pickers, large readouts,
 * a schematic or chart, and nearest standard values. Everything is computed locally
 * from typed numbers; nothing is read from hardware.
 */

const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[13px] text-slate-100 focus:border-teal-400 focus:outline-none';
const TONE = { ok: 'text-emerald-300', marginal: 'text-amber-300', bad: 'text-rose-300' };
const HEAD = 'border-b border-slate-800 bg-slate-900/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300';

function Field({ field, values, set }) {
  const { key, label, options, unit, suffix, hint, placeholder, bands } = field;
  const v = values[key];
  if (bands) {
    const digits = bands === 4 ? 2 : 3;
    return (
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs text-slate-300">{label}</legend>
        {v.map((c, i) => {
          const name = i < digits ? `Digit ${i + 1}` : i === digits ? 'Multiplier' : i === digits + 1 ? 'Tolerance' : 'Tempco';
          return (
            <label key={i} className="flex items-center gap-2 text-xs text-slate-300">
              <span className="w-20 shrink-0">{name}</span>
              <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-sm border border-slate-500" style={{ background: BAND_HEX[c] }} />
              <select aria-label={name} value={c} onChange={(e) => set(key, v.map((x, j) => (j === i ? e.target.value : x)))} className={`flex-1 ${FIELD}`}>
                {bandChoices(bands, i).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          );
        })}
      </fieldset>
    );
  }
  const typed = unit && hasSIPrefix(v);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-slate-300">{label}</span>
      <span className="flex items-stretch gap-1">
        {options ? (
          <select aria-label={label} value={v} onChange={(e) => set(key, e.target.value)} className={`w-full ${FIELD}`}>
            {options.map(([o, text]) => <option key={o} value={o}>{text}</option>)}
          </select>
        ) : (
          <input aria-label={label} value={v ?? ''} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} spellCheck={false} className={`w-full ${FIELD}`} />
        )}
        {unit && (
          <select aria-label={`${label} unit`} value={values[`${key}Unit`] ?? DEFAULT_UNIT[unit]} onChange={(e) => set(`${key}Unit`, e.target.value)} disabled={typed} title={typed ? 'The typed prefix sets the unit' : undefined} className={`w-[4.75rem] shrink-0 ${FIELD} disabled:opacity-40`}>
            {Object.keys(UNITS[unit]).map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        )}
        {suffix && <span className="flex w-8 shrink-0 items-center text-xs font-bold text-slate-400">{suffix}</span>}
      </span>
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </div>
  );
}

function ResultTable({ table, onCopy, onDownload }) {
  return (
    <section>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${HEAD}`}>
        <h4>{table.title}</h4>
        {table.csv && (
          <span className="flex gap-1">
            <ToolbarButton icon={Copy} label="Copy table as CSV" onClick={() => onCopy(tableCsv(table), 'Table copied')} />
            <ToolbarButton icon={Download} label="CSV file" onClick={() => onDownload(table.csv, tableCsv(table))} />
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead>
            <tr>{table.head.map((h) => <th key={h} scope="col" className="border-b border-slate-800 px-3 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">{h}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i} aria-current={table.mark === i || undefined} className={`border-b border-slate-800/60 ${table.mark === i ? 'bg-teal-500/15' : 'even:bg-slate-900/40'}`}>
                {row.map((c, j) => <td key={j} className={`whitespace-nowrap px-3 py-0.5 ${c.tone ? TONE[c.tone] : 'text-slate-100'}`}>{typeof c === 'string' ? c : c.text}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** initialCalc exists for tests. */
export default function ElectronicsCalcWorkbench({ initialCalc = 'uart' }) {
  const [id, setId] = useState(initialCalc);
  const [all, setAll] = useState(initialValues);
  const [series, setSeries] = useState('E24');
  const [note, setNote] = useState('');

  const calc = CALCS[id];
  const values = all[id];
  const set = (key, v) => { setNote(''); setAll((s) => ({ ...s, [id]: { ...s[id], [key]: v } })); };
  const { out, error } = solveCalc(id, values, series);
  // "Example values" only while every input still matches one of the examples, unit pickers included.
  const example = EXAMPLES[id].find((e) => Object.keys({ ...e.values, ...values }).every((k) => String(values[k]) === String(e.values[k])));
  const load = (e) => { setNote(''); setAll((s) => ({ ...s, [id]: { ...e.values } })); };
  const pick = (next) => { setId(next); setNote(''); };

  const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote('Clipboard is not available here'); }
  };

  const status = error
    ? { state: 'error', label: 'Check inputs' }
    : example ? { state: 'idle', label: 'Example values' } : { state: 'ready', label: 'Computed' };

  const actions = error
    ? <ToolbarButton icon={FlaskConical} label="Load example" variant="primary" onClick={() => load(EXAMPLES[id][0])} />
    : <ToolbarButton icon={Copy} label="Copy result" variant="primary" onClick={() => copy(reportText(id, values, out, series), 'Result copied')} />;

  const toolbar = (
    <div role="toolbar" className="flex flex-wrap items-center gap-1.5">
      <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-300"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Examples</span>
      {/* Not ToolbarButtons: their capitals would turn µF into what reads as MF. */}
      {EXAMPLES[id].map((e) => (
        <button key={e.label} type="button" aria-pressed={example === e} onClick={() => load(e)}
          className={`min-h-[28px] rounded-md border px-2.5 py-1 text-xs font-bold ${example === e ? 'border-teal-500/40 bg-teal-500/10 text-teal-300' : 'border-transparent text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-slate-50'}`}>
          {e.label}
        </button>
      ))}
      <ToolbarSeparator />
      <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
        Series
        <select aria-label="Standard value series" value={series} onChange={(e) => setSeries(e.target.value)} className={FIELD}>
          {E_SERIES_NAMES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <ToolbarButton icon={RotateCcw} label="Reset all" onClick={() => { setAll(initialValues()); setSeries('E24'); setNote(''); }} />
      {note && <span role="status" className="text-xs text-teal-300">{note}</span>}
    </div>
  );

  return (
    <ProductShell
      title="Electronics Calculators" brand="BENCH-CALC" subtitle="Bench calculator suite · works offline · values accept 4.7k, 4k7, 100n"
      icon={Calculator} accent="teal" surface="paper" status={status} actions={actions} toolbar={toolbar}
      footer={<><span>{calc.name}</span><span>Standard values: {series}</span><span>Computed in this browser; no hardware is read.</span></>}
    >
      <div className="flex shrink-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950/85 @md:min-h-full @md:flex-row">
        <nav aria-label="Calculators" className="shrink-0 border-b border-slate-800 p-2 @md:w-44 @md:border-b-0 @md:border-r @md:p-0">
          <select aria-label="Calculator" value={id} onChange={(e) => pick(e.target.value)} className={`w-full @md:hidden ${FIELD}`}>
            {GROUPS.map(([g, ids]) => <optgroup key={g} label={g}>{ids.map((c) => <option key={c} value={c}>{CALCS[c].name}</option>)}</optgroup>)}
          </select>
          <div className="hidden @md:block">
            {GROUPS.map(([g, ids]) => (
              <div key={g}>
                <h3 className={HEAD}>{g}</h3>
                {ids.map((c) => (
                  <button key={c} type="button" onClick={() => pick(c)} aria-current={c === id ? 'page' : undefined}
                    className={`block w-full border-l-2 px-3 py-1 text-left text-xs ${c === id ? 'border-teal-400 bg-teal-500/15 font-bold text-teal-200' : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-50'}`}>
                    {CALCS[c].name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-slate-800 px-3 py-2">
            <h3 className="font-display text-lg font-bold uppercase tracking-wider text-slate-50">{calc.name}</h3>
            <p className="text-xs text-teal-300">{calc.formula}</p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col @lg:flex-row">
            <div className="shrink-0 border-b border-slate-800 @lg:w-64 @lg:border-b-0 @lg:border-r">
              <h4 className={HEAD}>Inputs{example && <span className="normal-case tracking-normal">{` · example: ${example.label}`}</span>}</h4>
              <div className="flex flex-col gap-2.5 p-3">
                {calc.fields(values).map((field) => <Field key={`${id}-${field.key}`} field={field} values={values} set={set} />)}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              {error ? (
                <p role="alert" className="m-3 rounded border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</p>
              ) : (
                <>
                  <div className="flex flex-wrap border-b border-slate-800" data-readouts>
                    {out.readouts.map((r) => (
                      <div key={r.label} className="min-w-0 flex-1 basis-36 border-r border-slate-800 px-3 py-2 last:border-r-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{r.label}</div>
                        <div className={`break-words text-2xl font-bold tabular-nums leading-tight ${TONE[r.tone] || 'text-teal-300'}`}>{r.value}</div>
                        {r.hint && <div className="text-xs text-slate-400">{r.hint}</div>}
                      </div>
                    ))}
                  </div>
                  {(out.warnings || []).map((w) => <p key={w} className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">{w}</p>)}
                  <div className="flex flex-wrap border-b border-slate-800">
                    {[[out.figureTitle, out.figure], [out.chartTitle, out.chart]].filter(([, node]) => node).map(([title, node]) => (
                      <figure key={title} className="min-w-0 flex-1 basis-[28rem] px-3 py-2">
                        <figcaption className="mb-1 text-xs font-bold text-slate-300">{title}</figcaption>
                        {node}
                      </figure>
                    ))}
                  </div>
                  {out.rows?.length > 0 && (
                    <dl className="border-b border-slate-800">
                      {out.rows.map(([k, v, tone]) => (
                        <div key={k} className="flex flex-wrap justify-between gap-x-4 px-3 py-0.5 text-xs even:bg-slate-900/40">
                          <dt className="text-slate-300">{k}</dt>
                          <dd className={`break-all text-right tabular-nums ${tone ? TONE[tone] : 'text-slate-100'}`}>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {(out.tables || []).map((t) => <ResultTable key={t.title} table={t} onCopy={copy} onDownload={download} />)}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </ProductShell>
  );
}
