// Pure helpers behind the capture-analyser screen: input checks, per-frame notes, the decoded detail tree
// and CSV export. No React, no DOM.
import { hex } from './bytes.js';
import { XFER_NAMES } from './model.js';
import { ascii, decode_setup } from './setupDecode.js';
import * as hid from './hid.js';
import { className, walkDescriptors } from '../usbDescriptors.js';

const h2 = (n) => `0x${n.toString(16).padStart(2, '0')}`;
const h4 = (n) => `0x${n.toString(16).padStart(4, '0')}`;
export const addr = (t) => `${t.bus}.${t.device}.${t.endpoint & 0x7f}`;

/** '' when the hex search text is usable, else where it goes wrong. Spaces, ':' and ',' are separators. */
export function hex_filter_error(text) {
  const m = /[^0-9a-fA-F\s:,]/.exec(text || '');
  return m ? `not a hex digit at position ${m.index + 1}: "${m[0]}"` : '';
}

/** '' when `text` is a usable actions JSON, else a message that says where the problem is. */
export function markers_error(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch (err) {
    const at = /position (\d+)/.exec(err.message);
    if (!at) return `Actions JSON is not valid: ${err.message}`;
    const before = text.slice(0, Number(at[1])).split('\n');
    return `Actions JSON is not valid at line ${before.length}, column ${before[before.length - 1].length + 1}.`;
  }
  if (!Array.isArray(list) || !list.length) return 'Actions JSON must be a non-empty list of {"label", "start"} entries.';
  const bad = list.findIndex((m) => !m || typeof m.label !== 'string' || !Number.isFinite(m.start));
  return bad < 0 ? '' : `Entry ${bad + 1} of the actions JSON needs a text "label" and a numeric "start".`;
}

/** Map frame -> { action?, command?, reply? } from the analysis annotations. */
export function frame_notes(notes) {
  const map = new Map();
  const at = (frame) => {
    if (!map.has(frame)) map.set(frame, {});
    return map.get(frame);
  };
  if (!notes) return map;
  for (const a of notes.actions) for (const f of a.frames) at(f).action = a.label;
  for (const c of notes.commands) for (const f of c.frames) at(f).command = c;
  for (const r of notes.replies) for (const f of r.frames) at(f).reply = r;
  return map;
}

/** The one-line "Info" column. */
export function packet_info(t, note) {
  const parts = [];
  if (note?.command) parts.push(`${note.command.name}${note.action ? ` ‹${note.action}›` : ''}`);
  else if (note?.reply) parts.push(`reply to ${note.reply.query}`);
  if (t.setup) parts.push(decode_setup(t.setup, t.data));
  if (t.data.length) parts.push(`${hex(t.data.subarray(0, 12), ' ')}${t.data.length > 12 ? ' …' : ''}`);
  else if (!t.setup) parts.push('(no data)');
  return parts.join('  ');
}

/** The bytes shown in the hex pane: the setup packet (control requests) followed by the data stage. */
export function packet_bytes(t) {
  if (!t.setup) return t.data;
  const out = new Uint8Array(t.setup.length + t.data.length);
  out.set(t.setup);
  out.set(t.data, t.setup.length);
  return out;
}

const node = (id, label, value = '', range = null, children = null, kind = null) => ({ id, label, value, range, children, kind });

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const FIELDS = {
  1: ['Device descriptor', [['bcdUSB', 2, 2, h4], ['bDeviceClass', 4, 1, (v) => `${h2(v)} ${v ? className(v) : 'per interface'}`], ['bMaxPacketSize0', 7, 1], ['idVendor', 8, 2, h4], ['idProduct', 10, 2, h4], ['bcdDevice', 12, 2, h4], ['iManufacturer', 14, 1], ['iProduct', 15, 1], ['iSerialNumber', 16, 1], ['bNumConfigurations', 17, 1]]],
  2: ['Configuration descriptor', [['wTotalLength', 2, 2], ['bNumInterfaces', 4, 1], ['bConfigurationValue', 5, 1], ['bmAttributes', 7, 1, h2], ['bMaxPower', 8, 1, (v) => `${v * 2} mA`]]],
  4: ['Interface descriptor', [['bInterfaceNumber', 2, 1], ['bAlternateSetting', 3, 1], ['bNumEndpoints', 4, 1], ['bInterfaceClass', 5, 1, (v) => `${h2(v)} ${className(v)}`], ['bInterfaceSubClass', 6, 1, h2], ['bInterfaceProtocol', 7, 1, h2]]],
  5: ['Endpoint descriptor', [['bEndpointAddress', 2, 1, (v) => `${h2(v)} ${v & 0x80 ? 'IN' : 'OUT'}`], ['bmAttributes', 3, 1, (v) => ['control', 'isochronous', 'bulk', 'interrupt'][v & 3]], ['wMaxPacketSize', 4, 2], ['bInterval', 6, 1]]],
};

function descriptor_nodes(data, base) {
  const { items, notes } = walkDescriptors(data);
  const out = items.map((item, i) => {
    const b = item.bytes;
    const range = [base + item.offset, base + item.offset + item.length];
    const id = `desc${i}`;
    if (item.type === 3) {
      let s = '';
      for (let o = 2; o + 1 < b.length; o += 2) s += String.fromCharCode(u16(b, o));
      return node(id, 'String descriptor', item.offset === 0 && s.length === 1 && s.charCodeAt(0) > 0xff ? `language ids ${h4(u16(b, 2))}` : `"${s}"`, range);
    }
    const [title, fields] = FIELDS[item.type] || [`Descriptor type ${h2(item.type)}`, []];
    const kids = fields.filter(([, o, n]) => o + n <= b.length).map(([name, o, n, fmt]) => {
      const v = n === 2 ? u16(b, o) : b[o];
      return node(`${id}.${name}`, name, fmt ? fmt(v) : String(v), [base + item.offset + o, base + item.offset + o + n]);
    });
    return node(id, title, `${item.length} bytes`, range, kids);
  });
  return out.concat(notes.map((n, i) => node(`dn${i}`, 'Truncated', n)));
}

