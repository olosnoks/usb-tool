// Pure view model for the USB Explorer: descriptor tree rows, field-by-field
// decode, offline dump parsing, comparison and the status lamp. No browser APIs.
import {
  DT, toBytes, toHex, walkDescriptors, className, classDetail, formatBcd, formatId,
  describeDevice, parseDeviceDescriptor, parseDeviceQualifier, parseConfigDescriptor,
  parseBos, decodeClassSpecific, formatUuid
} from './usbDescriptors';

const h = (n, w = 2) => `0x${Number(n).toString(16).padStart(w, '0')}`;

/** Status lamp for a view, from its real state. Order matters. */
export function lampStatus({ sample, unplugged, busy, error, device, file, open }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (error) return { state: 'error', label: 'Error' };
  if (busy) return { state: 'busy', label: busy };
  if (unplugged) return { state: 'offline', label: 'Unplugged' };
  if (device) return { state: 'ready', label: open || 'Device read' };
  if (file) return { state: 'ready', label: 'File loaded' };
  return { state: 'idle', label: 'No device' };
}

/** True when a WebUSB disconnect event is about the device we hold. */
export const isSameDevice = (event, device) => !!device && event?.device === device;

// ---------------------------------------------------------------- tree rows

const STD_NAMES = {
  [DT.INTERFACE]: 'Interface', [DT.ENDPOINT]: 'Endpoint', [DT.IAD]: 'Interface association',
  [DT.SS_ENDPOINT_COMPANION]: 'SuperSpeed companion', [DT.SSP_ISO_COMPANION]: 'SSP isochronous companion'
};

const stringOf = (raw, idx) => {
  if (!idx) return null;
  for (const m of Object.values(raw?.strings || {})) if (m[idx] != null) return m[idx];
  return null;
};

const epTitle = (address, attrs) =>
  `EP ${h(address)} ${address & 0x80 ? 'IN' : 'OUT'} ${['Control', 'Isochronous', 'Bulk', 'Interrupt'][attrs & 3]}`;

function configRows(raw, cfg, rows) {
  const cid = `config:${cfg.index}`;
  const p = cfg.parsed;
  const { items } = walkDescriptors(cfg.bytes);
  const head = items[0];
  rows.push({
    id: cid, depth: 1, kind: 'config', blob: cid, offset: 0, bytes: head ? head.bytes : cfg.bytes,
    label: `Configuration ${p.configurationValue ?? cfg.index + 1}`,
    meta: p.maxPowerMa == null ? '' : `${p.maxPowerMa} mA, ${p.selfPowered ? 'self' : 'bus'} powered`
  });
  let cls = 0;
  let sub = 0;
  for (const it of items.slice(1)) {
    const b = it.bytes;
    const row = { id: `${cid}:${it.offset}`, kind: 'descriptor', blob: cid, offset: it.offset, bytes: b, depth: 3, meta: '' };
    if (it.type === DT.IAD && b.length >= 8) {
      row.depth = 2;
      row.label = 'Interface association';
      row.meta = `IF ${b[2]}-${b[2] + b[3] - 1}`;
    } else if (it.type === DT.INTERFACE && b.length >= 9) {
      cls = b[5];
      sub = b[6];
      row.depth = 2;
      row.kind = 'interface';
      row.label = `Interface ${b[2]}${b[3] ? `.${b[3]}` : ''}`;
      row.meta = classDetail(b[5], b[6], b[7]);
    } else if (it.type === DT.ENDPOINT && b.length >= 7) {
      row.kind = 'endpoint';
      row.label = epTitle(b[2], b[3]);
      row.meta = `${(b[4] | (b[5] << 8)) & 0x7ff} B`;
    } else if (it.type === DT.SS_ENDPOINT_COMPANION || it.type === DT.SSP_ISO_COMPANION) {
      row.depth = 4;
      row.label = STD_NAMES[it.type];
    } else {
      const dec = decodeClassSpecific(b, cls, sub);
      row.kind = 'class';
      row.decoded = dec;
      row.label = dec.name || `Descriptor type ${h(it.type)}`;
    }
    row.context = { cls, sub };
    rows.push(row);
  }
}

