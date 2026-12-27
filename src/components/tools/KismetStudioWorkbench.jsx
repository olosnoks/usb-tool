import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Play, Square, RefreshCw, Download, Copy, Check, Compass, FlaskConical } from 'lucide-react';
import { fetchKismetDevices, fetchKismetAlerts, fetchKismetStatus } from '../../utils/kismetClient';
import { proxiedFetch, describeNetworkError, isProxyEnabled } from '../../utils/netClient';
import ProxyConfig from './common/ProxyConfig';
import { DemoBanner } from '../common/DemoNotice';
import { DataTable } from '../common/product';
import { SAMPLE_KISMET_ALERTS, SAMPLE_KISMET_DEVICES } from '../../data/samples/packet-analyzerSample';
import { BAR, BTN, HEAD, INPUT, PANE, PRIMARY, tab } from './packetLab/ui';

// Common Alfa Network Adapter Hardware Profiles
const ALFA_PROFILES = [
  {
    id: 'awus036ach',
    name: 'Alfa AWUS036ACH',
    chipset: 'Realtek RTL8812AU',
    bands: 'Dual-Band 2.4 GHz & 5 GHz (802.11ac)',
    txPower: 'High Power (Up to 30 dBm / 1000 mW)',
    antennas: '2x 5dBi Dual-Band Dipole (RP-SMA)',
    driverLinux: 'rtl8812au-dkms (aircrack-ng repo)',
    monitorSupport: 'Monitor Mode + Frame Injection',
    desc: 'The industry-standard dual-band penetration testing card. Exceptional 5GHz ac packet capture.'
  },
  {
    id: 'awus1900',
    name: 'Alfa AWUS1900',
    chipset: 'Realtek RTL8814AU',
    bands: 'Dual-Band 2.4 GHz & 5 GHz (802.11ac 1900Mbps)',
    txPower: 'High Power (Quad Amplifier)',
    antennas: '4x 5dBi High-Gain Dual-Band Antennas',
    driverLinux: 'rtl8814au-dkms',
    monitorSupport: 'Monitor Mode + 4x4 MIMO Capture',
    desc: 'Quad-antenna monster with 4T4R MIMO. Ideal for congested corporate 5GHz high-density audits.'
  },
  {
    id: 'awus036nha',
    name: 'Alfa AWUS036NHA',
    chipset: 'Qualcomm Atheros AR9271',
    bands: '2.4 GHz (802.11b/g/n 150Mbps)',
    txPower: 'Standard High-Gain (28 dBm)',
    antennas: '1x 5dBi Dipole (RP-SMA)',
    driverLinux: 'ath9k_htc (Linux Kernel In-Tree)',
    monitorSupport: 'Flawless Monitor + Packet Injection',
    desc: 'Legendary rock-solid 2.4GHz injection stability. Plug-and-play with 100% open-source firmware.'
  },
  {
    id: 'awus036axm',
    name: 'Alfa AWUS036AXM / AXML',
    chipset: 'MediaTek MT7921AUN',
    bands: 'Tri-Band 2.4 GHz, 5 GHz & 6 GHz (Wi-Fi 6E 802.11ax)',
    txPower: 'High Efficiency Wi-Fi 6E',
    antennas: '2x Tri-Band High Gain Antennas',
    driverLinux: 'mt7921u (In-tree Linux 5.18+)',
    monitorSupport: '6GHz Monitor Mode + OFDMA Capture',
    desc: 'Next-gen Wi-Fi 6E capture card. Capable of sniffing uncrowded 6GHz spectrum with native kernel drivers.'
  },
  {
    id: 'awus036nh',
    name: 'Alfa AWUS036NH',
    chipset: 'Ralink RT3070',
    bands: '2.4 GHz (802.11b/g/n)',
    txPower: 'Ultra High Power (2000 mW)',
    antennas: '1x 5dBi High-Gain Dipole',
    driverLinux: 'rt2800usb (Kernel In-Tree)',
    monitorSupport: 'Monitor Mode + Long-Range Injection',
    desc: 'Classic long-range 2.4GHz powerhouse. High sensitivity for distant or rural wireless reconnaissance.'
  },
  {
    id: 'pau09',
    name: 'Panda Wireless PAU09',
    chipset: 'Ralink RT5572',
    bands: 'Dual-Band 2.4 GHz & 5 GHz (802.11a/b/g/n N600)',
    txPower: 'High Gain Dual-Band (300Mbps + 300Mbps)',
    antennas: '2x 5dBi Detachable Dual-Band Dipole (SMA)',
    driverLinux: 'rt2800usb (In-tree Linux Kernel)',
    monitorSupport: 'Dual-Band Monitor Mode + Packet Injection',
    desc: 'Plug-and-play N600 dual-band 2x2:2 audit adapter powered by Ralink RT5572 (VID 0x148F : PID 0x5572).'
  }
];

