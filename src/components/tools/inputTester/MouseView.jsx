import React from 'react';
import { DataTable } from '../../common/product';
import { BTN, Bench, Big, FIELD, Figures, Histogram, Pane, fmt } from './parts.jsx';
import { LineChart } from './plots.jsx';

export const MOUSE_BUTTONS = ['Left', 'Middle', 'Right', 'Back', 'Forward'];

/** A generic mouse seen from above; keys light while held. */
function MouseDiagram({ held, perButton }) {
  const cls = (i) => (held.includes(i) ? 'fill-emerald-400 stroke-emerald-200' : perButton[i] ? 'fill-emerald-500/20 stroke-emerald-400' : 'fill-slate-900 stroke-slate-500');
  const key = (i, d) => <path d={d} strokeWidth="1.5" className={cls(i)} data-button={i} data-lit={held.includes(i) || undefined} />;
  return (
    <svg viewBox="0 0 120 170" className="h-40 w-28 shrink-0" role="img" aria-label="Mouse buttons">
      <rect x="14" y="6" width="92" height="158" rx="46" strokeWidth="2" className="fill-slate-900/60 stroke-slate-600" />
      {key(0, 'M55 10 C32 12 19 28 17 66 H55 Z')}
      {key(2, 'M65 10 C88 12 101 28 103 66 H65 Z')}
      {key(1, 'M54 24 h12 v34 h-12 z')}
      {key(4, 'M8 76 h10 v26 h-10 z')}
      {key(3, 'M8 108 h10 v26 h-10 z')}
    </svg>
  );
}

const kindTone = { chatter: 'font-bold text-amber-300', double: 'text-cyan-300', separate: 'text-slate-300' };

