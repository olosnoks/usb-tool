/**
 * Session logic for the Smart Card tool: what must be hidden (PINs, keys,
 * payment account numbers), the exchange history, the PIN retry counter, the
 * application list, follow-up commands, the byte-by-byte ATR and the script
 * export. Pure functions; nothing here talks to hardware.
 */
import {
  parseHex, toHex, parseAtr, parseTrace, decodeCommandApdu, decodeResponseApdu, buildGetResponse,
  insName, KNOWN_AIDS,
} from './smartcardTools.js';

const hexByte = (b) => b.toString(16).padStart(2, '0').toUpperCase();
/** Bytes as spaced hex, with `**` at every hidden index. */
export const maskedHex = (bytes, hidden) => Array.from(bytes, (b, i) => (hidden?.has(i) ? '**' : hexByte(b))).join(' ');

// ---------------------------------------------------------------- payment account data

// Every nibble is a decimal digit (F is padding, D the track 2 separator).
const nibbles = (bytes) => Array.from(bytes, hexByte).join('');

/**
 * Indexes of bytes that hold a payment account number or track data. It scans
 * for the tags anywhere (not only through a well-formed TLV tree), so truncated
 * or concatenated data is still masked. A false match only hides more.
 */
export function accountMask(bytes) {
  const hidden = new Set();
  const b = bytes;
  const hide = (from, to) => { for (let i = from; i < to; i++) hidden.add(i); };
  const valueAt = (p) => {
    let len = b[p];
    let start = p + 1;
    if (len === 0x81) { len = b[p + 1]; start = p + 2; }
    if (len === undefined) return null;
    const end = Math.min(b.length, start + len);
    return { len, start, end, value: b.slice(start, end), whole: start + len <= b.length };
  };
  for (let i = 0; i < b.length; i++) {
    const two = b[i] === 0x9f ? b[i + 1] : null;
    if (b[i] === 0x5a) {
      const v = valueAt(i + 1);
      if (v && v.len >= 6 && v.len <= 10 && v.value.length && /^\d+F*$/.test(nibbles(v.value))) {
        // Keep the last two bytes (last four digits) of a complete number.
        hide(v.start, v.whole ? v.end - 2 : v.end);
      }
    } else if (b[i] === 0x57 || two === 0x6b) {
      const v = valueAt(i + (two === null ? 1 : 2));
      if (v && v.len >= 8 && v.len <= 19 && v.value.length && /^\d+(D[\dF]*)?$/.test(nibbles(v.value)) && (!v.whole || nibbles(v.value).includes('D'))) {
        hide(v.start, v.end);
      }
    } else if (b[i] === 0x56) {
      const v = valueAt(i + 1);
      if (v && v.value[0] === 0x42 && v.value.length > 1 && Array.from(v.value.slice(1, 13)).every((c) => c >= 0x30 && c <= 0x39)) hide(v.start, v.end);
    } else if (two === 0x1f || two === 0x20) {
      const v = valueAt(i + 2);
      if (v && v.len >= 1 && v.len <= 48) hide(v.start, v.end);
    }
  }
  // Magnetic-stripe text ("%B4111...^") stored as ASCII.
  const text = Array.from(b, (c) => String.fromCharCode(c)).join('');
  for (const m of text.matchAll(/B\d{12,19}\^[\x20-\x7e]*/g)) hide(m.index, m.index + m[0].length);
  return hidden;
}

/** Masks for consecutive response parts, read as one stream (a 61 xx chain can split a number). */
export function chainMasks(parts) {
  const all = Uint8Array.from(parts.flatMap((p) => Array.from(p)));
  const hidden = accountMask(all);
  let at = 0;
  return parts.map((p) => {
    const own = new Set();
    for (let i = 0; i < p.length; i++) if (hidden.has(at + i)) own.add(i);
    at += p.length;
    return own;
  });
}

// ---------------------------------------------------------------- PINs and keys

const PIN_INS = new Set([0x20, 0x21, 0x24, 0x2c]);
const KEY_INS = new Set([0xd8, 0xfe, 0xff]);

/**
 * True when the command text carries a PIN, password or key. Works on the text
 * as typed, so a half-typed or mistyped command is already hidden.
 */
