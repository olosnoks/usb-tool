import React from 'react';
import { Download, Play, Power, Square } from 'lucide-react';
import { DataTable, Readout, ToolbarButton } from '../../common/product';
import { DMM_FUNCTIONS, limitResult } from '../../../utils/scpiTools';
import { FIELD, KEY, LABEL, TrendChart, si } from './views';

const KEYS = { 'VOLT:DC': 'DCV', 'VOLT:AC': 'ACV', 'CURR:DC': 'DCI', 'CURR:AC': 'ACI', RES: 'Ω 2W', FRES: 'Ω 4W', FREQ: 'FREQ', CAP: 'CAP', TEMP: 'TEMP' };

/** Supply setpoints, output keys and read-back. */
function SupplyStrip({ psu, onPsu, onApply, onOutput, onRead, readback, sample, busy, error }) {
  const reason = sample ? 'Sample instrument: nothing is connected' : undefined;
  const off = busy || sample;
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2 rounded-lg border border-slate-700 bg-slate-900/60 p-2" data-testid="usbtmc-supply">
      {[['channel', 'Channel', 1, 1], ['volts', 'Set V', 0.1, 0], ['amps', 'Limit A', 0.1, 0]].map(([k, label, step, min]) => (
        <label key={k} className="flex flex-col gap-0.5">
          <span className={LABEL}>{label}</span>
          <input type="number" step={step} min={min} value={psu[k]} onChange={(e) => onPsu({ ...psu, [k]: e.target.value })} className={`${FIELD} w-20 text-sm`} />
        </label>
      ))}
      <button type="button" onClick={onApply} disabled={off} title={reason} className={KEY}>Apply</button>
      <button type="button" onClick={() => onOutput(true)} disabled={off} title={reason} className={KEY}><Power className="h-3.5 w-3.5" aria-hidden="true" /> Output on</button>
      <button type="button" onClick={() => onOutput(false)} disabled={off} title={reason} className={KEY}>Output off</button>
      <button type="button" onClick={onRead} disabled={off} title={reason} className={KEY}>Read back</button>
      <div className="ml-auto flex gap-4 rounded border border-slate-800 bg-slate-950 px-3 py-1">
        <div><div className={LABEL}>Output V</div><div className="text-2xl font-bold tabular-nums text-amber-300">{readback ? si(readback.volts, 'V') : '--'}</div></div>
        <div><div className={LABEL}>Output A</div><div className="text-2xl font-bold tabular-nums text-amber-300">{readback ? si(readback.amps, 'A') : '--'}</div></div>
      </div>
      {error && <div role="alert" className="w-full text-rose-300">{error}</div>}
    </div>
  );
}

