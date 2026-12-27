// Sample Flipper Zero for the Flipper Zero Suite: invented device details, a
// made-up SD card and a hand-drawn screen frame. Nothing here came from a real
// device; names, numbers and timings are placeholders.

const enc = new TextEncoder();
const lines = (...l) => enc.encode(`${l.join('\n')}\n`);

const GiB = 1024n * 1024n * 1024n;

export const SAMPLE_PROPERTIES = {
  hardware_model: 'Flipper Zero',
  hardware_name: 'Sample',
  hardware_target: '7',
  hardware_ver: '12',
  hardware_uid: '0000000000000000',
  firmware_version: '0.0.0-sample',
  firmware_branch: 'sample',
  firmware_commit: '00000000',
  firmware_build_date: '01-01-2026',
  radio_alive: 'true',
  radio_ble_mac: '000000000000',
  charge_level: '87',
  charge_state: 'discharging',
  battery_voltage: '4046',
  battery_current: '-58',
  battery_temp: '27',
  battery_health: '100',
};

export const SAMPLE_STATE = {
  isConnected: false,
  deviceName: 'Sample',
  hardwareModel: 'Flipper Zero',
  hardwareColor: 'White',
  hardwareVer: 'v12',
  firmwareVersion: '0.0.0-sample',
  firmwareBranch: 'sample',
  firmwareCommit: '00000000',
  firmwareBuildDate: '01-01-2026',
  radioAlive: true,
  batteryPercent: 87,
  batteryVoltageMv: 4046,
  batteryCurrentMa: -58,
  batteryTempC: 27,
  batteryHealth: 100,
  chargeState: 'discharging',
  sdMounted: true,
  sdTotalBytes: 32n * GiB,
  sdFreeBytes: 27n * GiB,
  intTotalBytes: 196608n,
  intFreeBytes: 131072n,
  properties: SAMPLE_PROPERTIES,
};

const FILES = {
  '/ext/Manifest': lines('V:0', 'T:0'),
  '/ext/readme.txt': lines('This is a made-up SD card for the sample device.', 'Nothing on it came from a real Flipper.'),
  '/ext/subghz/sample_doorbell.sub': lines(
    'Filetype: Flipper SubGhz RAW File',
    'Version: 1',
    'Frequency: 433920000',
    'Preset: FuriHalSubGhzPresetOok650Async',
    'Protocol: RAW',
    `RAW_Data: ${'400 -400 800 -400 400 -800 400 -400 800 -800 400 -400 400 -400 800 -2400 '.repeat(4).trim()}`,
  ),
  '/ext/nfc/sample_card.nfc': lines(
    'Filetype: Flipper NFC device',
    'Version: 4',
    '# Placeholder values only',
    'Device type: NTAG213',
    'UID: 04 00 00 00 00 00 00',
    'ATQA: 00 44',
    'SAK: 00',
    'Pages total: 45',
    'Page 0: 04 00 00 8C',
    'Page 1: 00 00 00 00',
    'Page 2: 00 48 00 00',
    'Page 3: E1 10 12 00',
    'Page 4: 03 00 FE 00',
  ),
  '/ext/lfrfid/sample_tag.rfid': lines('Filetype: Flipper RFID key', 'Version: 1', 'Key type: EM4100', 'Data: 00 00 00 00 01'),
  '/ext/infrared/sample_remote.ir': lines(
    'Filetype: IR signals file',
    'Version: 1',
    '#',
    'name: Power',
    'type: parsed',
    'protocol: NEC',
    'address: 00 00 00 00',
    'command: 01 00 00 00',
    '#',
    'name: Vol_up',
    'type: parsed',
    'protocol: NEC',
    'address: 00 00 00 00',
    'command: 02 00 00 00',
    '#',
    'name: Vol_dn',
    'type: raw',
    'frequency: 38000',
    'duty_cycle: 0.330000',
    'data: 9000 4500 560 560 560 1690 560 560',
  ),
  '/ext/ibutton/sample_key.ibtn': lines('Filetype: Flipper iButton key', 'Version: 2', 'Protocol: DS1990', 'Rom Data: 01 00 00 00 00 00 00 00'),
  '/ext/badusb/sample_hello.txt': lines('REM Sample script: types one harmless line', 'DELAY 500', 'STRING Hello from the sample card', 'ENTER'),
  '/ext/apps/Tools/sample_app.fap': Uint8Array.from({ length: 640 }, (_, i) => (i < 4 ? [0x7f, 0x45, 0x4c, 0x46][i] : (i * 37 + 11) % 256)),
  '/int/.region_data': Uint8Array.from([0x0a, 0x02, 0x00, 0x00]),
};

