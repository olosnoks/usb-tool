/**
 * Static sample machines for the G-code Sender's "Sample" mode. Invented data,
 * nothing here came from hardware and nothing here is ever sent anywhere.
 */
import { prepareGcodeLines } from '../../utils/gcodeSender';

const circle = (cx, cy, r) => [
  `G0 X${cx + r} Y${cy}`,
  'G1 Z-1.5 F200',
  `G2 X${cx + r} Y${cy} I${-r} J0 F600`,
  'G0 Z5',
];

/** A small mounting plate: rounded outline, four holes, a centre bore and a slot. */
export const SAMPLE_PLATE_GCODE = [
  '; sample mounting plate 100 x 60 mm',
  'G21 ; millimetres',
  'G90',
  'G17',
  'M3 S10000',
  'G0 Z5',
  ...circle(12, 12, 4),
  ...circle(88, 12, 4),
  ...circle(88, 48, 4),
  ...circle(12, 48, 4),
  ...circle(50, 30, 14),
  '(slot)',
  'G0 X24 Y26',
  'G1 Z-1.5 F200',
  'G1 X24 Y34 F600',
  'G2 X28 Y34 I2 J0',
  'G1 X28 Y26',
  'G2 X24 Y26 I-2 J0',
  'G0 Z5',
  '(outline)',
  'G0 X5 Y0',
  'G1 Z-1.5 F200',
  'G1 X95 Y0 F600',
  'G3 X100 Y5 I0 J5',
  'G1 X100 Y55',
  'G3 X95 Y60 I-5 J0',
  'G1 X5 Y60',
  'G3 X0 Y55 I0 J-5',
  'G1 X0 Y5',
  'G3 X5 Y0 I5 J0',
  'G0 Z5',
  'M5',
  'G0 X0 Y0',
  'M30',
].join('\n');

const plate = prepareGcodeLines(SAMPLE_PLATE_GCODE);

const logOf = (rows) => rows.map(([dir, text], i) => ({ id: `s${i}`, dir, text }));

const SETTINGS = [
  [0, '10', 'Step pulse, usec'], [20, '1', 'Soft limits enable'], [22, '1', 'Homing cycle enable'],
  [30, '10000', 'Max spindle speed, RPM'], [100, '800.000', 'X steps/mm'], [101, '800.000', 'Y steps/mm'],
  [102, '800.000', 'Z steps/mm'], [110, '2000.000', 'X max rate, mm/min'], [111, '2000.000', 'Y max rate, mm/min'],
  [112, '600.000', 'Z max rate, mm/min'], [130, '300.000', 'X max travel, mm'], [131, '200.000', 'Y max travel, mm'],
].map(([id, value, comment]) => ({ id, value, comment }));

const tempHistory = Array.from({ length: 90 }, (_, i) => {
  const t = i * 3;
  const ramp = (target, tau) => +(target - (target - 22) * Math.exp(-t / tau)).toFixed(2);
  return { t, hotend: ramp(210, 45), hotendTarget: 210, bed: ramp(60, 70), bedTarget: 60 };
});

const PRINT_GCODE = [
  'G21', 'G90', 'M82', 'M140 S60', 'M104 S210', 'G28', 'M190 S60', 'M109 S210', 'G92 E0', 'G1 Z0.2 F600',
  ...Array.from({ length: 5 }, (_, i) => {
    const a = 20 + i * 4;
    const b = 80 - i * 4;
    return [`G0 X${a} Y${a} F6000`, `G1 X${b} Y${a} E${i + 1} F1500`, `G1 X${b} Y${b} E${i + 2}`, `G1 X${a} Y${b} E${i + 3}`, `G1 X${a} Y${a} E${i + 4}`];
  }).flat(),
  'G1 Z10', 'M104 S0', 'M140 S0',
];

const progress = (done, total) => ({
  state: 'running', reason: null, total, done, percent: (done / total) * 100, resends: 0, errors: 0,
});

export const GCODE_SAMPLES = {
  grbl: {
    label: 'Sample CNC (GRBL)',
    firmware: 'grbl',
    version: '1.1h',
    fileName: 'sample-mounting-plate.nc',
    commands: plate.commands,
    skipped: plate.skipped,
    status: {
      state: 'Run', substate: null, mpos: [-226, -128.343, -21.5], wpos: [64, 31.657, -1.5], wco: [-290, -160, -20],
      feed: 600, speed: 10000, overrides: { feed: 100, rapid: 100, spindle: 100 }, buffer: { planner: 3, rx: 42 }, pins: null,
    },
    settings: SETTINGS,
    progress: progress(23, plate.commands.length),
    elapsedMs: 96000,
    log: logOf([
      ['sys', 'Sample data. No machine is connected and nothing is sent.'],
      ['rx', "Grbl 1.1h ['$' for help]"],
      ['tx', '$I'], ['rx', '[VER:1.1h.20190825:]'], ['rx', 'ok'],
      ['tx', '$H'], ['rx', 'ok'],
      ['tx', 'G10 L20 P1 X0 Y0 Z0'], ['rx', 'ok'],
      ['sys', `Streaming ${plate.commands.length} commands (character-counted 127-byte buffer).`],
      ['tx', 'G21'], ['tx', 'G90'], ['tx', 'G17'], ['tx', 'M3 S10000'], ['tx', 'G0 Z5'],
    ]),
  },
  marlin: {
    label: 'Sample printer (Marlin)',
    firmware: 'marlin',
    version: '2.1.2',
    fileName: 'sample-square.gcode',
    commands: PRINT_GCODE,
    skipped: 0,
    position: [68, 24, 0.2],
    temps: { hotends: [{ index: 0, actual: 209.52, target: 210 }], bed: { actual: 58.9, target: 60 }, chamber: null },
    tempHistory,
    progress: progress(17, PRINT_GCODE.length),
    elapsedMs: 270000,
    log: logOf([
      ['sys', 'Sample data. No printer is connected and nothing is sent.'],
      ['tx', 'M115'], ['rx', 'FIRMWARE_NAME:Marlin 2.1.2 (sample) MACHINE_TYPE:Sample EXTRUDER_COUNT:1'], ['rx', 'ok'],
      ['tx', 'M155 S3'], ['rx', 'ok'],
      ['rx', ' T:209.52 /210.00 B:58.90 /60.00 @:64 B@:32'],
      ['tx', 'N11 G0 X24 Y24 F6000*30'],
    ]),
  },
};
