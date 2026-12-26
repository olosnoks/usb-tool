// Static sample device for the USB Explorer's "Sample device" mode. Nothing here
// was read from hardware: it is a made-up composite device (CDC serial + HID +
// vendor bulk + DFU runtime) on the pid.codes test ID 1209:0001, written as raw
// descriptor bytes so it goes through the same parsers as a real device.
import { parseDeviceDescriptor, parseConfigDescriptor, parseBos, WEBUSB_UUID } from '../../utils/usbDescriptors';

const d = (type, ...body) => [body.length + 2, type, ...body];
const w = (n) => [n & 0xff, (n >> 8) & 0xff];
const uuid = (s) => {
  const h = s.replace(/-/g, '').match(/../g).map((x) => parseInt(x, 16));
  return [...h.slice(0, 4).reverse(), ...h.slice(4, 6).reverse(), ...h.slice(6, 8).reverse(), ...h.slice(8)];
};
const iface = (n, neps, c, s, p, str = 0) => d(0x04, n, 0, neps, c, s, p, str);
const ep = (addr, attrs, mps, interval) => d(0x05, addr, attrs, ...w(mps), interval);
const cs = (...body) => d(0x24, ...body);

const DEVICE = [18, 1, ...w(0x0210), 0xef, 0x02, 0x01, 64, ...w(0x1209), ...w(0x0001), ...w(0x0100), 1, 2, 3, 1];

const body = [
  d(0x0b, 0, 2, 0x02, 0x02, 0x01, 4),
  iface(0, 1, 0x02, 0x02, 0x01, 4),
  cs(0x00, ...w(0x0120)), cs(0x01, 0x00, 1), cs(0x02, 0x02), cs(0x06, 0, 1),
  ep(0x83, 0x03, 8, 10),
  iface(1, 2, 0x0a, 0x00, 0x00),
  ep(0x01, 0x02, 64, 0), ep(0x81, 0x02, 64, 0),
  iface(2, 1, 0x03, 0x00, 0x00, 5),
  d(0x21, ...w(0x0111), 0, 1, 0x22, ...w(34)),
  ep(0x84, 0x03, 64, 1),
  iface(3, 2, 0xff, 0x00, 0x00, 6),
  ep(0x02, 0x02, 64, 0), ep(0x82, 0x02, 64, 0),
  iface(4, 0, 0xfe, 0x01, 0x01, 7),
  d(0x21, 0x0b, ...w(255), ...w(4096), ...w(0x0110))
].flat();
const CONFIG = [9, 2, ...w(9 + body.length), 5, 1, 0, 0x80, 100, ...body];

const caps = [
  d(0x10, 0x02, 0x02, 0, 0, 0),
  d(0x10, 0x05, 0, ...uuid(WEBUSB_UUID), ...w(0x0100), 0x21, 0)
];
const BOS = [5, 0x0f, ...w(5 + caps.flat().length), caps.length, ...caps.flat()];

export const SAMPLE_STRINGS = {
  1: 'Sample Devices', 2: 'Sample Composite Board', 3: 'SAMPLE0001', 4: 'Sample CDC Serial',
  5: 'Sample HID', 6: 'Sample Vendor Pipe', 7: 'Sample DFU Runtime'
};

/** The sample as fetchRawDescriptors() would return it. */
export function sampleRaw() {
  const deviceBytes = Uint8Array.from(DEVICE);
  const config = Uint8Array.from(CONFIG);
  const bos = Uint8Array.from(BOS);
  return {
    device: parseDeviceDescriptor(deviceBytes),
    deviceBytes,
    qualifier: null,
    configs: [{ index: 0, bytes: config, parsed: parseConfigDescriptor(config) }],
    bos: { bytes: bos, parsed: parseBos(bos) },
    strings: { 0x0409: SAMPLE_STRINGS },
    langIds: [0x0409],
    notes: []
  };
}

/** Static console rows shown in the raw console while the sample is on. */
export const SAMPLE_TRAFFIC = [
  { id: 's4', time: '00:00.412', dir: 'IN', ep: '0x81', len: 6, hex: '0D 0A 4F 4B 0D 0A', ascii: '..OK..' },
  { id: 's3', time: '00:00.405', dir: 'OUT', ep: '0x01', len: 4, hex: '41 54 0D 0A', ascii: 'AT..' },
  { id: 's2', time: '00:00.131', dir: 'IN', ep: '0x81', len: 14, hex: '72 65 61 64 79 20 76 31 2E 30 2E 30 0D 0A', ascii: 'ready v1.0.0..' },
  { id: 's1', time: '00:00.118', dir: 'IN', ep: '0x81', len: 12, hex: '62 6F 6F 74 20 73 61 6D 70 6C 65 0A', ascii: 'boot sample.' }
];
