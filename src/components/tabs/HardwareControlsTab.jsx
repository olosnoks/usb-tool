import React, { useState, useRef, useEffect } from 'react';
import { Download, Play, RotateCcw, Sliders, Square, Usb, Zap, ShieldAlert, Flame, ListChecks, ScrollText } from 'lucide-react';
import { useSerial } from '../../context/SerialContext';
import { assertUartBreak } from '../../utils/serialSignals';
import {
  getProfile,
  buildProfileSteps,
  suggestProfile,
  runSignalSequence,
  touch1200,
  normalizeSteps,
  invertSteps,
  parseSequence,
  serializeSequence,
  createSpammer
} from '../../utils/resetProfiles';
import { ProductShell, Toolbar, ToolbarButton, DataTable, EmptyState, Readout } from '../common/product';
import { FIELD, LABEL, Zone, Rocker, InputLamp, PlatformKey, Knob, TimingDiagram } from './HardwareControlsViews';

const COMMON_PROMPTS = ['=>', 'u-boot>', 'cfe>', 'redboot>', '# ', '$ '];

// The push-button bank. Several platforms share one underlying profile.
const PLATFORMS = [
  { key: 'esp32', profile: 'esp32-classic', label: 'ESP32', sub: 'UART bridge' },
  { key: 'esp8266', profile: 'esp32-classic', label: 'ESP8266', sub: 'UART bridge' },
  { key: 'native', profile: 'esp32-native', label: 'ESP32-S/C', sub: 'native USB' },
  { key: 'arduino', profile: 'arduino', label: 'Arduino', sub: 'DTR auto-reset' },
  { key: 'stm32', profile: 'stm32', label: 'STM32', sub: 'BOOT0 + NRST' },
  { key: 'touch', profile: 'touch1200', label: 'RP2040 & co', sub: '1200-baud touch' }
];

const WIRING = {
  'esp32-classic': 'DTR drives IO0 (GPIO0) and RTS drives EN through the usual two-transistor auto-reset circuit.',
  'esp32-native': 'For the built-in USB-Serial/JTAG port. The chip re-enumerates, so you may have to connect again afterwards.',
  arduino: 'One DTR pulse resets the board and its serial bootloader runs first, so bootloader entry and reset are the same pulse.',
  stm32: 'BOOT0 high while NRST pulses starts the ROM UART bootloader. Choose which line is wired to which pin.',
  touch1200: 'For RP2040, nRF52, ATmega32U4, Adafruit and Teensy USB ports: open at 1200 baud, drop DTR, close. The board re-enumerates.'
};

// Captions name what the step does to the chip, so they hold when polarity is inverted.
const CAPTIONS = {
  'esp32-classic': { bootloader: ['reset', 'boot', 'idle'], reset: ['reset', 'run'] },
  'esp32-native': { bootloader: ['idle', 'boot', 'reset', 'idle'], reset: ['reset', 'run'] },
  arduino: { bootloader: ['idle', 'pulse', 'run'], reset: ['idle', 'pulse', 'run'] },
  stm32: { bootloader: ['reset', 'sample'], reset: ['reset', 'run'] }
};

const TOUCH_STEPS = [{ dtr: false, rts: false, waitMs: 100 }, { waitMs: 250 }];

const KEYS = {
  space: { label: 'Spacebar (0x20)', bytes: () => new Uint8Array([0x20]) },
  enter: { label: 'Enter (CR LF)', bytes: () => new Uint8Array([0x0D, 0x0A]) },
  'ctrl-c': { label: 'Ctrl + C (0x03)', bytes: () => new Uint8Array([0x03]) },
  esc: { label: 'Escape (0x1B)', bytes: () => new Uint8Array([0x1B]) },
  custom: { label: 'Custom text', bytes: (t) => new TextEncoder().encode(t || ' ') }
};

const TABS = [['reset', 'Reset & boot', Zap], ['catch', 'Prompt catcher', Flame], ['sequence', 'Sequence editor', ListChecks], ['log', 'Line log', ScrollText]];
const INPUTS = [['cts', 'Clear to send'], ['dsr', 'Data set ready'], ['dcd', 'Carrier detect'], ['ri', 'Ring indicator']];
const SAVE_KEY = 'usbtool.resetSequences';
const TAIL_CHARS = 4000;

// Tri-state select helpers for the custom sequence editor (keep / assert / release).
const tri = (v) => (v === undefined ? 'keep' : v ? 'assert' : 'release');
const untri = (v) => (v === 'keep' ? undefined : v === 'assert');

const stamp = () => {
  const d = new Date();
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};
const holds = (t) => t.map((x) => `${x.actualMs}ms`).join(', ');

