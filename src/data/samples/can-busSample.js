/**
 * Sample capture for CAN-SCAN: a made-up vehicle. Every value is generated from
 * simple curves, so it is identical on every load. The 11-bit messages belong to
 * the sample DBC below; the 29-bit ones show the J1939 page. Nothing here comes
 * from a real car, and no identifier is real.
 */

export const SAMPLE_BITRATE_CODE = 'S6';
export const SAMPLE_DBC_NAME = 'sample-vehicle.dbc';

export const SAMPLE_DBC = `VERSION "sample"

BO_ 192 ENGINE: 8 ECM
 SG_ EngineSpeed : 0|16@1+ (0.25,0) [0|8000] "rpm" DASH
 SG_ Throttle : 16|8@1+ (0.5,0) [0|100] "%" DASH
 SG_ EngineLoad : 24|8@1+ (0.5,0) [0|100] "%" DASH
 SG_ CoolantTemp : 32|8@1+ (1,-40) [-40|215] "degC" DASH

BO_ 208 MOTION: 8 ABS
 SG_ VehicleSpeed : 0|16@1+ (0.01,0) [0|300] "km/h" DASH
 SG_ WheelFL : 16|16@1+ (0.01,0) [0|300] "km/h" DASH
 SG_ WheelFR : 32|16@1+ (0.01,0) [0|300] "km/h" DASH

BO_ 416 STEERING: 4 EPS
 SG_ SteeringAngle : 0|16@1- (0.1,0) [-720|720] "deg" DASH
 SG_ Counter : 24|4@1+ (1,0) [0|15] "" DASH

BO_ 688 BODY: 3 BCM
 SG_ Gear : 0|4@1+ (1,0) [0|8] "" DASH
 SG_ DriverDoorOpen : 8|1@1+ (1,0) [0|1] "" DASH
 SG_ Headlights : 9|1@1+ (1,0) [0|1] "" DASH
 SG_ LeftIndicator : 10|1@1+ (1,0) [0|1] "" DASH

BO_ 992 CLUSTER: 6 IPC
 SG_ FuelLevel : 0|8@1+ (0.5,0) [0|100] "%" DASH
 SG_ Battery : 8|8@1+ (0.1,0) [0|25] "V" DASH
 SG_ Odometer : 16|32@1+ (0.1,0) [0|1000000] "km" DASH

VAL_ 688 Gear 0 "Park" 1 "Reverse" 2 "Neutral" 3 "Drive" ;
VAL_ 688 DriverDoorOpen 0 "closed" 1 "open" ;
`;

const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v) => [...u16(v & 0xffff), ...u16(Math.floor(v / 65536))];
const wave = (t, period, lo, hi) => lo + ((hi - lo) * (1 - Math.cos((2 * Math.PI * t) / period))) / 2;

export const sampleValues = (t) => {
  const rpm = wave(t, 4200, 850, 3100);
  const speed = wave(t, 6000, 18, 64);
  return {
    rpm,
    speed,
    throttle: wave(t, 4200, 8, 46),
    load: wave(t, 4200, 19, 62),
    coolant: 88 + Math.floor(t / 2000),
    steering: Math.sin((2 * Math.PI * t) / 3500) * 72,
    fuel: 63,
    battery: 14.1 + Math.sin(t / 400) * 0.1
  };
};

const SENDERS = [
  // [id, extended, period ms, phase ms, bytes(t, n)]
  [0x0c0, false, 50, 0, (t) => { const v = sampleValues(t); return [...u16(Math.round(v.rpm * 4)), Math.round(v.throttle * 2), Math.round(v.load * 2), v.coolant + 40, 0, 0, 0]; }],
  [0x0d0, false, 50, 7, (t) => { const s = sampleValues(t).speed; return [...u16(Math.round(s * 100)), ...u16(Math.round((s - 0.3) * 100)), ...u16(Math.round((s + 0.3) * 100)), 0, 0]; }],
  [0x1a0, false, 100, 13, (t, n) => [...u16(Math.round(sampleValues(t).steering * 10) & 0xffff), 0, n & 0x0f]],
  [0x2b0, false, 200, 21, (t) => [3, (t > 2200 && t < 3200 ? 1 : 0) | 2 | (t > 3600 && Math.floor(t / 400) % 2 ? 4 : 0), 0]],
  [0x3e0, false, 500, 31, (t) => [126, Math.round(sampleValues(t).battery * 10), ...u32(482135 + Math.floor(t / 2000))]],
  [0x0cf00400, true, 100, 3, (t) => { const v = sampleValues(t); return [0xf0, 0xff, Math.round(v.load) + 125, ...u16(Math.round(v.rpm * 8)), 0xff, 0xff, 0xff]; }],
  [0x18fef100, true, 100, 43, (t) => [0xff, ...u16(Math.round(sampleValues(t).speed * 256)), 0xff, 0xff, 0xff, 0xff, 0xff]],
  [0x18feee00, true, 1000, 57, (t) => [sampleValues(t).coolant + 40, 0xff, ...u16(Math.round((94 + 273) * 32)), 0xff, 0xff, 0xff, 0xff]],
  // A DM1 broadcast (two trouble codes) sent as a multi-packet BAM transfer.
  [0x18ecff00, true, 2000, 101, () => [0x20, 10, 0, 2, 0xff, 0xca, 0xfe, 0x00]],
  [0x18ebff00, true, 2000, 151, () => [1, 0x04, 0xff, 0x6e, 0x00, 0x00, 0x03, 0x64]],
  [0x18ebff00, true, 2000, 201, () => [2, 0x00, 0x01, 0x01, 0xff, 0xff, 0xff, 0xff]]
];

