/**
 * Sample telemetry stream for the Telemetry Gauges "Load sample" control.
 * Invented, deterministic text lines in the shapes real firmware prints; they go through
 * the same parser as serial data. No device produced them.
 */
const r1 = (n) => Math.round(n * 10) / 10;

export function buildSampleLines(count = 120) {
  const lines = ['rst:0x1 (POWERON_RESET),boot:0x13', 'sensor node ready'];
  for (let i = 0; i < count; i++) {
    const p = i / (count - 1);
    // One pull away from idle, a gear change, then easing off.
    const rpm = Math.round(p < 0.45 ? 900 + 12600 * p : p < 0.55 ? 6570 - 25000 * (p - 0.45) : 4070 + 8000 * (p - 0.55));
    const speed = r1(118 * Math.sin((p * Math.PI) / 2) ** 1.4);
    const coolant = r1(72 + 33 * p + 1.2 * Math.sin(i / 7));
    const oil = r1(18 + rpm / 130 + 2 * Math.sin(i / 5));
    const volts = r1(13.9 + 0.35 * Math.sin(i / 9));
    const fuel = r1(64 - 9 * p);
    lines.push(`rpm=${rpm} speed=${speed} coolant=${coolant} oil=${oil} volts=${volts} fuel=${fuel}`);
    if (i % 4 === 3) lines.push(`{"pitch":${r1(7 * Math.sin(i / 13))},"roll":${r1(16 * Math.sin(i / 17))}}`);
  }
  return lines;
}

/** Gauge names, units, ranges and thresholds that go with the sample stream. */
export const SAMPLE_CONFIG = {
  rpm: { label: 'Engine', unit: 'rpm', gauge: 'dial', min: 0, max: 8000, warnHigh: 5500, alarmHigh: 6500 },
  speed: { label: 'Speed', unit: 'km/h', gauge: 'dial', min: 0, max: 160 },
  coolant: { label: 'Coolant', unit: '°C', gauge: 'dial', min: 40, max: 130, warnHigh: 100, alarmHigh: 112 },
  oil: { label: 'Oil press', unit: 'psi', gauge: 'dial', min: 0, max: 100, alarmLow: 15, warnLow: 25 },
  volts: { label: 'Battery', unit: 'V', gauge: 'bar', min: 8, max: 16, alarmLow: 11.5, warnLow: 12.2, warnHigh: 14.8 },
  fuel: { label: 'Fuel', unit: '%', gauge: 'bar', min: 0, max: 100, alarmLow: 8, warnLow: 20 },
  pitch: { label: 'Pitch', unit: '°' },
  roll: { label: 'Roll', unit: '°' },
};
