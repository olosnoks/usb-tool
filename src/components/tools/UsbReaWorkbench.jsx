// USB Protocol RE: a capture analyser around the in-browser port of usb-rea (MIT, (c) 2026 Emir Mrkaljević,
// https://github.com/emirmrkaljevic/usb-rea). Open a usbmon/USBPcap capture, say what you did, and get the
// packets decoded plus a protocol report, a Python driver scaffold and a Wireshark Lua dissector.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen, Braces, Download, FileCode2, FileText, FolderOpen, ListTree, ListVideo, Play, ScanSearch,
  Search, SquareTerminal, Tags, Terminal, Timer, X,
} from 'lucide-react';
import { ProductShell, EmptyState, ToolbarButton } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { run_job } from '../../utils/usbrea/worker';
import { read_transfers, find_ids } from '../../utils/usbrea/pcap';
import { markers_error } from '../../utils/usbrea/analyserView';
import { lookupProduct } from '../../utils/usbIds';
import { loadUsbReaSample } from '../../data/samples/usb-reaSample';
import PacketBrowser from './usbrea/PacketBrowser';
import { CommandsView, DescriptorsView, OutputView, SessionView } from './usbrea/Views';
import { GuideView, LookupView, MarkerView, store } from './usbrea/Helpers';
import { download } from './usbrea/ui';

const VIEWS = [
  ['packets', 'Packets', ListVideo], ['commands', 'Commands', Tags], ['descriptors', 'Descriptors', ListTree],
  ['report', 'Report', FileText], ['scaffold', 'Driver', FileCode2], ['dissector', 'Dissector', SquareTerminal], ['json', 'JSON', Braces],
  ['session', 'Session', Timer], ['marker', 'Marker', Terminal], ['lookup', 'Lookup', Search], ['guide', 'Capture help', BookOpen],
];
const OUTPUT_FILES = { report: '_report.md', scaffold: '_driver.py', dissector: '.lua', json: '_protocol.json' };
const MARKERS_KEY = 'usbrea.markers';
const primary = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-md bg-indigo-400 px-3.5 text-xs font-bold uppercase tracking-wide text-slate-950 shadow-[0_0_22px_-6px] shadow-indigo-500/60 hover:bg-indigo-300';

function readFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });
}

