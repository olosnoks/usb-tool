/**
 * Core Operations Wiki Articles — Exhaustive Technical Engineering Manual
 * Covering Terminal & Console, Firmware Flasher, and Hardware Controls & Bootstrapping
 * Sourced directly from Espressif ESP-IDF ROM specs, W3C WebSerial, and DENX U-Boot architecture.
 */

export const CORE_ARTICLES = [
  {
    id: 'workspace',
    toolId: null,
    category: 'core',
    title: 'Using the Workspace — Windows, Tiling & Shortcuts',
    summary: 'How the app itself works: the Start menu, the windowed desktop (drag, resize, minimize, maximize, tiling and snap), running more than one tool at once, per-window zoom, themes, the command palette, the terminal drawer, and every keyboard shortcut.',
    tags: ['Workspace', 'Windows', 'Tiling', 'Snap', 'Zoom', 'Shortcuts', 'Start Menu', 'Command Palette', 'Getting Started'],
    readTime: '9 min read',
    content: `
# Using the Workspace

Skon's USB Tool is a **windowed workspace**, like a tiny desktop inside your browser tab. Every tool opens in its own window, and several tools can run at once — each one talking to its own device. This guide explains the interface itself; the other articles cover the individual tools.

> **Browser:** the hardware tools use the WebUSB, WebSerial, WebHID and Web Bluetooth APIs, which only exist in Chromium-based desktop browsers — **Google Chrome, Microsoft Edge, Brave or Opera**. Firefox and Safari can read the docs but cannot open devices.

---

### 1. The Start menu — opening tools

Click the **START** button at the left end of the taskbar (or press \`Alt\` + \`S\`) to open the Start menu. It pops up from the taskbar like the classic Windows menu.

- **Categories** are listed in the menu. Hover or click one to open its sub-list as a flyout to the right; sub-categories cascade further. On narrow screens the flyouts stack instead.
- **Click a tool** to open it in a window. A tool you already opened is brought to the front instead of opening a second copy.
- **Search** with the box at the top ("Type to search tools"). While you type, the menu shows a ranked list of matches with each tool's category. \`Ctrl\` + \`K\` still opens the command palette.
- **Keyboard:** \`↑\` / \`↓\` move, \`→\` or \`Enter\` opens a category or launches a tool, \`←\` goes back a level, \`Esc\` clears the search and then closes the menu.
- **Recent** shows the last five tools you launched, and **All tools** lists everything in one flat list.
- The footer has shortcuts to the Wiki, the Pinouts reference and Chip Intelligence.
- Entries marked **DEMO** are interface previews without hardware support yet.

---

### 2. Windows

Each tool lives in a window you can move, size and stack like any desktop app.

- **Move:** drag the title bar.
- **Resize:** drag any edge or corner.
- **Minimize / maximize / close:** the buttons at the right of the title bar. Minimize parks the window on the taskbar; the tool keeps running and its device stays connected. Double-clicking the title bar also toggles maximize.
- **Focus:** click anywhere on a window to bring it to the front. The focused window has a coloured border.
- **Taskbar:** the strip along the bottom has the **Start** button, then lists every open window. Click an entry to focus or restore it. On the right are **Tile** (arrange all windows in a grid), **Cascade** (stack them diagonally) and **Close all**.

Your whole layout — window positions, sizes, zoom and which tools are open — is saved and restored the next time you visit.

---

### 3. Tiling & snapping

To put two tools side by side, **drag a window to an edge or corner of the desktop** and drop it. A cyan preview shows where it will land:

| Drop zone | Result |
| :--- | :--- |
| Left edge | Fills the left half |
| Right edge | Fills the right half |
| Top edge | Maximizes |
| Any corner | Fills that quarter |

You can also tile the focused window from the keyboard:

| Shortcut | Action |
| :--- | :--- |
| \`Ctrl\` + \`Alt\` + \`←\` | Left half |
| \`Ctrl\` + \`Alt\` + \`→\` | Right half |
| \`Ctrl\` + \`Alt\` + \`↑\` | Maximize |
| \`Ctrl\` + \`Alt\` + \`↓\` | Restore |

The taskbar's **Tile** button does the same for every open window at once.

---

### 4. Running more than one of the same tool

Sometimes you want two of the same tool — for example two PortaPack receivers, each on a different HackRF. There are two ways to open another instance:

- Click the **duplicate** button in a window's title bar (the copy-plus icon, left of minimize).
- **Alt-click** (or Ctrl-click) the tool in the Start menu.

Each instance is fully separate, with its own device connection, and is numbered in its title and on the taskbar — "PortaPack Mayhem SDR (2)". A plain Start-menu click still just focuses the first instance, so you never open extra windows by accident.

> A few tools keep some state shared across instances (for example the Mayhem tool's ADS-B aircraft list). Tuning, audio, capture and the like are always per window.

---

### 5. Zooming a tool

Each window has its own **content zoom**, separate from the browser's page zoom, so you can make one tool's text larger without affecting anything else.

- Use the **−** and **+** buttons in the title bar, or hold \`Ctrl\` and scroll the mouse wheel over the window.
- The percentage button toggles **FIT**, which scales the tool so its full layout fits the window width — handy after snapping a tool into a narrow half or quarter.

Because tools respond to their **window** size (not the screen), a tool in a quarter-screen tile automatically switches to its compact layout.

---

### 6. Themes

The header has a colour-theme dropdown (with a swatch preview) that restyles the whole app. It offers the popular editor palettes — Dracula, One Dark Pro, GitHub Dark, Monokai Pro, Night Owl, Tokyo Night, Nord, Solarized, Palenight, Ayu, SynthWave '84 and Catppuccin — plus the default. Your pick is remembered. The Mayhem receiver additionally has its own waterfall colour themes.

---

### 7. The command palette & the terminal drawer

- **Command palette** — press \`Ctrl\` + \`K\` (or \`⌘\` + \`K\`) to open a searchable list of every tool and common action: connect, disconnect, clear logs, set baud, export the session, open the pinouts or chip-intelligence references, and jump to any tool.
- **Terminal drawer** — press \`Ctrl\` + backtick (the \`~\` key) or \`Ctrl\` + \`J\` (or click **SERIAL** in the header) to drop a live serial console down from just below the header, above whatever tool you are using, so you can watch raw output without leaving the current window.
- **Workspace presets** — \`Alt\` + \`1\` … \`Alt\` + \`6\` jump to the preset layouts shown in the header.

---

### 8. Keyboard shortcuts at a glance

| Shortcut | Action |
| :--- | :--- |
| \`Ctrl\` + \`K\` | Command palette |
| \`Alt\` + \`S\` | Start menu |
| \`Ctrl\` + backtick or \`Ctrl\` + \`J\` | Toggle the terminal drawer |
| \`Alt\` + \`1\`…\`6\` | Workspace presets |
| \`Ctrl\` + \`Alt\` + \`←\` / \`→\` | Tile the focused window to the left / right half |
| \`Ctrl\` + \`Alt\` + \`↑\` / \`↓\` | Maximize / restore the focused window |
| \`Ctrl\` + mouse wheel (over a window) | Zoom that tool |
| Double-click a title bar | Maximize / restore |
| Alt-click a Start-menu tool | Open another instance |

---

### 9. First-time device tips

- When you click **Connect** in a tool, the browser shows a device chooser. Nothing happens until you pick a device there and confirm — the page cannot see your hardware otherwise.
- On **Windows**, some devices (the HackRF, many WebUSB gadgets) need the generic **WinUSB** driver bound with **Zadig** before the chooser can open them. Each tool's own guide says when this is needed.
- Only one browser tab (or desktop app) can hold a given device at a time. If a connect fails with the port "in use", close other tabs or apps that might have it open.
- A tool keeps its device while its window is minimized, so you can tuck a long capture out of the way and keep working.
`
  },
  {
    id: 'terminal',
    toolId: 'terminal',
    category: 'core',
    title: 'Terminal & Console — Serial Monitor, Capture and Baud Hunter',
    summary: 'Step-by-step how-tos for the serial terminal: connect, read the log in four views, send commands and macros, capture to file, find an unknown baud rate and send checksummed frames.',
    tags: ['Terminal', 'WebSerial', 'Baud Rate', 'ANSI', 'Hex Stream', 'Logging', 'Macros', 'UART', 'Debugging'],
    readTime: '18 min read',
    content: `
# Terminal & Console — Serial Monitor and Baud Hunter

The **Terminal & Console** is a serial terminal that runs in the browser. It does the job of a desktop program such as PuTTY, CoolTerm or RealTerm: a settings strip, a timestamped log with line and hex views, a send bar with history and macros, capture to file, and RX/TX counters. It talks to the port through the **Web Serial API** (WebUSB serial on Android, or Bluetooth LE serial through the header's **BLE** button).

---

### 1. What you need

- **Browser:** Chrome, Edge or Opera on a desktop. Firefox and Safari have no Web Serial.
- **Hardware:** a board with a USB serial port, or a USB-UART adapter (CH340, CP2102, FT232R) wired to the target.
- **Driver:** some adapters need the maker's driver on Windows or macOS. A charge-only cable will not work.
- **No hardware?** Press **Replay sample log**. It loads an invented boot log so you can try every view. The lamp reads **SAMPLE**, a "Simulated data" banner stays visible, and nothing can be sent. It is disabled while a port is connected.

---

### 2. How Serial (UART) Works Under the Hood

Unlike SPI or I2C, UART is **asynchronous** — there is no shared clock wire between the computer and the device. Both sides must independently agree on the exact timing of each transmitted bit.

#### The Physical Layer (RS-232 vs TTL)
- **TTL Serial (3.3V / 5V)**: Modern microcontrollers use TTL logic levels. A digital \`1\` (Mark/Idle) is +3.3V (or +5V), and a digital \`0\` (Space) is 0V (GND).
- **RS-232 (+12V / -12V)**: Legacy serial ports invert and amplify voltages (-12V is \`1\`, +12V is \`0\`). *Never connect raw RS-232 to an ESP32 without an RS-232 transceiver (e.g. MAX3232), or you will destroy the chip!*

<details>
<summary>Deep-Dive: UART Frame Timing, Bit Anatomy & Sampling Calculations</summary>

Every character sent over UART is encapsulated in a strict framing envelope:
1. **Idle Line**: Held continuously at logical HIGH (+3.3V).
2. **Start Bit (1 bit)**: The transmitter drives the line LOW (0V) for exactly 1 bit duration. This falling edge triggers the receiver's internal hardware timer.
3. **Data Bits (8 bits)**: Transmitted Least Significant Bit (LSB) first to Most Significant Bit (MSB).
4. **Parity Bit (None)**: Optional error checking bit (Rare in modern hardware, default: 'None').
5. **Stop Bit (1 bit)**: Pulled HIGH (+3.3V) to reset the receiver's state machine.

#### Bit Duration Formula:
\`\`\`text
Bit Duration (Seconds) = 1 / Baud Rate
\`\`\`
- At **9,600 baud**: 1 bit = \`104.16 microseconds\`.
- At **115,200 baud**: 1 bit = \`8.68 microseconds\`.
- At **921,600 baud**: 1 bit = \`1.085 microseconds\`.

The receiver samples the line at **16x oversampling** (sampling in the dead center at the 8th clock tick) to ensure noise immunity. If the clocks diverge by more than **3.0%**, sampling drifts into adjacent bit boundaries, turning text into garbage!
</details>

---

### 3. Hardware Wiring Guide (Beginner Friendly)

If connecting an external USB-to-UART bridge (CH340, CP2102, FT232R) to a bare microcontroller or GPS module:

| USB-UART Adapter Pin | Target Device Pin | Rationale |
| :--- | :--- | :--- |
| **GND (Ground)** | **GND (Ground)** | **MANDATORY.** Provides the 0V reference voltage. Without common ground, communication is 100% impossible. |
| **TXD (Transmit)** | **RXD (Receive)** | The adapter's output wire must connect to the target's input wire (Crossed). |
| **RXD (Receive)** | **TXD (Transmit)** | The adapter's input wire must connect to the target's output wire (Crossed). |
| **3.3V / 5V (Power)** | **VCC / VIN** | Only connect if you want to power the board from the USB adapter. Verify logic voltage rating! |

> **Beginner Trap #1 — The TX/RX Reversal**:
> If you connect TX to TX and RX to RX, no data will flow. Think of TX as a mouth and RX as an ear. Mouth connects to ear!

> **Beginner Trap #2 — Missing Common Ground**:
> If your microcontroller is powered by an external battery or wall adapter, you MUST still run a ground wire between the USB adapter's GND and the microcontroller's GND. Without a shared 0V reference, the logic voltages float unpredictably.

---

### 4. How to connect and read the log

1. Open the tool. With no port the lamp reads **Offline** and the log says **No serial data yet**.

![Empty state: settings strip on top, Connect port as the main action](/wiki/shots/terminal-start.png)

2. Set **Baud**, **Data**, **Parity**, **Stop** and **Flow** in the settings strip, plug the device in, then press **Connect port** and pick the port in the browser's list. The lamp changes to **Connected 115200 8N1** (your settings) and the device's output fills the log. The screenshot below shows the same layout with the sample log, because a screenshot cannot open a real port.

![A log with timestamps and RX/TX tags, the byte stream on the right and the status bar below](/wiki/shots/terminal-sample.png)

3. Press **LINES** to join the received chunks into whole lines. A line with no ending yet is marked with three dots.

![Lines view from the top of the boot log, with ANSI colours](/wiki/shots/terminal-lines.png)

4. Press **HEX** for a dump of every chunk: time, direction, offset, up to 16 bytes and their ASCII.

![Hex view](/wiki/shots/terminal-hex-view.png)

5. Press **Δt TIMELINE** to see the time between rows, the length of each and its first bytes. The deltas come from the arrival time recorded for each chunk. The button next to PAUSE becomes **CSV**.

![Timeline view with real arrival deltas](/wiki/shots/terminal-timeline.png)

6. Type in the search box. Matches are highlighted, the counter shows your position, and **FILTER** hides the other rows. \`.*\` switches to regular expressions.

![Searching the log for a word](/wiki/shots/terminal-search.png)

---

### 5. How to send commands

1. Choose the **TX end** in the settings strip: **CRLF** (AT modems and most CLIs), **LF** (Linux shells), **CR** (U-Boot, MicroPython), **None** or **Hex Bytes** (the text is read as hex, such as \`55 AA 01\`).

![TX end sits in the settings strip](/wiki/shots/terminal-sample.png)

2. Type in the send bar and press **SEND** or Enter. **Up/Down** or the **History** list recall the last 50 commands. The **Keys** buttons send Ctrl-C, Ctrl-D, Ctrl-Z and ESC.

![Send bar, History list and Keys buttons](/wiki/shots/terminal-sample.png)

3. Press **TOOLS** to open the drawer: local echo, the received line ending used by Lines view, send-file, new macros and highlight rules.

![The TOOLS drawer above the send bar](/wiki/shots/terminal-tools.png)

4. Make a macro: enter a **Name** and **Text** (\`\\r\`, \`\\n\` and \`\\xNN\` are expanded) and press **Save macro**. It takes the current TX end. **Import** and **Export** move macros as JSON. Macros are kept in this browser.

![Imported macros appear as one-click buttons above the send bar](/wiki/shots/terminal-macros.png)

5. To send a file, choose **per char** or **per line**, a delay in ms, then **Choose file**. Raise the delay if the device drops bytes. **Cancel** stops between units.

![Send file controls in the TOOLS drawer](/wiki/shots/terminal-tools.png)

6. For a shell or REPL, switch to **Interactive**. Click the screen and every key goes to the device, including arrows, Tab and Ctrl combinations. It is a small built-in emulator: cursor movement, erase, 16 colours and the alternate screen, but no scroll regions, 256 colours or mouse.

![Interactive mode, shown here before a port is connected](/wiki/shots/terminal-interactive.png)

---

### 6. How to inspect bytes and highlight events

1. In the **Byte stream** pane, type hex in **Find hex** to mark matching bytes, and click any byte to see its offset, direction, decimal, binary and ASCII value. **8-Byte / 16-Byte** changes the row width; **HEX** and **C[]** copy the bytes.

![A found byte sequence and the byte inspector](/wiki/shots/terminal-byte.png)

2. In **TOOLS**, enter a regular expression under **Highlight** and press **Add rule**. Matching rows are tinted in the Stream view and the rule is remembered.

![A highlight rule for errors](/wiki/shots/terminal-highlight.png)

---

### 7. How to capture to a file

1. You can start a capture before or after connecting; starting first catches the boot messages. It is disabled while the sample log is showing.

![Capture to file sits beside the format list](/wiki/shots/terminal-start.png)

2. Pick **RAW** (the exact bytes), **TEXT+TS** (timestamped lines) or **HEX+TS** (timestamped hex) beside **Capture to file**.

![The capture format list, RAW selected](/wiki/shots/terminal-start.png)

3. Press **Capture to file** and choose where to save. Every received byte is written as it arrives, even while the view is paused. Sent bytes are not written.

![Capture to file and the Stop capture flow start from this button](/wiki/shots/terminal-start.png)

4. Press **Stop capture**. Disconnecting also closes the file. The browser writes the file to disk when it is closed, so do not close the tab mid-capture.

![Export is the one-off copy of the log](/wiki/shots/terminal-sample.png)


For a one-off copy of what is on screen, press **Export** (or **CSV** in the timeline).

---

### 8. How to find an unknown baud rate

1. Connect at any rate, then open **Baud Hunter**.

![The Baud Hunter pane (sample mode)](/wiki/shots/terminal-hunter.png)

2. Choose **Active (CR LF)** to prompt the device, or **Passive** to only listen.

![The Probe button, top of the pane](/wiki/shots/terminal-hunter.png)

3. Press **RUN BAUD SCAN** and reset the board so it prints. **STOP** ends early. The original rate is restored either way.

![RUN BAUD SCAN, greyed out here because no port is open](/wiki/shots/terminal-hunter.png)

4. Read the table. A readable rate scores high. Press **Apply** to reopen the port at it. The sample results below are computed from invented bytes.

![Baud Hunter results (sample data): 115200 scores highest](/wiki/shots/terminal-hunter.png)

<details>
<summary>How the score is worked out</summary>

For each of 9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800 and 921600 the port is reopened and sampled for about 400 ms. The score uses the share of printable bytes and the Shannon entropy (text is usually 3 to 5.8 bits per byte), with a penalty when most bytes are \`0x00\` or \`0xFF\`. Framing errors are not counted because Web Serial does not report them.
</details>

---

### 9. How to send a checksummed frame

1. Open **Protocol Injector**, type the payload bytes and pick a checksum: Modbus CRC-16 (either byte order), Sum8, two's-complement Sum8, XOR, CRC-16 CCITT, or none. The frame preview shows the checksum bytes highlighted.

![The frame sender with a Modbus CRC (sample mode, so sending is off)](/wiki/shots/terminal-injector.png)

2. Save frames you reuse: give a name and press **SAVE**, or start from a preset.

![A preset applied and saved under your own name](/wiki/shots/terminal-injector-preset.png)

3. With a port connected, press **INJECT HEX FRAME TO SERIAL BUS**. The frame appears in the log as TX.

![The inject button under the frame preview](/wiki/shots/terminal-injector.png)


---

### 10. Reference

| Control | What it does |
| :--- | :--- |
| Baud, Data, Parity, Stop | Set before connecting, or change while connected (the port is reopened). Not for Bluetooth. |
| Flow | None or RTS/CTS. Change it while disconnected. |
| STREAM / LINES / HEX / Δt TIMELINE, ALL / RX / TX | Log view and direction filter. |
| Clock, down arrow, PAUSE | Timestamps, follow new data, freeze the view (data is still recorded). |
| Trash, Ctrl+L | Clear the log. |
| Status bar | Line settings, RX/TX byte counts and rate, **Zero**, DTR and RTS toggles, 250 ms **Break**, and CTS/DSR/DCD/RI lamps. |

The log keeps the newest 1,500 chunks and the byte stream the newest 4,096 bytes. For more, use capture to file.

At phone width the panes stack:

![Narrow layout](/wiki/shots/terminal-narrow.png)

---

### 11. Limits

- Web Serial cannot list or open a port you have not picked in the browser's chooser.
- No mark/space parity, 9-bit frames, XON/XOFF setting, Telnet, SSH or virtual ports.
- A port can be held by one program at a time.
- Timestamps are taken when the browser receives a chunk, so they include USB and scheduling delay. They are not a logic-analyser measurement.
- The log views render colour and style codes only; use Interactive for full-screen programs. File transfer protocols (XMODEM and similar) are not built in.

<details>
<summary>Hardware vs Software Flow Control & Line Break Signaling</summary>

High-speed serial streams (>230,400 baud) can overflow microcontroller internal ring buffers:
1. **Hardware Flow Control (RTS / CTS)**: the advanced serial settings offer **Flow Control: none / hardware**, applied when the port is opened (WebSerial \`flowControl: 'hardware'\`). The Hardware Controls tool shows the live CTS/DSR/DCD/RI input lines.
   - **RTS (Request To Send)**: output from the computer.
   - **CTS (Clear To Send)**: input from the device; the target drives it when it can accept data.
2. **Software Flow Control (XON / XOFF)** is not a setting here (WebSerial has no such mode); you can still send \`0x13\` / \`0x11\` bytes with the **Hex Bytes** line ending if a device expects them.
3. **Serial Line Break Signaling**: use **ASSERT n ms UART BREAK** in the **Hardware Controls** tool (50–1000 ms, default 250 ms) to hold TXD low. Useful for bootloader ROMs and some consoles.

</details>

---

### 12. Troubleshooting

| Symptom | Likely cause | Fix |
| :--- | :--- | :--- |
| Garbled characters | Wrong baud rate or framing | Change **Baud** (74880 for the ESP8266 boot ROM) or run Baud Hunter. |
| No port in the chooser | Charge-only cable or missing driver | Use a data cable; install the CH340 or CP210x driver. |
| "Failed to open serial port" | Another program holds it | Close the Arduino IDE, PuTTY or other serial monitors and tabs. |
| Nothing received | TX and RX not crossed, or no common ground | See the wiring guide above. |
| Boot messages then silence | Firmware sleeping or crashed | Press reset; check the power supply. |
| Commands are ignored | Wrong line ending | Try another **TX end**. |
`
  },
  {
    id: 'flasher',
    toolId: 'flasher',
    category: 'core',
    title: 'Firmware Flasher: ESP32 and ESP8266 Flash Download Tool',
    summary: 'Flash ESP chips from the browser: an image table with offsets, MD5 and verify results, a flash map with overlap checks, flash options, a cloud firmware catalog and step-by-step how-tos.',
    tags: ['Flasher', 'ESP32', 'ROM Bootloader', 'Partitions', 'esptool', 'Flash Memory', 'Firmware'],
    readTime: '14 min read',
    content: `
# Firmware Flasher

The **Firmware Flasher** writes firmware into ESP8266 and ESP32-family flash. It stands in for Espressif's Flash Download Tool and the \`esptool.py write_flash\` command: one table of images and offsets, a map of where they land, flash options, a START button and a console. It speaks the ROM bootloader protocol over Web Serial itself, so there is nothing to install.

## What you need

- A desktop Chromium browser (Chrome or Edge) for Web Serial.
- An ESP board on a USB cable that carries data. Boards with a USB-UART bridge (CP210x, CH340, FTDI) may need its driver; native USB boards usually do not.
- Firmware as \`.bin\`, Intel HEX (\`.hex\`) or UF2 (\`.uf2\`), and the offset each file belongs at.

No board? Everything except reading and flashing works without one.

## The screen

| Part | What it does |
| :--- | :--- |
| Toolbar | **Download** and **Cloud catalog** views, layout preset, **Add files**, **Row** (up to 8), **Merge .bin**, **Load sample** |
| Chip header | Chip, flash size, port, baud, **Read chip** and the state box: IDLE, SYNC, ERASE, DOWNLOAD, FINISH, STOPPED, FAIL (SENT for a raw stream) |
| Image table | Enable box, file, image header, offset, size, end address, MD5 of the file and the progress or verify result of each image |
| Flash map | One lane per image on a shared address scale, shared sectors in red, and the partitions if one of the files is a partition table |
| Flash options | SPI mode, SPI speed, flash size, erase all, protocol, baud, compress, block size, reset timing |
| Console | The messages of this tool (they also go to the Terminal log) |
| Bottom bar | **START**, **Stop**, total progress, speed and ETA, or the reason START is off |

![First open: preset rows, no files, START off](/wiki/shots/flasher-empty.png)

## How to flash your own files

1. Pick the layout preset for your chip. It fills in the usual offsets: classic ESP32 has its bootloader at \`0x1000\`; S3, C3, C2 and C6 at \`0x0\`. The ESP32-S2 (\`0x1000\`), C5 and P4 (\`0x2000\`) have no preset: type the offsets.

![The ESP32-S3 / C3 preset](/wiki/shots/flasher-preset.png)

2. Press **Add files** and pick the bootloader, partition table and app together, or drop them on the table. Files are placed by name; you can also press **Choose file** on a row. Intel HEX and UF2 files that carry a start address set the offset.

![Three files loaded, with the flash map and partitions](/wiki/shots/flasher-files.png)

3. Read the messages under the table. A red row blocks START: a bad offset, an offset that is not 4-byte aligned, two images sharing a 4 KB sector, an image past the end of the flash, or an app larger than its partition. Amber rows are warnings.

![A mistyped offset names the bad character](/wiki/shots/flasher-offset.png)

4. Set **Flash options** only if you need them. **Keep** leaves your bootloader header as built. A chosen mode, speed or size is written into the header of the image at the chip's bootloader offset (and its SHA-256 is recomputed), as \`esptool\` does. **Erase all flash first** asks for confirmation.

![Flash options and console](/wiki/shots/flasher-options.png)

5. Press **CONNECT** in the top bar, then **Read chip** to check the chip and flash size before writing. The header fills in and the board is reset back into its application.

6. Press **START**. The tool resets into the bootloader, syncs, detects the chip and flash, raises the baud rate, checks every image against the flash size, writes them in order and asks the chip for the MD5 of each. Each row ends with **MD5 OK** and the state box reads **FINISH**. If an image was built for another chip you are asked before anything is written. **Stop** cancels between blocks; the chip then holds a partial image, so flash again.

(Steps 5 and 6 need a board, so they have no screenshot.)

## How to try it without a board

1. Press **Load sample**. A sample ESP32-S3 with 4 MB of flash and small filler images appear, the lamp reads **SAMPLE**, and reading and flashing are off.

![Sample mode](/wiki/shots/flasher-sample.png)

2. Tick **Storage (misplaced)**. It starts inside the app image, so both rows turn red and the shared sectors are marked on the map.

![An overlap, in the table and on the map](/wiki/shots/flasher-overlap.png)

3. Press **Whole flash** to see the images against the full flash size, then **Exit sample** to get your own rows back.

![The same images on the whole 4 MB](/wiki/shots/flasher-whole.png)

## How to load firmware from the cloud catalog

1. Open **Cloud catalog**. Search, or filter by target and type. The Piglet Wardriver Suite is pinned on top with its own board, build and fork selectors.

![The firmware library](/wiki/shots/flasher-catalog.png)

2. Press **Inspect** (the info button on a table row) to read the notes, features and addresses of a build.

![Details of a build](/wiki/shots/flasher-inspect.png)

3. Press **Load** (or **Load Preset** / **Load into flasher**). The files are downloaded in the browser, GitHub release files through a CORS proxy, and replace the rows of the Download view. Then flash as above.

## How to merge images into one file

1. Load the images and make sure nothing is red.
2. Press **Merge .bin**. One file is saved with every ticked image at its offset and \`0xFF\` in between, to be written at \`0x0\`. The limit is 32 MB, and header options are not applied to it.

![The merged file is saved](/wiki/shots/flasher-merge.png)

## Limits

- ROM bootloader only, no RAM stub: reading flash back is not offered here (use **ESP Flash Dump**).
- **Erase all** works by announcing an erase of the whole flash to the ROM; it needs a detected or chosen flash size and is not available on the ESP8266. It has been tested against a simulated ROM, not on every chip.
- The ESP8266 and USB-Serial/JTAG ports stay at 115200 baud. The ESP8266 ROM cannot report an MD5, so its images read **Not verified**, and it always writes uncompressed.
- ESP32-C5 and P4 are not identified by name; they are flashed as "ESP32-family".
- **Raw UART stream** sends the bytes with no protocol, erase or verify. It can only report what was sent.
- The built-in Proxmark flash manifests are disabled: they have no published SHA-256 hashes.

## Troubleshooting

| Symptom | What to do |
| :--- | :--- |
| "The chip did not answer SYNC" | Hold **BOOT** (IO0), tap **RESET**, keep BOOT held and press **START**. Try a longer reset pulse, another cable or port. |
| Falls back to 115200 | The adapter or cable cannot do the faster rate. Leave **BAUD** at 115200. |
| "verify failed" | Flash again at 115200; if it repeats, the flash chip or power supply is suspect. |
| Board bootloops with "flash read err" | Set **SPI mode** to DIO and **Flash size** to Detect, or use an image built for the board. |
| "past the detected flash" | The layout is for a bigger board. Use a smaller partition scheme. |
| "Port is busy" or cannot open | Close other serial programs; on Linux add yourself to the \`dialout\` group. |

## Partition tables

<details>
<summary>Deep-Dive: Partition Table CSV Syntax & 32-Byte Binary Layout</summary>

The tool does not create or edit partition tables: it writes the \`partitions.bin\` you supply at the offset you give it. For reference, the table stored at \`0x8000\` consists of 32-byte binary structures defining every zone in flash memory:

\`\`\`csv
# Name,   Type, SubType, Offset,  Size, Flags
nvs,      data, nvs,     0x9000,  0x5000,
otadata,  data, ota,     0xe000,  0x2000,
app0,     app,  ota_0,   0x10000, 0x180000,
app1,     app,  ota_1,   0x190000,0x180000,
spiffs,   data, spiffs,  0x310000,0xE0000,
coredump, data, coredump,0x3F0000,0x10000,
\`\`\`

#### 32-Byte Partition Record Bitfields:
- **Bytes 0 - 1**: Magic Word (\`0xAA 0x50\`).
- **Byte 2**: Type (\`0x00\` = App, \`0x01\` = Data).
- **Byte 3**: Subtype (App: \`0x00\` = Factory, \`0x10\` = OTA_0; Data: \`0x00\` = OTA Data, \`0x02\` = NVS, \`0x82\` = SPIFFS).
- **Bytes 4 - 7**: 32-bit Starting Flash Offset (4KB aligned for data, 64KB for apps).
- **Bytes 8 - 11**: 32-bit Partition Size in bytes (4KB aligned).
- **Bytes 12 - 27**: Label string (Null-terminated ASCII, max 16 chars).
- **Bytes 28 - 31**: Flags (Bit 0 = \`1\` for Encrypted).

</details>

## Upstream Project & Engineering Attribution

| Project / Entity | Role & Contribution | Repository / License |
| :--- | :--- | :--- |
| **esptool-js (Espressif Systems)** | Official JavaScript implementation of the Espressif ROM bootloader protocol. Implements SLIP framing, high-speed baud switching, MD5 verification, and stub execution. | [github.com/espressif/esptool-js](https://github.com/espressif/esptool-js) (Apache-2.0) |
| **esptool.py (Espressif Systems)** | Foundational Python flash utility authored by Fredrik Ahlberg, Angus Gratton, and Espressif Systems contributors. Established ROM command opcodes, partition table specs, and register addresses. | [github.com/espressif/esptool](https://github.com/espressif/esptool) (GPL-2.0) |
| **ESP-IDF Partition Table Architecture** | The binary 32-byte partition record specification, MD5 checksum format, and SPI flash mapping defined by Espressif Systems. | [Espressif ESP-IDF Docs](https://docs.espressif.com/projects/esp-idf/) |
`
  },
  {
    id: 'hardware',
    toolId: 'hardware',
    category: 'core',
    title: 'Hardware Controls: DTR/RTS, Bootloader Entry and U-Boot Catcher',
    summary: 'A DTR/RTS front panel with reset and bootloader profiles, timing diagrams, a UART break button, input line lamps and an autoboot prompt catcher.',
    tags: ['Hardware Controls', 'DTR', 'RTS', 'Strapping Pins', 'Bootloader', 'U-Boot', 'ESP32', 'STM32', 'RP2040', 'Arduino'],
    readTime: '8 min read',
    content: `
# Hardware Controls

A front panel for the modem lines of a serial adapter: **DTR** and **RTS** switches with lamps, a UART **break** button, **CTS / DSR / DCD / RI** input lamps, one-press reset and bootloader sequences, and a catcher that halts an autoboot countdown. In hardware terms it replaces a jumper wire on the boot pin, a finger on the reset button and the space bar you hammer while powering up a router.

## What you need

- A browser with Web Serial (Chrome, Edge or Opera on a computer). On Android the app falls back to WebUSB serial.
- A USB-UART adapter or a board with one built in (CP210x, CH340, FTDI and similar), or a board with a native USB serial port.
- For reset and bootloader profiles, DTR and RTS must actually be wired to the reset and boot pins. Most ESP and Arduino development boards do this for you; a bare 3-wire adapter does not.
- The adapter's driver, if your operating system needs one (common for CH340 on macOS and Windows).

No hardware yet? Every profile, timing diagram and editor works with nothing connected; the buttons that would drive a line are disabled and say why.

## Put a board into its bootloader

1. Open **Hardware Controls**. Press **Connect port** and choose your adapter. The lamp at the top changes from **No port** to **Lines ready**.

![The panel before a port is connected](/wiki/shots/hardware-start.png)

2. Press the platform key for your board. When the adapter's USB ID is recognised, one key is marked **suggested** and pre-selected. Nothing runs until you press a button.

![Choosing a platform key](/wiki/shots/hardware-platform.png)

3. Check the timing diagram. A high trace is a released line and a low trace is an asserted one, which is what the pin sees on a typical adapter.

![The diagram for the reset-to-application pulse](/wiki/shots/hardware-reset-mode.png)

4. If a board is slow to reset (large capacitor on EN), lengthen **Reset hold** or **Boot pin hold**. The diagram follows the sliders.

![Longer hold times in the diagram](/wiki/shots/hardware-timing.png)

5. Press **Enter bootloader**. The measured hold of each step appears beside the button and under the diagram. Press **Reset board** to start the application again.

### STM32 wiring

1. Press **STM32**, then say which line drives BOOT0 and tick **invert BOOT0** or **invert NRST** to match your circuit.

![STM32 with BOOT0 on RTS and NRST inverted](/wiki/shots/hardware-stm32-wiring.png)

### ESP32-S / C native USB

1. Press **ESP32-S/C** when the cable goes to the chip's own USB port. The chip re-enumerates, so connect again if the port drops.

![The native USB sequence](/wiki/shots/hardware-native.png)

### Arduino

1. Press **Arduino**. One DTR pulse resets the board and the serial bootloader runs first.

![The Arduino auto-reset pulse](/wiki/shots/hardware-arduino.png)

### RP2040, nRF52, 32u4, Adafruit, Teensy

1. Press **RP2040 & co**, then **Send 1200-baud touch**. The port is opened at 1200 baud, DTR dropped and the port closed. The board re-enumerates (an RP2040 shows up as a drive such as RPI-RP2). If it returns as a serial port, press **Connect new port**.

![The 1200-baud touch profile](/wiki/shots/hardware-touch.png)

## Stop U-Boot autoboot

1. Connect the target's UART, set the header baud rate to its console speed (often 115200) and open **Prompt catcher**.

![The prompt catcher on standby](/wiki/shots/hardware-catcher.png)

2. Choose the **Key to send** (space, Enter, Ctrl+C, Escape or your own text), the **Burst interval**, the prompts to stop on (add your own, such as \`ar7240>\`) and how long to **Give up after**.

![Custom key, extra prompt and a 30 second limit](/wiki/shots/hardware-catcher-setup.png)

3. Press **Start catcher**, then power-cycle the target (or press **Reset board now** if DTR/RTS are wired to its reset). The status goes from **SENDING** to **CAUGHT** as soon as a line ends with one of the prompts, even without a newline. The target's output is shown under the counters and no key is sent after the catch.

![Counters, target output area and prompt commands](/wiki/shots/hardware-catcher-status.png)

4. At the prompt, **printenv**, **version** and **md.b** send those commands; read the replies in the Terminal tool. **Security test: boot with init=/bin/sh** asks for confirmation, then changes the boot arguments in RAM and boots to a root shell. Use it only on equipment you own or are authorised to test.

## Build your own pulse sequence

1. Open **Sequence editor**. Each row sets DTR and RTS to keep, assert or release, then holds for the given time (0 to 5000 ms, up to 64 steps).

![The sequence editor and its diagram](/wiki/shots/hardware-sequence.png)

2. Press **+ step** to add a row and **Remove** to delete one.

![A third step added](/wiki/shots/hardware-sequence-edit.png)

3. Name it and press **Save** to keep it in this browser. **Export JSON** and **Import JSON** move sequences between machines as \`{"name":"...","steps":[{"dtr":false,"rts":true,"waitMs":100}]}\`.

![A saved sequence and its JSON](/wiki/shots/hardware-sequence-library.png)

4. Press **Run sequence** with a port connected. Measured holds appear under the diagram.

## Probe lines by hand

- **DTR** and **RTS** rockers set one line each. They read **not set** until this app drives them: the operating system often asserts both when a port opens, and Web Serial cannot read outputs back.
- **Send break** holds TXD low for the chosen 50 to 1000 ms.
- **CTS, DSR, DCD, RI** lamps are polled every 250 ms.
- **Line log** records switch flips, sequence steps, input changes and catcher results, newest first. **Save CSV** downloads it.

![The line log before anything has happened](/wiki/shots/hardware-log.png)

## In a narrow window

The panels stack and the diagram stays readable.

![Front panel at phone width](/wiki/shots/hardware-narrow.png)

![Timing diagram at phone width](/wiki/shots/hardware-narrow-profile.png)

## Signals on the classic ESP auto-reset circuit

| DTR | RTS | EN (reset) | GPIO0 (boot) |
| :--- | :--- | :--- | :--- |
| released | released | high | high (runs the application) |
| released | asserted | low (held in reset) | high |
| asserted | released | high | low (download mode if reset is released now) |
| asserted | asserted | high | high (the two transistors cancel) |

Newer chips use a different boot pin (GPIO9 on C3 and C6). Keep GPIO12 low during reset on classic ESP32 modules, or the flash may be powered at the wrong voltage.

## Limits

- Timing comes from browser timers, so pulses can be a few milliseconds long, more in a background tab. Keep this window in front while running a sequence.
- CTS, DSR, DCD and RI are sampled, so pulses shorter than 250 ms can be missed. This is not a logic analyser.
- Outputs cannot be read back. The DTR and RTS lamps show what this app last set.
- Bluetooth serial links have no DTR, RTS or break lines. The catcher still works over them.
- No RS-485 direction control, 9-bit modes or GPIO beyond the modem lines.

## Troubleshooting

- **The board does not enter the bootloader.** Check DTR and RTS are wired to the boot and reset pins, try **Invert DTR/RTS polarity**, then lengthen **Reset hold** to 250 ms or more.
- **The catcher gives NO PROMPT.** Check the baud rate, that the adapter's TX reaches the target's RX, and that autoboot is not disabled or protected by a special key.
- **The catcher stops too early.** A boot log line ended in \`#\` or \`$\`. Switch those prompt buttons off.
- **Action failed.** The message under the tabs names the step. Reconnect the adapter.
- **Adapter unplugged.** Press **Disconnect** in the header, plug it back in and connect again.

## Credits

[NodeMCU DevKit](https://github.com/nodemcu/nodemcu-devkit-v1.0) (auto-reset circuit), [Das U-Boot](https://source.denx.de/u-boot/u-boot) (GPL-2.0), [Web Serial specification](https://wicg.github.io/serial/#dom-serialport-setsignals).
`
  }
];
