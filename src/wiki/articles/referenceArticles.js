/**
 * Reference & Troubleshooting Wiki Articles — Exhaustive Technical Engineering Manual
 * Covering Setup & Driver Configuration, Hardware Bench Troubleshooting, Pinout References,
 * and Chip Intelligence / Silicon Identification.
 */

import { UDEV_RULES_TEXT, UDEV_RULES_PATH, UDEV_SETUP_COMMAND } from '../../data/udevRules.js';

export const REFERENCE_ARTICLES = [
  {
    id: 'setup',
    toolId: 'setup',
    category: 'reference',
    title: 'Linux Setup & Drivers: Troubleshooter, udev Rules and Driver Matrix',
    summary: 'Fix a missing, locked or busy serial port on Linux, Windows, macOS or ChromeOS, build safe udev rules, look up chip drivers and check what your browser supports.',
    tags: ['Setup', 'Drivers', 'Linux', 'udev', 'Windows', 'macOS', 'ChromeOS', 'CH340', 'CP2102', 'WebSerial', 'WebUSB', 'ModemManager', 'Zadig'],
    readTime: '10 min read',
    content: `
# Linux Setup & Drivers

This tool (tool id \`setup\`) stands in for a driver and setup assistant: you pick your system, pick what is wrong, and follow a short checklist with commands you can copy. It also writes udev rules, shows which chips need a driver and checks which device APIs your browser offers.

## What you need

- A browser. Chrome, Edge or Opera on a desktop are needed to use serial ports; this page itself works in any browser.
- For the commands: a terminal (Linux, macOS) or PowerShell (Windows). Commands starting with \`sudo\` need administrator rights.
- No hardware. Nothing on this page talks to a device unless you granted it earlier and press **Check granted devices**, which only reads the list.

The app cannot run commands, install drivers or write files into your system. You do that; it gives you the text.

## How to fix a port that does not work

1. Pick **Linux**, **Windows**, **macOS** or **ChromeOS** at the top. The app guesses from your browser. On Linux also pick the distribution family.

![The troubleshooter for a device that is not listed](/wiki/shots/setup-troubleshoot.png)

2. Pick the symptom on the left. On Linux and macOS, type your port name so the commands use it. Work down the list and tick each step.

![Permission denied checklist with one step done](/wiki/shots/setup-permission.png)

3. Switch system at any time to see the other steps. **Copy checklist** puts the whole list, with your ticks, on the clipboard for a ticket or forum post.

![Wrong driver checklist for Windows](/wiki/shots/setup-windows.png)

## How to make a udev rule (Linux)

1. Open **udev rules**. It starts with one rule for each common serial adapter vendor.

![The rules file for all common serial vendors](/wiki/shots/setup-rules.png)

2. For a narrower file, untick **All common serial vendors**, tick your adapters or type a VID:PID and press **Add**. Choose the device type: serial port, raw USB (WebUSB, DFU) or HID. Set group and mode.

![Rules for two adapters and one custom id](/wiki/shots/setup-rules-pick.png)

3. Press **Download rules file** and run the two commands under it, or paste the single block. Then unplug the device and plug it in again.

The default file is below. The app shows and copies this same text.

\`\`\`text
${UDEV_RULES_TEXT}
\`\`\`

And as one paste:

\`\`\`bash
${UDEV_SETUP_COMMAND}
\`\`\`

The file must be saved as \`${UDEV_RULES_PATH}\`. The number matters: systemd turns \`TAG+="uaccess"\` into access for the logged-in user in \`73-seat-late.rules\`, so a rule file that sorts after 73 cannot grant it. Earlier versions of this app used \`99-usb-serial-tools.rules\`; delete that file if you have it.

## How to find the driver for a chip

1. Open **Driver matrix**. Your system's column is marked with \`>\`. Click a row for notes and the maker's driver page.

![Driver matrix with chip notes](/wiki/shots/setup-matrix.png)

2. Filter by chip name, VID:PID or Linux module. **Make a udev rule** takes that chip to the rule builder.

![Matrix filtered to the STM32 DFU bootloader](/wiki/shots/setup-matrix-filter.png)

## How to identify an adapter

1. Open **Identify** and paste \`lsusb\` output, \`sudo dmesg\` lines or a Windows Hardware Id. To try it without a device, press **Load example**; the page then says the data is simulated.

![Example lsusb output loaded](/wiki/shots/setup-identify-example.png)

2. Press **Identify**. Each VID:PID found is listed with its chip and what your system needs.

![Identified adapters](/wiki/shots/setup-identify-result.png)

3. Press **Make udev rules for these** to carry them to the rule builder.

![Rules built from the identified adapters](/wiki/shots/setup-identify-rules.png)

## How to check the browser

1. Open **Browser check**. It shows Web Serial, WebUSB, WebHID and Web Bluetooth, and why one is missing. The strip along the bottom shows the same at a glance.
2. Press **Check granted devices** to list devices this site may already use. It never opens the device chooser.

![Browser capability check](/wiki/shots/setup-browser.png)

In a narrow window the panes stack:

![The tool at phone width](/wiki/shots/setup-narrow.png)

## Panels and controls

| Control | What it does |
| --- | --- |
| System buttons, distribution list | Change the checklists, the highlighted driver column and the default udev group |
| Troubleshoot | Six symptoms, each with an ordered checklist |
| udev rules | Adapter picker, group (\`dialout\`, \`uucp\`, \`plugdev\`), mode (0660 or 0600), uaccess, ModemManager |
| Driver matrix | Chip, VID:PID, Linux module and status per system |
| Identify | Finds VID:PID pairs in pasted text |
| Browser check | API support and granted devices |

## Things that vary

- **Group name.** Debian, Ubuntu, Fedora and openSUSE normally use \`dialout\`; Arch uses \`uucp\`. Check with \`stat -c '%G' /dev/ttyUSB0\`. \`plugdev\` does not exist everywhere.
- **Drivers on macOS and Windows** depend on the version and on Windows Update. "Varies" in the matrix means try it first, then install the maker's driver.
- **ChromeOS** does not accept drivers. Its column reflects what to expect, not a tested list of models.

## Limits

- A web page cannot see which drivers are installed, which program holds a port, or any device you have not granted.
- Identify reads only the text you paste. A VID:PID names a USB chip, not the board around it, and some chips use a vendor's own id.
- Safari does not offer these device APIs, and support in other non-Chromium browsers depends on the version. Trust the Browser check for the browser you are using.

## Troubleshooting

| Problem | Try |
| --- | --- |
| The rule does nothing | Check the file name starts with \`70-\`, reload and trigger, replug, then \`udevadm info -a -n /dev/ttyUSB0\` to compare ids |
| Permission denied over ssh | uaccess covers only the user at the machine; join the group and log in again |
| A CH340 port vanishes on Linux | \`brltty\` may be claiming it |
| Copy buttons do nothing | The browser refused clipboard access; select the text and copy by hand |

## Sources

Behaviour of udev and uaccess: [systemd](https://systemd.io/). Windows USB serial and WinUSB: [Microsoft driver documentation](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/). Chip drivers: the makers' pages linked in the driver matrix.
`
  },
  {
    id: 'troubleshooting',
    toolId: 'setup',
    category: 'reference',
    title: 'Troubleshooting & Error Matrix — Root Causes & Exact Fixes',
    summary: 'Comprehensive diagnostics matrix resolving packet header timeouts, access denied errors, framing gibberish, brownouts, and port lockups.',
    tags: ['Troubleshooting', 'Error Matrix', 'Timeout', 'Access Denied', 'Framing Error', 'Brownout', 'Diagnostics'],
    readTime: '20 min read',
    content: `
# Troubleshooting & Error Matrix — Diagnostic Guide

When working with microcontrollers and embedded serial protocols, communication failures can stem from software port contention, baud rate drift, USB cable degradation, or physical silicon failure. This matrix maps symptoms to exact engineering remedies.

---

### 1. Master Error Diagnostic Matrix

| Error Message in Browser | Physical / Electrical Root Cause | Exact Engineering Fix |
| :--- | :--- | :--- |
| **\`Failed to open serial port: Access denied\`** | The COM port is locked by another process (Arduino IDE, VS Code Serial Monitor, Cura, PuTTY). | Close all other IDEs and terminal monitors. In Windows PowerShell, run: \`Get-Process \| Where-Object {$_.Path -like "*serial*"}\`. |
| **\`Timed out waiting for packet header (0x08)\`** (esptool wording; the in-app flasher reports \`The chip did not answer SYNC...\`) | The microcontroller failed to enter ROM download mode during auto-reset. | 1. In the Flasher (ESP ROM mode) raise the **Reset Pulse Duration** slider (50-500 ms) towards **250ms**.<br>2. Perform manual button dance: Hold BOOT, press and release RESET, release BOOT. |
| **\`verify failed at 0x...: flash MD5 ..., image MD5 ...\`** (esptool: \`MD5 of file does not match data in flash\`) | Power supply voltage sag (brownout) during high-current flash write cycles, or a bad cable. | Connect board to a powered USB hub or short, shielded USB-C data cable. Avoid unpowered USB keyboard pass-through ports. |
| **\`Framing Error / Continuous \`x?x\` characters\`** | Baud rate mismatch or crystal oscillator clock drift. | Open the **Baud Hunter** panel in the Terminal tab and start a scan: it tries 9 standard baud rates and scores the output. (ESP8266 ROM boot messages use 74880 baud.) |
| **\`Brownout detector was triggered\`** | 3.3V power rail dropped below 2.80V when the Wi-Fi/Bluetooth radio calibrated its PA amplifier. | Solder a 100uF to 470uF low-ESR electrolytic capacitor directly across the board's 3.3V and GND pins. |
| **\`flash read err, 1000\`** | Microcontroller booted in Quad I/O (QIO) mode, but WP and HOLD pins are floating. | Re-flash firmware setting SPI Transfer Mode to **DIO (Dual I/O)**. |

---

### 2. Hardware Bench Smoke Test Checklist

<details>
<summary>Deep-Dive: Cold Multimeter Smoke Test Checklist for Mystery Boards</summary>

Before plugging an unknown or custom-soldered microcontroller development board into your computer's expensive USB port:

#### Test 1: Unpowered Resistance to Ground Check
1. Disconnect all cables from the board.
2. Set your digital multimeter to **Resistance Mode (Ω)**.
3. Place the **Black probe on GND**, and the **Red probe on the 3.3V power pin**:
   - **Healthy Silicon**: Resistance reads more than 10 kΩ (charging internal decoupling capacitors).
   - **Shorted Silicon**: Resistance below 100 Ω indicates a permanent silicon puncture or solder bridge across the power rails! **DO NOT PLUG INTO USB!**

#### Test 2: Diode Mode ESD Protection Check on D+ and D-
1. Set digital multimeter to **Diode Test Mode (→|−)**.
2. Place the **Red probe on GND**, and probe **D+ (Green wire)** then **D- (White wire)** with the **Black probe**:
   - **Healthy Protection Diodes**: Reads between **0.500V and 0.750V** (forward voltage drop of internal silicon ESD suppression diodes).
   - **Blown Silicon**: Reads \`0.000V\` (shorted diode) or \`OL\` (open circuit / blown trace).

#### Test 3: VBUS Voltage Measurement Under Load
1. Plug board into USB.
2. Measure voltage between GND and 5V (VBUS). Voltage must read between **4.75V and 5.25V**. If voltage drops below 4.5V, your USB cable has excessive resistance!
</details>

---

### 3. Upstream Standards & Engineering Attribution

| Engineering Discipline | Standards Body & Best Practices | Reference |
| :--- | :--- | :--- |
| **Open Source Hardware Bench Diagnostics** | Open Source Hardware Association (OSHWA) & IEEE Reliability Society | [oshwa.org](https://www.oshwa.org) / [IEEE Xplore](https://ieeexplore.ieee.org) |
| **IPC-A-610 Acceptability of Electronic Assemblies** | IPC (Association Connecting Electronics Industries) | [ipc.org](https://www.ipc.org) |
`
  },
  {
    id: 'pinouts-reference',
    toolId: 'pinouts-modal',
    category: 'reference',
    title: 'Pinouts Reference — Pin Maps, Connectors and Wiring Recipes',
    summary: 'Interactive pin diagrams for dev boards, debug headers and connectors, a search and function filter across all of them, USB-UART, SWD and flash-clip wiring recipes, a divider calculator, and SVG, PNG and print export.',
    tags: ['Pinouts', 'Wiring', 'ESP32', 'ESP32-S3', 'RP2040', 'Raspberry Pi', 'Arduino', 'FTDI', 'USB-C', 'SWD', 'Level shift', 'Hardware'],
    readTime: '14 min read',
    content: `
# Pinouts Reference

**Pinouts Reference** (model plate **PIN-MAP**) stands in for the board pinout websites you keep open beside the bench. It draws the part you pick, colours each pin by function, and shows the wiring between common pairs of parts.

## What you need

- Any modern browser. No hardware, driver or permission prompt, and nothing is uploaded.
- Open it from the Start menu footer (**Pinouts**), the PINOUTS button, the command palette (Ctrl+K), or with \`?tool=pinouts-modal\` on the address.
- A multimeter is worth having: several voltages depend on jumpers or on the particular clone board.

## How to look up a board

1. Open Pinouts Reference. The rail on the left lists dev boards, debug and programming headers, USB connectors, other connectors and wiring recipes, each with its logic level. **3.3 V** is green, **5 V** and RS-232 are red. The first board is the 38-pin ESP32-DevKitC V4.

![The ESP32 board with its diagram, warnings and pin table](/wiki/shots/pinouts-modal-overview.png)

2. Click another part in the rail. In a narrow window the rail becomes a drop-down.

![The Raspberry Pi Pico 40-pin header](/wiki/shots/pinouts-modal-pick-board.png)

3. Hover a pin to inspect it, or click it (in the drawing or the table) to keep it selected. The sheet shows the position, name, every function, voltage and strapping notes.

![GPIO12 selected: the flash-voltage strapping warning](/wiki/shots/pinouts-modal-pin-detail.png)

4. Press **Enlarge** when the drawing is too small, then scroll it sideways. **Fit** goes back.

![The enlarged drawing](/wiki/shots/pinouts-modal-enlarge.png)

## How to show only one kind of pin

1. Press a button in the **Show** row, for example **UART**. Other pins dim in the drawing and leave the table; the status lamp counts the matches. Press **All** to reset.

![Only the UART pins of the ESP32 board](/wiki/shots/pinouts-modal-filter-uart.png)

## How to find a pin across every board

1. Type a GPIO number, pin name or function, such as \`21\`, \`SDA\`, \`MOSI\` or \`boot\`. The function filter also applies to the results.

![Every SDA pin, with its board](/wiki/shots/pinouts-modal-search.png)

2. Click a result to open that board with the pin selected.

![The first MOSI result opened](/wiki/shots/pinouts-modal-search-open.png)

## How to wire a USB-UART adapter

1. Choose **USB-UART to ESP32** under Wiring recipes. TXD goes to the target RX and RXD to the target TX, so the two wires cross; ground joins ground. Dashed wires are optional. Follow the numbered steps beside the drawing. There are matching recipes for the ESP32-CAM, the Raspberry Pi serial console, SWD, a SPI flash clip and a Qwiic I2C sensor.

![Crossed TX and RX between a 3.3 V adapter and an ESP32](/wiki/shots/pinouts-modal-recipe-uart.png)

## How to drop 5 V to 3.3 V

1. Choose **5V to 3.3V Divider**. Put 1 kOhm in series with the 5 V output and 2 kOhm from the 3.3 V input to ground.
2. Change Vin, R1 or R2 in **Divider calculator** to check other resistor values (5 V x 2000 / 3000 = 3.33 V). Use it for one-way signals only, never for I2C.

![The divider and its calculator](/wiki/shots/pinouts-modal-recipe-divider.png)

## How to save, print or copy a pinout

1. Open the part, then press **Save PNG**, **SVG** or **Print**. The drawing carries its level and warnings. An active filter or selected pin is exported as shown. **Print** switches to a light background and adds the pin table. **Copy table** puts the visible rows on the clipboard as tab-separated text.

![An SVG of the 10-pin SWD connector has just been saved](/wiki/shots/pinouts-modal-export.png)

## Connectors and signal maps

USB-C is drawn as the two rows of the receptacle face, turned on its side.

![All 24 USB-C receptacle pins](/wiki/shots/pinouts-modal-usb-c.png)

Where header order differs between boards (ESP32-C3, ESP8266, STM32 Blue Pill) the drawing is a **signal map** with a dashed outline: it lists signals by GPIO and does not show where they sit. Read the silkscreen.

![The ESP32-C3 signal map](/wiki/shots/pinouts-modal-signal-map.png)

In a narrow window the panes stack.

![The reference in a 420 px window](/wiki/shots/pinouts-modal-narrow.png)

## Reference

| Control | What it does |
| :--- | :--- |
| Rail / drop-down | Pick a board, connector or recipe |
| Search box | Searches every board |
| **Show** buttons | Filter by function |
| **Enlarge** / **Fit** | Drawing size |
| Divider between panes | Drag, or use the arrow keys, to resize |
| Related tools | Opens the matching tool in a new tab |
| Esc or the X button | Closes; focus returns to what opened it |

## Limits

- Physical positions are drawn for the ESP32-DevKitC V4, ESP32-S3-DevKitC-1, AI-Thinker ESP32-CAM, Pico, Raspberry Pi, Arduino Uno R3 and classic Nano, Flipper Zero and the listed headers. Clones and other revisions can differ.
- Single-row connectors are drawn in pin-number order, not as a mating-face view. Plug and receptacle are mirrored.
- Default I2C and SPI pins on ESP32 and ESP8266 are software defaults and can be remapped by firmware.
- Saved images use your browser's monospace font. The window cannot be docked beside other tool windows.

## Troubleshooting

- **No output on the serial terminal**: swap TXD and RXD, check the grounds are joined and check the baud rate.
- **ESP32 will not enter download mode**: hold BOOT (GPIO0 to GND) while tapping EN, and check nothing holds GPIO12 high or GPIO2 high.
- **Save PNG fails**: save the SVG instead and convert it in an image editor.
- **Print does nothing**: the browser blocked the print dialog; save the SVG and print that.
- **Copy table does nothing**: the browser blocked the clipboard.

The sections below are background material.

---

### 1. ESP32 Family Pinout Maps

#### ESP32 Classic (38-Pin DevKit v1)
\`\`\`text
                      +-------------------+
                  3V3 | (1)          (38) | GND
                   EN | (2)          (37) | GPIO 23 (VSPI MOSI)
              GPIO 36 | (3)   ESP    (36) | GPIO 22 (I2C SCL)
              GPIO 39 | (4)  WROOM   (35) | GPIO 1  (UART0 TXD)
              GPIO 34 | (5)   32     (34) | GPIO 3  (UART0 RXD)
              GPIO 35 | (6)          (33) | GPIO 21 (I2C SDA)
              GPIO 32 | (7)          (32) | GND
              GPIO 33 | (8)          (31) | GPIO 19 (VSPI MISO)
              GPIO 25 | (9)          (30) | GPIO 18 (VSPI SCK)
              GPIO 26 | (10)         (29) | GPIO 5  (VSPI CS0)
              GPIO 27 | (11)         (28) | GPIO 17 (UART2 TXD)
              GPIO 14 | (12)         (27) | GPIO 16 (UART2 RXD)
              GPIO 12 | (13)         (26) | GPIO 4
                  GND | (14)         (25) | GPIO 0  (BOOT STRAP)
              GPIO 13 | (15)         (24) | GPIO 2  (BOOT STRAP)
              GPIO 9  | (16)         (23) | GPIO 15 (BOOT STRAP)
              GPIO 10 | (17)         (22) | GPIO 8
              GPIO 11 | (18)         (21) | GPIO 7
                  5V  | (19)         (20) | GPIO 6
                      +-------------------+
\`\`\`

> **Input-Only Pins (No Internal Pull-Up/Pull-Down)**:
> **GPIO 34, 35, 36 (VP), 39 (VN)** have no internal pull-up or pull-down resistors and cannot be used as outputs. They can be read as digital inputs or ADC inputs, but you must add any pull resistor externally.
> **GPIO 6 to 11** connect to the module's SPI flash on most boards; do not use them.

---

### 2. USB Type-C CC1 / CC2 Configuration Channel Resistor Math

<details>
<summary>Deep-Dive: USB Type-C Receptacle Wiring & 5.1k Pull-Down Resistor Rules</summary>

When designing custom development boards with a USB Type-C receptacle:
- Connect two independent **5.1kΩ (1% tolerance) pull-down resistors** ($R_d$):
  - One resistor tied from **CC1** to GND.
  - One resistor tied from **CC2** to GND.

#### The Golden Rule: Never Tie CC1 and CC2 Together!
Many beginner designs tie CC1 and CC2 together to a single shared 5.1kΩ resistor.
- **Why This Breaks**: In an E-Marked active USB-C cable (standard on 60W, 100W, and 240W cables), the cable's internal e-marker chip is powered by VCONN supplied on the second CC pin.
- Tying CC1 and CC2 together shorts the VCONN power supply to the CC detection line, violating the USB Type-C specification and causing smart chargers (Apple MacBook, Anker GaN, Baseus) to completely shut off power delivery ($0.0\,\text{V}$)!

</details>

---

### 3. Upstream Hardware & Engineering Attribution

| Silicon Vendor / Organization | Component / Reference | Official Documentation |
| :--- | :--- | :--- |
| **Espressif Systems** | ESP32, ESP32-S3, ESP32-C3, and ESP32-C6 Pinout & Hardware Design Guidelines | [espressif.com Hardware Design Guides](https://www.espressif.com) |
| **USB Implementers Forum (USB-IF)** | USB Type-C Cable and Connector Specification Revision 2.2 | [usb.org/type-c](https://www.usb.org/type-c) |
| **Flipper Devices Inc.** | Flipper Zero 18-Pin GPIO Header Hardware Interface Specification | [docs.flipper.net](https://docs.flipper.net) |
| **Raspberry Pi Ltd** | Raspberry Pi Pico RP2040 Pinout & Hardware Reference | [raspberrypi.com](https://www.raspberrypi.com) |
`
  },
  {
    id: 'chip-intelligence',
    toolId: 'intel-modal',
    category: 'reference',
    title: 'Chip Intelligence — USB VID/PID Parts Lookup',
    summary: 'Look up a VID:PID, hardware ID, chip, vendor or class code, read the spec sheet, and decode pasted lsusb or Device Manager lists.',
    tags: ['Chip Intel', 'VID/PID', 'USB IDs', 'lsusb', 'udev', 'WCH', 'Silicon Labs', 'FTDI', 'Espressif', 'Identification'],
    readTime: '6 min read',
    content: `
# Chip Intelligence

A parts catalogue for USB IDs. Give it the 16-bit **Vendor ID** and **Product ID** (VID:PID) a device reports, a chip or vendor name, or a class code, and it shows a spec sheet. It stands in for the usb.ids / lsusb lookup you would otherwise do on a website, with extra wiring notes for common development hardware. The model plate reads **CHIP-DB**.

It has two data sources:
- a **curated list** of 42 parts (UART bridges, native-USB microcontrollers, bootloader modes, debug probes, radio hardware) with logic voltage, auto-reset behaviour, driver notes and, where well established, the Linux driver;
- the bundled **usb.ids** list, which names vendors, products and class codes.

## What you need

- Any modern browser. No hardware, driver or permission prompt: everything works from typed or pasted text.
- Open it with **Chip Intel** in the Start menu footer, from the command palette (Ctrl+K), or with \`?tool=intel-modal\` on the address.
- Lookups run in the page and nothing you type or paste is uploaded. The two external links open third-party sites with the ID in the address, only when you click them.
- Optional: if a serial port is connected in the app, the window shows a **Connected serial port** strip and opens that part's sheet.

## How to identify a part from its VID:PID

1. Open Chip Intelligence. The list shows the curated parts and the status lamp shows the usb.ids version once the names have loaded.

![The catalogue when first opened](/wiki/shots/intel-modal-overview.png)

2. Type or paste the ID. \`10c4:ea60\`, \`ID 10c4:ea60\`, \`10C4 EA60\`, a Windows hardware ID (\`USB\\VID_10C4&PID_EA60\`) and a whole lsusb line all work. A complete VID:PID opens its spec sheet at once.

![Typing 10c4:ea60 opens the spec sheet](/wiki/shots/intel-modal-type-id.png)

3. Use the buttons above the table: **Copy VID:PID**, **Copy hardware ID**, **Copy udev rule** or **Copy spec sheet**. Scroll the window to see the udev rule and hardware ID as text. Pressing **Look up** also records the part under **Recent**.

![Copy actions above the spec table](/wiki/shots/intel-modal-copy-udev.png)

## How to search by chip or vendor name

1. Type a name such as \`ch340\`. Parts with curated notes are listed first (marked **notes**), then usb.ids matches (marked **name**).

![Name search for ch340](/wiki/shots/intel-modal-name-search.png)

2. Click a row, or press **Look up** to open the top result.

![The top CH340 result opened](/wiki/shots/intel-modal-name-open.png)

## How to browse by kind of part

1. Choose **UART bridge**, **Native USB**, **Bootloader**, **Debug probe** or **Radio**. The category filter covers curated parts only, because usb.ids has no categories. Choose **All** to search everything again.

![The Bootloader category](/wiki/shots/intel-modal-category.png)

## How to handle an unlisted product

1. Look up the ID. If the vendor is known but the product is not, the sheet names the vendor and marks voltage and auto-reset **unknown for this product**. It never borrows another product's data.

![A known vendor with an unlisted product ID](/wiki/shots/intel-modal-unknown-product.png)

2. Click **All products from this vendor** to see what else that vendor ID covers. Up to 200 usb.ids entries are listed; a **+** after the count means there are more.

![Every listed product under one vendor ID](/wiki/shots/intel-modal-vendor-products.png)

## How to decode a USB class code

1. Type \`class\` followed by one to three hex bytes, for example \`class 08:06:50\`. The sheet shows the class, subclass and protocol names.

![Class 08:06:50 is mass storage, SCSI, bulk-only](/wiki/shots/intel-modal-class-code.png)

## How to identify a whole list of devices

1. Switch to **Paste device list**.

![The empty device-list view](/wiki/shots/intel-modal-list-open.png)

2. Paste the output of \`lsusb\` or \`usbipd list\`, Device Manager hardware IDs, udev rules or dmesg lines, one device per line. **Load example** fills in a sample.

![An example list, ready to decode](/wiki/shots/intel-modal-list-example.png)

3. Press **Identify devices**. Lines with no ID are reported by line number. **Copy CSV** and **Copy all udev rules** export the result; click a row for its full sheet.

![Seven devices identified and one line skipped](/wiki/shots/intel-modal-list-result.png)

## Reference

| Control | What it does |
| :--- | :--- |
| Search box | VID:PID, hardware ID, chip, vendor or \`class xx:yy:zz\` |
| **Look up** | Opens the top result and adds it to **Recent** |
| Category buttons | Filter the curated parts |
| Spec sheet | Vendor, product, IDs, part class, logic voltage, auto-reset, Linux driver, driver notes, data source |
| Status lamp | Loading index, usb.ids version, or Index failed |
| **Close** or Esc | Closes the window; the search is kept until the page reloads |

## Limits

- An ID is only what the device claims. This cannot probe the silicon or tell a genuine FTDI, CH340 or PL2303 from a clone, and many boards share one bridge ID.
- Voltage, auto-reset and driver notes exist only for curated parts. They describe typical boards, not yours: check the datasheet or measure before wiring.
- **Part class** is the catalogue's own grouping. The USB class of a device is reported in its descriptors and cannot be derived from VID:PID; read it with USB Explorer.
- usb.ids is a community list and is only as current as the copy built into the app.
- The window cannot sit beside other tool windows.

## Troubleshooting

- **Index failed**: the names file did not load. Check the connection and reload the page. Curated parts still work.
- **Nothing matches**: clear the category filter, check the ID is four hex digits each side, or search the vendor ID alone.
- **Copy does nothing**: the browser blocked clipboard access. Select the udev rule or hardware ID text and copy it by hand.
- **No Connected serial port strip**: connect a port first. Some ports (built-in UARTs, Bluetooth) report no USB IDs.

## Credits

Names come from the [usb.ids repository](http://www.linux-usb.org/usb.ids) (Stephen J. Gowdy and contributors), used under its BSD-3-Clause option.
`
  },
  {
    id: 'session-log',
    toolId: 'session-log',
    category: 'reference',
    title: 'Session Log & Report: Timeline, Notes and Export',
    summary: 'A timeline of what the tools did in this tab, with devices seen, filters, notes and pins, and a Markdown, HTML or JSON report with secrets masked.',
    tags: ['Session Log', 'Audit Report', 'Export', 'Markdown', 'HTML', 'JSON', 'Timeline', 'Notes'],
    readTime: '7 min read',
    content: `
# Session Log and Report

The **Session Log** is the logbook of your bench session: a timeline of what the tools did in this browser tab, the devices you picked, your own notes, and a report you can attach to a ticket. It does the job of an activity log or engagement reporting tool. It is a plain log: entries are not signed or hashed, so it is **not tamper-evident**.

## What you need

- Any modern browser. No hardware or driver is needed to read, annotate or export a log.
- Device entries come from the browser's device choosers (WebUSB, WebHID, Web Serial, Web Bluetooth), so they need a browser that has them, such as Chrome or Edge on a desktop.

## What gets recorded

| Level | What it is |
| :--- | :--- |
| \`device\` | A USB, HID, serial or Bluetooth device you chose, with VID:PID and name where the browser gives them, and USB/HID unplug events |
| \`action\` | \`Confirmed: ...\` or \`Declined: ...\` for actions that ask first |
| \`error\` | Errors shown by tools |
| \`info\`, \`ok\`, \`warn\` | Lines the tools log, "Opened ..." lines, and your own notes (tool \`Note\`) |

Only what a tool chooses to log appears here. It is not a capture of every flash write or bus transaction.

## Write notes as you work

1. Open **Session Log & Report**. With nothing logged yet the lamp reads **Log empty**.

![Empty log with Load example and a first-note box](/wiki/shots/session-log-start.png)

2. Type a note and press Enter. It joins the timeline under the tool name \`Note\` and the lamp reads **Recording**. Add later ones in the box under the timeline.

![Two typed notes on the timeline](/wiki/shots/session-log-first-note.png)

## Look around with the example

1. Press **Load example**. A made-up session appears with a **Simulated data** banner and the lamp reads **SAMPLE**. It is kept apart from your own log. **Exit example** takes you back.

![Example session with summary strip, devices, timeline and details pane](/wiki/shots/session-log-example.png)

The strip at the top gives duration, entries, tools, devices, errors and warnings. **Devices seen** shows each device with its first and last time and whether it was unplugged.

## Read, annotate and pin an entry

1. Click an entry. The details pane shows the full time, tool, level, device fields and text.

![Selected error entry with its note](/wiki/shots/session-log-details.png)

2. Type under **Note on this entry**, and press **Pin** to mark it. **Pinned / noted only** then lists just those. **Copy line** copies one entry as shown.

![Pinned and annotated entries only](/wiki/shots/session-log-pinned.png)

## Find what happened

1. Press level buttons to hide levels. A struck-through button is hidden.

![Info, ok and device levels hidden](/wiki/shots/session-log-filter-level.png)

2. Type in the search box. It matches entry text, notes and tool names.

![Search for mqtt](/wiki/shots/session-log-search.png)

3. Choose a time range. **Last N min of log** counts back from the newest entry, so it also works on an old file. For any other span, select an entry and press **From here**, then another and press **Up to here**.

![Last five minutes of the log](/wiki/shots/session-log-time-range.png)

4. Click a tool under **Tools used** (or use the tool list above the timeline) to see one tool. Click it again to clear.

![One tool selected and a device entry open](/wiki/shots/session-log-device-tool.png)

## Build a report

1. Press **Build report**. The preview is exactly what you will download or copy.

![Report builder with a Markdown preview](/wiki/shots/session-log-report.png)

2. Give it a title and tick the sections you want. Write **Session notes** in the timeline's right pane first if you want them included. By default the report holds the entries that match your filters; tick **Include entries hidden by filters** for everything.

![Custom title and chosen sections](/wiki/shots/session-log-report-sections.png)

3. Pick **HTML** for a self-contained page that opens anywhere and prints from the browser.

![HTML report preview](/wiki/shots/session-log-report-html.png)

4. Pick **JSON** to keep a copy this tool can open again, then press **Download**.

![JSON report preview](/wiki/shots/session-log-report-json.png)

## Open a log someone sent

1. Press **Open JSON log** and choose the file. It is shown read-only, and your own log keeps recording; the status bar counts new entries. **Back to this session** returns.

![An exported log opened read-only](/wiki/shots/session-log-open-log.png)

2. A file that is not a session log, or is cut off, is refused with a message and nothing changes.

![Error message for a damaged file](/wiki/shots/session-log-open-error.png)

## Clear the log

**Clear log** empties the timeline and session notes after a confirmation. Download a report first: there is no undo.

## Secrets and privacy

The screen and every export mask text that looks like a secret: Bearer and Basic credentials, \`password=\`, \`token=\`, \`secret=\`, \`api_key=\` and \`psk=\` style values (also prefixed, such as \`wifi_password\`), Wi-Fi QR and \`AT+CWJAP\` passwords, passwords inside URLs, JWTs, private key blocks, common service token prefixes, and long hex or base64 strings (which includes file hashes). The copy kept for page reloads is masked the same way, so after a reload the original text is gone.

- **Also mask MAC addresses and SSIDs** is off by default; turn it on for wireless work.
- **Include unredacted text** (off by default) shows and exports the text as logged, for entries made since the page loaded.
- Note boxes show what you typed, so that you can edit it. Reports mask it.
- Matching is by pattern. An unusual secret, or a password written in a plain sentence, can get through. Read the preview before you send anything.

## Panels and controls

| Control | Purpose |
| :--- | :--- |
| **Timeline / Report** | Switch between reading the log and building a report |
| **Load example / Exit example** | Made-up session, separate from yours |
| **Open JSON log** | View an exported log |
| **Clear log** | Empty your log (asks first) |
| **Oldest first / Newest first** | Sort order |
| Status lamp | Log empty, Recording, SAMPLE, Read-only file, or Not saved |

On a narrow window the panes stack.

![Narrow window](/wiki/shots/session-log-narrow.png)

## Limits

- The log lives in this tab's session storage: it survives a reload and is lost when the tab closes.
- The newest 2,000 entries are kept, and very long lines are cut at 2,000 characters.
- The same line from the same tool within 2 seconds becomes one entry with a count.
- Serial ports often report no product name, and built-in ports report no VID:PID.

## Troubleshooting

- **The log is empty after reopening the site:** closing the tab discards it. Download reports you want to keep.
- **No device listed:** a device is noted when you pick it in the browser's chooser, not when a port that was already permitted is reused.
- **Lamp reads Not saved:** browser storage is full or blocked. Download the log before reloading.
- **A value shows as [REDACTED]:** see Secrets and privacy above.
- **Copy failed:** the browser blocked clipboard access; use Download instead.

## For developers

[\`sessionLog.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/sessionLog.js) records and masks, [\`sessionReport.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/sessionReport.js) filters and builds reports.
`
  }
];
