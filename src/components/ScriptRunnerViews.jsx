// Panes of the Test Runner: script editor, step form, step list and transcript.
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import { DataTable, ToolbarButton } from './common/product';
import { toEscaped } from '../utils/scriptModel';
import { stepToLine } from '../utils/scriptText';

export const FIELD = 'min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-violet-400 disabled:opacity-60';
export const LABEL = 'text-[11px] font-bold uppercase tracking-wider text-slate-300';

const LAMPS = {
  pass: 'bg-emerald-400 shadow-[0_0_8px_1px] shadow-emerald-400/70',
  fail: 'bg-rose-400 shadow-[0_0_8px_1px] shadow-rose-400/70',
  running: 'bg-amber-400 animate-pulse-fast shadow-[0_0_8px_1px] shadow-amber-400/70',
  aborted: 'bg-amber-700',
  untested: 'border border-slate-500 bg-slate-800',
};
const WORDS = { pass: 'PASS', fail: 'FAIL', running: 'RUN', aborted: 'STOPPED' };
const TONE = { pass: 'text-emerald-300', fail: 'text-rose-300', running: 'text-amber-300', aborted: 'text-amber-300' };

export function Lamp({ status = 'untested' }) {
  return <span aria-hidden="true" data-lamp={status} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${LAMPS[status] || LAMPS.untested}`} />;
}

export function ScriptEditor({ text, errors, lines, steps, results, onChange, disabled }) {
  const gutter = useRef(null);
  const count = Math.max(1, text.split('\n').length);
  const bad = new Set(errors.map((e) => e.line));
  const statusOfLine = (n) => results[steps[lines.indexOf(n)]?.id]?.status;
  return (
    <div className="flex min-h-[12rem] flex-1 flex-col">
      <div className="flex min-h-0 flex-1 bg-slate-950">
        <div ref={gutter} aria-hidden="true" className="w-12 shrink-0 select-none overflow-hidden border-r border-slate-800 py-1.5 text-right text-xs leading-5 text-slate-400">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className={`flex h-5 items-center justify-end gap-1.5 pr-2 ${bad.has(i + 1) ? 'bg-rose-500/25 font-bold text-rose-200' : ''}`}>
              {statusOfLine(i + 1) && <Lamp status={statusOfLine(i + 1)} />}
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          aria-label="Suite script"
          value={text}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.target.scrollTop; }}
          disabled={disabled}
          spellCheck={false}
          wrap="off"
          className="min-h-0 min-w-0 flex-1 resize-none whitespace-pre bg-transparent px-2 py-1.5 font-mono text-xs leading-5 text-slate-100 outline-none"
        />
      </div>
      {errors.length > 0 ? (
        <ul role="alert" className="max-h-20 shrink-0 overflow-auto border-t border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs text-rose-200">
          {errors.map((e) => <li key={`${e.line}-${e.message}`}><b>Line {e.line}:</b> {e.message}</li>)}
        </ul>
      ) : (
        <p className="shrink-0 border-t border-slate-800 px-2 py-1 text-xs text-slate-300">
          One step per line: send, expect, delay, dtr, rts, baud. Clauses: eol, timeout, retries, repeat, until, onfail.
        </p>
      )}
    </div>
  );
}

function Row({ label, children }) {
  return (
    <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
      <span className={LABEL}>{label}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</span>
    </label>
  );
}

const select = (label, value, onChange, disabled, options) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={FIELD}>
    {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
  </select>
);

export function StepForm({ step, index, steps, result, disabled, onChange, onMove, onDuplicate, onRemove }) {
  if (!step) return <p className="p-3 text-xs text-slate-300">Add a step, or pick one in the step list.</p>;
  const type = step.type || 'send';
  const set = (field) => (value) => onChange(step.id, field, value);
  const input = (field, label, cls = 'flex-1', numeric = false) => (
    <input
      aria-label={label}
      type={numeric ? 'number' : 'text'}
      value={numeric ? step[field] : toEscaped(step[field])}
      onChange={(e) => set(field)(numeric ? Number(e.target.value) : e.target.value)}
      disabled={disabled}
      className={`${FIELD} ${cls}`}
    />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-2">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 pb-1.5">
        <b className="mr-auto text-xs uppercase tracking-wide text-violet-300">Step {index + 1} of {steps.length}</b>
        <ToolbarButton icon={ArrowUp} title="Move up" onClick={() => onMove(-1)} disabled={disabled || index === 0} />
        <ToolbarButton icon={ArrowDown} title="Move down" onClick={() => onMove(1)} disabled={disabled || index === steps.length - 1} />
        <ToolbarButton icon={Copy} title="Duplicate step" onClick={onDuplicate} disabled={disabled} />
        <ToolbarButton icon={Trash2} title="Remove step" onClick={onRemove} disabled={disabled || steps.length <= 1} />
      </div>
      {result && (
        <div className="border-b border-slate-800 pb-1.5">
          <div className={LABEL}>Last result</div>
          <div data-testid="step-result" className={`text-xs font-bold ${TONE[result.status] || 'text-slate-300'}`}>
            {WORDS[result.status]} in {result.timeMs} ms{result.iterations?.length > 1 ? `, ${result.iterations.length} attempts` : ''}
          </div>
          {result.error && <div className="break-all text-xs text-rose-200">{toEscaped(result.error)}</div>}
          {Object.keys(result.captures || {}).length > 0 && (
            <div className="text-xs text-slate-200">
              Captured: {Object.entries(result.captures).map(([k, v]) => <code key={k} className="mr-2 text-violet-300">{`\${${k}}`}={toEscaped(v)}</code>)}
            </div>
          )}
          {result.output && <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-950 p-1.5 text-xs text-slate-200">{result.output}</pre>}
        </div>
      )}
      <Row label="Type">{select('Step type', type, set('type'), disabled, [['send', 'send / expect'], ['delay', 'delay'], ['dtr', 'set DTR'], ['rts', 'set RTS'], ['baud', 'set baud']])}</Row>
      {type === 'send' ? (
        <>
          <Row label="Send">
            {input('send', 'Send')}
            {select('Line ending', step.lineEnding || 'none', set('lineEnding'), disabled, [['none', 'no EOL'], ['cr', 'CR'], ['lf', 'LF'], ['crlf', 'CRLF']])}
          </Row>
          <Row label="Expect">
            {input('expect', 'Expect')}
            {select('Expect mode', step.expectMode || 'plain', set('expectMode'), disabled, [['plain', 'text'], ['regex', 'regex'], ['any', 'any of (||)'], ['not', 'must NOT appear']])}
          </Row>
          <Row label="Match">
            <input type="checkbox" checked={step.caseSensitive !== false} onChange={(e) => set('caseSensitive')(e.target.checked)} disabled={disabled} />
            <span className="text-xs text-slate-200">case sensitive</span>
          </Row>
          <Row label="Timeout ms">{input('timeoutMs', 'Timeout', 'w-24', true)}</Row>
        </>
      ) : (
        <Row label={type === 'delay' ? 'Delay ms' : type === 'baud' ? 'Baud' : '1 high, 0 low'}>{input('value', 'Value', 'w-28')}</Row>
      )}
      <Row label="Loop">
        {select('Loop mode', step.loopMode || 'count', set('loopMode'), disabled, [['count', 'repeat N times'], ['until', 'until it passes, max']])}
        <input aria-label="Loop count" type="number" min="1" value={step.loopCount ?? 1} onChange={(e) => set('loopCount')(Number(e.target.value))} disabled={disabled} className={`${FIELD} w-16`} />
      </Row>
      <Row label="Retries">
        <input aria-label="Retries" type="number" min="0" value={step.retries ?? 0} onChange={(e) => set('retries')(Number(e.target.value))} disabled={disabled} className={`${FIELD} w-16`} />
      </Row>
      <Row label="On fail">
        {select('On fail', step.onFail || 'stop', set('onFail'), disabled, [['stop', 'stop'], ['continue', 'continue'], ['goto', 'goto step']])}
        {step.onFail === 'goto' && select('Goto target', step.gotoId || '', set('gotoId'), disabled, [['', '(choose)'], ...steps.map((s, j) => [s.id, `#${j + 1}`])])}
      </Row>
    </div>
  );
}

