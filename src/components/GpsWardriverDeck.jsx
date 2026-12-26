import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Crosshair, Download, FileUp, FlaskConical, MapPin, Navigation, Play, Radio, Satellite, Square,
  Trash2, Unplug, Upload, Usb, Wifi
} from 'lucide-react';
import { requestPortFor, releasePort, closeSerialPort } from '../utils/portManager';
import { parseWigleCsvFile } from '../utils/nmeaParser';
import { exportWigleCsvDetailed, isValidFix } from '../utils/wardrivingExporter';
import {
  connectAlfaDevice,
  startMonitorMode,
  retuneChannel,
  unpackRealtekUsbTransfer
} from '../utils/alfaWifiDriver';
import { parse80211Frame } from '../utils/wifiParser';
import {
  addTrackPoint, createGnssSplitter, createReceiver, emptyFix, ingest, lampStatus, mergeAps,
  satellites, trackToGpx, trackToKml, FRESH_MS
} from '../utils/wardriveGnss';
import { replaySample, sampleReceiver, SAMPLE_EPOCHS, SAMPLE_PRIMED } from '../data/samples/wardriveSample';
import { useOptionalSerial } from '../context/SerialContext';
import { confirmAction, useSessionError } from '../utils/sessionLog';
import { DemoBanner } from './common/DemoNotice';
import { EmptyState, Panel, ProductShell, Toolbar, ToolbarButton } from './common/product';
import { FixStrip, MapPane, NetworkTable, NmeaConsole, Radar, SignalBars, SkyPlot } from './tools/wardrive/GnssViews';
import UbxConfigDeck from './UbxConfigDeck';
import WardriveGeneratorWorkbench from './tools/WardriveGeneratorWorkbench';

const WARDRIVE_CHANNELS_DUALBAND = [1, 6, 11, 36, 40, 44, 48, 149, 153, 157, 161];
const TABS = [['wardrive', 'Receiver'], ['nmea', 'NMEA console'], ['ubx', 'UBX messages & config'], ['generator', 'Demo generator']];
const SOURCES = [
  ['pau09', 'Panda PAU09 (RT5572)', 'Panda Wireless PAU09 (RT5572 Dual-Band WebUSB)'],
  ['alfa', 'Alfa RTL8812AU', 'Alfa AWUS036ACH (RTL8812AU WebUSB)'],
  ['warhog-cyd', 'Warhog CYD (Freenove S3)', 'Warhog CYD (Freenove ESP32-S3, 2.8" touch)'],
  ['piglet', 'Piglet (ESP32-C5/S3)', 'Piglet Wardriver (Seeed XIAO ESP32-C5 / S3 Dual-Band + ATGM336H)'],
  ['serial', 'GNSS / serial UART', 'Serial UART NMEA / ESP32 Stream']
];
const RIG_HINT = {
  'warhog-cyd': '115200 UART (CH340/CP2102) · 2.4 GHz + BLE · logs in /wardriving/*.wigle.csv',
  piglet: '115200 USB-JTAG (303a:1001) · 2.4/5 GHz · WiGLE CSV 1.6 + ATGM336H NMEA'
};
const DEVICE_TAGS = { 'warhog-cyd': 'Warhog-CYD', piglet: 'Piglet-ESP32C5', pau09: 'Panda-PAU09-RT5572' };
const SAMPLE_REASON = 'Sample receiver is on. Leave it to use hardware or export.';
const FIELD = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-bold text-slate-100';

