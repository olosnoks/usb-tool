export default {
  id: 'firmware-converter',
  toolId: 'firmware-converter',
  category: 'core',
  title: 'Firmware File Converter: BIN, HEX, S-record, UF2 and ELF',
  summary: 'A hex-file utility in the browser: memory map, hex view, CRC-32 and SHA-256, convert, relocate, fill, crop, split, merge and compare firmware images. Fully offline; nothing is uploaded.',
  tags: ['firmware', 'converter', 'UF2', 'Intel HEX', 'S-record', 'SREC', 'srec', 'S19', 'ELF', 'bin', 'hex', 'CRC32', 'SHA256', 'family ID', 'RP2040', 'memory map', 'compare', 'merge', 'crop', 'offline'],
  readTime: '9 min read',
  content: `
# Firmware File Converter

The **Firmware File Converter** (HEX-CONV) does the job of a desktop hex-file utility: it opens a firmware image, draws where its data sits in the address space, lets you change it, and writes it out in another format. Everything runs in your browser. It does not flash anything; use the Firmware Flasher for that.

## What you need

- Any current browser. No driver, cable or permission is needed.
- A firmware file, or **Load example**, which makes three small made-up files so you can try every panel. While they are loaded the lamp reads **SAMPLE** and a banner says the data is simulated. Opening your own file removes them.

![The empty tool](/wiki/shots/firmware-converter-start.png)

## Supported formats

| Format | Read | Write | Notes |
|---|---|---|---|
| Raw binary (.bin) | yes | yes | Holds no addresses. You give the base address on input. |
| Intel HEX (.hex, .ihx) | yes | yes | Reads record types 00 to 05. Writes 00, 01, 04 and 05. |
| Motorola S-record (.srec, .s19, .s28, .s37, .mot) | yes | yes | Reads S0 to S9. Writes S1, S2 or S3 with the matching S9, S8 or S7 entry record. S5 and S6 counts are checked but not written. |
| UF2 (.uf2) | yes | yes | 512-byte blocks with optional family ID. 32 to 476 payload bytes per block. |
| ELF32 / ELF64 (.elf, .axf, .out) | yes | no | PT_LOAD segments at their physical load address. Input only. |

## How to inspect a file

1. Press **Open** (or **Choose file(s)**), or drop files onto the tool. To try it first, press **Load example**. The list on the left shows each file's detected format and address range. The lamp reads **Loaded** for your own files.

![Example files loaded](/wiki/shots/firmware-converter-loaded.png)

2. Read the summary and the **Memory map**. The tall **Result** lane is what you would write out; thin lanes show each loaded file on the same axis. Hatched areas are gaps. The map is to scale; tick **Squeeze gaps** when a huge gap (for example flash and RAM) makes segments too thin to see. Click a segment to jump the hex view to it.

3. Open **Segments** for the start, end, size, following gap and CRC-32 of every segment.

![Segment table](/wiki/shots/firmware-converter-segments.png)

4. In **Hex view**, type an address and press **Go**, or search for bytes or text with **Find**. Press Find again for the next match; it wraps at the end. Matches do not span a gap.

![A byte search with the match highlighted](/wiki/shots/firmware-converter-find.png)

5. Check the **Warnings** tab. The **Checksums** panel on the left has CRC-32 and SHA-256 with copy buttons.

## How to load a raw .bin

1. Open the .bin file.
2. Type its **Base address** under the file list (decimal or 0x hex). Each file has its own base and its own **Read as** format, so two binaries can be placed at different addresses and merged.

![A raw binary placed at 0x08000000](/wiki/shots/firmware-converter-raw-bin.png)

## How to relocate

1. Choose **Relocate** in the toolbar.
2. Type an **Offset**, such as 0x4000 or -0x100. It is added to every address and to the start address. No address may go below zero.

![Relocate strip with an offset](/wiki/shots/firmware-converter-relocate.png)

## How to crop

1. Choose **Crop**.
2. Type **Keep from** and/or **Up to**. The end address is not included, and both are source addresses (before relocation). A start address outside the kept range is dropped.

![Cropped to the second segment](/wiki/shots/firmware-converter-crop.png)

## How to fill gaps

1. Choose **Fill**.
2. Set the **Fill byte** (00 to FF, default FF) and tick **Fill gaps** to write one contiguous run in HEX, S-record or UF2. Raw .bin always fills gaps.

![Fill settings](/wiki/shots/firmware-converter-fill.png)

## How to merge files

1. Load the files. Tick the ones to merge (the example ticks the application and the settings block, not the second build).
2. Choose **Merge**, then **Merge ticked files**. Files combine in list order and a later file wins where they overlap; the overlap is reported under Warnings. If a ticked file cannot be read, the merge stops with its error instead of leaving it out.

![Application and settings merged](/wiki/shots/firmware-converter-merge.png)

## How to convert and download

1. Choose **Convert** and pick the **Output format**. Options depend on it: bytes per record (HEX, S-record), the S0 header (kept from an S-record source unless you type one), or UF2 payload size and family ID.

![UF2 options with a custom family](/wiki/shots/firmware-converter-convert.png)

2. Press **Build output**. Each file is parsed again and compared with the source (data, base address, start address, UF2 family). Only a matching file can be downloaded with **Download**.

![A verified S-record output](/wiki/shots/firmware-converter-built.png)

3. Click the output name, or open **Output file**, to read what was written before you download it.

![Preview of the written file](/wiki/shots/firmware-converter-output-preview.png)

## How to split

1. Choose **Split**, then **At an address** (two files) or **One file per segment**.
2. Press **Build outputs**, then **Download** each file or **Download all**.

![One output per segment](/wiki/shots/firmware-converter-split.png)

## How to compare two images

1. Load both files and select the first one.
2. Choose **Compare** and pick the other in **Compare the result with**. The **Differences** tab lists changed bytes and bytes present on one side only. Click an address to see it in the hex view, where differences are tinted.

![Differences between two builds](/wiki/shots/firmware-converter-compare.png)

## When a file is rejected

A bad checksum, a malformed line, wrong UF2 magic or a truncated ELF header stops the file, with the line number or block offset. The lamp reads **Check input**.

![A damaged HEX file](/wiki/shots/firmware-converter-error.png)

## Controls

| Control | What it does |
|---|---|
| Open / Load example / Clear | Add files, load the made-up files, or empty the tool |
| Tick box on a file | Include it in a merge |
| Read as, Base address | How the selected file is read |
| Convert, Relocate, Fill, Crop, Split, Merge, Compare | Choose which settings strip is shown. A dot marks an operation that is switched on, even when its strip is hidden |
| Build output | Write and verify the files. Changing any setting discards earlier outputs |

In a narrow window the panes stack and you scroll.

![Narrow window](/wiki/shots/firmware-converter-narrow.png)

## Limits

- It does not flash, erase or write to any device.
- UF2 MD5 and extension tags are not decoded, and file containers are not unpacked; each is reported as a warning.
- It cannot write ELF, Intel HEX type 03 records or S5 and S6 records. A CS:IP start address from HEX is written back as a type 05 record.
- It does not sign, encrypt or compress, and does not know partition or bootloader layouts.
- Spans above 64 MiB are not flattened: no .bin output or gap filling, and the digests cover data bytes only (the panel says so).
- ELF input uses the physical load address (p_paddr).
- The UF2 family list was typed in by hand. Check an ID against the upstream UF2 family table before relying on it.

## Troubleshooting

- **A .hex file shows as Raw binary.** Its content did not start with a record (the warning says so). Set **Read as** to the right format to see the exact error.
- **checksum mismatch.** The file is corrupt or was edited by hand. Export it again from your build tool.
- **bad magic numbers.** Not a UF2 file, or truncated. Its length must be a multiple of 512.
- **Note about blocks not a multiple of 4.** Many UF2 bootloaders reject them. Fill the gaps or relocate to an aligned address.
- **Mixed families.** The blocks are for more than one chip. Pick a family before building.
- **Verification failed.** A failed round trip means an input the converter does not handle; do not use that output.
`,
};