export function isSecretCommandText(text) {
  // Every non-hex character is dropped, so a stray separator or marker does not uncover the data.
  const s = String(text ?? '').replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (s.length <= 10) return false; // header, or header plus Le: no data field yet
  const ins = parseInt(s.slice(2, 4), 16);
  const p1p2 = s.slice(4, 8);
  return PIN_INS.has(ins) || KEY_INS.has(ins) || (ins === 0xda && p1p2 === '00D3') || (ins === 0xdb && p1p2 === '3FFF');
}

/** A command that uses up a PIN try if the value is wrong. */
export const spendsPinTry = (bytes) => bytes.length > 5 && PIN_INS.has(bytes[1]);

/** The command with its data field replaced by `**`. */
export function maskCommand(bytes) {
  if (!isSecretCommandText(toHex(bytes))) return toHex(bytes);
  const ext = bytes[4] === 0 && bytes.length >= 7;
  const from = ext ? 7 : 5;
  const hidden = new Set();
  for (let i = from; i < bytes.length; i++) hidden.add(i);
  return maskedHex(bytes, hidden);
}

// ---------------------------------------------------------------- free text (inputs, traces)

const HEX_RUN = /(?<![0-9A-Za-z])(?:0x)?(?:[0-9A-Fa-f]{2})+(?![0-9A-Za-z])(?:[ \t:,\-]*(?:0x)?(?:[0-9A-Fa-f]{2})+(?![0-9A-Za-z]))*/g;

const COMMAND_LINE = /^\s*(?:\[[^\]]*\]\s*|\d[\d:.\-]*\s+)?(?:>>|->|>|TX:?)/i;

// Card numbers pass the Luhn check; this keeps digit-only hex from being read as one.
function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d > 4 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Mask account data and PINs in any pasted text (hex field or trace log).
 * PINs are looked for on command lines only (>>, >, ->, TX): a reply or TLV
 * data whose second byte happens to be 20 is not a VERIFY.
 * Returns { text, accounts, secrets }.
 */
export function redactText(input) {
  let accounts = false;
  let secrets = false;
  const lines = String(input ?? '').split('\n');
  // Pass 1: find each line's hex run.
  const found = lines.map((line) => {
    const runs = [...line.matchAll(HEX_RUN)].filter((m) => m[0].replace(/0x/gi, '').replace(/[^0-9A-Fa-f]/g, '').length >= 4);
    return runs.map((m) => ({ at: m.index, raw: m[0], bytes: parseHex(m[0]) }));
  });
  // Pass 2: account numbers, over all runs as one stream so a split number is still caught.
  const flat = found.flatMap((runs, li) => runs.map((r) => ({ ...r, command: COMMAND_LINE.test(lines[li]) })));
  const own = flat.map((r) => accountMask(r.bytes));
  // Replies only, so a command between two parts of a 61 xx chain does not break the stream.
  const replies = flat.map((r, i) => (r.command ? null : i)).filter((i) => i !== null);
  const bodies = replies.map((i) => {
    const b = flat[i].bytes;
    return b.length >= 2 && (b[b.length - 2] === 0x90 || b[b.length - 2] === 0x61) ? b.slice(0, -2) : b;
  });
  chainMasks(bodies).forEach((set, k) => set.forEach((x) => own[replies[k]].add(x)));
  let n = 0;
  const out = lines.map((line, li) => {
    let res = '';
    let last = 0;
    for (const run of found[li]) {
      let hidden = own[n++];
      let shown = null;
      if (hidden.size) { accounts = true; shown = maskedHex(run.bytes, hidden); }
      if (COMMAND_LINE.test(line) && isSecretCommandText(run.raw)) { secrets = true; shown = maskCommand(run.bytes); }
      if (shown !== null) {
        res += line.slice(last, run.at) + shown;
        last = run.at + run.raw.length;
      }
    }
    res += line.slice(last);
    // Account numbers written as text.
    return res.replace(/B\d{12,19}\^\S*|(?<![0-9A-Fa-f])[3-6]\d{12,18}(?:[=D]\d{4,})?(?![0-9A-Fa-f])/g, (m) => {
      if (/^\d+$/.test(m) && !luhn(m)) return m;
      accounts = true;
      return `${'*'.repeat(8)}${/^\d+$/.test(m) ? m.slice(-4) : ''}`;
    });
  });
  return { text: out.join('\n'), accounts, secrets };
}

// ---------------------------------------------------------------- history

/**
 * One exchange. A PIN or key command is stored only in masked form (`bytes` is
 * null), so the secret is not kept after it has been entered.
 */
