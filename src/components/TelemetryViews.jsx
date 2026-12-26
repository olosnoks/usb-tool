import React from 'react';
import { fractionOf, formatValue, levelOf, scaleOf, GAUGE_TYPES, LIMIT_FIELDS } from '../utils/telemetryModel';

// Presentational parts of the Telemetry Gauges cluster. Colour comes from themed hues
// through currentColor, so app themes apply to the instruments too.

const TONE = { ok: 'text-amber-300', warn: 'text-amber-400', alarm: 'text-rose-400' };
const FIELD = 'w-full min-w-0 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-400';
export const LABEL = 'text-xs font-bold uppercase tracking-wider text-slate-300';

// Dial geometry: 270 degrees, from -135 to +135 measured clockwise from 12 o'clock.
const angleOf = (f) => -135 + f * 270;
const polar = (r, deg) => [100 + r * Math.sin((deg * Math.PI) / 180), 100 - r * Math.cos((deg * Math.PI) / 180)];
const arc = (r, from, to) => {
  const [x1, y1] = polar(r, angleOf(from));
  const [x2, y2] = polar(r, angleOf(to));
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${(to - from) * 270 > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/** Threshold bands as [from, to, tone] fractions of the scale. */
export function zonesOf(cfg, scale) {
  if (!scale) return [];
  const f = (v) => fractionOf(v, scale);
  const zones = [];
  const has = (k) => Number.isFinite(cfg[k]);
  if (has('warnHigh')) zones.push([f(cfg.warnHigh), has('alarmHigh') ? f(cfg.alarmHigh) : 1, 'warn']);
  if (has('alarmHigh')) zones.push([f(cfg.alarmHigh), 1, 'alarm']);
  if (has('warnLow')) zones.push([has('alarmLow') ? f(cfg.alarmLow) : 0, f(cfg.warnLow), 'warn']);
  if (has('alarmLow')) zones.push([0, f(cfg.alarmLow), 'alarm']);
  return zones.filter(([a, b]) => b > a);
}

/** How many labelled divisions (4, 5 or 6) give round tick numbers for this span. */
function divisionsOf(scale) {
  const span = scale ? scale.max - scale.min : 100;
  return [4, 5, 6].find((d) => {
    const step = span / d;
    const mantissa = Number((step / 10 ** Math.floor(Math.log10(step))).toPrecision(6));
    return [1, 1.5, 2, 2.5, 4, 5].includes(mantissa);
  }) || 5;
}

const shortTick = (n) => (Math.abs(n) >= 1000 ? `${formatValue(n / 1000)}k` : formatValue(n));

/** A round dial with needle, warn / redline zones and a peak-hold marker. */
export function DialGauge({ name, unit, channel, cfg = {}, selected, stale, onSelect }) {
  const scale = scaleOf(channel, cfg);
  const level = channel ? levelOf(channel.value, cfg) : 'ok';
  const needle = channel && scale ? angleOf(fractionOf(channel.value, scale)) : null;
  const peak = channel && scale ? angleOf(fractionOf(channel.max, scale)) : null;
  const divisions = divisionsOf(scale);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-gauge="dial"
      data-level={level}
      aria-label={`${name}: ${channel ? `${formatValue(channel.value)} ${unit}` : 'no data'}`}
      className={`flex min-w-0 flex-col items-center rounded-xl px-1 pb-1 pt-2 transition hover:bg-slate-900 ${selected ? 'bg-slate-900 ring-1 ring-amber-500/60' : ''}`}
    >
      <svg viewBox="0 0 200 200" className={`w-full max-w-[220px] ${stale ? 'opacity-60' : ''}`} aria-hidden="true">
        <circle cx="100" cy="100" r="97" className={level === 'alarm' ? 'fill-slate-950 stroke-rose-500' : 'fill-slate-950 stroke-slate-700'} strokeWidth="4" />
        <circle cx="100" cy="100" r="90" fill="none" className="stroke-slate-800" strokeWidth="1" />
        <path d={arc(84, 0, 1)} fill="none" className="stroke-slate-700" strokeWidth="6" />
        {zonesOf(cfg, scale).map(([a, b, tone], i) => (
          <path key={i} data-zone={tone} d={arc(84, a, b)} fill="none" className={tone === 'alarm' ? 'stroke-rose-500' : 'stroke-amber-500'} strokeWidth="6" />
        ))}
        {Array.from({ length: divisions * 4 + 1 }, (_, i) => {
          const major = i % 4 === 0;
          const [x1, y1] = polar(81, angleOf(i / (divisions * 4)));
          const [x2, y2] = polar(major ? 71 : 76, angleOf(i / (divisions * 4)));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={major ? 'stroke-slate-200' : 'stroke-slate-500'} strokeWidth={major ? 2 : 1} />;
        })}
        {scale && Array.from({ length: divisions + 1 }, (_, i) => {
          const [x, y] = polar(57, angleOf(i / divisions));
          return <text key={i} x={x} y={y + 4} textAnchor="middle" fontSize="12" className="fill-slate-300 font-mono">{shortTick(scale.min + ((scale.max - scale.min) * i) / divisions)}</text>;
        })}
        {peak !== null && (
          <path data-peak d="M 100 17 L 95 6 L 105 6 Z" transform={`rotate(${peak} 100 100)`} className="fill-slate-100" />
        )}
        {needle !== null && (
          <g data-needle transform={`rotate(${needle} 100 100)`} className={level === 'alarm' ? 'text-rose-400' : 'text-amber-400'}>
            <polygon points="97,104 99,24 101,24 103,104" fill="currentColor" />
            <rect x="98" y="100" width="4" height="18" fill="currentColor" />
          </g>
        )}
        <circle cx="100" cy="100" r="8" className="fill-slate-800 stroke-slate-500" strokeWidth="2" />
        <text x="100" y="178" textAnchor="middle" fontSize="26" fontWeight="700" className={`font-mono ${channel ? 'fill-slate-50' : 'fill-slate-400'}`}>
          {channel ? formatValue(channel.value) : '--'}
        </text>
        <text x="100" y="78" textAnchor="middle" fontSize="12" className="fill-slate-300 font-mono">{unit}</text>
      </svg>
      <span className={`max-w-full truncate text-xs font-bold uppercase tracking-widest ${TONE[level]}`}>{name}</span>
    </button>
  );
}

/** Horizontal bar gauge tile. */
export function BarGauge({ name, unit, channel, cfg = {}, selected, stale, onSelect }) {
  const scale = scaleOf(channel, cfg);
  const level = channel ? levelOf(channel.value, cfg) : 'ok';
  const pct = (v) => `${(fractionOf(v, scale) * 100).toFixed(1)}%`;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-gauge="bar"
      data-level={level}
      className={`min-w-0 px-3 py-2 text-left hover:bg-slate-900 ${selected ? 'bg-slate-900' : 'bg-slate-950'}`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className={`truncate text-xs font-bold uppercase tracking-widest ${TONE[level]}`}>{name}</span>
        <span className="font-mono text-xl font-bold tabular-nums text-slate-50">
          {channel ? formatValue(channel.value) : '--'} <span className="text-xs font-normal text-slate-300">{unit}</span>
        </span>
      </span>
      <span className={`relative mt-1 block h-3 overflow-hidden rounded-sm bg-slate-800 ${stale ? 'opacity-60' : ''}`}>
        {channel && scale && <span data-fill className={`absolute inset-y-0 left-0 ${level === 'alarm' ? 'bg-rose-400' : 'bg-amber-400'}`} style={{ width: pct(channel.value) }} />}
        {channel && scale && <span data-peak className="absolute inset-y-0 w-0.5 bg-slate-50" style={{ left: `calc(${pct(channel.max)} - 2px)` }} />}
      </span>
      <span className="relative block h-1">
        {zonesOf(cfg, scale).map(([a, b, tone], i) => (
          <span key={i} className={`absolute inset-y-0 ${tone === 'alarm' ? 'bg-rose-500' : 'bg-amber-600'}`} style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
        ))}
      </span>
      <span className="flex justify-between text-xs tabular-nums text-slate-400">
        <span>{scale ? formatValue(scale.min) : ''}</span>
        <span>{scale ? formatValue(scale.max) : ''}</span>
      </span>
    </button>
  );
}

/** Large numeric tile. */
export function NumberTile({ name, unit, channel, cfg = {}, selected, stale, onSelect }) {
  const level = channel ? levelOf(channel.value, cfg) : 'ok';
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-gauge="number"
      data-level={level}
      className={`min-w-0 px-3 py-2 text-left hover:bg-slate-900 ${selected ? 'bg-slate-900' : 'bg-slate-950'}`}
    >
      <span className={`block truncate text-xs font-bold uppercase tracking-widest ${TONE[level]}`}>{name}</span>
      <span className={`font-mono text-3xl font-bold tabular-nums ${level === 'alarm' ? 'text-rose-300' : 'text-slate-50'} ${stale ? 'opacity-60' : ''}`}>
        {channel ? formatValue(channel.value) : '--'}
      </span>
      <span className="ml-1 text-xs text-slate-300">{unit}</span>
      <span className="block text-xs tabular-nums text-slate-400">
        {channel ? `lo ${formatValue(channel.min)}  hi ${formatValue(channel.max)}` : 'lo --  hi --'}
      </span>
    </button>
  );
}

