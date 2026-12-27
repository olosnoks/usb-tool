// Sample device for the RNode & LoRa tool: invented KISS frames, replayed through the same
// decoder and state code as a real modem. Nothing here comes from hardware.

import { CMD, DETECT_RESP, ROM, PROVISIONED_BYTE, RSSI_OFFSET, u32be } from '../../utils/rnodeLora.js';
import { applyFrame, emptySession } from '../../utils/rnodeLoraSession.js';
import { md5Hex } from '../../utils/md5.js';

export const SAMPLE_SETTINGS = { freqMhz: '867.200', bwHz: 125000, sf: 8, cr: 5, txPower: 7 };

export function sampleRom() {
  const rom = new Uint8Array(256);
  rom[ROM.PRODUCT] = 0xf0; // Homebrew
  rom[ROM.MODEL] = 0xff;
  rom[ROM.HW_REV] = 0x01;
  rom.set([0x00, 0x00, 0x00, 0x01], ROM.SERIAL);
  rom.set([0x65, 0x00, 0x00, 0x00], ROM.MADE);
  rom.set(md5Hex(rom.slice(0, 11)).match(/../g).map((h) => parseInt(h, 16)), ROM.CHKSUM);
  rom.fill(0x5a, ROM.SIGNATURE, ROM.SIGNATURE + 128); // placeholder, not a real signature
  rom[ROM.INFO_LOCK] = PROVISIONED_BYTE;
  rom[ROM.CONF_SF] = 8;
  rom[ROM.CONF_CR] = 5;
  rom[ROM.CONF_TXP] = 7;
  rom.set(u32be(125000), ROM.CONF_BW);
  rom.set(u32be(867200000), ROM.CONF_FREQ);
  rom[ROM.CONF_OK] = PROVISIONED_BYTE;
  return rom;
}

const text = (s) => new TextEncoder().encode(s);
const frame = (cmd, payload) => ({ cmd, payload: Uint8Array.from(payload) });
const PAYLOADS = [
  'SAMPLE node-a temp=21.4C hum=48%',
  'SAMPLE node-b batt=3.91V',
  'SAMPLE node-a temp=21.5C hum=47%',
  'SAMPLE gateway beacon example',
  'SAMPLE node-c door=closed seq=0042',
];

/** [time, frame] pairs in the order a modem would send them. */
export function sampleFrames() {
  const out = [
    ['10:00:00', frame(CMD.DETECT, [DETECT_RESP])],
    ['10:00:00', frame(CMD.FW_VERSION, [1, 80])],
    ['10:00:00', frame(CMD.PLATFORM, [0x80])],
    ['10:00:00', frame(CMD.MCU, [0x81])],
    ['10:00:00', frame(CMD.BOARD, [0x3f])],
    ['10:00:01', frame(CMD.ROM_READ, sampleRom())],
    ['10:00:02', frame(CMD.FREQUENCY, u32be(867200000))],
    ['10:00:02', frame(CMD.BANDWIDTH, u32be(125000))],
    ['10:00:02', frame(CMD.TXPOWER, [7])],
    ['10:00:02', frame(CMD.SF, [8])],
    ['10:00:02', frame(CMD.CR, [5])],
    ['10:00:03', frame(CMD.RADIO_STATE, [1])],
  ];
  for (let i = 0; i < 24; i += 1) {
    const t = `10:0${Math.floor(i / 6)}:${String(10 + (i % 6) * 8).padStart(2, '0')}`;
    const rssi = Math.round(-92 + 11 * Math.sin(i / 3) + (i % 5) - 2);
    const snr = Math.round((5 + 4 * Math.sin(i / 3) + ((i % 3) - 1)) * 4);
    const body = i % 7 === 6
      ? Array.from({ length: 48 }, (_, k) => (k * 37 + i * 11) & 0xff) // opaque binary
      : text(`${PAYLOADS[i % PAYLOADS.length]} #${i + 1}`);
    out.push([t, frame(CMD.STAT_RSSI, [rssi + RSSI_OFFSET])]);
    out.push([t, frame(CMD.STAT_SNR, [snr & 0xff])]);
    out.push([t, frame(CMD.DATA, body)]);
  }
  out.push(['10:04:00', frame(CMD.STAT_RX, u32be(24))]);
  out.push(['10:04:00', frame(CMD.STAT_TX, u32be(0))]);
  // airtime 0.00 / 0.00 %, channel load 2.35 / 1.12 %, current -104 dBm, noise floor -108 dBm, no interference
  out.push(['10:04:00', frame(CMD.STAT_CHTM, [0, 0, 0, 0, 0x00, 0xeb, 0x00, 0x70, RSSI_OFFSET - 104, RSSI_OFFSET - 108, 0xff])]);
  return out;
}

export function sampleSession() {
  return sampleFrames().reduce((state, [t, f]) => applyFrame(state, f, t).state, emptySession());
}
