// Sample peripheral for the BLE explorer. Made-up device, static values and a
// canned notification history; nothing here comes from real hardware.
import {
  canonicalUuid, describeUuid, characteristicCapabilities, parseCharacteristicValue,
  parseDescriptorValue, GATT_DESCRIPTOR_NAMES
} from '../../utils/bleDriver';
import { numericValue } from '../../utils/bleExport';

export const SAMPLE_BLE_DEVICE = { name: 'Demo Sensor Tag', id: 'sample-device' };
export const SAMPLE_BLE_RSSI = { rssi: -58, txPower: 4 };
const BASE = new Date(2026, 0, 15, 10, 30, 0).getTime();

const text = (s) => Array.from(new TextEncoder().encode(s));
const CCCD_ON = [1, 0];

// [characteristic, properties, bytes, descriptors]
const SERVICES = [
  [0x1800, [
    [0x2a00, ['read'], text('Demo Sensor Tag')],
    [0x2a01, ['read'], [0x40, 0x03]]
  ]],
  [0x180a, [
    [0x2a29, ['read'], text('Example Labs')],
    [0x2a24, ['read'], text('TAG-1 (sample)')],
    [0x2a26, ['read'], text('1.0.0')]
  ]],
  [0x180f, [
    [0x2a19, ['read', 'notify'], [87], [[0x2902, CCCD_ON], [0x2901, text('Coin cell')]]]
  ]],
  [0x180d, [
    [0x2a37, ['notify'], null, [[0x2902, CCCD_ON]]],
    [0x2a38, ['read'], [1]]
  ]],
  [0x1802, [
    [0x2a06, ['writeWithoutResponse'], null]
  ]]
];

/** { device, tree, values, history } in the same shapes a live connection produces. */
export function buildBleSample() {
  const values = {};
  const tree = SERVICES.map(([sid, chars]) => {
    const uuid = canonicalUuid(sid);
    const info = describeUuid(uuid, 'service');
    return {
      uuid,
      name: info.name,
      short: info.short,
      assigned: info.assigned,
      characteristics: chars.map(([cid, props, bytes, descriptors = []]) => {
        const cu = canonicalUuid(cid);
        const c = describeUuid(cu);
        if (bytes) values[cu] = { ...parseCharacteristicValue(cu, Uint8Array.from(bytes)), ts: BASE };
        return {
          uuid: cu,
          name: c.name,
          short: c.short,
          assigned: c.assigned,
          properties: characteristicCapabilities(Object.fromEntries(props.map((p) => [p, true]))),
          descriptors: descriptors.map(([did, dbytes]) => {
            const du = canonicalUuid(did);
            values[`${cu}/${du}`] = { ...parseDescriptorValue(du, Uint8Array.from(dbytes)), ts: BASE };
            return { uuid: du, short: did, name: GATT_DESCRIPTOR_NAMES[did] };
          })
        };
      })
    };
  });

  const history = {};
  const push = (cid, ts, bytes) => {
    const cu = canonicalUuid(cid);
    const parsed = parseCharacteristicValue(cu, Uint8Array.from(bytes));
    (history[cu] ||= []).push({
      ts,
      characteristic: cu,
      name: describeUuid(cu).name,
      hex: parsed.hex,
      decoded: parsed.decoded ? `${parsed.decoded.label}: ${parsed.decoded.text}` : '',
      numeric: numericValue(parsed)
    });
    values[cu] = { ...parsed, ts };
  };
  for (let i = 0; i < 60; i += 1) {
    const bpm = Math.round(72 + 9 * Math.sin(i / 6) + 3 * Math.sin(i / 1.7));
    push(0x2a37, BASE + i * 1000, [0x00, bpm]);
  }
  [89, 88, 88, 87].forEach((pct, i) => push(0x2a19, BASE + i * 15000 + 500, [pct]));

  return { device: SAMPLE_BLE_DEVICE, tree, values, history };
}
