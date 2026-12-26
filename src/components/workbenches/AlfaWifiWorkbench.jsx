import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Wifi,
  Radio,
  Play,
  Pause,
  Square,
  Trash2,
  Download,
  Sliders,
  Cpu,
  Activity,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Terminal,
  Table,
  Filter,
  Search,
  HardDrive,
  Layers,
  Zap,
  FileCode,
  X,
  Smartphone,
  ChevronDown,
  Clock,
  Lock,
  BarChart2,
  Compass,
  Radar,
  Network,
  Send,
  Save,
  FolderOpen,
  MapPin,
  Fingerprint,
  Database,
  Globe,
  Star,
  Bell,
  GitCompare,
  Tag,
  Edit3,
  ArrowRightLeft,
  Upload,
  SlidersHorizontal,
  Apple,
  Laptop,
  Monitor,
  HelpCircle,
  Usb,
  Navigation,
  FlaskConical
} from 'lucide-react';
import {
  connectAlfaDevice,
  startMonitorMode,
  retuneChannel,
  setHardwareRxGain,
  identifyChipsetModel,
  queryHardwareIntrospection,
  unpackRealtekUsbTransfer,
  MOCK_WIFI_FRAMES
} from '../../utils/alfaWifiDriver';
import { AirtimeTracker } from '../../utils/airtimeCalculator';
import { fastFilterPacket, parseMacToBytes } from '../../utils/packetFilter';
import { 
  parse80211Frame, 
  lookupVendor, 
  detectIdentifierAnomalies,
  correlateHiddenAp,
  detectSignatureRandomization,
  clusterInfrastructure
} from '../../utils/wifiParser';
import { generateHeuristicReport } from '../../utils/heuristicEngine';
import { getVendor } from '../../utils/ouiLookup';
import { downloadPcap, downloadTargetedPcap } from '../../utils/pcapExporter';
import { LivePcapWriter } from '../../utils/livePcapWriter';
import {
  RULE_EVENT_TYPES,
  RULE_ACTION_TYPES,
  evaluateAndExecuteRules,
  loadRulesFromStorage,
  saveRulesToStorage
} from '../../utils/ruleEngine';
import { readPcapFile, PcapReplayer } from '../../utils/pcapReader';
import { HandshakeTracker, playHandshakeChime } from '../../utils/handshakeDetector';
import { detectRogueAps } from '../../utils/widsRogueAp';
import { downloadWigleCsv, calculateHaversineDistance } from '../../utils/wardrivingExporter';
import TopologyView from './TopologyView';

import SpectrumWaterfall from './SpectrumWaterfall';
import ChannelOverlapChart from './ChannelOverlapChart';
import { runOutputTest } from '../../utils/deviceWriteTest';
import { 
  saveSessionData, 
  loadSessionData, 
  listSessions, 
  deleteSession,
  saveBaselineSnapshot,
  loadBaselineSnapshot,
  clearBaselineSnapshot,
  filterNewSinceBaseline,
  loadDeviceAnnotations,
  saveDeviceAnnotation,
  deleteDeviceAnnotation
} from '../../utils/localDataStore';
import { calculatePostureScore } from '../../utils/postureScorer';
import { 
  downloadExecutiveReport,
  generateGeoJSON,
  generateKML,
  downloadFile
} from '../../utils/reportGenerator';
import SetupGuideModal, { isWindowsPlatform, LOCAL_STORAGE_KEY_DISMISS_GUIDE } from './SetupGuideModal';
import { getDeviceProfile, hasCapability, CAPABILITIES } from '../../utils/hardwareManager';
import { identifyOS, getOsPresentation } from '../../utils/deviceFingerprinter';
import { getChannelRecommendations } from '../../utils/channelAdvisor';
import GeospatialMap from './GeospatialMap';
import { mergeFix, createPacketRing, buildSurveyExport, parseSurveyExport, mergeSurveyInto, countWithoutFix } from '../../utils/alfaSurvey';



import { POPULAR_CHANNELS, ALL_SPECTRUM_CHANNELS, HOP_CHANNELS, PCAP_MAX_CAPACITY, ROWS_PER_PAGE, MAX_TRACKED_NODES, pruneOldestEntries, Sparkline } from './alfa/shared';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, Readout, EmptyState } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { NetworkTable, HopStrip, ChannelOccupancy, SignalStrip, BeaconElements } from './alfa/AirViews';
import { alfaLamp, isSameUsbDevice, sortNetworks, matchesFilters, SECURITY_FILTERS, buildNetworkCsv, apDescriptorFields, isDescriptorFrame, transmittedByAp, appendSignal } from '../../utils/alfaView';
import { createSampleSurvey } from '../../data/samples/alfa-wifiSample';
import ClientsTab from './alfa/ClientsTab';
import WatchlistTab from './alfa/WatchlistTab';
import ProbingTab from './alfa/ProbingTab';
import RoamingTab from './alfa/RoamingTab';
import SpectrumTab from './alfa/SpectrumTab';
import FramesTab from './alfa/FramesTab';
import AnomaliesTab from './alfa/AnomaliesTab';
import CleartextTab from './alfa/CleartextTab';
import HeuristicsTab from './alfa/HeuristicsTab';
import Layer3Tab from './alfa/Layer3Tab';
import RulesTab from './alfa/RulesTab';

const VIEW_TABS = [
  ['aps', 'Networks', Table], ['clients', 'Clients', Smartphone], ['signalMap', 'Map', MapPin], ['spectrum', 'Spectrum', BarChart2],
  ['interference', 'Interference', Zap], ['waterfall', 'Waterfall', Activity], ['probing', 'Probing', Radar], ['roaming', 'Roaming', ArrowRightLeft],
  ['watchlist', 'Watchlist', Star], ['topology', 'Topology', Network], ['anomalies', 'Anomalies', Fingerprint], ['heuristics', 'Heuristics', ShieldAlert],
  ['frames', 'Live Frames', Radio], ['hex', 'Raw Hex', Terminal], ['cleartext', 'Cleartext', Globe], ['layer3', 'Layer 3', Network], ['rules', 'Rules', Bell]
];