/** Large reading, function keys, logging with limits and a trend. */
export default function MeterPage({
  isSupply, supply, fn, onFn, query, onQuery, interval, onInterval, limits, onLimits,
  logging, samples, sample, onStart, onStop, onClear, onCsv
}) {
  // A custom query names its own quantity; show a unit only when it is clear.
  const unit = !query.trim() ? DMM_FUNCTIONS.find((f) => f.id === fn)?.unit || '' : /VOLT/i.test(query) ? 'V' : /CURR/i.test(query) ? 'A' : '';
  const values = samples.map((s) => s.v).filter(Number.isFinite);
  const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const std = values.length ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) : null;
  const last = samples.length ? samples[samples.length - 1].v : null;
  const verdict = limitResult(last, limits.low, limits.high);
  const fails = samples.filter((s) => limitResult(s.v, limits.low, limits.high) === 'fail').length;
  const rows = samples.slice(-60).reverse().map((s, i) => ({ ...s, n: samples.length - i }));
  const queryField = (
    <label className="flex items-center gap-1.5">
      <span className={LABEL}>{isSupply ? 'Query' : 'or query'}</span>
      <input value={query} onChange={(e) => onQuery(e.target.value)} disabled={logging} placeholder={isSupply ? 'MEAS:VOLT?' : 'READ?'} aria-label="Custom query" className={`${FIELD} w-40`} />
    </label>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {isSupply && <SupplyStrip {...supply} />}
      <div className="flex flex-col gap-2 @3xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col justify-center rounded-lg border-2 border-slate-700 bg-slate-950 px-3 py-1" data-testid="usbtmc-reading">
          <div className="flex justify-between gap-2 text-xs font-bold uppercase text-slate-300">
            <span>{query.trim() || DMM_FUNCTIONS.find((f) => f.id === fn)?.label}</span>
            <span className={verdict === 'fail' ? 'text-rose-300' : verdict === 'pass' ? 'text-emerald-300' : ''}>{verdict ? `now ${verdict} · ${fails} of ${samples.length} out of limits` : 'no limits set'}</span>
          </div>
          <div className={`${isSupply ? 'text-3xl' : 'text-5xl'} font-bold tabular-nums ${verdict === 'fail' ? 'text-rose-300' : last === null ? 'text-slate-500' : 'text-amber-300'}`}>{last === null ? '--' : si(last, unit)}</div>
        </div>
        <div className={`grid grid-cols-2 gap-2 ${isSupply ? '@3xl:w-[36rem] @3xl:grid-cols-4' : '@3xl:w-[22rem]'}`}>
          <Readout size="sm" label="Min" value={values.length ? si(Math.min(...values), unit) : ''} />
          <Readout size="sm" label="Max" value={values.length ? si(Math.max(...values), unit) : ''} />
          <Readout size="sm" label="Mean" value={values.length ? si(mean, unit) : ''} />
          <Readout size="sm" label="Std dev" value={values.length ? si(std, unit) : ''} />
        </div>
      </div>

      {!isSupply && (
        <div className="flex flex-wrap items-center gap-1">
          {DMM_FUNCTIONS.map((f) => (
            <button key={f.id} type="button" onClick={() => onFn(f.id)} disabled={!!query.trim() || logging} aria-pressed={fn === f.id && !query.trim()} title={`${f.label} (MEAS:${f.id}?)`} className={`${KEY} ${fn === f.id && !query.trim() ? '!border-amber-400 !text-amber-300' : ''}`}>{KEYS[f.id]}</button>
          ))}
          {queryField}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-1">
        {logging
          ? <ToolbarButton variant="primary" icon={Square} label="Stop" onClick={onStop} />
          : <ToolbarButton variant="primary" icon={Play} label="Start logging" onClick={onStart} disabled={sample} title={sample ? 'Sample instrument: these readings are canned' : undefined} />}
        {isSupply && queryField}
        <label className="flex items-center gap-1.5"><span className={LABEL}>Every</span><input type="number" min="50" value={interval} onChange={(e) => onInterval(e.target.value)} disabled={logging} className={`${FIELD} w-20`} /><span className="text-slate-300">ms</span></label>
        <label className="flex items-center gap-1.5"><span className={LABEL}>Low</span><input type="number" step="any" value={limits.low} onChange={(e) => onLimits({ ...limits, low: e.target.value })} aria-label="Low limit" className={`${FIELD} w-24`} /></label>
        <label className="flex items-center gap-1.5"><span className={LABEL}>High</span><input type="number" step="any" value={limits.high} onChange={(e) => onLimits({ ...limits, high: e.target.value })} aria-label="High limit" className={`${FIELD} w-24`} /></label>
        <button type="button" onClick={onClear} disabled={logging || !samples.length} className={KEY}>Clear</button>
        <button type="button" onClick={onCsv} disabled={!samples.length} className={KEY}><Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV</button>
      </div>

      <div className="flex min-h-[130px] flex-1 flex-col gap-2 @md:flex-row @md:overflow-hidden">
        <TrendChart samples={samples} unit={unit} low={limits.low} high={limits.high} />
        <div className="max-h-full overflow-auto rounded-lg border border-slate-800 bg-slate-950 @md:w-72">
          <DataTable
            dense
            rowKey="n"
            rows={rows}
            empty="No readings."
            columns={[
              { key: 'n', label: '#', align: 'right' },
              { key: 't', label: 'Time s', align: 'right', render: (r) => r.t.toFixed(1) },
              { key: 'v', label: 'Reading', align: 'right', render: (r) => <span className={limitResult(r.v, limits.low, limits.high) === 'fail' ? 'font-bold text-rose-300' : ''}>{si(r.v, unit)}</span> }
            ]}
          />
        </div>
      </div>
    </div>
  );
}
