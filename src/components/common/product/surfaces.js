// Shell background textures. Each is drawn with currentColor on its own layer, so
// it follows the app theme; full static class strings only (see accents.js).
export const SURFACES = {
  flat: null,
  brushed: 'text-slate-300 opacity-[0.07] bg-[repeating-linear-gradient(180deg,currentColor_0_1px,transparent_1px_3px),linear-gradient(105deg,transparent_20%,currentColor_50%,transparent_80%)]',
  grid: 'text-slate-400 opacity-[0.09] bg-[linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] bg-[length:24px_24px]',
  scanline: 'text-slate-300 opacity-[0.07] bg-[repeating-linear-gradient(0deg,currentColor_0_1px,transparent_1px_4px)]',
  paper: 'text-slate-200 opacity-[0.12] bg-[radial-gradient(currentColor_0.6px,transparent_1px),radial-gradient(currentColor_0.6px,transparent_1px)] bg-[length:7px_7px,11px_11px]',
  carbon: 'text-slate-500 opacity-[0.16] bg-[linear-gradient(45deg,currentColor_25%,transparent_25%_75%,currentColor_75%),linear-gradient(45deg,currentColor_25%,transparent_25%_75%,currentColor_75%)] bg-[length:8px_8px] bg-[position:0_0,4px_4px]',
};
