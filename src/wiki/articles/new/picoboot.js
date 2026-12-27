export default {
  id: 'picoboot',
  toolId: 'picoboot',
  category: 'core',
  title: 'Picoboot — RP2040 / RP2350 flashing over WebUSB',
  summary: 'A flashing front end for Raspberry Pi RP2040 and RP2350 boards in BOOTSEL mode: program information and pins from binary_info, load, verify, save and erase with a to-scale flash map, and offline inspection of .uf2 and .bin files. Untested on real hardware.',
  tags: ['RP2040', 'RP2350', 'PICOBOOT', 'BOOTSEL', 'WebUSB', 'Raspberry Pi Pico', 'UF2', 'flash', 'binary_info', 'picotool'],
  readTime: '7 min read',
  content: `
# Picoboot — RP2040 / RP2350 flashing over WebUSB

**Picoboot** stands in for a graphical front end to \`picotool\`. It talks to a Raspberry Pi **RP2040** or **RP2350** over the **PICOBOOT** USB interface that the chip's boot ROM provides, with no software to install and no serial port.

> **Status: untested on hardware.** The protocol encoding, UF2 and flash planning, flash jobs and binary_info decoder are covered by unit tests against a simulated flash. No real board has been driven through this tool yet. Save your flash before the first Load or Erase.

## What you need

- An RP2040 or RP2350 board (Pico, Pico W, Pico 2 or a board built on the same chips) and a USB **data** cable.
- Chrome, Edge or Opera on a desktop, over HTTPS or on localhost. Firefox and Safari have no WebUSB.
- **Windows:** if the interface cannot be claimed, install the WinUSB driver (for example with Zadig) on the PICOBOOT interface only, not on the drive. Not checked on Windows yet.
- Opening and inspecting files needs no board and works in any modern browser.

| Chip | USB id in BOOTSEL | Reboot to program | Reboot to BOOTSEL |
|---|---|---|---|
| RP2040 | \`2e8a:0003\` | yes | no, use the button |
| RP2350 | \`2e8a:000f\` | yes | yes |

## How to connect and read a board

1. Open the tool. The lamp reads **Not connected**.

![The tool before a board is connected](/wiki/shots/picoboot-start.png)

2. Hold **BOOTSEL**, plug the board in, press **Connect PICOBOOT (WebUSB)** and pick the Raspberry Pi device. The lamp changes to **BOOTSEL** with the chip name. The tool claims only the PICOBOOT interface, asks for exclusive access, reads the first 64 KB, follows the program's binary_info table and estimates the flash size.

3. Read the device row (chip, flash size, interface, program, stack pointer and reset vector) and the **Program info** tab: name, version, build date, address range, board, SDK and features. The screenshots below use the **Sample device**, which is invented data.

![Sample device with program information and the flash map](/wiki/shots/picoboot-sample.png)

4. Open **Pins** to see which GPIO the program declares, with the function and the name given in the source.

![Pin table from binary_info](/wiki/shots/picoboot-pins.png)

5. Open **Flash bytes** for the first 512 bytes of flash.

![Hex and ASCII view of the start of flash](/wiki/shots/picoboot-flash-bytes.png)

## How to inspect a file (no board needed)

1. Press **Open file**, click the file slot, or drop a \`.uf2\` or \`.bin\` on it. The **File** tab shows the family, the erase and program address ranges and the program information inside the file.

![A UF2 file opened without a board](/wiki/shots/picoboot-open-uf2.png)

2. A UF2 carries its own addresses. A \`.bin\` does not: type **Load .bin at offset** (hex with \`0x\`, or decimal) and watch the ranges and the flash map move.

![A .bin file placed at offset 0x100000](/wiki/shots/picoboot-bin-offset.png)

3. A damaged file is refused with the block number and file offset, and nothing is loaded.

![Error naming the damaged UF2 block](/wiki/shots/picoboot-bad-file.png)

## How to load and verify a program

1. Connect the board, open the file and check the **File** tab. The **File** lane of the flash map shows where it lands, next to what is on the board.

![Erase and program ranges of a file next to the program on the board](/wiki/shots/picoboot-file-plan.png)

2. Press **Load**. A confirmation lists every address range that will be erased. After you accept, the **Erase**, **Program** and **Verify** bars run in turn and the result line reads **Verify OK** or gives the number of differing bytes and the first address.

3. To check a board against a file without writing, open the file and press **Verify**. Only the file's bytes are compared.

4. Press **Reboot** to start the program. On an RP2350, **To BOOTSEL** returns to the boot ROM. The board disconnects either way.

## How to save or erase flash

1. Set the range under **Range for Save and Erase**. **Program only** fills in the size of the program on the board (from binary_info); **Whole flash** fills in the detected flash size.

![Range set to the program on the board](/wiki/shots/picoboot-range.png)

2. Press **Save flash**. The **Read** bar runs and the browser downloads a \`.bin\` of exactly that range.

3. Press **Erase** to clear the range. It is first widened to whole 4 KB sectors, and the confirmation names the widened range. Erased flash cannot be recovered, so save it first.

## Narrow windows

At phone or side-panel widths the panes stack in one column.

![The tool in a narrow window](/wiki/shots/picoboot-narrow.png)

## Panels and controls

| Control | What it does |
|---|---|
| Status lamp | Not connected, busy with the job name, BOOTSEL, Error, Unplugged or SAMPLE |
| Sample device | Invented RP2040 with 2 MB and a program; all board actions are off |
| Load | Erase the sectors the file touches, program, read back and compare |
| Verify | Compare flash with the file, no writing |
| Save flash | Download a range as \`.bin\` |
| Erase | Erase a range, after confirmation |
| Rescan | Read program information and flash size again |
| Flash map | Program on the board and the open file, to scale |
| Log | Every job and error; file contents are never logged |

## What Load does to flash

Flash is erased in 4 KB sectors and programmed in 256-byte pages padded with 0xFF. Anything else in an erased sector is lost. Sectors between two far-apart parts of a UF2 are left alone. The extra block that SDK-built RP2350 UF2 files carry at the top of the 16 MB window (erratum RP2350-E10) is skipped. A UF2 for the other chip family is refused.

## Limits

- Flash size is an estimate: smaller flash repeats through the address window, and the tool looks for the repeat. Blank flash gives no answer.
- The binary_info layout follows the pico-sdk as written from memory and is not checked against an SDK build. If a known program shows nothing, confirm with \`picotool info\`.
- Block devices, grouped entries and RP2350 high-GPIO pin entries are counted but not decoded.
- No OTP, EXEC, signing or partition table features. No Intel HEX or ELF input. No RAM images.
- No reboot to BOOTSEL on RP2040.
- Another program using PICOBOOT at the same time (picotool) will conflict.

## Troubleshooting

- **"no PICOBOOT vendor interface"**: the board is running its program. Unplug, hold BOOTSEL and plug it in again.
- **The board is not in the browser's list**: try another cable; some carry power only.
- **Claim error on Windows**: another driver holds the interface; see *What you need*.
- **Verify FAILED**: load again, then check the cable, the power and the address in the message.
- **"Bulk IN failed" or "Bulk OUT failed"**: the board stalled or left. Disconnect and reconnect in BOOTSEL mode.
- **reset vector "not in flash"**: the flash is blank or holds no normal program. Loading one fixes it.
- **Lamp reads Unplugged**: the board was removed. If that happened during Load or Erase, the flash is partly written; connect again in BOOTSEL mode and load again. The boot ROM is not in flash, so BOOTSEL still works.
`,
};
