import React, { useRef, useState } from 'react';
import { Crosshair, Dices, FlipHorizontal, FlipVertical, RotateCcw, Trash2, Upload, ArrowLeftRight } from 'lucide-react';
import { PALETTES } from '../../../utils/wardriveArtExport';

export const ROUTE_PRESETS = [
  { name: 'Las Vegas Strip', waypoints: [[36.095, -115.176, 'Mandalay Bay'], [36.1147, -115.1728, 'Bellagio'], [36.125, -115.165, 'Venetian'], [36.1475, -115.1555, 'Stratosphere']] },
  { name: 'San Francisco Waterfront', waypoints: [[37.7955, -122.3937, 'Ferry Building'], [37.808, -122.4177, 'Fishermans Wharf'], [37.802, -122.466, 'Presidio'], [37.8199, -122.4783, 'Golden Gate']] },
  { name: 'Austin Congress Ave', waypoints: [[30.2747, -97.7404, 'State Capitol'], [30.2645, -97.7431, 'Congress & 6th'], [30.252, -97.749, 'South Congress']] },
  { name: 'Miami Ocean Drive', waypoints: [[25.7725, -80.132, 'South Pointe'], [25.782, -80.1305, 'Ocean Drive'], [25.795, -80.128, 'Collins Ave'], [25.815, -80.1225, 'Mid-Beach']] },
];

export const DESIGN_PRESETS = [
  { name: 'Word art', hint: 'KEPLER in Jackson, MS', patch: { mode: 'text', text: 'KEPLER', latCenter: 32.25, lonCenter: -90.13, letterScale: 1, apsPerUnit: 100, ssidMode: 'isp_mix', rotationDeg: 0, flipH: false, flipV: false } },
  { name: 'Tilted phrase', hint: 'HELLO at 20°', patch: { mode: 'text', text: 'HELLO', latCenter: 32.25, lonCenter: -90.13, letterScale: 1, apsPerUnit: 200, ssidMode: 'prefix', rotationDeg: 340, flipH: false, flipV: false } },
  { name: 'Sparse test set', hint: 'Small file for parser tests', patch: { mode: 'text', text: 'TEST', latCenter: 32.25, lonCenter: -90.13, letterScale: 0.5, apsPerUnit: 20, ssidMode: 'prefix', rotationDeg: 0, flipH: false, flipV: false } },
];

const LOCATIONS = [
  ['Jackson', 32.25, -90.13],
  ['Las Vegas', 36.1147, -115.1728],
  ['San Francisco', 37.7749, -122.4194],
  ['New York', 40.7128, -74.006],
  ['London', 51.5074, -0.1278],
  ['Tokyo', 35.6762, 139.6503],
  ['Austin', 30.2672, -97.7431],
  ['Seattle', 47.6062, -122.3321],
];

const SSID_OPTIONS = [
  ['isp_mix', 'ISP mix (Xfinity, AT&T, Spectrum)'],
  ['xfinity', 'Xfinity / Comcast style'],
  ['att', 'AT&T style'],
  ['spectrum', 'Spectrum style'],
  ['prefix', 'Prefix only (WORD-000001)'],
];

const INPUT = 'w-full min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-violet-400 focus:outline-none';
const KEY = 'rounded border px-1.5 py-0.5 text-xs transition disabled:opacity-40';
const keyLook = (on) => (on ? `${KEY} border-violet-400 bg-violet-500/20 text-violet-200 font-bold` : `${KEY} border-slate-700 bg-slate-900 text-slate-300 hover:text-slate-50`);

function Section({ title, value, children }) {
  return (
    <section className="space-y-2 border-b border-slate-800 px-3 py-2.5">
      <h3 className="flex items-baseline justify-between gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
        <span>{title}</span>
        {value && <span className="truncate font-normal normal-case tracking-normal text-slate-300">{value}</span>}
      </h3>
      {children}
    </section>
  );
}

function Field({ label, children }) {
  return (
    <label className="block space-y-0.5">
      <span className="block text-xs text-slate-300">{label}</span>
      {children}
    </label>
  );
}

/** A numeric field that keeps what is being typed and applies it once valid. */
function Num({ label, value, onChange, min, max, step = 'any', disabled }) {
  const [draft, setDraft] = useState(null);
  return (
    <Field label={label}>
      <input
        type="number"
        aria-label={label}
        className={`${INPUT} disabled:opacity-40`}
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
      />
    </Field>
  );
}

