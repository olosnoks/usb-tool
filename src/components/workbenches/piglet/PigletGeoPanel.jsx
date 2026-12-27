// Map + exports + histograms for a parsed WiGLE log (used by PigletFileBrowser's CSV viewer).
// Everything is drawn from the parsed rows; rows without a fix are never plotted.
import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Download } from 'lucide-react';
import {
  rowsToGeoJson, rowsToKml, mapPoints, strongestFixRows,
  channelHistogram, securityHistogram, typeHistogram
} from '../../../utils/pigletGeo';

const TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';

function save(name, text, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function popupEl(r) {
  const el = document.createElement('div');
  el.textContent = `${r.ssid || r.mac} | ${r.mac} | ${r.rssi ?? '?'} dBm`;   // textContent: SSIDs are untrusted
  return el;
}

function Histogram({ title, data, color }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 min-w-0">
      <div className="text-xs text-slate-400 mb-1">{title}</div>
      {data.length === 0 ? <div className="text-xs text-slate-400">no data</div> : (
        <div className="flex items-end gap-1 h-14" role="img" aria-label={title}>
          {data.map((d) => (
            <div key={d.key} className="flex-1 min-w-[10px] flex flex-col items-center justify-end h-full" title={`${d.key}: ${d.count}`}>
              <div className={`w-full rounded-t ${color}`} style={{ height: Math.max(4, Math.round((d.count / max) * 100)) + '%' }} />
              <span className="text-xs text-slate-400 mt-0.5 truncate max-w-full">{d.key}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PigletGeoPanel({ rows, name = 'warhog-log', tiles = true }) {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const { points, total, capped } = useMemo(() => mapPoints(rows), [rows]);
  const fixCount = useMemo(() => strongestFixRows(rows).length, [rows]);
  const hist = useMemo(() => ({ ch: channelHistogram(rows), sec: securityHistogram(rows), type: typeHistogram(rows) }), [rows]);
  const base = String(name).replace(/\.[^.]+$/, '') || 'warhog-log';
  const leafletOk = typeof window !== 'undefined' && L && typeof L.map === 'function';

  useEffect(() => {
    if (!leafletOk || !mapEl.current || mapRef.current) return undefined;
    try {
      const map = L.map(mapEl.current, { zoomControl: true, attributionControl: false, preferCanvas: true });
      if (tiles) L.tileLayer(TILE_URL, { maxZoom: 16 }).addTo(map);
      else L.control.scale({ imperial: false }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
    } catch (e) { console.warn('Piglet map init:', e); }
    return () => { if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; layerRef.current = null; } };
  }, [leafletOk, tiles]);

  useEffect(() => {
    const map = mapRef.current, layer = layerRef.current;
    if (!map || !layer) return;
    try {
      layer.clearLayers();
      const latlngs = [];
      for (const r of points) {
        const ll = [r.lat, r.lon];
        latlngs.push(ll);
        L.circleMarker(ll, { radius: 5, weight: 1, color: r.type === 'BLE' ? '#818cf8' : '#38bdf8', fillOpacity: 0.7 })
          .bindPopup(popupEl(r))
          .addTo(layer);
      }
      if (latlngs.length) map.fitBounds(latlngs, { padding: [20, 20], maxZoom: 16 });
      else map.setView([0, 0], 1);
    } catch (e) { console.warn('Piglet map draw:', e); }
  }, [points, tiles]);

  const btn = 'inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200';
  return (
    <div className="space-y-2" data-testid="piglet-geo-panel">
      <div className="grid grid-cols-1 @md:grid-cols-3 gap-2">
        <Histogram title="Wi-Fi channel" data={hist.ch} color="bg-orange-500" />
        <Histogram title="Wi-Fi security" data={hist.sec} color="bg-emerald-500" />
        <Histogram title="Wi-Fi vs BLE" data={hist.type} color="bg-sky-500" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={!fixCount} onClick={() => save(base + '.kml', rowsToKml(rows, base), 'application/vnd.google-earth.kml+xml')}>
          <Download className="w-3 h-3" /> Export KML
        </button>
        <button type="button" className={btn} disabled={!fixCount} onClick={() => save(base + '.geojson', JSON.stringify(rowsToGeoJson(rows), null, 2), 'application/geo+json')}>
          <Download className="w-3 h-3" /> Export GeoJSON
        </button>
        <span className="text-xs text-slate-400">
          {fixCount ? `${points.length.toLocaleString()} point${points.length === 1 ? '' : 's'} on the map` : 'No GPS fixes in this log'}
          {capped ? ` (strongest ${points.length.toLocaleString()} of ${total.toLocaleString()} shown; exports include all)` : ''}
        </span>
      </div>
      <div ref={mapEl} data-testid="piglet-map" className="w-full h-64 isolate rounded-lg border border-slate-800 bg-slate-950" />
    </div>
  );
}
