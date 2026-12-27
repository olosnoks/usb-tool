// Improv Wi-Fi over serial (https://www.improv-wifi.com/serial/), plus the
// scan replies of the AT and MicroPython fallbacks.
//
// Packet: "IMPROV" | version 1 | type | length | data | checksum
// checksum = sum of every preceding byte & 0xFF. Types: 0x01 current state,
// 0x02 error state, 0x03 RPC command, 0x04 RPC result.
// RPC data: command | length of the rest | rest. Strings are length-prefixed.

export const IMPROV_TYPE = { STATE: 0x01, ERROR: 0x02, RPC: 0x03, RESULT: 0x04 };
// HOSTNAME and DEVICE_NAME read with no data and write with the new name as data.
// Older firmware answers 0x05-0x07 with "unknown RPC command".
export const IMPROV_CMD = { WIFI_SETTINGS: 0x01, GET_STATE: 0x02, GET_INFO: 0x03, SCAN: 0x04, HOSTNAME: 0x05, DEVICE_NAME: 0x06, NETWORK_STATE: 0x07 };
export const IMPROV_STATE = { STOPPED: 0x00, AUTH_REQUIRED: 0x01, READY: 0x02, PROVISIONING: 0x03, PROVISIONED: 0x04 };
export const IMPROV_ERRORS = {
  0x00: null,
  0x01: 'invalid RPC packet',
  0x02: 'unknown RPC command',
  0x03: 'unable to connect to the network',
  0x04: 'not authorised',
  0x05: 'bad hostname',
  0xff: 'unknown error'
};

const HEADER = [0x49, 0x4d, 0x50, 0x52, 0x4f, 0x56];   // "IMPROV"
const enc = new TextEncoder(), dec = new TextDecoder();

export function improvFrame(type, data) {
  const body = [...HEADER, 0x01, type, data.length, ...data];
  let sum = 0;
  for (const b of body) sum = (sum + b) & 0xff;
  return Uint8Array.from([...body, sum]);
}

export function improvStrings(strings) {
  const out = [];
  for (const s of strings) { const b = enc.encode(s); out.push(b.length, ...b); }
  return out;
}

/** RPC command frame (command | length | payload). */
export function improvRpc(command, payload = []) {
  return improvFrame(IMPROV_TYPE.RPC, [command, payload.length, ...payload]);
}

export const improvWifiSettings = (ssid, password) => improvRpc(IMPROV_CMD.WIFI_SETTINGS, improvStrings([ssid, password]));

/** Pulls Improv packets out of a byte stream that also carries log text. */
export class ImprovParser {
  /** onFrame(bytes, checksumOk) sees every complete frame, good or bad (for a protocol log). */
  constructor(onFrame) { this.buf = []; this.onFrame = onFrame; }
  push(bytes) {
    for (const b of bytes) this.buf.push(b);
    const packets = [];
    while (true) {
      const i = this._findHeader();
      if (i < 0) { this.buf = this.buf.slice(-5); break; }
      if (i > 0) this.buf = this.buf.slice(i);
      if (this.buf.length < 9) break;
      const len = this.buf[8];
      if (this.buf.length < 10 + len) break;
      const pkt = this.buf.slice(0, 10 + len);
      let sum = 0;
      for (let k = 0; k < 9 + len; k++) sum = (sum + pkt[k]) & 0xff;
      this.onFrame?.(Uint8Array.from(pkt), sum === pkt[9 + len]);
      if (sum === pkt[9 + len] && pkt[6] === 0x01) {
        packets.push(decodeImprov(pkt[7], Uint8Array.from(pkt.slice(9, 9 + len))));
        this.buf = this.buf.slice(10 + len);
      } else {
        this.buf = this.buf.slice(1);           // false header: keep hunting
      }
    }
    return packets;
  }
  _findHeader() {
    outer: for (let i = 0; i + HEADER.length <= this.buf.length; i++) {
      for (let k = 0; k < HEADER.length; k++) if (this.buf[i + k] !== HEADER[k]) continue outer;
      return i;
    }
    return -1;
  }
}

function readStrings(data) {
  const out = [];
  let i = 0;
  while (i < data.length) {
    const n = data[i++];
    out.push(dec.decode(data.subarray(i, i + n)));
    i += n;
  }
  return out;
}

export function decodeImprov(type, data) {
  if (type === IMPROV_TYPE.STATE) return { kind: 'state', state: data[0] };
  if (type === IMPROV_TYPE.ERROR) return { kind: 'error', code: data[0], message: IMPROV_ERRORS[data[0]] ?? `error 0x${(data[0] || 0).toString(16)}` };
  if (type === IMPROV_TYPE.RESULT) {
    const command = data[0], len = data[1] || 0;
    return { kind: 'result', command, strings: readStrings(data.subarray(2, 2 + len)) };
  }
  return { kind: 'other', type, data };
}

/** Get Network State reply: flags as a decimal string, then URLs while online. */
export function decodeNetworkState(strings) {
  const flags = parseInt(strings[0], 10) || 0;
  const interfaces = [[0x02, 'Wi-Fi'], [0x04, 'Ethernet'], [0x08, 'Thread'], [0x10, 'Cellular']]
    .filter(([bit]) => flags & bit).map(([, name]) => name);
  return { flags, online: !!(flags & 0x01), interfaces, urls: strings.slice(1) };
}

// ---- protocol log ----

