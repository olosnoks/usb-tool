import React, { useEffect, useRef } from 'react';
import { Keyboard, StepForward, RotateCcw } from 'lucide-react';
import { EmptyState, DataTable, ToolbarButton } from '../../common/product';
import { formatDuration } from '../../../utils/duckyScript';

// [key id, keycap, relative width]
const row = (spec) => spec.split(' ').map((s) => [s, s, 1]);
const ROWS = [
  [['ESC', 'Esc', 1.3], ...row('F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12')],
  [...row('` 1 2 3 4 5 6 7 8 9 0 - ='), ['BACKSPACE', '⌫', 2]],
  [['TAB', 'Tab', 1.5], ...row('Q W E R T Y U I O P [ ]'), ['\\', '\\', 1.5]],
  [['CAPSLOCK', 'Caps', 1.8], ...row("A S D F G H J K L ; '"), ['ENTER', 'Enter', 2.2]],
  [['SHIFT', 'Shift', 2.3], ...row('Z X C V B N M , . /'), ['RSHIFT', 'Shift', 2.7]],
  [['CTRL', 'Ctrl', 1.4], ['GUI', 'GUI', 1.4], ['ALT', 'Alt', 1.4], ['SPACE', '', 6.2], ['RALT', 'Alt', 1.4], ['MENU', 'Menu', 1.4], ['RCTRL', 'Ctrl', 1.4]],
  [['PRINTSCREEN', 'PrtSc', 1], ['INSERT', 'Ins', 1], ['HOME', 'Home', 1], ['PAGEUP', 'PgUp', 1], ['DELETE', 'Del', 1], ['END', 'End', 1], ['PAGEDOWN', 'PgDn', 1], ['LEFT', '←', 1], ['UP', '↑', 1], ['DOWN', '↓', 1], ['RIGHT', '→', 1]],
];

export function VirtualKeyboard({ keys }) {
  return (
    <div aria-label="On-screen keyboard" className="flex flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900 p-1.5">
      {ROWS.map((cells, r) => (
        <div key={r} className={`flex gap-0.5 ${r === 6 ? 'mt-1' : ''}`}>
          {cells.map(([id, cap, grow]) => {
            const lit = keys.includes(id);
            return (
              <span
                key={id}
                data-key={id}
                data-lit={lit || undefined}
                style={{ flex: `${grow} 1 0` }}
                className={`flex h-6 min-w-0 items-center justify-center overflow-hidden rounded border text-[10px] font-bold ${
                  lit ? 'border-pink-300 bg-pink-400 text-slate-950 shadow-[0_0_12px_1px] shadow-pink-500/70' : 'border-slate-700 border-b-slate-950 bg-slate-800 text-slate-200'
                }`}
              >
                {cap}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const TYPE_LABEL = { string: 'text', key: 'keys', delay: 'wait', pause: 'gap' };
const BAR = { string: 'bg-pink-400', key: 'bg-violet-400', delay: 'bg-slate-600', pause: 'bg-slate-700' };

export default function DuckySimulator({ timeline, state, time, speed, onSpeed, onSeek, onStep, onReset, emptyAction }) {
  const tableBox = useRef(null);
  const { index, keys, output } = state;
  const outputBox = useRef(null);

  // Follow the caret, like a real window would.
  useEffect(() => {
    const box = outputBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [output]);

  useEffect(() => {
    const box = tableBox.current?.firstElementChild;
    const rowEl = box?.querySelectorAll('tbody tr')[index];
    if (box && rowEl) box.scrollTop = Math.max(0, rowEl.offsetTop - box.clientHeight / 2);
  }, [index]);

  if (!timeline.events.length) {
    return (
      <div className="flex min-h-0 flex-1 p-3">
        <EmptyState
          icon={Keyboard}
          title="Nothing to run"
          body="Type a command in the editor, open a .txt script, or load an example. The simulator only draws on this screen; it sends nothing to any computer."
          action={emptyAction}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto p-2">
      <VirtualKeyboard keys={keys} />

      <div className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-300">
          <span>Typed output (simulated)</span>
          <span className="truncate pl-2 text-pink-300">{state.event ? state.event.label : 'Ready'}</span>
        </div>
        <pre ref={outputBox} aria-live="off" className="m-0 h-14 shrink-0 overflow-auto whitespace-pre-wrap break-all px-2 py-1.5 font-mono text-xs leading-5 text-slate-100">
          {output.map((s, i) => (s.kind === 'text'
            ? <span key={i}>{s.value}</span>
            : <span key={i} className="mx-0.5 rounded border border-violet-500/50 bg-violet-500/15 px-1 font-bold text-violet-300">{s.value}</span>))}
          <span className="ml-px inline-block h-3.5 w-1.5 translate-y-0.5 bg-pink-300" />
        </pre>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-slate-300">
        <ToolbarButton icon={StepForward} label="Step" onClick={onStep} />
        <ToolbarButton icon={RotateCcw} label="Reset" onClick={onReset} />
        <label className="flex items-center gap-1">
          Speed
          <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-xs text-slate-100">
            {[0.25, 1, 4, 16].map((s) => <option key={s} value={s}>{s}x</option>)}
          </select>
        </label>
        <span className="ml-auto tabular-nums text-slate-100">{formatDuration(time)} / {formatDuration(timeline.duration)}</span>
      </div>

      <div className="shrink-0">
        <div aria-hidden="true" className="flex h-2 w-full overflow-hidden rounded-sm bg-slate-900">
          {timeline.events.slice(0, 400).map((e, i) => (
            <span key={i} style={{ flexGrow: Math.max(e.duration, timeline.duration / 200), flexBasis: 0 }} className={`${BAR[e.type]} ${i === index ? 'ring-1 ring-inset ring-slate-50' : ''} ${i > index ? 'opacity-40' : ''}`} />
          ))}
        </div>
        <input
          type="range"
          aria-label="Playback position"
          min={0}
          max={timeline.duration}
          value={time}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="block h-3 w-full accent-pink-400"
        />
      </div>

      <div ref={tableBox} className="min-h-[120px] flex-1 overflow-hidden border-t border-slate-800">
        <DataTable
          dense
          maxHeight="100%"
          selectedKey={index}
          rowKey={(_, i) => i}
          onRowClick={(r) => onSeek(r.start + r.duration)}
          rows={timeline.events}
          columns={[
            { key: 'start', label: 'At', align: 'right', width: 70, render: (r) => formatDuration(r.start) },
            { key: 'line', label: 'Ln', align: 'right', width: 36 },
            { key: 'type', label: 'Kind', width: 48, render: (r) => TYPE_LABEL[r.type] },
            { key: 'label', label: 'Action', render: (r) => <span className="break-all text-slate-100">{r.label}</span> },
          ]}
        />
      </div>
      {timeline.truncated && <p className="text-xs text-amber-300">Timeline stops at 4000 events.</p>}
    </div>
  );
}
