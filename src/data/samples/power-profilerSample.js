/**
 * Sample capture for the Power Profiler: an invented battery sensor node, computed
 * deterministically. Nothing here came from a PPK2 or from any real board.
 *
 * Once a second the node wakes, reads a sensor, sends three radio bursts and sleeps.
 * D0 = awake, D1 = sensor bus active, D2 = radio transmit, D3 = 100 Hz tick while awake.
 */
import { SampleRing, SAMPLE_RATE_HZ } from '../../utils/ppk2';

export const SAMPLE_SECONDS = 8;
export const SAMPLE_VOLTAGE_MV = 3000;

/** Current in µA and digital byte at `ms` milliseconds into one 1000 ms cycle. */
function node(ms) {
  if (ms < 200 || ms >= 262) return [3.2, 0];
  const t = ms - 200;
  let uA = 620;
  let bits = 0x01;
  if (Math.floor(t / 5) % 2) bits |= 0x08;
  if (t < 2) uA = 4200 - t * 1500; // regulator and crystal start-up
  else if (t >= 8 && t < 26) { uA = 1450; if (Math.floor(t / 0.4) % 3) bits |= 0x02; }
  else if ((t >= 32 && t < 35) || (t >= 40 && t < 43) || (t >= 48 && t < 51)) { uA = 8600; bits |= 0x04; }
  else if ((t >= 35 && t < 37) || (t >= 43 && t < 45) || (t >= 51 && t < 53)) uA = 6100; // receive
  return [uA, bits];
}

export function createSampleCapture(seconds = SAMPLE_SECONDS) {
  const total = Math.round(seconds * SAMPLE_RATE_HZ);
  const ring = new SampleRing(total);
  const chunk = 10000;
  const uA = new Float32Array(chunk);
  const bits = new Uint8Array(chunk);
  let seed = 12345;
  for (let start = 0; start < total; start += chunk) {
    const n = Math.min(chunk, total - start);
    for (let k = 0; k < n; k++) {
      const s = start + k;
      const [level, d] = node((s % SAMPLE_RATE_HZ) / (SAMPLE_RATE_HZ / 1000));
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const noise = (seed / 4294967296 - 0.5) * 2;
      uA[k] = Math.max(0, level * (1 + noise * 0.06) + noise * 0.4);
      bits[k] = d;
    }
    ring.push(uA.subarray(0, n), bits.subarray(0, n));
  }
  return ring;
}
