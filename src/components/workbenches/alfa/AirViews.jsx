// Survey views of the Wi-Fi Monitor: channel-hop strip, network table,
// channel-occupancy chart, signal-over-time strip and beacon element list.
import React from 'react';
import { ChevronDown, ChevronRight, Star } from 'lucide-react';
import { DataTable } from '../../common/product';
import { apsPerChannel, bandOf, clockTime, decodeElement, occupancy, securityLabel, signalPercent, nextSort, capabilityText } from '../../../utils/alfaView';
import { calculateHaversineDistance } from '../../../utils/wardrivingExporter';

const SERIES = ['text-cyan-300', 'text-amber-300', 'text-emerald-300', 'text-violet-300', 'text-rose-300', 'text-sky-300', 'text-orange-300', 'text-pink-300'];

/** A stable colour per BSSID, so a network keeps it across charts. */
export const seriesColour = (id = '') => SERIES[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % SERIES.length];

const rssiTone = (rssi) => (rssi == null ? 'text-slate-400' : rssi > -60 ? 'text-emerald-300' : rssi > -75 ? 'text-amber-300' : 'text-rose-300');
const barTone = (rssi) => (rssi > -60 ? 'bg-emerald-400' : rssi > -75 ? 'bg-amber-400' : 'bg-rose-400');

export function SignalBar({ rssi }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span className={`w-9 text-right font-bold tabular-nums ${rssiTone(rssi)}`}>{rssi ?? '—'}</span>
      <span aria-hidden="true" className="h-2 w-16 overflow-hidden rounded-sm bg-slate-800">
        <span className={`block h-full ${barTone(rssi)}`} style={{ width: `${signalPercent(rssi)}%` }} />
      </span>
    </span>
  );
}

const Flag = ({ tone, title, children }) => (
  <span title={title} className={`rounded-sm border px-1 text-[10px] font-bold ${tone}`}>{children}</span>
);

