import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Binary, FileCode, FlaskConical, Play, Plus, StepForward, X, Maximize2 } from 'lucide-react';

import { registry, Chef, magic } from '../../utils/cyberchef/index.js';
import { useSerial } from '../../context/SerialContext.jsx';
import CyberChefCommandPalette from '../workbenches/CyberChefCommandPalette.jsx';
import CyberChefRecipeTestModal from '../workbenches/CyberChefRecipeTestModal.jsx';
import { downloadStandaloneHtml } from '../../utils/cyberchef/exportStandalone.js';
import sessionHistory from '../../utils/cyberchef/history.js';
import {
  parseCyberChefRecipe,
  formatCyberChefRecipe,
  encodeRecipeHash,
  decodeRecipeHash,
  normalizeSteps
} from '../../utils/cyberchef/recipeUrl.js';
import { confirmAction } from '../../utils/sessionLog.js';
import { ProductShell, ToolbarButton } from '../common/product/index.js';
import { DemoBanner } from '../common/DemoNotice.jsx';
import CyberChefOps from './cyberchef/CyberChefOps.jsx';
import CyberChefRecipe from './cyberchef/CyberChefRecipe.jsx';
import { CyberChefInput, CyberChefOutput } from './cyberchef/CyberChefIO.jsx';
import { ImportModal, MagicModal, PipeModal, PresetsModal } from './cyberchef/CyberChefModals.jsx';
import {
  EXAMPLES, FILE_PLACEHOLDER, applyEol, base64ToBytes, continueOptions, describeBytes, loadFavourites,
  SCRIPT_NOTICE, holdScripts, serializeRecipe, stepOptions, storeFavourites, textInput, toUiSteps
} from './cyberchef/cyberchefData.js';

/**
 * Safe Serial Hook Wrapper
 * Guarantees component stability even outside SerialProvider or in unit test runners.
 */
function useSafeSerial() {
  try {
    return useSerial();
  } catch {
    return null;
  }
}


// Built-in Recipe Presets
const RECIPE_PRESETS = [
  {
    name: 'Deobfuscate Base64 Gzip',
    steps: [
      { op: 'From Base64', args: {} },
      { op: 'Gunzip', args: {} }
    ]
  },
  {
    name: 'JWT Decoder & Formatter',
    steps: [
      { op: 'Parse JWT', args: {} }
    ]
  },
  {
    name: 'Extract Network Indicators',
    steps: [
      { op: 'Extract IP addresses', args: { includeIpv6: 'Yes', uniqueOnly: 'Yes' } },
      { op: 'Extract URLs', args: { uniqueOnly: 'Yes' } }
    ]
  },
  {
    name: 'Hex to Canonical Hexdump',
    steps: [
      { op: 'From Hex', args: {} },
      { op: 'To Hexdump', args: { width: 16 } }
    ]
  },
  {
    name: 'Line-by-Line Fork Base64',
    steps: [
      { op: 'Fork', args: { splitDelimiter: '\\n', mergeDelimiter: '\\n' } },
      { op: 'To Base64', args: {} },
      { op: 'Merge', args: { delimiter: ',' } }
    ]
  }
];

const MAGIC_LIMIT = 1024 * 1024;

function newTab(number, overrides = {}) {
  return {
    id: `tab-${number}`,
    title: `Input ${number}`,
    ...textInput(''),
    activeRecipe: [],
    outputText: '',
    outputHex: '',
    outputBase64: '',
    outputHexdump: '',
    outputFormat: 'text',
    bakeDurationMs: null,
    errorMsg: null,
    errorStepIndex: null,
    paused: false,
    pausedStepIndex: null,
    pausedStepOp: null,
    ...overrides
  };
}

const bakedFields = (data) => ({
  outputText: data.result || '',
  outputHex: data.hex || '',
  outputBase64: data.base64 || '',
  outputHexdump: data.hexdump || '',
  bakeDurationMs: data.durationMs,
  paused: data.paused,
  pausedStepIndex: data.pausedStepIndex,
  pausedStepOp: data.pausedStepOp,
  errorMsg: null,
  errorStepIndex: null
});

