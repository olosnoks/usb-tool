import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Download, Pause, Play } from 'lucide-react';
import { DataTable, Toolbar, ToolbarButton } from '../../common/product';
import { CONSTELLATIONS, fixName, skyXY } from '../../../utils/wardriveGnss';
import { isValidFix } from '../../../utils/wardrivingExporter';

// Static class strings per constellation (Tailwind only emits what it can read).
export const SYSTEM_CLASS = {
  GPS: { fill: 'fill-emerald-400', stroke: 'stroke-emerald-400', bar: 'bg-emerald-400', hollow: 'border border-emerald-400 bg-emerald-400/20', text: 'text-emerald-300' },
  GLONASS: { fill: 'fill-rose-400', stroke: 'stroke-rose-400', bar: 'bg-rose-400', hollow: 'border border-rose-400 bg-rose-400/20', text: 'text-rose-300' },
  Galileo: { fill: 'fill-sky-400', stroke: 'stroke-sky-400', bar: 'bg-sky-400', hollow: 'border border-sky-400 bg-sky-400/20', text: 'text-sky-300' },
  BeiDou: { fill: 'fill-amber-400', stroke: 'stroke-amber-400', bar: 'bg-amber-400', hollow: 'border border-amber-400 bg-amber-400/20', text: 'text-amber-300' },
  QZSS: { fill: 'fill-violet-400', stroke: 'stroke-violet-400', bar: 'bg-violet-400', hollow: 'border border-violet-400 bg-violet-400/20', text: 'text-violet-300' },
  SBAS: { fill: 'fill-slate-300', stroke: 'stroke-slate-300', bar: 'bg-slate-300', hollow: 'border border-slate-300 bg-slate-300/20', text: 'text-slate-200' },
  Other: { fill: 'fill-pink-400', stroke: 'stroke-pink-400', bar: 'bg-pink-400', hollow: 'border border-pink-400 bg-pink-400/20', text: 'text-pink-300' }
};

const fmt = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : null);

function Cell({ label, value, unit, big }) {
  return (
    <div className="min-w-0 bg-slate-950 px-3 py-1.5">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">{label}</div>
      <div className={`truncate font-bold tabular-nums ${big ? 'text-2xl text-emerald-300' : 'text-lg text-slate-100'} ${value === null || value === '' ? '!text-slate-400' : ''}`}>
        {value === null || value === '' ? '--' : value}
        {unit && value !== null && value !== '' && <span className="ml-1 text-xs font-bold text-slate-400">{unit}</span>}
      </div>
    </div>
  );
}

