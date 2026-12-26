import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Copy, Download, ExternalLink, Maximize, Play, Route, Shapes, Type, X,
} from 'lucide-react';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator, EmptyState, DataTable } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import {
  generateDemoAps,
  generateWigleCsv,
  generateTestCsv,
  splitApsIntoFileChunks,
  exportPythonScriptSource,
  parseSvgToNormalizedStrokes,
  dateToLocalDatetimeString,
  fetchOsrmRoadRoute,
  SYNTHETIC_NOTICE,
} from '../../utils/wardriveDemoGenerator';
import {
  DEFAULT_PARAMS, HARD_LIMIT, LIVE_LIMIT, ART_POINT_LIMIT, WATERMARK, SECURITY_CLASSES,
  paletteFor, rssiTier, summarizeAps, footprintKm, toGeneratorOptions, missingInput, planDrive,
  serializeRecipe, parseRecipe, buildGeoJson, buildKml, buildArtSvg,
} from '../../utils/wardriveArtExport';
import WardrivePreviewMap, { BASEMAPS, MARKER_LIMIT } from './wardrivegen/WardrivePreviewMap';
import WardriveRail from './wardrivegen/WardriveRail';

const MODES = [['text', 'Text', Type], ['route', 'Road route', Route], ['svg', 'SVG art', Shapes]];
const VIEWS = [['map', 'Preview'], ['table', 'Networks'], ['python', 'Python script'], ['guide', 'Kepler guide']];
const LAYERS = [['route', 'Route'], ['networks', 'Networks'], ['heat', 'Heat'], ['labels', 'Labels']];

const SPLIT_SIZES = [0, 1, 2, 5, 10, 25, 50, 100];

const SECURITY_COLOURS = {
  WPA2: 'bg-violet-400', 'WPA2/WPA3': 'bg-violet-600', WPA3: 'bg-sky-400', Enterprise: 'bg-emerald-400', Open: 'bg-amber-400',
};
const TIER_TEXT = { strong: 'text-emerald-300', medium: 'text-amber-300', weak: 'text-rose-300' };

const NO_COORDS = [];
const BTN = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 transition hover:border-violet-400 disabled:pointer-events-none disabled:opacity-40';
const BTN_PRIMARY = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-transparent bg-violet-400 px-2.5 py-1 text-xs font-bold text-slate-950 transition hover:bg-violet-300';

function freshDefaults(overrides) {
  return {
    ...DEFAULT_PARAMS,
    startTime: dateToLocalDatetimeString(new Date(Date.now() - 24 * 3600 * 1000)),
    ...overrides,
  };
}

/** One dataset for a parameter set; `key` records which settings it came from. */
function build(p, coords, key) {
  if (missingInput(p)) return { key, result: null, seed: p.seed };
  const seed = p.useFixedSeed ? p.seed : Math.floor(Math.random() * 100000) + 1;
  return { key, seed, result: generateDemoAps(toGeneratorOptions(p, coords, seed)) };
}

const settingsKey = (p, coords) => JSON.stringify([p, coords.length, coords[0], coords[coords.length - 1]]);

function download(filename, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Rasterise the art. The watermark is part of the picture, so the PNG has it too. */
function svgToPng(svg) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode the image.'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The browser could not draw the SVG.')); };
    img.src = url;
  });
}

function Stat({ label, value, unit }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="whitespace-nowrap text-lg font-bold tabular-nums leading-tight text-slate-50">
        {value}{unit && <span className="ml-1 text-xs font-normal text-slate-300">{unit}</span>}
      </div>
    </div>
  );
}

