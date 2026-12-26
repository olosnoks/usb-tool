/**
 * hidInspector.js — decode WebHID devices: their report descriptors (as the
 * browser parsed them into `collections`) and their live input reports.
 *
 * Pure functions only (no `navigator.hid`), so the collection decoding and the
 * generic report-field extractor are tested against hand-built report items
 * (see tests/hidInspector.test.js).
 *
 * References: USB HID 1.11 spec; HID Usage Tables 1.4; WebHID spec.
 */

// HID usage pages (the common ones).
export const USAGE_PAGES = {
  0x01: 'Generic Desktop', 0x02: 'Simulation', 0x03: 'VR', 0x04: 'Sport', 0x05: 'Game',
  0x06: 'Generic Device', 0x07: 'Keyboard/Keypad', 0x08: 'LED', 0x09: 'Button',
  0x0a: 'Ordinal', 0x0b: 'Telephony', 0x0c: 'Consumer', 0x0d: 'Digitizer',
  0x0f: 'PID (Force Feedback)', 0x14: 'Alphanumeric Display', 0x20: 'Sensor',
  0x81: 'Monitor', 0x84: 'Power', 0x8c: 'Barcode Scanner', 0xff00: 'Vendor-defined', 0xffa0: 'Vendor-defined'
};

// Usages within Generic Desktop (0x01) worth naming.
const GENERIC_DESKTOP = {
  0x01: 'Pointer', 0x02: 'Mouse', 0x04: 'Joystick', 0x05: 'Gamepad', 0x06: 'Keyboard',
  0x07: 'Keypad', 0x08: 'Multi-axis Controller', 0x30: 'X', 0x31: 'Y', 0x32: 'Z',
  0x33: 'Rx', 0x34: 'Ry', 0x35: 'Rz', 0x36: 'Slider', 0x37: 'Dial', 0x38: 'Wheel',
  0x39: 'Hat Switch', 0x3d: 'Start', 0x3e: 'Select', 0x40: 'Vx', 0x41: 'Vy', 0x42: 'Vz',
  0x80: 'System Control', 0x81: 'System Power Down', 0x82: 'System Sleep', 0x83: 'System Wake Up'
};

const CONSUMER = {
  0x00: 'Unassigned', 0x01: 'Consumer Control', 0xb5: 'Next Track', 0xb6: 'Previous Track', 0xb7: 'Stop',
  0xcd: 'Play/Pause', 0xe2: 'Mute', 0xe9: 'Volume Up', 0xea: 'Volume Down', 0x238: 'AC Pan'
};

export const LED_USAGES = { 0x01: 'Num Lock', 0x02: 'Caps Lock', 0x03: 'Scroll Lock', 0x04: 'Compose', 0x05: 'Kana' };

export function usagePageName(page) {
  if (page >= 0xff00) return 'Vendor-defined';
  return USAGE_PAGES[page] || `Page 0x${page.toString(16)}`;
}

/** Name a (page, usage) pair where we can; otherwise a hex label. */
export function usageName(page, usage) {
  if (page === 0x01) return GENERIC_DESKTOP[usage] || `Desktop 0x${usage.toString(16)}`;
  if (page === 0x09) return `Button ${usage}`;
  if (page === 0x08) return LED_USAGES[usage] || `LED 0x${usage.toString(16)}`;
  if (page === 0x07) return `Key 0x${usage.toString(16)}`;
  if (page === 0x0c) return CONSUMER[usage] || `Consumer 0x${usage.toString(16)}`;
  return `${usagePageName(page)} 0x${usage.toString(16)}`;
}

/** A compact description of a device's collections, reports and fields. */
export function describeCollections(collections) {
  return (collections || []).map((col) => ({
    usagePage: col.usagePage,
    usage: col.usage,
    name: usageName(col.usagePage, col.usage),
    type: col.type ?? 1,
    inputReports: (col.inputReports || []).map(describeReport),
    outputReports: (col.outputReports || []).map(describeReport),
    featureReports: (col.featureReports || []).map(describeReport)
  }));
}

function describeReport(report) {
  const fields = (report.items || []).map((item) => ({
    bitSize: item.reportSize,
    count: item.reportCount,
    totalBits: item.reportSize * item.reportCount,
    signed: (item.logicalMinimum ?? 0) < 0,
    logicalMinimum: item.logicalMinimum ?? 0,
    logicalMaximum: item.logicalMaximum ?? 0,
    physicalMinimum: item.physicalMinimum ?? 0,
    physicalMaximum: item.physicalMaximum ?? 0,
    // Some browsers hand over the raw 4-bit code (15 = -1) instead of a signed exponent.
    unitExponent: item.unitExponent > 7 ? item.unitExponent - 16 : item.unitExponent ?? 0,
    unit: unitLabel(item),
    hasNull: !!item.hasNull,
    isAbsolute: item.isAbsolute !== false,
    isArray: !!item.isArray,
    isConstant: !!item.isConstant,
    usagePage: itemPage(item),
    usages: itemUsages(item)
  }));
  const bits = fields.reduce((a, f) => a + f.totalBits, 0);
  return { reportId: report.reportId ?? 0, byteLength: Math.ceil(bits / 8), fields };
}

