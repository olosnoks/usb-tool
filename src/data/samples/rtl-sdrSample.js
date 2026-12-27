/**
 * Sample data for the RTL-SDR Receiver: a synthetic spectrum of a few made-up
 * carriers in the FM broadcast band. Deterministic and cheap; it is not a
 * recording of any station.
 */

export const SAMPLE_CENTER_HZ = 100000000;
export const SAMPLE_OFFSET_HZ = 300000;
export const SAMPLE_RATE_HZ = 2048000;
export const SAMPLE_FLOOR_DB = -62;

export const SAMPLE_CARRIERS = Object.freeze([
  { hz: 88100000, db: -30, width: 150000 },
  { hz: 98000000, db: -33, width: 150000 },
  { hz: 99300000, db: -38, width: 140000 },
  { hz: 99750000, db: -51, width: 30000 },
  { hz: 100300000, db: -27, width: 160000 },
  { hz: 100800000, db: -43, width: 130000 },
  { hz: 107900000, db: -35, width: 150000 },
]);

// Repeatable noise in 0..1 from two integers.
const noise = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** dB values for `bins` bins, lowest frequency first, like DspCore's spectrum. */
export function sampleSpectrum({ centerHz = SAMPLE_CENTER_HZ, sampleRate = SAMPLE_RATE_HZ, bins = 1024, frame = 0 } = {}) {
  const out = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    const hz = centerHz - sampleRate / 2 + ((i + 0.5) / bins) * sampleRate;
    let db = SAMPLE_FLOOR_DB + (noise(i, frame) - 0.5) * 6;
    for (const c of SAMPLE_CARRIERS) {
      const x = Math.abs(hz - c.hz) / (c.width / 2);
      if (x >= 2) continue;
      const swell = 3 * Math.sin(frame / 9 + c.hz / 1e5);
      const level = c.db - 10 * x * x + swell - noise(i + 13, frame) * 9;
      if (level > db) db = level;
    }
    out[i] = db;
  }
  return out;
}
