/**
 * A made-up bench session for the Session Log's "Load example". No real devices,
 * people or credentials: serial numbers are EXAMPLE-n, hosts are under
 * example.com and the "password" is there to show masking.
 */
const T0 = Date.UTC(2030, 0, 15, 14, 2, 11, 120);
const ADB = 'Android Device Manager';
const FLASH = 'Web Flasher';
const TERM = 'Serial Terminal';
const PD = 'USB-PD Trigger';

const bridge = { kind: 'serial', vid: '10c4', pid: 'ea60' };
const phone = { kind: 'usb', vid: '18d1', pid: '4ee7', name: 'Example Phone', serial: 'EXAMPLE-0001' };
const analyser = { kind: 'hid', vid: '1209', pid: '0001', name: 'Example PD Meter' };

// [seconds after start, tool, level, text, extra]
const ROWS = [
  [0, FLASH, 'info', 'Opened Web Flasher'],
  [6, FLASH, 'device', 'Selected SERIAL (10c4:ea60)', { data: bridge }],
  [9, FLASH, 'ok', 'Connected at 115200 baud, chip ESP32-S3 (example)'],
  [41, FLASH, 'action', 'Confirmed: Erase the whole flash chip?', { pinned: true, note: 'Old firmware dumped first, kept with the ticket.' }],
  [58, FLASH, 'ok', 'Erase finished in 14.2 s'],
  [96, FLASH, 'ok', 'Wrote firmware.bin, 1048576 bytes at 0x10000, verify passed'],
  [131, TERM, 'info', 'Opened Serial Terminal'],
  [140, TERM, 'info', 'boot: rst:0x1 (POWERON_RESET)', { count: 3 }],
  [152, TERM, 'info', 'config: wifi_ssid=bench-ap wifi_password=example-not-real'],
  [167, TERM, 'warn', 'No DHCP lease after 10 s, retrying'],
  [188, TERM, 'error', 'MQTT connect to broker.example.com:1883 refused', { note: 'Broker was down on the test server. Not a board fault.' }],
  [240, 'Note', 'info', 'Swapped the USB cable for a shorter one'],
  [305, ADB, 'info', 'Opened Android Device Manager'],
  [312, ADB, 'device', 'Selected USB Example Phone (18d1:4ee7)', { data: phone }],
  [318, ADB, 'ok', 'Authorised, shell ready'],
  [355, ADB, 'action', 'Declined: Uninstall com.example.sensorapp?'],
  [421, PD, 'info', 'Opened USB-PD Trigger'],
  [428, PD, 'device', 'Selected HID Example PD Meter (1209:0001)', { data: analyser }],
  [433, PD, 'ok', 'Contract 9.00 V / 3.00 A'],
  [467, PD, 'error', 'Source rejected the 20 V request', { pinned: true }],
  [512, ADB, 'device', 'Unplugged USB Example Phone (18d1:4ee7)', { data: phone }],
  [590, TERM, 'ok', 'MQTT connected to broker.example.com:1883'],
  [604, FLASH, 'ok', 'Session finished, board passed'],
];

export const SAMPLE_ENTRIES = ROWS.map(([s, tool, level, text, extra], i) => (
  { seq: i + 1, t: T0 + s * 1000 + (i * 37) % 900, tool, level, text, ...extra }
));

export const SAMPLE_TITLE = 'Example bench report: sensor board bring-up';
export const SAMPLE_SESSION_NOTE = 'Example ticket: bring up sensor board rev B, confirm it reaches the MQTT broker.';
export const SAMPLE_ENVIRONMENT = { userAgent: 'Example Browser 1.0', webSerial: true, webUsb: true, webHid: true };