/** Rows from the cached summary only (used when the device could not be opened). */
function summaryRows(summary, rows) {
  for (const cfg of summary.configurations) {
    rows.push({ id: `sc${cfg.value}`, depth: 1, kind: 'config', label: `Configuration ${cfg.value}`, meta: 'cached', info: cfg });
    for (const iface of cfg.interfaces) {
      for (const alt of iface.alternates) {
        const iid = `sc${cfg.value}i${iface.number}.${alt.setting}`;
        rows.push({ id: iid, depth: 2, kind: 'interface', label: `Interface ${iface.number}${alt.setting ? `.${alt.setting}` : ''}`, meta: alt.detail, info: alt });
        for (const ep of alt.endpoints) {
          rows.push({ id: `${iid}e${ep.address}`, depth: 3, kind: 'endpoint', label: `EP ${ep.address} ${ep.direction} ${ep.type}`, meta: `${ep.packetSize} B`, info: ep });
        }
      }
    }
  }
}

/** Flat, depth-annotated rows of the whole descriptor tree, in descriptor order. */
export function buildDescriptorTree(summary, raw) {
  if (!summary) return [];
  const rows = [{
    id: 'device', depth: 0, kind: 'device', blob: 'device', offset: 0, bytes: raw?.deviceBytes || null,
    label: 'Device', meta: `${summary.vendorIdHex}:${summary.productIdHex}`, info: summary
  }];
  if (raw?.qualifier) {
    rows.push({ id: 'qualifier', depth: 1, kind: 'qualifier', blob: 'qualifier', offset: 0, bytes: raw.qualifier.bytes, label: 'Device qualifier', meta: `USB ${raw.qualifier.parsed.usbVersion}` });
  }
  if (raw?.configs?.length) raw.configs.forEach((c) => configRows(raw, c, rows));
  else summaryRows(summary, rows);
  if (raw?.bos) {
    const { bytes, parsed } = raw.bos;
    rows.push({ id: 'bos', depth: 1, kind: 'bos', blob: 'bos', offset: 0, bytes: bytes.subarray(0, Math.min(bytes[0] || 5, bytes.length)), label: 'BOS', meta: `${parsed.capabilities.length} capabilities` });
    for (const cap of parsed.capabilities) {
      rows.push({ id: `bos:${cap.offset}`, depth: 2, kind: 'capability', blob: 'bos', offset: cap.offset, bytes: bytes.subarray(cap.offset, cap.offset + bytes[cap.offset]), label: cap.name, meta: '', decoded: cap });
    }
  }
  for (const [lang, map] of Object.entries(raw?.strings || {})) {
    for (const [idx, text] of Object.entries(map)) {
      rows.push({ id: `str:${lang}:${idx}`, depth: 1, kind: 'string', label: `String ${idx}`, meta: `"${text}"`, info: { lang: Number(lang), index: Number(idx), text } });
    }
  }
  return rows;
}

/** Bytes of the blob a row lives in, for the hex pane. */
export function blobOf(raw, key) {
  if (!raw || !key) return null;
  if (key === 'device') return raw.deviceBytes || null;
  if (key === 'qualifier') return raw.qualifier?.bytes || null;
  if (key === 'bos') return raw.bos?.bytes || null;
  const m = /^config:(\d+)$/.exec(key);
  return m ? raw.configs.find((c) => c.index === Number(m[1]))?.bytes || null : null;
}

// ---------------------------------------------------------------- field decode

const le = (b) => b.reduce((v, x, i) => v + x * 2 ** (8 * i), 0);
const bcd = (v) => formatBcd(v);
const cls = (v) => className(v);
const num = (v) => String(v);
const ma = (mult) => (v) => `${v * mult} mA`;
const xfer = (v) => ['Control', 'Isochronous', 'Bulk', 'Interrupt'][v & 3];
const addr = (v) => `EP ${v & 0x0f} ${v & 0x80 ? 'IN' : 'OUT'}`;
const cfgAttr = (v) => [v & 0x40 ? 'self powered' : 'bus powered', v & 0x20 ? 'remote wakeup' : ''].filter(Boolean).join(', ');
const dfuAttr = (v) => ['download', 'upload', 'manifestation tolerant', 'will detach'].filter((_, i) => v & (1 << i)).join(', ') || 'none';

