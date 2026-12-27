// Plain-text form of a Test Runner suite, one step per line, and its parser.
//
//   # comment
//   send "AT\r\n" expect "OK" timeout 1000
//   send "AT+CSQ" eol crlf expect /CSQ: (\d+)/i retries 2 onfail continue
//   expect "=>" timeout 500          (wait only)
//   delay 500 | dtr 1 | rts 0 | baud 115200
//
// parseScript never throws: problems come back as { line, message }.

import { LINE_ENDINGS, normalizeStep, toEscaped } from './scriptModel';

const quote = (s) => {
  let out = toEscaped(s);
  // A lone trailing backslash would swallow the closing quote.
  if ((/\\*$/.exec(out)[0].length) % 2) out += '\\';
  return `"${out.replace(/"/g, '\\"')}"`;
};

const slashRegex = (s) => `/${toEscaped(s).replace(/(\\*)\//g, (m, bs) => (bs.length % 2 ? m : `${bs}\\/`))}/`;

/** One step -> one line. `steps` resolves a goto target to its step number. */
export function stepToLine(input, steps = []) {
  const s = normalizeStep(input);
  const parts = [];
  if (s.type === 'send') {
    const waitOnly = s.send === '' && s.lineEnding === 'none' && s.expect !== '';
    if (!waitOnly) parts.push('send', quote(s.send));
    if (s.lineEnding !== 'none') parts.push('eol', s.lineEnding);
    if (s.expect !== '') {
      if (s.expectMode === 'regex') parts.push('expect', slashRegex(s.expect) + (s.caseSensitive ? '' : 'i'));
      else {
        const word = { plain: 'expect', any: 'expect-any', not: 'expect-not' }[s.expectMode];
        parts.push(word, quote(s.expect));
        if (!s.caseSensitive) parts.push('nocase');
      }
      parts.push('timeout', String(s.timeoutMs));
    }
  } else parts.push(s.type, String(s.value).trim() || '0');
  if (s.loopMode === 'until') parts.push('until', String(s.loopCount));
  else if (s.loopCount > 1) parts.push('repeat', String(s.loopCount));
  if (s.retries > 0) parts.push('retries', String(s.retries));
  if (s.onFail !== 'stop') {
    parts.push('onfail', s.onFail);
    if (s.onFail === 'goto') parts.push(String(steps.findIndex((x) => x.id === s.gotoId) + 1));
  }
  return parts.join(' ');
}

export function stepsToScript(steps) {
  return steps.map((s) => stepToLine(s, steps)).join('\n');
}

// Tokens: bare words, "quoted text" (\" is a quote, other escapes are kept) and /regex/flags.
function tokenize(line) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '#') break;
    if (c === '"' || c === '/') {
      let body = '';
      let j = i + 1;
      for (; j < line.length && line[j] !== c; j++) {
        if (line[j] === '\\' && j + 1 < line.length) {
          body += line[j + 1] === c ? c : line[j] + line[j + 1];
          j++;
        } else body += line[j];
      }
      if (j >= line.length) throw new Error(`${c === '"' ? 'quoted text' : 'regular expression'} is not closed (column ${i + 1})`);
      j++;
      let flags = '';
      while (j < line.length && !/\s/.test(line[j])) flags += line[j++];
      if (c === '"' && flags) throw new Error(`unexpected "${flags}" after the closing quote`);
      tokens.push({ kind: c === '"' ? 'text' : 'regex', value: body, flags });
      i = j;
      continue;
    }
    let word = '';
    while (i < line.length && !/\s/.test(line[i])) word += line[i++];
    tokens.push({ kind: 'word', value: word });
  }
  return tokens;
}

