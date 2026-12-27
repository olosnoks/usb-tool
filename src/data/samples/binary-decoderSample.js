/**
 * Made-up example payloads for the Binary Payload Decoder's "Load example" buttons.
 * Hosts and names are invented; nothing here was captured from a device.
 */
import { toHex } from '../../utils/binaryDecoder/bytes.js';
import { encodeCbor } from '../../utils/binaryDecoder/cbor.js';
import { encodeMsgpack } from '../../utils/binaryDecoder/msgpack.js';
import { cobsEncode } from '../../utils/binaryDecoder/framing.js';

const spaced = (bytes) => toHex(bytes, ' ');

// 1: 150 · 2: "sensor-A1" · 3: {float 21.5, int64 -4, "degC"} · 4: packed · 5: double · 6: bytes · 7: bool
const PROTOBUF_HEX = '08 96 01 12 09 73 65 6e 73 6f 72 2d 41 31 1a 16 0d 00 00 ac 41 10 fc ff ff ff ff ff ff ff ff 01 '
  + '1a 04 64 65 67 43 22 06 03 8e 02 9e a7 05 29 00 00 00 00 00 c0 49 40 32 04 de ad be ef 38 01';

const reading = (seq, temp) => {
  // {1: seq, 2: "imu", 3: temp}
  const out = [0x08, seq, 0x12, 0x03, 0x69, 0x6d, 0x75, 0x18, temp];
  return Uint8Array.from(out);
};

const cobsStream = () => {
  const out = [];
  for (const [seq, temp] of [[1, 21], [2, 0], [3, 23]]) out.push(...cobsEncode(reading(seq, temp)), 0);
  return Uint8Array.from(out);
};

export const EXAMPLES = [
  { id: 'protobuf', label: 'Protobuf', format: 'protobuf', text: PROTOBUF_HEX },
  {
    id: 'cbor',
    label: 'CBOR',
    format: 'cbor',
    text: spaced(encodeCbor({
      device: 'demo-node-7', at: { $tag: 1, $value: 1798280000 }, temp: 21.5, ok: true, samples: [1, -2, 300], id: { $hex: 'deadbeef' },
    })),
  },
  {
    id: 'msgpack',
    label: 'MessagePack',
    format: 'msgpack',
    text: spaced(encodeMsgpack({
      cmd: 'status', seq: 42, host: 'node.example.com', tags: ['lab', 'demo'], blob: { $hex: '00ff10' }, when: { $ext: -1, $hex: '6b2f3d40' },
    })),
  },
  {
    id: 'bson',
    label: 'BSON',
    format: 'bson',
    text: '3b 00 00 00 02 6e 61 6d 65 00 05 00 00 00 64 65 6d 6f 00 10 63 6f 75 6e 74 00 03 00 00 00 '
      + '03 6d 65 74 61 00 16 00 00 00 08 6f 6b 00 01 09 61 74 00 00 93 b2 b1 a2 01 00 00 00 00',
  },
  { id: 'cobs', label: 'COBS stream', format: 'protobuf', framing: 'cobs', text: spaced(cobsStream()) },
  { id: 'slip', label: 'SLIP frame', framing: 'slip', text: 'c0 01 db dc db dd 02 c0' },
];

export const ENCODE_EXAMPLE = '{\n  "sensor": "imu",\n  "temp": 21.5,\n  "ok": true,\n  "samples": [1, -2, 300],\n  "raw": { "$hex": "deadbeef" }\n}';

/** The worked example from the COBS/R description. */
export const FRAMING_EXAMPLE = '2f a2 00 92 73 26';