// [field name, size in bytes, meaning(value, ctx)]
const HEAD = [['bLength', 1, (v) => `${v} bytes`], ['bDescriptorType', 1]];
const LAYOUT = {
  [DT.DEVICE]: [['bcdUSB', 2, bcd], ['bDeviceClass', 1, (v) => (v === 0 ? 'Per interface' : cls(v))], ['bDeviceSubClass', 1], ['bDeviceProtocol', 1], ['bMaxPacketSize0', 1], ['idVendor', 2, (v, c) => c.vendor || ''], ['idProduct', 2, (v, c) => c.product || ''], ['bcdDevice', 2, bcd], ['iManufacturer', 1, (v, c) => c.str(v)], ['iProduct', 1, (v, c) => c.str(v)], ['iSerialNumber', 1, (v, c) => c.str(v)], ['bNumConfigurations', 1, num]],
  [DT.QUALIFIER]: [['bcdUSB', 2, bcd], ['bDeviceClass', 1, cls], ['bDeviceSubClass', 1], ['bDeviceProtocol', 1], ['bMaxPacketSize0', 1], ['bNumConfigurations', 1, num], ['bReserved', 1]],
  [DT.CONFIG]: [['wTotalLength', 2, (v) => `${v} bytes`], ['bNumInterfaces', 1, num], ['bConfigurationValue', 1, num], ['iConfiguration', 1, (v, c) => c.str(v)], ['bmAttributes', 1, cfgAttr], ['bMaxPower', 1, (v, c) => ma(c.superSpeed ? 8 : 2)(v)]],
  [DT.IAD]: [['bFirstInterface', 1, num], ['bInterfaceCount', 1, num], ['bFunctionClass', 1, cls], ['bFunctionSubClass', 1], ['bFunctionProtocol', 1], ['iFunction', 1, (v, c) => c.str(v)]],
  [DT.INTERFACE]: [['bInterfaceNumber', 1, num], ['bAlternateSetting', 1, num], ['bNumEndpoints', 1, num], ['bInterfaceClass', 1, cls], ['bInterfaceSubClass', 1], ['bInterfaceProtocol', 1], ['iInterface', 1, (v, c) => c.str(v)]],
  [DT.ENDPOINT]: [['bEndpointAddress', 1, addr], ['bmAttributes', 1, xfer], ['wMaxPacketSize', 2, (v) => `${v & 0x7ff} bytes`], ['bInterval', 1, num]],
  [DT.SS_ENDPOINT_COMPANION]: [['bMaxBurst', 1, num], ['bmAttributes', 1], ['wBytesPerInterval', 2, num]],
  [DT.BOS]: [['wTotalLength', 2, (v) => `${v} bytes`], ['bNumDeviceCaps', 1, num]]
};

const HID_LAYOUT = [['bcdHID', 2, bcd], ['bCountryCode', 1, num], ['bNumDescriptors', 1, num], ['bDescriptorType', 1, (v) => (v === DT.HID_REPORT ? 'Report' : '')], ['wDescriptorLength', 2, (v) => `${v} bytes`]];
const DFU_LAYOUT = [['bmAttributes', 1, dfuAttr], ['wDetachTimeOut', 2, (v) => `${v} ms`], ['wTransferSize', 2, (v) => `${v} bytes`], ['bcdDFUVersion', 2, bcd]];
const CDC_LAYOUT = {
  0x00: [['bcdCDC', 2, bcd]],
  0x01: [['bmCapabilities', 1], ['bDataInterface', 1, num]],
  0x02: [['bmCapabilities', 1, (v) => [v & 2 ? 'line coding' : '', v & 4 ? 'send break' : ''].filter(Boolean).join(', ')]],
  0x06: [['bControlInterface', 1, num], ['bSubordinateInterface0', 1, num]]
};