/** The fix status header: fix-type lamp, position, motion, precision, time. */
export function FixStrip({ fix, sats, stale, onCopy, copied }) {
  const has = fix.valid && isValidFix(fix.lat, fix.lon);
  const lamps = [['NO FIX', !fix.valid], ['2D', fix.valid && fix.mode === 2], ['3D', fix.valid && fix.mode === 3], ['DGPS/RTK', fix.valid && /DGPS|RTK/.test(fix.quality)]];
  const inView = sats.length;
  const used = sats.filter((s) => s.used).length;
  return (
    <div className="flex shrink-0 flex-col gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800" data-testid="gnss-fix-strip">
      <div className="grid grid-cols-1 gap-px @md:grid-cols-3">
        <div className="flex min-w-0 flex-col justify-center gap-1 bg-slate-950 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {lamps.map(([name, on]) => (
              <span key={name} className="inline-flex items-center gap-1 text-xs font-bold text-slate-200">
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${on ? (name === 'NO FIX' ? 'bg-amber-400' : 'bg-emerald-400') : 'border border-slate-600'}`} />
                <span className={on ? '' : 'text-slate-400'}>{name}</span>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span className="truncate">{fix.quality ? `${fixName(fix)} · ${fix.quality}` : 'No position yet'}{stale && fix.quality ? ' · stale' : ''}</span>
            <button type="button" onClick={onCopy} disabled={!has} className="shrink-0 rounded border border-slate-700 px-2 py-0.5 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40">
              {copied ? 'Copied!' : 'Copy lat,lon'}
            </button>
          </div>
        </div>
        <Cell label="Latitude" big value={has ? `${Math.abs(fix.lat).toFixed(6)}° ${fix.lat < 0 ? 'S' : 'N'}` : null} />
        <Cell label="Longitude" big value={has ? `${Math.abs(fix.lon).toFixed(6)}° ${fix.lon < 0 ? 'W' : 'E'}` : null} />
      </div>
      <div className="grid grid-cols-4 gap-px @3xl:grid-cols-8">
        <Cell label="Altitude" value={fmt(fix.altitude, 1)} unit="m" />
        <Cell label="Speed" value={fmt(fix.speedKmh, 1)} unit="km/h" />
        <Cell label="Course" value={fmt(fix.heading, 0)} unit="°" />
        <Cell label="HDOP" value={fmt(fix.hdop, 1)} />
        <Cell label="PDOP" value={fmt(fix.pdop, 1)} />
        <Cell label="Accuracy" value={fmt(fix.accuracy, 1)} unit="m" />
        <Cell label="Sats used" value={inView ? `${used}/${inView}` : fix.satsUsed} />
        <Cell label="UTC" value={fix.time.replace(' UTC', '') || null} />
      </div>
    </div>
  );
}

export function SkyPlot({ sats }) {
  const R = 100;
  const placed = sats.filter((s) => s.el !== null && s.az !== null && s.el >= 0);
  return (
    <svg viewBox="-118 -118 236 236" className="mx-auto block h-64 w-full" role="img" aria-label={`Sky plot of ${placed.length} satellites`}>
      {[0, 30, 60].map((el) => (
        <circle key={el} r={((90 - el) / 90) * R} className="fill-none stroke-slate-700" strokeWidth="0.8" />
      ))}
      <path d={`M0 ${-R}V${R}M${-R} 0H${R}`} className="stroke-slate-800" strokeWidth="0.8" />
      {[['N', 0, -108], ['E', 109, 0], ['S', 0, 109], ['W', -109, 0]].map(([t, x, y]) => (
        <text key={t} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-slate-300 text-[11px] font-bold">{t}</text>
      ))}
      {placed.map((s) => {
        const { x, y } = skyXY(s.el, s.az, R);
        const c = SYSTEM_CLASS[s.system] || SYSTEM_CLASS.Other;
        return (
          <g key={s.id}>
            <title>{`${s.id} ${s.system}: elevation ${s.el}°, azimuth ${s.az}°, C/N0 ${s.snr ?? 'not tracked'}${s.used ? ', used in fix' : ''}`}</title>
            <circle cx={x} cy={y} r="8" className={`${s.used ? c.fill : 'fill-slate-950'} ${c.stroke}`} strokeWidth="1.5" />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className={`text-[7px] font-bold ${s.used ? 'fill-slate-950' : 'fill-slate-100'}`}>{s.id}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** C/N0 per satellite, grouped and coloured by constellation. Hollow = not used. */
export function SignalBars({ sats }) {
  const systems = [...new Set(sats.map((s) => s.system))];
  return (
    <div className="min-w-0" data-testid="gnss-signal-bars">
      <div className="flex h-36 items-end gap-px overflow-x-auto border-b border-slate-700">
        {sats.map((s) => {
          const c = SYSTEM_CLASS[s.system] || SYSTEM_CLASS.Other;
          return (
            <div key={s.id} className="flex h-full min-w-[20px] flex-1 flex-col items-center justify-end" title={`${s.id} ${s.system}: ${s.snr ?? 'no signal'} dB-Hz`}>
              <span className="text-[10px] font-bold tabular-nums text-slate-200">{s.snr ?? ''}</span>
              <span className={`w-full rounded-t-sm ${s.used ? c.bar : c.hollow}`} style={{ height: `${Math.min(100, ((s.snr ?? 1) / 55) * 100) * 0.8}%` }} />
            </div>
          );
        })}
      </div>
      <div className="flex gap-px overflow-hidden">
        {sats.map((s) => (
          <span key={s.id} className="min-w-[20px] flex-1 text-center text-[10px] font-bold text-slate-300 [writing-mode:vertical-rl] @3xl:[writing-mode:horizontal-tb]">{s.id}</span>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
        {systems.map((name) => (
          <span key={name} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${SYSTEM_CLASS[name]?.bar}`} />
            {CONSTELLATIONS[name]?.label} {sats.filter((s) => s.system === name).length}
          </span>
        ))}
        <span className="text-slate-400">solid: used in fix · C/N0 in dB-Hz</span>
      </div>
    </div>
  );
}

