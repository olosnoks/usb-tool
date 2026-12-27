import React, { useEffect, useRef } from 'react';
import { MODIFIERS, NAMED_KEYS } from '../../../utils/duckyScript';

const COMMANDS = ['STRING', 'STRINGLN', 'DELAY', 'DEFAULT_DELAY', 'DEFAULTDELAY', 'REPEAT'];
const LINE = 'h-5 leading-5';

/** Coloured spans for one line. Text content must equal the line exactly. */
function highlight(text) {
  const m = text.match(/^(\s*)(\S*)(.*)$/s);
  const [, indent, word, rest] = m;
  if (word === 'REM') return <span className="italic text-slate-400">{text}</span>;
  let head = 'text-slate-200';
  let tail = rest;
  if (COMMANDS.includes(word)) {
    head = 'font-bold text-pink-300';
    const isText = word.startsWith('STRING');
    tail = <span className={isText ? 'text-slate-50' : 'text-amber-300'}>{rest}</span>;
  } else if (MODIFIERS[word.split('-')[0]] || NAMED_KEYS[word]) {
    head = MODIFIERS[word.split('-')[0]] ? 'font-bold text-violet-300' : 'font-bold text-sky-300';
    tail = <span className="text-sky-300">{rest}</span>;
  }
  return <>{indent}<span className={head}>{word}</span>{tail}</>;
}

/** Line-numbered editor: a highlighted copy sits under a transparent textarea. */
export default function DuckyEditor({ value, lines, diagnostics, activeLine, cursorLine, onChange, onCursor, textareaRef }) {
  const scroller = useRef(null);
  const worst = new Map();
  for (const d of diagnostics) {
    if (d.severity === 'error' || !worst.has(d.line)) worst.set(d.line, d);
  }

  // Keep the simulated line in view.
  useEffect(() => {
    const box = scroller.current;
    if (!box || !activeLine) return;
    const top = (activeLine - 1) * 20;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = Math.max(0, top - 40);
  }, [activeLine]);

  const report = (e) => onCursor(e.target.value.slice(0, e.target.selectionStart).split('\n').length);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-slate-950">
      <div className="flex min-h-full w-max min-w-full py-2 text-xs">
        <div aria-hidden="true" className="sticky left-0 z-10 shrink-0 select-none border-r border-slate-800 bg-slate-950 pr-2 text-right text-slate-400">
          {lines.map((_, i) => {
            const d = worst.get(i + 1);
            return (
              <div key={i} title={d?.message} className={`${LINE} flex items-center justify-end gap-1 pl-1.5 ${activeLine === i + 1 ? 'bg-pink-500/20' : ''}`}>
                <span data-gutter={d?.severity} className={`w-3 text-center ${d?.severity === 'error' ? 'text-rose-400' : 'text-amber-300'}`}>
                  {d ? (d.severity === 'error' ? '●' : '▲') : ''}
                </span>
                <span className={`min-w-[2ch] ${cursorLine === i + 1 ? 'font-bold text-slate-100' : ''}`}>{i + 1}</span>
              </div>
            );
          })}
        </div>
        <div className="relative flex-1">
          <pre aria-hidden="true" className="m-0 font-mono text-slate-200">
            {lines.map((text, i) => {
              const d = worst.get(i + 1);
              return (
                <div key={i} className={`${LINE} whitespace-pre px-3 ${activeLine === i + 1 ? 'bg-pink-500/20' : ''}`}>
                  <span className={d ? `underline decoration-wavy underline-offset-4 ${d.severity === 'error' ? 'decoration-rose-400' : 'decoration-amber-300'}` : ''}>
                    {highlight(text)}
                  </span>
                </div>
              );
            })}
          </pre>
          <textarea
            ref={textareaRef}
            aria-label="DuckyScript source"
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={value}
            onChange={(e) => { onChange(e.target.value); report(e); }}
            onSelect={report}
            placeholder="Type DuckyScript, for example: STRING hello"
            className="absolute inset-0 m-0 h-full w-full resize-none overflow-hidden whitespace-pre border-0 bg-transparent px-3 py-0 font-mono text-xs leading-5 text-transparent caret-slate-100 outline-none selection:bg-pink-500/30 placeholder:text-slate-400"
          />
        </div>
      </div>
    </div>
  );
}