// Run the analysis in a module Web Worker (progress + cancel). Without Worker support (tests, very old
// browsers) it falls back to running the same job on the calling thread.
function startJob(msg, onMessage) {
  if (typeof Worker === 'undefined') {
    let cancelled = false;
    run_job(msg, (m) => { if (!cancelled) onMessage(m); });
    return () => { cancelled = true; };
  }
  const worker = new Worker(new URL('../../utils/usbrea/worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    onMessage(e.data);
    if (e.data.type === 'result' || e.data.type === 'error') worker.terminate();
  };
  worker.onerror = (e) => { onMessage({ type: 'error', id: msg.id, message: e.message || 'analysis worker failed' }); worker.terminate(); };
  worker.postMessage(msg);
  return () => worker.terminate();
}

/** Parse capture bytes into what the screens need. Throws with a readable reason. */
export function open_capture(name, bytes) {
  if (!bytes.length) throw new Error('the file is empty');
  const info = {};
  let transfers;
  try {
    transfers = read_transfers(bytes, info);
  } catch (err) {
    if (/not a pcap/i.test(err.message)) throw new Error('this is not a pcap/pcapng capture (the first 4 bytes match neither format). Save the Wireshark capture as pcapng or pcap, or gzip one of those');
    throw err;
  }
  if (!transfers.length) throw new Error('no USB transfers in this file. The link type must be Linux usbmon (189 or 220) or Windows USBPcap (249)');
  const ids = find_ids(transfers);
  const counts = new Map();
  for (const t of transfers) counts.set(t.device, (counts.get(t.device) || 0) + 1);
  const hex4 = (n) => n.toString(16).padStart(4, '0');
  const devices = [...counts].filter(([d]) => d !== 0).sort((a, b) => b[1] - a[1])
    .map(([d, n]) => ({ device: d, packets: n, id: ids[d] ? `${hex4(ids[d][0])}:${hex4(ids[d][1])}` : null }));
  return { name, bytes, transfers, ids, devices, truncated: info.truncated_at ?? null };
}

export default function UsbReaWorkbench({ onLogMessage }) {
  const [view, setView] = useState('packets');
  const [capture, setCapture] = useState(null);
  const [names, setNames] = useState({});
  const [device, setDevice] = useState('');
  const [mode, setMode] = useState('markers');
  const [markersText, setMarkersText] = useState(() => store.get(MARKERS_KEY, ''));
  const [labelsText, setLabelsText] = useState('');
  const [offsetText, setOffsetText] = useState('0');
  const [outputs, setOutputs] = useState(null);
  const [stale, setStale] = useState(false);
  const [progress, setProgress] = useState(null); // non-null while analysing
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const fileRef = useRef(null);
  const cancelRef = useRef(null);
  const jobId = useRef(0);
  const sample = Boolean(capture?.sample);
  const busy = progress !== null;

  useEffect(() => { if (!sample) store.set(MARKERS_KEY, markersText); }, [markersText, sample]);
  useEffect(() => () => { cancelRef.current?.(); }, []);
  useEffect(() => {
    setNames({});
    if (!capture || capture.sample) return undefined; // the example's IDs are made up
    let live = true;
    Promise.all(capture.devices.map(async (d) => {
      const ids = capture.ids[d.device];
      const hit = ids ? await lookupProduct(ids[0], ids[1]) : null;
      return [d.device, hit ? [hit.vendor, hit.product].filter(Boolean).join(' ') : ''];
    })).then((list) => { if (live) setNames(Object.fromEntries(list)); }).catch(() => {});
    return () => { live = false; };
  }, [capture]);

  const stop = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    jobId.current += 1;
    setProgress(null);
  };

  // any change to an input makes the generated files out of date
  const edit = (setter) => (value) => { setter(value); setStale(true); setError(null); };

  const run = useCallback((cap, { markers = null, labels = null, dev = null, offset = 0 }) => {
    cancelRef.current?.();
    setError(null);
    setProgress({ stage: 'Starting', fraction: 0 });
    const id = ++jobId.current;
    cancelRef.current = startJob(
      { type: 'analyze', id, bytes: cap.bytes, name: cap.name, markers, labels, device: dev, markerOffset: offset },
      (m) => {
        if (m.id !== jobId.current) return;
        if (m.type === 'progress') setProgress({ stage: m.stage, fraction: m.fraction });
        else if (m.type === 'result') {
          setOutputs(m.outputs);
          setStale(false);
          setProgress(null);
          setSelected((s) => s ?? m.outputs.annotations.commands[0]?.frames[0] ?? null);
          onLogMessage?.(`usb-rea: ${m.outputs.commands} command(s) inferred from ${cap.name}`);
        } else if (m.type === 'error') {
          setError(m.message);
          setOutputs(null);
          setProgress(null);
        }
      },
    );
  }, [onLogMessage]);

  const reset = () => {
    stop();
    setCapture(null);
    setOutputs(null);
    setStale(false);
    setError(null);
    setSelected(null);
    setDevice('');
  };

  const leaveSample = () => {
    if (sample) {
      setMarkersText(store.get(MARKERS_KEY, ''));
      setMode('markers');
    }
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const next = open_capture(f.name, await readFile(f));
      reset();
      leaveSample();
      setCapture(next);
      setView('session');
      onLogMessage?.(`usb-rea: loaded ${f.name}, ${next.transfers.length} transfers${next.truncated ? ` (truncated at frame ${next.truncated})` : ''}`);
    } catch (err) {
      setError(`Could not read ${f.name}: ${err.message}.`);
    }
  };

  const onExample = () => {
    try {
      const s = loadUsbReaSample();
      const next = { ...open_capture(s.name, s.bytes), sample: true };
      reset();
      setCapture(next);
      setMarkersText(s.markersText);
      setMode('markers');
      setOffsetText('0');
      setView('packets');
      run(next, { markers: s.markersText });
    } catch (err) {
      setError(`Example failed: ${err.message}`);
    }
  };

  const onMarkersFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    edit(setMarkersText)(new TextDecoder().decode(await readFile(f)));
  };

  const onAnalyze = () => {
    const dev = device === '' ? null : Number(device);
    const fail = (message) => { setError(message); setView('session'); };
    if (mode === 'labels') {
      const labels = labelsText.split('\n').map((s) => s.trim()).filter(Boolean);
      if (!labels.length) return fail('Type the action labels, one per line, in the order you clicked them.');
      return run(capture, { labels, dev });
    }
    if (!markersText.trim()) return fail('Load or paste the actions JSON (from the Marker view or `usb-rea mark`), or switch to labels only.');
    const bad = markers_error(markersText);
    if (bad) return fail(bad);
    const offset = Number(offsetText);
    if (!Number.isFinite(offset)) return fail('The timestamp offset must be a number of seconds.');
    return run(capture, { markers: markersText, dev, offset });
  };

  const jump = (frame) => { setSelected(frame); setView('packets'); };
  const fresh = outputs && !stale;
  const ownAction = view === 'marker' || view === 'lookup'; // those screens carry their own main button

  let status = { state: 'idle', label: 'No capture' };
  if (capture) status = fresh ? { state: 'ready', label: `${outputs.commands} commands` } : { state: 'ready', label: 'Capture loaded' };
  if (error) status = { state: 'error', label: 'Error' };
  if (busy) status = { state: 'busy', label: 'Analysing' };
  if (sample) status = { state: busy ? 'busy' : 'idle', label: 'SAMPLE' };

  const actions = (
    <>
      {capture && <ToolbarButton icon={FolderOpen} label="Open" title="Open another capture" onClick={() => fileRef.current?.click()} />}
      {capture && <ToolbarButton icon={X} title="Close capture" onClick={() => { leaveSample(); reset(); setView('packets'); }} />}
      {busy && <ToolbarButton label="Cancel" variant="danger" onClick={() => { stop(); setError('Analysis cancelled.'); }} />}
      {capture && !busy && !fresh && !ownAction && <button type="button" className={primary} onClick={onAnalyze}><Play className="h-4 w-4" />Infer protocol</button>}
      {fresh && !busy && !ownAction && (
        <button type="button" className={primary} onClick={() => download(`${outputs.base}_report.md`, outputs.report)}><Download className="h-4 w-4" />Download report</button>
      )}
    </>
  );

  const needCapture = (
    <EmptyState
      icon={ScanSearch}
      title="Open a USB capture"
      body="Record the vendor app with Wireshark (USBPcap on Windows, usbmon on Linux), then open the .pcapng here. It never leaves your computer."
      action={(
        <>
          <button type="button" className={primary} onClick={() => fileRef.current?.click()}><FolderOpen className="h-4 w-4" />Open capture</button>
          <ToolbarButton label="Load example" onClick={onExample} />
        </>
      )}
    />
  );
  const needAnalysis = (
    <EmptyState
      icon={Tags}
      title={busy ? 'Analysing' : 'Not inferred yet'}
      body="Say what you did in the Session view, then press Infer protocol. Commands, the report, the driver and the dissector appear here."
      action={<ToolbarButton label="Go to Session" onClick={() => setView('session')} />}
    />
  );

  let body;
  if (view === 'marker') body = null; // kept mounted below so a long marking session survives view changes
  else if (view === 'lookup') body = <LookupView />;
  else if (view === 'guide') body = <GuideView />;
  else if (view === 'session') {
    body = (
      <SessionView
        mode={mode} setMode={edit(setMode)} markersText={markersText} setMarkersText={edit(setMarkersText)}
        labelsText={labelsText} setLabelsText={edit(setLabelsText)} offsetText={offsetText} setOffsetText={edit(setOffsetText)}
        devices={(capture?.devices || []).map((d) => ({ ...d, name: names[d.device] }))} device={device} setDevice={edit(setDevice)}
        onMarkersFile={onMarkersFile}
      />
    );
  } else if (!capture) body = needCapture;
  else if (view === 'packets') {
    body = <PacketBrowser key={capture.name} transfers={capture.transfers} ids={capture.ids} names={names} notes={outputs?.annotations} baseName={outputs?.base || 'capture'} selected={selected} onSelect={setSelected} />;
  } else if (view === 'descriptors') body = <DescriptorsView transfers={capture.transfers} onJump={jump} />;
  else if (!outputs) body = needAnalysis;
  else if (view === 'commands') body = <CommandsView notes={outputs.annotations} onJump={jump} />;
  else body = <OutputView name={`${outputs.base}${OUTPUT_FILES[view]}`} text={outputs[view]} stale={stale} />;

  return (
    <ProductShell
      title="USB Protocol RE"
      subtitle="Capture analyser: decode packets, infer the vendor protocol"
      icon={ScanSearch}
      accent="indigo"
      surface="flat"
      brand="PROTO-RE"
      status={status}
      actions={actions}
      footer={(
        <>
          <span className="text-slate-200">{capture ? capture.name : 'No file'}</span>
          {capture && <span>{capture.transfers.length.toLocaleString()} packets · {capture.devices.length} device(s)</span>}
          {busy && (
            <span className="flex items-center gap-2 text-amber-300">
              <progress value={Math.round(progress.fraction * 100)} max={100} className="w-28" />
              {progress.stage}
            </span>
          )}
          {fresh && <span>{outputs.commands} commands inferred</span>}
          <span className="ml-auto">Analysed in this page, nothing uploaded</span>
        </>
      )}
    >
      <input ref={fileRef} type="file" accept=".pcap,.pcapng,.gz,.cap" onChange={onFile} className="hidden" aria-label="Capture file" />
      <div className="flex min-h-0 flex-1 flex-col gap-3 @md:flex-row">
        <nav aria-label="Views" className="flex shrink-0 flex-row flex-wrap gap-0.5 @md:w-32 @md:flex-col @md:flex-nowrap @md:overflow-y-auto @md:border-r @md:border-slate-800 @md:pr-2">
          {VIEWS.map(([id, text, Icon]) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? 'page' : undefined}
              onClick={() => setView(id)}
              className={`flex shrink-0 items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-bold ${view === id ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-300 hover:bg-slate-800 hover:text-slate-50'} ${id === 'session' ? '@md:mt-2 @md:border-t @md:border-slate-700 @md:pt-2.5' : ''}`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {text}
            </button>
          ))}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 @md:overflow-auto">
          {sample && <DemoBanner className="shrink-0 !py-1.5">Example capture of a made-up fan controller (1234:abcd), built in the page. Nothing here came from a device.</DemoBanner>}
          {capture?.truncated != null && <div role="alert" className="shrink-0 text-xs text-amber-300">Capture truncated at frame {capture.truncated}: everything before it was loaded, the rest of the file is cut off or corrupt.</div>}
          {error && <div role="alert" className="shrink-0 border-l-2 border-rose-400 bg-rose-500/10 px-2 py-1 text-xs text-rose-200">{error}</div>}
          <div className={view === 'marker' ? '' : 'hidden'}>
            <MarkerView onUse={(json) => { leaveSample(); if (sample) reset(); edit(setMarkersText)(json); setMode('markers'); setView('session'); }} />
          </div>
          {body}
        </div>
      </div>
    </ProductShell>
  );
}
