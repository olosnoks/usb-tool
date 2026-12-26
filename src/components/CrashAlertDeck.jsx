import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Bell, BellOff, CheckCheck, Download, FileCode2, FileText, FlaskConical, Lightbulb, Pause, RotateCcw,
  Siren, Trash2, Volume2, VolumeX
} from 'lucide-react';
import { alertSynth } from '../utils/audioAlert';
import { useSerial } from '../context/SerialContext';
import { EmptyState, ProductShell, SplitPane, Toolbar, ToolbarButton, ToolbarSeparator } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import {
  CUSTOM_ID, LOOP_COUNT, LOOP_WINDOW_MS, compilePattern, compileRules, createCrashMonitor, defaultRules,
  incidentText, isRebootLoop, restoreRules, scanText
} from '../utils/alertsEngine';
import { decodeCrash } from '../utils/alertsDecode';
import { makeSymbolLookup, parseElfSymbols } from '../utils/alertsElf';
import { SAMPLE_CHUNKS, SAMPLE_SYMBOLS } from '../data/samples/alertsSample';
import { AlarmTile, ContextView, DecodeView, IncidentList, RulesView, TILES, formatTime, sigLabel } from './CrashAlertViews';

export { TAIL_LIMIT, compilePattern, scanChunk } from '../utils/alertsEngine';

const RULES_KEY = 'usb-tool.alerts.rules';
const LEGACY_KEY = 'usb-tool.alerts.patterns';
const SETTINGS_KEY = 'usb-tool.alerts.settings';
const MAX_INCIDENTS = 50;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

function readStored(key) {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
const store = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
};

/** The lamp always tells the state. `monitoring` needs an open serial port. */
export function lampFor({ sample, unacked, connected }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (unacked > 0) return { state: 'error', label: `${unacked} unacknowledged` };
  if (connected) return { state: 'ready', label: 'Monitoring' };
  return { state: 'offline', label: 'No serial port' };
}

/** Replay the made-up log through the real engine. Never sounds, pauses or notifies. */
export function buildSample(rules) {
  const monitor = createCrashMonitor({ source: 'sample' });
  const compiled = compileRules(rules);
  const incidents = new Map();
  const boots = [];
  for (const { atMs, text } of SAMPLE_CHUNKS) {
    for (const ev of monitor.feed(text, { t: atMs, compiled, before: 4, after: 20 })) {
      if (ev.type === 'boot') boots.push(atMs);
      else incidents.set(ev.incident.id, ev.incident);
    }
  }
  return { incidents: [...incidents.values()].reverse(), boots };
}

function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const TABS = [['context', 'Context'], ['decode', 'Decoded'], ['rules', 'Signature rules']];