export function makeExchange(id, cmd, rsp, source = 'pasted') {
  const c = cmd instanceof Uint8Array ? cmd : parseHex(cmd);
  if (c.length < 4) throw new Error('A command APDU needs at least 4 bytes (CLA INS P1 P2).');
  const r = rsp === null || rsp === undefined || rsp === '' ? null : rsp instanceof Uint8Array ? rsp : parseHex(rsp);
  if (r && r.length < 2) throw new Error('A response APDU needs at least 2 bytes (SW1 SW2).');
  const secret = isSecretCommandText(toHex(c));
  return {
    id,
    source,
    secret,
    bytes: secret ? null : c,
    text: maskCommand(c),
    ins: c[1],
    p1: c[2],
    p2: c[3],
    hasData: c.length > 5,
    name: insName(c[1]).name,
    rsp: r,
    sw: r ? decodeResponseApdu(r).sw : null,
  };
}

/** Exchanges from a pasted or opened trace log. Returns { atr, exchanges }. */
export function exchangesFromTrace(text, firstId = 1) {
  const { steps } = parseTrace(text);
  let atr = null;
  const exchanges = [];
  steps.forEach((s, i) => {
    if (s.dir === 'atr') atr = s.hex;
    if (s.dir !== 'cmd' || !s.apdu?.ok) return;
    const next = steps[i + 1];
    const rsp = next && next.dir === 'rsp' && next.rapdu?.ok ? next.hex : null;
    exchanges.push(makeExchange(firstId + exchanges.length, s.hex, rsp, 'trace'));
  });
  return { atr, exchanges };
}

/** The masks for every response in the history, joined across 61 xx chains. */
export function historyMasks(history) {
  const masks = [];
  let group = [];
  const flush = () => {
    chainMasks(group.map((e) => (e.rsp ? e.rsp.slice(0, -2) : new Uint8Array(0)))).forEach((m) => masks.push(m));
    group = [];
  };
  history.forEach((e) => {
    group.push(e);
    if (!e.rsp || e.rsp[e.rsp.length - 2] !== 0x61) flush();
  });
  if (group.length) flush();
  return masks;
}

/** The history as a trace log that the Trace tab can read back. Always masked. */
export function exportScript(history, atrHex = '') {
  const masks = historyMasks(history);
  const out = ['# Smart card session exported by CARD-APDU. PINs, keys and account numbers are masked.'];
  if (atrHex) out.push(`<< ${atrHex}`);
  history.forEach((e, i) => {
    out.push(e.secret ? `# ${e.name} P2=${hexByte(e.p2)}: command not exported (it carries a PIN or key)` : `>> ${redactText(e.text).text}`);
    if (e.rsp) {
      const line = maskedHex(e.rsp, masks[i]);
      out.push(`${e.secret ? '# reply' : '<<'} ${line}`);
    }
  });
  return `${out.join('\n')}\n`;
}

// ---------------------------------------------------------------- PIN retry counter

const isSelectByAid = (e) => e.ins === 0xa4 && e.p1 === 0x04;
const okSw = (sw) => !!sw && /^(90 00|61 |62 |91 )/.test(sw.sw);

/**
 * What the history says about the retry counter of PIN reference `p2`:
 * { kind: 'left', left } | { kind: 'verified' } | { kind: 'unreported', sw } | { kind: 'unknown' }.
 * Selecting an application forgets it: PIN references belong to an application.
 */
export function pinTries(history, p2) {
  let state = { kind: 'unknown' };
  for (const e of history) {
    if (isSelectByAid(e) && okSw(e.sw)) state = { kind: 'unknown' };
    if (!PIN_INS.has(e.ins) || e.p2 !== p2) continue;
    const sw = e.sw?.sw;
    if (!sw) state = { kind: 'unknown' };
    else if (/^63 C/.test(sw)) state = { kind: 'left', left: parseInt(sw.slice(4), 16) };
    else if (sw === '69 83' || sw === '69 84') state = { kind: 'left', left: 0 };
    else if (sw === '90 00') state = { kind: 'verified' };
    else state = { kind: 'unreported', sw };
  }
  return state;
}

/**
 * May a PIN command be copied or sent? `ack` is the user's explicit
 * acknowledgement, only accepted for a last try or a card that gave no number.
 */
