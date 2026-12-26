/**
 * chipLookup.js — pure helpers for the Chip Intelligence window: part category
 * and Linux driver per curated id, the ranked result list, and the pasted
 * device-list decoder.
 */
import { USB_CHIP_DATABASE, identifyUsbDevice } from './usbDatabase';
import { parseVidPid, formatVidPid, extractVidPid } from './usbIds';

export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'bridge', label: 'UART bridge' },
  { id: 'native', label: 'Native USB' },
  { id: 'boot', label: 'Bootloader' },
  { id: 'debug', label: 'Debug probe' },
  { id: 'radio', label: 'Radio' }
];

const CATEGORY_KEYS = {
  bridge: ['10c4:ea60', '10c4:ea70', '10c4:ea71', '0403:6001', '0403:6010', '0403:6011', '0403:6014', '0403:6015',
    '1a86:7523', '1a86:7522', '1a86:5523', '1a86:55d4', '067b:2303', '4c4a:0001'],
  native: ['303a:1001', '2e8a:000a', '2e8a:0005', '2341:0043', '2341:0042', '0483:5740', '03eb:2111', '3171:0100'],
  boot: ['303a:0002', '0483:df11', '2e8a:0003', '2e8a:000f', '05c6:9008', '0e8d:0003', '1f3a:efe8', '1b8e:c003',
    '03eb:6124', '1915:521f', '1a86:55e0', '3358:0001', '1fc9:000c'],
  debug: ['2e8a:000c', '0483:374b'],
  radio: ['1d50:6018', '1d50:6089', '148f:5572', '148f:5370', '0bda:8812']
};

export function categoryOf(key) {
  return Object.keys(CATEGORY_KEYS).find((c) => CATEGORY_KEYS[c].includes(key)) || null;
}

export function categoryLabel(key) {
  const c = categoryOf(key);
  return c ? CATEGORIES.find((x) => x.id === c).label : null;
}

// Mainline Linux kernel serial drivers; only ids where the binding is well established.
const LINUX_DRIVERS = {
  cp210x: ['10c4:ea60', '10c4:ea70', '10c4:ea71'],
  ftdi_sio: ['0403:6001', '0403:6010', '0403:6011', '0403:6014', '0403:6015'],
  ch341: ['1a86:7523', '1a86:7522', '1a86:5523'],
  pl2303: ['067b:2303'],
  cdc_acm: ['1a86:55d4', '303a:1001', '2e8a:000a', '2e8a:0005', '2341:0043', '2341:0042', '0483:5740', '0483:374b', '03eb:6124']
};

export function linuxDriverOf(key) {
  return Object.keys(LINUX_DRIVERS).find((d) => LINUX_DRIVERS[d].includes(key)) || null;
}

/** 0..1000: how well a curated entry matches the query (0 = not at all). */
function scoreCurated(key, entry, q, id) {
  if (id) {
    const [v, p] = key.split(':').map((x) => parseInt(x, 16));
    if (v !== id.vid) return 0;
    if (id.pid == null) return 900;
    return p === id.pid ? 1000 : 0;
  }
  const chip = entry.chip.toLowerCase();
  if (chip.startsWith(q)) return 600;
  if (chip.includes(q)) return 500;
  if (entry.manufacturer.toLowerCase().includes(q)) return 400;
  if (key.includes(q)) return 300;
  return entry.notes.toLowerCase().includes(q) ? 100 : 0;
}

/**
 * Ranked result rows: curated entries first (best match first), then usb.ids
 * hits that are not already curated. A typed VID:PID that neither list knows
 * still gets a row, so it can be opened and copied.
 * Row: { key, vid, pid (null for a vendor row), name, vendor, source }.
 */
export function buildResults(query, category = 'all', idsHits = []) {
  const q = String(query || '').trim().toLowerCase();
  const id = q ? parseVidPid(q) : null;
  const curated = Object.entries(USB_CHIP_DATABASE)
    .filter(([key]) => category === 'all' || categoryOf(key) === category)
    .map(([key, e]) => ({ key, e, score: q ? scoreCurated(key, e, q, id) : 1 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ key, e }) => {
      const [vid, pid] = key.split(':').map((x) => parseInt(x, 16));
      return { key, vid, pid, name: e.chip, vendor: e.manufacturer, source: 'curated' };
    });
  if (category !== 'all' || !q) return curated;

  const seen = new Set(curated.map((r) => r.key));
  const rest = idsHits
    .map((h) => ({
      key: formatVidPid(h.vid, h.pid), vid: h.vid, pid: h.pid ?? null,
      name: h.kind === 'vendor' ? `${h.vendor} (vendor)` : h.name, vendor: h.vendor, source: 'usb.ids'
    }))
    .filter((r) => !seen.has(r.key));
  const rows = [...curated, ...rest];
  if (id && id.pid != null) {
    const key = formatVidPid(id.vid, id.pid);
    const i = rows.findIndex((r) => r.key === key);
    if (i < 0) rows.unshift({ key, vid: id.vid, pid: id.pid, name: 'Product not listed', vendor: rest[0]?.vendor || 'Unknown vendor', source: 'none' });
  }
  return rows;
}

/**
 * Pull every VID:PID out of pasted tool output. Non-blank lines without one are
 * returned in `skipped` with their 1-based line number.
 */
export function parseDeviceList(text) {
  const devices = [];
  const skipped = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const id = extractVidPid(line) || parseVidPid(line);
    if (id && id.pid != null) devices.push({ line: i + 1, vid: id.vid, pid: id.pid });
    else skipped.push({ line: i + 1, text: line });
  });
  return { devices, skipped };
}

/** parseDeviceList() plus a name and curated data for every device. */
export async function identifyDeviceList(text) {
  const { devices, skipped } = parseDeviceList(text);
  const rows = await Promise.all(devices.map(async (d) => ({
    ...d, key: formatVidPid(d.vid, d.pid), info: await identifyUsbDevice(d.vid, d.pid)
  })));
  return { rows, skipped };
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // keep spreadsheets from running a cell
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function deviceListCsv(rows) {
  const head = ['line', 'vid:pid', 'vendor', 'product', 'voltage', 'auto_reset', 'source'];
  const body = rows.map((r) => [r.line, r.key, r.info.vendorName || (r.info.curated ? r.info.manufacturer : ''),
    r.info.productName || (r.info.curated ? r.info.chip : ''), r.info.voltage, r.info.autoReset,
    r.info.source === 'none' ? 'not found' : r.info.source]);
  return [head, ...body].map((l) => l.map(csvCell).join(',')).join('\n');
}

export const EXAMPLE_DEVICE_LIST = `Bus 001 Device 001: ID 1d6b:0002 Linux Foundation 2.0 root hub
Bus 001 Device 004: ID 10c4:ea60
Bus 001 Device 005: ID 1a86:7523
USB\\VID_0403&PID_6001\\EXAMPLE
2-3    303a:1001  USB Serial Device
SUBSYSTEM=="usb", ATTRS{idVendor}=="2e8a", ATTRS{idProduct}=="0003"
Bus 002 Device 002: ID dead:beef
this line has no id`;
