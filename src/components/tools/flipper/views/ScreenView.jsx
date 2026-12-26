// The screen mirror and its D-pad / OK / Back cluster.
import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Keyboard, MonitorOff, Pause, Play, Undo2 } from 'lucide-react';
import { ToolbarButton, ToolbarSeparator } from '../../../common/product';
import { SCREEN_H, SCREEN_W, drawScreen, integerScale } from '../../../../utils/flipperScreen';

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', Backspace: 'back' };

const PAD = 'flex h-11 w-11 items-center justify-center rounded-full border border-orange-500/40 bg-slate-950 text-orange-300 transition hover:bg-orange-500/20 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40';

export default function ScreenView({
  frame, orientation = 0, streaming, sample, reason, frames, onKey, onToggleStream, onScreenshot, canvasRef,
}) {
  const box = useRef(null);
  const ownCanvas = useRef(null);
  const canvas = canvasRef || ownCanvas;
  const [scale, setScale] = useState(4);
  const [shotScale, setShotScale] = useState(4);
  const [keyboard, setKeyboard] = useState(true);
  const [longPress, setLongPress] = useState(false);
  const off = Boolean(reason);

  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    // Room for the pad beside the screen when the pane is wide; never above 4x,
    // so the pad stays in view.
    const seen = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setScale(Math.min(4, integerScale(width - (width >= 500 ? 210 : 26))));
    });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  useEffect(() => { drawScreen(canvas.current, frame, orientation); }, [canvas, frame, orientation]);

  const press = (key, long = longPress) => { if (!off) onKey(key, long ? 'long' : 'short'); };

  const onKeyDown = (e) => {
    if (!keyboard || off || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const key = KEYS[e.key];
    if (!key) return;
    e.preventDefault();
    press(key, e.shiftKey || longPress);
  };

  const pad = (key, Icon, label, extra = '') => (
    <button type="button" aria-label={label} title={off ? reason : `${label}${longPress ? ' (long)' : ''}`} disabled={off} onClick={() => press(key)} className={`${PAD} ${extra}`}>
      <Icon className="h-5 w-5" />
    </button>
  );

  return (
    <div
      data-testid="flipper-screen"
      tabIndex={0}
      aria-label="Screen mirror. Arrow keys, Enter and Escape press the Flipper's buttons."
      onKeyDown={onKeyDown}
      className="flex min-w-0 flex-col rounded-lg border border-slate-800 bg-slate-950/70 outline-none focus-visible:border-orange-400"
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 px-2 py-1.5">
        {!sample && (
          <ToolbarButton icon={streaming ? Pause : Play} label={streaming ? 'Pause' : 'Stream'} onClick={onToggleStream} />
        )}
        <ToolbarButton icon={Keyboard} label={`Keys ${keyboard ? 'on' : 'off'}`} active={keyboard} onClick={() => setKeyboard(!keyboard)} title="Use this computer's arrow keys, Enter and Escape while the screen has focus. Shift makes a long press." />
        <ToolbarButton label="Long press" active={longPress} onClick={() => setLongPress(!longPress)} title="The pad buttons send a long press" />
        <ToolbarSeparator />
        <ToolbarButton icon={Camera} label="Screenshot" variant={sample ? 'ghost' : 'primary'} disabled={!frame} onClick={() => onScreenshot(shotScale)} title={frame ? 'Save this frame as a PNG' : 'No frame received yet'} />
        <select
          aria-label="Screenshot size"
          value={shotScale}
          onChange={(e) => setShotScale(Number(e.target.value))}
          className="rounded-md border border-slate-700 bg-slate-950 px-1 py-1 text-xs text-slate-100"
        >
          {[1, 4, 8].map((n) => <option key={n} value={n}>{SCREEN_W * n}x{SCREEN_H * n}</option>)}
        </select>
      </div>

      <div ref={box} className="flex min-w-0 flex-wrap items-center justify-center gap-x-6 gap-y-3 p-3">
        <div className="flex flex-col items-stretch gap-2">
        <div className="rounded-xl border-2 border-orange-500/60 bg-slate-900 p-[11px] shadow-[0_0_40px_-12px] shadow-orange-500/60">
          <div className="relative" style={{ width: SCREEN_W * scale, height: SCREEN_H * scale }}>
            <canvas ref={canvas} width={SCREEN_W} height={SCREEN_H} className="block h-full w-full [image-rendering:pixelated]" />
            {!frame && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950 text-slate-300">
                <MonitorOff className="h-6 w-6" />
                <span className="text-xs font-bold">{streaming ? 'Waiting for the first frame' : 'Stream paused'}</span>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-300">
          <span>128x64 at {scale}x</span>
          <span>{sample ? 'Static sample frame' : streaming ? `Live${frames ? `, ${frames} frames` : ''}` : 'Paused'}</span>
        </div>

        </div>

        <div className="flex flex-col items-center gap-2">
          <div className="grid grid-cols-3 gap-1">
            <span />{pad('up', ChevronUp, 'Up')}<span />
            {pad('left', ChevronLeft, 'Left')}
            <button type="button" aria-label="OK" title={off ? reason : 'OK'} disabled={off} onClick={() => press('ok')} className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-400 text-xs font-black text-slate-950 transition hover:bg-orange-300 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40">OK</button>
            {pad('right', ChevronRight, 'Right')}
            <span />{pad('down', ChevronDown, 'Down')}<span />
          </div>
          {pad('back', Undo2, 'Back', 'self-end')}
          <span className="text-xs text-slate-400">Shift + key: long press</span>
        </div>
        {off && <p className="w-full text-center text-xs text-amber-300">{reason}</p>}
      </div>
    </div>
  );
}