/** Artificial horizon bound to the `pitch` and `roll` channels (degrees). */
export function Horizon({ pitch, roll, stale }) {
  const p = pitch?.value;
  const r = roll?.value;
  const deg = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}°` : '--');
  return (
    <div data-testid="telemetry-horizon" className="flex min-w-0 flex-col items-center px-1 pb-1 pt-2">
      <svg viewBox="0 0 200 184" className={`w-full max-w-[240px] ${stale ? 'opacity-60' : ''}`} aria-hidden="true">
        <defs><clipPath id="telemetry-horizon-clip"><circle cx="100" cy="92" r="86" /></clipPath></defs>
        <g clipPath="url(#telemetry-horizon-clip)">
          <g transform={`rotate(${-(r || 0)} 100 92) translate(0 ${Math.max(-45, Math.min(45, p || 0)) * 1.8})`}>
            <rect x="-60" y="-120" width="320" height="212" className="fill-sky-800" />
            <rect x="-60" y="92" width="320" height="212" className="fill-orange-900" />
            <line x1="-60" y1="92" x2="260" y2="92" className="stroke-slate-50" strokeWidth="2" />
            {[-20, -10, 10, 20].map((d) => (
              <g key={d}>
                <line x1={d % 20 ? 84 : 72} x2={d % 20 ? 116 : 128} y1={92 - d * 1.8} y2={92 - d * 1.8} className="stroke-slate-100" strokeWidth="1.5" />
                <text x="134" y={96 - d * 1.8} fontSize="11" className="fill-slate-100 font-mono">{Math.abs(d)}</text>
              </g>
            ))}
          </g>
        </g>
        <circle cx="100" cy="92" r="88" fill="none" className="stroke-slate-700" strokeWidth="4" />
        <path d="M 58 92 H 84 L 100 102 L 116 92 H 142" fill="none" className="stroke-amber-300" strokeWidth="3" />
      </svg>
      <span className="text-xs font-bold uppercase tracking-widest text-slate-300">
        Pitch <span className="text-slate-50">{deg(p)}</span> · Roll <span className="text-slate-50">{deg(r)}</span>
      </span>
    </div>
  );
}

export function Sparkline({ history, className = 'h-6 w-28' }) {
  if (!history || history.length < 2) return <span className="text-slate-400">--</span>;
  const min = Math.min(...history);
  const span = Math.max(...history) - min || 1;
  const pts = history.map((v, i) => `${((i / (history.length - 1)) * 100).toFixed(2)},${(19 - ((v - min) / span) * 18).toFixed(2)}`).join(' ');
  return (
    <svg viewBox="0 0 100 20" className={`text-amber-300 ${className}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const LIMIT_LABELS = { min: 'Gauge minimum', max: 'Gauge maximum', alarmLow: 'Alarm below', warnLow: 'Warn below', warnHigh: 'Warn above', alarmHigh: 'Alarm above' };

