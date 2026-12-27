/**
 * Example recording for the ISM Signal Decoder: a synthesized cu8 IQ file holding four
 * made-up weather-sensor transmissions (no real devices, no real IDs). It is built from
 * the same bit layouts the decoders read, so it exercises the whole pipeline. It is not a
 * capture from hardware and the UI labels it as an example.
 */
import { crc8, lfsrDigest8, sumBytes } from '../../utils/ismDecoder/devices.js';

export const ISM_SAMPLE_NAME = 'example_433.92M_250k.cu8';
const RATE = 250000;

const bitsOf = (bytes) => bytes.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
const pulse = (on, off) => [[1, on], [0, off]];

/** Acurite Tower layout: PWM, data bits are inverted on air. */
function acurite() {
  const temp = 1215; // 21.5 C
  const b = [0x81, 0x2c, 0x44, 55, (temp >> 7) & 0x7f, temp & 0x7f];
  b.push(sumBytes(Uint8Array.from(b), 6));
  return bitsOf(b).flatMap((bit) => (bit ? pulse(408, 204) : pulse(220, 392)));
}

/** Fine Offset WH2 layout: eight preamble ones, five bytes, CRC-8. */
function fineOffset() {
  const b = [0x43, 0x70, 0x52, 71]; // id 0x37, 8.2 C, 71 %
  b.push(crc8(Uint8Array.from(b), 4, 0x31, 0));
  return [...Array(8).fill(1), ...bitsOf(b)].flatMap((bit) => pulse(bit ? 544 : 1524, 1036));
}

/** Nexus layout: PPM, 36 bits and a stop pulse. */
function nexus() {
  const bits = [0x2, 0xd, 0x9, 0x0, 0xd, 0x2, 0xf, 0x3, 0xc].flatMap((n) => [3, 2, 1, 0].map((i) => (n >> i) & 1));
  return [...bits.flatMap((bit) => pulse(500, bit ? 2000 : 1000)), ...pulse(500, 4000)];
}

/** Ambient F007TH layout: Manchester at a 500 us half-bit, LFSR digest. */
function ambient() {
  const body = [0x45, 0x6b, 0x14, 0x88, 0x2d, 0]; // channel 2, 76.0 F, 45 %
  body[5] = lfsrDigest8(Uint8Array.from(body), 5, 0x98, 0x3e) ^ 0x64;
  const halves = bitsOf([0x01, ...body]).flatMap((bit) => (bit ? [1, 0] : [0, 1]));
  return halves.map((level) => [level, 500]);
}

/** Start time in seconds and runs ([level, microseconds]) of each transmission. */
function schedule() {
  const repeat = (make, n, gap = 3000) => Array.from({ length: n }, () => [...make(), [0, gap]]).flat();
  return [
    [0.03, repeat(acurite, 3)],
    [0.17, repeat(fineOffset, 2)],
    [0.45, repeat(nexus, 4)],
    [0.84, repeat(ambient, 2, 6000)],
  ];
}

export function buildIsmSample() {
  let seed = 7;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const samples = Math.round(RATE * 0.96);
  const level = new Uint8Array(samples);
  for (const [at, runs] of schedule()) {
    let t = at * 1e6;
    for (const [on, us] of runs) {
      if (on) level.fill(1, Math.round((t * RATE) / 1e6), Math.round(((t + us) * RATE) / 1e6));
      t += us;
    }
  }
  const out = new Uint8Array(samples * 2);
  for (let i = 0; i < samples; i++) {
    // Carrier 12 kHz off centre, with noise, so the waveform looks like a receiver's.
    const phase = (2 * Math.PI * 12000 * i) / RATE;
    const a = level[i] ? 0.62 + (rnd() - 0.5) * 0.06 : 0;
    out[2 * i] = Math.round(127.5 + 127.5 * (a * Math.cos(phase) + (rnd() - 0.5) * 0.05));
    out[2 * i + 1] = Math.round(127.5 + 127.5 * (a * Math.sin(phase) + (rnd() - 0.5) * 0.05));
  }
  return out.buffer;
}
