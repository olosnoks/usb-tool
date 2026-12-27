/**
 * Web NFC Reader / Writer wiki article.
 */

export default {
  id: 'web-nfc',
  toolId: 'web-nfc',
  category: 'rf',
  title: 'Web NFC Reader / Writer: read, write, lock and decode NDEF tags',
  summary: 'Step-by-step guide to reading and writing your own NDEF tags from Chrome for Android, and decoding or building NDEF bytes on any computer.',
  tags: ['NFC', 'Web NFC', 'NDEF', 'NTAG', 'NDEFReader', 'Wi-Fi QR', 'WSC', 'vCard', 'Type 2 tag', 'NFC Forum', 'URI record', 'Smart poster', 'Android NFC', 'Flipper .nfc', 'read-only tag'],
  readTime: '7 min read',
  content: `
# Web NFC Reader / Writer

A tag utility for NDEF data, in the spirit of the NFC tag apps you put on a phone: hold a tag to the back of the phone to read it, compose records and write them, or lock a finished tag. The **Offline NDEF** tab is a desktop-friendly hex decoder and encoder that needs no NFC hardware.

Use it on your own tags. It works only with NDEF data: it does not clone tags, copy serial numbers, emulate cards or touch access-control or payment cards.

## What you need

| Job | Needs |
|---|---|
| Read and write a tag | Chrome for Android 89 or newer, NFC switched on in Android settings, this page over HTTPS |
| Make a tag read-only | Chrome for Android 100 or newer |
| Decode or build bytes, try the example | Any browser |

Common tags are NTAG213, NTAG215, NTAG216 and MIFARE Ultralight. No driver is needed.

![The tool on a PC, where tags cannot be scanned](/wiki/shots/web-nfc-idle.png)

On a PC the status lamp reads **Web NFC unavailable here** and **Start scanning** is disabled. On a phone the layout stacks into one column.

![The same screen in a narrow window](/wiki/shots/web-nfc-narrow-idle.png)

## Look around with the example tag

1. Press **Load example**. A made-up tag with five records appears, the lamp reads **SAMPLE**, and a banner stays on screen. Writing and locking are off.

![Example tag card with its records](/wiki/shots/web-nfc-example-tag.png)

2. Press **Exit example** to get your own records and decoder input back.

On a narrow screen the scan target shrinks and the tag card sits under it.

![Example tag on a narrow screen](/wiki/shots/web-nfc-narrow-tag.png)

## How to read a tag

1. Open the **Read tag** tab on your phone and tap **Start scanning**. Allow NFC when Chrome asks.

![Scan target before scanning](/wiki/shots/web-nfc-idle.png)

2. Hold the tag flat against the back of the phone until it reads. The tag card shows the serial number (when Chrome supplies it), the record count, the data size, the time and each record.

The picture below uses the example tag; a real tag is laid out the same way.

![Tag card after a read](/wiki/shots/web-nfc-example-tag.png)

3. Tap **Show raw bytes** under a record for its payload in hex and ASCII. A Wi-Fi password is shown as bullets until you tap **Show password**.

![Raw bytes with the Wi-Fi password masked](/wiki/shots/web-nfc-raw-bytes.png)

4. Every read is added to **Scan history** (the last 200, lost when the tab reloads). Tap an entry to show it again. **JSON** saves the history with Wi-Fi passwords left out. Tap **Stop scanning** when done.

## How to write a tag

1. Open **Write tag**. Change the first record's type in its list, or add records with the **Add record** buttons. Use the arrows to reorder and the cross to remove. Records are written top to bottom.

![Composer with a text record and a phone number](/wiki/shots/web-nfc-add-record.png)

2. Fill in the fields. An invalid record says what is wrong under itself, and nothing can be written until it is fixed.

![Composer filled with the example records](/wiki/shots/web-nfc-compose.png)

![Composer on a narrow screen](/wiki/shots/web-nfc-narrow-write.png)

3. Choose your **Target tag** and check the size meter. It turns red when the message will not fit and names the smallest tag that will.

![Size meter showing a message too big for NTAG213](/wiki/shots/web-nfc-capacity.png)

![Size meter and write controls on a narrow screen](/wiki/shots/web-nfc-narrow-meter.png)

4. Leave **Overwrite existing NDEF data** ticked to replace what is on the tag, or untick it to refuse tags that already hold data.
5. Tap **Write to tag**, confirm, and hold the tag to the phone until the tool says **Written**. **Abort write** cancels a pending write. Then scan the tag on the **Read tag** tab to check it.

## How to make a tag read-only

**This cannot be undone.** A locked tag can never be changed or erased again.

1. Write the tag and read it back first.
2. In **Make tag read-only**, tap **Make read-only...**.

![The permanent lock panel](/wiki/shots/web-nfc-read-only.png)

3. Tick **I understand the lock cannot be undone**, type \`LOCK\`, tap **Lock tag permanently**, and confirm the browser dialog. Hold the tag to the phone.

## How to decode bytes on a PC

1. Open **Offline NDEF**, paste hex into **Decode bytes** and press **Decode**. Spaces, colons, dashes and \`0x\` are ignored.

![A pasted URL record decoded](/wiki/shots/web-nfc-decode.png)

2. Or press **Open file** and pick a dump of your tag: a Flipper Zero \`.nfc\` file, a binary \`.bin\`, or a text file of hex.

![A Flipper .nfc dump decoded](/wiki/shots/web-nfc-open-file.png)

![The same dump on a narrow screen](/wiki/shots/web-nfc-narrow-decode.png)

The decoder accepts:

- a raw NDEF message (first byte has the MB flag, for example \`d1\`),
- a Type 2 \`03\` NDEF TLV, skipping NULL, lock and memory control TLVs,
- a full Type 2 dump starting at page 0, recognised by the \`E1\` capability container; only the data from page 4 is decoded.

If the input holds a Wi-Fi password, the hex box is hidden after decoding until you press **Show bytes**.

## How to build bytes for another writer

1. Compose the records on **Write tag**. Without a phone, the main button there is **Get the bytes**.
2. On **Offline NDEF**, press **Build bytes**. You get the NDEF message and the same message as a Type 2 TLV (\`03\`, length, message, \`FE\`).

![Built NDEF message and TLV](/wiki/shots/web-nfc-build.png)

3. Use **Copy hex**, **.bin**, or **Load into decoder** to check the result. With a Wi-Fi record, press **Show password** before copying or saving; a saved \`.bin\` holds the password in readable form and asks you to confirm.

## Record types

| Composer type | What is written |
|---|---|
| Text | Well-known \`T\` record, UTF-8, with a language code |
| URL | Well-known \`U\` record with the NFC Forum prefix compression |
| Phone number, SMS, Email, Location | URI record: \`tel:\`, \`sms:\`, \`mailto:\`, \`geo:\` |
| Wi-Fi (WSC) | \`application/vnd.wfa.wsc\` credential: open, WPA or WPA2 personal |
| vCard | \`text/vcard\` 3.0 contact |
| MIME JSON | \`application/json\` (must be valid JSON) |
| Android app record | \`android.com:pkg\`; Android opens or offers the app |
| Raw MIME, Raw external | Your own type with a hex payload |

The reader also shows smart posters with their nested records, absolute URLs, and unknown types as raw bytes with **Download payload**.

## Tag capacity used by the meter

| Tag | Largest NDEF message |
|---|---|
| MIFARE Ultralight | 46 bytes |
| NTAG213 | 137 bytes |
| NTAG215 | 492 bytes |
| NTAG216 | 868 bytes |

These leave room for the TLV header. The meter is a guide: Chrome does not report which tag is on the phone.

## Limits

- For a scanned tag, Web NFC gives decoded record data, not the stored bytes. Raw bytes and **Data size** there show that data. The offline decoder shows the stored payload bytes.
- Only NDEF is available. Tag memory, UID writing and tag passwords are out of reach.
- Web NFC works in the foreground page only, and only in Chrome for Android.
- A Wi-Fi password is readable by anyone who can scan the tag. Masking protects your screen, not the tag.
- The live read, write and lock paths follow the Web NFC specification but have not been tested on hardware in this app. The decoder and encoder have unit tests.

## Troubleshooting

- **Web NFC unavailable here**: use Chrome on an Android phone, over HTTPS.
- **Permission denied**: tap the page, press Start scanning again, and check the site's NFC permission.
- **Could not read this tag**: keep it still; try another spot on the back of the phone, and remove a thick case.
- **Write fails**: the tag may be read-only, too small, or already hold data with Overwrite off.
- **No NDEF message TLV found**: the dump holds no NDEF data, or is not from a Type 2 tag.

## Related tools

**Proxmark3 / PM5 Suite** and **Flipper Zero Suite** handle tags that Web NFC cannot reach from a PC.
`,
};
