import React, { useState } from 'react';
import { Gamepad2, Play, FlaskConical, Vibrate, Usb, RotateCcw } from 'lucide-react';
import { DataTable, EmptyState, ToolbarButton } from '../../common/product';
import {
  DS4_USB_OFFSETS, DUALSENSE_USB_OFFSETS, STANDARD_BUTTON_NAMES, applyRadialDeadzone,
  decodeSonyReport, hexDump, sonyUndecodedReason, triggerResponse,
} from '../../../utils/inputTester.js';
import ControllerDiagram from './ControllerDiagram.jsx';
import { LineChart, StickPlot, TriggerCurve } from './plots.jsx';
import { BTN, Bench, Big, Figures, Histogram, LABEL, Pane, fmt } from './parts.jsx';
import { DRIFT_MS, TRIG_LEN, stickOf } from './useGamepadBench.js';

export const PAD_PANES = [
  { id: 'buttons', name: 'Buttons & axes' },
  { id: 'rate', name: 'Report rate' },
  { id: 'triggers', name: 'Triggers' },
  { id: 'vibration', name: 'Vibration' },
  { id: 'hid', name: 'Raw HID' },
];

const buttonName = (pad, i) => (pad.mapping === 'standard' ? STANDARD_BUTTON_NAMES[i] : null) || `Button ${i}`;

function StickColumn({ side, snap, deadzone }) {
  const name = side === 'left' ? 'Left' : 'Right';
  const raw = stickOf(snap.pad.axes, side);
  const dz = applyRadialDeadzone(raw.x, raw.y, deadzone);
  const rep = snap.circ?.[side];
  const drift = snap.drift.status === 'done' ? snap.drift[side] : null;
  return (
    <div className="flex min-w-0 flex-col items-center gap-2">
      <div className={LABEL}>{name} stick</div>
      <StickPlot name={name} x={raw.x} y={raw.y} trail={snap.trails[side]} deadzone={deadzone} report={rep} />
      <div className="w-full max-w-[280px]">
        <Figures rows={[
          ['Raw x, y', `${fmt(raw.x, 3)}, ${fmt(raw.y, 3)}`],
          ['After dead zone', dz.inside ? 'inside ring' : `${fmt(dz.x)}, ${fmt(dz.y)}`, dz.inside ? 'text-slate-300' : 'text-emerald-300'],
          ['Circ. error', rep?.errorPct != null ? `${rep.errorPct.toFixed(1)}%` : '--', 'text-cyan-300'],
          ['Coverage', rep ? `${(rep.coverage * 100).toFixed(0)}%` : '--', rep && rep.coverage < 0.95 ? 'text-amber-300' : undefined],
          ['Radius', rep ? `${fmt(rep.minRadius)} / ${fmt(rep.maxRadius)}` : '--'],
          ['Drift avg/max', drift ? `${fmt(drift.avgPct)}% / ${fmt(drift.maxPct)}%` : '--', 'text-amber-300'],
        ]} />
      </div>
    </div>
  );
}

function ButtonsPane({ snap }) {
  const { pad, tested } = snap;
  const rows = pad.buttons.map((b, i) => ({ i, ...b }));
  return (
    <div>
      <div className="grid gap-px bg-slate-800 @3xl:grid-cols-2">
        {[rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))].map((half, h) => (
          <div key={h} className="min-w-0 bg-slate-950">
            <DataTable
              dense
              rowKey="i"
              rows={half}
              columns={[
                { key: 'i', label: '#', width: '2.5rem' },
                { key: 'name', label: 'Button', render: (r) => <span className={r.pressed ? 'font-bold text-emerald-300' : 'text-slate-100'}>{buttonName(pad, r.i)}</span> },
                { key: 'bar', label: 'Travel', width: '35%', render: (r) => <span className="mt-1.5 block h-1.5 overflow-hidden rounded bg-slate-800"><span className="block h-full bg-emerald-400" style={{ width: `${Math.round(r.value * 100)}%` }} /></span> },
                { key: 'value', label: 'Value', align: 'right', render: (r) => fmt(r.value) },
                { key: 'seen', label: 'Tested', align: 'center', render: (r) => (tested.includes(r.i) ? <span className="text-emerald-300">yes</span> : <span className="text-slate-400">no</span>) },
              ]}
            />
          </div>
        ))}
      </div>
      <div className="break-all border-t border-slate-800 px-3 py-1.5 text-xs text-slate-200">
        <span className={LABEL}>Axes </span>{pad.axes.map((a, i) => `[${i}] ${fmt(a, 3)}`).join('   ')}
      </div>
    </div>
  );
}

