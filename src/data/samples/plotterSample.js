/**
 * Sample signal source for the Oscilloscope Plotter: an invented, static, deterministic
 * recording (2 s at 1 kHz). Nothing here was measured on hardware.
 */
export const SAMPLE_RATE_HZ = 1000;
const COUNT = 2000;
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

export const SAMPLE_NAMES = ['sine', 'square', 'rc', 'noisy'];
export const SAMPLE_CHANNEL_CFG = Object.fromEntries(SAMPLE_NAMES.map((_, i) => [i, { unit: 'V' }]));

function build() {
  const points = [];
  let seed = 12345;
  let rc = 0;
  for (let i = 0; i < COUNT; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const noise = seed / 2147483648 - 0.5;
    const sine = 1.65 + 1.5 * Math.sin((2 * Math.PI * 20 * i) / SAMPLE_RATE_HZ);
    const square = i % 100 < 50 ? 3.3 : 0; // 10 Hz, 50 % duty
    rc += (square - rc) * (1 - Math.exp(-1 / 15)); // 15 ms RC low-pass of the square wave
    const noisy = 1 + 0.4 * Math.sin((2 * Math.PI * 5 * i) / SAMPLE_RATE_HZ) + noise * 0.6;
    points.push({ t: T0 + i, values: [sine, square, rc, noisy].map((v) => Math.round(v * 1000) / 1000) });
  }
  return points;
}

export const SAMPLE_POINTS = build();
