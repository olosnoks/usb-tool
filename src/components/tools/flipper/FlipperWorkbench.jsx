// Flipper Zero Suite: a device companion app for a Flipper Zero over Web Serial.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cable, FlaskConical, FolderTree, Info, Monitor, RefreshCw, Terminal, Unplug, Usb, Zap } from 'lucide-react';
import { EmptyState, ProductShell, Toolbar, ToolbarButton } from '../../common/product';
import { DemoBanner } from '../../common/DemoNotice';
import { getFlipperDriver } from '../../../utils/flipperDriver';
import { drawScreen, downloadScreenshot } from '../../../utils/flipperScreen';
import { saveBytes } from '../../../utils/flipperFiles';
import { useSerial } from '../../../context/SerialContext';
import { identifyUsbChip } from '../../../utils/usbDatabase';
import { confirmAction } from '../../../utils/sessionLog';
import {
  SAMPLE_LOG, SAMPLE_SCREEN, SAMPLE_STATE, sampleList, sampleRead, sampleStamp,
} from '../../../data/samples/flipperSample';
import DeviceView from './views/DeviceView';
import ScreenView from './views/ScreenView';
import FilesView from './views/FilesView';
import CliView from './views/CliView';
import InfoView from './views/InfoView';

const TABS = [
  ['device', 'Device', Monitor],
  ['files', 'Files', FolderTree],
  ['cli', 'CLI', Terminal],
  ['info', 'Firmware & info', Info],
];
const SAMPLE_REASON = 'Disabled while the sample device is shown';

const sampleFs = {
  list: async (path) => sampleList(path),
  read: async (path) => sampleRead(path),
  stamp: async (path) => sampleStamp(path),
};

/** What the file manager starts with in sample mode, so it is filled at once. */
function sampleStart(file) {
  const cwd = file ? file.slice(0, file.lastIndexOf('/')) : '/ext';
  const paths = [...new Set(['/ext', cwd])];
  const dirs = Object.fromEntries(paths.map((p) => [p, sampleList(p)]));
  const selected = file ? dirs[cwd].find((i) => i.path === file) : null;
  const stamps = Object.fromEntries(paths.flatMap((p) => dirs[p]).filter((i) => !i.isDir).map((i) => [i.path, sampleStamp(i.path)]));
  return { cwd, dirs, open: paths, selected, bytes: selected ? sampleRead(file) : null, stamps };
}

