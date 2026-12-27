// Read-only parser for the ESP-IDF NVS partition format (what `nvs_tool.py`
// prints). A page is 4096 bytes: 32-byte header, 32-byte entry-state bitmap,
// 126 entries of 32 bytes. Only entries marked "written" are listed; erased
// entries are not recovered. CRCs are not checked. Encrypted NVS cannot be read.

export const NVS_PAGE = 4096;
const ENTRIES = 126;
const PAGE_STATES = { 0xfffffffe: 'active', 0xfffffffc: 'full', 0xfffffff8: 'freeing' };
const INTS = {
  0x01: ['u8', 1, false], 0x11: ['i8', 1, true], 0x02: ['u16', 2, false], 0x12: ['i16', 2, true],
  0x04: ['u32', 4, false], 0x14: ['i32', 4, true], 0x08: ['u64', 8, false], 0x18: ['i64', 8, true]
};

const cstr = (b) => {
  const end = b.indexOf(0);
  return String.fromCharCode(...b.subarray(0, end < 0 ? b.length : end));
};
const hexBytes = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');

function intValue(data, size, signed) {
  let v = 0n;
  for (let i = size - 1; i >= 0; i--) v = (v << 8n) | BigInt(data[i]);
  if (signed && v >= 1n << BigInt(size * 8 - 1)) v -= 1n << BigInt(size * 8);
  return v.toString();
}

/** Returns { entries: [{ namespace, key, type, value, size }], pages, warnings }. */
export function parseNvs(bytes) {
  const raw = [];
  const warnings = [];
  const namespaces = new Map();
  let pages = 0;
  for (let base = 0; base + NVS_PAGE <= bytes.length; base += NVS_PAGE) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + base, NVS_PAGE);
    const state = dv.getUint32(0, true);
    if (state === 0xffffffff) continue;
    if (!PAGE_STATES[state]) continue;
    pages++;
    const seq = dv.getUint32(4, true);
    for (let i = 0; i < ENTRIES;) {
      if (((bytes[base + 32 + (i >> 2)] >> ((i % 4) * 2)) & 3) !== 2) { i++; continue; }
      const at = base + 64 + i * 32;
      const ns = bytes[at], type = bytes[at + 1];
      const span = Math.min(Math.max(bytes[at + 2], 1), ENTRIES - i);
      const chunk = bytes[at + 3];
      const key = cstr(bytes.subarray(at + 8, at + 24));
      const data = bytes.subarray(at + 24, at + 32);
      if (ns === 0 && type === 0x01) namespaces.set(data[0], key);
      else raw.push({ seq, ns, type, chunk, key, data, payload: bytes.subarray(at + 32, at + span * 32) });
      i += span;
    }
  }
  raw.sort((a, b) => a.seq - b.seq);

  const entries = [];
  const chunks = new Map();
  for (const e of raw) {
    const namespace = namespaces.get(e.ns) || `ns#${e.ns}`;
    const size = e.data[0] | (e.data[1] << 8);
    if (INTS[e.type]) {
      const [name, width, signed] = INTS[e.type];
      entries.push({ namespace, key: e.key, type: name, value: intValue(e.data, width, signed), size: width });
    } else if (e.type === 0x21) {
      entries.push({ namespace, key: e.key, type: 'string', value: cstr(e.payload.subarray(0, size)), size });
    } else if (e.type === 0x41) {
      entries.push({ namespace, key: e.key, type: 'blob', value: hexBytes(e.payload.subarray(0, size)), size });
    } else if (e.type === 0x42) {
      chunks.set(`${e.ns}/${e.key}/${e.chunk}`, e.payload.subarray(0, size));
    } else if (e.type === 0x48) {
      entries.push({ namespace, key: e.key, type: 'blob', blob: { ns: e.ns, count: e.data[4], start: e.data[5] }, size: intValue(e.data, 4, false) * 1 });
    }
  }
  for (const e of entries) {
    if (!e.blob) continue;
    const parts = [];
    for (let i = 0; i < e.blob.count; i++) {
      const part = chunks.get(`${e.blob.ns}/${e.key}/${e.blob.start + i}`);
      if (part) parts.push(hexBytes(part));
      else warnings.push(`Blob "${e.key}" is missing chunk ${i} (the dump may be partial).`);
    }
    e.value = parts.join(' ');
    delete e.blob;
  }
  return { entries, pages, warnings };
}

/** Build one NVS page (samples and tests). entries: { ns, type, key, data?, payload? }. */
export function buildNvsPage(entries, { seq = 0 } = {}) {
  const page = new Uint8Array(NVS_PAGE).fill(0xff);
  const dv = new DataView(page.buffer);
  dv.setUint32(0, 0xfffffffe, true);
  dv.setUint32(4, seq, true);
  let i = 0;
  const mark = (n) => { page[32 + (n >> 2)] &= ~(1 << ((n % 4) * 2)); };
  for (const e of entries) {
    const payload = e.payload || null;
    const span = 1 + (payload ? Math.ceil(payload.length / 32) : 0);
    const at = 64 + i * 32;
    page[at] = e.ns; page[at + 1] = e.type; page[at + 2] = span; page[at + 3] = e.chunk ?? 0xff;
    page.fill(0, at + 8, at + 24);
    for (let k = 0; k < Math.min(15, e.key.length); k++) page[at + 8 + k] = e.key.charCodeAt(k);
    if (payload) {
      dv.setUint16(at + 24, payload.length, true);
      page.set(payload, at + 32);
    } else if (e.data) {
      page.set(e.data, at + 24);
    }
    for (let k = 0; k < span; k++) mark(i + k);
    i += span;
  }
  return page;
}
