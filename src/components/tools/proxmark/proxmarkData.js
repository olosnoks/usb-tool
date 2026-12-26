// Read/inspect helpers for the Proxmark tool: card identity, dump files, MIFARE Classic
// access bits, NDEF records and client log text. Everything here only reads and explains.

export const MAX_DUMP_FILE_BYTES = 64 * 1024;
export const MAX_LOG_FILE_BYTES = 1024 * 1024;

export const hex2 = (n) => (n & 0xff).toString(16).padStart(2, '0').toUpperCase();
export const hexSpaced = (bytes) => Array.from(bytes || [], hex2).join(' ');
export const asciiOf = (bytes) => Array.from(bytes || [], (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('');
export const word32 = (n) => `0x${((n ?? 0) >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;

/** Parses hex with spaces, colons, dashes or new lines. Errors give the position. */
export function parseHex(text) {
  const out = [];
  let high = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/[\s:,-]/.test(c)) continue;
    const v = parseInt(c, 16);
    if (Number.isNaN(v)) throw new Error(`Not a hex digit "${c}" at character ${i + 1}`);
    if (high === null) high = v;
    else { out.push((high << 4) | v); high = null; }
  }
  if (high !== null) throw new Error(`Odd number of hex digits: half a byte at character ${text.length}`);
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------------------
// Card identity
// ---------------------------------------------------------------------------

const SAK_TYPES = {
  0x00: ['MIFARE Ultralight or NTAG', 'NFC Forum Type 2', 'A small tag read as 4-byte pages, common in stickers, tickets and NFC cards.'],
  0x08: ['MIFARE Classic 1K (or compatible)', 'MIFARE Classic', '16 sectors of 4 blocks. Each sector has its own keys and access rules.'],
  0x09: ['MIFARE Mini', 'MIFARE Classic', '5 sectors of 4 blocks (320 bytes).'],
  0x10: ['MIFARE Plus 2K (security level 2)', 'MIFARE Plus', 'A Plus card running in an intermediate security level.'],
  0x11: ['MIFARE Plus 4K (security level 2)', 'MIFARE Plus', 'A Plus card running in an intermediate security level.'],
  0x18: ['MIFARE Classic 4K (or compatible)', 'MIFARE Classic', '32 sectors of 4 blocks followed by 8 sectors of 16 blocks.'],
  0x19: ['MIFARE Classic 2K', 'MIFARE Classic', '32 sectors of 4 blocks.'],
  0x20: ['ISO 14443-4 smart card', 'ISO 14443-4', 'A processor card (DESFire, payment card, passport, phone). Data is exchanged as commands, not as memory blocks.'],
  0x28: ['Smart card with MIFARE Classic 1K emulation', 'ISO 14443-4', 'Speaks ISO 14443-4 and also presents a Classic 1K memory.'],
  0x38: ['Smart card with MIFARE Classic 4K emulation', 'ISO 14443-4', 'Speaks ISO 14443-4 and also presents a Classic 4K memory.']
};

const MAKERS = {
  0x02: 'STMicroelectronics', 0x04: 'NXP Semiconductors', 0x05: 'Infineon', 0x07: 'Texas Instruments',
  0x16: 'EM Microelectronic', 0x1d: 'Shanghai Fudan'
};

/**
 * uid: bytes; atqa: the two bytes in the order the card sent them; sak: number.
 * Returns display strings and plain-language explanations. The type is a guess.
 */
export function describeCard({ uid = [], atqa, sak }) {
  const [type, technology, about] = SAK_TYPES[sak] || [
    sak === undefined || sak === null ? 'Unknown (no SAK)' : 'Unrecognised SAK value', 'ISO 14443A', 'This SAK is not in the built-in list.'
  ];
  let uidNote = `${uid.length}-byte UID.`;
  if (uid.length === 4) uidNote = uid[0] === 0x08 ? '4-byte random UID: it changes every time the card is powered.' : '4-byte UID. These are not guaranteed to be unique.';
  if (uid.length === 7) uidNote = `7-byte UID. Maker code ${hex2(uid[0])}: ${MAKERS[uid[0]] || 'not in the built-in list'}.`;
  if (uid.length === 10) uidNote = '10-byte UID.';
  return {
    uid: hexSpaced(uid),
    atqa: atqa && atqa.length === 2 ? `${hex2(atqa[1])} ${hex2(atqa[0])}` : '',
    sak: sak === undefined || sak === null ? '' : hex2(sak),
    technology,
    type,
    about,
    uidNote,
    atqaNote: atqa && atqa.length === 2
      ? `Answer to the first "who is there" call. It announces a ${['4', '7', '10', 'reserved-size'][(atqa[0] >> 6) & 3]}-byte UID.`
      : 'Not available.',
    sakNote: sak === undefined || sak === null ? 'Not available.' : `Select acknowledge: the card's answer once chosen.${sak & 0x20 ? ' Bit 6 set: it speaks ISO 14443-4.' : ''}`
  };
}

