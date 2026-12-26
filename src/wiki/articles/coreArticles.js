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
    title: 'Firmware Flasher — ESP32 & ESP8266 Memory Partition Studio',
    summary: 'ESP ROM bootloader flashing from the browser: the cloud firmware catalog, multi-slot offset flashing, MD5 verification, partition table layout, and manual boot-mode recovery.',
    tags: ['Flasher', 'ESP32', 'ROM Bootloader', 'Partitions', 'esptool', 'Flash Memory', 'Firmware'],
    readTime: '26 min read',
    content: `
# Firmware Flasher — Memory Partition Studio

The **Firmware Flasher** is an in-browser flashing engine for ESP chips. It speaks the Espressif ROM bootloader protocol (SLIP framing over WebSerial) directly, so you can write bootloaders, partition tables, applications and filesystem images to ESP32-family and ESP8266 flash without installing Python, pip, or esptool.py.

---

### 1. What Is This Tool & Why Do You Need It?

Microcontrollers execute code stored in non-volatile **SPI Flash Memory**. To update the program, the microcontroller's CPU must be halted and placed into a specialized hardware bootloader mode where it listens for write commands over its primary serial port.

Historically, this required:
1. Installing Python.
2. Installing Espressif command-line tools (\`esptool.py\`).
3. Manually calculating hexadecimal byte offsets (\`0x1000\`, \`0x8000\`, \`0x10000\`).
4. Typing complex terminal commands with exact COM port numbers.

The **Firmware Flasher** handles this in your browser. It resets the chip into the ROM bootloader over DTR/RTS, syncs, identifies the silicon, writes each image at the offset you give it, and verifies each image with the chip's own MD5 (except on ESP8266, whose ROM cannot report one). You can load firmware from the built-in cloud catalog or flash your own multi-binary layout.

---

### 2. Supported Silicon Families

The chip is identified from the ROM's chip-detect register after sync. Recognised by name: **ESP8266, ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C2, ESP32-C6, ESP32-H2**. A chip whose ID is not in that list is reported as "ESP32-family (magic 0x...)" and flashing is still attempted (this is what happens with the ESP32-C5, which is not identified by name). Bootloader offsets come from the built-in layout presets:

| Silicon Family | Preset | Bootloader Offset | Partition Table | App Offset |
| :--- | :--- | :--- | :--- | :--- |
| **ESP32 (classic)** | ESP32 (Classic) | \`0x1000\` | \`0x8000\` | \`0x10000\` |
| **ESP32-S3 / C3 / C2 / C6** | ESP32-S3 / C3 / C2 / C6 | \`0x0000\` | \`0x8000\` | \`0x10000\` |
| **ESP8266** | ESP8266 / NodeMCU | n/a (all-in-one image) | n/a | \`0x00000\` |

The ESP32-S2 uses \`0x1000\` like the classic ESP32 but has no preset of its own; type the offsets yourself. Offsets for other chips (C5, H2, ...) follow your firmware's own documentation; merged images ("\`.merged.bin\`") are normally written at \`0x0\`.

**Speed:** the flasher uses the ROM bootloader directly (no RAM stub). After sync it negotiates the **BAUD** dropdown rate (115200, 230400, 460800 or 921600) with CHANGE_BAUDRATE, reopens the port at that rate and re-syncs. If the chip stops answering at the faster rate, the tool logs the failure, drops back to 115200, resets the chip into the ROM again and carries on. The ESP8266 and USB-Serial/JTAG ports always stay at 115200. After flashing, the port is returned to the rate the Terminal was using. With **COMPRESS** ticked (default) ESP32-family images are sent as a zlib stream, which cuts transfer time for compressible images; the ESP8266 ROM always writes uncompressed. Reading flash back is not offered in this tab (it needs the stub); the **ESP Flash Dump** tool covers backups.

---

### 3. Understanding Flash Memory Architecture & Partitions

When flashing an ESP32, you are not writing to a single monolithic hard drive. The SPI flash chip (typically 4MB, 8MB, or 16MB) is divided into strict memory sectors:

\`\`\`text
FLASH MEMORY MAP (Standard 4MB ESP32)
0x00000000 +-----------------------------------+
           | ROM Bootloader Vector (S3/C3/C6)  |
0x00001000 +-----------------------------------+
           | First-Stage Bootloader (Classic)  | Loads the partition table and the app
0x00008000 +-----------------------------------+
           | Partition Table (partition.bin)   | Binary index table listing all flash zones below
0x00009000 +-----------------------------------+
           | NVS (Non-Volatile Storage)        | Stores Wi-Fi SSIDs, passwords, calibration data
0x0000E000 +-----------------------------------+
           | Boot App0 (otadata)               | Selects whether factory or OTA update partition boots
0x00010000 +-----------------------------------+
           | Factory Application (firmware.bin)| YOUR COMPILED C++ / ARDUINO CODE LIVES HERE
0x00200000 +-----------------------------------+
           | SPIFFS / LittleFS Filesystem      | Web files (HTML/CSS/JS), captive portals, wordlists
0x003FFFFF +-----------------------------------+ (End of 4MB Flash)
\`\`\`

<details>
<summary>Deep-Dive: The ESP-IDF SLIP Framing & Flash Command Protocol</summary>

All communication with the ESP ROM bootloader uses **SLIP (Serial Line Internet Protocol)** framing:
- **Delimiter**: Packets begin and end with \`0xC0\`.
- **Escaping**: If \`0xC0\` occurs in data, it is escaped as \`0xDB 0xDC\`. If \`0xDB\` occurs, it is escaped as \`0xDB 0xDD\`.

#### ROM Bootloader Commands used by the tool:
| Opcode (Hex) | Command Name | Description |
| :--- | :--- | :--- |
| **\`0x08\`** | **SYNC** | Sends \`0x07 0x07 0x12 0x20\` followed by 32 \`0x55\` bytes; retried up to 8 times |
| **\`0x0A\`** | **READ_REG** | Reads the chip-detect register (\`0x40001000\`) to identify the silicon |
| **\`0x0D\`** | **SPI_ATTACH** | Attaches the SPI flash (ESP32 family) |
| **\`0x0B\`** | **SPI_SET_PARAMS** | Tells the ROM the flash geometry (the size detected from the JEDEC id, or 16 MB if it could not be read) |
| **\`0x02\`** | **FLASH_BEGIN** | Erases the target range and announces block count / size |
| **\`0x03\`** | **FLASH_DATA** | Streams 1,024-byte blocks, each with a sequence number and checksum |
| **\`0x0F\`** | **CHANGE_BAUDRATE** | Switches the chip to the selected baud rate; the port is reopened and re-synced |
| **\`0x10\` / \`0x11\` / \`0x12\`** | **FLASH_DEFL_BEGIN / DATA / END** | Compressed (zlib) writes on the ESP32 family; skipped for incompressible images and on ESP8266 |
| **\`0x13\`** | **SPI_FLASH_MD5** | Asks the chip for the MD5 of the written range (not available on ESP8266) |

FLASH_END is not used on the plain path: the tool resets the chip into the app with DTR/RTS after flashing. Before the first erase, the JEDEC id (SPI command 0x9F, read through the SPI host registers) gives the flash size; an image that would end past the detected flash is refused with "Nothing was erased". If the size cannot be read, the check is skipped and the log says so.

#### No RAM stub
The Espressif \`esptool\` normally uploads a small "stub" flasher into RAM for higher speed, compression and flash reading. This tool does **not** load a stub; it relies on the ROM's own baud switch and compressed-write commands instead.
</details>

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

<details>
<summary>Flash mode, frequency and size (QIO, DIO, ...)</summary>

The flasher has **no** flash-mode, flash-frequency or flash-size options, and it does not patch the image header: bytes are written exactly as found in your file. The SPI mode (QIO / QOUT / DIO / DOUT), frequency and size are stored in the second-stage bootloader's header at build time. If a board bootloops with \`flash read err, 1000\` after flashing, rebuild with the correct flash mode for that board (DIO is the safest default) or use an image built for it.

</details>

---

### 4. Step-by-Step Flashing Procedure

The tool has two sub-tabs: **Cloud Firmware Catalog (400+ Presets)** (the default) and **Multi-Slot Partition Flasher**. The serial port is connected with the normal **CONNECT** button (BAUD strip), not from inside this tool.

#### Method A: Cloud Firmware Catalog
1. Plug your ESP board in and click **CONNECT** (choose the baud first; the ROM flasher uses it).
2. In **Cloud Firmware Catalog**, search ("Search 400+ cloud firmwares (Marauder, Meshtastic, Bruce, Piglet...)") and pick a suite and board variant. The list is downloaded from the ESP Terminator manifest (\`espterminator.com\`); **Refresh** reloads it, and a small bundled fallback list (Piglet builds) is used if it cannot be fetched.
3. Click **Load into Flasher Slots**. The firmware is downloaded in the browser (GitHub release files go through a CORS proxy) and the tool switches to the Multi-Slot tab with the files and their addresses filled in.
4. Click **FLASH n PARTITION(S)**.

#### Method B: Multi-Slot Partition Flasher (your own files)
1. Optionally click a layout preset: **ESP32 (Classic)**, **ESP32-S3 / C3 / C2 / C6**, **ESP8266 / NodeMCU** or **Single Custom Binary**. Presets fill in slot labels and offsets (bootloader \`0x1000\` or \`0x0000\`, partition table \`0x8000\`, app \`0x10000\`; optional storage slots are unticked by default).
2. For each slot, set the **OFFSET** (hex, e.g. \`0x10000\`; "Invalid Hex" is shown otherwise), tick or untick it, and select a \`.bin\`, \`.hex\` (Intel HEX) or \`.uf2\` file. For HEX/UF2 files with a start address, the offset is filled in automatically.
3. Use the add-slot button (up to **4** slots) or the trash icon on a slot (at least one must remain).
4. Under **BOOTLOADER ENGINE & TIMING CONTROLS**, leave **PROTOCOL** on **ESP ROM Bootloader (SLIP / Sync)**. **Reset Pulse Duration** (50–500 ms, default 150) and **Boot Pin (IO0) Hold Duration** (20–250 ms, default 50) tune the DTR/RTS auto-reset. **BAUD** (115200–921600) and **COMPRESS** sit in the same strip. **BLOCK SIZE** offers 256–4096 bytes but the ROM mode caps writes at 1024.
5. Click **FLASH n PARTITION(S) [size]**. The tool resets into the bootloader, syncs, detects the chip, negotiates the baud rate (falling back to 115200 on failure), checks the images against the detected flash size before erasing, flashes each enabled slot in order with a per-slot MD5 check, then resets the chip into the application. The final log line reports the baud rate used (and "fallback from ..." if it dropped), whether the write was compressed, and whether it was MD5-verified. Progress, speed, elapsed time and ETA are shown; **ABORT** (shown while flashing) stops both modes between blocks: an ESP ROM flash stops after the block in flight, skips the MD5 check and the reset, logs "Aborted", restores the port's baud rate and leaves the port connected and usable. The chip may be left with a partial image, so flash again before relying on it.

The alternative **PROTOCOL: Raw UART Block Streamer** simply writes the file bytes to the serial port in blocks (with a configurable delay). It does not talk to any bootloader, does not erase or verify, and is for custom targets that accept a raw byte stream. The dropdown labels it "Raw UART stream (no protocol, unverified)", and the final log says the target gave no acknowledgement, so it does not prove the bytes were written.

**Proxmark and other WebFlashService targets:** the built-in Proxmark flash manifests carry no real published SHA-256 hashes yet (the earlier placeholders were hashes of test strings), so those entries are disabled and flashing is refused until a real hash is supplied through a manifest generated from the release files.

<details>
<summary>Troubleshooting: Unbricking Boards with Failed Auto-Reset (Button Dance)</summary>

If the flasher fails with:
\`\`\`text
The chip did not answer SYNC. Check that it is an ESP chip, the port and cable, and hold BOOT (IO0) while resetting if auto-reset does not work.
\`\`\`
**Perform the Manual Button Dance**:
1. Locate the two physical push buttons on your board: **BOOT** (or GPIO0) and **RESET** (or EN).
2. **Press and HOLD the BOOT button**.
3. While continuing to hold BOOT, **press the RESET button once** and release it.
4. Keep holding **BOOT** and click **FLASH** again (the tool's own reset pulse is harmless while BOOT is held); release BOOT once flashing starts.

Boards with native USB (ESP32-S2/S3/C3 using USB-Serial/JTAG, VID \`0x303A\` PID \`0x1001\`) use a dedicated reset sequence automatically. Also try a longer reset pulse and a different baud rate.
</details>

---

### 5. Upstream Project & Engineering Attribution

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
