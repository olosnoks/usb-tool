/**
 * Sample exchange for the serial tap: a made-up host MCU (port A) talking to a
 * made-up cellular modem (port B). Invented and static; no real device or serial
 * numbers. Each row is [milliseconds after the previous chunk, direction, text or bytes].
 */
import { AB, BA } from '../../utils/serialBridge';

const ROWS = [
  [0, AB, 'AT\r\n'],
  [14, BA, '\r\nOK\r\n'],
  [250, AB, 'ATE0\r\n'],
  [11, BA, 'ATE0\r\r\n'],
  [3, BA, 'OK\r\n'],
  [240, AB, 'AT+CGMM\r\n'],
  [22, BA, '\r\nSAMPLE-MODEM\r\n'],
  [4, BA, '\r\nOK\r\n'],
  [260, AB, 'AT+CSQ\r\n'],
  [19, BA, '\r\n+CSQ: 21,0\r\n'],
  [3, BA, '\r\nOK\r\n'],
  [250, AB, 'AT+CREG?\r\n'],
  [31, BA, '\r\n+CREG: 0,1\r\n\r\nOK\r\n'],
  [400, AB, 'AT+CIPSTART="TCP","example.com",80\r\n'],
  [27, BA, '\r\nOK\r\n'],
  [610, BA, '\r\nCONNECT OK\r\n'],
  [180, AB, 'AT+CIPSEND=6\r\n'],
  [24, BA, '\r\n> '],
  [90, AB, [0x02, 0x10, 0x00, 0x2A, 0x7F]],
  [2, AB, [0x03]],
  [145, BA, '\r\nSEND OK\r\n'],
  [520, AB, 'AT+CIPCLOSE\r\n'],
  [38, BA, '\r\nCLOSE OK\r\n']
];

// A fixed afternoon, so screenshots and tests always read the same.
const START = new Date(2025, 0, 15, 14, 30, 5, 120).getTime();

const enc = new TextEncoder();
let clock = START;
export const BRIDGE_SAMPLE_ENTRIES = ROWS.map(([gap, dir, data], i) => {
  clock += gap;
  return {
    id: `sample-${i + 1}`, t: clock, dir,
    bytes: typeof data === 'string' ? enc.encode(data) : Uint8Array.from(data),
    sent: null, flag: null
  };
});

export const BRIDGE_SAMPLE_PORTS = {
  A: { id: 'sample-a', name: 'Sample host MCU', baudRate: 115200, serialConfig: { dataBits: 8, parity: 'none', stopBits: 1 } },
  B: { id: 'sample-b', name: 'Sample modem', baudRate: 115200, serialConfig: { dataBits: 8, parity: 'none', stopBits: 1 } }
};
