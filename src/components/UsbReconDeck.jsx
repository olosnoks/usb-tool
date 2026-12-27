import React, { useState, useEffect, useRef } from 'react';
import { Usb, Zap, Search, ShieldAlert, AlertTriangle, Terminal, Play, Square, Download, Trash2, FlaskConical, Send, Lock, Cpu, BookOpen } from 'lucide-react';
import { identifyUsbChip } from '../utils/usbDatabase';
import {
  endpointKey,
  endpointAddress,
  describeEndpointOption,
  dfuDetach,
  sendHexToEndpoint,
  readFromEndpoint,
  releaseDevice,
  formatUsbVersion
} from '../utils/usbRecon';
import { lampStatus, isSameDevice, summaryFromRaw } from '../utils/usbInspectorTree';
import { sampleRaw, SAMPLE_TRAFFIC } from '../data/samples/usb-inspectorSample';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, SplitPane, EmptyState, DataTable } from './common/product';
import { DemoBanner } from './common/DemoNotice';
import { Pane } from './tools/UsbInspectorViews';

const epAddr = (ep) => `0x${endpointAddress(ep).toString(16).padStart(2, '0')}`;

// What the raw console shows while the sample device is loaded.
function sampleView() {
  const info = summaryFromRaw(sampleRaw());
  const interfaces = info.configurations[0].interfaces.map((i) => {
    const alt = i.alternates[0];
    return {
      interfaceNumber: i.number, interfaceClass: alt.class, detail: alt.detail,
      endpoints: alt.endpoints.map((e) => ({ endpointNumber: e.number, direction: e.direction.toLowerCase(), type: e.type.toLowerCase(), packetSize: e.packetSize }))
    };
  });
  return {
    interfaces,
    deviceInfo: {
      vidHex: '0x1209', pidHex: '0x0001', productName: info.productName, manufacturerName: info.manufacturerName,
      serialNumber: info.serialNumber, usbVersion: info.usbVersion, intel: identifyUsbChip(0x1209, 0x0001)
    }
  };
}

const KNOCKS = [
  { id: '1200', name: '1200-Baud CDC Knock', target: 'RP2040 / ARDUINO / SAMD', needs: 'serial', run: 'PULSE 1200-BAUD KNOCK', what: 'Sets 1200 baud, toggles DTR twice, then restores your baud rate. Boards that watch for the 1200-baud touch (Pico BOOTSEL, Arduino Leonardo, SAMD21) reboot into their bootloader.' },
  { id: 'esp32', name: 'ESP32 Boot Strapping', target: 'ESP32 / ESP8266', needs: 'serial', run: 'EXECUTE ESP32 STRAPPING', what: 'Toggles RTS (EN) and DTR (GPIO0) in the order of the usual auto-reset circuit, so the chip comes up in ROM download mode. The toggles start from the current line state.' },
  { id: 'dfu', name: 'USB DFU Detach', target: 'DFU runtime firmware', needs: 'usb', run: 'SEND DFU_DETACH REQUEST', what: 'Sends the class request DFU_DETACH to the DFU interface (class FE, subclass 01) of the device open in the raw console. Nothing is sent if the device has no such interface.' },
  { id: 'uboot', name: 'Autoboot Abort Storm', target: 'U-BOOT / ROUTERS', needs: 'serial', run: 'FIRE AUTOBOOT ABORT STORM', what: 'Sends Space, Ctrl+C and Enter about 26 times at 40 ms intervals. Power-cycle the target while it runs to stop the autoboot countdown.' },
  { id: 'reboot', name: 'Reboot Strings Storm', target: 'LINUX / FASTBOOT / AT', needs: 'serial', run: 'TRANSMIT REBOOT STRINGS', what: 'Sends eight reboot commands 80 ms apart: reboot bootloader, reboot edl, reboot fastboot, machine.bootloader(), sys bootloader, boot, B, AT+REBOOT.' }
];

