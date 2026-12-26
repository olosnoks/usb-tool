import React, { useEffect, useMemo, useRef } from 'react';
import { highlightSegments } from '../../../utils/regexTools.js';

/** Alternating match colours, used by the editor and the match table. */
export const MATCH_MARK = ['bg-pink-500/35', 'bg-sky-500/35'];
export const MATCH_DOT = ['bg-pink-400', 'bg-sky-400'];

export const FIELD = 'rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-pink-400 focus:outline-none';

/** A pane heading: the panes are divided by rules, not boxed as cards. */
export function PaneHead({ title, children }) {
  return (
    <div className="flex min-h-[32px] shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-2.5 py-1">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
      {children}
    </div>
  );
}

// The backdrop and the textarea must wrap identically, so they share this.
const EDIT_TEXT = 'absolute inset-0 m-0 h-full w-full overflow-y-scroll whitespace-pre-wrap break-words border-0 p-2.5 font-mono text-[13px] leading-6 tracking-normal';

/** Test-text editor with the matches painted behind the text. */
export function HighlightEditor({ text, matches, selected, onChange }) {
  const back = useRef(null);
  const area = useRef(null);
  const segments = useMemo(() => highlightSegments(text, matches), [text, matches]);
  const sync = () => { if (back.current && area.current) back.current.scrollTop = area.current.scrollTop; };

  // Bring the selected match into view.
  useEffect(() => {
    if (selected === null) return;
    const mark = back.current?.querySelector(`[data-match="${selected}"]`);
    if (!mark || !area.current) return;
    const { scrollTop, clientHeight } = area.current;
    if (mark.offsetTop < scrollTop || mark.offsetTop > scrollTop + clientHeight - 24) area.current.scrollTop = Math.max(0, mark.offsetTop - 24);
    sync();
  }, [selected]);
  useEffect(sync, [text]);

  return (
    <div className="relative min-h-0 flex-1 bg-slate-950">
      <div ref={back} aria-hidden="true" data-testid="regex-highlight" className={`${EDIT_TEXT} pointer-events-none text-transparent`}>
        {segments.map((s, i) => {
          if (!s.hit) return <span key={i}>{s.text}</span>;
          const on = s.i === selected;
          if (s.empty) {
            return <span key={i} data-zero-width data-match={s.i} className={`inline-block h-[1em] w-0 align-text-bottom shadow-[0_0_0_1px] ${on ? 'shadow-amber-300' : 'shadow-pink-400'}`} />;
          }
          return <mark key={i} data-match={s.i} className={`rounded-sm text-transparent ${MATCH_MARK[s.i % 2]} ${on ? 'shadow-[0_0_0_2px] shadow-amber-300' : ''}`}>{s.text}</mark>;
        })}
        {'\n'}
      </div>
      <textarea
        ref={area}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onScroll={sync}
        spellCheck={false}
        aria-label="Test string"
        placeholder="Type or paste the text to test against, or press Load example."
        className={`${EDIT_TEXT} resize-none bg-transparent text-slate-100 placeholder:text-slate-400 focus:outline-none`}
      />
    </div>
  );
}

const TOKEN_TONE = {
  literal: 'text-slate-100', escape: 'text-sky-300', class: 'text-emerald-300', any: 'text-sky-300',
  anchor: 'text-amber-300', group: 'text-pink-300', lookaround: 'text-violet-300',
  alternation: 'text-orange-300', alternative: 'text-orange-300', backreference: 'text-violet-300',
};

/** The explanation tree: one token per line with its meaning in plain words. */
export function ExplainTree({ nodes, depth = 0 }) {
  return nodes.map((n, i) => (
    <div key={i} className={depth ? 'ml-1.5 border-l border-slate-700 pl-2' : ''}>
      <div className="py-1">
        <code className={`break-all rounded bg-slate-900 px-1 font-bold ${TOKEN_TONE[n.type] || 'text-slate-100'}`}>
          {n.text}{n.quantifier ? <span className="text-amber-300">{n.quantifier.text}</span> : null}
        </code>
        <span className="text-slate-300"> {n.desc}</span>
        {n.quantifier && <span className="text-amber-200">, repeated {n.quantifier.desc}</span>}
      </div>
      {n.children && <ExplainTree nodes={n.children} depth={depth + 1} />}
    </div>
  ));
}

const REFERENCE = [
  ['Characters', [['\\d', 'digit'], ['\\w', 'word character'], ['\\s', 'whitespace'], ['.', 'any character'], ['[abc]', 'one of a, b, c'], ['[^abc]', 'none of a, b, c'], ['[a-z]', 'range'], ['\\n', 'line feed']]],
  ['Anchors', [['^', 'start'], ['$', 'end'], ['\\b', 'word boundary'], ['\\B', 'not a boundary']]],
  ['Quantifiers', [['*', '0 or more'], ['+', '1 or more'], ['?', '0 or 1'], ['{3}', 'exactly 3'], ['{2,4}', '2 to 4'], ['*?', 'as few as possible']]],
  ['Groups', [['(…)', 'capture'], ['(?<name>…)', 'named capture'], ['(?:…)', 'no capture'], ['a|b', 'either'], ['\\1', 'same as group 1'], ['(?=…)', 'followed by'], ['(?!…)', 'not followed by'], ['(?<=…)', 'preceded by'], ['(?<!…)', 'not preceded by']]],
];

/** What to type for a reference row: templates become usable syntax. */
const INSERT = { '(…)': '()', '(?<name>…)': '(?<name>)', '(?:…)': '(?:)', '(?=…)': '(?=)', '(?!…)': '(?!)', '(?<=…)': '(?<=)', '(?<!…)': '(?<!)', 'a|b': '|', '[abc]': '[]', '[^abc]': '[^]' };

export function QuickReference({ onInsert }) {
  return REFERENCE.map(([group, rows]) => (
    <div key={group} className="mb-1.5">
      <div className="px-1 py-0.5 text-xs font-bold uppercase tracking-wider text-slate-400">{group}</div>
      {rows.map(([tok, desc]) => (
        <button
          key={tok}
          type="button"
          onClick={() => onInsert(INSERT[tok] ?? tok)}
          title={`Insert ${INSERT[tok] ?? tok} into the pattern`}
          className="flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left hover:bg-slate-800"
        >
          <code className="min-w-[5.5rem] font-bold text-pink-300">{tok}</code>
          <span className="text-slate-300">{desc}</span>
        </button>
      ))}
    </div>
  ));
}
