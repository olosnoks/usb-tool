/**
 * Pure helpers for the CyberChef workbench UI: what the bytes look like (size,
 * lines, encoding, line endings), recipe steps, favourites and examples.
 */
import { registry } from '../../../utils/cyberchef/index.js';

export const EOLS = { LF: '\n', CRLF: '\r\n', CR: '\r' };

export const detectEol = (text) => (/\r\n/.test(text) ? 'CRLF' : /\r/.test(text) ? 'CR' : 'LF');

/** Text input with the chosen line ending (the editor itself always holds LF). */
export const applyEol = (text, eol) => String(text ?? '').replace(/\r\n|\r|\n/g, EOLS[eol] || '\n');

/** Tab fields for replacing the input with a piece of text. */
export const textInput = (text) => ({
  inputText: text,
  inputBuffer: null,
  fileMeta: null,
  sampleSource: null,
  eol: detectEol(text)
});

export function base64ToBytes(b64) {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** { bytes, lines, encoding: '-'|'ASCII'|'UTF-8'|'Binary', eol: '-'|'LF'|'CRLF'|'CR'|'Mixed' } */
export function describeBytes(bytes) {
  const n = bytes.length;
  if (!n) return { bytes: 0, lines: 0, encoding: '-', eol: '-' };
  let lf = 0;
  let cr = 0;
  let crlf = 0;
  let high = false;
  let control = false;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b === 10) {
      if (i > 0 && bytes[i - 1] === 13) { crlf++; cr--; } else lf++;
    } else if (b === 13) cr++;
    else if (b >= 0x80) high = true;
    else if ((b < 32 && b !== 9 && b !== 12 && b !== 27) || b === 127) control = true;
  }
  let encoding = control ? 'Binary' : 'ASCII';
  if (!control && high) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      encoding = 'UTF-8';
    } catch {
      encoding = 'Binary';
    }
  }
  const kinds = [lf && 'LF', crlf && 'CRLF', cr && 'CR'].filter(Boolean);
  return {
    bytes: n,
    lines: lf + cr + crlf + 1,
    encoding,
    eol: kinds.length === 0 ? '-' : kinds.length === 1 ? kinds[0] : 'Mixed'
  };
}

let stepCounter = 0;

/** Recipe steps ready for the UI, keeping the disabled and breakpoint flags. */
export function toUiSteps(steps) {
  const stamp = Date.now();
  return (steps || []).map((s) => ({
    op: s.op,
    args: s.args || {},
    uniqueId: `step-${stamp}-${++stepCounter}`,
    breakpoint: !!s.breakpoint,
    disabled: !!s.disabled
  }));
}

/**
 * For recipes that arrive from outside (link, file, pasted string): Custom Script steps
 * run arbitrary JavaScript with this site's access, so they come in switched off.
 */
export function holdScripts(steps) {
  const isScript = (s) => registry.get(s.op || s.name || s.id)?.id === 'custom_script';
  const held = steps.filter((s) => isScript(s) && !s.disabled).length;
  return { steps: held ? steps.map((s) => (isScript(s) ? { ...s, disabled: true } : s)) : steps, held };
}

export const SCRIPT_NOTICE =
  'A Custom Script step came in switched off. Enable it to read its code, and leave it on only if you trust it.';

/** The saved / shared JSON form of a recipe. Flags are written only when set. */
export const serializeRecipe = (steps) =>
  steps.map((s) => ({
    op: s.op,
    args: s.args,
    ...(s.disabled ? { disabled: true } : {}),
    ...(s.breakpoint ? { breakpoint: true } : {})
  }));

/** Chef options to run exactly the step the recipe is paused on. */
export const stepOptions = (pausedIndex) => ({ ignoreBreakpointsThrough: pausedIndex, stopBefore: pausedIndex + 1 });
/** Chef options to run on to the next breakpoint. */
export const continueOptions = (pausedIndex) => ({ ignoreBreakpointsThrough: pausedIndex });

export const FILE_PLACEHOLDER = '[Loaded Binary File:';

export const FAVOURITES_KEY = 'cyberchef_favourites';
export const DEFAULT_FAVOURITES = [
  'To Base64', 'From Base64', 'To Hex', 'From Hex', 'Gunzip', 'Find / Replace', 'Regular expression'
];

export function loadFavourites() {
  try {
    const stored = JSON.parse(localStorage.getItem(FAVOURITES_KEY));
    if (Array.isArray(stored)) return stored;
  } catch {}
  return DEFAULT_FAVOURITES;
}

export function storeFavourites(list) {
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(list));
  } catch {}
}

/** Loadable example input and recipe pairs. All hosts and addresses are documentation ranges. */
export const EXAMPLES = [
  {
    id: 'gzip-config',
    name: 'Base64 + Gzip config',
    input: 'H4sIAAAAAAAAAz3MQQrCMBAF0Lv8daxCN2GuIiIxGWgw6YSZabGId3chuH2L90bhvWYGoXCXk/FqoghYxByEh8qTdeJX6qPxlKUjYIg6KMY4B3gzkOvGAS6jZgNd8Vvs7NwHa/JNGeGvy9ZrqX7gFlBXZ91Tuxtovny+B1hALI8AAAA=',
    steps: [{ op: 'From Base64' }, { op: 'Gunzip' }, { op: 'JSON Beautify' }]
  },
  {
    id: 'indicators',
    name: 'Indicators from a log',
    input: [
      '2026-01-15T10:02:11Z allow 192.0.2.44 GET https://updates.example.com/fw.bin 200',
      '2026-01-15T10:02:19Z deny  198.51.100.7 GET https://cdn.example.net/a.js 403',
      '2026-01-15T10:03:02Z allow 192.0.2.44 POST https://api.example.com/v1/report 201',
      '2026-01-15T10:04:40Z deny  203.0.113.90 GET https://cdn.example.net/a.js 403'
    ].join('\n'),
    steps: [{ op: 'Extract IP addresses', args: { includeIpv6: 'No', uniqueOnly: 'Yes' } }]
  },
  {
    id: 'hexdump',
    name: 'Hex bytes to hexdump',
    input: '7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00 02 00 3e 00 01 00 00 00 68 65 6c 6c 6f 00',
    steps: [{ op: 'From Hex' }, { op: 'To Hexdump', args: { width: 16 } }]
  }
];
