import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X, ZoomIn, ZoomOut } from 'lucide-react';

const BUTTON = 'rounded p-2 text-slate-200 hover:bg-slate-800 hover:text-amber-200 disabled:opacity-30 disabled:hover:bg-transparent';

/** Full-screen viewer over one article's figures. Arrows step, Esc closes, click toggles actual size. */
export default function Lightbox({ figures, index, onIndex, onClose }) {
  const [actual, setActual] = useState(false);
  const root = useRef(null);
  const figure = figures[index];

  useEffect(() => { setActual(false); }, [index]);

  useEffect(() => {
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const step = (by) => onIndex(Math.min(figures.length - 1, Math.max(0, index + by)));

  const onKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Tab') {
      // keep focus inside the dialog
      const items = [...root.current.querySelectorAll('button:not([disabled]), a[href]')];
      const at = items.indexOf(document.activeElement);
      items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    } else return;
    e.preventDefault();
  };

  if (!figure) return null;
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label="Figure viewer" tabIndex={-1} onKeyDown={onKeyDown} className="wiki-noprint fixed inset-0 z-[60] flex flex-col bg-slate-950/95 outline-none">
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-1.5 text-sm">
        <span className="font-mono text-xs text-amber-300">Figure {index + 1} / {figures.length}</span>
        <span className="min-w-0 flex-1 truncate text-slate-200">{figure.caption}</span>
        <button type="button" className={BUTTON} onClick={() => setActual((v) => !v)} title={actual ? 'Fit to window' : 'Actual size'} aria-label={actual ? 'Fit to window' : 'Actual size'}>
          {actual ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
        </button>
        <a href={figure.src} target="_blank" rel="noopener noreferrer" className={BUTTON} title="Open image in a new tab" aria-label="Open image in a new tab"><ExternalLink className="h-4 w-4" /></a>
        <button type="button" className={BUTTON} onClick={onClose} title="Close (Esc)" aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex min-h-0 flex-1 items-stretch">
        <button type="button" className={`${BUTTON} self-center`} onClick={() => step(-1)} disabled={index === 0} aria-label="Previous figure"><ChevronLeft className="h-6 w-6" /></button>
        <div className={`min-h-0 min-w-0 flex-1 p-2 ${actual ? 'overflow-auto' : 'flex items-center justify-center overflow-hidden'}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
          <img
            key={figure.src}
            src={figure.src}
            alt={figure.caption}
            onClick={() => setActual((v) => !v)}
            className={actual ? 'mx-auto max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'}
          />
        </div>
        <button type="button" className={`${BUTTON} self-center`} onClick={() => step(1)} disabled={index === figures.length - 1} aria-label="Next figure"><ChevronRight className="h-6 w-6" /></button>
      </div>
    </div>
  );
}
