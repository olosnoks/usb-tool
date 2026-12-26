/**
 * massStorageSession.js — the non-visual logic of the Mass Storage Inspector
 * workbench: status lamp, unplug watcher, byte-pattern search, expected-hash
 * comparison, recursive file listing (CSV export) and formatting.
 */

export const fmtBytes = (n) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 2 : 0)} ${u[i]}`;
};

export const fmtDate = (d) => (d && !Number.isNaN(d.getTime()) ? d.toISOString().replace('T', ' ').slice(0, 16) : '');

export const fmtAttrs = (e) => [e.readOnly && 'R', e.hidden && 'H', e.system && 'S'].filter(Boolean).join('');

/** The status lamp for the current state. Example data always reads SAMPLE. */
export function lampFor({ kind, sample, job, busy, error, unplugged }) {
  if (sample) return { state: job || busy ? 'busy' : 'idle', label: 'SAMPLE' };
  if (unplugged) return { state: 'offline', label: 'DRIVE REMOVED' };
  if (job) return { state: 'busy', label: { hashing: 'HASHING', imaging: 'IMAGING', verifying: 'VERIFYING', carving: 'CARVING', searching: 'SEARCHING', exporting: 'EXPORTING' }[job] || 'WORKING' };
  if (busy) return { state: 'busy', label: busy === 'connect' ? 'CONNECTING' : 'READING' };
  if (error) return { state: 'error', label: 'ERROR' };
  if (kind === 'file') return { state: 'ready', label: 'IMAGE LOADED' };
  if (kind === 'device') return { state: 'ready', label: 'DRIVE CONNECTED' };
  return { state: 'offline', label: 'NO EVIDENCE' };
}

/** Call `onGone` when `device` is unplugged. Returns a function that stops watching. */
export function watchUnplug(usb, device, onGone) {
  if (!usb?.addEventListener || !device) return () => {};
  const handler = (event) => { if (event.device === device) onGone(); };
  usb.addEventListener('disconnect', handler);
  return () => usb.removeEventListener('disconnect', handler);
}

/** Turn a search box value into bytes. Throws with the position of the first bad character. */
export function parseSearchPattern(input, mode = 'text') {
  if (!input) throw new Error('Type something to search for.');
  if (mode !== 'hex') return new TextEncoder().encode(input);
  let digits = '';
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (/\s/.test(c)) continue;
    if (!/[0-9a-f]/i.test(c)) throw new Error(`Invalid hex character "${c}" at position ${i + 1}.`);
    digits += c;
  }
  if (!digits) throw new Error('Type something to search for.');
  if (digits.length % 2) throw new Error(`Hex needs two digits per byte: digit ${digits.length} (the last one) has no pair.`);
  return Uint8Array.from(digits.match(/../g), (h) => parseInt(h, 16));
}

/**
 * Find `pattern` at or after byte `from`. `read(offset, length)` is any disk reader.
 * Returns the byte offset, -1 when not found, or null when cancelled.
 */
export async function searchBytes(read, total, pattern, from = 0, { chunkBytes = 1 << 20, onProgress = () => {}, shouldCancel = () => false } = {}) {
  const overlap = pattern.length - 1;
  for (let pos = Math.max(0, from); pos + pattern.length <= total; pos += chunkBytes) {
    if (shouldCancel()) return null;
    const buf = await read(pos, Math.min(chunkBytes + overlap, total - pos));
    for (let i = buf.indexOf(pattern[0]); i !== -1 && i + pattern.length <= buf.length; i = buf.indexOf(pattern[0], i + 1)) {
      let k = 1;
      while (k < pattern.length && buf[i + k] === pattern[k]) k++;
      if (k === pattern.length) return pos + i;
    }
    onProgress({ done: Math.min(total, pos + chunkBytes) - from, total: total - from });
  }
  return -1;
}

const HASH_KINDS = { 32: ['md5', 'MD5'], 40: ['sha1', 'SHA-1'], 64: ['sha256', 'SHA-256'] };

/** Compare a pasted hash with the computed ones: null when empty, else { ok, text }. */
export function compareHash(expected, hashes) {
  const value = String(expected || '').replace(/\s+/g, '').toLowerCase();
  if (!value) return null;
  const bad = value.search(/[^0-9a-f]/);
  if (bad >= 0) return { ok: false, text: `Not a hash: character ${bad + 1} is not hexadecimal.` };
  const kind = HASH_KINDS[value.length];
  if (!kind) return { ok: false, text: `Not a hash: ${value.length} characters (MD5 has 32, SHA-1 40, SHA-256 64).` };
  if (!hashes) return { ok: false, text: `${kind[1]} recognised. Hash the evidence to compare.` };
  const ok = hashes[kind[0]] === value;
  return { ok, text: ok ? `${kind[1]} MATCH` : `${kind[1]} MISMATCH` };
}

/** Directory listing for a FAT or exFAT volume; `dir` is a folder entry, or null for the root. */
export const listDirectory = (vol, dir) => (!dir ? vol.list() : vol.type === 'exFAT' ? vol.list(dir) : vol.list(dir.cluster));

/** Every entry of a volume, depth first. Deleted folders are listed but not entered. */
export async function walkVolume(vol, { limit = 20000, shouldCancel = () => false } = {}) {
  const out = [];
  const seen = new Set();
  const visit = async (dir, prefix) => {
    for (const e of await listDirectory(vol, dir)) {
      if (out.length >= limit || shouldCancel()) return;
      const path = `${prefix}/${e.name}`;
      out.push({ path, entry: e });
      if (e.isDir && !e.deleted && e.cluster >= 2 && !seen.has(e.cluster)) {
        seen.add(e.cluster);
        await visit(e, path);
      }
    }
  };
  await visit(null, '');
  return out;
}

// Names come from the evidence: quote everything, and defuse spreadsheet formulas.
const csvCell = (v) => {
  const s = String(v ?? '');
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export function listingToCsv(rows) {
  const head = ['path', 'type', 'size_bytes', 'modified_utc', 'deleted', 'attributes', 'first_cluster'];
  const lines = rows.map(({ path, entry: e }) => [path, e.isDir ? 'folder' : 'file', e.isDir ? '' : e.size, fmtDate(e.modified), e.deleted ? 'yes' : 'no', fmtAttrs(e), e.cluster].map(csvCell).join(','));
  return [head.join(','), ...lines].join('\r\n') + '\r\n';
}

/** MIME type of a picture the browser can show, from its first bytes; null otherwise. */
export function pictureType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  return null;
}

export const looksLikeText = (b) => b.length > 0 && b.every((x) => x === 9 || x === 10 || x === 13 || (x >= 32 && x !== 0x7f));