function RatePane({ snap }) {
  const r = snap.rate;
  return (
    <div className="grid gap-3 p-3 @3xl:grid-cols-[18rem_1fr]">
      <div className="space-y-2">
        <Big label="Average report rate" value={r.avgHz ? r.avgHz.toFixed(1) : '--'} unit="Hz" />
        <Figures rows={[
          ['Distinct reports', r.reports],
          ['Min / max', r.avgHz ? `${r.minHz.toFixed(0)} / ${r.maxHz.toFixed(0)} Hz` : '--'],
          ['Jitter (std dev)', r.jitterMs != null ? `${r.jitterMs.toFixed(2)} ms` : '--'],
        ]} />
      </div>
      <div className="min-w-0 space-y-2">
        <Histogram hist={snap.hist} label="Time between reports" height="h-24" />
        <p className="text-slate-400">An estimate from the changes of <code>gamepad.timestamp</code>. Keep a stick moving while you read it. It is not a USB poll-rate measurement.</p>
      </div>
    </div>
  );
}

function TriggersPane({ snap, trig, setTrig }) {
  const l2 = snap.pad.buttons[6]?.value ?? 0;
  const r2 = snap.pad.buttons[7]?.value ?? 0;
  const map = (v) => fmt(triggerResponse(v, trig), 3);
  return (
    <div className="grid gap-3 p-3 @3xl:grid-cols-[1fr_auto]">
      <div className="min-w-0 space-y-1">
        <div className="text-slate-300">Trigger trace: <span className="text-cyan-300">button 6 (left)</span>, <span className="text-violet-300">button 7 (right)</span></div>
        <LineChart label="Trigger trace" max={1} length={TRIG_LEN} series={[{ name: 'l2', values: snap.trig.l2, tone: 'text-cyan-300' }, { name: 'r2', values: snap.trig.r2, tone: 'text-violet-300' }]} />
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <TriggerCurve low={trig.low} high={trig.high} l2={l2} r2={r2} />
        <div className="space-y-1.5">
          <Figures rows={[['Left raw / mapped', `${fmt(l2, 3)} / ${map(l2)}`, 'text-cyan-300'], ['Right raw / mapped', `${fmt(r2, 3)} / ${map(r2)}`, 'text-violet-300']]} />
          <label className="flex items-center gap-2 text-slate-300">Low {trig.low.toFixed(2)}
            <input type="range" min="0" max="0.95" step="0.01" value={trig.low} onChange={(e) => setTrig({ ...trig, low: Math.min(Number(e.target.value), trig.high - 0.01) })} aria-label="Trigger low threshold" className="accent-emerald-400" />
          </label>
          <label className="flex items-center gap-2 text-slate-300">High {trig.high.toFixed(2)}
            <input type="range" min="0.05" max="1" step="0.01" value={trig.high} onChange={(e) => setTrig({ ...trig, high: Math.max(Number(e.target.value), trig.low + 0.01) })} aria-label="Trigger high threshold" className="accent-emerald-400" />
          </label>
        </div>
      </div>
    </div>
  );
}