/**
 * Decodes the reply to an ISO14A_CONNECT reader command: arg0 is the select status and the
 * data is uid[10], uidlen, atqa[2], sak, ats_len, ats[]. Returns {found:false} when no
 * card answered, or null when the reply does not have that shape.
 */
export function decodeCardSelect(packet) {
  if (!packet || packet.ng) return null;
  if (packet.arg0 === 0) return { found: false };
  const p = packet.payload;
  if (!p || p.length < 15 || ![4, 7, 10].includes(p[10]) || packet.arg0 > 3) return null;
  const atsLen = p[14];
  return {
    found: true,
    uid: Array.from(p.slice(0, p[10])),
    atqa: [p[11], p[12]],
    sak: p[13],
    ats: Array.from(p.slice(15, 15 + atsLen))
  };
}

// ---------------------------------------------------------------------------
// Client log text (output of the desktop Proxmark3 client)
// ---------------------------------------------------------------------------

/** Antenna voltages from `hw tune` output lines. Missing values stay undefined. */
export function parseTuning(text) {
  const pick = (re) => {
    const all = [...String(text).matchAll(re)];
    const last = all[all.length - 1];
    return last ? Number(last[1] ?? last[2]) : undefined;
  };
  return {
    lf: pick(/LF antenna:\s*([\d.]+)\s*V[^\n]*125|\b125(?:\.0+)?\s*kHz[ \t.:]*([\d.]+)\s*V/gi),
    hf: pick(/HF antenna:\s*([\d.]+)\s*V|13\.56\s*MHz[ \t.:]*([\d.]+)\s*V/gi)
  };
}

/** UID, ATQA and SAK from `hf 14a info` / `hf search` output, or null. */
export function parseLogIdentity(text) {
  const uid = String(text).match(/\bUID\s*:\s*((?:[0-9A-Fa-f]{2}[ \t]+){3,9}[0-9A-Fa-f]{2})\b/);
  if (!uid) return null;
  const atqa = String(text).match(/\bATQA\s*:\s*([0-9A-Fa-f]{2})[ \t]*([0-9A-Fa-f]{2})\b/);
  const sak = String(text).match(/\bSAK\s*:\s*([0-9A-Fa-f]{2})\b/);
  return {
    uid: Array.from(parseHex(uid[1])),
    atqa: atqa ? [parseInt(atqa[2], 16), parseInt(atqa[1], 16)] : undefined,
    sak: sak ? parseInt(sak[1], 16) : undefined
  };
}

// ---------------------------------------------------------------------------
// Dump files
// ---------------------------------------------------------------------------

const CLASSIC_SIZES = { 320: 'MIFARE Mini', 1024: 'MIFARE Classic 1K', 2048: 'MIFARE Classic 2K', 4096: 'MIFARE Classic 4K' };

function buildDump(name, bytes, card) {
  if (!bytes.length) throw new Error('The file holds no data');
  let layout = 'blocks';
  if (CLASSIC_SIZES[bytes.length]) layout = 'classic';
  else if (bytes.length % 4 === 0 && bytes.length <= 924) layout = 'pages';
  const blockSize = layout === 'pages' ? 4 : 16;
  if (bytes.length % blockSize) throw new Error(`${bytes.length} bytes is not a whole number of ${blockSize}-byte blocks: the file is cut off at byte ${bytes.length - (bytes.length % blockSize)}`);
  const label = CLASSIC_SIZES[bytes.length] || (layout === 'pages' ? 'Page dump (Ultralight / NTAG)' : 'Unrecognised size');
  return { name, bytes, layout, blockSize, label, card: card || null };
}

