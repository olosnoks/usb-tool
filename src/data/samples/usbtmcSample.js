/**
 * Sample instruments for the USBTMC tool: invented identities, canned SCPI
 * replies and computed (deterministic) data. Nothing here came from hardware;
 * the tool shows its sample banner the whole time one is loaded.
 */

const ERROR_ENTRY = '-113,"Undefined header"';

const common = (idn) => ({
  '*IDN?': idn,
  '*OPC?': '1',
  '*ESR?': '32',
  '*STB?': '4',
  '*OPT?': '0',
  '*TST?': '0',
  'SYST:ERR?': '0,"No error"',
  'SYST:VERS?': '1999.0'
});

export const SAMPLE_INSTRUMENTS = {
  scope: {
    label: 'Oscilloscope',
    idn: 'Example Instruments,SAMPLE-SCOPE 4,SAMPLE,0.0.0',
    replies: {
      ':TIM:SCAL?': '5.000E-04',
      ':TIM:OFFS?': '0',
      ':CHAN1:SCAL?': '1.000E+00',
      ':CHAN1:OFFS?': '0.000E+00',
      ':CHAN1:COUP?': 'DC',
      ':CHAN2:SCAL?': '5.000E-01',
      ':CHAN2:OFFS?': '0.000E+00',
      ':MEAS:VPP? CHAN1': '3.56E+00',
      ':MEAS:FREQ? CHAN1': '1.000E+03',
      ':TRIG:EDGE:SOUR?': 'CHAN1',
      ':TRIG:EDGE:LEV?': '1.650E+00',
      ':TRIG:EDGE:SLOP?': 'POS'
    }
  },
  dmm: {
    label: 'Multimeter',
    idn: 'Example Instruments,SAMPLE-DMM 6,SAMPLE,0.0.0',
    replies: {
      'MEAS:VOLT:DC?': '+3.30214E+00',
      'MEAS:VOLT:AC?': '+1.20500E-02',
      'MEAS:CURR:DC?': '+1.52300E-02',
      'MEAS:RES?': '+9.98700E+03',
      'MEAS:FREQ?': '+1.00002E+03',
      'READ?': '+3.30214E+00',
      'CONF?': '"VOLT +1.000000E+01,+3.000000E-06"'
    }
  },
  psu: {
    label: 'Power supply',
    idn: 'Example Instruments,SAMPLE-SUPPLY 3,SAMPLE,0.0.0',
    replies: {
      'VOLT?': '3.300',
      'CURR?': '0.500',
      'OUTP?': '1',
      'MEAS:VOLT?': '3.2987',
      'MEAS:CURR?': '0.1274'
    }
  }
};

/** An instrument-shaped object answering from the tables above. */
export function createSampleInstrument(kind) {
  const def = SAMPLE_INSTRUMENTS[kind] || SAMPLE_INSTRUMENTS.scope;
  const replies = { ...common(def.idn), ...def.replies };
  return {
    sample: true,
    async query(command) {
      const answer = replies[command.trim().toUpperCase()];
      if (answer === undefined) throw new Error(`The sample instrument has no canned reply for ${command.trim()}.`);
      return answer;
    }
  };
}

const N = 1000;
const XINC = 5e-6; // 5 ms of record at 200 kSa/s
const times = () => Float64Array.from({ length: N }, (_, i) => (i - N / 2) * XINC);

/** CH1: 1 kHz square wave with edge ringing. CH2: 1 kHz sine, delayed. */
export function sampleWaveforms() {
  const t = times();
  const square = Float64Array.from(t, (x) => {
    const phase = ((x * 1000) % 1 + 1) % 1;
    const since = (phase % 0.5) / 1000; // seconds since the last edge
    const ring = 0.45 * Math.exp(-since / 40e-6) * Math.sin(2 * Math.PI * 22000 * since);
    return phase < 0.5 ? 3.3 - ring : ring;
  });
  const sine = Float64Array.from(t, (x) => 1.2 * Math.sin(2 * Math.PI * 1000 * x - 1.1));
  const wave = (volts, n) => ({ times: t, volts, xinc: XINC, points: N, source: `SAMPLE CH${n}`, formula: 'computed' });
  return { 1: wave(square, 1), 2: wave(sine, 2) };
}

export const SAMPLE_SCOPE_SETTINGS = {
  timebase: 5e-4,
  channels: { 1: { scale: 1, offset: 0 }, 2: { scale: 0.5, offset: 0 } },
  error: null
};

/** A drawn stand-in for a scope's screen dump, marked as a sample. */
export function sampleScreen() {
  const { 1: a, 2: b } = sampleWaveforms();
  const path = (w, mid, k) => Array.from(w.volts, (v, i) => `${i ? 'L' : 'M'}${(i * 0.64).toFixed(1)},${(mid - v * k).toFixed(1)}`).join('');
  const grid = [
    ...Array.from({ length: 11 }, (_, i) => `M${i * 64},0V384`),
    ...Array.from({ length: 9 }, (_, i) => `M0,${i * 48}H640`)
  ].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 384" width="640" height="384"><rect width="640" height="384" fill="black"/><path d="${grid}" stroke="dimgray" fill="none"/><path d="${path(a, 240, 48)}" stroke="gold" stroke-width="1.5" fill="none"/><path d="${path(b, 240, 96)}" stroke="cyan" stroke-width="1.5" fill="none"/><text x="10" y="20" fill="white" font-family="monospace" font-size="14">SAMPLE SCREEN - CH1 1 V/div - CH2 500 mV/div - 500 us/div</text></svg>`;
  return { mime: 'image/svg+xml', url: `data:image/svg+xml,${encodeURIComponent(svg)}` };
}

const START = Date.UTC(2026, 0, 1, 9, 0, 0);

/** 120 readings, 0.5 s apart: a slow ripple around the canned value. */
export function sampleReadings(kind) {
  const base = kind === 'psu' ? 3.2987 : 3.30214;
  return Array.from({ length: 120 }, (_, i) => ({
    t: i * 0.5,
    at: new Date(START + i * 500).toISOString(),
    v: Number((base + 0.004 * Math.sin(i / 7) + 0.0015 * Math.sin(i / 1.7) + (i === 83 ? 0.011 : 0)).toFixed(5))
  }));
}

export const SAMPLE_PSU_READBACK = { volts: 3.2987, amps: 0.1274 };
export const SAMPLE_STB = 0x04; // EAV: something is waiting in the error queue
export const SAMPLE_ERRORS = [ERROR_ENTRY];

/** The exchange that "happened" before the sample was opened. */
export function sampleExchanges(kind) {
  const def = SAMPLE_INSTRUMENTS[kind] || SAMPLE_INSTRUMENTS.scope;
  const first = Object.entries(def.replies)[0];
  return [
    { dir: 'out', text: '*IDN?' },
    { dir: 'in', text: def.idn, ms: 4 },
    { dir: 'out', text: first[0] },
    { dir: 'in', text: first[1], ms: 3 },
    { dir: 'out', text: 'MEAS:BOGUS?' },
    { dir: 'err', text: `Instrument error: ${ERROR_ENTRY}` }
  ];
}