function parseLine(tokens) {
  const step = { type: 'send', send: '', expect: '', expectMode: 'plain', lineEnding: 'none', onFail: 'stop' };
  let gotoNumber = null;
  let acted = false;
  let i = 0;
  const take = (what) => {
    const t = tokens[i++];
    if (!t) throw new Error(`${what} is missing`);
    return t;
  };
  const int = (name, min) => {
    const t = take(`a number after ${name}`);
    const n = Number(t.value);
    if (t.kind !== 'word' || !Number.isInteger(n) || n < min) throw new Error(`${name} needs a whole number of at least ${min}, not "${t.value}"`);
    return n;
  };
  const text = (name) => {
    const t = take(`"text" after ${name}`);
    if (t.kind !== 'text') throw new Error(`${name} needs text in double quotes`);
    return t.value;
  };
  while (i < tokens.length) {
    const t = tokens[i++];
    if (t.kind !== 'word') throw new Error(`"${t.value}" has no keyword before it`);
    const word = t.value.toLowerCase();
    if (['send', 'delay', 'dtr', 'rts', 'baud'].includes(word) && acted) throw new Error(`"${word}": one action per line`);
    if (word === 'send') { step.send = text('send'); acted = true; }
    else if (word === 'delay') { step.type = 'delay'; step.value = String(int('delay', 0)); acted = true; }
    else if (word === 'baud') { step.type = 'baud'; step.value = String(int('baud', 1)); acted = true; }
    else if (word === 'dtr' || word === 'rts') {
      const v = take(`1 or 0 after ${word}`).value;
      if (v !== '0' && v !== '1') throw new Error(`${word} takes 1 or 0, not "${v}"`);
      step.type = word; step.value = v; acted = true;
    } else if (word === 'expect' || word === 'expect-any' || word === 'expect-not') {
      if (step.expect !== '') throw new Error('only one expect per line');
      const next = tokens[i];
      if (word === 'expect' && next?.kind === 'regex') {
        i++;
        if (next.flags && next.flags !== 'i') throw new Error(`only the i flag is supported, not "${next.flags}"`);
        try { new RegExp(next.value); } catch (e) { throw new Error(`invalid regular expression: ${e.message}`); }
        step.expect = next.value; step.expectMode = 'regex'; step.caseSensitive = next.flags !== 'i';
      } else {
        step.expect = text(word);
        step.expectMode = { expect: 'plain', 'expect-any': 'any', 'expect-not': 'not' }[word];
      }
      if (step.expect === '') throw new Error(`${word} needs some text`);
    } else if (word === 'eol') {
      const v = take('none, cr, lf or crlf after eol').value.toLowerCase();
      if (!(v in LINE_ENDINGS)) throw new Error(`eol takes none, cr, lf or crlf, not "${v}"`);
      step.lineEnding = v;
    } else if (word === 'nocase') step.caseSensitive = false;
    else if (word === 'timeout') step.timeoutMs = int('timeout', 0);
    else if (word === 'repeat') step.loopCount = int('repeat', 1);
    else if (word === 'until') { step.loopCount = int('until', 1); step.loopMode = 'until'; }
    else if (word === 'retries') step.retries = int('retries', 0);
    else if (word === 'onfail') {
      const v = take('stop, continue or goto after onfail').value.toLowerCase();
      if (!['stop', 'continue', 'goto'].includes(v)) throw new Error(`onfail takes stop, continue or goto N, not "${v}"`);
      step.onFail = v;
      if (v === 'goto') gotoNumber = int('goto', 1);
    } else throw new Error(`unknown word "${t.value}"`);
  }
  if (step.type !== 'send' && (step.expect !== '' || step.lineEnding !== 'none')) throw new Error(`${step.type} takes no expect or eol`);
  if (step.type === 'send' && !acted && step.expect === '') throw new Error('nothing to do: start with send, expect, delay, dtr, rts or baud');
  return { step, gotoNumber };
}

/** Text -> { steps, lines (source line of each step), errors: [{ line, message }] }. */
export function parseScript(source) {
  const parsed = [];
  const errors = [];
  String(source).split(/\r?\n/).forEach((raw, n) => {
    try {
      const tokens = tokenize(raw);
      if (tokens.length) parsed.push({ ...parseLine(tokens), line: n + 1 });
    } catch (e) { errors.push({ line: n + 1, message: e.message }); }
  });
  const steps = parsed.map((p, i) => normalizeStep({ ...p.step, id: `s${i + 1}` }));
  parsed.forEach((p, i) => {
    if (p.gotoNumber === null) return;
    if (p.gotoNumber > steps.length) errors.push({ line: p.line, message: `goto ${p.gotoNumber}: there are only ${steps.length} steps` });
    else steps[i].gotoId = steps[p.gotoNumber - 1].id;
  });
  errors.sort((a, b) => a.line - b.line);
  return { steps, lines: parsed.map((p) => p.line), errors };
}