export function pinGate(tries, ack = false) {
  if (tries.kind === 'unknown') return { allowed: false, needsAck: false, text: 'Remaining tries unknown. Ask the card first: send the status query and record the reply.' };
  if (tries.kind === 'left' && tries.left === 0) return { allowed: false, needsAck: false, text: 'This PIN is blocked (0 tries left). Sending it again cannot succeed.' };
  if (tries.kind === 'left' && tries.left === 1) return { allowed: ack, needsAck: true, text: 'LAST TRY: 1 left. A wrong PIN blocks it.' };
  if (tries.kind === 'left') return { allowed: true, needsAck: false, text: `${tries.left} tries left. A wrong PIN uses one.` };
  if (tries.kind === 'verified') return { allowed: ack, needsAck: true, text: 'The card says this PIN is already verified and gave no counter. You may not need to send it.' };
  return { allowed: ack, needsAck: true, text: `The card answered the status query with ${tries.sw} and gave no counter.` };
}

/** VERIFY with no data: asks for the counter without using a try (ISO 7816-4). */
export const triesQuery = (p2) => `00 20 00 ${hexByte(p2)}`;

// ---------------------------------------------------------------- follow-up and application list

/** The command a 61 xx or 6C xx status asks for, or null. Never for a PIN or key command. */
export function followUp(cmd, sw) {
  if (!sw) return null;
  const [sw1, sw2] = sw.sw.split(' ').map((h) => parseInt(h, 16));
  if (sw1 === 0x61) return { label: `Get response (${sw2 || 256} bytes)`, hex: toHex(buildGetResponse(sw2 || 256).bytes) };
  if (sw1 !== 0x6c || !cmd) return null;
  const c = decodeCommandApdu(cmd);
  if (!c.ok || c.encoding !== 'short' || isSecretCommandText(toHex(cmd))) return null;
  const head = Array.from(cmd.slice(0, c.case === 3 || c.case === 4 ? 5 + c.lc : 4));
  return { label: `Resend with Le=${hexByte(sw2)}`, hex: toHex([...head, sw2]) };
}

/** Well-known applications with what the history shows for each, plus any other AID that was selected. */
export function applicationList(history) {
  const rows = KNOWN_AIDS.map((a) => ({ ...a, known: true, state: 'untried', sw: '' }));
  let selected = null;
  for (const e of history) {
    if (!isSelectByAid(e) || !e.bytes) continue;
    const c = decodeCommandApdu(e.bytes);
    if (!c.ok || !c.data.length) continue;
    const aid = toHex(c.data, '');
    // A SELECT may give a shortened AID (a partial DF name).
    let row = rows.find((r) => r.aid === aid) || rows.find((r) => r.aid.startsWith(aid) || aid.startsWith(r.aid));
    if (!row) { row = { id: aid, name: 'Other application', aid, known: false, state: 'untried', sw: '' }; rows.push(row); }
    if (!e.sw) continue;
    row.sw = e.sw.sw;
    row.state = okSw(e.sw) ? 'present' : e.sw.sw === '6A 82' ? 'absent' : 'refused';
    if (row.state === 'present') selected = row.id;
  }
  return { rows, selected };
}

// ---------------------------------------------------------------- ATR, byte by byte

const HIST_TAGS = {
  1: 'Country code', 2: 'Issuer identification number', 3: 'Card service data', 4: 'Initial access data',
  5: 'Card issuer data', 6: 'Pre-issuing data', 7: 'Card capabilities', 8: 'Status indicator',
};
const protoText = (t) => (t === 0 ? 'T=0 (character protocol)' : t === 1 ? 'T=1 (block protocol)' : t === 15 ? 'T=15 (global interface bytes follow)' : `T=${t} (RFU or proprietary)`);
const flags = (y) => ['TA', 'TB', 'TC', 'TD'].filter((_, i) => y & (1 << i)).join(', ') || 'none';