export default function FlipperWorkbench({ initialSample = false, initialTab = 'device', initialFile = null }) {
  const serialCtx = useSerial();
  const driver = useMemo(() => getFlipperDriver(), []);
  const [state, setState] = useState(() => ({ ...driver.state, isConnected: driver.isConnected }));
  const [sample, setSample] = useState(initialSample);
  const [tab, setTab] = useState(initialTab);
  const [ports, setPorts] = useState([]);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState(null);
  const [lost, setLost] = useState(false);
  const [logs, setLogs] = useState(() => [...(driver.cliLogs || [])].slice(-500));
  const [frame, setFrame] = useState(() => driver.state.screenBuffer || null);
  const [frames, setFrames] = useState(0);
  const [transferText, setTransferText] = useState(null);
  const [session, setSession] = useState(0);
  const canvas = useRef(null);
  const count = useRef(0);
  const leaving = useRef(false);
  const connected = state.isConnected && !sample;

  useEffect(() => {
    let was = driver.isConnected;
    driver.onStateChangeCallback = (s) => {
      setState({ ...s });
      if (s.isConnected === was) return;
      was = s.isConnected;
      setFrame(null);
      setFrames(0);
      count.current = 0;
      if (s.isConnected) { setSample(false); setLost(false); setSession((n) => n + 1); } else if (!leaving.current) setLost(true);
      leaving.current = false;
    };
    driver.onLogCallback = (log) => setLogs((prev) => [...prev.slice(-499), log]);
    // Frames arrive many times a second: paint the canvas directly and only
    // re-render for the first one and the counter.
    driver.onScreenUpdateCallback = (buffer, orientation = 0) => {
      count.current += 1;
      if (count.current === 1 || !drawScreen(canvas.current, buffer, orientation)) setFrame(buffer);
      if (count.current % 15 === 0 || count.current === 1) setFrames(count.current);
    };
    setState({ ...driver.state, isConnected: driver.isConnected });
    return () => {
      driver.onStateChangeCallback = null;
      driver.onLogCallback = null;
      driver.onScreenUpdateCallback = null;
      // Leaving the tool keeps the connection but stops the frame traffic.
      if (driver.isScreenStreaming) driver.stopScreenStream();
    };
  }, [driver]);

  useEffect(() => {
    if (!connected) return;
    if (tab === 'device') driver.startScreenStream();
    else if (driver.isScreenStreaming) driver.stopScreenStream();
  }, [connected, tab, driver]);

  const scanPorts = useCallback(async () => {
    if (!navigator.serial?.getPorts) return;
    try {
      const list = await navigator.serial.getPorts();
      setPorts(list.map((port, i) => {
        const info = port.getInfo?.() || {};
        const flipper = info.usbVendorId === 0x0483;
        const chip = identifyUsbChip(info.usbVendorId, info.usbProductId);
        const known = chip.name !== 'Generic / Unknown UART Bridge';
        return { port, info, flipper, label: flipper ? 'Flipper Zero USB serial' : known ? chip.name : `Serial port ${i + 1}` };
      }));
    } catch (e) {
      console.warn('Error reading Web Serial ports:', e);
    }
  }, []);

  useEffect(() => {
    scanPorts();
    if (!navigator.serial?.addEventListener) return undefined;
    const plugged = () => { scanPorts(); driver.log('USB device plugged in.', 'info'); };
    const unplugged = () => { scanPorts(); driver.log('USB device unplugged.', 'warning'); };
    navigator.serial.addEventListener('connect', plugged);
    navigator.serial.addEventListener('disconnect', unplugged);
    return () => {
      navigator.serial.removeEventListener('connect', plugged);
      navigator.serial.removeEventListener('disconnect', unplugged);
    };
  }, [scanPorts, driver]);

  const attempt = async (work) => {
    setError(null);
    setLost(false);
    setConnecting(true);
    try {
      await work();
      await scanPorts();
    } catch (err) {
      setError(err.message);
    } finally {
      setConnecting(false);
    }
  };

  const releaseHeaderPort = async () => {
    if (!serialCtx?.isConnected) return;
    driver.log('Releasing the port held by the header...', 'warning');
    await serialCtx.disconnect();
    await new Promise((r) => setTimeout(r, 200));
  };

  const connect = (noFilter) => attempt(async () => { await releaseHeaderPort(); await driver.connectHardware({ noFilter }); });
  const connectTo = (port) => attempt(async () => { await releaseHeaderPort(); await driver.connectPort(port); });
  const takeOver = () => attempt(async () => {
    const port = serialCtx.port;
    await releaseHeaderPort();
    if (port) await driver.connectPort(port);
    else await driver.connectHardware({ noFilter: true });
  });

  const disconnect = () => { leaving.current = true; driver.disconnect(); };

  const fs = useMemo(() => (sample ? sampleFs : {
    list: (path) => driver.listDirectoryStrict(path),
    read: async (path) => {
      if (!driver.isConnected) throw new Error('The Flipper is not connected.');
      return driver.readRealFileBytes(path);
    },
    stamp: (path) => driver.getFileTimestamp(path),
    write: (path, data) => driver.writeRealFile(path, data),
    mkdir: (path) => driver.createRealDirectory(path),
    remove: (path) => driver.removeRealFile(path),
    rename: (from, to) => driver.renameRealFile(from, to),
  }), [sample, driver]);

  const view = sample ? SAMPLE_STATE : state;
  const live = connected || sample;
  const reason = sample ? SAMPLE_REASON : undefined;
  const shownLogs = sample ? SAMPLE_LOG : logs;
  const shownFrame = sample ? SAMPLE_SCREEN : (frame && driver.state.screenBuffer) || frame;

  const status = sample ? { state: 'idle', label: 'SAMPLE' }
    : connecting ? { state: 'busy', label: 'Connecting' }
    : transferText ? { state: 'busy', label: 'Transferring' }
    : connected ? { state: 'ready', label: 'Connected' }
    : error ? { state: 'error', label: 'Connection failed' }
    : { state: 'offline', label: lost ? 'Link lost' : 'No device' };

  const screenshot = (scale) => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const name = sample ? 'flipper-SAMPLE-screen.png' : `flipper-screen-${stamp}.png`;
    if (downloadScreenshot(shownFrame, sample ? 0 : state.screenOrientation || 0, scale, name) && !sample) {
      driver.log(`[Screen] Saved ${name}`, 'success');
    }
  };

  const exportInfo = () => saveBytes(
    sample ? 'flipper-SAMPLE-info.json' : 'flipper-device-info.json',
    JSON.stringify({ ...(sample ? { sample: true } : {}), properties: view.properties }, null, 2),
    'application/json',
  );

  const saveLog = () => saveBytes(
    sample ? 'flipper-SAMPLE-console.txt' : 'flipper-console.txt',
    shownLogs.map((l) => `${l.timestamp}  ${l.msg}`).join('\n'),
    'text/plain',
  );

  const reboot = () => {
    if (confirmAction('Restart the Flipper now? The connection will drop.')) driver.reboot();
  };
  const dfu = () => {
    if (confirmAction('Restart the Flipper into DFU (recovery) mode? It stays there, and this tool cannot talk to it, until you restart it with Left + Back.')) driver.dfu();
  };

  const headerActions = connected ? (
    <>
      <ToolbarButton icon={RefreshCw} label="Sync" onClick={() => driver.refreshAllRealData()} title="Read device info, battery and storage again" />
      <ToolbarButton icon={Unplug} label="Disconnect" onClick={disconnect} />
    </>
  ) : (
    <>
      {serialCtx?.isConnected && (
        <ToolbarButton icon={Zap} label="Transfer from header" variant="primary" disabled={connecting} onClick={takeOver} title="Close the header's serial connection and use that port here" />
      )}
      <ToolbarButton icon={Usb} label="Connect Flipper" variant={serialCtx?.isConnected ? 'ghost' : 'primary'} disabled={connecting} onClick={() => connect(true)} title="Choose the Flipper from the browser's serial port list" />
      <ToolbarButton label="Filtered" disabled={connecting} onClick={() => connect(false)} title="Only list ports with a Flipper's USB IDs (0483:5740)" />
      {sample
        ? <ToolbarButton label="Exit sample" onClick={() => setSample(false)} />
        : <ToolbarButton icon={FlaskConical} label="Sample device" disabled={connecting} onClick={() => { setSample(true); setError(null); setLost(false); }} />}
    </>
  );

  return (
    <ProductShell
      title="Flipper Zero Suite"
      subtitle="Screen remote, SD card manager and console over USB"
      icon={Cable}
      accent="orange"
      surface="flat"
      brand="FLIP-LINK"
      status={status}
      actions={headerActions}
      toolbar={live ? (
        <Toolbar>
          {TABS.map(([id, label, Icon]) => <ToolbarButton key={id} icon={Icon} label={label} active={tab === id} onClick={() => setTab(id)} />)}
        </Toolbar>
      ) : undefined}
      footer={(
        <>
          <span>USB serial, VID 0483 PID 5740</span>
          {connected && <span>Protobuf RPC</span>}
          {transferText && <span className="text-amber-300">{transferText}</span>}
          {sample && <span className="text-amber-300">Sample data: downloads and screenshots contain it.</span>}
        </>
      )}
    >
      {sample && (
        <DemoBanner className="shrink-0">This is an invented Flipper with a made-up SD card and a static screen. No hardware is connected.</DemoBanner>
      )}
      {error && !live && (
        <div role="alert" className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200">
          <b>Connection failed: {error}</b>
          <span className="block">Close the desktop qFlipper app and any serial monitor that may hold the port, then try again.</span>
        </div>
      )}
      {lost && !live && (
        <div role="alert" className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">
          The Flipper disconnected (unplugged or restarted). Any transfer in progress was not completed: check that file.
        </div>
      )}

      {!live && (
        <EmptyState
          icon={Cable}
          title="Connect a Flipper Zero"
          body={(
            <>
              <p>Plug it in with a USB data cable, unlock it, and close qFlipper. Then press Connect Flipper and pick its serial port.</p>
              <p className="mt-2">Needs Chrome, Edge or Opera on a computer (Web Serial).</p>
              {serialCtx?.isConnected && <p className="mt-2 text-amber-300">The header is holding a serial port. If that is the Flipper, use Transfer from header.</p>}
            </>
          )}
          action={(
            <div className="flex w-full max-w-md flex-col items-stretch gap-2">
              {!serialCtx?.isConnected && ports.map((p, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-left">
                  <span className="text-slate-100">
                    <b>{p.label}</b>
                    {p.info.usbVendorId !== undefined && <span className="ml-2 text-slate-300">{p.info.usbVendorId.toString(16).padStart(4, '0')}:{(p.info.usbProductId || 0).toString(16).padStart(4, '0')}</span>}
                  </span>
                  <ToolbarButton icon={Usb} label="Connect this port" disabled={connecting} onClick={() => connectTo(p.port)} />
                </div>
              ))}
              <span className="self-center">
                <ToolbarButton icon={FlaskConical} label="Explore the sample device" onClick={() => setSample(true)} />
              </span>
            </div>
          )}
        />
      )}

      {live && tab === 'device' && (
        <DeviceView
          state={view}
          reason={reason}
          onAlert={() => driver.testVibration()}
          screen={(
            <ScreenView
              canvasRef={canvas}
              frame={shownFrame}
              orientation={sample ? 0 : state.screenOrientation || 0}
              streaming={!sample && driver.isScreenStreaming}
              sample={sample}
              reason={reason}
              frames={frames}
              onKey={(key, type) => driver.sendInput(key, type)}
              onToggleStream={async () => {
                if (driver.isScreenStreaming) await driver.stopScreenStream();
                else await driver.startScreenStream();
                setState({ ...driver.state, isConnected: driver.isConnected });
              }}
              onScreenshot={screenshot}
            />
          )}
        />
      )}
      {live && (
        <FilesView
          key={sample ? 'sample' : session}
          fs={fs}
          active={tab === 'files'}
          reason={reason}
          onBusy={setTransferText}
          initial={sample ? sampleStart(initialFile) : undefined}
        />
      )}
      {live && tab === 'cli' && (
        <CliView
          logs={shownLogs}
          reason={reason || (transferText ? 'Wait for the transfer to finish' : undefined)}
          onSend={(cmd) => driver.executeCommand(cmd).catch((e) => driver.log(e.message, 'error'))}
          onClear={sample ? undefined : () => { driver.cliLogs = []; setLogs([]); }}
          onSave={saveLog}
        />
      )}
      {live && tab === 'info' && (
        <InfoView state={view} sample={sample} reason={reason} onExport={exportInfo} onReboot={reboot} onDfu={dfu} />
      )}
    </ProductShell>
  );
}
