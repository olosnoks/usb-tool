// One colour per pin function, as complete class strings (Tailwind cannot see built names).
// svg: the chip box in a drawing; line: a wire; html: the chip in the page.
export const PIN_COLORS = {
  power: { short: 'PWR', svg: 'fill-rose-500/30 stroke-rose-400', line: 'stroke-rose-400', html: 'border-rose-500/60 bg-rose-500/20 text-rose-200' },
  ground: { short: 'GND', svg: 'fill-slate-500/30 stroke-slate-400', line: 'stroke-slate-400', html: 'border-slate-500 bg-slate-700/50 text-slate-100' },
  uart: { short: 'UART', svg: 'fill-amber-500/30 stroke-amber-400', line: 'stroke-amber-400', html: 'border-amber-500/60 bg-amber-500/20 text-amber-200' },
  i2c: { short: 'I2C', svg: 'fill-violet-500/30 stroke-violet-400', line: 'stroke-violet-400', html: 'border-violet-500/60 bg-violet-500/20 text-violet-200' },
  spi: { short: 'SPI', svg: 'fill-sky-500/30 stroke-sky-400', line: 'stroke-sky-400', html: 'border-sky-500/60 bg-sky-500/20 text-sky-200' },
  adc: { short: 'ADC', svg: 'fill-emerald-500/30 stroke-emerald-400', line: 'stroke-emerald-400', html: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200' },
  strap: { short: 'STRAP', svg: 'fill-orange-500/30 stroke-orange-400', line: 'stroke-orange-400', html: 'border-orange-500/60 bg-orange-500/20 text-orange-200' },
  usb: { short: 'USB', svg: 'fill-cyan-500/30 stroke-cyan-400', line: 'stroke-cyan-400', html: 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200' },
  debug: { short: 'JTAG', svg: 'fill-pink-500/30 stroke-pink-400', line: 'stroke-pink-400', html: 'border-pink-500/60 bg-pink-500/20 text-pink-200' },
  ctrl: { short: 'CTRL', svg: 'fill-yellow-500/30 stroke-yellow-400', line: 'stroke-yellow-400', html: 'border-yellow-500/60 bg-yellow-500/20 text-yellow-200' },
  gpio: { short: 'GPIO', svg: 'fill-teal-500/20 stroke-teal-500', line: 'stroke-teal-400', html: 'border-teal-500/50 bg-teal-500/10 text-teal-200' },
  nc: { short: 'N/C', svg: 'fill-slate-800/60 stroke-slate-600', line: 'stroke-slate-500', html: 'border-slate-700 bg-slate-900 text-slate-300' },
};

/** Badge classes for a board's logic level: 5 V stands out in rose, 3.3 V in emerald. */
export function levelClass(level) {
  if (level === '3.3 V') return 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200';
  if (level === '5 V' || level === 'RS-232') return 'border-rose-500/60 bg-rose-500/15 text-rose-200';
  return 'border-amber-500/60 bg-amber-500/15 text-amber-200';
}