/** Offline radar view of the track around the current position. */
export function Radar({ track, position, heading, zoom }) {
  const centre = position || track[track.length - 1];
  const scale = 25000 * zoom;
  const pts = centre ? track.map((p) => `${(p.lon - centre.lon) * scale},${-(p.lat - centre.lat) * scale}`).join(' ') : '';
  return (
    <svg viewBox="-160 -160 320 320" className="h-full w-full bg-slate-950" role="img" aria-label="Radar view of the track">
      {[35, 70, 105, 140].map((r) => <circle key={r} r={r} className="fill-none stroke-slate-800" />)}
      <path d="M0 -160V160M-160 0H160" className="stroke-slate-800" />
      {[['N', 0, -148], ['S', 0, 150], ['W', -150, 0], ['E', 150, 0]].map(([t, x, y]) => (
        <text key={t} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-slate-300 text-[11px] font-bold">{t}</text>
      ))}
      {pts && <polyline points={pts} className="fill-none stroke-sky-400" strokeWidth="2" />}
      {position && <circle r="5" className="fill-emerald-400" />}
      {position && typeof heading === 'number' && <path d="M0 0V-26" className="stroke-amber-400" strokeWidth="2" transform={`rotate(${heading})`} />}
    </svg>
  );
}

/** Leaflet map of the track, the position and positioned networks. Tiles are opt-in. */
export function MapPane({ track, position, aps, tiles }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const tileLayer = useRef(null);
  const fitted = useRef(false);

  useEffect(() => {
    if (!el.current) return undefined;
    const m = L.map(el.current, { center: [0, 0], zoom: 2, attributionControl: true });
    m.attributionControl.setPrefix(false);
    L.control.scale({ imperial: false }).addTo(m);
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => m.invalidateSize()) : null;
    ro?.observe(el.current);
    return () => { ro?.disconnect(); m.remove(); map.current = null; fitted.current = false; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (tileLayer.current) { tileLayer.current.remove(); tileLayer.current = null; }
    if (tiles) {
      tileLayer.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
    }
  }, [tiles]);

  useEffect(() => {
    const m = map.current;
    if (!m || !layer.current) return;
    layer.current.clearLayers();
    const line = track.map((p) => [p.lat, p.lon]);
    if (line.length > 1) L.polyline(line, { className: '!stroke-sky-400', weight: 3 }).addTo(layer.current);
    const placed = aps.filter((a) => isValidFix(a.lat, a.lon)).slice(-1000);
    for (const a of placed) {
      L.circleMarker([a.lat, a.lon], { radius: 5, className: '!stroke-amber-400 !fill-amber-400', fillOpacity: 0.7, weight: 1 })
        .bindTooltip(`${a.ssid} (${a.rssi ?? '?'} dBm)`.replace(/&/g, '&amp;').replace(/</g, '&lt;'))
        .addTo(layer.current);
    }
    if (position) L.circleMarker([position.lat, position.lon], { radius: 7, className: '!stroke-slate-50 !fill-emerald-400', fillOpacity: 1, weight: 2 }).addTo(layer.current);
    const all = [...line, ...placed.map((a) => [a.lat, a.lon]), ...(position ? [[position.lat, position.lon]] : [])];
    if (!all.length) return;
    if (!fitted.current) {
      m.fitBounds(all, { padding: [28, 28], maxZoom: 17, animate: false });
      fitted.current = true;
    } else if (position && !m.getBounds().pad(-0.15).contains([position.lat, position.lon])) {
      m.fitBounds(all, { padding: [28, 28], maxZoom: 17, animate: false });
    }
  }, [track, position, aps]);

  return <div ref={el} className="h-full w-full !bg-slate-950 !font-mono" data-testid="gnss-map" />;
}