function interfaceMeaning(kind, group, v, protocol, atr) {
  if (kind === 'TA' && group === 1) {
    const f = atr.fiDi;
    return f.baud === null ? `FI=${f.FI.toString(16).toUpperCase()} DI=${f.DI.toString(16).toUpperCase()} (not tabulated here)` : `FI/DI: F=${f.F}, D=${f.D}, about ${f.baud.toLocaleString('en-US')} bit/s at ${(f.clockHz / 1e6).toFixed(4)} MHz`;
  }
  if (kind === 'TA' && group === 2) return `Specific mode: the card uses T=${v & 0x0f}; no protocol negotiation (PPS)`;
  if (kind === 'TB' && group === 1) return v === 0 ? 'VPP not used (deprecated field)' : 'VPP programming voltage (deprecated)';
  if (kind === 'TC' && group === 1) return v === 255 ? 'Minimum guard time (N=255)' : `Extra guard time N=${v}`;
  if (kind === 'TC' && group === 2) return `T=0 waiting time integer WI=${v}`;
  if (group >= 3 && protocol === 1) {
    if (kind === 'TA') return `T=1 information field size the card accepts: IFSC=${v} bytes`;
    if (kind === 'TB') return `T=1 waiting times: BWI=${v >> 4}, CWI=${v & 0x0f}`;
    if (kind === 'TC') return `T=1 error detection: ${v & 1 ? 'CRC' : 'LRC'}`;
  }
  if (group >= 3 && protocol === 15 && kind === 'TA') return `Clock stop and class indicator (classes ${['A (5 V)', 'B (3 V)', 'C (1.8 V)'].filter((_, i) => v & (1 << i)).join(', ') || 'none listed'})`;
  return 'Protocol-specific interface byte';
}

/** [{ index, hex, name, kind, meaning }] for every byte; kind is ts|t0|if|td|hist|tck|extra. */
export function annotateAtr(input) {
  const atr = typeof input === 'string' || input instanceof Uint8Array ? parseAtr(input) : input;
  const raw = atr.rawHex ? atr.rawHex.split(' ') : [];
  const d = atr.decodedHex ? Array.from(parseHex(atr.decodedHex)) : [];
  if (atr.TS === null) return { atr, bytes: raw.map((h, i) => ({ index: i, hex: h, name: '?', kind: 'extra', meaning: 'Not a valid ATR' })) };
  const out = [];
  const add = (name, kind, meaning) => out.push({ index: out.length, hex: raw[out.length], name, kind, meaning });
  add('TS', 'ts', `${atr.convention === 'direct' ? 'Direct' : 'Inverse'} convention`);
  if (raw.length > 1) add('T0', 't0', `Interface bytes to follow: ${flags(atr.Y1)}; ${atr.K} historical byte(s)`);
  let protocol = 0;
  for (const g of atr.interface) {
    for (const k of ['TA', 'TB', 'TC', 'TD']) {
      if (g[k] === null || out.length >= raw.length) continue;
      if (k === 'TD') {
        protocol = g.TD & 0x0f;
        add(`TD${g.index}`, 'td', `${protoText(protocol)}; next group: ${flags(g.TD >> 4)}`);
      } else add(`${k}${g.index}`, 'if', interfaceMeaning(k, g.index, g[k], protocol, atr));
    }
  }
  const histCount = atr.historical.bytes.length;
  const start = out.length;
  let objLeft = 0;
  let objName = '';
  for (let i = 0; i < histCount; i++) {
    const v = d[start + i];
    let meaning = 'Historical byte';
    if (i === 0) meaning = `Category: ${atr.historical.categoryName}`;
    else if (atr.historical.category === 0x00 && i >= histCount - 3) meaning = 'Status indicator';
    else if (atr.historical.category === 0x80 || atr.historical.category === 0x00) {
      if (objLeft > 0) { meaning = `${objName} value`; objLeft--; }
      else if (v !== 0) {
        objName = HIST_TAGS[v >> 4] || `Object ${(v >> 4).toString(16).toUpperCase()}`;
        objLeft = v & 0x0f;
        meaning = `${objName}, ${objLeft} byte(s) follow`;
      } else meaning = 'Padding';
    }
    if (v >= 0x20 && v < 0x7f) meaning += ` ('${String.fromCharCode(v)}')`;
    add(`H${i + 1}`, 'hist', meaning);
  }
  if (atr.tck.present && out.length < raw.length) add('TCK', 'tck', atr.tck.ok ? 'Check byte: XOR of T0..TCK is 00 (passed)' : 'Check byte: XOR check FAILED');
  while (out.length < raw.length) add('--', 'extra', 'Byte beyond the end of the ATR, or not decodable');
  return { atr, bytes: out };
}

/** One plain sentence about the protocols an ATR offers. */
export function protocolSummary(atr) {
  const list = [...new Set(atr.protocols)];
  if (!list.length) return 'T=0 only (no TD1): the reader exchanges single characters; long replies arrive through GET RESPONSE (61 xx).';
  return `${list.map(protoText).join(' and ')}.${list.length > 1 ? ' The first listed is the default; the reader may negotiate the other (PPS).' : ''}`;
}
