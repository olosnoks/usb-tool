import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Usb, Cpu, Terminal, RefreshCw, ExternalLink, Cable, Copy, Download, Check, HardDrive, FlaskConical, ChevronDown, ChevronUp, PawPrint
} from 'lucide-react';
import { ProductShell, Toolbar, ToolbarButton, DataTable, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { PigletToolkitClient } from '../../utils/pigletToolkit';
import { helloField } from '../../utils/pigletMonitor';
import { linkStatus } from '../../utils/pigletLink';
import { SAMPLE_HELLO, SAMPLE_REASON, SAMPLE_CONSOLE, createSampleClient } from '../../data/samples/warhog-pigletSample';
import PigletFileBrowser from './piglet/PigletFileBrowser';
import PigletConfigEditor from './piglet/PigletConfigEditor';
import PigletSessionView, { toSession } from './piglet/PigletSessionView';
import PigletMonitor from './piglet/PigletMonitor';
import PigletScreenMirror from './piglet/PigletScreenMirror';
import WarhogBoardCarousel, { FlashProgress } from './piglet/WarhogBoardCarousel';

export const DEFAULT_WARDRIVER_CFG = {
  // WiGLE & Upload Services
  wigleBasicToken: '',
  wdgwarsApiKey: '',
  wardriftApiKey: '',
  maxBootUploads: -1,

  // Wi-Fi Connectivity
  homeSsid: '',
  homePsk: '',
  wardriverSsid: 'WarHog-WARDRIVE',
  wardriverPsk: 'wardrive1234',
  autoStartAfterUpload: false,
  uploadOnNetworkSeen: true,

  // Radio & Scanning
  gpsBaud: 9600,
  scanMode: 'aggressive', // 'aggressive' | 'powersaving'
  scan24: true,
  scan5: true,
  bluetoothScan: true,

  // Mesh & BLE Bridge
  meshModeOnBoot: 'none', // 'none' | 'core' | 'node' | 'off'
  biscuitReport: false,
  blePhoneSolo: true,
  blePersonality: 'wardrivego', // 'wardrivego' | 'biscuit'

  // Hardware, Theme & Display
  board: 'auto', // 'auto' | 's3' | 'c5' | 'c6' | 'c3' | 'exp'
  theme: 'dracula', // 'dracula' | 'midnight' | 'nord' | 'gruvbox' | 'catppuccin' | 'tokyonight'
  speedUnits: 'mph', // 'mph' | 'kmh'
  battPin: 9, // GPIO 9 on CYD / -1 for disabled
  batteryTest: false,
  rotateScreen180: false,
  sdMaxSpiHz: 20000000,

  // Identification & Marauder
  deviceName: '',
  beaconSsid: '',

  // Network Whitelist (up to 10 SSIDs not logged to CSV)
  ssidWhitelist1: '',
  ssidWhitelist2: '',
  ssidWhitelist3: '',
  ssidWhitelist4: '',
  ssidWhitelist5: '',
  ssidWhitelist6: '',
  ssidWhitelist7: '',
  ssidWhitelist8: '',
  ssidWhitelist9: '',
  ssidWhitelist10: ''
};

export const HARDWARE_PRESETS = {
  'freenove-s3-cyd': {
    id: 'freenove-s3-cyd',
    label: '🐗 WarHog CYD — Freenove S3 (2.8" Capacitive Touch TFT)',
    description: 'ESP32-S3 Dual-Core, ILI9341 240x320 Touch, 4-bit SDIO, UART GPS (IO44/43), Batt ADC (IO9)',
    chipFamily: 'ESP32-S3',
    board: 's3',
    manifest: 'freenove-s3-cyd-ham-ui4.json',
    bin: 'freenove-s3-cyd-ham-ui4.bin',
    screen: 'cyd',
    patch: {
      board: 's3',
      battPin: 9,
      theme: 'dracula',
      scan24: true,
      scan5: false,
      bluetoothScan: true,
      meshModeOnBoot: 'core',
      gpsBaud: 9600,
      deviceName: 'WarHog-CYD'
    }
  },
  'guition-jc8048w550': {
    id: 'guition-jc8048w550',
    label: '🐗 Guition JC8048W550 (5.0" 800x480 RGB IPS)',
    description: 'ESP32-S3 N16R8, GT911 Capacitive Touch, SPI SD (CS: IO10), UART GPS (IO44/43)',
    chipFamily: 'ESP32-S3',
    board: 's3',
    manifest: 'guition-jc8048w550.json',
    bin: 'guition-jc8048w550.bin',
    screen: 'cyd',
    patch: {
      board: 's3',
      battPin: -1,
      theme: 'dracula',
      scan24: true,
      scan5: false,
      bluetoothScan: true,
      meshModeOnBoot: 'core',
      gpsBaud: 9600,
      deviceName: 'WarHog-550'
    }
  },
  'xiao-c5-core': {
    id: 'xiao-c5-core',
    label: '🐷 WarHog Core / Piglet — XIAO ESP32-C5 (Dual-Band 2.4/5GHz)',
    description: 'ESP32-C5 RISC-V, Dual-Band Wi-Fi 6, 0.96" OLED (I2C: 23/24), MicroSD SPI (7/8/9/10), GPS (12/11)',
    chipFamily: 'ESP32-C5',
    board: 'c5',
    manifest: 'xiao_c5.json',
    screen: 'warhog',
    firmware: {
      fork: { label: "skon's fork", manifest: 'xiao_c5.json', bin: 'xiao_c5.bin' },
      ham: { label: 'official', manifest: 'xiao_c5-ham.json', bin: 'Piglet.ino.merged.bin' }
    },
    patch: {
      board: 'c5',
      battPin: -1,
      scan24: true,
      scan5: true,
      bluetoothScan: true,
      blePhoneSolo: true,
      blePersonality: 'wardrivego',
      meshModeOnBoot: 'none',
      gpsBaud: 9600,
      deviceName: 'Piglet-C5'
    }
  },
  'warhognode-c5': {
    id: 'warhognode-c5',
    label: '🐷 WarHogNode C5 (Headless Dual-Band Mesh Worker)',
    description: 'ESP32-C5 RISC-V, Dual-Band Wi-Fi 6 Worker Node for ESP-NOW Mesh Wardriving',
    chipFamily: 'ESP32-C5',
    board: 'c5',
    manifest: 'warhognode_c5.json',
    firmware: {
      fork: { label: "skon's fork", manifest: 'warhognode_c5.json', bin: 'warhognode_c5.bin' },
      ham: { label: 'official', manifest: 'pigletnode_c5-ham.json', bin: 'PigletNode.ino.merged.bin' }
    },
    patch: {
      board: 'c5',
      scan24: true,
      scan5: true,
      bluetoothScan: false,
      meshModeOnBoot: 'node',
      deviceName: 'Node-C5'
    }
  },
  'c3-node': {
    id: 'c3-node',
    label: '🐗 WarHogNode C3 (0.42" OLED Micro-Node)',
    description: 'ESP32-C3 RISC-V Single-Core, 72x40 SSD1306 PigWorld Animation, Autonomous ESP-NOW Node',
    chipFamily: 'ESP32-C3',
    board: 'c3',
    manifest: 'esp32c3_oled.json',
    bin: 'esp32c3_oled.bin',
    screen: 'c3',
    patch: {
      board: 'c3',
      scan24: true,
      scan5: false,
      meshModeOnBoot: 'node',
      deviceName: 'Node-C3'
    }
  },
  'xiao-s3': {
    id: 'xiao-s3',
    label: '🐷 Piglet — Seeed XIAO ESP32-S3',
    description: 'ESP32-S3 Dual-Core, 2.4GHz, MicroSD SPI (4/7/8/9), GPS UART (44/43), OLED (5/6)',
    chipFamily: 'ESP32-S3',
    board: 's3',
    manifest: null,
    patch: {
      board: 's3',
      battPin: -1,
      scan24: true,
      scan5: false,
      bluetoothScan: true,
      meshModeOnBoot: 'none',
      gpsBaud: 9600,
      deviceName: 'Piglet-S3'
    }
  },
  'tdongle-c5': {
    id: 'tdongle-c5',
    label: '🐗 LilyGo T-Dongle C5 (Dual-Band USB Dongle)',
    description: 'ESP32-C5 RISC-V, 0.96" Color TFT, MicroSD SPI, Qwiic GPS Port, USB-A form factor',
    chipFamily: 'ESP32-C5',
    board: 'c5',
    manifest: 'tdongle_c5-ham.json',
    bin: 'TDongleC5_Piglet.ino.merged.bin',
    patch: {
      board: 'c5',
      scan24: true,
      scan5: true,
      bluetoothScan: true,
      meshModeOnBoot: 'none',
      gpsBaud: 9600,
      deviceName: 'TDongle-C5'
    }
  },
  'waveshare-c6': {
    id: 'waveshare-c6',
    label: '🐗 Waveshare ESP32-C6 Mini (1.47" Color ST7789)',
    description: 'ESP32-C6 RISC-V Wi-Fi 6, 172x320 ST7789 TFT, MicroSD SPI, GPS UART (17/16)',
    chipFamily: 'ESP32-C6',
    board: 'c6',
    manifest: 'waveshare_c6.json',
    bin: 'waveshare_c6.bin',
    screen: 'wave',
    patch: {
      board: 'c6',
      scan24: true,
      scan5: false,
      bluetoothScan: true,
      meshModeOnBoot: 'none',
      gpsBaud: 9600,
      deviceName: 'Waveshare-C6'
    }
  }
};

export function serializeWardriverConfig(cfg) {
  const c = { ...DEFAULT_WARDRIVER_CFG, ...cfg };
  const lines = [
    '# ============================================================',
    '# WarHog Wardriver Configuration',
    '# Format: key=value',
    '# Lines starting with # are comments and ignored.',
    '# Upstream: https://github.com/olosnoks/warhog',
    '# ============================================================',
    '',
    '# ------------------------------------------------------------',
    '# WiGLE Upload',
    '# ------------------------------------------------------------',
    '# Encoded for Use token from https://wigle.net/account',
    `wigleBasicToken=${c.wigleBasicToken || ''}`,
    '',
    '# ------------------------------------------------------------',
    '# WatchDogsGoWars & Wardrift APIs',
    '# ------------------------------------------------------------',
    `wdgwarsApiKey=${c.wdgwarsApiKey || ''}`,
    `wardriftApiKey=${c.wardriftApiKey || ''}`,
    `maxBootUploads=${c.maxBootUploads !== undefined ? c.maxBootUploads : -1}`,
    '',
    '# ------------------------------------------------------------',
    '# Home Wi-Fi (STA mode) & SoftAP',
    '# ------------------------------------------------------------',
    `homeSsid=${c.homeSsid || ''}`,
    `homePsk=${c.homePsk || ''}`,
    `wardriverSsid=${c.wardriverSsid || 'WarHog-WARDRIVE'}`,
    `wardriverPsk=${c.wardriverPsk || 'wardrive1234'}`,
    `autoStartAfterUpload=${c.autoStartAfterUpload === true ? 'true' : 'false'}`,
    `uploadOnNetworkSeen=${c.uploadOnNetworkSeen !== false ? 'true' : 'false'}`,
    '',
    '# ------------------------------------------------------------',
    '# GPS & Radio Scanning',
    '# ------------------------------------------------------------',
    `gpsBaud=${c.gpsBaud || 9600}`,
    `scanMode=${c.scanMode || 'aggressive'}`,
    `scan24=${c.scan24 !== false ? 'true' : 'false'}`,
    `scan5=${c.scan5 === true ? 'true' : 'false'}`,
    `bluetoothScan=${c.bluetoothScan !== false ? 'true' : 'false'}`,
    '',
    '# ------------------------------------------------------------',
    '# Mesh Mode & BLE Bridge',
    '# ------------------------------------------------------------',
    `meshModeOnBoot=${c.meshModeOnBoot || 'none'}`,
    `biscuitReport=${c.biscuitReport === true ? 'true' : 'false'}`,
    `blePhoneSolo=${c.blePhoneSolo !== false ? 'true' : 'false'}`,
    `blePersonality=${c.blePersonality || 'wardrivego'}`,
    '',
    '# ------------------------------------------------------------',
    '# Hardware, Theme & Display',
    '# ------------------------------------------------------------',
    `board=${c.board || 'auto'}`,
    `theme=${c.theme || 'dracula'}`,
    `speedUnits=${c.speedUnits || 'mph'}`,
    `battPin=${c.battPin !== undefined ? c.battPin : 9}`,
    `batteryTest=${c.batteryTest === true ? 'true' : 'false'}`,
    `rotateScreen180=${c.rotateScreen180 === true ? 'true' : 'false'}`,
    `sdMaxSpiHz=${c.sdMaxSpiHz || 20000000}`,
    '',
    '# ------------------------------------------------------------',
    '# Device Name & Marauder Beacon',
    '# ------------------------------------------------------------',
    `deviceName=${c.deviceName || ''}`,
    `beaconSsid=${c.beaconSsid || ''}`,
    '',
    '# ------------------------------------------------------------',
    '# Network Whitelist (up to 10 SSIDs excluded from CSV log)',
    '# ------------------------------------------------------------'
  ];

  for (let i = 1; i <= 10; i++) {
    lines.push(`ssidWhitelist${i}=${c[`ssidWhitelist${i}`] || ''}`);
  }

  return lines.join('\n');
}

export function parseWardriverConfigText(rawText, fallback = DEFAULT_WARDRIVER_CFG) {
  if (!rawText || typeof rawText !== 'string') return { ...fallback };
  const next = { ...fallback };
  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).trim();
    }
    if (key in next) {
      const sample = next[key];
      if (typeof sample === 'boolean') {
        next[key] = val.toLowerCase() === 'true' || val === '1';
      } else if (typeof sample === 'number') {
        const num = Number(val);
        if (!Number.isNaN(num)) next[key] = num;
      } else {
        next[key] = val;
      }
    }
  }
  return next;
}

