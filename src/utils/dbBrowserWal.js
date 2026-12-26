// Replay a SQLite write-ahead log (-wal) onto the bytes of its database, the way
// a checkpoint would. Format: https://www.sqlite.org/fileformat2.html#the_write_ahead_log
// Nothing is written to disk; the merged image only exists in memory.

const WAL_HEADER = 32;
const FRAME_HEADER = 24;
const SQLITE_MAGIC = 'SQLite format 3\u0000';

const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function checksum(bytes, start, length, littleEndian, s0, s1) {
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, length);
  let a = s0; let b = s1;
  for (let i = 0; i < length; i += 8) {
    a = (a + view.getUint32(i, littleEndian) + b) >>> 0;
    b = (b + view.getUint32(i + 4, littleEndian) + a) >>> 0;
  }
  return [a, b];
}

/** True when the database header says the file is in WAL journal mode. */
export function isWalMode(bytes) {
  return !!bytes && bytes.length > 100 && bytes[18] === 2;
}

/**
 * Returns { bytes, pageSize, frames, applied, pages }: `frames` is how many
 * valid frames the log holds, `applied` how many belong to committed
 * transactions, `pages` how many distinct pages they replaced.
 * Throws when the files do not fit together.
 */
export function applyWal(dbBytes, walBytes) {
  if (new TextDecoder().decode(dbBytes.subarray(0, 16)) !== SQLITE_MAGIC) throw new Error('The database file is not a SQLite database');
  if (walBytes.length < WAL_HEADER) throw new Error('The WAL file is empty or truncated (header is 32 bytes)');
  const magic = be32(walBytes, 0);
  if (magic !== 0x377f0682 && magic !== 0x377f0683) throw new Error('Not a SQLite WAL file (bad magic number at offset 0)');
  const little = magic === 0x377f0682;
  const pageSize = be32(walBytes, 8);
  const dbPageSize = (((dbBytes[16] << 8) | dbBytes[17]) === 1) ? 65536 : (dbBytes[16] << 8) | dbBytes[17];
  if (pageSize !== dbPageSize) throw new Error(`Page size mismatch: the WAL uses ${pageSize} bytes, the database ${dbPageSize}`);
  let [s0, s1] = checksum(walBytes, 0, 24, little, 0, 0);
  if (s0 !== be32(walBytes, 24) || s1 !== be32(walBytes, 28)) throw new Error('WAL header checksum does not match (offset 24)');

  const pages = new Map();
  let pending = [];
  let frames = 0; let applied = 0; let size = 0;
  for (let off = WAL_HEADER; off + FRAME_HEADER + pageSize <= walBytes.length; off += FRAME_HEADER + pageSize) {
    // A salt or checksum mismatch marks the end of the current log generation.
    if (be32(walBytes, off + 8) !== be32(walBytes, 16) || be32(walBytes, off + 12) !== be32(walBytes, 20)) break;
    [s0, s1] = checksum(walBytes, off, 8, little, s0, s1);
    [s0, s1] = checksum(walBytes, off + FRAME_HEADER, pageSize, little, s0, s1);
    if (s0 !== be32(walBytes, off + 16) || s1 !== be32(walBytes, off + 20)) break;
    frames++;
    pending.push([be32(walBytes, off), off + FRAME_HEADER]);
    const commit = be32(walBytes, off + 4);
    if (commit) {
      for (const [no, at] of pending) pages.set(no, at);
      applied += pending.length;
      pending = [];
      size = commit;
    }
  }
  if (!applied) throw new Error('The WAL file holds no committed transaction for this database');

  const out = new Uint8Array(size * pageSize);
  out.set(dbBytes.subarray(0, Math.min(dbBytes.length, out.length)));
  for (const [no, at] of pages) if (no >= 1 && no <= size) out.set(walBytes.subarray(at, at + pageSize), (no - 1) * pageSize);
  out[18] = 1; out[19] = 1; // rollback-journal mode: the log is now part of the image
  return { bytes: out, pageSize, frames, applied, pages: pages.size };
}
