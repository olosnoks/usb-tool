// Engine of the Hash & HMAC calculator: chunked hashing of files with progress
// and cancel, "expected digest" parsing and SHA256SUMS import/export. Local only.
import {
  ALGORITHMS, createHasher, digestBytes, toHex, hexToBytes, normalizeDigest, detectAlgorithms, sumsFileName,
} from './hashSuite.js';

export const CHUNK_SIZE = 1024 * 1024;
/** Up to this size, unkeyed SHA-1/2 use Web Crypto on the whole buffer (far faster, off the UI thread). */
export const NATIVE_LIMIT = 256 * 1024 * 1024;
export const DEFAULT_ALGORITHMS = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512', 'SHA3-256', 'CRC-32'];
/** Every selectable row, in display order (NTLM applies to typed text only). */
export const ALL_IDS = ALGORITHMS.flatMap((a) => (a.id === 'MD4' ? ['MD4', 'NTLM'] : [a.id]));

const algoOf = (id) => ALGORITHMS.find((a) => a.id === id);
export const bitsOf = (id) => (id === 'NTLM' ? 128 : algoOf(id)?.bits);
export const canHmac = (id) => !!algoOf(id)?.hmac;

const WEBCRYPTO = new Set(['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']);
const now = () => globalThis.performance?.now() ?? Date.now();
// Yield to the page between chunks. A message, unlike a timer, is not slowed to
// one per second when the tab is in the background.
const tick = () => new Promise((resolve) => {
  if (typeof MessageChannel !== 'function') { setTimeout(resolve, 0); return; }
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); port2.close(); resolve(); };
  port2.postMessage(null);
});

function abortError() {
  const e = new Error('Cancelled');
  e.name = 'AbortError';
  return e;
}

async function readPart(source, start, end) {
  if (source instanceof Uint8Array) return source.subarray(start, end);
  const blob = typeof source.slice === 'function' ? source.slice(start, end) : source;
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result));
    r.onerror = () => reject(r.error || new Error('Could not read file'));
    r.readAsArrayBuffer(blob);
  });
}

/**
 * Digest a Uint8Array or File with every algorithm in `ids`, reading it once.
 * Returns { [id]: { hex, ms } | { error } }. With `keyBytes` (even empty) the
 * values are HMACs and ids without an HMAC form are skipped.
 * Throws AbortError when `signal` aborts, and the read error if reading fails.
 */
export async function hashSource(source, ids, { keyBytes = null, signal, onProgress, chunkSize = CHUNK_SIZE, nativeLimit = NATIVE_LIMIT } = {}) {
  const size = source instanceof Uint8Array ? source.length : source.size;
  const out = {};
  const jobs = [];
  for (const id of ids) {
    const algo = algoOf(id);
    if (!algo || (keyBytes && !algo.hmac)) continue;
    const job = { id, ms: 0, native: !keyBytes && size <= nativeLimit && WEBCRYPTO.has(id) && !!globalThis.crypto?.subtle };
    try {
      if (!job.native) job.hasher = createHasher(id);
      if (keyBytes) {
        let k = keyBytes;
        if (k.length > algo.block) k = await digestBytes(id, k);
        const ipad = new Uint8Array(algo.block).fill(0x36);
        job.opad = new Uint8Array(algo.block).fill(0x5c);
        for (let i = 0; i < k.length; i++) { ipad[i] ^= k[i]; job.opad[i] ^= k[i]; }
        job.hasher.update(ipad);
      }
      jobs.push(job);
    } catch (e) { out[id] = { error: e.message || String(e) }; }
  }

  // Web Crypto has no incremental form: read once and slice that for the rest.
  const whole = jobs.some((j) => j.native) ? await readPart(source, 0, size) : null;

  let done = 0;
  do {
    if (signal?.aborted) throw abortError();
    const part = await readPart(whole || source, done, Math.min(size, done + chunkSize));
    for (const job of jobs) {
      if (job.error || job.native) continue;
      const t = now();
      try {
        job.hasher.update(part);
      } catch (e) { job.error = e.message || String(e); }
      job.ms += now() - t;
    }
    done += part.length;
    onProgress?.(done, size);
    if (part.length === 0) break; // shorter than announced: never loop forever
    if (done < size) await tick();
  } while (done < size);
  if (signal?.aborted) throw abortError();
  if (done < size) throw new Error(`Read stopped after ${done} of ${size} bytes.`);

  for (const job of jobs) {
    if (job.error) { out[job.id] = { error: job.error }; continue; }
    const t = now();
    let digest;
    try { digest = job.native ? await digestBytes(job.id, whole) : job.hasher.finish(); }
    catch (e) { out[job.id] = { error: e.message || String(e) }; continue; }
    if (job.opad) {
      const h = createHasher(job.id);
      h.update(job.opad);
      h.update(digest);
      digest = h.finish();
    }
    out[job.id] = { hex: toHex(digest), ms: job.ms + (now() - t) };
  }
  return out;
}

