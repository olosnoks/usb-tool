// Sample slave for Modbus RTU: a software device with invented, deterministic
// registers, so the grid and traffic log can be explored without hardware.
// Nothing here was read from a real instrument.
//
// Slave 1: the sample meter. Slave 17: a second node that only has coils (so a
// bus scan finds two). Every other ID stays silent. Holding register 900
// answers with a damaged CRC, and addresses outside a table raise exception 02.
import { frameWithCrc, verifyFrameCrc } from '../../utils/modbusDriver';
import { encodeValue } from '../../utils/modbusTypes';

export const SAMPLE_SLAVE_ID = 1;
export const SAMPLE_SECOND_ID = 17;
export const SAMPLE_BAD_CRC_ADDRESS = 900;

export const SAMPLE_MAP = {
  name: 'Sample meter',
  version: 1,
  ranges: [
    { start: 0, type: 'f32', wordOrder: 'ABCD', scale: 1, offset: 0, unit: 'V', label: 'Line voltage' },
    { start: 2, type: 'f32', wordOrder: 'ABCD', scale: 1, offset: 0, unit: 'A', label: 'Line current' },
    { start: 4, type: 'f32', wordOrder: 'CDAB', scale: 1, offset: 0, unit: 'W', label: 'Active power' },
    { start: 6, type: 'u16', wordOrder: 'ABCD', scale: 0.01, offset: 0, unit: 'Hz', label: 'Frequency' },
    { start: 7, type: 'i16', wordOrder: 'ABCD', scale: 0.1, offset: 0, unit: '°C', label: 'Temperature' },
    { start: 8, type: 'u32', wordOrder: 'ABCD', scale: 0.1, offset: 0, unit: 'kWh', label: 'Energy total' },
    { start: 10, type: 'i32', wordOrder: 'ABCD', scale: 1, offset: 0, unit: 'var', label: 'Reactive power' },
    { start: 12, type: 'ascii', wordOrder: 'ABCD', scale: 1, offset: 0, unit: '', label: 'Model text', words: 4 }
  ]
};

const SIZES = { holding: 64, input: 32, coils: 32, discrete: 32 };

/** The sample meter's holding registers on the nth read (n = 0, 1, 2, ...). */
export function sampleHolding(tick = 0) {
  const wave = Math.sin(tick / 3);
  const volts = 230.4 + 1.6 * wave;
  const amps = 4.25 + 0.55 * Math.sin(tick / 4);
  const words = [
    ...encodeValue(volts, 'f32'),
    ...encodeValue(amps, 'f32'),
    ...encodeValue(volts * amps * 0.96, 'f32', 'CDAB'),
    5000 + Math.round(2 * wave),
    ...encodeValue(318 + Math.round(3 * wave), 'i16'),
    ...encodeValue(184203 + tick, 'u32'),
    ...encodeValue(-142, 'i32'),
    0x4D45, 0x5445, 0x522D, 0x3031 // "METER-01"
  ];
  while (words.length < SIZES.holding) words.push((words.length * 257) & 0xFFFF);
  return words;
}

const inputWords = (tick) => Array.from({ length: SIZES.input }, (_, i) => (1000 + i * 37 + (i < 4 ? tick % 10 : 0)) & 0xFFFF);
const coilBits = () => Array.from({ length: SIZES.coils }, (_, i) => i % 3 === 0 || i === 5);
const discreteBits = () => Array.from({ length: SIZES.discrete }, (_, i) => i % 4 === 1);

/** Values of one table: { words } or { bits }. */
export function sampleRead(table, addr, qty, tick = 0) {
  if (table === 'coils') return { bits: coilBits().slice(addr, addr + qty) };
  if (table === 'discrete') return { bits: discreteBits().slice(addr, addr + qty) };
  const all = table === 'input' ? inputWords(tick) : sampleHolding(tick);
  return { words: all.slice(addr, addr + qty) };
}

const TABLE_BY_FC = { 1: 'coils', 2: 'discrete', 3: 'holding', 4: 'input' };
const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));

/** A transport for ModbusClient.connectLive that answers like the sample bus. */
export function createSampleTransceive({ delayMs = 3 } = {}) {
  const reads = {};
  const respond = (req) => {
    if (!verifyFrameCrc(req)) return null;
    const [id, fc] = req;
    if (id !== SAMPLE_SLAVE_ID && id !== SAMPLE_SECOND_ID) return null;
    const reply = (pdu) => frameWithCrc(Uint8Array.from([id, ...pdu]));
    const exception = (code) => reply([fc | 0x80, code]);
    const addr = (req[2] << 8) | req[3];
    const qty = (req[4] << 8) | req[5];
    if (TABLE_BY_FC[fc]) {
      const table = TABLE_BY_FC[fc];
      if (id === SAMPLE_SECOND_ID && fc !== 1) return exception(2);
      if (table === 'holding' && addr === SAMPLE_BAD_CRC_ADDRESS) {
        const bad = reply([fc, 2, 0, 0]);
        bad[bad.length - 1] ^= 0x5A;
        return bad;
      }
      if (addr + qty > SIZES[table]) return exception(2);
      const tick = reads[table] ?? 0;
      reads[table] = tick + 1;
      const data = sampleRead(table, addr, qty, tick);
      if (data.bits) {
        const bytes = new Array(Math.ceil(qty / 8)).fill(0);
        data.bits.forEach((on, i) => { if (on) bytes[i >> 3] |= 1 << (i & 7); });
        return reply([fc, bytes.length, ...bytes]);
      }
      return reply([fc, qty * 2, ...data.words.flatMap((w) => [w >> 8, w & 0xFF])]);
    }
    if (fc === 0x08) return Uint8Array.from(req);
    if (fc === 0x11) {
      const text = ascii('SAMPLE');
      return reply([fc, text.length + 2, id, 0xFF, ...text]);
    }
    if (fc === 0x2B) {
      const objects = ['Sample Vendor', 'SAMPLE-METER', '1.0'].flatMap((v, i) => [i, v.length, ...ascii(v)]);
      return reply([fc, 0x0E, req[3], 0x01, 0x00, 0x00, 3, ...objects]);
    }
    // The sample slave never accepts a write.
    return exception(1);
  };
  return async (tx) => {
    await new Promise((r) => setTimeout(r, delayMs));
    return respond(tx) || new Uint8Array(0);
  };
}
