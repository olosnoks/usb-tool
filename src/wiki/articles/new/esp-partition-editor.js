export default {
  id: 'esp-partition-editor',
  toolId: 'esp-partition-editor',
  category: 'core',
  title: 'ESP32 Partition Table & NVS Editor: step-by-step partition and NVS how-to',
  summary: 'Open an ESP32 flash dump, partitions.bin, CSV or nvs.bin; lay out partitions on a to-scale flash map; browse and edit NVS values with credentials masked. Everything runs in the browser on your files.',
  tags: ['ESP32', 'ESP-IDF', 'partition table', 'partitions.bin', 'NVS', 'nvs.bin', 'flash dump', 'gen_esp32part', 'MD5', 'Wi-Fi credentials', 'esptool'],
  readTime: '8 min read',
  content: `
# ESP32 Partition Table & NVS Editor

This tool does the job of a partition table editor and an NVS browser in one window: the work you would otherwise do with ESP-IDF's \`gen_esp32part.py\` and \`nvs_tool.py\`. It works only on files. Nothing is uploaded and no serial or USB connection is made.

## What you need

- Any modern browser. No drivers and no hardware.
- One of these files:

| File | What you can do with it |
|---|---|
| Full flash dump (\`esptool.py read_flash 0 ALL dump.bin\`) | Edit the table and NVS values, write patched copies of the dump |
| \`partitions.bin\` | Edit the table and save a new one |
| ESP-IDF partition CSV | Import, check and build \`partitions.bin\` |
| \`nvs.bin\` (whole 4096-byte pages) | Browse and edit NVS values |

To try everything without a file, press **Load example**. It builds a made-up 4 MiB dump in your browser; the lamp reads **SAMPLE** and a banner says the data is simulated.

![The empty editor, with Open .bin as the main action](/wiki/shots/esp-partition-editor-start.png)

## Open a dump and read the layout

1. Press **Open .bin** (or **Load example**). The table is read from offset 0x8000.

![The example dump: flash map, then the partition grid](/wiki/shots/esp-partition-editor-example.png)

2. Read the **flash map**. The first bar is the whole chip to scale; the second zooms into the first 64 KiB, where NVS and the other small partitions live. Dashed blocks are free space and red blocks are overlaps.
3. Set **Flash size** to the chip you are building for. A dump whose length is a whole chip size sets this by itself. Partitions that end past the chip become errors.

![Choosing 2 MiB flags the partitions that no longer fit](/wiki/shots/esp-partition-editor-flash-size.png)

## Fix a broken layout

1. Press **Import CSV** and pick your \`partitions.csv\`. Overlapping rows turn red, the map marks the overlap, and the **Problems** panel below the grid names each error. Saving is blocked while errors remain.

![A CSV with overlapping partitions](/wiki/shots/esp-partition-editor-problems.png)

2. Edit the offsets and sizes by hand, or press **Auto-place**. It clears every offset and packs the partitions in list order (64 KiB alignment for apps, 4 KiB for data), as \`gen_esp32part.py\` does. It asks first if you had typed any offsets. Automatic offsets are shown in amber.

![After Auto-place the table is valid](/wiki/shots/esp-partition-editor-fixed.png)

Data already written to a chip does not move when you move a partition.

## Add a partition in free space

1. Under the flash map, press **Fill ... at 0x...** for the gap you want to use.
2. A data partition that exactly fills the gap appears at the bottom of the grid. Rename it and set its subtype.

![The new data_1 partition fills the gap](/wiki/shots/esp-partition-editor-fill-gap.png)

**Add partition** appends a small partition with an automatic offset instead. The bin icon removes a row.

## Save the table

1. Optionally press **CSV text** to see or edit the table as CSV; press **Use this CSV** to apply your text.

![The table as gen_esp32part CSV](/wiki/shots/esp-partition-editor-csv.png)

2. Choose an output:
   - **Save partitions.bin**: the 0xC00 binary with its MD5 entry.
   - **Patch table into dump**: a copy of the dump with the new table at 0x8000.
   - **Export CSV**: text for your ESP-IDF project.

## Browse NVS

1. Open a dump or \`nvs.bin\` and select the **NVS storage** tab. If a dump has several NVS partitions, pick one in **Partition**.

![Namespace tree, value table and entry inspector](/wiki/shots/esp-partition-editor-nvs.png)

2. Click a namespace to filter the table, or a key to inspect it. The inspector shows its type, size, page, entry, CRC state and raw entry bytes.
3. Credentials are masked. Press the eye beside a value, **Reveal** in the inspector, or **Reveal secrets** for all of them.

![One password revealed, with its entry bytes](/wiki/shots/esp-partition-editor-reveal.png)

4. Scroll the left pane to **Pages** for the entry map of each page: written, erased and unused entries, with the selected value in amber.

![Page state and entry maps](/wiki/shots/esp-partition-editor-pages.png)

Press **Credentials only** to list just the keys that look like secrets. Search does not match the hidden value of a masked credential.

![The credentials-only filter](/wiki/shots/esp-partition-editor-export.png)

## Change a value

1. Select the value and press **Edit value**. Integers accept decimal or 0x hex and are range-checked. A string must keep the same length in bytes. Blobs, floats and doubles are read-only.

![Editing an integer](/wiki/shots/esp-partition-editor-edit.png)

2. Press **Save value** (or Enter). The CRCs are recomputed and the image is read again. The file on disk is not changed.

![The edited value, with the save buttons live](/wiki/shots/esp-partition-editor-saved.png)

3. Press **Save NVS partition** (or **Save nvs.bin**), or **Dump with NVS edits** for the whole dump. Then write it back with \`esptool.py write_flash\`, for example \`esptool.py write_flash 0x9000 dump-nvs.bin\` using your partition's offset.

## Secrets and exports

- **JSON** and **CSV** exports replace every credential value with \`[redacted]\`, even while it is revealed on screen.
- Saved \`.bin\` files are the real image and contain every value. Treat them like the dump they came from.
- The Session Log records file names and the namespace and key you edited, never values.
- Credentials are recognised by their key names (ssid, pass, pwd, psk, token, secret, key, pin and similar, plus Wi-Fi \`sta.\` and \`ap.\` settings). A secret under an unrelated name is not detected.

On a narrow window the panes stack and the grid scrolls sideways.

![The editor in a narrow window](/wiki/shots/esp-partition-editor-narrow.png)

## Limits

- Encrypted NVS cannot be read; its entries fail their CRCs and the tool says so.
- Keys and namespaces cannot be created or deleted. Values change in place.
- The bootloader and secure-boot signatures are not generated, and nothing is flashed.
- Names are at most 16 characters without commas; a table holds at most 95 partitions.

## Troubleshooting

| Message | Meaning |
|---|---|
| not a full dump, a partition table or an NVS image | Wrong file, or a dump that does not start at flash offset 0 |
| Not a valid partition table: bad entry magic | The table is damaged; the previous file stays open |
| The table MD5 entry does not match | The table was changed or corrupted after it was built |
| Every page is erased | This NVS partition has never been written |
| Most entries fail their CRC | Probably encrypted, or the wrong partition |
| The dump ends inside this partition | The dump was read short; read the whole chip |
| must stay exactly N bytes | String edits keep their length |
`,
};