const HARDWARE_PINOUTS = [
  {
    board: 'WarHog CYD (Freenove S3)',
    gps: 'RX: GPIO 44, TX: GPIO 43',
    storage: '4-bit SDIO (CMD 40, CLK 38, D0 39, D1 41, D2 48, D3 47)',
    display: '2.8" ILI9341 240x320 SPI + Capacitive Touch (SDA 16, SCL 15)',
    notes: 'Battery ADC on GPIO 9 (1:2 divider). Backlight PWM on GPIO 45.'
  },
  {
    board: 'Guition JC8048W550',
    gps: 'RX: GPIO 44, TX: GPIO 43',
    storage: 'SPI MicroSD (CS 10, MISO 11, SCK 12, MOSI 13)',
    display: '5.0" 800x480 RGB IPS + GT911 Touch (I2C1 SDA 19, SCL 20)',
    notes: 'ESP32-S3 N16R8 (16MB Flash, 8MB PSRAM). Backlight on GPIO 2.'
  },
  {
    board: 'WarHog Core / Piglet (XIAO C5)',
    gps: 'RX: GPIO 12, TX: GPIO 11 (ATGM336H / NEO-6M @ 9600 baud)',
    storage: 'SPI MicroSD (CS 7, SCK 8, MISO 9, MOSI 10)',
    display: '0.96" SSD1306 OLED (I2C SDA 23, SCL 24)',
    notes: 'Native 2.4 + 5 GHz Wi-Fi 6. Push button on GPIO 0.'
  },
  {
    board: 'WarHog / Piglet (XIAO S3)',
    gps: 'RX: GPIO 44, TX: GPIO 43',
    storage: 'SPI MicroSD (CS 4, SCK 7, MISO 8, MOSI 9)',
    display: '0.96" SSD1306 OLED (I2C SDA 5, SCL 6)',
    notes: 'Xtensa Dual-Core. Push button on GPIO 2.'
  },
  {
    board: 'WarHog / Piglet (XIAO C6)',
    gps: 'RX: GPIO 17, TX: GPIO 16',
    storage: 'SPI MicroSD (CS 21, SCK 19, MISO 20, MOSI 18)',
    display: '0.96" SSD1306 OLED (I2C SDA 22, SCL 23)',
    notes: 'RISC-V Wi-Fi 6. Push button on GPIO 1.'
  },
  {
    board: 'WarHogNode C3 (Micro-Node)',
    gps: 'Headless (No GPS onboard; relies on Core over ESP-NOW)',
    storage: 'Headless / Internal Flash',
    display: '0.42" 72x40 SSD1306 OLED (I2C SDA 6, SCL 7)',
    notes: 'PigWorld 1-bit flocking animation. Worker node on ch 6.'
  }
];

