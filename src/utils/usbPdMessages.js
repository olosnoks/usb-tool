/**
 * Decoder for USB Power Delivery messages copied from an analyser or a
 * datasheet: Source/Sink Capabilities, Request and Discover Identity replies.
 * Pure functions; nothing here talks to hardware.
 *
 * Input is one message per line, either as bytes including the 2-byte header
 * ("61 11 2C 91 01 08 ...") or as 32-bit data objects ("0801912C 0002D12C").
 */

const bits = (v, hi, lo) => Math.floor(v / 2 ** lo) % 2 ** (hi - lo + 1);
const bit = (v, n) => bits(v, n, n) === 1;
const round = (n) => Math.round(n * 100) / 100;
export const hex32 = (v) => `0x${(v >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;

const DATA_TYPES = { 1: 'source', 2: 'request', 4: 'sink', 15: 'identity' };
const CONTROL_NAMES = { 1: 'GoodCRC', 3: 'Accept', 4: 'Reject', 5: 'Ping', 6: 'PS_RDY', 7: 'Get_Source_Cap', 8: 'Get_Sink_Cap', 10: 'PR_Swap', 11: 'VCONN_Swap', 12: 'Wait', 13: 'Soft_Reset', 16: 'Not_Supported' };
export const KIND_LABELS = { source: 'Source_Capabilities', sink: 'Sink_Capabilities', request: 'Request', identity: 'Discover Identity' };

function fixedFlags(o, sink) {
  const names = sink
    ? [[29, 'dual-role power'], [28, 'higher capability'], [27, 'unconstrained power'], [26, 'USB comms'], [25, 'dual-role data']]
    : [[29, 'dual-role power'], [28, 'USB suspend'], [27, 'unconstrained power'], [26, 'USB comms'], [25, 'dual-role data'], [24, 'unchunked'], [23, 'EPR capable']];
  return names.filter(([n]) => bit(o, n)).map(([, s]) => s);
}

/** One Power Data Object from a capabilities message. */
export function decodePdo(o, sink = false) {
  const top = bits(o, 31, 30);
  if (top === 0) {
    const voltageV = round(bits(o, 19, 10) * 0.05);
    const currentA = round(bits(o, 9, 0) * 0.01);
    return { type: 'Fixed', voltageV, currentA, powerW: round(voltageV * currentA), range: `${voltageV} V`, limit: `${currentA} A`, flags: fixedFlags(o, sink) };
  }
  if (top === 1 || top === 2) {
    const maxV = round(bits(o, 29, 20) * 0.05);
    const minV = round(bits(o, 19, 10) * 0.05);
    if (top === 1) {
      const powerW = round(bits(o, 9, 0) * 0.25);
      return { type: 'Battery', minV, maxV, powerW, range: `${minV}-${maxV} V`, limit: `${powerW} W`, flags: [] };
    }
    const currentA = round(bits(o, 9, 0) * 0.01);
    return { type: 'Variable', minV, maxV, currentA, powerW: round(maxV * currentA), range: `${minV}-${maxV} V`, limit: `${currentA} A`, flags: [] };
  }
  const apdo = bits(o, 29, 28);
  if (apdo === 0) {
    const maxV = round(bits(o, 24, 17) * 0.1);
    const minV = round(bits(o, 15, 8) * 0.1);
    const currentA = round(bits(o, 6, 0) * 0.05);
    return { type: 'PPS', minV, maxV, currentA, powerW: round(maxV * currentA), range: `${minV}-${maxV} V`, limit: `${currentA} A`, flags: bit(o, 27) ? ['power limited'] : [] };
  }
  if (apdo === 1) {
    const maxV = round(bits(o, 25, 17) * 0.1);
    const minV = round(bits(o, 15, 8) * 0.1);
    const powerW = bits(o, 7, 0);
    return { type: 'EPR AVS', minV, maxV, powerW, range: `${minV}-${maxV} V`, limit: `${powerW} W`, flags: [] };
  }
  if (apdo === 2) {
    const a15 = round(bits(o, 19, 10) * 0.01);
    const a20 = round(bits(o, 9, 0) * 0.01);
    return { type: 'SPR AVS', minV: 9, maxV: a20 ? 20 : 15, powerW: round(a20 ? 20 * a20 : 15 * a15), range: `9-${a20 ? 20 : 15} V`, limit: `${a15} A to 15 V, ${a20} A to 20 V`, flags: [] };
  }
  return { type: 'Reserved', range: '-', limit: '-', flags: [] };
}

/** Request Data Object. Its layout depends on the type of the PDO it points at. */
export function decodeRequest(o, pdoType = 'Fixed') {
  const position = bits(o, 31, 28);
  const flags = [[27, 'give back'], [26, 'capability mismatch'], [25, 'USB comms'], [24, 'no USB suspend'], [23, 'unchunked'], [22, 'EPR capable']]
    .filter(([n]) => bit(o, n)).map(([, s]) => s);
  const fields = [['Object position', `#${position}`], ['Read as', `${pdoType} request`]];
  if (pdoType === 'PPS' || pdoType.endsWith('AVS')) {
    fields.push(['Output voltage', `${round(bits(o, 20, 9) * (pdoType === 'PPS' ? 0.02 : 0.025))} V`]);
    fields.push(['Operating current', `${round(bits(o, 6, 0) * 0.05)} A`]);
  } else if (pdoType === 'Battery') {
    fields.push(['Operating power', `${round(bits(o, 19, 10) * 0.25)} W`]);
    fields.push(['Maximum power', `${round(bits(o, 9, 0) * 0.25)} W`]);
  } else {
    fields.push(['Operating current', `${round(bits(o, 19, 10) * 0.01)} A`]);
    fields.push(['Maximum current', `${round(bits(o, 9, 0) * 0.01)} A`]);
  }
  fields.push(['Flags', flags.join(', ') || 'none']);
  return { position, fields };
}

