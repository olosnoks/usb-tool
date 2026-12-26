import { useState, useEffect, useRef } from 'react';
import {
  Radio, RadioReceiver, Unplug, Zap, Usb, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, AlertTriangle,
  FlaskConical, ScanLine, BookOpen, MapPin, Terminal as TerminalIcon, ExternalLink
} from 'lucide-react';
import { MayhemPortaPackDriver, FREQMAN_MIN_HZ, FREQMAN_MAX_HZ } from '../../../utils/mayhemDriver';
import { createSampleDriver, SAMPLE_REASON } from '../../../data/samples/mayhemSample';
import { confirmAction } from '../../../utils/sessionLog';
import { ProductShell, Panel, SplitPane, EmptyState, Toolbar, ToolbarButton, ToolbarSeparator } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import TacticalMapDeck from '../TacticalMapDeck';
import ReceiverDeck from '../hackrf/ReceiverDeck';
import FreqmanView from './FreqmanView';
import CliView from './CliView';

// Tabs kept out of the UI until they do something real over USB:
//   - 'ham' (HamRadioDeck): FT8/PSK/RTTY/CW decoders are not implemented.
//   - 'sensors' (SensorHubDeck): rtl_433-style sensor decoding is not implemented.
//   - 'tx' (TxView): there is no transmit path; the old button only ran a timer.
// The components still exist under tools/hackrf and tools/portapack.
export const HIDDEN_TABS = ['ham', 'sensors', 'tx'];

const PAGES = [
  { id: 'receiver', label: 'Built-in Receiver', icon: RadioReceiver },
  { id: 'scanner', label: 'Scanner', icon: ScanLine },
  { id: 'freqman', label: 'FREQMAN', icon: BookOpen },
  { id: 'map', label: 'Tactical Map (ADS-B)', icon: MapPin },
  { id: 'device', label: 'Screen & Console', icon: TerminalIcon }
];

const readState = (d) => ({
  isConnected: d.isConnected, connectionType: d.connectionType, frequency: d.frequency, channelOffsetHz: d.channelOffsetHz,
  amp: d.amp, lnaGain: d.lnaGain, vgaGain: d.vgaGain, agcEnabled: d.agcEnabled, sampleRate: d.sampleRate, capturing: false,
  captureSeq: 0, firmwareVersion: d.firmwareVersion, boardId: d.boardId, boardRev: d.boardRev, rssi: d.rssi
});

/** Subscribe to a driver's state and log. */
function useDriver(driver) {
  const [state, setState] = useState(() => readState(driver));
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    driver.onStateChangeCallback = (s) => setState({ ...s });
    driver.onLogCallback = (log) => setLogs((prev) => [...prev.slice(-100), log]);
    return () => {
      driver.onStateChangeCallback = null;
      driver.onLogCallback = null;
      driver.disconnect();
    };
  }, [driver]);
  return [state, logs];
}

