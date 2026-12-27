export default {
  id: 'elf-size',
  toolId: 'elf-size',
  category: 'analysis',
  title: 'ELF / Map Size Analyzer: FLASH and RAM budget from ELF and GNU ld maps',
  summary: 'Offline firmware size profiler. Usage bars against region limits, treemap, symbol and object tables and a build-to-build diff from ELF files and GNU ld maps. Nothing is uploaded.',
  tags: ['ELF', 'Map file', 'Firmware size', 'FLASH', 'RAM', 'bss', 'arm-none-eabi-size', 'Symbol table', 'Treemap', 'Binary diff', 'Linker map', 'Demangle'],
  readTime: '8 min read',
  content: `
# ELF / Map Size Analyzer

A firmware size profiler that answers "where did my flash and RAM go?". It stands in for tools such as the STM32CubeIDE Build Analyzer, Bloaty or Zephyr's ROM and RAM reports: usage bars against region limits, a treemap, symbol and object tables, and a diff between two builds. Everything runs in the browser and no file is uploaded.

## What you need

- A firmware build folder containing an **ELF** (\`.elf\`, \`.axf\`, \`.out\`, 32 or 64 bit, either byte order) and/or a **GNU ld map** (\`.map\`). Arduino, ESP-IDF, Zephyr and STM32CubeIDE all use GNU ld. To create a map yourself, add \`-Wl,-Map=app.map\` to the link flags.
- Any current browser. No hardware and no drivers.

| File | What it gives you |
| --- | --- |
| Map | The linker's own memory regions and limits, sizes per library and object file |
| ELF | Every symbol with its size and address, sections, program headers |
| Both | All of the above (recommended) |

![The tool before anything is loaded](/wiki/shots/elf-size-start.png)

## How to check your flash and RAM budget

1. Press **Choose ELF and/or .map** on **Build A**, or drop the files on it. You can select the ELF and the map together. The type is detected from the content, not the name. The budget bars appear, using the limits from the map.

![Build A loaded from a map, with FLASH and RAM bars](/wiki/shots/elf-size-load-a.png)

2. Read the bars. Each shows used bytes, the limit, the percentage and the free space. A bar turns amber above 75% and red above 90%, and says **OVER by** when the build does not fit.

3. If you load only an ELF, it records no limits. Type your part's sizes into the **limit** boxes (\`512K\`, \`1M\`, \`0x20000\` and plain byte counts all work; K means 1024).

![FLASH and RAM limits typed for an ELF without a map](/wiki/shots/elf-size-limits.png)

## How to try it without a build

1. Press **Load example**. Two made-up versions of a small "weather-node" firmware are loaded as build A and build B. A notice stays on screen and the lamp reads **SAMPLE**. Loading your own file removes all of the example data.

![The example builds loaded](/wiki/shots/elf-size-example.png)

## How to find what is large

1. Open **Treemap**. Box area is proportional to bytes. Click a box for its full path, size and share. With an ELF the tree is region, section, symbol. With a map it is section, library, object. Use the region filter to show only FLASH or only RAM.

![Treemap with the largest font table selected](/wiki/shots/elf-size-treemap.png)

2. Open **Symbols** for the ranked list. Click any column heading to sort by it, and click again to reverse. When build B holds an ELF, **Change in B** shows how each symbol moves.

![Symbol table sorted by size](/wiki/shots/elf-size-symbols.png)

3. Narrow the list with the name filter and the type, binding, region and section menus. C++ names are demangled, so you can search for \`net::\`.

![Symbols filtered to the net namespace](/wiki/shots/elf-size-symbols-filter.png)

4. Tick **group by namespace** to total the sizes per C++ namespace. C functions and data fall under \`(no ::)\`.

![Sizes grouped by C++ namespace](/wiki/shots/elf-size-namespaces.png)

## How to find which library costs the most

1. Open **Objects** (needs a map). The left table totals each archive or loose object file.

![Sizes per library and per object file](/wiki/shots/elf-size-objects.png)

2. Click a library to list only the object files pulled from it. Click it again to show all.

![Objects inside libmbedtls.a](/wiki/shots/elf-size-library.png)

## How to compare two builds

1. Load the **old** build into **Build A**.

![The old build in A](/wiki/shots/elf-size-load-a.png)

2. Load the **new** build into **Build B**. Each bar gains the new build's figure, with growth drawn in red and freed space in green. **Swap A/B** exchanges the two.

![Both builds loaded, with growth on the bars](/wiki/shots/elf-size-load-b.png)

3. Open **Compare**. Rows are sorted by growth. Choose symbols, sections, object files or libraries, filter by status (changed, grew, shrank, added, removed, all) or by a minimum change in bytes, and export the result as CSV. Symbol and section diffs need an ELF in both builds; object and library diffs need a map in both.

![Symbol diff, largest growth first](/wiki/shots/elf-size-compare.png)

4. Back on **Treemap**, press **Highlight growth**. The map now draws build B: red grew, amber is new, green shrank, grey is unchanged. Removed items are not in build B, so look for them in **Compare** with the "removed" filter.

![Treemap coloured by change since build A](/wiki/shots/elf-size-growth.png)

## How to share the result

1. Press **Copy report** to copy a Markdown summary for a pull request or a chat: files, memory budget, and the largest growth and reductions. **Save report** downloads the same text. A report made from the example says it is sample data.

![The report copied to the clipboard](/wiki/shots/elf-size-report.png)

## Reference

| Control | Purpose |
| --- | --- |
| Load example | Load the two made-up builds |
| Swap A/B | Exchange old and new |
| Clear all, or the bin on a build | Forget loaded files |
| Sections tab | ELF sections with address, load address (LMA), FLASH and RAM bytes; program headers; map regions and output sections |
| demangle C++ | Show qualified C++ names; hover a name for the raw symbol |
| Export CSV | Download the current table. Values that a spreadsheet would run as formulas are prefixed with an apostrophe |

![The Sections tab](/wiki/shots/elf-size-sections.png)

## How the totals are counted

| Total | From a map | From an ELF |
| --- | --- | --- |
| FLASH | Sections placed in, or loaded from, the flash region | Every loaded section with file contents: code, constants and the initial image of .data |
| RAM | Sections that run in the RAM region | Writable loaded sections: .data, .bss, .noinit |

Debug, comment and attribute sections take no memory and are ignored. Sections named like .bss, .noinit, heap or stack are not charged to flash, even when the linker prints a load address for them. With both files loaded the bars use the map.

## Limits

- **Simple demangling only.** Qualified names, constructors, destructors and vtables are decoded. Parameter types are omitted and templates show as \`<>\`. Unusual manglings stay raw.
- **GNU ld maps only.** LLD, IAR and Keil formats are not parsed.
- **No DWARF.** There is no source file or line information, and symbol sizes exclude padding and alignment.
- **Code that runs from RAM** (for example ESP32 IRAM) is executable but not writable, so ELF totals count it as FLASH only. Use the map's regions for those parts.
- **Large builds.** Files are read into memory. The treemap draws at most 600 boxes (the last one sums the rest) and long tables show the first rows; CSV export has everything the filters match.

## Troubleshooting

![A raw binary is refused with a hint](/wiki/shots/elf-size-rejected.png)

| Symptom | Cause | Fix |
| --- | --- | --- |
| "a flashable image has no size information" | You chose a \`.bin\`, \`.hex\`, \`.uf2\` or \`.dfu\` | Load the ELF or map from the build folder |
| "ELF file is truncated or corrupt" | The file is incomplete | Rebuild and choose it again |
| "Not a GNU ld map file" | The text is another linker's map, or not a map | Build with GNU ld and \`-Wl,-Map=\` |
| Symbol table is empty | The ELF is stripped | Use the unstripped ELF |
| No bars, only "No limit set" | ELF without a map | Type the limits, or load the map too |
| **Highlight growth** is greyed out | Build B lacks the same kind of file | Load the same type (ELF or map) into B |

## Related tools

- **Hash & HMAC Calculator** checks that a firmware image matches its published digest.
`,
};