function fromEml(text) {
  const out = [];
  let width = 0;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (!/^[0-9a-fA-F]+$/.test(line) || (line.length !== 32 && line.length !== 8)) {
      throw new Error(`Line ${i + 1}: expected 32 hex digits (a block) or 8 (a page)`);
    }
    if (width && line.length !== width) throw new Error(`Line ${i + 1}: length differs from the lines above`);
    width = line.length;
    out.push(...parseHex(line));
  });
  return Uint8Array.from(out);
}

function fromJson(name, text) {
  let json;
  try { json = JSON.parse(text); } catch (err) { throw new Error(`Not valid JSON: ${err.message}`); }
  const blocks = json && json.blocks;
  if (!blocks || typeof blocks !== 'object') throw new Error('JSON dump has no "blocks" object');
  const count = Object.keys(blocks).length;
  const out = [];
  for (let i = 0; i < count; i++) {
    const line = blocks[String(i)];
    if (typeof line !== 'string') throw new Error(`JSON dump is missing block ${i}`);
    if (!/^([0-9a-fA-F]{32}|[0-9a-fA-F]{8})$/.test(line)) throw new Error(`Block ${i} is not 16 or 4 bytes of hex`);
    out.push(...parseHex(line));
  }
  let card = null;
  if (json.Card && typeof json.Card.UID === 'string') {
    const c = json.Card;
    try {
      card = {
        uid: Array.from(parseHex(c.UID)),
        atqa: c.ATQA ? Array.from(parseHex(c.ATQA)) : undefined,
        sak: c.SAK ? parseHex(c.SAK)[0] : undefined
      };
    } catch {
      card = null; // the blocks are still usable
    }
  }
  return buildDump(name, Uint8Array.from(out), card);
}

/** Reads a .bin/.mfd/.dump (raw), .eml (hex lines) or Proxmark .json dump. */
export function parseDumpFile(name, buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length > MAX_DUMP_FILE_BYTES) throw new Error(`File is ${bytes.length} bytes; card dumps are at most ${MAX_DUMP_FILE_BYTES} bytes`);
  const lower = String(name).toLowerCase();
  if (lower.endsWith('.json')) return fromJson(name, new TextDecoder().decode(bytes));
  if (lower.endsWith('.eml')) return buildDump(name, fromEml(new TextDecoder().decode(bytes)));
  return buildDump(name, bytes);
}

export const blockAt = (dump, i) => dump.bytes.subarray(i * dump.blockSize, (i + 1) * dump.blockSize);

/** MIFARE Classic sectors: [{index, first, count}]. Sectors 32+ have 16 blocks. */
export function classicSectors(dump) {
  const total = dump.bytes.length / 16;
  const out = [];
  for (let first = 0, index = 0; first < total; index++) {
    const count = index < 32 ? 4 : 16;
    out.push({ index, first, count });
    first += count;
  }
  return out;
}

// ---------------------------------------------------------------------------
// MIFARE Classic access conditions (NXP MF1S50 data sheet tables)
// ---------------------------------------------------------------------------

const DATA_RULES = {
  '000': ['A or B', 'A or B', 'A or B', 'A or B'],
  '010': ['A or B', 'never', 'never', 'never'],
  100: ['A or B', 'B', 'never', 'never'],
  110: ['A or B', 'B', 'B', 'A or B'],
  '001': ['A or B', 'never', 'never', 'A or B'],
  '011': ['B', 'B', 'never', 'never'],
  101: ['B', 'never', 'never', 'never'],
  111: ['never', 'never', 'never', 'never']
};
// [write key A, read access bits, write access bits, read key B, write key B]
const TRAILER_RULES = {
  '000': ['A', 'A', 'never', 'A', 'A'],
  '010': ['never', 'A', 'never', 'A', 'never'],
  100: ['B', 'A or B', 'never', 'never', 'B'],
  110: ['never', 'A or B', 'never', 'never', 'never'],
  '001': ['A', 'A', 'A', 'A', 'A'],
  '011': ['B', 'A or B', 'B', 'never', 'B'],
  101: ['never', 'A or B', 'B', 'never', 'never'],
  111: ['never', 'A or B', 'never', 'never', 'never']
};

