/**
 * RF, Wireless & Badges Wiki Articles — Exhaustive Technical Engineering Manual
 * Covering Flipper Zero, Proxmark3/PM5, PortaPack Mayhem, GPS Wardrive, Piglet Suite, and Marauder CLI
 * Sourced directly from upstream project specifications, driver implementations, and protocol schemas.
 */

export const RF_ARTICLES = [
  {
    id: 'flipper',
    toolId: 'flipper',
    category: 'rf',
    title: 'Flipper Zero Suite: screen remote, SD card manager and CLI',
    summary: 'Connect a Flipper Zero over USB to mirror and control its screen, manage and back up the SD card, preview its files, use the CLI and read device information.',
    tags: ['Flipper Zero', 'qFlipper', 'SD card', 'Screen mirror', 'CLI', 'Web Serial', 'Sub-GHz files', 'NFC files', 'Backup'],
    readTime: '8 min read',
    content: `
# Flipper Zero Suite

A companion app for a **Flipper Zero** in the browser: a screen remote, an SD card file manager, a CLI console and a firmware information page. It stands in for a desktop companion app such as qFlipper for those jobs. It does not install firmware.

## What you need

- A Flipper Zero and a USB **data** cable.
- Chrome, Edge or Opera on a computer (Web Serial). Firefox, Safari and phones cannot connect.
- No driver on current Windows, macOS or Linux: the Flipper shows up as a serial port (VID \`0483\`, PID \`5740\`). On Linux your user needs access to serial ports (often the \`dialout\` group).
- qFlipper and serial monitors closed, because only one program can hold the port.

Without a Flipper, press **Sample device**. Everything you then see is invented, the status lamp reads **SAMPLE**, and anything that would talk to hardware is disabled. All screenshots on this page use the sample device.

## How to connect

1. Plug the Flipper in and unlock it. The tool starts with the status lamp on **No device**.

![Before connecting: Connect Flipper, Filtered and Sample device](/wiki/shots/flipper-empty.png)

2. Press **Connect Flipper** and pick its port. **Filtered** lists only ports with the Flipper's USB IDs. A port you allowed before also has a **Connect this port** button. If the header's serial connection already holds the Flipper, press **Transfer from header**.
3. The lamp turns to **Connected** and the device card fills in: name, firmware, hardware, battery and storage. **Sync** reads them again.

![Device tab: device card and screen mirror (sample)](/wiki/shots/flipper-device.png)

## How to use the screen remote

1. On the **Device** tab the screen streams as soon as you connect. **Pause** and **Stream** stop and start it.
2. Press the round buttons: Up, Down, Left, Right, **OK** and Back.
3. To use your keyboard, click the screen first, then use the arrow keys, Enter (OK) and Escape or Backspace (Back). **Keys on** turns this off.
4. For a long press, hold Shift with a key, or switch **Long press** on before clicking a button.

![Long press switched on](/wiki/shots/flipper-long-press.png)

5. Choose a size (128x64, 512x256 or 1024x512) and press **Screenshot** to save a PNG with square pixels. The button stays disabled until a frame has arrived.

![Screenshot button and size selector above the screen](/wiki/shots/flipper-device.png)

## How to browse the SD card

1. Open the **Files** tab. The folder tree is on the left (\`/ext\` is the SD card, \`/int\` the internal storage).

![File manager: tree, file list and preview](/wiki/shots/flipper-files.png)

2. Click a folder in the tree or in the list. The path at the top shows where you are; **Up one folder** and **Reload folder** are beside it. Click a column heading to sort by name, size or date.

![Inside /ext/subghz](/wiki/shots/flipper-folder.png)

The **Modified** column stays empty on firmware that does not report file times.

## How to look inside a file

1. Click a file. Text files the Flipper uses (\`.sub\`, \`.nfc\`, \`.rfid\`, \`.ir\`, \`.ibtn\`) open on **Decoded**: a table of their fields. A raw Sub-GHz file also shows its frequency in MHz, timing statistics and a waveform of the first 600 timings.

![A RAW .sub file, decoded](/wiki/shots/flipper-decoded.png)

2. An \`.ir\` file lists its signals with protocol, address and command.

![Signals of an infrared remote file](/wiki/shots/flipper-infrared.png)

3. Press **Text** for the file as written.

![Text view of a script file](/wiki/shots/flipper-text.png)

4. Press **Hex** for the bytes. Binary files open on Hex. The preview shows the first 4096 bytes.

![Hex view of a binary file](/wiki/shots/flipper-hex.png)

Looking at a file never changes it, and nothing in the preview sends or replays anything.

## How to copy and manage files

1. **Download** saves the selected file exactly as it is on the Flipper, byte for byte.
2. **Upload** copies one or more files into the open folder; you can also drop files onto the file manager. Replacing a file, or sending one over 1 MB, asks first.
3. **New folder** and **Rename** open a line to type the name. Names with \`< > : " / \\ | ? *\`, and names already used in the folder, are refused. Folders have rename and delete icons at the end of their row.
4. **Delete** asks for confirmation. Deleting a folder deletes everything in it, and there is no undo.

![Toolbar: Upload, New folder, Download, Rename, Delete, Back up folder](/wiki/shots/flipper-decoded.png)

In sample mode only Download and Back up folder work.

## How to back up a folder

1. Open the folder to keep, for example \`/ext\` or \`/ext/subghz\`.

![Open the folder first](/wiki/shots/flipper-folder.png)

2. Press **Back up folder**. Large folders ask first and can be cancelled.
3. A zip with the same folder structure is saved. A file that cannot be read completely is left out and named in the message, so check that message.

There is no one-press restore: unzip on your computer and upload the files again.

## How to use the CLI console

1. Open the **CLI** tab. Press a quick command or type one and press **Send** (\`help\` lists what your firmware has).

![CLI console with quick commands](/wiki/shots/flipper-cli.png)

2. **Save log** writes the console to a text file; **Clear** empties it.

Running a command leaves the binary session; the tool returns to it by itself when you use the screen or the files. Commands are sent exactly as typed, including any that make the Flipper transmit: only use those where it is legal and on equipment you own.

## How to read firmware and device information

1. Open **Firmware & info**. Firmware version, branch and build date are at the top; below is every property the Flipper reported.

![Firmware and device properties](/wiki/shots/flipper-info.png)

2. Type in **Filter properties** to narrow the table, and press **Export JSON** to save it. The export can contain your device's hardware ID and Bluetooth address.

![Properties filtered to battery](/wiki/shots/flipper-info-filter.png)

3. **Reboot** restarts the Flipper. **DFU mode** restarts it into the recovery bootloader; to leave DFU, hold Left + Back on the Flipper. Both ask first.

## Narrow windows

The panes stack in a narrow window.

![The tool 420 pixels wide](/wiki/shots/flipper-narrow.png)

## Reference

| Control | What it does |
| --- | --- |
| Sync | Reads device info, battery and storage again |
| Disconnect | Closes the serial port |
| Play alert | Makes the Flipper buzz and beep so you can find it |
| Long press | Pad buttons send a long press |
| Back up folder | Zip of the open folder and its subfolders (up to 2000 files) |

## Limits

- No firmware installation or update, and no radio stack update.
- Serial transfers are slow. Keep the window open and the cable in until a transfer finishes.
- A backup is built in memory before it is saved.
- The decoded view only reads fields; it does not decode radio protocols or edit files.
- The CLI, rename and file times depend on the firmware on your Flipper.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "COM port is locked or in use" | Close qFlipper and other serial programs, or use Transfer from header |
| The port list is empty | Try another cable (some only charge), unlock the Flipper, and check it is not in DFU mode |
| Lamp reads "Link lost" | The Flipper was unplugged or restarted. Connect again and check any file that was being copied |
| Screen says "Waiting for the first frame" | Press a pad button, or Pause and then Stream |
| SD card shows "No card reported" | Reseat the card and press Sync |
| Arrow keys do nothing | Click the screen first and check Keys is on |

## Credits

The Flipper's RPC protocol and file formats come from the [flipperzero-firmware](https://github.com/flipperdevices/flipperzero-firmware) project (GPL-3.0). This tool is not made or endorsed by Flipper Devices.
`
  },
  {
    id: 'proxmark',
    toolId: 'proxmark',
    category: 'rf',
    title: 'Proxmark3 / PM5 Suite — RFID & NFC Auditing Laboratory & Flasher',
    summary: 'Exhaustive Proxmark3 guide: PM3 NG framing protocol (magic 0x424d5033), CommandTree schema, risk classification, HF 14A card analysis, LF EM410x/T5577 cloning, and WebFlash firmware burning.',
    tags: ['Proxmark3', 'RFID', 'NFC', 'Mifare', '125kHz', '13.56MHz', 'T5577', 'EM4100', 'Iceman', 'WebFlash', 'PM3RDV4'],
    readTime: '28 min read',
    content: `
# Proxmark3 / PM5 Suite — RFID & NFC Laboratory Manual

The **Proxmark3 Suite** is a full-featured browser client and flashing workbench for Proxmark3 Easy, RDV4, and PM5 hardware. Sourced directly from official RFID Research Group (Iceman) protocol specifications and the internal \`src/protocols/pm3/\` codebase, this guide documents the binary NG packet framing, command execution schema, risk classification, card cracking workflows, and recovery flashing.

---

### 1. What Is This Tool & Why Do You Need It?

The **Proxmark3** by Jonathan Westhues and expanded by the open-source **RfidResearchGroup (Iceman fork)** is the undisputed gold standard for RFID and NFC research. It combines an FPGA and ARM Cortex-M micro-controller with high-Q tuned antennas to intercept, sniff, emulate, and clone radio transponders spanning 125kHz Low Frequency (LF) and 13.56MHz High Frequency (HF).

Traditionally, using a Proxmark3 required installing Linux, compiling large C/C++ codebases, compiling custom flash tools, and memorizing hundreds of command-line flags.
The **Proxmark3 Suite** communicates with the hardware over WebSerial at **115,200** or **460,800 baud**, provides a declarative **CommandTree** form with parameter validation, and includes an in-browser **WebFlash Service** to recover bricked hardware.

---

### 2. The Proxmark3 "NG" Framing Protocol Specification

Communication with modern Proxmark3 Iceman firmware uses the **NG (Next Generation)** binary packet protocol implemented in \`src/protocols/pm3/packet.ts\`:

\`\`\`
+-----------------------+------------------+-------------------+-------------------+-------------------+-------------------+------------------+---------------------+
| Magic (4 Bytes)       | Length (2 Bytes) | Cmd Code (2 Bytes)| Arg 0 (8 Bytes)   | Arg 1 (8 Bytes)   | Arg 2 (8 Bytes)   | Flags (4 Bytes)  | Payload Data (N B)  |
+-----------------------+------------------+-------------------+-------------------+-------------------+-------------------+------------------+---------------------+
\`\`\`

#### Header Field Breakdown:
1. **Magic Preamble (4 Bytes)**: Exactly \`0x42 0x4D 0x50 0x33\` (\`"PM3B"\` in ASCII). Every valid packet MUST begin with this marker to prevent desynchronization over noisy USB endpoints.
2. **Length (2 Bytes uint16)**: Little-endian integer specifying the byte length of the trailing payload data (0 to 512 bytes).
3. **Command Code (2 Bytes uint16)**: The 16-bit command identifier defined in \`commands.ts\`:
   - \`0x0100\` (\`CMD_PING\`): Round-trip latency test.
   - \`0x0104\` (\`CMD_STATUS\`): Hardware status and voltage readout.
   - \`0x0380\` (\`CMD_HF_14A_READER\`): ISO 14443A search & UID acquisition.
   - \`0x0381\` (\`CMD_HF_14A_RAW\`): Raw RF frame transmission.
   - \`0x0382\` (\`CMD_HF_14A_INFO\`): Detailed card architecture query.
   - \`0x0210\` (\`CMD_LF_EM410X_READ\`): EM4100 125kHz badge reader.
4. **Arg 0, Arg 1, Arg 2 (8 Bytes uint64 each)**: 64-bit integer arguments passed directly to the ARM firmware routines.
5. **Flags (4 Bytes uint32)**: Bitmask controlling execution options (e.g. \`0x0001\` = Automatically calculate and append 16-bit CRC-A).
6. **Payload Data (N Bytes)**: Variable payload (raw bytes, encrypted sectors, or memory blocks).

---

### 3. Declarative CommandTree & Risk Level Classification

To prevent accidental hardware damage or card corruption, every action in the **CommandTree** is tagged with a strict risk level:

| Risk Level | Visual Badge | Behavior | Allowed Operations |
| :--- | :--- | :--- | :--- |
| **\`diagnostic\`** | Blue Pill | Non-invasive system checks | Hardware ping, antenna coil tuning, battery voltage check |
| **\`read\`** | Green Pill | Read-only RF carrier activation | Reading EM4100 tag ID, scanning ISO 14443A UID, reading card info |
| **\`raw\`** | Amber Warning | Direct raw frame transmission | Sending arbitrary hex frames into the RF field without safety validation |
| **\`dangerous\`** | Red Alert | Permanent memory modification | Writing to T5577 configuration block 0, overwriting Mifare Block 0 UID |

---

### 4. Low Frequency (125kHz) Transponder Cloning Manual

#### EM4100 Protocol Details:
- **Frequency**: 125 kHz carrier frequency.
- **Modulation**: Manchester encoding, Amplitude Shift Keying (ASK), RF/64 clock rate.
- **Data Size**: 64 bits total:
  - 9 leading preamble bits (\`111111111\`).
  - 10 line parity bits (even parity).
  - 4 column parity bits.
  - 1 stop bit (\`0\`).
  - **40 actual data bits (5 Bytes)**: 1 byte Customer ID + 4 bytes Unique Tag ID.

#### How to Clone an EM4100 Badge to an Atmel T5577 Rewriteable Card:
1. In the CommandTree, select **Domain: Low Frequency (125 / 134 kHz)** -> **Subsystem: EM410x 125kHz Tags** -> **Action: EM410x Read / Search**.
2. Place your source keyfob or badge onto the Proxmark's circular LF antenna coil. Click **Execute Command**.
3. The PM3 captures the 40-bit ID and prints:
   \`\`\`text
   [+] EM410x Tag Found!
   [+] ID: 01 02 03 04 05
   [+] Facility Code: 01, Card Number: 030405
   \`\`\`
4. Remove the source badge and place a blank **T5577 card / blue keyfob** onto the coil.
5. In the CommandTree, select **EM410x Clone to T5577**, input the 10-digit hex string (\`0102030405\`), and click **Execute**.
6. **Under the Hood**: The PM3 programs Block 0 with configuration word \`0x00148040\` (configuring T5577 for RF/64, Manchester, MaxBlock 2) and writes the decoded bits into Blocks 1 and 2. Your clone badge is ready!

<details>
<summary>Deep Dive: Atmel / Microchip T5577 Configuration Block 0 Architecture</summary>

The **ATA5577** is an analog contactless R/W transponder IC with 330 bits of EEPROM arranged as 10 blocks of 33 bits each (32 data bits + 1 lock bit).
Block 0 controls the analog RF frontend, modulation type, bit rate, and maximum readable block:

| Bit Range | Field Name | Setting for EM410x Emulation |
| :--- | :--- | :--- |
| **B0** | Lock Bit | \`0\` (Unlocked). |
| **B1 - B2** | Reserved | \`00\`. |
| **B3** | Fast Write | \`0\` (Disabled). |
| **B4** | Inverse Data | \`0\` (Normal). |
| **B5 - B7** | Max Block | \`010\` (Block 2 is highest transmitted block). |
| **B8 - B11**| Bit Rate / Clock | \`0100\` = **RF/64** (64 carrier clocks per bit = ~1953 bps). |
| **B12 - B15**| Modulation | \`0001\` = **Manchester** encoding. |
| **B16 - B19**| PSK Clock Ref | \`0000\` (Not applicable for ASK). |
| **B20 - B27**| AFE / Delay | \`00000000\`. |
| **B28 - B31**| Password Mode | \`0000\` (No password required to read). |

**Resulting 32-bit Hex Config Word**: \`0x00148040\`. If this word is accidentally modified to an invalid configuration, the tag will cease modulating its carrier and become unresponsive to standard LF readers.

</details>

---

### 5. High Frequency (13.56MHz) Mifare Classic Security Analysis

Mifare Classic 1K cards (NXP S50) divide memory into **16 sectors** (Sector 0 to Sector 15). Each sector contains **4 blocks** of 16 bytes each (64 bytes per sector = 1,024 bytes total).

#### The Sector Trailer Format (Block 3 of each Sector):
\`\`\`
+---------------------+-----------------------+---------------------+
| Key A (6 Bytes)     | Access Bits (4 Bytes) | Key B (6 Bytes)     |
+---------------------+-----------------------+---------------------+
\`\`\`
- To read or write any block in a sector, the reader must authenticate against either **Key A** or **Key B**.
- If access bits are set to \`0x7F 0x07 0x88\` (transport default), Key A and Key B default to \`FF FF FF FF FF FF\`.

#### Key Recovery Attacks:
1. **Dictionary Check (\`hf mf chk\`)**:
   - Tests hundreds of known factory default keys (\`FFFFFFFFFFFF\`, \`A0A1A2A3A4A5\`, \`D3F7D3F7D3F7\`, \`000000000000\`).
   - If even one key is discovered, it serves as the pivot for the nested attack.
2. **Nested Attack (\`hf mf nested\`)**:
   - Exploits weakness in the Crypto-1 stream cipher's linear feedback shift register (LFSR) pseudo-random number generator (PRNG).
   - Authenticates using the known key, requests an encrypted authentication challenge for an unknown sector, and measures the exact PRNG state divergence.
   - Derives all 32 sector keys in under 60 seconds!
3. **Dump & Magic Card Clone**:
   - The recovered keys are used to read all 64 blocks into \`dump.bin\`.
   - The dump is written to a **Gen1A "Magic" card** (responds to backdoor unlock commands \`0x40\` and \`0x43\` to overwrite Block 0 UID) or **Gen2 "CUID" card** (accepts direct write to Block 0 without backdoors).

---

### 6. Built-in WebFlash Service (Hardware Recovery)

If your Proxmark3 is bricked or stuck in bootloader mode (e.g. following a failed flash):
1. Hold down the physical button on the PM3 while connecting USB to force bootloader mode.
2. In the **WebFlash** tab, select your target hardware:
   - \`PM3RDV4\`: Official Proxmark3 RDV4 with AT91SAM7S512.
   - \`PM3GENERIC\`: Proxmark3 Easy (512k or 256k AT91SAM7S).
3. The tool loads the verified firmware manifest from \`manifest.ts\` with SHA-256 integrity validation.
4. Click **Flash Bootrom & Fullimage**. The service streams the binaries over the bootloader protocol and restarts the device!

---

### 7. Complete UI Control Mapping

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **Connect PM3** | Button | Connects WebSerial at 115200 or 460800 baud and executes initial \`CMD_PING\` (\`0x0100\`). |
| **Target Selector** | Dropdown | Switches hardware profiles: Proxmark3 RDV4 vs Generic Easy (512k/256k). |
| **CommandTree Accordion** | Tree View | Structured directory of all available PM3 routines categorized by RF band and subsystem. |
| **Risk Level Badge** | Pill | Displays safety color-coding: Safe (Blue), Read (Green), Raw (Amber), Dangerous (Red). |
| **Parameter Form** | Input Fields | Auto-generated input fields matching required uint64 arguments and hex payload buffers. |
| **Execute Command** | Button | Serializes NG frame and transmits to hardware with timeout watchdog. |
| **Raw Hex Sender** | Input + Button | Transmits raw hex frames directly to the Proxmark3 firmware for manual testing. |
| **Console View** | Viewport | Displays parsed responses, hex dumps, and ASCII translations returned by PM3 ARM firmware. |
| **WebFlash Tab** | Tab | Switches view to the recovery firmware flasher with SHA-256 verification. |

---

### 8. Step-by-Step Engineering Walkthroughs

#### Walkthrough A: Auditing and Cloning a 125kHz Facility Badge
1. Connect your Proxmark3 via USB and click **Connect PM3**.
2. Select **Low Frequency (125 / 134 kHz)** -> **EM410x 125kHz Tags** -> **EM410x Read / Search**.
3. Place the target badge flat onto the circular LF coil. Click **Execute Command**.
4. Read the decoded 40-bit ID from the console (e.g. \`01 0A 2B 3C 4D\`).
5. Remove the source badge and place a blank T5577 blue fob on the antenna.
6. Select **EM410x Clone to T5577**, enter \`010A2B3C4D\` into the ID parameter field, and click **Execute Command**.
7. Run **EM410x Read / Search** again on the blue fob to verify identical credentials.

#### Walkthrough B: Recovering Mifare Classic Keys with Nested Attack
1. Place a 13.56MHz transit card or door key on the rectangular HF antenna.
2. In the CommandTree, execute **High Frequency (13.56 MHz)** -> **ISO 14443A** -> **Search & Read UID**.
3. Note the 4-byte or 7-byte UID and verify the card acknowledges ATQA and SAK \`0x08\` (Mifare Classic 1K).
4. Run **Mifare Classic** -> **Check Default Keys**.
5. Once at least one default key is located, execute **Mifare Classic** -> **Nested Attack**.
6. The Proxmark3 will exploit PRNG predictability and report all 16 sector keys in under 60 seconds!

---

### 9. Complete Troubleshooting & Diagnostic Matrix

| Error Message / Symptom | Root Cause | Engineering Solution |
| :--- | :--- | :--- |
| **\`PM3 not responding to CMD_PING\`** | Baud rate mismatch or device is in bootloader mode. | Check if red/orange LEDs are solid. If in bootloader mode, use the WebFlash tab to burn fullimage. |
| **\`Antenna voltage too low\` (LF < 20V)** | Antenna coil detuned or metal workbench surface absorbing RF. | Elevate the Proxmark off metal benches. Run \`hw tune\` to measure LF and HF resonance peaks. |
| **\`Tag not found / communication timeout\`** | Tag is placed outside antenna sweet spot or uses different frequency. | Center tag over coil. For dual-frequency cards, check if tag is 125kHz HID Prox rather than ISO 14443A. |
| **\`Flash verify failed (SHA-256 mismatch)\`** | Corrupted download or wrong hardware target selected. | Re-select correct hardware target (RDV4 vs Generic Easy) and ensure reliable internet connectivity. |

---

### 10. Upstream Project & Engineering Attribution

| Project / Component | Author(s) / Organization | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **Proxmark3 RDV4 & Iceman Repository** | Jonathan Westhues (creator), Christian Herrmann (@iceman1001), and RFID Research Group (RRG) | [github.com/RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3) | GPL-3.0 |
| **Proxmark3 NG Framing Protocol (\`0x424D5033\`)** | Proxmark3 Core Firmware Team | [Proxmark3 Protocol Docs](https://github.com/RfidResearchGroup/proxmark3/blob/master/doc/new_framing.md) | GPL-3.0 |
| **NXP Mifare & Atmel T5577 RFID Standards** | NXP Semiconductors (Mifare Classic / Crypto-1) & Microchip / Atmel (ATA5577 LF Transponder) | [NXP Application Notes](https://www.nxp.com) | Industry Standard |

---

### Implementation & Architecture

- **Component:** [\`components/tools/proxmark/ProxmarkWorkbench.tsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/proxmark/ProxmarkWorkbench.tsx) with [\`devices/proxmark/ProxmarkDevice.ts\`](https://github.com/olosnoks/usb-tool/blob/main/src/devices/proxmark/ProxmarkDevice.ts) talks to a Proxmark3 / PM5 over WebSerial/WebUSB, requesting the known PM3 RDV4 / Easy / clone vendor IDs.
- **Protocol:** the PM3 **NG framing** protocol (magic \`0x424D5033\` = "BMP3") in \`src/protocols/pm3/\` packetizes commands and responses with pre/postambles and CRC.
- **UI:** \`CommandTreeForm\` exposes the Proxmark client command tree (the \`hf\`/\`lf\` families) so LF (125 kHz) and HF (13.56 MHz) RFID/NFC auditing commands are issued over that NG link and their frames decoded back into the UI.
`
  },
  {
    id: 'mayhem',
    toolId: 'mayhem',
    category: 'rf',
    title: 'PortaPack Mayhem SDR: receiver, scanner, FREQMAN and PortaPack remote',
    summary: 'A desktop-SDR style HackRF One receiver in the browser: digit-by-digit tuning, spectrum and waterfall, WFM/NFM/AM/USB/LSB audio, a band scanner with a peaks table and CSV export, FREQMAN bookmarks, raw IQ recording, ADS-B map, PortaPack screen mirror and console, the Mayhem Mobile app and an SPI flasher. Includes a labelled sample receiver.',
    tags: ['PortaPack', 'Mayhem', 'HackRF', 'SDR', 'FREQMAN', 'ADS-B', 'Scanner', 'Waterfall', 'IQ'],
    readTime: '15 min read',
    content: `
# PortaPack Mayhem SDR

This tool stands in for a desktop SDR receiver program (the SDR# / GQRX kind) for a **HackRF One**, with or without a **PortaPack** running Mayhem firmware. The built-in receiver only receives.

![The receiver with no radio connected](/wiki/shots/mayhem-start.png)

## What you need

- Chrome, Edge or another browser with WebUSB and Web Serial, on the https site or localhost.
- A HackRF One (r9 and Pro included). A PortaPack must be switched to **HackRF** mode on its screen for the receiver, or left in normal mode for the screen mirror and console.
- Windows: the HackRF needs the **WinUSB** driver (Zadig) for WebUSB.
- An antenna suited to the band.

The header lamp tells the state: **No radio**, **Connecting**, **Receiving**, **Sweeping**, **Recording**, **Serial console**, **Sample**, **Device lost** (unplugged) or **Connect failed**.

## Try it without a radio

1. Click **Sample receiver**. The lamp reads **SAMPLE** and a banner says the data is made up. The carriers are invented; tuning, span, gains, bookmarks and the scanner work, and nothing is sent to hardware. LISTEN, AGC, recording and the PortaPack keys stay off.

![The sample receiver](/wiki/shots/mayhem-sample.png)

The pictures below use the sample receiver unless they say otherwise. With a real radio, click **Connect WebUSB** instead and the same controls drive it.

## How to tune

1. Type a frequency in MHz in **Tuning** and press Enter or **TUNE**, then pick the mode.

![Tuned to 162.400 MHz in NFM](/wiki/shots/mayhem-tune-entry.png)

2. Or tune digit by digit on the big display: roll the wheel over a digit, click its upper or lower half, use the arrow keys, or select it and type a number.

![A digit of the frequency display selected](/wiki/shots/mayhem-tune-digit.png)

3. Set **SPAN** (the sample rate, so the visible width) and the **LNA**, **VGA** and **AMP** gains. With a radio you can switch on **AGC** instead.

![Wider span and more LNA gain](/wiki/shots/mayhem-span-gain.png)

4. Pick **WFM**, **NFM**, **AM**, **USB** or **LSB**. In NFM and AM the **BW** list changes the channel filter; the shaded band on the display follows it.

![NFM with the 25 kHz filter](/wiki/shots/mayhem-mode-bandwidth.png)

5. With a radio, click **LISTEN**, raise **SQL** until the noise mutes, and set the volume. Click a signal on the display to listen there without moving the LO; double-click to move the LO.

Mouse wheel zooms the display at the cursor, drag pans, and the fit button under **Display** shows the whole span again. The signal meter is in dBFS (0 is ADC full scale). It is not a calibrated S-meter.

## How to bookmark a channel

1. Tune the channel and click **Bookmark this channel**. It is saved to the FREQMAN list, and bookmarks in view are marked on the spectrum.

![A bookmarked channel](/wiki/shots/mayhem-bookmark.png)

## How to scan a band

1. Open **Scanner** and pick a band. With a radio the sweep starts at once and repeats until you press **PAUSE**.

![The scanner over 400 to 470 MHz](/wiki/shots/mayhem-scanner.png)

2. For your own range type **start MHz** and **end MHz**, then set the **Threshold** so only real signals are listed.

![A custom range with a lower threshold](/wiki/shots/mayhem-scanner-custom.png)

3. In the peaks table click **Tune & Listen** to jump to a signal in the receiver, or the bookmark icon to save it.

![The receiver after tuning to a peak](/wiki/shots/mayhem-scanner-tuned.png)

4. **Export peaks CSV** saves the table with the columns \`start_hz,end_hz,peak_hz,dbfs,timestamp\`. A CSV from the sample receiver is named \`sweep-peaks-SAMPLE.csv\` and its timestamp column says \`sample\`.

## How to manage FREQMAN files

1. Open **FREQMAN**. It starts with built-in presets and keeps your list in this browser.

![The FREQMAN page](/wiki/shots/mayhem-freqman.png)

2. Click **Import FREQMAN.TXT** to load a file from the SD card (lines of \`f=,a=,d=,bw=\`). Valid entries replace the list; rejected lines and duplicates are counted. A file with no valid line changes nothing.

![An imported list with one rejected line](/wiki/shots/mayhem-freqman-import.png)

3. Add an entry: frequency, modulation, label, **Add**.

![A new entry added](/wiki/shots/mayhem-freqman-add.png)

4. Search by label, MHz or mode. **TUNE** opens the receiver on that entry; the bin icon deletes it.

![Searching the list](/wiki/shots/mayhem-freqman-search.png)

5. **Export FREQMAN.TXT** writes the whole list for the SD card's \`/FREQMAN\` folder. **Reset to presets** asks first.

## How to record IQ

1. Connect over WebUSB and tune. Under **IQ record** pick the size limit (16 to 512 MB) and click **REC**; click **STOP** when done.
2. In the strip that appears, save **.c8** (the \`hackrf_transfer\` format) or **Mayhem .C16 + .TXT** for the PortaPack's Replay app (\`/CAPTURES\`). The recording is held in memory: save it before closing the tool or opening the Mayhem Mobile or flasher page.

There is no picture of these two steps because recording needs a real radio.

## How to watch ADS-B aircraft

1. Choose **1090 ADS-B** in the quick presets (or tune 1090 MHz) and keep **SPAN** at 2 MHz. The decoder needs that span.

![Tuned to 1090 MHz with a 2 MHz span](/wiki/shots/mayhem-adsb-tune.png)

2. Open **Tactical Map (ADS-B)**. It plots only aircraft decoded from the radio, so the sample receiver shows this notice instead. With a radio the map appears and fills as aircraft are heard. Map tiles come from the internet.

![The map page in sample mode](/wiki/shots/mayhem-map.png)

## How to mirror and drive a PortaPack

1. Leave the PortaPack in normal mode, click **COM Port** and pick its serial port.
2. Open **Screen & Console**. **Refresh** pulls one screen, **Live** pulls one every 1.5 s, clicking the picture touches the screen, and the keys press the real buttons. **DFU** asks first.

![The screen and console page before connecting](/wiki/shots/mayhem-device.png)

3. Type commands in the console: \`info\`, \`applist\`, \`appstart <name>\`, \`setfreq <Hz>\`, or over WebUSB \`freq\`, \`lna\`, \`vga\`, \`amp\`, \`rate\`, \`agc\`.

![Commands typed on the sample receiver](/wiki/shots/mayhem-console.png)

## Mayhem Mobile and the SPI flasher

1. **Mayhem Mobile SDR** embeds RocketGod's mayhem-mobile app, with its own connect button, decoders and settings. **Reload** restarts it and **Pop Out** opens it in its own tab.

![The embedded Mayhem Mobile app](/wiki/shots/mayhem-mayhem-mobile.png)

2. **SPI Flasher & Unbrick** writes firmware to the HackRF's flash: pick firmware, connect the board, confirm, then **ERASE, WRITE & VERIFY**, and copy the SD-card files. It can also rescue a board held in DFU. Release lists are fetched from GitHub.

![The flasher page before loading anything](/wiki/shots/mayhem-flasher.png)

Opening either page disconnects the built-in receiver so the page can use the radio.

## Controls

| Control | What it does |
| :--- | :--- |
| Connect WebUSB / COM Port | HackRF IQ receiver / PortaPack serial console (115200 baud) |
| Sample receiver | Made-up data, no hardware |
| Frequency display, TUNE, step, quick presets | 1 MHz to 6 GHz |
| SPAN | 2, 4, 8, 10 or 20 MHz |
| LNA / VGA / AMP / AGC | 0 to 40 dB in 8 dB steps / 0 to 62 dB in 2 dB steps / +14 dB / automatic |
| Mode and BW | Demodulator, and the NFM or AM filter width |
| LISTEN, SQL, volume | Audio and squelch |
| Display | Waterfall colours, zoom, fit |

## Limits

- Audio, sweep, recording and ADS-B need the HackRF over WebUSB. The serial console carries no IQ.
- A sweep retunes in hops and keeps the middle 60 % of each span, so short bursts can be missed. A wider span makes passes faster.
- Peak levels are dBFS at the current gains, not dBm.
- There is no IQ file playback and no FT8, CW or sensor decoding in the built-in receiver.
- Mayhem Mobile is a prebuilt bundle. Its corresponding source is the zip linked on that page; its \`version.json\` records only a local development build, so no upstream release number can be shown.

## Troubleshooting

| Symptom | What to do |
| :--- | :--- |
| Empty device picker | PortaPack must be on the HackRF screen; check the WinUSB driver, cable and port |
| Connect failed | Close SDR#, SDR++ and hackrf tools, replug, connect again |
| Flat or all-zero spectrum | Not in HackRF mode: disconnect, switch mode, reconnect |
| Device lost | The radio was unplugged; plug it in and connect again |
| Ghost spikes | Turn AMP off, lower LNA, or use AGC |
| No audio | Click LISTEN and set SQL to open |
| No aircraft | SPAN 2 MHz, tune 1090 MHz, use a suitable antenna with a view of the sky |
| Stuttering at wide spans | Use 8 MHz or less |
| HackRF Pro seems deaf | It needs about 28 dB more VGA than a One |

## Credits

PortaPack Mayhem firmware: the Mayhem team (GPL). HackRF One: Great Scott Gadgets. Receiver design and Mayhem Mobile: [RocketGod](https://github.com/RocketGod-git/mayhem-mobile).
`
  },
  {
    id: 'wardrive',
    toolId: 'wardrive',
    category: 'rf',
    title: 'GPS & Wardrive Suite: GNSS Receiver Console and Wardrive Logger',
    summary: 'Watch a GNSS receiver (fix, sky plot, signal bars, map, NMEA and UBX), log access points with positions, and export WiGLE CSV, GPX or KML.',
    tags: ['GPS', 'GNSS', 'Wardrive', 'NMEA', 'u-blox', 'UBX', 'WiGLE', 'Satellites', 'GPX', 'KML'],
    readTime: '7 min read',
    content: `
# GPS & Wardrive Suite

A GNSS receiver console joined to a wardrive logger, in the place of a desktop receiver utility plus a phone logging app. It shows what your receiver sees (fix, sky, signal strength, raw messages), draws the track, and keeps a log of nearby access points that you can export as WiGLE CSV.

Only survey where you are allowed to. The suite listens and records; it never joins or attacks a network.

## What you need

- Chrome or Edge on a desktop (WebSerial and WebUSB).
- One or more sources: a GNSS receiver with NMEA or UBX output (NEO-6M/7M/8M, M10, ATGM336H) on a USB serial adapter or native USB; a Warhog CYD or Piglet rig; a Panda PAU09 (RT5572) or Alfa RTL8812AU adapter for monitor mode; or the browser's own location service.
- Or no hardware at all: saved logs, or the sample receiver.

## Look around with the sample receiver

1. Open the tool. The lamp reads NO RECEIVER and every value is blank.
![The console with nothing connected](/wiki/shots/wardrive-start.png)

2. Press **Sample receiver**. A made-up track in the empty South Pacific replays; the lamp reads SAMPLE and a notice stays visible. Exports and hardware controls are off.
![The sample receiver with a 3D fix, sky view and track](/wiki/shots/wardrive-sample.png)

3. Switch the Track pane to **Radar** for an offline view centred on your position; use - and + to zoom.
![Radar view of the track](/wiki/shots/wardrive-radar.png)

4. Scroll down to the wardrive log. Each network has its signal, channel, security, position and first-seen time (UTC).
![Sky plot, signal bars and the wardrive log](/wiki/shots/wardrive-log.png)

## Connect a receiver

1. For a plain GNSS module, choose **GNSS / serial UART** as the source, set the header baud rate (often 9600, or 115200 if you changed it) and press the header **CONNECT** button. The receiver needs a view of the sky; a cold start can take several minutes.
![Source set to GNSS / serial UART](/wiki/shots/wardrive-source.png)

2. For a Warhog CYD or Piglet, choose it as the source and press **Connect** in the title strip (115200 baud). Its network lines and positions go straight into the log.
![Piglet selected as the source](/wiki/shots/wardrive-rig.png)

3. For a PAU09 or Alfa adapter, choose it, press **Connect**, then **Start Monitor Hop**. Beacons are stamped with the current position, so also connect a receiver or turn on **Browser GPS**. On Windows the adapter needs a WinUSB driver.

The lamp shows WAITING FOR DATA, NO FIX, 2D FIX or 3D FIX. If a cable is pulled it shows LINK LOST.

## Keep poor fixes out of the log

1. In the log header set **Max HDOP** (lower is stricter) and **Min sats**. A position that fails is not added to the track or to a network; the pane counts how many were held back. Set the gate before you drive: it does not rewrite what is already logged.
![Fix-quality gate set to HDOP 2.5 and 6 satellites](/wiki/shots/wardrive-gate.png)

## Read the NMEA stream

1. Open **NMEA console**. Each sentence has its type and checksum state. Pause holds the view while data keeps arriving.
![NMEA console with checksum column](/wiki/shots/wardrive-nmea.png)

2. Pick **Bad checksum only** to find line noise. Damaged sentences are shown but never used. Many of them usually means a wrong baud rate or a poor cable.
![Only the sentences with a bad checksum](/wiki/shots/wardrive-nmea-bad.png)

3. **Save .nmea** writes the buffered sentences (the last 500) to a file.

## Configure a u-blox receiver

1. Connect with the header button, then open **UBX messages & config**. Commands: update rate (CFG-RATE), UART1 baud (CFG-PRT), dynamic model (CFG-NAV5), NMEA sentences on or off (CFG-MSG), version poll, and save to flash (CFG-CFG). Without a port the keys are locked and say why.
![UBX configuration keys](/wiki/shots/wardrive-ubx.png)

2. Watch **Received UBX messages**. ACK-ACK means accepted, ACK-NAK rejected; MON-VER shows the firmware. NAV-PVT and NAV-SAT, if your receiver is set to send them, also feed the fix and sky view.
![Decoded UBX messages and their bytes](/wiki/shots/wardrive-ubx-messages.png)

Changing the baud rate asks first: afterwards reconnect in the header at the new speed. To use a setting after power off, press **Save to flash**.

## Replay a saved log

1. Press **Open log** and pick a .nmea or .ubx capture (8 MB at most). The lamp reads LOG FILE. Disconnect live sources first.
![A saved NMEA log replayed into the console](/wiki/shots/wardrive-open-nmea.png)

## Import and export

1. Press **Import SD .wigle.csv** to load a Warhog, Piglet or WiGLE file. Repeated networks keep their strongest-signal row and earliest first-seen time, and the track is drawn.
![A WiGLE CSV imported into the log and map](/wiki/shots/wardrive-import-csv.png)

2. Press **Export WiGLE CSV**. Networks without a position are skipped, and the notice says how many.
![Export result with the skipped count](/wiki/shots/wardrive-export.png)

3. **GPX** and **KML** save the track for mapping programs.

## Demo generator

The **Demo generator** tab holds the synthetic wardrive generator, which has its own article. Its output is marked SYNTHETIC; do not upload it as survey data.
![The demo generator tab](/wiki/shots/wardrive-demo-tab.png)

## Panels and controls

| Control | What it does |
| --- | --- |
| Fix strip | Fix type, latitude, longitude, altitude, speed, course, HDOP, PDOP, accuracy, satellites used, UTC. Copy lat,lon copies the position. |
| Sky view | North up, zenith in the centre. Colour is the constellation; solid means used in the fix. |
| Signal bars | C/N0 per satellite in dB-Hz. Above about 35 is good; under 25 is weak. |
| Track | Map (plain dark background unless **Online tiles** is on) or Radar. |
| Wardrive log | Up to 5000 networks. A position is the one heard with the strongest signal. |
| Clear | Empties networks, track and console after a confirmation. |

On a narrow window the panes stack.

![The console in a narrow window](/wiki/shots/wardrive-narrow.png)

## Limits

- The log lives in this tab only. Export before closing it.
- **Online tiles** is off by default because the tile server learns the area you view. With it off there is no street map.
- There is no upload to WiGLE; export the file and upload it yourself.
- Accuracy in metres comes only from UBX NAV-PVT or browser location; NMEA does not carry it, so the column stays blank.
- UBX keys use the M6 to M8 message set. M9 and M10 prefer the newer CFG-VALSET and may reject some of them. ATGM336H and other CASIC receivers ignore UBX.
- Monitor mode depends on the adapter's chipset and only hears beacons and probe responses here.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| WAITING FOR DATA | Check the baud rate, TX to RX wiring and power. |
| NO FIX with satellites listed | Move the antenna to open sky and wait. |
| No sky view | The receiver is not sending GSV. Turn GSV on under CFG-MSG. |
| Many bad checksums | Wrong baud rate or noisy link. |
| Networks show "no fix" | No position was current when they were heard. Connect a receiver or Browser GPS first. |
| Commands show no ACK | The receiver does not speak UBX, or its RX pin is not wired. |
| LINK LOST | Replug the device and connect again. |

## Credits

WiGLE CSV is the upload format of [wigle.net](https://wigle.net). UBX is documented by u-blox AG; NMEA 0183 by the National Marine Electronics Association. Source: \`components/GpsWardriverDeck.jsx\`, \`utils/wardriveGnss.js\`, \`utils/nmeaParser.js\`, \`utils/ubxProtocol.js\`.
`
  },
  {
    id: 'piglet-suite',
    toolId: 'warhog-piglet',
    category: 'rf',
    title: 'Warhog & Piglet Suite — Flash, Configure and Collect',
    summary: 'The companion app for Warhog CYD cores and Piglet boards: flash firmware, edit wardriver.cfg, browse the SD card, map and merge WiGLE logs, and watch the live console.',
    tags: ['Warhog', 'Piglet', 'Wardriver', 'CYD', 'ESP32-S3', 'ESP32-C5', 'wardriver.cfg', 'WiGLE', 'KML', 'GeoJSON', 'GPS', 'Web Flasher'],
    readTime: '14 min read',
    content: `
# Warhog & Piglet Suite

This is the companion app for the Warhog CYD core unit and Piglet boards, laid out like a vendor's device app: a **device card** (board, firmware, protocol, GPS, SD card, current log), a three-step rail (**1 Flash, 2 Configure, 3 Collect**), and two side tabs, **Live Console** and **Hardware Pinouts**.

The boards survey passively: they list the Wi-Fi access points and Bluetooth LE devices they can hear, with a GPS position, and write them to a WiGLE CSV log on the SD card.

![The suite with no board connected](/wiki/shots/warhog-piglet-start.png)

## What you need

- Chrome or Edge on a desktop computer (Web Serial).
- A supported board and a USB **data** cable.
- For logging: a GPS module and a FAT32 microSD card (see the pinouts).
- A board is **not** needed to open log files or to edit a config file from your computer.

## Try it without hardware

Press **Sample device**. The card, SD browser, config, telemetry and console fill with made-up data (fictional SSIDs, coordinates in the open South Pacific). The status lamp reads **SAMPLE**, and uploading, deleting, saving, flashing, screen mirroring and sending lines are off.

![Sample device with its SD card listed](/wiki/shots/warhog-piglet-sample.png)

## How to flash a board

1. Close other serial apps. If the toolkit is connected, press **Disconnect**. Press step **1 Flash**.

![The firmware update panel and board list](/wiki/shots/warhog-piglet-flash-step.png)

2. Choose your board in the list or with the arrows. Boards with two builds have a **skon's fork / official** switch. Press **Install — flash in browser**, pick the port, and leave the board plugged in until the panel reads **Done**. Progress shows on the card and in the **Firmware update** panel.

![A board card selected, ready to install](/wiki/shots/warhog-piglet-flash-board.png)

If the board does not enter download mode, hold **BOOT**, tap **RESET**, release **BOOT**, and press Install again. The card also links the \`.bin\` and the manifest. The Seeed XIAO ESP32-S3 Piglet is not in the web flasher: build it with PlatformIO.

## How to configure a board

1. Press step **2 Configure**. You can read the card, import a file, or start from a board preset.

![The config editor before anything is open](/wiki/shots/warhog-piglet-config-open.png)

2. To start a new file, pick a board under **New from preset**, then fill in your Wi-Fi details.

![A new config made from a board preset](/wiki/shots/warhog-piglet-config-preset.png)

3. To check an existing file, press **Import .cfg**. The **Check** list gives the line of each problem. Fix the fields it names; comments and unknown keys are kept.

![An imported file with three errors and one warning](/wiki/shots/warhog-piglet-config-check.png)

4. With a board connected, press **Load config**, change fields, then **Save & reload** and confirm. **Download .cfg** keeps a copy on your computer. Passwords and tokens are masked until you press **Show secrets**.

![A config loaded from the card (sample device)](/wiki/shots/warhog-piglet-config-card.png)

## How to collect logs from the SD card

1. Press **Connect over USB** and pick the board. Scanning pauses while the toolkit is connected. On step **3 Collect**, double-click the \`wardriving\` folder.

![The logs on the SD card](/wiki/shots/warhog-piglet-sd-folder.png)

2. Double-click a \`.csv\` log. It is added to **Sessions** with its network count, duration and distance.

![A log opened as a session](/wiki/shots/warhog-piglet-sd-session.png)

3. Scroll down for the channel, security and Wi-Fi/BLE histograms, the map and the network table. **Export KML** and **Export GeoJSON** save one point per MAC.

![Map and network table for one log](/wiki/shots/warhog-piglet-sd-map.png)

4. To combine logs, Ctrl-click two or more on the card and press **Merge selected logs**. **Save CSV** downloads the merged file.

![Two logs merged from the SD card](/wiki/shots/warhog-piglet-sd-merge.png)

## How to work with log files on your computer

1. Press **Open log files** and pick one or more WiGLE CSV files (up to 10 MB each). No board is needed.

![Two files opened as sessions](/wiki/shots/warhog-piglet-files-open.png)

2. Tick the sessions to combine and press **Merge ticked**.

![Ticked sessions merged into one](/wiki/shots/warhog-piglet-files-merge.png)

3. Press **Show all** to see every open log as **Captured Targets**, one row per MAC. Filter by **2.4GHz**, **5GHz**, **BLE** or **OPEN**, search, and click a column heading to sort.

![Captured Targets filtered to open networks](/wiki/shots/warhog-piglet-files-networks.png)

## How to watch a running board

Connect, then press **Live Console**. **Start mirror** shows the board's screen (CYD and W550 builds) and passes clicks through as touches. The **Core Monitor** shows scan counts, GPS, memory and, on a Core, the mesh node list with blink and cluster buttons. The **Serial Console** shows firmware output; you can copy or save it, or send a line.

![Core monitor and mesh list (sample device)](/wiki/shots/warhog-piglet-console.png)

## Pinouts

**Hardware Pinouts** lists GPS, storage and display pins per board.

![Pin assignments by board](/wiki/shots/warhog-piglet-pinouts.png)

## Reference

| Control | What it does |
| --- | --- |
| Status lamp | Not connected, Connecting, Connected, Transferring, Link lost, Connect failed, No Web Serial, or SAMPLE |
| Read status | Reads GPS, SD card and current log from the board again |
| SD toolbar | Up, refresh, upload (or drag and drop), download (folders go into a folder you pick), merge, delete |
| Sessions toolbar | Open log files, merge ticked, save CSV, clear (closes sessions only) |
| Toolkit log | The bar at the bottom: open, copy, save or clear the log of file operations |

A narrow window stacks the panes:

![The suite in a narrow window](/wiki/shots/warhog-piglet-narrow.png)

## How the figures are worked out

- A WiGLE log has one row per network sighting, not a GPS track. **Duration** is last FirstSeen minus first FirstSeen. **Distance** adds the steps between those positions, skipping moves under 15 m and jumps faster than 100 m/s. Treat both as estimates. A merged log adds up its source logs.
- Times are shown as written in the log.
- A merge keeps one row per MAC: the strongest sighting (a row with a fix wins over one without) and the earliest FirstSeen.
- Rows without a fix (including 0,0) are never mapped or exported to KML or GeoJSON.

## Limits

- The browser cannot mount the SD card; transfers go over USB serial and run at a few hundred KB/s.
- The device caps CSV logs at 9 MiB. Unreadable lines are skipped and counted.
- The map draws at most 5000 points (strongest first); exports include all. The table draws 2000 rows; filter to see others.
- Map background tiles for your own logs come from Esri's ArcGIS server, which therefore learns the area you are viewing. Offline, the points still plot on a blank background. The sample device loads no tiles.
- Sessions are kept in memory only; reloading the page closes them.
- The suite does not upload to WiGLE. Save the CSV and upload it on [wigle.net](https://wigle.net).

## Troubleshooting

- **No reply from the Piglet:** the firmware is missing the toolkit protocol. Flash the latest build, then connect again.
- **Port in use:** close other serial programs and browser tabs, replug the board and reload.
- **Link lost:** the cable or board dropped. Replug and press Connect.
- **A file will not delete:** the log being written is kept. Deleting folders needs current firmware.
- **Config says not readable text:** the card's file is binary or damaged. Saving is disabled so it is not overwritten; take the card out and repair it.
- **No map points:** the log has no GPS fix. Wait for a fix outdoors before logging.

## Projects and credits

| Project | Where |
| --- | --- |
| WarHog firmware and web flasher | [github.com/olosnoks/warhog](https://github.com/olosnoks/warhog) |
| Piglet Wardriver, by Ham Spiced | [github.com/hamspiced/piglet](https://github.com/hamspiced/piglet) |
| Cheap Yellow Display community | [ESP32-Cheap-Yellow-Display](https://github.com/witnessmenow/ESP32-Cheap-Yellow-Display) |
| WiGLE CSV format | [wigle.net](https://wigle.net) |
`
  },
  {
    id: 'marauder',
    toolId: 'terminal',
    category: 'rf',
    title: 'ESP32 Marauder CLI Manual — Wi-Fi & Bluetooth Auditing',
    summary: 'Complete command manual for JustCallMeKoko’s ESP32 Marauder: target discovery, raw promiscuous sniffing, beacon flooding, deauth testing, and pcap save.',
    tags: ['Marauder', 'CLI', 'Wi-Fi Audit', 'Beacon', 'Deauth', 'PMKID', 'pcap', 'Bluetooth', 'Sniffing'],
    readTime: '22 min read',
    content: `
# ESP32 Marauder CLI Manual

**ESP32 Marauder** is a portable firmware suite created by security researcher **JustCallMeKoko** for offensive and defensive Wi-Fi and Bluetooth analysis. When connected to Skon's USB Tool, you can control Marauder via the integrated WebSerial terminal or stream live packets into the Packet Lab.

---

### 1. Connecting to Marauder

1. Flash official Marauder using the **Firmware Flasher** or plug in a pre-flashed Marauder board.
2. Open the **Terminal & Console**.
3. Select **115200 baud** and click **Connect**.
4. Press Enter. Marauder will display its startup banner and \`> \` prompt.

---

### 2. Scanning & Target Discovery Commands

| Command | Description | Example Usage |
| :--- | :--- | :--- |
| \`scanap\` | Scans for nearby 802.11 Access Points across all channels | \`scanap\` |
| \`scansta\` | Scans for client devices (phones, laptops) | \`scansta\` |
| \`sniffraw\` | Streams all raw promiscuous frames over serial | \`sniffraw\` |
| \`sniffbeacon\` | Sniffs only AP beacon frames | \`sniffbeacon\` |
| \`sniffdeauth\` | Detects rogue deauthentication attacks | \`sniffdeauth\` |
| \`sniffpmkid\` | Captures PMKID key material from routers | \`sniffpmkid\` |
| \`stopscan\` | **Halts any active scanning or attack loop** | \`stopscan\` |

---

### 3. Target Selection & Management

After running \`scanap\`:
- \`list -a\`: Prints the numbered table of discovered Access Points:
  \`\`\`text
  [0] -62dBm ch: 6  CoffeeShop_Guest [WPA2] 00:11:22:33:44:55
  [1] -78dBm ch: 11 Home_Network     [WPA3] 66:77:88:99:AA:BB
  \`\`\`
- \`select -a <index>\`: Selects a specific target (e.g. \`select -a 0\`).
- \`select -a all\`: Selects all discovered APs.
- \`clearlist -a\`: Clears the internal AP cache to start fresh.

---

### 4. Active Transmission & Attack Commands
> **Legal Notice**: Only test networks and devices that you own or have explicit written authorization to audit.

- \`attack -t beacon -l\`: Generates beacon frames mimicking a list of random SSIDs.
- \`attack -t beacon -a\`: Clones SSIDs of all selected APs and broadcasts duplicate beacon floods.
- \`attack -t deauth\`: Transmits standard IEEE 802.11 deauthentication management frames to test client reconnection and capture WPA 4-way handshakes.
- \`attack -t probe\`: Floods probe requests to map hidden networks.

---

### 5. Settings, Channels & PCAP Capture
- \`channel\`: Displays the current 2.4GHz Wi-Fi channel.
- \`channel -s <1-14>\`: Locks the radio to a specific channel (e.g. \`channel -s 6\`).
- \`settings\`: Displays all internal settings (auto-save PCAP, LED color, force packets).
- \`settings -s ForcePackets enable\`: Forces raw packet streaming over UART into Skon's Packet Lab!

---

### 6. Upstream Project & Engineering Attribution

| Project / Component | Author(s) / Organization | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **ESP32 Marauder** | JustCallMeKoko (@JustCallMeKoko) | [github.com/JustCallMeKoko/ESP32Marauder](https://github.com/JustCallMeKoko/ESP32Marauder) | GPL-3.0 / MIT |
| **Espressif Wi-Fi Promiscuous Mode API** | Espressif Systems (ESP-IDF \`esp_wifi_set_promiscuous\`) | [docs.espressif.com](https://docs.espressif.com) | Apache-2.0 |
| **IEEE 802.11 Protocol Standard** | IEEE Computer Society LAN/MAN Standards Committee | [IEEE 802.11-2020 Standard](https://standards.ieee.org) | International Standard |

---

### Implementation & Architecture (App Integration)

ESP32 Marauder is **external firmware** controlled over its serial CLI — there is no dedicated Marauder component. The app integrates it from three existing tools:

- **Flash** it via a **Firmware Flasher** preset (ESP ROM protocol).
- **Drive** it by typing Marauder CLI commands in the **Terminal** over the shared \`SerialContext\`.
- **Analyze** its output by streaming captured frames into the **Packet & Protocol Lab** (which reuses \`wifiParser.js\`).
`
  },
  {
    id: 'wardrive-generator',
    toolId: 'wardrive-generator',
    category: 'rf',
    title: 'Demo Wardrive Generator: synthetic wardrive datasets and map art',
    summary: 'Draw a word, a road route or an SVG outline as a trail of clearly synthetic Wi-Fi networks. Live preview with layers, reproducible seeds and recipes, and SVG, PNG, WiGLE CSV, Kepler CSV, KML, GeoJSON and Python export.',
    tags: ['Wardrive', 'Demo Generator', 'Synthetic APs', 'Road Route', 'OSRM', 'OpenStreetMap', 'SVG Art', 'Kepler.gl', 'WiGLE CSV', 'KML', 'GeoJSON', 'OSINTI4L'],
    readTime: '8 min read',
    content: `
# Demo Wardrive Generator (SYNTH-MAP)

A synthetic data studio in the browser. It draws a word, a road route or an SVG outline as a trail of **invented** Wi-Fi networks, previews it live, and exports the result as map art or geodata. It stands in for a generative design and data-synthesis studio: parameters on the left, canvas in the middle, statistics and an export tray underneath.

> Everything it produces is **SYNTHETIC**: generated, not a real survey. Never upload it to WiGLE.net or any shared wardriving database, where it would pollute data other people rely on. Every file is marked SYNTHETIC in its name and in its contents, and the markers cannot be switched off.

Open it from **Demo Wardrive Generator** in the Start menu, or from the **Demo Vector Generator** tab of the GPS and Wardrive Suite.

![The studio on first open with the default KEPLER dataset](/wiki/shots/wardrive-generator-overview.png)

## What you need

- Any current browser. No hardware, drivers or account.
- Internet access only if you choose a map basemap or road snapping. The default **Canvas** basemap and every export work without a request to anyone.
- To open the results elsewhere: Kepler.gl, Google Earth, QGIS, or any tool that reads CSV, KML, GeoJSON, SVG or PNG.

## How to: draw a word

1. Start from a preset, or keep the default. **Word art**, **Tilted phrase** and **Sparse test set** fill in the rail for you.

![The Tilted phrase preset applied](/wiki/shots/wardrive-generator-preset.png)

2. Type under **Word to draw** (A to Z, 0 to 9, space, \`-\`, \`_\` and \`!\`). The preview redraws as you type. Set the origin with **Latitude** / **Longitude**, **Jump to city**, or by clicking or dragging on the canvas.

![The word changed to DEMO](/wiki/shots/wardrive-generator-word.png)

3. Choose the **Router / SSID list** and the **Density**. The rail shows the estimated network count before anything is generated.

![Network mix and density in the rail](/wiki/shots/wardrive-generator-mix-density.png)

4. Set the drive speed, the start of the fictional drive, the seed and a colour style.

![Drive, seed and style controls](/wiki/shots/wardrive-generator-seed-style.png)

## How to: check and inspect the result

1. Toggle **Route**, **Networks**, **Heat** and **Labels** above the canvas. **Fit** re-frames the art. The same layers and style are used for SVG and PNG export.

![Heat and label layers switched on](/wiki/shots/wardrive-generator-layers.png)

2. Open the **Networks** view to search the rows. Click a row, or a dot on the canvas, to see that network's details.

![Table of synthetic networks with one row selected](/wiki/shots/wardrive-generator-network-table.png)

3. Read the statistics strip: network and unique SSID counts, track length, drive time, footprint, security types, bands and channels.

## How to: export

1. In the export tray choose **SVG** or **PNG** for art, **WiGLE CSV**, **Kepler CSV**, **KML** or **GeoJSON** for data, or **Recipe: Save** for the settings. A message names the saved file.

![After saving the SVG art](/wiki/shots/wardrive-generator-export.png)

2. To rebuild a saved dataset, press **Load recipe file** in the rail. A damaged or out-of-range recipe is rejected with the field at fault, and nothing changes.

![A recipe with a bad density value is refused](/wiki/shots/wardrive-generator-recipe-error.png)

## How to: fill a road route

1. Press **Road route**. Click the canvas to add waypoints (switch **Basemap** to a map first to see streets), pick a **Road preset**, or load a recipe. Drag a numbered marker to move it; **Undo**, **Reverse**, **Clear route** and the × beside a waypoint edit the list.

![A route loaded from a recipe, drawn with straight lines](/wiki/shots/wardrive-generator-route-loaded.png)

2. With **Snap to roads** ticked, the waypoint coordinates are sent to the public OSRM server and the track follows its road geometry. If the server fails or takes more than 8 seconds, straight lines are used and the status line says so. The shot above has snapping off.

## How to: trace an SVG drawing

1. Press **SVG art**. The canvas says what is missing until a drawing is loaded.

![SVG mode before a drawing is loaded](/wiki/shots/wardrive-generator-svg-empty.png)

2. Press **Upload .SVG** or **Paste SVG XML**. The outline is traced into a drive. Adjust **SVG scale**, rotation and flips.

![A star and circle traced as networks](/wiki/shots/wardrive-generator-svg-traced.png)

## How to: use the Python script or Kepler.gl

1. Open **Python script**, then **Copy Python code** or **Download .py**. Run it with \`python3 SYNTHETIC_kepler_generator.py\`. It writes \`SYNTHETIC_<word>_wigle.csv\` and \`SYNTHETIC_<word>_kepler.csv\` in the current folder.

![The generated Python script](/wiki/shots/wardrive-generator-python.png)

2. For Kepler.gl, save the **Kepler CSV** and follow the **Kepler guide** view.

![Kepler.gl steps](/wiki/shots/wardrive-generator-kepler-guide.png)

In a narrow window the canvas comes first and the parameter rail follows it.

![The studio at phone width](/wiki/shots/wardrive-generator-narrow.png)

## Controls reference

| Area | Controls |
| :--- | :--- |
| Toolbar | Mode (Text, Road route, SVG art); views (Preview, Networks, Python script, Kepler guide) |
| Header | Status lamp; **Generate** (needed only for datasets too large to redraw live) |
| Presets | Three design presets; Load recipe file |
| Area and route | Word or prefix; origin or waypoints; snapping; SVG input |
| Network mix | ISP mix, Xfinity, AT&T, Spectrum or prefix-only SSIDs |
| Density | 1 to 100,000 networks per km or mile |
| Size and orientation | Size 0.05x to 200x, rotation, SVG scale 0.05x to 50x, flips, base letter width, height and gap |
| Drive and clock | 5 to 1,072 km/h; start date and time |
| Seed | Seed number, New seed, Fixed seed |
| Style | Ultraviolet, Signal strength, Blueprint, Ink on paper |
| Canvas | Layers, basemap (Canvas, Dark map, OpenStreetMap, Imagery), Fit |

## What the files contain

| File | Contents and marking |
| :--- | :--- |
| \`SYNTHETIC_<word>_wigle.csv\` | WigleWifi-1.6 layout. Every field of the pre-header says SYNTHETIC; the rows themselves are in the standard column set. |
| \`SYNTHETIC_<word>_kepler.csv\` | \`mac,ssid,auth,first_seen,channel,rssi,lat,lon,synthetic\`; every row ends in SYNTHETIC. |
| \`SYNTHETIC_<word>.kml\` | Drive track and one placemark per network, each named or described as SYNTHETIC. |
| \`SYNTHETIC_<word>.geojson\` | \`synthetic: true\` on the collection and on every feature. |
| \`SYNTHETIC_<word>_art.svg\` / \`.png\` | A watermark is drawn into the picture. |
| \`SYNTHETIC_<word>_recipe.json\` | The settings, seed and snapped route (no rows). |
| \`SYNTHETIC_<word>_generator.py\` | The stand-alone script. |

**Split CSV** cuts the WiGLE and Kepler files into parts of 1 to 100 MB, each with its own header, and downloads them as one ZIP.

## How the data is made

- Networks are spaced evenly by distance along the track. Timestamps come from track length divided by speed.
- RSSI is random from -90 to -45 dBm, altitude 15 m, accuracy 3 to 8 m. SSIDs, MAC vendor prefixes, security and channels follow the chosen list.
- With a fixed seed the same settings give the same rows. A recipe stores the start time too, so it reproduces the dataset exactly, in the same time zone.

## Limits

- The data imitates the shape of a survey, not radio reality: signal strength is not related to distance.
- The preview redraws live up to about 60,000 networks; above that press **Generate**. Above 1,500,000 it refuses.
- The canvas draws 1,500 networks, SVG and PNG draw 6,000, data files and statistics use all of them. The table lists the first 500 matches.
- SVG input reads path, polyline, polygon, line, rect and circle elements. Element \`transform\` attributes are ignored, so flatten them first. Separate shapes are joined by a connecting leg.
- Letters and their strokes are joined the same way, because the trail is one continuous drive. Those legs carry networks too, so short words and a larger size read best.
- The Python script uses Python's own random numbers: same track, times and counts, but different SSIDs and MACs from the browser.

## Troubleshooting

- **The lamp says Out of date.** The dataset is above the live limit. Press **Generate**; exports stay disabled until it matches the settings.
- **Map basemap is grey.** Tiles are blocked or you are offline. Switch back to **Canvas**.
- **Road snapping unavailable.** The public OSRM server did not answer. Straight lines are used; change a waypoint or re-tick the box to try again.
- **Could not trace the SVG.** The message says why. Convert text and complex objects to paths in your drawing program.
- **Current GPS fails.** Allow location access for the site, or type the coordinates.

## Credits

The idea of drawing on wardrive maps with trails of access points comes from **OSINTI4L**. Road data: OSRM and OpenStreetMap contributors. Map preview: Leaflet. ZIP files: JSZip. Source: \`WardriveGeneratorWorkbench.jsx\`, \`wardriveDemoGenerator.js\` and \`wardriveArtExport.js\`.
`
  },
  {
    id: 'ble',
    toolId: 'ble',
    category: 'rf',
    title: 'Bluetooth LE Explorer: GATT client, notifications and export',
    summary: 'Connect to a Bluetooth LE peripheral from the browser: browse the GATT tree, decode values, log and plot notifications, write typed values, export the dump and update Nordic DFU firmware.',
    tags: ['BLE', 'Bluetooth', 'GATT', 'Web Bluetooth', 'Notifications', 'Nordic DFU', 'nRF52', 'IoT'],
    readTime: '8 min read',
    content: `
# Bluetooth LE Explorer (GATT-SCOPE)

The Bluetooth LE Explorer is a **GATT client**: it connects to one Bluetooth Low Energy peripheral, shows everything its GATT server exposes, and lets you read, subscribe and write. It stands in for a BLE client app of the nRF Connect kind, running in the browser.

## What you need

- A Chromium browser with Web Bluetooth (Chrome or Edge on Windows, macOS, Android or ChromeOS) over HTTPS or localhost. On Linux, Web Bluetooth may need \`chrome://flags/#enable-experimental-web-platform-features\`. Safari and Firefox do not support it.
- A Bluetooth adapter that is switched on, and a peripheral that is advertising and not already connected to another host.
- No hardware? Use the sample device or open a saved export.

![The explorer before anything is connected. The amber notice appears only in browsers without Web Bluetooth, as in this capture.](/wiki/shots/ble-start.png)

## Connect and browse the GATT tree

1. If the device uses its own 128-bit service UUID, type it in **Custom service UUID** and press **Add service**. The browser hides any service that was not requested before connecting. The list is remembered.

![Adding a custom service UUID before connecting](/wiki/shots/ble-custom-service.png)

2. Press **Scan & Connect** and pick the peripheral in the browser's chooser. Services, characteristics and descriptors are discovered, then every readable value is read. The lamp shows **Connected**. (With no peripheral, press **Sample device**: the lamp shows **SAMPLE**, and the screenshots below use it.)

![Device card, GATT tree and characteristic pane with the sample peripheral](/wiki/shots/ble-sample.png)

3. Narrow a large tree with the filter box (name or UUID), then click a characteristic.

![Filtered to the Battery service](/wiki/shots/ble-filter.png)

## Read a value

1. Click the characteristic. The pane shows the typed decode for known characteristics (battery, heart rate, device information, environmental and others), then hex, UTF-8, integer and float views, and the descriptors.

![Model Number String decoded as text](/wiki/shots/ble-read-value.png)

2. Press **Read** to fetch that one value again, or **Re-read all** in the title bar for the whole tree.

## Log notifications

1. Pick a characteristic with the **N** (notify) or **I** (indicate) chip and press **Subscribe**. The pane shows the latest value, how many notifications arrived, the rate (over the last 20) and a plot of numeric values.

![Heart rate notifications with rate and plot](/wiki/shots/ble-notify.png)

2. The **Notification history** tab lists every notification with a millisecond timestamp, newest first. **Download CSV** (or **CSV** in the toolbar) saves \`time,characteristic,hex,decoded\`. Press **Unsubscribe** to stop.

![Timestamped notification history](/wiki/shots/ble-history.png)

3. The **Session log** tab records connects, reads, writes and errors.

![Session log tab](/wiki/shots/ble-log.png)

## Write a value

1. Pick a characteristic with the **W** or **WNR** chip.
2. Choose a format (hex, UTF-8, signed and unsigned integers, float), type the value and check the byte preview. If the characteristic supports both kinds of write, choose with or without response.
3. Press **WRITE**. Earlier writes stay as buttons under the composer; clicking one sends those bytes again. Writing is disabled for the sample device, saved files and a dropped link, with the reason shown.

![Write composer; on the sample device sending is disabled](/wiki/shots/ble-write.png)

## Export and reopen a GATT dump

1. **Export JSON** or **Export Markdown** saves every service, characteristic, property and descriptor with the last value (hex, decoded text, timestamp or read error). Exports made from the sample are marked as sample data.
2. **Open JSON** loads a JSON export for viewing, read-only. Values are decoded again from the stored hex. The lamp shows **File**.

![A saved export opened from disk](/wiki/shots/ble-file.png)

3. A file that is not a GATT export is rejected with the reason in the status bar, and nothing on screen changes.

![Rejected file](/wiki/shots/ble-file-error.png)

On a narrow window the tree, pane and log stack vertically.

![Narrow layout](/wiki/shots/ble-narrow.png)

## Panels and controls

| Control | What it does |
| --- | --- |
| Status lamp | Offline, Connecting, Discovering, Reading, Connected, Error, SAMPLE or File |
| Device card | Name, browser device ID, RSSI and TX power where available, counts |
| Watch advertisements | Live RSSI, TX power and manufacturer data for the connected device, if the browser has \`watchAdvertisements()\` |
| GATT server | Services, characteristics with property chips (R, W, WNR, N, I) and descriptors |
| Use as serial port | Offered on UART-like services (Nordic UART, HM-10, Microchip, Flipper, or any notify + write pair); opens it in the Terminal and other serial tools |
| Reconnect / Forget | After a dropped link the last values stay on screen; reconnect to the same device, or clear them |
| Disconnect | Stops notifications and releases the link. Leaving the tool does the same, unless the link was handed to the serial port |

## Firmware update (Nordic Secure DFU)

When a connected device has the Nordic Secure DFU service (\`0xFE59\`), a **Firmware (DFU)** tab appears beside the logs.

1. If the application offers buttonless DFU, press **ENTER BOOTLOADER**, then connect to the device that now advertises as \`DfuTarg\`.
2. Press **OPEN DFU .ZIP** and choose a package signed for that bootloader.
3. Press **START UPDATE** and confirm. Keep the device close and powered. If the link drops, reconnect to \`DfuTarg\` and start again.

## Pairing

A web page cannot enter a passkey. If values are refused or the link drops while reading, the tool explains how to pair in the operating system; then press **Reconnect**.

## Limits

- One device at a time, picked in the browser's chooser. There is no passive scan list and no sniffing of other traffic.
- The browser blocks some services (for example HID), so they never appear.
- RSSI needs \`watchAdvertisements()\`, which is often behind a flag; many peripherals also stop advertising while connected.
- No MAC address, bonding control or MTU setting is available to web pages.
- Notification history keeps the newest 2000 entries per characteristic (the table shows 200) and is cleared by Disconnect or by connecting to another device.

## Troubleshooting

| Symptom | Try |
| --- | --- |
| Device missing from the chooser | Disconnect it from phones and other hosts, power-cycle it, move closer |
| A service is missing | Add its UUID, then disconnect and connect again |
| "Read refused" or need pairing | Pair in the system Bluetooth settings, then Reconnect |
| Link drops | Check power and range, then press Reconnect |
| Scan & Connect greyed out | Use Chrome or Edge over HTTPS, and exit the sample |
`
  }
];