function Slider({ label, value, onChange, min, max, step }) {
  return (
    <input
      type="range"
      aria-label={label}
      className="h-1.5 w-full cursor-pointer accent-violet-400"
      min={min}
      max={max}
      step={step}
      value={Math.min(max, value)}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

/**
 * The parameter rail: everything that describes the dataset, grouped the way a
 * generative-design tool groups it. `set(patch)` merges into the parameters.
 */
export default function WardriveRail({
  p, set, plan, route, palette, setPalette, onPreset, onRoutePreset, onSvgText, onRecipe, onLocate, onNewSeed, seedUsed,
}) {
  const svgInput = useRef(null);
  const recipeInput = useRef(null);
  const [paste, setPaste] = useState(null);

  const readFile = (e, done) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result), file.name);
    reader.readAsText(file);
  };

  const km = p.densityUnit === 'mile' ? `${(plan.lengthKm * 0.621371).toFixed(2)} mi` : `${plan.lengthKm.toFixed(2)} km`;
  const setClock = (msAgo) => {
    const d = new Date(Date.now() - msAgo);
    const pad = (n) => String(n).padStart(2, '0');
    set({ startTime: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` });
  };

  return (
    <div data-testid="wardrive-rail" className="min-h-0 overflow-auto">
      <Section title="Presets">
        <div className="flex flex-wrap gap-1">
          {DESIGN_PRESETS.map((d) => (
            <button key={d.name} type="button" title={d.hint} className={keyLook(false)} onClick={() => onPreset(d)}>{d.name}</button>
          ))}
        </div>
        <button type="button" className="flex items-center gap-1.5 text-xs text-violet-300 underline-offset-2 hover:underline" onClick={() => recipeInput.current?.click()}>
          <Upload className="h-3.5 w-3.5" /> Load recipe file
        </button>
        <input ref={recipeInput} data-testid="wardrive-recipe-input" type="file" accept=".json,application/json" className="hidden" onChange={(e) => readFile(e, onRecipe)} />
      </Section>

      <Section title="Area and route" value={plan.lengthKm ? `${km} track` : ''}>
        <Field label={p.mode === 'text' ? 'Word to draw' : 'Dataset name / SSID prefix'}>
          <input
            aria-label={p.mode === 'text' ? 'Word to draw' : 'Dataset name / SSID prefix'}
            className={`${INPUT} tracking-widest`}
            value={p.text}
            maxLength={200}
            onChange={(e) => set({ text: e.target.value.toUpperCase() })}
          />
        </Field>

        {p.mode === 'svg' && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <button type="button" className={keyLook(false)} onClick={() => svgInput.current?.click()}>
                {p.svgStrokes.length ? 'Replace SVG' : 'Upload .SVG'}
              </button>
              <button type="button" className={keyLook(paste !== null)} onClick={() => setPaste(paste === null ? '' : null)}>Paste SVG XML</button>
              {p.svgStrokes.length > 0 && <button type="button" className={keyLook(false)} onClick={() => set({ svgStrokes: [], svgName: null })}>Clear</button>}
            </div>
            <input ref={svgInput} data-testid="wardrive-svg-input" type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(e) => readFile(e, onSvgText)} />
            {p.svgStrokes.length > 0 && (
              <p className="truncate text-xs text-slate-300">{p.svgName} · {p.svgStrokes.length} {p.svgStrokes.length === 1 ? 'stroke' : 'strokes'}</p>
            )}
            {paste !== null && (
              <div className="space-y-1">
                <textarea aria-label="SVG markup" rows={4} className={INPUT} value={paste} placeholder="<svg ...><path d='M...' /></svg>" onChange={(e) => setPaste(e.target.value)} />
                <button type="button" className={keyLook(true)} disabled={!paste.trim()} onClick={() => { if (onSvgText(paste, 'custom_vector.svg')) setPaste(null); }}>Parse and apply</button>
              </div>
            )}
          </div>
        )}

        {p.mode === 'route' ? (
          <div className="space-y-1.5">
            <p data-testid="wardrive-route-status" className="text-xs text-slate-300">{route.status}</p>
            <label className="flex items-center gap-2 text-xs text-slate-200">
              <input type="checkbox" className="accent-violet-400" checked={p.snapToRoads} onChange={(e) => set({ snapToRoads: e.target.checked })} />
              Snap to roads (sends waypoints to OSRM)
            </label>
            {p.waypoints.length > 0 && (
              <ol className="max-h-32 overflow-auto rounded border border-slate-800">
                {p.waypoints.map((w, i) => (
                  <li key={`${w.lat}:${w.lon}:${i}`} className="flex items-center gap-2 border-b border-slate-800/70 px-2 py-0.5 text-xs">
                    <span className="w-4 text-violet-300">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-200">{w.label || `${w.lat.toFixed(4)}, ${w.lon.toFixed(4)}`}</span>
                    <button type="button" aria-label={`Delete waypoint ${i + 1}`} className="text-slate-400 hover:text-rose-300" onClick={() => set({ waypoints: p.waypoints.filter((_, j) => j !== i) })}>×</button>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap gap-1">
              <button type="button" className={keyLook(false)} disabled={!p.waypoints.length} onClick={() => set({ waypoints: p.waypoints.slice(0, -1) })}><RotateCcw className="mr-1 inline h-3 w-3" />Undo</button>
              <button type="button" className={keyLook(false)} disabled={p.waypoints.length < 2} onClick={() => set({ waypoints: [...p.waypoints].reverse() })}><ArrowLeftRight className="mr-1 inline h-3 w-3" />Reverse</button>
              <button type="button" className={keyLook(false)} disabled={!p.waypoints.length} onClick={() => set({ waypoints: [] })}><Trash2 className="mr-1 inline h-3 w-3" />Clear route</button>
            </div>
            <Field label="Road preset">
              <select className={INPUT} value="" onChange={(e) => { const r = ROUTE_PRESETS.find((x) => x.name === e.target.value); if (r) onRoutePreset(r); }}>
                <option value="">Choose a drive…</option>
                {ROUTE_PRESETS.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
              </select>
            </Field>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <Num label="Latitude" value={p.latCenter} min={-85} max={85} step={0.0001} onChange={(v) => set({ latCenter: v })} />
              <Num label="Longitude" value={p.lonCenter} min={-180} max={180} step={0.0001} onChange={(v) => set({ lonCenter: v })} />
            </div>
            <div className="flex gap-1">
              <select
                aria-label="Jump to city"
                className={INPUT}
                value=""
                onChange={(e) => { const c = LOCATIONS.find((x) => x[0] === e.target.value); if (c) set({ latCenter: c[1], lonCenter: c[2] }); }}
              >
                <option value="">Jump to city…</option>
                {LOCATIONS.map(([n]) => <option key={n} value={n}>{n}</option>)}
              </select>
              <button type="button" className={keyLook(false)} title="Centre on this device's location" aria-label="Current GPS" onClick={onLocate}><Crosshair className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        )}
      </Section>

      <Section title="Network mix">
        <Field label="Router / SSID list">
          <select className={INPUT} value={p.ssidMode} onChange={(e) => set({ ssidMode: e.target.value })}>
            {SSID_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </Field>
      </Section>

      <Section title="Density" value={plan.estimate ? `≈ ${plan.estimate.toLocaleString()} networks` : ''}>
        <div className="flex items-end gap-1.5">
          <Num label="Networks per unit" value={p.apsPerUnit} min={1} max={100000} step={1} onChange={(v) => set({ apsPerUnit: Math.round(v) })} />
          <div className="flex gap-1 pb-0.5">
            {['km', 'mile'].map((u) => (
              <button key={u} type="button" aria-pressed={p.densityUnit === u} className={keyLook(p.densityUnit === u)} onClick={() => set({ densityUnit: u })}>/{u === 'mile' ? 'mi' : 'km'}</button>
            ))}
          </div>
        </div>
        <Slider label="Density" value={p.apsPerUnit} min={5} max={1000} step={5} onChange={(v) => set({ apsPerUnit: v })} />
        <div className="flex flex-wrap gap-1">
          {[50, 200, 1000, 5000].map((v) => (
            <button key={v} type="button" className={keyLook(p.apsPerUnit === v)} onClick={() => set({ apsPerUnit: v })}>{v.toLocaleString()}</button>
          ))}
        </div>
      </Section>

      {p.mode !== 'route' && (
        <Section title="Size and orientation" value={`${p.letterScale}x · ${p.rotationDeg}°`}>
          <Slider label="Size" value={p.letterScale} min={0.1} max={10} step={0.1} onChange={(v) => set({ letterScale: v })} />
          <div className="grid grid-cols-2 gap-1.5">
            <Num label="Size multiplier" value={p.letterScale} min={0.05} max={200} step={0.1} onChange={(v) => set({ letterScale: v })} />
            <Num label="Rotation (degrees)" value={p.rotationDeg} min={0} max={360} step={5} onChange={(v) => set({ rotationDeg: v % 360 })} />
          </div>
          {p.mode === 'svg' && <Num label="SVG scale" value={p.svgScale} min={0.05} max={50} step={0.1} onChange={(v) => set({ svgScale: v })} />}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={keyLook(false)} onClick={() => set({ rotationDeg: (p.rotationDeg + 270) % 360 })}>-90°</button>
            <button type="button" className={keyLook(false)} onClick={() => set({ rotationDeg: (p.rotationDeg + 90) % 360 })}>+90°</button>
            <button type="button" className={keyLook(false)} onClick={() => set({ rotationDeg: 0 })}>0°</button>
            <button type="button" aria-pressed={p.flipH} className={keyLook(p.flipH)} onClick={() => set({ flipH: !p.flipH })}><FlipHorizontal className="mr-1 inline h-3 w-3" />Flip H</button>
            <button type="button" aria-pressed={p.flipV} className={keyLook(p.flipV)} onClick={() => set({ flipV: !p.flipV })}><FlipVertical className="mr-1 inline h-3 w-3" />Flip V</button>
          </div>
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-300 hover:text-slate-100">Base letter geometry (degrees)</summary>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              <Num label="Width" value={p.letterW} min={0.0001} max={5} step={0.005} onChange={(v) => set({ letterW: v })} />
              <Num label="Height" value={p.letterH} min={0.0001} max={5} step={0.005} onChange={(v) => set({ letterH: v })} />
              <Num label="Gap" value={p.gap} min={0} max={5} step={0.005} onChange={(v) => set({ gap: v })} />
            </div>
          </details>
        </Section>
      )}

      <Section title="Drive and clock" value={`${Math.round(p.speedKmh)} km/h`}>
        <div className="flex flex-wrap gap-1">
          {[['Walk', 5], ['City', 48], ['Highway', 105], ['Jet', 402], ['Hyper', 1071.82]].map(([label, v]) => (
            <button key={label} type="button" title={`${Math.round(v * 0.621371)} mph`} className={keyLook(p.speedKmh === v)} onClick={() => set({ speedKmh: v })}>{label}</button>
          ))}
        </div>
        <Slider label="Drive speed" value={p.speedKmh} min={5} max={1072} step={1} onChange={(v) => set({ speedKmh: v })} />
        <Field label="Start of the fictional drive">
          <input type="datetime-local" className={INPUT} value={p.startTime} onChange={(e) => set({ startTime: e.target.value })} />
        </Field>
        <div className="flex flex-wrap gap-1">
          {[['Now', 0], ['-1h', 3600e3], ['-24h', 86400e3], ['-7d', 7 * 86400e3]].map(([label, ms]) => (
            <button key={label} type="button" className={keyLook(false)} onClick={() => setClock(ms)}>{label}</button>
          ))}
        </div>
      </Section>

      <Section title="Seed" value={seedUsed === undefined ? '' : `shown: ${seedUsed}`}>
        <div className="flex items-end gap-1.5">
          <Num label="Random seed" value={p.seed} min={0} max={4294967295} step={1} disabled={!p.useFixedSeed} onChange={(v) => set({ seed: Math.trunc(v) })} />
          <button type="button" className={`${keyLook(false)} mb-0.5 whitespace-nowrap`} onClick={onNewSeed}><Dices className="mr-1 inline h-3.5 w-3.5" />New seed</button>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-200">
          <input type="checkbox" className="accent-violet-400" checked={p.useFixedSeed} onChange={(e) => set({ useFixedSeed: e.target.checked })} />
          Fixed seed (same settings, same data)
        </label>
      </Section>

      <Section title="Style">
        <div className="flex flex-wrap gap-1">
          {Object.entries(PALETTES).map(([id, c]) => (
            <button key={id} type="button" aria-pressed={palette === id} className={`${keyLook(palette === id)} flex items-center gap-1.5`} onClick={() => setPalette(id)}>
              <span aria-hidden="true" className="h-3 w-3 rounded-full border border-slate-500" style={{ background: c.strong }} />
              {c.label}
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}