export default function AlfaWifiWorkbench({ initialSample = false }) {
  const [sampleData] = useState(() => (initialSample ? createSampleSurvey() : null));
  const [sample, setSample] = useState(initialSample);
  const sampleRef = useRef(initialSample);
  sampleRef.current = sample;
  const [bandFilter, setBandFilter] = useState('all');
  const [securityFilter, setSecurityFilter] = useState('all');
  const [device, setDevice] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [adapterPreset, setAdapterPreset] = useState(() => {
    try { return localStorage.getItem('alfa_wifi_adapter_preset') || 'alfa'; } catch { return 'alfa'; }
  });

  // Preference Persistence: Hydrate from localStorage
  const [channel, setChannel] = useState(() => {
    try {
      const saved = localStorage.getItem('alfa_wifi_channel');
      return saved ? parseInt(saved, 10) : 6;
    } catch { return 6; }
  });

  const [isAutoHop, setIsAutoHop] = useState(() => {
    try {
      return localStorage.getItem('alfa_wifi_auto_hop') === 'true';
    } catch { return false; }
  });

  const [sortBy, setSortBy] = useState(() => {
    try {
      return localStorage.getItem('alfa_wifi_sort_by') || 'rssi-desc';
    } catch { return 'rssi-desc'; }
  });

  const [spectrumBand, setSpectrumBand] = useState(() => {
    try {
      return localStorage.getItem('alfa_wifi_spectrum_band') || 'all';
    } catch { return 'all'; }
  });

  // Telemetry KPIs
  const [packetsPerSec, setPacketsPerSec] = useState(0);
  const [chipsetStatus, setChipsetStatus] = useState('Idle / Disconnected');

  // Aggregated data
  const [devices, setDevices] = useState(() => sampleData?.devices || {}); // APs keyed by BSSID
  const [clients, setClients] = useState(() => sampleData?.clients || {}); // Stations keyed by Client MAC
  const [frames, setFrames] = useState(() => sampleData?.frames || []);
  const [rawHexLogs, setRawHexLogs] = useState(() => sampleData?.hexLog || []);
  const [channelStats, setChannelStats] = useState(() => sampleData?.channelStats || {}); // Channel -> Packet Count

  // WIDS, EAPOL Handshake & Rogue AP state
  const [deauthAlert, setDeauthAlert] = useState(null);
  const [handshakeAlert, setHandshakeAlert] = useState(null);
  const [handshakes, setHandshakes] = useState({}); // Map of BSSID -> Handshake Info
  const [rogueSuspects, setRogueSuspects] = useState([]); // List of rogue AP suspect groups
  const [adapterDisconnectedAlert, setAdapterDisconnectedAlert] = useState(false);
  const [pcapBufferFull, setPcapBufferFull] = useState(false);
  const [activeTab, setActiveTab] = useState('aps'); // 'aps' | 'clients' | 'watchlist' | 'probing' | 'spectrum' | 'topology' | 'frames' | 'hex'
  const [searchQuery, setSearchQuery] = useState('');
  const [tablePage, setTablePage] = useState(1);
  const [selectedItem, setSelectedItem] = useState(() => {
    const first = sampleData && Object.values(sampleData.devices)[0];
    return first ? { type: 'ap', data: first } : null;
  }); // Item in detail panel
  const [statusMessage, setStatusMessage] = useState(null);
  const [statusLevel, setStatusLevel] = useState('info');

  // Airtime Utilization State (Rolling 1-Second Window)
  const [airtimePercent, setAirtimePercent] = useState(0);
  const simAirtimeTrackerRef = useRef(new AirtimeTracker(1000));

  // Hardware Endpoint Introspection State
  const [hardwareStatus, setHardwareStatus] = useState({ chipsetModel: null, temperatureC: null });
  const [isHardwarePanelOpen, setIsHardwarePanelOpen] = useState(false);

  // Dynamic Pre-Worker Telemetry Filtering Pipeline State
  const [isFilterPopoverOpen, setIsFilterPopoverOpen] = useState(false);
  const [filterIgnoreData, setFilterIgnoreData] = useState(() => {
    try { return localStorage.getItem('alfa_filter_ignore_data') === 'true'; } catch { return false; }
  });
  const [filterIgnoreManagement, setFilterIgnoreManagement] = useState(() => {
    try { return localStorage.getItem('alfa_filter_ignore_mgmt') === 'true'; } catch { return false; }
  });
  const [filterIgnoreControl, setFilterIgnoreControl] = useState(() => {
    try { return localStorage.getItem('alfa_filter_ignore_ctrl') === 'true'; } catch { return false; }
  });
  const [filterMac, setFilterMac] = useState(() => {
    try { return localStorage.getItem('alfa_filter_mac') || ''; } catch { return ''; }
  });

  // Layer 3 Telemetry State (ARP & DHCP IP-to-MAC Mappings)
  const [layer3Mappings, setLayer3Mappings] = useState([]);

  // Receiver (RX) Sensitivity & Baseband Gain State (Values 1 to 10)
  const [rxGain, setRxGain] = useState(() => {
    try {
      const saved = localStorage.getItem('alfa_hardware_rx_gain');
      if (saved) {
        const val = parseInt(saved, 10);
        if (!isNaN(val) && val >= 1 && val <= 10) return val;
      }
    } catch {}
    return 7;
  });

  // Action Bar Export Dropdown State
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
  const [isSettingsDropdownOpen, setIsSettingsDropdownOpen] = useState(false);
  const [isViewsDropdownOpen, setIsViewsDropdownOpen] = useState(false);

  // Windows Driver Onboarding Guide State
  const [isSetupGuideOpen, setIsSetupGuideOpen] = useState(false);
  const [setupGuideError, setSetupGuideError] = useState(null);
  const [showWindowsBanner, setShowWindowsBanner] = useState(() => {
    try {
      if (!isWindowsPlatform()) return false;
      return localStorage.getItem(LOCAL_STORAGE_KEY_DISMISS_GUIDE) !== 'true';
    } catch {
      return false;
    }
  });

  const handleDismissWindowsBanner = () => {
    setShowWindowsBanner(false);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_DISMISS_GUIDE, 'true');
    } catch {}
  };

  // Hardware Abstraction Layer Active Device Profile State
  const [activeDeviceProfile, setActiveDeviceProfile] = useState(null);

  const filterSettingsRef = useRef({
    rfSensitivity: -85,
    ignoreData: false,
    ignoreManagement: false,
    ignoreControl: false,
    macFilter: '',
    macBytes: null
  });

  // Client Roaming Handoff State
  const [roamHistory, setRoamHistory] = useState([]);
  const clientApTrackingRef = useRef({});

  // Offline PCAP File Replay State
  const [replayingPcapState, setReplayingPcapState] = useState(null);
  const pcapReplayerRef = useRef(null);
  const pcapFileInputRef = useRef(null);

  // Target Watchlist State (Persisted in localStorage)
  const [watchlist, setWatchlist] = useState(() => {
    try {
      const saved = localStorage.getItem('alfa_wifi_watchlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Automation Rule Engine State (Persisted in localStorage)
  const [rules, setRules] = useState(() => loadRulesFromStorage());
  const rulesRef = useRef(rules);
  rulesRef.current = rules;

  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleEventType, setNewRuleEventType] = useState(RULE_EVENT_TYPES.DEVICE_CONNECTED);
  const [newRuleTargetMac, setNewRuleTargetMac] = useState('');
  const [newRuleActionType, setNewRuleActionType] = useState(RULE_ACTION_TYPES.NATIVE_NOTIFICATION);
  const [newRuleActionPayload, setNewRuleActionPayload] = useState('');

  useEffect(() => {
    saveRulesToStorage(rules);
  }, [rules]);

  // Connection Heartbeat & Watchdog Ref
  const lastPacketTimeRef = useRef(Date.now());
  const lastRxErrorTsRef = useRef(0);
  const [isWatchdogRecovering, setIsWatchdogRecovering] = useState(false);

  // Desktop Alerts State & Cooldown Ref (Throttled to 1/min)
  const [isDesktopAlerts, setIsDesktopAlerts] = useState(() => {
    try {
      return localStorage.getItem('alfa_wifi_desktop_alerts') === 'true';
    } catch {
      return false;
    }
  });
  const notificationCooldownRef = useRef({});

  // Baseline Snapshot & Diffing State
  const [baselineSnapshot, setBaselineSnapshot] = useState(() => {
    try {
      return loadBaselineSnapshot();
    } catch {
      return null;
    }
  });
  const [showNewSinceBaseline, setShowNewSinceBaseline] = useState(false);

  // Throughput Telemetry: Rolling PPS / BPS
  const [bytesPerSec, setBytesPerSec] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const byteCountRef = useRef(0);
  const parserWorkerRef = useRef(null);

  // Geolocation & Live Wardriving GPS State
  const [isGpsTagging, setIsGpsTagging] = useState(() => {
    try {
      return localStorage.getItem('alfa_wifi_gps_tagging') === 'true';
    } catch { return false; }
  });
  const [currentGps, setCurrentGps] = useState({ latitude: null, longitude: null, accuracy: null, altitude: 0 });
  const gpsCoordsRef = useRef({ latitude: null, longitude: null, accuracy: null, altitude: 0 });
  const gpsWatchIdRef = useRef(null);

  // Safety refs for read loop, buffering & PCAP export
  const isCapturingRef = useRef(false);
  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;

  const deviceRef = useRef(device);
  deviceRef.current = device;

  const channelRef = useRef(channel);
  channelRef.current = channel;

  const pendingFramesRef = useRef([]);
  const rawPacketsRef = useRef(null); // O(1) ring buffer for PCAP export (capped at PCAP_MAX_CAPACITY)
  if (rawPacketsRef.current === null) rawPacketsRef.current = createPacketRing(PCAP_MAX_CAPACITY);
  const channelStatsRef = useRef({});
  const handshakeTrackerRef = useRef(new HandshakeTracker());
  const packetCountRef = useRef(0);
  const deviceCountRef = useRef(0);
  const hopIntervalRef = useRef(null);
  const isRetuningRef = useRef(false);
  // Deauth/disassoc events bucketed per victim: Map<"station|ap", number[] timestamps>
  const deauthEventsRef = useRef(new Map());
  const waterfallCountsRef = useRef({});
  const [latestWaterfallSlice, setLatestWaterfallSlice] = useState({});
  const [cleartextMetadata, setCleartextMetadata] = useState([]);

  // Live Direct-to-Disk PCAP Streaming State (File System Access API)
  const [isStreamingToDisk, setIsStreamingToDisk] = useState(false);
  const [diskStreamStats, setDiskStreamStats] = useState({ fileName: '', packetCount: 0, bytesWritten: 0 });
  const livePcapWriterRef = useRef(null);
  const isStreamingToDiskRef = useRef(false);
  isStreamingToDiskRef.current = isStreamingToDisk;

  // Custom Device Annotations & Tagging State (Persisted in localStorage)
  const [deviceAnnotations, setDeviceAnnotations] = useState(() => {
    try {
      return loadDeviceAnnotations();
    } catch {
      return {};
    }
  });
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [editNoteLabel, setEditNoteLabel] = useState('');
  const [editNoteColor, setEditNoteColor] = useState('');
  const [editNoteText, setEditNoteText] = useState('');

  // Historical Timeline Replay State
  const [isTimelineActive, setIsTimelineActive] = useState(false);
  const [timelineRange, setTimelineRange] = useState({ start: 0, end: 0 });
  const [currentSliderTime, setCurrentSliderTime] = useState(0);
  const [isTimelinePlaying, setIsTimelinePlaying] = useState(false);
  const timelineIntervalRef = useRef(null);

  // RF Sensitivity Threshold (dBm) - Persisted in localStorage (-100 to -50, default -85)
  const [rfSensitivity, setRfSensitivity] = useState(() => {
    try {
      const saved = localStorage.getItem('alfa_rf_sensitivity_threshold');
      if (saved !== null) {
        const num = parseInt(saved, 10);
        if (!isNaN(num) && num >= -100 && num <= -50) return num;
      }
    } catch { }
    return -85;
  });
  const rfSensitivityRef = useRef(rfSensitivity);
  rfSensitivityRef.current = rfSensitivity;

  const handleRfSensitivityChange = (newVal) => {
    const val = parseInt(newVal, 10);
    if (isNaN(val)) return;
    setRfSensitivity(val);
    try {
      localStorage.setItem('alfa_rf_sensitivity_threshold', val.toString());
    } catch { }
    if (parserWorkerRef.current) {
      parserWorkerRef.current.postMessage({ type: 'SET_THRESHOLD', threshold: val });
    }
  };

  // Synchronize pre-worker filterSettingsRef with active states
  useEffect(() => {
    filterSettingsRef.current = {
      rfSensitivity,
      ignoreData: filterIgnoreData,
      ignoreManagement: filterIgnoreManagement,
      ignoreControl: filterIgnoreControl,
      macFilter: filterMac.trim(),
      macBytes: parseMacToBytes(filterMac.trim())
    };
  }, [rfSensitivity, filterIgnoreData, filterIgnoreManagement, filterIgnoreControl, filterMac]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_filter_ignore_data', String(filterIgnoreData));
    } catch {}
  }, [filterIgnoreData]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_filter_ignore_mgmt', String(filterIgnoreManagement));
    } catch {}
  }, [filterIgnoreManagement]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_filter_ignore_ctrl', String(filterIgnoreControl));
    } catch {}
  }, [filterIgnoreControl]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_filter_mac', filterMac);
    } catch {}
  }, [filterMac]);

  // Infrastructure Clustering State
  const [isGroupByCluster, setIsGroupByCluster] = useState(false);
  const [expandedClusters, setExpandedClusters] = useState({});


  // Helper: Extract min/max timestamp range for device/client
  const getDeviceTimeRange = (item, baseDate = Date.now()) => {
    if (!item) return { start: Date.now(), end: Date.now() };
    let start = typeof item.firstSeenTimestamp === 'number' ? item.firstSeenTimestamp : null;
    let end = typeof item.lastSeenTimestamp === 'number' ? item.lastSeenTimestamp : null;

    if (start === null && item.firstSeen) {
      if (typeof item.firstSeen === 'number') {
        start = item.firstSeen;
      } else if (typeof item.firstSeen === 'string') {
        const parsed = Date.parse(item.firstSeen);
        if (!isNaN(parsed)) {
          start = parsed;
        } else {
          const match = item.firstSeen.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?$/);
          if (match) {
            const d = new Date(baseDate);
            d.setHours(parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10), parseInt(match[4] || '0', 10));
            start = d.getTime();
          }
        }
      }
    }

    if (end === null && item.lastSeen) {
      if (typeof item.lastSeen === 'number') {
        end = item.lastSeen;
      } else if (typeof item.lastSeen === 'string') {
        const parsed = Date.parse(item.lastSeen);
        if (!isNaN(parsed)) {
          end = parsed;
        } else {
          const match = item.lastSeen.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?$/);
          if (match) {
            const d = new Date(baseDate);
            d.setHours(parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10), parseInt(match[4] || '0', 10));
            end = d.getTime();
          }
        }
      }
    }

    const now = Date.now();
    if (start === null && end !== null) start = end;
    if (end === null && start !== null) end = start;
    if (start === null && end === null) {
      start = now;
      end = now;
    }
    if (end < start) end = start;

    return { start, end };
  };

  // Helper: SNR Badge Styling (Green >25 dB, Yellow 15-25 dB, Red <15 dB)
  const getSnrBadge = (snr) => {
    if (snr === null || snr === undefined || isNaN(snr)) {
      return 'bg-slate-800 text-slate-300 border-slate-700';
    }
    if (snr > 25) {
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    }
    if (snr >= 15) {
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    }
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  };

  // 10x Speed Timeline Playback Controller
  useEffect(() => {
    if (isTimelinePlaying) {
      timelineIntervalRef.current = setInterval(() => {
        setCurrentSliderTime(prev => {
          const step = 1000; // 100ms interval * 10x speed = 1000ms session time per tick
          const next = prev + step;
          if (next >= timelineRange.end) {
            setIsTimelinePlaying(false);
            return timelineRange.end;
          }
          return next;
        });
      }, 100);
    } else {
      if (timelineIntervalRef.current) {
        clearInterval(timelineIntervalRef.current);
        timelineIntervalRef.current = null;
      }
    }
    return () => {
      if (timelineIntervalRef.current) {
        clearInterval(timelineIntervalRef.current);
      }
    };
  }, [isTimelinePlaying, timelineRange.end]);

  // High-Frequency 100ms Waterfall Spectrogram Sampler
  useEffect(() => {
    const wfInterval = setInterval(() => {
      const counts = { ...waterfallCountsRef.current };
      waterfallCountsRef.current = {};
      setLatestWaterfallSlice(counts);
    }, 100);

    return () => clearInterval(wfInterval);
  }, []);

  // Save Preferences to LocalStorage

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_channel', String(channel));
    } catch {}
  }, [channel]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_auto_hop', String(isAutoHop));
    } catch {}
  }, [isAutoHop]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_sort_by', sortBy);
    } catch {}
  }, [sortBy]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_spectrum_band', spectrumBand);
    } catch {}
  }, [spectrumBand]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_gps_tagging', String(isGpsTagging));
    } catch {}
  }, [isGpsTagging]);

  useEffect(() => {
    try {
      localStorage.setItem('alfa_wifi_watchlist', JSON.stringify(watchlist));
    } catch {}
  }, [watchlist]);

  const toggleWatchlist = (mac) => {
    if (!mac) return;
    setWatchlist(prev => {
      const normalized = mac.toUpperCase();
      return prev.includes(normalized)
        ? prev.filter(m => m !== normalized)
        : [...prev, normalized];
    });
  };

  // Throttled Desktop Notification Dispatcher (Limit: 1 per minute per key)
  const sendDesktopNotification = (title, options = {}, throttleKey = null) => {
    if (!isDesktopAlerts) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const key = throttleKey || `${title}_${options.body || ''}`;
    const now = Date.now();
    const lastSent = notificationCooldownRef.current[key] || 0;

    // Cooldown check (60,000ms = 1 min)
    if (now - lastSent < 60000) {
      return;
    }

    notificationCooldownRef.current[key] = now;
    try {
      new Notification(title, options);
    } catch (err) {
      console.warn('Failed to dispatch desktop notification:', err);
    }
  };

  const handleToggleDesktopAlerts = async () => {
    if (!isDesktopAlerts) {
      if (typeof Notification !== 'undefined' && Notification.requestPermission) {
        try {
          const permission = await Notification.requestPermission();
          if (permission === 'granted') {
            setIsDesktopAlerts(true);
            try { localStorage.setItem('alfa_wifi_desktop_alerts', 'true'); } catch {}
            setStatusMessage('Desktop alerts enabled.');
            setStatusLevel('success');
          } else {
            setIsDesktopAlerts(false);
            try { localStorage.setItem('alfa_wifi_desktop_alerts', 'false'); } catch {}
            setStatusMessage('Desktop notifications permission denied in browser.');
            setStatusLevel('error');
          }
        } catch (err) {
          console.warn('Error requesting notification permission:', err);
        }
      } else {
        setStatusMessage('Desktop notifications are not supported in this browser environment.');
        setStatusLevel('info');
      }
    } else {
      setIsDesktopAlerts(false);
      try { localStorage.setItem('alfa_wifi_desktop_alerts', 'false'); } catch {}
      setStatusMessage('Desktop alerts disabled.');
      setStatusLevel('info');
    }
  };

  // Baseline Snapshot Controls
  const handleSaveBaseline = () => {
    const snapshot = saveBaselineSnapshot(devices, clients);
    setBaselineSnapshot(snapshot);
    setStatusMessage(`Baseline reference snapshot saved (${snapshot.deviceCount} APs, ${snapshot.clientCount} STAs).`);
    setStatusLevel('success');
  };

  const handleClearBaseline = () => {
    clearBaselineSnapshot();
    setBaselineSnapshot(null);
    setShowNewSinceBaseline(false);
    setStatusMessage('Baseline snapshot cleared.');
    setStatusLevel('info');
  };

  const isNewDeviceSinceBaseline = (item) => {
    if (!baselineSnapshot || !item) return false;
    const id = (item.bssid || item.clientMac || item.targetIdentifier || '').toUpperCase();
    if (id && !baselineSnapshot.knownBssids?.includes(id) && !baselineSnapshot.knownClientMacs?.includes(id)) {
      return true;
    }
    if (typeof item.firstSeenTimestamp === 'number') {
      return item.firstSeenTimestamp > (baselineSnapshot.timestamp || 0);
    }
    return false;
  };

  // Synchronize Annotation Editing with selectedItem
  useEffect(() => {
    if (selectedItem?.data) {
      const mac = (selectedItem.data.bssid || selectedItem.data.clientMac || '').toUpperCase();
      const ann = deviceAnnotations[mac];
      setEditNoteLabel(ann?.customLabel || '');
      setEditNoteColor(ann?.customColor || '');
      setEditNoteText(ann?.notes || '');
    } else {
      setIsEditingNote(false);
    }
  }, [selectedItem, deviceAnnotations]);

  const handleSaveAnnotation = () => {
    const mac = (selectedItem?.data?.bssid || selectedItem?.data?.clientMac || '').toUpperCase();
    if (!mac) return;
    const updated = saveDeviceAnnotation(mac, {
      customLabel: editNoteLabel.trim(),
      customColor: editNoteColor,
      notes: editNoteText.trim()
    });
    setDeviceAnnotations(updated);
    setIsEditingNote(false);
    setStatusMessage(`Saved annotation for ${mac}`);
    setStatusLevel('success');
  };

  const handleDeleteAnnotation = () => {
    const mac = (selectedItem?.data?.bssid || selectedItem?.data?.clientMac || '').toUpperCase();
    if (!mac) return;
    const updated = deleteDeviceAnnotation(mac);
    setDeviceAnnotations(updated);
    setEditNoteLabel('');
    setEditNoteColor('');
    setEditNoteText('');
    setIsEditingNote(false);
    setStatusMessage(`Removed annotation for ${mac}`);
    setStatusLevel('info');
  };

  const handleToggleStreamToDisk = async () => {
    if (isStreamingToDisk) {
      if (livePcapWriterRef.current) {
        try {
          const res = await livePcapWriterRef.current.close();
          setStatusMessage(`Live PCAP streaming stopped. Finalized ${res.packetCount} packets (${(res.bytesWritten / 1024).toFixed(1)} KB) directly on disk.`);
          setStatusLevel('success');
        } catch (e) {
          console.warn('Error closing PCAP stream:', e);
        }
        livePcapWriterRef.current = null;
      }
      setIsStreamingToDisk(false);
      setDiskStreamStats({ fileName: '', packetCount: 0, bytesWritten: 0 });
    } else {
      if (!LivePcapWriter.isSupported()) {
        setStatusMessage('File System Access API (showSaveFilePicker) is not supported in this browser.');
        setStatusLevel('error');
        return;
      }
      try {
        const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
        const writer = await LivePcapWriter.requestFileAndOpen(`alfa_live_${timestampStr}.pcap`);
        livePcapWriterRef.current = writer;
        setIsStreamingToDisk(true);
        setDiskStreamStats({ fileName: writer.fileName, packetCount: 0, bytesWritten: 24 });
        setStatusMessage(`Direct disk streaming initialized: ${writer.fileName} (In-memory buffer bypassed).`);
        setStatusLevel('success');
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('Failed to start live disk streaming:', err);
          setStatusMessage(`Disk streaming failed: ${err.message || err}`);
          setStatusLevel('error');
        }
      }
    }
  };

  // 15. Offline PCAP File Ingestion & Forensic Replay
  const handlePcapFileUpload = async (event) => {
    const file = event.target?.files?.[0];
    if (!file) return;

    try {
      setStatusLevel('info');
      setStatusMessage(`Parsing offline PCAP capture: ${file.name}...`);
      const parsed = await readPcapFile(file);

      if (!parsed || !parsed.packets || parsed.packets.length === 0) {
        setStatusLevel('error');
        setStatusMessage(`PCAP file ${file.name} contained 0 valid packet records.`);
        return;
      }

      if (sampleRef.current) exitSample();

      // If active monitoring is on, pause/stop it
      if (isMonitoring) {
        handleStopMonitor();
      }

      setReplayingPcapState({
        active: true,
        fileName: file.name,
        current: 0,
        total: parsed.packets.length,
        percent: 0,
        finished: false
      });

      // Stop previous replayer if active
      if (pcapReplayerRef.current) {
        pcapReplayerRef.current.stop();
        pcapReplayerRef.current = null;
      }

      const replayer = new PcapReplayer(parsed.packets, {
        rate: 500,
        batchSize: 50,
        onBatch: (batch) => {
          // Pre-Worker Filtering check
          const filteredBatch = batch.filter(buf => fastFilterPacket(buf, filterSettingsRef.current));
          if (filteredBatch.length === 0) return;

          // Offload to Web Worker if active
          if (parserWorkerRef.current) {
            parserWorkerRef.current.postMessage({
              type: 'PARSE_BATCH',
              buffers: filteredBatch,
              channel: channelRef.current
            });
          } else {
            // Main-thread fallback
            for (const buf of filteredBatch) {
              try {
                const parsedFrame = parse80211Frame(buf);
                if (parsedFrame) {
                  if (typeof parsedFrame.duration === 'number' && parsedFrame.duration > 0) {
                    simAirtimeTrackerRef.current.addFrame(parsedFrame.duration, Date.now());
                    setAirtimePercent(simAirtimeTrackerRef.current.getAirtime().airtimePercent);
                  }
                  if (!parsedFrame.channel) parsedFrame.channel = channelRef.current;
                  channelStatsRef.current[parsedFrame.channel] = (channelStatsRef.current[parsedFrame.channel] || 0) + 1;
                  waterfallCountsRef.current[parsedFrame.channel] = (waterfallCountsRef.current[parsedFrame.channel] || 0) + 1;
                  pendingFramesRef.current.push(parsedFrame);
                  checkDeauthAttack(parsedFrame);
                }
              } catch (e) {}
            }
          }

          // Accumulate in raw packets ref
          for (const buf of batch) {
            if (rawPacketsRef.current.push(buf)) setPcapBufferFull(true);
            packetCountRef.current += 1;
            byteCountRef.current += buf.byteLength || buf.length || 0;
          }
          lastPacketTimeRef.current = Date.now();
        },
        onProgress: ({ current, total, percent }) => {
          setReplayingPcapState(prev => prev ? { ...prev, current, total, percent } : null);
        },
        onComplete: ({ total }) => {
          if (parserWorkerRef.current) {
            parserWorkerRef.current.postMessage({ type: 'FLUSH' });
          }
          setReplayingPcapState(prev => prev ? {
            ...prev,
            active: false,
            finished: true,
            current: total,
            percent: 100
          } : null);
          setStatusLevel('success');
          setStatusMessage(`Offline PCAP replay finished: ${total.toLocaleString()} packets successfully analyzed.`);
        },
        onError: (err) => {
          console.error('PCAP replay error:', err);
          setStatusLevel('error');
          setStatusMessage(`PCAP replay error: ${err.message || err}`);
          setReplayingPcapState(null);
        }
      });

      pcapReplayerRef.current = replayer;
      replayer.start();
    } catch (err) {
      console.error('Failed to load PCAP file:', err);
      setStatusLevel('error');
      setStatusMessage(`Failed to parse PCAP file: ${err.message || err}`);
    } finally {
      if (event.target) {
        event.target.value = '';
      }
    }
  };

  const handleStopPcapReplay = () => {
    if (pcapReplayerRef.current) {
      pcapReplayerRef.current.stop();
      pcapReplayerRef.current = null;
    }
    setReplayingPcapState(null);
    setStatusLevel('info');
    setStatusMessage('Offline PCAP replay aborted.');
  };

  // Close live PCAP writer & replayer on unmount
  useEffect(() => {
    return () => {
      if (livePcapWriterRef.current) {
        livePcapWriterRef.current.close().catch(() => {});
        livePcapWriterRef.current = null;
      }
      if (pcapReplayerRef.current) {
        pcapReplayerRef.current.stop();
        pcapReplayerRef.current = null;
      }
    };
  }, []);

  // Periodic Watchlist Missing Device Monitor (>60s Inactivity)
  useEffect(() => {
    if (sample || !isDesktopAlerts || watchlist.length === 0) return;
    const now = Date.now();

    for (const mac of watchlist) {
      const upMac = mac.toUpperCase();
      const ap = devices[upMac] || Object.values(devices).find(d => (d.bssid || '').toUpperCase() === upMac);
      const cli = clients[upMac] || Object.values(clients).find(c => (c.clientMac || '').toUpperCase() === upMac);
      const node = ap || cli;

      if (node && node.lastSeen) {
        let isMissing = false;
        if (typeof node.firstSeenTimestamp === 'number' && typeof node.lastSeenTimestamp === 'number') {
          if (now - node.lastSeenTimestamp > 60000) isMissing = true;
        }
        if (!isMissing) {
          const parts = node.lastSeen.split(/[:.]/);
          if (parts.length >= 3) {
            const lastSeenDate = new Date();
            lastSeenDate.setHours(parseInt(parts[0], 10), parseInt(parts[1], 10), parseInt(parts[2], 10), parseInt(parts[3] || 0, 10));
            if (now - lastSeenDate.getTime() > 60000) {
              isMissing = true;
            }
          }
        }

        if (isMissing) {
          const vendor = node.vendor || getVendor(upMac);
          const vendorLabel = vendor && vendor !== 'Unknown' && vendor !== 'Unknown OUI' ? ` (${vendor})` : '';
          sendDesktopNotification("Device Missing", {
            body: `Watchlist device ${upMac}${vendorLabel} is no longer in range.`
          }, `missing_${upMac}`);
          evaluateAndExecuteRules(rulesRef.current, node, RULE_EVENT_TYPES.DEVICE_DISCONNECTED);
        }
      }
    }
  }, [nowTick, watchlist, isDesktopAlerts, devices, clients]);

  // Geolocation API: Watch Position
  useEffect(() => {
    if (isGpsTagging) {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          gpsWatchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
              if (pos && pos.coords) {
                const coords = {
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                  accuracy: pos.coords.accuracy,
                  altitude: pos.coords.altitude || 0
                };
                gpsCoordsRef.current = coords;
                setCurrentGps(coords);
              }
            },
            (err) => {
              console.warn('Geolocation error:', err?.message);
              setStatusMessage(`GPS notice: ${err?.message || 'Position unavailable'}`);
              setStatusLevel('info');
            },
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
          );
        } catch (e) {
          console.warn('Geolocation exception:', e);
        }
      } else {
        setStatusMessage('Geolocation API is not supported in this browser environment.');
        setStatusLevel('info');
      }
    } else {
      if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        } catch {}
        gpsWatchIdRef.current = null;
      }
      gpsCoordsRef.current = { latitude: null, longitude: null, accuracy: null, altitude: 0 };
      setCurrentGps({ latitude: null, longitude: null, accuracy: null, altitude: 0 });
    }

    return () => {
      if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        } catch {}
        gpsWatchIdRef.current = null;
      }
    };
  }, [isGpsTagging]);



  // 1. Throttling Flush: updates React state with dynamic throttle (500ms -> 1500ms when >200 devices)
  useEffect(() => {
    let timerId = null;

    const flush = () => {
      const pending = pendingFramesRef.current;
      if (pending.length > 0) {
        pendingFramesRef.current = [];

        // Flush channel utilization and handshake state
        setChannelStats({ ...channelStatsRef.current });
        setHandshakes({ ...handshakeTrackerRef.current.handshakes });

        // Update Layer 3 mappings from pending frames
        for (const frame of pending) {
          if (frame && frame.l3Metadata) {
            const m = frame.l3Metadata;
            setLayer3Mappings(prev => {
              const next = [...prev];
              const idx = next.findIndex(item => item.mac === m.mac && item.ip === m.ip);
              const entry = {
                id: `${m.mac}-${m.ip}`,
                mac: m.mac,
                ip: m.ip,
                hostname: m.hostname || null,
                protocol: m.protocol,
                bssid: frame.bssid || '—',
                channel: frame.channel || channelRef.current,
                vendor: lookupVendor(m.mac),
                lastSeen: frame.lastSeen || frame.timestamp || new Date().toLocaleTimeString()
              };
              if (idx >= 0) {
                next[idx] = { ...next[idx], ...entry, hostname: entry.hostname || next[idx].hostname };
              } else {
                next.unshift(entry);
              }
              return next.slice(0, 500);
            });
          }
        }

        // Update APs dictionary
        setDevices(prevDevices => {
          const nextDevices = { ...prevDevices };
          for (const frame of pending) {
            if (!frame || !frame.bssid || frame.bssid === 'FF:FF:FF:FF:FF:FF' || frame.bssid === '00:00:00:00:00:00') {
              continue;
            }
            const existing = nextDevices[frame.bssid];
            const hasHs = handshakeTrackerRef.current.hasHandshake(frame.bssid);
            // A station's frame carries the station's signal, not the AP's
            const fromAp = transmittedByAp(frame);
            const heard = fromAp && frame.rssi ? frame.rssi : null;
            const currentRssi = heard ?? existing?.rssi ?? null;
            const existingHistory = existing?.rssiHistory || [];
            const nextHistory = heard === null ? existingHistory : [...existingHistory, heard].slice(-15);
            const signalSeries = appendSignal(existing?.signalSeries, Date.now(), heard);

            const isDescriptor = isDescriptorFrame(frame);
            const isFrameHidden = isDescriptor && (!frame.ssid || frame.ssid === '<Hidden SSID>' || frame.ssid === '<Unknown>');
            const currentGps = gpsCoordsRef.current;
            const resolvedIp = frame.ipAddress || (frame.l3Metadata?.mac === frame.bssid ? frame.l3Metadata.ip : (existing?.ipAddress || null));

            if (existing) {
              const keepSsid = (existing.ssid && existing.ssid !== '<Hidden SSID>' && existing.ssid !== '<Unknown>')
                ? existing.ssid
                : (!isFrameHidden ? frame.ssid : existing.ssid);

              nextDevices[frame.bssid] = {
                ...existing,
                ssid: keepSsid,
                ...apDescriptorFields(existing, frame),
                signalSeries,
                isMixedMode: Boolean(existing.isMixedMode || frame.isMixedMode),
                roaming: {
                  k: Boolean(existing.roaming?.k || frame.roaming?.k),
                  v: Boolean(existing.roaming?.v || frame.roaming?.v),
                  r: Boolean(existing.roaming?.r || frame.roaming?.r)
                },
                mfp: frame.mfp || existing.mfp || null,
                isMfpCapable: Boolean(existing.isMfpCapable || frame.isMfpCapable),
                isMfpRequired: Boolean(existing.isMfpRequired || frame.isMfpRequired),
                isWifi6: Boolean(existing.isWifi6 || frame.isWifi6),
                heCapabilities: frame.heCapabilities || existing.heCapabilities || null,
                bssColor: (frame.bssColor !== undefined && frame.bssColor !== null) ? frame.bssColor : (existing.bssColor ?? null),
                bssColorDisabled: (frame.bssColorDisabled !== undefined && frame.bssColorDisabled !== null) ? frame.bssColorDisabled : (existing.bssColorDisabled ?? false),
                rssi: currentRssi,
                noiseFloor: (frame.noiseFloor !== null && frame.noiseFloor !== undefined) ? frame.noiseFloor : existing.noiseFloor,
                snr: (frame.snr !== null && frame.snr !== undefined) ? frame.snr : (existing.snr !== undefined ? existing.snr : (currentRssi != null && existing.noiseFloor != null ? currentRssi - existing.noiseFloor : null)),
                rssiHistory: nextHistory,
                channel: isDescriptor ? frame.channel || existing.channel : existing.channel || frame.channel,
                firstSeenTimestamp: existing.firstSeenTimestamp || Date.now(),
                lastSeen: frame.lastSeen || frame.timestamp || existing.lastSeen,
                lastSeenTimestamp: Date.now(),
                packetCount: (existing.packetCount || 1) + 1,
                vendor: existing.vendor || getVendor(frame.bssid),
                type: frame.type || existing.type,
                hasHandshake: existing.hasHandshake || hasHs,
                originalHidden: Boolean(existing.originalHidden || (isFrameHidden && !existing.unmaskedSsid)),
                ...(fromAp ? mergeFix(existing, { rssi: frame.rssi, fix: currentGps }) : {}),
                ipAddress: resolvedIp
              };
            } else {
              const newAp = {
                bssid: frame.bssid,
                sourceMac: frame.sourceMac || frame.source,
                ssid: frame.ssid || '<Unknown>',
                ...apDescriptorFields(null, frame),
                signalSeries,
                isMixedMode: Boolean(frame.isMixedMode),
                isWifi6: Boolean(frame.isWifi6),
                heCapabilities: frame.heCapabilities || null,
                bssColor: (frame.bssColor !== undefined && frame.bssColor !== null) ? frame.bssColor : null,
                bssColorDisabled: Boolean(frame.bssColorDisabled),
                roaming: frame.roaming || { k: false, v: false, r: false },
                mfp: frame.mfp || null,
                isMfpCapable: Boolean(frame.isMfpCapable),
                isMfpRequired: Boolean(frame.isMfpRequired),
                rssi: currentRssi,
                noiseFloor: (frame.noiseFloor !== null && frame.noiseFloor !== undefined) ? frame.noiseFloor : null,
                snr: (frame.snr !== null && frame.snr !== undefined) ? frame.snr : null,
                rssiHistory: nextHistory,
                channel: frame.channel || channelRef.current,
                firstSeen: frame.timestamp,
                firstSeenTimestamp: Date.now(),
                lastSeen: frame.lastSeen || frame.timestamp,
                lastSeenTimestamp: Date.now(),
                packetCount: 1,
                vendor: getVendor(frame.bssid),
                type: frame.type || 'Management',
                hasHandshake: hasHs,
                originalHidden: isFrameHidden,
                ...(fromAp ? mergeFix(null, { rssi: frame.rssi, fix: currentGps }) : {}),
                ipAddress: resolvedIp
              };
              evaluateAndExecuteRules(rulesRef.current, newAp, RULE_EVENT_TYPES.DEVICE_CONNECTED);
              nextDevices[frame.bssid] = newAp;
            }
          }

          // Also map any direct L3 sender MAC to AP if matching
          for (const frame of pending) {
            if (frame?.l3Metadata?.mac && nextDevices[frame.l3Metadata.mac]) {
              nextDevices[frame.l3Metadata.mac].ipAddress = frame.l3Metadata.ip;
            }
          }

          // Correlate undisclosed / hidden AP SSIDs using discovery queries & association frames
          for (const frame of pending) {
            correlateHiddenAp(nextDevices, frame);
          }

          // Run Rogue AP / Evil Twin heuristics across discovered APs
          const { rogueSuspects: detectedRogues, flaggedBssids } = detectRogueAps(nextDevices);
          setRogueSuspects(detectedRogues);
          for (const bssid of Object.keys(nextDevices)) {
            if (flaggedBssids[bssid]) {
              nextDevices[bssid].isRogueSuspect = true;
              nextDevices[bssid].rogueReason = flaggedBssids[bssid].reason;
              evaluateAndExecuteRules(rulesRef.current, { bssid, ssid: nextDevices[bssid].ssid, reason: flaggedBssids[bssid].reason }, RULE_EVENT_TYPES.ANOMALY_DETECTED);
            } else {
              nextDevices[bssid].isRogueSuspect = false;
              nextDevices[bssid].rogueReason = null;
            }
          }

          pruneOldestEntries(nextDevices, MAX_TRACKED_NODES);
          deviceCountRef.current = Object.keys(nextDevices).length;
          return nextDevices;
        });

        // Update Clients dictionary (Station tracking)
        setClients(prevClients => {
          const nextClients = { ...prevClients };
          const currentGps = gpsCoordsRef.current;
          for (const frame of pending) {
            if (!frame || !frame.stationMac || frame.stationMac === 'FF:FF:FF:FF:FF:FF' || frame.stationMac === '00:00:00:00:00:00') {
              continue;
            }
            const existing = nextClients[frame.stationMac];
            const associatedBssid = (frame.bssid && frame.bssid !== 'FF:FF:FF:FF:FF:FF' && frame.bssid !== '00:00:00:00:00:00')
              ? frame.bssid
              : (existing?.bssid || 'Probing / Unassociated');

            const currentRssi = frame.rssi || existing?.rssi || -60;
            const existingHistory = existing?.rssiHistory || [];
            const nextHistory = [...existingHistory, currentRssi].slice(-15);

            const existingProbes = existing?.probedSsids || (existing?.probedSsid ? [existing.probedSsid] : []);
            const nextProbes = [...existingProbes];
            if (frame.ssid && frame.ssid !== '<Wildcard Probe>' && frame.ssid !== '<Hidden SSID>' && frame.ssid !== '<Unknown>' && frame.ssid !== '-') {
              if (!nextProbes.includes(frame.ssid)) {
                nextProbes.push(frame.ssid);
              }
            }
            const isProbing = Boolean(existing?.isProbing || frame.type === 'Probe Req' || nextProbes.length > 0);

            const clientIp = frame.ipAddress || (frame.l3Metadata?.mac === frame.stationMac ? frame.l3Metadata.ip : (existing?.ipAddress || null));
            const clientHost = frame.dhcpHostname || (frame.l3Metadata?.mac === frame.stationMac ? frame.l3Metadata.hostname : (existing?.dhcpHostname || null));

            if (existing) {
              nextClients[frame.stationMac] = {
                ...existing,
                bssid: associatedBssid,
                rssi: currentRssi,
                noiseFloor: (frame.noiseFloor !== null && frame.noiseFloor !== undefined) ? frame.noiseFloor : existing.noiseFloor,
                snr: (frame.snr !== null && frame.snr !== undefined) ? frame.snr : (existing.snr !== undefined ? existing.snr : (currentRssi != null && existing.noiseFloor != null ? currentRssi - existing.noiseFloor : null)),
                rssiHistory: nextHistory,
                signalSeries: appendSignal(existing.signalSeries, Date.now(), frame.sourceMac && frame.sourceMac !== frame.stationMac ? null : frame.rssi),
                channel: frame.channel || existing.channel,
                firstSeenTimestamp: existing.firstSeenTimestamp || Date.now(),
                lastSeen: frame.lastSeen || frame.timestamp || existing.lastSeen,
                lastSeenTimestamp: Date.now(),
                packetCount: (existing.packetCount || 1) + 1,
                vendor: frame.vendor || existing.vendor,
                probedSsid: frame.ssid && frame.ssid !== '<Wildcard Probe>' && frame.ssid !== '<Unknown>' ? frame.ssid : existing.probedSsid,
                probedSsids: nextProbes,
                signature: frame.signature || existing.signature || null,
                tagSequence: frame.tagSequence || existing.tagSequence || [],
                isProbing,
                ...mergeFix(existing, { rssi: frame.rssi, fix: currentGps }),
                ipAddress: clientIp,
                dhcpHostname: clientHost
              };
            } else {
              const newCli = {
                clientMac: frame.stationMac,
                bssid: associatedBssid,
                rssi: currentRssi,
                noiseFloor: (frame.noiseFloor !== null && frame.noiseFloor !== undefined) ? frame.noiseFloor : null,
                snr: (frame.snr !== null && frame.snr !== undefined) ? frame.snr : null,
                rssiHistory: [currentRssi],
                channel: frame.channel || channelRef.current,
                firstSeen: frame.timestamp,
                firstSeenTimestamp: Date.now(),
                lastSeen: frame.lastSeen || frame.timestamp,
                lastSeenTimestamp: Date.now(),
                packetCount: 1,
                vendor: frame.vendor || getVendor(frame.stationMac),
                probedSsid: frame.ssid || null,
                probedSsids: nextProbes,
                signature: frame.signature || null,
                tagSequence: frame.tagSequence || [],
                isProbing,
                ...mergeFix(null, { rssi: frame.rssi, fix: currentGps }),
                ipAddress: clientIp,
                dhcpHostname: clientHost
              };
              evaluateAndExecuteRules(rulesRef.current, newCli, RULE_EVENT_TYPES.DEVICE_CONNECTED);
              nextClients[frame.stationMac] = newCli;
            }
          }

          // Also map any direct L3 sender MAC to Client if matching
          for (const frame of pending) {
            if (frame?.l3Metadata?.mac && nextClients[frame.l3Metadata.mac]) {
              nextClients[frame.l3Metadata.mac].ipAddress = frame.l3Metadata.ip;
              if (frame.l3Metadata.hostname) {
                nextClients[frame.l3Metadata.mac].dhcpHostname = frame.l3Metadata.hostname;
              }
            }
          }
          pruneOldestEntries(nextClients, MAX_TRACKED_NODES);
          return nextClients;
        });

        // Track Client Roaming Handoffs
        const newRoams = [];
        const currentNowTs = Date.now();
        for (const frame of pending) {
          if (!frame || !frame.stationMac || frame.stationMac === 'FF:FF:FF:FF:FF:FF' || frame.stationMac === '00:00:00:00:00:00') {
            continue;
          }
          const isDataOrAssoc = frame.frameCategory === 'Data' || frame.type === 'Data' || frame.type === 'QoS Data' || frame.type === 'Reassoc Req';
          const targetBssid = (frame.bssid && frame.bssid !== 'FF:FF:FF:FF:FF:FF' && frame.bssid !== '00:00:00:00:00:00') ? frame.bssid : null;

          if (isDataOrAssoc && targetBssid) {
            const clientMac = frame.stationMac.toUpperCase();
            const prev = clientApTrackingRef.current[clientMac];
            const frameTs = typeof frame.timestampTs === 'number' ? frame.timestampTs : currentNowTs;

            if (prev && prev.bssid && prev.bssid.toUpperCase() !== targetBssid.toUpperCase()) {
              const roamTimeMs = Math.max(1, frameTs - prev.lastSeenTs);
              if (roamTimeMs <= 30000) { // within last 30 seconds
                newRoams.push({
                  id: `roam_${currentNowTs}_${Math.random().toString(36).substr(2, 6)}`,
                  clientMac: frame.stationMac,
                  fromBssid: prev.bssid,
                  toBssid: targetBssid,
                  roamTime: roamTimeMs,
                  timestamp: frame.timestamp || frame.lastSeen || new Date().toLocaleTimeString(),
                  channel: frame.channel || channelRef.current
                });
              }
            }

            clientApTrackingRef.current[clientMac] = {
              bssid: targetBssid,
              lastSeenTs: frameTs,
              lastSeenTimeStr: frame.timestamp || frame.lastSeen
            };
          }
        }

        // Keep the roaming-tracking map bounded too (one entry per client MAC seen)
        pruneOldestEntries(clientApTrackingRef.current, MAX_TRACKED_NODES, 'lastSeenTs');

        if (newRoams.length > 0) {
          setRoamHistory(prev => [...newRoams, ...prev].slice(0, 500));
        }

        setFrames(prev => [...pending.slice(-100), ...prev].slice(0, 500));
        setRawHexLogs(prev => [
          ...pending.slice(-30).map(f => `[${f.timestamp || f.lastSeen}] CH ${f.channel} | ${f.type} | RSSI: ${f.rssi}dBm | ${f.stationMac ? `STA: ${f.stationMac} -> ` : ''}BSSID: ${f.bssid}`),
          ...prev
        ].slice(0, 200));

        // Collect observed cleartext DNS and HTTP metadata streams
        const newMetadata = pending
          .filter(f => f && f.cleartextMetadata)
          .map(f => f.cleartextMetadata);
        if (newMetadata.length > 0) {
          setCleartextMetadata(prev => [...newMetadata, ...prev].slice(0, 300));
        }
      }

      // Adaptive throttle: if total tracked devices exceed 200, flush state every 1500ms to eliminate UI stutter
      const nextDelay = deviceCountRef.current > 200 ? 1500 : 500;
      timerId = setTimeout(flush, nextDelay);
    };

    timerId = setTimeout(flush, 500);
    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // 2. PPS & Throughput Telemetry Calculation Loop (Rolling 60s)
  useEffect(() => {
    const ppsInterval = setInterval(() => {
      const currentPps = packetCountRef.current;
      const currentBps = byteCountRef.current;
      packetCountRef.current = 0;
      byteCountRef.current = 0;

      setPacketsPerSec(currentPps);
      setBytesPerSec(currentBps);
      setNowTick(Date.now());
    }, 1000);

    return () => clearInterval(ppsInterval);
  }, []);

  // 3. Auto-Hop Channel Loop
  useEffect(() => {
    if (hopIntervalRef.current) {
      clearInterval(hopIntervalRef.current);
      hopIntervalRef.current = null;
    }

    if (isAutoHop && isMonitoring) {
      let hopIndex = 0;
      hopIntervalRef.current = setInterval(async () => {
        if (isRetuningRef.current) return;
        hopIndex = (hopIndex + 1) % HOP_CHANNELS.length;
        const nextCh = HOP_CHANNELS[hopIndex];
        
        channelRef.current = nextCh;
        setChannel(nextCh);

        if (isConnected && deviceRef.current) {
          try {
            isRetuningRef.current = true;
            await retuneChannel(deviceRef.current, nextCh, 20, 0);
          } catch (e) {
            console.warn('Auto-hop retune failed:', e);
          } finally {
            isRetuningRef.current = false;
          }
        }
      }, 500);
    }

    return () => {
      if (hopIntervalRef.current) {
        clearInterval(hopIntervalRef.current);
        hopIntervalRef.current = null;
      }
    };
  }, [isAutoHop, isMonitoring, isConnected]);

  // 4. WIDS Check Helper
  // Highest standard 802.11 reason code is in the 60s; attacks use low codes (1, 7).
  const MAX_VALID_DEAUTH_REASON = 66;
  const DEAUTH_FLOOD_THRESHOLD = 12; // frames to one victim within the window
  const checkDeauthAttack = (frame) => {
    if (!frame.isDeauth) return;

    // Reject corrupted frames. accept-bad-FCS lets malformed frames through, and a
    // genuine deauth/disassoc always carries a defined reason code — a garbage code
    // (e.g. 40634) means the frame is noise, not an attack.
    if (frame.reasonCode == null || frame.reasonCode < 1 || frame.reasonCode > MAX_VALID_DEAUTH_REASON) {
      return;
    }

    // Count per victim (station + AP), not globally — otherwise ordinary disassoc /
    // band-steering traffic across many networks in a dense area trips the threshold.
    const target = frame.stationMac || frame.destinationMac;
    const ap = frame.bssid;
    if (!target || !ap || target === 'Broadcast') return;

    const key = `${target}|${ap}`;
    const nowTs = Date.now();
    const events = deauthEventsRef.current;
    const recent = (events.get(key) || []).filter(t => nowTs - t <= 5000);
    recent.push(nowTs);
    events.set(key, recent);

    // Opportunistically prune other stale buckets so the map does not grow unbounded
    if (events.size > 256) {
      for (const [k, ts] of events) {
        if (!ts.some(t => nowTs - t <= 5000)) events.delete(k);
      }
    }

    if (recent.length >= DEAUTH_FLOOD_THRESHOLD) {
      const anomalyPayload = {
        count: recent.length,
        target,
        ap,
        reason: frame.reasonDescription || 'Deauthentication flood',
        timestamp: frame.timestamp
      };

      setDeauthAlert(anomalyPayload);

      sendDesktopNotification("Anomaly Detected", {
        body: "Unusual volume of link-state frames detected."
      }, "wids_link_state_anomaly");

      evaluateAndExecuteRules(rulesRef.current, anomalyPayload, RULE_EVENT_TYPES.ANOMALY_DETECTED);
    }
  };

  // 4b. Hardware Heartbeat Watchdog & Autonomous Reconnect
  useEffect(() => {
    if (!isConnected || !isMonitoring || isPaused || replayingPcapState?.active) {
      return;
    }

    const watchdogInterval = setInterval(async () => {
      if (isWatchdogRecovering) return;
      const elapsed = Date.now() - lastPacketTimeRef.current;
      if (elapsed > 5000) {
        setIsWatchdogRecovering(true);
        setStatusLevel('warning');
        setStatusMessage('Hardware unresponsive. Attempting to reconnect...');

        try {
          // Attempt soft retune on current radio instance
          if (deviceRef.current && typeof deviceRef.current.retune === 'function') {
            await deviceRef.current.retune(channelRef.current);
            lastPacketTimeRef.current = Date.now();
            setStatusMessage('No packets received — re-tuned radio, still waiting for RX data. Check channel, antenna, or driver support.');
            setStatusLevel('warning');
            setIsWatchdogRecovering(false);
            return;
          }

          // If radio instance lost, try to re-initialize with granted WebUSB device
          if (typeof navigator !== 'undefined' && navigator.usb) {
            const grantedDevices = await navigator.usb.getDevices();
            const targetDev = grantedDevices.find(d => 
              (activeDeviceProfile && d.vendorId === activeDeviceProfile.vendorId && d.productId === activeDeviceProfile.productId) ||
              (deviceRef.current && d.vendorId === deviceRef.current.vendorId && d.productId === deviceRef.current.productId)
            );
            if (targetDev) {
              await targetDev.open();
              if (targetDev.configuration === null) {
                await targetDev.selectConfiguration(1);
              }
              await targetDev.claimInterface(0);
              lastPacketTimeRef.current = Date.now();
              setStatusMessage('Hardware reconnected via WebUSB handle.');
              setStatusLevel('success');
              setIsWatchdogRecovering(false);
              return;
            }
          }
        } catch (recErr) {
          console.warn('Watchdog auto-reconnect failed:', recErr);
        }

        // Recovery failed - gracefully reset UI to Disconnected state
        await handleDisconnect();
        setStatusMessage('Hardware unresponsive. Device disconnected.');
        setStatusLevel('error');
        setIsWatchdogRecovering(false);
      }
    }, 2000);

    return () => clearInterval(watchdogInterval);
  }, [isConnected, isMonitoring, isPaused, replayingPcapState, activeDeviceProfile, isWatchdogRecovering]);

  const handleSelectAdapterPreset = (preset) => {
    setAdapterPreset(preset);
    try { localStorage.setItem('alfa_wifi_adapter_preset', preset); } catch {}
    if (!isConnected) {
      const isPau09 = preset === 'pau09';
      setActiveDeviceProfile(isPau09 ? getDeviceProfile(0x148F, 0x5572) : (preset === 'alfa' ? getDeviceProfile(0x0BDA, 0x8812) : null));
      setHardwareStatus({ chipsetModel: null, temperatureC: null });
      setStatusLevel('info');
      setStatusMessage(
        isPau09
          ? 'Hardware preset switched to Panda Wireless PAU09 (Ralink RT5572 — VID 0x148F : PID 0x5572).'
          : preset === 'alfa'
          ? 'Hardware preset switched to Alfa AWUS036ACH (Realtek RTL8812AU — VID 0x0BDA : PID 0x8812).'
          : 'Hardware preset switched to Auto-Detect (All supported Realtek, Ralink & MediaTek USB adapters).'
      );
    }
  };

  // 5. RF Simulation Ingestion Loop

  // 6. Connect Hardware via WebUSB
  const handleConnect = async () => {
    if (sampleRef.current) return;
    setStatusMessage(null);
    setAdapterDisconnectedAlert(false);

    // Instantly clear any active channel hopping interval
    if (hopIntervalRef.current) {
      clearInterval(hopIntervalRef.current);
      hopIntervalRef.current = null;
    }
    setIsAutoHop(false);

    if (!navigator.usb) {
      setStatusLevel('error');
      setStatusMessage('WebUSB is not supported in this browser. Please use Chrome, Edge, or Chromium.');
      return;
    }

    try {
      setChipsetStatus('Requesting WebUSB...');
      const customFilters = adapterPreset === 'pau09'
        ? [{ vendorId: 0x148F, productId: 0x5572 }, { vendorId: 0x148F, productId: 0x5370 }]
        : adapterPreset === 'alfa'
        ? [{ vendorId: 0x0BDA, productId: 0x8812 }, { vendorId: 0x0BDA, productId: 0x8813 }, { vendorId: 0x0BDA, productId: 0x881A }, { vendorId: 0x0BDA, productId: 0x0811 }]
        : null;
      const dev = await connectAlfaDevice(customFilters);
      setDevice(dev);
      deviceRef.current = dev;
      setIsConnected(true);
      const profile = dev.profile || getDeviceProfile(dev.vendorId, dev.productId);
      setActiveDeviceProfile(profile);
      const model = profile.chipsetName || dev.chipsetModel || identifyChipsetModel(dev) || 'RTL8812AU';
      setChipsetStatus(`Connected: ${model}`);

      // Query Hardware Endpoint Introspection
      try {
        const intro = await queryHardwareIntrospection(dev, dev.device);
        setHardwareStatus(intro);
      } catch (introErr) {
        console.warn('Hardware introspection notice:', introErr);
      }

      setStatusLevel('success');
      setStatusMessage(`${model} adapter connected via WebUSB.`);
    } catch (err) {
      console.warn('Alfa connect error:', err);
      const msg = (err && (err.message || String(err))) || '';
      const lower = msg.toLowerCase();
      if (err.name === 'NotFoundError') {
        setStatusLevel('info');
        setStatusMessage('Device selection prompt cancelled.');
        setChipsetStatus('Idle / Disconnected');
      } else if (
        err.name === 'SecurityError' ||
        err.name === 'NetworkError' ||
        lower.includes('claim') ||
        lower.includes('access denied') ||
        // nusb / wasm WebUSB bring-up failures: the browser could not open or
        // claim the adapter's interface (the generic "nusb from_js failed:
        // WebUSB error"). On Windows this is almost always the driver binding.
        lower.includes('nusb') ||
        lower.includes('webusb error') ||
        lower.includes('from_js') ||
        lower.includes('unable to claim') ||
        lower.includes('transfer')
      ) {
        const driverErrMsg = 'Could not claim the adapter over WebUSB. On Windows the RTL8812AU must be bound to the WinUSB driver using Zadig (it replaces the native Realtek driver). Also make sure no other tab or app is currently using the adapter.';
        setStatusLevel('error');
        setStatusMessage(driverErrMsg);
        setChipsetStatus('Driver Setup Required');
        setSetupGuideError(`${driverErrMsg}\n\nOriginal error: ${msg}`);
        setIsSetupGuideOpen(true);
      } else {
        setStatusLevel('error');
        setStatusMessage(`Connection failed: ${msg}`);
        setChipsetStatus('Error');
      }
    }
  };

  // 7. Disconnect Hardware
  const handleDisconnect = async () => {
    isCapturingRef.current = false;
    setIsMonitoring(false);
    setIsPaused(false);
    setIsAutoHop(false);
    setActiveDeviceProfile(null);

    if (hopIntervalRef.current) {
      clearInterval(hopIntervalRef.current);
      hopIntervalRef.current = null;
    }

    if (device) {
      try {
        if (typeof device.shutdownMonitor === 'function') {
          await device.shutdownMonitor();
        }
        if (typeof device.free === 'function') {
          device.free();
        }
      } catch (e) {
        console.warn('Device cleanup error:', e);
      }
    }

    if (parserWorkerRef.current) {
      parserWorkerRef.current.terminate();
      parserWorkerRef.current = null;
    }

    setDevice(null);
    deviceRef.current = null;
    setIsConnected(false);
    setChipsetStatus('Disconnected');
    setAirtimePercent(0);
    setHardwareStatus({ chipsetModel: null, temperatureC: null });
    setStatusLevel('info');
    setStatusMessage('Adapter disconnected.');
  };

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.usb?.addEventListener) return undefined;
    const onUnplug = async (event) => {
      if (!isSameUsbDevice(deviceRef.current, event.device)) return;
      isCapturingRef.current = false;
      await disconnectRef.current?.();
      setAdapterDisconnectedAlert(true);
      setStatusLevel('error');
      setStatusMessage('Adapter disconnected. Please reconnect.');
    };
    navigator.usb.addEventListener('disconnect', onUnplug);
    return () => navigator.usb.removeEventListener('disconnect', onUnplug);
  }, []);
  const disconnectRef = useRef(null);
  disconnectRef.current = handleDisconnect;

  // Full teardown on unmount. The workbench is conditionally mounted, so switching
  // tools mid-capture unmounts it — if we only killed the worker the RX loop would
  // keep running on a dead component and the USB interface would stay claimed
  // (blocking the next connect). Stop the loop, release the radio, kill the worker.
  useEffect(() => {
    return () => {
      isCapturingRef.current = false;
      if (hopIntervalRef.current) {
        clearInterval(hopIntervalRef.current);
        hopIntervalRef.current = null;
      }
      const radio = deviceRef.current;
      deviceRef.current = null;
      if (radio) {
        // shutdownMonitor is async; free() only after it settles to avoid freeing
        // the WASM handle mid-operation.
        Promise.resolve()
          .then(() => radio.shutdownMonitor?.())
          .catch(() => {})
          .finally(() => { try { radio.free?.(); } catch (e) {} });
      }
      if (parserWorkerRef.current) {
        parserWorkerRef.current.terminate();
        parserWorkerRef.current = null;
      }
    };
  }, []);

  // 8. Robust Asynchronous Read Loop (Web Worker Offload)
  const startRxLoop = async (radio) => {
    isCapturingRef.current = true;

    // Instantiate parser worker if supported
    if (!parserWorkerRef.current && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(new URL('../../workers/parserWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => {
          if (e.data && e.data.type === 'BATCH_PARSED') {
            if (typeof e.data.airtimePercent === 'number') {
              setAirtimePercent(e.data.airtimePercent);
            }
            if (Array.isArray(e.data.layer3Mappings) && e.data.layer3Mappings.length > 0) {
              setLayer3Mappings(prev => {
                const next = [...prev];
                for (const m of e.data.layer3Mappings) {
                  const idx = next.findIndex(item => item.mac === m.mac && item.ip === m.ip);
                  const entry = {
                    id: `${m.mac}-${m.ip}`,
                    mac: m.mac,
                    ip: m.ip,
                    hostname: m.hostname || null,
                    protocol: m.protocol,
                    bssid: m.bssid || '—',
                    channel: m.channel || channelRef.current,
                    vendor: lookupVendor(m.mac),
                    lastSeen: m.timestamp || new Date().toLocaleTimeString()
                  };
                  if (idx >= 0) {
                    next[idx] = { ...next[idx], ...entry, hostname: entry.hostname || next[idx].hostname };
                  } else {
                    next.unshift(entry);
                  }
                }
                return next.slice(0, 500);
              });
            }
            if (Array.isArray(e.data.frames)) {
              for (const parsed of e.data.frames) {
                if (parsed) {
                  if (!parsed.channel) parsed.channel = channelRef.current;
                  channelStatsRef.current[parsed.channel] = (channelStatsRef.current[parsed.channel] || 0) + 1;
                  waterfallCountsRef.current[parsed.channel] = (waterfallCountsRef.current[parsed.channel] || 0) + 1;
                  pendingFramesRef.current.push(parsed);
                  checkDeauthAttack(parsed);
                }
              }
            }
          }
        };
        parserWorkerRef.current = worker;
        worker.postMessage({ type: 'SET_THRESHOLD', threshold: rfSensitivityRef.current });
      } catch (workerErr) {
        console.warn('Could not initialize parser Web Worker, falling back to main thread:', workerErr);
      }
    }

    while (isCapturingRef.current && deviceRef.current) {
      if (isPausedRef.current) {
        await new Promise(r => setTimeout(r, 100));
        continue;
      }

      try {
        const rawTransfer = await radio.readRxTransfer(32768);
        if (rawTransfer && rawTransfer.length > 0) {
          lastPacketTimeRef.current = Date.now();
          byteCountRef.current += rawTransfer.byteLength || rawTransfer.length || 0;

          // Unpack Realtek USB bulk transfer into individual 802.11 frames (with Radiotap headers)
          const unpackedFrames = unpackRealtekUsbTransfer(rawTransfer, channelRef.current);

          for (const buffer of unpackedFrames) {
            // Pre-Worker Filtering Pipeline Heuristic Check
            if (!fastFilterPacket(buffer, filterSettingsRef.current)) {
              // Drop packet immediately in main thread before worker to save CPU
              continue;
            }

            packetCountRef.current += 1;

            // Direct disk streaming or rolling ring buffer for PCAP export (capped at 50,000)
            if (isStreamingToDiskRef.current && livePcapWriterRef.current?.isOpen) {
              livePcapWriterRef.current.writePacket(buffer);
              setDiskStreamStats({
                fileName: livePcapWriterRef.current.fileName,
                packetCount: livePcapWriterRef.current.packetCount,
                bytesWritten: livePcapWriterRef.current.bytesWritten
              });
            } else {
              if (rawPacketsRef.current.push(buffer)) setPcapBufferFull(true); // ring overwrites oldest
            }

            // If worker is running, offload heavy parsing to worker thread
            if (parserWorkerRef.current) {
              parserWorkerRef.current.postMessage({
                type: 'PARSE_BUFFER',
                buffer,
                channel: channelRef.current
              });

              // Fast EAPOL Handshake check on main thread for real-time chime
              if (buffer.length > 32 && handshakeTrackerRef.current) {
                const hsRes = handshakeTrackerRef.current.processPacket(buffer);
                if (hsRes && hsRes.isNewComplete) {
                  setHandshakeAlert(hsRes);
                  playHandshakeChime();
                }
              }
            } else {
              // Fallback parsing on main thread if worker unavailable
              const parsed = parse80211Frame(buffer);
              if (parsed) {
                if (!parsed.channel) parsed.channel = channelRef.current;
                channelStatsRef.current[parsed.channel] = (channelStatsRef.current[parsed.channel] || 0) + 1;
                waterfallCountsRef.current[parsed.channel] = (waterfallCountsRef.current[parsed.channel] || 0) + 1;

                // EAPOL Handshake detection
                const hsRes = handshakeTrackerRef.current.processPacket(buffer, parsed);
                if (hsRes && hsRes.isNewComplete) {
                  setHandshakeAlert(hsRes);
                  playHandshakeChime();
                }

                pendingFramesRef.current.push(parsed);
                checkDeauthAttack(parsed);
              }
            }
          }
        }
      } catch (err) {
        if (!isCapturingRef.current) break;

        if (err.name === 'NetworkError' || err.message?.includes('disconnected') || err.message?.includes('device is closed')) {
          console.warn('Physical USB disconnect detected:', err);
          isCapturingRef.current = false;
          setIsMonitoring(false);
          setIsConnected(false);
          setIsAutoHop(false);
          if (hopIntervalRef.current) {
            clearInterval(hopIntervalRef.current);
            hopIntervalRef.current = null;
          }
          setDevice(null);
          deviceRef.current = null;
          setChipsetStatus('Disconnected');
          setAdapterDisconnectedAlert(true);
          setStatusLevel('error');
          setStatusMessage('Adapter disconnected. Please reconnect.');
          break;
        }

        // Surface the real read error instead of silently retrying forever (throttled to 2s)
        const nowTs = Date.now();
        if (nowTs - lastRxErrorTsRef.current > 2000) {
          lastRxErrorTsRef.current = nowTs;
          setStatusLevel('warning');
          setStatusMessage(`Monitor active but RX read failed: ${err.message || err}`);
        }

        await new Promise(r => setTimeout(r, 60));
      }
    }
  };

  // 9. Start Monitor Mode
  const handleStartMonitor = async () => {
    if (!isConnected) {
      setStatusLevel('error');
      setStatusMessage('Connect hardware first.');
      return;
    }

    try {
      setChipsetStatus(`Initializing Monitor (CH ${channel})...`);
      const report = await startMonitorMode(device, channel, 20, 0);
      setIsMonitoring(true);
      setIsPaused(false);
      setChipsetStatus(`Monitor Active (CH ${channel})`);
      setStatusLevel('success');
      setStatusMessage(`Monitor initialized. Chip: ${report?.chip || device?.chipsetModel || 'RTL8812AU'}`);

      startRxLoop(device);
    } catch (err) {
      console.error('Failed to start monitor mode:', err);
      setStatusLevel('error');
      setStatusMessage(`Failed to initialize monitor: ${err.message || err}`);
      setChipsetStatus('Init Failed');
    }
  };

  // 10. Pause / Resume Monitor
  const handleTogglePause = () => {
    setIsPaused(prev => !prev);
  };

  // 11. Stop Monitor Mode
  const handleStopMonitor = async () => {
    isCapturingRef.current = false;
    setIsMonitoring(false);
    setIsPaused(false);
    setIsAutoHop(false);

    if (hopIntervalRef.current) {
      clearInterval(hopIntervalRef.current);
      hopIntervalRef.current = null;
    }

    if (device && typeof device.shutdownMonitor === 'function') {
      try {
        await device.shutdownMonitor();
      } catch (e) {}
    }

    setChipsetStatus(isConnected ? 'Ready' : 'Idle');
    setStatusLevel('info');
    setStatusMessage('Monitor mode stopped.');
  };

  // 12. Channel Change
  const handleChannelChange = async (newCh) => {
    const chNum = parseInt(newCh, 10);
    setChannel(chNum);
    channelRef.current = chNum;

    if (isConnected && device && isMonitoring) {
      try {
        isRetuningRef.current = true;
        await retuneChannel(device, chNum, 20, 0);
        setChipsetStatus(`Monitor Active (CH ${chNum})`);
        setStatusLevel('info');
        setStatusMessage(`Radio retuned to Channel ${chNum}.`);
      } catch (err) {
        console.warn('Channel retune failed:', err);
        setStatusLevel('error');
        setStatusMessage(`Retune error: ${err.message || err}`);
      } finally {
        isRetuningRef.current = false;
      }
    }
  };

  // 13. Clear State
  const handleClear = () => {
    sampleRef.current = false;
    setSample(false);
    setDevices({});
    setClients({});
    setFrames([]);
    setRawHexLogs([]);
    setCleartextMetadata([]);
    setLayer3Mappings([]);
    setChannelStats({});
    channelStatsRef.current = {};
    handshakeTrackerRef.current.clear();
    setHandshakes({});
    setHandshakeAlert(null);
    setRogueSuspects([]);
    rawPacketsRef.current.clear();
    pendingFramesRef.current = [];
    packetCountRef.current = 0;
    deviceCountRef.current = 0;
    setPacketsPerSec(0);
    setDeauthAlert(null);
    setPcapBufferFull(false);
    setAdapterDisconnectedAlert(false);
    setSelectedItem(null);
    setTablePage(1);
    setRoamHistory([]);
    clientApTrackingRef.current = {};
    if (pcapReplayerRef.current) {
      pcapReplayerRef.current.stop();
      pcapReplayerRef.current = null;
    }
    setReplayingPcapState(null);
  };


  // Sample survey: made-up data, never mixed with a real one, never persisted
  const loadSample = () => {
    if (isConnected) return;
    const hasData = Object.keys(devices).length > 0 || Object.keys(clients).length > 0;
    if (hasData && !confirmAction('Replace the current survey with the sample survey?\nExport or save it first if you need it.', 'alfa-wifi')) return;
    handleClear();
    const s = createSampleSurvey();
    sampleRef.current = true;
    setSample(true);
    setDevices(s.devices);
    setClients(s.clients);
    setFrames(s.frames);
    setRawHexLogs(s.hexLog);
    setChannelStats(s.channelStats);
    channelStatsRef.current = { ...s.channelStats };
    deviceCountRef.current = Object.keys(s.devices).length;
    setSelectedItem({ type: 'ap', data: Object.values(s.devices)[0] });
    setActiveTab('aps');
    setStatusMessage(null);
  };

  const exitSample = () => {
    sampleRef.current = false;
    handleClear();
    setStatusMessage(null);
  };

  const fileStamp = () => `${sample ? 'SAMPLE_' : ''}${new Date().toISOString().replace(/[:.]/g, '-')}`;

  const handleExportNetworkCsv = () => {
    const list = sortNetworks(Object.values(devices), sortBy);
    downloadFile(buildNetworkCsv(list), `wifi_networks_${fileStamp()}.csv`, 'text/csv;charset=utf-8;');
    setStatusLevel('success');
    setStatusMessage(`Exported ${list.length} network(s) to CSV.`);
  };

  // 14. Export JSON
  const handleExportJson = () => {
    const exportData = buildSurveyExport(devices, clients, { monitorChannel: channel, sample });
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `wifi_recon_${fileStamp()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // 14b. Import survey JSON (round trip of the export above)
  const surveyImportInputRef = useRef(null);
  const handleImportSurveyFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error('File is too large to import.');
      const parsed = parseSurveyExport(await file.text());
      if (!parsed.ok) throw new Error(parsed.error);
      const hasData = Object.keys(devices).length > 0 || Object.keys(clients).length > 0;
      if (parsed.sample && hasData && !sample) throw new Error('This is a sample export; clear the real survey before importing it.');
      const replace = sample !== parsed.sample;
      if (replace && sample) handleClear();
      const apRes = mergeSurveyInto(replace ? {} : devices, parsed.devices);
      const clRes = mergeSurveyInto(replace ? {} : clients, parsed.clients);
      sampleRef.current = parsed.sample;
      setSample(parsed.sample);
      setDevices(apRes.merged);
      setClients(clRes.merged);
      deviceCountRef.current = Object.keys(apRes.merged).length;
      setStatusLevel('success');
      setStatusMessage(`Imported survey: ${apRes.added} new AP(s), ${apRes.updated} AP position(s) improved, ${clRes.added} new client(s).`);
    } catch (err) {
      setStatusLevel('error');
      setStatusMessage(`Survey import failed, nothing changed: ${err?.message || err}`);
    }
  };
  const apsWithoutFix = useMemo(() => countWithoutFix(devices), [devices]);

  // 15. Export PCAP (Wireshark)
  const handleExportPcap = () => {
    if (rawPacketsRef.current.length === 0) {
      setStatusLevel('error');
      setStatusMessage('No raw packets captured yet to export.');
      return;
    }
    downloadPcap(rawPacketsRef.current.toArray(), `alfa_wifi_capture_${new Date().toISOString().replace(/[:.]/g, '-')}.pcap`);
    setStatusLevel('success');
    setStatusMessage(`Exported ${rawPacketsRef.current.length} packets to Wireshark PCAP file.`);
  };

  // 16. Export Wigle CSV (Wardriving)
  const handleExportWigle = () => {
    if (sample) return;
    if (Object.keys(devices).length === 0) {
      setStatusLevel('error');
      setStatusMessage('No access points captured yet to export to Wigle CSV.');
      return;
    }
    const wigle = downloadWigleCsv(devices, `alfa_wardrive_wigle_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
    setStatusLevel('success');
    // rows without a GPS fix are skipped by the shared writer, so report what was actually written
    setStatusMessage(wigle && typeof wigle.written === 'number'
      ? `Exported ${wigle.written} APs to WiGLE CSV${wigle.skippedNoFix ? ` (${wigle.skippedNoFix} skipped: no GPS fix)` : ''}.`
      : `Exported ${Object.keys(devices).length} APs to WiGLE CSV.`);
  };

  // 17. Export Executive HTML Summary Report
  const handleExportExecutiveReport = () => {
    if (Object.keys(devices).length === 0 && Object.keys(clients).length === 0) {
      setStatusLevel('error');
      setStatusMessage('No RF telemetry captured yet to generate executive report.');
      return;
    }
    try {
      downloadExecutiveReport(devices, postureEvaluation, anomalies, clients, cleartextMetadata);
      setStatusLevel('success');
      setStatusMessage('Executive Summary HTML report generated.');
    } catch (err) {
      console.warn('Report generation failed:', err);
      setStatusLevel('error');
      setStatusMessage(`Failed to generate executive report: ${err?.message || err}`);
    }
  };

  // 18. Export GeoJSON (Spatial RF Telemetry)
  const handleExportGeoJson = () => {
    const allNodes = [...Object.values(devices), ...Object.values(clients)];
    const geoJson = generateGeoJSON(allNodes);
    if (!geoJson.features || geoJson.features.length === 0) {
      setStatusLevel('error');
      setStatusMessage('No GPS-tagged devices found to export GeoJSON. Enable GPS Tagging first.');
      return;
    }
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    downloadFile(geoJson, `alfa_wifi_spatial_${ts}.geojson`, 'application/geo+json;charset=utf-8;');
    setStatusLevel('success');
    setStatusMessage(`Exported ${geoJson.features.length} spatial features to GeoJSON.`);
  };

  // 19. Export KML (Google Earth)
  const handleExportKml = () => {
    const allNodes = [...Object.values(devices), ...Object.values(clients)];
    const kml = generateKML(allNodes);
    if (!kml.includes('<Placemark>')) {
      setStatusLevel('error');
      setStatusMessage('No GPS-tagged devices found to export KML. Enable GPS Tagging first.');
      return;
    }
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    downloadFile(kml, `alfa_wifi_spatial_${ts}.kml`, 'application/vnd.google-earth.kml+xml;charset=utf-8;');
    setStatusLevel('success');
    setStatusMessage(`Exported KML file for Google Earth.`);
  };

  // 20. Receiver (RX) Gain & Sensitivity Tuning
  const handleRxGainChange = async (newVal) => {
    const val = Math.max(1, Math.min(10, parseInt(newVal, 10) || 7));
    setRxGain(val);
    try {
      localStorage.setItem('alfa_hardware_rx_gain', String(val));
    } catch {}
    const res = await setHardwareRxGain(device, val);
    setStatusLevel('success');
    setStatusMessage(res.message || `Hardware RX Gain updated to ${val}`);
  };

  // 18. Hardware Output Endpoint Write Test
  const [isTestingWrite, setIsTestingWrite] = useState(false);
  const handleRunWriteTest = async () => {
    setIsTestingWrite(true);
    try {
      const radio = deviceRef.current;
      const ok = await runOutputTest(radio);
      if (ok) {
        setStatusMessage('Output Endpoint Verified');
        setStatusLevel('success');
      } else {
        setStatusMessage('Output Endpoint Write Failed: Device rejected write payload or endpoint is unavailable.');
        setStatusLevel('error');
      }
    } catch (err) {
      setStatusMessage(`Output Endpoint Error: ${err?.message || err}`);
      setStatusLevel('error');
    } finally {
      setIsTestingWrite(false);
    }
  };

  // 18. Local Database Persistence (IndexedDB)
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [savedSessionsList, setSavedSessionsList] = useState([]);
  const [isSavingSession, setIsSavingSession] = useState(false);

  const handleSaveSession = async () => {
    setIsSavingSession(true);
    try {
      const saved = await saveSessionData(devices, rawPacketsRef.current.toArray(), {
        clients,
        channelStats: channelStatsRef.current,
        packetCount: rawPacketsRef.current.length
      });
      setStatusMessage(`Session saved to IndexedDB (ID: ${saved.id}, ${saved.deviceCount} APs, ${saved.packetCount} packets)`);
      setStatusLevel('success');
    } catch (err) {
      console.warn('Save session error:', err);
      setStatusMessage(`Failed to save session: ${err?.message || err}`);
      setStatusLevel('error');
    } finally {
      setIsSavingSession(false);
    }
  };

  const handleOpenSessionModal = async () => {
    try {
      const list = await listSessions();
      setSavedSessionsList(list);
    } catch (e) {
      console.warn('List sessions error:', e);
      setSavedSessionsList([]);
    }
    setIsSessionModalOpen(true);
  };

  const handleLoadSession = async (sessionId) => {
    try {
      const session = await loadSessionData(sessionId);
      if (!session) {
        setStatusMessage('Session not found in IndexedDB.');
        setStatusLevel('error');
        return;
      }
      sampleRef.current = false;
      setSample(false);
      if (session.devices) setDevices(session.devices);
      if (session.clients) setClients(session.clients);
      if (session.channelStats) {
        setChannelStats(session.channelStats);
        channelStatsRef.current = { ...session.channelStats };
      }
      if (session.rawBuffers && Array.isArray(session.rawBuffers)) {
        rawPacketsRef.current.clear();
        for (const b of session.rawBuffers) rawPacketsRef.current.push(b);
      }
      deviceCountRef.current = Object.keys(session.devices || {}).length;

      // Calculate global startTime and endTime based on First Seen and Last Seen of all devices & clients
      const loadedAps = Object.values(session.devices || {});
      const loadedClients = Object.values(session.clients || {});
      const allLoaded = [...loadedAps, ...loadedClients];
      if (allLoaded.length > 0) {
        let globalStart = Infinity;
        let globalEnd = -Infinity;
        const sessionBase = session.timestamp || Date.now();

        for (const entity of allLoaded) {
          const { start, end } = getDeviceTimeRange(entity, sessionBase);
          if (start < globalStart) globalStart = start;
          if (end > globalEnd) globalEnd = end;
        }

        if (globalStart !== Infinity && globalEnd !== -Infinity) {
          if (globalEnd <= globalStart) {
            globalEnd = globalStart + 10000;
          }
          setTimelineRange({ start: globalStart, end: globalEnd });
          setCurrentSliderTime(globalEnd);
          setIsTimelineActive(true);
          setIsTimelinePlaying(false);
        }
      }

      setStatusMessage(`Loaded session "${session.name || session.id}" (${Object.keys(session.devices || {}).length} APs, ${Object.keys(session.clients || {}).length} Clients)`);
      setStatusLevel('success');
      setIsSessionModalOpen(false);
    } catch (err) {
      console.warn('Load session error:', err);
      setStatusMessage(`Failed to load session: ${err?.message || err}`);
      setStatusLevel('error');
    }
  };

  const handleDeleteSession = async (sessionId, e) => {
    e?.stopPropagation?.();
    try {
      await deleteSession(sessionId);
      const list = await listSessions();
      setSavedSessionsList(list);
      setStatusMessage(`Session ${sessionId} deleted from IndexedDB.`);
      setStatusLevel('info');
    } catch (err) {
      console.warn('Delete session error:', err);
    }
  };

  // 19. Identifier Anomaly Tracking
  const anomalies = useMemo(() => {
    return detectIdentifierAnomalies(clients);
  }, [clients]);

  // 20. Client Signature Profiling & Randomization Detection
  const { randomizedMacs: signatureRandomizedMacs } = useMemo(() => {
    return detectSignatureRandomization(clients);
  }, [clients]);

  // 21. Environment Posture Evaluation
  const postureEvaluation = useMemo(() => {
    return calculatePostureScore(devices, anomalies);
  }, [devices, anomalies]);

  // 22. Autonomous Channel Planning Recommendations (Phase 21)
  const channelRecommendations = useMemo(() => {
    return getChannelRecommendations({
      devices,
      channelStats,
      airtimePercent,
      currentChannel: channel
    });
  }, [devices, channelStats, airtimePercent, channel]);

  // Sorted & Filtered APs List


  const apList = useMemo(() => {
    let list = Object.values(devices);

    if (isTimelineActive && timelineRange.start > 0 && currentSliderTime > 0) {
      list = list.filter(d => {
        const { start, end } = getDeviceTimeRange(d);
        return start <= currentSliderTime && end >= currentSliderTime;
      });
    }

    if (showNewSinceBaseline && baselineSnapshot) {
      list = filterNewSinceBaseline(list, baselineSnapshot);
    }

    if (typeof rfSensitivity === 'number') {
      list = list.filter(d => d.rssi === undefined || d.rssi >= rfSensitivity);
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(d => 
        (d.ssid && d.ssid.toLowerCase().includes(q)) || 
        (d.bssid && d.bssid.toLowerCase().includes(q)) ||
        (d.vendor && d.vendor.toLowerCase().includes(q))
      );
    }

    list = list.filter(d => matchesFilters(d, { band: bandFilter, security: securityFilter }));

    return sortNetworks(list, sortBy);
  }, [devices, searchQuery, sortBy, showNewSinceBaseline, baselineSnapshot, isTimelineActive, timelineRange, currentSliderTime, rfSensitivity, bandFilter, securityFilter]);

  // Windowed visible slice for APs (prevents DOM freeze when APs > 100)
  const visibleApList = useMemo(() => {
    if (apList.length <= ROWS_PER_PAGE) return apList;
    const start = (tablePage - 1) * ROWS_PER_PAGE;
    return apList.slice(start, start + ROWS_PER_PAGE);
  }, [apList, tablePage]);

  // Infrastructure Clusters
  const infrastructureClusters = useMemo(() => {
    return clusterInfrastructure(apList, { minClusterSize: 2 });
  }, [apList]);

  const bssidClusterMap = useMemo(() => {
    const map = new Map();
    for (const cluster of infrastructureClusters) {
      for (const dev of cluster.devices) {
        map.set(dev.bssid, cluster);
      }
    }
    return map;
  }, [infrastructureClusters]);

  const clusteredApDisplayList = useMemo(() => {
    if (!isGroupByCluster) return visibleApList;
    return clusterInfrastructure(apList, { includeSingles: true, minClusterSize: 2 });
  }, [isGroupByCluster, apList, visibleApList]);

  // Automated Security Heuristics Report
  const heuristicReport = useMemo(() => {
    return generateHeuristicReport(Object.values(devices));
  }, [devices]);

  // Sorted & Filtered Clients List
  const clientList = useMemo(() => {
    let list = Object.values(clients);

    if (isTimelineActive && timelineRange.start > 0 && currentSliderTime > 0) {
      list = list.filter(c => {
        const { start, end } = getDeviceTimeRange(c);
        return start <= currentSliderTime && end >= currentSliderTime;
      });
    }

    if (showNewSinceBaseline && baselineSnapshot) {
      list = filterNewSinceBaseline(list, baselineSnapshot);
    }

    if (typeof rfSensitivity === 'number') {
      list = list.filter(c => c.rssi === undefined || c.rssi >= rfSensitivity);
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(c => 
        (c.clientMac && c.clientMac.toLowerCase().includes(q)) || 
        (c.bssid && c.bssid.toLowerCase().includes(q)) ||
        (c.vendor && c.vendor.toLowerCase().includes(q)) ||
        (c.probedSsid && c.probedSsid.toLowerCase().includes(q))
      );
    }

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'rssi-asc':
          return (a.rssi || -100) - (b.rssi || -100);
        case 'rssi-desc':
          return (b.rssi || -100) - (a.rssi || -100);
        case 'seen-desc':
          return (b.lastSeen || '').localeCompare(a.lastSeen || '');
        case 'ssid-asc':
          return (a.clientMac || '').localeCompare(b.clientMac || '');
        default:
          return (b.rssi || -100) - (a.rssi || -100);
      }
    });
  }, [clients, searchQuery, sortBy, showNewSinceBaseline, baselineSnapshot, isTimelineActive, timelineRange, currentSliderTime, rfSensitivity]);

  // Windowed visible slice for Clients
  const visibleClientList = useMemo(() => {
    if (clientList.length <= ROWS_PER_PAGE) return clientList;
    const start = (tablePage - 1) * ROWS_PER_PAGE;
    return clientList.slice(start, start + ROWS_PER_PAGE);
  }, [clientList, tablePage]);

  // Sorted & Filtered Probing Clients List (Stations actively seeking networks)
  const probingClientList = useMemo(() => {
    let list = Object.values(clients).filter(c => c.isProbing || (c.probedSsids && c.probedSsids.length > 0));

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(c => 
        (c.clientMac && c.clientMac.toLowerCase().includes(q)) || 
        (c.vendor && c.vendor.toLowerCase().includes(q)) ||
        (c.probedSsid && c.probedSsid.toLowerCase().includes(q)) ||
        (c.probedSsids && c.probedSsids.some(s => s.toLowerCase().includes(q)))
      );
    }

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'rssi-asc':
          return (a.rssi || -100) - (b.rssi || -100);
        case 'rssi-desc':
          return (b.rssi || -100) - (a.rssi || -100);
        case 'seen-desc':
          return (b.lastSeen || '').localeCompare(a.lastSeen || '');
        case 'ssid-asc':
          return (a.clientMac || '').localeCompare(b.clientMac || '');
        default:
          return (b.rssi || -100) - (a.rssi || -100);
      }
    });
  }, [clients, searchQuery, sortBy]);

  // Windowed visible slice for Probing Clients
  const visibleProbingClientList = useMemo(() => {
    if (probingClientList.length <= ROWS_PER_PAGE) return probingClientList;
    const start = (tablePage - 1) * ROWS_PER_PAGE;
    return probingClientList.slice(start, start + ROWS_PER_PAGE);
  }, [probingClientList, tablePage]);

  // Target Watchlist Nodes List (APs & Clients)
  const watchlistList = useMemo(() => {
    if (watchlist.length === 0) return [];
    const set = new Set(watchlist.map(w => w.toUpperCase()));
    const results = [];

    // Check APs
    for (const [bssid, ap] of Object.entries(devices)) {
      if (set.has(bssid.toUpperCase())) {
        results.push({
          ...ap,
          watchType: 'ap',
          targetIdentifier: bssid
        });
      }
    }

    // Check Clients
    for (const [mac, cli] of Object.entries(clients)) {
      if (set.has(mac.toUpperCase())) {
        results.push({
          ...cli,
          watchType: 'client',
          targetIdentifier: mac
        });
      }
    }

    // Also include any watchlist items not yet detected in session
    for (const w of watchlist) {
      const up = w.toUpperCase();
      const alreadyFound = results.some(r => r.targetIdentifier?.toUpperCase() === up);
      if (!alreadyFound) {
        results.push({
          targetIdentifier: up,
          bssid: up,
          clientMac: up,
          ssid: '<Awaiting Telemetry>',
          vendor: getVendor(up),
          watchType: 'unknown',
          rssi: null,
          lastSeen: 'Never',
          lastSeenTimestamp: 0,
          isMissing: true
        });
      }
    }

    return results;
  }, [watchlist, devices, clients, nowTick]);

  const visibleWatchlistList = useMemo(() => {
    if (watchlistList.length <= ROWS_PER_PAGE) return watchlistList;
    const start = (tablePage - 1) * ROWS_PER_PAGE;
    return watchlistList.slice(start, start + ROWS_PER_PAGE);
  }, [watchlistList, tablePage]);

  // Signal Badges
  const getRssiBadge = (rssi) => {
    if (rssi == null) return 'bg-slate-800 text-slate-300 border-slate-700';
    if (rssi > -60) {
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    } else if (rssi > -75) {
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    } else {
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    }
  };

  // Security Badges
  const getSecurityBadge = (sec) => {
    switch (sec) {
      case 'WPA2/WPA3 Mixed':
      case 'WPA3/WPA2 Mixed':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      case 'WPA3':
        return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
      case 'WPA2':
        return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
      case 'WPA':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/40';
      case 'WEP':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      case 'Open':
      default:
        return 'bg-slate-800 text-slate-400 border-slate-700';
    }
  };

  // Helper: Render OS icon and badge based on IE signature & metadata (Phase 21)
  const renderClientOsIcon = (cli) => {
    if (!cli) return null;
    const os = identifyOS(cli.signature || cli.tagSequence, {
      dhcpHostname: cli.dhcpHostname || cli.hostname,
      vendor: cli.vendor || getVendor(cli.clientMac)
    });
    if (os === 'Unknown') return null;

    let IconComp = HelpCircle;
    let colorClass = 'text-slate-400';
    let title = `OS: ${os}`;

    if (os === 'iOS') {
      IconComp = Apple;
      colorClass = 'text-cyan-400';
      title = 'Apple iOS (IE Signature match)';
    } else if (os === 'macOS') {
      IconComp = Laptop;
      colorClass = 'text-cyan-400';
      title = 'Apple macOS (IE Signature match)';
    } else if (os === 'Android') {
      IconComp = Smartphone;
      colorClass = 'text-emerald-400';
      title = 'Google Android (IE Signature match)';
    } else if (os === 'Windows') {
      IconComp = Monitor;
      colorClass = 'text-blue-400';
      title = 'Microsoft Windows (IE Signature match)';
    } else if (os === 'Linux') {
      IconComp = Terminal;
      colorClass = 'text-purple-400';
      title = 'GNU/Linux (IE Signature match)';
    } else if (os === 'IoT / Embedded') {
      IconComp = Cpu;
      colorClass = 'text-amber-400';
      title = 'IoT / Embedded Device';
    }

    return (
      <span 
        title={title} 
        className="inline-flex items-center shrink-0 hover:scale-110 transition-transform cursor-help"
      >
        <IconComp className={`w-3.5 h-3.5 ${colorClass}`} />
      </span>
    );
  };

  // Filtered channel spectrum list based on spectrumBand
  const spectrumChannels = useMemo(() => {
    if (spectrumBand === '2.4') {
      return ALL_SPECTRUM_CHANNELS.filter(c => c.band === '2.4 GHz');
    }
    if (spectrumBand === '5') {
      return ALL_SPECTRUM_CHANNELS.filter(c => c.band === '5 GHz');
    }
    return ALL_SPECTRUM_CHANNELS;
  }, [spectrumBand]);

  // Spectrum statistics
  const spectrumStats = useMemo(() => {
    let totalPkts = 0;
    let maxPkts = 0;
    let maxCh = null;

    spectrumChannels.forEach(c => {
      const count = channelStats[c.ch] || 0;
      totalPkts += count;
      if (count > maxPkts) {
        maxPkts = count;
        maxCh = c.ch;
      }
    });

    // Determine recommended least congested channel from standard non-overlapping channels
    const candidateChannels = spectrumBand === '2.4' 
      ? [1, 6, 11] 
      : spectrumBand === '5'
      ? [36, 40, 44, 48, 149, 153, 157, 161]
      : [1, 6, 11, 36, 40, 44, 48];

    let minPkts = Infinity;
    let recommendedCh = candidateChannels[0];
    candidateChannels.forEach(ch => {
      const count = channelStats[ch] || 0;
      if (count < minPkts) {
        minPkts = count;
        recommendedCh = ch;
      }
    });

    return { totalPkts, maxPkts, maxCh, recommendedCh };
  }, [channelStats, spectrumChannels, spectrumBand]);

  const apRows = isGroupByCluster
    ? clusteredApDisplayList.flatMap((entry) => {
      if (!entry.isCluster) return entry.devices || [entry];
      return expandedClusters[entry.id] ? [entry, ...entry.devices.map((d) => ({ ...d, member: true }))] : [entry];
    })
    : visibleApList;

  const lamp = alfaLamp({
    sample,
    lost: adapterDisconnectedAlert,
    replaying: Boolean(replayingPcapState?.active),
    connected: isConnected,
    monitoring: isMonitoring,
    paused: isPaused
  });
  const adapterName = adapterPreset === 'pau09' ? 'Panda Wireless PAU09 (RT5572)' : adapterPreset === 'alfa' ? 'Alfa AWUS036ACH (RTL8812AU)' : 'Any supported USB adapter';
  const hopChannels = [...new Set([...HOP_CHANNELS, Number(channel), ...Object.values(devices).map((d) => Number(d.channel))])]
    .filter(Boolean)
    .sort((a, b) => a - b);
  const apCount = Object.keys(devices).length;
  const stationCount = Object.keys(clients).length;
  const tabCounts = {
    aps: apCount, clients: stationCount, roaming: roamHistory.length, watchlist: watchlist.length, anomalies: anomalies.length,
    cleartext: cleartextMetadata.length, heuristics: heuristicReport.totalVulnerabilities, layer3: layer3Mappings.length, rules: rules.length
  };
  const selectedNode = selectedItem
    ? (selectedItem.type === 'ap' ? devices[selectedItem.data.bssid] : clients[selectedItem.data.clientMac]) || selectedItem.data
    : null;
  const selectedKey = selectedItem?.type === 'ap' ? selectedItem.data.bssid : null;
  const selectAp = (ap) => setSelectedItem({ type: 'ap', data: ap });
  const filtersActive = filterIgnoreData || filterIgnoreManagement || filterIgnoreControl || filterMac.trim();

  // Exactly one primary action per state
  let primary;
  if (sample) primary = <ToolbarButton variant="primary" icon={X} label="Exit sample" onClick={exitSample} />;
  else if (!isConnected) primary = <ToolbarButton variant="primary" icon={Wifi} label={adapterPreset === 'pau09' ? 'Connect PAU09 via WebUSB' : 'Connect via WebUSB'} onClick={handleConnect} disabled={Boolean(replayingPcapState?.active)} title={replayingPcapState?.active ? 'Disabled during offline PCAP replay' : 'Choose the adapter in the browser prompt'} />;
  else if (!isMonitoring) primary = <ToolbarButton variant="primary" icon={Play} label="Start monitor" onClick={handleStartMonitor} />;
  else primary = <ToolbarButton variant="primary" icon={Square} label="Stop" onClick={handleStopMonitor} />;

  const actions = (
    <>
      {primary}
      {isMonitoring && <ToolbarButton icon={isPaused ? Play : Pause} label={isPaused ? 'Resume' : 'Pause'} onClick={handleTogglePause} />}
      {isConnected && <ToolbarButton label="Disconnect" variant="danger" onClick={handleDisconnect} />}
      {!sample && <ToolbarButton icon={FlaskConical} label="Sample device" onClick={loadSample} disabled={isConnected} title={isConnected ? 'Disconnect the adapter to load the sample survey' : 'Explore every panel with a made-up survey, no hardware needed'} />}
    </>
  );

  const toolbar = (
    <Toolbar>
      <label className="flex items-center gap-1.5 text-slate-300">
        <Usb className="h-3.5 w-3.5 text-cyan-300" />
        <span className="sr-only">Adapter</span>
        <select aria-label="Adapter" value={adapterPreset} onChange={(e) => handleSelectAdapterPreset(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-bold text-slate-100">
          <option value="pau09">Panda PAU09 (RT5572)</option>
          <option value="alfa">Alfa RTL8812AU</option>
          <option value="auto">All Supported USB</option>
        </select>
      </label>
      <label className="flex items-center gap-1.5 text-slate-300">
        Channel
        <select aria-label="Channel" value={channel} disabled={isAutoHop} onChange={(e) => handleChannelChange(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-bold text-slate-100 disabled:opacity-60">
          {POPULAR_CHANNELS.map(c => (
            <option key={c.ch} value={c.ch}>CH {c.ch} ({c.freq})</option>
          ))}
          {Array.from({ length: 165 }, (_, i) => i + 1)
            .filter(ch => !POPULAR_CHANNELS.some(c => c.ch === ch))
            .map(ch => (
              <option key={ch} value={ch}>CH {ch}</option>
            ))}
        </select>
      </label>
      <ToolbarButton label="Auto-Hop" icon={ArrowRightLeft} active={isAutoHop} onClick={() => setIsAutoHop(!isAutoHop)} title="Cycle channels 1, 6, 11, 36, 40, 44, 48 every half second" />
      <ToolbarButton
        icon={Navigation}
        label="Wardriving Mode"
        active={isGpsTagging && isAutoHop}
        title="Toggle GPS tagging and auto-hop together"
        onClick={() => {
          const next = !(isGpsTagging && isAutoHop);
          setIsGpsTagging(next);
          setIsAutoHop(next);
          setStatusLevel('info');
          setStatusMessage(next ? 'Wardriving Mode active: GPS + Channel Hopping enabled.' : 'Wardriving Mode paused.');
        }}
      />
      <ToolbarSeparator />
          {/* Dynamic Pre-Worker Telemetry Filtering Popover */}
          <div className="relative">
            <button
              onClick={() => setIsFilterPopoverOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                (filterIgnoreData || filterIgnoreManagement || filterIgnoreControl || filterMac.trim())
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
              title="Configure Dynamic Pre-Worker Telemetry Filtering Pipeline"
            >
              <Filter className="w-3.5 h-3.5 text-cyan-400" />
              <span>Filtering</span>
              {(filterIgnoreData || filterIgnoreManagement || filterIgnoreControl || filterMac.trim()) && (
                <span className="px-1.5 py-0.2 bg-amber-500 text-slate-950 font-bold rounded-full text-xs">Active</span>
              )}
            </button>

            {isFilterPopoverOpen && (
              <div className="absolute left-0 mt-2 w-80 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-4 z-50 text-xs text-slate-300 backdrop-blur-md">
                <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-800">
                  <div className="flex items-center gap-1.5 font-bold text-slate-200">
                    <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                    <span>Telemetry Filtering Pipeline</span>
                  </div>
                  <button 
                    onClick={() => setIsFilterPopoverOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3.5">
                  {/* RSSI Threshold */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs font-semibold text-slate-300">Min RSSI Cutoff:</span>
                      <span className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
                        rfSensitivity >= -65 ? 'text-emerald-400 bg-emerald-950/40' :
                        rfSensitivity >= -80 ? 'text-cyan-300 bg-cyan-950/40' :
                        'text-amber-300 bg-amber-950/40'
                      }`}>
                        {rfSensitivity} dBm
                      </span>
                    </div>
                    <input 
                      type="range"
                      min="-100"
                      max="-50"
                      step="1"
                      value={rfSensitivity}
                      onChange={(e) => handleRfSensitivityChange(e.target.value)}
                      className="w-full accent-cyan-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-xs text-slate-400 mt-0.5 font-mono">
                      <span>-100 (All)</span>
                      <span>-85</span>
                      <span>-50 (Strong)</span>
                    </div>
                  </div>

                  {/* Frame Types to Ignore */}
                  <div className="border-t border-slate-800/80 pt-2.5">
                    <span className="text-xs font-semibold text-slate-300 block mb-2">Frame Types to Discard:</span>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={filterIgnoreData}
                          onChange={(e) => setFilterIgnoreData(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0 w-3.5 h-3.5"
                        />
                        <span className="text-slate-300">Ignore Data Frames (save worker CPU)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={filterIgnoreManagement}
                          onChange={(e) => setFilterIgnoreManagement(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0 w-3.5 h-3.5"
                        />
                        <span className="text-slate-300">Ignore Management Frames (Beacons, Probes)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={filterIgnoreControl}
                          onChange={(e) => setFilterIgnoreControl(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0 w-3.5 h-3.5"
                        />
                        <span className="text-slate-300">Ignore Control Frames (ACKs, RTS/CTS)</span>
                      </label>
                    </div>
                  </div>

                  {/* Specific MAC Filter */}
                  <div className="border-t border-slate-800/80 pt-2.5">
                    <span className="text-xs font-semibold text-slate-300 block mb-1">Target MAC Filter:</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="e.g. AA:BB:CC:DD:EE:FF"
                        value={filterMac}
                        onChange={(e) => setFilterMac(e.target.value)}
                        className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-cyan-300 font-mono text-xs focus:border-cyan-500 outline-none"
                      />
                      {filterMac && (
                        <button
                          onClick={() => setFilterMac('')}
                          className="p-1 text-slate-400 hover:text-slate-300"
                          title="Clear MAC filter"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Only processes packets where BSSID, Src, or Dst matches this MAC.
                    </p>
                  </div>

                  {/* Reset button */}
                  {(filterIgnoreData || filterIgnoreManagement || filterIgnoreControl || filterMac.trim()) && (
                    <div className="pt-1 flex justify-end">
                      <button
                        onClick={() => {
                          setFilterIgnoreData(false);
                          setFilterIgnoreManagement(false);
                          setFilterIgnoreControl(false);
                          setFilterMac('');
                        }}
                        className="text-xs text-rose-400 hover:text-rose-300 hover:underline"
                      >
                        Reset All Filters
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          {/* Quick RF Sensitivity Threshold Slider */}
          <div 
            className="flex items-center gap-2 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800"
            title={`RF Sensitivity Threshold: ${rfSensitivity} dBm\nPackets with RSSI < ${rfSensitivity} dBm are filtered out to improve clarity in dense RF environments.`}
          >
            <Sliders className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-300 whitespace-nowrap">Sensitivity:</span>
            <input 
              type="range"
              min="-100"
              max="-50"
              step="1"
              value={rfSensitivity}
              onChange={(e) => handleRfSensitivityChange(e.target.value)}
              className="w-20 @sm:w-24 accent-cyan-500 cursor-pointer"
            />
            <span className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
              rfSensitivity >= -65 ? 'text-emerald-400 bg-emerald-950/40' :
              rfSensitivity >= -80 ? 'text-cyan-300 bg-cyan-950/40' :
              'text-amber-300 bg-amber-950/40'
            }`}>
              {rfSensitivity} dBm
            </span>
          </div>
          {/* Sleek RF Modes, Simulation, Gain & Guides Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsSettingsDropdownOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                isDesktopAlerts
                  ? 'bg-slate-900 text-cyan-300 border-cyan-500/40 shadow-sm'
                  : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
              title="Configure GPS tagging, RX gain, simulation, and driver guide"
            >
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              <span>RF Options</span>
              {isDesktopAlerts && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              )}
              <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${isSettingsDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isSettingsDropdownOpen && (
              <div
                className="absolute right-0 mt-2 w-72 bg-slate-950 rounded-xl border border-slate-700 shadow-2xl p-3 z-50 text-xs space-y-2.5 font-mono text-slate-200"
                onMouseLeave={() => setIsSettingsDropdownOpen(false)}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800 text-xs font-bold text-slate-300">
                  <span>RF MODES & CONFIG</span>
                  <button
                    type="button"
                    onClick={() => setIsSettingsDropdownOpen(false)}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* GPS Tagging */}
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-700/60 cursor-pointer select-none">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Compass className="w-3.5 h-3.5 text-cyan-400" />
                    <span>GPS Coordinate Tagging</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isGpsTagging}
                    onChange={(e) => {
                      setIsGpsTagging(e.target.checked);
                      try { localStorage.setItem('alfa_wifi_gps_tagging', String(e.target.checked)); } catch {}
                    }}
                    className="accent-cyan-500 w-3.5 h-3.5 rounded"
                  />
                </label>

                {/* Desktop Alerts */}
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-700/60 cursor-pointer select-none">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Bell className="w-3.5 h-3.5 text-amber-400" />
                    <span>Desktop Alerts (WIDS)</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isDesktopAlerts}
                    onChange={handleToggleDesktopAlerts}
                    className="accent-amber-500 w-3.5 h-3.5 rounded"
                  />
                </label>


                {/* RX Gain Slider */}
                <div className="p-2.5 rounded-lg border border-slate-700/60 space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-slate-300">Physical RX Gain:</span>
                    <span className="font-bold text-cyan-300 px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700">{rxGain}/10</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="1"
                    value={rxGain}
                    onChange={(e) => handleRxGainChange(e.target.value)}
                    className="w-full accent-cyan-500 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSetupGuideError(null);
                      setIsSetupGuideOpen(true);
                      setIsSettingsDropdownOpen(false);
                    }}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:brightness-125 text-xs font-semibold"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                    <span>Driver Guide</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsHardwarePanelOpen(!isHardwarePanelOpen);
                      setIsSettingsDropdownOpen(false);
                    }}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:brightness-125 text-xs font-semibold"
                  >
                    <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                    <span>HW Status</span>
                  </button>
                </div>
              </div>
            )}
          </div>
      <ToolbarSeparator />
          {/* Export Dropdown Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsExportDropdownOpen(prev => !prev)}
              disabled={Object.keys(devices).length === 0 && Object.keys(clients).length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 text-xs transition font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              title="Export captured APs and clients (JSON, Wigle CSV, HTML report, GeoJSON, KML)"
              aria-haspopup="menu"
              aria-expanded={isExportDropdownOpen}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${isExportDropdownOpen ? 'rotate-180' : ''}`} />
            </button>
            {isExportDropdownOpen && (
              <div
                role="menu"
                className="absolute left-0 mt-2 w-60 bg-slate-950 rounded-xl border border-slate-700 shadow-2xl p-2 z-50 text-xs font-mono space-y-1 text-slate-200"
                onMouseLeave={() => setIsExportDropdownOpen(false)}
              >
                {[
                  ['Export JSON', handleExportJson],
                  ['Export Network CSV', handleExportNetworkCsv],
                  ['Export Wigle CSV', handleExportWigle, 'Not offered for the sample survey'],
                  ['Export Executive Report', handleExportExecutiveReport, 'Not offered for the sample survey'],
                  ['Export GeoJSON', handleExportGeoJson],
                  ['Export KML', handleExportKml]
                ].map(([label, fn, sampleReason]) => (
                  <button
                    key={label}
                    type="button"
                    role="menuitem"
                    disabled={sample && Boolean(sampleReason)}
                    title={sample ? sampleReason : undefined}
                    onClick={() => {
                      setIsExportDropdownOpen(false);
                      fn();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 text-slate-200 hover:text-cyan-300 transition font-semibold disabled:opacity-40"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
      <input ref={surveyImportInputRef} data-testid="alfa-import-file" type="file" accept=".json,application/json" className="hidden" onChange={handleImportSurveyFile} />
      <ToolbarButton icon={FolderOpen} label="Import survey JSON" onClick={() => surveyImportInputRef.current?.click()} title="Merge a survey JSON exported from this tool into the current one" />
      <input type="file" data-testid="alfa-pcap-file" ref={pcapFileInputRef} accept=".pcap" onChange={handlePcapFileUpload} className="hidden" />
      <ToolbarButton icon={Upload} label="Upload PCAP" onClick={() => pcapFileInputRef.current?.click()} disabled={Boolean(replayingPcapState?.active)} title="Analyse a saved .pcap offline" />
          {/* Session & Forensics Actions Dropdown Menu */}
          <div className="relative">
            <button
              onClick={() => setIsSessionDropdownOpen(prev => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 text-xs transition font-bold"
              title="Forensic captures, IndexedDB session storage, timeline replay, and PCAP replay"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Session & Actions</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${isSessionDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isSessionDropdownOpen && (
              <div
                className="absolute right-0 mt-2 w-64 max-h-[60vh] overflow-y-auto bg-slate-950 rounded-xl border border-slate-700 shadow-2xl p-2 z-50 text-xs font-mono space-y-1 text-slate-200"
                onMouseLeave={() => setIsSessionDropdownOpen(false)}
              >
                {/* Save Session */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    handleSaveSession();
                  }}
                  disabled={sample || isSavingSession || Object.keys(devices).length === 0}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-cyan-300 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold">{isSavingSession ? 'Saving Session...' : 'Save Current Session'}</div>
                    <div className="text-xs text-slate-400">Persist to local IndexedDB</div>
                  </div>
                </button>

                {/* Load Session */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    handleOpenSessionModal();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-cyan-300 transition"
                >
                  <FolderOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Load Saved Session</div>
                    <div className="text-xs text-slate-400">Browse historical captures</div>
                  </div>
                </button>

                <div className="border-t border-slate-800 my-1" />

                {/* Timeline Replay Toggle */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    if (isTimelineActive) {
                      setIsTimelineActive(false);
                      setIsTimelinePlaying(false);
                    } else {
                      const allLoaded = [...Object.values(devices), ...Object.values(clients)];
                      if (allLoaded.length === 0) {
                        setStatusMessage('No device timestamps available for timeline replay.');
                        setStatusLevel('info');
                        return;
                      }
                      let globalStart = Infinity;
                      let globalEnd = -Infinity;
                      for (const entity of allLoaded) {
                        const { start, end } = getDeviceTimeRange(entity);
                        if (start < globalStart) globalStart = start;
                        if (end > globalEnd) globalEnd = end;
                      }
                      if (globalStart !== Infinity && globalEnd !== -Infinity) {
                        if (globalEnd <= globalStart) globalEnd = globalStart + 10000;
                        setTimelineRange({ start: globalStart, end: globalEnd });
                        setCurrentSliderTime(globalEnd);
                        setIsTimelineActive(true);
                        setIsTimelinePlaying(false);
                      }
                    }
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-cyan-300 transition"
                >
                  <Clock className={`w-4 h-4 shrink-0 ${isTimelineActive ? 'text-cyan-300 animate-pulse' : 'text-cyan-400'}`} />
                  <div>
                    <div className="font-semibold">{isTimelineActive ? 'Exit Timeline Replay' : 'Timeline Replay Scrubber'}</div>
                    <div className="text-xs text-slate-400">{isTimelineActive ? 'Scrubber is active' : 'Rewind RF telemetry'}</div>
                  </div>
                </button>

                {/* Save Baseline Snapshot */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    handleSaveBaseline();
                  }}
                  disabled={sample || (Object.keys(devices).length === 0 && Object.keys(clients).length === 0)}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-purple-300 transition disabled:opacity-40"
                >
                  <GitCompare className="w-4 h-4 text-purple-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Save Baseline Snapshot</div>
                    <div className="text-xs text-slate-400">{baselineSnapshot ? `Saved (${baselineSnapshot.deviceCount} APs)` : 'Diff against future scans'}</div>
                  </div>
                </button>

                {/* Stream to Disk Toggle */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    handleToggleStreamToDisk();
                  }}
                  disabled={sample}
                  title={sample ? 'Sample survey: there are no frames to stream' : undefined}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-rose-300 transition disabled:opacity-40"
                >
                  <HardDrive className={`w-4 h-4 shrink-0 ${isStreamingToDisk ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
                  <div>
                    <div className="font-semibold">{isStreamingToDisk ? 'Stop Disk Stream' : 'Stream Live to Disk'}</div>
                    <div className="text-xs text-slate-400">{isStreamingToDisk ? `${diskStreamStats.packetCount} pkts captured` : 'File System Access API'}</div>
                  </div>
                </button>

                {/* Upload PCAP File */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    pcapFileInputRef.current?.click();
                  }}
                  disabled={Boolean(replayingPcapState?.active)}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-blue-300 transition disabled:opacity-40"
                >
                  <Upload className="w-4 h-4 text-blue-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Upload .pcap File</div>
                    <div className="text-xs text-slate-400">Offline forensic analysis</div>
                  </div>
                </button>

                <div className="border-t border-slate-800 my-1" />

                {/* Clear Buffer */}
                <button
                  onClick={() => {
                    setIsSessionDropdownOpen(false);
                    handleClear();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-800/80 flex items-center gap-2.5 text-rose-300 hover:text-rose-200 transition"
                >
                  <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="font-semibold">Clear Telemetry Buffer</div>
                    <div className="text-xs text-slate-400">Reset devices, clients & packets</div>
                  </div>
                </button>
              </div>
            )}
          </div>
      <ToolbarButton icon={Trash2} label="Clear" onClick={handleClear} title="Clear captured devices, clients and packets" />
    </Toolbar>
  );

  const footer = (
    <>
      <span>{apCount} APs · {stationCount} stations</span>
      <span>{apsWithoutFix} AP{apsWithoutFix === 1 ? '' : 's'} without GPS fix</span>
      <span>{bytesPerSec > 1024 ? `${(bytesPerSec / 1024).toFixed(1)} KB/s` : `${bytesPerSec} B/s`}</span>
      {apCount > 0 && (
        <>
          <span title={channelRecommendations.recommended24.reason}>Quietest 2.4 GHz: <button type="button" className="font-bold text-cyan-300 underline" onClick={() => handleChannelChange(channelRecommendations.recommended24.channel)}>ch {channelRecommendations.recommended24.channel}</button></span>
          <span title={channelRecommendations.reason5}>5 GHz: <span className="font-bold text-slate-100">{channelRecommendations.recommended5.map(c => c.channel).join(', ')}</span></span>
          <span title={postureEvaluation.penalties.map(p => p.description).join('\n') || 'No penalties'}>Posture {postureEvaluation.score}/100 (grade {postureEvaluation.grade})</span>
        </>
      )}
      <span className="ml-auto text-slate-400">{chipsetStatus}</span>
    </>
  );

  return (
    <div className="w-full font-mono text-slate-200">
      <ProductShell
        title="Wi-Fi Monitor"
        subtitle={`Passive 802.11 survey · ${sample ? 'sample survey' : adapterName}`}
        icon={Wifi}
        accent="cyan"
        surface="grid"
        brand="AIR-SURVEY"
        status={lamp}
        actions={actions}
        toolbar={toolbar}
        footer={footer}
      >
        {sample && <DemoBanner>Sample survey: every network, station and position is made up. Nothing is heard from a radio; hardware actions are off.</DemoBanner>}
      {/* Hardware Disconnect Notice Banner */}
      {adapterDisconnectedAlert && (
        <div className="p-2.5 rounded-lg bg-rose-950/90 border-2 border-rose-500 text-rose-200 flex items-center justify-between shadow-rose-glow">
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg p-1.5 @md:block bg-rose-600/30 text-rose-300 border border-rose-500/50">
              <AlertTriangle className="w-6 h-6 text-rose-400" />
            </div>
            <div>
              <div className="font-bold text-sm tracking-wide text-rose-100 uppercase">
                ⚠️ Adapter disconnected. Please reconnect.
              </div>
              <p className="text-xs text-rose-300/90 mt-0.5">
                USB communication dropped or cable unplugged. Reconnect device to resume monitoring.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleConnect}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition shadow-sm"
            >
              Reconnect Adapter
            </button>
            <button
              onClick={() => setAdapterDisconnectedAlert(false)}
              className="p-1 rounded hover:bg-rose-900/60 text-rose-300 hover:text-white font-bold text-sm"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Windows Driver Setup Required Banner */}
      {!isConnected && showWindowsBanner && (
        <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/50 text-amber-200 flex flex-col @sm:flex-row items-start @sm:items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg p-1.5 @md:block bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
              <Cpu className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="font-bold text-sm text-amber-100 flex items-center gap-2">
                <span>Hardware Setup Required (Windows)</span>
                <span className="px-1.5 py-0.5 rounded text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold uppercase">
                  WinUSB
                </span>
              </div>
              <p className="text-xs text-amber-200/80 mt-0.5">
                Windows requires replacing the native NDIS Wi-Fi driver with WinUSB via Zadig before WebUSB can access monitor mode.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsSetupGuideOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition shadow-sm flex items-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>View Setup Guide</span>
            </button>
            <button
              onClick={handleDismissWindowsBanner}
              className="p-1.5 rounded-lg hover:bg-amber-900/60 text-amber-400 hover:text-amber-100 transition"
              title="Dismiss banner (saved to localStorage)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Offline PCAP Replay Banner */}
      {replayingPcapState && (
        <div className={`p-2.5 rounded-lg border flex flex-col @sm:flex-row items-start @sm:items-center justify-between gap-3 shadow-lg ${
          replayingPcapState.finished
            ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
            : 'bg-blue-950/80 border-blue-500/60 text-blue-200'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${replayingPcapState.finished ? 'bg-emerald-900/60 text-emerald-300' : 'bg-blue-900/60 text-blue-300 animate-pulse'}`}>
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm flex items-center gap-2">
                <span>{replayingPcapState.finished ? 'Offline Capture Analysis Complete' : 'Replaying Offline Capture'}</span>
                <span className="px-2 py-0.5 rounded text-xs font-mono bg-blue-900/80 text-blue-200 border border-blue-700/60">
                  {replayingPcapState.fileName}
                </span>
              </div>
              <div className="text-xs text-blue-300/80 mt-0.5">
                {replayingPcapState.finished
                  ? `Analyzed ${replayingPcapState.total.toLocaleString()} total packets. All tables and RF analytics are fully populated.`
                  : `Streaming ${replayingPcapState.current.toLocaleString()} / ${replayingPcapState.total.toLocaleString()} packets (${replayingPcapState.percent}%) into parser worker...`
                }
              </div>
              {!replayingPcapState.finished && (
                <div className="w-48 @sm:w-72 bg-blue-950 h-1.5 rounded-full mt-2 overflow-hidden border border-blue-800/60">
                  <div
                    className="bg-blue-400 h-full transition-all duration-150 rounded-full"
                    style={{ width: `${replayingPcapState.percent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 self-end @sm:self-auto">
            {replayingPcapState.finished ? (
              <button
                onClick={() => setReplayingPcapState(null)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 font-bold text-xs transition border border-emerald-500/40"
              >
                Dismiss Banner
              </button>
            ) : (
              <button
                onClick={handleStopPcapReplay}
                className="px-3 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/50 text-rose-200 font-bold text-xs transition border border-rose-500/40"
              >
                Stop Replay
              </button>
            )}
          </div>
        </div>
      )}

      {/* PCAP Ring Buffer Full Warning Banner */}
      {pcapBufferFull && (
        <div className="p-2.5 rounded-lg bg-amber-950/80 border border-amber-500/60 text-amber-200 flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-amber-100">PCAP buffer full ({PCAP_MAX_CAPACITY.toLocaleString()} frames cap reached).</span>{' '}
              <span className="text-amber-300/90">Oldest frames are being overwritten as ring buffer. Export and clear to continue.</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleExportPcap}
              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1"
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Export PCAP</span>
            </button>
            <button
              onClick={() => {
                rawPacketsRef.current.clear();
                setPcapBufferFull(false);
              }}
              className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-600/40 text-xs transition"
            >
              Clear Buffer
            </button>
            <button
              onClick={() => setPcapBufferFull(false)}
              className="p-1 text-slate-400 hover:text-white text-xs font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* WIDS Attack Alert Banner */}
      {deauthAlert && (
        <div className="p-2.5 rounded-lg bg-rose-950/80 border-2 border-rose-500 text-rose-200 flex items-center justify-between shadow-rose-glow">
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg p-1.5 @md:block bg-rose-600/30 text-rose-300 border border-rose-500/50">
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-wide text-rose-100 uppercase">
                  ⚠️ Wireless Intrusion Detection: Deauth Attack Detected!
                </span>
                <span className="px-2 py-0.5 rounded text-xs bg-rose-600 text-white font-bold">
                  {deauthAlert.count} frames in 5s
                </span>
              </div>
              <p className="text-xs text-rose-300/90 mt-0.5">
                Target Station: <span className="font-bold text-white">{deauthAlert.target}</span> | AP BSSID: <span className="font-bold text-white">{deauthAlert.ap}</span> ({deauthAlert.reason})
              </p>
            </div>
          </div>
          <button
            onClick={() => setDeauthAlert(null)}
            className="p-1 rounded hover:bg-rose-900/60 text-rose-300 hover:text-white font-bold text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* WPA Handshake Captured Alert Banner */}
      {handshakeAlert && (
        <div className="p-2.5 rounded-lg bg-emerald-950/80 border-2 border-emerald-500 text-emerald-200 flex items-center justify-between shadow-emerald-glow">
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg p-1.5 @md:block bg-emerald-600/30 text-emerald-300 border border-emerald-500/50">
              <Lock className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-wide text-emerald-100 uppercase">
                  🔒 Complete WPA 4-Way Handshake Captured!
                </span>
                <span className="px-2 py-0.5 rounded text-xs bg-emerald-600 text-white font-bold">
                  EAPOL-Key M1/M2 Verified
                </span>
              </div>
              <p className="text-xs text-emerald-300/90 mt-0.5">
                AP BSSID: <span className="font-bold text-white">{handshakeAlert.bssid}</span> | Client Station: <span className="font-bold text-white">{handshakeAlert.clientMac}</span> | Captured: <span className="font-mono text-cyan-300 font-bold">{handshakeAlert.messages?.join(', ')}</span>
              </p>
            </div>
          </div>
          <button
            onClick={() => setHandshakeAlert(null)}
            className="p-1 rounded hover:bg-emerald-900/60 text-emerald-300 hover:text-white font-bold text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Rogue AP (Evil Twin) Alert Banner */}
      {rogueSuspects.length > 0 && (
        <div className="p-2.5 rounded-lg bg-amber-950/90 border-2 border-amber-500 text-amber-200 flex items-center justify-between shadow-amber-glow">
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg p-1.5 @md:block bg-amber-600/30 text-amber-300 border border-amber-500/50">
              <ShieldAlert className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-wide text-amber-100 uppercase">
                  ⚠️ Wireless Intrusion Detection: Rogue AP (Evil Twin) Suspect Detected!
                </span>
                <span className="px-2 py-0.5 rounded text-xs bg-amber-600 text-white font-bold">
                  {rogueSuspects.length} Suspect SSID{rogueSuspects.length > 1 ? 's' : ''}
                </span>
              </div>
              <div className="text-xs text-amber-300/90 mt-1 space-y-0.5">
                {rogueSuspects.map((r, i) => (
                  <div key={i}>
                    Target SSID: <span className="font-bold text-white font-mono">{r.ssid}</span> | BSSIDs: <span className="font-mono text-cyan-300">{r.bssids.join(', ')}</span> — <span className="text-amber-200 font-semibold">{r.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <button
            onClick={() => setRogueSuspects([])}
            className="p-1 rounded hover:bg-amber-900/60 text-amber-300 hover:text-white font-bold text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {isHardwarePanelOpen && (
        <div className="flex flex-wrap items-end gap-x-8 gap-y-2 rounded-lg border border-cyan-500/40 bg-slate-950 p-3">
          <Readout size="sm" label="Chipset" value={isConnected ? activeDeviceProfile?.chipsetName || hardwareStatus.chipsetModel || '—' : 'No adapter'} />
          <Readout size="sm" label="USB ID" value={isConnected && device?.vendorId ? `${device.vendorId.toString(16).padStart(4, '0')}:${device.productId.toString(16).padStart(4, '0')}` : '—'} />
          <Readout size="sm" label="PHY" value={isConnected ? `${activeDeviceProfile?.maxMimo || '—'} ${activeDeviceProfile?.standard || ''}` : '—'} />
          <ToolbarButton icon={X} label="Close" onClick={() => setIsHardwarePanelOpen(false)} />
        </div>
      )}

      {statusMessage && (
        <div role="status" className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 ${
          statusLevel === 'error' ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
            : statusLevel === 'success' ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
              : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
        }`}>
          <span>{statusMessage}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setStatusMessage(null)} className="text-slate-300 hover:text-slate-50"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <HopStrip channels={hopChannels} current={channel} hopping={isAutoHop} devices={devices} channelStats={channelStats} onTune={handleChannelChange} />
        <div className="flex flex-wrap items-end gap-5">
          <Readout size="sm" label="Networks" value={apCount} />
          <Readout size="sm" label="Stations" value={stationCount} />
          <Readout size="sm" label="Frames/s" value={sample ? '—' : packetsPerSec} />
          <Readout size="sm" label="Airtime" value={sample ? '—' : airtimePercent.toFixed(1)} unit={sample ? undefined : '%'} />
        </div>
      </div>

      <div role="tablist" className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-slate-800">
        {VIEW_TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-1.5 font-bold ${activeTab === id ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {tabCounts[id] > 0 && <span className="text-slate-400">{tabCounts[id]}</span>}
          </button>
        ))}
      </div>

      {/* Historical Timeline Replay Scrubber Bar */}
      {isTimelineActive && (
        <div className="bg-cyber-card border border-cyan-500/40 rounded-xl p-3.5 shadow-lg shadow-cyan-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-bold">
                <Clock className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                <span>Historical Timeline Replay</span>
              </div>
              <span className="text-xs text-slate-400">
                Scrubber Time: <span className="text-cyan-300 font-mono font-semibold">{new Date(currentSliderTime).toLocaleTimeString()}</span>
                <span className="text-slate-400 ml-1.5 font-mono text-xs">
                  (+{Math.max(0, Math.round((currentSliderTime - timelineRange.start) / 1000))}s / {Math.max(0, Math.round((timelineRange.end - timelineRange.start) / 1000))}s)
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (currentSliderTime >= timelineRange.end) {
                    setCurrentSliderTime(timelineRange.start);
                  }
                  setIsTimelinePlaying(!isTimelinePlaying);
                }}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition ${
                  isTimelinePlaying 
                    ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40' 
                    : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40'
                }`}
              >
                {isTimelinePlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play (10x Speed)</span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  setIsTimelinePlaying(false);
                  setCurrentSliderTime(timelineRange.start);
                }}
                title="Reset scrubber to session start"
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Start
              </button>

              <button
                onClick={() => {
                  setIsTimelinePlaying(false);
                  setCurrentSliderTime(timelineRange.end);
                }}
                title="Jump scrubber to session end"
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                End
              </button>

              <button
                onClick={() => {
                  setIsTimelineActive(false);
                  setIsTimelinePlaying(false);
                }}
                title="Exit timeline mode and return to live scan"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Range Slider */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-400 shrink-0">
              {new Date(timelineRange.start).toLocaleTimeString()}
            </span>
            <input
              type="range"
              min={timelineRange.start}
              max={timelineRange.end}
              step={Math.max(10, Math.floor((timelineRange.end - timelineRange.start) / 1000) || 100)}
              value={currentSliderTime}
              onChange={(e) => {
                setIsTimelinePlaying(false);
                setCurrentSliderTime(Number(e.target.value));
              }}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
            <span className="text-xs font-mono text-slate-400 shrink-0">
              {new Date(timelineRange.end).toLocaleTimeString()}
            </span>
          </div>
        </div>
      )}
      {(activeTab === 'aps' || activeTab === 'clients' || activeTab === 'probing' || activeTab === 'watchlist') && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 basis-48 items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2 py-1">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input aria-label="Search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setTablePage(1); }} placeholder="Search SSID, MAC or vendor" className="min-w-0 flex-1 bg-transparent text-slate-100 outline-none placeholder:text-slate-400" />
          </label>
          {activeTab === 'aps' && (
            <>
              <select aria-label="Band filter" value={bandFilter} onChange={(e) => { setBandFilter(e.target.value); setTablePage(1); }} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100">
                <option value="all">All bands</option>
                <option value="2.4">2.4 GHz</option>
                <option value="5">5 GHz</option>
              </select>
              <select aria-label="Security filter" value={securityFilter} onChange={(e) => { setSecurityFilter(e.target.value); setTablePage(1); }} className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-slate-100">
                {SECURITY_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <ToolbarButton icon={Layers} label={isGroupByCluster ? 'Ungroup Clusters' : 'Group Clusters'} active={isGroupByCluster} onClick={() => setIsGroupByCluster(prev => !prev)} title="Group sequential BSSIDs that belong to the same hardware" />
              <span className="text-slate-400">{apList.length} of {apCount} shown</span>
            </>
          )}
          {baselineSnapshot && (
            <>
              <ToolbarButton icon={GitCompare} label="New since baseline" active={showNewSinceBaseline} onClick={() => setShowNewSinceBaseline((v) => !v)} />
              <ToolbarButton label="Clear baseline" onClick={handleClearBaseline} />
            </>
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-3 @3xl:flex-row">
        <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80">
          {/* Tab 1: Access Points (BSSIDs) */}
          {activeTab === 'aps' && (Object.keys(devices).length === 0 ? (
            <EmptyState
              icon={Radar}
              title={isMonitoring ? 'Listening, no networks yet' : 'No networks surveyed'}
              body={isMonitoring
                ? `Listening on channel ${channel}. Turn on Auto-Hop, or tune to 1, 6 or 11 where beacons are most common.`
                : isConnected
                  ? 'The adapter is ready. Press Start monitor to hear beacons and probe responses.'
                  : 'Plug in an Alfa AWUS036ACH (RTL8812AU) or Panda PAU09 (RT5572), bind it to WinUSB on Windows, then connect. Or load a capture, a survey file or the sample survey.'}
              action={(
                <>
                  <ToolbarButton icon={HelpCircle} label="Driver guide" onClick={() => { setSetupGuideError(null); setIsSetupGuideOpen(true); }} />
                  <ToolbarButton icon={Upload} label="Open a .pcap" onClick={() => pcapFileInputRef.current?.click()} />
                  {!isConnected && <ToolbarButton icon={FlaskConical} label="Load sample survey" onClick={loadSample} />}
                </>
              )}
            />
          ) : (
            <div className="h-64">
              <NetworkTable
                rows={apRows}
                selectedKey={selectedItem?.type === 'ap' ? selectedItem.data.bssid : null}
                sortBy={sortBy}
                onSort={(next) => { setSortBy(next); setTablePage(1); }}
                onSelect={(row) => (row.isCluster
                  ? setExpandedClusters(prev => ({ ...prev, [row.id]: !prev[row.id] }))
                  : setSelectedItem({ type: 'ap', data: row }))}
                watchlist={watchlist}
                onWatch={toggleWatchlist}
                annotations={deviceAnnotations}
                isNew={isNewDeviceSinceBaseline}
                handshakes={handshakes}
                clusters={bssidClusterMap}
                onCluster={(id) => { setIsGroupByCluster(true); setExpandedClusters(prev => ({ ...prev, [id]: true })); }}
                expanded={expandedClusters}
                gps={currentGps}
                showGps={isGpsTagging}
              />
            </div>
          ))}
          {activeTab === 'aps' && !isGroupByCluster && apList.length > ROWS_PER_PAGE && (
            <div className="flex items-center justify-between border-t border-slate-800 px-3 py-1 text-slate-300">
              <span>{(tablePage - 1) * ROWS_PER_PAGE + 1}-{Math.min(tablePage * ROWS_PER_PAGE, apList.length)} of {apList.length} APs</span>
              <span className="flex gap-1">
                <ToolbarButton label="Prev" disabled={tablePage === 1} onClick={() => setTablePage(p => Math.max(1, p - 1))} />
                <ToolbarButton label="Next" disabled={tablePage * ROWS_PER_PAGE >= apList.length} onClick={() => setTablePage(p => p + 1)} />
              </span>
            </div>
          )}

          {/* Tab 2: Client Stations (STAs) */}
          {activeTab === 'clients' && (
            <ClientsTab
              clientList={clientList}
              deviceAnnotations={deviceAnnotations}
              getRssiBadge={getRssiBadge}
              getSnrBadge={getSnrBadge}
              isNewDeviceSinceBaseline={isNewDeviceSinceBaseline}
              renderClientOsIcon={renderClientOsIcon}
              selectedItem={selectedItem}
              setSelectedItem={setSelectedItem}
              setTablePage={setTablePage}
              signatureRandomizedMacs={signatureRandomizedMacs}
              tablePage={tablePage}
              toggleWatchlist={toggleWatchlist}
              visibleClientList={visibleClientList}
              watchlist={watchlist}
            />
          )}

          {/* Tab: Target Watchlist */}
          {activeTab === 'watchlist' && (
            <WatchlistTab
              getRssiBadge={getRssiBadge}
              setSelectedItem={setSelectedItem}
              toggleWatchlist={toggleWatchlist}
              visibleWatchlistList={visibleWatchlistList}
              watchlistList={watchlistList}
            />
          )}

          {/* Tab: Probing Clients (STAs seeking networks) */}
          {activeTab === 'probing' && (
            <ProbingTab
              getRssiBadge={getRssiBadge}
              probingClientList={probingClientList}
              renderClientOsIcon={renderClientOsIcon}
              selectedItem={selectedItem}
              setSelectedItem={setSelectedItem}
              setTablePage={setTablePage}
              tablePage={tablePage}
              visibleProbingClientList={visibleProbingClientList}
            />
          )}

          {/* Tab: Client Roaming Handoff Analysis */}
          {activeTab === 'roaming' && (
            <RoamingTab
              deviceAnnotations={deviceAnnotations}
              roamHistory={roamHistory}
              setRoamHistory={setRoamHistory}
            />
          )}

          {/* Tab 3: Spectrum Channel Utilization & Congestion */}
          {activeTab === 'spectrum' && (
            <SpectrumTab
              channel={channel}
              channelStats={channelStats}
              handleChannelChange={handleChannelChange}
              setSpectrumBand={setSpectrumBand}
              spectrumBand={spectrumBand}
              spectrumChannels={spectrumChannels}
              spectrumStats={spectrumStats}
            />
          )}

          {/* Tab 4: Live Frames Feed */}
          {activeTab === 'frames' && (
            <FramesTab
              frames={frames}
            />
          )}

          {/* Tab 4: Raw Hex View */}
          {activeTab === 'hex' && (
            <div className="p-3 max-h-[75vh] overflow-y-auto space-y-1 text-xs leading-relaxed scrollbar-thin scrollbar-thumb-slate-800">
              {rawHexLogs.length === 0 ? (
                <div className="p-12 text-center text-slate-400 text-xs">
                  No raw hex packets in buffer.
                </div>
              ) : (
                rawHexLogs.map((log, i) => (
                  <div key={i} className="text-slate-400 hover:text-cyan-300 hover:bg-slate-900/50 px-2 py-0.5 rounded transition">
                    {log}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 5: Network Topology View */}
          {activeTab === 'topology' && (
            <TopologyView
              devices={devices}
              clients={clients}
              selectedItem={selectedItem}
              onSelectNode={(item) => setSelectedItem(item)}
              onSwitchToTable={() => setActiveTab('aps')}
            />
          )}

          {/* Tab 6: Identifier Anomaly Tracking */}
          {activeTab === 'anomalies' && (
            <AnomaliesTab
              anomalies={anomalies}
              getRssiBadge={getRssiBadge}
              setSelectedItem={setSelectedItem}
            />
          )}

          {/* Tab 7: Signal Spatial Mapping Heatmap */}
          {activeTab === 'signalMap' && (
            <div className="p-3">
              <GeospatialMap
                defaultBasemap={sample ? 'none' : 'dark'}
                devices={devices}
                clients={clients}
                currentGps={currentGps}
                onSelectDevice={(dev) => setSelectedItem(dev?.type ? dev : { type: 'ap', data: dev })}
              />
            </div>
          )}

          {/* Tab 8: Spectrum Waterfall Visualization */}
          {activeTab === 'waterfall' && (
            <div className="p-3">
              <SpectrumWaterfall
                latestSlice={latestWaterfallSlice}
                currentChannel={channel}
                isMonitoring={isMonitoring}
              />
            </div>
          )}

          {/* Tab 8b: 2.4GHz Physical Channel Overlap & Interference Visualizer */}
          {activeTab === 'interference' && (
            <ChannelOverlapChart
              channelStats={channelStats}
              devices={devices}
              clients={clients}
              currentChannel={channel}
            />
          )}

          {/* Tab 9: Observable Cleartext Protocol Telemetry */}
          {activeTab === 'cleartext' && (
            <CleartextTab
              cleartextMetadata={cleartextMetadata}
            />
          )}

          {/* Tab 10: Security Heuristics Vulnerability Audit */}
          {activeTab === 'heuristics' && (
            <HeuristicsTab
              heuristicReport={heuristicReport}
              setSelectedItem={setSelectedItem}
            />
          )}

          {/* Tab 11: Layer 3 Mappings */}
          {activeTab === 'layer3' && (
            <Layer3Tab
              clients={clients}
              devices={devices}
              layer3Mappings={layer3Mappings}
              setSelectedItem={setSelectedItem}
            />
          )}

          {/* 18. Automation Rule Engine View */}
          {activeTab === 'rules' && (
            <RulesTab
              newRuleActionPayload={newRuleActionPayload}
              newRuleActionType={newRuleActionType}
              newRuleEventType={newRuleEventType}
              newRuleName={newRuleName}
              newRuleTargetMac={newRuleTargetMac}
              rules={rules}
              setNewRuleActionPayload={setNewRuleActionPayload}
              setNewRuleActionType={setNewRuleActionType}
              setNewRuleEventType={setNewRuleEventType}
              setNewRuleName={setNewRuleName}
              setNewRuleTargetMac={setNewRuleTargetMac}
              setRules={setRules}
              setStatusLevel={setStatusLevel}
              setStatusMessage={setStatusMessage}
            />
          )}
        </div>
        {(selectedItem || (activeTab === 'aps' && apCount > 0)) && (
          <aside aria-label="Details" className="w-full shrink-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/80 @3xl:h-64 @3xl:w-80">
            {!selectedItem && <p className="p-4 text-slate-400">Select a network for its decoded beacon elements, signal history and notes.</p>}
        {/* Slide-out / Side Detail Panel */}
        {selectedItem && (() => {
          const node = (selectedItem.type === 'ap' ? devices[selectedItem.data.bssid] : clients[selectedItem.data.clientMac]) || selectedItem.data;
          const targetMac = (selectedItem.data.bssid || selectedItem.data.clientMac || '').toUpperCase();
          const currentAnnotation = deviceAnnotations[targetMac] || null;

          return (
            <div className="space-y-3 p-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  {selectedItem.type === 'ap' ? (
                    <Radio className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-purple-400" />
                  )}
                  <span className="font-bold text-xs uppercase text-slate-200">
                    {selectedItem.type === 'ap' ? 'Access Point Details' : 'Station Client Details'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button 
                    onClick={() => setIsEditingNote(prev => !prev)}
                    title="Edit Custom Device Annotation & Note (📝)"
                    className={`p-1.5 rounded transition ${
                      isEditingNote 
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                        : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => {
                      setSelectedItem(null);
                      setIsEditingNote(false);
                    }}
                    className="text-slate-400 hover:text-white font-bold text-xs p-1 rounded hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Custom Annotation Card (if saved and not currently in edit mode) */}
              {currentAnnotation && !isEditingNote && (
                <div 
                  className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 transition-all"
                  style={currentAnnotation.customColor ? { borderLeftColor: currentAnnotation.customColor, borderLeftWidth: '4px' } : undefined}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span 
                        className="w-2.5 h-2.5 rounded-full shrink-0" 
                        style={{ backgroundColor: currentAnnotation.customColor || '#10b981' }}
                      />
                      <span className="font-bold text-amber-300 text-xs">
                        {currentAnnotation.customLabel || 'Annotated Device'}
                      </span>
                    </div>
                    <button
                      onClick={() => setIsEditingNote(true)}
                      className="text-xs text-cyan-400 hover:underline flex items-center gap-0.5"
                    >
                      <span>Edit Note</span>
                    </button>
                  </div>
                  {currentAnnotation.notes && (
                    <p className="text-xs text-slate-300 italic pt-0.5 whitespace-pre-wrap leading-relaxed">
                      "{currentAnnotation.notes}"
                    </p>
                  )}
                </div>
              )}

              {/* Custom Annotation Editor Panel */}
              {isEditingNote && (
                <div className="p-3 rounded-xl bg-slate-900/90 border border-amber-500/40 space-y-3 shadow-lg">
                  <div className="text-xs font-bold text-amber-300 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>Device Annotation & Tagging</span>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">{targetMac}</span>
                  </div>

                  {/* Custom Label Input */}
                  <div>
                    <label className="text-xs text-slate-400 font-semibold block mb-1">
                      Custom Label / Alias:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. My Office Printer, Lab AP 1"
                      value={editNoteLabel}
                      onChange={(e) => setEditNoteLabel(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-amber-400 font-medium"
                    />
                  </div>

                  {/* Highlight Color Picker */}
                  <div>
                    <label className="text-xs text-slate-400 font-semibold block mb-1">
                      Highlight Color:
                    </label>
                    <div className="flex items-center gap-2">
                      {[
                        { name: 'Emerald', hex: '#10b981' },
                        { name: 'Cyan', hex: '#06b6d4' },
                        { name: 'Blue', hex: '#3b82f6' },
                        { name: 'Purple', hex: '#a855f7' },
                        { name: 'Amber', hex: '#f59e0b' },
                        { name: 'Rose', hex: '#f43f5e' }
                      ].map((col) => (
                        <button
                          key={col.hex}
                          type="button"
                          onClick={() => setEditNoteColor(col.hex)}
                          className={`w-5 h-5 rounded-full transition-transform ${
                            editNoteColor === col.hex ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100 hover:scale-105'
                          }`}
                          style={{ backgroundColor: col.hex }}
                          title={col.name}
                        />
                      ))}
                      {editNoteColor && (
                        <button
                          type="button"
                          onClick={() => setEditNoteColor('')}
                          className="text-xs text-slate-400 hover:text-slate-300 underline ml-1"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Notes Textarea */}
                  <div>
                    <label className="text-xs text-slate-400 font-semibold block mb-1">
                      Device Notes:
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Physical location, device type, owner, observations..."
                      value={editNoteText}
                      onChange={(e) => setEditNoteText(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-amber-400 resize-none"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                    {currentAnnotation ? (
                      <button
                        type="button"
                        onClick={handleDeleteAnnotation}
                        className="px-2 py-1 rounded bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold border border-rose-500/30 transition"
                      >
                        Delete
                      </button>
                    ) : <span />}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsEditingNote(false)}
                        className="px-2.5 py-1 rounded bg-slate-800 text-slate-400 hover:text-slate-200 text-xs font-semibold transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveAnnotation}
                        className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow-sm"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div className="flex items-end justify-between gap-2">
                  <Readout size="lg" label="Signal" value={node.rssi ?? '—'} unit="dBm" />
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold">MAC Address</div>
                  <div className="font-bold text-slate-100 text-sm mt-0.5">
                    {node.bssid || node.clientMac}
                  </div>
                </div>

              <div>
                <div className="text-xs text-slate-400 uppercase font-semibold">Vendor (OUI Lookup)</div>
                <div className="font-bold text-cyan-300 mt-0.5">
                  {node.vendor || getVendor(node.bssid || node.clientMac)}
                </div>
              </div>

              {selectedItem.type === 'ap' ? (
                <>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">SSID</div>
                    <div className="font-semibold text-slate-200 mt-0.5 flex items-center gap-1.5">
                      <span>{node.ssid}</span>
                      {(node.isUnmasked || node.originalHidden) && node.ssid !== '<Hidden SSID>' && (
                        <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5 text-amber-400" />
                          <span>(Unmasked)</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Security Encryption</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold border ${getSecurityBadge(node.security)}`}>
                        {node.security || 'Open'}
                      </span>
                      {(node.isMfpRequired || node.isMfpCapable || node.mfp) && (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{node.isMfpRequired || node.mfp === 'required' ? '802.11w MFP Required' : '802.11w MFP Supported'}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">WPA 4-Way Handshake</div>
                    <div className="mt-0.5">
                      {handshakes[node.bssid]?.isComplete || node.hasHandshake ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <Lock className="w-3 h-3 text-emerald-400" />
                          Complete (Captured: {handshakes[node.bssid]?.messages?.join(', ') || 'M1, M2'})
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs italic">No handshake captured yet</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Fast BSS Roaming (802.11k/v/r)</div>
                    <div className="flex items-center gap-1.5 mt-1">
                      {node.roaming?.k && (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          802.11k (RRM)
                        </span>
                      )}
                      {node.roaming?.v && (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          802.11v (BSS Transition)
                        </span>
                      )}
                      {node.roaming?.r && (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          802.11r (FT Handshake)
                        </span>
                      )}
                      {!node.roaming?.k && !node.roaming?.v && !node.roaming?.r && (
                        <span className="text-slate-400 text-xs italic">No roaming capabilities advertised</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Wi-Fi 6 (802.11ax) & BSS Color</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {node.isWifi6 ? (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
                          802.11ax High-Efficiency
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs italic">Legacy Wi-Fi</span>
                      )}
                      {(node.bssColor !== undefined && node.bssColor !== null) && (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono">
                          BSS Color: {node.bssColor} {node.bssColorDisabled ? '(Disabled)' : '(Spatial Reuse)'}
                        </span>
                      )}
                    </div>
                    {node.heCapabilities && (
                      <div className="mt-1 text-xs text-slate-400 font-mono space-y-0.5">
                        {node.heCapabilities.macCap && <div>HE MAC: {node.heCapabilities.macCap}</div>}
                        {node.heCapabilities.phyCap && <div>HE PHY: {node.heCapabilities.phyCap.slice(0, 16)}...</div>}
                      </div>
                    )}
                  </div>
                  {node.isRogueSuspect && (
                    <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/60 text-rose-200">
                      <div className="font-bold flex items-center gap-1.5 text-rose-300">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                        <span>Rogue AP / Evil Twin Warning</span>
                      </div>
                      <div className="mt-1 text-xs text-rose-200/90 leading-tight">
                        {node.rogueReason || 'Conflicting encryption or hardware vendor detected for this SSID.'}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Associated AP BSSID</div>
                    <div className="font-semibold text-slate-200 mt-0.5">
                      {node.bssid}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Information Element Signature & OS</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-cyan-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 break-all select-all">
                        {node.signature || 'None captured'}
                      </span>
                      {(() => {
                        const os = identifyOS(node.signature || node.tagSequence, {
                          dhcpHostname: node.dhcpHostname,
                          vendor: node.vendor
                        });
                        const pres = getOsPresentation(os);
                        return (
                          <span className={`px-2 py-0.5 rounded text-xs font-bold border flex items-center gap-1 ${pres.badge}`}>
                            {renderClientOsIcon(node)}
                            <span>{pres.label}</span>
                          </span>
                        );
                      })()}
                      {signatureRandomizedMacs.has(node.clientMac) && (
                        <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                          Potential Randomization
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 uppercase font-semibold">Probed Networks (SSIDs)</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {node.probedSsids && node.probedSsids.length > 0 ? (
                        node.probedSsids.map((s, i) => (
                          <span key={i} className="px-1.5 py-0.5 rounded text-xs bg-amber-500/10 text-amber-300 border border-amber-500/30 font-mono">
                            {s}
                          </span>
                        ))
                      ) : node.probedSsid ? (
                        <span className="px-1.5 py-0.5 rounded text-xs bg-amber-500/10 text-amber-300 border border-amber-500/30 font-mono">
                          {node.probedSsid}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs italic">No specific SSIDs probed</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold">Signal (RSSI) & SNR</div>
                  <div className="font-bold text-slate-200 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded text-xs border ${getRssiBadge(node.rssi)}`}>
                      {node.rssi} dBm
                    </span>
                    {node.snr !== null && node.snr !== undefined && (
                      <span className={`px-2 py-0.5 rounded text-xs font-bold border ${getSnrBadge(node.snr)}`}>
                        {node.snr} dB SNR
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5">
                    <Sparkline data={node.rssiHistory} width={80} height={20} />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold">Channel</div>
                  <div className="font-bold text-slate-200 mt-0.5">
                    CH {node.channel}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold">Total Packets Captured</div>
                  <div className="font-bold text-purple-400 mt-0.5">
                    {node.packetCount || 1}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400 uppercase font-semibold">First Seen</div>
                  <div className="text-slate-400 text-xs mt-0.5 truncate" title={node.firstSeen || node.timestamp}>
                    {node.firstSeen || node.timestamp || 'N/A'}
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <div className="text-xs text-slate-400 uppercase font-semibold">Last Seen</div>
                <div className="text-slate-400 text-xs mt-0.5 truncate" title={node.lastSeen || node.timestamp}>
                  {node.lastSeen || node.timestamp || 'N/A'}
                </div>
              </div>

              {selectedItem.type === 'ap' && <BeaconElements ap={node} />}

              {/* GPS Coordinates & Distance if GPS enabled */}
              {isGpsTagging && (
                <div className="pt-2 border-t border-slate-800/80">
                  <div className="text-xs text-slate-400 uppercase font-semibold flex items-center gap-1">
                    <Compass className="w-3 h-3 text-cyan-400" />
                    <span>GPS Telemetry</span>
                  </div>
                  {node.latitude != null ? (
                    <div className="text-xs text-slate-300 mt-1 font-mono space-y-0.5">
                      <div>Lat: <span className="text-cyan-300 font-bold">{Number(node.latitude).toFixed(6)}</span></div>
                      <div>Lon: <span className="text-cyan-300 font-bold">{Number(node.longitude).toFixed(6)}</span></div>
                      {node.accuracy != null && (
                        <div className="text-xs text-slate-400">Accuracy: ±{Math.round(node.accuracy)} m</div>
                      )}
                      {currentGps?.latitude != null && (
                        <div className="text-xs text-emerald-400 font-semibold">
                          Distance: {calculateHaversineDistance(currentGps.latitude, currentGps.longitude, node.latitude, node.longitude)} m
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-slate-400 text-xs italic mt-0.5">Not tagged with GPS</div>
                  )}
                </div>
              )}

              {/* Hardware Output Endpoint Write Test Action */}
              <div className="pt-3 border-t border-slate-800/80">
                {(() => {
                  const hasTx = !activeDeviceProfile || hasCapability(activeDeviceProfile, CAPABILITIES.TX_SUPPORT);
                  return (
                    <div>
                      <button
                        onClick={handleRunWriteTest}
                        disabled={sample || isTestingWrite || !hasTx}
                        title={sample ? 'Sample survey: needs a connected adapter' : !hasTx ? 'Transmit not supported by this chipset.' : 'Sends 32-byte test payload to verify USB OUT endpoint'}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isTestingWrite ? 'Testing Endpoint...' : 'Run TX Loopback Test'}</span>
                      </button>
                      <div className="text-xs mt-1 text-center">
                        {!hasTx ? (
                          <span className="text-amber-400 font-semibold cursor-help" title="Transmit not supported by this chipset.">
                            Transmit not supported by this chipset.
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            Sends 32-byte test payload to verify USB OUT endpoint
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Targeted Device PCAP Extraction Action */}
              <div className="pt-2 border-t border-slate-800/80">
                <button
                  onClick={() => {
                    const mac = (node.bssid || node.clientMac || '').toUpperCase();
                    if (!mac) return;
                    const count = downloadTargetedPcap(rawPacketsRef.current.toArray(), mac);
                    if (count > 0) {
                      setStatusMessage(`Exported targeted PCAP (${count.toLocaleString()} frames) for ${mac}`);
                      setStatusLevel('success');
                    } else {
                      setStatusMessage(`No captured frames found in buffer matching ${mac}`);
                      setStatusLevel('info');
                    }
                  }}
                  disabled={sample}
                  className="disabled:opacity-40 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition shadow-sm"
                  title="Extract and download Wireshark PCAP containing only traffic related to this device"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Device PCAP</span>
                </button>
              </div>
            </div>
          </div>
        ); })()}
          </aside>
        )}
      </div>

      {activeTab === 'aps' && apCount > 0 && (
        <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-3">
          <ChannelOccupancy devices={devices} band="2.4" selectedKey={selectedKey} onSelect={selectAp} />
          <ChannelOccupancy devices={devices} band="5" selectedKey={selectedKey} onSelect={selectAp} />
          <SignalStrip node={selectedNode} label={selectedNode?.ssid || selectedNode?.clientMac} />
        </div>
      )}
      </ProductShell>

      {/* Session Manager Modal (IndexedDB) */}
      {isSessionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-cyber-card border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Saved Capture Sessions</h3>
                  <p className="text-xs text-slate-400">IndexedDB local offline storage for long-term telemetry</p>
                </div>
              </div>
              <button
                onClick={() => setIsSessionModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Session List */}
            <div className="p-5 flex-1 overflow-y-auto space-y-3">
              {savedSessionsList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  <Database className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p>No saved capture sessions found in IndexedDB.</p>
                  <p className="text-xs text-slate-400 mt-1">Click "Save Session" in the action bar to preserve current capture state.</p>
                </div>
              ) : (
                savedSessionsList.map(sess => (
                  <div
                    key={sess.id}
                    className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-slate-700 flex items-center justify-between gap-3 transition"
                  >
                    <div>
                      <div className="text-xs font-bold text-cyan-300 font-mono">
                        {sess.name || sess.id}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-3 font-mono">
                        <span>{new Date(sess.timestamp).toLocaleString()}</span>
                        <span>•</span>
                        <span className="text-emerald-400">{sess.deviceCount} APs</span>
                        <span>•</span>
                        <span className="text-purple-400">{sess.clientCount} Clients</span>
                        <span>•</span>
                        <span className="text-slate-400">{sess.packetCount} packets</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleLoadSession(sess.id)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 text-xs font-semibold transition"
                      >
                        Load Session
                      </button>
                      <button
                        onClick={(e) => handleDeleteSession(sess.id, e)}
                        className="p-1.5 rounded-lg bg-rose-600/10 hover:bg-rose-600/20 text-rose-400 border border-rose-500/20 transition"
                        title="Delete session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/60 flex items-center justify-between text-xs">
              <span className="text-slate-400 text-xs">
                {savedSessionsList.length} session{savedSessionsList.length !== 1 ? 's' : ''} stored locally
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveSession}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 text-slate-950 font-bold hover:bg-cyan-500 transition text-xs flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Current State</span>
                </button>
                <button
                  onClick={() => setIsSessionModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition text-xs font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Windows Driver Setup Guide Modal */}
      <SetupGuideModal
        isOpen={isSetupGuideOpen}
        onClose={() => {
          setIsSetupGuideOpen(false);
          setSetupGuideError(null);
        }}
        initialError={setupGuideError}
      />
    </div>
  );
}
