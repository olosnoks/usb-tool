// Checks and display helpers for wardriver.cfg. Read-only: nothing here changes
// the file format, and the firmware remains the final judge of each value.

const BOOL_KEYS = ['scan24', 'scan5', 'bluetoothScan', 'biscuitReport', 'blePhoneSolo', 'autoStartAfterUpload', 'uploadOnNetworkSeen', 'batteryTest', 'rotateScreen180'];
const INT_KEYS = ['gpsBaud', 'maxBootUploads', 'battPin', 'sdMaxSpiHz'];
const ENUMS = {
  scanMode: ['aggressive', 'powersaving'],
  meshModeOnBoot: ['none', 'core', 'node', 'off'],
  blePersonality: ['wardrivego', 'biscuit'],
  board: ['auto', 's3', 'c5', 'c6', 'c3', 'exp'],
  speedUnits: ['mph', 'kmh']
};
const BAUDS = [4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800];
const SECRET = /^(homePsk|wardriverPsk|wigleBasicToken|wdgwarsApiKey|wardriftApiKey)$/;

export const isSecretKey = (k) => SECRET.test(k);

export function maskSecrets(text) {
  return String(text).replace(/^([ \t]*(?:homePsk|wardriverPsk|wigleBasicToken|wdgwarsApiKey|wardriftApiKey)[ \t]*=)(.+)$/gm, '$1********');
}

/** @returns {{level:'error'|'warn', line:number, key:string, msg:string}[]} */
export function checkConfig(text, knownKeys = []) {
  const known = new Set(knownKeys);
  const seen = new Map();
  const out = [];
  const add = (level, line, key, msg) => out.push({ level, line, key, msg });
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1, line = raw.trim();
    if (!line || /^(#|;|\/\/)/.test(line)) return;
    const eq = line.indexOf('=');
    if (eq < 1) { add('error', n, '', 'Not a key=value line.'); return; }
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^(["'])(.*)\1$/, '$2');
    if (seen.has(key)) add('warn', n, key, `Set twice (also on line ${seen.get(key)}).`);
    else seen.set(key, n);
    if (known.size && !known.has(key)) add('warn', n, key, 'Unknown key. It is kept as written.');
    if (!val) return;
    if (BOOL_KEYS.includes(key) && !/^(true|false|0|1)$/i.test(val)) add('error', n, key, 'Use true or false.');
    if (INT_KEYS.includes(key) && !/^-?\d+$/.test(val)) add('error', n, key, 'Use a whole number.');
    else if (key === 'gpsBaud' && !BAUDS.includes(Number(val))) add('warn', n, key, 'Unusual GPS baud rate. Most modules use 9600.');
    if (ENUMS[key] && !ENUMS[key].includes(val)) add('error', n, key, `Use one of: ${ENUMS[key].join(', ')}.`);
    if ((key === 'homePsk' || key === 'wardriverPsk') && (val.length < 8 || val.length > 64)) add('error', n, key, 'A WPA password is 8 to 63 characters (or 64 hex digits).');
    if ((key === 'homeSsid' || key === 'wardriverSsid' || /^ssidWhitelist\d+$/.test(key)) && new TextEncoder().encode(val).length > 32) add('error', n, key, 'An SSID is at most 32 bytes.');
  });
  return out;
}