export default function KismetStudioWorkbench({ onLogMessage = () => {}, onStatus }) {
  const log = onLogMessage;
  const [serverUrl, setServerUrl] = useState('http://localhost:2501');
  const [apiKey, setApiKey] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [activeTab, setActiveTab] = useState('inventory'); // inventory, spectrum, alerts, hardware
  const [selectedAlfa, setSelectedAlfa] = useState(ALFA_PROFILES[0]);
  const [selectedOs, setSelectedOs] = useState('linux');
  const [copiedCmd, setCopiedCmd] = useState(false);
  // Empty until connected; a real server connection polls Kismet's REST API
  // (src/utils/kismetClient.js), reached directly or via the local cors-proxy.
  const [devices, setDevices] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [sample, setSample] = useState(false);
  const [connectError, setConnectError] = useState('');
  const [kismetError, setKismetError] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('ALL'); // ALL, AP, STA, 5G, 2.4G, WPA3, OPEN
  const [selectedDevice, setSelectedDevice] = useState(null);
  // packets/sec from the change in total device packets between polls (null until two samples).
  const [packetRate, setPacketRate] = useState(null);
  const [serverUptime, setServerUptime] = useState('--:--:--');
  const packetSampleRef = useRef(null); // { total, ts } from the previous poll

  const shownDevices = sample ? SAMPLE_KISMET_DEVICES : devices;
  const shownAlerts = sample ? SAMPLE_KISMET_ALERTS : alerts;

  const status = sample ? { state: 'busy', label: 'SAMPLE' }
    : isConnecting ? { state: 'busy', label: 'Connecting' }
      : isConnected ? (kismetError ? { state: 'error', label: 'Server error' } : { state: 'ready', label: 'Kismet connected' })
        : connectError ? { state: 'error', label: 'Not connected' } : { state: 'idle', label: 'No server' };
  useEffect(() => { onStatus?.(status); }, [status.state, status.label]); // eslint-disable-line react-hooks/exhaustive-deps

  // Command generator text based on selected Alfa & OS
  const launchCommands = useMemo(() => {
    const iface = 'wlan1';
    const monIface = 'wlan1mon';

    if (selectedOs === 'macos') {
      return `# macOS has no airmon-ng. With Kismet installed, try the built-in radio
# (support depends on the macOS version and hardware):
sudo kismet -c en0`;
    }
    if (selectedOs === 'docker') {
      return `# Launch official Kismet Docker container with Alfa adapter pass-through:
docker run -it --rm \\
  --net=host \\
  --privileged \\
  -v /dev/bus/usb:/dev/bus/usb \\
  -v /var/run/dbus:/var/run/dbus \\
  -v ~/.kismet:/root/.kismet \\
  kismet/kismet:latest \\
  kismet -c ${iface}:type=linuxwifi`;
    }

    if (selectedOs === 'wsl2') {
      return `# 1. In Windows PowerShell (Admin), attach the Alfa USB device to WSL2:
usbipd wsl list
usbipd wsl attach --busid <BUS_ID> -d <DISTRO_NAME>

# 2. Inside WSL2 Linux Terminal:
sudo apt update && sudo apt install -y kismet
sudo ip link set ${iface} down
sudo iw dev ${iface} set type monitor
sudo ip link set ${iface} up
kismet -c ${iface}:type=linuxwifi`;
    }

    return `# 1. Kill interfering background network managers:
sudo airmon-ng check kill

# 2. Put ${selectedAlfa.name} (${selectedAlfa.chipset}) into Monitor Mode:
sudo airmon-ng start ${iface}

# 3. Launch Kismet daemon binding to the Alfa monitor interface:
kismet -c ${monIface} --no-ncurses`;
  }, [selectedAlfa, selectedOs]);

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(launchCommands);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch {
      setConnectError('The browser blocked the clipboard. Select the commands and copy them by hand.');
    }
  };

  // Toggle server connection / demo mode
  const handleToggleConnect = async () => {
    if (isConnected) {
      setIsConnected(false);
      packetSampleRef.current = null;
      setPacketRate(null);
      return;
    }

    setIsConnecting(true);
    setConnectError('');
    // Real Kismet server: check status (and the login), then poll below.
    // Requests route through the local cors-proxy when one is configured, so an
    // https page can reach a Kismet server that doesn't send CORS headers.
    try {
      const st = await fetchKismetStatus(serverUrl, apiKey, { fetchImpl: proxiedFetch });
      setDevices([]);
      setAlerts([]);
      packetSampleRef.current = null;
      setPacketRate(null);
      setServerUptime(st.uptime || '--:--:--');
      setKismetError('');
      setLastUpdate(null);
      setIsConnected(true);
      log(`Kismet connected: ${serverUrl}${isProxyEnabled() ? ' (via cors-proxy)' : ''}${st.version ? ` · v${st.version}` : ''}`);
    } catch (err) {
      setConnectError(`${describeNetworkError(err)} Start Kismet with a source (for example: kismet -c wlan1mon). If this page is https and Kismet is not, run the cors-proxy Docker backend and set it as the proxy.`);
    } finally {
      setIsConnecting(false);
    }
  };

  // Live data from a real Kismet server, every 3 s while connected.
  useEffect(() => {
    if (!isConnected) return undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const [devs, alts, st] = await Promise.all([
          fetchKismetDevices(serverUrl, apiKey, { fetchImpl: proxiedFetch }),
          fetchKismetAlerts(serverUrl, apiKey, { fetchImpl: proxiedFetch }),
          fetchKismetStatus(serverUrl, apiKey, { fetchImpl: proxiedFetch })
        ]);
        if (stopped) return;
        setDevices(devs);
        setAlerts(alts);
        if (st.uptime) setServerUptime(st.uptime);
        // Real packets/sec: delta of total device packets over elapsed time.
        const totalPackets = devs.reduce((n, d) => n + (d.packets || 0), 0);
        const nowMs = Date.now();
        const prev = packetSampleRef.current;
        if (prev && nowMs > prev.ts && totalPackets >= prev.total) {
          setPacketRate(Math.round(((totalPackets - prev.total) * 1000) / (nowMs - prev.ts)));
        }
        packetSampleRef.current = { total: totalPackets, ts: nowMs };
        setKismetError('');
        setLastUpdate(new Date());
      } catch (err) {
        if (!stopped) setKismetError(describeNetworkError(err));
      }
    };
    poll();
    const iv = setInterval(poll, 3000);
    return () => { stopped = true; clearInterval(iv); };
  }, [isConnected, serverUrl, apiKey]);

  // Filtered devices
  const filteredDevices = useMemo(() => {
    return shownDevices.filter(d => {
      const q = searchQuery.toLowerCase();
      const matchQuery = !q ||
        d.ssid.toLowerCase().includes(q) ||
        d.bssid.toLowerCase().includes(q) ||
        d.manufacturer.toLowerCase().includes(q) ||
        d.crypto.toLowerCase().includes(q);

      if (!matchQuery) return false;

      if (filterType === 'AP') return d.type === 'AP';
      if (filterType === 'STA') return d.type === 'STA';
      if (filterType === '5G') return d.band === '5GHz';
      if (filterType === '2.4G') return d.band === '2.4GHz';
      if (filterType === 'WPA3') return d.crypto.includes('WPA3');
      if (filterType === 'OPEN') return d.crypto.toLowerCase().includes('open');

      return true;
    });
  }, [shownDevices, searchQuery, filterType]);

  // Channel congestion map data
  const channelData24 = useMemo(() => {
    const map = {};
    for (let c = 1; c <= 13; c++) map[c] = 0;
    shownDevices.filter(d => d.band === '2.4GHz').forEach(d => {
      if (map[d.channel] !== undefined) map[d.channel]++;
    });
    return map;
  }, [shownDevices]);

  const channelData5G = useMemo(() => {
    const channels = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 149, 153, 157, 161];
    const map = {};
    channels.forEach(c => map[c] = 0);
    shownDevices.filter(d => d.band === '5GHz').forEach(d => {
      if (map[d.channel] !== undefined) map[d.channel]++;
    });
    return map;
  }, [shownDevices]);

  // Export Kismet JSON
  const handleExportJson = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(shownDevices, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", sample ? 'kismet_sample_inventory.json' : `kismet_inventory_${Date.now()}.json`);
    dlAnchor.click();
  };

  // Export WiGLE CSV
  const handleExportWigleCsv = () => {
    let csv = "WigleWifi-1.4,appRelease=SkonsKismetStudio-1.0,model=Kismet,osVersion=Web,device=KismetREST\n";
    csv += "MAC,SSID,AuthMode,FirstSeen,Channel,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,Type\n";
    // WiGLE takes access points; FirstSeen is the device's real first-seen time
    // (Kismet first_time, else now); 0.0,0.0 means "no location" to WiGLE.
    const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const stamp = (sec) => new Date((sec || Date.now() / 1000) * 1000).toISOString().replace('T', ' ').slice(0, 19);
    devices.filter(d => d.type === 'AP').forEach(d => {
      csv += [d.bssid, q(d.ssid), `[${d.crypto}]`, stamp(d.firstSeenTs), d.channel, d.signal ?? '', '0.0', '0.0', 0, 10, 'WIFI'].join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", url);
    dlAnchor.setAttribute("download", `kismet_wigle_${Date.now()}.csv`);
    dlAnchor.click();
  };

  const exportsOff = !shownDevices.length;
  const sel = selectedDevice;
  const channelBars = (data, clean) => (
    <div className="flex h-36 items-end gap-1 overflow-x-auto rounded-md border border-slate-800 bg-slate-950 p-2">
      {Object.entries(data).map(([ch, count]) => {
        const peak = Math.max(1, ...Object.values(data));
        const marked = clean.includes(Number(ch));
        return (
          <div key={ch} className="flex h-full min-w-[1.6rem] flex-1 flex-col items-center justify-end gap-0.5">
            <span className="text-xs font-bold text-slate-100">{count || ''}</span>
            <div className={`w-full rounded-t ${count ? (marked ? 'bg-cyan-400' : 'bg-indigo-400') : 'bg-slate-700'}`} style={{ height: count ? `${(count / peak) * 70}%` : '2px' }} />
            <span className={`text-xs ${marked ? 'font-bold text-cyan-300' : 'text-slate-300'}`}>{ch}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-2 @md:min-h-0 @md:flex-1">
      <div className={`${PANE} shrink-0 gap-2 p-2`}>
        <details>
          <summary className="cursor-pointer text-slate-300 hover:text-slate-50">Proxy settings (needed when this page is https or Kismet sends no CORS headers)</summary>
          <div className="mt-2"><ProxyConfig onLogMessage={log} backend="cors-proxy" /></div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Kismet server URL" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://localhost:2501" disabled={isConnected} className={`${INPUT} w-56`} />
          <input aria-label="Kismet API key or user:password" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API key or user:password" disabled={isConnected} className={`${INPUT} w-52`} />
          <button type="button" className={isConnected ? BTN : PRIMARY} disabled={isConnecting || sample} title={sample ? 'Leave the sample to connect to a server' : undefined} onClick={handleToggleConnect}>
            {isConnecting ? <><RefreshCw className="h-3.5 w-3.5 animate-spin" />Connecting</> : isConnected ? <><Square className="h-3.5 w-3.5" />Disconnect</> : <><Play className="h-3.5 w-3.5" />Connect Kismet</>}
          </button>
          <button type="button" className={BTN} disabled={isConnected} title={isConnected ? 'Disconnect to view the sample' : undefined} onClick={() => { setSample(!sample); setSelectedDevice(null); setConnectError(''); }}>
            <FlaskConical className="h-3.5 w-3.5 text-amber-300" />{sample ? 'Leave sample' : 'Load sample survey'}
          </button>
          <span className="ml-auto flex flex-wrap gap-1">
            <button type="button" className={BTN} disabled={exportsOff || sample} title={sample ? 'Sample data is not exported as a WiGLE survey' : 'Export access points as WiGLE CSV (no location)'} onClick={handleExportWigleCsv}><Compass className="h-3.5 w-3.5" />WiGLE CSV</button>
            <button type="button" className={BTN} disabled={exportsOff} title="Export the device list as JSON" onClick={handleExportJson}><Download className="h-3.5 w-3.5" />Kismet JSON</button>
          </span>
        </div>
        {sample && <DemoBanner className="!py-1 [&_b]:mr-2 [&_b]:inline [&_span]:inline">Example devices with locally administered addresses. No Kismet server and no radio is involved.</DemoBanner>}
        {connectError && <p role="alert" className="rounded-md border border-rose-500/50 bg-rose-500/10 px-2 py-1 text-rose-200">{connectError}</p>}
        {isConnected && (
          <p role="note" className={`rounded-md border px-2 py-1 ${kismetError ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-sky-500/40 bg-sky-500/10 text-sky-200'}`}>
            {kismetError
              ? `Kismet at ${serverUrl}: ${kismetError}`
              : `Live from Kismet at ${serverUrl}: ${devices.length} device${devices.length === 1 ? '' : 's'} seen in the last 10 minutes, ${alerts.length} alert${alerts.length === 1 ? '' : 's'}${lastUpdate ? ` · updated ${lastUpdate.toLocaleTimeString()}` : ' · loading…'}.`}
          </p>
        )}
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-slate-300">
          {[
            ['Devices', shownDevices.length], ['Access points', shownDevices.filter((d) => d.type === 'AP').length], ['Stations', shownDevices.filter((d) => d.type === 'STA').length],
            ['Alerts', shownAlerts.length], ['Packets/s', isConnected && packetRate !== null ? packetRate.toLocaleString() : '--'], ['Uptime', isConnected ? serverUptime : '--:--:--'],
          ].map(([k, v]) => <div key={k} className="flex items-baseline gap-1.5"><dt>{k}</dt><dd className="text-sm font-bold text-slate-50">{v}</dd></div>)}
        </dl>
      </div>

      <section className={`${PANE} min-h-[20rem] @md:flex-1`}>
        <div className={BAR} role="tablist" aria-label="Kismet views">
          {[['inventory', `Devices (${shownDevices.length})`], ['spectrum', 'Channels'], ['alerts', `Alerts (${shownAlerts.length})`], ['hardware', 'Adapter setup']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={activeTab === id} className={tab(activeTab === id)} onClick={() => setActiveTab(id)}>{label}</button>
          ))}
          {activeTab === 'inventory' && (
            <span className="ml-auto flex flex-wrap items-center gap-1">
              <input aria-label="Search devices" placeholder="Search SSID, BSSID, vendor, crypto" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={`${INPUT} w-60`} />
              {['ALL', 'AP', 'STA', '5G', '2.4G', 'WPA3', 'OPEN'].map((type) => (
                <button key={type} type="button" aria-pressed={filterType === type} className={tab(filterType === type)} onClick={() => setFilterType(type)}>{type}</button>
              ))}
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {activeTab === 'inventory' && (
            <DataTable
              dense rows={filteredDevices} rowKey="bssid" selectedKey={sel?.bssid} onRowClick={setSelectedDevice}
              empty={shownDevices.length ? 'No device matches' : 'No devices. Connect to a Kismet server, or load the sample survey.'}
              columns={[
                { key: 'ssid', label: 'Network / SSID', render: (d) => d.ssid || '(none)' },
                { key: 'bssid', label: 'BSSID / MAC', render: (d) => <span className="whitespace-nowrap">{d.bssid}</span> },
                { key: 'manufacturer', label: 'Vendor' },
                { key: 'type', label: 'Type' },
                { key: 'channel', label: 'Ch', align: 'right', render: (d) => d.channel || '-' },
                { key: 'signal', label: 'dBm', align: 'right', render: (d) => <span className={d.signal >= -60 ? 'text-emerald-300' : d.signal >= -75 ? 'text-amber-300' : 'text-rose-300'}>{d.signal ?? '--'}</span> },
                { key: 'crypto', label: 'Crypto' },
                { key: 'clients', label: 'Clients', align: 'right' },
                { key: 'packets', label: 'Packets', align: 'right', render: (d) => d.packets.toLocaleString() },
                { key: 'lastSeen', label: 'Last seen', align: 'right' },
              ]}
            />
          )}
          {activeTab === 'spectrum' && (
            <div className="space-y-3 p-2">
              <h3 className={HEAD}>2.4 GHz: devices per channel</h3>
              <p className="text-slate-300">Channels 1, 6 and 11 (marked) do not overlap each other.</p>
              {channelBars(channelData24, [1, 6, 11])}
              <h3 className={HEAD}>5 GHz: devices per channel</h3>
              {channelBars(channelData5G, [])}
            </div>
          )}
          {activeTab === 'alerts' && (
            <DataTable
              dense rows={shownAlerts} rowKey="id" empty="No alerts from Kismet"
              columns={[
                { key: 'severity', label: 'Severity', render: (a) => <span className={`font-bold ${a.severity === 'CRITICAL' ? 'text-rose-300' : a.severity === 'WARN' ? 'text-amber-300' : 'text-sky-300'}`}>{a.severity}</span> },
                { key: 'type', label: 'Alert' },
                { key: 'target', label: 'Addresses' },
                { key: 'channel', label: 'Ch', align: 'right' },
                { key: 'desc', label: 'Kismet says' },
                { key: 'time', label: 'When', align: 'right' },
              ]}
            />
          )}
          {activeTab === 'hardware' && (
            <div className="space-y-2 p-2">
              <label className="flex flex-wrap items-center gap-2 text-slate-300">
                Setup notes for
                <select aria-label="Adapter model" value={selectedAlfa.id} onChange={(e) => setSelectedAlfa(ALFA_PROFILES.find((c) => c.id === e.target.value))} className={INPUT}>
                  {ALFA_PROFILES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <span>(reference only, no adapter is detected)</span>
              </label>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
                {[['Chipset', selectedAlfa.chipset], ['Bands', selectedAlfa.bands], ['Power', selectedAlfa.txPower], ['Antennas', selectedAlfa.antennas], ['Linux driver', selectedAlfa.driverLinux], ['Modes', selectedAlfa.monitorSupport], ['Notes', selectedAlfa.desc]].map(([k, v]) => (
                  <React.Fragment key={k}><dt className="text-slate-300">{k}</dt><dd className="text-slate-100">{v}</dd></React.Fragment>
                ))}
              </dl>
              <div className="flex flex-wrap items-center gap-1">
                <span className={HEAD}>Host commands</span>
                {['linux', 'wsl2', 'docker', 'macos'].map((os) => (
                  <button key={os} type="button" aria-pressed={selectedOs === os} className={tab(selectedOs === os)} onClick={() => setSelectedOs(os)}>{os}</button>
                ))}
                <button type="button" className={`${BTN} ml-auto`} onClick={handleCopyCommand}>
                  {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}{copiedCmd ? 'Copied' : 'Copy script'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-md border border-slate-800 bg-slate-950 p-3 leading-5 text-emerald-300">{launchCommands}</pre>
            </div>
          )}
        </div>
        {activeTab === 'inventory' && sel && (
          <div className="shrink-0 border-t border-slate-700 bg-slate-900/70 p-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-50">{sel.ssid || '(no name)'} · {sel.bssid}</h3>
              <button type="button" className={`${BTN} ml-auto`} onClick={() => setSelectedDevice(null)}>Close</button>
            </div>
            <p className="text-slate-300">{sel.manufacturer} · {sel.frequency} (channel {sel.channel}) · {sel.crypto} · {sel.signal ?? '--'} dBm ({sel.signalQuality}%)</p>
            {sel.clientList?.length > 0 && <p className="break-all text-slate-100">Associated stations ({sel.clientList.length}): {sel.clientList.join(', ')}</p>}
          </div>
        )}
      </section>
    </div>
  );
}