/** A number field that leaves half-typed input ("-", "1.") alone. */
function NumberField({ value, onCommit, label, ariaLabel, placeholder }) {
  const [draft, setDraft] = React.useState(null);
  const shown = draft ?? (Number.isFinite(value) ? String(value) : '');
  return (
    <label className="min-w-0 text-xs text-slate-300">
      {label}
      <input
        inputMode="decimal"
        value={shown}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          if (text.trim() === '') onCommit(undefined);
          else if (Number.isFinite(Number(text))) onCommit(Number(text));
        }}
        onBlur={() => setDraft(null)}
        className={FIELD}
      />
    </label>
  );
}

/** Channel mapping editor: key to gauge, name, unit, range and thresholds. */
export function MappingEditor({ keys, selected, cfg, onSelect, onChange, onRemove, newKey, onNewKey, onAdd }) {
  return (
    <div data-testid="telemetry-mapping" className="flex min-w-0 flex-col gap-2 p-3">
      <h3 className={LABEL}>Channel mapping</h3>
      {selected ? (
        <>
          <label className="text-xs text-slate-300">
            Key
            <select value={selected} onChange={(e) => onSelect(e.target.value)} aria-label="Channel to edit" className={`${FIELD} font-bold`}>
              {keys.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Gauge type" className="grid grid-cols-4 gap-px overflow-hidden rounded border border-slate-700 bg-slate-700">
            {GAUGE_TYPES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={cfg.gauge === id} onClick={() => onChange({ gauge: cfg.gauge === id ? undefined : id })}
                className={`py-1 text-xs font-bold ${cfg.gauge === id ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-200 hover:bg-slate-800'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
            <label className="text-xs text-slate-300">Name
              <input value={cfg.label || ''} onChange={(e) => onChange({ label: e.target.value })} placeholder={selected} aria-label={`Name for ${selected}`} className={FIELD} />
            </label>
            <label className="text-xs text-slate-300">Unit
              <input value={cfg.unit || ''} onChange={(e) => onChange({ unit: e.target.value })} aria-label={`Unit for ${selected}`} className={FIELD} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {LIMIT_FIELDS.map((f) => (
              <NumberField key={`${selected}.${f}`} label={LIMIT_LABELS[f]} ariaLabel={`${LIMIT_LABELS[f]} for ${selected}`} placeholder={f === 'min' || f === 'max' ? 'auto' : 'off'} value={cfg[f]} onCommit={(v) => onChange({ [f]: v })} />
            ))}
          </div>
          <button type="button" onClick={onRemove} className="self-start text-xs text-slate-300 underline underline-offset-2 hover:text-slate-50">Clear this mapping</button>
        </>
      ) : (
        <p className="text-xs text-slate-300">Channels appear here when data arrives. You can also map a key before your firmware sends it.</p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); onAdd(); }} className="flex gap-1.5 border-t border-slate-800 pt-2">
        <input value={newKey} onChange={(e) => onNewKey(e.target.value)} placeholder="new key, e.g. rpm" aria-label="New channel key" className={FIELD} />
        <button type="submit" disabled={!newKey.trim()} className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 text-xs font-bold text-slate-100 hover:bg-slate-800 disabled:opacity-40">Map key</button>
      </form>
    </div>
  );
}
