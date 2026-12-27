import React, { useState, useRef, useEffect } from 'react';
import {
  Terminal as TerminalIcon, Binary, Radar, Zap, FlaskConical, PlugZap, Unplug, Keyboard, List,
} from 'lucide-react';
import { useSerial } from '../../context/SerialContext';
import StreamConsole, { LineEndSelect } from '../StreamConsole';
import FrameInjector from '../FrameInjector';
import TerminalEmulator from '../TerminalEmulator';
import HexPane from '../terminal/HexPane';
import HunterPane from '../terminal/HunterPane';
import StatusBar from '../terminal/StatusBar';
import { BTN, BTN_ON, BTN_OFF, FIELD, LABEL, SEGMENT, segment } from '../terminal/styles';
import { ProductShell, ToolbarButton, SplitPane, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { CANDIDATE_BAUD_RATES, runBaudHunt } from '../../utils/baudScanner';
import { SAMPLE_ENTRIES, SAMPLE_BYTES, SAMPLE_STATS, SAMPLE_SIGNALS, SAMPLE_HUNT } from '../../data/samples/terminalSample';

export const BAUD_RATES = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600, 1000000, 1500000, 2000000];
const SAMPLE_REASON = 'Sample log: nothing is sent to hardware.';

/** "8N1" style framing label. */
export const framing = (c = {}) => `${c.dataBits ?? 8}${String(c.parity ?? 'none').charAt(0).toUpperCase()}${c.stopBits ?? 1}`;

/** Line settings are stored while offline and applied by reopening the port while connected. */
export async function applyLineSettings({ isConnected, serialConfig, setBaudRate, setSerialConfig, reconfigureActivePort }, change) {
  if (isConnected) await reconfigureActivePort(change);
  else if (change.baudRate !== undefined) setBaudRate(change.baudRate);
  else setSerialConfig({ ...serialConfig, ...change });
}

const PANES = [['hex', 'Hex Stream', Binary], ['hunter', 'Baud Hunter', Radar], ['injector', 'Protocol Injector', Zap]];