/** initialSample / initialTab exist for tests and deep links. */
export default function CrashAlertDeck({ onPauseTerminal, onLogMessage, initialSample = false, initialTab = 'context' }) {
  const { subscribeRx, isConnected } = useSerial();
  const [rules, setRules] = useState(() => restoreRules(readStored(RULES_KEY), readStored(LEGACY_KEY)));
  const [settings, setSettings] = useState(() => ({ sound: true, pause: true, notify: false, before: 4, after: 20, ...readStored(SETTINGS_KEY), ...(typeof Notification === 'undefined' || Notification.permission !== 'granted' ? { notify: false } : {}) }));
  const [live, setLive] = useState([]);
  const [boots, setBoots] = useState([]);
  const [sample, setSample] = useState(() => (initialSample ? buildSample(defaultRules()) : null));
  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState(null);
  const [tab, setTab] = useState(initialTab);
  const [symbols, setSymbols] = useState(null); // { name, list } from a user ELF
  const [message, setMessage] = useState('');
  const [ruleWarning, setRuleWarning] = useState('');
  const [copied, setCopied] = useState('');
  const [lampTest, setLampTest] = useState(false);
  const logInput = useRef(null);
  const elfInput = useRef(null);

  const compiled = useMemo(() => compileRules(rules), [rules]);
  const monitorRef = useRef(null);
  if (!monitorRef.current) monitorRef.current = createCrashMonitor({ source: 'live' });

  // The receive callback outlives renders, so it reads the latest settings through a ref.
  const liveRef = useRef({});
  liveRef.current = { compiled, rules, settings, onPauseTerminal, onLogMessage };

  useEffect(() => { store(RULES_KEY, rules); }, [rules]);
  useEffect(() => { store(SETTINGS_KEY, settings); }, [settings]);

  // Title flash while the tab is hidden and an alert is unread.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const original = document.title;
    let timer = null;
    const stop = () => { clearInterval(timer); timer = null; document.title = original; };
    const start = () => {
      if (timer || !document.hidden) return;
      let on = false;
      timer = setInterval(() => { on = !on; document.title = on ? '\u26a0 CRASH ALERT' : original; }, 800);
    };
    const onVisible = () => { if (!document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('usb-tool-crash-alert', start);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('usb-tool-crash-alert', start);
      stop();
    };
  }, []);

  // Monitor every received chunk (unbatched), so nothing is dropped between renders and
  // identical consecutive chunks are each scanned.
  useEffect(() => {
    if (!subscribeRx) return undefined;
    const decoder = new TextDecoder();
    return subscribeRx((bytes) => {
      const text = decoder.decode(bytes, { stream: true });
      if (!text) return;
      const now = Date.now();
      const { compiled: active, rules: current, settings: opts, onPauseTerminal: pauseTerminal, onLogMessage: log } = liveRef.current;
      for (const ev of monitorRef.current.feed(text, { t: now, compiled: active, before: opts.before, after: opts.after })) {
        if (ev.type === 'boot') {
          setBoots((prev) => [...prev.filter((t) => now - t <= LOOP_WINDOW_MS), now]);
        } else if (ev.type === 'update') {
          setLive((prev) => prev.map((c) => (c.id === ev.incident.id ? { ...ev.incident, acked: c.acked } : c)));
        } else {
          const hit = ev.incident;
          setLive((prev) => [hit, ...prev].slice(0, MAX_INCIDENTS));
          const actions = hit.sigId === CUSTOM_ID
            ? current.custom.find((c) => c.pattern === hit.signature)
            : current.signatures[hit.sigId];
          if (opts.sound && actions?.sound !== false) alertSynth.playCrashAlarm();
          if (opts.pause && actions?.pause !== false) pauseTerminal?.(true);
          const time = formatTime(hit);
          log?.(`[CRASH ALERT] Matched signature "${hit.signature}" @ ${time}!`, 'sys');
          if (typeof document !== 'undefined' && document.hidden) {
            if (opts.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try { new Notification('Crash alert', { body: `Matched "${hit.signature}"` }); } catch { /* unsupported context */ }
            }
            try { window.dispatchEvent(new Event('usb-tool-crash-alert')); } catch { /* no window */ }
          }
        }
      }
    });
  }, [subscribeRx]);

  const incidents = sample ? sample.incidents : live;
  const setIncidents = (fn) => (sample ? setSample((s) => ({ ...s, incidents: fn(s.incidents) })) : setLive(fn));
  const lookup = useMemo(() => {
    if (symbols) return makeSymbolLookup(symbols.list);
    return sample ? makeSymbolLookup(SAMPLE_SYMBOLS) : null;
  }, [symbols, sample]);
  const decoded = useMemo(() => new Map(incidents.map((i) => [i.id, decodeCrash(i, lookup)])), [incidents, lookup]);

  const rows = filter && filter !== 'loop' ? incidents.filter((i) => i.sigId === filter) : incidents;
  const selected = rows.find((i) => i.id === selectedId) || rows[0] || null;
  const unacked = incidents.filter((i) => !i.acked).length;
  const bootTimes = sample ? sample.boots : boots;
  const lastBoot = bootTimes[bootTimes.length - 1];
  // Sample time is relative to the replay, so judge it against its own last boot.
  const looping = bootTimes.length > 0 && isRebootLoop(bootTimes, sample ? lastBoot : Date.now());

  const setting = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const ack = (id) => setIncidents((list) => list.map((i) => (i.id === id ? { ...i, acked: true } : i)));
  const ackAll = () => setIncidents((list) => list.map((i) => ({ ...i, acked: true })));
  const clearAcked = () => setIncidents((list) => list.filter((i) => !i.acked));
  const clearAll = () => {
    setIncidents(() => []);
    if (!sample) setBoots([]);
    setFilter(null);
    setMessage('');
  };

  const toggleSample = () => {
    setSample(sample ? null : buildSample(rules));
    setSelectedId(null);
    setFilter(null);
    setMessage('');
  };

  const runLampTest = () => {
    setLampTest(true);
    if (settings.sound) alertSynth.playCrashAlarm();
    setTimeout(() => setLampTest(false), 2500);
  };

  const toggleNotifications = async () => {
    if (settings.notify) { setting({ notify: false }); return; }
    if (typeof Notification === 'undefined') { setMessage('Desktop notifications are not supported in this browser.'); return; }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (permission === 'granted') { setting({ notify: true }); setMessage(''); }
    else setMessage('Notification permission was not granted.');
  };

  const openLog = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const cut = file.size > MAX_FILE_BYTES;
      const text = await (cut ? file.slice(file.size - MAX_FILE_BYTES) : file).text();
      const result = scanText(text, { compiled, before: settings.before, after: settings.after });
      setSample(null);
      setLive((prev) => [...result.incidents.reverse(), ...prev].slice(0, MAX_INCIDENTS));
      setSelectedId(null);
      setFilter(null);
      setMessage(`${file.name}: ${result.incidents.length} incident(s), ${result.boots} boot banner(s)${cut ? '; only the last 4 MB was scanned' : ''}.`);
    } catch (e) {
      setMessage(`Could not read ${file.name}: ${e.message}`);
    }
  };

  const openElf = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const list = parseElfSymbols(await file.arrayBuffer());
      setSymbols({ name: file.name, list });
      setTab('decode');
      setMessage(`${file.name}: ${list.length} function symbols loaded. The file stays in this tab.`);
    } catch (e) {
      setMessage(`${file.name}: ${e.message}`);
    }
  };

  const copy = (text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(text);
      setTimeout(() => setCopied(''), 2000);
    }).catch(() => setMessage('The browser refused clipboard access.'));
  };

  const saveDump = (inc) => download(`crash-${inc.sigId}-${inc.line}.txt`, `${incidentText(inc)}\n`);
  const exportReport = () => download('crash-report.json', JSON.stringify({
    sample: !!sample,
    incidents: [...incidents].reverse().map((i) => ({ time: formatTime(i), alarm: sigLabel(i.sigId), matched: i.signature, source: i.source, acknowledged: i.acked, decoded: decoded.get(i.id), lines: incidentText(i).split('\n') }))
  }, null, 2), 'application/json');

  const addRule = (pattern) => {
    if (!pattern) return false;
    if (rules.custom.some((c) => c.pattern === pattern)) { setRuleWarning(`"${pattern}" is already a rule.`); return false; }
    setRuleWarning(compilePattern(pattern).invalid ? `Invalid regex "${pattern}" - matching it as plain text instead.` : '');
    setRules((r) => ({ ...r, custom: [...r.custom, { pattern, sound: true, pause: true }] }));
    return true;
  };

  const tileState = (tile) => {
    if (lampTest) return 'alarm';
    const own = incidents.filter((i) => i.sigId === tile);
    if (own.some((i) => !i.acked)) return 'alarm';
    if (own.length) return 'latched';
    const armed = tile === CUSTOM_ID ? rules.custom.length > 0 : rules.signatures[tile].armed;
    return armed ? 'clear' : 'off';
  };

  // Exactly one primary action per state.
  let primary;
  if (unacked > 0) primary = { icon: CheckCheck, label: 'Acknowledge all', onClick: ackAll };
  else if (incidents.length) primary = { icon: Download, label: 'Export report', onClick: exportReport };
  else if (isConnected && !sample) primary = { icon: Lightbulb, label: 'Lamp test', onClick: runLampTest };
  else primary = { icon: FlaskConical, label: 'Replay sample crash log', onClick: toggleSample };
  const primaryIsSample = primary.onClick === toggleSample;

  return (
    <ProductShell
      title="Crash & Panic Alerts"
      subtitle="Serial alarm annunciator and crash decoder"
      icon={Siren}
      accent="rose"
      surface="carbon"
      brand="PANIC-WATCH"
      status={lampFor({ sample: !!sample, unacked, connected: isConnected })}
      actions={(
        <>
          {!primaryIsSample && (
            <ToolbarButton icon={sample ? RotateCcw : FlaskConical} label={sample ? 'Exit sample' : 'Replay sample crash log'} onClick={toggleSample} />
          )}
          <ToolbarButton variant="primary" {...primary} />
        </>
      )}
      toolbar={(
        <Toolbar>
          <ToolbarButton icon={settings.sound ? Volume2 : VolumeX} label="Sound" active={settings.sound} onClick={() => setting({ sound: !settings.sound })} title="Alarm chime on a match" />
          <ToolbarButton icon={settings.notify ? Bell : BellOff} label="Notify" active={settings.notify} onClick={toggleNotifications} title="Desktop notification when an alarm fires while this tab is hidden" />
          <ToolbarButton icon={Pause} label="Auto-pause" active={settings.pause} onClick={() => setting({ pause: !settings.pause })} title="Freeze the terminal on a match" />
          {[['before', 'Before'], ['after', 'After']].map(([key, label]) => (
            <label key={key} className="flex items-center gap-1 text-xs text-slate-300" title={`Lines kept ${key} a match`}>
              {label}
              <input
                type="number"
                min={0}
                max={50}
                value={settings[key]}
                onChange={(e) => setting({ [key]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })}
                aria-label={`Lines of context ${key} a match`}
                className="w-12 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-slate-100"
              />
            </label>
          ))}
          <ToolbarSeparator />
          <ToolbarButton icon={FileText} label="Open log" onClick={() => logInput.current?.click()} disabled={!!sample} title={sample ? 'Exit the sample first' : 'Scan a saved console capture'} />
          <ToolbarButton icon={FileCode2} label="Load ELF" onClick={() => elfInput.current?.click()} title="Name backtrace addresses from your build" />
          {!(primary.label === 'Lamp test') && <ToolbarButton icon={Lightbulb} label="Lamp test" onClick={runLampTest} />}
          {primary.label !== 'Export report' && <ToolbarButton icon={Download} label="Export" onClick={exportReport} disabled={!incidents.length} />}
          <ToolbarSeparator />
          <ToolbarButton icon={CheckCheck} label="Clear acked" onClick={clearAcked} disabled={!incidents.some((i) => i.acked)} />
          <ToolbarButton icon={Trash2} label="Clear" onClick={clearAll} disabled={!incidents.length && !bootTimes.length} />
          <input ref={logInput} type="file" accept=".log,.txt,text/plain" onChange={openLog} className="hidden" data-testid="alerts-log-file" />
          <input ref={elfInput} type="file" accept=".elf,.axf,.out" onChange={openElf} className="hidden" data-testid="alerts-elf-file" />
        </Toolbar>
      )}
      footer={(
        <>
          <span>{incidents.length} incident(s), {unacked} unacknowledged</span>
          <span>{bootTimes.length} {sample ? 'sample' : 'live'} boot banner(s)</span>
          {message && <span role="status" className="text-amber-200">{message}</span>}
          {sample && live.some((i) => !i.acked) && <span className="text-rose-300">Live alarms are waiting: exit the sample.</span>}
        </>
      )}
    >
      {sample && <DemoBanner>Made-up crash log stitched from several targets. No sound, pause or notification; serial monitoring carries on in the background.</DemoBanner>}

      <div className="grid shrink-0 grid-cols-2 gap-1.5 @sm:grid-cols-5" aria-label="Alarm annunciator">
        {TILES.map((tile) => {
          const own = incidents.filter((i) => i.sigId === tile.id);
          return (
            <AlarmTile
              key={tile.id}
              testId={`alerts-tile-${tile.id}`}
              label={tile.label}
              hint={tile.hint}
              state={tileState(tile.id)}
              count={own.length}
              last={own.length ? formatTime(own[0]) : ''}
              selected={filter === tile.id}
              onClick={() => { setFilter(filter === tile.id ? null : tile.id); setSelectedId(null); }}
            />
          );
        })}
        <AlarmTile
          testId="alerts-tile-loop"
          label="Reboot loop"
          hint={`${LOOP_COUNT} boots in ${LOOP_WINDOW_MS / 1000} s`}
          state={lampTest || looping ? 'alarm' : 'clear'}
          count={bootTimes.length}
          selected={false}
        />
      </div>

      <div className="flex min-h-[22rem] flex-1 flex-col @md:min-h-[16rem]">
        <SplitPane
          initial={0.42}
          min={240}
          left={incidents.length === 0 ? (
            <EmptyState
              icon={Siren}
              title="No crashes detected"
              body={isConnected
                ? 'Watching the serial stream. When a line matches an armed signature, its tile flashes and the dump is captured here.'
                : 'Connect a serial port with the CONNECT button in the header, open a saved log file, or replay the sample to see how an alarm looks.'}
              action={!sample && <ToolbarButton icon={FileText} label="Scan a saved log" onClick={() => logInput.current?.click()} />}
            />
          ) : (
            <div className="min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/80">
              <IncidentList rows={rows} decoded={decoded} selectedId={selected?.id} onSelect={setSelectedId} onAck={ack} />
            </div>
          )}
          right={(
            <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-800 bg-slate-950/80">
              <div role="tablist" className="flex shrink-0 flex-wrap border-b border-slate-800 bg-slate-900/70">
                {TABS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-rose-400 text-rose-200' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div role="tabpanel" className="min-h-0 flex-1 overflow-auto">
                {tab === 'rules' && (
                  <RulesView
                    rules={rules}
                    warning={ruleWarning}
                    onAdd={addRule}
                    onSignature={(id, patch) => setRules((r) => ({ ...r, signatures: { ...r.signatures, [id]: { ...r.signatures[id], ...patch } } }))}
                    onCustom={(pattern, patch) => setRules((r) => ({ ...r, custom: r.custom.map((c) => (c.pattern === pattern ? { ...c, ...patch } : c)) }))}
                    onRemove={(pattern) => setRules((r) => ({ ...r, custom: r.custom.filter((c) => c.pattern !== pattern) }))}
                    onReset={() => { setRules(defaultRules()); setRuleWarning(''); }}
                  />
                )}
                {tab !== 'rules' && !selected && <p className="px-3 py-4 text-slate-300">Select an incident to see its captured lines and decode.</p>}
                {tab === 'context' && selected && <ContextView incident={selected} copied={copied === incidentText(selected)} onCopy={copy} onSave={saveDump} />}
                {tab === 'decode' && selected && (
                  <DecodeView
                    decode={decoded.get(selected.id)}
                    symbolSource={symbols ? symbols.name : sample ? 'sample symbol table' : ''}
                    onLoadElf={() => elfInput.current?.click()}
                    onCopy={copy}
                    copied={copied === decoded.get(selected.id).command}
                  />
                )}
              </div>
            </div>
          )}
        />
      </div>
    </ProductShell>
  );
}
