// State of one provisioning session (the Improv wizard). Pure, so the whole
// flow is testable without a board: packets and text lines go in, what the
// wizard shows comes out. The password is never part of this state.
import { IMPROV_CMD, IMPROV_STATE, parseCwlapLine } from './improvSerial';

export const STEPS = ['Detect', 'Scan networks', 'Enter credentials', 'Provision', 'Done'];
export const TIMEOUTS = { detect: 3500, scan: 15000, provision: 45000 };

export const initialSession = {
  heard: false,        // the device has answered
  deviceState: null,   // Improv current state; null until reported
  info: null,          // [firmware, version, chip, name, os?, osVersion?]
  networks: [],
  scanned: false,
  pending: [],         // scan entries until the end-of-list marker
  busy: '',            // '' | 'detect' | 'scan' | 'provision'
  joined: false,
  url: '',
  redo: false,         // set up again although already provisioned
  message: '',
  error: ''
};

/** Strongest entry per SSID, strongest first. */
export function sortNetworks(list) {
  const byName = new Map();
  for (const n of list) if (n.ssid && (!byName.has(n.ssid) || byName.get(n.ssid).rssi < n.rssi)) byName.set(n.ssid, n);
  return [...byName.values()].sort((a, b) => b.rssi - a.rssi);
}

export const signalBars = (rssi) => (rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -80 ? 2 : 1);

/** A link for what the device returned; null for anything that is not a web address. */
export function deviceHref(value) {
  if (/^https?:\/\//i.test(value)) return value;
  return /^[\w.-]+(:\d+)?(\/\S*)?$/.test(value) ? `http://${value}` : null;
}

const scanDone = (s, list) => {
  const networks = sortNetworks(list);
  return {
    ...s, networks, scanned: true, pending: [], busy: s.busy === 'scan' ? '' : s.busy, error: '',
    message: `Found ${networks.length} network${networks.length === 1 ? '' : 's'}.`
  };
};

const failed = (s, error) => ({ ...s, busy: '', error, message: '' });

const joinedAt = (s, url) => ({
  ...s, busy: '', joined: true, redo: false, deviceState: IMPROV_STATE.PROVISIONED, url: url || s.url,
  error: '', message: 'The device joined the network.'
});

function onPacket(s, pkt) {
  const heard = { ...s, heard: true, busy: s.busy === 'detect' ? '' : s.busy, error: s.busy === 'detect' ? '' : s.error };
  if (pkt.kind === 'state') {
    if (pkt.state === IMPROV_STATE.PROVISIONED) return { ...heard, deviceState: pkt.state, joined: true };
    return { ...heard, deviceState: pkt.state, joined: false };
  }
  if (pkt.kind === 'error') return pkt.code === 0 ? heard : failed(heard, `The device reported: ${pkt.message}.`);
  if (pkt.kind !== 'result') return heard;
  if (pkt.command === IMPROV_CMD.GET_INFO) return { ...heard, info: pkt.strings };
  if (pkt.command === IMPROV_CMD.GET_STATE) return { ...heard, url: pkt.strings[0] || '' };
  if (pkt.command === IMPROV_CMD.WIFI_SETTINGS) return joinedAt(heard, pkt.strings[0]);
  if (pkt.command === IMPROV_CMD.SCAN) {
    if (!pkt.strings.length) return scanDone(heard, heard.pending);
    const [ssid, rssi, auth] = pkt.strings;
    return { ...heard, pending: [...heard.pending, { ssid, rssi: parseInt(rssi, 10) || -100, secure: auth !== 'NO' }] };
  }
  return heard;
}

/** ESP-AT replies. */
function onAtLine(s, line) {
  const net = parseCwlapLine(line);
  if (net) return { ...s, heard: true, pending: [...s.pending, net] };
  if (s.busy === 'scan' && /^OK\b/.test(line) && s.pending.length) return scanDone(s, s.pending);
  if (s.busy === 'provision') {
    const ip = line.match(/STAIP,"((?:\d{1,3}\.){3}\d{1,3})"/)?.[1];
    if (ip && ip !== '0.0.0.0') return joinedAt(s, ip);
    if (/^(FAIL|ERROR)\b|\+CWJAP:\d/.test(line)) return failed(s, 'The device could not join: wrong password or network out of range.');
  }
  return s;
}

export function sessionReducer(s, action) {
  switch (action.type) {
    case 'reset': return initialSession;
    case 'start':
      return {
        ...s, busy: action.job, error: '', message: action.message || '',
        ...(action.job === 'scan' ? { pending: [] } : {}),
        ...(action.job === 'provision' ? { url: '', joined: false, redo: false, deviceState: null } : {})
      };
    case 'packet': return onPacket(s, action.packet);
    case 'at-line': return onAtLine(s, action.line);
    case 'networks': return scanDone({ ...s, heard: true }, action.list);
    case 'joined': return joinedAt({ ...s, heard: true }, action.url);
    case 'failed': return failed(s, action.error);
    case 'redo': return { ...s, redo: true, message: '' };
    case 'timeout':
      if (s.busy === 'scan') {
        return s.pending.length ? scanDone(s, s.pending)
          : failed(s, 'No scan reply. Check the mode and that the firmware supports scanning; you can still type the network name.');
      }
      if (s.busy === 'detect') return failed(s, 'No Improv reply. Reset the board and detect again, or switch mode if the firmware does not speak Improv.');
      if (s.busy === 'provision') return failed(s, 'No confirmation from the device. Check the protocol log, then try again.');
      return s;
    default: return s;
  }
}

export const isDone = (s) => !s.busy && !s.redo && s.joined;

/** Status lamp. It reads SAMPLE for the sample device, never a connected state. */
export function lampFor(s, { connected, sample }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!connected) return { state: 'offline', label: 'NO PORT' };
  if (s.busy) return { state: 'busy', label: { detect: 'DETECTING', scan: 'SCANNING', provision: 'PROVISIONING' }[s.busy] };
  if (s.error) return { state: 'error', label: 'FAILED' };
  if (isDone(s)) return { state: 'ready', label: 'PROVISIONED' };
  if (s.deviceState === IMPROV_STATE.AUTH_REQUIRED) return { state: 'busy', label: 'PRESS DEVICE BUTTON' };
  if (s.deviceState === IMPROV_STATE.PROVISIONING) return { state: 'busy', label: 'PROVISIONING' };
  if (s.heard) return { state: 'ready', label: 'DEVICE READY' };
  return { state: 'idle', label: 'PORT OPEN' };
}

