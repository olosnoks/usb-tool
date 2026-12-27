// Pure view helpers for the BLE explorer: text decoding, notification rate and
// plot series, tree filtering, and reading back a saved GATT JSON export.
import {
  canonicalUuid, shortUuid, describeUuid, parseCharacteristicValue, parseDescriptorValue,
  characteristicCapabilities
} from './bleDriver.js';

export const GATT_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 2000;
const MAX_VALUE_BYTES = 4096;
const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** "0a ff" -> Uint8Array, or null when it is not whole hex bytes. */
export function hexToBytes(hex) {
  const clean = String(hex ?? '').replace(/\s+/g, '');
  if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) return null;
  return Uint8Array.from(clean.match(/../g) || [], (h) => parseInt(h, 16));
}

/** The bytes as text when they are valid, printable UTF-8; otherwise null. */
export function utf8Text(hex) {
  const bytes = hexToBytes(hex);
  if (!bytes || !bytes.length) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\0+$/, '');
    // eslint-disable-next-line no-control-regex
    return !text || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? null : text;
  } catch {
    return null;
  }
}

/** Notifications per second over the last `window` entries, or null. */
export function notifyRate(list, window = 20) {
  const tail = (list || []).slice(-window);
  if (tail.length < 2) return null;
  const span = tail[tail.length - 1].ts - tail[0].ts;
  return span > 0 ? ((tail.length - 1) * 1000) / span : null;
}

/** Keep the services / characteristics whose name or UUID contains the query. */
export function filterTree(tree, query) {
  const q = String(query || '').trim().toLowerCase().replace(/^0x/, '');
  if (!q) return tree;
  const hit = (x) => x.name.toLowerCase().includes(q) || x.uuid.includes(q);
  return tree
    .map((s) => (hit(s) ? s : { ...s, characteristics: s.characteristics.filter(hit) }))
    .filter((s) => hit(s) || s.characteristics.length);
}

const fail = (msg) => { throw new Error(msg); };

function readUuid(raw, where) {
  const u = typeof raw === 'string' ? canonicalUuid(raw) : '';
  return FULL_UUID.test(u) ? u : fail(`${where}: missing or malformed UUID.`);
}

function readList(raw, where) {
  if (!Array.isArray(raw)) fail(`${where} must be a list.`);
  return raw;
}

function readValue(raw, where, parse) {
  if (!raw || typeof raw !== 'object') return null;
  const ts = Date.parse(raw.timestamp) || undefined;
  if (raw.error) return { error: String(raw.error).slice(0, 300), ts };
  const bytes = hexToBytes(raw.hex);
  if (!bytes || bytes.length > MAX_VALUE_BYTES) fail(`${where}: value is not valid hex.`);
  return { ...parse(bytes), ts };
}

/**
 * Turn a file made by "Export JSON" back into the explorer's tree and values.
 * Values are decoded again from the stored hex. Throws with a readable message.
 */
export function parseGattJson(text) {
  if (String(text).length > GATT_IMPORT_MAX_BYTES) fail('File is larger than 2 MB: not a GATT export.');
  let j;
  try { j = JSON.parse(text); } catch (e) { fail(`Not valid JSON: ${e.message}`); }
  if (!j || typeof j !== 'object' || !Array.isArray(j.services)) fail('Not a GATT export: there is no "services" list.');
  const values = {};
  let count = 0;
  const bump = () => { count += 1; if (count > MAX_ITEMS) fail('Too many entries for a GATT export.'); };

  const tree = j.services.map((s, i) => {
    bump();
    const where = `Service ${i + 1}`;
    const uuid = readUuid(s?.uuid, where);
    const info = describeUuid(uuid, 'service');
    return {
      uuid,
      name: typeof s.name === 'string' ? s.name.slice(0, 120) : info.name,
      short: shortUuid(uuid),
      assigned: info.assigned,
      characteristics: readList(s.characteristics, `${where} characteristics`).map((c, k) => {
        bump();
        const at = `${where}, characteristic ${k + 1}`;
        const cu = readUuid(c?.uuid, at);
        const cinfo = describeUuid(cu);
        const props = Array.isArray(c.properties) ? c.properties : [];
        const v = readValue(c.value, at, (b) => parseCharacteristicValue(cu, b));
        if (v) values[cu] = v;
        return {
          uuid: cu,
          name: typeof c.name === 'string' ? c.name.slice(0, 120) : cinfo.name,
          short: shortUuid(cu),
          assigned: cinfo.assigned,
          properties: characteristicCapabilities(Object.fromEntries(props.map((p) => [p, true]))),
          descriptors: (Array.isArray(c.descriptors) ? c.descriptors : []).map((d, n) => {
            bump();
            const du = readUuid(d?.uuid, `${at}, descriptor ${n + 1}`);
            const dv = readValue(d.value, `${at}, descriptor ${n + 1}`, (b) => parseDescriptorValue(du, b));
            if (dv) values[`${cu}/${du}`] = dv;
            return { uuid: du, short: shortUuid(du), name: typeof d.name === 'string' ? d.name.slice(0, 120) : 'Descriptor' };
          })
        };
      })
    };
  });

  return {
    device: {
      name: typeof j.device?.name === 'string' ? j.device.name.slice(0, 120) : '',
      id: typeof j.device?.id === 'string' ? j.device.id.slice(0, 200) : ''
    },
    exportedAt: typeof j.exportedAt === 'string' ? j.exportedAt : '',
    sample: j.sample === true,
    tree,
    values
  };
}
