import React, { useState, useEffect, useRef, useMemo } from 'react';
import { FileUp, FlaskConical, Play, Radar, ShieldAlert, Square } from 'lucide-react';
import { ProductShell, SplitPane, EmptyState, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { loadWasmStatus } from '../../utils/wasmLoader';
import { scanHost, parsePorts, buildPortSpec, guessService, PORT_PROFILES, TIMINGS } from '../../utils/portScan';
import { isProxyEnabled } from '../../utils/netClient';
import { isBackendConfigured, getBackendUrl } from '../../utils/backendClient';
import { confirmAction } from '../../utils/sessionLog';
import {
  METHODS, MAX_SAVED, parseTarget, checkCustomPorts, compactPorts, countStates, stateLabel, fromNmapReply,
  browserCaveats, parseImport, loadRuns, storeRuns, newRunId, exportName
} from '../../utils/nmapScannerRuns';
import { SAMPLE_RUNS } from '../../data/samples/nmap-scannerSample';
import ProxyConfig from './common/ProxyConfig';
import { FIELD, HostsPane, PortsView, ReportView, CompareView, ExportButtons } from './NmapScannerViews';

export const AUTHORIZED_NOTICE = 'Only scan hosts you own or are authorised to test.';
const TABS = [['ports', 'Ports'], ['report', 'Text report'], ['compare', 'Compare'], ['setup', 'Method & setup']];
const IMPORT_LIMIT = 5 * 1024 * 1024;

/** The status lamp. The example always reads SAMPLE. */
export function scanLamp({ run, scanning, error }) {
  if (scanning) return { state: 'busy', label: run?.method === 'nmap' ? 'nmap running' : `Scanning ${run?.results.length || 0}/${run?.total || 0}` };
  if (error) return { state: 'error', label: 'Scan error' };
  if (run?.sample) return { state: 'idle', label: 'SAMPLE' };
  if (!run) return { state: 'idle', label: 'No scan' };
  if (run.method === 'import') return { state: 'ready', label: 'Imported' };
  if (run.status === 'stopped') return { state: 'idle', label: 'Stopped' };
  return run.status === 'error' ? { state: 'error', label: 'Scan error' } : { state: 'ready', label: 'Scan done' };
}

function save(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** initialExample / initialTab exist for tests and deep links. */
export default function NmapScannerWorkbench({ onLogMessage, initialExample = false, initialTab = 'ports' }) {
  const [target, setTarget] = useState('');
  const [selected, setSelected] = useState(['top20']);
  const [customPorts, setCustomPorts] = useState('');
  const [timing, setTiming] = useState('normal');
  const [concurrency, setConcurrency] = useState(8);
  const [forceScheme, setForceScheme] = useState('auto'); // auto | http | https
  const [wasmExports, setWasmExports] = useState(null);
  const [useBackend, setUseBackend] = useState(() => isBackendConfigured('nmap'));
  const [skipProxy, setSkipProxy] = useState(false);
  const [runs, setRuns] = useState(() => (initialExample ? [...SAMPLE_RUNS, ...loadRuns()] : loadRuns()));
  const [currentId, setCurrentId] = useState(() => (initialExample ? SAMPLE_RUNS[0].id : runs[0]?.id ?? null));
  const [compareId, setCompareId] = useState(() => (initialExample ? SAMPLE_RUNS[1].id : null));
  const [tab, setTab] = useState(initialTab);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [, setSettingsTick] = useState(0);
  const abortRef = useRef(null);
  const fileRef = useRef(null);

  const log = (msg) => onLogMessage?.(msg);
  // The proxy bar and Docker control report through this, so re-read their settings.
  const logSetup = (msg) => { setSettingsTick((n) => n + 1); log(msg); };

  useEffect(() => {
    let live = true;
    (async () => {
      const status = await loadWasmStatus('/wasm/portscanner.wasm', {});
      if (live && status.ok && typeof status.exports.scan === 'function') { setWasmExports(status.exports); log('Port-scanner WASM engine loaded'); }
    })();
    // Closing the tool stops its probes.
    return () => { live = false; abortRef.current?.abort(); };
  }, []);

  // Keep concurrency in sync when the timing template changes.
  useEffect(() => { setConcurrency(TIMINGS[timing].concurrency); }, [timing]);

  useEffect(() => {
    if (!scanning && !storeRuns(runs)) setNotice('This browser would not store the scan list (storage full or disabled). Export what you want to keep.');
  }, [runs, scanning]);

  const spec = buildPortSpec(selected, customPorts);
  const ports = useMemo(() => parsePorts(spec).sort((a, b) => a - b), [spec]);
  const portsError = checkCustomPorts(customPorts);
  const heavy = ports.length > 1500;
  const backendAvailable = isBackendConfigured('nmap');
  const method = useBackend && backendAvailable ? 'nmap' : wasmExports ? 'wasm' : 'browser';
  const needsSkip = method === 'browser' && isProxyEnabled() && !skipProxy;

  const current = runs.find((r) => r.id === currentId) || null;
  const other = runs.find((r) => r.id === compareId && r.id !== currentId) || null;
  // Compare shows the older scan as A.
  const [older, newer] = current && other && other.startedAt > current.startedAt ? [current, other] : [other, current];

  const toggleProfile = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const runWasmScan = (host, portList) => {
    const { memory, scan, malloc, free } = wasmExports;
    const write = (str, ptr) => new Uint8Array(memory.buffer, ptr, str.length).set(new TextEncoder().encode(str));
    const portsStr = portList.join(',');
    const tPtr = malloc(host.length + 1); const pPtr = malloc(portsStr.length + 1);
    write(host, tPtr); write(portsStr, pPtr);
    const resultPtr = scan(tPtr, host.length, pPtr, portsStr.length);
    const memU8 = new Uint8Array(memory.buffer);
    let end = resultPtr; while (memU8[end] !== 0) end++;
    const json = new TextDecoder().decode(memU8.subarray(resultPtr, end));
    free(tPtr); free(pPtr); free(resultPtr);
    return JSON.parse(json);
  };

  const runScan = async () => {
    if (scanning) return;
    const parsed = parseTarget(target);
    const problem = parsed.error || portsError || (ports.length === 0 && 'No ports selected: pick a preset or type custom ports.')
      || (needsSkip && 'A proxy is set. Tick "probe directly, not through the proxy" or clear the proxy under Method & setup.');
    if (problem) { setError(problem); return; }
    const t = TIMINGS[timing];
    const limit = Math.max(1, Math.min(64, Number(concurrency) || 8));
    const { host, urlHost } = parsed;
    const run = {
      id: newRunId(), sample: false, host, startedAt: new Date().toISOString(), method, total: ports.length,
      elapsedMs: 0, status: 'running', warnings: [], results: [],
      settings: { ports: compactPorts(ports), timing: t.label, concurrency: limit, scheme: forceScheme },
    };
    const patch = (p) => setRuns((list) => list.map((r) => (r.id === run.id ? { ...r, ...p } : r)));
    const controller = new AbortController();
    abortRef.current = controller;
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    setError(''); setNotice(''); setScanning(true); setTab((x) => (x === 'report' ? x : 'ports'));
    // The example is put away once a real scan starts.
    setRuns((list) => [run, ...list.filter((r) => !r.sample)].slice(0, MAX_SAVED));
    setCurrentId(run.id);
    if (current?.sample) setCompareId(null);
    log(`Scanning ${host}: ${ports.length} port(s), ${METHODS[method].label}${method === 'browser' ? `, ${t.label}, concurrency ${limit}` : ''}`);

    const collected = [];
    let timer = null;
    const flush = () => { timer = null; patch({ results: [...collected], elapsedMs: elapsed() }); };
    try {
      let warnings = [];
      if (method === 'nmap') {
        const res = await fetch(`${getBackendUrl('nmap')}/scan`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ target: host, ports: compactPorts(ports), profile: 'version' }),
        });
        const reply = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(reply.error || `HTTP ${res.status}`);
        const mapped = fromNmapReply(reply);
        collected.push(...mapped.results);
        warnings = mapped.warnings;
      } else if (method === 'wasm') {
        collected.push(...runWasmScan(host, ports).map((r) => ({ ms: null, ...r, service: r.service || guessService(r.port) })));
      } else {
        await scanHost(urlHost, ports, {
          concurrency: limit,
          timeoutMs: t.timeoutMs,
          closedThresholdMs: t.closedThresholdMs,
          forceScheme: forceScheme === 'auto' ? undefined : forceScheme,
          signal: controller.signal,
          onResult: (r) => { collected.push(r); if (!timer) timer = setTimeout(flush, 100); },
        });
        warnings = browserCaveats({ host, results: collected, scheme: forceScheme, pageProtocol: window.location.protocol });
      }
      const status = controller.signal.aborted ? 'stopped' : 'done';
      patch({ results: [...collected], elapsedMs: elapsed(), status, warnings });
      log(status === 'stopped' ? `Scan stopped after ${collected.length}/${ports.length} port(s)` : 'Scan complete');
    } catch (e) {
      const stopped = controller.signal.aborted;
      const message = method === 'nmap' && e.name === 'TypeError' ? `Could not reach the nmap backend at ${getBackendUrl('nmap')}.` : e.message;
      patch({
        results: [...collected], elapsedMs: elapsed(), status: stopped ? 'stopped' : 'error',
        warnings: stopped ? ['Stopped before nmap replied, so no results were received.'] : [message],
      });
      if (!stopped) setError(message);
      log(stopped ? 'Scan stopped' : `Scan error: ${message}`);
    }
    clearTimeout(timer);
    setScanning(false);
  };

  const stop = () => abortRef.current?.abort();

  const loadExample = () => {
    setRuns((list) => [...SAMPLE_RUNS, ...list.filter((r) => !r.sample)]);
    setCurrentId(SAMPLE_RUNS[0].id);
    setCompareId(SAMPLE_RUNS[1].id);
    setError(''); setTab('ports');
  };
  const exitExample = () => {
    const rest = runs.filter((r) => !r.sample);
    setRuns(rest); setCurrentId(rest[0]?.id ?? null); setCompareId(null);
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > IMPORT_LIMIT) throw new Error('The file is larger than 5 MB.');
      const added = parseImport(await file.text());
      setRuns((list) => [...added, ...list].slice(0, MAX_SAVED));
      setCurrentId(added[0].id); setError(''); setTab('ports');
      log(`Imported ${added.length} scan(s) from ${file.name}`);
    } catch (err) { setError(`Could not import ${file.name}: ${err.message}`); }
  };

  const remove = (id) => {
    const run = runs.find((r) => r.id === id);
    if (!run || !confirmAction(`Delete the saved scan of ${run.host}?`, 'nmap-scanner')) return;
    const rest = runs.filter((r) => r.id !== id);
    setRuns(rest);
    if (id === currentId) setCurrentId(rest[0]?.id ?? null);
  };
  const clearAll = () => {
    if (!confirmAction('Delete all saved scans from this browser?', 'nmap-scanner')) return;
    const rest = runs.filter((r) => r.sample);
    setRuns(rest); setCurrentId(rest[0]?.id ?? null);
  };

  const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); runScan(); } };
  const counts = current ? countStates(current.results) : {};
  const progress = current?.total ? Math.min(100, (100 * current.results.length) / current.total) : 0;
  const barPercent = scanning ? progress : current ? (current.status === 'done' ? 100 : progress) : 0;

  const toolbar = (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <label className="flex min-w-0 flex-1 basis-64 items-center gap-2">
          <span className="font-bold uppercase text-slate-300">Target</span>
          <input type="text" aria-label="Target host" data-testid="scan-target" placeholder="one host, e.g. 192.0.2.10 or nas.example.com" value={target}
            onChange={(e) => { setTarget(e.target.value); setError(''); }} onKeyDown={onEnter} disabled={scanning} className={`${FIELD} flex-1 text-sm`} />
        </label>
        {scanning
          ? <ToolbarButton icon={Square} label="Stop" variant="danger" onClick={stop} />
          : <ToolbarButton icon={Play} label="Scan" variant="primary" onClick={runScan} />}
        <span className="hidden @md:inline-flex"><ToolbarSeparator /></span>
        <ToolbarButton icon={FlaskConical} label="Load example result" onClick={loadExample} disabled={scanning} />
        <ToolbarButton icon={FileUp} label="Import" title="Open a JSON export from this tool, or nmap -oG output" onClick={() => fileRef.current?.click()} disabled={scanning} />
        <input ref={fileRef} type="file" accept=".json,.gnmap,.txt" data-testid="scan-import" aria-label="Import scan file" className="hidden" onChange={importFile} />
      </div>
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto @md:flex-wrap" role="group" aria-label="Port presets (toggle and combine)">
        <span className="mr-1 font-bold uppercase text-slate-300">Ports</span>
        {PORT_PROFILES.map((p) => (
          <ToolbarButton key={p.id} active={selected.includes(p.id)} disabled={scanning} onClick={() => toggleProfile(p.id)} label={`${p.label}${p.heavy ? ' ⚠' : ''}`} />
        ))}
        <input type="text" aria-label="Custom ports" data-testid="scan-custom" placeholder="custom: 8000-8010,9443" value={customPorts}
          onChange={(e) => { setCustomPorts(e.target.value); setError(''); }} onKeyDown={onEnter} disabled={scanning} className={`${FIELD} w-48 shrink-0`} />
        <span className={`shrink-0 whitespace-nowrap font-bold ${heavy ? 'text-amber-300' : 'text-slate-200'}`}>{ports.length.toLocaleString('en-US')} port(s)</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
        <label className="flex items-center gap-1">Method
          <select aria-label="Scan method" value={method === 'nmap' ? 'nmap' : 'browser'} disabled={scanning || !backendAvailable} onChange={(e) => setUseBackend(e.target.value === 'nmap')} className={FIELD}>
            <option value="browser">{wasmExports ? METHODS.wasm.label : METHODS.browser.label}</option>
            {backendAvailable && <option value="nmap">{METHODS.nmap.label}</option>}
          </select>
        </label>
        {method === 'browser' && (
          <>
            <label className="flex items-center gap-1">Timing
              <select value={timing} disabled={scanning} onChange={(e) => setTiming(e.target.value)} className={FIELD}>
                {Object.entries(TIMINGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1">Concurrency
              <input type="number" min={1} max={64} value={concurrency} disabled={scanning} onChange={(e) => setConcurrency(e.target.value)} className={`${FIELD} w-16`} />
            </label>
            <label className="flex items-center gap-1">Scheme
              <select value={forceScheme} disabled={scanning} onChange={(e) => setForceScheme(e.target.value)} className={FIELD}>
                <option value="auto">auto</option><option value="http">http</option><option value="https">https</option>
              </select>
            </label>
          </>
        )}
        {method === 'browser' && isProxyEnabled() && (
          <label className="flex items-center gap-1 text-amber-300">
            <input type="checkbox" checked={skipProxy} onChange={(e) => { setSkipProxy(e.target.checked); setError(''); }} />
            probe directly, not through the proxy
          </label>
        )}
      </div>
    </div>
  );

  return (
    <ProductShell
      title="Port Scanner" subtitle="TCP port check and scan-result viewer for one host at a time" icon={Radar}
      accent="rose" surface="grid" brand="PORT-SCAN" status={scanLamp({ run: current, scanning, error })} toolbar={toolbar}
      footer={(
        <>
          <span className="flex items-center gap-1 font-bold text-rose-300"><ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />{AUTHORIZED_NOTICE}</span>
          <span data-testid="scan-method-note">{METHODS[current?.method || method].label}: {METHODS[current?.method || method].note}</span>
        </>
      )}
    >
      {error && <p role="alert" className="shrink-0 border-l-2 border-rose-400 bg-rose-500/10 px-3 py-1.5 text-rose-200">{error}</p>}
      {notice && <p role="status" className="shrink-0 text-amber-300">{notice}</p>}
      {heavy && !scanning && (
        <p className="shrink-0 text-amber-300">{ports.length.toLocaleString('en-US')} ports selected: slow in a browser and noisy on the network. Use a smaller preset where you can.</p>
      )}
      {current?.sample && (
        <DemoBanner className="shrink-0">
          Example result for a made-up host in the documentation range 192.0.2.0/24. Nothing was scanned.{' '}
          <button type="button" onClick={exitExample} className="font-bold underline">Close example</button>
        </DemoBanner>
      )}

      {!current && tab !== 'setup' && (
        <EmptyState
          icon={Radar} title="No scan yet"
          body={<>Enter one host, choose port presets and press <b className="text-slate-200">Scan</b>. Or open a saved JSON or nmap <code>-oG</code> file, or look at an example. {AUTHORIZED_NOTICE}</>}
          action={(
            <>
              <ToolbarButton icon={FlaskConical} label="Show example" onClick={loadExample} />
              <ToolbarButton label="Method & setup" active={tab === 'setup'} onClick={() => setTab(tab === 'setup' ? 'ports' : 'setup')} />
            </>
          )}
        />
      )}
      {current && (
        <>
          <div data-testid="scan-progress" className="shrink-0 border-y border-slate-800 bg-slate-950/70 px-2 py-1.5">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <span className="text-slate-300"><b className="text-2xl tabular-nums text-slate-50">{current.results.length}</b> / {current.total} ports {current.method === 'nmap' ? 'listed' : 'recorded'}</span>
              {Object.entries(counts).map(([s, n]) => (
                <span key={s} className="text-slate-300"><b className={`text-2xl tabular-nums ${s === 'open' ? 'text-emerald-300' : 'text-slate-100'}`}>{n}</b> {stateLabel(s, current.method)}</span>
              ))}
              <span className="ml-auto text-slate-300">{current.elapsedMs == null ? '' : current.elapsedMs < 1000 ? `${current.elapsedMs} ms` : `${(current.elapsedMs / 1000).toFixed(1)} s`}</span>
            </div>
            <div role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(barPercent)} className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
              <div className={`h-full bg-rose-400 ${scanning && current.method === 'nmap' ? 'w-full animate-pulse' : ''}`} style={scanning && current.method === 'nmap' ? undefined : { width: `${barPercent}%` }} />
            </div>
          </div>
          {(current.warnings || []).map((w) => <p key={w} className="shrink-0 text-amber-300">{w}</p>)}
        </>
      )}

      {(current || tab === 'setup') && (
        <SplitPane
          initial={0.26} min={190}
          left={<HostsPane runs={runs} current={current} compareId={compareId} onSelect={setCurrentId}
            onCompare={(id) => { setCompareId(id); setTab('compare'); }} onDelete={remove} onClear={clearAll} />}
          right={(
            <div className="flex min-w-0 flex-col gap-2">
              <div role="tablist" aria-label="Result views" className="flex flex-wrap items-center gap-1 border-b border-slate-800 pb-1">
                {TABS.map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={`border-b-2 px-2 py-1 font-bold uppercase tracking-wide ${tab === id ? 'border-rose-400 text-rose-300' : 'border-transparent text-slate-300 hover:text-slate-50'}`}>
                    {label}
                  </button>
                ))}
                {current && <div className="ml-auto"><ExportButtons run={current} onExport={(ext, text, type) => save(exportName(current, ext), text, type)} /></div>}
              </div>
              {tab === 'ports' && current && <PortsView key={current.id} run={current} />}
              {tab === 'report' && current && <ReportView run={current} />}
              {tab === 'compare' && <CompareView a={older} b={newer} />}
              {tab === 'setup' && (
                <div className="min-w-0">
                  <p className="mb-2 text-slate-200">
                    A browser cannot open raw TCP connections. The default method sends one HTTP(S) request per port and times how it ends,
                    so it cannot prove a port is open or closed. For real TCP states and versions, run the bundled nmap container and save its URL below.
                  </p>
                  <ProxyConfig onLogMessage={logSetup} backend="nmap" />
                </div>
              )}
            </div>
          )}
        />
      )}
    </ProductShell>
  );
}
