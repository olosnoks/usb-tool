/**
 * Display filter for the Bluetooth HCI log viewer, in the style of a protocol analyser.
 *
 *   att && dir == rx
 *   handle == 0x40 && !(evt || cmd)
 *   att.opcode == 0x1b || smp
 *   addr contains ee:01
 *   "pairing"                      free text over the summary and decoded fields
 *
 * Secret bytes are never part of a packet's fields, so they cannot be searched for.
 */
const PROTOCOLS = {
  cmd: (p) => p.type === 'cmd',
  evt: (p) => p.type === 'evt',
  acl: (p) => p.type === 'acl',
  sco: (p) => p.type === 'sco',
  iso: (p) => p.type === 'iso',
  l2cap: (p) => !!p.l2cap,
  att: (p) => !!p.att,
  smp: (p) => !!p.smp,
  sig: (p) => !!p.sig,
  adv: (p) => !!p.adv?.length,
  tx: (p) => p.direction === 'sent',
  rx: (p) => p.direction === 'received',
  secret: (p) => p.secrets.length > 0 || p.sduSecrets.length > 0,
};

const MAC = /\b[0-9A-F]{2}(?::[0-9A-F]{2}){5}\b/gi;

function addresses(p, ctx) {
  const out = [];
  for (const r of p.adv || []) out.push(r.addr);
  for (const [, v] of p.fields) out.push(...(String(v).match(MAC) || []));
  const peer = p.connId === null ? null : ctx.connections?.[p.connId]?.peerAddr;
  if (peer) out.push(peer);
  return out.filter(Boolean).map((a) => a.toLowerCase());
}

/** field -> values of the packet (a packet matches when any value does). */
const FIELDS = {
  no: (p) => [p.no],
  time: (p) => [p.relUs / 1e6],
  len: (p) => [p.h4.length],
  handle: (p) => (p.handle === null ? [] : [p.handle]),
  conn: (p) => (p.connId === null ? [] : [p.connId]),
  cid: (p) => (p.l2cap ? [p.l2cap.cid] : []),
  'att.opcode': (p) => (p.att?.op === null || p.att?.op === undefined ? [] : [p.att.op]),
  'att.handle': (p) => (p.att?.handle === null || p.att?.handle === undefined ? [] : [p.att.handle]),
  'hci.opcode': (p) => (p.type === 'cmd' && p.h4.length > 2 ? [p.h4[1] | (p.h4[2] << 8)] : []),
  'hci.event': (p) => (p.type === 'evt' && p.h4.length > 1 ? [p.h4[1]] : []),
  dir: (p) => [p.direction === 'sent' ? 'tx' : 'rx'],
  addr: addresses,
  info: (p) => [p.summary.toLowerCase()],
};
export const FILTER_FIELDS = Object.keys(FIELDS);
const NUMERIC = new Set(['no', 'time', 'len', 'conn', 'handle', 'cid', 'att.opcode', 'att.handle', 'hci.opcode', 'hci.event']);
// Written in hex even without 0x, the way they are printed.
const HEX_FIELDS = new Set(['handle', 'cid', 'att.opcode', 'att.handle', 'hci.opcode', 'hci.event']);

const TOKEN = /\s*(&&|\|\||==|!=|>=|<=|[()!<>]|"[^"]*"?|[^\s()!<>=&|"]+|.)/y;

function tokenize(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  const src = text.trimEnd();
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src);
    if (!m) break;
    out.push({ t: m[1], at: TOKEN.lastIndex - m[1].length });
  }
  return out;
}

class FilterError extends Error {
  constructor(message, at) {
    super(`${message} (position ${at + 1})`);
    this.at = at;
  }
}

const textMatch = (needle) => (p) =>
  `${p.summary} ${p.name}`.toLowerCase().includes(needle)
  || p.fields.some(([k, v]) => `${k} ${v}`.toLowerCase().includes(needle));

