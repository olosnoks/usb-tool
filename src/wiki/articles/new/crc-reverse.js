export default {
  id: 'crc-reverse',
  toolId: 'crc-reverse',
  category: 'analysis',
  title: 'CRC Reverse: CRC calculator, model finder and frame locator',
  summary: 'Step by step: calculate every RevEng catalogue CRC and common sum, find which one made a checksum, recover the model from sample frames, find the bytes a CRC covers and export C code.',
  tags: ['CRC', 'CRC-16', 'CRC-32', 'CRC-8', 'checksum', 'reverse engineering', 'RevEng', 'Modbus', 'Fletcher', 'Adler-32', 'LRC', 'frame', 'C code', 'protocol analysis'],
  readTime: '8 min read',
  content: `
# CRC Reverse

**CRC Reverse** helps when a message ends in a checksum and you do not know how it was made. It does the job of an online CRC calculator and of a model finder such as CRC RevEng, in one window. It has three tabs: **Calculator**, **Reverse** and **Locate**.

![CRC Reverse as it first opens](/wiki/shots/crc-reverse-start.png)

## What you need

- A modern browser. No hardware, driver or network is used: everything is computed in the page.
- The message bytes, in hex (or as text for the Calculator).
- For Reverse: two or more messages whose checksums you know. Three or more is much better.

Every tab has a **Load example** button. The example bytes were made up for this tool; while they are loaded a notice says so and the status lamp reads **SAMPLE**.

## Calculate a checksum

1. Open **Calculator** and type or paste the message bytes. Every catalogue CRC and simple sum is calculated as you type. The **Result** column shows each value and the model card on the right shows the selected one (CRC-16/MODBUS until you pick another).

![Bytes typed into the calculator](/wiki/shots/crc-reverse-calc-input.png)

2. If you saw a checksum on the wire, type it into **Expected value**. Matching rows move to the top. **match** means the value is equal as written. **match LE** means it matches with the bytes swapped, which is normal for protocols that send the low byte first, such as Modbus RTU.

![The expected value C4 0B matches CRC-16/MODBUS sent low byte first](/wiki/shots/crc-reverse-calc-match.png)

3. Click a row to see its parameters, the bytes it puts on the wire in both orders, its RevEng parameter line and C code. Choose **Bitwise** for small code or **Table** for speed, then **Copy C** or **.c** to download the file.

![Table-driven C code for the selected model](/wiki/shots/crc-reverse-calc-code.png)

Narrow the list with **Filter by name** or the width menu. **Copy result** in the title strip copies the selected value.

## Try your own parameters

1. Select a model, then change **Width**, **Poly**, **Init**, **XorOut**, **RefIn** or **RefOut** on the card (or press **New custom model**). A **Custom model** row appears at the top, and the value and C code follow your parameters. Width is a decimal number; the other three are hex.

![A custom model with a different init value](/wiki/shots/crc-reverse-custom.png)

## Find the model from sample frames

1. Open **Reverse** and put one message per line in **Message samples**. Set **Layout** to *frame (checksum at tail)* and choose how many bytes the checksum has, or use *payload:checksum* with a colon between the two parts. Lines that start with # are ignored. The table below shows how each line was split: check that the **Stored** column holds the checksums.

![Five sample frames split into payload and stored checksum](/wiki/shots/crc-reverse-reverse-samples.png)

2. Tick the byte orders to try (both are on by default) and press **Find model**. A progress bar is shown and **Cancel** stops the search. **Candidate models** lists what fits every sample. The samples table gains a **Computed** column that checks each line against the selected candidate.

![CRC-16/MODBUS found and verified against all samples](/wiki/shots/crc-reverse-reverse-model.png)

3. Press **Open in calculator** to take the model to the Calculator with the first payload, or **Copy all** for the parameter lines of every candidate. A model that is not in the catalogue arrives as a **Custom model**.

![The found model opened in the calculator](/wiki/shots/crc-reverse-reverse-open.png)

The search runs these stages and checks every candidate against **all** samples:

| Stage | What is tried |
| --- | --- |
| catalogue | Every RevEng model no wider than the checksum field |
| sum | Sum-8, Sum-16, XOR-8, LRC, Fletcher-16, Fletcher-32 (both word orders), Adler-32, Internet checksum |
| brute force | Every odd polynomial of width 8 and 16, with all refin/refout choices. XOR of two equal-length payloads cancels init and xorout, which narrows the polynomials quickly; init and xorout are then solved |
| known poly | Eight common 32-bit polynomials, with init and xorout solved |

If a card says **init/xorout not fully determined**, the model fits the samples but some bits could be otherwise. Add samples of other lengths.

## Find which bytes a CRC covers

1. Open **Locate**, paste one whole frame that ends in its checksum and set **Checksum bytes**. The byte map marks the stored checksum.

![A frame with its stored checksum marked](/wiki/shots/crc-reverse-locate-input.png)

2. Press **Locate CRC**. Every range that ends just before the checksum is tested, in both byte orders. Select a match to colour the bytes it covers and to see the model. In the example, the AA 55 start marker is not covered.

![CRC-16/XMODEM covers bytes 2 to 7](/wiki/shots/crc-reverse-locate-result.png)

Wide models and long ranges are listed first, because short ones match by chance more often.

## Controls

| Control | What it does |
| --- | --- |
| Input | Hex bytes, or ASCII text (encoded as UTF-8) |
| Expected value | Highlights the algorithms that produce it, as written or byte-swapped |
| Load example / Clear | Fills or empties the current tab |
| Status lamp | No input, SAMPLE, Searching, a result count, No match or Bad input |

Hex input accepts spaces, commas, colons, dashes, underscores and 0x or \\x prefixes. A single digit counts as one byte. A longer group with an odd number of digits is rejected with its position, so that digits are never re-paired silently.

## Limits

- Brute force covers widths 8 and 16 only, and odd polynomials only. Width 32 uses the known polynomial list; other widths come from the catalogue alone.
- Brute force needs two or more samples. Width 16 also needs two with equal payload length.
- All sample checksums must be the same length.
- Locate only handles a checksum at the end of the frame, in frames up to 1024 bytes.
- C code is generated for CRC models. Simple sums have no parameters and no generated code.
- A device may use an algorithm that is neither a CRC nor one of these sums; then nothing matches.

## Troubleshooting

- **No model found:** try both byte orders and another checksum length. Cut off start markers or length bytes (Locate tells you where the covered range starts).
- **Many candidates:** expected with two samples or an 8-bit checksum. Add more samples.
- **Locate shows nothing:** the checksum may not be at the very end, or may cover bytes that are not in the frame.
- **Bad input:** the message under the field gives the line or character position.

## Related tools

- **Hash & HMAC Calculator** computes digests of files and text.
- **Modbus** and **Packet Analyzer** are where frames that carry CRCs often come from.
`,
};
