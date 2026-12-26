import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Usb, Smartphone, TerminalSquare, Upload, Download, Wifi, Power, Sparkles, Loader2, Play, Folder, FileText,
  ChevronRight, Package, ScrollText, Monitor, Square, Trash2, RefreshCw, Info, FolderDown, FolderPlus, Pencil, FlaskConical, PackagePlus, ShieldAlert
} from 'lucide-react';
import { AdbConnection, requestAdbDevice, defaultKeyStore } from '../../utils/adbDriver';
import {
  parseGetprop, deviceSummary, parseBattery, parseWmSize, LogcatPoller, LOG_LEVELS, parsePackages, installApk, installMultiple, uninstallPackage,
  packagePaths, packageDetails, KEYCODES, inputTextCommand, TerminalText, apkSetFromArchive, deviceInstallProfile,
  pullDirectory, directoryHandleSink, createZipSink, runBugreport, sideload, isRiskyDelete, makeFolder, renameEntry,
  DUMPSYS_SERVICES, dumpsysSnapshot, gestureCommand
} from '../../utils/adbTools';
import {
  SAMPLE_PROPS, SAMPLE_BATTERY, SAMPLE_SCREEN_SIZE, SAMPLE_TERMINAL, SAMPLE_ONE_SHOT, SAMPLE_FILES, SAMPLE_PACKAGES,
  SAMPLE_PACKAGE_DETAILS, SAMPLE_LOGCAT, sampleScreenUrl
} from '../../data/samples/androidSample';
import { EmptyState } from '../common/product';
import { DeviceManager, Btn, Bar, Heading, DroidTable, Facts, INPUT, SAMPLE_REASON } from './android/droidUi';
import { droidStatus, watchUnplug, fmtBytes } from './android/deviceState';

import { confirmAction, record } from '../../utils/sessionLog';
const REBOOT_TARGETS = [
  { id: '', label: 'System' },
  { id: 'bootloader', label: 'Bootloader' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'fastboot', label: 'Fastbootd' }
];
const NAV = [
  ['device', 'Info', Info], ['shell', 'Shell', TerminalSquare], ['files', 'Files', Folder], ['apps', 'Apps', Package],
  ['logcat', 'Logcat', ScrollText], ['screen', 'Screen', Monitor], ['wireless', 'Wireless', Wifi], ['sideload', 'Sideload', PackagePlus]
];
const LEVEL_COLORS = { V: 'text-slate-300', D: 'text-sky-300', I: 'text-emerald-300', W: 'text-amber-300', E: 'text-rose-300', F: 'text-rose-300 font-bold' };
const MAX_LOGCAT = 5000;

const saveBytes = (data, name, type = 'application/octet-stream') => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const isArchive = (f) => /\.(apks|xapk|apkm)$/i.test(f.name);

/** A writable for a streamed pull: a real file when the browser can save one, else Blob chunks saved at the end. */
async function openSaveTarget(name) {
  if (typeof window !== 'undefined' && window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({ suggestedName: name });
    const w = await handle.createWritable();
    return { writable: w, finish: () => w.close(), abort: () => w.abort?.(), streamed: true };
  }
  const parts = [];
  return { writable: { write: (c) => { parts.push(c.slice()); } }, finish: () => saveBytes(new Blob(parts), name), abort: () => {}, streamed: false };
}