/** One cell per channel: AP count and share of frames heard; click to tune. */
export function HopStrip({ channels, current, hopping, devices, channelStats, onTune }) {
  const counts = apsPerChannel(devices);
  const peak = Math.max(1, ...channels.map((c) => channelStats[c] || 0));
  return (
    <div role="group" aria-label="Channel strip" className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto">
      {channels.map((ch) => {
        const on = Number(current) === ch;
        const pkts = channelStats[ch] || 0;
        return (
          <button
            key={ch}
            type="button"
            disabled={hopping}
            aria-pressed={on}
            onClick={() => onTune(ch)}
            title={`Channel ${ch}: ${counts[ch] || 0} AP(s), ${pkts} frames${hopping ? ' (auto-hop is choosing the channel)' : '. Click to tune'}`}
            className={`flex w-12 shrink-0 flex-col items-center gap-0.5 rounded border px-1 py-1 ${on ? 'border-cyan-400 bg-cyan-500/20 text-slate-50' : 'border-slate-800 bg-slate-950 text-slate-300 enabled:hover:border-slate-600'}`}
          >
            <span className="text-sm font-bold leading-none tabular-nums">{ch}</span>
            <span className="leading-none text-slate-400">{counts[ch] ? `${counts[ch]} AP` : '·'}</span>
            <span aria-hidden="true" className="h-1 w-full overflow-hidden rounded-sm bg-slate-800">
              <span className="block h-full bg-cyan-400" style={{ width: `${(pkts / peak) * 100}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The network list. `rows` are AP records, with optional cluster header rows
 * ({ isCluster, id, name, count, devices }) and members flagged `member`.
 */
export function NetworkTable({
  rows, selectedKey, sortBy, onSort, onSelect, watchlist, onWatch, annotations, isNew,
  handshakes, clusters, onCluster, expanded, gps, showGps
}) {
  const head = (key, label) => {
    const [k, dir] = sortBy.split('-');
    return (
      <button type="button" onClick={() => onSort(nextSort(sortBy, key))} className={`uppercase tracking-wider ${k === key ? 'text-cyan-300' : 'hover:text-slate-50'}`}>
        {label}{k === key ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}
      </button>
    );
  };
  const cell = (render) => (row) => (row.isCluster ? null : render(row));
  const mono = 'whitespace-nowrap tabular-nums';

  const columns = [
    {
      key: 'watch', label: '★', width: 28,
      render: (row) => {
        if (row.isCluster) return expanded[row.id] ? <ChevronDown className="h-3.5 w-3.5 text-cyan-300" /> : <ChevronRight className="h-3.5 w-3.5 text-cyan-300" />;
        const on = watchlist.includes(row.bssid.toUpperCase());
        return (
          <button type="button" title={on ? 'Remove from Watchlist' : 'Add to Watchlist'} onClick={(e) => { e.stopPropagation(); onWatch(row.bssid); }}>
            <Star className={`h-3.5 w-3.5 ${on ? 'fill-amber-400 text-amber-400' : 'text-slate-400 hover:text-amber-300'}`} />
          </button>
        );
      }
    },
    {
      key: 'ssid', label: head('ssid', 'SSID'),
      render: (row) => {
        if (row.isCluster) return <span className="whitespace-nowrap font-bold text-slate-100">{row.name} <Flag tone="border-cyan-500/50 text-cyan-300">{row.count} BSSIDs</Flag></span>;
        const note = annotations[row.bssid.toUpperCase()];
        const hidden = row.ssid === '<Hidden SSID>' || row.ssid === '<Unknown>';
        const cluster = clusters.get(row.bssid);
        return (
          <span className={`flex items-center gap-1.5 whitespace-nowrap ${row.member ? 'pl-3' : ''}`}>
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full bg-current ${seriesColour(row.bssid)}`} style={note?.customColor ? { color: note.customColor } : undefined} />
            <span className={`max-w-[190px] truncate font-bold ${hidden ? 'italic text-slate-400' : 'text-slate-50'}`}>{row.ssid}</span>
            {note?.customLabel && <span className="max-w-[140px] truncate text-amber-300">“{note.customLabel}”</span>}
            {isNew(row) && <Flag tone="border-violet-500/50 text-violet-300" title="Not in the saved baseline">NEW</Flag>}
            {(row.isUnmasked || row.originalHidden) && !hidden && <Flag tone="border-amber-500/50 text-amber-300" title="Hidden SSID seen in correlated probe or association frames">Unmasked</Flag>}
            {row.isRogueSuspect && <Flag tone="border-rose-500/60 text-rose-300" title={row.rogueReason}>Rogue Suspect</Flag>}
            {cluster && !row.member && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onCluster(cluster.id); }} title={`${cluster.name}: show the grouped view`} className="rounded-sm border border-cyan-500/40 px-1 text-[10px] font-bold text-cyan-300">
                ×{cluster.count}
              </button>
            )}
          </span>
        );
      }
    },
    { key: 'rssi', label: head('rssi', 'Signal dBm'), render: (row) => <SignalBar rssi={row.rssi} /> },
    { key: 'ch', label: head('channel', 'Ch'), align: 'right', render: (row) => <span className={mono}>{row.channel ?? '—'}</span> },
    { key: 'band', label: 'Band', render: cell((row) => <span className={mono}>{bandOf(row.channel)}<span className="text-slate-400"> GHz</span></span>) },
    {
      key: 'sec', label: head('security', 'Security'),
      render: (row) => (
        <span className="flex items-center gap-1 whitespace-nowrap">
          <span className={row.security === 'Open' || row.security === 'WEP' ? 'font-bold text-amber-300' : 'text-slate-100'}>{securityLabel(row)}</span>
          {!row.isCluster && row.isWifi6 && <Flag tone="border-sky-500/50 text-sky-300" title="Wi-Fi 6 (802.11ax)">ax</Flag>}
          {!row.isCluster && (row.isMfpRequired || row.isMfpCapable || row.mfp) && <Flag tone="border-emerald-500/50 text-emerald-300" title={row.isMfpRequired || row.mfp === 'required' ? '802.11w MFP Required' : '802.11w MFP Supported'}>MFP</Flag>}
          {!row.isCluster && ['k', 'v', 'r'].filter((x) => row.roaming?.[x]).map((x) => <Flag key={x} tone="border-slate-600 text-slate-300" title={`802.11${x} roaming support`}>{x}</Flag>)}
          {!row.isCluster && (handshakes[row.bssid]?.isComplete || row.hasHandshake) && <Flag tone="border-emerald-500/50 text-emerald-300" title="WPA 4-way handshake seen">HS</Flag>}
        </span>
      )
    },
    { key: 'bssid', label: head('bssid', 'BSSID'), render: (row) => <span className={mono}>{row.bssid}</span> },
    { key: 'vendor', label: head('vendor', 'Vendor'), render: (row) => <span className="block max-w-[150px] truncate text-slate-300" title={row.vendor}>{row.vendor || '—'}</span> },
    { key: 'beacons', label: head('beacons', 'Beacons'), align: 'right', render: cell((row) => row.beaconCount ?? 0) },
    { key: 'packets', label: head('packets', 'Frames'), align: 'right', render: (row) => (row.isCluster ? row.devices.reduce((n, d) => n + (d.packetCount || 1), 0) : row.packetCount) },
    { key: 'first', label: head('first', 'First seen'), render: cell((row) => <span className={mono}>{clockTime(row.firstSeenTimestamp || row.firstSeen)}</span>) },
    { key: 'last', label: head('seen', 'Last seen'), render: cell((row) => <span className={mono}>{clockTime(row.lastSeenTimestamp || row.lastSeen)}</span>) },
    { key: 'snr', label: head('snr', 'SNR'), align: 'right', render: cell((row) => (row.snr ?? '—')) },
    { key: 'ip', label: 'IP address', render: cell((row) => <span className={mono}>{row.ipAddress || '—'}</span>) }
  ];
  if (showGps) {
    columns.push({
      key: 'dist', label: 'Distance', align: 'right',
      render: cell((row) => {
        const d = row.latitude != null && gps?.latitude != null ? calculateHaversineDistance(gps.latitude, gps.longitude, row.latitude, row.longitude) : null;
        return d == null ? '—' : `${d} m`;
      })
    });
  }

  return (
    <DataTable
      dense
      columns={columns}
      rows={rows}
      rowKey={(row) => (row.isCluster ? row.id : row.bssid)}
      selectedKey={selectedKey}
      onRowClick={onSelect}
      maxHeight="100%"
      empty="No network matches the search and filters."
    />
  );
}

