export const fmtTime = (seconds) => {
  const a = Math.abs(seconds);
  if (a === 0) return '0 s';
  if (a >= 1) return `${seconds.toFixed(3)} s`;
  if (a >= 1e-3) return `${(seconds * 1e3).toFixed(3)} ms`;
  if (a >= 1e-6) return `${(seconds * 1e6).toFixed(2)} µs`;
  return `${(seconds * 1e9).toFixed(0)} ns`;
};
export const fmtHz = (hz) => (hz >= 1e6 ? `${(hz / 1e6).toFixed(3)} MHz` : hz >= 1e3 ? `${(hz / 1e3).toFixed(2)} kHz` : `${hz.toFixed(1)} Hz`);

// Probe colours, one static class set per channel (cycling every 8).
export const CHANNEL_CLASSES = [
  { stroke: 'stroke-sky-400', text: 'text-sky-300', swatch: 'bg-sky-400' },
  { stroke: 'stroke-amber-400', text: 'text-amber-300', swatch: 'bg-amber-400' },
  { stroke: 'stroke-emerald-400', text: 'text-emerald-300', swatch: 'bg-emerald-400' },
  { stroke: 'stroke-violet-400', text: 'text-violet-300', swatch: 'bg-violet-400' },
  { stroke: 'stroke-rose-400', text: 'text-rose-300', swatch: 'bg-rose-400' },
  { stroke: 'stroke-cyan-400', text: 'text-cyan-300', swatch: 'bg-cyan-400' },
  { stroke: 'stroke-orange-400', text: 'text-orange-300', swatch: 'bg-orange-400' },
  { stroke: 'stroke-pink-400', text: 'text-pink-300', swatch: 'bg-pink-400' }
];
export const channelClass = (i) => CHANNEL_CLASSES[i % CHANNEL_CLASSES.length];