/** Decodes a 16-byte sector trailer. valid=false when the inverted copies disagree. */
export function decodeAccessBits(trailer) {
  if (!trailer || trailer.length !== 16) return null;
  const [b6, b7, b8] = [trailer[6], trailer[7], trailer[8]];
  const c1 = b7 >> 4;
  const c2 = b8 & 0x0f;
  const c3 = b8 >> 4;
  const valid = (b6 & 0x0f) === (~c1 & 0x0f) && b6 >> 4 === (~c2 & 0x0f) && (b7 & 0x0f) === (~c3 & 0x0f);
  const groups = [0, 1, 2, 3].map((i) => {
    const code = `${(c1 >> i) & 1}${(c2 >> i) & 1}${(c3 >> i) & 1}`;
    if (i === 3) {
      const [writeA, readAccess, writeAccess, readB, writeB] = TRAILER_RULES[code];
      return { group: i, code, trailer: true, writeA, readAccess, writeAccess, readB, writeB };
    }
    const [read, write, increment, decrement] = DATA_RULES[code];
    return { group: i, code, trailer: false, read, write, increment, decrement };
  });
  return { valid, bytes: hexSpaced(trailer.slice(6, 9)), userByte: hex2(trailer[9]), groups };
}

/** Which access group covers block `offset` of a sector with `count` blocks. */
export const accessGroupOf = (offset, count) => (offset === count - 1 ? 3 : count === 4 ? offset : Math.floor(offset / 5));

export function accessSentence(g) {
  if (g.trailer) return `access bits: read ${g.readAccess}, write ${g.writeAccess}. Key A: never readable, write ${g.writeA}. Key B: read ${g.readB}, write ${g.writeB}`;
  return `read ${g.read}, write ${g.write}, increment ${g.increment}, decrement ${g.decrement}`;
}

/** Block-by-block differences between two dumps. */
export function diffDumps(a, b) {
  const size = a.blockSize === b.blockSize ? a.blockSize : 16;
  const length = Math.max(a.bytes.length, b.bytes.length);
  const rows = [];
  let changedBytes = 0;
  for (let start = 0; start < length; start += size) {
    const left = a.bytes.subarray(start, start + size);
    const right = b.bytes.subarray(start, start + size);
    const offsets = [];
    for (let i = 0; i < Math.max(left.length, right.length); i++) if (left[i] !== right[i]) offsets.push(i);
    if (offsets.length) rows.push({ block: start / size, left, right, offsets });
    changedBytes += offsets.length;
  }
  return { rows, changedBytes, sameLength: a.bytes.length === b.bytes.length };
}