/** Digest in the chosen display format: 'hex' | 'upper' | 'base64'. */
export function formatDigest(hex, format) {
  if (!hex) return '';
  if (format === 'upper') return hex.toUpperCase();
  if (format === 'base64') return btoa(String.fromCharCode(...hexToBytes(hex)));
  return hex;
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let v = n;
  let i = -1;
  do { v /= 1024; i += 1; } while (v >= 1024 && i < units.length - 1);
  return `${v.toFixed(v < 10 ? 2 : 1)} ${units[i]}`;
}

/** "sha256" / "SHA256" / "SHA-512/256" / "HMAC-SHA-256" → { id, hmac } or null. */
export function algoFromTag(tag) {
  const flat = (s) => s.toUpperCase().replace(/[-_/]/g, '');
  let t = flat(String(tag));
  const hmac = t.startsWith('HMAC');
  if (hmac) t = t.slice(4);
  if (t === 'RMD160') t = 'RIPEMD160';
  const id = ALL_IDS.find((i) => flat(i) === t);
  return id ? { id, hmac } : null;
}

const DIGEST_BYTES = new Set([4, 16, 20, 28, 32, 48, 64]);

function base64ToHex(s) {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return '';
  const body = s.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  if (body.length % 4 === 1) return '';
  try {
    const bin = atob(body + '='.repeat((4 - (body.length % 4)) % 4));
    return DIGEST_BYTES.has(bin.length) ? toHex(Uint8Array.from(bin, (c) => c.charCodeAt(0))) : '';
  } catch { return ''; }
}

/**
 * Understand whatever was pasted into the verify box: hex, base64, SRI
 * ("sha256-…"), "sha256:…", a sums line or a BSD "SHA256 (file) = …" line.
 * Returns null when empty, { error } when unreadable, else
 * { hex, name, algorithms: [ids that could have produced it] }.
 */
export function parseExpected(input) {
  const s = String(input ?? '').trim();
  if (!s) return null;
  const result = (hex, tag, name = '') => {
    if (tag) {
      const fits = bitsOf(tag.id) / 4 === hex.length;
      return { hex, name, algorithms: fits ? [tag.id] : [] };
    }
    return { hex, name, algorithms: detectAlgorithms(hex) };
  };
  let m = /^([A-Za-z0-9/_-]+)\s*\((.*)\)\s*=\s*([0-9a-fA-F]+)$/.exec(s);
  if (m && algoFromTag(m[1])) return result(m[3].toLowerCase(), algoFromTag(m[1]), m[2]);
  m = /^(sha1|sha256|sha384|sha512|md5)-([A-Za-z0-9+/]+={0,2})$/i.exec(s);
  if (m && base64ToHex(m[2])) return result(base64ToHex(m[2]), algoFromTag(m[1]));
  m = /^([A-Za-z0-9/_-]+)\s*:\s*([0-9a-fA-F]+)$/.exec(s);
  if (m && algoFromTag(m[1])) return result(m[2].toLowerCase(), algoFromTag(m[1]));
  m = /^\\?([0-9a-fA-F]{8,128})[ \t]+\*?([^\n]*[^0-9a-fA-F\s:][^\n]*)$/.exec(s);
  if (m && DIGEST_BYTES.has(m[1].length / 2)) return result(m[1].toLowerCase(), null, m[2].trim());
  const hex = normalizeDigest(s);
  if (hex) return result(hex, null);
  const b64 = base64ToHex(s);
  if (b64) return result(b64, null);
  const bare = s.replace(/^0x/i, '');
  const bad = bare.search(/[^0-9a-fA-F\s:]/);
  const why = bad < 0
    ? `it has an odd number of digits (${bare.replace(/[\s:]/g, '').length})`
    : `unexpected "${bare[bad]}" at position ${bad + 1 + (s.length - bare.length)}`;
  return { error: `Not a hex string (${why}) and not a base64 digest.` };
}

/** Which algorithm a checksum list's own name promises ("SHA256SUMS", "x.sha1"). */
export function algoFromFileName(name) {
  const n = String(name || '').toLowerCase();
  const m = /(?:^|[._-])(md5|sha1|sha224|sha256|sha384|sha512)(?:sums?)?(?:\.txt|\.asc)?$/.exec(n);
  return m ? algoFromTag(m[1]).id : null;
}

