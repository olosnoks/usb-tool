import React, { useCallback, useState } from 'react';
import { Activity, Download, FlaskConical, Gamepad2, Mouse, Ruler, Square } from 'lucide-react';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice.jsx';
import { buildTestReport, parseThreshold } from '../../utils/inputTester.js';
import { sampleGamepad, sampleMouse, sampleSonyReport } from '../../data/samples/input-testerSample.js';
import GamepadView from './inputTester/GamepadView.jsx';
import MouseView from './inputTester/MouseView.jsx';
import { useGamepadBench } from './inputTester/useGamepadBench.js';
import { useMouseBench } from './inputTester/useMouseBench.js';
import { useSonyHid } from './inputTester/useSonyHid.js';
import { FIELD, LABEL } from './inputTester/parts.jsx';

/**
 * Gamepad & Mouse Tester: a controller and mouse test bench. Live figures come
 * from the Gamepad API, pointer events and (optionally) WebHID; the sample
 * device is invented data and is labelled as such while it is on.
 */

const TABS = [
  { id: 'gamepad', name: 'Gamepad', icon: Gamepad2 },
  { id: 'mouse', name: 'Mouse', icon: Mouse },
];

function saveJson(report) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `input-test-${report.createdAt.slice(0, 19).replace(/[:T]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function InputTesterWorkbench({ onLogMessage, initialTab = 'gamepad', initialSample = false, initialPane = 'buttons' }) {
  const [tab, setTab] = useState(initialTab);
  const [pane, setPane] = useState(initialPane);
  const [sample, setSample] = useState(initialSample);
  const [deadzone, setDeadzone] = useState(0.1);
  const [chatterText, setChatterText] = useState('50');
  const [doubleText, setDoubleText] = useState('500');
  const chatterMs = parseThreshold(chatterText, 50);
  const doubleClickMs = Math.max(chatterMs + 1, parseThreshold(doubleText, 500, 100));
  const log = useCallback((text, level) => onLogMessage?.(text, level), [onLogMessage]);

  const pad = useGamepadBench({ enabled: !sample && tab === 'gamepad', log });
  const hid = useSonyHid(log);
  const mouse = useMouseBench({ enabled: !sample, chatterMs, doubleClickMs, log });

  const padSnap = sample ? sampleGamepad(deadzone) : pad.snap;
  const mouseState = sample ? sampleMouse({ chatterMs, doubleClickMs }) : mouse.state;
  const capturing = !!padSnap?.circ?.active;

  const toggleSample = () => {
    if (!sample) {
      mouse.stopDpi();
      hid.close();
    }
    setSample(!sample);
  };

  let status;
  if (sample) status = { state: 'idle', label: 'Sample' };
  else if (tab === 'mouse') status = mouse.state.dpi.measuring ? { state: 'busy', label: 'Measuring DPI' } : { state: 'ready', label: 'Surface ready' };
  else if (!pad.supported) status = { state: 'offline', label: 'No Gamepad API' };
  else if (capturing || padSnap?.drift.status === 'measuring') status = { state: 'busy', label: 'Capturing sticks' };
  else if (padSnap) status = { state: 'ready', label: 'Pad live' };
  else status = pad.lost ? { state: 'offline', label: 'Pad unplugged' } : { state: 'idle', label: 'Press a button' };

  // One primary action for the state the tool is in.
  let primary = null;
  if (!sample && tab === 'gamepad' && padSnap) {
    primary = capturing
      ? <ToolbarButton variant="primary" icon={Square} label="Stop stick test" onClick={pad.stopCircularity} />
      : <ToolbarButton variant="primary" icon={Activity} label="Start stick test" onClick={pad.startCircularity} title="Then turn both sticks slowly around their full range" />;
  } else if (!sample && tab === 'mouse') {
    primary = <ToolbarButton variant="primary" icon={Ruler} label={mouse.state.dpi.measuring ? 'Click surface to finish' : 'Measure DPI'} onClick={mouse.startDpi} disabled={mouse.state.dpi.measuring} />;
  }

  const report = () => buildTestReport({ gamepad: padSnap, mouse: mouseState, sample });
  const preview = report();

  return (
    <ProductShell
      title="Gamepad & Mouse Tester"
      subtitle="Controller and mouse test bench: buttons, sticks, triggers, polling rate, clicks and DPI"
      icon={Gamepad2}
      accent="emerald"
      surface="carbon"
      brand="PAD-TEST"
      status={status}
      actions={(
        <>
          {primary}
          <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} />
        </>
      )}
      toolbar={(
        <Toolbar>
          <div role="tablist" className="flex gap-1">
            {TABS.map(({ id, name, icon: Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 text-slate-300 hover:text-slate-50'}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {name}
              </button>
            ))}
          </div>
          <ToolbarSeparator />
          {tab === 'gamepad' ? (
            <>
              <label className="flex min-w-0 max-w-full items-center gap-1.5">
                <span className={LABEL}>Pad</span>
                <select
                  className={`min-w-0 max-w-[16rem] ${FIELD}`}
                  value={sample ? 'sample' : (pad.selected ?? '')}
                  onChange={(e) => pad.setSelected(Number(e.target.value))}
                  disabled={sample || !pad.pads.length}
                  aria-label="Connected gamepads"
                >
                  {sample && <option value="sample">Sample controller</option>}
                  {!sample && !pad.pads.length && <option value="">None detected</option>}
                  {!sample && pad.pads.map((p) => <option key={p.index} value={p.index}>[{p.index}] {p.id}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <span className={LABEL}>Dead zone {deadzone.toFixed(2)}</span>
                <input type="range" min="0" max="0.5" step="0.01" value={deadzone} onChange={(e) => setDeadzone(Number(e.target.value))} aria-label="Deadzone" className="w-28 accent-emerald-400" />
              </label>
            </>
          ) : (
            <>
              <label className="flex items-center gap-1.5">
                <span className={LABEL}>Chatter below</span>
                <input inputMode="numeric" value={chatterText} onChange={(e) => setChatterText(e.target.value)} className={`w-14 ${FIELD}`} aria-label="Chatter threshold ms" />
                <span className="text-slate-400">ms</span>
              </label>
              <label className="flex items-center gap-1.5">
                <span className={LABEL}>Double-click up to</span>
                <input inputMode="numeric" value={doubleText} onChange={(e) => setDoubleText(e.target.value)} className={`w-16 ${FIELD}`} aria-label="Double-click window ms" />
                <span className="text-slate-400">ms</span>
              </label>
            </>
          )}
          <ToolbarSeparator />
          <ToolbarButton icon={Download} label="Save report" onClick={() => saveJson(report())} disabled={!preview.gamepad && !preview.mouse} title="Save the measured results as JSON" />
        </Toolbar>
      )}
      footer={(
        <>
          {tab === 'gamepad' && padSnap ? (
            <>
              <span>{padSnap.pad.id}</span>
              <span>mapping: {padSnap.pad.mapping || 'non-standard (generic button names)'}</span>
              <span>{padSnap.pad.buttons.length} buttons, {padSnap.pad.axes.length} axes</span>
            </>
          ) : <span>{tab === 'mouse' ? 'Mouse input is read only while the pointer is over the test surface.' : 'No controller selected.'}</span>}
          <span className="ml-auto">{sample ? 'Sample data' : 'Nothing leaves this page'}</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample device with invented readings. No controller or mouse is read, and vibration, WebHID and measurements are off.</DemoBanner>}
      {tab === 'gamepad'
        ? <GamepadView bench={pad} hid={hid} snap={padSnap} sample={sample} sampleReport={sample ? sampleSonyReport() : null} deadzone={deadzone} pane={pane} setPane={setPane} onSample={toggleSample} />
        : <MouseView state={mouseState} bench={mouse} sample={sample} chatterMs={chatterMs} />}
    </ProductShell>
  );
}
