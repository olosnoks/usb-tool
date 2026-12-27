/**
 * Sample device for the ELRS / CRSF tool: static, made-up CRSF frames and parameters,
 * run through the same parser and decoders as a real port. Nothing is transmitted.
 */
import { buildFrame, createCrsfParser, decodeParamBody, FRAME_TYPE, PARAM_TYPE, CRSF_SYNC } from '../../utils/crsfProtocol';
import { applyFrame, emptyStore, snapshotOf } from '../../utils/crsfTelemetry';

const be = (value, size) => {
  const v = value < 0 ? value + 2 ** (8 * size) : value;
  return Array.from({ length: size }, (_, i) => Math.floor(v / 256 ** (size - 1 - i)) % 256);
};
const cstr = (s) => [...Array.from(s, (c) => c.charCodeAt(0)), 0];

function packRc(values) {
  const out = new Array(22).fill(0);
  let bit = 0;
  for (const v of values) for (let b = 0; b < 11; b++, bit++) if ((v >> b) & 1) out[bit >> 3] |= 1 << (bit & 7);
  return out;
}

const deviceInfo = (address, name, paramCount) => [
  0xea, address, ...cstr(name), ...be(1, 4), ...be(0x100, 4), ...be(0x30500, 4), paramCount, 0,
];

/** `n` link-statistics samples with one dip, ending on a healthy link. */
function linkPayload(i, n) {
  const dip = Math.exp(-(((i - n * 0.55) / 8) ** 2));
  const rssi = Math.round(62 + 34 * dip + 3 * Math.sin(i / 5));
  const lq = Math.min(100, Math.round(100 - 27 * dip - (i % 9 === 0 ? 2 : 0)));
  const snr = Math.round(9 - 13 * dip + Math.sin(i / 3));
  return [rssi, rssi + 4, lq, snr & 0xff, 0, 7, 3, rssi - 4, Math.min(100, lq + 1), (snr - 1) & 0xff];
}

/** The sample's telemetry, as wire bytes. */
export function sampleFrames() {
  const frames = [];
  const push = (type, payload, sync = CRSF_SYNC.FLIGHT_CONTROLLER) => frames.push(buildFrame(type, payload, sync));
  push(FRAME_TYPE.DEVICE_INFO, deviceInfo(0xee, 'Sample TX 2G4', TX_PARAMS.length), CRSF_SYNC.RADIO);
  push(FRAME_TYPE.DEVICE_INFO, deviceInfo(0xec, 'Sample RX 2G4', RX_PARAMS.length), CRSF_SYNC.RADIO);
  const n = 90;
  const rc = [992, 1180, 420, 1012, 1811, 172, 992, 992, 1400, 600, 172, 1811, 992, 1250, 750, 172];
  for (let i = 0; i < n; i++) {
    push(FRAME_TYPE.RC_CHANNELS_PACKED, packRc(rc), CRSF_SYNC.TX_MODULE);
    push(FRAME_TYPE.LINK_STATISTICS, linkPayload(i, n));
    if (i % 10 === 9) {
      const k = (i + 1) / 10;
      push(FRAME_TYPE.BATTERY, [...be(160 - k, 2), ...be(80 + ((k * 37) % 90), 2), ...be(k * 62, 3), 90 - k * 4]);
      push(FRAME_TYPE.GPS, [...be(515000000 + k * 900, 4), ...be(-1000000 + k * 1400, 4), ...be(240 + k * 21, 2), ...be(6200 + k * 130, 2), ...be(1040 + k * 6, 2), 14]);
      push(FRAME_TYPE.ATTITUDE, [...be(900 + k * 40, 2), ...be(-2600 + k * 60, 2), ...be(10800 + k * 150, 2)]);
      push(FRAME_TYPE.FLIGHT_MODE, cstr('ACRO'));
    }
  }
  return frames;
}

const body = (parent, type, name, rest, hidden = false) => [parent, type | (hidden ? 0x80 : 0), ...cstr(name), ...rest];
const select = (parent, name, options, value, unit = '') => body(parent, PARAM_TYPE.TEXT_SELECTION, name,
  [...cstr(options.join(';')), value, 0, options.length - 1, 0, ...cstr(unit)]);
const uint8 = (parent, name, value, min, max, unit = '', hidden = false) => body(parent, PARAM_TYPE.UINT8, name, [value, min, max, min, ...cstr(unit)], hidden);
const folder = (parent, name, kids) => body(parent, PARAM_TYPE.FOLDER, name, [...kids, 0xff]);
const command = (parent, name) => body(parent, PARAM_TYPE.COMMAND, name, [0, 200, ...cstr('Ready')]);
const info = (parent, name, value) => body(parent, PARAM_TYPE.INFO, name, cstr(value));

const TX_PARAMS = [
  select(0, 'Packet Rate', ['50Hz', '150Hz', '250Hz', '500Hz'], 2),
  select(0, 'Telem Ratio', ['Std', 'Off', '1:64', '1:32', '1:16', '1:8'], 0),
  select(0, 'Switch Mode', ['Hybrid', 'Wide'], 1),
  select(0, 'Model Match', ['Off', 'On'], 0),
  folder(0, 'TX Power', [6, 7, 8]),
  select(5, 'Max Power', ['10', '25', '100', '250', '500', '1000'], 3, 'mW'),
  select(5, 'Dynamic', ['Off', 'Dyn', 'AUX9', 'AUX10'], 1),
  uint8(5, 'Fan Threshold', 250, 10, 250, 'mW', true),
  folder(0, 'VTX Administrator', [10, 11, 12]),
  select(9, 'Band', ['Off', 'A', 'B', 'E', 'F', 'R', 'L'], 5),
  uint8(9, 'Channel', 4, 1, 8),
  command(9, 'Send VTx'),
  command(0, 'Bind'),
  command(0, 'Enable WiFi'),
  info(0, 'Version', 'sample 1.0'),
];

const RX_PARAMS = [
  select(0, 'Protocol', ['CRSF', 'Inverted CRSF', 'SBUS'], 0),
  select(0, 'Tlm Power', ['10', '25', '50', '100'], 3, 'mW'),
  uint8(0, 'Model Id', 0, 0, 63),
  command(0, 'Enter Bind Mode'),
  info(0, 'Version', 'sample 1.0'),
];

const decodeAll = (bodies, device) => new Map(bodies.map((b, i) => [i + 1, { ...decodeParamBody(Uint8Array.from(b)), paramNum: i + 1, device }]));

export const SAMPLE_START = new Date(2000, 0, 1, 12, 0, 0).getTime();

/** Everything the tool shows in sample mode. */
export function loadSample() {
  const store = emptyStore();
  const parser = createCrsfParser();
  let at = SAMPLE_START;
  for (const bytes of sampleFrames()) {
    for (const frame of parser.push(bytes)) {
      at += 260;
      applyFrame(store, frame, at);
    }
  }
  return {
    snap: snapshotOf(store, parser),
    params: new Map([[0xee, decodeAll(TX_PARAMS, 0xee)], [0xec, decodeAll(RX_PARAMS, 0xec)]]),
  };
}
