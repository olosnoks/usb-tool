// A small Python highlighter for CodeMirror (the app ships no Python language
// package). Colours are themed Tailwind classes. Single-line tokenising, plus
// triple-quoted strings.
import { Decoration, ViewPlugin } from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';

const CLASSES = {
  comment: 'text-slate-400 italic',
  string: 'text-emerald-300',
  keyword: 'text-pink-300 font-bold',
  number: 'text-amber-300',
  builtin: 'text-sky-300',
  decorator: 'text-violet-300',
  definition: 'text-cyan-300 font-bold',
};

const TOKEN = /(#.*)|((?:\b[rRbBuUfF]{1,2})?(?:"""|'''|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(@[A-Za-z_][\w.]*)|\b(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b|\b(print|len|range|int|str|float|bytes|bytearray|list|dict|set|tuple|open|super|isinstance|enumerate|min|max|abs|hex|self)\b|\b(0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?)\b/g;

/** Tokens of a whole Python source: [{ from, to, type }] in order. */
export function tokenizePython(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(text))) {
    const from = m.index;
    let to = TOKEN.lastIndex;
    let type = m[1] ? 'comment' : m[2] ? 'string' : m[3] ? 'decorator' : m[4] ? 'keyword' : m[5] ? 'builtin' : 'number';
    const triple = m[2] && /("""|''')$/.exec(m[2]);
    if (triple) {
      const end = text.indexOf(triple[1], to);
      to = end < 0 ? text.length : end + 3;
      TOKEN.lastIndex = to;
    }
    out.push({ from, to, type });
    if (m[4] === 'def' || m[4] === 'class') {
      const name = /^([ \t]+)([A-Za-z_]\w*)/.exec(text.slice(to, to + 120));
      if (name) {
        out.push({ from: to + name[1].length, to: to + name[0].length, type: 'definition' });
        TOKEN.lastIndex = to + name[0].length;
      }
    }
  }
  return out;
}

const marks = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, Decoration.mark({ class: v })]));

function decorate(view) {
  const b = new RangeSetBuilder();
  // Flash-sized scripts: tokenising the whole document keeps multi-line strings right.
  if (view.state.doc.length <= 200000) {
    for (const t of tokenizePython(view.state.doc.toString())) b.add(t.from, t.to, marks[t.type]);
  }
  return b.finish();
}

export const pythonHighlight = ViewPlugin.fromClass(
  class {
    constructor(view) { this.decorations = decorate(view); }
    update(u) { if (u.docChanged) this.decorations = decorate(u.view); }
  },
  { decorations: (v) => v.decorations },
);
