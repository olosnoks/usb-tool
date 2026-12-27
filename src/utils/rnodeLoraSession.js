// State of one RNode session, built from decoded KISS frames. Pure: the live serial
// path and the sample device both go through applyFrame().

import { decodeFrame, decodeEeprom, toHex, validateRadioParams, TXPOWER_MIN_DBM, TXPOWER_MAX_DBM } from './rnodeLora.js';

export const MAX_LOG = 120;
export const MAX_SAMPLES = 60;
export const MAX_PACKETS = 500;

export const emptyDevice = () => ({
  info: { detected: null, fwVersion: null, platform: null, mcu: null, board: null },
  eeprom: null,
  eepromError: '',
  reported: {},
  sent: null,
  radioOn: null,
  rssi: null,
  snr: null,
  rssiSamples: [],
  snrSamples: [],
  deviceRx: null,
  deviceTx: null,
  channel: null,
  errors: [],
  fault: '',
  pendingRssi: null,
  pendingSnr: null,
});

export const emptySession = () => ({ ...emptyDevice(), packets: [], packetCount: 0, log: [] });

/** The port closed or changed: forget what the device said, keep the captured packets and log. */
export const dropDevice = (state) => ({ ...state, ...emptyDevice() });

export function addLogLine(state, t, text, kind = 'info') {
  return { ...state, log: [...state.log, { t, text, kind }].slice(-MAX_LOG) };
}

/** Apply one {cmd, payload} frame. Returns {state, message}; message is null for quiet frames. */
export function applyFrame(state, frame, t) {
  const d = decodeFrame(frame);
  let next = state;
  let message = null;
  const say = (text, kind = 'info') => { message = { text, kind }; };
  const set = (patch) => { next = { ...next, ...patch }; };
  const setInfo = (patch) => set({ info: { ...next.info, ...patch } });

  switch (d.type) {
    case 'detect':
      setInfo({ detected: d.detected });
      set({ fault: '' });
      if (d.detected) say('Device answered RNode detect (0x46).', 'ok');
      else say('Detect reply did not match RNode (not an RNode, or wrong baud).', 'err');
      break;
    case 'fwVersion': setInfo({ fwVersion: d.value }); say(`Firmware version ${d.value ?? '?'}`); break;
    case 'platform': setInfo({ platform: d.value }); break;
    case 'mcu': setInfo({ mcu: d.value }); break;
    case 'board': setInfo({ board: d.value }); break;
    case 'rom':
      try {
        set({ eeprom: decodeEeprom(frame.payload), eepromError: '' });
        say(`EEPROM read: ${frame.payload.length} bytes.`, 'ok');
      } catch (e) {
        set({ eeprom: null, eepromError: e.message });
        say(e.message, 'err');
      }
      break;
    case 'frequency': case 'bandwidth': case 'txPower': case 'sf': case 'cr':
      set({ reported: { ...next.reported, [d.type]: d.value } });
      say(`Device reports ${d.type}: ${d.value}`);
      break;
    case 'rssi':
      if (d.value !== null) set({ rssi: d.value, pendingRssi: d.value, rssiSamples: [...next.rssiSamples, d.value].slice(-MAX_SAMPLES) });
      break;
    case 'snr':
      if (d.value !== null) set({ snr: d.value, pendingSnr: d.value, snrSamples: [...next.snrSamples, d.value].slice(-MAX_SAMPLES) });
      break;
    case 'data': {
      // RNode sends the packet's RSSI and SNR just before the data frame.
      const n = next.packetCount + 1;
      const packet = { n, t, length: d.length, rssi: next.pendingRssi, snr: next.pendingSnr, bytes: Array.from(frame.payload) };
      set({ packetCount: n, packets: [...next.packets, packet].slice(-MAX_PACKETS), pendingRssi: null, pendingSnr: null });
      say(`Received data frame, ${d.length} bytes.`);
      break;
    }
    case 'statRx': set({ deviceRx: d.value }); break;
    case 'statTx': set({ deviceTx: d.value }); break;
    case 'channelStats': set({ channel: d.value }); break;
    case 'radioState': set({ radioOn: d.on }); break;
    case 'error':
      set({ errors: [...next.errors, `${t} ${d.value.name}`].slice(-20), fault: d.value.name });
      say(`Device error: ${d.value.name}`, 'err');
      break;
    default: break;
  }
  if (message) next = addLogLine(next, t, message.text, message.kind);
  return { state: next, message };
}

/** The status lamp for the current state. SAMPLE wins over everything. */
export function rnodeLamp({ sample, hasPort, baudMismatch, busy, detected, fault }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!hasPort) return { state: 'offline', label: 'No port' };
  if (busy) return { state: 'busy', label: 'Sending' };
  if (baudMismatch) return { state: 'error', label: 'Wrong baud' };
  if (fault) return { state: 'error', label: 'Device error' };
  if (detected === false) return { state: 'error', label: 'Not an RNode' };
  if (detected) return { state: 'ready', label: 'RNode linked' };
  return { state: 'idle', label: 'Port open' };
}

/** Form strings to radio parameters. A blank field is an error, never zero. */
export function parseRadioForm(form) {
  const num = (v) => (String(v ?? '').trim() === '' ? NaN : Number(v));
  const freq = num(form.freqMhz);
  const params = {
    freqHz: Number.isFinite(freq) ? Math.round(freq * 1e6) : NaN,
    bwHz: Number(form.bwHz),
    sf: Number(form.sf),
    cr: Number(form.cr),
    txPowerDbm: num(form.txPower),
  };
  const errors = validateRadioParams(params);
  if (String(form.txPower ?? '').trim() === '' && !errors.some((e) => e.startsWith('TX power'))) {
    errors.push(`TX power must be ${TXPOWER_MIN_DBM}-${TXPOWER_MAX_DBM} dBm.`);
  }
  return { params, errors };
}

/** An RNodeInterface block for ~/.reticulum/config. */
export function reticulumConfig(params) {
  return [
    '[[RNode LoRa Interface]]',
    '  type = RNodeInterface',
    '  enabled = yes',
    '  # Set this to the serial port of your RNode, for example /dev/ttyUSB0 or COM3',
    '  port = /dev/ttyUSB0',
    `  frequency = ${params.freqHz}`,
    `  bandwidth = ${params.bwHz}`,
    `  txpower = ${params.txPowerDbm}`,
    `  spreadingfactor = ${params.sf}`,
    `  codingrate = ${params.cr}`,
    '',
  ].join('\n');
}

export function packetsToCsv(packets) {
  const rows = packets.map((p) => [p.n, p.t, p.length, p.rssi ?? '', p.snr ?? '', toHex(p.bytes, '')].join(','));
  return ['n,time,length,rssi_dbm,snr_db,hex', ...rows].join('\n') + '\n';
}

/** Offset / hex / ASCII rows, 16 bytes each. */
export function hexDump(bytes, width = 16) {
  const rows = [];
  for (let off = 0; off < bytes.length; off += width) {
    const chunk = bytes.slice(off, off + width);
    rows.push({
      offset: off.toString(16).padStart(4, '0').toUpperCase(),
      hex: toHex(chunk),
      ascii: chunk.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join(''),
    });
  }
  return rows;
}
