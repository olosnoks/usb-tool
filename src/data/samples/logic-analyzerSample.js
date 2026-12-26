// Sample capture for the Logic Analyzer: invented, deterministic I2C and UART
// traffic drawn into an 8-channel buffer, so zoom, cursors, search and the
// decoders can be explored without hardware. Nothing here was captured from a
// real board.
//
// D0 SCL / D1 SDA: an OLED, a BMx280 sensor, an EEPROM and one address that does
// not answer. D2 TX: a boot line and one NMEA sentence at 115200 baud. D3 IRQ:
// three pulses and one single-sample glitch. D4 PWM: 10 kHz, 30 % duty.
import { SignalWriter, synthI2c, synthUart } from '../../utils/logicSynth';

export const SAMPLE_RATE = 4_000_000;
export const SAMPLE_COUNT = 32000; // 8 ms
export const SAMPLE_GLITCH_AT = 4200; // the single-sample spike on D3
export const SAMPLE_NAMES = ['SCL', 'SDA', 'TX', 'IRQ', 'PWM', 'D5', 'D6', 'D7'];

const BODY = 'GPGLL,4916.45,N,12311.12,W,225444,A';
const checksum = [...BODY].reduce((sum, c) => sum ^ c.charCodeAt(0), 0).toString(16).toUpperCase().padStart(2, '0');
export const SAMPLE_UART_TEXT = `BOOT OK\r\n$${BODY}*${checksum}\r\n`;

export const SAMPLE_I2C = [
  { addr: 0x3c, data: [0x00, 0xaf] },
  { addr: 0x76, data: [0xd0] },
  { addr: 0x76, read: true, data: [0x60], nack: 0 },
  { addr: 0x50, data: [0x10, 0x48, 0x49] },
  { addr: 0x51, addrNack: true },
  { addr: 0x76, data: [0xf4, 0x27] },
  { addr: 0x50, data: [0x10] },
  { addr: 0x50, read: true, data: [0x48, 0x49], nack: 1 },
  { addr: 0x3c, data: [0x40, 0xff, 0x81, 0x81, 0xff] }
];

export function buildLogicSample() {
  const samples = new Uint8Array(SAMPLE_COUNT);
  const writer = (idle) => new SignalWriter(samples, SAMPLE_RATE, idle);
  synthI2c(writer({ 0: 1, 1: 1 }).at(60), 0, 1, SAMPLE_I2C);
  synthUart(writer({ 2: 1 }).at(120), 2, [...new TextEncoder().encode(SAMPLE_UART_TEXT)]);
  const irq = writer({ 3: 0 });
  for (const us of [400, 2600, 5200]) irq.at(us).hold({ 3: 1 }, 40).hold({ 3: 0 }, 1);
  samples[SAMPLE_GLITCH_AT] |= 1 << 3;
  const pwm = writer({ 4: 0 });
  for (let us = 0; us < 8000; us += 100) pwm.at(us).hold({ 4: 1 }, 30).hold({ 4: 0 }, 70);
  return {
    samples,
    sampleRate: SAMPLE_RATE,
    channelCount: 8,
    names: [...SAMPLE_NAMES],
    decoders: [
      { id: 'i2c', stackId: 'i2c-registers' },
      { id: 'uart', stackId: 'nmea' }
    ]
  };
}
