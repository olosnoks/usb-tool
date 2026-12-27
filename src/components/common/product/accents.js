// Accent lookup for the product kit. Every value is a complete, static class
// string: Tailwind only emits classes it can read in the source, so never build
// one from parts (`text-${hue}-300` would produce nothing).
import { createContext, createElement, isValidElement, useContext } from 'react';

export const ACCENTS = {
  cyan: {
    text: 'text-cyan-300', border: 'border-cyan-500/40', bg: 'bg-cyan-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-cyan-500/60', solid: 'bg-cyan-400 hover:bg-cyan-300 text-slate-950',
  },
  amber: {
    text: 'text-amber-300', border: 'border-amber-500/40', bg: 'bg-amber-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-amber-500/60', solid: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
  },
  emerald: {
    text: 'text-emerald-300', border: 'border-emerald-500/40', bg: 'bg-emerald-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-emerald-500/60', solid: 'bg-emerald-400 hover:bg-emerald-300 text-slate-950',
  },
  rose: {
    text: 'text-rose-300', border: 'border-rose-500/40', bg: 'bg-rose-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-rose-500/60', solid: 'bg-rose-400 hover:bg-rose-300 text-slate-950',
  },
  violet: {
    text: 'text-violet-300', border: 'border-violet-500/40', bg: 'bg-violet-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-violet-500/60', solid: 'bg-violet-400 hover:bg-violet-300 text-slate-950',
  },
  sky: {
    text: 'text-sky-300', border: 'border-sky-500/40', bg: 'bg-sky-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-sky-500/60', solid: 'bg-sky-400 hover:bg-sky-300 text-slate-950',
  },
  orange: {
    text: 'text-orange-300', border: 'border-orange-500/40', bg: 'bg-orange-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-orange-500/60', solid: 'bg-orange-400 hover:bg-orange-300 text-slate-950',
  },
  teal: {
    text: 'text-teal-300', border: 'border-teal-500/40', bg: 'bg-teal-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-teal-500/60', solid: 'bg-teal-400 hover:bg-teal-300 text-slate-950',
  },
  indigo: {
    text: 'text-indigo-300', border: 'border-indigo-500/40', bg: 'bg-indigo-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-indigo-500/60', solid: 'bg-indigo-400 hover:bg-indigo-300 text-slate-950',
  },
  pink: {
    text: 'text-pink-300', border: 'border-pink-500/40', bg: 'bg-pink-500/10',
    glow: 'shadow-[0_0_22px_-6px] shadow-pink-500/60', solid: 'bg-pink-400 hover:bg-pink-300 text-slate-950',
  },
};

// ProductShell provides its accent so parts inside it need no `accent` prop.
export const AccentContext = createContext('cyan');

/** The classes for `accent`, else for the surrounding shell's accent. */
export function useAccent(accent) {
  const inherited = useContext(AccentContext);
  return ACCENTS[accent] || ACCENTS[inherited] || ACCENTS.cyan;
}

/** An `icon` prop may be a component (a lucide icon) or a ready-made element. */
export function renderIcon(icon, className) {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  return createElement(icon, { className, 'aria-hidden': true });
}
