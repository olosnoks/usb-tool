import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import BinaryDecoderWorkbench from '../src/components/tools/BinaryDecoderWorkbench.jsx';
import { EXAMPLES, ENCODE_EXAMPLE, FRAMING_EXAMPLE } from '../src/data/samples/binary-decoderSample.js';
import {
  decodeAs, detectFormats, encodeJson, parseHex, resolveInput, splitFrames, toHex, hdlcSplit,
} from '../src/utils/binaryDecoder.js';
import { findPathAt, nodeAt, ancestorsOf, visibleRows, expandAll, headerLength, describeNode } from '../src/utils/binaryDecoder/tree.js';

const html = (props) => renderToString(<BinaryDecoderWorkbench {...props} />).replace(/<!-- -->/g, '');
const example = (id) => EXAMPLES.find((x) => x.id === id);
const bytesOf = (id) => parseHex(example(id).text);

describe('BinaryDecoderWorkbench', () => {
  it('opens empty, with one primary action and no decoded data', () => {
    const out = html();
    expect(out).toContain('Binary Payload Decoder');
    expect(out).toContain('WIRE-DECODE');
    expect(out).toContain('Offline, schema-less');
    expect(out).toContain('Encode JSON');
    expect(out).toContain('Framing');
    expect(out).toContain('Paste or open a payload');
    expect(out).toContain('No payload');
    expect(out).not.toContain('Simulated data');
    expect(out).not.toContain('data-testid="field-tree"');
  });

  it('shows a loaded example as sample data, with tree and hex view', () => {
    const out = html({ initialExample: 'protobuf' });
    expect(out).toContain('Simulated data');
    expect(out).toContain('>SAMPLE<');
    expect(out).toContain('Protobuf (raw, no schema)');
    expect(out).toContain('sensor-A1');
    expect(out).toContain('data-testid="field-tree"');
    expect(out).toContain('data-testid="hex-view"');
    expect(out).toContain('Export JSON');
  });

  it('shows the selected field in the inspector', () => {
    const out = html({ initialExample: 'protobuf', initialSelection: 'r.0' });
    expect(out).toContain('wire type 0 (varint)');
    expect(out).toContain('offset 0 (0x0), 3 bytes, 1 of them key or header');
  });

  it('lists the frames of the COBS example', () => {
    const out = html({ initialExample: 'cobs' });
    expect(out).toContain('COBS frames');
    expect(out).toContain('3 found');
  });
});

describe('example data', () => {
  it('every decode example decodes in its stated format', () => {
    for (const ex of EXAMPLES) {
      const { bytes } = resolveInput({ text: ex.text });
      const payloads = ex.framing ? splitFrames(bytes, ex.framing).map((f) => f.payload) : [bytes];
      expect(payloads.length, ex.id).toBeGreaterThan(0);
      if (!ex.format) continue;
      for (const p of payloads) expect(() => decodeAs(p, ex.format), ex.id).not.toThrow();
      expect(detectFormats(payloads[0])[0].format, ex.id).toBe(ex.format);
    }
    expect(decodeAs(bytesOf('bson'), 'bson').json.meta.at).toBe('2026-12-26T09:33:20.000Z');
    expect(splitFrames(bytesOf('cobs'), 'cobs')).toHaveLength(3);
  });

  it('the encode and framing examples are valid', () => {
    expect(() => encodeJson(ENCODE_EXAMPLE, 'cbor')).not.toThrow();
    expect(() => encodeJson(ENCODE_EXAMPLE, 'msgpack')).not.toThrow();
    expect(toHex(parseHex(FRAMING_EXAMPLE))).toBe('2fa200927326');
  });
});