/* ---------- channel occupancy ---------- */

const W = 420;
const H = 150;
const FLOOR = -100;
const TOP = -30;
const yOf = (rssi) => H - 18 - ((Math.max(FLOOR, Math.min(TOP, rssi)) - FLOOR) / (TOP - FLOOR)) * (H - 26);
const CH5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165];

/** inSSIDer-style humps: each AP spans its 20 MHz primary channel, height is its signal. */
export function ChannelOccupancy({ devices, band, selectedKey, onSelect }) {
  const aps = occupancy(devices, band);
  const ticks = band === '2.4' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] : CH5;
  const step = (W - 40) / (band === '2.4' ? 16 : CH5.length + 1);
  const xOf = (ch) => (band === '2.4' ? 32 + (ch + 1) * step : 32 + (Math.max(0, CH5.indexOf(ch)) + 1) * step);
  const half = band === '2.4' ? step * 2.2 : step * 0.55;
  return (
    <figure className="min-w-0">
      <figcaption className="flex justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
        <span>{band} GHz occupancy</span>
        <span className="text-slate-400">{aps.length} AP{aps.length === 1 ? '' : 's'}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${band} GHz channel occupancy`}>
        {[-40, -60, -80].map((db) => (
          <g key={db} className="text-slate-400">
            <line x1="30" x2={W} y1={yOf(db)} y2={yOf(db)} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 4" />
            <text x="0" y={yOf(db) + 4} fontSize="12" fill="currentColor">{db}</text>
          </g>
        ))}
        {ticks.map((ch, i) => (
          (band === '2.4' || i % 2 === 0) && <text key={ch} x={xOf(ch)} y={H - 3} fontSize="12" textAnchor="middle" fill="currentColor" className="text-slate-300">{ch}</text>
        ))}
        {aps.map((ap) => {
          const x = xOf(Number(ap.channel));
          const y = yOf(ap.rssi);
          const base = yOf(FLOOR);
          const on = ap.bssid === selectedKey;
          return (
            <g key={ap.bssid} className={`cursor-pointer ${seriesColour(ap.bssid)}`} onClick={() => onSelect(ap)}>
              <title>{`${ap.ssid} · channel ${ap.channel} · ${ap.rssi} dBm`}</title>
              <path d={`M${x - half} ${base} L${x - half * 0.7} ${y} L${x + half * 0.7} ${y} L${x + half} ${base}`} fill="currentColor" fillOpacity={on ? 0.35 : 0.08} stroke="currentColor" strokeWidth={on ? 2.5 : 1.2} />
              {(on || ap.rssi > -62) && <text x={Math.min(Math.max(x, 56), W - 56)} y={y - 3} fontSize="12" fontWeight="700" textAnchor="middle" fill="currentColor">{String(ap.ssid).slice(0, 18)}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/* ---------- signal over time ---------- */

export function SignalStrip({ node, label }) {
  const series = node?.signalSeries || [];
  const values = series.map((p) => p[1]);
  const span = series.length > 1 ? series[series.length - 1][0] - series[0][0] : 0;
  const x = (t) => 30 + ((t - series[0][0]) / (span || 1)) * (W - 34);
  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap justify-between gap-x-3 text-xs font-bold uppercase tracking-wider text-slate-300">
        <span className="truncate">Signal over time{label ? `: ${label}` : ''}</span>
        {values.length > 0 && <span className="text-slate-400 normal-case">min {Math.min(...values)} · max {Math.max(...values)} dBm · {Math.round(span / 1000)} s</span>}
      </figcaption>
      {series.length < 2 ? (
        <p className="py-6 text-center text-slate-400">{node ? 'Waiting for a second reading of this network.' : 'Select a network to plot its signal.'}</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Signal strength over time">
          {[-40, -60, -80].map((db) => (
            <g key={db} className="text-slate-400">
              <line x1="30" x2={W} y1={yOf(db)} y2={yOf(db)} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 4" />
              <text x="0" y={yOf(db) + 4} fontSize="12" fill="currentColor">{db}</text>
            </g>
          ))}
          <polyline className={seriesColour(node.bssid || node.clientMac)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" points={series.map(([t, v]) => `${x(t).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')} />
          <text x="30" y={H - 3} fontSize="12" fill="currentColor" className="text-slate-300">{clockTime(series[0][0])}</text>
          <text x={W} y={H - 3} fontSize="12" textAnchor="end" fill="currentColor" className="text-slate-300">{clockTime(series[series.length - 1][0])}</text>
        </svg>
      )}
    </figure>
  );
}

/* ---------- beacon elements ---------- */

export function BeaconElements({ ap }) {
  return (
    <div>
      <div className="font-bold uppercase tracking-wider text-slate-300">Beacon elements</div>
      {ap.elements?.length ? (
        <>
          <div className="mt-1 text-slate-300">Interval {ap.beaconInterval ?? '—'} TU · Capability {capabilityText(ap.capInfo)}</div>
          <ul className="mt-1 divide-y divide-slate-800 border-y border-slate-800">
            {ap.elements.map((raw, i) => {
              const e = decodeElement(raw);
              return (
                <li key={`${e.id}-${i}`}>
                  <details>
                    <summary className="flex cursor-pointer gap-2 py-1">
                      <span className="w-7 shrink-0 text-right tabular-nums text-slate-400">{e.id}</span>
                      <span className="min-w-0">
                        <span className="text-cyan-300">{e.name}</span>
                        <span className="block break-words text-slate-100">{e.value}</span>
                      </span>
                    </summary>
                    <div className="break-all pb-1 pl-9 text-slate-300">{e.hex || '(empty)'}</div>
                  </details>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-slate-400">No beacon or probe response heard from this network yet.</p>
      )}
    </div>
  );
}
