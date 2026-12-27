// Local password strength estimate and generator for the Pwned Passwords tool.
// A rough rule-of-thumb for advice, not a measure of how long anything would take to guess.
// Nothing here makes a network request or keeps what it is given.

export const STRENGTH_LABELS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

// A few of the words that people lean on most; enough to explain "this is a common base".
const COMMON = ['password', 'passw', 'qwerty', 'letmein', 'welcome', 'admin', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess', 'summer', 'winter', 'spring', 'autumn', 'secret', 'login', 'abc123', 'trustno1'];
const RUNS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const LEET = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

const CLASSES = [
  [/[a-z]/, 26, 'lower case'],
  [/[A-Z]/, 26, 'upper case'],
  [/[0-9]/, 10, 'digits'],
  [/[^A-Za-z0-9\u0080-\uffff]/, 33, 'symbols'],
  [/[\u0080-\uffff]/, 100, 'non-English characters'],
];

function hasRun(lower) {
  return RUNS.some((run) => {
    const back = Array.from(run).reverse().join('');
    for (let i = 0; i + 4 <= lower.length; i++) {
      const part = lower.slice(i, i + 4);
      if (run.includes(part) || back.includes(part)) return true;
    }
    return false;
  });
}

/** -> { score: 0..4, label, bits, length, reasons: [{ good, text }] } */
export function estimateStrength(password) {
  const s = String(password);
  const length = Array.from(s).length;
  if (!length) return { score: 0, label: STRENGTH_LABELS[0], bits: 0, length: 0, reasons: [] };
  const lower = s.toLowerCase();
  const unleet = lower.replace(/[013457@$!]/g, (c) => LEET[c]);
  const used = CLASSES.filter(([re]) => re.test(s));
  const pool = used.reduce((n, [, size]) => n + size, 0);
  const reasons = [];
  const add = (good, text) => reasons.push({ good, text });

  let effective = length;
  let cap = 4;
  if (length < 8) { add(false, `Only ${length} character${length === 1 ? '' : 's'}: too short for any account.`); cap = 1; }
  else if (length < 12) { add(false, `${length} characters: 12 or more is a better floor.`); cap = 3; }
  else add(true, `${length} characters${length >= 16 ? ': good length' : ''}.`);

  if (used.length >= 3) add(true, `Mixes ${used.map((c) => c[2]).join(', ')}.`);
  else if (length < 20) add(false, `Uses only ${used.map((c) => c[2]).join(' and ')}.`);

  const word = COMMON.find((w) => lower.includes(w) || unleet.includes(w));
  if (word) {
    add(false, 'Built on a very common word or phrase (swapping letters for symbols does not hide it).');
    effective -= word.length - 1;
    cap = Math.min(cap, 2);
  }
  if (/(.)\1\1/.test(s) || /^(.{1,4})\1+$/.test(s)) { add(false, 'Repeats the same characters.'); effective -= 3; cap = Math.min(cap, 2); }
  if (hasRun(lower)) { add(false, 'Contains a keyboard or counting run (like 1234 or qwer).'); effective -= 3; }
  if (/(19|20)\d\d/.test(s)) { add(false, 'Contains what looks like a year.'); effective -= 3; }

  const bits = Math.max(0, Math.round(Math.max(effective, 1) * Math.log2(pool)));
  const byBits = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  const score = Math.min(byBits, cap);
  return { score, label: STRENGTH_LABELS[score], bits, length, reasons };
}

// No look-alikes (0 O 1 l I) so it can be typed by hand.
const SETS = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!#$%&*+-=?@^_'];

function randomIndex(n) {
  const limit = Math.floor(0x100000000 / n) * n; // rejection sampling: no modulo bias
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % n;
}

/** A random password with at least one character from every set. */
export function generatePassword(length = 20) {
  const all = SETS.join('');
  for (;;) {
    const out = Array.from({ length }, () => all[randomIndex(all.length)]).join('');
    if (SETS.every((set) => Array.from(out).some((c) => set.includes(c)))) return out;
  }
}
