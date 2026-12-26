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
    title: 'MicroPython Files: browser IDE for MicroPython and CircuitPython',
    summary: 'Browse, edit, run and back up the files on a MicroPython or CircuitPython board, use its REPL and install mip packages, or explore a sample board.',
    tags: ['MicroPython', 'CircuitPython', 'REPL', 'Raw REPL', 'File Manager', 'IDE', 'Thonny', 'mip', 'boot.py', 'main.py'],
    readTime: '8 min read',
    content: `
# MicroPython Files

A small MicroPython IDE in the browser, in the spirit of a desktop IDE such as Thonny: the board's file tree on the left, a tabbed editor in the middle and a REPL console below. It talks to **MicroPython** or **CircuitPython** boards (ESP32, RP2040, STM32, nRF52 and others) over the raw REPL, so you do not need \`mpremote\`, \`ampy\` or \`rshell\`.

![First open: the toolbar, the empty tree, the editor area and the console](/wiki/shots/micropython-empty.png)

## What you need

- A board already running MicroPython or CircuitPython (this tool does not flash the firmware).
- A desktop browser with Web Serial (Chrome or Edge), and the board's USB serial driver if your system needs one (CP210x, CH340, FTDI).
- A connection made with **CONNECT** in the app header, usually at 115200 baud. The tool shares that port with the rest of the app.
- No hardware? Press **Load sample board**.

## Try it with the sample board

1. Press **Load sample board**. A made-up filesystem appears, the status lamp reads **SAMPLE** and a notice stays on screen.

![The sample board with main.py open](/wiki/shots/micropython-sample.png)

2. Click folders to open them and files to open them in tabs. Every action that needs a board is switched off. **Exit sample** removes the sample files.

## Browse and open files

1. Connect the board, then press **Scan files**. This interrupts whatever program is running. The tree, the free-space bar and the status bar (board name, firmware version, free RAM) fill in.
2. Click a folder to open it and a file to read it. Folders are read when you first open them.

![A nested folder opened and a library file in a tab](/wiki/shots/micropython-browse.png)

3. Open more files; each gets a tab. A file that is not UTF-8 text is shown as read-only hex, so it cannot be damaged by saving it as text.

![Several files open in tabs](/wiki/shots/micropython-tabs.png)

## Edit and save

1. Type in the editor. An amber dot on the tab and **not saved to board** in the status bar mark unsaved text.

![An edited file, marked unsaved](/wiki/shots/micropython-edit.png)

2. Press **Save** or Ctrl-S. The file is written in small blocks with a progress bar. Saving does not restart the board.
3. For a new script, select a folder, press **New file**, type a name, write the code, then **Save**.

![A new script that is not on the board yet](/wiki/shots/micropython-new-file.png)

## Run, stop and reset

1. Open a file and press **Run** (F5 or Ctrl-Enter). The text in the tab runs on the board, saved or not. Output streams into the console, followed by the traceback if it raises.
2. While it runs, lines typed at the prompt go to the script's \`input()\`.
3. Press **Stop** (Ctrl-C) to interrupt a looping script.
4. **Soft reset** (Ctrl-D) restarts the interpreter and runs \`boot.py\` and \`main.py\`. **Hard reset** (power icon) calls \`machine.reset()\` after a confirmation; the serial connection may drop.

## Use the REPL

1. When nothing is running, type Python at the \`>>>\` prompt and press Enter. Up and Down recall earlier lines.
2. With the prompt focused, Ctrl-C interrupts and Ctrl-D soft resets. **Clear** empties the console. The prompt sends one line at a time; put indented blocks in a file and Run it.

## Manage files and folders

1. **Upload** adds one or more files to the selected folder; **Upload folder** (folder-with-arrow icon) keeps the folder structure. You can also drag files onto a folder in the tree. Existing names ask before being overwritten.
2. **Download** saves the selected file. With a folder (or the root) selected you get a zip of everything in it, which is a quick backup of the board.
3. **New folder**, **Rename** (pencil) and **Delete** (bin) act on the selection. Deleting a folder deletes its contents after a confirmation.
4. **Refresh** (circular arrows) re-reads the board.
5. During a transfer, **Cancel** in the status bar stops after the current block. A cancelled write can leave a partial file.

## Install packages

1. Open the **Packages (mip)** tab.

![The mip box and the bundled offline drivers](/wiki/shots/micropython-packages.png)

2. Enter a micropython-lib name (\`umqtt.simple\`, optionally \`name@version\`), a \`github:org/repo/path[@branch]\` file or an \`https://.../package.json\` URL and press **mip install**. The browser downloads the files and writes them to \`/lib\`; the board needs no network.
3. Or pick a bundled driver (nothing to download) and press **Install to /lib**. The search box filters the list.

![Searching the bundled drivers](/wiki/shots/micropython-drivers.png)

## In a narrow window

The tree, editor and console stack; scroll to reach the editor and console.

![The tool in a narrow window](/wiki/shots/micropython-narrow.png)

## Controls

| Control | What it does |
| --- | --- |
| Status lamp | NO BOARD, PORT OPEN (not read yet), BOARD READY, READING / WRITING / DELETING / INSTALLING / RUNNING, ERROR or SAMPLE |
| Run / Stop / Soft reset / Hard reset | Run the open tab, send Ctrl-C, Ctrl-D, or \`machine.reset()\` |
| Save / New file | Write the tab to the board / start a new tab in the selected folder |
| New folder / Upload / Upload folder / Download | Folder and transfer actions on the selected folder or file |
| Rename / Delete / Refresh | Act on the selection / re-read the tree |
| Board (shown with several boards) | Picks which connected board is used |

## How transfers work

Each operation enters the raw REPL (Ctrl-C, Ctrl-A), runs short generated scripts and leaves again (Ctrl-B). Files move as Base64 in 768-byte blocks, so a large file never has to be compiled as one script. Reads check each block's length and a simple additive checksum (not a CRC). Writes stop on any error the board raises. Paths are quoted as Python string literals.

## Limits

- One operation at a time, over one serial port; speed depends on the baud rate and board.
- The editor has Python and JSON highlighting but no completion, search panel or debugger.
- The console is a line-based prompt, not a full terminal: no tab completion or cursor keys on the board side.
- mip downloads only from \`micropython.org\` and \`raw.githubusercontent.com\` over https.
- No WebREPL, no \`mpremote mount\`, and no \`.mpy\` compiling in the browser.
- CircuitPython makes its filesystem read-only to code while the CIRCUITPY drive is mounted over USB, so saving fails with an OSError there.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| "did not enter the raw REPL" | Check that the board runs MicroPython or CircuitPython and the baud rate is right. Press Stop, then Scan files again. A reset may help. |
| Scan stops your program | Expected: the raw REPL interrupts it. Soft reset to start \`main.py\` again. |
| OSError 30 when saving | Read-only filesystem (see CircuitPython above). |
| OSError 28 | The flash is full; delete files. |
| MemoryError while running | The script is too big to compile in RAM; split it into modules. |
| mip install fails with 404 | Check the package name or URL. |
| Board disconnected mid-job | Reconnect and Scan files. Open tabs keep their text and are marked unsaved. |

## Attribution

The raw REPL protocol and \`mip\` package index come from [MicroPython](https://github.com/micropython/micropython) (MIT).
`
  },
  {
    id: 'improv',
    toolId: 'improv',
    category: 'utilities',
    title: 'Improv Wi-Fi: give a board your Wi-Fi over serial',
    summary: 'A step-by-step wizard that provisions Wi-Fi over USB serial with the Improv protocol (or MicroPython / ESP-AT), with device identity, network scan, result URL and a packet log.',
    tags: ['Improv Wi-Fi', 'Provisioning', 'ESPHome', 'WLED', 'ESP-AT', 'MicroPython', 'Wi-Fi', 'Serial'],
    readTime: '6 min read',
    content: `
# Wi-Fi Setup (Improv serial provisioner)

A board that has just been flashed does not know your Wi-Fi network. This tool hands it the network name and password over the USB serial cable, the way the device setup dialog of a web firmware installer does: detect the board, scan, pick a network, send the password, and get the device's address back.

It speaks the open [Improv Wi-Fi serial protocol](https://www.improv-wifi.com/serial/) (used by ESPHome, WLED and many ESP Web Tools builds), with two plain-text fallbacks for boards at a MicroPython prompt or running Espressif's ESP-AT firmware.

![The wizard with no port connected](/wiki/shots/improv-start.png)

## What you need

- A browser with Web Serial (Chrome, Edge or Opera on a computer). On Android the app's WebUSB serial fallback is used.
- The board on a data-capable USB cable, with the driver for its USB-serial chip if your system needs one (CP210x, CH340, FTDI).
- Firmware that can do one of: Improv serial, a MicroPython REPL, or ESP-AT.
- The network's name and password. Most ESP chips join 2.4 GHz networks only.

No board? Press **Sample device**. An invented board and invented networks walk the whole wizard, a yellow banner stays up, the lamp reads SAMPLE and nothing is sent.

## How to: set up a board that speaks Improv

The screenshots use the sample device; with a real board the buttons read **Detect device**, **Scan networks** and **Provision**.

1. Leave **Firmware speaks** on **Improv**, plug the board in and press **Connect port** (or CONNECT in the app header) and choose its port. The tool asks for the board's state and identity at once.

![Mode selector and Connect port](/wiki/shots/improv-start.png)

2. Check the **Device** card: name, firmware, version and chip. If nothing answers, press the board's reset button and then **Detect again**.

![Device identified, step 2 current](/wiki/shots/improv-detect.png)

3. Press **Scan networks**. The table lists what the board can see, strongest first, with signal bars, dBm and whether the network is locked.

![Scan results](/wiki/shots/improv-scan.png)

4. Click a network, or type the name of a hidden one. Type the password; the eye button shows it.

![Network chosen and password typed](/wiki/shots/improv-credentials.png)

5. Press **Provision**. The stepper follows the states the board reports. When it has joined, the green card shows the address it returned, with **Copy** and, at the top, **Open device page**.

![Provisioned, with the device address](/wiki/shots/improv-done.png)

A board that was already set up reports its address as soon as it is detected. Press **Change network** to set it up again.

## How to: rename the device and check its network

1. On the Device card press **Read names and network**. Newer firmware answers with its device name, hostname and network state; older firmware answers "unknown command" and the card says it does not offer them.

![The Read names and network result on the Device card](/wiki/shots/improv-detect.png)

2. Edit **Name** or **Hostname** and press **Set**. Firmware may only allow this while it reports the Ready state.

![Device card with name, hostname and network state](/wiki/shots/improv-detect.png)

## How to: use the MicroPython or ESP-AT fallback

1. Choose **MicroPython** or **ESP-AT** under **Firmware speaks**, then connect the port. No identity is exchanged in these modes.

![MicroPython mode selected](/wiki/shots/improv-mode.png)

2. Press **Scan networks**, pick a network and enter the password, then press **Provision**.

![Scan table and credential fields](/wiki/shots/improv-credentials.png)

3. The device address shown when done is the IP the board printed.

![Result card](/wiki/shots/improv-done.png)

MicroPython mode interrupts the running program (Ctrl-C), uses the raw REPL so the script is not echoed, and waits about 15 seconds for the join. ESP-AT mode switches command echo off (ATE0) before sending AT+CWJAP, asks for the address with AT+CIFSR, and switches echo back on.

## How to: debug firmware with the protocol log

1. Scroll to **Protocol log**. Every packet is listed with time, direction, type, decoded contents, checksum status and raw bytes.

![Protocol log](/wiki/shots/improv-log.png)

2. A frame with a wrong checksum is marked **BAD** and otherwise ignored. **Bytes** hides the hex column, **Save** downloads the log as text, **Clear** empties it.

![Log toolbar](/wiki/shots/improv-log.png)

## Controls

| Control | What it does |
| :--- | :--- |
| Status lamp | NO PORT, PORT OPEN, DETECTING, DEVICE READY, SCANNING, PROVISIONING, PROVISIONED, PRESS DEVICE BUTTON, FAILED or SAMPLE |
| Stepper | Detect, Scan networks, Enter credentials, Provision, Done |
| Highlighted button | The one next action for the current step |
| Detect again, Rescan | Repeat those steps |
| Sample device | Offered while no port is connected |

## Protocol reference

A packet is the text IMPROV, version 0x01, a type byte, a length byte, the data, and a checksum (sum of all earlier bytes, modulo 256).

| Type | Meaning |
| :--- | :--- |
| 0x01 | Current state: 0x00 stopped, 0x02 ready, 0x03 provisioning, 0x04 provisioned (0x01, authorization required, is also shown) |
| 0x02 | Error: 0x01 invalid packet, 0x02 unknown command, 0x03 unable to connect, 0x05 bad hostname, 0xFF unknown |
| 0x03 | RPC command: 0x01 Wi-Fi settings, 0x02 request state, 0x03 device info, 0x04 scan, 0x05 hostname, 0x06 device name, 0x07 network state |
| 0x04 | RPC result: length-prefixed strings |

## Passwords and limits

- The password is not saved, is cleared from the field once the board joins, and shows as dots in the protocol log, along with its length and the checksum. The tool sends it straight to the port, so the app's terminal and hex views do not record it.
- The tool cannot control what the firmware does with it. A board that prints or echoes the password will show it in the Terminal.
- WPA-Enterprise and static IP settings are not part of Improv. A browser cannot find the device by mDNS; use the address the board returns or your router's client list.
- The MicroPython and ESP-AT modes are best-effort text commands, not a standard.

## Troubleshooting

| Symptom | Try |
| :--- | :--- |
| No Improv reply | Reset the board, press Detect again. Check the baud rate (usually 115200) and that the firmware includes Improv serial |
| Authorization required | Press the button on the device |
| Unable to connect | Check the password, use a 2.4 GHz network, move closer to the access point |
| Scan shows nothing | Rescan, or type the network name |
| Port cannot be opened | Close other programs (or other tools here) holding the port |

## Attribution

| Standard | Authors | Reference | License |
| :--- | :--- | :--- | :--- |
| Improv Wi-Fi | ESPHome and Home Assistant projects, Nabu Casa | [improv-wifi.com](https://www.improv-wifi.com) | Apache-2.0 |
`
  },
  {
    id: 'telemetry',
    toolId: 'telemetry',
    category: 'utilities',
    title: 'Telemetry Gauges: Serial Instrument Cluster',
    summary: 'Dials, bars and digit tiles for JSON, key=value and CSV lines from the serial port, with warn and alarm limits, peak hold, an alarm log and log-file review.',
    tags: ['Telemetry', 'Gauges', 'Dials', 'Redline', 'Artificial Horizon', 'Sensors', 'JSON', 'CSV'],
    readTime: '6 min read',
    content: `
# Telemetry Gauges (DASH-6)

Telemetry Gauges is an instrument cluster for any numbers your firmware prints over serial: round dials with needles, redline zones and peak-hold markers, bar and digit tiles, an artificial horizon, an alarm log and a channel mapping editor. It stands in for desktop serial dashboard programs and for a wired gauge cluster on a test bench.

The gauges show only values parsed from a line of text. Until a value arrives a gauge shows dashes and has no needle.

---

## What you need

- A device that prints text lines over a serial port (USB-UART adapter or native USB serial).
- Chrome or Edge on a desktop for Web Serial. Without hardware you can use the sample stream or open a saved log in any modern browser.
- The baud rate of your firmware, set in the app header before you press **CONNECT**.

### Line formats

| Format | Example line | Channels |
| --- | --- | --- |
| Key and value (\`=\` or \`:\`) | \`temp=24.5 rpm=3200\` | \`temp\`, \`rpm\` |
| JSON object | \`{"rpm": 4820, "imu": {"pitch": 3}}\` | \`rpm\`, \`imupitch\` |
| Numbers only (comma, semicolon, space or tab), with an optional \`$TAG,\` prefix | \`$DATA,12.5,-4.2,24.5\` | \`ch_1\`, \`ch_2\`, \`ch_3\` |

Keys are lower-cased and everything except letters, digits and underscores is removed. Scientific notation and \`0x\` hex are accepted. Key and value pairs must make up at least 40 % of the line, so ordinary log sentences are not read as data. Boot noise (lines starting \`rst:\`, \`boot:\`, \`[SYS]\`, \`[WiFi]\` and similar) is ignored.

---

## How to read a device live

1. Open the tool. The dials show dashes and the lamp reads **NO PORT**.

![The empty cluster before any data](/wiki/shots/telemetry-start.png)

2. Optionally map a key before it arrives: type it in **new key** under Channel mapping and press **Map key**. A dial for it appears, still showing dashes.

![A mapped dial waiting for its first value](/wiki/shots/telemetry-map-key.png)

3. Set the baud rate in the header, press **CONNECT** and pick the port. The lamp reads **WAITING** until the first line with numbers, then **LIVE**. Each new key makes its own gauge: the first four are dials, the next four bars, the rest digit tiles.

If nothing arrives for three seconds the lamp reads **STALE** and the gauges dim; they keep the last values. If the port closes the lamp reads **PORT CLOSED**. While connected, **Hold** freezes the gauges and the channel table (recording continues) and **Resume** catches up. **Clear** empties the cluster.

## How to try it without hardware

1. Press **Load sample**. An invented, fixed stream of engine and attitude lines is parsed like serial data. The lamp reads **SAMPLE** and a banner stays on screen.

![The cluster filled from the sample stream](/wiki/shots/telemetry-sample.png)

2. Switch the layout preset to **Bars**, **Dials** or **Digits** to draw every channel the same way. **Cluster** returns to each channel's own gauge type.

![The sample channels drawn as bars](/wiki/shots/telemetry-bars.png)

3. Press **Exit sample** to return to the serial port. Serial input is ignored while the sample is loaded.

## How to map channels and set limits

1. Click a gauge or a table row. **Channel mapping** shows that key.
2. Choose **Dial**, **Bar**, **Digits** or **Hidden**, then type a name, unit, gauge minimum and maximum. Empty minimum and maximum mean automatic: a rounded range around the values seen. With no gauge type chosen it is automatic too; press the chosen type again to go back to that.
3. Fill **Warn above / below** and **Alarm above / below**. They draw amber and red zones, and a value on a limit counts as over it. Leave a box empty to switch that limit off.

![The channel table and the mapping editor](/wiki/shots/telemetry-mapping.png)

4. Open **Alarm log** to see each time a channel entered warning or alarm, or cleared. Live entries show the clock time; sample and file entries show the line number. Turn on **Alarm tone** to hear a chirp when a live channel enters alarm.

![Threshold crossings from the sample stream](/wiki/shots/telemetry-alarms.png)

5. Open **Serial lines** to check what was received and how many values each line gave. A line marked **ignored** did not match a format.

![Received lines with the number of values parsed from each](/wiki/shots/telemetry-lines.png)

## How to review a saved log

1. Press **Open log** and pick a text file (up to 5 MB) with the same line formats. The lamp reads **LOG FILE** and serial input is ignored.

![A greenhouse sensor log opened from a file](/wiki/shots/telemetry-log-open.png)

2. Press **Load layout** to apply names, ranges and limits saved earlier with **Save layout**.

![The same log with its saved layout applied](/wiki/shots/telemetry-log-layout.png)

3. Scroll down for minimum, peak, average and a history line per channel. **CSV** exports the samples, numbered by line because a log carries no reliable time.

![Per-channel statistics for the log](/wiki/shots/telemetry-log-channels.png)

4. Press **Close log** to go back to the serial port.

---

## Controls

| Control | What it does |
| --- | --- |
| Layout preset | Cluster, Dials, Bars or Digits |
| History (20 / 100 / 500) | Samples kept per channel for the sparkline and the average |
| Reset peaks | Sets minimum, peak and history to the current value |
| Alarm tone | Chirp on a new live alarm (off by default) |
| CSV | Downloads the sample log (last 5000 lines with values) |
| Save layout / Load layout | Channel mapping, preset and history length as a JSON file |

The mapping, preset and history length are also remembered in this browser. Changes made while the sample is loaded are not.

The white triangle on a dial, and the white tick on a bar, mark the highest value since the last reset. Channels named \`pitch\` and \`roll\` (degrees) drive the artificial horizon in the Cluster preset.

![The tool in a narrow window](/wiki/shots/telemetry-narrow.png)

## Limits

- Text lines only. Binary protocols such as MAVLink are not decoded.
- Only the board selected in the header is read. Selecting another board clears the live readings.
- Values are read only while this tool is open; earlier serial output is not replayed.
- **Avg** and the sparkline cover the history length, not the whole session. Peak and minimum cover everything since the last reset.
- Alarm limits are checked in the browser. Do not rely on them for safety.

## Troubleshooting

- **Lamp stays on WAITING:** check the baud rate, and that each line ends with a newline.
- **Lines marked ignored:** use one of the three formats above; extra words around a single value can push it under the 40 % rule.
- **Channels named ch_1, ch_2:** your lines carry no names. Give them names in Channel mapping.
- **Garbled lines:** the baud rate does not match the firmware.
- **No tone:** browsers allow sound only after you click something; toggle Alarm tone off and on.
`
  },
  {
    id: 'alerts',
    toolId: 'alerts',
    category: 'utilities',
    title: 'Crash & Panic Alerts: Serial Crash Annunciator and Decoder',
    summary: 'Watch a serial stream or a saved log for panics, faults, watchdog resets and brownouts; get latching alarm tiles, captured context, decoded backtraces and reboot-loop detection.',
    tags: ['Crash Alerts', 'Panic', 'Guru Meditation', 'Watchdog', 'Brownout', 'Stack Overflow', 'HardFault', 'Backtrace', 'ELF', 'addr2line', 'ESP-IDF'],
    readTime: '8 min read',
    content: `
# Crash & Panic Alerts

**Crash & Panic Alerts** (model plate *PANIC-WATCH*) watches serial output for crash signatures and behaves like an alarm annunciator: one window (tile) per kind of failure that flashes until you acknowledge it, a list of incidents with the captured lines, and a decoded view of the cause, registers and backtrace. It stands in for Tera Term triggers or a \`grep\` pipeline combined with the backtrace decoder in an IDE monitor.

## What you need

- For live watching: a serial connection to the target (USB-UART adapter or the board's own USB port) and Chrome or Edge, which provide Web Serial. Connect with the **CONNECT** button in the app header.
- For a saved capture: any text log. No hardware or port is needed.
- For function names: the unstripped \`.elf\` of the exact firmware that crashed.
- No hardware at all: press **Replay sample crash log**.

## How to watch a board

1. Open the tool. The lamp reads **No serial port** until a port is open, then **Monitoring**. Every tile reads CLEAR.

![The annunciator with nothing connected](/wiki/shots/alerts-start.png)

2. Press **Lamp test** to see and hear an alarm. Doing this once also lets the browser play sound later.

![Lamp test: every armed window lights](/wiki/shots/alerts-lamp-test.png)

3. Connect the port in the header and leave the window open. On a match the tile flashes, the lamp counts the unacknowledged alarms, the chime sounds and the terminal is paused. Matching runs only while this window is open.

## How to try it with the sample

1. Press **Replay sample crash log**. The lamp reads **SAMPLE** and a banner says the data is made up. The sample never sounds, pauses or notifies.

![Sample log: six failures and a reboot loop](/wiki/shots/alerts-sample.png)

2. Press **Exit sample** to return to your own incidents. Live serial monitoring carries on underneath, and the footer says if a live alarm is waiting.

## How to read an incident

1. Click a row. **Context** shows the lines before the match, the matched line (highlighted) and the lines after it. **Copy dump** and **Save dump** take the text with you.

![Captured lines of a Guru Meditation](/wiki/shots/alerts-context.png)

2. Open **Decoded** for the cause, what it usually means, the reset reason, registers, backtrace frames and, for Cortex-M, the CFSR fault bits.

![Decoded cause and backtrace](/wiki/shots/alerts-decode.png)

3. Click a tile to list only that kind of failure; click it again to show all.

![Filtered to HardFault](/wiki/shots/alerts-filter.png)

## How to acknowledge and clear

1. Press **ACK** on a row, or **Acknowledge all**. A flashing tile turns steady amber (ACKED): the failure stays on record.

![All alarms acknowledged](/wiki/shots/alerts-acked.png)

2. **Clear acked** removes acknowledged incidents; **Clear** empties everything. **Export report** saves a JSON file with every incident, its lines and its decode.

## How to scan a saved log

1. Press **Open log** and choose a text capture. Incidents are numbered by line, since a saved file carries no reliable arrival time. A file scan does not sound or pause anything. Files over 4 MB are scanned from the last 4 MB.

![Results of scanning a capture](/wiki/shots/alerts-open-log.png)

## How to get function names

1. Press **Load ELF** and pick the \`.elf\` from your build folder. It is read in the browser and not uploaded. Backtrace frames and PC/LR then show \`function+offset\`.

![Backtrace resolved from a loaded ELF](/wiki/shots/alerts-load-elf.png)

2. For file and line numbers, press **Copy command** under **Decoded** and run the \`addr2line\` command against the same ELF.

## How to change what is watched

1. Open **Signature rules**. **Armed** switches a built-in signature off and on; **Sound** and **Pause** set what each one does. The toolbar **Sound** and **Auto-pause** buttons override all of them.

![The signature table](/wiki/shots/alerts-rules.png)

2. Type a phrase (matched without regard to case) or a \`/regular expression/flags\` and press **Add rule**. Custom rules light the **Custom rule** tile. An invalid expression is matched as plain text, with a warning.

![A custom rule added](/wiki/shots/alerts-add-rule.png)

## Controls

| Control | What it does |
| :--- | :--- |
| **Sound** | Alarm chime on a match |
| **Notify** | Desktop notification and flashing tab title when the tab is hidden. Asks for permission the first time |
| **Auto-pause** | Pauses the main terminal on a match |
| **Before** / **After** | Lines of context to keep (0 to 50, default 4 and 20) |
| **Reboot loop** tile | Lights at 3 boot banners within 60 seconds on the live stream. Its number is the boots seen |

Built-in signatures cover kernel panics (Linux, Zephyr), Guru Meditation, Cortex-M faults, watchdog resets, brownout, stack overflow, assert/abort and heap corruption. Rules, toggles and line counts are kept in this browser.

A second signature of the same kind inside one dump (\`assert failed\` then \`abort() was called\`) counts as one incident, unless a reboot came between them.

## Limits

- A browser cannot run \`addr2line\` or read DWARF here: names come from the ELF symbol table only, with no file or line. ELF files must be little-endian and unstripped.
- Matching needs this window open and the computer awake. A background tab still receives data but the browser may delay sound.
- The newest 50 incidents are kept, and they are lost on reload. Export them first.
- A match is text matching: a log line that merely mentions "HardFault" raises the alarm.
- Signatures are matched within about 512 characters, so a custom expression cannot span a long stretch of output.
- There are no webhooks or e-mail alerts.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| No alarm on a real crash | Check the baud rate in the header; garbled text never matches. Check the signature is **Armed** |
| No sound | Press **Lamp test** once, and check **Sound** is on for both the toolbar and the signature |
| No notification | Allow notifications for this site. They only appear while the tab is hidden |
| Backtrace says "not resolved" | Load the ELF from the same build as the running firmware |
| "No symbol table" | The ELF was stripped; use the one in the build folder |
| Register dump is cut off | Raise **After** |

## References

- [ESP-IDF fatal errors](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-guides/fatal-errors.html) (Espressif, Apache-2.0)
- [GNU Binutils addr2line](https://www.gnu.org/software/binutils/)
`
  },
  {
    id: 'automation',
    toolId: 'automation',
    category: 'utilities',
    title: 'Test Runner & Scripts: send / expect test suites',
    summary: 'Write serial test suites as a script or a form, run or step through them, soak them, read a timed transcript and export reports. Includes a dry run against a sample device.',
    tags: ['Automation', 'Test Runner', 'Scripting', 'Expect', 'Regression Testing', 'Bench Test', 'QA'],
    readTime: '7 min read',
    content: `
# Test Runner & Scripts

The Test Runner sends bytes to a serial device, waits for the reply and marks each step passed or failed, with its time. It plays the role of a bench test runner, or of a pyserial and pexpect script, without installing anything. The model plate on the window reads **RUNBOOK**.

## What you need

- A browser with Web Serial (desktop Chrome, Edge or Opera), or WebUSB serial on Android.
- A serial device and its driver (CP210x, CH340, FTDI or native USB CDC).
- To try it without hardware: nothing. Use **Dry run against sample device**.

The port is the one opened with **CONNECT** in the app header. Baud rate and framing come from there.

## How to try it without hardware

1. Open the tool. With no port the lamp reads **NO PORT**.

![Test Runner with no port connected](/wiki/shots/automation-start.png)

2. Press **Dry run against sample device**. A sample suite loads, the lamp reads **SAMPLE** and a simulated-data notice stays on screen. No port is read or written in this mode.

![Sample suite loaded](/wiki/shots/automation-sample.png)

3. Press **Dry run**. The running step has an amber lamp and the transcript fills as bytes go out and come back.

![A step running](/wiki/shots/automation-running.png)

4. When it ends the summary shows 7 passed and 1 failed. The failure is deliberate.

![Finished dry run](/wiki/shots/automation-results.png)

Press **Exit sample** to get your own suite back.

## How to write a suite

1. Load a starting point from **Load...** (AT modem, MicroPython or U-Boot presets, or a suite you saved).

![MicroPython preset loaded](/wiki/shots/automation-preset.png)

2. Or type in the **Script** editor, one step per line. The step list updates as you type.

![A three step script](/wiki/shots/automation-write.png)

3. If a line is wrong, its number turns red and the reason is listed below the editor. Running and adding steps stay disabled until it is fixed.

![A script error](/wiki/shots/automation-error.png)

4. To edit with menus instead, click a step and use **Step settings**. The arrows, copy and bin buttons reorder, duplicate and remove steps.

![Step settings form](/wiki/shots/automation-form.png)

5. Name the suite and press the disk button to keep it in this browser. **Export suite** downloads it as JSON; the upload button imports a JSON suite or a plain text script.

![A saved suite](/wiki/shots/automation-saved.png)

## How to run and read the results

1. Connect the port, then press **Run**. Without hardware, the same buttons work in the sample mode. Each step shows **PASS** or **FAIL** and its time, and the coloured bar gives the whole suite at a glance.

![Results of a run](/wiki/shots/automation-results.png)

2. Click a failed step. **Step settings** shows why it failed and what was received.

![Details of a failed step](/wiki/shots/automation-failed-step.png)

3. Click a step with a regular expression to see what it captured.

![A captured value](/wiki/shots/automation-captured.png)

4. Press **Hex** above the transcript to see the exact bytes.

![Transcript in hex](/wiki/shots/automation-hex.png)

5. Press **Stop** to end a run early. The step in progress is marked **STOPPED**.

![A stopped run](/wiki/shots/automation-stopped.png)

6. Export with **Report** (readable text with the transcript), **JSON** (settings, results and transcript), **JUnit XML** (for CI dashboards) or **CSV**.

## How to debug one step at a time

1. Select the step to start from and press **Step**. Only that step runs and the selection moves to the next one. The lamp reads **STEP PAUSED** on a real port. Captured values carry over to later steps.

![Two steps run one at a time](/wiki/shots/automation-step.png)

2. **Reset** clears results, transcript and captured values and selects step 1.

## How to soak test

1. Set **Repeat** (1 to 1000) and press **Run**. **Runs passed** counts clean runs and the **Pass/runs** column shows which step is flaky.

![Three repeated runs](/wiki/shots/automation-repeat.png)

The step results, JUnit and CSV describe the last run. JSON and Report also carry the run count, and JSON carries the per-step tally.

## Script reference

| Line or clause | Meaning |
| :--- | :--- |
| \`send "AT"\` | Send text. Escapes: \`\\r \\n \\t \\0 \\e \\xNN \\\\\`. \`\\"\` is a quote. \`\${name}\` inserts a captured value. |
| \`eol cr\`, \`lf\`, \`crlf\` | Add a line ending (default none). |
| \`expect "OK"\` | Wait for text. Alone on a line it waits without sending. |
| \`expect /v(\\d+)/i\` | JavaScript regular expression; groups become \`\${1}\`, \`\${2}\` or their names. \`i\` ignores case. |
| \`expect-any "..."\` | Any of several texts, separated inside the quotes by two vertical bars. |
| \`expect-not "ERROR"\` | Fail if the text appears before the timeout. |
| \`nocase\` | Ignore case for a text expect. |
| \`timeout 1000\` | Milliseconds to wait. |
| \`delay 500\` | Pause. |
| \`dtr 1\`, \`rts 0\` | Set a control line. |
| \`baud 115200\` | Reopen the port at another rate. |
| \`repeat 5\` / \`until 10\` | Run N times, or retry until it passes, at most N times. |
| \`retries 2\` | Extra attempts before failing. |
| \`onfail stop\`, \`continue\`, \`goto 3\` | What happens after a failure (default stop). |
| \`# text\` | Comment. |

Comments stay while you edit the script. Changing a step with the form, or saving and reloading the suite, rewrites the script without them.

## Limits

- Suites run only while this tab is open; a background tab may slow timers. There is no headless or scheduled run.
- Times are measured in the browser, checked about every 50 ms, and include USB latency. Do not use them as precise measurements.
- Each step only sees data that arrives after it starts. Output that arrived before, for example during a delay, is not matched by the next step.
- Only the port that was active when the run started is read. Closing it or switching ports stops the run.
- Each step keeps the last 4000 received characters; the transcript keeps the last 2000 records.
- Flow is limited to loops, retries and goto. This is not a JavaScript scripting environment.
- A built-in guard ends a run after 10,000 step executions.

## Troubleshooting

| Symptom | Check |
| :--- | :--- |
| **Run** is greyed out | No port connected, a script error, or no steps. |
| Every step times out, no RX rows | Baud rate, TX/RX wiring, ground, and whether another tool holds the port. |
| RX rows are unreadable | Wrong baud rate or framing. Look at them in **Hex**. |
| The device ignores commands | Most need a line ending: add \`eol crlf\` or \`\\r\\n\`. |
| A reply is visible but the step fails | Compare case and spacing; check the timeout; a reply to an earlier step may have arrived too early to count. |
| DTR or RTS steps do nothing | The adapter may not wire those lines. |

## Credits

Built on the [Web Serial API](https://wicg.github.io/serial/). The send and expect model follows the long tradition of Expect and pexpect.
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
    title: 'Silicon Memory Dump — Chip ID, eFuses & Flash Dumps',
    summary: 'Read an ESP chip identity, security state and eFuses, map its flash from the partition table, dump and verify ranges read-only, and decode NVS and app images.',
    tags: ['Silicon Dump', 'eFuses', 'Flash Dump', 'esptool', 'NVS', 'Partition Table', 'MAC Address', 'ESP32'],
    readTime: '6 min read',
    content: `
# Silicon Memory Dump

The **Silicon Memory Dump** tool (brand plate **SILICON**) is the browser stand-in for \`espefuse.py summary\` plus \`esptool.py read_flash\` in one window: a chip identity card with security lamps, a decoded eFuse table, a flash map built from the partition table, a dump job and a hex viewer. It only reads. It never burns an eFuse and never writes or erases flash.

## What you need

- Desktop Chrome, Edge or Brave (Web Serial), over HTTPS or localhost.
- An ESP board on USB, with the USB-serial driver your bridge chip needs. On Linux your user needs access to the serial port (usually the \`dialout\` group).
- Close anything else using the port, including the app's Terminal connection.
- No board: the **Sample device** and **Open .bin** work in any browser.

## Read a chip

1. Open the tool. The lamp reads **No chip**. Pick a **Baud** rate (115200, 460800 or 921600).

![Before a chip is read](/wiki/shots/esp-dump-empty.png)

2. Press **Read chip** and choose the board's port in the browser prompt. If it does not answer, hold **BOOT**, tap **RESET**, release **BOOT** and try again. The lamp reads **Chip read**: the chip card shows the family, revision, MAC, flash maker, size and ID, crystal and features; the flash map and eFuse table fill in. To follow along without a board, press **Sample device**: the lamp reads **SAMPLE** and the pictures here use it.

   On the card, read the four lamps. **ON** means the protection is active, **OFF** means it is not, **UNKNOWN** means this chip gave no answer. The **eFuses** tab lists each decoded field by block, with its bit position and meaning.

![The sample chip](/wiki/shots/esp-dump-sample.png)

## Dump flash

1. Choose a range: a preset (**Bootloader Partition**, **Partition Table**, **NVS Storage (Credentials)**, **Full Flash Backup**) or type a hex **Start offset** and a **Size** (\`20480\`, \`0x5000\`, \`20K\` or \`4M\`). The bootloader preset starts where the chip's bootloader lives, and the NVS preset follows the partition table. **Full Flash Backup** needs the flash size from **Read chip** and starts at once.

![The dump job with the NVS range filled in](/wiki/shots/esp-dump-range.png)

2. Press **Dump to .bin**, or **Dump** on a row of the flash map. The bar shows bytes, speed and time left. The file \`esp_flash_dump_0x<offset>_<length>B.bin\` downloads, and the bytes open in the **Hex** tab with their SHA-256. On the sample chip the row button reads **View** and shows made-up bytes (at most 64 KB); they cannot be saved.

![A partition in the hex viewer](/wiki/shots/esp-dump-partition.png)

3. Use the page arrows, or type a hex address in **Go to address** and press **Go**.

![Jumping to an address](/wiki/shots/esp-dump-goto.png)

## Read NVS entries

1. Dump the NVS partition (or press **View** on \`nvs\` in the sample) and open **Decoded**. Each live entry is listed with namespace, key and type. Values are hidden.

![NVS entries with values hidden](/wiki/shots/esp-dump-nvs.png)

2. Press **Show values** when you want them on screen. NVS often holds Wi-Fi passwords and tokens, so check who can see your display and where you keep the dump.

![NVS values shown](/wiki/shots/esp-dump-nvs-values.png)

## Identify a firmware image

1. Dump an app partition (or the bootloader) and open **Decoded**: project name, version, build date, ESP-IDF version, target chip, entry point, flash mode and the load segments.

![App image information](/wiki/shots/esp-dump-app.png)

## Look at a saved dump and verify it

1. Press **Open .bin** and pick a file (up to 32 MB). A file saved by this tool keeps its offset from its name; any other file is placed at \`0x0\`.

![A saved dump opened in the hex viewer](/wiki/shots/esp-dump-open.png)

2. Open **Decoded** to read it the same way as a fresh dump.

![The saved dump decoded](/wiki/shots/esp-dump-open-decoded.png)

3. With the board plugged in, press **Verify on chip**. The chip computes an MD5 of the same flash range and the tool compares it with your bytes, reporting **Verified** or **Different**. Nothing is written. (Not shown: it needs hardware.)

## Panels and controls

| Control | What it does |
| :--- | :--- |
| Lamp | **No chip**, **Reading chip**, **Dumping n%**, **Chip read**, **Unplugged**, **Error** or **SAMPLE** |
| Read chip | Identity, eFuses and partition table in one session |
| Read partition table | Reads \`0x8000\` again |
| Flash map | Flash to scale plus one row per region; the header says whether the table's MD5 entry is valid |
| eFuses | ESP32, ESP32-S3 and ESP32-C3 only |
| Decoded | App image, NVS pages or partition table, detected from the first bytes |

## Limits

- The eFuse table is a subset of \`espefuse.py summary\`, and only for ESP32, ESP32-S3 and ESP32-C3. Key blocks are never read. Other chips get lamps from the ROM security info where they offer it.
- With flash encryption on, dumps are ciphertext, so NVS and image views will not decode. Encrypted NVS cannot be read either.
- NVS: only live entries are listed, CRCs are not checked, and a partial dump can miss blob chunks.
- A running dump cannot be cancelled; unplugging the board ends it.
- A chip in secure download mode refuses most reads. A chip without an esptool RAM stub cannot be dumped here.
- No erase, write or fuse burning. Use the flasher for writing.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| "The port is in use" | Disconnect it in the Terminal and close other serial tabs. |
| No answer while connecting | Hold BOOT and tap RESET; try another cable (some are power only). |
| Fails at 460800 or 921600 | The tool retries at 115200; select 115200 if reads still fail. |
| "No partition table" | The flash is erased, encrypted, or the table is not at \`0x8000\`. Ranges can still be dumped by hand. |
| Lamp reads **Unplugged** | Chips with native USB can re-enumerate after a reset. Press **Read chip** and pick the port again. |

## Attribution

Register reads and the RAM stub come from [esptool-js](https://github.com/espressif/esptool-js) (Espressif, Apache-2.0), bundled with the app. Field names follow Espressif's [esptool](https://github.com/espressif/esptool) and Technical Reference Manuals.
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
| Linux | Eject the camera in your file manager, and add a udev rule if access is denied (see the Setup & Drivers tool). |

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