export default function AdbWorkbench({ initialTab = 'device', sample: sampleProp, onSample, onMode }) {
  const [adb, setAdb] = useState(null);
  const [sampleState, setSampleState] = useState(false);
  const sample = sampleProp ?? sampleState;
  const setSample = onSample || setSampleState;
  const [failed, setFailed] = useState(false);
  const [unplugged, setUnplugged] = useState(false);
  const [statusMsg, setStatusMsg] = useState('No ADB device connected');
  const [banner, setBanner] = useState('');
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState([]);
  const [tab, setTab] = useState(initialTab);
  const adbRef = useRef(null);
  const cancelRef = useRef(null); // AbortController of the transfer in progress

  // Device
  const [props, setProps] = useState(null);
  const [battery, setBattery] = useState(null);
  const [screenSize, setScreenSize] = useState(null);
  const [tcpipPort, setTcpipPort] = useState('5555');

  // Shell
  const [cmd, setCmd] = useState('getprop ro.product.model');
  const [shellOut, setShellOut] = useState('');
  const [history, setHistory] = useState([]);
  const [term, setTerm] = useState(''); // interactive shell output
  const [termOn, setTermOn] = useState(false);
  const [termLine, setTermLine] = useState('');
  const sessionRef = useRef(null);
  const termRef = useRef(new TerminalText());
  const termBoxRef = useRef(null);
  const termHistory = useRef({ items: [], idx: -1 });

  // Files
  const [cwd, setCwd] = useState('/sdcard/');
  const [entries, setEntries] = useState(null);
  const [progress, setProgress] = useState(null); // { pct, label }
  const uploadRef = useRef(null);

  // Apps
  const [packages, setPackages] = useState(null);
  const [showSystem, setShowSystem] = useState(false);
  const [pkgFilter, setPkgFilter] = useState('');
  const [pkgInfo, setPkgInfo] = useState({});
  const apkRef = useRef(null);

  // Logcat
  const [logcat, setLogcat] = useState([]);
  const [logcatOn, setLogcatOn] = useState(false);
  const [minLevel, setMinLevel] = useState('V');
  const [logFilter, setLogFilter] = useState('');
  const pollerRef = useRef(null);

  // Selection and tools
  const [picked, setPicked] = useState(null); // selected file name
  const [nameInput, setNameInput] = useState('');
  const [app, setApp] = useState(null); // selected package name
  const [service, setService] = useState('battery');
  const [snapshot, setSnapshot] = useState(null); // { service, text }
  const [ota, setOta] = useState(null); // File for sideload
  const [apkNames, setApkNames] = useState([]);
  const [sampleUrl, setSampleUrl] = useState(null);
  const press = useRef(null);

  // Screen
  const [screen, setScreen] = useState(null); // { url, bytes }
  const [autoScreen, setAutoScreen] = useState(false);
  const [typeText, setTypeText] = useState('');

  const queue = useRef(Promise.resolve());
  const webUsbAvailable = typeof navigator !== 'undefined' && 'usb' in navigator;

  const addLog = useCallback((msg, kind = 'info') => {
    record('ADB', kind, msg);
    const ts = new Date().toLocaleTimeString();
    setLog((prev) => [...prev.slice(-299), { ts, msg, kind }]);
  }, []);

  /** The connection runs one stream at a time: every use goes through this queue. */
  const serial = (fn) => {
    const p = queue.current.then(fn, fn);
    queue.current = p.catch(() => {});
    return p;
  };

  const guard = async (label, fn) => {
    if (!adb) return;
    setBusy(label);
    try { await serial(fn); } catch (err) { addLog(`${label} failed: ${err.message}`, 'err'); } finally { setBusy(''); setProgress(null); cancelRef.current = null; }
  };

  const showProgress = (verb) => (frac, bytes, total) => setProgress({
    pct: frac == null ? null : Math.round(frac * 100),
    label: `${verb} ${fmtBytes(bytes)}${total ? ` / ${fmtBytes(total)}` : ''}`
  });
  const newCancel = () => { cancelRef.current = new AbortController(); return cancelRef.current.signal; };

  const loadDeviceInfo = async (conn) => {
    setProps(parseGetprop(await conn.shell('getprop')));
    setBattery(parseBattery(await conn.shell('dumpsys battery')));
    setScreenSize(parseWmSize(await conn.shell('wm size')));
  };

  const connect = async () => {
    setBusy('connect');
    try {
      const transport = await requestAdbDevice();
      const conn = new AdbConnection(transport, { logger: addLog });
      adbRef.current = conn;
      const { banner: b } = await conn.connect({ onPrompt: () => addLog('Tap "Allow USB debugging" on the device (and "always allow" to remember this computer).', 'info') });
      queue.current = Promise.resolve();
      setSample(false);
      setFailed(false);
      setUnplugged(false);
      setAdb(conn);
      setBanner(b);
      setStatusMsg('Connected');
      if (/^sideload:/.test(b)) {
        setTab('sideload');
        addLog('The device is waiting for a sideload package.', 'info');
      } else {
        await serial(() => loadDeviceInfo(conn)).catch((e) => addLog(`Device info: ${e.message}`, 'err'));
      }
    } catch (err) {
      const msg = err?.name === 'NotFoundError' ? 'No device was selected.' : err.message;
      adbRef.current?.close?.().catch?.(() => {});
      adbRef.current = null;
      setFailed(true);
      setStatusMsg(msg);
      addLog(`Connect failed: ${msg}`, 'err');
    } finally {
      setBusy('');
    }
  };

  const disconnect = async () => {
    setLogcatOn(false);
    setAutoScreen(false);
    cancelRef.current?.abort();
    try { await sessionRef.current?.close(); } catch (e) { /* ignore */ }
    sessionRef.current = null; setTermOn(false);
    try { await adbRef.current?.close(); } catch (e) { /* ignore */ }
    adbRef.current = null;
    setAdb(null); setBanner(''); setStatusMsg('No ADB device connected');
    setProps(null); setBattery(null); setEntries(null); setPackages(null); setLogcat([]); setScreen(null); setPkgInfo({});
    setCwd('/sdcard/'); setPicked(null); setApp(null); setSnapshot(null); setShellOut('');
  };

  // Release the WebUSB claim when the tool is closed or switched away (AndroidWorkbench swaps ADB/Fastboot).
  useEffect(() => () => {
    cancelRef.current?.abort();
    sessionRef.current?.close?.().catch?.(() => {});
    adbRef.current?.close?.().catch?.(() => {});
  }, []);

  // Unplugging the phone: drop the stale connection instead of failing on the next click.
  useEffect(() => {
    if (!adb || typeof navigator === 'undefined') return undefined;
    return watchUnplug(navigator.usb, adb.transport?.device, () => {
      addLog('The device was unplugged.', 'err');
      setUnplugged(true);
      disconnect();
    });
  }, [adb]);

  const exitSample = () => {
    setSample(false);
    setEntries(null); setPackages(null); setLogcat([]); setCwd('/sdcard/'); setPicked(null); setApp(null); setPkgInfo({});
  };
  const loadSample = () => {
    setSample(true);
    setFailed(false); setUnplugged(false);
    setCwd('/sdcard/'); setPicked(null); setApp(null);
    addLog('Sample device loaded. No phone is connected.', 'info');
  };

  // --- Shell ------------------------------------------------------------------

  const shellV2 = !!adb?.hasFeature?.('shell_v2');

  const startShell = async () => {
    if (sessionRef.current) return;
    termRef.current.clear(); setTerm('');
    try {
      const session = await adb.openShell({
        rows: 24, cols: 100,
        onData: (text) => { setTerm(termRef.current.append(text)); }
      });
      sessionRef.current = session;
      setTermOn(true);
      addLog('Interactive shell started (shell_v2, pty).', 'ok');
      session.done.then((res) => {
        if (sessionRef.current === session) { sessionRef.current = null; setTermOn(false); }
        addLog(res.error ? `Shell ended: ${res.error.message}` : `Shell exited${res.exitCode != null ? ` (status ${res.exitCode})` : ''}.`, res.error ? 'err' : 'info');
      });
    } catch (err) {
      addLog(`Shell failed: ${err.message}`, 'err');
    }
  };

  const stopShell = async () => {
    const s = sessionRef.current;
    sessionRef.current = null; setTermOn(false);
    try { await s?.close(); } catch (e) { /* ignore */ }
  };

  const sendLine = async (line) => {
    const s = sessionRef.current;
    if (!s) return;
    const h = termHistory.current;
    if (line.trim()) { h.items = [line, ...h.items.filter((x) => x !== line)].slice(0, 50); }
    h.idx = -1;
    setTermLine('');
    try { await s.write(`${line}
`); } catch (err) { addLog(`Shell write failed: ${err.message}`, 'err'); }
  };

  const onTermKey = (e) => {
    const s = sessionRef.current;
    if (e.key === 'Enter') { e.preventDefault(); sendLine(termLine); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'c' && !window.getSelection?.()?.toString()) { e.preventDefault(); setTermLine(''); s?.interrupt(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'd' && !termLine) { e.preventDefault(); s?.sendEof(); return; }
    const h = termHistory.current;
    if (e.key === 'ArrowUp' && h.items.length) { e.preventDefault(); h.idx = Math.min(h.idx + 1, h.items.length - 1); setTermLine(h.items[h.idx]); }
    if (e.key === 'ArrowDown') { e.preventDefault(); h.idx = Math.max(h.idx - 1, -1); setTermLine(h.idx < 0 ? '' : h.items[h.idx]); }
  };

  useEffect(() => { if (termBoxRef.current) termBoxRef.current.scrollTop = termBoxRef.current.scrollHeight; }, [term]);

  const runShell = (command = cmd) => guard('shell', async () => {
    addLog(`$ ${command}`, 'info');
    setHistory((h) => [command, ...h.filter((x) => x !== command)].slice(0, 30));
    setShellOut(await adb.shell(command));
  });

  // --- Files ------------------------------------------------------------------

  const openDir = (path) => {
    const dir = path.endsWith('/') ? path : `${path}/`;
    setPicked(null);
    if (sample) { setCwd(dir); return undefined; }
    return guard('list', async () => {
      setEntries(await adb.list(dir));
      setCwd(dir);
    });
  };

  const pullFile = (e) => guard('pull', async () => {
    const signal = newCancel();
    const target = await openSaveTarget(e.name);
    try {
      const n = await adb.pullTo(cwd + e.name, target.writable, { signal, total: e.size, onProgress: showProgress('pulled') });
      await target.finish();
      addLog(`Pulled ${cwd}${e.name} (${fmtBytes(n)})${target.streamed ? '' : ' — this browser cannot stream to disk, so the file was assembled in memory first'}.`, 'ok');
    } catch (err) { await target.abort(); throw err; }
  });

  const pullFolder = (e) => guard('pull folder', async () => {
    const signal = newCancel();
    const remote = `${cwd}${e.name}/`;
    let sink; let zip = null;
    if (typeof window !== 'undefined' && window.showDirectoryPicker) {
      sink = directoryHandleSink(await window.showDirectoryPicker({ mode: 'readwrite' }));
    } else {
      addLog('This browser cannot write to a chosen folder; collecting a zip instead (held in memory, so keep it small).', 'info');
      zip = await createZipSink(); sink = zip;
    }
    const res = await pullDirectory(adb, remote, sink, {
      signal,
      onProgress: (p) => setProgress({ pct: Math.round(p.fraction * 100), label: `${fmtBytes(p.bytes)} / ${fmtBytes(p.total)} · ${p.file}` })
    });
    if (zip) saveBytes(await zip.generate(), `${e.name}.zip`, 'application/zip');
    addLog(`Pulled ${remote}: ${res.files} file(s), ${fmtBytes(res.bytes)}${res.skipped.length ? `, ${res.skipped.length} skipped (symlinks/unreadable)` : ''}${res.failed.length ? `, ${res.failed.length} failed` : ''}.`, res.failed.length ? 'err' : 'ok');
    res.failed.slice(0, 5).forEach((f) => addLog(`  ${f.path}: ${f.error}`, 'err'));
  });

  const uploadFile = () => guard('push', async () => {
    const files = [...(uploadRef.current?.files || [])];
    if (!files.length) throw new Error('Choose a file to push.');
    const signal = newCancel();
    for (const file of files) {
      await adb.pushFrom(file, cwd + file.name, { signal, onProgress: showProgress(`${file.name}:`) });
      addLog(`Pushed ${file.name} → ${cwd}${file.name} (${fmtBytes(file.size)}).`, 'ok');
    }
    uploadRef.current.value = '';
    setEntries(await adb.list(cwd));
    setNameInput('');
  });

  const deleteFile = (e) => {
    const path = cwd + e.name;
    const warning = isRiskyDelete(path) ? '\n\nWARNING: this is outside shared storage. Deleting system or app files can stop apps or the phone from starting.' : '';
    if (!confirmAction(`Delete ${path} on the device?${warning}`)) return;
    guard('rm', async () => {
      await adb.shell(`rm ${e.isDir ? '-r ' : ''}${quote(cwd + e.name)}`);
      setEntries(await adb.list(cwd));
    });
  };

  const newFolder = () => guard('mkdir', async () => {
    await makeFolder(adb, cwd, nameInput);
    addLog(`Created ${cwd}${nameInput.trim()}/`, 'ok');
    setNameInput('');
    setEntries(await adb.list(cwd));
  });

  const rename = () => guard('rename', async () => {
    await renameEntry(adb, cwd, picked, nameInput);
    addLog(`Renamed ${picked} to ${nameInput.trim()}.`, 'ok');
    setNameInput(''); setPicked(null);
    setEntries(await adb.list(cwd));
  });

  // --- Apps -------------------------------------------------------------------

  const loadPackages = (system = showSystem) => guard('apps', async () => {
    setPackages(parsePackages(await adb.shell(`pm list packages -f${system ? '' : ' -3'}`)));
  });

  const appInfo = (name) => guard('info', async () => {
    setPkgInfo((p) => ({ ...p, [name]: { loading: true } }));
    const v = await packageDetails(adb, name);
    setPkgInfo((p) => ({ ...p, [name]: v }));
  });

  const selectApp = (name) => {
    setApp(name);
    if (!sample && !pkgInfo[name]) appInfo(name);
  };

  const pullApk = (name) => guard('pull', async () => {
    const paths = await packagePaths(adb, name);
    if (!paths.length) throw new Error(`No APK path for ${name}.`);
    for (const path of paths) {
      const fileName = paths.length > 1 ? `${name}-${path.split('/').pop()}` : `${name}.apk`;
      const target = await openSaveTarget(fileName);
      try { await adb.pullTo(path, target.writable, { onProgress: showProgress(`${fileName}:`) }); await target.finish(); } catch (err) { await target.abort(); throw err; }
    }
    addLog(`Saved ${paths.length} APK file(s) of ${name}${paths.length > 1 ? ' (split APK: install them together)' : ''}.`, 'ok');
  });

  const appAction = (name, action) => {
    const confirms = {
      uninstall: `Uninstall ${name} from the device? Its data is deleted.`,
      clear: `Clear all data of ${name} (accounts, settings, files)?`
    };
    if (confirms[action] && !confirmAction(confirms[action])) return;
    guard(action, async () => {
      if (action === 'uninstall') { addLog(await uninstallPackage(adb, name), 'ok'); setPackages((p) => p.filter((x) => x.name !== name)); }
      if (action === 'launch') { await adb.shell(`monkey -p ${name} -c android.intent.category.LAUNCHER 1`); addLog(`Launched ${name}.`, 'ok'); }
      if (action === 'stop') { await adb.shell(`am force-stop ${name}`); addLog(`Stopped ${name}.`, 'ok'); }
      if (action === 'clear') addLog(`${name}: ${(await adb.shell(`pm clear ${name}`)).trim()}`, 'ok');
    });
  };

  const installFromFile = () => guard('install', async () => {
    const files = [...(apkRef.current?.files || [])];
    if (!files.length) throw new Error('Choose .apk file(s), or one .apks / .xapk / .apkm bundle.');
    const signal = newCancel();
    const onProgress = showProgress('installing');
    let out;
    if (files.length === 1 && !isArchive(files[0])) {
      addLog(`Installing ${files[0].name}...`, 'info');
      out = await installApk(adb, files[0], { onProgress: (f) => onProgress(f, Math.round(f * files[0].size), files[0].size) });
    } else {
      let apks;
      if (files.some(isArchive)) {
        if (files.length > 1) throw new Error('Pick either one bundle (.apks/.xapk/.apkm) or several .apk files, not both.');
        addLog(`Reading ${files[0].name}...`, 'info');
        const bundle = await apkSetFromArchive(files[0], await deviceInstallProfile(adb));
        apks = bundle.apks;
        bundle.notes.forEach((n) => addLog(n, 'info'));
      } else {
        apks = files.map((f) => ({ name: f.name, blob: f }));
      }
      addLog(`Installing ${apks.length} APK(s) as one package: ${apks.map((a) => a.name).join(', ')}`, 'info');
      out = await installMultiple(adb, apks, { signal, onProgress });
    }
    addLog(`Install: ${out.split('\n').pop()}`, 'ok');
    apkRef.current.value = '';
    setApkNames([]);
    if (packages) setPackages(parsePackages(await adb.shell(`pm list packages -f${showSystem ? '' : ' -3'}`)));
  });

  const bugreport = () => guard('bugreport', async () => {
    const signal = newCancel();
    addLog('Collecting a bugreport on the device (this takes a minute or two)...', 'info');
    const path = await runBugreport(adb, { signal, onProgress: (f) => setProgress({ pct: Math.round(f * 100), label: 'bugreport' }) });
    const target = await openSaveTarget(path.split('/').pop() || 'bugreport.zip');
    try { await adb.pullTo(path, target.writable, { signal, onProgress: showProgress('saving') }); await target.finish(); } catch (err) { await target.abort(); throw err; }
    addLog(`Bugreport saved (device copy left at ${path}).`, 'ok');
  });

  const runSideload = () => {
    if (!ota) return;
    if (!confirmAction(`Sideload ${ota.name} to the device? This installs an update package over the current system; use only one built for this exact device.`)) return;
    guard('sideload', async () => {
      const signal = newCancel();
      addLog(`Sending ${ota.name}...`, 'info');
      await sideload(adb, ota, { signal, onProgress: showProgress('sideloading') });
      addLog('Package sent. Follow the result on the device screen.', 'ok');
    });
  };

  const takeSnapshot = () => guard('dumpsys', async () => {
    setSnapshot({ service, text: await dumpsysSnapshot(adb, service) });
    addLog(`Read dumpsys ${service}.`, 'ok');
  });

  const forgetKey = () => {
    if (!confirmAction("Delete this browser's ADB key? The phone will ask \"Allow USB debugging?\" again next time (it keeps listing the old key until you use Developer options > Revoke USB debugging authorizations).")) return;
    defaultKeyStore().clear();
    addLog('Host key deleted from this browser.', 'ok');
  };

  // --- Logcat -----------------------------------------------------------------

  useEffect(() => {
    if (!logcatOn || !adb) return undefined;
    if (!pollerRef.current || pollerRef.current.conn !== adb) pollerRef.current = new LogcatPoller(adb);
    let stopped = false;
    let timer = null;
    const tick = async () => {
      try {
        const fresh = await serial(() => pollerRef.current.poll());
        if (fresh.length && !stopped) setLogcat((prev) => [...prev, ...fresh].slice(-MAX_LOGCAT));
      } catch (err) {
        addLog(`logcat: ${err.message}`, 'err');
        setLogcatOn(false);
        return;
      }
      if (!stopped) timer = setTimeout(tick, 1000);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [logcatOn, adb]);

  const levelIdx = LOG_LEVELS.indexOf(minLevel);
  const filterLower = logFilter.toLowerCase();

  // --- Screen -----------------------------------------------------------------

  // grabScreen runs inside the queue; capture() queues it.
  const grabScreen = async () => {
    const png = await adb.execOut('screencap -p');
    if (png[0] !== 0x89) throw new Error('screencap did not return a PNG (screen off, or a secure window is showing).');
    setScreen((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return { url: URL.createObjectURL(new Blob([png], { type: 'image/png' })), bytes: png };
    });
  };
  const capture = () => serial(grabScreen);

  useEffect(() => {
    if (!autoScreen || !adb) return undefined;
    let stopped = false;
    let timer = null;
    const tick = async () => {
      try { await capture(); } catch (err) { addLog(`screen: ${err.message}`, 'err'); setAutoScreen(false); return; }
      if (!stopped) timer = setTimeout(tick, 1500);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [autoScreen, adb]);

  const input = (command, refresh = true) => guard('input', async () => {
    await adb.shell(command);
    if (refresh && screen && !autoScreen) {
      await new Promise((r) => setTimeout(r, 400));
      await grabScreen();
    }
  });

  const screenPoint = (e) => {
    const img = e.currentTarget;
    const rect = img.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * img.naturalWidth,
      y: ((e.clientY - rect.top) / rect.height) * img.naturalHeight
    };
  };
  const onScreenDown = (e) => { e.preventDefault(); press.current = screenPoint(e); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onScreenUp = (e) => {
    const from = press.current;
    press.current = null;
    if (from && !sample) input(gestureCommand(from, screenPoint(e)));
  };

  useEffect(() => {
    if (sample && tab === 'screen' && !sampleUrl) setSampleUrl(sampleScreenUrl());
  }, [sample, tab, sampleUrl]);

  // --- Wireless / reboot ----------------------------------------------------------

  const handleTcpip = () => guard('tcpip', async () => {
    const msg = await adb.tcpip(Number(tcpipPort) || 5555);
    addLog(msg, 'ok');
    addLog(`Now run "adb connect <phone-ip>:${tcpipPort}" from a computer on the same network.`, 'info');
  });

  const handleReboot = (target) => guard('reboot', async () => {
    addLog(`Rebooting to ${target || 'system'}...`, 'info');
    await adb.reboot(target);
    await disconnect();
  });

  const connected = !!adb;
  const live = connected && !busy;
  const off = sample ? SAMPLE_REASON : undefined; // tooltip explaining disabled hardware actions
  const viewProps = sample ? SAMPLE_PROPS : props;
  const viewBattery = sample ? SAMPLE_BATTERY : battery;
  const viewSize = sample ? SAMPLE_SCREEN_SIZE : screenSize;
  const viewEntries = sample ? (SAMPLE_FILES[cwd] || []) : entries;
  const viewPackages = sample ? SAMPLE_PACKAGES : packages;
  const viewDetails = sample ? (app ? SAMPLE_PACKAGE_DETAILS : null) : pkgInfo[app];
  const viewLogcat = sample ? SAMPLE_LOGCAT : logcat;
  const shownLogcat = viewLogcat.filter((e) => LOG_LEVELS.indexOf(e.level) >= levelIdx && (!filterLower || e.tag.toLowerCase().includes(filterLower) || e.message.toLowerCase().includes(filterLower) || String(e.pid) === logFilter));
  const viewScreen = sample ? sampleUrl : screen?.url;
  const crumbs = cwd.split('/').filter(Boolean);
  const pkgShown = (viewPackages || []).filter((p) => !pkgFilter || p.name.toLowerCase().includes(pkgFilter.toLowerCase()));
  const entry = (viewEntries || []).find((e) => e.name === picked) || null;
  const primaryIf = (flag) => (flag ? 'primary' : 'ghost');

  const facts = [
    ['Model', viewProps?.['ro.product.model']],
    ['Serial', viewProps?.['ro.serialno'] || viewProps?.['ro.boot.serialno']],
    ['Android', viewProps?.['ro.build.version.release']],
    ['Battery', viewBattery?.level != null ? `${viewBattery.level}% ${viewBattery.status || ''}`.trim() : null],
    ['Mode', banner.startsWith('sideload') ? 'ADB sideload' : banner.startsWith('recovery') ? 'ADB recovery' : 'ADB']
  ];

  const actions = (
    <>
      {connected && <Btn variant="danger" icon={Power} onClick={disconnect}>Disconnect</Btn>}
      {sample && <Btn icon={FlaskConical} onClick={exitSample}>Exit sample</Btn>}
    </>
  );

  const empty = connected || sample ? null : (
    <EmptyState icon={Usb} title="Plug in an Android phone"
      body={(
        <>
          Turn on <b>USB debugging</b> (Settings, About phone, tap Build number seven times, then Developer options), plug the phone in and connect.
          Tap <b>Always allow</b> on the phone&apos;s prompt. You get device info, an interactive shell, files, apps, logcat, the screen,
          wireless ADB and sideload.
        </>
      )}
      action={(
        <>
          <Btn variant="primary" icon={busy === 'connect' ? Loader2 : Usb} spin={busy === 'connect'} onClick={connect} disabled={!webUsbAvailable || !!busy}>CONNECT ADB (WEBUSB)</Btn>
          <Btn icon={FlaskConical} onClick={loadSample}>Load sample device</Btn>
        </>
      )} />
  );

  const need = (label) => <p className="px-3 py-6 text-center text-slate-300">{label}</p>;

  const panes = {
    device: () => (
      <>
        <Bar>
          <Btn variant="primary" icon={RefreshCw} title={off} onClick={() => guard('info', () => loadDeviceInfo(adb))} disabled={!live}>Refresh</Btn>
          <Btn icon={Sparkles} title={off || 'Runs bugreportz on the device and saves the zip'} onClick={bugreport} disabled={!live}>Bugreport</Btn>
          <Btn icon={Download} title={off} disabled={!props} onClick={() => saveBytes(Object.entries(props).map(([k, v]) => `[${k}]: [${v}]`).join('\n'), 'getprop.txt', 'text/plain')}>All properties</Btn>
          <Btn variant="danger" icon={Trash2} onClick={forgetKey} disabled={sample} title={off || "Delete this browser's ADB key"}>Forget key</Btn>
        </Bar>
        <Heading>Device</Heading>
        {viewProps ? <Facts rows={deviceSummary(viewProps)} /> : need('No properties read yet. Press Refresh.')}
        <Heading>Power and display</Heading>
        <Facts rows={[
          ['Battery', viewBattery?.level != null ? `${viewBattery.level}% (${viewBattery.status || 'unknown'}, ${viewBattery.plugged})` : null],
          ['Temperature', viewBattery?.temperature != null ? `${viewBattery.temperature} °C` : null],
          ['Voltage', viewBattery?.voltage != null ? `${viewBattery.voltage} V` : null],
          ['Health', viewBattery?.health],
          ['Screen', viewSize ? `${viewSize.width} × ${viewSize.height}` : null]
        ]} />
        <Heading>Diagnostics snapshot</Heading>
        <Bar>
          <label className="flex items-center gap-1.5 text-slate-300">dumpsys
            <select value={service} onChange={(e) => setService(e.target.value)} className={INPUT}>
              {DUMPSYS_SERVICES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <Btn icon={Play} title={off} onClick={takeSnapshot} disabled={!live}>Read</Btn>
          <Btn icon={Download} disabled={!snapshot} onClick={() => saveBytes(snapshot.text, `dumpsys-${snapshot.service.replace(/\s+/g, '-')}.txt`, 'text/plain')}>Save</Btn>
        </Bar>
        {snapshot && <pre className="max-h-64 overflow-auto whitespace-pre px-3 py-2 text-xs text-slate-100">{snapshot.text || '(no output)'}</pre>}
      </>
    ),

    shell: () => (
      <>
        <Bar>
          <span className="mr-1 font-bold text-slate-100">Interactive shell</span>
          {!termOn ? (
            <Btn variant="primary" icon={Play} title={off} onClick={startShell} disabled={!connected || !shellV2}>Start</Btn>
          ) : (
            <>
              <Btn variant="danger" onClick={() => sessionRef.current?.interrupt()}>Ctrl-C</Btn>
              <Btn onClick={() => sessionRef.current?.sendEof()}>Ctrl-D</Btn>
              <Btn icon={Square} onClick={stopShell}>Close</Btn>
            </>
          )}
          <Btn className="ml-auto" onClick={() => { termRef.current.clear(); setTerm(''); }} disabled={!term}>Clear</Btn>
        </Bar>
        {connected && !shellV2 && <p className="px-3 py-1.5 text-amber-300">This device does not advertise shell_v2 (Android 7+ does), so only one-shot commands are available.</p>}
        <pre ref={termBoxRef} className="h-40 shrink-0 overflow-auto whitespace-pre-wrap break-all bg-slate-950 px-3 py-2 text-xs text-slate-100">
          {sample ? SAMPLE_TERMINAL : term || <span className="text-slate-300">Press Start for a live shell. Commands run as the shell user; Ctrl-C stops a long-running command (logcat, ping, top -b).</span>}
        </pre>
        <div className="flex gap-1.5 border-y border-slate-800 px-2 py-1.5">
          <span className="self-center font-bold text-emerald-300">$</span>
          <input aria-label="Shell input" value={termLine} onChange={(e) => setTermLine(e.target.value)} onKeyDown={onTermKey} disabled={!termOn}
            placeholder={sample ? SAMPLE_REASON : termOn ? 'type a command; Enter sends, Ctrl-C interrupts' : 'start the shell first'}
            className={`${INPUT} flex-1`} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
          <Btn onClick={() => sendLine(termLine)} disabled={!termOn}>Send</Btn>
        </div>
        <Heading>One-shot command</Heading>
        <div className="flex gap-1.5 px-2 py-1.5">
          <input aria-label="One-shot command" value={sample ? SAMPLE_ONE_SHOT.command : cmd} readOnly={sample} onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && live && runShell()} className={`${INPUT} flex-1`} />
          <Btn title={off} onClick={() => runShell()} disabled={!live}>Run</Btn>
          <select aria-label="Common and recent commands" value="" onChange={(e) => e.target.value && setCmd(e.target.value)} disabled={sample} className={`${INPUT} w-32`}>
            <option value="">Recipes…</option>
            {['ps -A', 'df -h', 'ip addr', 'dumpsys wifi | grep mWifiInfo', 'settings list global', 'cat /proc/cpuinfo', 'dumpsys activity top | head -40', 'id'].map((c) => <option key={c} value={c}>{c}</option>)}
            {history.length > 0 && <optgroup label="Recent">{history.map((h) => <option key={h} value={h}>{h}</option>)}</optgroup>}
          </select>
        </div>
        <pre className="min-h-[4rem] overflow-auto whitespace-pre px-3 pb-2 text-xs text-slate-100">{(sample ? SAMPLE_ONE_SHOT.output : shellOut) || <span className="text-slate-300">Output appears here.</span>}</pre>
      </>
    ),

    files: () => (
      <>
        <Bar>
          <nav aria-label="Path" className="flex min-w-0 flex-wrap items-center gap-0.5">
            <button type="button" onClick={() => openDir('/')} disabled={!live && !sample} className="px-1 font-bold text-emerald-300 hover:underline">/</button>
            {crumbs.map((c, i) => (
              <React.Fragment key={i}>
                <button type="button" disabled={!live && !sample} onClick={() => openDir(`/${crumbs.slice(0, i + 1).join('/')}/`)} className="font-bold text-emerald-300 hover:underline">{c}</button>
                <ChevronRight className="h-3 w-3 text-slate-400" />
              </React.Fragment>
            ))}
          </nav>
          <input aria-label="Path to open" key={cwd} defaultValue={cwd} onKeyDown={(e) => e.key === 'Enter' && openDir(e.currentTarget.value)} className={`${INPUT} ml-auto w-44`} />
          <Btn icon={RefreshCw} title={off} onClick={() => openDir(cwd)} disabled={!live}>{entries || sample ? 'Reload' : 'List'}</Btn>
        </Bar>
        <Bar>
          <input type="file" ref={uploadRef} multiple aria-label="Files to push" disabled={sample} className="max-w-[15rem] text-xs text-slate-300 file:mr-2 file:rounded file:border file:border-slate-700 file:bg-slate-900 file:px-2 file:py-0.5 file:text-xs file:text-slate-100" />
          <Btn variant="primary" icon={Upload} title={off} onClick={uploadFile} disabled={!live}>Push here</Btn>
          <Btn icon={entry?.isDir ? FolderDown : Download} title={off || (entry ? undefined : 'Select a row first')} disabled={!live || !entry}
            onClick={() => (entry.isDir ? pullFolder(entry) : pullFile(entry))}>{entry?.isDir ? 'Pull folder' : 'Pull'}</Btn>
          <Btn variant="danger" icon={Trash2} title={off || (entry ? undefined : 'Select a row first')} disabled={!live || !entry} onClick={() => deleteFile(entry)}>Delete</Btn>
          <input aria-label="New name" value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="new name" className={`${INPUT} ml-auto w-32`} />
          <Btn icon={FolderPlus} title={off} disabled={!live || !nameInput.trim()} onClick={newFolder}>New folder</Btn>
          <Btn icon={Pencil} title={off || (entry ? undefined : 'Select a row first')} disabled={!live || !entry || !nameInput.trim()} onClick={rename}>Rename</Btn>
        </Bar>
        <DroidTable rowKey="name" selected={picked} rows={viewEntries || []} onRowClick={(e) => setPicked(e.name)}
          empty={viewEntries ? 'Empty, or not readable without root.' : 'Press List to read this folder.'}
          columns={[
            { key: 'name', label: 'Name', render: (e) => (
              <span className="flex min-w-0 items-center gap-2">
                {e.isDir ? <Folder className="h-3.5 w-3.5 shrink-0 text-amber-300" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
                {e.isDir
                  ? <button type="button" className="break-all text-left font-bold text-emerald-300 hover:underline" onClick={(ev) => { ev.stopPropagation(); openDir(`${cwd}${e.name}/`); }}>{e.name}/</button>
                  : <span className="break-all">{e.name}</span>}
              </span>
            ) },
            { key: 'size', label: 'Size', align: 'right', render: (e) => (e.isDir ? '' : fmtBytes(e.size)) },
            { key: 'mtime', label: 'Modified', align: 'right', className: 'hidden @md:table-cell', render: (e) => (e.mtime ? new Date(e.mtime * 1000).toISOString().slice(0, 16).replace('T', ' ') : '') }
          ]} />
      </>
    ),

    apps: () => (
      <>
        <Bar>
          <input type="file" ref={apkRef} multiple accept=".apk,.apks,.xapk,.apkm" aria-label="APK or bundle to install"
            onChange={(e) => setApkNames([...e.target.files].map((f) => f.name))}
            className="max-w-[15rem] text-xs text-slate-300 file:mr-2 file:rounded file:border file:border-slate-700 file:bg-slate-900 file:px-2 file:py-0.5 file:text-xs file:text-slate-100" />
          <Btn variant="primary" icon={Upload} title={off || 'One .apk, several split APKs, or one .apks/.xapk/.apkm'} onClick={installFromFile} disabled={!live}>Install</Btn>
          {apkNames.length > 1 && <span className="text-slate-300">{apkNames.length} APKs will be installed together</span>}
          <input aria-label="Filter packages" value={pkgFilter} onChange={(e) => setPkgFilter(e.target.value)} placeholder="filter packages" className={`${INPUT} ml-auto w-40`} />
          <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={showSystem} disabled={sample} onChange={(e) => { setShowSystem(e.target.checked); if (live) loadPackages(e.target.checked); }} /> system</label>
          <Btn icon={RefreshCw} title={off} onClick={() => loadPackages()} disabled={!live}>{viewPackages ? 'Reload' : 'List apps'}</Btn>
        </Bar>
        <div className="flex min-h-0 flex-1 flex-col @md:flex-row">
          <div className="flex min-h-[10rem] min-w-0 flex-1 flex-col">
            <DroidTable rowKey="name" selected={app} rows={pkgShown} onRowClick={(p) => selectApp(p.name)}
              empty={viewPackages ? 'No package matches the filter.' : 'Press List apps.'}
              columns={[{ key: 'name', label: `Package (${pkgShown.length})`, className: 'break-all' }]} />
          </div>
          <aside aria-label="App details" className="flex min-w-0 shrink-0 flex-col border-t border-slate-800 @md:w-1/2 @md:overflow-auto @md:border-l @md:border-t-0">
            {!app ? need('Select a package to see its version and permissions.') : (
              <>
                <div className="break-all px-2 py-1.5 text-sm font-bold text-slate-50">{app}</div>
                <Bar>
                  <Btn icon={Play} title={off} disabled={!live} onClick={() => appAction(app, 'launch')}>Launch</Btn>
                  <Btn icon={Square} title={off} disabled={!live} onClick={() => appAction(app, 'stop')}>Stop</Btn>
                  <Btn icon={Download} title={off} disabled={!live} onClick={() => pullApk(app)}>Save APK</Btn>
                  <Btn variant="warn" title={off} disabled={!live} onClick={() => appAction(app, 'clear')}>Clear data</Btn>
                  <Btn variant="danger" icon={Trash2} title={off} disabled={!live} onClick={() => appAction(app, 'uninstall')}>Uninstall</Btn>
                </Bar>
                {!viewDetails || viewDetails.loading ? need('Reading package details…') : (
                  <>
                    <Facts rows={[['Version', viewDetails.versionName && `${viewDetails.versionName} (${viewDetails.versionCode || '?'})`], ['Target SDK', viewDetails.targetSdk], ['Installed', viewDetails.firstInstall], ['Updated', viewDetails.lastUpdate]]} />
                    <Heading>Permissions ({viewDetails.permissions?.length || 0})</Heading>
                    <ul>
                      {(viewDetails.permissions || []).map((p) => (
                        <li key={p.name} className="flex justify-between gap-2 border-b border-slate-800/70 px-2 py-0.5">
                          <span className="min-w-0 break-all text-slate-100" title={p.name}>{p.name.replace(/^android\.permission\./, '')}</span>
                          <span className={p.granted ? 'font-bold text-emerald-300' : 'text-slate-300'}>{p.granted == null ? 'requested' : p.granted ? 'granted' : 'denied'}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </aside>
        </div>
      </>
    ),

    logcat: () => (
      <>
        <Bar>
          {!logcatOn
            ? <Btn variant="primary" icon={Play} title={off} onClick={() => setLogcatOn(true)} disabled={!live}>Start</Btn>
            : <Btn variant="danger" icon={Square} onClick={() => setLogcatOn(false)}>Stop</Btn>}
          <label className="flex items-center gap-1.5 text-slate-300">Level
            <select aria-label="Minimum level" value={minLevel} onChange={(e) => setMinLevel(e.target.value)} className={INPUT}>
              {LOG_LEVELS.map((l) => <option key={l} value={l}>{l} and up</option>)}
            </select>
          </label>
          <input aria-label="Filter log" value={logFilter} onChange={(e) => setLogFilter(e.target.value)} placeholder="tag, text or PID" className={`${INPUT} w-44`} />
          <Btn className="ml-auto" onClick={() => setLogcat([])} disabled={sample || !logcat.length}>Clear</Btn>
          <Btn icon={Download} disabled={!shownLogcat.length} onClick={() => saveBytes(shownLogcat.map((e) => e.raw).join('\n'), sample ? 'sample-logcat.txt' : 'logcat.txt', 'text/plain')}>Save</Btn>
          <span className="text-slate-300">{shownLogcat.length} of {viewLogcat.length} lines</span>
        </Bar>
        <DroidTable rowKey="key" rows={shownLogcat.slice(-1000).map((e, i) => ({ ...e, key: i }))} empty="Press Start to read the log."
          columns={[
            { key: 'time', label: 'Time', className: 'whitespace-nowrap text-slate-300' },
            { key: 'pid', label: 'PID', align: 'right', className: 'hidden @md:table-cell' },
            { key: 'level', label: 'L', render: (e) => <span className={`font-bold ${LEVEL_COLORS[e.level] || ''}`}>{e.level}</span> },
            { key: 'tag', label: 'Tag', className: 'break-all' },
            { key: 'message', label: 'Message', render: (e) => <span className={`break-all ${LEVEL_COLORS[e.level] || ''}`}>{e.message}</span> }
          ]} />
      </>
    ),

    screen: () => (
      <>
        <Bar>
          <Btn variant="primary" icon={Monitor} title={off} onClick={() => guard('capture', grabScreen)} disabled={!live}>Capture</Btn>
          <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={autoScreen} onChange={(e) => setAutoScreen(e.target.checked)} disabled={!connected} /> refresh every 1.5 s</label>
          <Btn icon={Download} title={off} disabled={!screen} onClick={() => saveBytes(screen.bytes, 'screenshot.png', 'image/png')}>Save PNG</Btn>
        </Bar>
        <div className="flex shrink-0 flex-col gap-3 p-2 @md:flex-row">
          <div className="flex min-h-[18rem] min-w-0 flex-1 items-center justify-center rounded bg-slate-950 p-2">
            {viewScreen
              ? <img src={viewScreen} alt="Device screen" onPointerDown={onScreenDown} onPointerUp={onScreenUp} draggable={false}
                  className="h-[17rem] max-w-full object-contain cursor-crosshair touch-none select-none rounded-xl border-4 border-slate-700" />
              : <p className="text-center text-slate-300">Press Capture to see the screen. Click the picture to tap, drag it to swipe.</p>}
          </div>
          <div className="flex shrink-0 flex-col gap-2 @md:w-64">
            <span className="text-slate-300">Hardware keys</span>
            <div className="grid grid-cols-3 gap-1">
              {[['HOME', 'Home'], ['BACK', 'Back'], ['APP_SWITCH', 'Recents'], ['POWER', 'Power'], ['VOLUME_UP', 'Vol +'], ['VOLUME_DOWN', 'Vol −'], ['WAKEUP', 'Wake'], ['ENTER', 'Enter'], ['DEL', 'Delete']].map(([k, label]) => (
                <Btn key={k} title={off} disabled={!live} onClick={() => input(`input keyevent ${KEYCODES[k]}`)}>{label}</Btn>
              ))}
            </div>
            <span className="text-slate-300">Type into the focused field</span>
            <div className="flex gap-1">
              <input aria-label="Text to type" value={typeText} onChange={(e) => setTypeText(e.target.value)} className={`${INPUT} flex-1`} />
              <Btn title={off} disabled={!live || !typeText} onClick={() => { input(inputTextCommand(typeText)); setTypeText(''); }}>Type</Btn>
            </div>
            <p className="text-slate-300">Screenshots are still images, not a live mirror. A swipe runs over 300 ms.</p>
          </div>
        </div>
      </>
    ),

    wireless: () => (
      <>
        <Heading>Wireless ADB over TCP/IP</Heading>
        <div className="space-y-2 p-3">
          <p className="max-w-xl text-slate-200">Restarts adbd listening on a TCP port. A browser cannot open raw sockets, so connect afterwards from a computer with platform-tools: <code className="text-emerald-300">adb connect &lt;phone-ip&gt;:{tcpipPort}</code>.</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-slate-300">Port <input value={tcpipPort} onChange={(e) => setTcpipPort(e.target.value)} inputMode="numeric" className={`${INPUT} w-20`} /></label>
            <Btn variant="primary" icon={Wifi} title={off} onClick={handleTcpip} disabled={!live}>Restart ADB over TCP/IP</Btn>
          </div>
        </div>
        <Heading>Reboot</Heading>
        <div className="flex flex-wrap gap-1.5 p-3">
          {REBOOT_TARGETS.map((t) => <Btn key={t.label} variant="warn" icon={Power} title={off} disabled={!live} onClick={() => handleReboot(t.id)}>{t.label}</Btn>)}
        </div>
      </>
    ),

    sideload: () => (
      <>
        <Heading>Sideload an update package</Heading>
        <div className="space-y-2 p-3">
          <ol className="max-w-xl list-decimal space-y-0.5 pl-5 text-slate-200">
            <li>Reboot the phone to recovery (Wireless section, or its key combination).</li>
            <li>On the phone choose <b>Apply update from ADB</b>.</li>
            <li>Connect here, choose the OTA .zip and send it.</li>
          </ol>
          <input type="file" accept=".zip" aria-label="OTA package" onChange={(e) => setOta(e.target.files?.[0] || null)}
            className="max-w-full text-xs text-slate-300 file:mr-2 file:rounded file:border file:border-slate-700 file:bg-slate-900 file:px-2 file:py-0.5 file:text-xs file:text-slate-100" />
          {ota && <Facts rows={[['Package', ota.name], ['Size', fmtBytes(ota.size)]]} />}
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="primary" icon={PackagePlus} title={off} onClick={runSideload} disabled={!live || !ota || !banner.startsWith('sideload')}>Send package</Btn>
            {!banner.startsWith('sideload') && <span className="text-amber-300">{sample ? SAMPLE_REASON : 'The device is not in sideload mode.'}</span>}
          </div>
        </div>
      </>
    )
  };

  return (
    <DeviceManager
      mode="adb" onMode={onMode} sample={sample} facts={facts} nav={NAV} tab={tab} onTab={setTab} empty={empty}
      status={droidStatus({ sample, connected, busy, failed, unplugged, mode: 'ADB' })}
      actions={actions} progress={progress} onCancel={busy ? () => cancelRef.current?.abort() : undefined}
      log={log} onClearLog={() => setLog([])}
      footer={<span className="min-w-0 break-words">{sample ? 'Sample device: no phone is connected.' : statusMsg}</span>}
      notices={!webUsbAvailable && (
        <div className="flex shrink-0 items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0" /> WebUSB needs a Chromium browser (Chrome/Edge) over HTTPS or localhost.
        </div>
      )}
    >
      {panes[tab]?.()}
    </DeviceManager>
  );
}
