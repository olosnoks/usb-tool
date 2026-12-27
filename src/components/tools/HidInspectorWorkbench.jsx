import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Activity, FlaskConical, Gamepad2, Power, ShieldAlert, Usb } from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { createHidMonitor } from '../../utils/hidMonitor';
import { useSessionError } from '../../utils/sessionLog';
import HidTree from './hid/HidTree';
import HidLiveView from './hid/HidLiveView';
import HidReportTools from './hid/HidReportTools';
import HidTransport from './hid/HidTransport';
import HidDescriptorView from './hid/HidDescriptorView';
import HidDescriptorDecoder from './hid/HidDescriptorDecoder';

const TABS = [['monitor', 'Monitor'], ['descriptor', 'Descriptor'], ['decoder', 'Decoder']];

function statusOf({ phase, recording, playing, available }) {
  if (phase === 'sample') return { state: 'idle', label: 'SAMPLE' };
  if (phase === 'unplugged') return { state: 'offline', label: 'Unplugged' };
  if (phase === 'open') {
    if (recording) return { state: 'busy', label: 'Recording' };
    return playing ? { state: 'busy', label: 'Playing' } : { state: 'ready', label: 'Connected' };
  }
  return available ? { state: 'idle', label: 'No device' } : { state: 'offline', label: 'WebHID unavailable' };
}

/** HID input monitor. `monitor` and `initialTab` exist so tests can render a prepared state. */
export default function HidInspectorWorkbench({ monitor: given, initialTab = 'monitor' }) {
  const [monitor] = useState(() => given || createHidMonitor());
  const state = useSyncExternalStore(monitor.subscribe, monitor.getState, monitor.getState);
  const [tab, setTab] = useState(initialTab);
  const [, logError] = useSessionError('HID');

  useEffect(() => {
    const stop = monitor.start();
    return () => { stop(); monitor.dispose(); };
  }, [monitor]);
  useEffect(() => { logError(state.error); }, [state.error, logError]);

  const { phase, available, error, meta, collections } = state;
  const sample = phase === 'sample';
  const loaded = phase === 'open' || sample || (phase === 'unplugged' && !!meta);
  const openPrimary = tab !== 'decoder';

  const actions = phase === 'open' ? (
    <ToolbarButton icon={Power} label="Close" variant="danger" onClick={monitor.close} />
  ) : sample ? (
    <ToolbarButton icon={Power} label="Exit sample" onClick={monitor.exitSample} />
  ) : (
    <>
      <ToolbarButton icon={FlaskConical} label="Load sample device" onClick={() => { monitor.loadSample(); setTab('monitor'); }} />
      <ToolbarButton icon={Usb} label="Open HID device" variant={openPrimary ? 'primary' : 'ghost'} disabled={!available} title={available ? 'Choose a device in the browser dialog' : 'WebHID needs Chrome or Edge over HTTPS or localhost'} onClick={() => { setTab('monitor'); monitor.connect(); }} />
    </>
  );

  const tabs = (
    <div role="tablist" aria-label="HID views" className="flex flex-wrap gap-1">
      {TABS.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 px-3 py-1 text-xs font-bold uppercase tracking-widest ${tab === id ? 'border-violet-400 text-violet-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>{label}</button>
      ))}
    </div>
  );

  const empty = (title, body) => <EmptyState icon={Gamepad2} title={title} body={body} />;

  return (
    <ProductShell
      title="HID Inspector"
      subtitle="Input-device monitor: live reports, rate, recording and descriptors"
      icon={Activity}
      accent="violet"
      surface="scanline"
      brand="HID-MON"
      status={statusOf(state)}
      actions={actions}
      toolbar={tabs}
    >
      {sample && <DemoBanner className="shrink-0 !py-1">Sample device: made-up gamepad, fixed capture. Nothing comes from hardware.</DemoBanner>}
      {!available && !sample && (
        <div className="flex items-start gap-2 rounded border border-amber-500/50 bg-amber-500/10 p-2 text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> WebHID needs a Chromium browser (Chrome or Edge) over HTTPS or localhost. The decoder and the sample device work everywhere.
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 p-2 font-bold text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      {tab === 'decoder' && <HidDescriptorDecoder />}

      {tab === 'descriptor' && (loaded
        ? <HidDescriptorView collections={collections} meta={meta} />
        : empty('No device descriptor', 'Open a device or load the sample to see its reports. To decode a descriptor you already have as hex, use the Decoder tab.'))}

      {tab === 'monitor' && !loaded && empty(
        'Plug in a controller or gadget',
        <>
          <p>Gamepads, joysticks, macro pads, knobs, UPS units and vendor gadgets work. Press <b>Open HID device</b> and pick it in the browser dialog, or explore with <b>Load sample device</b>.</p>
          <p className="mt-2">Keyboards, mice and security keys are protected by the browser.</p>
          {state.granted.length > 0 && (
            <ul className="mt-3 space-y-1">
              {state.granted.map((d, i) => (
                <li key={i}><button type="button" onClick={() => monitor.open(d)} className="rounded border border-violet-500/60 px-3 py-1 font-bold text-violet-200 hover:bg-violet-500/20">Open {d.productName || '(no name)'}</button></li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'monitor' && loaded && (
        <>
          <div className="grid grid-cols-1 rounded-lg border border-slate-800 bg-cyber-card @[900px]:min-h-0 @[900px]:flex-1 @[900px]:grid-cols-[15rem_minmax(0,1fr)_17rem] @[900px]:grid-rows-[minmax(0,1fr)] @[900px]:overflow-hidden">
            <div className="order-2 min-h-0 overflow-auto border-slate-800 @[900px]:order-1 @[900px]:border-r">
              <HidTree state={state} latest={(state.paused || state).latest} onOpen={monitor.open} onSelectReport={monitor.selectReport} />
            </div>
            <div className="order-1 min-h-0 min-w-0 overflow-auto @[900px]:order-2">
              <HidLiveView state={state} monitor={monitor} />
            </div>
            <div className="order-3 min-h-0 overflow-auto border-slate-800 @[900px]:border-l">
              <HidReportTools state={state} monitor={monitor} />
            </div>
          </div>
          <HidTransport state={state} monitor={monitor} />
        </>
      )}
    </ProductShell>
  );
}
