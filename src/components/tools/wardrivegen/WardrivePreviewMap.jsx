import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { rssiTier, sampleEvenly } from '../../../utils/wardriveArtExport';

/** 'blank' draws on a plain studio canvas and requests nothing from anyone. */
export const BASEMAPS = {
  blank: { name: 'Canvas' },
  dark: {
    name: 'Dark map',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 16,
    attribution: 'Tiles &copy; Esri',
  },
  standard: {
    name: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  },
  satellite: {
    name: 'Imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 19,
    attribution: 'Tiles &copy; Esri',
  },
};

export const MARKER_LIMIT = 1500;

const dot = (fill, label) => L.divIcon({
  className: '',
  html: `<div style="width:24px;height:24px;border-radius:50%;background:${fill};color:#0b0716;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:bold 12px monospace">${label}</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

/**
 * The live preview: Leaflet with one layer group per toggle. It only draws what
 * it is given; all generation happens in the workbench.
 */
export default function WardrivePreviewMap({
  aps, path, layers, palette, basemap, mode, origin, waypoints, fitKey, visible,
  onMapClick, onOriginMove, onWaypointMove, onSelect, apiRef,
}) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const groups = useRef({});
  const tiles = useRef(null);
  const handlers = useRef({});
  handlers.current = { onMapClick, onOriginMove, onWaypointMove, onSelect };
  const pathRef = useRef(path);
  pathRef.current = path;

  const fit = () => {
    const map = mapRef.current;
    const pts = pathRef.current;
    if (!map || !pts || pts.length < 2 || !boxRef.current?.clientWidth) return;
    try {
      map.fitBounds(L.latLngBounds(pts.map(([lon, lat]) => [lat, lon])), { padding: [28, 28], maxZoom: 16, animate: false });
    } catch { /* no layout yet */ }
  };
  if (apiRef) apiRef.current = { fit };

  useEffect(() => {
    let map;
    try {
      map = L.map(boxRef.current, { center: [origin.lat, origin.lon], zoom: 11, zoomSnap: 0.25, attributionControl: true });
      map.attributionControl.setPrefix(false);
      for (const name of ['heat', 'route', 'networks', 'labels', 'handles']) groups.current[name] = L.layerGroup().addTo(map);
      map.on('click', (e) => handlers.current.onMapClick?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))));
      mapRef.current = map;
    } catch (err) {
      console.warn('Map initialisation failed:', err);
    }
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => { mapRef.current?.invalidateSize(); fit(); })
      : null;
    observer?.observe(boxRef.current);
    return () => {
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tiles.current) { map.removeLayer(tiles.current); tiles.current = null; }
    const provider = BASEMAPS[basemap];
    if (provider?.url) {
      tiles.current = L.tileLayer(provider.url, { maxZoom: provider.maxZoom, attribution: provider.attribution }).addTo(map);
    }
  }, [basemap]);

  useEffect(() => {
    const g = groups.current;
    if (!g.route) return;
    g.route.clearLayers();
    if (layers.route && path.length > 1) {
      L.polyline(path.map(([lon, lat]) => [lat, lon]), { color: palette.route, weight: 2.5, opacity: 0.7, interactive: false }).addTo(g.route);
    }
  }, [path, layers.route, palette]);

  useEffect(() => {
    const g = groups.current;
    if (!g.networks) return;
    g.networks.clearLayers();
    g.heat.clearLayers();
    g.labels.clearLayers();
    const sample = sampleEvenly(aps, MARKER_LIMIT);
    if (layers.heat) {
      for (const ap of sample) {
        L.circleMarker([ap.lat, ap.lon], { radius: 13, stroke: false, fillColor: palette.heat, fillOpacity: 0.05, interactive: false }).addTo(g.heat);
      }
    }
    if (layers.networks) {
      for (const ap of sample) {
        L.circleMarker([ap.lat, ap.lon], { radius: 3, stroke: false, fillColor: palette[rssiTier(ap.rssi)], fillOpacity: 0.95, bubblingMouseEvents: false })
          .on('click', () => handlers.current.onSelect?.(ap))
          .addTo(g.networks);
      }
    }
    if (layers.labels) {
      for (const ap of sampleEvenly(sample, 12)) {
        // A text node: SSIDs built from typed text must never be parsed as HTML.
        const el = document.createElement('span');
        el.textContent = ap.ssid;
        L.tooltip({ permanent: true, direction: 'right', offset: [4, 0], opacity: 0.9 })
          .setLatLng([ap.lat, ap.lon]).setContent(el).addTo(g.labels);
      }
    }
  }, [aps, layers.networks, layers.heat, layers.labels, palette]);

  // Draggable origin (text / SVG) or numbered waypoints (route).
  useEffect(() => {
    const g = groups.current.handles;
    if (!g) return;
    g.clearLayers();
    const drag = (marker, done) => marker.on('dragend', (e) => {
      const { lat, lng } = e.target.getLatLng();
      done(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
    }).addTo(g);
    if (mode === 'route') {
      waypoints.forEach((w, i) => drag(
        L.marker([w.lat, w.lon], { icon: dot(palette.strong, i + 1), draggable: true, title: `Waypoint ${i + 1}` }),
        (lat, lon) => handlers.current.onWaypointMove?.(i, lat, lon),
      ));
    } else {
      drag(
        L.marker([origin.lat, origin.lon], { icon: dot(palette.strong, '+'), draggable: true, title: 'Origin: drag, or click the canvas' }),
        (lat, lon) => handlers.current.onOriginMove?.(lat, lon),
      );
    }
  }, [mode, origin.lat, origin.lon, waypoints, palette]);

  useEffect(() => { fit(); }, [fitKey, visible]);

  return (
    <div
      ref={boxRef}
      data-testid="wardrive-preview-map"
      className="absolute inset-0 z-0 !bg-transparent"
    />
  );
}