function StatsStrip({ result }) {
  const stats = useMemo(() => summarizeAps(result?.aps), [result]);
  const size = footprintKm(result?.bounds);
  const maxChannel = Math.max(1, ...stats.channels.map(([, n]) => n));
  return (
    <div data-testid="wardrive-stats" className="shrink-0 space-y-1 border-t border-slate-800 bg-slate-950/70 px-3 py-1.5">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
        <Stat label="Synthetic networks" value={stats.total.toLocaleString()} />
        <Stat label="Unique SSIDs" value={stats.uniqueSsids.toLocaleString()} />
        <Stat label="Track length" value={(result?.totalPathLengthKm || 0).toFixed(1)} unit="km" />
        <Stat label="Drive time" value={Math.round((result?.durationSeconds || 0) / 60).toLocaleString()} unit="min" />
        <Stat label="Footprint" value={size ? `${size.width.toFixed(1)} × ${size.height.toFixed(1)}` : '--'} unit={size ? 'km' : ''} />
        <div className="ml-auto min-w-[9rem]">
          <div className="text-xs text-slate-400">Channels</div>
          <div className="flex h-7 items-end gap-0.5">
            {stats.channels.map(([ch, n]) => (
              <span key={ch} title={`Channel ${ch}: ${n.toLocaleString()}`} className="w-2.5 rounded-t-sm bg-violet-400" style={{ height: `${Math.max(8, (n / maxChannel) * 100)}%` }} />
            ))}
          </div>
        </div>
      </div>
      <div>
        <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
          {SECURITY_CLASSES.map((k) => stats.security[k] > 0 && (
            <span key={k} className={SECURITY_COLOURS[k]} style={{ width: `${(stats.security[k] / stats.total) * 100}%` }} />
          ))}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-300">
          {SECURITY_CLASSES.map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span aria-hidden="true" className={`h-2 w-2 rounded-sm ${SECURITY_COLOURS[k]}`} />
              {k} <b className="tabular-nums text-slate-100">{stats.security[k].toLocaleString()}</b>
            </span>
          ))}
          <span className="ml-auto">2.4 GHz <b className="text-slate-100">{stats.band['2.4 GHz'].toLocaleString()}</b> · 5 GHz <b className="text-slate-100">{stats.band['5 GHz'].toLocaleString()}</b></span>
        </div>
      </div>
    </div>
  );
}