// WebHID items carry 32-bit "extended" usages (page in the high 16 bits) and no
// usagePage member. A plain 16-bit usage with an explicit item.usagePage also works.
function splitUsage(value, fallbackPage) {
  return value > 0xffff ? { page: Math.floor(value / 0x10000), usage: value % 0x10000 } : { page: fallbackPage, usage: value };
}

function itemPage(item) {
  const first = item.usages?.length ? item.usages[0] : item.usageMinimum ?? 0;
  return splitUsage(first, item.usagePage ?? 0).page;
}

// The list of (page, usage) this item covers, from either an explicit usages
// array or a usageMinimum..usageMaximum range.
function itemUsages(item) {
  const named = (value) => {
    const { page, usage } = splitUsage(value, item.usagePage ?? 0);
    return { page, usage, name: usageName(page, usage) };
  };
  if (Array.isArray(item.usages) && item.usages.length) return item.usages.map(named);
  if (item.usageMinimum != null && item.usageMaximum != null) {
    const out = [];
    const end = Math.min(item.usageMaximum, item.usageMinimum + 0xffff);
    for (let u = item.usageMinimum; u <= end; u++) out.push(named(u));
    return out;
  }
  return [];
}

const UNIT_NAMES = {
  'si-linear': ['cm', 'g', 's', 'K', 'A', 'cd'],
  'si-rotation': ['rad', 'g', 's', 'K', 'A', 'cd'],
  'english-linear': ['in', 'slug', 's', '\u00b0F', 'A', 'cd'],
  'english-rotation': ['\u00b0', 'slug', 's', '\u00b0F', 'A', 'cd']
};
const UNIT_FACTORS = ['Length', 'Mass', 'Time', 'Temperature', 'Current', 'LuminousIntensity'];

/** "cm/s^2" style label from a WebHID item's unit system and factor exponents ('' when unitless). */
export function unitLabel(item) {
  const names = UNIT_NAMES[item.unitSystem];
  if (!names) return '';
  const top = [];
  const bottom = [];
  UNIT_FACTORS.forEach((factor, i) => {
    const e = item[`unitFactor${factor}Exponent`] ?? 0;
    const exp = e > 7 ? e - 16 : e;
    if (!exp) return;
    (exp > 0 ? top : bottom).push(Math.abs(exp) > 1 ? `${names[i]}^${Math.abs(exp)}` : names[i]);
  });
  if (!top.length && !bottom.length) return '';
  return (top.join('\u00b7') || '1') + (bottom.length ? `/${bottom.join('\u00b7')}` : '');
}

/**
 * Logical value -> physical value per HID 1.11 section 6.2.2.7. Returns null when
 * the field declares no scaling, or the value is out of range (a null state).
 */
export function physicalValue(field, value) {
  const { logicalMinimum: lmin, logicalMaximum: lmax, unitExponent: exp = 0, unit = '' } = field;
  let { physicalMinimum: pmin = 0, physicalMaximum: pmax = 0 } = field;
  const unscaled = pmin === 0 && pmax === 0;
  if ((unscaled && !exp && !unit) || lmax === lmin || value < lmin || value > lmax) return null;
  if (unscaled) { pmin = lmin; pmax = lmax; }
  const v = (((value - lmin) * (pmax - pmin)) / (lmax - lmin) + pmin) * 10 ** exp;
  return { value: Number(v.toPrecision(6)), unit };
}

/** Read `size` bits starting at `bitOffset` (LSB-first), optionally signed. Works for sizes up to 53 bits. */
export function readBits(dataView, bitOffset, size, signed) {
  let value = 0;
  for (let i = 0; i < size; i++) {
    const bit = bitOffset + i;
    const byte = dataView.getUint8(bit >> 3);
    if ((byte >> (bit & 7)) & 1) value += 2 ** i;
  }
  if (signed && size > 0 && value >= 2 ** (size - 1)) value -= 2 ** size; // sign-extend
  return value;
}

/**
 * Decode one input report's data into named fields using a described report
 * (from describeReport). `data` is a DataView without the report-id byte
 * (which is how WebHID delivers it).
 */
