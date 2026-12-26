/**
 * usbtmcCommandTree.js — the SCPI command palette of the USBTMC tool: common
 * commands for the detected instrument class and dialect, plus Tab completion.
 * Entries are [command, what it does]. Commands that take a value show a
 * typical one, so it can be edited on the command line before sending.
 */

const COMMON = [
  ['IEEE 488.2', [
    ['*IDN?', 'Maker, model, serial, firmware'],
    ['*OPC?', 'Returns 1 when pending operations finish'],
    ['*ESR?', 'Read and clear the event status register'],
    ['*STB?', 'Status byte'],
    ['*OPT?', 'Installed options'],
    ['*CLS', 'Clear status and the error queue'],
    ['*RST', 'Reset to the default setup'],
    ['*TST?', 'Self test (can take a while)'],
    ['*WAI', 'Wait for pending operations']
  ]],
  ['System', [
    ['SYST:ERR?', 'Next entry of the error queue'],
    ['SYST:VERS?', 'SCPI version']
  ]]
];

const colonScope = (measure) => [
  ['Acquisition', [[':RUN', 'Start acquiring'], [':STOP', 'Freeze the display'], [':SING', 'Arm one acquisition'], [':AUT', 'Autoscale']]],
  ['Vertical', [[':CHAN1:SCAL?', 'CH1 volts per division'], [':CHAN1:SCAL 1', 'Set CH1 to 1 V/div'], [':CHAN1:OFFS?', 'CH1 offset'], [':CHAN1:COUP?', 'CH1 coupling'], [':CHAN1:DISP ON', 'Show CH1']]],
  ['Timebase', [[':TIM:SCAL?', 'Seconds per division'], [':TIM:SCAL 0.001', 'Set 1 ms/div'], [':TIM:OFFS?', 'Horizontal offset']]],
  ['Trigger', [[':TRIG:EDGE:SOUR?', 'Edge trigger source'], [':TRIG:EDGE:LEV?', 'Trigger level'], [':TRIG:EDGE:SLOP?', 'Trigger slope']]],
  ['Measure', measure]
];

const SCOPE = {
  rigol: [...colonScope([[':MEAS:ITEM? VPP,CHAN1', 'Peak to peak of CH1'], [':MEAS:ITEM? FREQ,CHAN1', 'Frequency of CH1'], [':MEAS:ITEM? VAVG,CHAN1', 'Average of CH1']]), ['Waveform', [[':WAV:PRE?', 'Scaling preamble']]]],
  keysight: [...colonScope([[':MEAS:VPP? CHAN1', 'Peak to peak of CH1'], [':MEAS:FREQ? CHAN1', 'Frequency of CH1'], [':MEAS:VAV? CHAN1', 'Average of CH1']]), ['Waveform', [[':WAV:PRE?', 'Scaling preamble']]]],
  generic: colonScope([[':MEAS:VPP? CHAN1', 'Peak to peak of CH1'], [':MEAS:FREQ? CHAN1', 'Frequency of CH1']]),
  siglent: [
    ['Acquisition', [['ARM', 'Arm one acquisition'], ['STOP', 'Stop'], ['TRMD AUTO', 'Run in auto trigger mode'], ['ASET', 'Auto setup'], ['FRTR', 'Force a trigger']]],
    ['Vertical', [['C1:VDIV?', 'CH1 volts per division'], ['C1:OFST?', 'CH1 offset'], ['C1:CPL?', 'CH1 coupling']]],
    ['Timebase', [['TDIV?', 'Seconds per division'], ['SARA?', 'Sample rate']]],
    ['Measure', [['C1:PAVA? PKPK', 'Peak to peak of CH1'], ['C1:PAVA? FREQ', 'Frequency of CH1']]]
  ],
  tek: [
    ['Acquisition', [['ACQUIRE:STATE RUN', 'Start acquiring'], ['ACQUIRE:STATE STOP', 'Stop'], ['AUTOSET EXECUTE', 'Autoset'], ['TRIGGER FORCE', 'Force a trigger']]],
    ['Vertical', [['CH1:SCALE?', 'CH1 volts per division'], ['CH1:POSITION?', 'CH1 position']]],
    ['Timebase', [['HORIZONTAL:SCALE?', 'Seconds per division']]],
    ['Measure', [['MEASUREMENT:IMMED:VALUE?', 'Immediate measurement']]]
  ]
};

