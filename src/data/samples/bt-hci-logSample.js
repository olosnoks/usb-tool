/**
 * Labelled example capture for the Bluetooth HCI log viewer. Entirely invented:
 * no device produced it. Addresses come from the documentation MAC block
 * 00:00:5E:00:53:xx and every "key" is a counting pattern.
 */
import { buildBtsnoopFile } from '../../utils/btsnoop.js';

export const SAMPLE_LABEL = 'Built-in example (synthetic, invented session, not captured from a device)';
export const SAMPLE_SENSOR = '00:00:5E:00:53:01';
export const SAMPLE_TAG = '00:00:5E:00:53:02';
export const SAMPLE_BEACON = '00:00:5E:00:53:03';
export const SAMPLE_HEADSET = '00:00:5E:00:53:04';
/** The invented long term key, so tests can prove it never leaves the viewer. */
export const SAMPLE_LTK = Array.from({ length: 16 }, (_, i) => 0xa0 + i);

const le16 = (n) => [n & 0xff, (n >> 8) & 0xff];
const addr = (s) => s.split(':').reverse().map((x) => parseInt(x, 16));
const text = (s) => Array.from(s, (c) => c.charCodeAt(0));
const seq = (from, n = 16) => Array.from({ length: n }, (_, i) => (from + i) & 0xff);
const cmd = (op, p = []) => [0x01, ...le16(op), p.length, ...p];
const evt = (code, p) => [0x04, code, p.length, ...p];
const meta = (sub, p) => evt(0x3e, [sub, ...p]);
const complete = (op, p = []) => evt(0x0e, [0x01, ...le16(op), 0x00, ...p]);
const status = (op) => evt(0x0f, [0x00, 0x01, ...le16(op)]);
const l2 = (cid, p) => [...le16(p.length), ...le16(cid), ...p];
const aclRaw = (handle, pb, data) => [0x02, ...le16(handle | (pb << 12)), ...le16(data.length), ...data];
const HANDLE = 0x40;
const out = (cid, p) => ['sent', aclRaw(HANDLE, 0, l2(cid, p))];
const inn = (cid, p) => ['received', aclRaw(HANDLE, 2, l2(cid, p))];
const att = { out: (p) => out(0x0004, p), in: (p) => inn(0x0004, p) };
const smp = { out: (p) => out(0x0006, p), in: (p) => inn(0x0006, p) };
const tx = (h4) => ['sent', h4];
const rx = (h4) => ['received', h4];

const ad = (type, data) => [data.length + 1, type, ...data];
const legacy = (evType, address, data, rssi) => meta(0x02, [0x01, evType, 0x00, ...addr(address), data.length, ...data, rssi & 0xff]);
const extended = (address, data, rssi) => meta(0x0d, [
  0x01, 0x01, 0x00, 0x01, ...addr(address), 0x01, 0x02, 0x00, 0x7f, rssi & 0xff, 0x00, 0x00, 0x00, ...addr('00:00:00:00:00:00'), data.length, ...data,
]);