export function decodeReport(describedReport, data) {
  const out = [];
  let bit = 0;
  for (const field of describedReport.fields) {
    const values = [];
    for (let i = 0; i < field.count; i++) {
      values.push(readBits(data, bit, field.bitSize, field.signed));
      bit += field.bitSize;
    }
    if (field.isConstant) continue; // padding
    if (field.isArray) {
      // Array item: each slot holds an index into the usage list, offset by logical minimum.
      const listed = field.usages.length > 0;
      const active = values
        .filter((v) => v >= field.logicalMinimum && (field.logicalMaximum <= field.logicalMinimum || v <= field.logicalMaximum))
        .map((v) => (listed ? field.usages[v - field.logicalMinimum] : { page: field.usagePage, usage: v }))
        .filter((u) => u && u.usage !== 0)
        .map((u) => usageName(u.page, u.usage));
      out.push({ label: field.usages[0]?.name?.replace(/\s*0x.*/, '').replace('Unassigned', 'Consumer') || usagePageName(field.usagePage), type: 'array', active, raw: values });
    } else {
      // Variable item: one value per usage, in order.
      values.forEach((v, i) => {
        const u = field.usages[i] || field.usages[field.usages.length - 1];
        out.push({
          label: u ? u.name : `${usagePageName(field.usagePage)} #${i}`, type: 'value', value: v,
          min: field.logicalMinimum, max: field.logicalMaximum,
          page: u?.page ?? field.usagePage, usage: u?.usage, bits: field.bitSize,
          relative: field.isAbsolute === false, physical: physicalValue(field, v)
        });
      });
    }
  }
  return out;
}

export function hexDump(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(' ');
}

export async function requestHidDevice() {
  if (typeof navigator === 'undefined' || !navigator.hid) throw new Error('WebHID needs Chrome or Edge over HTTPS.');
  const devices = await navigator.hid.requestDevice({ filters: [] });
  return devices[0] || null;
}

export async function listGrantedHidDevices() {
  if (typeof navigator === 'undefined' || !navigator.hid) return [];
  try { return await navigator.hid.getDevices(); } catch (e) { return []; }
}

// ---------------------------------------------------------------------------
// Sending reports, keyboard LEDs, report rate and recordings
// ---------------------------------------------------------------------------

/** "01 ff 0x10,7" -> Uint8Array; throws on anything that isn't a byte. */
export function parseHexBytes(text) {
  const parts = String(text).trim().split(/[\s,]+/).filter(Boolean);
  return Uint8Array.from(parts.map((p) => {
    const v = parseInt(p.replace(/^0x/i, ''), 16);
    if (Number.isNaN(v) || v < 0 || v > 255) throw new Error(`"${p}" is not a hex byte.`);
    return v;
  }));
}


/** Bit offsets of the LED usages (page 0x08) in a described output report: { usage: bitOffset }. */
export function ledBits(describedReport) {
  const out = {};
  let bit = 0;
  for (const f of describedReport.fields) {
    if (f.usagePage === 0x08 && !f.isConstant && f.bitSize === 1) {
      f.usages.forEach((u, i) => { if (i < f.count && LED_USAGES[u.usage]) out[u.usage] = bit + i; });
    }
    bit += f.totalBits;
  }
  return out;
}

/** Bytes of an LED output report with the given LEDs on ({ 1: true, 2: false, ... }). */
export function ledReportBytes(describedReport, on) {
  const bytes = new Uint8Array(describedReport.byteLength);
  for (const [usage, bit] of Object.entries(ledBits(describedReport))) {
    if (on[usage]) bytes[bit >> 3] |= 1 << (bit & 7);
  }
  return bytes;
}

/** Report timing from timestamps (ms): rate, mean / min / max interval and jitter. */
export function reportRateStats(times) {
  if (times.length < 3) return null;
  const gaps = [];
  for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
  return { rateHz: 1000 / mean, meanMs: mean, minMs: Math.min(...gaps), maxMs: Math.max(...gaps), jitterMs: sd, samples: times.length };
}

/** Recording <-> JSON: { device, reports: [{ t, reportId, hex }] } */
export function serializeRecording(meta, reports) {
  return JSON.stringify({
    format: 'skons-hid-recording/1',
    device: meta,
    reports: reports.map((r) => ({ t: Math.round(r.t * 1000) / 1000, reportId: r.reportId, hex: Array.from(r.bytes, (b) => b.toString(16).padStart(2, '0')).join('') }))
  }, null, 1);
}

export function parseRecording(text) {
  const j = JSON.parse(text);
  if (j.format !== 'skons-hid-recording/1' || !Array.isArray(j.reports)) throw new Error('Not a HID recording made by this tool.');
  return {
    device: j.device || null,
    reports: j.reports.map((r) => ({ t: r.t, reportId: r.reportId, bytes: Uint8Array.from((r.hex.match(/../g) || []).map((h) => parseInt(h, 16))) }))
  };
}

