// Sample device for the USB Power Meter: ten minutes of an invented phone charge,
// one reading a second. Nothing here came from a meter.

export const SAMPLE_START_MS = Date.UTC(2026, 0, 15, 9, 0, 0);
export const SAMPLE_SECONDS = 600;

/** Deterministic ripple, so the sample is the same every time. */
const ripple = (t, k) => Math.sin(t * 1.7 + k) * 0.6 + Math.sin(t * 0.31 + 2 * k) * 0.4;

export function buildPowerMeterSample() {
  const rows = [];
  let mAh = 0;
  let mWh = 0;
  for (let t = 0; t <= SAMPLE_SECONDS; t++) {
    const negotiated = t >= 14;
    let amps;
    if (!negotiated) amps = 0.48 + 0.02 * ripple(t, 1);
    else if (t < 40) amps = 0.5 + ((t - 14) / 26) * 1.3;
    else if (t < 330) amps = 1.8 + 0.035 * ripple(t, 2);
    else amps = 0.35 + 1.45 * Math.exp(-(t - 330) / 110) + 0.02 * ripple(t, 3);
    // Two short bursts, as when the phone's screen wakes.
    if ((t >= 172 && t < 178) || (t >= 262 && t < 266)) amps += 0.22;
    const volts = (negotiated ? 9.08 - 0.09 * amps : 5.09 - 0.11 * amps) + 0.006 * ripple(t, 4);
    const watts = volts * amps;
    const tempC = Math.round((27 + 14 * (1 - Math.exp(-t / 190)) - (t > 380 ? (t - 380) * 0.015 : 0)) * 10) / 10;
    if (t > 0) { mAh += amps / 3.6; mWh += watts / 3.6; }
    rows.push({
      tMs: SAMPLE_START_MS + t * 1000,
      source: 'sample',
      model: 'Sample meter',
      volts,
      amps,
      watts,
      tempC,
      dPlus: negotiated ? 3.28 + 0.01 * ripple(t, 5) : 0.61,
      dMinus: negotiated ? 0.6 + 0.01 * ripple(t, 6) : 0.02,
      deviceMah: mAh,
      deviceMwh: mWh,
    });
  }
  return rows;
}

/** The sample meter's stored data groups (group 0 is the one in use). */
export function sampleGroups(rows) {
  const last = rows[rows.length - 1];
  const stored = [[last.deviceMah, last.deviceMwh], [1520.4, 7810.2], [86.15, 431.9]];
  return Array.from({ length: 10 }, (_, index) => ({ index, mAh: stored[index]?.[0] ?? 0, mWh: stored[index]?.[1] ?? 0 }));
}