const COMMAND_NAMES = {
  0x01: 'Send Wi-Fi settings', 0x02: 'Request state', 0x03: 'Request device info', 0x04: 'Scan networks',
  0x05: 'Get/set hostname', 0x06: 'Get/set device name', 0x07: 'Get network state'
};
const STATE_NAMES = { 0x00: 'Stopped', 0x01: 'Authorization required', 0x02: 'Ready', 0x03: 'Provisioning', 0x04: 'Provisioned' };
const TYPE_NAMES = { 0x01: 'State', 0x02: 'Error', 0x03: 'RPC', 0x04: 'Result' };
export const MASK = '••••••••';

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

/**
 * One frame as protocol-log text. A frame carrying Wi-Fi settings never yields
 * the password, its length or the checksum (which depends on both); the same
 * goes for any damaged RPC frame, whose command byte cannot be trusted.
 */
export function describeFrame(frame, checksumOk = true) {
  const type = frame[7];
  const data = frame.subarray(9, 9 + frame[8]);
  const label = TYPE_NAMES[type] || `Type 0x${toHex([type || 0])}`;
  if (type === IMPROV_TYPE.RPC && (data[0] === IMPROV_CMD.WIFI_SETTINGS || !checksumOk)) {
    if (data[0] !== IMPROV_CMD.WIFI_SETTINGS) return { label, detail: 'Damaged command (contents withheld)', hex: toHex(frame.subarray(0, 8)) };
    const ssid = data.subarray(3, 3 + data[2]);
    return {
      label,
      detail: `${COMMAND_NAMES[0x01]}: SSID "${dec.decode(ssid)}", password ${MASK}`,
      hex: `${toHex(frame.subarray(0, 8))} •• 01 •• ${toHex([ssid.length, ...ssid])} ${MASK}`
    };
  }
  let detail = toHex(data);
  if (type === IMPROV_TYPE.STATE) detail = STATE_NAMES[data[0]] || `state 0x${toHex([data[0] || 0])}`;
  else if (type === IMPROV_TYPE.ERROR) detail = data[0] ? decodeImprov(type, data).message : 'No error';
  else if (type === IMPROV_TYPE.RPC) {
    detail = COMMAND_NAMES[data[0]] || `command 0x${toHex([data[0] || 0])}`;
    if (data[1]) detail += `: "${dec.decode(data.subarray(2, 2 + data[1]))}"`;
  } else if (type === IMPROV_TYPE.RESULT) {
    const { strings } = decodeImprov(type, data);
    detail = `${COMMAND_NAMES[data[0]] || 'result'}: ${strings.length ? strings.join(' | ') : '(end)'}`;
  }
  return { label, detail, hex: toHex(frame) };
}

// ---- fallback modes ----

/** Backslash-escape the characters ESP-AT treats specially inside a quoted string. */
export const escapeAt = (s) => s.replace(/[\\",]/g, '\\$&');
const escapePy = (s) => s.replace(/[\\']/g, '\\$&');

export const atJoinCommand = (ssid, password) => `AT+CWJAP="${escapeAt(ssid)}","${escapeAt(password)}"\r\n`;

export const PY_SCAN = "import network\nw = network.WLAN(network.STA_IF)\nw.active(True)\nprint('SCAN_RES:', w.scan())\n";

/** Joins, waits up to 15 s, prints "IP: a.b.c.d" (0.0.0.0 when it did not join). */
export const pyJoinScript = (ssid, password) => [
  'import network, time',
  'w = network.WLAN(network.STA_IF)',
  'w.active(True)',
  `w.connect('${escapePy(ssid)}', '${escapePy(password)}')`,
  'for i in range(30):',
  '    if w.isconnected():',
  '        break',
  '    time.sleep(0.5)',
  "print('IP:', w.ifconfig()[0] if w.isconnected() else '0.0.0.0')",
  ''
].join('\n');

/** Why these credentials cannot be sent, or '' when they can. */
export function credentialProblem(ssid, password) {
  if (!ssid) return 'Choose a network or type its name.';
  if (/[\r\n\0]/.test(ssid + password)) return 'Line breaks are not allowed.';
  if (enc.encode(ssid).length > 32) return 'A network name is at most 32 bytes.';
  if (enc.encode(password).length > 64) return 'A Wi-Fi password is at most 64 bytes.';
  return '';
}

/** ESP-AT: +CWLAP:(<ecn>,"<ssid>",<rssi>,"<mac>",<channel>,...) */
export function parseCwlapLine(line) {
  const m = line.match(/^\+CWLAP:\((\d+),"((?:[^"\\]|\\.)*)",(-?\d+)/);
  if (!m) return null;
  return { ssid: m[2].replace(/\\(.)/g, '$1'), rssi: parseInt(m[3], 10), secure: m[1] !== '0' };
}

/** MicroPython: SCAN_RES: [(b'ssid', b'\x..bssid', ch, rssi, authmode, hidden), ...] */
export function parseMicropythonScan(line) {
  if (!line.includes('SCAN_RES:')) return null;
  const out = [];
  const re = /\(b(['"])((?:\\.|(?!\1).)*)\1,\s*b(['"])(?:\\.|(?!\3).)*\3,\s*(\d+),\s*(-?\d+),\s*(\d+),\s*(?:\d+|True|False)\)/g;
  let m;
  while ((m = re.exec(line))) {
    out.push({ ssid: m[2].replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1'),
               rssi: parseInt(m[5], 10), secure: m[6] !== '0' });
  }
  return out;
}