const GUIDE = [
  { id: 'step1', title: 'STEP 1: LIPO BATTERY CAUTION', body: ['Smart vapes contain a 3.7V Lithium-Polymer pouch cell (typically 500mAh - 850mAh). Never puncture or short the cell.', 'When opening the casing, safely desolder the battery negative wire before probing logic lines to prevent accidental shorts.'] },
  { id: 'step2', title: 'STEP 2: FINDING GND & 3.3V POWER', body: ['GND: put your multimeter in continuity mode. The metal shell of the USB-C port is normally connected to PCB GND.', 'VBUS (5V): pin A4/B4 on USB-C goes to a LiPo charging chip (TP4056 or LP4056).', '3.3V rail: the microcontroller runs on 3.3V. Check the output pin of the 3-pin LDO regulator on the board.'] },
  { id: 'step3', title: 'STEP 3: LOCATING UART TX / RX PADS', body: ['Many smart vape PCBs have 3 to 5 unpopulated round test pads near the microcontroller.', 'A TX pin rests at logic high (+3.3V) when idle.', 'Connect your USB-to-UART bridge GND to the board GND, and RX to the suspected pad.', 'Common baud rates: 115200 or 9600.'] },
  { id: 'step4', title: 'STEP 4: SWD PROGRAMMING (DOOM ON A VAPE)', body: ['To dump the flash or upload your own game or screen animation, look for two pads labelled DIO (SWDIO) and CLK (SWCLK).', 'Puya PY32 chips can be flashed with an ST-LINK or a CMSIS-DAP debugger.', 'WCH CH32V chips use single-wire SDI (WCH-Link).'] }
];

