// Look for deleted rows that are still physically present in a SQLite file:
// pages on the freelist, the unallocated gap of table pages and freeblocks.
// Read-only and heuristic: only records that decode completely are reported.
// File format: https://www.sqlite.org/fileformat2.html

const be16 = (b, o) => (b[o] << 8) | b[o + 1];
const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const FIXED = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0];

function varint(b, o, end) {
  let v = 0;
  for (let i = 0; i < 9 && o + i < end; i++) {
    const c = b[o + i];
    if (i === 8) return [v * 256 + c, 9];
    v = v * 128 + (c & 0x7f);
    if (!(c & 0x80)) return [v, i + 1];
  }
  return null;
}

function decodeValue(b, o, type, decoder) {
  if (type === 0) return null;
  if (type === 8) return 0;
  if (type === 9) return 1;
  if (type === 7) return new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0);
  if (type < 7) {
    const n = FIXED[type];
    let v = BigInt(0);
    for (let i = 0; i < n; i++) v = (v << 8n) | BigInt(b[o + i]);
    v = BigInt.asIntN(n * 8, v);
    return Number.isSafeInteger(Number(v)) ? Number(v) : String(v);
  }
  const len = (type - 12 - (type % 2)) / 2;
  const slice = b.subarray(o, o + len);
  return type % 2 ? decoder.decode(slice) : slice.slice();
}

/** Parse a table-leaf cell at `o`, or null when the bytes are not a whole record. */
function readCell(b, o, end, usable, decoder) {
  const p = varint(b, o, end);
  if (!p || p[0] < 2 || p[0] > usable - 35) return null; // overflow records are skipped
  const r = varint(b, o + p[1], end);
  if (!r || r[0] < 1) return null;
  const start = o + p[1] + r[1];
  const stop = start + p[0];
  if (stop > end) return null;
  const h = varint(b, start, stop);
  if (!h || h[0] < h[1] + 1 || h[0] > p[0]) return null;
  const types = [];
  let at = start + h[1];
  let body = 0;
  while (at < start + h[0]) {
    const t = varint(b, at, start + h[0]);
    if (!t || t[0] === 10 || t[0] === 11) return null;
    types.push(t[0]);
    body += t[0] < 12 ? FIXED[t[0]] : (t[0] - 12 - (t[0] % 2)) / 2;
    at += t[1];
  }
  if (h[0] + body !== p[0]) return null;
  const values = [];
  let v = start + h[0];
  try {
    for (const t of types) {
      values.push(decodeValue(b, v, t, decoder));
      v += t < 12 ? FIXED[t] : (t - 12 - (t % 2)) / 2;
    }
  } catch { return null; } // invalid text
  return { rowid: r[0], values, types, length: stop - o };
}

const signature = (rowid, values) => `${rowid}|${values.map((v) => (v instanceof Uint8Array ? `x${v.join(',')}` : JSON.stringify(v))).join('|')}`;

/** Does a record's storage fit a table's declared column types? */
function fits(types, columns) {
  if (types.length !== columns.length) return false;
  return types.every((t, i) => {
    const d = columns[i].type.toUpperCase();
    if (t === 0 || columns[i].rowidAlias) return true;
    const text = t >= 13 && t % 2 === 1;
    if (/INT|REAL|FLOA|DOUB/.test(d)) return !text && !(t >= 12);
    if (/CHAR|CLOB|TEXT/.test(d)) return text;
    return true;
  });
}

/**
 * tables: [{ name, rootpage, columns: [{ name, type, rowidAlias }] }]
 * Returns { freelistPages, records: [{ table, rowid, values, page, offset, source }], truncated }.
 */