// The built-in (native WebUSB) HackRF / PortaPack receiver, and the frame of the
// whole tool. `extraPages` ({ id, label, icon, lamp, render }) are pages that
// drive the radio themselves (the embedded app, the flasher), so entering one
// releases the receiver's connection. initial* exist for tests and deep links.
export default function NativeReceiver({ extraPages = [], initialPage = 'receiver', initialSample = false }) {
  const [hwDriver] = useState(() => new MayhemPortaPackDriver());
  const [sampleDriver] = useState(createSampleDriver);
  const [hwState, hwLogs] = useDriver(hwDriver);
  const [sampleState, sampleLogs] = useDriver(sampleDriver);
  const [sample, setSample] = useState(initialSample);
  const driver = sample ? sampleDriver : hwDriver;
  const state = sample ? sampleState : hwState;
  const logs = sample ? sampleLogs : hwLogs;

  const [page, setPage] = useState(initialPage);
  const [customFreqInput, setCustomFreqInput] = useState('433.920');
  const [customMod, setCustomMod] = useState('NFM');
  const [customLabel, setCustomLabel] = useState('');
  const [cliInput, setCliInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState(null);
  const [connectDetails, setConnectDetails] = useState([]);
  const [lost, setLost] = useState('');
  const [note, setNote] = useState('');
  const [, setBookTick] = useState(0);
  const tuneRef = useRef(null);
  const [sweeping, setSweeping] = useState(false);
  // Which view the receiver is in; other pages leave it (and a running sweep) alone.
  const deckMode = useRef(initialPage === 'scanner' ? 'sweep' : 'live');
  if (page === 'scanner') deckMode.current = 'sweep';
  if (page === 'receiver') deckMode.current = 'live';
  const connected = !!hwState.connectionType;

  useEffect(() => {
    hwDriver.onLostCallback = (reason) => setLost(reason);
    return () => { hwDriver.onLostCallback = null; };
  }, [hwDriver]);

  // Real screen mirror (serial console `screenframeshort`)
  const [mirrorTick, setMirrorTick] = useState(0);
  const [mirrorLive, setMirrorLive] = useState(false);
  const mirrorBusyRef = useRef(false);
  const isSerialHw = state.connectionType === 'serial';
  const captureMirror = async () => {
    if (mirrorBusyRef.current) return;
    mirrorBusyRef.current = true;
    try { await driver.captureScreen(); setMirrorTick((t) => t + 1); }
    catch (e) { driver.log(`screenframeshort failed: ${e.message}`, 'error'); }
    finally { mirrorBusyRef.current = false; }
  };
  useEffect(() => {
    if (!mirrorLive || !isSerialHw || page !== 'device') return undefined;
    captureMirror();
    const iv = setInterval(captureMirror, 1500);
    return () => clearInterval(iv);
  }, [mirrorLive, isSerialHw, page]);

  const canvasRef = useRef(null);
  const logContainerRef = useRef(null);
  useEffect(() => {
    if (logContainerRef.current) logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [logs, page]);

  // Virtual LCD: mirrors the real PortaPack screen pulled over the serial console.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, 320, 240);
    const f = driver.lastFrame;
    if (state.connectionType === 'serial' && f) {
      const off = document.createElement('canvas');
      off.width = f.width; off.height = f.height;
      off.getContext('2d').putImageData(new ImageData(f.rgba, f.width, f.height), 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, 320, 240);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '12px monospace';
      const msg = state.connectionType === 'serial'
        ? ['Press Refresh or Live to pull', 'the real screen from the PortaPack.']
        : ['Screen mirroring needs the', 'serial console: put the PortaPack', 'in normal mode and click COM Port.'];
      msg.forEach((m, idx) => ctx.fillText(m, 16, 100 + idx * 18));
    }
  }, [state, page, mirrorTick]);

  const connect = async (fn) => {
    setConnectError(null);
    setLost('');
    setNote('');
    setConnecting(true);
    try { await fn(); }
    catch (err) {
      setConnectError(err.message);
      setConnectDetails(hwDriver.logs.filter((l) => l.type === 'warning' || l.type === 'error').slice(-8).map((l) => l.text));
    } finally { setConnecting(false); }
  };

  const extra = extraPages.find((p) => p.id === page);
  const openPage = async (id) => {
    if (extraPages.some((p) => p.id === id) && hwDriver.connectionType) {
      if (hwState.capturing && !confirmAction('A recording is running. Opening this page disconnects the receiver and discards it. Continue?')) return;
      await hwDriver.disconnect();
      setNote('The receiver was disconnected so this page can use the radio.');
    }
    setPage(id);
  };
  const toggleSample = () => {
    setSample((v) => !v);
    setConnectError(null);
    setLost('');
    setNote('');
    if (extra) setPage('receiver');
  };

  // Tune the LO; the deck also switches to the bookmark's demodulator.
  const tuneTo = (hz, mode) => {
    if (tuneRef.current) tuneRef.current(hz, mode);
  };
  const handleTunePreset = (preset) => {
    setPage('receiver');
    tuneTo(preset.freq, ['WFM', 'NFM', 'AM', 'USB', 'LSB'].includes(preset.mod) ? preset.mod : null);
    driver.log(`Tuned preset: ${preset.label} (${preset.mod})`, 'success');
  };
  const handleBookmark = (hz, mod, bw) => {
    const freq = Math.round(hz);
    hwDriver.addFrequency(freq, mod, `${(freq / 1e6).toFixed(4)} MHz${sample ? ' (sample)' : ''}`, bw);
    setBookTick((t) => t + 1);
    setNote(`Bookmarked ${(freq / 1e6).toFixed(4)} MHz ${mod}. Rename or delete it on the FREQMAN page.`);
  };
  const handleAddCustomFreq = () => {
    const mhz = Number(customFreqInput.trim());
    const hz = Math.round(mhz * 1e6);
    if (!(hz >= FREQMAN_MIN_HZ && hz <= FREQMAN_MAX_HZ)) return `"${customFreqInput}" is not a frequency between 1 and 6000 MHz.`;
    hwDriver.addFrequency(hz, customMod, customLabel.trim() || `${mhz.toFixed(4)} MHz`, customMod === 'WFM' ? 200000 : 12500);
    setCustomLabel('');
    return '';
  };
  const handleExportFreqman = () => {
    const blob = new Blob([hwDriver.exportFreqmanTxt()], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'FREQMAN.TXT';
    a.click();
    URL.revokeObjectURL(url);
    hwDriver.log('Exported FREQMAN.TXT for PortaPack MicroSD card.', 'success');
  };
  const handleSendCli = (e) => {
    e.preventDefault();
    if (!cliInput.trim()) return;
    driver.sendCommand(cliInput.trim());
    setCliInput('');
  };

  let lamp;
  if (extra) lamp = extra.lamp;
  else if (sample) lamp = { state: 'idle', label: 'SAMPLE' };
  else if (connecting) lamp = { state: 'busy', label: 'Connecting' };
  else if (hwState.connectionType === 'serial') lamp = { state: 'ready', label: 'Serial console' };
  else if (hwState.connectionType === 'webusb') lamp = hwState.capturing ? { state: 'busy', label: 'Recording' } : sweeping ? { state: 'busy', label: 'Sweeping' } : { state: 'ready', label: 'Receiving' };
  else if (lost) lamp = { state: 'offline', label: 'Device lost' };
  else if (connectError) lamp = { state: 'error', label: 'Connect failed' };
  else lamp = { state: 'offline', label: 'No radio' };

  const deckPage = page === 'receiver' || page === 'scanner';
  const keyBtn = 'rounded border border-slate-700 bg-slate-800 p-2 text-slate-100 hover:border-amber-500/60 active:scale-95 disabled:opacity-40 flex items-center justify-center';
  const keyOff = !isSerialHw;
  const keyWhy = sample ? SAMPLE_REASON : 'Connect the serial console (COM Port) first';
  const pad = (name, label, icon) => (
    <button type="button" onClick={() => driver.pressKey(name)} disabled={keyOff} className={keyBtn} title={keyOff ? keyWhy : label} aria-label={label}>{icon}</button>
  );

  return (
    <ProductShell
      title="PORTAPACK MAYHEM SDR"
      subtitle="HackRF One receiver, scanner and PortaPack remote"
      icon={Radio}
      accent="amber"
      surface="carbon"
      brand="SDR-RX"
      status={lamp}
      actions={!extra && (
        <>
          {!sample && !connected && (
            <>
              <ToolbarButton variant="primary" icon={Zap} label="Connect WebUSB" disabled={connecting} onClick={() => connect(() => hwDriver.connectWebUsb())} title="HackRF mode (WinUSB driver on Windows)" />
              <ToolbarButton icon={Usb} label="COM Port" disabled={connecting} onClick={() => connect(() => hwDriver.connectHardware({ baudRate: 115200, noFilter: true }))} title="PortaPack serial console (normal mode)" />
            </>
          )}
          {!sample && connected && <ToolbarButton icon={Unplug} label="Disconnect" onClick={() => hwDriver.disconnect()} />}
          {!connected && <ToolbarButton variant={sample ? 'primary' : 'ghost'} icon={FlaskConical} label={sample ? 'Exit sample' : 'Sample receiver'} onClick={toggleSample} disabled={connecting} />}
        </>
      )}
      toolbar={(
        <Toolbar>
          {PAGES.map((p) => <ToolbarButton key={p.id} icon={p.icon} label={p.label} active={page === p.id} onClick={() => openPage(p.id)} />)}
          {extraPages.length > 0 && <ToolbarSeparator />}
          {extraPages.map((p) => <ToolbarButton key={p.id} icon={p.icon} label={p.label} active={page === p.id} onClick={() => openPage(p.id)} />)}
        </Toolbar>
      )}
      footer={(
        <>
          <span>Built-in receiver is receive only</span>
          {!sample && connected && <span>{hwState.connectionType === 'serial' ? 'Mayhem serial console (1D50:6018)' : hwState.boardId || 'HackRF'}{hwState.firmwareVersion ? ` · ${hwState.firmwareVersion}` : ''}</span>}
          <a href="https://github.com/RocketGod-git/mayhem-mobile" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-300 underline">
            RocketGod Mayhem Mobile Port <ExternalLink className="h-3 w-3" />
          </a>
        </>
      )}
    >
      {sample && !extra && (
        <DemoBanner className="shrink-0 !py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Sample receiver: made-up carriers, not a measurement. Tuning works; nothing is sent to hardware.</DemoBanner>
      )}
      {(connectError || lost) && !extra && !sample && (
        <div role="alert" className="flex shrink-0 items-start gap-2 rounded-md border border-rose-500/50 bg-rose-500/10 p-2 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-bold">{lost ? `Connection lost: ${lost}.` : `Connection Error: ${connectError}`}</div>
            <div>WebUSB: unplug and replug the HackRF (on a PortaPack, re-enter HackRF mode), close SDR# / SDR++ / hackrf_* tools, then Connect WebUSB again. COM Port: pick the PortaPack's COM port and make sure no terminal has it open.</div>
            {!lost && connectDetails.map((t, i) => <div key={i} className="text-rose-200/80">{t}</div>)}
          </div>
          <button type="button" onClick={() => { setConnectError(null); setLost(''); }} className="text-slate-200" aria-label="Dismiss">✕</button>
        </div>
      )}
      {note && !extra && <div className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200">{note}</div>}

      {/* The receiver stays mounted so the waterfall history, audio and tuning
          survive a visit to another page. */}
      <div className={deckPage ? 'flex flex-col @md:min-h-0 @md:flex-1' : 'hidden'}>
        <ReceiverDeck
          key={sample ? 'sample' : 'hw'}
          driver={driver}
          state={state}
          mode={deckMode.current}
          onSweepingChange={setSweeping}
          onModeChange={(m) => setPage(m === 'sweep' ? 'scanner' : 'receiver')}
          bookmarks={hwDriver.freqList}
          onBookmark={handleBookmark}
          tuneRef={tuneRef}
        />
      </div>

      {page === 'freqman' && (
        <FreqmanView
          customFreqInput={customFreqInput}
          customLabel={customLabel}
          customMod={customMod}
          driver={hwDriver}
          handleAddCustomFreq={handleAddCustomFreq}
          handleExportFreqman={handleExportFreqman}
          handleTunePreset={handleTunePreset}
          setCustomFreqInput={setCustomFreqInput}
          setCustomLabel={setCustomLabel}
          setCustomMod={setCustomMod}
          onFreqmanChange={() => setBookTick((t) => t + 1)}
        />
      )}

      {page === 'map' && (sample ? (
        <EmptyState icon={MapPin} title="No aircraft in sample mode"
          body="The map plots only aircraft decoded from a real 1090 MHz signal, so the sample receiver draws none. Exit the sample, connect a HackRF, tune 1090 MHz and set SPAN to 2 MHz." />
      ) : (
        <div className="min-h-0 shrink-0">
          <TacticalMapDeck centerFreq={state.frequency} onTuneFreq={(hz) => tuneTo(hz)} />
        </div>
      ))}

      {page === 'device' && (
        <SplitPane
          initial={0.45}
          min={300}
          left={(
            <Panel title="PortaPack screen" icon={TerminalIcon} className="shrink-0" actions={(
              <>
                <ToolbarButton label="Refresh" onClick={captureMirror} disabled={!isSerialHw} title={isSerialHw ? 'Pull one frame' : keyWhy} />
                <ToolbarButton label="Live" active={mirrorLive} onClick={() => setMirrorLive((v) => !v)} disabled={!isSerialHw} title={isSerialHw ? 'Pull a frame every 1.5 s' : keyWhy} />
              </>
            )}>
              <div className="flex flex-col items-center gap-3">
                <canvas
                  ref={canvasRef}
                  width={320}
                  height={240}
                  className={`w-full max-w-[320px] rounded-md border-4 border-slate-700 ${isSerialHw ? 'cursor-pointer' : ''}`}
                  title={isSerialHw ? 'Click to touch the real screen' : keyWhy}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const f = driver.lastFrame;
                    if (!isSerialHw || !f) return;
                    const x = Math.floor(((e.clientX - rect.left) / rect.width) * f.width);
                    const y = Math.floor(((e.clientY - rect.top) / rect.height) * f.height);
                    driver.sendTouch(x, y).then(() => captureMirror()).catch((err) => driver.log(`touch failed: ${err.message}`, 'error'));
                  }}
                />
                <div className="flex flex-wrap items-center justify-center gap-6 text-xs">
                  <div className="grid w-32 grid-cols-3 gap-1">
                    <span />{pad('up', 'D-Pad Up', <ChevronUp className="h-4 w-4" />)}<span />
                    {pad('left', 'D-Pad Left', <ChevronLeft className="h-4 w-4" />)}
                    {pad('select', 'Center Select', 'SEL')}
                    {pad('right', 'D-Pad Right', <ChevronRight className="h-4 w-4" />)}
                    <span />{pad('down', 'D-Pad Down', <ChevronDown className="h-4 w-4" />)}<span />
                  </div>
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="text-slate-300">Rotary wheel</span>
                    <div className="flex gap-1.5">{pad('step_down', 'Rotate left', '⟲')}{pad('step_up', 'Rotate right', '⟳')}</div>
                    <div className="flex gap-1.5">
                      {pad('back', 'Back (left)', 'BACK')}
                      <button type="button" disabled={keyOff} className={keyBtn} title={keyOff ? keyWhy : 'Reboot into LPC43xx DFU mode'}
                        onClick={() => { if (confirmAction('Reboot the PortaPack into DFU mode? The screen and console stop until it is power-cycled.')) driver.sendCommand('dfu'); }}>
                        DFU
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          )}
          right={(
            <Panel title="Console & Log" icon={TerminalIcon} className="min-h-0 flex-1">
              <div className="flex h-full min-h-0 flex-col">
                <CliView cliInput={cliInput} driver={driver} handleSendCli={handleSendCli} logContainerRef={logContainerRef} logs={logs} setCliInput={setCliInput} />
              </div>
            </Panel>
          )}
        />
      )}

      {extra && extra.render({ note })}
    </ProductShell>
  );
}