const failedFields = (message, stepIndex) => ({
  outputText: '',
  outputHex: '',
  outputBase64: '',
  outputHexdump: '',
  bakeDurationMs: null,
  paused: false,
  pausedStepIndex: null,
  errorStepIndex: Number.isInteger(stepIndex) ? stepIndex : null,
  errorMsg: Number.isInteger(stepIndex) ? `Step ${stepIndex + 1} failed: ${message}` : `Recipe error: ${message}`
});

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** `initial` seeds the first tab (used by tests). */
export default function CyberChefWorkbench({ initial }) {
  const [tabs, setTabs] = useState(() => [newTab(1, initial)]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const tabCounter = useRef(1);

  const [autoBake, setAutoBake] = useState(true);
  const [isBaking, setIsBaking] = useState(false);
  const [searchOp, setSearchOp] = useState('');
  const [favourites, setFavourites] = useState(loadFavourites);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const [magicResult, setMagicResult] = useState(null);
  const [showMagicModal, setShowMagicModal] = useState(false);
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [savedUserPresets, setSavedUserPresets] = useState([]);

  // Stream piping (serial port or clearly labelled mock generators)
  const safeSerial = useSafeSerial();
  const [showHardwareModal, setShowHardwareModal] = useState(false);
  const [isPipingActive, setIsPipingActive] = useState(false);
  const [pipingSource, setPipingSource] = useState('mock_nmea');
  const [pipingBufferLimit, setPipingBufferLimit] = useState(10240);
  const [pipingStats, setPipingStats] = useState({ bytes: 0, frames: 0 });
  const pipingIntervalMs = 300;
  const pipingBufferRef = useRef(new Uint8Array(0));
  const lastProcessedSerialIdRef = useRef(null);

  const workerRef = useRef(null);
  const requestIdRef = useRef(0);
  const pendingRef = useRef(new Map()); // request id -> what was baked, for the worker's reply
  const latestRef = useRef(new Map()); // tab id -> newest request id
  const fileInputRef = useRef(null);
  const recipeFileInputRef = useRef(null);
  const [ccExportNote, setCcExportNote] = useState('');
  const [showCcImportModal, setShowCcImportModal] = useState(false);
  const [ccImportText, setCcImportText] = useState('');
  const [ccImportError, setCcImportError] = useState('');
  const [ccImportReport, setCcImportReport] = useState(null);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [historySnapshots, setHistorySnapshots] = useState(() => sessionHistory.getSnapshots());
  const recipeUndoStackRef = useRef(new Map()); // tab id -> earlier recipes

  const [isPresentationMode, setIsPresentationMode] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [testingRecipe, setTestingRecipe] = useState(null);
  const [editorSkin, setEditorSkin] = useState(() => {
    try {
      return localStorage.getItem('cyberchef_theme') || 'cyberpunk';
    } catch {
      return 'cyberpunk';
    }
  });
  const handleSkinChange = (skin) => {
    setEditorSkin(skin);
    try {
      localStorage.setItem('cyberchef_theme', skin);
    } catch {}
  };

  useEffect(() => sessionHistory.subscribe(setHistorySnapshots), []);

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) || tabs[0], [tabs, activeTabId]);

  const updateTab = useCallback((tabId, updater) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? (typeof updater === 'function' ? updater(t) : { ...t, ...updater }) : t)));
  }, []);
  const updateActiveTab = useCallback((updater) => updateTab(activeTabId, updater), [activeTabId, updateTab]);

  const flash = useCallback((message) => {
    setNotice(message);
    setTimeout(() => setNotice((current) => (current === message ? '' : current)), 4000);
  }, []);

  const copyText = useCallback((text, done) => {
    Promise.resolve(navigator.clipboard?.writeText(text))
      .then(() => flash(done))
      .catch(() => flash('The browser refused clipboard access.'));
  }, [flash]);

  // ---- Recipe edits (each one can be undone) ----
  const setRecipe = useCallback((next, extra = {}) => {
    const stack = recipeUndoStackRef.current.get(activeTabId) || [];
    stack.push(activeTab.activeRecipe);
    if (stack.length > 30) stack.shift();
    recipeUndoStackRef.current.set(activeTabId, stack);
    updateActiveTab({ activeRecipe: next, paused: false, pausedStepIndex: null, errorMsg: null, errorStepIndex: null, ...extra });
  }, [activeTabId, activeTab.activeRecipe, updateActiveTab]);

  const handleUndoRecipe = useCallback(() => {
    const prev = recipeUndoStackRef.current.get(activeTabId)?.pop();
    if (prev) updateActiveTab({ activeRecipe: prev, paused: false, pausedStepIndex: null, errorMsg: null, errorStepIndex: null });
  }, [activeTabId, updateActiveTab]);

  const addOperation = (opIdentifier) => {
    const op = registry.get(opIdentifier);
    const args = {};
    for (const a of op?.args || []) if (a.default !== undefined) args[a.name] = a.default;
    setRecipe([...activeTab.activeRecipe, ...toUiSteps([{ op: op?.name || opIdentifier, args }])]);
  };
  const removeStep = (index) => setRecipe(activeTab.activeRecipe.filter((_, i) => i !== index));
  const patchStep = (index, patch) =>
    updateActiveTab((tab) => ({
      ...tab,
      paused: false,
      pausedStepIndex: null,
      activeRecipe: tab.activeRecipe.map((step, i) => (i === index ? { ...step, ...patch(step) } : step))
    }));
  const updateStepArg = (index, name, value) => patchStep(index, (s) => ({ args: { ...s.args, [name]: value } }));
  const toggleStep = (index, flag) => patchStep(index, (s) => ({ [flag]: !s[flag] }));

  const loadExample = (id) => {
    const example = EXAMPLES.find((e) => e.id === id) || EXAMPLES[0];
    setRecipe(toUiSteps(normalizeSteps(example.steps)), textInput(example.input));
  };

  // ---- Save, load, share ----
  const recipeJson = useCallback(() => JSON.stringify(serializeRecipe(activeTab.activeRecipe), null, 2), [activeTab.activeRecipe]);

  const exportRecipeFile = useCallback(() => {
    saveBlob(new Blob([recipeJson()], { type: 'application/json' }), `recipe_${Date.now()}.cyberchef`);
  }, [recipeJson]);

  const importRecipeFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed)) throw new Error('the file does not hold a list of steps');
        const { steps, held } = holdScripts(toUiSteps(normalizeSteps(parsed)));
        setRecipe(steps);
        flash(held ? SCRIPT_NOTICE : `Loaded ${file.name}.`);
      } catch (err) {
        flash(`Could not load ${file.name}: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const copyCyberChefRecipe = () => {
    const { text, skipped } = formatCyberChefRecipe(activeTab.activeRecipe);
    const note = skipped.length ? `Not included (no CyberChef equivalent): ${skipped.map((s) => s.name).join(', ')}` : '';
    setCcExportNote(note);
    copyText(text, note || 'CyberChef recipe string copied.');
  };

  const applyCyberChefImport = () => {
    setCcImportError('');
    setCcImportReport(null);
    const raw = ccImportText.trim();
    if (!raw) {
      setCcImportError('Paste a recipe such as To_Base64(\'A-Za-z0-9+/=\') or a CyberChef link first.');
      return;
    }
    try {
      let result;
      const hashAt = raw.indexOf('#');
      if (/^https?:\/\//i.test(raw) && hashAt >= 0) result = decodeRecipeHash(raw.slice(hashAt));
      else if (/^#?recipe=/.test(raw)) result = decodeRecipeHash(raw);
      else result = parseCyberChefRecipe(raw);
      const steps = result.steps || [];
      if (steps.length === 0 && result.unsupported.length === 0) {
        setCcImportError('No operations were found in that text.');
        return;
      }
      if (steps.length > 0) {
        const safe = holdScripts(toUiSteps(steps));
        setRecipe(safe.steps, typeof result.input === 'string' ? textInput(result.input) : {});
        if (safe.held) flash(SCRIPT_NOTICE);
      }
      if (result.unsupported.length > 0) {
        setCcImportReport({ imported: steps.length, unsupported: result.unsupported });
      } else {
        setShowCcImportModal(false);
        setCcImportText('');
      }
    } catch (err) {
      setCcImportError(err.message || 'Could not read that recipe.');
    }
  };

  // Append incoming hardware stream bytes into rolling buffer & active tab input
  const appendHardwareBytes = useCallback((newBytes) => {
    if (!newBytes || newBytes.length === 0) return;
    const current = pipingBufferRef.current;
    const combined = new Uint8Array(current.length + newBytes.length);
    combined.set(current, 0);
    combined.set(newBytes, current.length);

    let trimmed = combined;
    if (pipingBufferLimit > 0 && combined.length > pipingBufferLimit) {
      trimmed = combined.slice(combined.length - pipingBufferLimit);
    }
    pipingBufferRef.current = trimmed;

    setPipingStats((prev) => ({
      bytes: prev.bytes + newBytes.length,
      frames: prev.frames + 1
    }));

    const text = new TextDecoder('utf-8', { fatal: false }).decode(trimmed);
    updateActiveTab({
      inputBuffer: trimmed.buffer.slice(trimmed.byteOffset, trimmed.byteOffset + trimmed.byteLength),
      inputText: text,
      fileMeta: null,
      sampleSource: pipingSource === 'serial' ? null : pipingSource
    });
  }, [pipingBufferLimit, pipingSource, updateActiveTab]);

  // Reset rolling hardware buffer
  const clearHardwareBuffer = useCallback(() => {
    pipingBufferRef.current = new Uint8Array(0);
    setPipingStats({ bytes: 0, frames: 0 });
    updateActiveTab({
      inputBuffer: null,
      inputText: '',
      fileMeta: null,
      sampleSource: null
    });
  }, [updateActiveTab]);

  // WebSerial Ingestion Listener
  useEffect(() => {
    if (!isPipingActive || pipingSource !== 'serial' || !safeSerial?.activeBoard) return;
    const entries = safeSerial.activeBoard.entries || [];
    if (entries.length === 0) return;

    let startIndex = 0;
    if (lastProcessedSerialIdRef.current) {
      const idx = entries.findIndex((e) => e.id === lastProcessedSerialIdRef.current);
      if (idx !== -1) {
        startIndex = idx + 1;
      }
    }

    const toProcess = entries.slice(startIndex).filter((e) => e.type === 'rx');
    if (toProcess.length > 0) {
      lastProcessedSerialIdRef.current = entries[entries.length - 1].id;
      for (const ent of toProcess) {
        if (ent.rawBytes && ent.rawBytes.length > 0) {
          appendHardwareBytes(new Uint8Array(ent.rawBytes));
        } else if (ent.text) {
          appendHardwareBytes(new TextEncoder().encode(ent.text));
        }
      }
    }
  }, [isPipingActive, pipingSource, safeSerial?.activeBoard?.entries, appendHardwareBytes]);

  // Mock Telemetry & Wi-Fi Generator Loop
  useEffect(() => {
    if (!isPipingActive || pipingSource === 'serial') return;
    let counter = 0;
    const interval = setInterval(() => {
      counter++;
      let chunk;
      if (pipingSource === 'mock_nmea') {
        const lat = (4807.038 + (counter % 50) * 0.001).toFixed(3);
        const lon = (1131.000 + (counter % 50) * 0.001).toFixed(3);
        const time = String(120000 + (counter % 3600)).padStart(6, '0');
        const str = `$GNGGA,${time},${lat},N,0${lon},E,1,08,0.9,545.4,M,46.9,M,,*47\r\n$GPRMC,${time},A,${lat},N,0${lon},E,022.4,084.4,241026,003.1,W*6A\r\n`;
        chunk = new TextEncoder().encode(str);
      } else if (pipingSource === 'mock_esp32') {
        const heap = 280000 - (counter % 100) * 128;
        const rssi = 45 + (counter % 35);
        const str = `[${new Date().toISOString().slice(11, 23)}] [ESP32-S3] HEAP: ${heap}B RSSI: -${rssi}dBm CH: 6 IP: 192.168.4.1 PKT_RX: ${counter * 4}\r\n`;
        chunk = new TextEncoder().encode(str);
      } else if (pipingSource === 'mock_binary') {
        const frame = new Uint8Array(16);
        frame[0] = 0xAA;
        frame[1] = 0x55;
        frame[2] = counter & 0xff;
        frame[3] = (counter >> 8) & 0xff;
        for (let i = 4; i < 14; i++) frame[i] = (counter * i + 33) & 0xff;
        frame[14] = 0x0D;
        frame[15] = 0x0A;
        chunk = frame;
      } else if (pipingSource === 'mock_wifi') {
        const frame = new Uint8Array(32);
        frame[0] = 0x80; // Beacon frame
        frame[1] = 0x00;
        frame[2] = 0x00;
        frame[3] = 0x00;
        for (let i = 4; i < 10; i++) frame[i] = 0xff; // Broadcast dest
        for (let i = 10; i < 16; i++) frame[i] = (0x00 + i * 17) & 0xff; // Source MAC
        for (let i = 16; i < 22; i++) frame[i] = (0x00 + i * 17) & 0xff; // BSSID
        frame[22] = counter & 0xff;
        frame[23] = (counter >> 8) & 0xff;
        const tag = new TextEncoder().encode('MOCK_WIFI');
        frame[24] = 0x00;
        frame[25] = tag.length;
        frame.set(tag, 26);
        chunk = frame;
      }
      if (chunk) {
        appendHardwareBytes(chunk);
      }
    }, pipingIntervalMs);

    return () => clearInterval(interval);
  }, [isPipingActive, pipingSource, pipingIntervalMs, appendHardwareBytes]);

  // ---- Presets saved in this browser ----
  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('cyberchef_saved_recipes'));
      // Normalize saved steps by op id/name so renamed or id-only entries still load
      if (Array.isArray(parsed)) setSavedUserPresets(parsed.map((p) => ({ ...p, steps: normalizeSteps(p && p.steps) })));
    } catch {}
  }, []);

  const storePresets = (list) => {
    setSavedUserPresets(list);
    try {
      localStorage.setItem('cyberchef_saved_recipes', JSON.stringify(list));
    } catch {}
  };
  const savePreset = (name) =>
    storePresets([...savedUserPresets.filter((p) => p.name !== name), { name, steps: serializeRecipe(activeTab.activeRecipe) }]);
  const deletePreset = (name) => {
    if (confirmAction(`Delete the saved recipe "${name}"?`, 'CyberChef')) storePresets(savedUserPresets.filter((p) => p.name !== name));
  };
  const loadPreset = (preset) => {
    setRecipe(toUiSteps(normalizeSteps(preset.steps)));
    setShowPresetsModal(false);
  };

  const toggleFavourite = (name) => {
    const next = favourites.includes(name) ? favourites.filter((f) => f !== name) : [...favourites, name];
    setFavourites(next);
    storeFavourites(next);
  };

  // ---- Baking: Web Worker, or the main thread where there is none ----
  const finishBake = useCallback((reqId, job, data) => {
    pendingRef.current.delete(reqId);
    if (latestRef.current.get(job.tabId) !== reqId) return;
    if (pendingRef.current.size === 0) setIsBaking(false);
    if (!data.success) {
      updateTab(job.tabId, failedFields(data.error, data.stepIndex));
      return;
    }
    updateTab(job.tabId, bakedFields(data));
    if (job.recipe.length && job.text) {
      sessionHistory.addSnapshot({
        input: job.text,
        recipe: job.recipe,
        output: data.result || '',
        outputHex: data.hex || '',
        durationMs: data.durationMs
      });
    }
  }, [updateTab]);

  const bakeHere = useCallback(async (reqId, job) => {
    const start = performance.now();
    let data;
    try {
      const dish = await new Chef().bake(job.input, job.recipe, job.options);
      data = {
        success: true,
        result: dish.toString(),
        hex: dish.toHex(' '),
        base64: dish.toBase64(),
        hexdump: dish.toHexdump(),
        paused: !!dish.paused,
        pausedStepIndex: dish.pausedStepIndex ?? null,
        pausedStepOp: dish.pausedStepOp || null,
        durationMs: Math.round((performance.now() - start) * 100) / 100
      };
    } catch (err) {
      data = { success: false, error: err.message, stepIndex: err.stepIndex };
    }
    finishBake(reqId, job, data);
  }, [finishBake]);

  useEffect(() => {
    if (typeof Worker === 'undefined') return undefined;
    try {
      const worker = new Worker(new URL('../../workers/chefWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const job = data && pendingRef.current.get(data.id);
        if (job) finishBake(data.id, job, data);
      };
      // A worker that cannot start would leave every bake waiting: use the main thread instead.
      worker.onerror = () => {
        workerRef.current = null;
        worker.terminate();
        for (const [reqId, job] of pendingRef.current) bakeHere(reqId, job);
      };
      workerRef.current = worker;
    } catch (err) {
      console.warn('Worker initialization failed, fallback to main thread:', err);
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [finishBake, bakeHere]);

  const executeBake = useCallback((options = {}) => {
    const reqId = ++requestIdRef.current;
    const job = {
      tabId: activeTabId,
      input: activeTab.inputBuffer || applyEol(activeTab.inputText, activeTab.eol),
      // Kept for the history list; file and stream bytes are not stored there.
      text: activeTab.inputBuffer ? '' : activeTab.inputText,
      recipe: activeTab.activeRecipe,
      options
    };
    pendingRef.current.set(reqId, job);
    latestRef.current.set(job.tabId, reqId);
    setIsBaking(true);
    if (workerRef.current) workerRef.current.postMessage({ id: reqId, input: job.input, recipe: job.recipe, options });
    else bakeHere(reqId, job);
  }, [activeTabId, activeTab.inputBuffer, activeTab.inputText, activeTab.eol, activeTab.activeRecipe, bakeHere]);

  // Auto-Bake (300 ms debounce)
  useEffect(() => {
    if (!autoBake) return undefined;
    const timer = setTimeout(() => executeBake(), 300);
    return () => clearTimeout(timer);
  }, [autoBake, executeBake]);

  const stepOneOperation = () => executeBake(stepOptions(activeTab.pausedStepIndex ?? 0));
  const continueExecution = () => executeBake(continueOptions(activeTab.pausedStepIndex ?? 0));

  // ---- Deep links ----
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    try {
      const decoded = decodeRecipeHash(window.location.hash);
      if (decoded.steps) {
        const safe = holdScripts(toUiSteps(decoded.steps));
        updateTab('tab-1', { activeRecipe: safe.steps });
        if (safe.held) flash(SCRIPT_NOTICE);
      }
      if (typeof decoded.input === 'string') updateTab('tab-1', textInput(decoded.input));
      if (decoded.unsupported.length > 0) {
        setCcImportReport({ imported: (decoded.steps || []).length, unsupported: decoded.unsupported });
        setShowCcImportModal(true);
      }
    } catch (err) {
      setCcImportError(`The link could not be restored: ${err.message}`);
      setShowCcImportModal(true);
    }
  }, [updateTab, flash]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const timer = setTimeout(() => {
      try {
        const hash = encodeRecipeHash({
          steps: activeTab.activeRecipe,
          input: !activeTab.inputBuffer ? activeTab.inputText || '' : ''
        });
        window.history.replaceState(null, '', `#${hash}`);
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [activeTab.activeRecipe, activeTab.inputText, activeTab.inputBuffer]);

  // ---- Derived input and output bytes ----
  const inputBytes = useMemo(
    () => (activeTab.inputBuffer
      ? new Uint8Array(activeTab.inputBuffer)
      : new TextEncoder().encode(applyEol(activeTab.inputText, activeTab.eol))),
    [activeTab.inputBuffer, activeTab.inputText, activeTab.eol]
  );
  const outputBytes = useMemo(() => base64ToBytes(activeTab.outputBase64), [activeTab.outputBase64]);
  const inputInfo = useMemo(() => describeBytes(inputBytes), [inputBytes]);
  const outputInfo = useMemo(() => describeBytes(outputBytes), [outputBytes]);

  useEffect(() => {
    try {
      setMagicResult(inputBytes.length && inputBytes.length <= MAGIC_LIMIT
        ? magic(activeTab.inputBuffer || activeTab.inputText, { maxDepth: 3 })
        : null);
    } catch {
      setMagicResult(null);
    }
  }, [inputBytes, activeTab.inputBuffer, activeTab.inputText]);

  // ---- Tabs ----
  const addTab = () => {
    const tab = newTab(++tabCounter.current);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  };
  const closeTab = (tabId) => {
    if (tabs.length === 1) return;
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) setActiveTabId(remaining[0].id);
  };

  // ---- Files and output actions ----
  const processFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      updateActiveTab({
        inputBuffer: reader.result,
        fileMeta: { name: file.name, size: file.size, type: file.type || 'application/octet-stream' },
        inputText: `${FILE_PLACEHOLDER} ${file.name} - ${file.size} bytes]`,
        sampleSource: null
      });
    };
    reader.readAsArrayBuffer(file);
  };
  const clearFile = () => updateActiveTab(textInput(''));

  const useBytesAsInput = (bytes) => {
    const info = describeBytes(bytes);
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (info.encoding === 'Binary') {
      updateActiveTab({
        inputBuffer: bytes.slice().buffer,
        fileMeta: { name: 'output.bin', size: bytes.length, type: 'application/octet-stream' },
        inputText: `${FILE_PLACEHOLDER} output.bin - ${bytes.length} bytes]`,
        sampleSource: null
      });
    } else {
      updateActiveTab(textInput(text));
    }
  };

  const currentOutputDisplay = {
    hex: activeTab.outputHex,
    base64: activeTab.outputBase64,
    hexdump: activeTab.outputHexdump
  }[activeTab.outputFormat] ?? activeTab.outputText;

  const copyOutput = () => {
    copyText(currentOutputDisplay, 'Output copied.');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadOutput = () => {
    const names = { hex: 'cyberchef_output.hex', base64: 'cyberchef_output.b64', hexdump: 'cyberchef_hexdump.txt' };
    if (names[activeTab.outputFormat]) {
      saveBlob(new Blob([currentOutputDisplay], { type: 'text/plain' }), names[activeTab.outputFormat]);
    } else {
      // The exact output bytes, so binary results are not damaged by a text round trip.
      const binary = outputInfo.encoding === 'Binary';
      saveBlob(
        new Blob([outputBytes], { type: binary ? 'application/octet-stream' : 'text/plain;charset=utf-8' }),
        binary ? 'cyberchef_output.bin' : 'cyberchef_output.txt'
      );
    }
  };

  const exportHtmlSession = () => {
    downloadStandaloneHtml({
      title: `${activeTab.title} - CyberChef Workbench Session`,
      input: activeTab.inputText,
      recipe: activeTab.activeRecipe,
      output: activeTab.outputText || currentOutputDisplay,
      outputHex: activeTab.outputHex,
      durationMs: activeTab.bakeDurationMs
    });
  };

  const restoreSnapshot = (snap) => {
    setRecipe(toUiSteps(snap.recipe), textInput(snap.input));
  };

  const allOps = useMemo(() => registry.getAll(), []);
  const categories = useMemo(() => registry.getCategories(), []);

  const handleCommandPaletteAction = (actionId) => {
    if (actionId === 'bake') executeBake();
    else if (actionId === 'toggle_autobake') setAutoBake((prev) => !prev);
    else if (actionId === 'undo') handleUndoRecipe();
    else if (actionId === 'clear_input') updateActiveTab(textInput(''));
    else if (actionId === 'clear_recipe') setRecipe([]);
    else if (actionId === 'copy_recipe') copyText(recipeJson(), 'Recipe JSON copied.');
    else if (actionId === 'save_recipe') exportRecipeFile();
    else if (actionId === 'load_recipe') recipeFileInputRef.current?.click();
    else if (actionId === 'export_html') exportHtmlSession();
    else if (actionId === 'pipe_hardware') setShowHardwareModal(true);
    else if (actionId === 'toggle_presentation') setIsPresentationMode((prev) => !prev);
    else if (actionId.startsWith('view_')) updateActiveTab({ outputFormat: actionId.replace('view_', '') });
  };

  // Keyboard shortcuts apply while the focus is inside this tool only.
  const handleKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'k') setIsCommandPaletteOpen((prev) => !prev);
    else if (key === 'enter') executeBake();
    else if (key === 's') exportRecipeFile();
    else if (key === 'z' && !['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.isContentEditable) handleUndoRecipe();
    else return;
    e.preventDefault();
  };

  // ---- Status ----
  const sample = !!activeTab.sampleSource || (isPipingActive && pipingSource !== 'serial');
  const empty = !activeTab.inputText && !activeTab.inputBuffer && activeTab.activeRecipe.length === 0;
  const status = activeTab.errorMsg
    ? { state: 'error', label: activeTab.errorStepIndex !== null ? `Step ${activeTab.errorStepIndex + 1} failed` : 'Error' }
    : activeTab.paused
      ? { state: 'busy', label: `Paused at step ${activeTab.pausedStepIndex + 1}` }
      : sample
        ? { state: 'idle', label: 'SAMPLE' }
        : isBaking
          ? { state: 'busy', label: 'Baking' }
          : empty
            ? { state: 'idle', label: 'Waiting for input' }
            : activeTab.bakeDurationMs !== null
              ? { state: 'ready', label: `Baked in ${activeTab.bakeDurationMs} ms` }
              : { state: 'idle', label: 'Not baked' };

  const actions = (
    <>
      {activeTab.paused ? (
        <>
          <ToolbarButton variant="primary" icon={Play} label="Continue" onClick={continueExecution} />
          <ToolbarButton icon={StepForward} label="Step" onClick={stepOneOperation} />
        </>
      ) : empty ? (
        <ToolbarButton variant="primary" icon={FlaskConical} label="Load example" onClick={() => loadExample()} />
      ) : (
        <ToolbarButton variant="primary" icon={Play} label="Bake" onClick={() => executeBake()} title="Run the recipe (Ctrl+Enter)" />
      )}
      <label className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
        <input type="checkbox" checked={autoBake} onChange={(e) => setAutoBake(e.target.checked)} className="accent-amber-400" />
        Auto-bake
      </label>
    </>
  );

  const select = 'rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-xs text-slate-100';
  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto" role="group" aria-label="Input tabs">
        {tabs.map((tab) => (
          <span
            key={tab.id}
            className={`flex items-center gap-1 whitespace-nowrap rounded-t border-b-2 px-2 py-0.5 ${
              tab.id === activeTabId ? 'border-amber-400 bg-amber-500/10 text-amber-300' : 'border-transparent text-slate-300'
            }`}
          >
            <button type="button" className="flex items-center gap-1 text-xs font-bold" aria-pressed={tab.id === activeTabId} onClick={() => setActiveTabId(tab.id)}>
              <FileCode className="h-3 w-3" />{tab.title}
            </button>
            {tabs.length > 1 && (
              <button type="button" aria-label={`Close ${tab.title}`} onClick={() => closeTab(tab.id)} className="hover:text-rose-300"><X className="h-3 w-3" /></button>
            )}
          </span>
        ))}
        <ToolbarButton icon={Plus} label="New Tab" onClick={addTab} />
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <select value="" onChange={(e) => e.target.value && loadExample(e.target.value)} aria-label="Load an example" className={select}>
          <option value="">Examples...</option>
          {EXAMPLES.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <select value={editorSkin} onChange={(e) => handleSkinChange(e.target.value)} aria-label="Editor colours" className={select}>
          <option value="cyberpunk">Editor: Cyber</option>
          <option value="matrix">Editor: Matrix</option>
          <option value="light">Editor: Light</option>
        </select>
        <ToolbarButton icon={Binary} label="Commands" title="Command palette (Ctrl+K)" onClick={() => setIsCommandPaletteOpen(true)} />
        <ToolbarButton icon={Maximize2} label={isPresentationMode ? 'Exit Presentation' : 'Presentation mode'} active={isPresentationMode} onClick={() => setIsPresentationMode((prev) => !prev)} />
      </div>
    </div>
  );

  return (
    <div className="h-full min-h-0 outline-none" tabIndex={-1} onKeyDown={handleKeyDown}>
      <ProductShell
        title="CyberChef Workbench"
        subtitle={`Recipe-based data transformer: ${allOps.length} operations, all run in this browser`}
        icon={Binary}
        accent="amber"
        surface="flat"
        brand="DATA-CHEF"
        status={status}
        actions={actions}
        toolbar={toolbar}
      >
        {sample && (
          <DemoBanner className="shrink-0">The input comes from a mock generator. Nothing in it was read from a device or the air.</DemoBanner>
        )}
        <div className="flex shrink-0 flex-col divide-y divide-slate-800 rounded-lg border border-slate-800 bg-cyber-card @md:min-h-[26rem] @md:flex-1 @md:shrink @md:flex-row @md:divide-x @md:divide-y-0">
          {!isPresentationMode && (
            <CyberChefOps
              ops={allOps}
              categories={categories}
              search={searchOp}
              onSearch={setSearchOp}
              favourites={favourites}
              onToggleFavourite={toggleFavourite}
              onAdd={addOperation}
              history={historySnapshots}
              onRestore={restoreSnapshot}
              onClearHistory={() => sessionHistory.clear()}
            />
          )}
          {!isPresentationMode && (
            <CyberChefRecipe
              steps={activeTab.activeRecipe}
              pausedIndex={activeTab.paused ? activeTab.pausedStepIndex : null}
              errorIndex={activeTab.errorStepIndex}
              errorMsg={activeTab.errorMsg}
              canUndo={!!recipeUndoStackRef.current.get(activeTabId)?.length}
              notice={notice}
              onReorder={setRecipe}
              onRemove={removeStep}
              onUpdateArg={updateStepArg}
              onToggle={toggleStep}
              onUndo={handleUndoRecipe}
              onClear={() => setRecipe([])}
              onPresets={() => setShowPresetsModal(true)}
              onTest={() => { setTestingRecipe(activeTab.activeRecipe); setShowTestModal(true); }}
              onSave={exportRecipeFile}
              onLoad={() => recipeFileInputRef.current?.click()}
              onCopyJson={() => copyText(recipeJson(), 'Recipe JSON copied.')}
              onCopyCc={copyCyberChefRecipe}
              onImportCc={() => { setCcImportError(''); setCcImportReport(null); setShowCcImportModal(true); }}
              onShare={() => copyText(window.location.href, 'Link copied. It contains the recipe and, if short, the input.')}
            />
          )}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <CyberChefInput
              key={activeTab.id}
              tab={activeTab}
              bytes={inputBytes}
              info={inputInfo}
              skin={editorSkin}
              initialView={initial?.inputView}
              piping={isPipingActive}
              hasSuggestion={!!magicResult?.bestMatch}
              onText={(val) => updateActiveTab({ inputText: val, inputBuffer: null, fileMeta: null, sampleSource: null })}
              onEol={(eol) => updateActiveTab({ eol })}
              onClearFile={clearFile}
              onUpload={() => fileInputRef.current?.click()}
              onFile={processFile}
              onPipe={() => setShowHardwareModal(true)}
              onMagic={() => setShowMagicModal(true)}
            />
            <CyberChefOutput
              tab={activeTab}
              bytes={outputBytes}
              info={outputInfo}
              display={currentOutputDisplay}
              isBaking={isBaking}
              skin={editorSkin}
              onView={(outputFormat) => updateActiveTab({ outputFormat })}
              onUseAsInput={() => useBytesAsInput(outputBytes)}
              onCopy={copyOutput}
              copied={copied}
              onDownload={downloadOutput}
              onHtml={exportHtmlSession}
              onApplyBytes={useBytesAsInput}
            />
          </div>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          data-cyberchef-input-file
          onChange={(e) => { if (e.target.files?.[0]) processFile(e.target.files[0]); e.target.value = ''; }}
          className="hidden"
        />
        <input type="file" ref={recipeFileInputRef} data-cyberchef-recipe-file onChange={importRecipeFile} accept=".json,.cyberchef" className="hidden" />

        {showMagicModal && (
          <MagicModal
            result={magicResult}
            onClose={() => setShowMagicModal(false)}
            onApply={(recipe) => { setRecipe(toUiSteps(recipe)); setShowMagicModal(false); }}
          />
        )}
        {showCcImportModal && (
          <ImportModal
            text={ccImportText}
            onText={setCcImportText}
            error={ccImportError}
            report={ccImportReport}
            exportNote={ccExportNote}
            onImport={applyCyberChefImport}
            onClose={() => setShowCcImportModal(false)}
          />
        )}
        {showPresetsModal && (
          <PresetsModal
            builtIn={RECIPE_PRESETS}
            saved={savedUserPresets}
            canSave={activeTab.activeRecipe.length > 0}
            onSave={savePreset}
            onLoad={loadPreset}
            onDelete={deletePreset}
            onTest={(steps) => { setTestingRecipe(steps); setShowTestModal(true); }}
            onClose={() => setShowPresetsModal(false)}
          />
        )}
        {showHardwareModal && (
          <PipeModal
            source={pipingSource}
            onSource={setPipingSource}
            limit={pipingBufferLimit}
            onLimit={setPipingBufferLimit}
            serial={safeSerial}
            active={isPipingActive}
            bytes={pipingStats.bytes}
            onClear={clearHardwareBuffer}
            onToggle={() => { setIsPipingActive(!isPipingActive); if (!isPipingActive) setShowHardwareModal(false); }}
            onClose={() => setShowHardwareModal(false)}
          />
        )}

        <CyberChefCommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          operations={allOps}
          onSelectOperation={(op) => addOperation(op.id || op.name)}
          onAction={handleCommandPaletteAction}
          autoBake={autoBake}
        />
        <CyberChefRecipeTestModal
          isOpen={showTestModal}
          onClose={() => setShowTestModal(false)}
          recipe={testingRecipe || activeTab.activeRecipe}
        />
      </ProductShell>
    </div>
  );
}