/** A readable text report of a loaded dump. */
export function dumpReport(dump) {
  const unit = dump.layout === 'pages' ? 'page' : 'block';
  const lines = [`Dump report: ${dump.name}`, `${dump.label}, ${dump.bytes.length} bytes`, ''];
  const sectors = dump.layout === 'classic' ? classicSectors(dump) : [{ index: 0, first: 0, count: dump.bytes.length / dump.blockSize }];
  for (const s of sectors) {
    const access = dump.layout === 'classic' ? decodeAccessBits(blockAt(dump, s.first + s.count - 1)) : null;
    if (dump.layout === 'classic') lines.push(`Sector ${s.index}${access.valid ? '' : ' (access bits INVALID)'}`);
    for (let o = 0; o < s.count; o++) {
      const bytes = blockAt(dump, s.first + o);
      const rule = access && access.valid ? `  ${accessSentence(access.groups[accessGroupOf(o, s.count)])}` : '';
      lines.push(`${unit} ${String(s.first + o).padStart(3, '0')}  ${hexSpaced(bytes)}  |${asciiOf(bytes)}|${rule}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// NDEF
// ---------------------------------------------------------------------------

const URI_PREFIXES = ['', 'http://www.', 'https://www.', 'http://', 'https://', 'tel:', 'mailto:', 'ftp://anonymous:anonymous@', 'ftp://ftp.', 'ftps://', 'sftp://', 'smb://', 'nfs://', 'ftp://', 'dav://', 'news:', 'telnet://', 'imap:', 'rtsp://', 'urn:', 'pop:', 'sip:', 'sips:', 'tftp:', 'btspp://', 'btl2cap://', 'btgoep://', 'tcpobex://', 'irdaobex://', 'file://', 'urn:epc:id:', 'urn:epc:tag:', 'urn:epc:pat:', 'urn:epc:raw:', 'urn:epc:', 'urn:nfc:'];
const TNF = ['Empty', 'Well known', 'MIME type', 'Absolute URI', 'External', 'Unknown', 'Unchanged', 'Reserved'];

/** Finds the NDEF message TLV (0x03) in a tag's data area. Returns its bytes or null. */
export function findNdefTlv(data) {
  let i = 0;
  while (i < data.length) {
    const tag = data[i++];
    if (tag === 0x00) continue;
    if (tag === 0xfe) return null;
    if (![0x01, 0x02, 0x03, 0xfd].includes(tag)) return null;
    let len = data[i++];
    if (len === 0xff) { len = (data[i] << 8) | data[i + 1]; i += 2; }
    if (len === undefined || i + len > data.length) return null;
    if (tag === 0x03) return data.subarray(i, i + len);
    i += len;
  }
  return null;
}

/** The bytes of a dump where an NDEF message would be stored. */
export function ndefFromDump(dump) {
  if (dump.layout === 'pages') return findNdefTlv(dump.bytes.subarray(16));
  if (dump.layout !== 'classic') return findNdefTlv(dump.bytes);
  const area = [];
  for (const s of classicSectors(dump)) {
    if (s.index === 0 || s.index === 16) continue; // application directory sectors
    for (let o = 0; o < s.count - 1; o++) area.push(...blockAt(dump, s.first + o));
  }
  return findNdefTlv(Uint8Array.from(area));
}

/** Decodes an NDEF message into records. Throws with the byte offset on bad input. */
export function decodeNdef(bytes, depth = 0) {
  const records = [];
  let i = 0;
  const need = (n, what) => {
    if (i + n > bytes.length) throw new Error(`NDEF record ${records.length + 1}: ${what} runs past the end at byte ${i}`);
  };
  const utf8 = (b) => new TextDecoder('utf-8').decode(b);
  while (i < bytes.length) {
    const header = bytes[i++];
    if (header & 0x20) throw new Error(`NDEF record ${records.length + 1}: chunked records are not supported (byte ${i - 1})`);
    need(1, 'type length');
    const typeLength = bytes[i++];
    let length;
    if (header & 0x10) { need(1, 'payload length'); length = bytes[i++]; }
    else {
      need(4, 'payload length');
      length = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
      i += 4;
    }
    let idLength = 0;
    if (header & 0x08) { need(1, 'ID length'); idLength = bytes[i++]; }
    need(typeLength, 'type');
    const type = utf8(bytes.subarray(i, i + typeLength));
    i += typeLength;
    need(idLength, 'ID');
    i += idLength;
    need(length, 'payload');
    const payload = bytes.subarray(i, i + length);
    i += length;

    const tnf = header & 0x07;
    const record = { tnf: TNF[tnf], type, length, payload, kind: 'Data', value: hexSpaced(payload) };
    if (tnf === 1 && type === 'U' && length) {
      record.kind = 'Link';
      record.value = (URI_PREFIXES[payload[0]] || '') + utf8(payload.subarray(1));
    } else if (tnf === 1 && type === 'T' && length) {
      const langLength = payload[0] & 0x3f;
      const encoding = payload[0] & 0x80 ? 'utf-16be' : 'utf-8';
      record.kind = `Text (${utf8(payload.subarray(1, 1 + langLength))})`;
      record.value = new TextDecoder(encoding).decode(payload.subarray(1 + langLength));
    } else if (tnf === 1 && type === 'Sp' && depth < 2) {
      record.kind = 'Smart poster';
      record.value = decodeNdef(payload, depth + 1).map((r) => r.value).join(' | ');
    } else if (tnf === 2) {
      record.kind = 'MIME data';
      if (/^text\/|json|vcard/i.test(type)) record.value = utf8(payload);
    } else if (tnf === 3) {
      record.kind = 'Link';
      record.value = type;
    }
    records.push(record);
    if (header & 0x40) break; // message end
  }
  return records;
}