const UFP_TYPES = { 0: 'not a UFP', 1: 'USB hub', 2: 'USB peripheral', 3: 'power brick (PSD)' };
const CABLE_TYPES = { 0: 'not a cable', 3: 'passive cable', 4: 'active cable', 6: 'VCONN-powered device' };
const SPEEDS = ['USB 2.0 only', 'USB 3.2 Gen1 (5 Gb/s)', 'USB 3.2 / USB4 Gen2 (10 Gb/s)', 'USB4 Gen3 (40 Gb/s)', 'USB4 Gen4 (80 Gb/s)'];

/** Discover Identity reply: VDM header, ID header, cert stat, product and (for cables) the cable VDO. */
export function decodeIdentity(objects, cable = null) {
  const [vdm, id, cert, product, type] = objects;
  if (!bit(vdm, 15) || bits(vdm, 4, 0) !== 1) throw new Error(`${hex32(vdm)} is not a structured Discover Identity header.`);
  const fields = [['SVID', `0x${bits(vdm, 31, 16).toString(16).padStart(4, '0')}`], ['Reply', ['request (REQ)', 'ACK', 'NAK', 'busy'][bits(vdm, 7, 6)]]];
  if (id === undefined) return { fields };
  const productType = bits(id, 29, 27);
  const isCable = cable ?? [3, 4].includes(productType);
  fields.push(['Vendor ID', `0x${bits(id, 15, 0).toString(16).padStart(4, '0')}`]);
  fields.push(['Product type', (isCable ? CABLE_TYPES : UFP_TYPES)[productType] || `code ${productType}`]);
  fields.push(['USB roles', [bit(id, 31) && 'host', bit(id, 30) && 'device'].filter(Boolean).join(' + ') || 'none']);
  fields.push(['Alternate modes', bit(id, 26) ? 'yes' : 'no']);
  if (cert !== undefined) fields.push(['USB-IF XID', hex32(cert)]);
  if (product !== undefined) {
    fields.push(['Product ID', `0x${bits(product, 31, 16).toString(16).padStart(4, '0')}`]);
    fields.push(['bcdDevice', `0x${bits(product, 15, 0).toString(16).padStart(4, '0')}`]);
  }
  if (isCable && type !== undefined) {
    const latency = bits(type, 16, 13);
    fields.push(['Cable plug', { 2: 'USB-C', 3: 'captive' }[bits(type, 19, 18)] || 'reserved']);
    fields.push(['Cable VBUS current', { 1: '3 A', 2: '5 A' }[bits(type, 6, 5)] || 'reserved']);
    fields.push(['Cable maximum voltage', `${[20, 30, 40, 50][bits(type, 10, 9)]} V`]);
    fields.push(['Data speed', SPEEDS[bits(type, 2, 0)] || 'reserved']);
    fields.push(['Latency', latency >= 1 && latency <= 8 ? `under ${latency * 10} ns (about ${latency} m)` : `code ${latency}`]);
    fields.push(['EPR capable', bit(type, 17) ? 'yes' : 'no']);
  }
  return { fields };
}

