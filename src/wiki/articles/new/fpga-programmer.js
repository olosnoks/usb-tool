export default {
  id: 'fpga-programmer',
  toolId: 'fpga-programmer',
  category: 'programmers',
  title: 'FPGA Programmer: Lattice iCE40 over FTDI MPSSE (WebUSB)',
  summary: 'How to inspect, program, verify, back up and erase iCE40 boards (iCEstick, iCEBreaker, UPduino v3, Alchitry Cu) through their FTDI chip over WebUSB. Not yet tested on hardware.',
  tags: ['FPGA', 'iCE40', 'iCEstick', 'iCEBreaker', 'UPduino', 'Alchitry Cu', 'FTDI', 'MPSSE', 'FT2232H', 'FT232H', 'iceprog', 'icepack', 'bitstream', 'SPI flash', 'flash backup', 'erase', 'WebUSB', 'Zadig'],
  readTime: '6 min read',
  content: `
# FPGA Programmer (Lattice iCE40)

The **FPGA Programmer** (model plate ICE-PROG) loads \`.bin\` bitstreams into Lattice iCE40 boards. It stands in for a vendor's standalone device programmer, or for the command-line tool \`iceprog\`: pick the board and cable, open a bitstream, pick an operation, watch the phases run and read the output log. The browser drives the board's FTDI chip directly in MPSSE mode over WebUSB.

> **Not tested on hardware.** The protocol code is covered by tests against a simulated FTDI, flash and FPGA, but it has not been run on a real board. Treat the first run as a test: check the pin mapping for your board and use **Read flash** to keep a copy before you write.

![The programmer before anything is connected](/wiki/shots/fpga-programmer-start.png)

## What you need

| Board | FTDI chip | Preset | Die |
|---|---|---|---|
| iCEstick | FT2232H (interface A) | iCEstick (HX1K) | HX1K |
| iCEBreaker | FT2232H (interface A) | iCEBreaker (UP5K) | UP5K |
| UPduino v3 | FT232H | UPduino v3 (UP5K) | UP5K |
| Alchitry Cu | FT232H | Alchitry Cu (HX8K) | HX8K |
| Other iCE40 boards | FT2232H or FT232H | Generic | any |

- **Chrome, Edge or another Chromium browser** over HTTPS or localhost. Firefox and Safari have no WebUSB. You can still open and inspect bitstreams there.
- **Windows:** bind the WinUSB driver to interface A only. Open Zadig, choose the FTDI device, pick the entry for **Interface 0**, and install WinUSB. Leave the other interface alone: it is the board's UART. The serial port of channel A stops working in other apps until you restore the driver.
- **Linux:** unbind the kernel \`ftdi_sio\` driver from interface 0 (or add udev rules) before connecting.
- A binary bitstream from \`icepack\`, not an \`.asc\` or text \`.hex\` file.

## Explore without a board

1. Press **Sample device**. A made-up iCEstick, flash chip, bitstream, finished job and log fill every panel. The lamp reads **SAMPLE** and hardware actions are off. Press **Exit sample** to leave.

![Sample device with a finished sample job](/wiki/shots/fpga-programmer-sample.png)

## Open and check a bitstream

1. Pick your board under **Board**, then press **Open .bin**. The bitstream row shows the size, the target die and where the sync word is. Open the **Bitstream header** tab for the comment, oscillator, warm boot and CRC settings. If the die does not match the board preset, an amber **Target mismatch** line says so.

![A file built for a different die than the selected board](/wiki/shots/fpga-programmer-open-file.png)

2. If the file is rejected, the row says why. An IceStorm \`.asc\` file has to go through \`icepack\` first.

![An .asc file refused with the reason](/wiki/shots/fpga-programmer-wrong-file.png)

To look at the raw bytes, use the **Hex** tab. It shows the first 1024 bytes of the file, or of the last flash read.

![Hex view of the loaded file](/wiki/shots/fpga-programmer-hex.png)

## Program the SPI flash (stays after power-off)

1. Press **Connect FTDI (WebUSB)** and choose the board. Press **Detect flash** to see the JEDEC ID, maker and capacity in the device chain row.
2. Choose **Program flash** and set the **Offset** (0 boots by default). The **Flash map** tab shows which sectors will be erased before anything happens.

![Program flash with an offset, showing the erase plan](/wiki/shots/fpga-programmer-program.png)

3. Press the **Program flash** button. The tool reads the flash ID again, then asks you to confirm, naming the chip and the whole address range that will be overwritten. Say no and nothing changes.
4. Erase, Program and Verify fill in turn. When all three finish, reset is released and the FPGA boots from flash. The screenshot shows a finished sample run.

![Three finished phases after programming](/wiki/shots/fpga-programmer-sample.png)

## Load the FPGA SRAM (volatile)

1. Connect, open the bitstream, choose **Program SRAM** and press the button. The flash is not touched. **CDONE** in the chain row reads HIGH when the FPGA has started. The design is lost at power-off.

![Program SRAM selected](/wiki/shots/fpga-programmer-sram.png)

## Verify the flash against a file

1. Connect, open the bitstream, choose **Verify flash**, set the offset and press the button. The result line reports a match or the first address that differs. The flash is not changed.

![Verify flash selected](/wiki/shots/fpga-programmer-verify.png)

## Back up the flash to a file

1. Connect and press **Detect flash**. Choose **Read flash**. Leave **Length** empty to read from the offset to the end of the chip, or press **Whole flash**.

![Read flash set to the whole chip](/wiki/shots/fpga-programmer-read.png)

2. Press **Read flash**. When it finishes, press **Save .bin** to download the copy. Without a detected capacity, an empty length means the size of the loaded file.

## Erase a flash range

1. Choose **Erase flash**, type the **Offset** and **Length** (decimal or 0x hex). The flash map shows the range after rounding out to 4 KB sectors, so data next to your range in the same sector is erased too.

![Erase range rounded to sectors and blocks](/wiki/shots/fpga-programmer-erase.png)

2. Press **Erase flash** and confirm. The tool erases, reads the range back and checks that every byte is blank.

## Panels and controls

| Control | What it does |
|---|---|
| Status lamp | Not connected, Ready, the running job, the last result, Cable unplugged, or SAMPLE |
| Board | Sets the label, notes and expected die. All presets use the same pins |
| SPI clock | 30, 15 (default), 10 or 6 MHz. Applies to the next job |
| Detect flash | Reads the JEDEC ID with the FPGA held in reset |
| Device chain row | Board, cable, flash ID, maker, capacity, CDONE, chosen operation |
| Phase bars | Progress and time for each phase of the operation |
| Stop | Ends the job after the current USB transfer |
| Flash map / Bitstream header / Hex | What will be touched, what the file says, raw bytes |
| Output | Timestamped log; **Save log** and **Clear** |

On a narrow window the panels stack and the device chain scrolls sideways.

![The tool in a narrow window](/wiki/shots/fpga-programmer-narrow.png)

## Pins

| FTDI pin | Signal | Direction |
|---|---|---|
| ADBUS0 | SCK | output |
| ADBUS1 | MOSI | output |
| ADBUS2 | MISO | input |
| ADBUS4 | CS (FPGA SS and flash CS) | output |
| ADBUS6 | CDONE | input |
| ADBUS7 | CRESET | output |

## Limits

- Not tested on hardware.
- Flash addressing is 3 bytes, so nothing past 16 MB.
- No status-register protection changes, OTP or flash security settings. A write-protected flash fails at verify or at the blank check.
- No \`.asc\` or \`.hex\` conversion.
- Flash writing uses one USB round trip per page, so large images take a while.
- The die is read from the configuration RAM size. It identifies the die family, not the package or speed grade, and HX4K parts report as the HX8K die.

## Troubleshooting

- **WebUSB is not available:** use Chrome or Edge on HTTPS or localhost.
- **Could not claim interface A:** WinUSB is not bound to interface 0, or \`ftdi_sio\` still holds it.
- **No SPI flash answered:** check flash power, the ADBUS wiring and the board preset.
- **CDONE stays LOW:** check the target die against your board, then the wiring.
- **Verify failed:** the FPGA stays in reset. Program again, or try a slower clock. The same address failing every time can mean a faulty flash.
- **Stopped or unplugged during a write:** the flash is incomplete. Reconnect and program it again.
- **Timed out waiting for FTDI data:** disconnect, reconnect and lower the clock.

## Related tools

- **Hardware Programmers** covers CH341A, CMSIS-DAP, JTAG and AVR jobs.
`,
};