export default function UsbReconDeck({
  isConnected = false,
  onSendRawBytes,
  onSendString,
  onToggleSignal,
  onBaudRateChange,
  currentBaudRate = 115200,
  onLogMessage,
  boards = [],
  activeBoardId = 'board-1',
  onSelectBoard,
  viewSwitch,
  section,
  sample: sampleProp,
  onSampleChange,
  handoff,
  initialSample = false
}) {
  // WebUSB Interrogated Device State
  const [usbDevice, setUsbDevice] = useState(null);
  const [liveInfo, setDeviceInfo] = useState(null);
  const [liveInterfaces, setInterfaces] = useState([]);
  const [liveSelectedInterface, setSelectedInterface] = useState(null);
  const [claimedInterfaces, setClaimedInterfaces] = useState({});
  const [liveSelectedEndpoint, setSelectedEndpoint] = useState(null);

  // Raw Endpoint Communication State
  const [outPayload, setOutPayload] = useState('41 54 0D 0A'); // "AT\r\n" in hex
  const [liveLog, setInTransferLog] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const listenLoopRef = useRef(false);
  const deviceRef = useRef(null);
  const claimedRef = useRef(new Set());
  const stormRef = useRef(null);
  const [unplugged, setUnplugged] = useState(false);
  const [errored, setErrored] = useState(false);

  const [ownSample, setOwnSample] = useState(initialSample);
  const sample = sampleProp ?? ownSample;
  const setSample = onSampleChange || setOwnSample;
  const [sampleEndpoint, setSampleEndpoint] = useState({ iface: 1, key: 'in:1' });

  // Active view: 'interrogate' | 'forcer' | 'guide'
  const [ownTab, setActiveTab] = useState('interrogate');
  const activeTab = section || ownTab;
  const [knockId, setKnockId] = useState('1200');
  const [guideId, setGuideId] = useState('step1');

  // Bootloader forcer running states
  const [forcerStatus, setForcerStatus] = useState('');
  const [isExecutingForcer, setIsExecutingForcer] = useState(false);

  // Stop the listener and release every claimed interface (used on unmount and before a new device).
  const releaseAll = async () => {
    listenLoopRef.current = false;
    const dev = deviceRef.current;
    const claimed = [...claimedRef.current];
    claimedRef.current = new Set();
    deviceRef.current = null;
    if (!dev) return;
    await releaseDevice(dev, claimed);
  };

  useEffect(() => () => { releaseAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Request & Interrogate ANY USB Device (Zero filters)
  const handleInterrogateAnyUsb = async () => {
    if (!navigator.usb) {
      setForcerStatus('WebUSB is not supported in this browser. Use Chrome, Edge, or Opera.');
      onLogMessage?.('[USB ERROR] WebUSB is not supported in this browser.', 'err');
      return;
    }

    try {
      setForcerStatus('Requesting USB device access from user...');
      // Empty filters array allows selecting ANY connected USB device
      const device = await navigator.usb.requestDevice({ filters: [] });
      await adopt(device);
    } catch (err) {
      if (err.name !== 'NotFoundError') fail('USB Interrogation error', err);
    }
  };

  // Open a device (picked here, or handed over from the descriptor tree).
  const adopt = async (device) => {
    try {
      await releaseAll();
      setClaimedInterfaces({});
      setInTransferLog([]);
      setIsListening(false);
      setUnplugged(false);
      setErrored(false);
      await device.open();
      deviceRef.current = device;
      
      // Try to select configuration 1
      if (device.configuration === null) {
        try {
          await device.selectConfiguration(1);
        } catch {
          // Some devices have only configuration 0 or non-standard configs
        }
      }

      setUsbDevice(device);
      const vid = device.vendorId;
      const pid = device.productId;
      const intel = identifyUsbChip(vid, pid);

      const parsedInterfaces = [];
      if (device.configuration && device.configuration.interfaces) {
        device.configuration.interfaces.forEach((iface) => {
          const alt = iface.alternates[0];
          parsedInterfaces.push({
            interfaceNumber: iface.interfaceNumber,
            interfaceClass: alt?.interfaceClass,
            interfaceSubclass: alt?.interfaceSubclass,
            interfaceProtocol: alt?.interfaceProtocol,
            interfaceName: alt?.interfaceName || `Interface #${iface.interfaceNumber}`,
            endpoints: (alt?.endpoints || []).map((ep) => ({
              endpointNumber: ep.endpointNumber,
              direction: ep.direction, // 'in' or 'out'
              type: ep.type, // 'bulk', 'interrupt', 'isochronous'
              packetSize: ep.packetSize
            }))
          });
        });
      }

      setInterfaces(parsedInterfaces);
      if (parsedInterfaces.length > 0) {
        setSelectedInterface(parsedInterfaces[0].interfaceNumber);
        if (parsedInterfaces[0].endpoints.length > 0) {
          setSelectedEndpoint(endpointKey(parsedInterfaces[0].endpoints[0]));
        } else {
          setSelectedEndpoint(null);
        }
      }

      setDeviceInfo({
        vendorId: vid,
        productId: pid,
        vidHex: `0x${vid.toString(16).padStart(4, '0').toUpperCase()}`,
        pidHex: `0x${pid.toString(16).padStart(4, '0').toUpperCase()}`,
        productName: device.productName || 'Unnamed USB Device',
        manufacturerName: device.manufacturerName || 'Unknown Manufacturer',
        serialNumber: device.serialNumber || 'No Serial Reported',
        usbVersion: formatUsbVersion(device.usbVersionMajor, device.usbVersionMinor, device.usbVersionSubminor),
        deviceClass: device.deviceClass,
        deviceSubclass: device.deviceSubclass,
        deviceProtocol: device.deviceProtocol,
        intel
      });

      setForcerStatus(`Connected to ${device.productName || 'USB Device'} (VID: 0x${vid.toString(16)} PID: 0x${pid.toString(16)})`);
      onLogMessage?.(`[USB RECON] Interrogated: ${device.productName} [${device.vendorId}:${device.productId}]`, 'sys');
    } catch (err) {
      fail('USB Interrogation error', err);
    }
  };

  const fail = (what, err) => {
    console.error(`${what}:`, err);
    setErrored(true);
    setForcerStatus(`Interrogation error: ${err.message}`);
    onLogMessage?.(`[USB ERROR] ${err.message}`, 'err');
  };

  // Claim USB Interface
  const handleClaimInterface = async (ifaceNum) => {
    if (!usbDevice) return;
    try {
      await usbDevice.claimInterface(ifaceNum);
      claimedRef.current.add(ifaceNum);
      setClaimedInterfaces(prev => ({ ...prev, [ifaceNum]: true }));
      setErrored(false);
      onLogMessage?.(`[USB] Claimed interface #${ifaceNum}`, 'sys');
      setForcerStatus(`Interface #${ifaceNum} claimed successfully`);
    } catch (err) {
      setErrored(true);
      onLogMessage?.(`[USB CLAIM ERROR] ${err.message}`, 'err');
      setForcerStatus(`Could not claim interface #${ifaceNum}: ${err.message}. The OS driver or another program might be locking this interface.`);
    }
  };

  const addRow = (dir, ep, bytes) => {
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const ascii = Array.from(bytes, (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('');
    const row = { id: `${Date.now()}-${Math.random()}`, time: new Date().toLocaleTimeString(), dir, ep: epAddr(ep), len: bytes.length, hex, ascii };
    setInTransferLog((prev) => [row, ...prev.slice(0, 199)]);
  };

  // Transfer OUT (Send raw bytes to endpoint)
  const handleTransferOut = async () => {
    if (!usbDevice || !currentEndpoint) return;
    try {
      const data = await sendHexToEndpoint(usbDevice, currentEndpoint, selectedInterface, claimedRef.current, outPayload);
      onLogMessage?.(`[USB OUT Ep:${currentEndpoint.endpointNumber}] Sent ${data.length} bytes: ${outPayload}`, 'tx');
      addRow('OUT', currentEndpoint, data);
      setErrored(false);
      setForcerStatus(`Sent ${data.length} bytes to Endpoint ${currentEndpoint.endpointNumber} (OUT)`);
    } catch (err) {
      setErrored(true);
      onLogMessage?.(`[USB TRANSFER ERROR] ${err.message}`, 'err');
      setForcerStatus(err.message);
    }
  };

  // Transfer IN Listener Loop
  const toggleListening = async () => {
    if (isListening) {
      listenLoopRef.current = false;
      setIsListening(false);
      return;
    }

    if (!usbDevice || !currentEndpoint) return;
    const ep = currentEndpoint;
    const ifaceNum = selectedInterface;
    const device = usbDevice;
    listenLoopRef.current = true;
    setIsListening(true);
    setForcerStatus(`Listening on Endpoint ${ep.endpointNumber} (IN)...`);

    while (listenLoopRef.current && deviceRef.current === device) {
      try {
        const bytes = await readFromEndpoint(device, ep, ifaceNum, claimedRef.current);
        if (bytes.length > 0) addRow('IN', ep, bytes);
      } catch (err) {
        if (!listenLoopRef.current) break;
        if (/^(Claim interface|Endpoint )/.test(err.message)) {
          // A usage error, not a transient USB error: stop instead of retrying forever.
          listenLoopRef.current = false;
          setIsListening(false);
          setForcerStatus(err.message);
          break;
        }
        console.warn('TransferIn loop paused:', err);
        await new Promise(r => setTimeout(r, 200));
      }
    }
  };

  // BOOTLOADER FORCERS

  // 1. 1200-Baud Magic CDC Knock (Forces RP2040 Pico, Arduino Leonardo/Micro, SAMD into bootloader)
  const handle1200BaudKnock = async () => {
    setIsExecutingForcer(true);
    setForcerStatus('Executing 1200-baud magic CDC knock...');
    onLogMessage?.('[BOOT FORCER] Triggering 1200-Baud Reset-to-BOOTSEL pulse...', 'sys');

    try {
      // Step 1: Switch baud rate to 1200 bps
      onBaudRateChange?.(1200);
      await new Promise(r => setTimeout(r, 100));

      // Step 2: Assert DTR low
      onToggleSignal?.('dtr');
      await new Promise(r => setTimeout(r, 250));

      // Step 3: Deassert DTR & restore baud
      onToggleSignal?.('dtr');
      await new Promise(r => setTimeout(r, 200));
      onBaudRateChange?.(currentBaudRate);

      setForcerStatus('1200-Baud knock completed! RP2040 / SAMD / Arduino board should now be in Bootloader / UF2 mode.');
      onLogMessage?.('[BOOT FORCER] 1200-baud pulse finished. Device rebooting into bootloader.', 'sys');
    } catch (err) {
      setForcerStatus(`Knock error: ${err.message}`);
    } finally {
      setIsExecutingForcer(false);
    }
  };

  // 2. ESP32 Hardware Boot Strapping (EN / GPIO0 transistor flip)
  const handleEsp32BootStrapping = async () => {
    setIsExecutingForcer(true);
    setForcerStatus('Pulsing ESP32 strapping transistors (RTS->EN, DTR->GPIO0)...');
    onLogMessage?.('[BOOT FORCER] Asserting ESP32 Boot Strapping sequence...', 'sys');

    try {
      // Pull RST low (RTS low) and GPIO0 low (DTR low)
      onToggleSignal?.('rts');
      onToggleSignal?.('dtr');
      await new Promise(r => setTimeout(r, 150));

      // Release RST so chip powers up while GPIO0 is held low
      onToggleSignal?.('rts');
      await new Promise(r => setTimeout(r, 100));

      // Release GPIO0
      onToggleSignal?.('dtr');
      setForcerStatus('ESP32 strapping complete! ROM bootloader active waiting for SYNC frames.');
      onLogMessage?.('[BOOT FORCER] ESP32 bootloader strapping completed.', 'sys');
    } catch (err) {
      setForcerStatus(`Strapping error: ${err.message}`);
    } finally {
      setIsExecutingForcer(false);
    }
  };

  // 3. USB DFU Detach Knock (WebUSB Control Transfer, sent to the DFU interface only)
  const handleDfuDetachKnock = async () => {
    if (!usbDevice) {
      setForcerStatus('Interrogate a WebUSB device first using the "INTERROGATE ANY USB DEVICE" button.');
      return;
    }

    setIsExecutingForcer(true);
    setForcerStatus('Sending USB DFU_DETACH control transfer...');
    try {
      const dfu = await dfuDetach(usbDevice);
      setForcerStatus(`DFU_DETACH acknowledged by interface #${dfu.interfaceNumber}. Device should reboot into DFU bootloader.`);
      onLogMessage?.(`[BOOT FORCER] DFU_DETACH acknowledged by interface #${dfu.interfaceNumber}.`, 'sys');
    } catch (err) {
      setForcerStatus(`DFU Detach: ${err.message}`);
      onLogMessage?.(`[BOOT FORCER] DFU error: ${err.message}`, 'err');
    } finally {
      setIsExecutingForcer(false);
    }
  };

  // 4. Reboot Strings Storm
  const handleRebootStringsStorm = () => {
    onLogMessage?.('[BOOT FORCER] Transmitting bootloader reboot strings storm...', 'tx');
    const strings = [
      'reboot bootloader\r\n',
      'reboot edl\r\n',
      'reboot fastboot\r\n',
      'machine.bootloader()\r\n',
      'sys bootloader\r\n',
      'boot\r\n',
      'B\r\n',
      'AT+REBOOT\r\n'
    ];
    strings.forEach((str, i) => {
      setTimeout(() => {
        onSendString?.(str);
      }, i * 80);
    });
    setForcerStatus('Sent storm of 8 standard bootloader drop commands.');
  };

  // 5. U-Boot Autoboot Abort Storm (Stop countdown)
  const handleAutobootAbortStorm = () => {
    onLogMessage?.('[BOOT FORCER] Sending 1-second keystroke storm to abort U-Boot countdown...', 'tx');
    setForcerStatus('Firing Space / Ctrl+C storm. Power-cycle your target now!');
    let count = 0;
    clearInterval(stormRef.current);
    const interval = setInterval(() => {
      onSendString?.(' \x03\r\n');
      count++;
      if (count > 25) {
        clearInterval(interval);
        setForcerStatus('Autoboot abort storm finished.');
      }
    }, 40);
    stormRef.current = interval;
  };

  useEffect(() => () => { clearInterval(stormRef.current); }, []);

  // Unplugged mid-operation: stop the listener and forget the handle.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.usb) return undefined;
    const onDisconnect = (e) => {
      if (!isSameDevice(e, deviceRef.current)) return;
      listenLoopRef.current = false;
      claimedRef.current = new Set();
      deviceRef.current = null;
      setIsListening(false);
      setClaimedInterfaces({});
      setUsbDevice(null);
      setUnplugged(true);
      setForcerStatus('The device was unplugged.');
    };
    navigator.usb.addEventListener('disconnect', onDisconnect);
    return () => navigator.usb.removeEventListener('disconnect', onDisconnect);
  }, []);

  useEffect(() => { if (handoff?.device) adopt(handoff.device); }, [handoff]); // eslint-disable-line react-hooks/exhaustive-deps

  const fake = sample ? sampleView() : null;
  const interfaces = fake ? fake.interfaces : liveInterfaces;
  const deviceInfo = fake ? fake.deviceInfo : liveInfo;
  const selectedInterface = fake ? sampleEndpoint.iface : liveSelectedInterface;
  const selectedEndpoint = fake ? sampleEndpoint.key : liveSelectedEndpoint;
  const inTransferLog = fake ? SAMPLE_TRAFFIC : liveLog;
  const shownInterface = interfaces.find((i) => i.interfaceNumber === selectedInterface);
  const shownEndpoint = shownInterface?.endpoints.find((ep) => endpointKey(ep) === selectedEndpoint) || null;
  const claimed = !sample && !!claimedInterfaces[selectedInterface];
  const currentEndpoint = shownEndpoint; // used by the transfer handlers above
  const sampleWhy = 'Sample device: there is no hardware to talk to';

  const selectEndpoint = (iface, key) => {
    if (sample) { setSampleEndpoint({ iface, key }); return; }
    listenLoopRef.current = false;
    setIsListening(false);
    setSelectedInterface(iface);
    setSelectedEndpoint(key);
  };

  const saveLog = () => {
    const csv = ['time,direction,endpoint,length,hex', ...[...inTransferLog].reverse().map((r) => `${r.time},${r.dir},${r.ep},${r.len},${r.hex}`)].join('\n');
    const url = URL.createObjectURL(new Blob([sample ? `# SAMPLE DATA\n${csv}` : csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `usb-raw-log${sample ? '-sample' : ''}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const knock = KNOCKS.find((k) => k.id === knockId);
  const knockRun = { 1200: handle1200BaudKnock, esp32: handleEsp32BootStrapping, dfu: handleDfuDetachKnock, uboot: handleAutobootAbortStorm, reboot: handleRebootStringsStorm };
  const knockBlocked = (k) => (sample ? sampleWhy
    : k.needs === 'usb' ? (usbDevice ? null : 'Open a device in the raw console first')
      : (isConnected ? null : "Connect the app's serial port first"));
  const blocked = knockBlocked(knock);
  const step = GUIDE.find((g) => g.id === guideId);

  const status = lampStatus({
    sample, unplugged, error: errored,
    busy: (isListening && 'Listening') || (isExecutingForcer && 'Sending'),
    device: !!usbDevice, open: 'Device open'
  });

  const interrogate = (variant) => (
    <ToolbarButton variant={variant} icon={Search} label="INTERROGATE ANY USB DEVICE" onClick={handleInterrogateAnyUsb} disabled={sample} title={sample ? sampleWhy : undefined} />
  );
  const sampleButton = <ToolbarButton icon={FlaskConical} label={sample ? 'Exit sample' : 'Load sample device'} onClick={() => setSample(!sample)} />;

  // Exactly one primary action per state.
  let primary = null;
  if (activeTab === 'interrogate') {
    if (!deviceInfo || unplugged) primary = interrogate('primary');
    else if (!claimed) primary = <ToolbarButton variant="primary" icon={Lock} label={`Claim interface ${selectedInterface}`} onClick={() => handleClaimInterface(selectedInterface)} disabled={sample} title={sample ? sampleWhy : undefined} />;
    else if (shownEndpoint?.direction === 'in') primary = <ToolbarButton variant="primary" icon={isListening ? Square : Play} label={isListening ? 'STOP LISTENING' : 'LISTEN'} onClick={toggleListening} />;
    else if (shownEndpoint) primary = <ToolbarButton variant="primary" icon={Send} label="SEND BYTES" onClick={handleTransferOut} />;
  } else if (activeTab === 'forcer') {
    primary = <ToolbarButton variant="primary" icon={Zap} label={knock.run} onClick={knockRun[knock.id]} disabled={!!blocked || isExecutingForcer} title={blocked || undefined} />;
  }

  return (
    <ProductShell
      title="USB Autopsy" subtitle="Raw-transfer console: claim an interface, send and listen" icon={Terminal}
      accent="cyan" surface="grid" brand="USB-SCOPE" status={status} actions={primary}
      toolbar={(
        <Toolbar>
          {viewSwitch || (
            <>
              <ToolbarButton icon={Terminal} label="Raw console" active={activeTab === 'interrogate'} onClick={() => setActiveTab('interrogate')} />
              <ToolbarButton icon={Zap} label="Boot knocks" active={activeTab === 'forcer'} onClick={() => setActiveTab('forcer')} />
              <ToolbarButton icon={BookOpen} label="Teardown notes" active={activeTab === 'guide'} onClick={() => setActiveTab('guide')} />
            </>
          )}
          <ToolbarSeparator />
          {activeTab === 'interrogate' && deviceInfo && !unplugged && interrogate('ghost')}
          {activeTab !== 'guide' && sampleButton}
        </Toolbar>
      )}
      footer={<span className="break-all">{forcerStatus || 'Ready. Nothing has been sent.'}</span>}
    >
      {sample && <DemoBanner className="shrink-0">Sample device: the interfaces and console rows below are made up. Claim, send, listen and the boot knocks are disabled.</DemoBanner>}

      {activeTab === 'interrogate' && (!deviceInfo ? (
        <EmptyState icon={Usb} title="No device on the console"
          body="Plug in the gadget you want to probe (a dongle, a microcontroller, a toy) and press INTERROGATE ANY USB DEVICE. To explore the console without hardware, load the sample device."
          action={sampleButton} />
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs">
            <span className="font-display text-3xl font-bold tabular-nums text-cyan-300">{deviceInfo.vidHex.slice(2)}:{deviceInfo.pidHex.slice(2)}</span>
            <div className="min-w-0 flex-1 basis-48">
              <div className="truncate text-sm font-bold text-slate-100">{deviceInfo.manufacturerName} {deviceInfo.productName}</div>
              <div className="truncate text-slate-300">USB v{deviceInfo.usbVersion} | Serial: {deviceInfo.serialNumber}</div>
            </div>
            <div className="min-w-0 basis-64">
              <div className="flex items-center gap-1.5 uppercase tracking-widest text-slate-300">
                <Cpu className="h-3.5 w-3.5 text-cyan-300" /> Silicon fingerprint
                <span className={`font-bold ${deviceInfo.intel?.known === false ? 'text-slate-200' : 'text-emerald-300'}`}>{deviceInfo.intel?.known === false ? 'UNKNOWN' : 'IDENTIFIED'}</span>
              </div>
              <div className="truncate font-bold text-slate-100" title={deviceInfo.intel.notes}>{deviceInfo.intel.chip}</div>
              <div className="truncate text-slate-300">Logic: {deviceInfo.intel.voltage}</div>
            </div>
          </div>

          <SplitPane initial={0.3} min={220}
            left={(
              <Pane title="Interfaces" className="max-h-72 min-h-0 flex-1 @md:max-h-none">
                {interfaces.map((iface) => (
                  <div key={iface.interfaceNumber} className="border-b border-slate-800/70 py-1">
                    <div className="flex items-center justify-between gap-2 px-2 text-xs">
                      <span className="min-w-0 truncate">
                        <b className="text-slate-100">Interface {iface.interfaceNumber}</b>{' '}
                        <span className="text-slate-300">class {iface.interfaceClass?.toString(16).padStart(2, '0').toUpperCase()}{iface.detail ? `: ${iface.detail}` : ''}</span>
                      </span>
                      {!sample && claimedInterfaces[iface.interfaceNumber]
                        ? <span className="shrink-0 font-bold text-emerald-300">CLAIMED</span>
                        : (
                          <button type="button" onClick={() => handleClaimInterface(iface.interfaceNumber)} disabled={sample || unplugged} title={sample ? sampleWhy : undefined}
                            className="shrink-0 border border-slate-600 px-1.5 text-slate-100 hover:border-cyan-400 disabled:opacity-40">CLAIM</button>
                        )}
                    </div>
                    {iface.endpoints.length === 0 && <div className="px-5 text-xs text-slate-300">no endpoints (control only)</div>}
                    {iface.endpoints.map((ep) => {
                      const on = selectedInterface === iface.interfaceNumber && selectedEndpoint === endpointKey(ep);
                      return (
                        <button key={endpointKey(ep)} type="button" aria-pressed={on} onClick={() => selectEndpoint(iface.interfaceNumber, endpointKey(ep))}
                          className={`block w-full px-5 py-0.5 text-left text-xs ${on ? 'bg-cyan-500/10 font-bold text-cyan-300' : 'text-slate-200 hover:bg-slate-800/60'}`}>
                          {describeEndpointOption(ep)}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </Pane>
            )}
            right={(
              <>
                <Pane title={`Transfer log (${inTransferLog.length})`} className="min-h-[14rem] flex-1 @md:min-h-[8rem]"
                  actions={(
                    <div className="flex gap-1">
                      <ToolbarButton icon={Download} label="Save CSV" onClick={saveLog} disabled={!inTransferLog.length} />
                      <ToolbarButton icon={Trash2} label="Clear" onClick={() => setInTransferLog([])} disabled={sample || !liveLog.length} />
                    </div>
                  )}>
                  <DataTable dense rows={inTransferLog} rowKey="id"
                    empty={<span className="text-xs text-slate-300">No packets yet. Claim an interface, pick an IN endpoint and press LISTEN, or send bytes to an OUT endpoint.</span>}
                    columns={[
                      { key: 'time', label: 'Time', render: (r) => <span className="whitespace-nowrap text-xs text-slate-300">{r.time}</span> },
                      { key: 'dir', label: 'Dir', render: (r) => <span className={`text-xs font-bold ${r.dir === 'IN' ? 'text-emerald-300' : 'text-amber-300'}`}>{r.dir}</span> },
                      { key: 'ep', label: 'EP', render: (r) => <span className="text-xs text-slate-100">{r.ep}</span> },
                      { key: 'len', label: 'Len', align: 'right', render: (r) => <span className="text-xs text-slate-100">{r.len}</span> },
                      { key: 'hex', label: 'Hex', render: (r) => <span className="break-all text-xs text-cyan-300">{r.hex}</span> },
                      { key: 'ascii', label: 'ASCII', render: (r) => <span className="break-all text-xs text-slate-100">{r.ascii}</span> }
                    ]} />
                </Pane>
                <div className="flex shrink-0 flex-wrap items-center gap-2 border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs">
                  <label htmlFor="usb-inspector-payload" className="font-bold uppercase tracking-widest text-slate-200">OUT hex</label>
                  <input id="usb-inspector-payload" type="text" placeholder="41 54 0D 0A" value={outPayload} onChange={(e) => setOutPayload(e.target.value)}
                    className="min-w-0 flex-1 basis-40 border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400" />
                  <span className="text-slate-300">{shownEndpoint ? `to ${describeEndpointOption(shownEndpoint)}` : 'no endpoint selected'}</span>
                  {!(claimed && shownEndpoint?.direction === 'out') && (
                    <ToolbarButton icon={Send} label="SEND BYTES" onClick={handleTransferOut} disabled={sample || !usbDevice} title={sample ? sampleWhy : undefined} />
                  )}
                  {!(claimed && shownEndpoint?.direction === 'in') && (
                    <ToolbarButton icon={isListening ? Square : Play} label={isListening ? 'STOP LISTENING' : 'LISTEN'} onClick={toggleListening} disabled={sample || !usbDevice} title={sample ? sampleWhy : undefined} />
                  )}
                </div>
              </>
            )}
          />
        </>
      ))}

      {activeTab === 'forcer' && (
        <SplitPane initial={0.55} min={260}
          left={(
            <Pane title="Knock sequences" className="min-h-0 flex-1">
              <DataTable rows={KNOCKS} rowKey="id" selectedKey={knockId} onRowClick={(k) => setKnockId(k.id)}
                columns={[
                  { key: 'name', label: 'Sequence', render: (k) => <span className="text-xs font-bold text-slate-100">{k.name}</span> },
                  { key: 'target', label: 'Target', render: (k) => <span className="text-xs text-slate-300">{k.target}</span> },
                  { key: 'needs', label: 'Ready', render: (k) => <span className={`text-xs font-bold ${knockBlocked(k) ? 'text-amber-300' : 'text-emerald-300'}`}>{knockBlocked(k) ? (k.needs === 'usb' ? 'needs USB' : 'needs serial') : 'ready'}</span> }
                ]} />
            </Pane>
          )}
          right={(
            <Pane title={knock.name} className="min-h-[10rem] flex-1">
              <div className="space-y-3 p-3 text-xs leading-relaxed">
                <p className="text-sm text-slate-100">{knock.what}</p>
                <p className="text-slate-300">Goes over: {knock.needs === 'usb' ? 'WebUSB, to the device open in the raw console' : "the app's serial connection"}.</p>
                {blocked && <p className="flex items-start gap-2 text-amber-200"><ShieldAlert className="h-4 w-4 shrink-0" /> {blocked}.</p>}
                <p className="text-slate-300">Whether a sequence works depends on the target firmware. The bar at the bottom reports what was sent.</p>
              </div>
            </Pane>
          )}
        />
      )}

      {activeTab === 'guide' && (
        <SplitPane initial={0.35} min={220}
          left={(
            <Pane title="Teardown steps" className="min-h-0 flex-1">
              {GUIDE.map((g) => (
                <button key={g.id} type="button" aria-pressed={g.id === guideId} onClick={() => setGuideId(g.id)}
                  className={`block w-full border-b border-slate-800/70 px-3 py-2 text-left text-xs font-bold ${g.id === guideId ? 'bg-cyan-500/10 text-cyan-300' : 'text-slate-200 hover:bg-slate-800/60'}`}>
                  {g.title}
                </button>
              ))}
            </Pane>
          )}
          right={(
            <Pane title="Smart vapes and mystery boards" className="min-h-[10rem] flex-1">
              <div className="space-y-3 p-4 text-sm leading-relaxed text-slate-100">
                <h4 className="flex items-center gap-2 font-bold text-cyan-300">{guideId === 'step1' && <AlertTriangle className="h-4 w-4" />}{step.title}</h4>
                {step.body.map((line) => <p key={line}>{line}</p>)}
                <p className="text-xs text-slate-300">These notes are general. They are not read from your device.</p>
              </div>
            </Pane>
          )}
        />
      )}
    </ProductShell>
  );
}