const FLASHER_URL = 'https://olosnoks.github.io/warhog/';

const STEPS = [
  { id: 'flasher', n: 1, step: 'Flash', label: 'Web Flasher' },
  { id: 'config', n: 2, step: 'Configure', label: 'wardriver.cfg Editor' },
  { id: 'sd', n: 3, step: 'Collect', label: 'SD Card File Explorer' }
];

const TEMPLATES = Object.values(HARDWARE_PRESETS).map((p) => ({ id: p.id, name: p.label.replace(/^[^\w]+\s*/, '').split('(')[0].trim() + (p.id === 'warhognode-c5' ? ' (node)' : '') }));
const makeTemplate = (id) => serializeWardriverConfig(HARDWARE_PRESETS[id].patch);
const KNOWN_KEYS = Object.keys(DEFAULT_WARDRIVER_CFG);
const EMPTY = { real: { sessions: [], selected: 'all', log: '', serial: [] }, sample: { sessions: [], selected: 'all', log: '', serial: SAMPLE_CONSOLE } };

export default function WarhogPigletWorkbench({ initialTab = 'sd' }) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'sd' | 'config' | 'live' | 'flasher' | 'pinouts'
  // The flasher stays mounted once opened, so a running install is not lost.
  const [flasherSeen, setFlasherSeen] = useState(initialTab === 'flasher');
  const [flash, setFlash] = useState(null);             // { label, st } of the latest install

  // Piglet Toolkit (WT protocol over USB): same client as the web flasher
  const [tkConnected, setTkConnected] = useState(false);
  const [tkConnecting, setTkConnecting] = useState(false);
  const [tkBusy, setTkBusyState] = useState(false);
  const [tkInfo, setTkInfo] = useState('');
  const [tkStatus, setTkStatus] = useState({ text: 'disconnected', tone: '' });
  const [linkLost, setLinkLost] = useState(false);
  const userClosedRef = useRef(false);

  // Sample mode keeps its own sessions and logs, so made-up rows never mix with real ones.
  const [sample, setSample] = useState(false);
  const [store, setStore] = useState(EMPTY);
  const mode = sample ? 'sample' : 'real';
  const patch = useCallback((m, fn) => setStore((s) => ({ ...s, [m]: { ...s[m], ...fn(s[m]) } })), []);
  const { sessions, selected, log: tkLog, serial: serialLogs } = store[mode];

  const [logOpen, setLogOpen] = useState(false);
  const tkLogRef = useRef(null);
  const sampleRef = useRef(false);
  sampleRef.current = sample;
  const setTkBusy = useCallback((b) => setTkBusyState(b), []);
  const setStatus = useCallback((text, tone = '') => setTkStatus({ text, tone }), []);
  const log = useCallback((msg) => patch(sampleRef.current ? 'sample' : 'real', (d) => ({ log: (d.log + msg + '\n').slice(-20000) })), [patch]);
  const addSerial = useCallback((m, line) => patch(m, (d) => ({ serial: [...d.serial.slice(-500), line] })), [patch]);

  const [serialInput, setSerialInput] = useState('');
  const logContainerRef = useRef(null);
  const [stat, setStat] = useState(null);
  const [hasConfig, setHasConfig] = useState(false);

  // Copy / save helpers for the log panels. `copied` tracks which button just
  // copied so it can flash a check mark for a moment.
  const [copied, setCopied] = useState(null);
  const copiedTimer = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const copyLog = useCallback(async (text, key) => {
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        // Fallback for non-secure contexts without the async clipboard API.
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopied(key);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
    }
  }, []);

  const saveLog = useCallback((text, prefix) => {
    if (!text) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prefix}-${stamp}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const clientRef = useRef(null);
  if (!clientRef.current) {
    clientRef.current = new PigletToolkitClient({
      onLog: (m) => patch('real', (d) => ({ log: (d.log + m + '\n').slice(-20000) })),
      onDebugLine: (line) => addSerial('real', line),
      onDisconnect: (wasConnected) => {
        if (wasConnected && !userClosedRef.current) setLinkLost(true);
        userClosedRef.current = false;
        setTkConnected(false);
        setTkInfo('');
        setTkBusyState(false);
        setTkStatus((s) => (s.tone === 'bad' ? s : { text: 'disconnected', tone: '' }));
      }
    });
  }
  const realClient = clientRef.current;
  const sampleClient = useMemo(() => (sample ? createSampleClient() : null), [sample]);
  const client = sample ? sampleClient : realClient;
  const connected = sample || tkConnected;
  const info = sample ? SAMPLE_HELLO : tkInfo;
  const readOnlyReason = sample ? SAMPLE_REASON : '';
  const serialSupported = PigletToolkitClient.isSupported();

  // Close the session (WT BYE, so the Piglet resumes scanning) when leaving the page.
  useEffect(() => () => { userClosedRef.current = true; realClient.disconnect(); }, [realClient]);

  // Device card figures: one WT STAT per session (it does not pause scanning).
  const refreshStat = useCallback(async () => {
    if (!client.connected) return;
    try { setStat(await client.stat()); } catch (e) { setStat(null); }
  }, [client]);
  useEffect(() => { if (connected) refreshStat(); else setStat(null); }, [connected, refreshStat]);

  useEffect(() => {
    if (tkLogRef.current) tkLogRef.current.scrollTop = tkLogRef.current.scrollHeight;
  }, [tkLog, logOpen]);

  useEffect(() => {
    if (logContainerRef.current) logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [serialLogs, activeTab]);

  const handleConnect = async () => {
    if (tkConnecting || sample) return;
    if (tkConnected) { userClosedRef.current = true; await realClient.disconnect(); return; }
    setTkConnecting(true);
    setLinkLost(false);
    try {
      setStatus('waiting for the Piglet to answer…');
      const hello = await realClient.connect();
      setTkInfo(hello);
      setTkConnected(true);
      setStatus('connected · ' + hello, 'ok');
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      const noPort = /No port/i.test(msg);
      setStatus(noPort ? 'no port selected' : 'error: ' + msg, noPort ? '' : 'bad');
    } finally {
      setTkConnecting(false);
    }
  };

  const toggleSample = () => {
    if (tkConnected || tkConnecting) return;
    setSample((v) => !v);
    setHasConfig(false);
    setTkBusyState(false);
    setStatus(sample ? 'disconnected' : 'sample device: nothing here comes from hardware');
  };

  const openLog = useCallback((entry) => {
    const session = toSession(entry);
    patch(sampleRef.current ? 'sample' : 'real', (d) => ({
      sessions: [...d.sessions.filter((s) => s.id !== session.id), session],
      selected: session.id
    }));
    setActiveTab('sd');
  }, [patch]);

  const go = (id) => { if (id === 'flasher') setFlasherSeen(true); setActiveTab(id); };

  const status = linkStatus({
    sample, supported: serialSupported, connected: tkConnected, connecting: tkConnecting, busy: tkBusy,
    lost: linkLost, error: tkStatus.tone === 'bad'
  });
  const hello = (k) => (connected && info ? helloField(info, k) : '');
  const device = [
    ['Board', hello('model')],
    ['Firmware', hello('fw')],
    ['Protocol', hello('proto') ? 'WT v' + hello('proto') : ''],
    ['GPS', stat ? (stat.gpsFix ? 'fix' : 'searching') : ''],
    ['SD card', stat ? (stat.sdOk ? 'ready' : 'missing') : ''],
    ['Current log', stat?.logFile ? stat.logFile.split('/').pop() : '']
  ];
  const done = { flasher: connected, config: hasConfig, sd: sessions.length > 0 };
  const headerPrimary = activeTab !== 'flasher';

  const actions = (
    <Toolbar>
      {sample ? (
        <ToolbarButton icon={FlaskConical} label="Exit sample" variant="primary" onClick={toggleSample} />
      ) : (
        <>
          <ToolbarButton
            icon={Usb}
            variant={tkConnected ? 'danger' : headerPrimary ? 'primary' : 'ghost'}
            label={!serialSupported ? 'USB not supported' : tkConnected ? 'Disconnect' : tkConnecting ? 'Connecting…' : 'Connect over USB'}
            disabled={!serialSupported || tkConnecting}
            onClick={handleConnect}
          />
          <ToolbarButton icon={FlaskConical} label="Sample device" onClick={toggleSample} disabled={tkConnected || tkConnecting}
            title={tkConnected ? 'Disconnect the board first' : 'Explore the suite with made-up data, no hardware'} />
        </>
      )}
    </Toolbar>
  );

  const footer = (
    <>
      <span className={`flex min-w-0 items-center gap-2 ${tkStatus.tone === 'ok' ? 'text-emerald-300' : tkStatus.tone === 'bad' ? 'text-rose-300' : 'text-slate-300'}`}>
        {(tkBusy || tkConnecting) && <RefreshCw className="h-3.5 w-3.5 animate-spin text-orange-300" />}
        <span className="break-all">{tkStatus.text}</span>
      </span>
      {!serialSupported && <span className="text-rose-300">WebSerial needs Chrome or Edge on desktop.</span>}
      <a href="https://github.com/olosnoks/warhog" target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-slate-300 hover:text-orange-300">
        <ExternalLink className="h-3.5 w-3.5" />GitHub: olosnoks/warhog
      </a>
    </>
  );

  const tabBtn = (id) => `rounded border px-2.5 py-1 text-xs font-bold ${activeTab === id ? 'border-orange-500/60 bg-orange-500/20 text-orange-200' : 'border-slate-800 text-slate-300 hover:text-slate-50'}`;
  const linkBtn = 'inline-flex items-center gap-1 text-xs text-slate-300 hover:text-slate-50 disabled:opacity-40';

  return (
    <ProductShell title="WARHOG & PIGLET TOOLSUITE" subtitle="Companion app for Warhog CYD cores and Piglet nodes" icon={PawPrint}
      accent="orange" surface="scanline" brand="WARHOG" status={status} actions={actions} footer={footer}>
      {sample && (
        <DemoBanner className="shrink-0">
          Sample device: the board, SD card, logs and telemetry are made up (fictional SSIDs, open-ocean coordinates). Anything that would write to or control a board is off.
        </DemoBanner>
      )}

      {/* Device card */}
      <div data-testid="piglet-device-card" className="shrink-0 rounded-lg border border-slate-800 bg-slate-950/80">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2">
          <div className="flex items-center gap-2">
            <Cpu className={`h-8 w-8 ${connected ? 'text-orange-300' : 'text-slate-600'}`} />
            <div>
              <div className="text-sm font-bold text-slate-50">{sample ? 'Sample Core' : tkConnected ? 'Warhog / Piglet' : 'No board linked'}</div>
              <div className="text-xs text-slate-400">{sample ? 'sample data' : tkConnected ? 'linked over USB' : 'plug in the USB data cable'}</div>
            </div>
          </div>
          {device.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-slate-400">{label}</div>
              <div className={`break-all text-sm font-bold ${value ? 'text-slate-50' : 'text-slate-600'}`}>{value || '--'}</div>
            </div>
          ))}
          {connected && (
            <button type="button" className={`${linkBtn} ml-auto`} onClick={refreshStat} disabled={tkBusy}>
              <RefreshCw className="h-3.5 w-3.5" />Read status
            </button>
          )}
        </div>
      </div>

      {/* Setup rail: Flash -> Configure -> Collect */}
      <nav aria-label="Setup steps" className="flex shrink-0 flex-col gap-2 @md:flex-row @md:items-stretch">
        <ol className="grid flex-1 grid-cols-1 gap-1 @sm:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.id} className="min-w-0">
              <button type="button" aria-current={activeTab === s.id ? 'step' : undefined} onClick={() => go(s.id)}
                className={`flex h-full w-full items-center gap-2 border-b-2 px-2 py-1.5 text-left ${activeTab === s.id ? 'border-orange-400 bg-orange-500/10' : 'border-slate-800 hover:bg-slate-900'}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${activeTab === s.id ? 'border-orange-400 bg-orange-400 text-slate-950' : done[s.id] ? 'border-emerald-400 text-emerald-300' : 'border-slate-600 text-slate-300'}`}>
                  {done[s.id] && activeTab !== s.id ? <Check className="h-4 w-4" /> : s.n}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold uppercase tracking-wider text-slate-50">{s.step}</span>
                  <span className="block text-xs text-slate-400">{s.label}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className={tabBtn('live')} onClick={() => go('live')}>Live Console ({sample ? 'Sample' : tkConnected ? 'Live' : 'Closed'})</button>
          <button type="button" className={tabBtn('pinouts')} onClick={() => go('pinouts')}>Hardware Pinouts</button>
        </div>
      </nav>

      {/* STEP 3: collect */}
      <div className={activeTab === 'sd' ? 'flex shrink-0 flex-col gap-4' : 'hidden'}>
        <div className="grid grid-cols-1 gap-3 @lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] @lg:items-start">
          {connected ? (
            <PigletFileBrowser
              key={mode}
              client={client}
              connected={connected}
              busy={tkBusy}
              setBusy={setTkBusy}
              setStatus={setStatus}
              log={log}
              onOpenLog={openLog}
              readOnlyReason={readOnlyReason}
            />
          ) : (
            <div className="flex min-w-0 flex-col">
              <EmptyState icon={HardDrive} title="No SD card"
                body={<>Connect the Piglet over USB to browse its SD card. Use the USB data cable you flash with; scanning pauses while the toolkit is connected. No board? Open log files on the right, or try the sample device.</>} />
            </div>
          )}
          <PigletSessionView
            key={mode}
            sample={sample}
            sessions={sessions}
            selectedId={selected}
            onSelect={(id) => patch(mode, () => ({ selected: id }))}
            onOpen={openLog}
            onClear={() => patch(mode, () => ({ sessions: [], selected: 'all' }))}
          />
        </div>
      </div>

      {/* STEP 2: configure */}
      <div className={activeTab === 'config' ? 'shrink-0' : 'hidden'}>
        <PigletConfigEditor
          key={mode}
          client={client}
          connected={connected}
          busy={tkBusy}
          setBusy={setTkBusy}
          setStatus={setStatus}
          log={log}
          readOnlyReason={readOnlyReason}
          onConfigText={() => setHasConfig(true)}
          knownKeys={KNOWN_KEYS}
          templates={TEMPLATES}
          makeTemplate={makeTemplate}
        />
      </div>

      {/* Live console: screen mirror, Core monitor and serial console together */}
      {activeTab === 'live' && (
        <div className="flex shrink-0 flex-col gap-3">
          <div className="grid grid-cols-1 items-start gap-3 @lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <PigletScreenMirror key={mode} client={client} connected={connected} log={log} readOnlyReason={readOnlyReason} />
            <div className="min-w-0 space-y-2">
              <h3 className="border-b border-slate-800 pb-1 text-xs font-bold uppercase tracking-wider text-slate-100">WarHog Core Monitor</h3>
              <PigletMonitor key={mode} client={client} connected={connected} info={info} readOnlyReason={readOnlyReason} />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 pb-1">
              <h3 className="mr-auto flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-100"><Terminal className="h-4 w-4 text-emerald-300" />Serial Console</h3>
              <button type="button" className={linkBtn} disabled={!serialLogs.length} onClick={() => copyLog(serialLogs.join('\n'), 'serial')} title="Copy the console to the clipboard">
                {copied === 'serial' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}{copied === 'serial' ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className={linkBtn} disabled={!serialLogs.length} onClick={() => saveLog(serialLogs.join('\n'), 'warhog-serial')} title="Save the console to a .log file">
                <Download className="h-3.5 w-3.5" />Save
              </button>
              <button type="button" className={linkBtn} onClick={() => patch(mode, () => ({ serial: [] }))}>Clear Logs</button>
            </div>
            <div ref={logContainerRef} className="h-56 w-full overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs leading-relaxed text-slate-200">
              {serialLogs.length === 0 ? (
                <div className="py-10 text-center text-slate-400">{connected ? 'Waiting for firmware output…' : 'Connect over USB to see the Piglet’s serial output.'}</div>
              ) : serialLogs.map((l, i) => <div key={i} className="whitespace-pre-wrap break-all">{l}</div>)}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const line = serialInput.trim();
                if (!line || !tkConnected) return;
                try {
                  await realClient.writeLine(line);
                  addSerial('real', `> ${line}`);
                  setSerialInput('');
                } catch (err) {
                  addSerial('real', `[ERROR] ${err.message}`);
                }
              }}
              className="flex items-center gap-2"
            >
              <input type="text" value={serialInput} onChange={(e) => setSerialInput(e.target.value)} aria-label="Line to send"
                placeholder={sample ? SAMPLE_REASON : tkBusy ? 'Waiting for the current file operation…' : 'Send a line to the Piglet (e.g. WT HELLO)'}
                disabled={!tkConnected || tkBusy}
                className="min-w-0 flex-1 rounded border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-orange-500/50 disabled:opacity-50" />
              <button type="submit" disabled={!tkConnected || tkBusy || !serialInput.trim()}
                className="rounded border border-slate-700 px-4 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-800 disabled:opacity-40">
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* STEP 1: flash */}
      {flasherSeen && (
        <div className={activeTab === 'flasher' ? 'flex shrink-0 flex-col gap-3' : 'hidden'}>
          <div data-testid="piglet-update-panel" className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/80 p-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">Firmware update</h3>
              <span className="text-xs text-slate-300">Installed: <b className="text-slate-50">{hello('fw') ? `${hello('fw')} on ${hello('model') || 'unknown board'}` : 'connect the board to read it'}</b></span>
              <a href={FLASHER_URL} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 rounded border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800">
                <ExternalLink className="h-3.5 w-3.5" />Open the web flasher
              </a>
            </div>
            <p className="text-xs text-slate-400">
              Pick your board below and press Install. Images come from the hosted WarHog web flasher.
              {tkConnected && <span className="text-amber-200"> Disconnect the toolkit first: only one connection can use the port.</span>}
              {sample && <span className="text-amber-200"> Install is off in sample mode.</span>}
            </p>
            {flash ? (
              <div className="space-y-1"><div className="text-xs font-bold text-orange-300">{flash.label.replace(/^[^\w]+\s*/, '')}</div><FlashProgress st={flash.st} /></div>
            ) : (
              <p className="text-xs text-slate-300">No install has run in this window.</p>
            )}
          </div>

          <WarhogBoardCarousel presets={HARDWARE_PRESETS} flasherUrl={FLASHER_URL} blockedReason={readOnlyReason} onFlash={setFlash} />

          <details className="rounded-lg border border-slate-800 bg-slate-950/80 p-3">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-slate-100">PlatformIO CLI Flashing (Direct Toolchain)</summary>
            <p className="mt-1 text-xs text-slate-400">Each hardware project in the repository contains its own pinned PlatformIO configuration:</p>
            <div className="mt-2 space-y-1 rounded border border-slate-800 bg-slate-900 p-2.5 text-xs text-slate-300">
              <div># Flash Freenove S3 CYD (2.8" Capacitive Touch):</div>
              <div className="font-bold text-slate-100">cd WarHog_Freenove_S3_CYD_HAM_UI4 &amp;&amp; pio run -e freenove-s3-cyd-ham-ui4 -t upload</div>
              <div className="pt-1"># Flash XIAO C5 Core:</div>
              <div className="font-bold text-slate-100">cd warhog_fork &amp;&amp; pio run -t upload</div>
              <div className="pt-1"># Flash WarHogNode C3 (0.42" OLED):</div>
              <div className="font-bold text-slate-100">cd c3_node &amp;&amp; pio run -t upload</div>
            </div>
          </details>
        </div>
      )}

      {activeTab === 'pinouts' && (
        <div className="shrink-0 space-y-2">
          <p className="text-xs text-slate-300">
            Official WarHog hardware pinouts, from <code className="text-orange-300">PinMapDefs.h</code> and <code className="text-orange-300">BoardPins.h</code> in the WarHog repository.
          </p>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70">
            <DataTable rowKey="board" rows={HARDWARE_PINOUTS} columns={[
              { key: 'board', label: 'Board', render: (h) => <b className="text-orange-300">{h.board}</b> },
              { key: 'gps', label: 'GPS' },
              { key: 'storage', label: 'Storage' },
              { key: 'display', label: 'Display' },
              { key: 'notes', label: 'Notes' }
            ]} />
          </div>
        </div>
      )}

      {/* Toolkit log drawer */}
      {(activeTab === 'sd' || activeTab === 'config' || activeTab === 'live') && (
        <div className="mt-auto shrink-0 border-t border-slate-800 pt-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" aria-expanded={logOpen} onClick={() => setLogOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-200">
              {logOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}<Cable className="h-3.5 w-3.5" />Toolkit log
            </button>
            <span className="min-w-0 flex-1 truncate text-xs text-slate-400">{logOpen ? '' : tkLog.trim().split('\n').pop()}</span>
            <button type="button" className={linkBtn} onClick={() => copyLog(tkLog, 'toolkit')} disabled={!tkLog} title="Copy the toolkit log to the clipboard">
              {copied === 'toolkit' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}{copied === 'toolkit' ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className={linkBtn} onClick={() => saveLog(tkLog, 'warhog-toolkit')} disabled={!tkLog} title="Save the toolkit log to a .log file">
              <Download className="h-3.5 w-3.5" />Save
            </button>
            <button type="button" className={linkBtn} onClick={() => patch(mode, () => ({ log: '' }))}>Clear</button>
          </div>
          {logOpen && <pre ref={tkLogRef} className="mt-1 h-28 overflow-y-auto whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-2 text-xs text-slate-300">{tkLog}</pre>}
        </div>
      )}
    </ProductShell>
  );
}