const unescapeName = (s) => s.replace(/\\(\\|n|r)/g, (_, c) => ({ '\\': '\\', n: '\n', r: '\r' }[c]));
const escapeName = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r');

/**
 * Parse a SHA256SUMS-style list (GNU or BSD lines, # comments). Returns
 * { entries: [{ line, name, hex, algorithms, hmac }], errors: [{ line, message }] }.
 */
export function parseSums(text, fileName = '') {
  const hint = algoFromFileName(fileName);
  const entries = [];
  const errors = [];
  String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    let s = raw.trim();
    if (!s || s.startsWith('#') || s.startsWith(';') || s.startsWith('-----')) return;
    const escaped = s.startsWith('\\');
    if (escaped) s = s.slice(1);
    const clean = (n) => (escaped ? unescapeName(n) : n);
    let m = /^([A-Za-z0-9/_-]+) ?\((.*)\) ?= ?([0-9a-fA-F]+)$/.exec(s);
    if (m) {
      const tag = algoFromTag(m[1]);
      if (!tag) errors.push({ line, message: `Unknown algorithm "${m[1]}".` });
      else if (m[3].length !== bitsOf(tag.id) / 4) errors.push({ line, message: `${tag.id} needs ${bitsOf(tag.id) / 4} hex digits, got ${m[3].length}.` });
      else entries.push({ line, name: clean(m[2]), hex: m[3].toLowerCase(), algorithms: [tag.id], hmac: tag.hmac });
      return;
    }
    m = /^([0-9a-fA-F]+)[ \t]+\*?(.+)$/.exec(s);
    if (!m) { errors.push({ line, message: 'Expected "<hex digest>  <file name>".' }); return; }
    const hex = m[1].toLowerCase();
    const fits = detectAlgorithms(hex).filter((id) => id !== 'NTLM');
    if (!fits.length) { errors.push({ line, message: `${hex.length} hex digits does not fit any algorithm.` }); return; }
    entries.push({ line, name: clean(m[2]), hex, algorithms: hint && fits.includes(hint) ? [hint] : fits, hmac: false });
  });
  return { entries, errors };
}

const baseName = (p) => String(p).replace(/^\.\//, '').split(/[/\\]/).pop();

/**
 * Check a parsed list against the loaded files. `resultOf(file)` returns
 * { res, error } for a file, or undefined while it is still being hashed.
 * Status: 'pass' | 'fail' | 'missing' | 'pending' | 'error' | 'ambiguous' | 'nokey'.
 */
export function evaluateSums(entries, files, resultOf, { useHmac = false } = {}) {
  const listed = new Set();
  const rows = entries.map((entry) => {
    let hits = files.filter((f) => f.name === entry.name);
    if (!hits.length) {
      hits = files.filter((f) => f.name === baseName(entry.name));
      // two different paths that collapse to one picked name cannot be told apart
      const rivals = entries.filter((o) => baseName(o.name) === baseName(entry.name) && o.hex !== entry.hex && o.algorithms[0] === entry.algorithms[0]);
      if (hits.length && rivals.length) { hits.forEach((f) => listed.add(f)); return { ...entry, status: 'ambiguous' }; }
    }
    const file = hits[0];
    if (!file) return { ...entry, status: 'missing' };
    listed.add(file);
    if (entry.hmac && !useHmac) return { ...entry, file, status: 'nokey' };
    const r = resultOf(file);
    if (r?.error) return { ...entry, file, status: 'error', detail: r.error };
    const have = entry.algorithms.map((id) => ({ id, ...r?.res?.[id] }));
    const match = have.find((h) => h.hex === entry.hex);
    if (match) return { ...entry, file, status: 'pass', matched: match.id };
    if (have.some((h) => !h.hex && !h.error)) return { ...entry, file, status: 'pending' };
    const broken = have.find((h) => h.error);
    if (broken) return { ...entry, file, status: 'error', detail: broken.error };
    return { ...entry, file, status: 'fail', actual: have[0].hex };
  });
  return { rows, unlisted: files.filter((f) => !listed.has(f)) };
}

/** A checksum list for `sha256sum -c`; HMAC lists use tagged BSD-style lines. */
export function buildSumsExport(entries, id, { hmac = false } = {}) {
  const lines = entries.map(({ name, hex }) => {
    const esc = escapeName(name);
    const mark = esc === name ? '' : '\\';
    return hmac ? `${mark}HMAC-${id} (${esc}) = ${hex}` : `${mark}${hex}  ${esc}`;
  });
  return { fileName: `${hmac ? 'HMAC-' : ''}${sumsFileName(id)}`, text: lines.length ? `${lines.join('\n')}\n` : '' };
}