function comparison(field, op, raw, at) {
  if (!NUMERIC.has(field)) {
    if (!['==', '!=', 'contains'].includes(op)) throw new FilterError(`${field} only supports ==, != and contains`, at);
    const want = raw.toLowerCase();
    const test = op === 'contains' || field === 'info' ? (v) => v.includes(want) : (v) => v === want;
    if (field === 'dir' && want !== 'tx' && want !== 'rx') throw new FilterError('dir is tx or rx', at);
    return (p, ctx) => {
      const values = FIELDS[field](p, ctx);
      return op === '!=' ? !values.some(test) : values.some(test);
    };
  }
  if (op === 'contains') throw new FilterError(`${field} is a number; use ==, != , < or >`, at);
  const hex = /^0x[0-9a-f]+$/i.test(raw) || (HEX_FIELDS.has(field) && /^[0-9a-f]+$/i.test(raw));
  const want = hex ? parseInt(raw.replace(/^0x/i, ''), 16) : /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN;
  if (Number.isNaN(want)) throw new FilterError(`"${raw}" is not a number`, at);
  const test = {
    '==': (v) => v === want, '!=': (v) => v === want, '<': (v) => v < want, '>': (v) => v > want, '<=': (v) => v <= want, '>=': (v) => v >= want,
  }[op];
  return (p, ctx) => {
    const values = FIELDS[field](p, ctx);
    return op === '!=' ? !values.some(test) : values.some(test);
  };
}

const OPS = new Set(['==', '!=', '<', '>', '<=', '>=', 'contains']);

/**
 * Compile a display filter.
 * @returns {{ok: true, match: (packet, analysis) => boolean} | {ok: false, error: string}}
 */
export function compileFilter(text) {
  const tokens = tokenize(String(text || ''));
  if (tokens.length === 0) return { ok: true, match: () => true };
  let i = 0;
  const end = () => String(text).length;
  const peek = () => tokens[i]?.t;
  const isOr = (t) => t === '||' || t?.toLowerCase() === 'or';
  const isAnd = (t) => t === '&&' || t?.toLowerCase() === 'and';

  const or = () => {
    let f = and();
    while (isOr(peek())) {
      i++;
      const a = f;
      const b = and();
      f = (p, c) => a(p, c) || b(p, c);
    }
    return f;
  };
  const and = () => {
    let f = not();
    // Two terms side by side are joined with "and".
    while (peek() !== undefined && peek() !== ')' && !isOr(peek())) {
      if (isAnd(peek())) i++;
      const a = f;
      const b = not();
      f = (p, c) => a(p, c) && b(p, c);
    }
    return f;
  };
  const not = () => {
    if (peek() === '!' || peek()?.toLowerCase() === 'not') {
      i++;
      const f = not();
      return (p, c) => !f(p, c);
    }
    return term();
  };
  const term = () => {
    const tok = tokens[i++];
    if (!tok) throw new FilterError('Expression ends too early', end());
    const { t, at } = tok;
    if (t === '(') {
      const f = or();
      if (tokens[i++]?.t !== ')') throw new FilterError('Missing ")"', at);
      return f;
    }
    if (t.startsWith('"')) {
      if (t.length < 2 || !t.endsWith('"')) throw new FilterError('Unclosed quote', at);
      return textMatch(t.slice(1, -1).toLowerCase());
    }
    if (OPS.has(t) || [')', '&&', '||', '&', '|', '=', '!'].includes(t)) throw new FilterError(`Unexpected "${t}"`, at);
    const word = t.toLowerCase();
    const op = peek()?.toLowerCase();
    if (OPS.has(op)) {
      if (!FIELDS[word]) throw new FilterError(`Unknown field "${t}"`, at);
      i++;
      const value = tokens[i++];
      if (!value) throw new FilterError(`Missing value after ${op}`, end());
      return comparison(word, op, value.t.replace(/^"|"$/g, ''), value.at);
    }
    if (peek() === '=') throw new FilterError('Use == to compare', tokens[i].at);
    return PROTOCOLS[word] || textMatch(word);
  };

  try {
    const f = or();
    if (i < tokens.length) throw new FilterError(`Unexpected "${tokens[i].t}"`, tokens[i].at);
    return { ok: true, match: (p, analysis) => f(p, analysis || {}) };
  } catch (e) {
    if (e instanceof FilterError) return { ok: false, error: e.message };
    throw e;
  }
}

/** The filter that follows one connection, or one device address. */
// By connection number, not handle: controllers reuse handles after a disconnect.
export const connectionFilter = (id) => `conn == ${id}`;
export const deviceFilter = (addr) => `addr == ${addr}`;
