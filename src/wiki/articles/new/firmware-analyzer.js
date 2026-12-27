export default {
  id: 'firmware-analyzer',
  toolId: 'firmware-analyzer',
  category: 'analysis',
  title: 'Firmware Image Analyzer — signature scan, file map, entropy, strings, hex and carving',
  summary: 'An offline firmware scanner in the style of binwalk with a GUI. It finds known headers, draws them on a to-scale map of the file, grades each hit, and gives an entropy graph, a strings table, byte search, a linked hex pane, carving and gzip/zlib decompression. Nothing is uploaded.',
  tags: ['firmware', 'binwalk', 'signature scan', 'entropy', 'carving', 'U-Boot', 'uImage', 'SquashFS', 'UBI', 'JFFS2', 'ESP32', 'hex viewer', 'strings', 'search', 'decompress'],
  readTime: '10 min read',
  content: `
# Firmware Image Analyzer

The **Firmware Image Analyzer** opens a firmware image, or any binary, and shows what is inside it. It stands in for a signature scanner such as binwalk together with its graphical front ends: a map of the file, a table of detected structures, an entropy graph, strings, and a hex pane that follows your selection.

It is an analysis aid, not an unpacker. It does not extract filesystems into a tree. Carve the region you care about, then run the usual tools on it (for example \`unsquashfs\`, \`ubireader\` or \`7z\`).

## What you need

- A firmware file you are allowed to analyze: a vendor update or your own flash dump, up to 64 MiB.
- A current Chromium, Firefox or Safari. Decompression needs \`DecompressionStream\` (Chromium 80+, Firefox 113+, Safari 16.4+).
- No hardware, drivers or permissions. The file is read in the browser and never uploaded.

## How to scan an image

1. Open the tool. Drop a file on it, or press **Choose firmware file**.

![The empty analyzer](/wiki/shots/firmware-analyzer-start.png)

2. To explore without a file, press **Load example**. It builds a made-up router image, and the banner and the **SAMPLE** lamp say so. The **File map** draws each region to scale, with the entropy of the file under it. The table lists offset, type and description, size and confidence.

![The example image after scanning](/wiki/shots/firmware-analyzer-loaded.png)

3. Click a region on the map or a row in the table. The inspector shows every header field, and the hex pane jumps there with the region shaded green.

![A SquashFS filesystem selected](/wiki/shots/firmware-analyzer-select.png)

## How to carve a region

1. Select the hit, then press **Carve selected** at the top (or **Carve** in the inspector). The browser downloads the region and a line states the range and how its end was chosen.

![Confirmation after carving](/wiki/shots/firmware-analyzer-carve.png)

The end is the size the header states. Without one, it is the next hit, else the end of the file. Heuristic matches do not count as the next hit for a verified structure. **Scan region** analyzes the same bytes as an image of their own; **Back** returns.

## How to find compressed or encrypted areas

1. Open **Entropy**. Green is below 6 bits per byte, amber is 6 to 7.5, red is 7.5 and above. Click the plot or a row in the region table to see those bytes. You can change the block size; blocks under 1024 bytes read low and seldom reach red.

![Entropy graph and high-entropy regions](/wiki/shots/firmware-analyzer-entropy.png)

## How to work with strings

1. Open **Strings**, set the minimum length and encodings (ASCII, UTF-16LE), and press **Extract strings**.

![Extracted strings](/wiki/shots/firmware-analyzer-strings.png)

2. Press **Credentials**, **URLs**, **IP addresses** or **Paths** to narrow the list, or type in the filter. Click a string to highlight its bytes in the hex pane. **Export all (TXT)** saves every string, including any secrets, so handle that file with care.

![A password line highlighted in the hex pane](/wiki/shots/firmware-analyzer-credentials.png)

These categories are pattern matches. They miss things and they pick up false positives. String text and search terms are never written to the Session Log.

## How to search for bytes or text

1. Open **Search**, choose **Text** (exact, case-sensitive) or **Hex bytes**, and press **Find**. In hex, \`??\` matches any byte, for example \`1f 8b ?? 00\`. Click a match to see it.

![Search results with the first match highlighted](/wiki/shots/firmware-analyzer-search.png)

## How to decompress a stream

1. Select a gzip or zlib hit and press **Decompress** in the inspector. You can also open the **Decompress** tab and type any offset, including for raw deflate. If other data follows the stream, the tool says so and still keeps the output.

![Decompressed kernel output](/wiki/shots/firmware-analyzer-decompress.png)

2. Press **Download output**, or **Scan output** to run the whole analysis on the decompressed bytes. The path at the top shows where you are, and **Back** returns to the parent.

![Scanning the decompressed output finds a device tree inside](/wiki/shots/firmware-analyzer-scan-output.png)

## How to save a report

1. Open **Report** and download JSON or Markdown. It holds the hits, their fields and notes, the entropy summary and the string count, but no image bytes and no string text. Header fields, such as an Android kernel command line, are included.

![Markdown report preview](/wiki/shots/firmware-analyzer-report.png)

On a narrow window the panes stack.

![Narrow layout](/wiki/shots/firmware-analyzer-narrow.png)

## Controls

| Control | What it does |
|---|---|
| Open image / drop a file | Loads and scans a file |
| Load example | Builds the made-up sample image |
| Cancel | Stops a scan, entropy pass or string extraction |
| File map | To-scale regions; low-confidence hits are left off when better ones exist, and very dense images are thinned |
| Hide low confidence | Removes heuristic and failed-checksum rows from the table |
| Hex pane | Type an offset (decimal or 0x) and press Enter, page back and forward, 256 to 4096 bytes |

## Confidence

| Level | Meaning |
|---|---|
| high | A CRC or checksum was verified (uImage, tar, 7z, xz header, Intel HEX, a valid partition table MD5) |
| medium | The header parses and its fields are plausible, but nothing was verified |
| low | A heuristic match (zlib, LZMA, ARM vectors), or a stored checksum that does not match |

## What it recognises

| Category | Formats |
|---|---|
| Boot and firmware headers | U-Boot uImage, device tree blob and FIT image, TRX, Android boot image, ESP32 application image, ESP-IDF partition table |
| Filesystems | SquashFS 4, CramFS, JFFS2 nodes, UBI headers, UBIFS nodes, ext2/3/4 superblock |
| Compression | gzip, xz, zstd, bzip2, LZ4 frame, zlib (heuristic), LZMA alone (heuristic) |
| Containers | ZIP local header, 7z, tar (ustar), CPIO newc |
| Executables and images | ELF, PE, ARM vector table (heuristic), PNG |
| Keys and certificates | PEM certificates and keys (private keys flagged), SSH public keys |
| Text encodings | Intel HEX |

## Limits

- It does not unpack filesystems or archives, or follow fragmented data. Carving takes one contiguous range.
- It does not decrypt anything. High entropy cannot tell compression from encryption.
- A hit means a header parses and passes its own checks, not that the rest is intact.
- The TRX CRC and the UBI and UBIFS node CRCs are not recomputed.
- Android boot image size uses the v0 layout and does not count later trailing sections.
- Scans cap the hits per signature, and the table says when a cap was reached. Strings stop at 20000 and search at 1000 matches.
- The whole file is held in memory, so files over 64 MiB are refused.

## Troubleshooting

- **No hits.** Many vendor files are wrapped or encrypted. A flat red entropy graph means no header can be read.
- **Many low-confidence hits.** Short patterns occur by chance in compressed data. Tick **Hide low confidence**.
- **Decompression stopped early.** If the message does not mention following data, the stream is damaged or truncated and the output may be partial.
- **Empty strings list.** Lower the minimum length and enable both encodings.

## Related tools

The **Hash & HMAC Calculator** checks a downloaded firmware file against its published digest.
`,
};