function hid_nodes(data, base) {
  try {
    const d = hid.parse(data).to_dict();
    return [node('hid', 'HID report descriptor', `${data.length} bytes`, [base, base + data.length],
      d.reports.map((r, i) => node(`hid${i}`, `${r.type} report`, `id ${r.id || 'none'}, ${r.length} bytes`, null,
        r.fields.map((f, j) => node(`hid${i}.${j}`, String(f))))))];
  } catch (err) {
    return [node('hid', 'HID report descriptor', `could not parse: ${err.message}`, [base, base + data.length])];
  }
}

function field_nodes(prefix, fields, data, base) {
  return fields.map((f, i) => {
    const bytes = data.subarray(f.offset, f.offset + f.width);
    return node(`${prefix}${i}`, f.width > 1 ? `bytes ${f.offset}-${f.offset + f.width - 1}` : `byte ${f.offset}`,
      `${hex(bytes, ' ')}  ${f.text.startsWith(f.kind) ? f.text : `${f.kind}: ${f.text}`}`, [base + f.offset, base + f.offset + f.width], null, f.kind);
  });
}

/**
 * Decoded detail tree of one transfer. `ctx` = { t0, prev (previous transfer in the list), note (frame_notes
 * entry), descriptor (find_descriptors entry for this frame), ids ('vid:pid'), name (usb.ids text) }.
 * Ranges index into packet_bytes(t).
 */
export function detail_tree(t, ctx = {}) {
  const base = t.setup ? t.setup.length : 0;
  const tree = [];
  tree.push(node('frame', `Frame ${t.frame}`, `${t.data.length} data bytes`, null, [
    node('frame.time', 'Time since capture start', `${(t.ts - (ctx.t0 ?? t.ts)).toFixed(6)} s`),
    node('frame.delta', 'Time since previous listed packet', ctx.prev ? `${((t.ts - ctx.prev.ts) * 1000).toFixed(3)} ms` : '(first)'),
  ]));
  tree.push(node('urb', `USB ${XFER_NAMES[t.xfer_type] ?? t.xfer_type} ${t.is_in ? 'IN (device → host)' : 'OUT (host → device)'}`, '', null, [
    node('urb.dev', 'Device', `bus ${t.bus}, address ${t.device}${ctx.ids ? `, ${ctx.ids}` : ''}${ctx.name ? ` ${ctx.name}` : ''}`),
    node('urb.ep', 'Endpoint', `${h2(t.endpoint)} (number ${t.endpoint & 0x7f})`),
  ]));
  if (t.setup) {
    const s = t.setup;
    const type = ['Standard', 'Class', 'Vendor', 'Reserved'][(s[0] >> 5) & 3];
    const to = ['device', 'interface', 'endpoint', 'other'][s[0] & 0x1f] || 'reserved';
    tree.push(node('setup', 'Setup packet', decode_setup(s, t.data), [0, 8], [
      node('setup.type', 'bmRequestType', `${h2(s[0])} ${type}, ${s[0] & 0x80 ? 'IN' : 'OUT'}, to ${to}`, [0, 1]),
      node('setup.req', 'bRequest', h2(s[1]), [1, 2]),
      node('setup.value', 'wValue', h4(u16(s, 2)), [2, 4]),
      node('setup.index', 'wIndex', h4(u16(s, 4)), [4, 6]),
      node('setup.length', 'wLength', String(u16(s, 6)), [6, 8]),
    ]));
  }
  const d = ctx.descriptor;
  if (d) tree.push(...(d.kind === 'HID REPORT' ? hid_nodes(t.data, base) : descriptor_nodes(t.data, base)));
  const { command, reply, action } = ctx.note || {};
  if (command) {
    tree.push(node('cmd', `Inferred command: ${command.name}`, `${Math.round(command.confidence * 100)}% of bytes explained`,
      [base, base + t.data.length], [
        ...(action ? [node('cmd.action', 'Your action', action)] : []),
        ...field_nodes('cmd.f', command.fields, t.data, base),
      ]));
  } else if (reply) {
    tree.push(node('reply', `Device reply to ${reply.query}`, '', [base, base + t.data.length], field_nodes('reply.f', reply.fields, t.data, base)));
  } else if (action) {
    tree.push(node('action', 'Recorded during action', action));
  }
  if (t.data.length && !d) tree.push(node('data', 'Data', `${t.data.length} bytes "${ascii(t.data)}"`, [base, base + t.data.length]));
  return tree;
}

/** CSV of the listed transfers. Cells that a spreadsheet would run as a formula are quoted with a '. */
export function to_csv(rows, notes = new Map(), t0 = 0) {
  const cell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['frame', 'time_s', 'bus', 'device', 'endpoint', 'direction', 'type', 'length', 'setup', 'data', 'action', 'command'];
  const lines = rows.map((t) => {
    const n = notes.get(t.frame);
    return [t.frame, (t.ts - t0).toFixed(6), t.bus, t.device, t.endpoint & 0x7f, t.is_in ? 'IN' : 'OUT', t.kind, t.data.length,
      t.setup ? hex(t.setup) : '', hex(t.data), n?.action ?? '', n?.command?.name ?? (n?.reply ? `reply to ${n.reply.query}` : '')].map(cell).join(',');
  });
  return [head.join(','), ...lines].join('\n') + '\n';
}
