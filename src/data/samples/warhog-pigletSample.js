// Sample device for the Warhog & Piglet suite. Everything here is made up: the
// SSIDs are fictional, the MACs are locally administered, and the coordinates
// are in the open South Pacific. The sample client answers reads from memory
// and refuses anything that would write to, or control, a real board.

export const SAMPLE_HELLO = 'HELLO fw=0.0-sample model=s3 proto=1';
export const SAMPLE_REASON = 'Off in sample mode: there is no board to talk to.';

const HEADER = 'MAC,SSID,AuthMode,FirstSeen,Channel,Frequency,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,RCOIs,MfgrId,Type';
const PRE = 'WigleWifi-1.6,appRelease=sample,model=sample,release=1,device=sample-core,display=,board=,brand=';
const ORIGIN = { lat: -48.87, lon: -123.39 };

const NAMES = [
  'DEMO-Lighthouse', 'DEMO-Kraken-Guest', 'DEMO-Albatross', 'DEMO-Tidepool', 'DEMO-Sextant', 'DEMO-Bilge',
  '', 'DEMO-Narwhal-5G', 'DEMO-Barnacle', 'DEMO-Foghorn', 'DEMO-Kelp', 'DEMO-Driftwood', 'DEMO-Compass',
  'DEMO-Gull-Cam', 'DEMO-Anchorage', 'DEMO-Periscope', 'DEMO-Mooring', 'DEMO-Coral', 'DEMO-Buoy-7', 'DEMO-Galley'
];
const AUTH = ['[WPA2-PSK-CCMP][ESS]', '[WPA2-PSK-CCMP][ESS]', '[WPA3-SAE-CCMP][ESS]', '[ESS]', '[WPA2-PSK-CCMP][ESS]', '[WPA-PSK-TKIP][ESS]', '[WEP][ESS]'];
const CH = [1, 6, 11, 6, 1, 36, 11, 44, 3, 149];

const pad = (n) => String(n).padStart(2, '0');
const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const freqOf = (ch) => (ch > 14 ? 5000 + ch * 5 : 2407 + ch * 5);

// A deterministic walk: one sighting every `step` seconds along a gentle curve.
function sampleLog({ day, hour, count, step, offset }) {
  const lines = [PRE, HEADER];
  for (let i = 0; i < count; i++) {
    const n = offset + i;
    const t = i * step;
    const lat = (ORIGIN.lat + 0.00022 * i + 0.0012 * Math.sin(n / 6)).toFixed(6);
    const lon = (ORIGIN.lon + 0.00034 * i + 0.0015 * Math.cos(n / 9)).toFixed(6);
    const ble = n % 8 === 5;
    const ch = ble ? 0 : CH[n % CH.length];
    const name = ble ? (n % 16 === 5 ? 'DEMO-Tag' : '') : NAMES[n % NAMES.length];
    const seen = `${day} ${pad(hour + Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
    lines.push([
      `02:00:5A:${hex(n >> 8)}:${hex(n & 255)}:${hex((n * 37) % 256)}`, name,
      ble ? '' : AUTH[n % AUTH.length], seen, ch, ble ? '' : freqOf(ch), -(42 + ((n * 13) % 47)),
      lat, lon, 0, 5, '', '', ble ? 'BLE' : 'WIFI'
    ].join(','));
  }
  return lines.join('\n') + '\n';
}

export const SAMPLE_LOGS = {
  '/wardriving/sample-outbound.wigle.csv': sampleLog({ day: '2030-01-05', hour: 9, count: 64, step: 21, offset: 0 }),
  '/wardriving/sample-return.wigle.csv': sampleLog({ day: '2030-01-05', hour: 11, count: 40, step: 17, offset: 48 })
};

export const SAMPLE_CONFIG = [
  '# wardriver.cfg (sample)',
  'deviceName=Sample-Core',
  'board=s3',
  'scanMode=aggressive',
  'speedUnits=kmh',
  'scan24=true',
  'scan5=false',
  'bluetoothScan=true',
  'gpsBaud=9600',
  'homeSsid=DEMO-Harbour',
  'homePsk=sample-password',
  'wardriverSsid=WarHog-WARDRIVE',
  'wardriverPsk=sample-password',
  'wigleBasicToken=',
  'wdgwarsApiKey=',
  'wardriftApiKey=',
  'meshModeOnBoot=core',
  'blePersonality=wardrivego',
  'blePhoneSolo=true',
  'uploadOnNetworkSeen=true',
  'autoStartAfterUpload=false',
  'rotateScreen180=false',
  ''
].join('\n');

export const SAMPLE_FILES = {
  ...SAMPLE_LOGS,
  '/wardriver.cfg': SAMPLE_CONFIG,
  '/notes.txt': 'Sample SD card. Nothing on it came from a real board.\n'
};

export const SAMPLE_STAT = {
  sdOk: true, toolSession: false, scanningEnabled: true, allowScan: true, wifiConnected: false, apActive: false,
  homeSsidSet: true, gpsFix: true, found2g: 87, found5g: 9, has5g: false, c5Connected: true,
  logFile: '/wardriving/sample-return.wigle.csv', uptimeMs: 4_215_000
};

export const SAMPLE_TELEMETRY = [
  '[SYS] cpu=240 heap=184000/320000 min=121000 psram=7900000/8388608 sd=212/30408MB up=4215',
  '[CORE-ISO] SD store q: depth=1 drops=0 | rx_drop txt=0 req=0 txtq_max=1 | rt_us max=1840 gt5ms=0 | loop_us max=96000 gt5ms=12 | nodes=2 | heap=184000 heap_min=121000',
  '[NODES] n=2 | 0:A1F0 hb=900ms rx=214 g1 | 1:B27C hb=2400ms rx=188 g1 |',
  '[CORE] cfg -> A1F0: channels=1,6,11;dwell=70;plan=1:70,6:70,11:70',
  '[CORE] cfg -> B27C: channels=36,44,149;dwell=90;plan=36:90,44:90,149:90'
];

export const SAMPLE_CONSOLE = ['[BUILD] sample firmware 0.0-sample', '[SD] 30408 MB total, 212 MB used', '[GPS] LOCKED', ...SAMPLE_TELEMETRY];

const enc = new TextEncoder();
const refuse = () => Promise.reject(new Error(SAMPLE_REASON));

/** The read side of PigletToolkitClient, answered from SAMPLE_FILES. */
export function createSampleClient() {
  const file = async (path) => {
    if (!(path in SAMPLE_FILES)) throw new Error('open');
    return enc.encode(SAMPLE_FILES[path]);
  };
  return {
    connected: true,
    isIdle: () => true,
    async ls(dir) {
      const prefix = dir === '/' ? '/' : dir + '/';
      const files = [], dirs = new Set();
      for (const [path, text] of Object.entries(SAMPLE_FILES)) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        if (rest.includes('/')) dirs.add(prefix + rest.split('/')[0]);
        else files.push({ path, size: enc.encode(text).length });
      }
      return { files, dirs: [...dirs] };
    },
    get: file,
    getRetry: file,
    cfgGet: () => file('/wardriver.cfg'),
    stat: async () => ({ ...SAMPLE_STAT }),
    onLine(fn) {
      const t = setTimeout(() => SAMPLE_TELEMETRY.forEach(fn), 0);
      return () => clearTimeout(t);
    },
    onFrameLine: () => () => {},
    put: refuse, cfgPut: refuse, rm: refuse, writeLine: refuse, meshIdent: refuse, meshGroup: refuse,
    screenOn: refuse, screenOff: refuse, screenPing: refuse, screenKey: refuse, touch: refuse,
    disconnect: async () => {}
  };
}
