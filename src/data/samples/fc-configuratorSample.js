/**
 * Sample flight controller: static, made-up data for exploring the Flight Controller tool
 * without hardware. The telemetry is real MSP payload bytes run through the same decoders
 * as a live board. Nothing here comes from a device.
 */
import { MSP, decodeApiVersion, decodeFcVariant, decodeFcVersion, decodeBoardInfo, decodeBuildInfo } from '../../utils/mspProtocol';
import { EMPTY_DATA, applyFrame } from '../../utils/flightControllerView';

const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];
const u32 = (n) => [...u16(n & 0xffff), ...u16((n >>> 16) & 0xffff)];
const text = (s) => Array.from(s, (c) => c.charCodeAt(0));
const str = (s) => [s.length, ...text(s)];
const words = (list) => Uint8Array.from(list.flatMap((v) => u16(v & 0xffff)));

const IDENTITY = {
  api: decodeApiVersion(Uint8Array.of(0, 1, 46)),
  variant: decodeFcVariant(Uint8Array.from(text('BTFL'))),
  version: decodeFcVersion(Uint8Array.of(4, 5, 1)),
  board: decodeBoardInfo(Uint8Array.from([...text('SMPL'), ...u16(0), 2, 0, ...str('SAMPLEF405'), ...str('SampleBoard'), ...str('SMPL')])),
  build: decodeBuildInfo(Uint8Array.from(text('Jan 01 202612:00:000000000'))),
};

// Betaflight STATUS_EX: 8 kHz loop, ACC+BARO+MAG+GPS+GYRO, 23 % CPU, two arming-disable bits.
const STATUS_EX = Uint8Array.from([
  ...u16(125), ...u16(0), ...u16(0x2f), ...u32(0), 0, ...u16(23), 4, 0, 0, 26, ...u32(0x00010004), 0,
]);
const ANALOG = Uint8Array.from([162, ...u16(342), ...u16(870), ...u16(1240), ...u16(1624)]);
const ATTITUDE = words([124, -68, 87]);
const RC = words([1500, 1512, 1488, 1000, 2000, 1000, 1500, 1000]);
const MOTOR = words([1000, 1000, 1000, 1000, 0, 0, 0, 0]);

const imuFrame = (i) => {
  const wave = (amp, period, phase = 0) => Math.round(amp * Math.sin((i / period) * Math.PI * 2 + phase));
  return words([
    wave(40, 90), wave(28, 70, 1), 512 + wave(14, 23),
    wave(60, 48) + wave(9, 7), wave(44, 62, 2) + wave(7, 5), wave(18, 110, 4) + wave(5, 9),
    210 + wave(20, 200), -95 + wave(16, 160, 1), 430 + wave(10, 130, 3),
  ]);
};

/** Stick movement a user would make while checking the receiver: gives the min/max columns a spread. */
const RC_SWEEP = [words([988, 988, 988, 988, 988, 1000, 1000, 1000]), words([2012, 2012, 2012, 2012, 2012, 1000, 2000, 2000])];

function buildData() {
  let data = { ...EMPTY_DATA, identify: IDENTITY };
  data = applyFrame(data, MSP.STATUS_EX, STATUS_EX);
  data = applyFrame(data, MSP.ANALOG, ANALOG);
  data = applyFrame(data, MSP.ATTITUDE, ATTITUDE);
  data = applyFrame(data, MSP.MOTOR, MOTOR);
  for (const sweep of RC_SWEEP) data = applyFrame(data, MSP.RC, sweep);
  data = applyFrame(data, MSP.RC, RC);
  for (let i = 0; i < 180; i++) data = applyFrame(data, MSP.RAW_IMU, imuFrame(i));
  return data;
}

export const SAMPLE_DATA = buildData();

const config = ({ p, ff, rate, telemetry }) => `# SAMPLE DATA, not from a flight controller
# version
# Betaflight / SAMPLEF405 (SMPL) 4.5.1

# feature
feature GPS
feature ${telemetry ? '' : '-'}TELEMETRY

# serial
serial 20 1 115200 57600 0 115200
serial 0 64 115200 57600 0 115200
serial 2 2 115200 57600 0 115200
serial 3 2048 115200 57600 0 115200
serial 5 128 115200 57600 0 115200

# master
set gyro_lpf1_static_hz = 0
set dshot_bidir = ON
set motor_pwm_protocol = DSHOT600
set vbat_warning_cell_voltage = 350

profile 0

set p_pitch = ${p}
set feedforward_boost = ${ff}

rateprofile 0

set roll_srate = ${rate}
`;

export const SAMPLE_BACKUP = { name: 'sample-backup.txt', text: config({ p: 47, ff: 15, rate: 67, telemetry: false }) };
export const SAMPLE_DIFF = config({ p: 52, ff: 18, rate: 67, telemetry: true });

export const SAMPLE_CAPTURE = Object.freeze({
  label: 'diff all', variant: 'betaflight', text: SAMPLE_DIFF, running: false, incomplete: false, chars: SAMPLE_DIFF.length,
});

export const SAMPLE_CLI = `
Entering CLI Mode, type 'exit' to return, or 'help'

# status
MCU F40X Clock=168MHz, Vref=3.29V, Core temp=41degC
Stack size: 2048, Stack address: 0x1000fff0
Voltage: 1624 * 0.01V (4S battery - OK)
CPU:23%, cycle time: 125, GYRO rate: 8000
Arming disable flags: RXLOSS CLI

# diff all
${SAMPLE_DIFF}
# `;
