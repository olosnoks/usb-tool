export default {
  id: 'binary-decoder',
  toolId: 'binary-decoder',
  category: 'analysis',
  title: 'Binary Payload Decoder — Protobuf, CBOR, MessagePack, BSON and framing (offline)',
  summary: 'Schema-less, offline inspector for serialized binary payloads with a linked field tree and hex view: protobuf (like protoc --decode_raw), CBOR (RFC 8949), MessagePack and BSON, with byte offsets, auto-detection and COBS, COBS/R, SLIP and HDLC-style framing. Also encodes JSON to CBOR or MessagePack. Runs entirely in the browser.',
  tags: ['Protobuf', 'protoc decode_raw', 'CBOR', 'RFC 8949', 'MessagePack', 'BSON', 'COBS', 'COBS/R', 'SLIP', 'HDLC', 'Framing', 'Deserialize', 'Hex dump', 'Base64', 'Binary Decoder'],
  readTime: '12 min read',
  content: `
# Binary Payload Decoder

The **Binary Payload Decoder** shows what is inside a serialized payload: a tree of fields with their types, byte offsets and lengths, linked to a hex view. It stands in for a protobuf, CBOR or MessagePack inspector of the kind you would use beside a packet analyser. It needs no schema.

## What you need

- A browser. No device, driver or serial connection is used.
- A payload: pasted text (hex, base64, base64url or base32) or a file of up to 16 MB.

Everything runs in your browser. What you paste or open is never uploaded.

## Inspect a payload

1. Open the tool. The lamp reads **No payload**. Paste text into the box, choose **Open file**, or press one of the **Load example** buttons.

![Empty tool with the paste box and the Load example payload button](/wiki/shots/binary-decoder-start.png)

2. For a first look, choose **Protobuf** under Load example. The tree appears on the left and the bytes on the right. A banner says the data is made up and the lamp reads **SAMPLE**.

![Protobuf example decoded into a field tree beside its hex view](/wiki/shots/binary-decoder-loaded.png)

3. Click a row. Its bytes are highlighted: the key and length bytes in amber, the value in indigo. The **Field inspector** shows the wire type, position, every reading of the number and the raw bytes, with copy buttons.

![A fixed32 field selected, its bytes highlighted and listed in the inspector](/wiki/shots/binary-decoder-select-field.png)

4. Work the other way round: click any byte in the hex view. The deepest field that holds it is selected in the tree.

![Clicking a byte selects the varint field that contains it](/wiki/shots/binary-decoder-click-byte.png)


## Change how a protobuf field is read

Protobuf carries no schema, so a length-delimited field can be text, a nested message, packed varints or just bytes.

1. Select the field, then pick another reading in **Read as**. Here the nested message in field 3 is shown as raw bytes. Only readings that the bytes can actually satisfy are offered.

![Field 3 switched from nested message to bytes](/wiki/shots/binary-decoder-read-as.png)


## Find a field

1. Type part of a field name, type or value into **Find field or value**. Only matches and the fields that contain them remain, with a match count. Clear the box to see the whole tree again. The two arrow buttons expand or collapse everything.

![Searching for degC leaves the matching string and its parent message](/wiki/shots/binary-decoder-find.png)


## Decode a file

1. Press **Open file** and choose the capture. Binary files are used as they are. Leave **Format** on Auto-detect and check the **Guess** scores; click another score to force that format.

![A MessagePack file opened and auto-detected](/wiki/shots/binary-decoder-open-file.png)


## Read CBOR, MessagePack and BSON maps

1. Map entries are listed by their key, with the value beside it. Open an entry to reach the key and value as separate items, each with its own offset. Tagged times are shown as dates. For CBOR, **Diagnostic** saves RFC 8949 diagnostic notation.

![CBOR example with map keys as field names and a tagged timestamp opened](/wiki/shots/binary-decoder-cbor.png)


## Split a framed stream and decode one frame

1. Paste the stream and set **Framing** to COBS, COBS/R, SLIP or HDLC-style. Every frame is listed with its offset, size on the wire, payload and state. Click a frame to decode it. Offsets in the tree then count from the start of that frame's payload. The **COBS stream** example has three frames.

![Three COBS frames listed, the second one decoded](/wiki/shots/binary-decoder-frames.png)


## Turn JSON into CBOR or MessagePack

1. Open **Encode JSON**. Type or paste JSON, or load the example.

![Empty Encode JSON tab](/wiki/shots/binary-decoder-encode-empty.png)

2. Choose the output format. The bytes, hex, base64 and (for CBOR) diagnostic notation update as you type, and are decoded again as a check. The header compares the size with minified JSON. Use **Download .bin**, **Copy hex** or **Decode this**.

![Example JSON encoded as CBOR](/wiki/shots/binary-decoder-encode.png)


## Frame a payload

1. Open **Framing**, choose the mode, leave Direction on **Encode payload** and enter the bytes. For COBS and COBS/R you can append the 0x00 delimiter. **Send to Framing** on the Decode tab fills this box with the current payload.

![The COBS/R worked example encoded with a delimiter](/wiki/shots/binary-decoder-framing.png)

2. To go the other way, set Direction to **Split / decode stream**. **Decode payload** on a row sends that frame to the Decode tab.

![A SLIP stream split into two frames](/wiki/shots/binary-decoder-split.png)


## Narrow windows

In a narrow window the panes stack and the offset and length columns move into the Field inspector.


![The tool at phone width](/wiki/shots/binary-decoder-narrow.png)


## Panels and controls

| Panel or control | What it does |
|---|---|
| **Decode / Encode JSON / Framing** | Switch task. Each keeps its own input. |
| **Open file** | Loads a file into the Decode tab. |
| **Clear** | Empties the current tab. |
| **Input** | Text box, **Encoding** (Auto, raw UTF-8, or forced hex, base64, base64url, base32), **Framing** and **Format**. |
| **Fields** | The tree: field, type, value, offset, length; find, expand all, collapse all. |
| **Bytes** | Hex and ASCII in 2 KB pages; **Copy hex**, **Send to Framing**. |
| **Field inspector** | Position, readings, raw bytes, **Read as**, copy value, bytes or payload. |
| **Export JSON** | Saves the decoded result. |

Auto only unwraps text that clearly looks like an encoding. Hex with an even number of digits is taken as hex. Base64 is unwrapped when it contains a digit or one of + / = - _. Plain lower-case words such as test stay text. The line at the top of the Input panel says what was done.

## Formats

### Protobuf (raw, no schema)

The same idea as protoc --decode_raw. Each field shows its number and type; the inspector gives the wire type.

- **Varint** shows uint, sint (zigzag decoded) and bool when the value is 0 or 1. When the top bit is set it also shows int, the two's complement reading used by negative int32 and int64 fields.
- **Fixed32** shows uint, int and float. **Fixed64** shows uint, int and double.
- **Length-delimited** fields are ambiguous. The default follows protoc: printable UTF-8 text first, then a nested message if the bytes parse as one, then packed varints, then raw bytes. **Read as** in the Field inspector switches it to bytes, string, nested message or packed varints. Protobuf has no schema, so a message-looking parse is only a suggestion.
- **Groups** (deprecated wire types 3 and 4) are supported.
- Field number 0, wire types 6 and 7, truncated varints and lengths that run past their container are reported with the byte offset.

### CBOR (RFC 8949)

All major types, definite and indefinite lengths, and the simple values including half, single and double floats. Tags are shown with their diagnostic form, for example 1(1363896240) or 2(h'010000000000000000'). The following tags are interpreted:

- Tag 0 and tag 1: date/time (tag 1 also shows the ISO time).
- Tags 2 and 3: bignums, decoded to exact integers.
- Tag 24: embedded CBOR. The inner item is decoded as a child node with the correct offsets.
- Tag 55799: self-described CBOR. It is transparent.

The Diagnostic export writes RFC 8949 diagnostic notation. The JSON export uses $-wrappers for values JSON cannot hold, so the Encode JSON tab can write the same bytes back: {"$hex": ...} for byte strings, {"$int": ...} for large integers, {"$float": "NaN"} for non-finite floats, {"$simple": n} and {"$tag": n, "$value": ...} for other tagged items. Several concatenated items are shown as a sequence.

### MessagePack

The full specification: fixint, fixmap, fixarray, fixstr, bin, ext, float, all integer widths and the fixext forms. The timestamp extension (type -1) is shown as ISO time in its 4, 8 and 12 byte forms. Other ext types are shown as hex with their type number. 0xc1 is rejected because the specification reserves it.

### BSON

Documents, arrays and every element type in the BSON 1.1 specification, including the deprecated ones (undefined, DBPointer, symbol, code with scope, old binary subtype 2). Dates, ObjectIds and decimal128 values are shown in their usual notation. The length prefix must match the input, and the trailing bytes after the document are reported.

## Auto-detection

Auto-detect tries every format and ranks the ones that decode the whole input. The score is a heuristic, not proof:

- BSON scores high when the length prefix matches the input and the document parses.
- CBOR and MessagePack both accept many byte strings. The one that uses tags, floats or extensions scores higher.
- Protobuf scores by the number of fields, small field numbers and the absence of groups.

Very short inputs are capped at a low confidence. Pick a format explicitly when you know it.

## Framing

Framing wraps a payload so that it can travel over a byte stream. 

| Mode | Encoding | Notes |
|---|---|---|
| **COBS** | Removes all 0x00 bytes, then the frame ends with 0x00. | Overhead is at most one byte per 254 bytes. The encoder can append the 0x00 delimiter. |
| **COBS/R** | Standard COBS, but the final code byte is dropped when the last data byte is at least as large as the code it would replace. | Saves a byte in some cases. Inputs that end in 0x00 encode exactly as COBS. |
| **SLIP (RFC 1055)** | END is 0xC0, ESC is 0xDB, ESC_END is 0xDC and ESC_ESC is 0xDD. Frames are wrapped in END. | Invalid escape sequences are reported. |
| **HDLC-style** | Flag 0x7E, escape 0x7D, the escaped byte is XORed with 0x20. | The frame check sequence (CRC) is not checked. The 0x7D 0x7E abort sequence is reported. |

Every encoder result is decoded again as a round-trip check.

## Limits and what it does not do

- It does not know your schema. Field names, enum values and types are not recovered. Protobuf output is a field-number tree.
- Clicking a byte selects a field only where the format tracks it; container header bytes select the container.
- The amber header colouring covers protobuf keys and lengths and container headers, not the leading byte of a CBOR or MessagePack scalar.
- Heuristic choices (text versus nested message, auto-detected format) can be wrong. The tree always shows the interpretation that was used.
- The tree shows at most 500 children per node. Export JSON for everything.
- Inputs above 200,000 items are refused for the tree view to keep the page responsive.
- The encoders take JSON-like values only. There is no BSON encoder. CBOR tags and simple values are written only through the $tag and $simple wrappers, and MessagePack rejects tags and simple values because it has neither.
- COBS/R is implemented from the public description of the variant. Compare it with another implementation before relying on it for interoperability.
- The encoder for MessagePack always writes floats as 64-bit values.
- Nothing is saved between visits. Use the export buttons to keep results.

## Troubleshooting

| Symptom | Cause | What to do |
|---|---|---|
| Input is rejected as hex | Odd number of digits, or a non-hex character | Check for a stray character, or pick Base64 explicitly |
| Protobuf shows strange nested messages | A byte string happens to parse as a message | Use the field selector to choose bytes or string |
| Auto picks the wrong format | Several formats decode the same bytes | Choose the format explicitly |
| "unexpected break code" (CBOR) | An indefinite-length item was closed too early or the input is not CBOR | Check the start of the input |
| "invalid UTF-8" | A text string holds non-UTF-8 bytes | The payload is probably binary, not text; try protobuf or raw bytes |
| "no frames found" | Framing does not match the stream | Try a different framing mode |
| COBS frame shows "zero byte inside frame" | Frame was split in the wrong place, or is not COBS | Check the delimiter and the framing |

## Related tools in this app

- **Hash and HMAC calculator**, to checksum a payload.
- **JWT inspector**, for another structured-data format decoded in the browser.
- **Packet Lab**, for payloads captured from a live serial link.

## Standards and references

- Protocol Buffers wire format (varints, wire types, groups), as used by protoc --decode_raw.
- RFC 8949: Concise Binary Object Representation (CBOR), including appendix A test vectors.
- The MessagePack specification (msgpack.org), including the timestamp extension.
- BSON specification 1.1 (bsonspec.org).
- RFC 1055: SLIP. HDLC-style flag and escape stuffing as used by PPP and similar links.
- COBS (Cheshire and Baker, 1999) and the COBS/R variant as described in its public documentation.
`,
};
