import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, Download, FlaskConical, FolderOpen, Pause, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { EmptyState, ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import { useSerial } from '../context/SerialContext';
import {
  AB, BA, LOG_LIMIT, bridgeLamp, bridgeStats, createBridgeRelay, filterFrames, groupFrames,
  parseCapture, toCaptureCsv, toCaptureJson, toCapturePcap, toHex, watchPortLoss
} from '../utils/serialBridge';
import { BRIDGE_SAMPLE_ENTRIES, BRIDGE_SAMPLE_PORTS } from '../data/samples/bridgeSample';
import { FIELD, FrameInspector, InjectBar, PortPane, RulesPane, StatsPane, Timeline, Wire, framing } from './bridge/BridgeViews';

const SAMPLE_REASON = 'Sample device: nothing is sent.';
const VIEWS = [['both', 'Both'], ['ascii', 'ASCII'], ['hex', 'Hex']];
const DIRS = [['all', 'All'], [AB, 'A▶B'], [BA, 'A◀B']];
const TABS = [['frame', 'Frame'], ['rules', 'Rules'], ['stats', 'Stats']];
const GAPS = [0, 5, 20, 50, 200];

function download(parts, type, name) {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** initialSample / initialTab exist for tests and deep links. */
export default function SerialBridgeDeck({
  boards = [],
  bridgeConfig: parentConfig,
  onToggleBridge,
  bridgeLog: parentLog,
  onClearBridgeLog,
  onLogMessage,
  initialSample = false,
  initialTab = 'frame'
}) {
  const { subscribeRx, sendRawToBoard, addNewBoard, connectBoard, disconnectBoard, updateBoard, hasWebSerialSupport, hasWebUsbSupport } = useSerial();

  const [pickA, setPickA] = useState(boards[0]?.id || '');
  const [pickB, setPickB] = useState(boards[1]?.id || '');
  const [running, setRunning] = useState(false);
  const [liveLog, setLiveLog] = useState([]);
  const [lost, setLost] = useState(null); // { name, port }
  const [error, setError] = useState('');
  const [sample, setSample] = useState(initialSample);
  const [replayed, setReplayed] = useState(initialSample ? BRIDGE_SAMPLE_ENTRIES.length : 0);
  const [file, setFile] = useState(null); // { name, entries }
  const [frozen, setFrozen] = useState(null);
  const [view, setView] = useState('both');
  const [dirFilter, setDirFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [gap, setGap] = useState(20);
  const [autoScroll, setAutoScroll] = useState(true);
  const [tab, setTab] = useState(initialTab);
  const [selectedId, setSelectedId] = useState(null);
  const [rules, setRules] = useState([]);
  const [delayAB, setDelayAB] = useState(0);
  const [delayBA, setDelayBA] = useState(0);
  const [draft, setDraft] = useState({ dir: AB, mode: 'text', value: '', ending: 'CRLF' });
  const [, setTick] = useState(0);

  const idA = parentConfig ? parentConfig.boardAId : pickA;
  const idB = parentConfig ? parentConfig.boardBId : pickB;
  const active = parentConfig ? parentConfig.active : running;
  const boardA = boards.find((b) => b.id === idA);
  const boardB = boards.find((b) => b.id === idB);

  const setA = (id) => (onToggleBridge ? onToggleBridge(id, idB, false) : setPickA(id));
  const setB = (id) => (onToggleBridge ? onToggleBridge(idA, id, false) : setPickB(id));

  // Default the selectors as boards appear (e.g. after "+ Add serial port"). A
  // running bridge is never moved to another board behind the user's back.
  useEffect(() => {
    if (parentConfig) return;
    const ids = boards.map((b) => b.id);
    if (running) {
      if (!ids.includes(pickA) || !ids.includes(pickB)) {
        setRunning(false);
        setError('A port of the running bridge was closed, so the bridge stopped.');
      }
      return;
    }
    const a = ids.includes(pickA) ? pickA : ids[0] || '';
    if (a !== pickA) setPickA(a);
    if (!ids.includes(pickB) || pickB === a) setPickB(ids.find((id) => id !== a) || '');
  }, [boards, parentConfig, pickA, pickB, running]);

  // Refs so the relay is built once per run, not on every render.
  const sendRef = useRef(sendRawToBoard);
  sendRef.current = sendRawToBoard;
  const boardsRef = useRef(boards);
  boardsRef.current = boards;
  const configRef = useRef({});
  configRef.current = { rules, delayAB, delayBA };
  const relayRef = useRef(null);

  // The relay: while running, every chunk received on one board is written to
  // the other and logged. (A parent that drives the bridge does its own.)
  useEffect(() => {
    if (parentConfig || !running || !subscribeRx || !idA || !idB) return undefined;
    const relay = createBridgeRelay({
      idA,
      idB,
      send: (toId, bytes) => sendRef.current(toId, bytes),
      canSend: (toId) => !!boardsRef.current.find((b) => b.id === toId)?.isConnected,
      getConfig: () => configRef.current,
      onEntry: (entry) => setLiveLog((prev) => [...prev.slice(-(LOG_LIMIT - 1)), entry]),
      onFail: (id, message) => {
        setLiveLog((prev) => prev.map((e) => (e.id === id ? { ...e, flag: 'failed' } : e)));
        setError(`Forwarding failed: ${message}`);
        onLogMessage?.(`[BRIDGE] forward failed: ${message}`, 'sys');
      }
    });
    relayRef.current = relay;
    const off = subscribeRx(relay.onRx);
    return () => { off(); relay.stop(); relayRef.current = null; };
  }, [parentConfig, running, subscribeRx, idA, idB]);

  // Unplugged adapters: stop relaying and say so.
  useEffect(() => watchPortLoss({ A: boardA?.port, B: boardB?.port }, (side, port) => {
    setRunning(false);
    setLost({ name: `Port ${side}`, port });
    // Close the dead port so the side offers Connect again.
    disconnectBoard?.((side === 'A' ? boardA : boardB).id);
  }), [boardA?.port, boardB?.port]);

  useEffect(() => {
    if (!running) return;
    const gone = [['A', boardA], ['B', boardB]].find(([, b]) => b && !b.isConnected);
    if (gone) {
      setRunning(false);
      setLost({ name: `Port ${gone[0]}`, port: null });
    }
  }, [running, boardA?.isConnected, boardB?.isConnected]);

  // A reconnected board clears the "lost" state.
  const bothUp = !!boardA?.isConnected && !!boardB?.isConnected;
  const stillLost = lost && !(bothUp && !(lost.port && [boardA.port, boardB.port].includes(lost.port)));

  // Sample exchange, replayed row by row.
  useEffect(() => {
    if (!sample || replayed >= BRIDGE_SAMPLE_ENTRIES.length) return undefined;
    const timer = setTimeout(() => setReplayed((n) => n + 1), 70);
    return () => clearTimeout(timer);
  }, [sample, replayed]);

  // Keeps the byte rates falling back to zero when the line goes quiet.
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [active]);

  const source = sample ? BRIDGE_SAMPLE_ENTRIES.slice(0, replayed) : file ? file.entries : (parentLog || liveLog);
  const entries = frozen || source;
  const frames = groupFrames(entries, gap);
  const shown = filterFrames(frames, { dir: dirFilter, query });
  const stats = bridgeStats(entries, frames, sample || file ? Infinity : Date.now());
  const selected = frames.find((f) => f.id === selectedId);

  const scroller = useRef(null);
  useEffect(() => {
    if (autoScroll && !frozen && entries.length && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [entries.length, autoScroll, frozen, view]);

  const ports = sample ? BRIDGE_SAMPLE_PORTS : { A: boardA, B: boardB };
  const hasTwo = !!idA && !!idB && idA !== idB;
  const canStart = !sample && (active || (hasTwo && bothUp));
  const notConnected = [boardA, boardB].filter((b) => b && !b.isConnected);
  const guidance = boards.length < 2
    ? 'Only one port is available. Click "+ Add serial port" and pick the second device in the browser prompt.'
    : !hasTwo
      ? 'Choose two different boards for PORT A and PORT B.'
      : notConnected.length > 0
        ? `Not connected yet: ${notConnected.map((b) => b.name).join(', ')}. Press Connect on that side before starting.`
        : '';

  // Exactly one primary button: the next step.
  const next = sample ? 'exit' : active ? 'stop'
    : boardA && !boardA.isConnected ? 'connectA'
      : boards.length < 2 ? 'add'
        : boardB && !boardB.isConnected ? 'connectB' : 'start';

  const mismatch = ports.A && ports.B && (Number(ports.A.baudRate) !== Number(ports.B.baudRate) || framing(ports.A) !== framing(ports.B))
    ? `Lines differ: ${ports.A.baudRate} ${framing(ports.A)} / ${ports.B.baudRate} ${framing(ports.B)}`
    : '';

  const lamp = bridgeLamp({
    sample, file: !!file, lost: !!stillLost, active,
    failed: entries.length > 0 && entries[entries.length - 1].flag === 'failed',
    connecting: boardA?.isConnecting || boardB?.isConnecting,
    boards: hasTwo ? [boardA, boardB] : []
  });

  const resetView = () => { setFrozen(null); setSelectedId(null); setError(''); };

  const toggleBridge = () => {
    if (!canStart) return;
    resetView();
    setLost(null);
    setFile(null);
    if (onToggleBridge) onToggleBridge(idA, idB, !active);
    else setRunning(!active);
  };

  const toggleSample = () => {
    resetView();
    setSample((on) => !on);
    setReplayed(0);
  };

  const clear = () => {
    setFrozen(null);
    setSelectedId(null);
    if (file) setFile(null);
    else if (onClearBridgeLog) onClearBridgeLog();
    else setLiveLog([]);
  };

  const openFile = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (!chosen) return;
    try {
      const loaded = parseCapture(await chosen.text());
      resetView();
      setFile({ name: chosen.name, entries: loaded });
    } catch (err) {
      setError(`${chosen.name}: ${err.message}`);
    }
  };

  const stamp = () => `serial_bridge_capture_${sample ? 'SAMPLE_' : ''}${Date.now()}`;
  const injectBlocked = sample ? SAMPLE_REASON : !active ? 'Start the bridge to send.' : '';

  const copyToInject = (f) => setDraft((d) => ({ ...d, dir: f.dir, mode: 'hex', value: toHex(f.bytes) }));

  const seg = (label, items, value, onPick) => (
    <span role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-700">
      {items.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)} className={`px-2 py-1 text-xs font-bold ${value === v ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-950 text-slate-300 hover:text-slate-50'}`}>{text}</button>
      ))}
    </span>
  );

  const toolbar = (
    <Toolbar>
      {seg('Data view', VIEWS, view, setView)}
      {seg('Direction filter', DIRS, dirFilter, setDirFilter)}
      <input aria-label="Search traffic" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search text or hex" className={`${FIELD} w-40`} />
      <label className="flex items-center gap-1 text-xs text-slate-300">
        Frame gap
        <select aria-label="Frame gap" value={gap} onChange={(e) => { setGap(Number(e.target.value)); setSelectedId(null); }} className={FIELD}>
          {GAPS.map((g) => <option key={g} value={g}>{g ? `${g} ms` : 'per chunk'}</option>)}
        </select>
      </label>
      <ToolbarSeparator />
      <ToolbarButton icon={frozen ? Play : Pause} label={frozen ? 'Resume' : 'Pause'} active={!!frozen} onClick={() => setFrozen(frozen ? null : source)} title="Freeze the view; the bridge keeps forwarding" />
      <ToolbarButton icon={ArrowDownToLine} title="Follow new traffic" active={autoScroll} onClick={() => setAutoScroll((v) => !v)} />
      <ToolbarButton icon={Trash2} title="Clear Feed" onClick={clear} disabled={sample || !entries.length} />
      <ToolbarSeparator />
      <label className={`inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-bold uppercase text-slate-300 hover:bg-slate-800 ${active || sample ? 'pointer-events-none opacity-40' : ''}`} title="Review a saved JSON capture">
        <FolderOpen aria-hidden="true" className="h-3.5 w-3.5" /> Open
        <input type="file" accept=".json,application/json" data-testid="bridge-open-file" className="hidden" disabled={active || sample} onChange={openFile} />
      </label>
      <Download aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
      <ToolbarButton label="JSON" title="Export JSON" disabled={!entries.length} onClick={() => download([toCaptureJson(entries)], 'application/json', `${stamp()}.json`)} />
      <ToolbarButton label="CSV" title="Export CSV" disabled={!entries.length} onClick={() => download([toCaptureCsv(entries)], 'text/csv', `${stamp()}.csv`)} />
      <ToolbarButton label="PCAP" title="Export PCAP (link type USER0)" disabled={!entries.length} onClick={() => download(toCapturePcap(entries), 'application/vnd.tcpdump.pcap', `${stamp()}.pcap`)} />
    </Toolbar>
  );

  const timelinePane = (
    <div className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <div ref={scroller} data-testid="bridge-timeline" className="flex max-h-[28rem] min-h-0 flex-1 flex-col overflow-auto @md:max-h-none">
        {shown.length ? (
          <Timeline frames={shown} view={view} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); setTab('frame'); }} />
        ) : entries.length ? (
          <p className="p-4 text-center text-xs text-slate-300">No frame matches the filter.</p>
        ) : (
          <div className="flex min-h-max flex-1 shrink-0 flex-col [&>div]:gap-2 [&>div]:py-3">
          <EmptyState
            icon={ArrowLeftRight}
            title={active ? 'Listening on both sides' : 'Put the tap between two devices'}
            body={active
              ? 'Every chunk received on one port is written to the other and listed here.'
              : 'Plug in two USB-serial adapters, one wired to each device (TX to RX, RX to TX, common ground). Connect both sides, then start the bridge.'}
            action={!active && !sample && <ToolbarButton icon={FlaskConical} label="Load sample exchange" onClick={toggleSample} />}
          />
          </div>
        )}
      </div>
      <InjectBar draft={draft} onDraft={setDraft} blocked={injectBlocked} onSend={(dir, bytes) => relayRef.current?.inject(dir, bytes)} />
    </div>
  );

  const sidePane = (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
      <div role="tablist" aria-label="Inspector" className="flex shrink-0 border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold uppercase ${tab === id ? 'border-sky-400 text-sky-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {label}{id === 'rules' && rules.some((r) => r.enabled) ? ` (${rules.filter((r) => r.enabled).length})` : ''}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-2">
        {tab === 'frame' && <FrameInspector frame={selected} onUse={copyToInject} />}
        {tab === 'rules' && <RulesPane rules={rules} onRules={setRules} delayAB={delayAB} delayBA={delayBA} onDelay={(d, v) => (d === AB ? setDelayAB(v) : setDelayBA(v))} sample={sample} />}
        {tab === 'stats' && <StatsPane stats={stats} />}
      </div>
    </div>
  );

  const noSerial = hasWebSerialSupport === false && hasWebUsbSupport === false;

  return (
    <ProductShell
      title="Serial Tap"
      subtitle="MitM serial bridge: two ports, one timeline"
      icon={ArrowLeftRight}
      accent="sky"
      surface="grid"
      brand="TAP-2"
      status={lamp}
      toolbar={toolbar}
      actions={(
        <>
          {!sample && (
            <ToolbarButton variant={next === 'add' ? 'primary' : 'ghost'} label="+ Add serial port" onClick={() => addNewBoard?.()} disabled={active} title="Open the browser serial picker and add another board" />
          )}
          {!sample && (
            <ToolbarButton variant={next === 'start' || next === 'stop' ? 'primary' : 'ghost'} icon={active ? Square : Play} label={active ? 'Stop bridge' : 'START MitM BRIDGE'} onClick={toggleBridge} disabled={!canStart} title={canStart ? 'Forward bytes between port A and port B' : 'Connect two different ports first'} />
          )}
          {sample && <ToolbarButton icon={RotateCcw} label="Replay" onClick={() => { resetView(); setReplayed(0); }} />}
          <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample device'} onClick={toggleSample} disabled={active} title={active ? 'Stop the bridge first' : 'Explore the tool with a made-up exchange'} />
        </>
      )}
      footer={(
        <>
          <span className="tabular-nums">{entries.length} chunks, {frames.length} frames{shown.length !== frames.length ? `, ${shown.length} shown` : ''}</span>
          {entries.length >= LOG_LIMIT && <span className="text-amber-300">Buffer full: the oldest chunks are dropped</span>}
          {frozen && <span className="font-bold text-amber-300">View paused{active ? ', still forwarding' : ''}</span>}
          <span>Forwards data only: DTR, RTS, CTS and break are not mirrored</span>
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0 !py-1 [&_div]:flex [&_div]:flex-wrap [&_div]:gap-x-2 [&_div]:space-y-0">Sample device: an invented exchange between a host MCU and a modem. No port is open and nothing is sent.</DemoBanner>
      )}
      {file && !sample && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-xs text-slate-100">
          <span>Reviewing a saved capture: <b>{file.name}</b></span>
          <ToolbarButton icon={X} label="Close file" onClick={() => { setFile(null); resetView(); }} />
        </div>
      )}
      {(error || stillLost) && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-200">
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{stillLost ? `${lost.name} was disconnected, so the bridge stopped. Plug the adapter back in and press Connect; the capture is kept.` : error}</span>
        </div>
      )}

      <section aria-label="Tap ports" data-testid="bridge-board-status" className="shrink-0 overflow-hidden rounded-lg border-2 border-slate-700 bg-slate-900">
        <div className="grid grid-cols-1 @lg:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)_minmax(0,1fr)]">
          <PortPane side="A" board={ports.A} boards={boards} stats={stats[AB]} sample={sample} locked={active} primaryConnect={next === 'connectA'} onPick={setA} onUpdate={(id, p) => updateBoard?.(id, p)} onConnect={(id) => connectBoard?.(id)} />
          <Wire active={active} delayAB={delayAB} delayBA={delayBA} mismatch={mismatch} />
          <PortPane side="B" board={ports.B} boards={boards} stats={stats[BA]} sample={sample} locked={active} primaryConnect={next === 'connectB'} onPick={setB} onUpdate={(id, p) => updateBoard?.(id, p)} onConnect={(id) => connectBoard?.(id)} />
        </div>
        {guidance && !active && !sample && !file && (
          <p role="note" className="border-t border-slate-700 bg-amber-500/10 px-3 py-1 text-xs text-amber-200">{guidance}</p>
        )}
        {noSerial && !sample && (
          <p className="border-t border-slate-700 bg-rose-500/10 px-3 py-1 text-xs text-rose-200">This browser has no Web Serial or WebUSB, so ports cannot be opened. Use desktop Chrome or Edge.</p>
        )}
      </section>

      <SplitPane initial={0.7} min={220} left={timelinePane} right={sidePane} />
    </ProductShell>
  );
}
