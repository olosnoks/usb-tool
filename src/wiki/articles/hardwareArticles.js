/**
 * Hardware Programmers & Power Delivery Wiki Articles — Exhaustive Technical Engineering Manual
 * Covering CH341A, CMSIS-DAP, JTAG, AVR ISP, and USB-PD Power Delivery
 * Sourced directly from upstream project specifications (flashrom, ARM ADIv5, IEEE 1149.1, AVR910, USB-IF PD 3.0) and driver implementations.
 */

export const HARDWARE_ARTICLES = [
  {
    id: 'programmers',
    toolId: 'programmers',
    category: 'programmers',
    title: 'Hardware Programmers Suite: CH341A, CMSIS-DAP, JTAG and AVR ISP',
    summary: 'Overview of the four programmers (SPI flash and EEPROM, ARM SWD debugging, JTAG, AVR ISP), what each needs, and links to their articles.',
    tags: ['CH341A', 'BIOS', 'SPI Flash', 'CMSIS-DAP', 'SWD', 'JTAG', 'AVR ISP', 'EEPROM', 'Unbrick', 'flashrom'],
    readTime: '2 min read',
    content: `
# Hardware Programmers Suite

One window, four programmers. The strip of tabs at the top switches between them; each has its own screen and its own article.

| Tab | What it does | Hardware | Article |
| :--- | :--- | :--- | :--- |
| **CH341A flash** | Read, erase, write and verify 25-series SPI flash (BIOS, routers) and 24-series I2C EEPROMs | CH341A programmer (WebUSB) | [CH341A programmer](?article=ch341a) |
| **CMSIS-DAP** | ARM Cortex-M debugging and flash programming over SWD | CMSIS-DAP probe (WebUSB or WebHID) | [CMSIS-DAP debugger](?article=cmsis-dap) |
| **JTAG / SVF** | Chain scan, SVF playback and boundary scan | CMSIS-DAP probe with JTAG | [JTAG workbench](?article=jtag-programmer) |
| **AVR ISP** | Fuses, flash, EEPROM and bootloaders of 8-bit AVRs | Arduino running ArduinoISP, or an STK500v1 programmer (Web Serial) | [AVR ISP](?article=avr-isp) |

Switching tabs closes the programmer you leave, so save anything you want to keep first.

## What all four need

- Chrome or Edge on a desktop (WebUSB, WebHID and Web Serial are not in Firefox or Safari).
- A page served over HTTPS or from localhost.
- On Windows, a WinUSB driver (Zadig) for the CH341A.
- A check of the target's supply voltage before you connect anything to it.
`
  },
  {
    id: 'jtag-programmer',
    toolId: 'jtag-programmer',
    category: 'programmers',
    title: 'JTAG Programmer: scan chain, SVF player and boundary scan',
    summary: 'How to read a JTAG chain, check and play SVF files with TDO verification, sample or drive pins with a BSDL file and shift registers by hand, using a CMSIS-DAP probe.',
    tags: ['JTAG', 'SVF', 'boundary scan', 'IDCODE', 'BSDL', 'TAP', 'CMSIS-DAP', 'CPLD', 'FPGA'],
    readTime: '8 min read',
    content: `
# JTAG Programmer

A browser version of a **JTAG chain tool** (the job UrJTAG, OpenOCD's \`svf\` command or a vendor programmer does): read the scan chain, play an SVF file with TDO checking, sample or drive pins through boundary scan, and shift raw registers. It is the **JTAG / SVF Player** tab of the Hardware Programmers Suite.

## What you need

- A **CMSIS-DAP probe that supports JTAG** (DAPLink, Raspberry Pi Debug Probe, LPC-Link2 or similar). SWD-only probes are refused at connect. FTDI (FT232H/FT2232), USB-Blaster, Platform Cable, J-Link and ST-Link adapters are **not** supported.
- **Chrome or Edge** on a desktop (WebUSB, or WebHID for CMSIS-DAP v1 probes).
- Drivers: none on macOS. On Windows a v2 probe normally binds WinUSB by itself; if **Connect probe** fails, try **HID probe**. On Linux add a udev rule for your probe's vendor ID.
- A powered target with **TCK, TMS, TDI, TDO and GND** wired to the probe, at a logic level the probe can drive.

Without hardware, **Sample device** shows a made-up two-device chain, BSDL part and SVF script, and file checking works on your own files.

## The window

![The JTAG programmer with no probe connected](/wiki/shots/programmers-jtag-start.png)

- **Adapter card**: probe name, firmware, link, packet size, TCK and the probe's pin levels.
- **Chain diagram**: TDI, one box per device, TDO, with IDCODE, version, part number, manufacturer code and IR length.
- **TAP strip**: all 16 states with the current one lit. With a probe connected, click an underlined state (Reset, Idle, Pause-DR, Pause-IR) to move there.
- **Tabs**: SVF player, Boundary scan, Shift register, Log.

## Look around with the sample device

1. Press **Sample device**. The lamp reads SAMPLE, a notice stays on screen and every hardware action is disabled.

![Sample chain drawn from TDI to TDO](/wiki/shots/programmers-jtag-sample.png)

2. Scroll to **SVF player** to see the sample script as a numbered listing with its statement and check counts.

![Sample SVF listing and file information](/wiki/shots/programmers-jtag-svf-ready.png)

Press **Exit sample** before connecting a real probe.

## Connect and scan a chain

1. Wire the target and power it. Plug in the probe.
![The empty window, ready for a probe](/wiki/shots/programmers-jtag-start.png)

2. Pick a **TCK** frequency (1 MHz by default; lower it for long wires).

![TCK set to 100 kHz in the toolbar](/wiki/shots/programmers-jtag-clock.png)

3. Press **Connect probe** (or **HID probe**) and choose the device in the browser prompt. The adapter card fills in and the lamp turns green.
4. Press **Scan chain**. The TAPs are reset and every IDCODE is read. Devices are numbered from the **TDO end** (#0), and the diagram draws TDI on the left. A device with no IDCODE shows as a BYPASS box.

![A scanned chain, shown here with the sample data](/wiki/shots/programmers-jtag-sample.png)

5. **Read pins** shows the levels on TCK, TMS, TDI, TDO, nTRST and nRESET in the adapter card.

![Pin levels in the adapter card, sample data](/wiki/shots/programmers-jtag-sample.png)

Only a few IDCODEs are named (Xilinx XC6SLX9, XC7A35T, XC7A100T; Altera EP4CE6/10; STM32F1 and F405/407 boundary TAPs; ARM JTAG-DP; ESP32). Others show their manufacturer and part number, with IR length "?" until you take it from the BSDL file.

## Check and play an SVF file

1. In **SVF player** press **Open .svf** (or **Load example**). The script is checked at once, without any hardware: statement, scan, bit and TDO-check counts appear with **Syntax OK**.

![An opened SVF file with its information line](/wiki/shots/programmers-jtag-open.png)

2. If something is wrong, the message names the line and the listing marks it.

![A syntax error reported with its line number](/wiki/shots/programmers-jtag-syntax-error.png)

3. Press **Edit** to correct the text; the check re-runs as you type. **Show listing** returns to the table.

![Editing the script text](/wiki/shots/programmers-jtag-edit.png)

4. Leave **Stop on first mismatch** ticked unless you want every failing check listed.

![Stop on first mismatch unticked](/wiki/shots/programmers-jtag-stop-option.png)

5. Connect and scan, then press **Run SVF** and confirm. The bar shows the statement and line being played; **Stop** halts between statements.

![The Run SVF control beside the listing (disabled here because this is the sample device)](/wiki/shots/programmers-jtag-svf-ready.png)

6. Read the result. A pass reports the checks matched. A failure lists line, scan type, first bad bit, expected, got and mask, and marks the line. The report only appears after a run on real hardware, so it has no screenshot.

## Sample or drive pins (boundary scan)

1. Open the **Boundary scan** tab after scanning.

![Boundary scan tab with the sample BSDL part](/wiki/shots/programmers-jtag-boundary.png)

2. Click the device in the chain diagram (or choose it under **Device**).

![The device selected for boundary scan, sample chain](/wiki/shots/programmers-jtag-boundary.png)

3. Press **Load BSDL file** and pick the vendor's file. It fills the SAMPLE opcode, the boundary length and that device's IR length. Once the chain is scanned, check that it says **IDCODE matches the BSDL**.

![A BSDL file loaded: the button shows the part and the opcode and cell count are filled in](/wiki/shots/programmers-jtag-bsdl.png)

4. Enter the IR length of every other device in **IR lengths (TDO first)**.
5. Press **Sample boundary**. Ports are listed with their package pin, input level and output state. Tick **Live** to repeat.
6. To drive a pin, press **0** or **1** under **Drive (EXTEST)** and confirm. **Reset TAP** releases the pins.

![Pins by name with input, output and EXTEST drive columns](/wiki/shots/programmers-jtag-boundary.png)

## Shift a register by hand

1. Open **Shift register**.

![Shift register tab](/wiki/shots/programmers-jtag-shift.png)

2. Choose **IR** or **DR**, give the number of bits for the **whole chain** and the TDI value in hex (the last digit is shifted first).

![Bit count and TDI value typed in (10 bits, 3FF)](/wiki/shots/programmers-jtag-shift-values.png)

3. Press **Shift**. Each scan is added to the table with the TDO that came back. IR shifts ask for confirmation, because some instructions act on the chip at once.

![The scan history table; it stays empty without a probe](/wiki/shots/programmers-jtag-shift.png)

## Log

Connect, scan, clock and playback messages are listed in the **Log** tab and in the app's session log.

![The log tab](/wiki/shots/programmers-jtag-log.png)

In a narrow window the adapter, chain and states stack.

![Narrow layout with the sample device](/wiki/shots/programmers-jtag-narrow.png)

## SVF commands understood

\`SIR\`, \`SDR\`, \`HIR\`, \`HDR\`, \`TIR\`, \`TDR\`, \`ENDIR\`, \`ENDDR\`, \`STATE\`, \`RUNTEST\`, \`FREQUENCY\` (capped at 10 MHz), \`TRST\`. \`PIO\` and \`PIOMAP\` are rejected. Comments start with \`!\` or \`//\`.

## Limits

- No XSVF, no direct \`.bit\`, \`.jed\` or \`.pof\` programming: export SVF from the vendor tool.
- No ARM debugging over JTAG; use the CMSIS-DAP Debugger tab (SWD).
- USB round trips make TDO-checked scans slow. Large FPGA bitstreams can take a long time, and very large files are slow to check and cannot be edited here.
- The browser cannot switch target power or sense its voltage.
- Stopping a programming script part way can leave a device half programmed.

## Troubleshooting

- **"does not support JTAG (SWD only)"**: the probe or its firmware has no JTAG. Use another probe.
- **"TDO is stuck low"**: check the TDO wire, ground and target power.
- **"No devices answered: TDO reads all ones"**: check TDO, that JTAG is enabled on the target, and that no pin is reassigned by firmware.
- **IDCODEs change between scans**: lower TCK and shorten the wires.
- **TDO mismatch on the IDCODE check**: the file is for another part, the chain position is wrong (HIR/HDR/TIR/TDR), or the version nibble needs masking.
- **Probe unplugged**: the lamp reads Offline; plug it in and connect again.
`
  },
  {
    id: 'ch341a',
    toolId: 'ch341a',
    category: 'programmers',
    title: 'CH341A Programmer: SPI flash and I2C EEPROM, step by step',
    summary: 'Back up, write, verify, compare and patch 25-series SPI flash and 24Cxx EEPROMs with a CH341A over WebUSB, with a hex editor and status-register view.',
    tags: ['CH341A', 'BIOS', 'SPI Flash', 'EEPROM', '24Cxx', '25xx', 'Winbond', 'flashrom', 'NeoProgrammer', 'Hex editor', 'WebUSB', 'Unbrick'],
    readTime: '8 min read',
    content: `
# CH341A Programmer

The **CH341A Programmer** reads and writes small memory chips through the cheap WCH CH341A USB programmer. It stands in for desktop chip-programmer applications such as NeoProgrammer, AsProgrammer or flashrom: identify the chip, read a backup, erase, write, verify, and inspect or patch the image in a hex editor. It handles **25-series SPI NOR flash** (PC BIOS, routers, GPUs, IoT boards) and **24-series I2C EEPROMs**.

![The programmer with nothing connected](/wiki/shots/programmers-ch341a-start.png)

---

## What you need

| Item | Detail |
| :--- | :--- |
| Programmer | CH341A in programmer mode, USB ID \`1A86:5512\`, jumper on the SPI/I2C position. The serial-mode ID \`1A86:7523\` is not used. |
| Chip access | The ZIF socket, or a SOIC-8 test clip for a soldered chip. A 1.8 V adapter for 1.8 V chips. |
| Browser | Chrome or Edge on a desktop (WebUSB), over HTTPS or localhost. |
| Driver | Windows: WinUSB bound to the programmer with Zadig. Linux: permission for the USB device (udev rule). macOS: none. |

> **Check the voltage first.** Many low-cost black CH341A boards drive the data lines at 5 V even with the power jumper on 3.3 V, because pin 28 (V3) of the CH341A is tied to 5 V. Measure it; if it reads about 5 V, modify the board or use a 3.3 V level adapter before touching a 3.3 V chip.

Nothing needs hardware to try: **Load sample** fills the tool with an invented 64 KB chip and keeps a "Simulated data" notice on screen. The lamp reads SAMPLE and every hardware key is off.

![The sample chip: identification strip, hex editor and status register](/wiki/shots/programmers-ch341a-sample.png)

---

## How to read a backup

1. Unplug the board that holds the chip. Seat the chip (or clip) with pin 1, the dot, matched to pin 1 of the socket, then plug the programmer into USB.

![The empty buffer says what to plug in or load](/wiki/shots/programmers-ch341a-start.png)

2. Press **Connect CH341A** and choose the device. The tool reads the JEDEC ID and status registers, and the strip under the keys shows maker, part, size, JEDEC ID and supply voltage. **Detect** repeats this. The picture shows the same strip with the sample chip.

![Chip identification strip](/wiki/shots/programmers-ch341a-sample.png)

3. Press **Read**. Leave **Start** and **Length** empty for the whole chip, or type a range such as \`0\` and \`64K\`. A progress bar runs and **Cancel** stops it. The buffer opens in the hex editor.

![The buffer in the hex editor with its chip map](/wiki/shots/programmers-ch341a-sample.png)

4. Open the **Checksums** tab and note the CRC-32 or SHA-256. Press **Save report** to keep them in a text file.

![Checksums of the buffer](/wiki/shots/programmers-ch341a-checksums.png)

5. Press **Save .bin**. Read a second time and compare the two (next section but one) before you trust a clip connection.

![Save .bin sits next to Open file](/wiki/shots/programmers-ch341a-checksums.png)

---

## How to write an image

1. Press **Open file** and choose a \`.bin\` or \`.rom\` (used as raw bytes) or an Intel HEX file (\`.hex\`, \`.ihx\`, \`.eep\`). HEX is converted to binary with every record at its own address and \`FF\` in the gaps; a bad line is reported by number and nothing is loaded.

![An Intel HEX file converted into the buffer](/wiki/shots/programmers-ch341a-open-hex.png)

2. Look at the **Status register** tab. If blocks are write-protected, press **Unprotect** (it clears BP, TB and SEC and reads them back). Writes and erases into protected blocks are ignored by the chip.

![Status registers and protection bits](/wiki/shots/programmers-ch341a-status.png)

3. Press **Write** and confirm. **Start** sets the chip address the buffer goes to; **Length** writes only the first part of the buffer. Sectors that already match are skipped, sectors that need a 0 to 1 change are erased (a whole 64 KB block at once when many of its sectors need it), only changed pages are programmed, and each sector is read back.

![Start and Length choose where the buffer goes](/wiki/shots/programmers-ch341a-open-hex.png)

4. Press **Verify** for an independent read and compare. A mismatch is listed in the **Compare** tab and marked red in the hex view.

![Differences listed by address range](/wiki/shots/programmers-ch341a-compare.png)

---

## How to compare two images

1. Read the chip, or open the image you want to check.

![An image in the buffer](/wiki/shots/programmers-ch341a-open-hex.png)

2. Open **Compare** and press **File vs buffer** (or **File vs chip**, which reads the same number of bytes from the chip and leaves the buffer alone).

![Compare tab with the sample backup](/wiki/shots/programmers-ch341a-compare.png)

3. Click a **From** address to jump to that range. The map above the hex view shows where the differences are.

![A differing range selected in the hex editor](/wiki/shots/programmers-ch341a-compare.png)

---

## How to find and patch bytes

1. Type in the find box, choose **Text** or **Hex** (for example \`55 AA\`), and press **Find next**. The search wraps round. **Go** jumps to a hex offset, and clicking the map jumps to that region.

![Finding a string in the image](/wiki/shots/programmers-ch341a-find.png)

2. Click a byte and type two hex digits to replace it; the cursor moves on. Edited bytes turn amber. **Fill** sets a whole range to one value. **Undo** takes back one edit or fill at a time. The tool asks before it throws away unsaved edits or an unsaved chip read (on Read, Open file or Load sample).

![A patched configuration value shown as edited](/wiki/shots/programmers-ch341a-edit.png)

3. **Save .bin** to keep the patched image, then **Write** it.

![Save the patched image](/wiki/shots/programmers-ch341a-edit.png)

---

## How to erase and blank-check

1. Save a backup first (see above).

![Save the buffer before erasing](/wiki/shots/programmers-ch341a-checksums.png)

2. Press **Erase** and confirm. This erases the whole chip whatever the range fields say, can take a few minutes and cannot be cancelled.

![The Erase key and the protection state](/wiki/shots/programmers-ch341a-status.png)

3. Press **Blank check**. It reports either that every byte in the range is \`FF\`, or the first address that is not.

![The operation keys](/wiki/shots/programmers-ch341a-sample.png)

---

## How to use a 24Cxx EEPROM

1. Put the EEPROM in the 8-pin socket on the I2C side and switch to **I2C 24Cxx**.

![I2C mode with type and address](/wiki/shots/programmers-ch341a-i2c.png)

2. Choose the **Type** and the device **Address** (\`50\` by default). There is no ID to detect; a missing chip reads as all \`FF\`.

![Choosing the EEPROM type](/wiki/shots/programmers-ch341a-i2c.png)

3. **Read**, **Write**, **Verify**, **Blank check** and **Erase** (fills with \`FF\`) work as for flash. Range fields do not apply; a buffer longer than the EEPROM is cut to its size, and the confirmation says so. The **Log** tab records each operation.

![Operation log](/wiki/shots/programmers-ch341a-log.png)

---

## Panels and controls

| Control | What it does |
| :--- | :--- |
| Load sample / Exit sample | Invented chip for exploring without hardware. |
| Connect CH341A / Disconnect | Claims or releases the programmer. |
| Detect, Read, Erase, Blank check, Write, Verify | Chip operations. The lit key is the suggested next step. |
| Open file, Save .bin | Buffer to and from disk. |
| SPI 25xx / I2C 24Cxx | Which kind of chip the keys act on. |
| Start, Length | SPI range for Read, Blank check, Write and Verify. Decimal, \`0x\` hex, or \`K\`/\`M\`. |
| Chip map | 96 cells over the buffer: data, blank, differs. |
| Status register | SR1 to SR3 bit by bit, **Read status**, **Unprotect**, **Write SR1**. |
| Compare | Difference ranges against a file or the chip. |
| Checksums | CRC-32, SUM-16, MD5, SHA-1, SHA-256, blank share, **Save report**. |
| Log | Timestamped record, also copied to the session log. |

Below the keys the progress bar and result line report what happened. The narrow layout stacks the panels:

![The programmer in a narrow window](/wiki/shots/programmers-ch341a-narrow.png)

---

## Limits

- No SPI NAND, Microwire (93Cxx), 25xx/95xxx SPI EEPROM or DataFlash.
- The browser cannot set the CH341A voltage or SPI clock, or measure either.
- About 40 chips are in the built-in database. Others are used with the size from their SFDP table or ID byte, with 256-byte pages and 4 KB sectors; their voltage shows as unknown.
- Chips that program only byte by byte or with AAI (some SST25 parts) fail the write verify.
- Writes use 256-byte page programming and 4 KB or 64 KB erase. Parts above 16 MB use 4-byte address commands.
- Cancel stops between transfers. A cancelled write leaves the chip partly written; run it again.
- The hex view pages 2 KB at a time.

## Troubleshooting

| Symptom | What to check |
| :--- | :--- |
| "No SPI flash answered (ID FF FF FF / 00 00 00)" | Clip contact, pin 1, the jumper, supply voltage. In circuit, the board may be holding the bus: remove its power and try lifting the chip's VCC. |
| Device not listed in the chooser | The jumper is in serial mode (\`1A86:7523\`), or on Windows WinUSB is not bound. |
| "Connection failed ... claim interface" | Another program (or tab) holds the programmer. |
| Verify failed during a write | Protection bits set, WP# held low, or a poor contact. |
| Two reads differ | Poor clip contact or the board drawing power. Fix that before writing anything. |
| "The programmer was unplugged" | Reconnect. The buffer is still there. |

## References

- [flashrom](https://flashrom.org), whose \`ch341a_spi\` packet layout the driver follows (GPL-2.0).
- JEDEC JESD216 (SFDP) and the 25-series datasheets of the chip in hand.
`
  },
  {
    id: 'avr-isp',
    toolId: 'avr-isp',
    category: 'programmers',
    title: 'AVR ISP programmer: flash, EEPROM, fuses, lock bits and bootloaders',
    summary: 'Step-by-step use of the AVR programmer: choose the MCU, open HEX files, read, write and verify, edit fuse bits without bricking a chip, and upload through an Arduino bootloader.',
    tags: ['AVR', 'AVR ISP', 'ArduinoISP', 'STK500', 'avrdude', 'Fuses', 'Lock bits', 'EEPROM', 'Bootloader', 'ATmega328P', 'ATtiny85'],
    readTime: '7 min read',
    content: `
The AVR ISP tool is a programmer front end for 8-bit AVR microcontrollers (ATmega and ATtiny), in the role that AVRDUDESS and avrdude play on a desktop. It lives in the **AVR ISP** tab of the Hardware Programmers window. It does not run avrdude; it speaks STK500v1 over Web Serial itself.

It has two programmers:

- **Arduino as ISP / STK500v1**: an Arduino running the ArduinoISP sketch (or another STK500v1 programmer) drives the target over SPI.
- **Arduino bootloader over serial**: uploads a sketch to an Arduino that already has a bootloader. No extra programmer.

### What you need

- A Chromium-based desktop browser (Chrome, Edge, Opera) with Web Serial, on https or localhost.
- For ISP: an Arduino with **ArduinoISP** loaded (Arduino IDE: File, Examples, ArduinoISP), the serial driver for its USB chip (CH340, FTDI or built in), and six wires.
- A powered target with a running clock. A chip set for an external crystal needs that crystal.

| Programmer Arduino | Target (6-pin ISP header) |
| --- | --- |
| 10 | 5 RESET |
| 11 | 4 MOSI |
| 12 | 1 MISO |
| 13 | 3 SCK |
| 5V or 3V3 | 2 VCC |
| GND | 6 GND |

### Look around without hardware

1. Open the tab. With nothing connected the fuse pane says what to wire up.

![The tool with nothing connected](/wiki/shots/programmers-avr-isp-start.png)

2. Click **Sample MCU**. A made-up ATmega328P with the Arduino default fuses and two invented files fills the panes. The lamp reads SAMPLE, a banner stays visible and every hardware button is disabled.

![Sample MCU loaded](/wiki/shots/programmers-avr-isp-sample.png)

### Choose the chip and open a file

1. Leave **MCU** on "Auto: use the signature", or pick the part you expect. Picking one shows its memory sizes before anything is connected. If the chip later answers with a different signature, the lamp turns red and writing is blocked.

![MCU selected by hand](/wiki/shots/programmers-avr-isp-mcu.png)

2. Click **Open** in the Flash row and choose a \`.hex\` or \`.bin\` file. The row shows its size, start address and how much of the chip it uses, and the **Buffer** tab shows the bytes. A raw \`.bin\` is placed at address 0.

![A HEX file in the flash row and the buffer](/wiki/shots/programmers-avr-isp-open-file.png)

3. A broken Intel HEX file is refused with the line number (bad character, wrong length, bad checksum or a missing end record).

![A file with a bad checksum](/wiki/shots/programmers-avr-isp-bad-file.png)

### Read, write and verify flash and EEPROM

1. Click **Connect programmer** and pick the Arduino's port. The tool waits two seconds for the reset, syncs at 19200 baud and reads the signature and fuses. **Read chip** repeats this.
2. **Read** saves the whole memory as Intel HEX (or \`.bin\` if you untick **Save reads as Intel HEX**) and keeps it in the Buffer tab.
3. **Program!** (or **Write** in the Flash row) asks for confirmation, erases the chip, writes page by page and reads every page back.
4. **Verify** compares the chip with the open file and names the first differing address.
5. For EEPROM, open a \`.eep\`, \`.hex\` or \`.bin\` file in the EEPROM row, then **Write** (only differing bytes are written, then read back) or **Verify**.
6. A chip erase also wipes the EEPROM unless the EESAVE fuse is programmed. The confirmation says which applies; tick **Keep EEPROM across an erase** to save and restore it.

These steps need a real programmer, so they are not pictured in the connected state.

### Edit fuses safely

A ticked box means the bit is **programmed**, which is 0 in the byte.

1. Each byte has its hex value, its binary value, what the chip holds and one row per bit with its meaning.

![Fuse and lock bit panel](/wiki/shots/programmers-avr-isp-fuses.png)

2. Use **Set clock** to choose a clock source without working out CKSEL. Changed bits are highlighted and the change is described.

![Changing the clock source](/wiki/shots/programmers-avr-isp-fuse-clock.png)

3. A red warning appears before any write that can brick the chip: SPIEN unprogrammed, RSTDISBL or DWEN programmed, or a clock source that needs a crystal or signal you might not have. **Write fuses** repeats the warning in a confirmation, then reads the values back.

![Warning for a fuse value that disables ISP](/wiki/shots/programmers-avr-isp-fuse-danger.png)

4. **Revert edits** returns to what the chip holds. **Arduino defaults** fills in the known defaults for that chip.

### Set lock bits

1. Tick LB1 and LB2 to block further programming and read-back, then click **Write lock bits** and confirm. Lock bits can only be set this way; only a chip erase clears them, together with the flash.

![Lock bits selected](/wiki/shots/programmers-avr-isp-lock.png)

### Do the same from a terminal

1. Open **Command line**. It lists the avrdude commands for your MCU, files and fuse values, each with a **Copy** button. Replace \`<port>\` with your port.

![Equivalent avrdude commands](/wiki/shots/programmers-avr-isp-commands.png)

2. **Log** lists every step, warning and error of this session.

![The log](/wiki/shots/programmers-avr-isp-log.png)

### Burn a bootloader

1. Connect the programmer and open the bootloader \`.hex\` in the Flash row, for example \`optiboot_atmega328.hex\` from the Arduino IDE. None is built in.
2. Click **Burn as bootloader**. It erases the chip, writes the chip's default fuses, writes and verifies the file, then sets the lock byte. It is disabled for chips whose Arduino defaults are not known. The default low fuse of the ATmega328P expects a crystal.

### Upload a sketch through the bootloader

1. Choose **Arduino bootloader over serial** as the programmer, pick the board and baud rate, and open the sketch \`.hex\`.

![Bootloader upload with a sketch open](/wiki/shots/programmers-avr-isp-bootloader.png)

2. Click **Upload sketch** and pick the board's port. The board is reset with DTR; pages are written and read back. Fuses and the chip erase command are never sent.

### Narrow windows

The panes stack in a narrow window.

![Narrow layout](/wiki/shots/programmers-avr-isp-narrow.png)

### Panels and controls

| Control | What it does |
| --- | --- |
| Programmer (-c) | ISP through STK500v1, or serial bootloader upload |
| MCU (-p) | Expected chip, or auto |
| Signature lamp | Detected, Match, Mismatch, Not in chip list, Sample |
| Flash and EEPROM rows | Open, unload, Read, Write, Verify |
| Chip erase | Clears flash and lock bits, and EEPROM unless EESAVE |
| Fuse pane | Hex, per-bit boxes, clock presets, warnings |
| Buffer, Command line, Log | File or read-back bytes, avrdude equivalents, history |
| Footer | Protocol, programmer version and progress |

### Limits

- Only STK500v1 serial programmers. USBasp, USBtiny, AVRISP mkII, high-voltage programming, UPDI, TPI and debugWIRE are not supported.
- ISP at 19200 baud is slow; EEPROM is transferred one byte at a time.
- Bit names are complete for ATmega48/88/168/328, ATmega2560, ATmega32U4, ATtiny13A, ATtiny24/44/84 and ATtiny25/45/85. Other chips show only the guard, EESAVE and lock bits by name.
- Chips outside the built-in list cannot be programmed.
- Bootloader upload covers Uno, Nano and Pro Mini. Mega 2560 (STK500v2) and Leonardo or Micro (AVR109) are not supported.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| No reply from the programmer | ArduinoISP loaded, right port, no other program using it; 10 uF capacitor from RESET to GND on the programmer |
| Signature 000000 or FFFFFF | Wiring, target power, target clock |
| Chip stopped answering after a fuse write | External clock selected: fit the crystal or feed a clock into XTAL1. SPIEN or RSTDISBL changed: needs a high-voltage programmer |
| Verify fails | Shorter wires, stable power, erase and write again |
| Bootloader upload times out | Board and baud rate (old Nano bootloaders use 57600) |
| Programmer unplugged | The lamp goes offline; reconnect the cable and click Connect programmer |
`
  },
  {
    id: 'usb-pd',
    toolId: 'usb-pd',
    category: 'programmers',
    title: 'PD Trigger (STUSB4500): voltages, meter log, PD decoder and NVM',
    summary: 'Step-by-step use of the USB-C Power Delivery trigger: connect through a Bus Pirate, request 5-20 V, log an INA219/INA226, decode PD messages and edit the power-up PDOs.',
    tags: ['USB-PD', 'Power Delivery', 'STUSB4500', 'Bus Pirate', 'USB-C', 'Voltage Trigger', 'Power Supply', 'NVM', 'INA219', 'INA226', 'PDO', 'e-marker'],
    readTime: '10 min read',
    content: `
# PD Trigger (STUSB4500)

The **PD Trigger** works like a small bench supply front panel for a USB-C charger. It drives an **STMicroelectronics STUSB4500** sink controller (for example the SparkFun Power Delivery Board) over I2C through a **Bus Pirate v3/v4**. The charger does the regulating; the tool tells the sink board which voltage to ask for. It stands in for a PD trigger meter and ST's NVM programming utility. It is not a CC-line protocol analyser.

---

## What you need

| Item | Detail |
| :--- | :--- |
| Sink board | STUSB4500 at I2C address \`0x28\` (chip ID \`0x21\` or \`0x25\`). Other trigger chips (CH224K, IP2721, FUSB302) are not supported. |
| Adapter | Bus Pirate v3 or v4 with binary mode, opened at 115200 baud. |
| Charger and cable | A USB-C Power Delivery charger that offers the voltages you want. |
| Browser | Chrome or Edge on a desktop (Web Serial). |
| Driver | The Bus Pirate's USB-serial driver (FTDI on v3), if your system does not already have it. |
| Optional meter | INA219 or INA226 breakout, for measured voltage and current. |

Nothing needs hardware to try: **Sample device** fills the panel with invented, static values and keeps a "Simulated data" notice on screen. While it is on, the lamp reads SAMPLE and every control that would talk to hardware is off.

---

## How to connect

1. Open the tool. The lamp reads **No adapter** and the displays show dashes.

![The PD Trigger with nothing connected](/wiki/shots/usb-pd-start.png)

2. Open the **Wiring** tab and wire Bus Pirate MOSI to SDA, CLK to SCL, GND to GND and Vpu to the board's 3.3 V. The Bus Pirate supplies stay off; the board is powered by the charger.

![Wiring tab with the board and meter pinouts](/wiki/shots/usb-pd-wiring.png)

3. Plug the charger into the board and press **Connect**, then choose the Bus Pirate's serial port. The lamp turns to **Source attached** and the panel is read every 1.5 s. To follow along without hardware, press **Sample device** instead.

![The front panel filled by the sample device](/wiki/shots/usb-pd-sample.png)

---

## How to request a voltage

A request changes the board's RAM only. It is lost when the board loses power.

1. Choose an **Output limit**. Keys above it are struck through and typed requests above it are refused. The limit is a guard inside this tool, not a hardware protection.

![Output limit of 12 V locking the 15 V and 20 V keys](/wiki/shots/usb-pd-limit.png)

2. Press a voltage key (**5, 9, 12, 15 or 20 V**) and confirm. For another value, type volts (5-20) and amps (up to 5) under **Set output** and press **Request**. The **M1 / M2 / M3** slot keys copy a sink PDO into those two fields without sending anything.

![Slot M2 copied into the set fields](/wiki/shots/usb-pd-set-fields.png)

3. Check the **Contract & PDOs** tab. **Source PDO taken** is the position in the charger's list that was accepted. If the lamp **Mismatch** lights, the charger could not meet the request and the board stayed at 5 V.

![Sink PDO table and request data object](/wiki/shots/usb-pd-contract.png)

Behind a request the tool keeps PDO1 at 5 V, writes your voltage to PDO2 and sends a PD soft reset. Asking for 5 V drops back to a single PDO.

---

## How to measure and log with an INA219 or INA226

1. Wire the meter in series with the output: VIN+ to the board's output, VIN- to your load, VCC to 3.3 V, and SDA, SCL and GND on the same wires as the board.

![Meter connections on the Wiring tab](/wiki/shots/usb-pd-wiring.png)

2. Connect the board, open **Meter log**, set the sensor (or leave auto-detect), its I2C address (\`0x40\` by default) and the shunt value in milliohms (often 100 on INA219 modules), then press **Add meter**. The three displays now say **measured**. **Export CSV** saves the log; **Reset log** clears the mAh and mWh totals. The picture shows the sample log.

![Meter log with minimum, average, maximum, totals and traces](/wiki/shots/usb-pd-meter-log.png)

Auto-detect recognises an INA219 only if it still holds its power-up configuration. If detection fails, pick the type yourself.

---

## How to decode PD messages

The STUSB4500 does not expose the charger's capability list. This tab decodes hex that you paste from a PD analyser, a log or a datasheet. It works without any hardware.

1. Open **Source capabilities**.

![Empty decoder](/wiki/shots/usb-pd-caps-empty.png)

2. Paste one message per line: 32-bit words (\`0801912C 0002D12C\`), or bytes starting with the 2-byte header. Or press the **Charger capabilities** example. Each PDO is listed with voltage, current, power and flags. With a board connected, fixed 5-20 V rows have a **Request** button.

![Decoded source capabilities including a PPS range](/wiki/shots/usb-pd-caps-loaded.png)

3. Paste a whole exchange. A Request that follows Source_Capabilities is read according to the PDO it points at. The **Request exchange** example shows this.

![Request, Accept and PS_RDY decoded](/wiki/shots/usb-pd-caps-exchange.png)

4. For a cable e-marker, choose **an identity reply** (or press **Cable e-marker**) and paste the Discover Identity reply.

![Cable current rating, maximum voltage and data speed](/wiki/shots/usb-pd-caps-cable.png)

5. If something is wrong, the message gives the line and, where it can, the column.

![Error pointing at a non-hex value](/wiki/shots/usb-pd-caps-error.png)

---

## How to change the power-up voltage (NVM)

The NVM holds what the board asks for each time it powers up.

1. Open **NVM memory**.

![NVM tab before a board is connected](/wiki/shots/usb-pd-nvm-empty.png)

2. Connect the board and press **Read NVM**, then **Backup** to save the 40 bytes as a text file. Do this before any write. (The picture shows the sample image, where those buttons are off.)

![NVM image and power-up PDO editor](/wiki/shots/usb-pd-nvm-read.png)

3. Set how many PDOs are enabled, the PDO2 and PDO3 voltages and each current. Bytes that will change turn red.

![A changed PDO2 current highlighted in the hex image](/wiki/shots/usb-pd-nvm-edit.png)

4. Press **Write NVM** and confirm. The tool writes, reads back and compares every byte, then you power-cycle the board. **Write NVM** is enabled only when the NVM decodes to exactly the PDOs the chip loaded at power-up.

![The Write NVM button under the edited PDOs; it is off for the sample device](/wiki/shots/usb-pd-nvm-edit.png)

5. To check the chip against a saved file without writing, press **Verify file**. Differences are listed as sector:byte. **Restore file** writes a backup back after a confirmation.

![Verify result listing the differing bytes](/wiki/shots/usb-pd-nvm-verify.png)

---

## Panel reference

| Control | Purpose |
| :--- | :--- |
| Status lamp | No adapter, Connecting, Source attached, Connected with no source, Negotiating, Read failed, Adapter unplugged, or SAMPLE |
| Voltage / Current / Power | Measured values with a meter; otherwise the negotiated contract (the line under each number says which) |
| Source / Contract / Mismatch / Meter lamps | State of the last read |
| Read / Disconnect | Read again now, or release the serial port |
| Output keys, Set output, Output limit | Request a fixed voltage |
| Contract & PDOs | Sink PDOs and the request data object |
| Source capabilities | Decoder for pasted messages |
| Meter log | INA219 / INA226 setup, statistics, traces, CSV |
| NVM memory | Read, backup, verify, restore, edit and write |

In a narrow window the panel stacks into one column.

![The tool in a narrow window](/wiki/shots/usb-pd-narrow.png)

---

## Limits

- Fixed voltages from 5 to 20 V only. No PPS, AVS or EPR requests.
- The STUSB4500 has no voltmeter. Without a meter, the current shown is the negotiated maximum, not what your load draws.
- With three sink PDOs enabled and no meter, the tool cannot tell whether PDO2 or PDO3 is active, and shows dashes for voltage.
- A browser cannot listen to the CC line. PD messages have to be captured elsewhere and pasted in.
- The meter is sampled about every 1.5 s, so short current spikes are missed and mAh is an estimate.

## Troubleshooting

| Symptom | What to check |
| :--- | :--- |
| No "BBIO1" reply | Right serial port, no other program holding it, firmware with binary mode |
| No ACK from 0x28 | SDA and SCL not swapped, common ground, Vpu connected, board powered from the charger |
| "not an STUSB4500" | Another device answers at that address |
| Request made but still 5 V | The charger does not offer that voltage; look at the Mismatch lamp |
| Layout not verified | Power-cycle the board, reconnect, and read the NVM before making any request |
| Meter not recognised | Choose INA219 or INA226 by hand and check the address |
| Adapter unplugged | Plug the Bus Pirate back in and press **Connect** |

---

## References

- [USB-IF Power Delivery specification](https://www.usb.org/usb-charger-pd)
- [STUSB4500 product page](https://www.st.com/en/interfaces-and-transceivers/stusb4500.html)
- [Bus Pirate](https://buspirate.com)
- Driver source: \`src/utils/usbPdDriver.js\`, \`src/utils/usbPdMeter.js\`, \`src/utils/usbPdMessages.js\`
`
  },
  {
    id: 'alfa-wifi',
    toolId: 'alfa-wifi',
    category: 'hardware',
    title: 'Wi-Fi Monitor: passive 802.11 survey with Alfa and Panda adapters',
    summary: 'Survey Wi-Fi networks from the browser with an Alfa RTL8812AU or Panda PAU09 over WebUSB: network table, channel and signal charts, beacon decode, map and export.',
    tags: ['WebUSB', 'RTL8812AU', 'PAU09', 'RT5572', '802.11', 'Monitor Mode', 'Wardriving', 'PCAP'],
    readTime: '7 min read',
    content: `
# Wi-Fi Monitor (Alfa / Panda PAU09)

## What it is

A passive 802.11 survey tool that runs in the browser. It puts a supported USB Wi-Fi adapter into monitor mode over WebUSB, listens, and shows which networks and stations are on the air. The closest desktop counterparts are Kismet, airodump-ng in survey use, and inSSIDer. You can also feed it a saved capture or survey file, with no adapter at all.

Survey your own networks and places where you are allowed to. Laws on receiving and storing other people's radio traffic differ by country.

## What you need

- **Adapter:** Alfa AWUS036ACH (Realtek RTL8812AU) or Panda PAU09 (Ralink RT5572). The **All Supported USB** profile lists the other chipsets the WebAssembly driver accepts.
- **Browser:** Chrome or Edge on desktop (WebUSB). The page must be served over HTTPS or from localhost.
- **Windows:** replace the vendor driver with WinUSB using Zadig (see below).
- **Linux:** the kernel Wi-Fi driver must release the adapter, and your user needs access to the USB device.
- **No adapter:** **Sample device**, **Upload PCAP** and **Import survey JSON** all work without hardware.

## How to use it

### Start

1. Open **Wi-Fi Monitor**. Until something is loaded the table area is empty and the status lamp reads offline.

![The empty monitor with the three ways in](/wiki/shots/alfa-wifi-start.png)

2. On Windows, press **Driver guide** and follow the Zadig steps once per adapter.

![Windows WinUSB driver guide](/wiki/shots/alfa-wifi-driver.png)

3. Pick the adapter profile, press **Connect via WebUSB** (or **Connect PAU09 via WebUSB**), choose the device in the browser dialog, then press **Start monitor**. **Stop** ends monitoring.

### Try it without hardware

1. Press **Sample device**. Ten made-up networks and four stations load, the lamp reads **SAMPLE**, and a banner says the data is simulated. Actions that need a radio or would pass the data off as a real survey are disabled. **Exit sample** removes it all.

![Sample survey with table and detail pane](/wiki/shots/alfa-wifi-sample.png)

### Read the airwaves

1. The **Networks** table has one row per BSSID: SSID, signal, channel, band, security, vendor, beacons and first/last seen. Click a column header to sort. Below the table are the 2.4 GHz and 5 GHz occupancy charts and the signal-over-time strip for the selected network.

![Channel occupancy and signal history](/wiki/shots/alfa-wifi-charts.png)

2. Narrow the list with the search box, the **Band filter** and the security filter. **Group Clusters** folds BSSIDs that look like radios of one access point.

![5 GHz filter with clusters grouped](/wiki/shots/alfa-wifi-filter.png)

3. Click a row, then open an entry under **Beacon elements** in the detail pane to see the decoded value and the raw bytes.

![Decoded RSN element](/wiki/shots/alfa-wifi-elements.png)

4. Press the pencil icon to label a device and **Save Note**. The star adds it to the **Watchlist**. Both are kept in this browser.

![A note and a watchlist star](/wiki/shots/alfa-wifi-note.png)

5. Open **Clients** for the stations that were heard, what they are associated with and what they probe for.

![Client stations](/wiki/shots/alfa-wifi-clients.png)

### Map a walk

1. Turn on **Wardriving Mode** (GPS tagging plus channel hopping) and allow location access. Each access point is pinned where it was heard loudest. Open **Map** to see the pins. The sample survey uses the **No basemap** view, so no map tiles are requested.

![Geotagged access points](/wiki/shots/alfa-wifi-map.png)

### Save and reload results

1. Open **Export**. **Export JSON** keeps the whole survey, including beacon elements and signal history. **Export Network CSV** is one row per access point. **Export Wigle CSV**, **Export GeoJSON** and **Export KML** carry positions; access points without a GPS fix are left out of them. **Export Executive Report** writes an HTML summary. Wigle and the report are not offered for the sample, and sample file names start with SAMPLE_.

![Export menu](/wiki/shots/alfa-wifi-export.png)

2. Press **Import survey JSON** and choose a file made by **Export JSON**. It is merged into the current survey. A file that fails validation changes nothing and the message says why. A sample file is refused while real data is loaded.

![An imported survey](/wiki/shots/alfa-wifi-import.png)

3. Press **Upload PCAP** to replay a capture. Only classic .pcap with link type 127 (802.11 with radiotap) is read.

![A replayed capture](/wiki/shots/alfa-wifi-pcap.png)

### Narrow windows

The panels stack and the wide table scrolls sideways.

![Narrow layout](/wiki/shots/alfa-wifi-narrow.png)

## Controls

| Control | What it does |
| :--- | :--- |
| Adapter | Alfa RTL8812AU, Panda PAU09 (RT5572) or All Supported USB |
| Channel, channel strip | Tunes the adapter; the strip also shows access points per channel |
| Auto-Hop | Cycles channels 1, 6, 11, 36, 40, 44, 48 every half second |
| Wardriving Mode | GPS tagging and auto-hop together |
| Filtering | Minimum RSSI, discard data, management or control frames, single-MAC filter |
| Sensitivity | Hides signals weaker than the chosen level, -100 to -50 dBm |
| RF Options | GPS tagging, desktop alerts, RX gain, driver guide, hardware status |
| Session & Actions | Save or load sessions in this browser, timeline scrubber, baseline snapshot, stream capture to a .pcap on disk, clear |
| Clear | Removes devices, stations and packets |

## Tabs

- **Networks, Clients, Map:** the survey itself.
- **Spectrum, Interference, Waterfall:** frame counts per channel and 2.4 GHz overlap. These are counted from decoded Wi-Fi frames, not from a spectrum analyser, so non-Wi-Fi interference does not show.
- **Probing, Roaming, Topology:** which stations ask for which networks and how they move between access points.
- **Watchlist, Anomalies, Heuristics, Rules:** pinned devices and passive warnings (open or legacy encryption, default names, duplicate SSIDs, bursts of deauthentication frames). Treat them as hints to check, not as proof.
- **Live Frames, Raw Hex, Cleartext, Layer 3:** the frames that were received. Traffic on unencrypted networks can contain other people's data.

The capture buffer holds 50,000 frames; when it is full the oldest are dropped and a banner offers **Export PCAP**. The workbench also notes when a WPA key exchange was overheard. It does not recover keys and sends no deauthentication frames. On chipsets that support transmit, the device detail pane has a **Run TX Loopback Test** button that sends a 32-byte test payload to the adapter's USB OUT endpoint; it is disabled for receive-only profiles.

## Limits

- Receive coverage depends on the WebAssembly driver. 6 GHz is not supported.
- If a capture record has no radiotap signal value, the parser shows -60 dBm. If no channel can be found it assumes one. Treat such values from third-party files with care.
- PCAP-NG and Kismet log files are not read.
- Auto-hop hears one channel at a time, so counts and first/last seen times are samples.
- Distance is from your GPS position to where the access point was heard loudest, not to the access point itself.
- Occupancy shapes assume a 20 MHz channel.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| The adapter is not in the browser dialog | Choose **All Supported USB**; on Windows check that Zadig installed WinUSB |
| Access denied or claim failed | Close other programs using the adapter; on Linux unbind the kernel driver |
| "Adapter unplugged" | Plug it back in and connect again; the collected survey stays on screen |
| No networks appear | Press **Start monitor**, lower **Sensitivity** towards -100, check **Filtering** |
| Only one band appears | Turn on **Auto-Hop** or pick a channel in the other band |
| Map is empty | Turn on GPS tagging and allow location; indoor fixes can take a while |
| Import or PCAP rejected | Read the message: wrong file type, link type or size |
`
  },
  {
    id: 'fastboot',
    toolId: 'fastboot',
    category: 'programmers',
    title: 'Android Device Manager: Fastboot flashing, slots and unlock',
    summary: 'Fastboot over WebUSB: variables, partition and factory-image flashing, A/B slots, fastbootd logical partitions, bootloader unlock and reboot, with step-by-step how-tos.',
    tags: ['Fastboot', 'Android', 'Bootloader', 'Unlock', 'Flash', 'WebUSB', 'Fastbootd', 'A/B slots'],
    readTime: '10 min read',
    content: `
# Android Device Manager: Fastboot mode

**Fastboot** mode of the Android Device Manager stands in for platform-tools \`fastboot\` and a web flashing tool. It talks to a phone in **bootloader** or **fastbootd** mode over WebUSB.

> **Scope: owner operations only.** Unlocking is confirmed on the phone's own screen and **wipes all user data**. It cannot bypass a screen-lock PIN, Factory Reset Protection or a Google or Samsung account lock.

![Fastboot mode before anything is connected](/wiki/shots/android-fastboot-connect.png)

---

### 1. What you need

- Chrome or Edge with WebUSB, on HTTPS or localhost, and a data cable.
- A phone in fastboot mode: power it off and hold **Volume-Down + Power** (keys vary), or run \`adb reboot bootloader\`, or use ADB mode's **Wireless** section, **Bootloader**.
- **Windows:** a WinUSB driver for the bootloader interface.
- For flashing: an image built for your exact device, and a backup.

**Load sample device** fills every section with made-up values under a "Simulated data" notice; hardware actions stay disabled. The pictures below use it.

---

### 2. How to connect and read variables

1. Pick **Fastboot** in the device strip and press **CONNECT FASTBOOT (WEBUSB)**.
2. Choose the phone. **Info** shows product, serial, bootloader, lock state, slot and every \`getvar\` value, with a filter. **Re-read vars** refreshes them.

![Bootloader info and all variables](/wiki/shots/android-fastboot-info.png)

---

### 3. How to flash, boot or erase a partition

1. Open **Flash**. Type a partition name or click one in the table. On A/B phones choose the slot: current, A, B or both.

![Flash section with the partition table](/wiki/shots/android-flash.png)

2. Choose the image file. The format, written size and number of transfers are shown.

![A sparse image analyzed before flashing](/wiki/shots/android-flash-image.png)

3. Press **Flash image** and confirm. **Boot once** runs a boot image without writing it; **Erase** clears the named partition. Each asks first, and a locked bootloader refuses them.

---

### 4. How to flash a factory image

1. Open **Factory** and read the note about what is flashed.

![Factory section before a zip is opened](/wiki/shots/android-factory.png)

2. Choose a factory zip or its inner \`image-*.zip\`. Check the **Requirements** list: a product mismatch stops the flash.
3. Untick images you want to skip. Tick **wipe user data** only if you mean it.
4. Press **Flash factory image**, confirm and leave the cable in. The steps are listed as they run.

![A small example factory zip with requirements and images](/wiki/shots/android-factory-loaded.png)

---

### 5. How to switch slots and manage logical partitions

1. Open **Slots**. The table shows each slot's boot state; **Set active** switches.
2. For \`create-\`, \`resize-\` and \`delete-logical-partition\`, first reboot to **Fastbootd**. Enter a name and a size such as \`512M\`, then pick the action and confirm.
3. **Cancel snapshot** / **Merge snapshot** deal with a half-applied system update.

![A/B slots and fastbootd partition operations](/wiki/shots/android-slots.png)

---

### 6. How to unlock or re-lock the bootloader

1. Back up the phone. Turn on **OEM unlocking** in Android's Developer options where the phone has it.
2. Open **Unlock**, press **Unlock bootloader** and confirm here.
3. Confirm again on the phone with its hardware keys. User data is wiped.
4. **Re-lock** only with stock images installed; it wipes data on most phones too.

![Bootloader lock state and actions](/wiki/shots/android-unlock.png)

---

### 7. How to reboot or send an OEM command

1. Open **Reboot** and pick System, Bootloader, Fastbootd or Recovery. After Bootloader or Fastbootd the tool reconnects by itself.
2. Under **OEM command**, type what follows \`fastboot oem\`, press **Send** and confirm. The reply shows in the console.

![Reboot targets and OEM command](/wiki/shots/android-reboot.png)

---

### 8. Limits

- Fastboot only: no Samsung Odin, Qualcomm EDL or MediaTek download modes.
- No \`fetch:\` partition dumps.
- A factory zip is read into memory; if it is too large, open the inner image zip.
- Some vendors require their own unlock code or forbid unlocking.

### 9. Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| "No fastboot interface" | The phone is in Android or recovery; reboot to the bootloader. |
| "Another program owns this device" | Stop running \`fastboot\` commands and other tabs; on Windows check the WinUSB driver. |
| \`flashing unlock\` refused | Enable OEM unlocking in Android, or follow the vendor's unlock process. |
| "device is locked" on flash or erase | Unlock first. |
| Logical partition buttons disabled | Reboot to Fastbootd. |
| Device does not come back after a reboot | Reconnect the cable and press Connect. |

---

### 10. Under the hood

USB interface class \`0xFF\` / \`0x42\` / \`0x03\`. Commands are ASCII; replies are \`OKAY\`, \`FAIL\`, \`DATA\`, \`INFO\` or \`TEXT\`. Flashing is \`download:<size>\` then \`flash:<partition>\`, with sparse splitting above \`max-download-size\`. Code: \`src/utils/fastbootDriver.js\`, \`fastbootTools.js\`, \`src/components/tools/FastbootWorkbench.jsx\`.
`
  },
  {
    id: 'adb',
    toolId: 'adb',
    category: 'programmers',
    title: 'Android Device Manager: ADB over WebUSB',
    summary: 'Manage an Android phone from the browser: device info, interactive shell, files, apps and permissions, logcat, screen tap and swipe, wireless ADB and OTA sideload, with step-by-step how-tos.',
    tags: ['ADB', 'Android', 'Shell', 'Files', 'Logcat', 'Sideload', 'WebUSB', 'Wireless', 'Device manager'],
    readTime: '14 min read',
    content: `
# Android Device Manager: ADB mode

The **Android Device Manager** (model plate **DROID-LINK**) stands in for platform-tools \`adb\` and a desktop Android device manager. It speaks the ADB protocol from the browser to a phone with **USB debugging** turned on. The same window has a **Fastboot** mode for the bootloader; see the Fastboot article.

> **Scope.** It does what desktop \`adb\` does after you approve the on-device prompt. It is not a lock bypass: an unapproved computer is never let in.

![The device manager before anything is connected](/wiki/shots/android-connect.png)

---

### 1. What you need

- **Chrome or Edge** on a computer (or Android) with WebUSB, on HTTPS or localhost. Firefox and Safari have no WebUSB.
- A **data** USB cable.
- On the phone: Settings, About phone, tap **Build number** seven times, then Developer options, **USB debugging**.
- **No local adb server.** Run \`adb kill-server\` and close Android Studio or scrcpy; only one program can hold the USB interface.
- **Windows:** the ADB interface needs a WinUSB driver (Google USB driver or Zadig).

To look around without a phone, press **Load sample device**. A "Simulated data" notice stays up, the lamp reads **SAMPLE**, and everything that would talk to a phone is disabled. Most pictures below use it, so their names and numbers are made up.

---

### 2. How to connect and read the device

1. Plug the phone in and press **CONNECT ADB (WEBUSB)**. Pick the phone in the browser dialog.
2. On the phone tap **Allow**, and tick **Always allow** so it remembers this browser.
3. The lamp turns to **ADB CONNECTED** and the strip shows model, serial, Android version, battery and mode. **Info** lists the properties, power and display.

![Info section with the device strip (sample device)](/wiki/shots/android-info.png)

4. For a diagnostics dump, pick a service under **Diagnostics snapshot** (battery, meminfo, cpuinfo and so on), press **Read**, then **Save**.

![Diagnostics snapshot picker](/wiki/shots/android-dumpsys.png)

**Bugreport** runs \`bugreportz -p\` (Android 7+, a minute or two) and saves the zip. **All properties** saves \`getprop.txt\`. **Forget key** deletes this browser's ADB key.

---

### 3. How to use the shell

1. Open **Shell** and press **Start**. This is a real pty (\`shell,v2\`, Android 7+).
2. Type a command and press Enter. Up and Down recall history; **Ctrl-C** stops a long command; **Ctrl-D** ends the shell.
3. For a single command, use **One-shot command** and **Run**. **Recipes** holds common and recent commands.

![Interactive shell and one-shot command](/wiki/shots/android-shell.png)

---

### 4. How to move and manage files

1. Open **Files** (it starts in \`/sdcard/\`) and press **List**. Click a folder name to open it, use the breadcrumb to go back, or type a path and press Enter.

![Folder listing with size and modified time](/wiki/shots/android-files.png)

2. To copy to the phone, choose files and press **Push here**.
3. To copy from the phone, click a row to select it, then **Pull** (file) or **Pull folder**. A progress bar with **Cancel** appears under the device strip.

![A selected file over 4 GiB in DCIM/Camera](/wiki/shots/android-files-camera.png)

4. **New folder** and **Rename** use the name typed in the **new name** box. **Delete** asks first, and adds a warning when the path is outside shared storage.

Transfers stream to disk where the browser has a save dialog. Otherwise the file is assembled in memory first and the console says so.

---

### 5. How to manage apps

1. Open **Apps** and press **List apps** (tick **system** to include system packages). Filter by name.

![Package list](/wiki/shots/android-apps.png)

2. Click a package to see its version, target SDK, install dates and **permissions** with their grant state. **Launch**, **Stop**, **Save APK**, **Clear data** and **Uninstall** act on it; the last two ask first.

![Package details and permissions](/wiki/shots/android-app-details.png)

3. To install, choose one \`.apk\`, several split APKs of one app, or one \`.apks\` / \`.xapk\` / \`.apkm\` bundle, then **Install**. Bundles are matched to the phone's CPU, screen density and language.

---

### 6. How to read logcat

1. Open **Logcat** and press **Start**. New lines arrive about once a second.

![Logcat table colored by level](/wiki/shots/android-logcat.png)

2. Choose a minimum **Level** and type a tag, word or PID in the filter. **Save** writes the lines shown; **Clear** empties the view.

![Logcat filtered to one tag](/wiki/shots/android-logcat-filter.png)

---

### 7. How to control the screen

1. Open **Screen** and press **Capture**. Tick **refresh every 1.5 s** to keep it updating.
2. **Click** the picture to tap, or **drag** to swipe. The buttons send hardware keys, and **Type** enters text in the focused field. **Save PNG** keeps the screenshot.

![Screen capture with hardware keys](/wiki/shots/android-screen.png)

---

### 8. How to go wireless or reboot

1. Open **Wireless**, set the port (default 5555) and press **Restart ADB over TCP/IP**.
2. From a computer with platform-tools run \`adb connect <phone-ip>:5555\`. The browser itself cannot connect over the network.
3. The **Reboot** buttons restart to System, Bootloader, Recovery or Fastbootd.

![Wireless ADB and reboot targets](/wiki/shots/android-wireless.png)

---

### 9. How to sideload an update

1. Reboot the phone to **Recovery** and choose **Apply update from ADB**.
2. Press **CONNECT ADB (WEBUSB)**. The manager opens **Sideload** by itself.
3. Choose the OTA \`.zip\`, press **Send package** and confirm. Watch the phone for the result.

![Sideload with a package chosen](/wiki/shots/android-sideload.png)

The zip is read block by block as the phone asks for it, so large packages are fine. Recovery checks the signature and refuses packages that are not for the device.

---

### 10. Panel reference

| Area | Contents |
| :--- | :--- |
| Device strip | Model, serial, Android, battery, mode, and the ADB / Fastboot switch (only the selected mode holds the USB claim). |
| Navigation | Info, Shell, Files, Apps, Logcat, Screen, Wireless, Sideload. |
| Console | What the tool did and what the phone answered. |
| Status lamp | NO DEVICE, CONNECTING, ADB CONNECTED, BUSY, CONNECT FAILED, UNPLUGGED or SAMPLE. |

![The same tool in a narrow window](/wiki/shots/android-narrow.png)

---

### 11. Limits

- No live screen mirroring (scrcpy), \`adb forward\` / \`reverse\`, wireless pairing or \`adb connect\`: a browser cannot listen on or open raw sockets.
- The shell is line-based; full-screen programs such as \`vi\` and \`top\` do not render.
- One phone at a time. Data protected from the shell user stays unreadable without root.
- The host key is kept in this browser's \`localStorage\`. Any script on this site could read it, and it unlocks ADB on every phone that trusts it. Use **Forget key** on shared computers, and **Revoke USB debugging authorizations** on the phone.

### 12. Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| "Another program (usually the adb server) owns this device" | \`adb kill-server\`, close other phone tools; on Windows install the WinUSB driver. |
| Phone not in the browser list | Turn on USB debugging, use a data cable, leave the phone in Android (or sideload mode). |
| Stuck at connecting | Unlock the phone and answer the **Allow USB debugging** prompt. |
| Start is disabled in Shell | The device is older than Android 7; use One-shot command. |
| Screen capture fails | The screen is off or a secure window is showing. |
| Lamp reads UNPLUGGED | Reconnect the cable and press Connect again. |

---

### 13. Under the hood

USB interface class \`0xFF\` / \`0x42\` / \`0x01\`; CNXN/AUTH handshake signed with an RSA-2048 key; \`shell,v2\`, \`exec:\`, \`sync:\` (with \`STA2\`/\`LIS2\`), \`tcpip:\`, \`reboot:\` and \`sideload-host:\` services. Code: \`src/utils/adbDriver.js\`, \`adbTools.js\`, \`adbCrypto.js\`, \`src/components/tools/AdbWorkbench.jsx\`.
`
  },
  {
    id: 'dfu',
    toolId: 'dfu',
    category: 'programmers',
    title: 'DFU Programmer: USB DFU 1.1 and STM32 DfuSe',
    summary: 'Download, verify, upload and erase microcontroller firmware over USB DFU: device card with DFU state, DfuSe memory map with per-sector progress, .dfu / .bin / .hex / .elf inspection, sector erase and a hex view.',
    tags: ['DFU', 'DfuSe', 'STM32', 'Firmware', 'WebUSB', 'Bootloader', 'Flasher', 'GD32', 'ARM', 'dfu-util', 'Intel HEX', 'ELF'],
    readTime: '9 min read',
    content: `
# DFU Programmer

The **DFU Programmer** talks to a bootloader that offers **USB Device Firmware Upgrade**: the USB-IF DFU 1.1 class and ST's **DfuSe** extension used by the STM32 ROM bootloader. It stands in for STM32CubeProgrammer (in USB mode) or \`dfu-util\`: you see the device and its state, the flash map, what a firmware file would touch, and then download, verify, upload or erase.

## What you need

- A board whose bootloader speaks DFU (STM32 ROM bootloader, GD32 and many vendor bootloaders), and a **data** USB cable.
- Chrome, Edge or another Chromium browser, on HTTPS or localhost. Firefox and Safari have no WebUSB.
- Windows: the device needs the **WinUSB** driver (install it once with Zadig for "STM32 BOOTLOADER"). Linux: your user needs write access to the USB device (a udev rule). macOS needs nothing extra.
- A firmware file: \`.dfu\` (DfuSe or with a plain DFU suffix), \`.bin\`, Intel \`.hex\`, or a 32-bit \`.elf\`.

No board? **Load sample** shows an invented DfuSe device and a generated image. The status lamp reads **SAMPLE**, a notice stays on screen, and every transfer is off.

## How to flash a board

1. Put the board in DFU mode. STM32: pull **BOOT0** high and press reset. Other boards: hold the boot or DFU button while plugging in.

![The programmer before a device is selected](/wiki/shots/dfu-start.png)

2. Press **Select DFU Device** and pick it in the browser prompt. The device card shows VID:PID, DFU version, transfer size and the live DFU state; the map shows every sector with its size and access letters (R read, W write, E erase). The picture below is the sample device.

![Device card, memory map, file panel and hex view](/wiki/shots/dfu-sample.png)

3. Choose the memory in the alt-setting list (internal flash, option bytes, OTP, external flash: whatever the device reports).

![The OTP memory alt setting selected](/wiki/shots/dfu-alt-setting.png)

4. Press **Open file**. Check the format, the addresses, the CRC-32 of each segment and, for \`.dfu\`, the suffix VID:PID and CRC. Sectors the file covers are highlighted: these, and only these, are erased.

![An Intel HEX file in two segments, covering two sectors](/wiki/shots/dfu-open-hex.png)

5. For a \`.bin\` (or a one-piece \`.hex\`), set **Target address** if the image does not belong at the start of the selected memory, for example behind a bootloader.

![A raw binary moved to 0x08004000](/wiki/shots/dfu-address.png)

6. Leave **Verify after write** and **Run application after** ticked unless you have a reason not to, press **Download** and confirm. Sectors turn amber while erasing, then written, then verified; the lamp ends on **DOWNLOAD DONE**. The **Sectors** tab lists the same states as a table.

![The sector table of the sample device](/wiki/shots/dfu-sectors.png)

## How to inspect a file without a device

1. Press **Open file** (or **Inspect a file** on the empty screen).

![A HEX file opened with no device](/wiki/shots/dfu-open-file-only.png)

2. A damaged file is refused with the place of the problem: the line for Intel HEX, the offset for a DfuSe container.

![A HEX file with a bad checksum](/wiki/shots/dfu-bad-file.png)

## How to back up (upload) and compare

1. Select the device and the memory. **Upload from** and **Upload length** default to the whole selected region.

![Upload address and length follow the selected memory](/wiki/shots/dfu-alt-setting.png)

2. Press **Upload**. The bytes are saved as \`dfu-read-ADDRESS-LENGTH.bin\` and appear in the **Hex** tab under **Device**, with **Save .bin** to save them again. With a file open, differing bytes are marked red.

![The hex view; its source list switches between file and device](/wiki/shots/dfu-sample.png)

3. To compare without saving or writing, open the file and press **Verify**. The first differing address is named and its sector marked failed.

## How to erase sectors

1. Click the sectors in the map (click again to unpick). Sectors without the **E** letter cannot be picked.

![The memory map, where sectors are picked](/wiki/shots/dfu-sample.png)

2. Press **Erase N** and confirm. Watch the states in the **Sectors** tab and the log.

![The log tab](/wiki/shots/dfu-log.png)

## On a narrow window

The panes stack; scroll down for the map, the file and the hex view.

![The tool in a narrow window](/wiki/shots/dfu-narrow.png)

## Controls

| Control | What it does |
| :--- | :--- |
| Download | Erase the covered sectors, write the file, then verify and leave if ticked. Asks first. |
| Verify | Read back and compare with the open file. Writes nothing. |
| Upload | Read device memory to a .bin file and the hex view. |
| Erase sectors | Erase exactly the picked sectors. Asks first. |
| Leave DFU | DfuSe devices: jump to the application at the file's (or memory's) start address. |
| Run application after | Send the same leave request after a download. |
| Mass erase | Only for DfuSe memory with no sector layout. Wipes the whole flash and asks again. |
| Erase page size | Shown when a DfuSe device reports no layout (STM32F1: 1024 or 2048). |
| Detach to DFU mode | Shown for a device in runtime mode (DFU protocol 1); select it again after it re-enumerates. |

## Limits

- Plain DFU 1.1 has no addresses and no sector map: one image is sent from the start, and there is no sector erase, address field or leave button. Its download is not verified automatically.
- A read-protected part cannot be uploaded or verified.
- Option bytes and OTP are reported as not erasable, so a download into them is refused. Changing read protection is not supported.
- Upload is limited by what the device allows; it stops at the first short packet.
- DfuSe file creation, and TFTP or UART DFU variants such as Nordic serial DFU, are not part of this tool (Bluetooth Nordic DFU is in the BLE Explorer).
- The browser cannot hold BOOT0 for you or install drivers.

## Troubleshooting

| Problem | What to try |
| :--- | :--- |
| Nothing in the device prompt | The board is not in DFU mode, the cable is charge-only, or (Windows) WinUSB is not installed. |
| "Access denied" or cannot claim | Close STM32CubeProgrammer and dfu-util; on Linux add a udev rule. |
| Lamp reads RUNTIME MODE | Press **Detach to DFU mode**, or use the boot button. |
| "does not fit inside the selected memory region" | Wrong alt setting or target address. |
| "targets alt setting N" | The .dfu file was built for another part. |
| State dfuERROR | Start the operation again: the tool clears the error first. If it persists, reset the board into DFU mode. |
| Device vanishes after download | Normal when it leaves DFU mode. Reselect it from DFU mode to read it back. |

A wrong address or image can leave a board unbootable; the STM32 ROM bootloader can still be entered with BOOT0 to recover.

## Source

- Driver \`src/utils/dfuDriver.js\`, file parsing \`src/utils/dfuImage.js\`, operations \`src/utils/dfuSession.js\`, UI \`src/components/tools/DfuFlasher.jsx\`.
`
  },
  {
    id: 'cmsis-dap',
    toolId: 'cmsis-dap',
    category: 'programmers',
    title: 'CMSIS-DAP Debugger: Cortex-M SWD, Registers, Peripherals, RTT and Flash',
    summary: 'Debug Cortex-M microcontrollers from the browser through a CMSIS-DAP probe: run control, registers, memory, SVD peripheral tree, watches, HardFault analyzer, RTT, SWO, breakpoints, flash programming and verify.',
    tags: ['CMSIS-DAP', 'DAPLink', 'SWD', 'Cortex-M', 'debugger', 'RTT', 'SWO', 'SVD', 'HardFault', 'FLM', 'CMSIS-Pack', 'flash'],
    readTime: '10 min read',
    content: `
# CMSIS-DAP Debugger (DAP-LINK)

A browser front end for Cortex-M microcontrollers over **SWD**, in the spirit of a desktop embedded debugger: run control, a core register grid, memory, a peripheral register tree, watches, a fault analyzer, RTT and SWO consoles and flash programming. It is the **CMSIS-DAP** tab of **Hardware Programmers**.

## What you need

- A **CMSIS-DAP probe**: Raspberry Pi Debug Probe / picoprobe, DAPLink (micro:bit, many NXP boards), MCU-Link / LPC-Link2, Atmel EDBG, or WCH-Link in CMSIS-DAP mode. **ST-Link and J-Link are not CMSIS-DAP** and do not work here.
- A powered target with a Cortex-M core, wired: SWDIO, SWCLK, GND; nRESET for connect under reset; SWO for trace.
- **Chrome or Edge.** CMSIS-DAP v2 probes use WebUSB; v1 probes use WebHID.
- Linux: a udev rule that gives your user access to the probe. Windows: v2 probes need the WinUSB driver (most ship with it).
- Optional files: the firmware ELF (symbol names), the chip's **CMSIS-Pack** or **.FLM** (flash programming) and **.svd** (peripherals).

No probe? **Load sample target** fills every panel with a made-up Cortex-M4 halted in its HardFault handler. The lamp reads SAMPLE, a yellow notice stays on screen and every hardware action is disabled. The screenshots below use it.

## How to: connect

1. Open Hardware Programmers and pick the CMSIS-DAP tab. The empty state lists the wiring.

![The debugger with no target attached](/wiki/shots/programmers-cmsis-dap-start.png)

2. Set the SWD clock (1 MHz is the default; lower it for long wires). Tick **connect under reset** if the firmware sleeps or reuses the SWD pins.

![SWD clock and connect under reset](/wiki/shots/programmers-cmsis-dap-options.png)

3. Press **Connect probe** (v2) or **HID probe** (v1) and choose the probe in the browser's chooser. The probe and target card then shows the core name, DPIDR, AP IDR, CPUID, probe identity and whether the core is halted or running. To explore without hardware, press **Load sample target**.

![Probe card, registers, memory and console for the sample target](/wiki/shots/programmers-cmsis-dap-sample.png)

## How to: control the core and change registers

1. Use **Halt**, **Resume**, **Step**, **Reset + halt** and **Reset + run** in the toolbar. The highlighted button is the usual next action: Halt while running, Resume while halted. A core that stops by itself (breakpoint, watchpoint, fault) is noticed automatically.

![The run control toolbar above the target card (disabled for the sample target)](/wiki/shots/programmers-cmsis-dap-sample.png)
2. While halted, the register grid shows R0 to R12, SP, LR, PC, xPSR, MSP, PSP and PRIMASK, with the N, Z, C, V flags and the active exception. Values that changed since the previous stop are highlighted. Click a value, type a new hex number and press Enter to write it.
3. Press **Load ELF symbols** to show PC and LR as \`function+0x12\`.

![PC shown as a symbol under the register value](/wiki/shots/programmers-cmsis-dap-sample.png)

![Registers and target card while halted](/wiki/shots/programmers-cmsis-dap-sample.png)

## How to: read and write memory

1. In the **Memory** tab, type a hex address (or, with an ELF loaded, a symbol such as \`main+0x20\`) and press **Read**. 256 bytes are shown as hex and ASCII; bytes that changed since the last read of the same page are highlighted.

![256 bytes of SRAM in the memory view](/wiki/shots/programmers-cmsis-dap-memory.png)

2. Switch between 8, 16 and 32-bit units, and page with the arrows.

![Flash at main shown as 32-bit words](/wiki/shots/programmers-cmsis-dap-memory-flash.png)

3. To write, click a value (it fills the write address), type a 32-bit value and press **Write**. The word is read back; a mismatch is reported.

![The Write 32-bit row under the hex view](/wiki/shots/programmers-cmsis-dap-memory.png)

## How to: inspect peripherals

1. In the **Peripherals** tab press **Open .svd** (or pick an SVD from a loaded pack). Expand a peripheral and press **Read <name>**. Registers marked \`*\` change state when read and are never read in bulk.

![Peripheral tree with register values](/wiki/shots/programmers-cmsis-dap-peripherals.png)

2. Select a register to see its bit fields, values and enumerated meanings. Write one field or the whole register; every write asks for confirmation.

![USART2 baud rate register fields](/wiki/shots/programmers-cmsis-dap-peripheral-fields.png)

## How to: watch variables

1. Open **Watch**. Each row is a symbol or address with a type (u8 to u32, signed, or float). Watches refresh on every halt and step; tick **live while running** to re-read twice a second.

![Watched variables](/wiki/shots/programmers-cmsis-dap-watch.png)

2. Type a name or address, choose the type and press **Add watch**. Changed values are highlighted.

![A newly added watch](/wiki/shots/programmers-cmsis-dap-watch-add.png)

## How to: find the cause of a HardFault

1. Set a breakpoint on your fault handler (or halt once it is spinning there). Open **Fault analyzer** and press **Analyze fault**.

![The Break / Watch console, where the breakpoint is added](/wiki/shots/programmers-cmsis-dap-breakpoints.png)
2. Read the named CFSR, HFSR and DFSR flags and the fault address (BFAR / MMFAR, only when its valid bit is set). The stacked PC and LR point at the code that faulted; they are correct when the core is halted at handler entry.

![Decoded fault registers and stacked frame](/wiki/shots/programmers-cmsis-dap-fault.png)

## How to: use RTT

1. Build the firmware with SEGGER RTT (or rtt-target / defmt-rtt). Let the core run.

![The RTT console and its search range](/wiki/shots/programmers-cmsis-dap-rtt.png)
2. In the **RTT** console press **Start RTT**. The tool searches RAM for the control block (or give its address). Pick an up channel; type in the box to send on the down channel.

![RTT console with sample lines](/wiki/shots/programmers-cmsis-dap-rtt.png)

## How to: capture SWO trace

1. Wire SWO to the probe. Open **SWO / ITM**, enter the **real core clock** and a baud rate, keep the STM32 box ticked for STM32 parts and press **Start SWO**.

![Core clock and SWO baud settings](/wiki/shots/programmers-cmsis-dap-swo.png)
2. ITM stimulus output appears per port. Garbled or no text usually means the core clock is wrong.

![SWO stimulus port output](/wiki/shots/programmers-cmsis-dap-swo.png)

## How to: program flash

1. Open the **Flash** console. Programming uses the chip vendor's flash algorithm; there is no built-in chip database.

![The empty flash console](/wiki/shots/programmers-cmsis-dap-flash.png)

2. Press **Open .pack / .FLM**. For a pack, choose the device (which sets the algorithm RAM) and algorithm. Check the RAM address and size.

![A loaded flash algorithm](/wiki/shots/programmers-cmsis-dap-flash-algorithm.png)

3. Press **Open .bin / .hex / .elf**. A raw .bin needs a load address. The segment table shows what will be written where.

![A firmware image and its segments](/wiki/shots/programmers-cmsis-dap-flash-image.png)

4. Choose **erase whole chip**, **verify** and **reset and run after**, press **Program flash** and confirm. The bar shows load, erase, program and verify progress. **Verify only** compares the chip with the file without erasing or writing.

![Program, verify and erase controls below the segment table](/wiki/shots/programmers-cmsis-dap-flash-image.png)
5. **Mass erase** runs only the algorithm's EraseChip(). **Unlock nRF52** erases everything through the CTRL-AP to recover a protected nRF52. Both ask first.

![Mass erase and Unlock nRF52 buttons](/wiki/shots/programmers-cmsis-dap-flash-image.png)

## How to: set breakpoints and watchpoints

1. Open **Break / Watch** and press **Enable breakpoint units**.
2. Add a breakpoint by address or symbol, or a watchpoint on 1, 2 or 4 aligned bytes for read, write or both. Remove one with its bin icon.

![Breakpoints and watchpoints](/wiki/shots/programmers-cmsis-dap-breakpoints.png)

## How to: dump memory to a file

1. Open **Dump**, enter the start address and length (\`64k\`, \`0x20000\`) and press **Dump to file**.

![The dump console](/wiki/shots/programmers-cmsis-dap-dump.png)

## Narrow windows

In a narrow tool window the panes stack: target card and registers first, then data and console.

![The debugger in a narrow window](/wiki/shots/programmers-cmsis-dap-narrow.png)

## Panels and controls

| Area | What it holds |
| :--- | :--- |
| Title strip | Status lamp (No probe, Attaching, Halted, Running, Probe unplugged, SAMPLE), connect / disconnect |
| Toolbar | Run control, ELF symbols; before connecting, SWD clock and connect under reset |
| Probe and target | DAP_Info, DPIDR, AP IDR, CPUID, core, run state |
| Core registers | 20 registers, flags, exception number, symbols |
| Memory / Peripherals / Watch / Fault analyzer | Target data |
| RTT / SWO / Flash / Break-Watch / Dump / Log | Console dock; Log lists the probe driver's messages |

## Limits

- Cortex-M over SWD only. No JTAG-DP, RISC-V, Cortex-A, multi-drop SWD (RP2040 second core) or ETM trace.
- No GDB server, no source-level stepping and no disassembly. Step is one instruction.
- A browser cannot open sockets, and ST-Link / J-Link protocols are not supported.
- Watchpoints are not available on ARMv8-M (M23, M33, M55). ARMv6-M cores (M0, M0+) have no fault status registers beyond DFSR and no SWO.
- RTT and SWO are polled over USB, so very fast output can be lost. Live watches read memory while the core runs.
- Flash programming and verify are only as good as the vendor's algorithm; read-protected chips return errors or zeros.

## Troubleshooting

| Symptom | What to try |
| :--- | :--- |
| Probe is not listed | Use a data cable; try the other button (WebUSB or HID); add the udev rule on Linux. |
| "No answer from the target" | Check SWDIO, SWCLK, GND and target power; lower the SWD clock; use connect under reset. |
| "Unable to claim interface" | Close other tools using the probe (OpenOCD, pyOCD, an IDE). |
| "The probe was unplugged" | Reconnect the cable and press Connect probe again. |
| RTT control block not found | Make sure the firmware is running and built with RTT; widen the search range or give the address. |
| Flash algorithm needs more RAM | Raise the RAM size to what the chip really has. |
| nRF52 refuses every access | It is read protected: Unlock nRF52 (this erases it). |

## Under the hood

\`src/utils/dapLink.js\` (CMSIS-DAP and SWD), \`cmsisDapDriver.js\`, \`cortexDebug.js\` (RTT, SWO, FPB, DWT, flash algorithms, fault decode), \`svd.js\`, and \`src/components/tools/CmsisDapDebugger.jsx\` with \`cmsis/\`.
`
  }
];