function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** initialSample exists for tests and deep links. */
export default function GpsWardriverDeck({
  initialTab = 'wardrive',
  initialSample = false,
  latestTextStream = '',
  isConnected = false,
  onLogMessage,
  onSendRawBytes
}) {
  const serial = useOptionalSerial();
  const [tab, setTab] = useState(TABS.some(([id]) => id === initialTab) ? initialTab : 'wardrive');
  useEffect(() => { if (TABS.some(([id]) => id === initialTab)) setTab(initialTab); }, [initialTab]);

  const [live, setLive] = useState(createReceiver);
  const [demo, setDemo] = useState(() => (initialSample ? sampleReceiver() : null));
  const [playing, setPlaying] = useState(true);
  const epochRef = useRef(SAMPLE_PRIMED);
  const sample = demo !== null;
  const rx = sample ? demo : live;

  const [gate, setGate] = useState({ maxHdop: 0, minSats: 0 });
  const gateRef = useRef(gate);
  gateRef.current = gate;

  const [apSearch, setApSearch] = useState('');
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [mapMode, setMapMode] = useState('map'); // 'map' | 'radar'
  const [tiles, setTiles] = useState(false);
  const [radarZoom, setRadarZoom] = useState(1);
  const [now, setNow] = useState(() => Date.now());

  // Wardriver Wi-Fi Hardware Source Toggle ('pau09' | 'alfa' | 'warhog-cyd' | 'piglet' | 'serial')
  const [wardriveSource, setWardriveSource] = useState(() => {
    try {
      return localStorage.getItem('wardriver_hardware_source') || 'pau09';
    } catch {
      return 'pau09';
    }
  });
  const [usbAdapter, setUsbAdapter] = useState(null);
  const [isUsbConnected, setIsUsbConnected] = useState(false);
  const [isUsbScanning, setIsUsbScanning] = useState(false);
  const [isSerialRigConnected, setIsSerialRigConnected] = useState(false);
  const [isBrowserGps, setIsBrowserGps] = useState(false);
  const [scanChannel, setScanChannel] = useState(6);
  const [lost, setLost] = useState(false);
  const [statusNotice, setStatusNotice] = useState(null);
  const [error, setError] = useSessionError('GPS');

  const fileInputRef = useRef(null);
  const nmeaInputRef = useRef(null);
  const lastProcessedTextRef = useRef('');
  const usbDeviceRef = useRef(null);
  const scanChannelRef = useRef(6);
  const serialPortRef = useRef(null);
  const serialReadLoopRef = useRef(null);
  // Port ownership: another tool asking for this device makes us disconnect cleanly.
  const disconnectRigRef = useRef(null);
  const gpsPortOwnerRef = useRef({ name: 'GPS & Wardrive Suite', release: () => (disconnectRigRef.current ? disconnectRigRef.current() : undefined) });
  const serialReaderRef = useRef(null);
  const headerSplitterRef = useRef(null);
  if (!headerSplitterRef.current) headerSplitterRef.current = createGnssSplitter();

  const feed = useCallback((items, ctx = {}) => {
    if (!items.length) return;
    setLost(false);
    setNow(Date.now());
    setLive((prev) => ingest(prev, items, { now: Date.now(), gate: gateRef.current, ...ctx }));
  }, []);

  // The header's serial port: every raw chunk, so no sentence is lost at a chunk edge.
  const subscribeRx = serial?.subscribeRx;
  const activeBoardRef = useRef(serial?.activeBoardId);
  activeBoardRef.current = serial?.activeBoardId;
  useEffect(() => {
    if (!subscribeRx) return undefined;
    return subscribeRx((bytes, board) => {
      if (board && activeBoardRef.current && board !== activeBoardRef.current) return;
      feed(headerSplitterRef.current.push(bytes));
    });
  }, [subscribeRx, feed]);

  // Without the serial context (embedding, tests) fall back to the text stream prop.
  useEffect(() => {
    if (subscribeRx || !latestTextStream) return;
    if (latestTextStream === lastProcessedTextRef.current) return;
    lastProcessedTextRef.current = latestTextStream;
    feed(headerSplitterRef.current.push(`${latestTextStream}\n`));
  }, [subscribeRx, latestTextStream, feed]);

  // Keeps the lamp honest when the data stops.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sample receiver: replay the remaining canned seconds, one per second.
  useEffect(() => {
    if (!sample || !playing) return undefined;
    const timer = setInterval(() => {
      if (epochRef.current >= SAMPLE_EPOCHS) return;
      const i = epochRef.current;
      epochRef.current += 1;
      setDemo((prev) => (prev ? replaySample(prev, i) : prev));
    }, 1000);
    return () => clearInterval(timer);
  }, [sample, playing]);

  const toggleSample = () => {
    setStatusNotice(null);
    setError('');
    if (sample) {
      setDemo(null);
      return;
    }
    epochRef.current = SAMPLE_PRIMED;
    setPlaying(true);
    setDemo(sampleReceiver());
  };

  const handleSelectWardriveSource = useCallback((source) => {
    setWardriveSource(source);
    try {
      localStorage.setItem('wardriver_hardware_source', source);
    } catch {}
    const label = SOURCES.find(([id]) => id === source)?.[2] || source;
    setStatusNotice(`Active Wardriver Source: ${label}`);
    onLogMessage?.(`[Wardriver] Switched adapter mode to ${label}`);
  }, [onLogMessage]);

  const handleConnectSerialRig = async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.serial) {
        setStatusNotice('WebSerial API unavailable in this browser. Use Chrome or Edge.');
        return;
      }
      const filters =
        wardriveSource === 'piglet'
          ? [
              { usbVendorId: 0x303a, usbProductId: 0x1001 }, // Seeed XIAO ESP32-C5 / S3 / C6 Native USB JTAG/Serial
              { usbVendorId: 0x303a },
              { usbVendorId: 0x1a86, usbProductId: 0x7523 },
              { usbVendorId: 0x10c4, usbProductId: 0xea60 }
            ]
          : [
              { usbVendorId: 0x1a86, usbProductId: 0x7523 }, // CH340 USB-serial bridge
              { usbVendorId: 0x1a86, usbProductId: 0x55d4 }, // CH9102F
              { usbVendorId: 0x10c4, usbProductId: 0xea60 }, // CP2102
              { usbVendorId: 0x303a }
            ];
      const port = await requestPortFor(gpsPortOwnerRef.current, { filters });
      try { await port.open({ baudRate: 115200 }); }
      catch (e) { releasePort(port, gpsPortOwnerRef.current); throw e; }
      serialPortRef.current = port;
      setIsSerialRigConnected(true);
      setLost(false);
      setError('');
      const rigName = wardriveSource === 'warhog-cyd' ? 'Warhog CYD (SGT WARHOG)' : 'Piglet (ESP32-C5)';
      setStatusNotice(`Connected ${rigName} over WebSerial @ 115200 baud`);
      onLogMessage?.(`[Wardriver] Connected ${rigName} @ 115200 baud`);

      const splitter = createGnssSplitter();
      const reader = port.readable.getReader();
      serialReaderRef.current = reader;
      serialReadLoopRef.current = (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) feed(splitter.push(value));
          }
        } catch {
          // Port closed or unplugged: handled below
        } finally {
          try { reader.releaseLock(); } catch { /* already released */ }
          // Still marked as ours means nobody asked to disconnect: the link dropped.
          if (serialPortRef.current === port) {
            serialPortRef.current = null;
            serialReaderRef.current = null;
            serialReadLoopRef.current = null;
            try { await port.close(); } catch { /* gone */ }
            releasePort(port, gpsPortOwnerRef.current);
            setIsSerialRigConnected(false);
            setLost(true);
            setError(`Connection to the ${rigName} was lost.`);
          }
        }
      })();
    } catch (err) {
      setStatusNotice(`Serial connection cancelled or failed: ${err?.message || 'Port not selected'}`);
    }
  };

  const handleDisconnectSerialRig = async () => {
    const port = serialPortRef.current;
    const reader = serialReaderRef.current;
    const readLoop = serialReadLoopRef.current;
    serialReaderRef.current = null;
    serialPortRef.current = null;
    serialReadLoopRef.current = null;
    if (port) {
      await closeSerialPort(port, { reader, readLoop });
      releasePort(port, gpsPortOwnerRef.current);
    }
    setIsSerialRigConnected(false);
    if (port) setStatusNotice('Disconnected Serial Wardriver rig');
  };

  disconnectRigRef.current = handleDisconnectSerialRig;

  const handleImportWigleCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { metadata, aps, track } = parseWigleCsvFile(text);
      if (!aps.length) {
        setError(`${file.name}: no WiGLE rows found. Expected a MAC,SSID,AuthMode,FirstSeen,... file.`);
        return;
      }
      setError('');
      setLive((prev) => ({
        ...prev,
        aps: mergeAps(prev.aps, aps),
        track: track.reduce((t, p) => addTrackPoint(t, { ...p, altitude: null, time: null }), prev.track)
      }));
      setStatusNotice(
        `Imported ${aps.length} networks & ${track.length} GPS track points from ${file.name} (${metadata.format})`
      );
      onLogMessage?.(`[Wardriver] Imported ${aps.length} APs from ${file.name}`);
    } catch (err) {
      setError(`Failed to import CSV: ${err?.message || 'Invalid file'}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleOpenNmeaLog = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('file is larger than 8 MB');
      const splitter = createGnssSplitter();
      const items = [...splitter.push(new Uint8Array(await file.arrayBuffer())), ...splitter.push('\n')];
      const loaded = ingest(createReceiver(), items, { fromFile: true, gate: gateRef.current });
      if (!loaded.counts.sentences && !loaded.counts.frames) throw new Error('no NMEA sentences or UBX frames found');
      setError('');
      setLost(false);
      setLive((prev) => ({ ...loaded, aps: mergeAps(prev.aps, loaded.aps) }));
      setStatusNotice(`${file.name}: ${loaded.counts.sentences} sentences (${loaded.counts.bad} bad checksum), ${loaded.track.length} track points`);
    } catch (err) {
      setError(`Could not open ${file.name}: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleConnectUsbAdapter = async () => {
    try {
      const filters =
        wardriveSource === 'pau09'
          ? [{ vendorId: 0x148f, productId: 0x5572 }, { vendorId: 0x148f }]
          : [{ vendorId: 0x0bda }];
      const conn = await connectAlfaDevice(filters);
      usbDeviceRef.current = conn.device;
      setUsbAdapter(conn);
      setIsUsbConnected(true);
      setLost(false);
      setError('');
      await startMonitorMode(conn.device, scanChannel, { channelWidth: 20 });
      setStatusNotice(`Connected ${conn.modelName} (${conn.chipset}) in 802.11 Monitor Mode`);
      onLogMessage?.(`[Wardriver] WebUSB connected: ${conn.modelName} (${conn.vidPid})`);
    } catch (err) {
      setError(`WebUSB connection failed: ${err?.message || 'Device not selected'}`);
    }
  };

  const handleDisconnectUsbAdapter = async () => {
    setIsUsbScanning(false);
    try {
      if (usbDeviceRef.current?.opened) {
        await usbDeviceRef.current.close();
      }
    } catch {}
    usbDeviceRef.current = null;
    setUsbAdapter(null);
    setIsUsbConnected(false);
    setStatusNotice('Disconnected WebUSB Wi-Fi adapter');
  };

  // WebUSB 802.11 Monitor Mode Channel Hopping + Beacon Reader Loop
  useEffect(() => {
    if (!isUsbScanning || !isUsbConnected || !usbDeviceRef.current) return;
    let active = true;
    let hopIdx = 0;

    const hopTimer = setInterval(async () => {
      if (!active || !usbDeviceRef.current) return;
      hopIdx = (hopIdx + 1) % WARDRIVE_CHANNELS_DUALBAND.length;
      const nextCh = WARDRIVE_CHANNELS_DUALBAND[hopIdx];
      scanChannelRef.current = nextCh;
      setScanChannel(nextCh);
      try {
        await retuneChannel(usbDeviceRef.current, nextCh, { channelWidth: 20 });
      } catch {}
    }, 650);

    const readLoop = async () => {
      const endpointNumber = usbAdapter?.bulkInEndpoint || 1;
      while (active && usbDeviceRef.current?.opened) {
        try {
          const result = await usbDeviceRef.current.transferIn(endpointNumber, 4096);
          if (result?.status === 'ok' && result?.data?.byteLength > 0) {
            const rawBytes = new Uint8Array(
              result.data.buffer,
              result.data.byteOffset,
              result.data.byteLength
            );
            const frames = unpackRealtekUsbTransfer(rawBytes, {
              usbVid: usbDeviceRef.current.vendorId,
              usbPid: usbDeviceRef.current.productId
            });
            for (const f of frames) {
              const parsed = parse80211Frame(f.frame);
              if (parsed && (parsed.subtypeName === 'Beacon' || parsed.subtypeName === 'Probe Response')) {
                const bssid = parsed.bssid || parsed.addr2;
                if (bssid) {
                  const apEntry = {
                    bssid,
                    ssid: parsed.ssid || '<Hidden SSID>',
                    rssi: f.rssi ?? parsed.signalDbm ?? null,
                    channel: f.channel || parsed.channel || scanChannelRef.current,
                    auth: parsed.security || null,
                    seenTime: new Date().toLocaleTimeString()
                  };
                  feed([{ kind: 'ap', ap: apEntry }]);
                }
              }
            }
          }
        } catch {
          await new Promise(r => setTimeout(r, 150));
        }
      }
    };

    readLoop();
    return () => {
      active = false;
      clearInterval(hopTimer);
    };
  // The channel is read through a ref: restarting on every hop would restart the hop order.
  }, [isUsbScanning, isUsbConnected, usbAdapter, feed]);

  // Unplugging the Wi-Fi adapter drops the link.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.usb?.addEventListener) return undefined;
    const gone = (e) => {
      if (!usbDeviceRef.current || e.device !== usbDeviceRef.current) return;
      usbDeviceRef.current = null;
      setUsbAdapter(null);
      setIsUsbConnected(false);
      setIsUsbScanning(false);
      setLost(true);
      setError('The Wi-Fi adapter was unplugged.');
    };
    navigator.usb.addEventListener('disconnect', gone);
    return () => navigator.usb.removeEventListener('disconnect', gone);
  }, [setError]);

  // Leaving the tool releases the hardware.
  useEffect(() => () => {
    disconnectRigRef.current?.();
    if (usbDeviceRef.current?.opened) usbDeviceRef.current.close().catch(() => {});
  }, []);

  // Browser Geolocation API GPS Lock
  useEffect(() => {
    if (!isBrowserGps || typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, altitude, speed, heading, accuracy } = pos.coords;
        const at = Date.now();
        setNow(at);
        setLost(false);
        setLive((prev) => {
          const fix = {
            ...emptyFix(),
            valid: isValidFix(latitude, longitude),
            quality: 'Browser Geolocation',
            lat: latitude,
            lon: longitude,
            altitude: altitude != null ? Number(altitude.toFixed(1)) : null,
            accuracy: Number.isFinite(accuracy) ? accuracy : null,
            speedKmh: speed != null ? Number((speed * 3.6).toFixed(1)) : null,
            heading: heading != null && !Number.isNaN(heading) ? Math.round(heading) : null,
            time: `${new Date(at).toISOString().slice(11, 19)} UTC`,
            epochMs: at,
            at
          };
          return { ...prev, fix, lastAt: at, track: fix.valid ? addTrackPoint(prev.track, { lat: latitude, lon: longitude, altitude: fix.altitude, time: at }) : prev.track };
        });
      },
      () => {
        setIsBrowserGps(false);
        setError('Browser GPS permission denied or unavailable.');
      },
      { enableHighAccuracy: true, maximumAge: 2000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isBrowserGps, setError]);

  const sats = useMemo(() => satellites(rx), [rx]);
  const linked = isConnected || isSerialRigConnected || isUsbConnected || isBrowserGps;
  const status = lampStatus({ sample, lost, linked, rx, now });
  const stale = !sample && !rx.fix.fromFile && now - rx.lastAt > FRESH_MS;
  const position = rx.fix.valid && isValidFix(rx.fix.lat, rx.fix.lon) ? rx.fix : null;
  const hasData = rx.counts.sentences > 0 || rx.counts.frames > 0 || rx.aps.length > 0 || rx.track.length > 0 || rx.fix.quality !== '';
  const unfixed = rx.aps.filter((ap) => !isValidFix(ap.lat, ap.lon)).length;

  const wardriveStats = useMemo(() => {
    let wifi24 = 0;
    let wifi5 = 0;
    let ble = 0;
    for (const ap of rx.aps) {
      if (ap.deviceType === 'BLE') ble += 1;
      else if (Number(ap.channel) > 14) wifi5 += 1;
      else wifi24 += 1;
    }
    return { wifi24, wifi5, ble };
  }, [rx.aps]);

  const filteredAps = useMemo(() => {
    const q = apSearch.trim().toLowerCase();
    if (!q) return rx.aps;
    return rx.aps.filter((ap) => String(ap.ssid).toLowerCase().includes(q) || ap.bssid.toLowerCase().includes(q));
  }, [rx.aps, apSearch]);

  const copyCoordinates = () => {
    if (!position) return;
    navigator.clipboard?.writeText(`${position.lat.toFixed(6)}, ${position.lon.toFixed(6)}`);
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 2000);
  };

  const handleExportWigleCsv = () => {
    if (sample || rx.aps.length === 0) return;
    const deviceTag = DEVICE_TAGS[wardriveSource] || 'Skons-Wardriver';
    // Shared writer: UTC first-seen, real accuracy only, no 0,0 positions,
    // APs without a GPS fix are skipped and reported.
    const { csv, written, skippedNoFix } = exportWigleCsvDetailed(rx.aps, { device: deviceTag });
    if (written === 0) {
      setStatusNotice(`Nothing exported: ${skippedNoFix} skipped, no GPS fix. Connect GPS and capture again.`);
      return;
    }
    download(`${deviceTag.toLowerCase()}-${Date.now()}.wigle.csv`, csv, 'text/csv');
    setStatusNotice(
      `Exported ${written} network${written === 1 ? '' : 's'}` +
      (skippedNoFix > 0 ? `, ${skippedNoFix} skipped, no GPS fix` : '')
    );
  };

  const exportTrack = (kind) => {
    if (sample || !rx.track.length) return;
    const gpx = kind === 'gpx';
    download(`track-${Date.now()}.${kind}`, gpx ? trackToGpx(rx.track) : trackToKml(rx.track), gpx ? 'application/gpx+xml' : 'application/vnd.google-earth.kml+xml');
    setStatusNotice(`Saved ${rx.track.length} track points as ${kind.toUpperCase()}`);
  };

  const saveNmea = () => download(`nmea-${Date.now()}.nmea`, `${rx.nmea.map((l) => l.text).join('\r\n')}\r\n`, 'text/plain');

  const clearLog = () => {
    if (!confirmAction(`Clear ${rx.aps.length} networks, the track and the console? Export first to keep them.`, 'GPS')) return;
    setLive(createReceiver());
    setStatusNotice('Log cleared');
  };

  // Exactly one primary action for the current state.
  const isWifiSource = wardriveSource === 'pau09' || wardriveSource === 'alfa';
  const isRigSource = wardriveSource === 'warhog-cyd' || wardriveSource === 'piglet';
  let primary = null;
  if (sample) primary = <ToolbarButton variant="primary" icon={FlaskConical} label="Exit sample" onClick={toggleSample} />;
  else if (isWifiSource && !isUsbConnected) primary = <ToolbarButton variant="primary" icon={Wifi} label={wardriveSource === 'pau09' ? 'Connect PAU09 (WebUSB)' : 'Connect Alfa (WebUSB)'} onClick={handleConnectUsbAdapter} />;
  else if (isWifiSource) primary = <ToolbarButton variant="primary" icon={isUsbScanning ? Square : Play} label={isUsbScanning ? `Hopping CH ${scanChannel}` : 'Start Monitor Hop'} onClick={() => setIsUsbScanning((v) => !v)} />;
  else if (isRigSource && !isSerialRigConnected) primary = <ToolbarButton variant="primary" icon={Usb} label={wardriveSource === 'warhog-cyd' ? 'Connect Warhog CYD (Serial)' : 'Connect Piglet (Serial)'} onClick={handleConnectSerialRig} />;
  else if (rx.aps.length) primary = <ToolbarButton variant="primary" icon={Download} label="Export WiGLE CSV" onClick={handleExportWigleCsv} />;
  else if (!linked) primary = <ToolbarButton variant="primary" icon={FlaskConical} label="Sample receiver" onClick={toggleSample} />;
  const primaryIsExport = !sample && rx.aps.length > 0 && !(isWifiSource) && !(isRigSource && !isSerialRigConnected);
  const primaryIsSample = !sample && !isWifiSource && !isRigSource && !rx.aps.length && !linked;
  const ownLink = isUsbConnected || isSerialRigConnected || isBrowserGps;

  const actions = (
    <>
      {primary}
      {isUsbConnected && !sample && <ToolbarButton variant="danger" icon={Unplug} label="Disconnect" onClick={handleDisconnectUsbAdapter} />}
      {isSerialRigConnected && !sample && <ToolbarButton variant="danger" icon={Unplug} label={`Disconnect ${wardriveSource === 'piglet' ? 'Piglet' : 'Warhog CYD'}`} onClick={handleDisconnectSerialRig} />}
    </>
  );

  const toolbar = (
    <Toolbar>
      <div role="group" aria-label="Wardriver Wi-Fi Adapter Source Toggle" className="flex items-center gap-1.5">
        <span className="text-xs font-bold uppercase text-slate-300">Source</span>
        <select value={wardriveSource} onChange={(e) => handleSelectWardriveSource(e.target.value)} disabled={ownLink} className={FIELD}>
          {SOURCES.map(([id, short]) => <option key={id} value={id}>{short}</option>)}
        </select>
      </div>
      <ToolbarButton icon={Crosshair} label={isBrowserGps ? 'Browser GPS on' : 'Browser GPS'} active={isBrowserGps} disabled={sample}
        title={sample ? SAMPLE_REASON : 'Take the position from the browser (this computer or phone)'} onClick={() => setIsBrowserGps((v) => !v)} />
      <input ref={fileInputRef} type="file" accept=".csv,.wigle.csv,.txt" onChange={handleImportWigleCsv} className="hidden" data-testid="gnss-csv-file" />
      <input ref={nmeaInputRef} type="file" accept=".nmea,.ubx,.log,.txt" onChange={handleOpenNmeaLog} className="hidden" data-testid="gnss-nmea-file" />
      <ToolbarButton icon={Upload} label="Import SD .wigle.csv" disabled={sample} title={sample ? SAMPLE_REASON : 'Networks and track from a Warhog, Piglet or WiGLE CSV'} onClick={() => fileInputRef.current?.click()} />
      <ToolbarButton icon={FileUp} label="Open log" disabled={sample || linked} title={sample ? SAMPLE_REASON : linked ? 'Disconnect the live source first' : 'Replay a saved .nmea or .ubx file'} onClick={() => nmeaInputRef.current?.click()} />
      {!primaryIsExport && <ToolbarButton icon={Download} label="Export WiGLE CSV" disabled={sample || !rx.aps.length} title={sample ? SAMPLE_REASON : 'WigleWifi-1.6'} onClick={handleExportWigleCsv} />}
      <ToolbarButton icon={Navigation} label="GPX" disabled={sample || !rx.track.length} title={sample ? SAMPLE_REASON : 'Save the track as GPX'} onClick={() => exportTrack('gpx')} />
      <ToolbarButton icon={MapPin} label="KML" disabled={sample || !rx.track.length} title={sample ? SAMPLE_REASON : 'Save the track as KML'} onClick={() => exportTrack('kml')} />
      <ToolbarButton icon={Trash2} label="Clear" disabled={sample || !hasData} title={sample ? SAMPLE_REASON : 'Clear the log'} onClick={clearLog} />
      {!sample && !primaryIsSample && <ToolbarButton icon={FlaskConical} label="Sample receiver" disabled={ownLink || isConnected} title={ownLink || isConnected ? 'Disconnect first' : 'Explore with made-up data'} onClick={toggleSample} />}
      {sample && <ToolbarButton icon={playing ? Square : Play} label={playing ? 'Pause replay' : 'Resume replay'} onClick={() => setPlaying((v) => !v)} />}
    </Toolbar>
  );

  const mapButtons = (
    <>
      <ToolbarButton label="Map" active={mapMode === 'map'} onClick={() => setMapMode('map')} />
      <ToolbarButton label="Radar" active={mapMode === 'radar'} onClick={() => setMapMode('radar')} />
      {mapMode === 'map'
        ? <ToolbarButton label="Online tiles" active={tiles} title="Loads OpenStreetMap tiles: the tile server learns the area you are viewing" onClick={() => setTiles((v) => !v)} />
        : (
          <>
            <ToolbarButton label="-" title="Zoom radar out" onClick={() => setRadarZoom((z) => Math.max(0.2, z - 0.2))} />
            <span className="text-xs text-slate-300">{radarZoom.toFixed(1)}x</span>
            <ToolbarButton label="+" title="Zoom radar in" onClick={() => setRadarZoom((z) => Math.min(3, z + 0.2))} />
          </>
        )}
    </>
  );

  return (
    <ProductShell
      title="GPS & Wardrive Suite"
      subtitle="GNSS receiver console and wardrive logger"
      icon={Satellite}
      accent="emerald"
      surface="carbon"
      brand="GNSS-NAV"
      status={status}
      actions={actions}
      toolbar={toolbar}
      footer={(
        <>
          <span>{rx.aps.length} networks ({wardriveStats.wifi24} at 2.4 GHz, {wardriveStats.wifi5} at 5 GHz, {wardriveStats.ble} BLE)</span>
          <span className={unfixed ? 'text-amber-300' : ''}>{unfixed} without a fix (not exported)</span>
          <span>{rx.track.length} track points</span>
          <span>{rx.counts.sentences} NMEA · {rx.counts.frames} UBX · {rx.counts.lines} rig lines</span>
        </>
      )}
    >
      {sample && <DemoBanner className="shrink-0">Sample receiver: a canned, made-up track in the open South Pacific with invented satellites and networks. Nothing is sent to or read from hardware, and exports are off.</DemoBanner>}
      {error && <p role="alert" className="shrink-0 rounded border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">{error}</p>}
      {statusNotice && (
        <div role="status" className="flex shrink-0 items-center justify-between gap-2 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} className="font-bold text-slate-300 hover:text-slate-50">Dismiss</button>
        </div>
      )}

      <div role="tablist" aria-label="Receiver views" className="flex shrink-0 flex-wrap border-b border-slate-700">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${tab === id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'wardrive' && (
        <>
          {isRigSource && <p className="shrink-0 text-xs text-slate-300">{RIG_HINT[wardriveSource]}</p>}
          <FixStrip fix={rx.fix} sats={sats} stale={stale} onCopy={copyCoordinates} copied={copiedCoords} />
          {!hasData ? (
            <div className="flex shrink-0 flex-col">
              <EmptyState
                icon={Satellite}
                title="No receiver data yet"
                body={<>Plug in a GNSS receiver (NEO-6M, M8, M10, ATGM336H) and press the header CONNECT button at its baud rate, or pick a Warhog, Piglet or Wi-Fi adapter source above. You can also open a saved NMEA log or a WiGLE CSV, or try the sample receiver.</>}
                action={<ToolbarButton icon={FileUp} label="Open a saved log" disabled={linked} onClick={() => nmeaInputRef.current?.click()} />}
              />
            </div>
          ) : (
            <div className="grid shrink-0 grid-cols-1 gap-3 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <Panel title={`Sky view · ${sats.length} satellites`} icon={Radio}>
                {sats.length ? <><SkyPlot sats={sats} /><SignalBars sats={sats} /></>
                  : <p className="py-10 text-center text-xs text-slate-300">No satellite detail. It needs GSV (or UBX NAV-SAT) messages from the receiver.</p>}
              </Panel>
              <Panel title="Track" icon={MapPin} actions={mapButtons} padded={false}>
                <div className="relative isolate h-[26rem] @4xl:h-full @4xl:min-h-[26rem]">
                  {mapMode === 'map'
                    ? <MapPane track={rx.track} position={position} aps={rx.aps} tiles={tiles} />
                    : <Radar track={rx.track} position={position} heading={rx.fix.heading} zoom={radarZoom} />}
                </div>
              </Panel>
            </div>
          )}
          <Panel
            className="shrink-0"
            padded={false}
            icon={Wifi}
            title={`Wardrive log · ${rx.aps.length} networks`}
            actions={(
              <>
                <label className="flex items-center gap-1 text-xs text-slate-300">Max HDOP
                  <select className={FIELD} value={gate.maxHdop} onChange={(e) => setGate((g) => ({ ...g, maxHdop: Number(e.target.value) }))}>
                    {[0, 1.5, 2.5, 5].map((v) => <option key={v} value={v}>{v || 'any'}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-300">Min sats
                  <select className={FIELD} value={gate.minSats} onChange={(e) => setGate((g) => ({ ...g, minSats: Number(e.target.value) }))}>
                    {[0, 4, 6, 8].map((v) => <option key={v} value={v}>{v || 'any'}</option>)}
                  </select>
                </label>
                <input aria-label="Search SSID or BSSID" placeholder="Search SSID or BSSID" value={apSearch} onChange={(e) => setApSearch(e.target.value)} className={`${FIELD} w-44 font-normal`} />
              </>
            )}
          >
            {rx.heldByGate > 0 && <p className="px-3 py-1 text-xs text-amber-300">{rx.heldByGate} position updates held back by the fix-quality gate.</p>}
            <NetworkTable aps={filteredAps} empty={apSearch ? 'No network matches the search.' : 'No networks logged yet. A Warhog, Piglet or monitor-mode adapter adds them.'} />
          </Panel>
        </>
      )}
      {tab === 'nmea' && <NmeaConsole lines={rx.nmea} counts={rx.counts} onSave={saveNmea} saveBlocked={sample ? SAMPLE_REASON : ''} />}
      {tab === 'ubx' && <UbxConfigDeck isConnected={isConnected} onSendRawBytes={onSendRawBytes} onLogMessage={onLogMessage} frames={rx.ubx} sample={sample} />}
      {tab === 'generator' && <div className="shrink-0"><WardriveGeneratorWorkbench onLogMessage={onLogMessage || (() => {})} /></div>}
    </ProductShell>
  );
}