/**
 * Where the wizard is and its one next action.
 * Returns { step (index into STEPS), action, label, disabled (reason or ''), hint }.
 */
export function wizardView(s, { connected, sample, mode, ssid, problem }) {
  const view = (step, action, label, hint, disabled = '') => ({ step, action, label, hint, disabled });
  if (!connected && !sample) return view(0, 'connect', 'Connect port', 'Plug the board in by USB and connect its serial port.');
  if (s.busy === 'provision') return view(3, 'provision', 'Provisioning', 'The device is joining the network.', 'Waiting for the device.');
  if (isDone(s)) return view(4, 'open', 'Open device page', s.url ? 'Done. The device returned an address.' : 'Done. The device did not return an address.', s.url && deviceHref(s.url) ? '' : 'The device returned no address.');
  if (mode === 'improv' && !s.heard) return view(0, 'detect', s.busy ? 'Detecting' : 'Detect device', 'Ask the board for its state and identity.', s.busy ? 'Waiting for a reply.' : '');
  if (s.deviceState === IMPROV_STATE.AUTH_REQUIRED) return view(2, 'provision', 'Provision', 'Press the button on the device to authorise it.', 'The device is not authorised yet.');
  if (s.busy === 'scan') return view(1, 'scan', 'Scanning', 'Waiting for the list of networks.', 'Scan in progress.');
  if (!s.scanned && !ssid) return view(1, 'scan', 'Scan networks', 'Ask the device what it can see, or type a hidden network below.');
  return view(2, 'provision', 'Provision', problem || `Send the credentials for "${ssid}" to the device.`, problem);
}