// ---------------------------------------------------------------------------
// Pasted report descriptor text -> bytes
// ---------------------------------------------------------------------------

/**
 * Turn pasted descriptor text into bytes. Accepts space, comma and 0x forms,
 * C-array dumps (comments stripped), usbhid-dump / `lsusb -v` style lines with an
 * "0000:" offset prefix, and ignores prose header lines ("Report Descriptor: (length is 52)").
 * Throws with the line number and token for anything else that is not a byte.
 */
export function parseDescriptorHex(text) {
  const clean = String(text ?? '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const bytes = [];
  clean.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.replace(/^\s*[0-9a-fA-F]{3,8}:\s+/, '').trim();
    if (!line) return;
    if (/[g-zG-Z]{2,}/.test(line)) return; // a prose header such as "Report Descriptor: (length is 52)"
    for (const tok of line.split(/[\s,;{}]+/).filter(Boolean)) {
      const h = tok.replace(/^0x/i, '');
      if (!/^([0-9a-fA-F]{2})+$/.test(h)) throw new Error(`Line ${idx + 1}: "${tok}" is not a hex byte (use two hex digits per byte).`);
      for (let i = 0; i < h.length; i += 2) bytes.push(parseInt(h.slice(i, i + 2), 16));
    }
  });
  if (!bytes.length) throw new Error('No hex bytes found. Paste the report descriptor, e.g. 05 01 09 06 A1 01 ...');
  return Uint8Array.from(bytes);
}

// ---------------------------------------------------------------------------
// Sample export and a reconstructed item listing
// ---------------------------------------------------------------------------

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

/** Log entries of one report id ({ t, reportId, bytes, fields }) -> CSV, one column per field. */
export function samplesToCsv(entries) {
  const labels = entries[0]?.fields.map((f) => f.label) ?? [];
  const rows = [['time_ms', 'report_id', 'raw_hex', ...labels]];
  for (const e of entries) {
    rows.push([e.t.toFixed(3), e.reportId, hexDump(e.bytes), ...e.fields.map((f) => (f.type === 'array' ? f.active.join(' + ') : f.value))]);
  }
  return `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
}

const COLLECTION_TYPES = ['Physical', 'Application', 'Logical', 'Report', 'Named Array', 'Usage Switch', 'Usage Modifier'];
const hex4 = (n) => `0x${n.toString(16).padStart(2, '0')}`;

/**
 * An item-style listing built from the parsed collections: [{ depth, item, value }].
 * WebHID never exposes the descriptor bytes, so this is a reconstruction: order and
 * nesting can differ from what the device sent.
 */
export function reconstructItems(collections) {
  const lines = [];
  const add = (depth, item, value) => lines.push({ depth, item, value: value ?? '' });
  for (const col of collections) {
    add(0, 'Usage Page', usagePageName(col.usagePage));
    add(0, 'Usage', col.name);
    add(0, 'Collection', COLLECTION_TYPES[col.type ?? 1] ?? hex4(col.type));
    for (const [kind, main] of [['inputReports', 'Input'], ['outputReports', 'Output'], ['featureReports', 'Feature']]) {
      for (const report of col[kind]) {
        if (report.reportId) add(1, 'Report ID', report.reportId);
        for (const f of report.fields) {
          if (!f.isConstant) {
            add(1, 'Usage Page', usagePageName(f.usagePage));
            const first = f.usages[0];
            const last = f.usages[f.usages.length - 1];
            const contiguous = f.usages.length > 3 && f.usages.every((u, i) => u.usage === first.usage + i);
            if (contiguous) {
              add(1, 'Usage Minimum', `${first.name} (${hex4(first.usage)})`);
              add(1, 'Usage Maximum', `${last.name} (${hex4(last.usage)})`);
            } else for (const u of f.usages) add(1, 'Usage', `${u.name} (${hex4(u.usage)})`);
            add(1, 'Logical Minimum', f.logicalMinimum);
            add(1, 'Logical Maximum', f.logicalMaximum);
            if (f.physicalMinimum || f.physicalMaximum) {
              add(1, 'Physical Minimum', f.physicalMinimum);
              add(1, 'Physical Maximum', f.physicalMaximum);
            }
            if (f.unitExponent) add(1, 'Unit Exponent', f.unitExponent);
            if (f.unit) add(1, 'Unit', f.unit);
          }
          add(1, 'Report Size', f.bitSize);
          add(1, 'Report Count', f.count);
          add(1, main, [f.isConstant ? 'Const' : 'Data', f.isArray ? 'Array' : 'Var', f.isAbsolute ? 'Abs' : 'Rel', ...(f.hasNull ? ['Null'] : [])].join(', '));
        }
      }
    }
    add(0, 'End Collection');
  }
  return lines;
}
