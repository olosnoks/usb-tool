// Sample bus for the I2C & SPI Bus Explorer: invented register images so the
// address grid, register map, readouts and dump views can be explored without an
// adapter. Nothing here was read from a real chip; no serial numbers.
import { BOSCH_EXAMPLE } from '../../utils/sensorDrivers';

export const SAMPLE_ADDRESSES = [0x3c, 0x40, 0x48, 0x50, 0x68, 0x76];

const image = (fill = 0x00) => new Array(256).fill(fill);
const put = (img, at, bytes) => bytes.forEach((b, i) => { img[at + i] = b & 0xff; });
const be = (words) => words.flatMap((w) => [(w >> 8) & 0xff, w & 0xff]);
const ascii = (text) => Array.from(text, (c) => c.charCodeAt(0));

// MPU-6050 lying flat: +/-4 g range, small offsets.
const mpu = (ax, ay, az, t, gx) => be([ax, ay, az, t, gx, -12, 5]);
const mpuImage = image();
mpuImage[0x75] = 0x68;
mpuImage[0x6b] = 0x00;
mpuImage[0x1c] = 0x08;
put(mpuImage, 0x19, [0x07, 0x03]);
put(mpuImage, 0x3b, mpu(64, -40, 8192, -3920, 30));

// BME280 with the Bosch datasheet's worked calibration example.
const bmeImage = image();
bmeImage[0xd0] = 0x60;
BOSCH_EXAMPLE.calib.forEach((v, i) => put(bmeImage, 0x88 + i * 2, [v & 0xff, v >> 8]));
bmeImage[0xa1] = 75;
put(bmeImage, 0xe1, [0x6f, 0x01, 0x00, 0x13, 0x2a, 0x03, 0x1e]);
const { adcT, adcP } = BOSCH_EXAMPLE;
put(bmeImage, 0xf2, [0x01, 0x00, 0x25, 0x00, 0x00]);
put(bmeImage, 0xf7, [adcP >> 12, adcP >> 4, (adcP & 0xf) << 4, adcT >> 12, adcT >> 4, (adcT & 0xf) << 4, 0x6e, 0x40]);

export const SAMPLE_EEPROM = (() => {
  const img = image(0xff);
  put(img, 0x00, ascii('SAMPLE SENSOR BOARD\0'));
  put(img, 0x20, ascii('hw=rev-B;fw=1.4;\0'));
  put(img, 0x40, Array.from({ length: 32 }, (_, i) => i));
  put(img, 0xf0, [0xde, 0xad, 0xbe, 0xef]);
  return Uint8Array.from(img);
})();

const oledImage = image(0x00);
oledImage[0] = 0x43; // status byte: display on

// 16-bit register parts: register number -> word.
const WORDS = {
  0x40: { 0x00: 0x399f, 0x01: 1230, 0x02: (1250 << 3) | 2, 0x03: 0x0267, 0x04: 0x04cd, 0x05: 0x1000 },
  0x48: { 0x00: 13200, 0x01: 0x8583, 0x02: 0x8000, 0x03: 0x7fff }
};
const wordImage = (addr) => {
  const img = image();
  Object.entries(WORDS[addr]).forEach(([reg, w]) => put(img, Number(reg) * 2, be([w])));
  return img;
};

/** Register images, as a 256-byte read from register 0 shows them. */
export const SAMPLE_IMAGES = {
  0x3c: oledImage,
  0x40: wordImage(0x40),
  0x48: wordImage(0x48),
  0x50: Array.from(SAMPLE_EEPROM),
  0x68: mpuImage,
  0x76: bmeImage
};

/** A second snapshot of the registers that move, so change highlighting has something to show. */
const MOVING = {
  0x68: [[0x3b, mpu(96, -52, 8204, -3912, 41)]],
  0x76: [[0xf7, [adcP >> 12, (adcP >> 4) + 1, 0x30, adcT >> 12, adcT >> 4, 0x20, 0x6e, 0x52]]]
};

export function sampleImage(addr, snapshot = 0) {
  const img = [...SAMPLE_IMAGES[addr]];
  if (snapshot % 2) (MOVING[addr] || []).forEach(([at, bytes]) => put(img, at, bytes));
  return img;
}

/** A read-only stand-in bus with the { read, write } shape the sensor drivers use. */
export function createSampleBus() {
  let adsConfig = 0x8583; // remembers the ADS1115 channel choice only
  return {
    async read(addr, reg, n) {
      if (!SAMPLE_IMAGES[addr]) throw new Error(`No ACK from 0x${addr.toString(16)}`);
      if (addr === 0x48 && reg === 0x00) {
        const ch = (adsConfig >> 12) & 3;
        return be([[13200, 26400, 4000, 20000][ch]]).slice(0, n);
      }
      if (WORDS[addr]) return be([WORDS[addr][reg] ?? 0]).slice(0, n);
      return SAMPLE_IMAGES[addr].slice(reg, reg + n);
    },
    async write(addr, reg, values) {
      if (addr === 0x48 && reg === 0x01) adsConfig = (values[0] << 8) | values[1];
    }
  };
}

// --- SPI side ----------------------------------------------------------------

export const SAMPLE_JEDEC = 0xef4017; // a 64 Mbit part's public JEDEC ID
export const SAMPLE_STATUS = { sr1: 0x00, sr2: 0x02, sr3: 0x60 };
export const SAMPLE_SPI = { tx: [0x9f, 0x00, 0x00, 0x00], rx: [0xff, 0xef, 0x40, 0x17] };

/** The first 4 KB of an invented firmware image. */
export const SAMPLE_FLASH = (() => {
  const img = new Uint8Array(4096).fill(0xff);
  img.set([0xe9, 0x03, 0x02, 0x40, 0x10, 0x00, 0x00, 0x00], 0);
  img.set(ascii('SAMPLE FIRMWARE IMAGE  build=demo\0'), 0x20);
  for (let i = 0x100; i < 0x400; i++) img[i] = (i * 37 + (i >> 3)) & 0xff;
  img.set(ascii('ssid=sample-net\0mode=station\0'), 0x400);
  return img;
})();

export const SAMPLE_LOG = [
  { bus: 'I2C', op: 'SCAN', target: '08-77', note: 'ACK: 0x3C 0x40 0x48 0x50 0x68 0x76' },
  { bus: 'I2C', op: 'READ', target: '0x68 @75', tx: [0x75], rx: [0x68] },
  { bus: 'I2C', op: 'READ', target: '0x76 @D0', tx: [0xd0], rx: [0x60] },
  { bus: 'SPI', op: 'XFER', target: 'CS', tx: SAMPLE_SPI.tx, rx: SAMPLE_SPI.rx }
].map((e, i) => ({ at: Date.UTC(2026, 0, 1, 12, 0, i), ok: true, tx: [], rx: [], ...e }));