function VibrationPane({ onRumble, message, sample }) {
  return (
    <div className="space-y-2 p-3">
      <div className="flex flex-wrap gap-2">
        {[['Test both motors', 1, 0.5], ['Strong motor only', 1, 0], ['Weak motor only', 0, 1]].map(([name, strong, weak]) => (
          <button key={name} type="button" className={BTN} disabled={sample} title={sample ? 'Off in sample mode: there is no motor to drive' : undefined} onClick={() => onRumble(strong, weak)}>
            <Vibrate className="h-3.5 w-3.5" /> {name}
          </button>
        ))}
      </div>
      <p className="text-slate-200">{sample ? 'Vibration is off in sample mode: there is no motor to drive.' : (message || 'Each button plays a 600 ms dual-rumble effect on the selected pad.')}</p>
    </div>
  );
}

function HidPane({ hid, sample }) {
  const device = sample || hid.device;
  const bytes = sample ? sample.bytes : hid.bytes;
  const count = sample ? sample.count : hid.count;
  const decoded = device && bytes ? decodeSonyReport(device.family, bytes) : null;
  const offsets = device?.family === 'DualSense' ? DUALSENSE_USB_OFFSETS : DS4_USB_OFFSETS;
  const pressed = decoded ? Object.entries(decoded.buttons).filter(([, v]) => v).map(([k]) => k) : [];
  return (
    <div className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        {hid.device && !sample
          ? <button type="button" className={BTN} onClick={hid.close}>Close device</button>
          : (
            <button type="button" className={BTN} onClick={hid.connect} disabled={!hid.supported || !!sample} title={sample ? 'Off in sample mode' : undefined}>
              <Usb className="h-3.5 w-3.5" /> Connect Sony controller (WebHID)
            </button>
          )}
        <span className="text-slate-300">Optional raw view for DualSense and DualShock 4 (vendor 0x054C). Read only.</span>
      </div>
      {!hid.supported && !sample && <p className="text-amber-300">WebHID is not available here. Use a Chromium-based browser over HTTPS or localhost.</p>}
      {hid.error && !sample && <p className="text-rose-300">{hid.error}</p>}
      {device && (
        <p className="text-slate-100">{device.name} (PID 0x{device.productId.toString(16).padStart(4, '0')}), family {device.family || 'unknown'}, reports received: {count}</p>
      )}
      {device && !bytes && <p className="text-slate-300">Waiting for input reports. Move a stick or press a button.</p>}
      {device && bytes && (
        <div className="grid gap-3 @3xl:grid-cols-2">
          <div className="min-w-0">
            <div className={LABEL}>Report 0x{bytes[0].toString(16).padStart(2, '0')}, {bytes.length} bytes</div>
            <pre className="overflow-auto rounded border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200">{hexDump(bytes.slice(0, 64), 8)}</pre>
          </div>
          {decoded ? (
            <div className="min-w-0">
              <div className={LABEL}>Decoded (best effort)</div>
              <Figures rows={[
                ['Left stick', `${fmt(decoded.sticks.left.x, 3)}, ${fmt(decoded.sticks.left.y, 3)}`],
                ['Right stick', `${fmt(decoded.sticks.right.x, 3)}, ${fmt(decoded.sticks.right.y, 3)}`],
                ['L2 / R2', `${fmt(decoded.triggers.l2, 3)} / ${fmt(decoded.triggers.r2, 3)}`],
                ['D-pad', decoded.dpad],
                ['Pressed', <span className="whitespace-normal">{pressed.length ? pressed.join(', ') : 'none'}</span>],
                ['Sensor timestamp', decoded.sensorTimestamp],
                ['Gyro raw', decoded.gyroRaw.join(', ')],
                ['Gyro approx deg/s', decoded.gyroDps.map((v) => v.toFixed(1)).join(', ')],
                ['Accel raw', decoded.accelRaw.join(', ')],
                ['Accel approx g', decoded.accelG.map((v) => v.toFixed(2)).join(', ')],
              ]} />
              <p className="mt-1 text-slate-400">Scale is approximate (raw / 1024 deg/s, raw / 8192 g) and uncalibrated. Offsets come from community driver notes.</p>
              <details className="text-slate-300">
                <summary className="cursor-pointer">Byte offsets used ({device.family || 'DS4'} layout, byte 0 = report ID)</summary>
                {Object.entries(offsets).map(([k, v]) => <div key={k}>{k}: {String(v)}</div>)}
              </details>
            </div>
          ) : <p className="text-amber-300">{sonyUndecodedReason(device.family, bytes)}</p>}
        </div>
      )}
    </div>
  );
}