export default function TerminalTab({ initialSample = false }) {
  const serial = useSerial();
  const {
    isConnected, isConnecting, entries, hexByteStream, sendString, sendRawBytes, addLog, clearLogs,
    clearHexStream, baudRate, serialConfig, setBaudRate, setSerialConfig, runBaudScan, reconfigureActivePort,
    subscribeRx, activeBoardId, transportType, stats, hardwareSignals, connect, disconnect,
  } = serial;

  const [pane, setPane] = useState('hex'); // 'hex' | 'hunter' | 'injector' | 'none'
  const [lineEnding, setLineEnding] = useState('\r\n');
  const [sample, setSample] = useState(initialSample);
  const [sampleLog, setSampleLog] = useState(SAMPLE_ENTRIES);
  const [sampleBytes, setSampleBytes] = useState(SAMPLE_BYTES);
  const [portMsg, setPortMsg] = useState('');

  const [hunterResults, setHunterResults] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [currentBaudTesting, setCurrentBaudTesting] = useState(null);
  const [probeMode, setProbeMode] = useState('active');
  const [hunterMsg, setHunterMsg] = useState('');
  const huntAbortRef = useRef(null);

  // 'log' = StreamConsole; 'interactive' = keystroke passthrough terminal. The
  // emulator is mounted the first time it is opened and then kept (hidden) so
  // switching modes never drops received data.
  const [termMode, setTermMode] = useState('log');
  const [emulatorOpened, setEmulatorOpened] = useState(false);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const getBacklog = () => entriesRef.current.filter((e) => e.type === 'rx' && e.rawBytes).map((e) => e.rawBytes);

  // Sample data never mixes with a live port.
  useEffect(() => { if (isConnected) setSample(false); }, [isConnected]);
  const sampleOn = sample && !isConnected;
  const mode = sampleOn ? 'log' : termMode;

  const startSample = () => {
    setSampleLog(SAMPLE_ENTRIES);
    setSampleBytes(SAMPLE_BYTES);
    setSample(true);
  };

  const stopBaudHunt = () => { if (huntAbortRef.current) huntAbortRef.current.aborted = true; };
  // Leaving the tool mid-scan aborts it; runBaudHunt then restores the original
  // baud rate and the console read loop.
  useEffect(() => () => { if (huntAbortRef.current) huntAbortRef.current.aborted = true; }, []);

  const startBaudHunt = async () => {
    if (!isConnected) {
      setHunterMsg('Connect to a serial port first to run the Baud Rate Hunter.');
      return;
    }
    const originalBaud = baudRate;
    const ctl = { aborted: false };
    huntAbortRef.current = ctl;
    setHunterMsg('');
    setIsScanning(true);
    setHunterResults([]);
    addLog(`[BAUD HUNTER] Starting automated scan across ${CANDIDATE_BAUD_RATES.length} candidate baud rates...`, 'sys');

    const { aborted, restoreError } = await runBaudHunt({
      candidates: CANDIDATE_BAUD_RATES,
      signal: ctl,
      scan: (baud) => runBaudScan(baud, probeMode === 'active'),
      restore: () => reconfigureActivePort({ baudRate: originalBaud }),
      onProgress: (baud) => setCurrentBaudTesting(baud),
      onResult: (_entry, all) => setHunterResults(all),
      onError: (baud, err) => console.error(`Baud scan error at ${baud}:`, err),
    });

    huntAbortRef.current = null;
    setIsScanning(false);
    setCurrentBaudTesting(null);
    if (restoreError) {
      setHunterMsg(`Scan ended but the original ${originalBaud} bps could not be restored: ${restoreError.message}. Reconnect the port.`);
    } else {
      setHunterMsg(aborted ? `Scan stopped. Restored ${originalBaud} bps.` : `Scan complete. Restored ${originalBaud} bps.`);
    }
    addLog(aborted ? '[BAUD HUNTER] Scan aborted.' : '[BAUD HUNTER] Scan cycle complete.', 'sys');
  };

  const applyLine = async (change) => {
    setPortMsg('');
    try { await applyLineSettings(serial, change); } catch (err) { setPortMsg(`Could not reopen the port: ${err.message}. Disconnect and connect again.`); }
  };

  const isBle = transportType === 'ble';
  const lineLocked = sampleOn || isScanning || (isConnected && isBle);
  const lineReason = sampleOn ? SAMPLE_REASON : isScanning ? 'A baud scan is running.' : isConnected && isBle ? 'A Bluetooth link has no line settings.' : '';

  const shownBaud = sampleOn ? 115200 : baudRate;
  const shownFraming = sampleOn ? '8N1' : framing(serialConfig);
  const status = sampleOn ? { state: 'idle', label: 'SAMPLE' }
    : isScanning ? { state: 'busy', label: `Scanning ${currentBaudTesting || ''}` }
      : isConnecting ? { state: 'busy', label: 'Connecting' }
        : isConnected ? { state: 'ready', label: `Connected ${baudRate} ${framing(serialConfig)}` }
          : { state: 'offline', label: 'Offline' };

  const actions = (
    <>
      {sampleOn ? (
        <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={() => setSample(false)} />
      ) : (
        <ToolbarButton icon={FlaskConical} label="Replay sample log" onClick={startSample} disabled={isConnected} title={isConnected ? 'Disconnect the port first' : 'Show a canned boot log'} />
      )}
      {isConnected ? (
        <ToolbarButton icon={Unplug} label="Disconnect port" onClick={() => disconnect()} />
      ) : !sampleOn && (
        <ToolbarButton variant="primary" icon={PlugZap} label="Connect port" onClick={() => connect()} disabled={isConnecting} />
      )}
    </>
  );

  const select = (label, value, options, onChange, title) => (
    <label className="flex items-center gap-1" title={title}>
      <span className={LABEL}>{label}</span>
      <select aria-label={label} value={value} disabled={lineLocked} onChange={(e) => onChange(e.target.value)} className={FIELD}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" role="toolbar" aria-label="Serial settings" title={lineReason || undefined}>
      {select('Baud', shownBaud, BAUD_RATES.map((b) => [b, b]), (v) => applyLine({ baudRate: Number(v) }))}
      {select('Data', sampleOn ? 8 : serialConfig.dataBits, [[8, '8'], [7, '7']], (v) => applyLine({ dataBits: Number(v) }))}
      {select('Parity', sampleOn ? 'none' : serialConfig.parity, [['none', 'None'], ['even', 'Even'], ['odd', 'Odd']], (v) => applyLine({ parity: v }))}
      {select('Stop', sampleOn ? 1 : serialConfig.stopBits, [[1, '1'], [2, '2']], (v) => applyLine({ stopBits: Number(v) }))}
      <label className="flex items-center gap-1" title={isConnected ? 'Disconnect to change flow control' : undefined}>
        <span className={LABEL}>Flow</span>
        <select aria-label="Flow" value={serialConfig.flowControl} disabled={lineLocked || isConnected} onChange={(e) => applyLine({ flowControl: e.target.value })} className={FIELD}>
          <option value="none">None</option>
          <option value="hardware">RTS/CTS</option>
        </select>
      </label>
      <label className="flex items-center gap-1">
        <span className={LABEL}>TX end</span>
        <LineEndSelect value={lineEnding} onChange={setLineEnding} />
      </label>
      <div role="group" aria-label="Terminal mode" className={`${SEGMENT} ml-auto`}>
        <button type="button" onClick={() => setTermMode('log')} aria-pressed={mode === 'log'} className={`${segment(mode === 'log')} flex items-center gap-1`}><List className="h-3 w-3" />Log view</button>
        <button type="button" onClick={() => { setTermMode('interactive'); setEmulatorOpened(true); }} disabled={sampleOn} title={sampleOn ? SAMPLE_REASON : 'Type straight into the device'} aria-pressed={mode === 'interactive'} className={`${segment(mode === 'interactive')} flex items-center gap-1 disabled:opacity-40`}><Keyboard className="h-3 w-3" />Interactive</button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {PANES.map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setPane(pane === id ? 'none' : id)} aria-pressed={pane === id} className={`${BTN} ${pane === id ? BTN_ON : BTN_OFF}`}>
            <Icon className="h-3.5 w-3.5" />{label}
          </button>
        ))}
      </div>
    </div>
  );

  const emptyState = (
    <EmptyState
      icon={TerminalIcon}
      title={isConnected ? 'Listening' : 'No serial data yet'}
      body={isConnected
        ? 'The port is open. Anything the device prints appears here. Press its reset button to see the boot messages.'
        : 'Plug in a board or USB-UART adapter, choose the baud rate above and press Connect port. Or replay a sample log to look around first.'}
      action={!isConnected && <button type="button" onClick={startSample} className={`${BTN} ${BTN_ON}`}><FlaskConical className="h-3.5 w-3.5" />Load sample log</button>}
    />
  );

  const main = (
    <>
      <div className={mode === 'log' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
        <StreamConsole
          entries={sampleOn ? sampleLog : entries}
          onSend={(text, ending) => sendString(text, ending)}
          onClear={sampleOn ? () => setSampleLog([]) : clearLogs}
          isConnected={isConnected}
          boardId={activeBoardId}
          subscribeRx={subscribeRx}
          onSendRaw={sendRawBytes}
          onSys={addLog}
          lineEnding={lineEnding}
          onLineEndingChange={setLineEnding}
          disabledReason={sampleOn ? SAMPLE_REASON : ''}
          emptyState={emptyState}
        />
      </div>
      {emulatorOpened && (
        <TerminalEmulator
          visible={mode === 'interactive'}
          subscribeRx={subscribeRx}
          boardId={activeBoardId}
          sendRawBytes={sendRawBytes}
          isConnected={isConnected}
          getBacklog={getBacklog}
        />
      )}
    </>
  );

  const side = pane === 'hex' ? (
    <HexPane byteStream={sampleOn ? sampleBytes : hexByteStream} onClear={sampleOn ? () => setSampleBytes([]) : clearHexStream} />
  ) : pane === 'hunter' ? (
    <HunterPane
      results={sampleOn ? SAMPLE_HUNT : hunterResults}
      scanning={isScanning}
      testing={currentBaudTesting}
      probeMode={probeMode}
      onToggleProbe={() => setProbeMode(probeMode === 'active' ? 'passive' : 'active')}
      onRun={startBaudHunt}
      onStop={stopBaudHunt}
      onApply={(baud) => applyLine({ baudRate: baud })}
      currentBaud={shownBaud}
      message={sampleOn ? 'Sample results, not a scan of a port.' : hunterMsg}
      disabledReason={sampleOn ? SAMPLE_REASON : !isConnected ? 'Connect a port to scan.' : ''}
    />
  ) : pane === 'injector' ? (
    <FrameInjector
      isConnected={isConnected}
      disabledReason={sampleOn ? SAMPLE_REASON : ''}
      onSendRawBytes={sendRawBytes}
      onLogMessage={addLog}
    />
  ) : null;

  return (
    <ProductShell
      title="Terminal & Console"
      subtitle="Serial monitor, capture and frame sender"
      icon={TerminalIcon}
      accent="emerald"
      surface="scanline"
      brand="TTY-1"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <StatusBar
          sample={sampleOn}
          isConnected={isConnected}
          stats={sampleOn ? SAMPLE_STATS : stats}
          signals={sampleOn ? SAMPLE_SIGNALS : hardwareSignals}
          summary={`${shownBaud} ${shownFraming}${transportType !== 'serial' && !sampleOn ? ` ${transportType}` : ''}`}
          onToggleSignal={serial.toggleSignal}
          onBreak={serial.assertBreak}
          onResetCounters={serial.resetStats}
          signalsAvailable={isConnected && !isBle}
        />
      )}
    >
      {sampleOn && <DemoBanner className="shrink-0 !p-1.5">Invented boot log and command session. No port is open; nothing can be sent.</DemoBanner>}
      {portMsg && <p role="alert" className="shrink-0 text-xs text-rose-300">{portMsg}</p>}
      {side ? (
        <SplitPane initial={0.66} min={300} left={main} right={side} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">{main}</div>
      )}
    </ProductShell>
  );
}