export const SAMPLE_DURATION_MS = 5000;

/** The capture, oldest first. `t` is milliseconds from the start. */
export function sampleFrames() {
  const frames = [];
  for (const [id, isExtended, period, phase, bytes] of SENDERS) {
    for (let t = phase, n = 0; t < SAMPLE_DURATION_MS; t += period, n++) {
      const data = Uint8Array.from(bytes(t, n));
      frames.push({ id, isExtended, dlc: data.length, data, t });
    }
  }
  return frames.sort((a, b) => a.t - b.t || a.id - b.id);
}

const last = sampleValues(SAMPLE_DURATION_MS);

/** What the OBD-II page shows for the sample vehicle. */
export const SAMPLE_OBD = {
  values: {
    rpm: Math.round(last.rpm), speed: Math.round(last.speed), temp: last.coolant,
    load: Number(last.load.toFixed(1)), throttle: Number(last.throttle.toFixed(1)), voltage: 14.12
  },
  vin: 'SAMPLEVIN00000000',
  ecus: [{ ecu: 0x7e8, name: 'SAMPLE-ENGINE', calibrationIds: ['SAMPLE-CAL-01'] }],
  dtcs: [
    { code: 'P0420', status: 'Stored' },
    { code: 'P0171', status: 'Stored' },
    { code: 'P0300', status: 'Pending' }
  ],
  dtcStatus: 'Sample vehicle: 1 ECU (0x7E8).',
  pids: [
    { pid: 0x04, name: 'Calculated engine load', value: Number(last.load.toFixed(1)), unit: '%' },
    { pid: 0x05, name: 'Coolant temperature', value: last.coolant, unit: '°C' },
    { pid: 0x0c, name: 'Engine speed', value: Math.round(last.rpm), unit: 'rpm' },
    { pid: 0x0d, name: 'Vehicle speed', value: Math.round(last.speed), unit: 'km/h' },
    { pid: 0x0f, name: 'Intake air temperature', value: 27, unit: '°C' },
    { pid: 0x10, name: 'MAF air flow rate', value: 7.42, unit: 'g/s' },
    { pid: 0x11, name: 'Throttle position', value: Number(last.throttle.toFixed(1)), unit: '%' },
    { pid: 0x2f, name: 'Fuel tank level', value: 63, unit: '%' },
    { pid: 0x42, name: 'Control module voltage', value: 14.12, unit: 'V' }
  ]
};

/** A static UDS console transcript. */
export const SAMPLE_UDS_LOG = [
  { dir: '>', text: 'Reading identification DIDs (F186-F19E)...', kind: 'info', time: 'sample' },
  { dir: '<', text: 'VIN (0xF190): SAMPLEVIN00000000', kind: 'ok', time: 'sample' },
  { dir: '<', text: 'ECU software version (0xF189): SAMPLE-SW 1.0', kind: 'ok', time: 'sample' },
  { dir: '<', text: 'System name (0xF197): SAMPLE-ENGINE', kind: 'ok', time: 'sample' },
  { dir: '<', text: 'P0420-00 status 0x2F [testFailed, failedThisCycle, pending, confirmed, failedSinceClear]', kind: 'ok', time: 'sample' },
  { dir: '!', text: 'SecurityAccess refused: security access denied (NRC 0x33).', kind: 'error', time: 'sample' }
];