const describe = (step, steps) => {
  if (step.type && step.type !== 'send') return `${step.type} ${step.value}${step.type === 'delay' ? ' ms' : ''}`;
  return step.send === '' && step.lineEnding === 'none' && step.expect !== ''
    ? 'wait'
    : `${toEscaped(step.send)}${{ cr: '\\r', lf: '\\n', crlf: '\\r\\n' }[step.lineEnding] || ''}` || stepToLine(step, steps);
};

export function StepList({ steps, results, tally, selected, onSelect, onAdd, disabled }) {
  const soak = Object.values(tally).some((t) => t.pass + t.fail > 1);
  const columns = [
    { key: 'n', label: '#', width: '3.25rem', render: (s, i) => (
      <span className="flex items-center gap-1.5"><Lamp status={results[s.id]?.status} />{i + 1}</span>
    ) },
    { key: 'what', label: 'Send / action', render: (s) => <span className="break-all text-slate-100">{describe(s, steps)}</span> },
    { key: 'expect', label: 'Expect', render: (s) => (s.type === 'send' || !s.type) && s.expect !== '' ? (
      <span className="break-all text-violet-200">
        {s.expectMode === 'not' && <b className="text-rose-300">NOT </b>}
        {s.expectMode === 'regex' ? `/${toEscaped(s.expect)}/` : toEscaped(s.expect)}
      </span>
    ) : <span className="text-slate-400">-</span> },
    { key: 'result', label: 'Result', width: '4.5rem', render: (s) => {
      const r = results[s.id];
      return r ? <b className={TONE[r.status]}>{WORDS[r.status]}</b> : <span className="text-slate-400">-</span>;
    } },
    { key: 'ms', label: 'ms', align: 'right', width: '4rem', render: (s) => results[s.id] && results[s.id].status !== 'running' ? results[s.id].timeMs : '' },
    ...(soak ? [{ key: 'tally', label: 'Pass/runs', align: 'right', width: '5rem', render: (s) => {
      const t = tally[s.id];
      return t ? <span className={t.fail ? 'font-bold text-rose-300' : 'text-emerald-300'}>{t.pass}/{t.pass + t.fail}</span> : '';
    } }] : []),
  ];
  return (
    <section aria-label="Step list" className="flex min-h-[12rem] min-w-0 flex-1 flex-col border border-slate-800 bg-cyber-card">
      <header className="flex shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1">
        <h3 className="mr-auto text-xs font-bold uppercase tracking-wider text-slate-100">Steps ({steps.length})</h3>
        <ToolbarButton icon={Plus} label="Add Step" onClick={onAdd} disabled={disabled} />
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable columns={columns} rows={steps} rowKey="id" selectedKey={steps[selected]?.id} onRowClick={(s) => onSelect(steps.indexOf(s))} empty="No steps. Write a line in the script editor or press Add Step." />
      </div>
    </section>
  );
}