describe('tree helpers', () => {
  const bytes = bytesOf('protobuf');
  const { root } = decodeAs(bytes, 'protobuf');

  it('finds the deepest field holding a byte, and its ancestors', () => {
    const path = findPathAt(root, 20);
    expect(path).toBe('r.2.0');
    expect(nodeAt(root, path).type).toBe('fixed32');
    expect(ancestorsOf(path)).toEqual(['r', 'r.2']);
    expect(findPathAt(root, bytes.length)).toBe(null);
    expect(nodeAt(root, 'r.99')).toBe(null);
  });

  it('separates key and length bytes from the value', () => {
    expect(headerLength(nodeAt(root, 'r.1'), bytes, 'protobuf')).toBe(2);
    expect(headerLength(nodeAt(root, 'r.0'), bytes, 'protobuf')).toBe(1);
    const cbor = bytesOf('cbor');
    const c = decodeAs(cbor, 'cbor').root;
    expect(headerLength(c, cbor, 'cbor')).toBe(1);
  });

  it('filters to matches and their ancestors', () => {
    const { rows, hits } = visibleRows(root, { query: 'degc' });
    expect(hits).toBe(1);
    expect(rows.map((r) => r.path)).toEqual(['r', 'r.2', 'r.2.2']);
  });

  it('collapses and expands every level', () => {
    expect(visibleRows(root, { expanded: expandAll(root, false) }).rows).toHaveLength(1 + root.children.length);
    expect(visibleRows(root, { expanded: expandAll(root, true) }).rows.length).toBeGreaterThan(1 + root.children.length);
  });

  it('reads map pairs as key and value', () => {
    const c = decodeAs(bytesOf('cbor'), 'cbor').root;
    expect(describeNode(c.children[0])).toEqual({ label: '"device"', type: 'text', value: '"demo-node-7"' });
  });
});

describe('fixed bugs', () => {
  it('shows the signed reading of a negative protobuf int64', () => {
    const f = decodeAs(parseHex('08fcffffffffffffffff01'), 'protobuf').root.children[0];
    expect(f.value).toContain('int -4');
    expect(decodeAs(parseHex('089601'), 'protobuf').root.children[0].value).toBe('uint 150 · sint 75');
  });

  it('reads BSON int64, datetime and timestamp as little-endian', () => {
    expect(decodeAs(parseHex('10000000' + '126100' + '0100000000000000' + '00'), 'bson').json).toEqual({ a: 1 });
    expect(decodeAs(parseHex('10000000' + '096100' + 'e803000000000000' + '00'), 'bson').json).toEqual({ a: '1970-01-01T00:00:01.000Z' });
    // low word is the increment, high word the seconds
    expect(decodeAs(parseHex('10000000' + '116100' + '02000000' + '05000000' + '00'), 'bson').root.children[0].value).toBe('Timestamp(5, 2)');
  });

  it('keeps maps whose keys look like decoder wrappers', () => {
    expect(decodeAs(encodeJson('{"$ext": 1, "a": 2}', 'cbor').bytes, 'cbor').json).toEqual({ $ext: 1, a: 2 });
    expect(decodeAs(parseHex('a2642474616701616102'), 'cbor').json).toEqual({ $tag: 1, a: 2 });
  });

  it('keeps a "__proto__" key in the JSON export', () => {
    // {"__proto__": 1}
    const cbor = decodeAs(parseHex('a1695f5f70726f746f5f5f01'), 'cbor').json;
    const mp = decodeAs(parseHex('81a95f5f70726f746f5f5f01'), 'msgpack').json;
    expect(JSON.stringify(cbor)).toBe('{"__proto__":1}');
    expect(JSON.stringify(mp)).toBe('{"__proto__":1}');
  });

  it('reports an aborted HDLC frame itself, not on the frame after it', () => {
    const frames = hdlcSplit(parseHex('7e01027d7e037e'));
    expect(frames).toHaveLength(2);
    expect(frames[0].error).toMatch(/abort/);
    expect(frames[1].error).toBeUndefined();
    expect(toHex(frames[1].payload)).toBe('03');
    expect(hdlcSplit(parseHex('7e7d'))[0].error).toMatch(/no following byte/);
  });
});