export default function MouseView({ state, bench, sample, chatterMs }) {
  const { clicks, dpi, summary, hist, wheel, path } = state;
  const trace = path.map((p) => `${(p.x * 400).toFixed(1)},${(p.y * 200).toFixed(1)}`).join(' ');
  const pairs = clicks.pairs.slice(-40).reverse().map((p, i) => ({ ...p, n: clicks.pairs.length - i }));
  const off = sample ? 'Off in sample mode' : undefined;

  return (
    <>
      <Bench className="@4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Pane title="Test surface" actions={<button type="button" className={BTN} onClick={bench.clear} disabled={sample} title={off}>Clear results</button>}>
          <div className="flex flex-wrap items-stretch gap-3 @md:flex-nowrap">
            <div
              ref={bench.setSurface}
              {...bench.handlers}
              data-mouse-surface
              aria-label="Mouse test surface"
              className="relative h-56 min-w-0 flex-1 basis-full cursor-crosshair select-none touch-none overflow-hidden rounded-lg border-2 border-dashed border-emerald-500/40 bg-slate-900/60 @md:basis-0"
            >
              <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-label="Pointer path trace" role="img">
                <polyline points={trace} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" className="text-emerald-300" />
              </svg>
              <span className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-slate-300">
                {dpi.measuring ? 'Pointer locked: click here or press Esc to finish' : sample ? 'Sample path (live input is off)' : 'Move, click and scroll here'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MouseDiagram held={state.held} perButton={clicks.perButton} />
              <ul className="space-y-0.5 text-slate-300">
                {MOUSE_BUTTONS.map((name, i) => (
                  <li key={name} className={state.held.includes(i) ? 'font-bold text-emerald-300' : ''}>{name}: <b className="text-slate-100">{clicks.perButton[i] || 0}</b></li>
                ))}
              </ul>
            </div>
          </div>
        </Pane>

        <Pane title="Polling rate">
          <div className="grid grid-cols-4 gap-2">
            <Big label="Now" value={state.rateNow != null ? state.rateNow.toFixed(0) : '--'} unit="Hz" />
            <Big label="Min" value={summary ? summary.min.toFixed(0) : '--'} unit="Hz" />
            <Big label="Avg" value={summary ? summary.avg.toFixed(0) : '--'} unit="Hz" />
            <Big label="Max" value={summary ? summary.max.toFixed(0) : '--'} unit="Hz" />
          </div>
          <div className="my-2 space-y-2">
            <LineChart label="Polling rate graph" length={100} series={[{ name: 'rate', values: state.series, tone: 'text-emerald-300' }]} className="h-20" />
            <Histogram hist={hist} label="Time between events" height="h-12" />
          </div>
          <p className="text-slate-400">
            Jitter {state.intervals?.jitterMs != null ? `${state.intervals.jitterMs.toFixed(3)} ms` : '--'}. This is the event rate the browser delivers ({bench.rawSupported || sample ? 'pointerrawupdate' : 'pointermove'}), not the USB poll rate. Keep moving for over a second to get a reading.
          </p>
        </Pane>
      </Bench>

      <Bench className="@4xl:grid-cols-3">
        <Pane title="Click test" body="">
          <div className="px-3 py-2">
            <Figures rows={[
              ['Presses', clicks.total],
              ['Double clicks', clicks.doubleClicks, 'text-cyan-300'],
              ['Average double-click gap', clicks.avgDoubleIntervalMs != null ? `${clicks.avgDoubleIntervalMs.toFixed(0)} ms` : '--'],
              [`Chatter (under ${chatterMs} ms)`, clicks.chatter, clicks.chatter ? 'text-amber-300' : undefined],
            ]} />
          </div>
          <DataTable
            dense
            maxHeight="12rem"
            rowKey="n"
            rows={pairs}
            empty="Press a button twice on the surface."
            columns={[
              { key: 'button', label: 'Button', render: (p) => MOUSE_BUTTONS[p.button] || `Button ${p.button}` },
              { key: 'intervalMs', label: 'Gap ms', align: 'right', render: (p) => p.intervalMs.toFixed(0) },
              { key: 'kind', label: 'Verdict', render: (p) => <span className={kindTone[p.kind]}>{p.kind}</span> },
            ]}
          />
        </Pane>

        <Pane title="Scroll test" body="">
          <div className="px-3 py-2">
            <Figures rows={[
              ['Events up / down', `${wheel?.up ?? 0} / ${wheel?.down ?? 0}`],
              ['Events left / right', `${wheel?.left ?? 0} / ${wheel?.right ?? 0}`],
              ['Sum deltaY / deltaX', `${fmt(wheel?.sumY ?? 0, 0)} / ${fmt(wheel?.sumX ?? 0, 0)} px`],
              ['Sudden reversals', state.reversals, state.reversals ? 'text-amber-300' : undefined],
            ]} />
          </div>
          <DataTable
            dense
            maxHeight="12rem"
            rowKey={(w, i) => i}
            rows={state.wheelLast}
            empty="Scroll over the surface."
            columns={[
              { key: 'dy', label: 'deltaY px', align: 'right', render: (w) => w.dy.toFixed(0) },
              { key: 'dx', label: 'deltaX px', align: 'right', render: (w) => w.dx.toFixed(0) },
              { key: 'mode', label: 'Mode', align: 'right' },
            ]}
          />
        </Pane>

        <Pane title="DPI estimator">
          <div className="flex flex-wrap items-center gap-2 text-slate-300">
            <label className="flex items-center gap-1">Distance
              <input value={dpi.distance} onChange={(e) => bench.setDpiField('distance', e.target.value)} disabled={sample || dpi.measuring} className={`w-16 ${FIELD}`} aria-label="Known distance" />
            </label>
            <select value={dpi.unit} onChange={(e) => bench.setDpiField('unit', e.target.value)} disabled={sample || dpi.measuring} className={FIELD} aria-label="Distance unit">
              <option value="cm">cm</option>
              <option value="in">in</option>
            </select>
            <select value={dpi.axis} onChange={(e) => bench.setDpiField('axis', e.target.value)} disabled={sample || dpi.measuring} className={FIELD} aria-label="Movement axis">
              <option value="x">X (horizontal ruler)</option>
              <option value="y">Y (vertical ruler)</option>
              <option value="path">Path length</option>
            </select>
          </div>
          <div className="my-2 grid grid-cols-2 gap-2">
            <Big label="Counts per inch" value={dpi.result ? dpi.result.countsPerInch.toFixed(0) : '--'} unit={dpi.result ? `over ${dpi.result.inches.toFixed(3)} in` : 'not measured'} />
            <Big label="Counts" value={Math.round(dpi.counts)} unit={dpi.measuring ? 'measuring' : ''} />
          </div>
          {dpi.note && <p className="text-amber-300">{dpi.note}</p>}
          {dpi.error && <p role="alert" className="text-rose-300">{dpi.error}</p>}
          <p className="text-slate-400">Turn off "Enhance pointer precision", press Measure DPI, push the mouse exactly that distance, then click.</p>
        </Pane>
      </Bench>
    </>
  );
}