export default function GamepadView({ bench, hid, snap, sample, sampleReport, deadzone, pane, setPane, onSample }) {
  const [trig, setTrig] = useState({ low: 0, high: 1 });
  const measuring = snap?.drift.status === 'measuring';

  if (!snap) {
    return (
      <>
        {!bench.supported && <p role="alert" className="text-amber-300">The Gamepad API is not available in this browser or context. Use a Chromium-based browser over HTTPS or localhost.</p>}
        <EmptyState
          icon={Gamepad2}
          title={bench.lost ? 'Controller unplugged' : 'Press any button on your controller'}
          body="Plug in or pair a gamepad, then press a button: the browser hides a pad until you do. No controller to hand? Explore every panel with the sample device."
          action={<ToolbarButton variant="primary" icon={FlaskConical} label="Load sample device" onClick={onSample} />}
        />
        <Bench><Pane title="Raw HID reports" body=""><HidPane hid={hid} sample={null} /></Pane></Bench>
      </>
    );
  }

  return (
    <>
      <Bench className="@4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <Pane title="Button bench" actions={<span className="text-slate-300">{snap.tested.filter((i) => i < snap.pad.buttons.length).length} of {snap.pad.buttons.length} tested</span>}>
          <ControllerDiagram buttons={snap.pad.buttons} axes={snap.pad.axes} tested={snap.tested} />
          <p className="mt-1 text-center text-slate-300">Filled: pressed now. Green outline: pressed at least once.</p>
        </Pane>
        <Pane
          title="Sticks"
          actions={(
            <>
              <button type="button" className={BTN} onClick={bench.startDrift} disabled={sample || measuring} title={sample ? 'Off in sample mode' : 'Release both sticks first'}>
                <Play className="h-3.5 w-3.5" /> {measuring ? `Measuring ${fmt(Math.min(snap.drift.elapsedMs, DRIFT_MS) / 1000, 1)} s` : 'Measure drift (3 s)'}
              </button>
              <button type="button" className={BTN} onClick={bench.resetMeasurements} disabled={sample} title={sample ? 'Off in sample mode' : 'Clear drift, circularity and tested marks'}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </>
          )}
        >
          <div className="grid gap-3 @md:grid-cols-2">
            <StickColumn side="left" snap={snap} deadzone={deadzone} />
            <StickColumn side="right" snap={snap} deadzone={deadzone} />
          </div>
          {snap.circ && [snap.circ.left, snap.circ.right].some((r) => r.coverage < 0.95) && (
            <p className="mt-2 text-amber-300">Coverage is under 95%: angles you have not reached are left out of the error figure.</p>
          )}
        </Pane>
      </Bench>

      <div className="shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-950" data-pad-pane>
        <div role="tablist" aria-label="Measurements" className="flex flex-wrap border-b border-slate-800 bg-slate-900/80">
          {PAD_PANES.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={pane === p.id} onClick={() => setPane(p.id)} className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${pane === p.id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{p.name}</button>
          ))}
        </div>
        {pane === 'buttons' && <ButtonsPane snap={snap} />}
        {pane === 'rate' && <RatePane snap={snap} />}
        {pane === 'triggers' && <TriggersPane snap={snap} trig={trig} setTrig={setTrig} />}
        {pane === 'vibration' && <VibrationPane onRumble={bench.testRumble} message={bench.vibeMsg} sample={sample} />}
        {pane === 'hid' && <HidPane hid={hid} sample={sample ? sampleReport : null} />}
      </div>
    </>
  );
}