const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
const DIR = { tx: ['TX', 'text-violet-300'], rx: ['RX', 'text-emerald-300'], sys: ['--', 'text-amber-300'] };

export function Transcript({ entries, onClear, empty }) {
  const [asHex, setAsHex] = useState(false);
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [entries]);
  const dec = new TextDecoder();
  return (
    <section aria-label="Transcript" className={`flex min-w-0 shrink-0 flex-col border border-slate-800 bg-slate-950 ${entries.length ? 'min-h-[14rem] @md:min-h-[10rem] @md:flex-[2] @md:basis-0' : ''}`}>
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-2 py-1">
        <h3 className="mr-auto text-xs font-bold uppercase tracking-wider text-slate-100">Transcript</h3>
        <span className="text-xs text-slate-300">{entries.length} records</span>
        <ToolbarButton label="Hex" active={asHex} onClick={() => setAsHex((v) => !v)} />
        <ToolbarButton label="Clear" onClick={onClear} disabled={!entries.length} />
      </header>
      {entries.length === 0 ? empty : (
        <div ref={box} className="min-h-0 flex-1 overflow-auto py-1">
          {entries.map((e, i) => (
            <div key={i} className="grid grid-cols-[4.5rem_1.75rem_2rem_minmax(0,1fr)] gap-2 px-2 text-xs leading-5 even:bg-slate-900/50">
              <span className="text-right tabular-nums text-slate-400">{(e.t / 1000).toFixed(3)}</span>
              <b className={DIR[e.dir][1]}>{DIR[e.dir][0]}</b>
              <span className="tabular-nums text-slate-400">{e.step ? `#${e.step}` : ''}</span>
              <span className={`whitespace-pre-wrap break-all ${e.dir === 'sys' ? 'text-amber-200' : 'text-slate-100'}`}>
                {e.dir === 'sys' ? e.text : asHex ? hex(e.bytes) : toEscaped(dec.decode(Uint8Array.from(e.bytes)))}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