export default function WardriveGeneratorWorkbench({ onLogMessage = () => {}, initialParams }) {
  const [p, setP] = useState(() => freshDefaults(initialParams));
  const set = useCallback((patch) => setP((cur) => ({ ...cur, ...patch })), []);
  const [snapped, setSnapped] = useState({ key: '', coords: NO_COORDS, error: '', km: 0 });

  const wpKey = JSON.stringify(p.waypoints.map((w) => [w.lat, w.lon]));
  const needsSnap = p.mode === 'route' && p.snapToRoads && p.waypoints.length >= 2;
  const routing = needsSnap && snapped.key !== wpKey;
  const coords = needsSnap && !routing ? snapped.coords : NO_COORDS;

  const key = useMemo(() => settingsKey(p, coords), [p, coords]);
  const plan = useMemo(() => planDrive(p, coords), [p, coords]);
  const [data, setData] = useState(() => build(p, coords, key));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [view, setView] = useState('map');
  const [layers, setLayers] = useState({ route: true, networks: true, heat: false, labels: false });
  const [palette, setPalette] = useState('violet');
  const [basemap, setBasemap] = useState('blank');
  const [splitMb, setSplitMb] = useState(0);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const mapApi = useRef(null);
  const pendingFit = useRef(false);

  const colours = paletteFor(palette);
  const missing = missingInput(p);
  const stale = data.key !== key;
  const tooBig = plan.estimate > HARD_LIMIT;
  const live = plan.estimate <= LIVE_LIMIT;
  const result = data.result;
  const aps = result?.aps || NO_COORDS;
  const canExport = !stale && !routing && aps.length > 0;

  const fail = useCallback((text) => {
    setNotice({ error: true, text });
    onLogMessage(`[ERROR] ${text}`);
  }, [onLogMessage]);

  const run = () => {
    if (tooBig) {
      fail(`About ${plan.estimate.toLocaleString()} networks would not fit in a browser tab. Lower the density or the size (limit ${HARD_LIMIT.toLocaleString()}).`);
      return;
    }
    setBusy(true);
    // Let the lamp paint before a long synchronous run.
    setTimeout(() => {
      try {
        const next = build(p, coords, key);
        setData(next);
        setSelected(null);
        setNotice(null);
        if (next.result) onLogMessage(`[DEMO WARDRIVE] Generated ${next.result.aps.length.toLocaleString()} synthetic networks (seed ${next.seed})`);
      } catch (e) {
        fail(`Generation failed: ${e.message}`);
      } finally {
        setBusy(false);
      }
    }, 0);
  };

  // Live preview: regenerate shortly after a change while the dataset is small.
  useEffect(() => {
    if (!stale || routing || !live) return undefined;
    const t = setTimeout(run, 200);
    return () => clearTimeout(t);
  }, [key, stale, routing, live]);

  // Road snapping only happens in route mode: no request is made otherwise.
  useEffect(() => {
    if (!routing) return undefined;
    let cancelled = false;
    fetchOsrmRoadRoute(p.waypoints).then((res) => {
      if (cancelled) return;
      setSnapped({ key: wpKey, coords: res.coordinates, error: res.success ? '' : res.error, km: res.distanceMeters / 1000 });
    });
    return () => { cancelled = true; };
  }, [routing, wpKey]);

  const boundsKey = useMemo(() => {
    let minX = 999; let maxX = -999; let minY = 999; let maxY = -999;
    for (const [x, y] of plan.masterPath) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return `${minX},${maxX},${minY},${maxY}`;
  }, [plan]);

  // Keep the art framed. In route mode the view holds still while you plot.
  useEffect(() => {
    if (routing) return;
    if (p.mode !== 'route' || pendingFit.current) {
      mapApi.current?.fit();
      pendingFit.current = false;
    }
  }, [boundsKey, routing, p.mode]);

  const changeMode = (mode) => {
    pendingFit.current = true;
    set({ mode });
    setView('map');
  };

  const routeStatus = (() => {
    if (p.waypoints.length === 0) return 'Click the canvas to place the first waypoint.';
    if (p.waypoints.length === 1) return 'Click again to add a second waypoint.';
    if (routing) return 'Snapping to roads…';
    if (needsSnap && snapped.error) return `Road snapping unavailable (${snapped.error}): straight lines used.`;
    if (needsSnap) return `Snapped to ${snapped.km.toFixed(2)} km of road.`;
    return `Straight lines through ${p.waypoints.length} waypoints.`;
  })();

  let status = { state: 'ready', label: `Synthetic · ${aps.length.toLocaleString()} networks` };
  if (notice?.error) status = { state: 'error', label: 'Check the message' };
  else if (busy || routing) status = { state: 'busy', label: routing ? 'Snapping to roads' : 'Generating' };
  else if (missing) status = { state: 'idle', label: 'Nothing to draw' };
  else if (stale) status = live ? { state: 'busy', label: 'Updating preview' } : { state: 'idle', label: 'Out of date: generate' };

  /* ---- loading ---- */
  const loadSvg = (svg, name) => {
    const parsed = parseSvgToNormalizedStrokes(svg);
    if (parsed.strokes.length === 0) {
      let why = 'no <path>, <polyline>, <polygon>, <line>, <rect> or <circle> with coordinates was found';
      if (typeof DOMParser !== 'undefined') {
        const error = new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror');
        if (error) why = error.textContent.replace(/\s+/g, ' ').trim().slice(0, 200);
      }
      fail(`Could not trace ${name}: ${why}.`);
      return false;
    }
    setNotice(null);
    pendingFit.current = true;
    const cleanName = name.replace(/\.svg$/i, '').replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    set({ svgStrokes: parsed.strokes, svgName: name, ...(!p.text || p.text === 'KEPLER' || p.text === p.svgName?.replace(/\.svg$/i, '').toUpperCase() ? { text: cleanName } : {}) });
    onLogMessage(`[SVG] Imported "${name}" with ${parsed.strokes.length} vector strokes`);
    return true;
  };

  const loadRecipe = (json, name) => {
    try {
      const { params, routeCoordinates } = parseRecipe(json);
      pendingFit.current = true;
      if (routeCoordinates.length >= 2) {
        const km = 0;
        setSnapped({ key: JSON.stringify(params.waypoints.map((w) => [w.lat, w.lon])), coords: routeCoordinates, error: '', km });
      }
      setP(params);
      setNotice({ text: `Loaded recipe ${name} (seed ${params.seed}).` });
    } catch (e) {
      fail(`${name}: ${e.message}`);
    }
  };

  const applyPreset = (preset) => {
    pendingFit.current = true;
    setNotice(null);
    set(preset.patch);
  };

  const applyRoutePreset = (preset) => {
    pendingFit.current = true;
    set({ mode: 'route', waypoints: preset.waypoints.map(([lat, lon, label]) => ({ lat, lon, label })) });
    onLogMessage(`[ROUTE] Loaded road preset "${preset.name}"`);
  };

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      fail('This browser offers no location service.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        pendingFit.current = true;
        set({ latCenter: Number(pos.coords.latitude.toFixed(6)), lonCenter: Number(pos.coords.longitude.toFixed(6)) });
      },
      (err) => fail(`Unable to read the location: ${err.message}`),
      { timeout: 8000 },
    );
  };

  /* ---- exporting ---- */
  // SYNTHETIC_ prefix: generated files must never pass for real survey logs by name either.
  const baseName = `SYNTHETIC_${(p.text || 'demo').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
  const splitBytes = splitMb * 1024 * 1024;
  const parts = splitBytes ? Math.max(1, Math.ceil((aps.length * 120 + 200) / splitBytes)) : 1;

  const save = (name, content, type) => {
    download(name, content, type);
    setNotice({ text: `Saved ${name} (marked SYNTHETIC).` });
    onLogMessage(`[EXPORT] Downloaded ${name}`);
  };

  const guard = (fn) => async () => {
    try { await fn(); } catch (e) { fail(`Export failed: ${e.message}`); }
  };

  const saveCsv = (format) => guard(async () => {
    const chunks = splitApsIntoFileChunks(aps, { format, maxSizeBytes: splitBytes, baseName });
    if (chunks.length === 1) {
      save(chunks[0].filename, chunks[0].content, 'text/csv');
      return;
    }
    const zip = new JSZip();
    for (const c of chunks) zip.file(c.filename, c.content);
    save(`${baseName}_${format}_${chunks.length}_parts.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
  });

  const art = () => buildArtSvg(result, { layers, palette });

  const pythonSource = () => {
    const o = toGeneratorOptions(p, coords, data.seed);
    return exportPythonScriptSource({ ...o, startTime: p.startTime });
  };

  const copy = (label, text) => {
    if (!navigator.clipboard) {
      fail('The clipboard is not available here. Use the download button instead.');
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => setNotice({ text: `Copied ${label} (marked SYNTHETIC).` }),
      (e) => fail(`Copy failed: ${e.message}`),
    );
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = [];
    for (let i = 0; i < aps.length && out.length < 500; i++) {
      const a = aps[i];
      if (!q || a.ssid.toLowerCase().includes(q) || a.mac.toLowerCase().includes(q) || a.auth.toLowerCase().includes(q)) out.push({ ...a, n: i + 1 });
    }
    return out;
  }, [aps, search]);

  const origin = useMemo(() => ({ lat: Number(p.latCenter), lon: Number(p.lonCenter) }), [p.latCenter, p.lonCenter]);

  const views = (
    <div role="tablist" aria-label="Views" className="flex flex-wrap gap-0.5">
      {VIEWS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          onClick={() => setView(id)}
          className={`rounded-md px-2 py-1 text-xs font-bold ${view === id ? 'bg-violet-500/20 text-violet-200' : 'text-slate-300 hover:text-slate-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <ProductShell
      title="Demo Wardrive Generator"
      subtitle="Synthetic data studio: fictional wardrive datasets and map art"
      icon={Shapes}
      accent="violet"
      surface="paper"
      brand="SYNTH-MAP"
      status={status}
      actions={(
        <ToolbarButton
          icon={Play}
          label="Generate"
          variant={(stale && !live) || (!missing && aps.length === 0) ? 'primary' : 'ghost'}
          disabled={busy || routing || !!missing}
          title={missing || 'Build the dataset from the current settings'}
          onClick={run}
        />
      )}
      toolbar={(
        <Toolbar>
          {MODES.map(([id, label, Icon]) => (
            <ToolbarButton key={id} icon={Icon} label={label} active={p.mode === id} onClick={() => changeMode(id)} />
          ))}
          <ToolbarSeparator />
          {views}
        </Toolbar>
      )}
      footer={(
        <>
          <span className="font-bold text-amber-300">SYNTHETIC</span>
          <span>Every file says so in its name and in its contents (CSV header or rows).</span>
          <span className="ml-auto">Idea: OSINTI4L</span>
        </>
      )}
    >
      <DemoBanner className="shrink-0 !py-1 [&>div]:flex [&>div]:flex-wrap [&>div]:gap-x-2 [&>div]:space-y-0">{SYNTHETIC_NOTICE}</DemoBanner>

      {notice && (
        <div
          role={notice.error ? 'alert' : 'status'}
          data-testid="wardrive-notice"
          className={`flex shrink-0 items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs ${notice.error ? 'border-rose-500/50 bg-rose-500/10 text-rose-200' : 'border-violet-500/40 bg-violet-500/10 text-violet-100'}`}
        >
          <span className="min-w-0 flex-1 break-words">{notice.text}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="flex flex-col gap-3 @md:min-h-[32rem] @md:flex-1 @md:flex-row">
        <aside className="order-2 rounded-lg border border-slate-800 bg-slate-950/60 @md:relative @md:order-1 @md:w-72 @md:shrink-0">
          <div className="flex flex-col @md:absolute @md:inset-0">
            <WardriveRail
              p={p}
              set={set}
              plan={plan}
              route={{ status: routeStatus }}
              palette={palette}
              setPalette={setPalette}
              onPreset={applyPreset}
              onRoutePreset={applyRoutePreset}
              onSvgText={loadSvg}
              onRecipe={loadRecipe}
              onLocate={locate}
              onNewSeed={() => set({ seed: Math.floor(Math.random() * 1000000) + 1, useFixedSeed: true })}
              seedUsed={result ? data.seed : undefined}
            />
          </div>
        </aside>

        <div className="order-1 flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 @md:order-2">
          {/* The preview stays mounted so the map keeps its view. */}
          <div className={view === 'map' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-950/70 px-2 py-1">
              <span className="text-xs text-slate-400">Layers</span>
              {LAYERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={layers[id]}
                  onClick={() => setLayers((l) => ({ ...l, [id]: !l[id] }))}
                  className={`rounded border px-1.5 py-0.5 text-xs ${layers[id] ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-slate-700 text-slate-400'}`}
                >
                  {label}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1 text-xs text-slate-400">
                Basemap
                <select aria-label="Basemap" value={basemap} onChange={(e) => setBasemap(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-xs text-slate-100">
                  {Object.entries(BASEMAPS).map(([id, b]) => <option key={id} value={id}>{b.name}</option>)}
                </select>
              </label>
              <button type="button" className={BTN} onClick={() => mapApi.current?.fit()}><Maximize className="h-3.5 w-3.5" />Fit</button>
            </div>

            <div
              className="relative isolate min-h-[15rem] flex-1 overflow-hidden"
              style={basemap === 'blank' ? {
                backgroundColor: colours.bg,
                backgroundImage: `linear-gradient(${colours.grid} 1px, transparent 1px), linear-gradient(90deg, ${colours.grid} 1px, transparent 1px)`,
                backgroundSize: '40px 40px',
              } : undefined}
            >
              <WardrivePreviewMap
                apiRef={mapApi}
                visible={view === 'map'}
                aps={aps}
                path={plan.masterPath}
                layers={layers}
                palette={colours}
                basemap={basemap}
                mode={p.mode}
                origin={origin}
                waypoints={p.waypoints}
                onSelect={setSelected}
                onMapClick={(lat, lon) => {
                  if (p.mode === 'route') set({ waypoints: [...p.waypoints, { lat, lon, label: '' }] });
                  else set({ latCenter: lat, lonCenter: lon });
                }}
                onOriginMove={(lat, lon) => set({ latCenter: lat, lonCenter: lon })}
                onWaypointMove={(i, lat, lon) => set({ waypoints: p.waypoints.map((w, j) => (j === i ? { lat, lon, label: '' } : w)) })}
              />

              {missing && (
                <div className="absolute inset-x-4 top-4 z-[500] flex">
                  <EmptyState icon={Shapes} title="Nothing to draw yet" body={`${missing} The preview updates as soon as there is something to trace.`} />
                </div>
              )}

              <div className="pointer-events-none absolute bottom-2 left-2 z-[500] rounded bg-slate-950/90 px-2 py-1 text-xs font-bold tracking-wider text-amber-300">
                {WATERMARK}
              </div>
              <div className="pointer-events-none absolute right-2 top-2 z-[500] space-y-0.5 rounded bg-slate-950/90 px-2 py-1 text-xs text-slate-200">
                {[['strong', 'above -75 dBm'], ['medium', '-85 to -75'], ['weak', 'below -85']].map(([tier, label]) => (
                  <div key={tier} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: colours[tier] }} />{label}
                  </div>
                ))}
                {aps.length > MARKER_LIMIT && <div className="text-slate-400">{MARKER_LIMIT.toLocaleString()} of {aps.length.toLocaleString()} drawn</div>}
              </div>

              {selected && (
                <div data-testid="wardrive-inspector" className="absolute bottom-10 left-2 z-[600] max-w-[18rem] space-y-0.5 rounded-md border border-violet-500/50 bg-slate-950/95 p-2 text-xs text-slate-200">
                  <div className="flex items-start gap-2">
                    <b className="min-w-0 flex-1 break-all text-violet-200">{selected.ssid} <span className="text-amber-300">(synthetic)</span></b>
                    <button type="button" aria-label="Close network details" onClick={() => setSelected(null)}><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <div>{selected.mac}</div>
                  <div className={TIER_TEXT[rssiTier(selected.rssi)]}>{selected.rssi} dBm · channel {selected.channel} ({selected.frequency} MHz)</div>
                  <div>{selected.auth}</div>
                  <div className="text-slate-300">{selected.first_seen}</div>
                  <div className="text-slate-300">{selected.lat.toFixed(6)}, {selected.lon.toFixed(6)}</div>
                </div>
              )}
            </div>
          </div>

          {view === 'table' && (
            <div className="flex min-h-[15rem] flex-1 flex-col">
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/70 px-2 py-1">
                <input aria-label="Search networks" placeholder="Search SSID, MAC or security" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100" />
                <span className="text-xs text-slate-300">{rows.length.toLocaleString()} of {aps.length.toLocaleString()} synthetic rows</span>
                <button type="button" className={BTN} disabled={!canExport} onClick={() => copy('WiGLE CSV', generateWigleCsv(aps))}><Copy className="h-3.5 w-3.5" />Copy WiGLE CSV</button>
                <button type="button" className={BTN} disabled={!canExport} onClick={() => copy('Kepler CSV', generateTestCsv(aps))}><Copy className="h-3.5 w-3.5" />Copy Kepler CSV</button>
              </div>
              <div className="relative min-h-0 flex-1">
                <div className="absolute inset-0 overflow-auto">
                  <DataTable
                    dense
                    rows={rows}
                    rowKey="n"
                    selectedKey={selected?.n}
                    onRowClick={setSelected}
                    empty="No synthetic networks match."
                    columns={[
                      { key: 'n', label: '#', align: 'right' },
                      { key: 'ssid', label: 'SSID (synthetic)', render: (a) => <span className="whitespace-nowrap">{a.ssid}</span> },
                      { key: 'mac', label: 'BSSID' },
                      { key: 'auth', label: 'Security' },
                      { key: 'channel', label: 'Ch', align: 'right' },
                      { key: 'rssi', label: 'RSSI', align: 'right', render: (a) => <span className={TIER_TEXT[rssiTier(a.rssi)]}>{a.rssi}</span> },
                      { key: 'lat', label: 'Latitude', align: 'right', render: (a) => a.lat.toFixed(6) },
                      { key: 'lon', label: 'Longitude', align: 'right', render: (a) => a.lon.toFixed(6) },
                      { key: 'first_seen', label: 'First seen', render: (a) => <span className="whitespace-nowrap">{a.first_seen}</span> },
                    ]}
                  />
                </div>
              </div>
            </div>
          )}

          {view === 'python' && (
            <div className="flex min-h-[15rem] flex-1 flex-col">
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/70 px-2 py-1">
                <span className="min-w-0 flex-1 text-xs text-slate-300">Stand-alone Python 3 script for these settings (seed {data.seed}). Its files are marked SYNTHETIC.</span>
                <button type="button" className={BTN} disabled={!!missing} onClick={() => copy('the Python script', pythonSource())}><Copy className="h-3.5 w-3.5" />Copy Python code</button>
                <button type="button" className={BTN} disabled={!!missing} onClick={guard(() => save(`${baseName}_generator.py`, pythonSource(), 'text/x-python'))}><Download className="h-3.5 w-3.5" />Download .py</button>
              </div>
              <div className="relative min-h-0 flex-1">
                <pre className="absolute inset-0 overflow-auto p-3 text-xs leading-relaxed text-slate-200">{missing || pythonSource()}</pre>
              </div>
            </div>
          )}

          {view === 'guide' && (
            <div className="min-h-[15rem] flex-1 space-y-3 overflow-auto p-4 text-xs text-slate-200">
              <h3 className="text-sm font-bold text-slate-50">Show the art in Kepler.gl</h3>
              <ol className="list-decimal space-y-2 pl-5">
                <li>Press <b>Kepler CSV</b> in the export tray. Columns are mac, ssid, auth, first_seen, channel, rssi, lat, lon, synthetic.</li>
                <li>Open <a className="text-violet-300 underline" href="https://kepler.gl/demo" target="_blank" rel="noopener noreferrer">kepler.gl/demo</a> and drop the file on the page.</li>
                <li>Keep the Point layer, colour it by rssi, and add a time filter on first_seen to replay the fictional drive.</li>
              </ol>
              <p className="text-amber-200">{SYNTHETIC_NOTICE}</p>
              <p className="text-slate-300">The idea of drawing words on wardrive maps with trails of access points comes from <b>OSINTI4L</b>.</p>
              <a className={BTN} href="https://kepler.gl/demo" target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3.5 w-3.5" />Open Kepler.gl</a>
            </div>
          )}

          <StatsStrip result={result} />

          <div data-testid="wardrive-export-tray" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-800 bg-slate-900/70 px-3 py-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-violet-300">Export <span className="text-amber-300">synthetic</span></span>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-400">Art</span>
              <button type="button" className={canExport ? BTN_PRIMARY : BTN} disabled={!canExport} onClick={guard(() => save(`${baseName}_art.svg`, art(), 'image/svg+xml'))}><Download className="h-3.5 w-3.5" />SVG</button>
              <button type="button" className={BTN} disabled={!canExport} onClick={guard(async () => save(`${baseName}_art.png`, await svgToPng(art()), 'image/png'))}>PNG</button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-400">Data</span>
              <button type="button" className={BTN} disabled={!canExport} onClick={saveCsv('wigle')}>WiGLE CSV</button>
              <button type="button" className={BTN} disabled={!canExport} onClick={saveCsv('kepler')}>Kepler CSV</button>
              <button type="button" className={BTN} disabled={!canExport} onClick={guard(() => save(`${baseName}.kml`, buildKml(result), 'application/vnd.google-earth.kml+xml'))}>KML</button>
              <button type="button" className={BTN} disabled={!canExport} onClick={guard(() => save(`${baseName}.geojson`, buildGeoJson(result), 'application/geo+json'))}>GeoJSON</button>
              <label className="flex items-center gap-1 text-xs text-slate-400">
                Split CSV
                <select aria-label="Split CSV size" value={splitMb} onChange={(e) => setSplitMb(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-xs text-slate-100">
                  {SPLIT_SIZES.map((mb) => <option key={mb} value={mb}>{mb ? `${mb} MB parts` : 'one file'}</option>)}
                </select>
                {parts > 1 && <span className="text-violet-200">about {parts} parts, zipped</span>}
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-400">Recipe</span>
              <button type="button" className={BTN} disabled={!!missing} onClick={guard(() => save(`${baseName}_recipe.json`, serializeRecipe(p, { seed: data.seed, routeCoordinates: coords }), 'application/json'))}>Save</button>
            </div>
            {aps.length > ART_POINT_LIMIT && <span className="text-xs text-slate-400">SVG and PNG draw {ART_POINT_LIMIT.toLocaleString()} of the networks; data files hold all.</span>}
          </div>
        </div>
      </div>
    </ProductShell>
  );
}