/** Split one line into a header (if it was given as bytes) and data objects. */
function parseLine(line, n) {
  const tokens = [];
  const re = /[^\s,;]+/g;
  let m;
  while ((m = re.exec(line))) tokens.push({ text: m[0].replace(/^0x/i, ''), col: m.index + 1, raw: m[0] });
  for (const t of tokens) {
    if (!/^[0-9a-f]+$/i.test(t.text)) throw new Error(`Line ${n}, column ${t.col}: "${t.raw}" is not hex.`);
  }
  if (tokens.every((t) => t.text.length === 8)) return { header: null, objects: tokens.map((t) => parseInt(t.text, 16)) };
  const bytes = [];
  for (const t of tokens) {
    if (t.text.length % 2) throw new Error(`Line ${n}, column ${t.col}: "${t.raw}" has an odd number of hex digits.`);
    for (let i = 0; i < t.text.length; i += 2) bytes.push(parseInt(t.text.slice(i, i + 2), 16));
  }
  if (bytes.length < 2 || (bytes.length - 2) % 4) throw new Error(`Line ${n}: ${bytes.length} bytes is not a 2-byte header plus whole 4-byte objects.`);
  const header = bytes[0] | (bytes[1] << 8);
  const objects = [];
  for (let i = 2; i < bytes.length; i += 4) objects.push((bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0);
  const count = bits(header, 14, 12);
  if (bit(header, 15)) throw new Error(`Line ${n}: extended messages are not decoded.`);
  if (count !== objects.length) throw new Error(`Line ${n}: the header announces ${count} data objects but ${objects.length} follow.`);
  return { header, objects };
}

/**
 * Decode every non-empty line. `kind` names what header-less object lists are:
 * 'source' | 'sink' | 'request' | 'identity'. A Request after a
 * Source_Capabilities line is read using the PDO type it points at.
 */
export function decodePdText(text, kind = 'source') {
  const messages = [];
  let sourcePdos = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/(#|\/\/).*$/, '');
    if (!line.trim()) return;
    const n = i + 1;
    const { header, objects } = parseLine(line, n);
    let k = kind;
    let meta = '';
    if (header !== null) {
      const type = bits(header, 4, 0);
      meta = `header 0x${header.toString(16).padStart(4, '0')}, PD ${['1.0', '2.0', '3.x', 'reserved'][bits(header, 7, 6)]}, message ID ${bits(header, 11, 9)}`;
      if (!objects.length) { messages.push({ line: n, kind: 'control', name: CONTROL_NAMES[type] || `control message ${type}`, meta, objects: [] }); return; }
      k = DATA_TYPES[type];
      if (!k) throw new Error(`Line ${n}: data message type ${type} is not decoded (capabilities, Request and Discover Identity are).`);
    }
    const msg = { line: n, kind: k, name: KIND_LABELS[k], meta, objects };
    if (k === 'source' || k === 'sink') {
      msg.pdos = objects.map((o, p) => ({ position: p + 1, raw: o, ...decodePdo(o, k === 'sink') }));
      if (k === 'source') sourcePdos = msg.pdos;
    } else if (k === 'request') {
      const referenced = sourcePdos[bits(objects[0], 31, 28) - 1];
      msg.fields = decodeRequest(objects[0], referenced?.type).fields;
    } else {
      msg.fields = decodeIdentity(objects).fields;
    }
    messages.push(msg);
  });
  if (!messages.length) throw new Error('Nothing to decode: paste at least one line of hex.');
  return messages;
}
