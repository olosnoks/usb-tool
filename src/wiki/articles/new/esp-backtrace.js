export default {
  id: 'esp-backtrace',
  toolId: 'esp-backtrace',
  category: 'core',
  title: 'ESP Backtrace Decoder — Turn an ESP32 or ESP8266 Crash into File and Line',
  summary: 'Step-by-step offline crash decoding: load the firmware .elf, paste a serial log, and read the exception in plain words, the call stack with file:line, registers and each core. Includes a made-up example crash.',
  tags: ['ESP32', 'ESP8266', 'Backtrace', 'Crash', 'Guru Meditation', 'Exception Decoder', 'addr2line', 'DWARF', 'ELF', 'RISC-V', 'Xtensa', 'Panic', 'Stack Trace', 'idf.py monitor', 'Demangle'],
  readTime: '9 min read',
  content: `
# ESP Backtrace Decoder

When an ESP32 or ESP8266 crashes it prints raw addresses. The **ESP Backtrace Decoder** turns them into function names and source lines using the firmware **.elf** from the build that crashed. It is the browser version of an exception decoder: what \`idf.py monitor\` does with \`addr2line\`, or what the Arduino "EspExceptionDecoder" does. Your crash text and ELF are never uploaded.

## What you need

| Item | Where it comes from | Required? |
|---|---|---|
| Crash text | Your serial monitor, a log file you open and copy, or the app's shared serial port | Yes |
| Firmware \`.elf\` | ESP-IDF: \`build/<app>.elf\`. Arduino or PlatformIO: the \`.elf\` in the build folder | No, but without it you only see addresses |
| Browser | Any current browser. Live serial capture needs Web Serial (Chrome or Edge on desktop) and the usual USB-serial driver for your board | - |

The ELF must be from **the same build** that crashed. Another build moves every address and gives believable but wrong names.

## The screen

![The empty decoder: ELF slot and crash text on the left, results on the right](/wiki/shots/esp-backtrace-start.png)

- **ELF slot** (top left): open or drop the \`.elf\`.
- **Crash text** (left): paste here, or fill it from the serial port.
- **Results** (right): the exception, then the *Call stack*, *Registers*, *Stack scan*, *Lookup* and *Notes* tabs.
- **Status lamp** (top right): *No crash loaded*, *ELF ready*, *Decoded*, *Addresses only* (no ELF), *Wrong ELF* (different chip family), *Not a crash dump*, *Bad ELF* or *SAMPLE*.

## How to decode a crash

1. Press **Choose .elf file** (or **Open** in the ELF slot, or drop the file on the slot). The slot shows the architecture, function count and whether file:line is available.

![ELF loaded and waiting for crash text](/wiki/shots/esp-backtrace-elf.png)

2. Paste the crash into **Crash text**. Paste as much of the log as you like. The decoder starts at once. Monitor time prefixes such as \`12:00:01.123 ->\` and colour codes are ignored.

![A pasted LoadProhibited crash decoded to four frames](/wiki/shots/esp-backtrace-paste.png)

3. Read the **Exception** box: the cause name, what it means, and for memory faults what the fault address suggests (NULL pointer, a member offset from NULL, freed heap pattern). Then read the **Call stack** from the top: frame 0 is where it crashed.
4. Press **Copy report** for a text version to paste into an issue, or **Save report** to download it.

## How to capture a crash from the serial port

1. Connect your board with **Connect** in the app's taskbar, at the baud rate of its console.
2. Keep this tool open and reproduce the crash. Text is buffered only while the tool is open and the port is connected.
3. Press **Use latest from serial**. The most recent crash block is copied into *Crash text*.

![The toolbar with Use latest from serial, and the buffer count over the crash text](/wiki/shots/esp-backtrace-elf.png)

**Clear buffer** forgets what has been received; do it before reproducing a crash so you know the next one is new.

## How to try it with the example

1. Press **Load example**. A made-up ELF and a serial log with two crashes are loaded, a *Simulated data* banner appears and the lamp reads **SAMPLE**. The serial buttons are off.

![The example: a NULL pointer read in sensor::Store::push](/wiki/shots/esp-backtrace-example.png)

2. Press **Exit example** to get your own text and ELF back. Opening your own ELF also leaves the example.

## How to inspect frames, crashes and cores

1. Click a row in **Call stack**. The strip under the table shows the full function name, the mangled C++ name, the full source path and which address was looked up.

![Details of frame 1](/wiki/shots/esp-backtrace-frame.png)

2. If the log holds more than one crash, pick one under **Crashes in log**. The latest is shown first.

![The earlier watchdog crash selected](/wiki/shots/esp-backtrace-crashes.png)

3. If a crash dumps both cores, switch with **Core 0 / Core 1**. Each core has its own registers and stack.

![Core 1 of the watchdog crash](/wiki/shots/esp-backtrace-core.png)

4. Open **Registers**. Any value that points into code is named. A0 (Xtensa) and RA (RISC-V) are return addresses and are marked.

![Register table with PC and A0 resolved](/wiki/shots/esp-backtrace-registers.png)

## How to look up a single address

1. Open the **Lookup** tab (after decoding a crash, with an ELF loaded).
2. Type an address from a log line and press **Look up**. An Xtensa value starting 0x8 or 0xC is treated as a raw return address and mapped to its call.

![Looking up one address](/wiki/shots/esp-backtrace-lookup.png)

## Without an ELF

You still get the exception, its explanation, the fault address and the raw addresses. **Notes** says what is missing and why.

![No ELF: the call stack shows addresses only](/wiki/shots/esp-backtrace-no-elf.png)

![Notes for a crash pasted without an ELF](/wiki/shots/esp-backtrace-notes.png)

## Narrow windows

The panes stack, and file:line moves under the function name.

![The decoder in a narrow window](/wiki/shots/esp-backtrace-narrow.png)

## Supported crash formats

- **ESP32, S2, S3 (Xtensa):** \`Guru Meditation Error\` banner, \`Core N register dump:\`, \`Backtrace: PC:SP ...\` (also when wrapped over lines). \`|<-CORRUPTED\` is flagged.
- **ESP32-C3, C6, H2 (RISC-V):** MEPC, RA, MCAUSE, MTVAL and the \`Stack memory:\` dump.
- **ESP8266 (Arduino SDK):** \`Exception (n):\` or \`Fatal exception (n):\` with \`epc1\`, \`excvaddr\` and \`stack>>>\`.
- **ESP-IDF abort and assert:** \`abort() was called at PC ...\`, \`assert failed: ...\`.
- **Reset reason:** \`rst:0x.. (NAME)\` or \`rst cause:N\`.

## How addresses are looked up

- **Frame 0** is the faulting instruction. ESP-IDF prints it in the Backtrace line as PC minus 3, so the exact PC register is used.
- **Later Backtrace entries** are already call addresses (the chip converts them) and are looked up as printed, as \`idf.py monitor\` does.
- **Raw return addresses** are moved back to the call: Xtensa \`((ra & 0x3FFFFFFF) | 0x40000000) - 3\`, ESP8266 \`ra - 3\`, RISC-V \`ra - 1\`.
- **Stack scan** words are looked up exactly and are candidates, not proven frames.

C++ names are demangled to \`namespace::Class::method\`. Parameter types are left out and template arguments show as \`<>\`. A name the demangler does not understand is shown as it is in the ELF.

## Limits

- **No stack unwinding.** You see the frames the chip printed, plus candidates from a stack dump. RISC-V panics print no Backtrace line, so you get MEPC, RA and candidates.
- **No source code view.** File and line are shown; open the file in your editor.
- **Line info needs debug info** (\`-g\`). DWARF 2 to 5 is read; compressed debug sections and some forms fall back to function names, and *Notes* says so.
- **Stripped ELF:** no symbol table means no function names.
- **Serial buffer:** last 200,000 characters, only while the tool is open and the port connected.
- **Not tested against a physical board in this app.** It is checked with test ELF files and crash text in the ESP-IDF and ESP8266 formats. Compare one crash from your build with \`idf.py monitor\` before relying on it.

## Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Names are nonsense or \`??\` | ELF from another build | Use the \`.elf\` of the exact build that crashed |
| Names but no file:line | Built without \`-g\` | Rebuild with debug info; see *Notes* |
| Lamp says *Wrong ELF* | ELF is for the other chip family | Open the ELF for the chip that crashed |
| *Not a crash dump* | Only ordinary log lines were pasted | Copy from the Guru Meditation or Exception line to the end |
| Serial button finds nothing | Tool closed or port not connected at the crash | Connect first, then reproduce |
| Frames after *CORRUPTED* look wrong | The stack was overwritten | Trust only the frames before it |

## Related tools

- **Terminal & Console:** the same serial port, for watching the log live.
- **ELF / Map Size Analyzer:** FLASH and RAM use of the same ELF.
- **Firmware Flasher:** put the matching build back on the board.
`,
};