function capLayout(b) {
  const head = [['bDevCapabilityType', 1, (v, c) => c.capName]];
  if (b[2] === 0x02) return [...head, ['bmAttributes', 4, (v) => (v & 2 ? 'LPM supported' : 'no LPM')]];
  if (b[2] === 0x03) return [...head, ['bmAttributes', 1], ['wSpeedsSupported', 2], ['bFunctionalitySupport', 1], ['bU1DevExitLat', 1], ['wU2DevExitLat', 2]];
  if (b[2] === 0x04) return [...head, ['bReserved', 1], ['ContainerID', 16, (v, c, s) => formatUuid(s)]];
  if (b[2] === 0x05) {
    const uuid = formatUuid(b.subarray(4, 20));
    const platform = [...head, ['bReserved', 1], ['PlatformCapabilityUUID', 16, () => uuid]];
    if (uuid === '3408b638-09a9-47a0-8bfd-a0768815b665') return [...platform, ['bcdVersion', 2, bcd], ['bVendorCode', 1], ['iLandingPage', 1, (v) => (v ? `URL index ${v} (needs a vendor request, not read)` : 'none')]];
    if (uuid === 'd8dd60df-4589-4cc7-9cd2-659d9e648a9f') return [...platform, ['dwWindowsVersion', 4], ['wMSOSDescriptorSetTotalLength', 2, (v) => `${v} bytes (set not read)`], ['bMS_VendorCode', 1], ['bAltEnumCode', 1]];
    return platform;
  }
  return head;
}

function layoutFor(row) {
  const b = row.bytes;
  const type = b[1];
  if (type === DT.DEVICE_CAP) return capLayout(b);
  if (row.kind === 'class') {
    if (row.decoded?.kind === 'dfu') return DFU_LAYOUT;
    if (row.decoded?.kind === 'hid') return HID_LAYOUT;
    if (type === DT.CS_INTERFACE) {
      const st = [['bDescriptorSubtype', 1, () => row.decoded?.name || '']];
      return row.decoded?.kind === 'cdc' ? [...st, ...(CDC_LAYOUT[b[2]] || [])] : st;
    }
    return [];
  }
  return LAYOUT[type] || [];
}

const TYPE_NAMES = { 1: 'DEVICE', 2: 'CONFIGURATION', 4: 'INTERFACE', 5: 'ENDPOINT', 6: 'DEVICE_QUALIFIER', 11: 'INTERFACE_ASSOCIATION', 15: 'BOS', 16: 'DEVICE_CAPABILITY', 33: 'HID / DFU functional', 36: 'CS_INTERFACE', 48: 'SS_ENDPOINT_COMPANION' };

/**
 * One row per field of the selected descriptor:
 * { key, offset (within the blob, null when there are no bytes), size, field, hex, meaning }.
 */
export function decodeFields(row, raw, names = {}) {
  if (!row) return [];
  if (!row.bytes) {
    const i = row.info || {};
    const pairs = row.kind === 'string'
      ? [['wLANGID', h(i.lang, 4)], ['iString', i.index], ['bString', i.text]]
      : row.kind === 'device'
        ? [['idVendor', `0x${i.vendorIdHex}`], ['idProduct', `0x${i.productIdHex}`], ['bcdUSB', i.usbVersion], ['bDeviceClass', i.className], ['bcdDevice', i.deviceVersion], ['iManufacturer', i.manufacturerName], ['iProduct', i.productName], ['iSerialNumber', i.serialNumber]]
        : row.kind === 'endpoint'
          ? [['bEndpointAddress', i.address], ['Transfer type', i.type], ['wMaxPacketSize', i.packetSize]]
          : row.kind === 'interface'
            ? [['bInterfaceClass', `${i.class} ${i.className}`], ['bInterfaceSubClass', i.subclass], ['bInterfaceProtocol', i.protocol], ['Decoded', i.detail]]
            : [['bConfigurationValue', i.value], ['Interfaces', i.interfaces?.length]];
    return pairs.map(([field, v]) => ({ key: field, offset: null, size: null, field, hex: '', meaning: v == null || v === '' ? 'not reported' : String(v) }));
  }
  const b = row.bytes;
  const ctx = {
    vendor: names.vendor, product: names.product, capName: row.decoded?.name,
    superSpeed: (raw?.device?.bcdUSB ?? 0) >= 0x0300,
    str: (idx) => (idx ? stringOf(raw, idx) ?? '(string not read)' : 'none')
  };
  const out = [];
  let at = 0;
  for (const [field, size, mean] of [...HEAD, ...layoutFor(row)]) {
    if (at + size > b.length) break;
    const slice = b.subarray(at, at + size);
    const v = size <= 4 ? le(slice) : null;
    let meaning = mean ? mean(v, ctx, slice) : v == null ? '' : String(v);
    if (field === 'bDescriptorType' && at === 1) meaning = TYPE_NAMES[v] || '';
    out.push({
      key: `${at}:${field}`, offset: row.offset + at, size, field,
      hex: v == null ? toHex(slice) : h(v, size * 2), meaning: meaning == null ? '' : String(meaning)
    });
    at += size;
  }
  if (at < b.length) {
    out.push({ key: `${at}:data`, offset: row.offset + at, size: b.length - at, field: 'data', hex: toHex(b.subarray(at)), meaning: 'not decoded' });
  }
  return out;
}