const DMM = [
  ['Measure', [['MEAS:VOLT:DC?', 'DC voltage'], ['MEAS:VOLT:AC?', 'AC voltage'], ['MEAS:CURR:DC?', 'DC current'], ['MEAS:CURR:AC?', 'AC current'], ['MEAS:RES?', '2-wire resistance'], ['MEAS:FRES?', '4-wire resistance'], ['MEAS:FREQ?', 'Frequency'], ['MEAS:CAP?', 'Capacitance'], ['MEAS:TEMP?', 'Temperature']]],
  ['Configure and trigger', [['CONF?', 'Current function and range'], ['CONF:VOLT:DC', 'Select DC volts'], ['READ?', 'Trigger and read'], ['FETC?', 'Fetch the last reading']]]
];

const PSU = {
  rigol: [
    ['Setpoints', [[':APPL? CH1', 'CH1 setpoint'], [':APPL CH1,3.3,0.5', 'Set CH1 to 3.3 V, 0.5 A']]],
    ['Output', [[':OUTP? CH1', 'CH1 output state'], [':OUTP CH1,ON', 'CH1 output on'], [':OUTP CH1,OFF', 'CH1 output off']]],
    ['Measure', [[':MEAS:ALL? CH1', 'Voltage, current, power'], [':MEAS:VOLT? CH1', 'Output voltage'], [':MEAS:CURR? CH1', 'Output current']]]
  ],
  siglent: [
    ['Setpoints', [['CH1:VOLT?', 'CH1 voltage setpoint'], ['CH1:CURR?', 'CH1 current limit'], ['CH1:VOLT 3.3', 'Set 3.3 V'], ['CH1:CURR 0.5', 'Limit 0.5 A']]],
    ['Output', [['OUTP CH1,ON', 'CH1 output on'], ['OUTP CH1,OFF', 'CH1 output off']]],
    ['Measure', [['MEAS:VOLT? CH1', 'Output voltage'], ['MEAS:CURR? CH1', 'Output current']]]
  ],
  generic: [
    ['Setpoints', [['INST:NSEL 1', 'Select channel 1'], ['VOLT?', 'Voltage setpoint'], ['CURR?', 'Current limit'], ['VOLT 3.3', 'Set 3.3 V'], ['CURR 0.5', 'Limit 0.5 A']]],
    ['Output', [['OUTP?', 'Output state'], ['OUTP ON', 'Output on'], ['OUTP OFF', 'Output off']]],
    ['Measure', [['MEAS:VOLT?', 'Output voltage'], ['MEAS:CURR?', 'Output current']]]
  ]
};

const AWG = {
  siglent: [['Waveform', [['C1:BSWV?', 'CH1 waveform settings'], ['C1:BSWV WVTP,SINE,FRQ,1000,AMP,1', '1 kHz sine, 1 V']]], ['Output', [['C1:OUTP ON', 'Output on'], ['C1:OUTP OFF', 'Output off']]]],
  rigol: [['Waveform', [[':SOUR1:APPL?', 'CH1 waveform settings'], [':SOUR1:APPL:SIN 1000,1,0,0', '1 kHz sine, 1 V']]], ['Output', [[':OUTP1 ON', 'Output on'], [':OUTP1 OFF', 'Output off']]]],
  generic: [['Waveform', [['APPL?', 'Waveform settings'], ['FUNC SIN', 'Sine'], ['FREQ 1000', '1 kHz'], ['VOLT 1', '1 V amplitude']]], ['Output', [['OUTP ON', 'Output on'], ['OUTP OFF', 'Output off']]]]
};

const BY_KIND = { scope: SCOPE, dmm: DMM, psu: PSU, awg: AWG };

/** [{ group, items: [{ cmd, help }] }] for a profile from detectProfile(), narrowed by `filter`. */
export function commandTree(profile, filter = '') {
  const table = BY_KIND[profile?.kind];
  const specific = !table ? [] : Array.isArray(table) ? table : table[profile.family] || table.generic;
  const want = filter.trim().toLowerCase();
  return [...specific, ...COMMON]
    .map(([group, items]) => ({
      group,
      items: items
        .filter(([cmd, help]) => !want || `${cmd} ${help} ${group}`.toLowerCase().includes(want))
        .map(([cmd, help]) => ({ cmd, help }))
    }))
    .filter((g) => g.items.length);
}

/** Every command in the tree, for completion. */
export const allCommands = (profile) => commandTree(profile).flatMap((g) => g.items.map((i) => i.cmd));

/**
 * The `index`-th command that starts with `stem` (wrapping around), or null.
 * Pressing Tab again with the next index steps through the matches.
 */
export function completeCommand(stem, commands, index = 0) {
  const want = stem.toLowerCase();
  if (!want) return null;
  const hits = [...new Set(commands)].filter((c) => c.toLowerCase().startsWith(want));
  return hits.length ? hits[index % hits.length] : null;
}