export function buildSampleCapture() {
  const sensorAd = [...ad(0x01, [0x06]), ...ad(0x09, text('Example Sensor')), ...ad(0x03, [...le16(0x180d), ...le16(0x180f)])];
  const tagAd = [...ad(0x01, [0x04]), ...ad(0xff, [0x59, 0x00, 0x01, 0x02, 0x03, 0x04]), ...ad(0x0a, [0xf8])];
  // Read By Group Type response with three services, split over two ACL fragments.
  const services = l2(0x0004, [0x11, 0x06,
    ...le16(0x0001), ...le16(0x0007), ...le16(0x1800),
    ...le16(0x0008), ...le16(0x000c), ...le16(0x180f),
    ...le16(0x0010), ...le16(0x0016), ...le16(0x180d),
  ]);
  const chr = (decl, props, value, uuid) => [...le16(decl), props, ...le16(value), ...le16(uuid)];
  const list = [
    // Controller setup
    tx(cmd(0x0c03)),
    rx(complete(0x0c03)),
    tx(cmd(0x1009)),
    rx(complete(0x1009, addr('00:00:5E:00:53:F0'))),
    tx(cmd(0x0c01, [0xff, 0xff, 0xff, 0xff, 0xff, 0x1f, 0x00, 0x00])),
    rx(complete(0x0c01)),
    tx(cmd(0x200b, [0x01, 0x60, 0x00, 0x30, 0x00, 0x00, 0x00])),
    rx(complete(0x200b)),
    tx(cmd(0x200c, [0x01, 0x00])),
    rx(complete(0x200c)),
    // Scanning
    rx(legacy(0x00, SAMPLE_SENSOR, sensorAd, -58)),
    rx(legacy(0x00, SAMPLE_TAG, tagAd, -74)),
    rx(legacy(0x04, SAMPLE_SENSOR, ad(0x0a, [0x04]), -57)),
    rx(extended(SAMPLE_BEACON, [...ad(0x09, text('Example Beacon')), ...ad(0x16, [...le16(0x180f), 0x61])], -81)),
    rx(legacy(0x00, SAMPLE_TAG, tagAd, -69)),
    rx(legacy(0x00, SAMPLE_SENSOR, sensorAd, -52)),
    tx(cmd(0x200c, [0x00, 0x00])),
    rx(complete(0x200c)),
    // Connection
    tx(cmd(0x200d, [0x60, 0x00, 0x30, 0x00, 0x00, 0x00, ...addr(SAMPLE_SENSOR), 0x00, 0x18, 0x00, 0x28, 0x00, 0x00, 0x00, 0xc8, 0x00, 0x00, 0x00, 0x00, 0x00])),
    rx(status(0x200d)),
    rx(meta(0x01, [0x00, ...le16(HANDLE), 0x00, 0x00, ...addr(SAMPLE_SENSOR), 0x18, 0x00, 0x00, 0x00, 0xc8, 0x00, 0x00])),
    att.out([0x02, ...le16(517)]),
    att.in([0x03, ...le16(247)]),
    // Discovery
    att.out([0x10, 0x01, 0x00, 0xff, 0xff, 0x00, 0x28]),
    rx(aclRaw(HANDLE, 2, services.slice(0, 14))),
    rx(aclRaw(HANDLE, 1, services.slice(14))),
    att.out([0x10, 0x17, 0x00, 0xff, 0xff, 0x00, 0x28]),
    att.in([0x01, 0x10, ...le16(0x0017), 0x0a]),
    att.out([0x08, 0x01, 0x00, 0x07, 0x00, 0x03, 0x28]),
    att.in([0x09, 0x07, ...chr(0x0002, 0x02, 0x0003, 0x2a00), ...chr(0x0004, 0x02, 0x0005, 0x2a01)]),
    att.out([0x08, 0x08, 0x00, 0x0c, 0x00, 0x03, 0x28]),
    att.in([0x09, 0x07, ...chr(0x0009, 0x12, 0x000a, 0x2a19)]),
    att.out([0x08, 0x10, 0x00, 0x16, 0x00, 0x03, 0x28]),
    att.in([0x09, 0x07, ...chr(0x0011, 0x10, 0x0012, 0x2a37), ...chr(0x0014, 0x08, 0x0015, 0x2a29)]),
    att.out([0x04, 0x0b, 0x00, 0x0c, 0x00]),
    att.in([0x05, 0x01, ...le16(0x000b), ...le16(0x2902), ...le16(0x000c), ...le16(0x2901)]),
    // Reads; one is refused until the link is encrypted
    att.out([0x0a, 0x03, 0x00]),
    att.in([0x0b, ...text('Example Sensor')]),
    att.out([0x0a, 0x15, 0x00]),
    att.in([0x01, 0x0a, ...le16(0x0015), 0x0f]),
    // Pairing and key distribution (all values invented)
    smp.out([0x01, 0x03, 0x00, 0x09, 0x10, 0x03, 0x03]),
    smp.in([0x02, 0x03, 0x00, 0x09, 0x10, 0x02, 0x03]),
    smp.out([0x03, ...seq(0x10)]),
    smp.in([0x03, ...seq(0x20)]),
    smp.out([0x04, ...seq(0x30)]),
    smp.in([0x04, ...seq(0x40)]),
    tx(cmd(0x2019, [...le16(HANDLE), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...seq(0x50)])),
    rx(status(0x2019)),
    rx(evt(0x08, [0x00, ...le16(HANDLE), 0x01])),
    smp.in([0x06, ...SAMPLE_LTK]),
    smp.in([0x07, ...le16(0x1234), ...seq(0x60, 8)]),
    smp.in([0x08, ...seq(0x70)]),
    smp.in([0x09, 0x00, ...addr(SAMPLE_SENSOR)]),
    // Encrypted session in use
    att.out([0x0a, 0x15, 0x00]),
    att.in([0x0b, ...text('Example Works')]),
    att.out([0x12, 0x0b, 0x00, 0x01, 0x00]),
    att.in([0x13]),
    att.out([0x12, 0x13, 0x00, 0x01, 0x00]),
    att.in([0x13]),
    att.in([0x1b, 0x0a, 0x00, 0x5a]),
    att.in([0x1b, 0x12, 0x00, 0x00, 0x48]),
    rx(evt(0x13, [0x01, ...le16(HANDLE), 0x04, 0x00])),
    att.in([0x1b, 0x12, 0x00, 0x00, 0x4a]),
    tx(cmd(0x2013, [...le16(HANDLE), 0x50, 0x00, 0x50, 0x00, 0x04, 0x00, 0x58, 0x02, 0x00, 0x00, 0x00, 0x00])),
    rx(status(0x2013)),
    rx(meta(0x03, [0x00, ...le16(HANDLE), 0x50, 0x00, 0x04, 0x00, 0x58, 0x02])),
    att.in([0x1b, 0x12, 0x00, 0x00, 0x49]),
    att.in([0x1b, 0x0a, 0x00, 0x59]),
    tx(cmd(0x0406, [...le16(HANDLE), 0x13])),
    rx(status(0x0406)),
    rx(evt(0x05, [0x00, ...le16(HANDLE), 0x16])),
    // A classic (BR/EDR) link with a new link key
    tx(cmd(0x0405, [...addr(SAMPLE_HEADSET), 0x18, 0xcc, 0x01, 0x00, 0x00, 0x00, 0x01])),
    rx(status(0x0405)),
    rx(evt(0x03, [0x00, ...le16(0x0b), ...addr(SAMPLE_HEADSET), 0x01, 0x00])),
    rx(evt(0x17, addr(SAMPLE_HEADSET))),
    tx(cmd(0x040c, addr(SAMPLE_HEADSET))),
    rx(evt(0x33, [...addr(SAMPLE_HEADSET), 0x40, 0xe2, 0x01, 0x00])),
    rx(evt(0x18, [...addr(SAMPLE_HEADSET), ...seq(0xc0), 0x05])),
    ['sent', aclRaw(0x0b, 0, l2(0x0001, [0x02, 0x01, 0x04, 0x00, 0x01, 0x00, 0x40, 0x00]))],
    ['received', aclRaw(0x0b, 2, l2(0x0001, [0x03, 0x01, 0x08, 0x00, 0x40, 0x00, 0x40, 0x00, 0x00, 0x00, 0x00, 0x00]))],
  ];
  // Uneven, repeatable spacing so the time and delta columns read like a real session.
  let us = 1_767_000_000_000_000n;
  return buildBtsnoopFile(list.map(([direction, h4], i) => {
    us += BigInt(1200 + ((i * 7919) % 23000) + (i === 10 || i === 18 ? 180000 : 0));
    return { direction, h4, unixUs: us };
  }));
}