/** initialTab / initialProfile exist for tests and deep links. */
export default function HardwareControlsTab({ initialTab = 'reset', initialProfile = 'esp32' }) {
  const {
    isConnected,
    port,
    hardwareSignals,
    setSignals,
    sendRawBytes,
    sendString,
    addLog,
    subscribeRx,
    portInfo,
    transportType,
    activeBoardId,
    reconfigureActivePort,
    disconnect,
    connect
  } = useSerial();

  const [tab, setTab] = useState(initialTab);
  const [error, setError] = useState('');
  const [unplugged, setUnplugged] = useState(false);

  // Line outputs: which lines this app has set on the current port
  const [driven, setDriven] = useState({ dtr: false, rts: false });
  const [breakDurationMs, setBreakDurationMs] = useState(250);
  const [isBreaking, setIsBreaking] = useState(false);
  const [events, setEvents] = useState([]);
  const eventId = useRef(0);
  const note = (line, change, source) => {
    const id = ++eventId.current;
    const time = stamp();
    setEvents((prev) => [{ id, time, line, change, source }, ...prev].slice(0, 300));
  };

  // Reset / bootloader profiles
  const [platform, setPlatform] = useState(initialProfile);
  const [mode, setMode] = useState('bootloader');
  const [resetDurationMs, setResetDurationMs] = useState(150);
  const [bootHoldDurationMs, setBootHoldDurationMs] = useState(50);
  const [invertProfile, setInvertProfile] = useState(false);
  const [stm32Cfg, setStm32Cfg] = useState({ boot0: 'dtr', invertBoot0: false, invertNrst: false });
  const [profileBusy, setProfileBusy] = useState(false);
  const [timings, setTimings] = useState(null); // { key, list }
  const [touchNotice, setTouchNotice] = useState('');

  const profileId = PLATFORMS.find((p) => p.key === platform).profile;
  const profile = getProfile(profileId);
  const isTouch = profile.kind === 'touch1200';
  const timing = { resetMs: resetDurationMs, bootHoldMs: bootHoldDurationMs };
  const options = { invert: invertProfile, stm32: stm32Cfg, timing };
  const previewSteps = isTouch ? TOUCH_STEPS : buildProfileSteps(profileId, mode, options);
  const timingKey = JSON.stringify([profileId, mode, previewSteps]);
  const lineNames = profileId === 'stm32'
    ? (stm32Cfg.boot0 === 'dtr' ? ['DTR (BOOT0)', 'RTS (NRST)'] : ['DTR (NRST)', 'RTS (BOOT0)'])
    : profileId === 'esp32-classic' ? ['DTR (IO0)', 'RTS (EN)'] : ['DTR', 'RTS'];
  const suggested = isConnected ? suggestProfile(portInfo) : null;

  // Follow the auto-suggested profile until the user picks one themselves
  const userPickedProfile = useRef(false);
  useEffect(() => {
    if (suggested && !userPickedProfile.current) setPlatform(PLATFORMS.find((p) => p.profile === suggested).key);
  }, [suggested]);

  // User-defined sequences (saved in localStorage; DTR/RTS levels + hold times)
  const [customSteps, setCustomSteps] = useState([{ dtr: false, rts: true, waitMs: 100 }, { dtr: false, rts: false, waitMs: 50 }]);
  const [customName, setCustomName] = useState('My sequence');
  const [customJson, setCustomJson] = useState('');
  const [customError, setCustomError] = useState('');
  const [customTimings, setCustomTimings] = useState(null);
  const [savedSequences, setSavedSequences] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '[]'); } catch { return []; }
  });
  let customPreview = null;
  let customInvalid = '';
  try {
    const base = normalizeSteps(customSteps);
    customPreview = invertProfile ? invertSteps(base) : base;
  } catch (err) {
    customInvalid = err.message;
  }

  // Prompt catcher
  const [catchState, setCatchState] = useState('idle'); // idle | sending | caught | stopped | timeout | lost
  const [spamChar, setSpamChar] = useState('space');
  const [customSpam, setCustomSpam] = useState('s');
  const [spamIntervalMs, setSpamIntervalMs] = useState(25);
  const [spamCount, setSpamCount] = useState(0);
  const [capturedPrompt, setCapturedPrompt] = useState(null);
  const [activePrompts, setActivePrompts] = useState(COMMON_PROMPTS);
  const [extraPrompt, setExtraPrompt] = useState('');
  const [limitSec, setLimitSec] = useState(60);
  const [elapsed, setElapsed] = useState(0);
  const [rxTail, setRxTail] = useState('');
  const spammerRef = useRef(null);
  const tailUnsubRef = useRef(null);
  const isSpamming = catchState === 'sending';
  const prompts = [...activePrompts, ...(extraPrompt.trim() ? [extraPrompt] : [])];

  const haltSpammer = () => { spammerRef.current?.stop(); };
  const dropTail = () => { tailUnsubRef.current?.(); tailUnsubRef.current = null; };

  // Stop everything if the tab unmounts mid-burst
  useEffect(() => () => { haltSpammer(); dropTail(); }, []);

  // A new port starts with nothing driven; losing it stops the catcher.
  useEffect(() => {
    setDriven({ dtr: false, rts: false });
    setUnplugged(false);
    setError('');
    if (port) setTouchNotice('');
    if (!port?.addEventListener) return undefined;
    const onGone = () => {
      haltSpammer();
      setUnplugged(true);
      setCatchState((s) => (s === 'sending' ? 'lost' : s));
      note('PORT', 'unplugged', 'adapter');
    };
    port.addEventListener('disconnect', onGone);
    return () => port.removeEventListener?.('disconnect', onGone);
  }, [port]);

  useEffect(() => {
    if (isConnected) return;
    haltSpammer();
    setCatchState((s) => (s === 'sending' ? 'lost' : s));
  }, [isConnected]);

  // Elapsed clock and the optional auto-stop
  useEffect(() => {
    if (!isSpamming) return undefined;
    const t0 = Date.now();
    setElapsed(0);
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      setElapsed(s);
      if (limitSec && s >= limitSec) {
        haltSpammer();
        setCatchState('timeout');
        note('CATCHER', `no prompt after ${limitSec} s`, 'auto-stop');
      }
    }, 250);
    return () => clearInterval(timer);
  }, [isSpamming, limitSec]);

  // Log input line changes as the context polls them
  const live = isConnected && !unplugged;
  const lastInputs = useRef(null);
  useEffect(() => {
    if (!live) { lastInputs.current = null; return; }
    const now = INPUTS.map(([id]) => !!hardwareSignals[id]);
    if (lastInputs.current) {
      now.forEach((v, i) => { if (v !== lastInputs.current[i]) note(INPUTS[i][0].toUpperCase(), v ? 'on' : 'off', 'input'); });
    }
    lastInputs.current = now;
  }, [live, hardwareSignals.cts, hardwareSignals.dsr, hardwareSignals.dcd, hardwareSignals.ri]);

  const bleLink = transportType === 'ble' || (live && typeof port?.setSignals !== 'function');
  const sendReason = unplugged ? 'The adapter was unplugged. Press Disconnect in the header, then connect again.'
    : !isConnected || !port ? 'No serial port: plug in a USB-UART adapter and press Connect port. You can still explore every profile and timing diagram.'
      : '';
  const lineReason = sendReason || (bleLink ? 'This link (Bluetooth serial) has no DTR, RTS or break lines.' : '');

  const fail = (what, err) => {
    setError(`${what}: ${err.message}`);
    addLog(`[HARDWARE ERROR] ${what}: ${err.message}`, 'sys');
    note('ERROR', err.message, what);
  };

  // WebUSB serial treats an omitted line as "assert", so there every call
  // carries both levels, updated as a sequence goes along.
  const lineKeeper = () => {
    const levels = { dataTerminalReady: !!hardwareSignals.dtr, requestToSend: !!hardwareSignals.rts };
    return (signals) => {
      const { break: brk, ...lines } = signals;
      Object.assign(levels, lines);
      return transportType === 'webusb' ? { ...levels, ...signals } : signals;
    };
  };

  const setLine = async (name, value) => {
    const field = name === 'dtr' ? 'dataTerminalReady' : 'requestToSend';
    setError('');
    try {
      await setSignals(lineKeeper()({ [field]: value }));
      setDriven((d) => ({ ...d, [name]: true }));
      addLog(`[SIGNAL] ${name.toUpperCase()} ${value ? 'asserted' : 'released'}`, 'sys');
      note(name.toUpperCase(), value ? 'asserted' : 'released', 'switch');
    } catch (err) {
      setSignals({ [field]: !value }).catch(() => {}); // put the lamp back
      fail(`Setting ${name.toUpperCase()} failed`, err);
    }
  };

  const assertBreakNow = async () => {
    setIsBreaking(true);
    setError('');
    addLog(`[HARDWARE] Asserting UART line break for ${breakDurationMs}ms...`, 'sys');
    try {
      const keep = lineKeeper();
      await assertUartBreak({ setSignals: (sig) => port.setSignals(keep(sig)) }, breakDurationMs);
      addLog('[HARDWARE] UART break condition cleared.', 'sys');
      note('TXD', `break ${breakDurationMs} ms`, 'button');
    } catch (err) {
      fail('Break failed', err);
    } finally {
      setIsBreaking(false);
    }
  };

  // Run steps on the port, then bring the DTR/RTS lamps to where they ended.
  const driveSteps = async (steps, source) => {
    const keep = lineKeeper();
    const t = await runSignalSequence({ setSignals: (sig) => port.setSignals(keep(sig)) }, steps);
    const end = {};
    for (const s of steps) {
      if (s.dtr !== undefined) end.dataTerminalReady = s.dtr;
      if (s.rts !== undefined) end.requestToSend = s.rts;
    }
    await setSignals(keep(end));
    setDriven((d) => ({ dtr: d.dtr || end.dataTerminalReady !== undefined, rts: d.rts || end.requestToSend !== undefined }));
    steps.forEach((s, i) => {
      const change = ['dtr', 'rts'].filter((k) => s[k] !== undefined).map((k) => `${k.toUpperCase()} ${s[k] ? 'asserted' : 'released'}`).join(', ');
      note('SEQ', `${i + 1}: ${change || 'hold'}, held ${t[i].actualMs} ms`, source);
    });
    return t;
  };

  const runProfile = async (runMode) => {
    setProfileBusy(true);
    setMode(runMode);
    setTimings(null);
    setTouchNotice('');
    setError('');
    try {
      if (isTouch) {
        addLog('[HARDWARE] 1200-baud touch: reopening at 1200 baud, dropping DTR, closing...', 'sys');
        const livePort = port;
        const res = await touch1200({
          open: (baud) => reconfigureActivePort({ baudRate: baud }),
          setSignals: (sig) => livePort.setSignals(sig),
          close: () => disconnect()
        });
        note('PORT', '1200-baud touch sent', profile.label);
        if (res.needsNewPort) {
          const msg = 'Touch sent. The board is re-enumerating (a USB drive such as RPI-RP2 may appear). If it comes back as a serial port, connect again and pick the new port.';
          setTouchNotice(msg);
          addLog(`[HARDWARE] ${msg}`, 'sys');
        }
      } else {
        const steps = buildProfileSteps(profileId, runMode, options);
        addLog(`[HARDWARE] ${profile.label}: ${runMode === 'bootloader' ? 'bootloader entry' : 'reset'} (${steps.length} steps)...`, 'sys');
        const t = await driveSteps(steps, `${PLATFORMS.find((p) => p.key === platform).label} ${runMode}`);
        setTimings({ key: JSON.stringify([profileId, runMode, steps]), list: t });
        addLog(`[HARDWARE] Sequence done. Measured holds: ${holds(t)}.`, 'sys');
      }
    } catch (err) {
      fail(isTouch ? '1200-baud touch failed' : 'Sequence failed', err);
    } finally {
      setProfileBusy(false);
    }
  };

  const runCustomSequence = async () => {
    if (!customPreview) return;
    setProfileBusy(true);
    setCustomTimings(null);
    setError('');
    try {
      const t = await driveSteps(customPreview, customName);
      setCustomTimings(t);
      addLog(`[HARDWARE] Custom sequence "${customName}" done. Measured holds: ${holds(t)}.`, 'sys');
    } catch (err) {
      fail('Custom sequence failed', err);
    } finally {
      setProfileBusy(false);
    }
  };

  const editSteps = (next) => { setCustomSteps(next); setCustomTimings(null); setCustomError(''); };
  const updateCustomStep = (i, patch) => editSteps(customSteps.map((s, idx) => {
    if (idx !== i) return s;
    const next = { ...s, ...patch };
    for (const k of ['dtr', 'rts']) if (next[k] === undefined) delete next[k];
    return next;
  }));

  const persist = (next) => {
    setSavedSequences(next);
    localStorage.setItem(SAVE_KEY, JSON.stringify(next));
  };
  const guard = (fn) => () => {
    try { fn(); setCustomError(''); } catch (err) { setCustomError(err.message); }
  };
  const saveCustomSequence = guard(() => persist([...savedSequences.filter((x) => x.name !== customName), { name: customName, steps: normalizeSteps(customSteps) }]));
  const importCustomSequence = guard(() => {
    const parsed = parseSequence(customJson);
    setCustomSteps(parsed.steps);
    setCustomName(parsed.name);
    setCustomTimings(null);
  });
  const exportCustomSequence = guard(() => setCustomJson(serializeSequence(customName, customSteps)));

  const startSpammer = () => {
    const boardId = activeBoardId;
    const decoder = new TextDecoder('utf-8', { fatal: false });
    setCatchState('sending');
    setSpamCount(0);
    setCapturedPrompt(null);
    setRxTail('');
    setError('');
    addLog(`[U-BOOT SPAMMER] Starting ${spamIntervalMs}ms burst cycle to halt autoboot...`, 'sys');
    note('CATCHER', 'started', KEYS[spamChar].label);

    // Only this port's bytes count, whichever board is active by then.
    const fromThisPort = (fn) => subscribeRx((bytes, id) => { if (id === undefined || id === boardId) fn(bytes); });
    haltSpammer();
    dropTail();
    tailUnsubRef.current = fromThisPort((bytes) => {
      const text = decoder.decode(bytes, { stream: true });
      setRxTail((t) => (t + text).slice(-TAIL_CHARS));
    });
    // Prompts are matched on the partial line from subscribeRx, so `=>` with no
    // newline is caught and no burst is sent after the catch.
    spammerRef.current = createSpammer({
      send: sendRawBytes,
      subscribeRx: fromThisPort,
      prompts,
      payload: KEYS[spamChar].bytes(customSpam),
      intervalMs: spamIntervalMs,
      onCount: setSpamCount,
      onCatch: (p) => {
        setCapturedPrompt(p);
        setCatchState('caught');
        note('CATCHER', `caught "${p}"`, 'prompt');
        addLog(`[U-BOOT TRIAGE] Autoboot successfully halted! Caught prompt: "${p}"`, 'sys');
      },
      onError: (err) => {
        setCatchState('stopped');
        fail('Prompt catcher send failed', err);
      }
    });
    spammerRef.current.start();
  };

  const stopSpammer = () => {
    haltSpammer();
    setCatchState('stopped');
    note('CATCHER', 'stopped', 'button');
  };

  // U-Boot Root Bypass
  const handleBypassPassword = async () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' &&
        !window.confirm('This sends setenv bootargs "... init=/bin/sh" and boot to the target, which changes its boot behaviour and drops to a root shell. Only use it on a device you own or are authorised to test. Continue?')) {
      return;
    }
    addLog('[U-BOOT TRIAGE] Injecting single-user root shell args (init=/bin/sh)...', 'sys');
    await sendString('setenv bootargs "${bootargs} init=/bin/sh"', '\n');
    await new Promise(r => setTimeout(r, 200));
    await sendString('boot', '\n');
    addLog('[U-BOOT TRIAGE] Boot command executed. Target should drop to root shell #', 'sys');
  };

  const downloadLog = () => {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = ['time,line,change,source', ...[...events].reverse().map((e) => [e.time, e.line, e.change, e.source].map(q).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'line-log.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const status = unplugged ? { state: 'offline', label: 'Adapter unplugged' }
    : !isConnected ? { state: 'offline', label: 'No port' }
      : profileBusy ? { state: 'busy', label: 'Pulsing lines' }
        : isBreaking ? { state: 'busy', label: 'Break' }
          : isSpamming ? { state: 'busy', label: 'Catching prompt' }
            : error ? { state: 'error', label: 'Action failed' }
              : catchState === 'caught' ? { state: 'ready', label: 'Prompt caught' }
                : { state: 'ready', label: 'Lines ready' };

  // While there is no port, "Connect port" is the one primary button.
  const primary = (reason) => (reason ? 'ghost' : 'primary');
  const busyOutputs = !!lineReason || profileBusy || isBreaking;
  const reasonLine = (reason) => reason && (
    <p data-testid="disabled-reason" className="rounded-md border-l-4 border-orange-400 bg-slate-950 px-3 py-1.5 text-xs text-slate-100">{reason}</p>
  );

  const catchText = {
    idle: ['STANDBY', 'text-slate-200'],
    sending: ['SENDING', 'text-orange-300 animate-pulse'],
    caught: ['CAUGHT', 'text-emerald-300'],
    stopped: ['STOPPED', 'text-slate-200'],
    timeout: ['NO PROMPT', 'text-amber-300'],
    lost: ['PORT LOST', 'text-rose-300']
  }[catchState];

  return (
    <ProductShell
      title="Hardware Controls"
      subtitle="DTR / RTS front panel, boot strapping and autoboot catcher"
      icon={Sliders}
      accent="orange"
      surface="brushed"
      brand="STRAP-CTL"
      status={status}
      actions={!isConnected && <ToolbarButton variant="primary" icon={Usb} label="Connect port" onClick={() => connect()} />}
      footer={(
        <>
          <span>Asserted lines pull the pin LOW on typical USB-UART adapters.</span>
          <span>Pulse timing uses browser timers; measured holds are shown after each run.</span>
        </>
      )}
    >
      {/* Front panel: outputs, break, inputs */}
      <div className="grid shrink-0 grid-cols-1 gap-x-6 gap-y-2 @md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
        <Zone title="Outputs">
          <div className="flex flex-wrap gap-5">
            <Rocker name="DTR" pin="data terminal ready" role="often IO0 / BOOT" asserted={!!hardwareSignals.dtr} driven={driven.dtr} disabled={busyOutputs} title={lineReason || undefined} onSet={(v) => setLine('dtr', v)} />
            <Rocker name="RTS" pin="request to send" role="often EN / RESET" asserted={!!hardwareSignals.rts} driven={driven.rts} disabled={busyOutputs} title={lineReason || undefined} onSet={(v) => setLine('rts', v)} />
          </div>
        </Zone>
        <Zone title="UART break">
          <Knob label="Break length" value={breakDurationMs} min={50} max={1000} step={25} onChange={setBreakDurationMs} note="Holds TXD low (magic SysRq, ROM monitors)" />
          <div>
            <ToolbarButton variant="ghost" icon={Zap} active={isBreaking} label={isBreaking ? 'Breaking...' : `Send ${breakDurationMs} ms break`} disabled={busyOutputs} title={lineReason || undefined} onClick={assertBreakNow} />
          </div>
        </Zone>
        <Zone title="Inputs" aside={live ? 'polled every 250 ms' : 'no reading'}>
          <div className="grid grid-cols-2 gap-1.5">
            {INPUTS.map(([id, desc]) => <InputLamp key={id} name={id.toUpperCase()} desc={desc} active={live && !bleLink ? !!hardwareSignals[id] : null} />)}
          </div>
        </Zone>
      </div>

      <div className="shrink-0 border-y border-slate-700 bg-slate-950/80 px-1 py-1">
        <Toolbar>
          {TABS.map(([id, label, Icon]) => <ToolbarButton key={id} icon={Icon} label={label} active={tab === id} onClick={() => setTab(id)} />)}
        </Toolbar>
      </div>

      {error && <p role="alert" className="shrink-0 rounded-md border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">{error}</p>}
      {touchNotice && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <span className="min-w-48 flex-1">{touchNotice}</span>
          <ToolbarButton variant="primary" icon={Usb} label="Connect new port" onClick={() => connect()} />
        </div>
      )}

      {tab === 'reset' && (
        <div className="grid grid-cols-1 gap-4 @md:grid-cols-[13rem_minmax(0,1fr)]">
          <Zone title="Platform">
            <div className="grid grid-cols-2 gap-1.5 @md:grid-cols-1">
              {PLATFORMS.map((p) => (
                <PlatformKey key={p.key} label={p.label} sub={p.sub} selected={platform === p.key} suggested={suggested === p.profile}
                  onClick={() => { userPickedProfile.current = true; setPlatform(p.key); setTimings(null); }} />
              ))}
            </div>
          </Zone>
          <Zone title="Reset & bootloader profiles" aside={profile.label}>
            <p className="text-xs leading-relaxed text-slate-300">{WIRING[profileId]}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-100">
              {!isTouch && (
                <span className="flex items-center gap-1.5">
                  <span className={LABEL}>Show</span>
                  <ToolbarButton label="Bootloader entry" active={mode === 'bootloader'} onClick={() => setMode('bootloader')} />
                  <ToolbarButton label="Reset to app" active={mode === 'reset'} onClick={() => setMode('reset')} />
                </span>
              )}
              {!isTouch && <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-orange-400" checked={invertProfile} onChange={(e) => setInvertProfile(e.target.checked)} /> Invert DTR/RTS polarity</label>}
              {profileId === 'stm32' && (
                <span className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">BOOT0 on
                    <select aria-label="BOOT0 line" className={FIELD} value={stm32Cfg.boot0} onChange={(e) => setStm32Cfg({ ...stm32Cfg, boot0: e.target.value })}>
                      <option value="dtr">DTR (NRST on RTS)</option>
                      <option value="rts">RTS (NRST on DTR)</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-orange-400" checked={stm32Cfg.invertBoot0} onChange={(e) => setStm32Cfg({ ...stm32Cfg, invertBoot0: e.target.checked })} /> invert BOOT0</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-orange-400" checked={stm32Cfg.invertNrst} onChange={(e) => setStm32Cfg({ ...stm32Cfg, invertNrst: e.target.checked })} /> invert NRST</label>
                </span>
              )}
            </div>
            <TimingDiagram
              steps={previewSteps}
              names={lineNames}
              captions={isTouch ? ['open 1200', 'closed'] : CAPTIONS[profileId][mode]}
              measured={timings?.key === timingKey ? timings.list : null}
            />
            {reasonLine(lineReason)}
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton variant={primary(lineReason)} icon={Zap} disabled={busyOutputs} label={isTouch ? 'Send 1200-baud touch' : 'Enter bootloader'} onClick={() => runProfile('bootloader')} />
              {!isTouch && <ToolbarButton icon={RotateCcw} disabled={busyOutputs} label="Reset board" onClick={() => runProfile('reset')} />}
              {profileBusy && <span className="text-xs font-bold text-amber-300">Driving lines...</span>}
              {timings?.key === timingKey && <span data-testid="measured" className="text-xs text-emerald-300">Done. Measured holds: {holds(timings.list)}</span>}
            </div>
            <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2">
              <Knob label="Reset hold" value={resetDurationMs} min={50} max={500} step={10} onChange={setResetDurationMs} disabled={isTouch} note={isTouch ? 'The 1200-baud touch has fixed timing' : undefined} />
              <Knob label="Boot pin hold" value={bootHoldDurationMs} min={20} max={250} step={5} onChange={setBootHoldDurationMs} disabled={isTouch || profileId === 'arduino'} note={isTouch ? 'The 1200-baud touch has fixed timing' : profileId === 'arduino' ? 'Not used by the Arduino pulse' : undefined} />
            </div>
          </Zone>
        </div>
      )}

      {tab === 'catch' && (
        <div className="grid grid-cols-1 gap-4 @md:grid-cols-[20rem_minmax(0,1fr)]">
          <Zone title="Autoboot interrupt">
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300">Key to send
              <select aria-label="Interrupt key" className={FIELD} value={spamChar} disabled={isSpamming} onChange={(e) => setSpamChar(e.target.value)}>
                {Object.entries(KEYS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
              </select>
            </label>
            {spamChar === 'custom' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-300">Text
                <input aria-label="Custom keystroke" className={`${FIELD} w-32`} value={customSpam} disabled={isSpamming} onChange={(e) => setCustomSpam(e.target.value)} />
              </label>
            )}
            <Knob label="Burst interval" value={spamIntervalMs} min={10} max={100} step={5} onChange={setSpamIntervalMs} disabled={isSpamming} />
            <div className="flex flex-col gap-1">
              <span className={LABEL}>Stop when a line ends with</span>
              <div className="flex flex-wrap gap-1">
                {COMMON_PROMPTS.map((p) => (
                  <ToolbarButton key={p} label={p.trim()} title={`Prompt ${p.trim()}`} disabled={isSpamming} active={activePrompts.includes(p)}
                    onClick={() => setActivePrompts((a) => (a.includes(p) ? a.filter((x) => x !== p) : [...a, p]))} />
                ))}
              </div>
              <input aria-label="Extra prompt" placeholder="extra prompt, e.g. ar7240>" className={FIELD} value={extraPrompt} disabled={isSpamming} onChange={(e) => setExtraPrompt(e.target.value)} />
            </div>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300">Give up after
              <select aria-label="Give up after" className={FIELD} value={limitSec} disabled={isSpamming} onChange={(e) => setLimitSec(Number(e.target.value))}>
                <option value={10}>10 s</option>
                <option value={30}>30 s</option>
                <option value={60}>60 s</option>
                <option value={0}>never</option>
              </select>
            </label>
          </Zone>

          <Zone title="Catcher status" aside={capturedPrompt ? <span className="font-bold text-emerald-300">Caught: &quot;{capturedPrompt}&quot;</span> : null}>
            <div data-testid="catch-state" className={`rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-4xl font-black tracking-widest ${catchText[1]}`}>{catchText[0]}</div>
            <div className="grid grid-cols-3 gap-2">
              <Readout size="sm" label="Bursts" value={spamCount} />
              <Readout size="sm" label="Elapsed" value={elapsed} unit="s" />
              <Readout size="sm" label="Prompts" value={prompts.length} />
            </div>
            {reasonLine(sendReason)}
            {!sendReason && !prompts.length && reasonLine('Select at least one prompt to stop on.')}
            <div className="flex flex-wrap items-center gap-2">
              {isSpamming
                ? <ToolbarButton variant="danger" icon={Square} label="Stop catcher" onClick={stopSpammer} />
                : <ToolbarButton variant={primary(sendReason)} icon={Play} label="Start catcher" disabled={!!sendReason || !prompts.length} onClick={startSpammer} />}
              <ToolbarButton icon={RotateCcw} label="Reset board now" title={lineReason || (isTouch ? 'The 1200-baud touch profile has no reset pulse' : `Runs the ${profile.label} reset`)} disabled={busyOutputs || isTouch} onClick={() => runProfile('reset')} />
            </div>
            {rxTail ? (
              <pre data-testid="catch-rx" className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100">{rxTail}</pre>
            ) : (
              <EmptyState title="No target output yet" body="Start the catcher, then power-cycle or reset the target. Everything it prints appears here until the prompt is caught." />
            )}
            <div className="flex flex-col gap-1">
              <span className={LABEL}>At the U-Boot prompt (sent with LF)</span>
              <div className="flex flex-wrap gap-1.5">
                <ToolbarButton label="printenv" disabled={!!sendReason || isSpamming} onClick={() => sendString('printenv', '\n')} />
                <ToolbarButton label="version" disabled={!!sendReason || isSpamming} onClick={() => sendString('version', '\n')} />
                <ToolbarButton label="md.b 0x80000000 0x100" disabled={!!sendReason || isSpamming} onClick={() => sendString('md.b 0x80000000 0x100', '\n')} />
                <ToolbarButton variant="danger" icon={ShieldAlert} label="Security test: boot with init=/bin/sh" disabled={!!sendReason || isSpamming} onClick={handleBypassPassword} />
              </div>
            </div>
          </Zone>
        </div>
      )}

      {tab === 'sequence' && (
        <div className="grid grid-cols-1 gap-4 @md:grid-cols-[minmax(0,1fr)_18rem]">
          <Zone title="Custom sequence" aside={`${customSteps.length} steps${invertProfile ? ', inverted' : ''}`}>
            <table className="w-full text-xs text-slate-100">
              <thead>
                <tr className="text-left text-slate-300">
                  <th className="w-8 py-1">#</th><th>DTR</th><th>RTS</th><th>Hold (ms)</th><th><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {customSteps.map((s, i) => (
                  <tr key={i} className="border-t border-slate-800">
                    <td className="py-1 text-slate-300">{i + 1}</td>
                    {['dtr', 'rts'].map((k) => (
                      <td key={k}>
                        <select aria-label={`Step ${i + 1} ${k.toUpperCase()}`} className={FIELD} value={tri(s[k])} onChange={(e) => updateCustomStep(i, { [k]: untri(e.target.value) })}>
                          <option value="keep">keep</option>
                          <option value="assert">assert</option>
                          <option value="release">release</option>
                        </select>
                      </td>
                    ))}
                    <td><input aria-label={`Step ${i + 1} hold`} type="number" min="0" max="5000" className={`${FIELD} w-20`} value={s.waitMs} onChange={(e) => updateCustomStep(i, { waitMs: Number(e.target.value) })} /></td>
                    <td className="text-right"><ToolbarButton label="Remove" title={`Remove step ${i + 1}`} onClick={() => editSteps(customSteps.filter((_, idx) => idx !== i))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {customPreview
              ? <TimingDiagram steps={customPreview} measured={customTimings} />
              : <p className="text-xs text-rose-300">{customInvalid}</p>}
            {reasonLine(lineReason)}
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton variant={primary(lineReason)} icon={Play} label="Run sequence" disabled={busyOutputs || !customPreview} onClick={runCustomSequence} />
              <ToolbarButton label="+ step" onClick={() => editSteps([...customSteps, { rts: false, waitMs: 50 }])} />
              <label className="flex items-center gap-1.5 text-xs text-slate-300"><input type="checkbox" className="accent-orange-400" checked={invertProfile} onChange={(e) => setInvertProfile(e.target.checked)} /> Invert polarity</label>
            </div>
          </Zone>
          <Zone title="Library">
            <div className="flex gap-1.5">
              <input aria-label="Sequence name" value={customName} onChange={(e) => setCustomName(e.target.value)} className={`${FIELD} min-w-0 flex-1`} />
              <ToolbarButton label="Save" onClick={saveCustomSequence} />
            </div>
            {savedSequences.length === 0 && <p className="text-xs text-slate-300">Nothing saved yet. Saved sequences stay in this browser.</p>}
            {savedSequences.map((q) => (
              <div key={q.name} className="flex items-center gap-1.5 border-b border-slate-800 pb-1">
                <button type="button" onClick={() => { editSteps(q.steps); setCustomName(q.name); }} className="min-w-0 flex-1 truncate text-left text-xs font-bold text-orange-300 hover:underline">{q.name}</button>
                <span className="text-xs text-slate-300">{q.steps.length} steps</span>
                <ToolbarButton label="Delete" title={`Delete ${q.name}`} onClick={() => persist(savedSequences.filter((x) => x.name !== q.name))} />
              </div>
            ))}
            <textarea
              aria-label="Sequence JSON"
              value={customJson}
              onChange={(e) => setCustomJson(e.target.value)}
              placeholder='{"name":"...","steps":[{"dtr":false,"rts":true,"waitMs":100}]}'
              rows={6}
              className={`${FIELD} w-full font-mono`}
            />
            <div className="flex flex-wrap gap-1.5">
              <ToolbarButton label="Export JSON" onClick={exportCustomSequence} />
              <ToolbarButton label="Import JSON" onClick={importCustomSequence} />
            </div>
            {customError && <p role="alert" className="text-xs text-rose-300">{customError}</p>}
          </Zone>
        </div>
      )}

      {tab === 'log' && (
        <Zone title="Line log" aside={`${events.length} events, newest first`}>
          {events.length ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <ToolbarButton variant="primary" icon={Download} label="Save CSV" onClick={downloadLog} />
                <ToolbarButton label="Clear" onClick={() => setEvents([])} />
              </div>
              <DataTable dense maxHeight="320px" rowKey="id" rows={events} columns={[
                { key: 'time', label: 'Time', width: '8rem' },
                { key: 'line', label: 'Line', width: '6rem' },
                { key: 'change', label: 'Change' },
                { key: 'source', label: 'Source' }
              ]} />
            </>
          ) : (
            <EmptyState icon={ScrollText} title="No line events yet" body="Connect a USB-UART adapter. Switch flips, sequence steps, input line changes and catcher results are listed here with their time." />
          )}
        </Zone>
      )}
    </ProductShell>
  );
}
