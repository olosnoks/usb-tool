/*
 * Sample receiver for the PortaPack Mayhem tool: a few made-up carriers over a
 * deterministic noise floor, so every panel can be explored without a radio.
 * Nothing here is measured, and the sample driver never talks to hardware.
 */
import { MayhemPortaPackDriver, HACKRF_FREQ_MIN, HACKRF_FREQ_MAX } from '../../utils/mayhemDriver';

export const SAMPLE_REASON = 'Sample receiver: nothing is sent to hardware.';
export const SAMPLE_FLOOR_DB = -78;
export const SAMPLE_START_HZ = 433920000;

/** Made-up carriers: centre, level (dBFS), width, and how often they are keyed (1 = always). */
export const SAMPLE_CARRIERS = [
  { hz: 91300000, db: -28, widthHz: 180000, duty: 1 },
  { hz: 97700000, db: -36, widthHz: 180000, duty: 1 },
  { hz: 104100000, db: -44, widthHz: 180000, duty: 1 },
  { hz: 121500000, db: -52, widthHz: 8000, duty: 0.3 },
  { hz: 145500000, db: -41, widthHz: 12000, duty: 0.5 },
  { hz: 162400000, db: -33, widthHz: 14000, duty: 1 },
  { hz: 433420000, db: -48, widthHz: 12000, duty: 0.6 },
  { hz: 433920000, db: -24, widthHz: 40000, duty: 0.4 },
  { hz: 434300000, db: -40, widthHz: 12000, duty: 1 },
  { hz: 434650000, db: -55, widthHz: 90000, duty: 0.25 },
  { hz: 868300000, db: -38, widthHz: 125000, duty: 0.3 },
  { hz: 915000000, db: -46, widthHz: 125000, duty: 0.35 },
  { hz: 1090000000, db: -50, widthHz: 900000, duty: 0.2 }
];

// Small integer hash to 0..1: the same inputs always give the same "noise".
function hash(a, b) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const keyed = (index, duty, row) => duty >= 1 || hash(index + 101, Math.floor(row / 9)) < duty;

/**
 * One spectrum frame of `bins` dBFS values covering [loHz, hiHz].
 * Row 0 (the newest) has every carrier keyed so it can be seen in the trace.
 */
export function sampleSpectrum(loHz, hiHz, bins = 1024, row = 0) {
  const out = new Float32Array(bins);
  const step = (hiHz - loHz) / bins;
  for (let i = 0; i < bins; i++) out[i] = SAMPLE_FLOOR_DB + (hash(i, row) - 0.5) * 7;
  SAMPLE_CARRIERS.forEach((c, n) => {
    if (row !== 0 && !keyed(n, c.duty, row)) return;
    // A carrier narrower than a bin still has to show up in one.
    const half = Math.max(c.widthHz / 2, step);
    const first = Math.max(0, Math.floor((c.hz - half * 2 - loHz) / step));
    const last = Math.min(bins - 1, Math.ceil((c.hz + half * 2 - loHz) / step));
    for (let i = first; i <= last; i++) {
      const x = Math.abs(loHz + (i + 0.5) * step - c.hz) / half;
      const v = c.db - 14 * x * x * x * x + (hash(i + 7, row) - 0.5) * 3;
      if (v > out[i]) out[i] = v;
    }
  });
  return out;
}

/** A MayhemPortaPackDriver whose controls only change its own numbers. */
export function createSampleDriver() {
  const d = new MayhemPortaPackDriver();
  d.connectionType = 'sample';
  d.frequency = SAMPLE_START_HZ;
  d.rssi = -24;
  d.sendCommand = async (cmd) => {
    d.log(`> ${cmd}`, 'sent');
    const [action, value] = String(cmd).trim().toLowerCase().split(/\s+/);
    const n = Number(value);
    if (action === 'freq' && Number.isFinite(n)) d.frequency = Math.max(HACKRF_FREQ_MIN, Math.min(HACKRF_FREQ_MAX, Math.round(n)));
    else if (action === 'lna' && Number.isFinite(n)) d.lnaGain = n;
    else if (action === 'vga' && Number.isFinite(n)) d.vgaGain = n;
    else if (action === 'amp') d.amp = value === '1' ? 14 : 0;
    else if (action === 'rate' && Number.isFinite(n)) d.sampleRate = n;
    else if (action === 'agc') d.agcEnabled = value !== '0' && value !== 'off';
    else { d.log(`${SAMPLE_REASON} '${action}' needs a real radio.`, 'warning'); return; }
    d.log(`${SAMPLE_REASON} (setting kept in the browser only)`, 'info');
    d.notifyState();
  };
  d.disconnect = async () => {};
  return d;
}