const DIRS = ['/ext', '/ext/apps', '/ext/apps/Tools', '/ext/badusb', '/ext/ibutton', '/ext/infrared', '/ext/lfrfid', '/ext/nfc', '/ext/subghz', '/int'];

export function sampleList(dir) {
  if (!DIRS.includes(dir)) throw new Error(`No folder ${dir} on the sample card`);
  const inside = (p) => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/');
  const name = (p) => p.slice(dir.length + 1);
  const folders = DIRS.filter(inside).map((p) => ({ name: name(p), path: p, isDir: true, sizeBytes: 0 }));
  const files = Object.keys(FILES).filter(inside).map((p) => ({ name: name(p), path: p, isDir: false, sizeBytes: FILES[p].length }));
  const byName = (a, b) => a.name.localeCompare(b.name);
  return [...folders.sort(byName), ...files.sort(byName)];
}

export function sampleRead(path) {
  if (!FILES[path]) throw new Error(`No file ${path} on the sample card`);
  return FILES[path].slice();
}

export function sampleStamp(path) {
  const i = Object.keys(FILES).indexOf(path);
  return i < 0 ? null : Date.UTC(2026, 0, 3 + i, 9, 5 + i) / 1000;
}

// 3x5 glyphs for the sample screen, five rows of three bits each.
const GLYPHS = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755',
  I: '72227', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', R: '65655', S: '34216',
  T: '72222', U: '55557', V: '55552', Z: '71247', '-': '00700', ' ': '00000',
};

function buildScreen() {
  const buf = new Uint8Array(1024);
  const dot = (x, y, on = true) => {
    const i = x + (y >> 3) * 128, bit = 1 << (y % 8);
    buf[i] = on ? buf[i] | bit : buf[i] & ~bit;
  };
  const rect = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dot(i, j); };
  const text = (s, x, y, scale = 1, on = true) => {
    [...s].forEach((ch, n) => {
      [...(GLYPHS[ch] || GLYPHS[' '])].forEach((row, r) => {
        for (let c = 0; c < 3; c++) {
          if (!(Number(row) & (4 >> c))) continue;
          for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) dot(x + (n * 4 + c) * scale + i, y + r * scale + j, on);
        }
      });
    });
  };
  text('SAMPLE SCREEN', 2, 2);
  text('NOT LIVE', 95, 2);
  rect(0, 9, 128, 1);
  rect(2, 13, 120, 13);
  text('SUB-GHZ', 8, 15, 2, false);
  text('RFID', 8, 29, 2);
  text('NFC', 8, 43, 2);
  text('INFRARED', 8, 56);
  rect(125, 12, 1, 50);
  rect(124, 12, 3, 12);
  return buf;
}

export const SAMPLE_SCREEN = buildScreen();

export const SAMPLE_LOG = [
  { timestamp: '09:00:00', type: 'info', msg: 'Sample log. These lines are invented.' },
  { timestamp: '09:00:01', type: 'tx', msg: '> storage info /ext' },
  { timestamp: '09:00:01', type: 'rx', msg: 'Label: SAMPLE' },
  { timestamp: '09:00:01', type: 'rx', msg: 'Type: FAT32' },
  { timestamp: '09:00:01', type: 'rx', msg: '33554432KiB total' },
  { timestamp: '09:00:01', type: 'rx', msg: '28311552KiB free' },
  { timestamp: '09:00:04', type: 'tx', msg: '> uptime' },
  { timestamp: '09:00:04', type: 'rx', msg: 'Uptime: 0h12m40s' },
];