// ---------------------------------------------------------------- offline files

/**
 * Hex text to bytes. Accepts spaces, commas, colons, 0x prefixes, run-together
 * pairs and this tool's own dump rows ("0010  12 01 ...  ascii"). Errors name the line.
 */
export function parseHexText(text) {
  const out = [];
  String(text ?? '').split(/\r?\n/).forEach((line, li) => {
    let s = line.replace(/(#|\/\/).*$/, '');
    const dump = /^\s*[0-9a-f]{4,8}(?::\s*|\s{2})(.*)$/i.exec(s);
    if (dump) s = dump[1].split(/\s{2,}/)[0];
    for (const token of s.split(/[\s,:;]+/).filter(Boolean)) {
      const t = token.replace(/^0x/i, '');
      if (!/^([0-9a-f]{2})+$/i.test(t)) throw new Error(`Line ${li + 1}: "${token}" is not a full hex byte.`);
      for (const pair of t.match(/../g)) out.push(parseInt(pair, 16));
    }
  });
  if (!out.length) throw new Error('No hex bytes found.');
  return Uint8Array.from(out);
}

/**
 * A concatenated descriptor stream (Linux sysfs "descriptors" file, or bytes
 * copied from another tool) to the shape fetchRawDescriptors() returns.
 */
export function rawFromDescriptorBytes(data) {
  const b = toBytes(data);
  const raw = { device: null, deviceBytes: null, qualifier: null, configs: [], bos: null, strings: {}, langIds: [], notes: [] };
  let off = 0;
  while (off < b.length) {
    const len = b[off];
    const type = b[off + 1];
    if (len < 2 || off + len > b.length) {
      raw.notes.push(`malformed at offset ${off}: bLength ${len} does not fit (${b.length - off} bytes left)`);
      break;
    }
    let total = len;
    if ((type === DT.CONFIG || type === DT.BOS) && len >= 4) total = Math.max(len, b[off + 2] | (b[off + 3] << 8));
    if (off + total > b.length) {
      raw.notes.push(`malformed at offset ${off}: wTotalLength ${total} overruns the ${b.length - off} bytes left`);
      total = b.length - off;
    }
    const chunk = b.slice(off, off + total);
    if (type === DT.DEVICE && chunk.length >= 18) { raw.deviceBytes = chunk; raw.device = parseDeviceDescriptor(chunk); }
    else if (type === DT.QUALIFIER) raw.qualifier = { bytes: chunk, parsed: parseDeviceQualifier(chunk) };
    else if (type === DT.CONFIG) raw.configs.push({ index: raw.configs.length, bytes: chunk, parsed: parseConfigDescriptor(chunk, { superSpeed: (raw.device?.bcdUSB ?? 0) >= 0x0300 }) });
    else if (type === DT.BOS) raw.bos = { bytes: chunk, parsed: parseBos(chunk) };
    else raw.notes.push(`skipped descriptor type ${h(type)} at offset ${off}`);
    off += total;
  }
  if (!raw.deviceBytes && !raw.configs.length && !raw.bos) {
    throw new Error(`No device, configuration or BOS descriptor found. ${raw.notes[0] || ''}`.trim());
  }
  return raw;
}

/** A file's bytes: this tool's JSON export, hex text, or a binary descriptor stream. */
export function rawFromFile(data) {
  const b = toBytes(data);
  const printable = b.length > 0 && b.every((x) => x === 9 || x === 10 || x === 13 || (x >= 0x20 && x < 0x7f));
  if (!printable) return rawFromDescriptorBytes(b);
  const text = new TextDecoder().decode(b).trim();
  if (!text.startsWith('{')) return rawFromDescriptorBytes(parseHexText(text));
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
  const r = json.raw;
  if (!r) throw new Error('This JSON has no "raw" descriptor bytes (export it again from a device that could be opened).');
  const parts = [r.deviceHex, r.qualifier?.hex, ...(r.configurations || []).map((c) => c.hex), r.bos?.hex].filter(Boolean);
  const raw = rawFromDescriptorBytes(parseHexText(parts.join('\n')));
  raw.strings = r.strings || {};
  raw.langIds = Object.keys(raw.strings).map(Number);
  return raw;
}

/** describeDevice() for descriptors that did not come from a live USBDevice. */
export function summaryFromRaw(raw) {
  const dev = raw.device || {};
  return describeDevice({
    vendorId: dev.vendorId, productId: dev.productId, bcdUSB: dev.bcdUSB, bcdDevice: dev.bcdDevice,
    deviceClass: dev.class, deviceSubclass: dev.subclass, deviceProtocol: dev.protocol,
    manufacturerName: stringOf(raw, dev.iManufacturer), productName: stringOf(raw, dev.iProduct),
    serialNumber: stringOf(raw, dev.iSerialNumber),
    configurations: raw.configs.map((c) => ({
      configurationValue: c.parsed.configurationValue,
      interfaces: c.parsed.interfaces.map((i) => ({
        interfaceNumber: i.number,
        alternates: i.alternates.map((a) => ({
          alternateSetting: a.setting, interfaceClass: a.class, interfaceSubclass: a.subclass, interfaceProtocol: a.protocol,
          interfaceName: stringOf(raw, a.iInterface),
          endpoints: a.endpoints.map((e) => ({ endpointNumber: e.number, direction: e.direction.toLowerCase(), type: e.type.toLowerCase(), packetSize: e.packetSize }))
        }))
      }))
    }))
  });
}

export const idOf = (summary) => (summary ? `${formatId(summary.vendorId)}:${formatId(summary.productId)}` : '');

// ---------------------------------------------------------------- compare

const NOT_READ = '(string not read)';
const hasStrings = (source) => Object.keys(source.raw?.strings || {}).length > 0;

function flatten(source, withStrings) {
  const map = new Map();
  const seen = new Map();
  let path = [];
  for (const row of buildDescriptorTree(source.summary, source.raw)) {
    if (row.kind === 'string' && !withStrings) continue;
    path = [...path.slice(0, row.depth), row.label];
    const base = path.slice(1).join(' / ') || 'Device';
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    const where = n > 1 ? `${base} #${n}` : base;
    for (const f of decodeFields(row, source.raw)) {
      if (f.field === 'bLength' || f.field === 'bDescriptorType') continue;
      const note = f.meaning === NOT_READ ? '' : f.meaning;
      map.set(`${where} :: ${f.field}`, { where, field: f.field, hex: f.hex, note, value: f.hex ? `${f.hex}${note && note !== f.hex ? ` (${note})` : ''}` : note });
    }
  }
  return map;
}

/**
 * Field-level differences between two { summary, raw } sources. A source with no
 * string descriptors (a plain dump) is compared on string indexes only.
 */
export function diffDescriptors(before, after) {
  const withStrings = hasStrings(before) && hasStrings(after);
  const a = flatten(before, withStrings);
  const b = flatten(after, withStrings);
  const out = [];
  for (const [key, x] of a) {
    const y = b.get(key);
    if (!y) out.push({ key, change: 'removed', where: x.where, field: x.field, before: x.value, after: '' });
    else if (x.hex !== y.hex || (x.note && y.note && x.note !== y.note)) out.push({ key, change: 'changed', where: x.where, field: x.field, before: x.value, after: y.value });
  }
  for (const [key, y] of b) if (!a.has(key)) out.push({ key, change: 'added', where: y.where, field: y.field, before: '', after: y.value });
  return out;
}
