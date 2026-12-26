/**
 * Utility & Automation Wiki Articles — Exhaustive Technical Engineering Manual
 * Covering MicroPython REPL & Filesystem, Improv Wi-Fi, Telemetry Gauges, Crash/Panic Alerts,
 * Automated Test Runner, USB Device Autopsy, and Silicon eFuse / Memory Dumper.
 */

export const UTILITY_ARTICLES = [
  {
    id: 'micropython',
    toolId: 'micropython',
    category: 'utilities',
    title: 'MicroPython REPL & File Manager — WebFS & Raw Mode Studio',
    summary: 'Master MicroPython Raw REPL control sequences (0x01-0x04), on-board file browsing with checksummed chunked transfers, in-browser editing, one-liner execution, stop/reset controls, mip package installs and the bundled driver installer.',
    tags: ['MicroPython', 'CircuitPython', 'Raw REPL', 'File Manager', 'LittleFS', 'FAT', 'boot.py', 'main.py', 'mip', 'WebFS'],
    readTime: '22 min read',
    content: `
# MicroPython REPL & File Manager — WebFS & Raw Mode Studio

The **MicroPython Workbench** provides full file system and interactive programming control over microcontrollers running MicroPython or CircuitPython (ESP32, RP2040, STM32, nRF52) without installing command-line tools like \`ampy\`, \`rshell\`, or \`mpremote\`.

---

### 1. What Is This Tool & Why Do You Need It?

When developing with MicroPython, developers frequently need to:
- Inspect files on the board's internal flash storage.
- Upload scripts (\`main.py\`, \`boot.py\`, custom libraries).
- Edit code directly on the microcontroller's flash.
- Check free and total flash space.
- Drop common sensor and display drivers into \`/lib\`.

The **MicroPython Workbench** communicates directly over WebSerial using MicroPython's built-in **Raw REPL mode**, providing an in-browser graphical file manager, a free/total flash readout, a text editor, and a one-line code runner.

---

### 2. Under the Hood: The Raw REPL Protocol

When connected over serial, MicroPython typically runs a friendly, human-interactive REPL with prompt \`>>> \`. However, friendly REPL mode echoes back every character and inserts auto-indentation, making programmatic file transfers slow and prone to corruption.

For every operation (scan, read, write, delete, one-liner) the workbench enters **Raw REPL Mode**, runs one generated script, and leaves again, using standard ASCII control byte sequences:

\`\`\`text
Host (PC)                                   Target Microcontroller
   |                                                    |
   | --- [0x03 (Ctrl+C)] [0x03 (Ctrl+C)] -------------> | (Interrupt running code)
   | --- [0x01 (Ctrl+A)] -----------------------------> | (Request Raw REPL Mode)
   | <--- "raw REPL; CTRL-B to exit\\r\\n>" ------------- | (Acknowledge Raw REPL)
   |                                                    |
   | --- Python Code Chunks (Max 256 bytes) ----------> | (Buffer script in RAM)
   | --- [0x04 (Ctrl+D)] -----------------------------> | (Execute buffered code)
   | <--- "OK" ---------------------------------------- | (Execution Started)
   | <--- Script Stdout [0x04] Stderr [0x04] ">" ------- | (Output, then traceback if any)
   |                                                    |
   | --- [0x02 (Ctrl+B)] -----------------------------> | (Exit Raw REPL to Normal)
\`\`\`

<details>
<summary>Deep-Dive: File Upload, Download & Directory Listing Mechanics</summary>

Files cross the serial link as Base64 text in small blocks inside one Raw REPL session, so a large file never has to be compiled as a single script:
1. **Upload / save**:
   - The file's bytes (uploads are read as raw bytes; editor text is UTF-8 encoded) are opened on the device with \`open(path, 'wb')\`, then written in blocks of **768 bytes** (each sent as \`_f.write(ubinascii.a2b_base64('...'))\`), and the file is closed. A progress bar with a **CANCEL** button appears while it runs; cancelling closes the file, which may leave it partial (the log says so).
2. **Download / edit**:
   - The tool first asks the device for the file size with \`os.stat\`, then reads it block by block. Each block comes back with its length and a byte-sum checksum, and the host rejects the transfer on any length or checksum mismatch (the checksum is a simple additive one, not a CRC).
3. **Directory Traversal**:
   - The tool lists files and folders using \`os.ilistdir(path)\` (falling back to \`os.listdir\`):
     - Entries are \`(name, type, inode, size)\`.
     - \`type & 0x4000\`: Subdirectory.
   - Free and total flash come from \`os.statvfs('/')\`.

> Uploads and downloads are byte-exact, so binary files (images, \`.mpy\`) transfer intact. Paths are quoted as Python string literals, so names containing quotes or backslashes are safe. The in-browser editor decodes files as UTF-8, so only edit text files there.
</details>

<details>
<summary>Deep-Dive: The Bundled Driver Installer (mip tab)</summary>

The **PACKAGE MANAGER (mip)** tab has two parts.

- **mip install** box: type a micropython-lib package (\`umqtt.simple\`, optionally \`name@version\`), a \`github:org/repo/path[@branch]\` spec, or an \`https://.../package.json\` URL and click **mip install**. The browser (not the board) resolves the package, follows its dependencies and downloads the files, then writes them under \`/lib\` (creating folders as needed) using the same chunked transfer, with a status line showing progress. Only \`https\` URLs on \`micropython.org\` and \`raw.githubusercontent.com\` are allowed (redirects included), and destination paths containing \`..\` are rejected. The board needs no network access.
- **OFFLINE DRIVERS (bundled)**: a small built-in catalog (SSD1306 OLED, BME280, AHT10/AHT20, MPU6050, uMQTT Simple, VL53L0X) whose source ships inside the app. **INSTALL TO /lib/** creates \`/lib\` (and \`/lib/umqtt\`) if needed and writes the file with no download. The search box filters by name, description or category.
</details>

---

### 3. Step-by-Step Walkthrough

1. Connect your MicroPython or CircuitPython board with the app's serial connection (set the port and baud rate in the Terminal / connection controls; the workbench uses that shared port and has no baud selector of its own). If several boards are connected, pick one in the **TARGET** selector.
2. Use the control row above the header if needed: **Stop (Ctrl-C)** interrupts a running program, **Soft reset** sends Ctrl-C, Ctrl-C, Ctrl-D, **Hard reset** (after a confirmation) runs \`machine.reset()\` and the serial connection may drop, and **New folder** prompts for a name and creates it in the current directory.
3. Click **SCAN FILES**:
   - The workbench interrupts any running loop, enters Raw REPL, reads \`sys.platform\` and flash usage, and lists the current directory. The platform shows as a badge in the header.
4. **Navigate**: click a folder name or **ENTER**; use **UP** or the \`.. [Parent Directory]\` row to go back.
5. **Edit File**: click **EDIT** on a text file. A plain text editor with a line-number gutter opens.
6. **Download File**: click the download icon on a file row to save it to your computer (chunked and checksummed, with a progress bar and **CANCEL**).
7. **Upload File**: click **UPLOAD** and choose a file; it is written into the current directory (there is no drag-and-drop).
8. **NEW SCRIPT**: enter a filename and initial content, then **CREATE & FLASH**.
9. Click **SAVE TO ON-CHIP FLASH** in the editor to write the file. It does not reboot the board; reset it yourself (or use the one-liner below) to run the new code.
10. The trash icon deletes a file (after a confirmation). It uses \`os.remove\`, so it only removes files, not folders.
11. **EXECUTE REPL**: type a one-liner and press Enter or **RUN**; the output appears in the session log.

---

### 4. Upstream Project & Engineering Attribution

| Project / Component | Author(s) / Organization | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **MicroPython (Python for Microcontrollers)** | Damien P. George, Paul Sokolovsky, and MicroPython contributors | [micropython.org](https://micropython.org) / [github.com/micropython/micropython](https://github.com/micropython/micropython) | MIT |
| **MicroPython Raw REPL Protocol Specification** | MicroPython Core Architecture | [docs.micropython.org](https://docs.micropython.org) | MIT |
| **LittleFS / FAT Filesystem Ports** | ARM Limited (LittleFS) / ChaN (FatFs) / MicroPython | [github.com/littlefs-project/littlefs](https://github.com/littlefs-project/littlefs) | BSD-3-Clause |
`
  },
  {
    id: 'improv',
    toolId: 'improv',
    category: 'utilities',
    title: 'Improv Wi-Fi — Standardized Serial IoT Wi-Fi Provisioner',
    summary: 'Provision Wi-Fi credentials over serial using the Improv protocol (ESPHome, ESP Web Tools firmware) or the MicroPython / ESP-AT fallbacks, without mobile apps or captive portals.',
    tags: ['Improv Wi-Fi', 'Home Assistant', 'ESPHome', 'IoT', 'Provisioning', 'Wi-Fi Credentials', 'ESP-AT', 'MicroPython'],
    readTime: '16 min read',
    content: `
# Improv Wi-Fi — Serial Provisioner

The **Improv Wi-Fi Workbench** implements the open **Improv Wi-Fi Serial Protocol** developed by the open-source smart home community (Home Assistant, ESPHome, and Nabu Casa). It allows you to provision Wi-Fi credentials (SSID and passphrase) to IoT devices over a standard serial cable without requiring temporary Wi-Fi access points, captive portals, or dedicated mobile applications.

---

### 1. What Is Improv Wi-Fi & Why Do You Need It?

Traditionally, setting up a new smart home device required:
1. Powering the device and waiting for it to broadcast a temporary Wi-Fi network (e.g. \`ESPHome-123456\`).
2. Disconnecting your computer/phone from your home Wi-Fi and connecting to the device's network.
3. Navigating an unreliable captive portal web page.
4. Reconnecting your computer to your home network.

**Improv Wi-Fi** replaces this entire friction-filled process. When you plug a device into USB, Skon's USB Tool asks it for its state and identity over the serial port, can ask it to scan for local Wi-Fi networks, and sends the credentials over serial.

---

### 2. Under the Hood: The Improv Serial Frame Format

Improv packets are framed with a human-readable header followed by binary payload bytes:

\`\`\`text
+--------------+---------+-----------+--------+---------------+--------------------+
| Magic String | Version | Packet    | Data   | Data Payload  | 8-Bit Checksum     |
| "IMPROV"     | 0x01    | Type Byte | Length | (N bytes)     | (Modulo 256 sum)   |
| (6 bytes)    | (1 B)   | (1 byte)  | (1 B)  |               | (1 byte)           |
+--------------+---------+-----------+--------+---------------+--------------------+

Packet types: 0x01 Current State, 0x02 Error State, 0x03 RPC Command, 0x04 RPC Result.
RPC commands: 0x01 Wi-Fi Settings (SSID + password), 0x02 Get Current State, 0x03 Get Device Info, 0x04 Scan Networks.
RPC data is: command byte, length of the rest, then length-prefixed strings.
\`\`\`

#### Checksum Calculation:
The checksum byte is calculated by summing every byte from the start of \`IMPROV\` through the end of the data payload and taking the modulo 256 (there is no trailing \`\r\n\`):
\`\`\`javascript
let sum = 0;
for (let i = 0; i < packetBytes.length; i++) {
  sum = (sum + packetBytes[i]) & 0xFF;
}
\`\`\`

<details>
<summary>Deep-Dive: Improv State Machine & Error Code Enums</summary>

#### The Improv State Enums:
| State Code | State Name | Meaning |
| :---: | :--- | :--- |
| **\`0x00\`** | **Unknown / Initializing** | The workbench has not received a state from the device yet. |
| **\`0x01\`** | **Awaiting Authorization** | Target device requires a physical button press before accepting credentials. |
| **\`0x02\`** | **Authorized** | Device is authorized and ready to accept Wi-Fi credentials. |
| **\`0x03\`** | **Provisioning** | Device received SSID and password and is actively authenticating with AP. |
| **\`0x04\`** | **Provisioned** | Device successfully obtained an IP address via DHCP! |

#### Master Error Codes:
- **\`0x00\` (No Error)**: Operation succeeded.
- **\`0x01\` (Invalid RPC Packet)**: Frame header missing or checksum mismatch.
- **\`0x02\` (Unknown Command)**: Unsupported packet type.
- **\`0x03\` (Unable to Connect)**: Incorrect Wi-Fi password or out-of-range SSID.
- **\`0x04\` (Not Authorized)**: Provisioning attempted without required physical authorization. The workbench has no dedicated text for this code and shows it as a generic error code.
- **\`0xFF\` (Unknown Error)**.

</details>

---

### 3. Step-by-Step Usage Guide

1. Plug your ESP32, ESP8266, Pico or other IoT device into your computer via USB and connect to its serial port with the app's shared connection (the workbench has no baud selector of its own).
2. Choose the **Mode**:
   - **IMPROV RPC (Standard)**: for firmware that implements the Improv serial protocol (for example ESPHome or ESP Web Tools firmware). On connect the workbench sends *Get Current State* and *Get Device Info*; the device line shows the returned firmware name, version, chip and device name.
   - **MICROPYTHON REPL**: types a \`network.WLAN\` scan or connect one-liner into the normal REPL.
   - **ESP-AT CMD**: sends \`AT+CWLAP\` to scan and \`AT+CWMODE=1\` + \`AT+CWJAP\` to connect.
3. Click **SCAN APs** (optional). The device's networks are listed with signal in dBm and a lock icon for secured networks; click one to fill the SSID. If the device never answers, the scan gives up after 15 seconds.
4. Type the **Network SSID** and **Wi-Fi Password** (the lock icon toggles password visibility).
5. Click **CONNECT BOARD TO WI-FI**:
   - In Improv mode the workbench sends the Wi-Fi Settings RPC. The status banner follows the state the device reports (provisioning, then provisioned) and shows the URL the device returns, if any, as an **OPEN** button.
   - In the MicroPython and ESP-AT modes the workbench watches the text output for an IP address (for example from \`ifconfig\` or \`CIFSR\`) or a failure message.

> The MicroPython and AT modes send plain text to whatever is on the port; they are best-effort fallbacks, not a standard protocol.

---

### 4. Upstream Project & Engineering Attribution

| Standard / Component | Author(s) / Organization | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **Improv Wi-Fi Open Standard** | Paulus Schoutsen (Home Assistant), Otto Winter (ESPHome), and Nabu Casa Inc. | [improv-wifi.com](https://www.improv-wifi.com) / [github.com/improv-wifi](https://github.com/improv-wifi) | Apache-2.0 |
| **ESPHome Firmware Integration** | ESPHome Core Development Team | [esphome.io](https://esphome.io) | Dual-licensed GPL / MIT |
| **Tasmota Open-Source Firmware** | Theo Arends and Tasmota Community | [tasmota.github.io](https://tasmota.github.io) | GPL-3.0 |
`
  },
  {
    id: 'telemetry',
    toolId: 'telemetry',
    category: 'utilities',
    title: 'Telemetry Gauges — Analog Speedometer & Metric Dials',
    summary: 'Parse JSON, key=value and CSV lines from the serial stream into named channels shown on an artificial horizon, a circular speedometer and live min/max metric cards.',
    tags: ['Telemetry', 'Gauges', 'Speedometer', 'Artificial Horizon', 'Sensors', 'Metrics', 'JSON', 'CSV'],
    readTime: '15 min read',
    content: `
# Telemetry Gauges — Analog Dials & Digital Meters

The **Telemetry Gauges Workbench** (window title *Telemetry & Attitude Dashboard*) turns text lines arriving on the serial port (temperature probes, engine RPM sensors, IMUs, multimeters) into named numeric channels and shows them on three panels: an attitude horizon, a circular speedometer, and a grid of live metric cards.

---

### 1. Under the Hood: Line Parsing & Needle Math

Every new line from the serial stream is tried against three parsers in order; the first one that matches wins. There is no custom regular expression field and no format selector. Lines starting with boot-ROM noise (\`rst:\`, \`boot:\`, \`=>\`, \`Hit any key\`, \`[SYS]\`, \`[WiFi]\`, \`starting\`) are ignored.

<details>
<summary>Deep-Dive: Supported Line Formats</summary>

| Order | Format | Example Serial Line | Result |
| :---: | :--- | :--- | :--- |
| 1 | **JSON object** (line starts with \`{\` and ends with \`}\`) | \`{"rpm": 4820, "temp": 24.5}\` | One channel per numeric value; nested objects become dotted names (\`imu.pitch\`), and numeric strings count. |
| 2 | **Key-Value** (\`key=number\` or \`key:number\`) | \`temp=24.5 rpm=3200\` or \`Temp: 24.5 C, Humidity: 62 %\` | One channel per pair (only when the pairs cover at least 40 % of the line, so prose is not mistaken for data). Scientific notation and \`0x\` hex are accepted. |
| 3 | **Numeric row** (optional \`$TAG,\` prefix; every token must be a number; separated by comma, semicolon, space or tab) | \`$DATA,12.5,-4.2,24.5\` or \`12.5 -4.2 24.5\` | Unnamed columns become channels \`ch_1\`, \`ch_2\`, \`ch_3\`... |

Channel names are the key lower-cased with everything except letters, digits and underscores removed, so \`Temp\` becomes \`temp\`. Send channels named \`pitch\` and \`roll\` to move the horizon. **The dashboard starts empty**: no channels, sample values or gauges exist until the first matching line arrives; a new key then creates its own channel automatically. Each channel has editable **name**, **unit**, **gauge min** and **gauge max** fields on its card.
</details>

<details>
<summary>Deep-Dive: Needle Deflection Calculation</summary>

The speedometer is an SVG arc plus a rotating needle (not a canvas). The needle sweeps 270 degrees from -135 to +135:

\`\`\`text
Normalized (t) = (Current_Value - Observed_Min) / (Observed_Max - Observed_Min)
(Clamped between 0.0 and 1.0; if min equals max the scale falls back to 0 to 100)
Needle angle (degrees) = -135 + t * 270
\`\`\`

By default the scale is **auto-ranging**: the minimum and maximum are the lowest and highest values seen so far for that channel. If you type a **gauge min** and/or **gauge max** on a channel's card, those override the observed range. The needle movement is smoothed with a short CSS transition; there is no exponential filter.
</details>

---

### 2. The Panels

- **Attitude Horizon**: an artificial horizon driven by the \`pitch\` and \`roll\` channels, with the current pitch/roll in degrees in its header.
- **Circular Speedometer**: pick any channel from the dropdown (or click a metric card) to show it on the dial, with its value, unit, and observed MIN / MAX underneath. Before any data arrives it shows \`NO DATA\` / \`waiting for data\`.
- **Live Telemetry Feeds**: one card per channel with the latest value, a sparkline of recent samples, the lowest and highest values seen (arrows down and up), and the name / unit / gauge min / gauge max fields. Click a card to put it on the speedometer.
- **History length** (\`20 / 100 / 500 samples\`): how many points each sparkline keeps.
- **CSV**: downloads every sample received (up to the tool's rolling log limit) as \`telemetry-<time>.csv\`, one row per line with an ISO timestamp column and one column per channel, using your names and units in the header. Disabled until data has arrived.
- **RESET STATS**: collapses every channel's min and max to its current value, so the auto-range starts over.

There are no warning or danger zones or peak-hold markers.

---

### 3. Upstream Standards & Engineering Attribution

| Standard / Component | Authoring Entity | Purpose & Reference |
| :--- | :--- | :--- |
| **W3C WebSerial Telemetry Standard** | W3C Web Incubator Community Group (WICG) | Standardized browser streaming endpoint for real-time binary telemetry. [W3C Spec](https://wicg.github.io/serial/) |
| **HTML5 Canvas Polar Trigonometry Engine** | W3C / WHATWG | High-performance immediate-mode vector needle deflection and arc render pipeline. |
`
  },
  {
    id: 'alerts',
    toolId: 'alerts',
    category: 'utilities',
    title: 'Crash & Panic Alerts Deck — Kernel Exceptions & Guru Meditation',
    summary: 'Serial watcher that matches crash signatures (Guru Meditation, watchdog resets, HardFault, failed asserts), sounds an alarm, pauses the terminal and keeps a log of the dumps.',
    tags: ['Crash Alerts', 'Panic', 'Guru Meditation', 'Watchdog', 'ESP-IDF', 'HardFault', 'addr2line'],
    readTime: '18 min read',
    content: `
# Crash & Panic Alerts Deck — Exception Analyzer

The **Crash & Panic Alerts Deck** (window title *Hardware Crash Trigger & Audio Alert Watcher*) monitors the serial stream for text that matches a list of crash signatures: fatal errors, panics, aborts, and watchdog resets. When one matches, it logs the incident with the received text, plays an alarm, and can pause the terminal so the dump is not scrolled away. It does not decode the dump itself.

---

### 1. Understanding ESP-IDF Guru Meditation Errors

When an unhandled CPU exception occurs on an ESP32, the core halts user execution, saves register state, and outputs a **Guru Meditation Error** banner:

\`\`\`text
Guru Meditation Error: Core 0 panic'ed (LoadProhibited). Exception was unhandled.
Core 0 register dump:
PC      : 0x400d1820  PS      : 0x00060030  A0      : 0x800d195c  A1      : 0x3ffb1d90  
A2      : 0x00000000  A3      : 0x3ffb1dc0  A4      : 0x00000001  A5      : 0x00000000  
EXCVADDR: 0x00000000  LBEG    : 0x4000c2e0  LEND    : 0x4000c2f6  LCOUNT  : 0x00000000  
\`\`\`

<details>
<summary>Deep-Dive: Master Exception Cause Dictionary & Register Meanings</summary>

| Exception Cause | Hardware Meaning | Root Cause in C/C++ Code |
| :--- | :--- | :--- |
| **\`LoadProhibited\`** | Attempted to read from an invalid memory address (e.g. \`EXCVADDR == 0x00000000\`). | Dereferencing a NULL pointer or reading from freed memory. |
| **\`StoreProhibited\`** | Attempted to write to a protected or invalid memory region. | Writing through a NULL pointer or writing to Flash ROM. |
| **\`IntegerDivideByZero\`** | Division by zero executed in ALU. | Unchecked math operation: \`x / 0\`. |
| **\`IllegalInstruction\`** | CPU attempted to execute unrecognized opcode. | Function pointer pointing to corrupt RAM or mismatched compiler ISA. |
| **\`InstrFetchProhibited\`** | Program Counter (PC) jumped to non-executable memory zone. | Calling NULL function pointer or stack corruption overwriting return address. |
| **\`UnhandledDebugException\`**| Software breakpoint triggered without active debugger. | Hardcoded \`assert()\` failure or \`abort()\` call. |

#### Key Register Roles:
- **PC (Program Counter)**: The exact memory address of the instruction that caused the panic.
- **EXCVADDR (Exception Virtual Address)**: The invalid memory address that the code attempted to access. If \`EXCVADDR == 0x00000004\`, code attempted to read a struct member at offset 4 from a NULL struct pointer!
- **A0 (Return Address)**: The address the calling function expects execution to return to.
- **A1 (Stack Pointer)**: Current top of the execution stack.
</details>

<details>
<summary>Deep-Dive: Symbolic Resolution using GNU addr2line</summary>

Hexadecimal addresses in register dumps (e.g. \`PC: 0x400d1820\`) are difficult to correlate with source code without the compiler's symbol table.

The deck does not parse addresses or build this command for you. Copy the dump with **COPY DUMP**, pick out the addresses, and resolve them yourself with GNU Binutils:

\`\`\`bash
xtensa-esp32-elf-addr2line -pfiaC -e build/my_project.elf 0x400d1820 0x400d195c
\`\`\`
- **Output**:
  \`\`\`text
  0x400d1820: process_packet at /home/user/esp/main/network.c:84
  0x400d195c: app_main at /home/user/esp/main/main.c:112
  \`\`\`
Directly pinpointing line 84 of \`network.c\` as the exact crash site!
</details>

---

### 2. What the Deck Does

**Default watch patterns** (matched as case-insensitive substrings): \`Guru Meditation Error\`, \`Kernel panic\`, \`wdt reset\`, \`Watchdog Reset\`, \`assert failed\`, \`HardFault\`, \`abort() was called\`, \`CORRUPT HEAP\`.

When a pattern appears in newly received serial text:
1. The incident is added to **Detected Crash Incidents** with a timestamp, the matched signature and the received text (the newest 50 incidents are kept; **Clear Log** empties the list).
2. If **Audio Chime** is on (default), an alarm sound plays.
3. If **Auto-Pause Terminal** is on (default), the main terminal is paused.
4. A line is written to the session log.
5. If **Notify** is on and the browser tab is hidden, a desktop notification ("Crash alert", naming the matched pattern) is shown, and the tab title flashes \`CRASH ALERT\` until you come back. The first click on **Notify** asks the browser for notification permission; if it is refused or unsupported, a warning appears and Notify stays off. Notify is off by default.
6. **COPY DUMP** copies the stored text of that incident to the clipboard.
7. The **+ N lines** box (default 5, 0 to 50) captures that many further lines after the match and appends them to the incident's text, so the end of a long register dump is not cut off.

Each pattern chip also shows a counter of how many times it has matched.

The Deck keeps a rolling buffer of the last ~4 KB of received text and matches against it, so a signature split across two serial chunks is still caught, and one panic fires only once even though it stays in the buffer. Only the first matching pattern counts per received chunk. The stored text starts a little before the match and runs to the end of the buffer.

**Editing the watch list**: remove a pattern with its x, or type a new one in the **+ text or /regex/i** box and press Enter. Plain entries are matched as case-insensitive text; an entry written as \`/pattern/flags\` (for example \`/guru\s+meditation/i\`) is treated as a regular expression. If the regex is invalid, it is matched as plain text and a small warning is shown. The list is saved in this browser (local storage) and restored when you reopen the window.

---

### 3. Upstream Project & Engineering Attribution

| Project / Tool | Authoring Organization / Maintainers | Reference & License |
| :--- | :--- | :--- |
| **ESP-IDF Panic & Guru Meditation Architecture** | Espressif Systems (ESP32 SoC Architecture Team) | [docs.espressif.com (ESP-IDF Fatal Errors)](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-guides/fatal-errors.html) (Apache-2.0) |
| **GNU Binutils (\`addr2line\`)** | Free Software Foundation (FSF GNU Project) | [gnu.org/software/binutils](https://www.gnu.org/software/binutils/) (GPL-3.0) |
`
  },
  {
    id: 'automation',
    toolId: 'automation',
    category: 'utilities',
    title: 'Automated Test Runner & Scripts — Bench Testing Engine',
    summary: 'Build a table of send / expect / delay / control-line steps with escapes, regex expects, loops, retries and failure branches, run them against the connected serial device, and export JSON, JUnit XML or CSV reports.',
    tags: ['Automation', 'Test Runner', 'Scripting', 'Expect', 'Regression Testing', 'Bench Test', 'QA'],
    readTime: '18 min read',
    content: `
# Automated Test Runner & Scripts — Bench Testing Engine

The **Automated Test Runner** (window title *AUTOMATED SERIAL TEST RUNNER & SCRIPTING*) lets you define a sequence of steps that send bytes to the connected serial device, wait for a response, toggle control lines or change the baud rate, with loops, retries and failure branches. It suits repetitive functional checks, modem or bootloader handshakes, and simple factory QA. It is a step table, not a JavaScript scripting environment.

---

### 1. Steps, Presets & Execution

Each step has a **Step type** (\`send/expect\`, \`delay\`, \`set DTR\`, \`set RTS\`, \`set baud\`) and, for send/expect steps:

| Field | Meaning |
| :--- | :--- |
| **Send** | The text transmitted. Escapes are decoded to real bytes: \`\\r\`, \`\\n\`, \`\\t\`, \`\\0\`, \`\\e\` (ESC), \`\\xNN\` (any byte), \`\\\\\` (a backslash) and \`\\$\` (a literal dollar sign). A backslash followed by anything else is sent as typed. \`\${name}\` is replaced by a captured variable (an unknown name is sent literally). |
| **Line ending** | \`no EOL\` (default), \`CR\`, \`LF\` or \`CRLF\`, appended after the Send text. |
| **Expect** | What must appear in the data received after the send. Leave empty to send without waiting. |
| **Expect mode** | \`text\` (substring), \`regex\` (JavaScript regular expression; capture groups are stored as variables \`\${1}\`, \`\${2}\`... and named groups by name), \`any of (||)\` (several substrings separated by \`||\`), or \`must NOT appear\` (the step fails if the text shows up before the timeout). A **case** checkbox makes matching case-insensitive when cleared. |
| **Timeout** | How long to wait, in milliseconds. |

Delay steps take milliseconds; DTR and RTS steps take 1 or 0 (also \`on\`, \`high\`, \`true\`); set-baud steps take a baud rate and reconfigure the active port.

Under each step, the flow controls are:
- **repeat**: \`N times\` runs the step that many times (stopping at the first failure unless on-fail is continue), or \`until matched (max)\` repeats until it passes, up to the given number of tries.
- **retries**: extra attempts of the step before it counts as failed.
- **on fail**: \`stop\` (end the suite), \`continue\`, or \`goto step\` (jump to a chosen step number). A built-in loop guard stops a suite after 10,000 step executions.

Each row also has move-up, move-down, duplicate and remove buttons, and expands to show the received output and iteration details. **Add Step** appends a step; fields are locked while a suite is running.

**Presets** (the buttons in the header, labelled **AT**, **MicroPython**, **U-Boot**) replace the step list:
- **AT**: *AT Command Modem Test* (\`AT\`, \`ATE0\`, \`AT+CSQ\`).
- **MicroPython**: *MicroPython REPL Handshake* (Ctrl+C twice expecting \`>>>\`, then print \`sys.platform\`).
- **U-Boot**: *U-Boot Bootloader Interrupt* (three spaces expecting \`=>\`, then \`version\`).

**RUN TEST SUITE** executes the steps in order: clear the receive buffer, send, then keep collecting everything the device sends after that step's transmit and pass as soon as the expected text shows up in it, or fail when the timeout elapses (text received before the step was sent is not counted). A step shows **PASSED** or **FAILED** with the time taken. The suite pauses 200 ms between steps and plays a success chime or a warning chirp at the end. The button turns into **ABORT SUITE** while running, and an abort marks the current step **ABORTED**. Results are also written to the session log.

**Suites** can be named in the **Suite** box and stored in this browser with **Save**, reloaded from **Load saved...**, removed with **Delete saved**, and moved between machines with **Export suite** (a JSON file) and **Import**.

---

### 2. Exporting Reports

Three buttons in the action bar download the results of the last run:
- **JSON**: \`test_report_<timestamp>.json\` with the suite name, an ISO timestamp, and every step (all its settings) with its result, or \`untested\` if it has not run.
- **JUnit XML**: \`test_report_<timestamp>.xml\`, one \`testcase\` per step (failures, skipped for steps not run or aborted, and the received output), which CI systems can ingest.
- **CSV**: \`test_report_<timestamp>.csv\` with index, type, send, expect, mode, status, iterations, time_ms, error and output columns (cells starting with \`=\`, \`+\`, \`-\` or \`@\` are prefixed so spreadsheets do not run them as formulas).

None of them include port VID/PID, baud rate, or a full transcript of the serial traffic.

---

### 3. Upstream Architecture & Engineering Attribution

| Framework / Architecture | Originator & Best Practices | Reference |
| :--- | :--- | :--- |
| **Hardware-in-the-Loop (HIL) Automated Bench Testing** | Embedded Systems Testing Methodologies & CI/CD Bench Testing Standards | [IEEE Embedded Systems Standards](https://standards.ieee.org) |
| **W3C WebSerial Asynchronous Command Pipeline** | W3C Web Incubator Community Group (WICG) | [W3C WebSerial Spec](https://wicg.github.io/serial/) |
`
  },
  {
    id: 'autopsy',
    toolId: 'autopsy',
    category: 'utilities',
    title: 'USB Recon & Device Autopsy — Raw Transfer Console',
    summary: 'Claim a USB interface, send and listen on raw endpoints with a transfer log, and trigger bootloader entry sequences.',
    tags: ['USB Recon', 'Autopsy', 'WebUSB', 'Raw Transfer', 'VID/PID', 'Bootloader', 'DFU', '1200-baud'],
    readTime: '6 min read',
    content: `
# USB Recon & Device Autopsy

The **Raw console** view of *USB Explorer & Autopsy* is a raw-transfer console for a mystery gadget: claim an interface, send hex to an OUT endpoint, listen on an IN endpoint, and keep a log. The window also holds **Boot knocks** (bootloader entry sequences) and **Teardown notes**. To read descriptors, use the **Device tree** view (see the USB Descriptor Explorer article).

## What you need

- Chrome or Edge over HTTPS or localhost.
- The device, with an interface the browser may claim. Chrome refuses protected classes such as HID, mass storage, audio and video.
- For four of the five boot knocks, the app's **serial** connection (the **Connect** button in the header).
- Without hardware, **Load sample device** shows the layout with made-up data.

Only send data to hardware you own or are authorised to test.

## How to talk to a device

1. Choose **Raw console**. The lamp reads **No device**.

![The empty console](/wiki/shots/usb-inspector-console-empty.png)

2. Press **INTERROGATE ANY USB DEVICE** and pick the device. The strip shows its VID:PID, names and a silicon fingerprint looked up from the ID, and the lamp reads **Device open**. You can also arrive here with **To console** from the Device tree. The pictures use the sample device, so the lamp reads **SAMPLE** and hardware buttons are disabled.

![Interfaces on the left, transfer log on the right (sample data)](/wiki/shots/usb-inspector-console.png)

3. Pick an endpoint in the **Interfaces** tree. IN and OUT endpoints with the same number are separate entries, for example \`0x81 IN\` and \`0x01 OUT\`.

![An OUT endpoint selected](/wiki/shots/usb-inspector-console-endpoint.png)

4. Press **Claim interface** (or **CLAIM** beside the interface). The interface is marked **CLAIMED**.
5. For an OUT endpoint, type bytes as two-digit hex (\`41 54 0D 0A\`) and press **SEND BYTES**. A half byte or other bad text is refused and nothing is sent.
6. For an IN endpoint, press **LISTEN**. Each packet is added to the log with time, direction, endpoint, length, hex and ASCII. Press **STOP LISTENING** to end.
7. **Save CSV** downloads the log; **Clear** empties it. The log keeps the latest 200 rows.

## How to run a boot knock

1. Choose **Boot knocks**, then click a sequence in the table. The **Ready** column says whether it needs the serial connection or an open USB device.
2. Read what it sends, then press the button at the top right. It stays disabled, with the reason shown, until its requirement is met. The bar at the bottom reports what was sent.

![Boot knock list with the DFU detach sequence selected (sample data, so it is disabled)](/wiki/shots/usb-inspector-knocks.png)

| Sequence | Over | What it sends |
| :--- | :--- | :--- |
| 1200-Baud CDC Knock | serial | 1200 baud, two DTR toggles, then your previous baud rate |
| ESP32 Boot Strapping | serial | RTS and DTR toggles in auto-reset order |
| USB DFU Detach | WebUSB | \`DFU_DETACH\` to the DFU interface only; nothing if there is none |
| Autoboot Abort Storm | serial | Space, Ctrl+C, Enter about 26 times, 40 ms apart |
| Reboot Strings Storm | serial | Eight reboot command strings, 80 ms apart |

## How to use the teardown notes

1. Choose **Teardown notes** and click a step: battery safety, finding ground and 3.3 V, locating UART pads, locating SWD pads.

![A teardown step](/wiki/shots/usb-inspector-notes.png)

2. These are general notes, not readings from your device. Disconnect the battery before probing.

## Limits

- One endpoint is listened to at a time, one packet per read. Isochronous endpoints are not supported.
- The fingerprint is an ID lookup only. It cannot tell a genuine chip from a clone.
- The serial knocks toggle DTR and RTS from their current state, so a line that is already asserted changes the result.
- No knock is guaranteed to work; it depends on the target firmware.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| "Could not claim interface" | The operating system or another program owns it, or its class is protected. |
| Nothing arrives while listening | Check that the endpoint is IN and that the device needs no command first. |
| "no DFU interface" | The firmware has no DFU runtime interface, so nothing was sent. |
| The lamp reads **Unplugged** | The listener has stopped. Plug the device in and interrogate it again. |
`
  },
  {
    id: 'esp-dump',
    toolId: 'esp-dump',
    category: 'utilities',
    title: 'Silicon Memory Dump — Hardware eFuses & Flash Geometry',
    summary: 'Identify an ESP chip (family, MAC, features, flash size) through esptool-js, read the partition table, and dump any range, a full backup or a single partition of SPI flash to a .bin file via the RAM stub.',
    tags: ['Silicon Dump', 'eFuses', 'Flash Dump', 'esptool', 'ROM Bootloader', 'MAC Address', 'ESP32'],
    readTime: '18 min read',
    content: `
# Silicon Memory Dump — eFuse & Flash Geometry

The **Silicon Memory Dump** workbench (window title *ESP32 Silicon Inspection & Flash Memory Dump*) reads from the chip and never writes to its flash. It uses **esptool-js**, bundled with the app through npm (loaded as a lazy chunk, no CDN request), and has three functions:
- **IDENTIFY CHIP**: connects through esptool-js and shows the **Chip** family, the factory **MAC Address**, **Features / Crystal** and the **Flash** (manufacturer, device and size decoded from the JEDEC id).
- **READ PARTITION TABLE**: reads the table at \`0x8000\` and lists each partition, with a per-partition **Dump** button.
- **DUMP FLASH TO .BIN**: reads a flash range (or a full backup, or one partition) and downloads it as a file, using the esptool-js RAM stub.

It does not read or display the other eFuse blocks, security flags or silicon revision.

---

### 1. What Are eFuses?

eFuses are microscopic, one-time programmable (OTP) physical electronic fuses inside the silicon die. Once burned (blown from 0 to 1), an eFuse can **never** be reset or restored. They store permanent hardware characteristics and cryptographic security configurations.

<details>
<summary>Background: ESP32 eFuse Memory Map (BLOCK0 to BLOCK3) & SPI Flash IDs</summary>

For reference, the original ESP32 divides its eFuse controller into 4 physical blocks (the workbench itself only reads the MAC words in BLOCK0):

| Block | Name | Bit Length | Function & Security Significance |
| :--- | :--- | :---: | :--- |
| **BLOCK0** | System Parameters | 256 bits | Factory MAC address, silicon revision, flash voltage (1.8V vs 3.3V), JTAG disable, download mode lock. |
| **BLOCK1** | Flash Encryption Key | 256 bits | 256-bit AES key for on-the-fly hardware flash decryption. Read-protected when active. |
| **BLOCK2** | Secure Boot Key | 256 bits | 256-bit SHA-256 digest or RSA public key hash for cryptographically signed boot verification. |
| **BLOCK3** | Custom User Data | 256 bits | Free space for OEM serial numbers and device certificates. |

#### SPI Flash JEDEC ID (decoded by IDENTIFY CHIP into the Flash card)
SPI flash chips answer the JEDEC command \`0x9F\` with a manufacturer byte and a capacity byte:
- **Manufacturer Byte**:
  - \`0xEF\`: Winbond Electronics
  - \`0xC8\`: GigaDevice
  - \`0xC2\`: Macronix
  - \`0x20\`: Micron / XMC
- **Capacity Byte**:
  - \`0x16\`: 32 Mbit (4 Megabytes)
  - \`0x17\`: 64 Mbit (8 Megabytes)
  - \`0x18\`: 128 Mbit (16 Megabytes)

</details>

---

### 2. Using the Tool

1. **Pick the baud rate** in the **Baud** selector (115200, 460800 or 921600). If the faster rate fails, the tool falls back to 115200; the error text suggests retrying at 115200.
2. **IDENTIFY CHIP**: esptool-js does not use the port already connected in the app; the browser shows its own serial port prompt (the chosen port is reused for later actions). The cards fill in with chip, MAC, features/crystal and flash. The board may need to be in download mode (see the Bootloader Forcers). The workbench does not report Secure Boot, flash encryption or JTAG state.
3. **Pick a range**: click a **Quick Backup Targets** preset (Bootloader Partition 0x1000 / 28 KB, Partition Table 0x8000 / 4 KB, NVS Storage 0x9000 / 20 KB) or type a **Start Offset (Hex)** and **Dump Size (Bytes)**. The **Full Flash Backup** button is disabled until **IDENTIFY CHIP** has detected the flash; it then shows "0x0 • <size> (detected)" and dumps the whole flash.
4. **READ PARTITION TABLE** lists Name, Type, Subtype, Offset, Size and Flags for each entry, and reports whether the table's MD5 entry is present and valid, plus any warnings. Click **Dump** on a row to read just that partition.
5. Click **DUMP FLASH TO .BIN** (or a preset, Full Flash Backup or a partition's Dump). esptool-js uploads the RAM stub and reads flash with a progress bar, so it works on newer ESP chips (S2, S3, C2, C3, C6, H2) as well as the ESP8266 and ESP32.
6. The result downloads as \`esp_flash_dump_0x<offset>_<length>B.bin\`. If the port is busy, disconnect it in the Terminal and close other serial tabs first.

Dumps from a chip with flash encryption enabled are read as stored (ciphertext).

---

### 3. Upstream Project & Engineering Attribution

| Project / Tool | Authoring Organization / Maintainers | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **espefuse.py / esptool.py** | Espressif Systems (Fredrik Ahlberg, Angus Gratton, et al.) | [github.com/espressif/esptool](https://github.com/espressif/esptool) | GPL-2.0 |
| **ESP32 Technical Reference Manual (eFuse Controller)** | Espressif Systems | [espressif.com Documentation](https://www.espressif.com) | Hardware Specification |
| **JEDEC Solid State Technology Association Standard** | JEDEC Standard JESD216 (Serial Flash Discoverable Parameters - SFDP) | [jedec.org](https://www.jedec.org) | Open Industry Standard |
`
  },
  {
    id: 'usb-descriptors',
    toolId: 'usb-descriptors',
    category: 'utilities',
    title: 'USB Descriptor Explorer — Device Tree & lsusb -v',
    summary: 'Device tree of any USB device with each descriptor decoded field by field beside its hex, plus descriptor file import, compare and lsusb -v export. Read-only.',
    tags: ['USB', 'Descriptor', 'lsusb', 'WebUSB', 'Device Tree', 'Endpoint', 'Interface', 'Class Codes', 'Enumeration', 'Hex'],
    readTime: '7 min read',
    content: `
# USB Explorer: Descriptor Tree

The **Device tree** view of *USB Explorer & Autopsy* (brand plate **USB-SCOPE**) does the job of \`lsusb -v\` or a desktop USB device tree viewer in the browser: the descriptor tree on the left, the selected descriptor decoded field by field on the right, and its raw bytes highlighted in a hex pane. It is read-only. It only sends standard \`GET_DESCRIPTOR\` requests and never writes to the device.

The window also has a **Raw console** for endpoint transfers, **Boot knocks** and **Teardown notes**; see the USB Recon & Autopsy article.

## What you need

- A Chromium browser (Chrome or Edge) over HTTPS or localhost for live devices. Opening files and the sample device work without WebUSB.
- A USB device the browser is allowed to see. On Linux you may need a udev rule; on Windows, raw descriptors can only be read if no other driver blocks the browser from opening the device.
- Or nothing at all: use **Load sample device** or a descriptors file.

## How to inspect a device

1. Open the tool and choose **Device tree** in the view bar. The lamp reads **No device**.

![The empty device tree](/wiki/shots/usb-inspector-empty.png)

2. Plug the device in, press **Inspect a USB device** and pick it in the browser's chooser. The summary strip shows VID:PID, names, USB and device version, class and configured power, and the lamp reads **Device read**. To follow this guide without hardware, press **Load sample device** instead: the lamp reads **SAMPLE** and a notice stays on screen. The pictures below use the sample.

![A device loaded (sample data)](/wiki/shots/usb-inspector-sample.png)

3. Click any row in the tree (configuration, interface, endpoint, class-specific descriptor, BOS capability or string). The arrows fold a branch. The right pane decodes that descriptor and the hex pane highlights its bytes.

![An endpoint selected in the tree](/wiki/shots/usb-inspector-endpoint.png)

4. Click a field row to highlight just the bytes of that field. **Off** is the offset inside the blob named in the hex pane header.

![One field highlighted in the hex pane](/wiki/shots/usb-inspector-field.png)

5. Press **Copy as lsusb -v** for a text report, or **JSON** to save the decoded data with the raw bytes. A report or file made from the sample is marked as sample data.

## How to open a descriptors file

Accepted files:

- the binary \`descriptors\` file from Linux sysfs (\`/sys/bus/usb/devices/<bus-port>/descriptors\`),
- a hex dump (spaces, commas or \`0x\` prefixes; \`#\` starts a comment),
- a **JSON** file exported by this tool.

1. Press **Open file** and choose the file. The lamp reads **File loaded** and the tree is built by the same parsers as for a live device.

![A descriptors file opened](/wiki/shots/usb-inspector-file.png)

2. If the file is damaged, the message says where: the line of a bad hex byte, or the byte offset of a descriptor that does not fit.

![A bad hex byte reported with its line number](/wiki/shots/usb-inspector-bad-file.png)

## How to compare two devices or firmware versions

1. Load the first device (inspect it, open its file or load the sample) and press **Pin**. The bar at the bottom reads **Pinned**.

![The first set of descriptors pinned](/wiki/shots/usb-inspector-pinned.png)

2. Load the second one: inspect another device, or open a file.

![The second set loaded](/wiki/shots/usb-inspector-file.png)

3. Press **Compare**. Each changed, added or removed field is listed with its pinned and current value. Press **Compare** again, or click a tree row, to go back to the field view.

![Field-by-field differences](/wiki/shots/usb-inspector-compare.png)

## Panels and controls

| Control | What it does |
| :--- | :--- |
| **Inspect a USB device** / **Inspect** | Opens the browser's device chooser. |
| **Previously allowed** | Re-inspects a device this site was already granted. |
| **Re-read** | Reads the descriptors again. |
| **Open file** | Loads a descriptors file. |
| **Load sample device** / **Exit sample** | A made-up composite device. Hardware actions are disabled while it is loaded. |
| **Pin** / **Compare** | Field-level comparison. |
| **To console** | Opens the same device in the Raw console. |
| Device tree | Device, qualifier, configurations, interface associations, interfaces and alternate settings, endpoints, class-specific descriptors (HID, CDC, DFU, UVC/UAC, hub), SuperSpeed companions, BOS capabilities, strings. |

On a narrow window the panes stack.

![The tool at phone width](/wiki/shots/usb-inspector-narrow.png)

## Limits

- The browser does not expose bus speed, port path, hub topology or the bound driver.
- HID report descriptors are not read (only the report length in the HID descriptor). UVC and UAC units beyond the headers are named but shown as undecoded bytes.
- The WebUSB landing-page URL and the Microsoft OS 2.0 descriptor set need vendor requests, which this view never sends.
- Binary and hex files carry no string descriptors, so names are blank and a comparison with such a file looks at string index numbers only.
- Some devices are never listed by the browser's chooser.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| "Could not open the device" | Another driver or program owns it. The tree then shows only what the browser cached. On Linux add a udev rule; close vendor software. |
| The lamp reads **Unplugged** | The device was removed. What was read stays on screen; plug it in and inspect again. |
| Inspect is greyed out | The sample is loaded (press **Exit sample**) or the browser has no WebUSB. |

## References

- USB 2.0 specification, chapter 9; USB-IF Defined Class Codes; W3C WebUSB.
- Vendor and product names come from the bundled usb.ids list.
`
  },
  {
    id: 'hid',
    toolId: 'hid',
    category: 'utilities',
    title: 'HID Inspector: Monitor Gamepads and HID Gadgets, Record Reports, Decode Descriptors',
    summary: 'An input-device monitor over WebHID: named buttons and axes with bit lamps, report-rate meter, record and playback, output and feature reports, and a report-descriptor decoder. Includes a labelled sample device.',
    tags: ['HID', 'WebHID', 'Gamepad', 'Joystick', 'Keyboard', 'Mouse', 'Report Descriptor', 'Report Rate', 'Record Playback', 'Feature Report'],
    readTime: '8 min read',
    content: `
# HID Inspector

The **HID Inspector** (model plate HID-MON) is an input-device monitor. It stands in for tools such as gamepad-tester pages, \`hid-recorder\` / \`hid-decode\` and descriptor viewers: it opens a Human Interface Device over WebHID, shows each input report as named buttons and axes, measures the report rate, records and replays reports, sends output and feature reports, and decodes report descriptors.

It writes to a device only when you press **Send**, **Set** or a keyboard LED button.

![The HID Inspector before a device is opened](/wiki/shots/hid-start.png)

---

## What you need

- **Browser:** Chrome or Edge (any Chromium browser with WebHID), on HTTPS or \`localhost\`. Firefox and Safari have no WebHID; there, the Decoder and the sample device still work.
- **Hardware:** a gamepad, joystick, macro pad, knob, UPS or vendor gadget. None is needed for the sample device or the Decoder.
- **Drivers:** none. The operating system's own HID driver is used. On Linux your user needs read/write access to the \`/dev/hidraw*\` node (a udev rule).

The screenshots below use the **sample device**: a made-up gamepad with a fixed capture. The yellow "Simulated data" banner and the SAMPLE lamp stay visible while it is on, and nothing in it comes from hardware.

---

## How to watch a device's input

1. Press **Open HID device**, pick the device in the browser dialog and confirm. To practise without hardware press **Load sample device** instead. The left tree lists the device, its collections, reports and usages with their current values. The centre shows the latest report.

![Sample gamepad loaded: tree, live report and composer](/wiki/shots/hid-monitor.png)

2. Move sticks and press buttons. Read the raw bytes (amber = changed since the previous report with the same id; the eight small lamps are bits 7 to 0), the button lamps, the stick pads and the hat compass. Scroll to **Values** for one bar per axis, the number, the physical value when the device declares one, the lowest and highest value seen, and a short trace. Amber brackets on a bar mark the seen range; the circular arrow button resets it. This is the quick test for a stick that does not reach its ends or drifts at rest.

![Axis bars with seen range and traces](/wiki/shots/hid-values.png)

3. Scroll to **Report log** for the last 60 reports with timestamps and the gap to the previous report of the same id. **CSV** saves the logged samples of the selected report id (one column per field, up to the last 500 reports). **Clear** empties the log.

![Report log with changed bytes marked](/wiki/shots/hid-log.png)

4. If the device has several input reports, choose one with the **ID** buttons above the live view (or click the report in the tree). **Freeze** holds the display while reports continue to be collected.

![A second report id decoded as a media-key array](/wiki/shots/hid-second-report.png)

The **Report rate** readout covers the last 3 seconds: rate in Hz, mean interval, jitter, minimum, maximum and a bar per interval. Many devices only send when something changes, so keep a stick moving while you measure.

---

## How to record and play back

1. Open a device and press **Record**. Use the controls, then press **Stop recording**. (The sample device comes with a capture already loaded, so start at step 2.)

![The transport bar under the monitor, with the sample capture loaded](/wiki/shots/hid-monitor.png)

2. Press **Play**. The log is cleared and the recorded reports run through the decoder with their original timing; the bar shows the position and **Stop playback** ends it. Nothing is typed, clicked or sent to the device.

![Playback running](/wiki/shots/hid-playing.png)

3. **Save** downloads the recording as JSON. **Open** loads a saved file back into the transport.

![A saved recording opened from disk](/wiki/shots/hid-open-recording.png)

---

## How to send output and feature reports

1. Open a real device. The right-hand column lists its output and feature reports. With the sample device these controls are disabled and say why.

![Output and feature composer, disabled for the sample device](/wiki/shots/hid-monitor.png)

2. **Output:** choose the report id, type the bytes in hex (without the report id byte) and press **Send**. If the report has keyboard LED usages, LED toggle buttons appear and send at once.
3. **Feature:** **Get** reads the report into the box. **Set** writes the bytes in the box after a confirmation; vendor feature reports can change settings or firmware state.
4. Read the result under **Traffic**: green for success, red with the browser's message for a failure.

No screenshot shows a completed send, because that needs real hardware.

---

## How to inspect the open device's descriptor

1. Open a device (or load the sample) and choose the **Descriptor** tab.
2. Read the **Reports** table on the left (collection, type, id, size, fields) and the item listing on the right. **Copy** or **Save** exports the listing.

![Reports table and reconstructed items](/wiki/shots/hid-descriptor.png)

The listing is **reconstructed** from the collections the browser parsed. WebHID never gives a page the raw descriptor bytes, so item order, nesting and repeated global items can differ from what the device sends.

---

## How to decode a descriptor you have as hex

1. Choose the **Decoder** tab. No device is needed and nothing is sent anywhere.

![Empty decoder](/wiki/shots/hid-decoder-empty.png)

2. Paste the descriptor, press **File** to open a text or binary file (for example Linux's \`/sys/class/hidraw/hidraw0/device/report_descriptor\`), or press **Load example** for the boot mouse from the HID specification. Press **Decode**. You get the report layout, a field table and an item listing with byte offsets.

![Boot mouse descriptor decoded](/wiki/shots/hid-decoder.png)

3. Fix any error it reports: a bad token is named with its line number, a cut-off item with its byte offset.

![A truncated descriptor reported at its byte offset](/wiki/shots/hid-decoder-error.png)

Accepted forms: spaced, comma or \`0x\` separated bytes, continuous hex, C arrays with comments, and \`usbhid-dump\` / \`lsusb -v\` lines with offset prefixes.

---

## Narrow windows

In a narrow tool window or on a phone the panes stack: live report first, then the tree, then the composer and transport.

![The sample device at phone width](/wiki/shots/hid-narrow.png)

---

## Controls

| Control | Purpose |
| :--- | :--- |
| Status lamp | No device, Connected, Recording, Playing, SAMPLE, Unplugged or WebHID unavailable. |
| **Open HID device** / **Close** | Browser picker; close releases the device. Devices you allowed before are listed for one-click reopening. |
| **Load sample device** / **Exit sample** | Static sample data; unavailable while a real device is open. |
| Tree | Devices, collections, reports and usages with live values. |
| Live report | Rate meter, bytes and bit lamps, button lamps, held array usages, sticks, hat, value bars, log. |
| Transport | Record, Play, position, Open, Save. |
| Composer | Output, feature, keyboard LEDs, traffic log. |

---

## Limits

- Chrome hides **keyboard and mouse collections** and **FIDO security keys** from web pages. A composite device shows only its other collections.
- A web page cannot inject input into the computer; playback only drives this screen.
- The raw report descriptor of an open device cannot be read; only the parsed collections.
- Report timing is measured when the browser delivers events, so jitter includes browser and operating-system delay. It is not a USB analyser.
- The log keeps 500 reports and a recording 200,000.
- A report whose id is missing from the descriptor is shown as raw bytes and not decoded.

---

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| Device is not in the chooser | It may expose only protected collections (keyboard, mouse, security key). |
| Opening fails | Close other programs that hold the device; on Linux check \`/dev/hidraw*\` permissions. |
| No reports arrive | Press something: many devices report only on change. Some need a feature or output report to start streaming (see the vendor's documentation). |
| "The device was unplugged" | Reconnect the cable and press **Open HID device**. The log and recording stay until you do, so you can save them. |
| Send fails | Check the report id and length against the Descriptor tab. |
| Axis brackets look wrong | Press the reset button and move the stick through its full travel again. |

---

## Under the hood

- [\`src/utils/hidInspector.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/hidInspector.js): usage naming, report decoding, physical scaling, recordings, CSV.
- [\`src/utils/hidMonitor.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/hidMonitor.js): device session, log, recording, playback, sample mode.
- [\`src/utils/usbrea/hid.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/usbrea/hid.js): raw descriptor parser used by the Decoder.

References: USB HID 1.11, HID Usage Tables 1.4, the W3C WebHID specification.
`
  },
  {
    id: 'mass-storage',
    toolId: 'mass-storage',
    category: 'utilities',
    title: 'Mass Storage Inspector: Read-Only Forensic Imager',
    summary: 'Open a raw disk image (or, experimentally, a live USB drive) and examine it without writing: MBR/GPT partitions, FAT/exFAT browsing with deleted-file recovery, hex viewer and whole-disk search, MD5 / SHA-1 / SHA-256 with expected-hash comparison, signature carving and CSV listing export.',
    tags: ['Mass Storage', 'SCSI', 'BOT', 'INQUIRY', 'READ CAPACITY', 'Sector', 'WebUSB', 'Forensics', 'FAT', 'exFAT', 'GPT', 'Disk Image', 'Read-only', 'Carving', 'Hash'],
    readTime: '10 min read',
    content: `
# Mass Storage Inspector

A read-only **forensic imager** in the browser, standing in for tools such as FTK Imager or the file view of Autopsy. The layout is the usual one: an **evidence tree** (disk, partitions, folders) on the left, the **file list** at top right, a **hex / text / picture viewer** under it, and a **hash strip** along the bottom. No WRITE command exists, so neither a drive nor an image is ever changed.

## What you need

- A raw disk image (\`.img\`, \`.dd\`, \`.raw\`, \`.bin\`). Nothing else: image files work in any modern browser and stay on your computer.
- To make one, on Linux: \`sudo dd if=/dev/sdX of=drive.img bs=4M conv=noerror,sync status=progress\` (check \`/dev/sdX\` twice; swapping \`if\` and \`of\` destroys the drive). On Windows, FTK Imager ("Raw (dd)" format) or Win32 Disk Imager (Read).
- For the experimental live-drive mode only: Chrome or Edge with WebUSB, over HTTPS or localhost.

When nothing is loaded the status lamp reads **NO EVIDENCE**.

![The empty tool, with the two ways to load evidence](/wiki/shots/mass-storage-empty.png)

## Open an image

1. Press **Open disk image file** (or **Open image** in the toolbar) and pick the file. It is read in slices, never loaded whole. The lamp reads **IMAGE LOADED**, the tree shows the partitions and the first FAT or exFAT partition is opened.

![An opened image file](/wiki/shots/mass-storage-open.png)

2. No image to hand? Press **Load example image**. It builds a small made-up disk in your browser. A yellow notice stays up and the lamp reads **SAMPLE** the whole time; **Live drive** is disabled until you press **Close**.

![The example image loaded](/wiki/shots/mass-storage-example.png)

## Browse partitions and folders

1. Click a partition in the tree. **Properties** shows its type, filesystem, label, serial, cluster size, start LBA and size; the viewer shows its boot sector.

![A partition selected, with its properties and boot sector](/wiki/shots/mass-storage-partition.png)

2. Open a folder from the tree or by clicking its row. Deleted entries are struck through and marked **deleted**; the **show deleted** box hides them.

![A folder with a deleted file](/wiki/shots/mass-storage-folder.png)

3. A partition such as NTFS or ext4 is recognised but cannot be browsed. The file list says so and suggests what to do instead.

![A filesystem that cannot be browsed](/wiki/shots/mass-storage-ntfs.png)

## Recover a deleted file

1. Open the folder that held it and click the deleted row. The viewer previews it (JPEG, PNG and GIF as a picture, plain text as text, anything else as hex).
2. Press **RECOVER** on that row to download it. Recovery reads consecutive clusters from the file's first one, so a fragmented or overwritten file comes out wrong: check what you get.

![A deleted picture previewed before recovery](/wiki/shots/mass-storage-recover.png)

## Export the file listing

1. With a FAT or exFAT partition selected, press **Export listing**. You get a CSV of every file and folder, deleted ones included (path, type, size, modified, deleted, attributes, first cluster). Deleted folders are listed but not entered. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe.
2. The **Job log** tab records what was opened, hashed, carved and exported, with UTC times. It lasts until you close the evidence.

![The job log after an export](/wiki/shots/mass-storage-export.png)

## Hash the evidence

1. Click what to hash in the tree: the disk (top line) or one partition. Press **Hash image** or **Hash partition N**. MD5, SHA-1 and SHA-256 are computed in one pass and appear in the bottom strip. **Cancel** stops the job. **Hash log** saves the values as text.

![The three hashes of the whole image](/wiki/shots/mass-storage-hash.png)

2. Paste the hash you were given into the box in the strip. It is compared by length (32, 40 or 64 hex characters) and shows **MATCH** or **MISMATCH**.

![A matching expected hash](/wiki/shots/mass-storage-verify.png)

## Carve files

Carving finds files by their content, so it works when the directory entry is gone.

1. To search only free space (where deleted data lives), select a FAT partition and press **Carve free** (or select **Unallocated space** and press **Carve free space**). **Carve** searches the whole disk or partition. Results open in the **Carved** tab with disk offset and size.

![Files carved from unallocated space](/wiki/shots/mass-storage-carve.png)

2. Click a result to preview it, and **SAVE** to download it.

![A carved picture previewed](/wiki/shots/mass-storage-carve-view.png)

Signatures: JPEG, PNG, GIF, PDF, ZIP / Office, SQLite and MP4 / MOV, checked on 512-byte boundaries and reported only when their structure is intact.

## Read sectors and search

1. Type a number in **LBA** and press **Read sector** (or Enter). The arrows step one sector at a time. Offsets are byte positions on the disk.

![A sector in the hex viewer](/wiki/shots/mass-storage-sector.png)

2. Type in **Search disk**, choose **text** or **hex**, and press **Find**. The viewer jumps to the sector and highlights the bytes. Press **Find** again for the next match. Text search is case-sensitive UTF-8 bytes; to find Windows UTF-16 text, search its bytes as hex.

![A search hit highlighted](/wiki/shots/mass-storage-search.png)

The panes stack in a narrow window.

![The tool in a narrow window](/wiki/shots/mass-storage-narrow.png)

## Live drive (experimental)

**Chrome normally refuses this.** USB mass storage (class \`08\`) is a protected interface class: a web page may not claim it, on any operating system. When that happens the tool explains it and offers **OPEN DISK IMAGE FILE INSTEAD**. It is a browser rule, not a fault in your drive.

Where a browser and device do allow it:

1. Unmount the drive, press **Live drive**, confirm the warning and pick the device. The drive is claimed for this tab until you press **Disconnect**. Properties shows the SCSI INQUIRY identity and capacity.
2. Press **Image ...** to stream the disk or partition to a file, hashing as it goes. **continue past bad sectors** zero-fills unreadable sectors and logs them (long bad runs are skipped ahead and flagged); **verify pass** re-reads and compares SHA-256.
3. If the drive is unplugged, the lamp reads **DRIVE REMOVED** and the evidence is cleared.

There are no screenshots of this part: it needs real hardware.

## Controls

| Control | What it does |
| :--- | :--- |
| **Open image** / **Load example image** / **Live drive** | Choose the evidence |
| **Hash ...** or **Image ...** | MD5 / SHA-1 / SHA-256 of the selected disk or partition (a live drive is also saved to a file) |
| **Carve**, **Carve free** | Signature search of the selection, or of its free clusters (FAT only) |
| **Export listing** | CSV of a FAT or exFAT partition |
| **Close** / **Disconnect** | Drop the evidence and every result |
| Evidence tree, **Properties** | Disk, partitions, folders, and details of the selection |
| **File list**, **Carved**, **Job log** | Results tabs |
| **Hex**, **Text**, **Picture** | Viewer tabs (hex shows up to 4 KB; files are previewed up to 64 KB, pictures up to 32 MB) |

## Limits

- Raw images only: E01, AFF, VHD and VMDK are not read.
- Browsing covers FAT12/16/32 and exFAT. NTFS, ext, HFS+ and APFS are identified only; use Autopsy / The Sleuth Kit.
- Sector size of an image file is taken as 512 bytes.
- Times are shown as stored, labelled UTC; FAT records local time with no zone.
- Carving does not rebuild fragmented files. Saving a single file or carved hit stops at 512 MB.
- Without a save-to-disk picker, imaging a live drive is buffered in memory and refused above 1 GB.
- A software tool is not a hardware write blocker. It sends no WRITE, but the operating system may still write to a mounted drive.
- No SMART or ATA pass-through.

## Troubleshooting

| Problem | What to do |
| :--- | :--- |
| "Chrome blocks this" | Expected for USB storage. Make a raw image and open it. |
| No drive in the chooser, or "another program is using it" | Same block, or the drive is mounted. Eject it, or use an image. |
| "No partitions found" | Blank, encrypted or unknown layout. You can still hash, view, search and carve. |
| A recovered file is garbled | It was fragmented or partly overwritten. Try carving. |
| The hash does not match | Check you hashed the same thing (whole disk or partition) as the expected value. |

## Under the hood

- \`src/utils/massStorageDriver.js\`: Bulk-Only Transport. SCSI INQUIRY, TEST UNIT READY, REQUEST SENSE, READ CAPACITY(10/16) and READ(10/16), with STALL and reset recovery.
- \`src/utils/diskImage.js\`, \`imaging.js\`, \`carve.js\`, \`massStorageSession.js\`: partitions and filesystems, hashing, carving, search and export.
- \`src/components/tools/MassStorageWorkbench.jsx\`: the workbench.
`
  },
  {
    id: 'ptp',
    toolId: 'ptp',
    category: 'utilities',
    title: 'PTP / MTP Camera — Tethered Capture & Photo Import over WebUSB',
    summary: 'Step-by-step guide to the camera tether app: connect a camera or phone in PTP mode, browse folders and thumbnails, read EXIF, download selected or all files, change exposure settings, fire the shutter with auto-save, upload, delete and troubleshoot.',
    tags: ['PTP', 'MTP', 'Camera', 'Tethering', 'Photos', 'EXIF', 'WebUSB', 'Still Image', 'PIMA 15740'],
    readTime: '7 min read',
    content: `
# PTP / MTP Camera

A tethering and import app for cameras and phones that speak the **Picture Transfer Protocol** (PIMA 15740; MTP is PTP with vendor extensions). It stands in for desktop camera-tether and photo-import software: storage and folders on the left, the picture and thumbnail grid in the middle, camera settings on the right, and a capture bar with a shutter button along the bottom.

---

### What you need

| Item | Detail |
| :--- | :--- |
| Browser | Chrome or Edge (WebUSB), over HTTPS or localhost. Firefox and Safari do not have WebUSB. |
| Camera or phone | USB data cable. On a phone choose **Transfer photos / PTP** in the USB notification and keep the screen unlocked. On a camera pick PTP / PC connection if it asks. |
| Windows | The device must use the **WinUSB** driver (for example set with Zadig). The stock camera driver keeps the browser out; switching it back restores Windows import. |
| macOS | The system service \`ptpcamerad\` grabs cameras. Close Photos and Image Capture; you may need to stop \`ptpcamerad\` before connecting. |
| Linux | Eject the camera in your file manager, and add a udev rule if access is denied (see the Linux Setup tool). |

No camera? The **Sample device** fills every panel with invented data and generated placeholder pictures. The status lamp reads SAMPLE, a notice stays on screen, and everything that would talk to hardware is disabled. The screenshots below use it, so the shutter and download buttons appear greyed out in them; with a camera connected they are live.

---

### How to connect

1. Plug the camera in and switch it on, then open the tool. The lamp reads **NO CAMERA**.

![Empty state with the Connect camera button](/wiki/shots/ptp-start.png)

2. Click **Connect camera** and choose the device in the browser's list. The lamp changes to **CONNECTED**, and storage, folders, settings and the newest files appear. To look around first, click **Sample device** instead.

![Sample device loaded](/wiki/shots/ptp-sample.png)


### How to find pictures

1. Click a folder in the left rail. **All files** shows everything; **Card root** shows only files outside any folder.

![Folder 100SAMPL opened](/wiki/shots/ptp-folder.png)

2. Narrow the grid with **All / JPEG / RAW / Video / Other** and choose an order: newest, oldest, name or largest.

![RAW filter applied](/wiki/shots/ptp-filter.png)

3. Switch to the detail list to compare format, size, dimensions and capture time.

![Detail list view](/wiki/shots/ptp-list.png)

4. Click a file, then open **File info** for its details and EXIF. For a JPEG the EXIF is read from the first 64 KiB when the camera can send part of a file; otherwise press **Full view**, which downloads the whole picture and shows it large.

![File info tab with EXIF](/wiki/shots/ptp-fileinfo.png)


A big card is listed 48 files at a time. Use **Load more** or **Load all** under the grid; filters, sorting and **Select all** cover the loaded files.

### How to copy pictures to the computer

1. Tick the pictures you want. The button shows how many are selected.

![Three pictures selected](/wiki/shots/ptp-select.png)

2. Press **Download N selected**. Chrome and Edge ask for a folder and write straight into it (a file with the same name is replaced). If you cannot pick a folder, several files arrive as one zip.
3. **Download all** copies every file in the open folder, including ones not loaded in the grid yet. The bar above the capture controls shows the file and percentage. Large files are fetched in 1 MB pieces when the camera supports it.

### How to shoot tethered

1. Open the **Camera** tab. Choose ISO, shutter speed, aperture, white balance and so on from the lists; each change goes to the camera at once. Values marked read-only, and settings the camera does not report, cannot be changed.

![Camera settings tab](/wiki/shots/ptp-settings.png)

2. Tick **Auto-save new shots** and pick a folder. Every new picture is then copied to the computer as it arrives, whether you fire from here or on the camera.
3. Press the round **shutter button**. The new picture is added, selected and shown in the large view.
4. Watch the **Events** tab to see what the camera reports (ObjectAdded, DevicePropChanged, CaptureComplete). The tool listens automatically when the camera has an event endpoint.

![Events tab](/wiki/shots/ptp-events.png)


### How to upload or delete

1. **Upload** (in the toolbar) copies a file from the computer to the camera's first storage after you confirm. It appears only when the device accepts uploads.
2. **Delete** removes the ticked files from the card after a confirmation. There is no undo, so download first.

### Narrow windows

In a narrow window the panes stack, the grid comes first and the capture controls stay at the bottom.

![The tool in a narrow window](/wiki/shots/ptp-narrow.png)


---

### Panels and controls

| Area | What it does |
| :--- | :--- |
| Status lamp | NO CAMERA, CONNECTING, CONNECTED, BUSY, UNPLUGGED, FAILED or SAMPLE. |
| Storage and Folders | Free space per storage, read-only marker, folder tree. |
| Toolbar | File-type filter with counts, sort order, grid or list, select all, clear, refresh, upload. |
| Large view | Thumbnail of the focused file; **Full view** fetches the JPEG. |
| Camera / File info / Events | Battery and settings; file details and EXIF; the camera's event log. |
| Capture bar | Shutter, aperture, ISO and exposure compensation readouts, shutter button, auto-save, download and delete. |
| Status bar | Model, firmware, serial number and how many files are loaded. |

---

### Limits

- There is **no live view** and no vendor-specific tether mode (Canon EOS, Nikon, Sony extensions). Only standard PTP operations are used, so many cameras expose few or read-only settings, and some refuse the standard remote shutter.
- MTP phones are spoken to with core PTP operations only: no MTP property lists, and a phone usually shows only what its PTP mode shares.
- Files of 4 GB and larger report no exact size over PTP and are fetched in one piece, which may fail for lack of memory.
- RAW and video files have no large preview, and EXIF is read from JPEG only.
- This has been tested against a simulated camera, not a range of physical models.

### Troubleshooting

| Symptom | What to do |
| :--- | :--- |
| Device is not in the browser's list | Use a data cable, choose PTP (not charging only) on the device, unlock it. |
| "Unable to claim interface" or access denied | Another driver or program holds the camera: see **What you need** for your system. |
| "Device busy" | Wait for the card light to stop, then try again. |
| Connected but no storage or files | Unlock the phone, or insert a card and press **Refresh**. |
| "The camera took no picture" | Check focus and lens cap, and that the camera allows remote capture. |
| "Operation not supported" | That camera or mode does not offer the function. |
| Lamp reads UNPLUGGED | Reconnect the cable, switch the camera on and connect again. |

---

### Implementation

- Driver: [\`src/utils/ptpDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/ptpDriver.js): container framing, datasets, properties, events, upload and partial download.
- Session state: [\`src/utils/ptpSession.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/ptpSession.js); EXIF: [\`src/utils/ptpExif.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/ptpExif.js).
- Tests: \`tests/ptp.test.js\`, \`tests/ptpSession.test.js\`, \`tests/ptpWorkbench.test.jsx\`.
`
  },
  {
    id: 'fido2',
    toolId: 'fido2',
    category: 'utilities',
    title: 'FIDO2 Security Key: key manager and WebAuthn lab',
    summary: 'Read a FIDO2 / U2F key (model, versions, options, limits, PIN attempts left), then register and authenticate a test credential in a WebAuthn lab with decoded attestation and relying-party checks. Read-only on the key.',
    tags: ['FIDO2', 'U2F', 'CTAP', 'CTAP-HID', 'WebAuthn', 'Passkey', 'Security Key', 'YubiKey', 'AAGUID', 'WebHID'],
    readTime: '10 min read',
    content: `
# FIDO2 Security Key

A security-key manager in the browser, standing in for tools such as \`fido2-token\`, a vendor key manager and a WebAuthn debugging page. It has two tabs: **Key info** reads the key itself over CTAP-HID, and **WebAuthn lab** uses the key through the browser's own WebAuthn stack. It is read-only on the key: it does not list or delete stored credentials, change the PIN or reset anything.

## What you need

| Job | Browser | Hardware and setup |
| :--- | :--- | :--- |
| Key info | Chrome or Edge (WebHID), HTTPS or localhost | A USB security key. The browser must be started with \`--disable-hid-blocklist\` (see below). On Linux the key's \`hidraw\` device must be readable by your user (udev rule). On Windows, direct access to FIDO devices may also need an elevated browser. |
| WebAuthn lab | Any browser with WebAuthn | A security key or a platform authenticator. No flag. |
| Sample device | Any | Nothing |

## How to read a key

1. Open the tool. The lamp reads **NO KEY**.

![First open: nothing read yet](/wiki/shots/fido2-start.png)

2. Chrome and Edge hide security keys (HID usage page \`F1D0\`) from web pages. Close the browser and start it with \`--disable-hid-blocklist\` for this session only. That flag lets every site you visit ask for blocked HID devices, so close the browser when you are done.

![The warning on the empty screen](/wiki/shots/fido2-start.png)

3. Plug the key in, press **Read security key (WebHID)** and pick it in the browser's chooser. The lamp turns to **KEY CONNECTED**. (The pictures from here use the sample device, so the lamp reads SAMPLE.)

![Key card, PIN attempts and options](/wiki/shots/fido2-sample-key.png)

4. Read the left column: model name, firmware, AAGUID, **PIN tries left**, **UV tries left** (fingerprint keys), free passkey slots, transports, protocol versions and extensions. Reading the counters sends no PIN.

![The key card and counters](/wiki/shots/fido2-sample-key.png)

5. Read the right column: every option with its meaning, the algorithms in the key's order of preference, and the limits. Scroll or drag the divider to see more.

![Algorithms and limits](/wiki/shots/fido2-sample-limits.png)

6. Press **Export report** to save the CTAPHID details, the getInfo fields and the counters as JSON.

![Export report](/wiki/shots/fido2-export.png)

## How to check which key is which

1. After reading a key, use **Ping** (echoes 32 random bytes), **Wink** (blinks the key, if it can) or **Identify** (CTAP 2.1: waits up to 30 seconds for a touch). The buttons are greyed out until a key is connected, and stay greyed out for the sample device.

![Ping, Wink and Identify in the toolbar](/wiki/shots/fido2-sample-key.png)

2. Press **Disconnect** when finished. If you pull the key out instead, the lamp reads **UNPLUGGED**.

![Before a key is connected](/wiki/shots/fido2-start.png)

## How to register and authenticate in the WebAuthn lab

1. Open the **WebAuthn lab** tab. Step 1 reports what this browser supports.

![The lab before anything is registered](/wiki/shots/fido2-lab-open.png)

2. Open **Client capabilities** if you want the browser's full list.

![Client capabilities](/wiki/shots/fido2-lab-capabilities.png)

3. In step 2 choose **User verification** and **Attestation**. Leave **Discoverable (resident) credential** unticked unless you want to use one of the key's limited slots; ticking it asks for confirmation when you register.

![Registration options](/wiki/shots/fido2-lab-options.png)

4. Press **Register test credential** and touch the key. The relying-party checks and the decoded result appear on the right. (Shown with sample data.)

![Registration checks and tree](/wiki/shots/fido2-lab-registration.png)

5. Expand or collapse the tree: attestation format, signature algorithm, certificate chain (subject, issuer, validity), flag lamps, sign count, AAGUID, credential ID and public key. **Copy JSON** copies it all.

![Decoded attestation](/wiki/shots/fido2-lab-attestation.png)

6. Press **Authenticate** and touch the key again. The **Assertion** view checks the challenge, origin, RP ID hash, user presence, the signature (against the public key you just registered) and whether the sign count went up.

![Assertion checks](/wiki/shots/fido2-lab-assertion.png)

## How to explore without hardware

1. Press **Sample device** (toolbar) or **Load sample device**.

![Load the sample from the first screen](/wiki/shots/fido2-start.png)

2. Every panel fills with a made-up key under a **Simulated data** banner. Hardware actions and the lab buttons are disabled. **Exit sample** clears it.

![Sample device loaded](/wiki/shots/fido2-sample-key.png)

3. In a narrow window the columns stack.

![Narrow window](/wiki/shots/fido2-narrow.png)

## Reference

| Control | What it does |
| :--- | :--- |
| Read security key (WebHID) | CTAPHID_INIT, authenticatorGetInfo and the PIN / UV retry counters |
| Ping / Wink / Identify | CTAPHID_PING, CTAPHID_WINK, authenticatorSelection |
| Export report | JSON file; a sample export is named and marked SAMPLE |
| Register test credential / Authenticate | \`navigator.credentials.create\` / \`get\` with the RP ID fixed to this page's hostname |

**Checks:** a tick passed, a cross failed, a dash could not be checked (for example no counter on the authenticator, or a key type the browser cannot verify).

**Model names** come from a short table shipped with the tool. For an AAGUID not in it, the community list on GitHub (passkeydeveloper/passkey-authenticator-aaguids) is fetched on demand. If neither knows the model you see the AAGUID only. An AAGUID is a claim by the device, not proof of what it is.

## Limits

- The attestation signature and certificate chain are decoded, **not verified**, and are not checked against the FIDO metadata service.
- Credential management, PIN set or change, reset and fingerprint enrolment are not offered.
- USB HID only for Key info: no NFC or Bluetooth. The lab can use whatever the browser offers.
- A U2F-only key has no getInfo, so there is no AAGUID, options or algorithm list.
- A lab credential only works on this site. A discoverable one stays on the key until you delete it with your key's own manager.

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| The chooser is empty | The blocklist is in place: see step 2, or use the WebAuthn lab |
| "Security key did not answer (timeout)" | Replug the key, close other programs using it, and pick the FIDO interface |
| PIN counters show a dash | No PIN is set, or the key refused the query (the note beside the toolbar says why) |
| Identify is greyed out | The key does not report FIDO_2_1 |
| NotAllowedError in the lab | The prompt was cancelled or timed out, or the key has no credential for this site |
| SecurityError in the lab | The page address has no valid RP ID (for example a bare IP address): use the hostname or \`localhost\` |

## Technical notes

CTAP-HID sends 64-byte reports: an init packet (channel, command, length, data) and numbered continuation packets. CTAP2 payloads are CBOR. Code: \`src/utils/fido2Driver.js\`, \`src/utils/webauthnLab.js\`, \`src/components/tools/Fido2Workbench.jsx\`. References: FIDO CTAP 2.1, W3C Web Authentication, W3C WebHID, RFC 8949.
`
  },
  {
    id: 'usb-rea',
    toolId: 'usb-rea',
    category: 'utilities',
    title: 'USB Protocol RE: Turn a Labeled Capture into a Driver',
    summary: 'A capture analyser for USB reverse engineering: decode a usbmon or USBPcap recording packet by packet, infer the vendor protocol from the actions you noted, and get a report, a Python driver scaffold and a Wireshark dissector.',
    tags: ['USB', 'Reverse Engineering', 'usbmon', 'USBPcap', 'pcapng', 'Wireshark', 'Dissector', 'Protocol Inference', 'Packet Analyser', 'Hex Dump', 'usb-rea'],
    readTime: '10 min read',
    content: `
# USB Protocol RE (usb-rea)

Vendor apps for RGB controllers, AIO coolers, lamps and LCD panels talk to their device over a private USB protocol. This tool works that protocol out from a recording: you run the vendor app, capture the USB traffic, note what you clicked and when, and the analyser lines each action up with the bytes that changed.

It stands in for a **capture analyser** (the packet list, detail tree and hex pane you know from Wireshark or a hardware USB analyser) with a protocol-inference engine behind it. The engine is a browser port of [usb-rea](https://github.com/emirmrkaljevic/usb-rea) by Emir Mrkaljević (MIT).

---

## What you need

- **To look around:** nothing. **Load example** builds a capture of a made-up fan controller in the page.
- **For your own device:** a capture in pcap or pcapng form (gzip is fine) from Linux usbmon (link types 189, 220) or Windows USBPcap (249).
- **To record:** Wireshark with USBPcap (Windows) or the usbmon kernel module (Linux), plus the vendor app that drives the device.
- **Browser:** any current browser. No WebUSB, no drivers and no permissions are used, because the tool only reads files.

---

## How to: try it with the example

1. Open **USB Protocol RE**. The lamp reads **No capture**. Press **Load example**.

![Empty state with Open capture and Load example](/wiki/shots/usb-rea-empty.png)

2. The example is analysed straight away. The lamp reads **SAMPLE** and a banner stays up while the made-up data is loaded. Explained commands are tinted indigo in the list and device replies green; the first command is selected.

![Packet list with the example capture, detail tree and bytes](/wiki/shots/usb-rea-example.png)

3. In **Packet details**, click a field such as the value bytes. The same bytes light up in the hex pane. Clicking a byte in the hex pane selects its field.

![A decoded value field highlighted in the hex pane](/wiki/shots/usb-rea-detail.png)

4. Open **Commands** to see one byte strip per command (constant, command ID, value, counter, checksum and so on), the formulas, and the packet behind every action. A frame number jumps to that packet.

![Inferred commands with byte roles and evidence](/wiki/shots/usb-rea-commands.png)

5. Open **Descriptors** to see what the device said about itself during enumeration. Select a row to read its decoded fields in the packet view.

![Device, configuration and string descriptors found in the capture](/wiki/shots/usb-rea-descriptors.png)

Press the **X** button to close the example.

---

## How to: record a capture and mark your actions

1. Open **Capture help** for the recording steps on your operating system. On Windows, start a capture on the USBPcap root hub the device sits on. On Linux, run \`sudo modprobe usbmon\` and capture on the \`usbmonN\` that matches the bus shown by \`lsusb\`.

![Capture instructions for Windows and Linux](/wiki/shots/usb-rea-help.png)

2. Open **Marker** on the same computer that is capturing. Just before each click in the vendor app, type what you are about to do (\`brightness 50%\`) and press Enter. Record at least 3 values of each setting. A label starting with \`seen\` (\`seen rpm 1180, temp 34\`) records what the app displayed, which is used to decode replies. **End current action**, **Undo last** and **Clear** tidy the list.

![Action marker with three brightness actions recorded](/wiki/shots/usb-rea-marker.png)

3. Stop the capture, save it as pcapng, then press **Use in analysis** (or **Download .actions.json** to keep the list). The marks survive a page reload in the same browser tab.

![The marker toolbar with Use in analysis and Download](/wiki/shots/usb-rea-marker.png)

---

## How to: infer the protocol from your capture

1. Press **Open capture** and choose the pcapng file. The **Session** view opens. If more than one device was recorded, choose one under **Target device**; **Auto** takes the one with the most host-to-device data.

![Session view after opening a capture](/wiki/shots/usb-rea-open.png)

2. Load the actions file, or paste its JSON into the box. If the marker computer's clock differs from the capture's, enter the difference in **Timestamp offset (s)**; it is added to every marker.

![Actions JSON loaded and ready](/wiki/shots/usb-rea-markers.png)

3. Press **Infer protocol**. The work runs in a background worker with a progress bar in the status bar, and **Cancel** stops it. The lamp then shows the number of commands found. Open **Packets**: the Info column names the command and your action on each explained packet.

![Own capture after inference, with commands named in the list](/wiki/shots/usb-rea-inferred.png)

If you change the actions, offset or device afterwards, the generated files are marked out of date and **Infer protocol** comes back.

---

## How to: analyse without timestamps

1. Record the capture with a pause of a couple of seconds between clicks, and write down the order of the actions. Open the capture.

![Capture opened, Session view](/wiki/shots/usb-rea-open.png)

2. Choose **Labels only (split on pauses)**, type one action per line in the order you clicked, and press **Infer protocol**. The traffic is split at the longest pauses.

![Action labels typed one per line](/wiki/shots/usb-rea-labels.png)

---

## How to: take the results away

1. **Report** is a Markdown description of every command: byte layout, value formulas, handshake, replies and caveats. **Copy** it or download it (the header button **Download report** does the same).

![Markdown protocol report](/wiki/shots/usb-rea-report.png)

2. **Driver** is a Python (pyusb) scaffold with a function per command. Read it before running it: it sends what was inferred to real hardware.

![Generated Python driver](/wiki/shots/usb-rea-driver.png)

3. **Dissector** is a Wireshark Lua script. Put the \`.lua\` file in Wireshark's plugins folder and future captures show your field names. **JSON** holds the raw model.

![Generated Wireshark Lua dissector](/wiki/shots/usb-rea-dissector.png)

---

## How to: filter and export packets

1. In **Packets**, narrow the list with the filter bar: hex bytes, explained packets or one command, device, endpoint number, direction and transfer type. The count shows how many packets match, and the crossed-funnel button clears the filter.

![List filtered to the color command](/wiki/shots/usb-rea-filter.png)

2. Press **CSV** to export exactly the listed packets, with their data, action and command columns.

![The CSV button beside the packet count](/wiki/shots/usb-rea-filter.png)

---

## How to: check whether someone already documented the device

1. Open **Lookup**, type the VID:PID (\`1e71:170e\`, or an \`ID 1e71:170e\` line from \`lsusb\`) and press **Look up**. You get the vendor and product name and any open-source project known to speak the protocol. Tick the OpenDeviceDB box to also ask online; only the VID:PID is sent.

![Lookup result for a documented cooler](/wiki/shots/usb-rea-lookup.png)

---

## Panel and control reference

| View | What it holds |
| :--- | :--- |
| **Packets** | Filter bar, packet list, detail tree, hex and ASCII pane. Arrow keys and Page Up/Down move the selection. Drag the dividers to resize. |
| **Commands** | Byte roles, formulas and evidence for each inferred command. |
| **Descriptors** | Device, configuration, string and HID report descriptors seen in the capture. |
| **Report / Driver / Dissector / JSON** | The generated files, with Copy and Download. |
| **Session** | Target device, actions JSON or labels, timestamp offset. |
| **Marker** | Timestamped action notes for a recording in progress. |
| **Lookup** | VID:PID search. |
| **Capture help** | How to record on Windows and Linux. |

In a narrow window the view rail becomes a wrapping row and the list keeps the number, time and Info columns.

![The analyser in a 420 pixel wide window](/wiki/shots/usb-rea-narrow.png)

---

## What it infers

| Role | Example |
| :--- | :--- |
| Command IDs and constant headers | \`5a 10\` against \`5a 20\` |
| Linear values, 8/16/32-bit, little or big endian | \`fan 2650\` sends \`0a 5a\` |
| Bitfields and lookup tables | DPI 250 sends \`08\`, 500 sends \`07\` |
| Rolling counters and checksums | sum8, xor8, CRC8, CRC16 (CCITT, XMODEM, MODBUS, KERMIT) |
| Device replies and readings | RPM \`u16le\`, temperature \`(raw - 40) / 2\` |
| Handshakes, session tokens, state-gated commands | step 2 echoes bytes of the reply to step 1 |
| Image streams to a screen | JPEG, PNG, BMP, WebP or RGB565 frames, kept apart from the commands |

A linear fit must survive a leave-one-out check; otherwise the result is a lookup table and says so.

---

## Limits

- A browser cannot sniff USB traffic, so recording is done with the operating system's tools.
- You need the vendor app while recording. Document a device before the vendor drops support.
- The tool never talks to a device. Running the generated driver is up to you.
- The inference is evidence-based guesswork: check the frame numbers it cites, especially below 100% explained.
- Isochronous details, pcapng comments and zstd-compressed captures are not supported.
- The hex pane shows the first 4096 bytes of a packet.
- A matching VID:PID in the lookup is a hint, not proof. Vendors reuse IDs.

---

## Troubleshooting

| Problem | What to do |
| :--- | :--- |
| "not a pcap/pcapng capture" | Save from Wireshark as pcapng or pcap (gzip is fine). |
| "no USB transfers in this file" | The capture is of another link type, such as a network interface. Record on usbmon or USBPcap. |
| "Capture truncated at frame N" | The file is cut off. Everything before frame N is loaded; record again if actions are missing. |
| No commands, or actions unmatched | Set the timestamp offset, pick the right target device, or switch to Labels only. |
| "N labels but only M host-to-device messages" | There are more labels than messages. Remove the extra lines. |
| Values show as lookup tables | Record more, and more varied, values of that setting. |
| No descriptors and no VID:PID | Start the capture before plugging the device in. |
`
  }
];
