import React, { useRef, useState } from 'react';

const STEP = 0.02;

/**
 * Two panes with a draggable divider. Side by side from `@md` (the container is
 * 768px or wider) and stacked below it; `vertical` puts `left` above `right`.
 * initial: share of the first pane (0..1). min: smallest size of either pane, px.
 */
export default function SplitPane({ left, right, initial = 0.35, min = 160, vertical = false }) {
  const box = useRef(null);
  const dragging = useRef(false);
  const [ratio, setRatio] = useState(initial);

  const size = () => {
    const r = box.current?.getBoundingClientRect();
    return r ? { start: vertical ? r.top : r.left, total: vertical ? r.height : r.width } : null;
  };
  const apply = (next, total) => {
    const edge = total > 0 ? Math.min(0.5, min / total) : 0;
    setRatio(Math.min(1 - edge, Math.max(edge, next)));
  };
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragging.current) return;
    const s = size();
    if (s?.total) apply(((vertical ? e.clientY : e.clientX) - s.start) / s.total, s.total);
  };
  const stop = () => { dragging.current = false; };
  const onKeyDown = (e) => {
    const dir = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    apply(ratio + dir * STEP, size()?.total || 0);
  };

  const pane = 'flex min-h-0 min-w-0 flex-col gap-3 overflow-auto';
  return (
    <div
      ref={box}
      style={{ '--split': `${(ratio * 100).toFixed(2)}%` }}
      className={`flex min-w-0 ${vertical ? 'min-h-0 flex-1 flex-col' : 'flex-col gap-3 @md:min-h-0 @md:flex-1 @md:flex-row @md:gap-0'}`}
    >
      <div className={`${pane} ${vertical ? 'shrink-0 basis-[var(--split)]' : 'shrink-0 @md:basis-[var(--split)]'}`}>{left}</div>
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize panes"
        aria-orientation={vertical ? 'horizontal' : 'vertical'}
        aria-valuenow={Math.round(ratio * 100)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={onKeyDown}
        className={`group shrink-0 touch-none items-center justify-center ${
          vertical ? 'flex h-3 cursor-row-resize' : 'hidden w-3 cursor-col-resize @md:flex'
        }`}
      >
        <span aria-hidden="true" className={`rounded-full bg-slate-700 group-hover:bg-slate-400 group-focus-visible:bg-slate-300 ${vertical ? 'h-1 w-10' : 'h-10 w-1'}`} />
      </div>
      <div className={`${pane} ${vertical ? 'flex-1 basis-0' : '@md:flex-1 @md:basis-0'}`}>{right}</div>
    </div>
  );
}