export function recoverDeleted(bytes, tables, { limit = 2000 } = {}) {
  if (bytes.length < 512 || new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Not a SQLite database image');
  const pageSize = be16(bytes, 16) === 1 ? 65536 : be16(bytes, 16);
  const usable = pageSize - bytes[20];
  const count = Math.floor(bytes.length / pageSize);
  const encoding = be32(bytes, 56);
  const decoder = new TextDecoder(encoding === 2 ? 'utf-16le' : encoding === 3 ? 'utf-16be' : 'utf-8', { fatal: true });
  const pageOf = (no) => bytes.subarray((no - 1) * pageSize, no * pageSize);

  const freelist = [];
  const seen = new Set();
  for (let trunk = be32(bytes, 32); trunk > 0 && trunk <= count && !seen.has(trunk);) {
    seen.add(trunk);
    freelist.push({ page: trunk, trunk: true });
    const p = pageOf(trunk);
    const n = Math.min(be32(p, 4), (usable / 4) - 2);
    for (let i = 0; i < n; i++) {
      const leaf = be32(p, 8 + i * 4);
      if (leaf > 0 && leaf <= count && !seen.has(leaf)) { seen.add(leaf); freelist.push({ page: leaf, trunk: false }); }
    }
    trunk = be32(p, 0);
  }

  // Which table owns which leaf page.
  const owner = new Map();
  for (const t of tables) {
    const stack = [t.rootpage];
    const visited = new Set();
    while (stack.length) {
      const no = stack.pop();
      if (!(no >= 1 && no <= count) || visited.has(no)) continue;
      visited.add(no);
      const p = pageOf(no);
      const h = no === 1 ? 100 : 0;
      if (p[h] === 0x0d) owner.set(no, t);
      else if (p[h] === 0x05) {
        stack.push(be32(p, h + 8));
        const n = be16(p, h + 3);
        for (let i = 0; i < n; i++) stack.push(be32(p, be16(p, h + 12 + i * 2)));
      }
    }
  }

  const liveCells = (no) => {
    const p = pageOf(no);
    const h = no === 1 ? 100 : 0;
    const out = [];
    const n = be16(p, h + 3);
    for (let i = 0; i < n && h + 8 + i * 2 + 1 < usable; i++) {
      const off = be16(p, h + 8 + i * 2);
      const c = off < usable ? readCell(p, off, usable, usable, decoder) : null;
      if (c) out.push({ ...c, offset: off });
    }
    return out;
  };

  const known = new Set();
  for (const [no, t] of owner) for (const c of liveCells(no)) known.add(`${t.name}|${signature(c.rowid, c.values)}`);

  const records = [];
  let truncated = false;
  const add = (cell, table, page, offset, source) => {
    const match = table ? (cell.types.length <= table.columns.length ? table : null) : tables.find((t) => fits(cell.types, t.columns));
    if (!match) return false;
    if (cell.values.length < 2 || cell.values.every((v) => v === null || v === 0 || v === '')) return false;
    const key = `${match.name}|${signature(cell.rowid, cell.values)}`;
    if (known.has(key)) return true;
    if (records.length >= limit) { truncated = true; return true; }
    known.add(key);
    const values = match.columns.map((c, i) => (c.rowidAlias ? cell.rowid : cell.values[i] ?? null));
    records.push({ table: match.name, guessed: !table, rowid: cell.rowid, values, page, offset, source });
    return true;
  };
  const scan = (p, from, to, table, no, source) => {
    for (let o = from; o < to - 4;) {
      const c = p[o] ? readCell(p, o, to, usable, decoder) : null;
      if (c && add(c, table, no, o, source)) o += c.length;
      else o++;
    }
  };

  for (const f of freelist) {
    const p = pageOf(f.page);
    if (f.trunk || p[0] !== 0x0d) continue;
    const n = be16(p, 3);
    for (let i = 0; i < n && 9 + i * 2 < usable; i++) {
      const off = be16(p, 8 + i * 2);
      const c = off < usable ? readCell(p, off, usable, usable, decoder) : null;
      if (c) add(c, null, f.page, off, 'freelist page');
    }
  }
  for (const [no, table] of owner) {
    const p = pageOf(no);
    const h = no === 1 ? 100 : 0;
    const gapStart = h + 8 + be16(p, h + 3) * 2;
    const content = be16(p, h + 5) || 65536;
    scan(p, gapStart, Math.min(content, usable), table, no, 'unallocated');
    const visited = new Set();
    for (let fb = be16(p, h + 1); fb > 0 && fb + 4 <= usable && !visited.has(fb); fb = be16(p, fb)) {
      visited.add(fb);
      scan(p, fb + 4, Math.min(usable, fb + be16(p, fb + 2)), table, no, 'freeblock');
    }
  }
  return { freelistPages: freelist.length, pageSize, pages: count, records, truncated };
}