const rssiClass = (r) => (typeof r !== 'number' ? 'text-slate-400' : r >= -65 ? 'text-emerald-300' : r >= -78 ? 'text-amber-300' : 'text-rose-300');

export function NetworkTable({ aps, empty }) {
  const columns = [
    { key: 'rssi', label: 'Signal', render: (a) => <span className={`font-bold ${rssiClass(a.rssi)}`}>{typeof a.rssi === 'number' ? `${a.rssi} dBm` : '-'}</span> },
    { key: 'ssid', label: 'SSID', render: (a) => <span className="font-semibold text-slate-100">{a.ssid}</span> },
    { key: 'bssid', label: 'BSSID' },
    { key: 'channel', label: 'Ch', render: (a) => (a.deviceType === 'BLE' ? 'BLE' : a.channel ?? '-') },
    { key: 'auth', label: 'Security', render: (a) => a.auth || 'unknown' },
    { key: 'pos', label: 'Position', render: (a) => (isValidFix(a.lat, a.lon) ? `${a.lat.toFixed(5)}, ${a.lon.toFixed(5)}` : <span className="text-amber-300">no fix</span>) },
    { key: 'seenTime', label: 'First seen (UTC)', align: 'right', render: (a) => (a.firstSeenTimestamp ? new Date(a.firstSeenTimestamp).toISOString().slice(11, 19) : '-') }
  ];
  return <DataTable dense columns={columns} rows={aps.slice(-500).reverse()} rowKey="bssid" maxHeight={260} empty={empty} />;
}

const CHECK = { ok: ['OK', 'text-emerald-300'], bad: ['BAD', 'text-rose-300'], none: ['none', 'text-slate-400'] };

/** NMEA sentence console with checksum status. */
export function NmeaConsole({ lines, counts, onSave, saveBlocked }) {
  const [type, setType] = useState('all');
  const [filter, setFilter] = useState('');
  const [held, setHeld] = useState(null);
  const shown = held || lines;
  const types = [...new Set(lines.map((l) => l.type.slice(2)))].sort();
  const rows = shown.filter((l) => (type === 'all' || (type === 'bad' ? l.check === 'bad' : l.type.slice(2) === type))
    && (!filter || l.text.toLowerCase().includes(filter.toLowerCase()))).slice(-250).reverse();
  const field = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100';
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="gnss-nmea">
      <Toolbar>
        <ToolbarButton icon={held ? Play : Pause} label={held ? 'Resume' : 'Pause'} onClick={() => setHeld(held ? null : lines)} active={!!held} />
        <select aria-label="Sentence type" className={field} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All sentences</option>
          <option value="bad">Bad checksum only</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input aria-label="Filter sentences" className={`${field} w-48`} placeholder="Filter text" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <ToolbarButton icon={Download} label="Save .nmea" onClick={onSave} disabled={!lines.length || !!saveBlocked} title={saveBlocked || 'Save the buffered sentences'} />
        <span className="ml-auto text-xs text-slate-300">
          {counts.sentences} sentences · <span className={counts.bad ? 'font-bold text-rose-300' : ''}>{counts.bad} bad checksum</span>
        </span>
      </Toolbar>
      <DataTable
        dense
        maxHeight={430}
        empty="No NMEA sentences yet."
        rowKey="n"
        rows={rows}
        columns={[
          { key: 'n', label: '#', align: 'right', width: 60 },
          { key: 'type', label: 'Type', width: 80, render: (l) => <span className="font-bold text-emerald-300">{l.type}</span> },
          { key: 'check', label: 'Checksum', width: 90, render: (l) => <span className={`font-bold ${CHECK[l.check][1]}`}>{CHECK[l.check][0]}</span> },
          { key: 'text', label: 'Sentence', render: (l) => <span className="break-all">{l.text}</span> }
        ]}
      />
    </div>
  );
}
