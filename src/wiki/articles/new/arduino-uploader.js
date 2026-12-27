export default {
  id: 'arduino-uploader',
  toolId: 'arduino-uploader',
  category: 'core',
  title: 'Arduino Bootloader Uploader — write sketches through the board\'s own bootloader',
  summary: 'Uploads a compiled sketch (.hex or .bin) to an Arduino Uno, Nano, Pro Mini, Leonardo, Micro or Pro Micro through the bootloader already on the board, over its own Web Serial port. It writes and verifies page by page, can verify a board against a file without writing, and reads the flash back out to a .bin or .hex.',
  tags: ['Arduino', 'bootloader', 'Optiboot', 'Caterina', 'STK500', 'AVR109', 'Uno', 'Nano', 'Leonardo', 'Pro Micro', 'flash', 'Intel HEX', 'Web Serial', 'avrdude', 'verify'],
  readTime: '7 min read',
  content: `
# Arduino Bootloader Uploader

The **Arduino Bootloader Uploader** puts a compiled sketch onto an Arduino board through the bootloader that is already there. It stands in for the upload button and output panel of the Arduino IDE, or an avrdude front end: pick a board, open a .hex, upload, verify, read back. It needs no programmer and no ISP wiring. It opens its own serial port, separate from the shared serial connection in this app.

## What you need

- **Chrome or Edge on desktop**, from \`https://\` or \`localhost\`. Web Serial is not available in Firefox or Safari.
- A supported board and a USB data cable (some cables only carry power).
- Clone boards often use a **CH340** USB-serial chip. Windows may need its driver before a COM port appears.
- A compiled sketch: in the Arduino IDE use **Sketch > Export Compiled Binary** and take the .hex (not the one with "with_bootloader" in its name).
- The Arduino IDE's Serial Monitor, and anything else using the port, closed.

## Supported boards

| Preset | Protocol | Baud | Bootloader | Sketch area |
|---|---|---|---|---|
| Arduino Uno | STK500v1 (Optiboot) | 115200 | Optiboot, 512 bytes | 0x0000 to 0x7E00 |
| Arduino Nano, new bootloader | STK500v1 (Optiboot) | 115200 | Optiboot, 512 bytes | 0x0000 to 0x7E00 |
| Arduino Nano, old bootloader | STK500v1 (ATmegaBOOT) | 57600 | ATmegaBOOT, 2 KB | 0x0000 to 0x7800 |
| Arduino Pro Mini (ATmega328P) | STK500v1 (ATmegaBOOT) | 57600 | ATmegaBOOT, 2 KB | 0x0000 to 0x7800 |
| Arduino Leonardo | AVR109 (Caterina) | USB | Caterina, 4 KB | 0x0000 to 0x7000 |
| Arduino Micro | AVR109 (Caterina) | USB | Caterina, 4 KB | 0x0000 to 0x7000 |
| Arduino Pro Micro | AVR109 (Caterina) | USB | Caterina, 4 KB | 0x0000 to 0x7000 |

## Upload a sketch (Uno, Nano, Pro Mini)

1. Open the tool. The status lamp reads **No sketch** and the middle pane says what to load.

![The tool before a sketch is loaded](/wiki/shots/arduino-uploader-start.png)

2. Choose your board in the board list at the top left. The **Board** facts and the flash map change with it. The old Nano and most Pro Minis use 57600 baud.

![Old-bootloader Nano selected](/wiki/shots/arduino-uploader-board.png)

3. Press **Load .hex or .bin**, or drag the file onto the middle pane. The flash map shows how much of the sketch area it uses, **Sketch hex** shows its bytes, and the lamp reads **Sketch ready**.

![A sketch loaded, with its size on the flash map and its bytes in the hex view](/wiki/shots/arduino-uploader-loaded.png)

4. If the file is too big, the map turns red, the reason appears under the file name and the upload button stays disabled.

![A file that would overlap the bootloader is refused](/wiki/shots/arduino-uploader-toobig.png)

5. A damaged .hex is refused too, with the line number. Export it again from the IDE.

![A .hex with a wrong checksum is refused and the line is named](/wiki/shots/arduino-uploader-damaged.png)

6. Keep **Write and verify sketch** selected, press **Program board**, accept the confirmation and pick the board's port in the browser window. The tool resets the board (DTR/RTS pulse), syncs, checks the chip signature, writes page by page, reads every page back, compares, and starts the sketch. **Writing** and **Verifying** bars and the log are under **Output**; success is only reported after every page matched. The picture shows the made-up sample result.

![Output panel after an upload (sample board)](/wiki/shots/arduino-uploader-sample.png)

## Upload to a Leonardo, Micro or Pro Micro

Caterina bootloaders appear as a second USB serial port, so there are two port picks.

1. Choose the board preset and load the sketch. The button now reads **Step 1: start bootloader (1200-baud touch)**.

![Leonardo selected: step 1 of the two-step upload](/wiki/shots/arduino-uploader-caterina.png)

2. Press it, accept the confirmation (it is asked now, so that nothing delays step 2) and pick the board's **normal** port. The tool opens it at 1200 baud and closes it, which restarts the board into the bootloader.
3. Press **Step 2** straight away and pick the **new** port. The bootloader only waits about 8 seconds before it starts the old sketch again. No screenshot: this needs a board attached.

## Check a board against a file (Verify only)

1. Load the file and select **Verify only**. The button becomes **Verify board**. Nothing is written.

![Verify only selected](/wiki/shots/arduino-uploader-action.png)

2. Press **Verify board** and pick the port (two steps on Caterina boards). The tool compares the bytes in your file with the board. **Board flash** opens at the first difference, with differing bytes highlighted, and the lamp reads **Match** or **Mismatch**.

![A verify with six differing bytes highlighted (sample board)](/wiki/shots/arduino-uploader-verify.png)

## Back up the flash (Read flash back)

1. Select **Read flash back**, press **Read flash** and pick the port. All 32768 bytes are read.
2. Open **Board flash**, then press **Save .bin** or **Save .hex**.

![A full read-back with the save buttons (sample board)](/wiki/shots/arduino-uploader-read.png)

The read covers the bootloader area as well. The tool shows what the bootloader returns and does not check it against anything.

## Explore without a board

Press **Sample board**. The lamp reads **SAMPLE**, a banner says the data is made up, and switching between the three actions shows an example result for each. Upload, load and board choice are disabled until you press **Exit sample**.

## Get the avrdude command

Open the **avrdude** tab for the command that does the selected job, then press **Copy command**. Replace PORT with your port name. On Caterina boards you still have to do the 1200-baud touch first.

![The matching avrdude command](/wiki/shots/arduino-uploader-avrdude.png)

## Panels and controls

| Control | What it does |
|---|---|
| Status lamp | No sketch, Sketch ready, Does not fit, Writing / Verifying / Reading with a percentage, Verified, Match, Mismatch, Read OK, Failed, Board unplugged, SAMPLE |
| Flash map | Sketch size against the sketch area, with the bootloader region at the top of flash |
| Sketch hex / Board flash | 256 bytes per screen, with arrows to page |
| Stop | Appears during a run and ends it at the next page |
| Output | Result, progress bars and log; **Copy**, **Save log**, **Clear** |

In a narrow window the panes stack.

![The tool in a narrow window](/wiki/shots/arduino-uploader-narrow.png)

## Limits

- Fuses, lock bits, EEPROM and the bootloader are never written. There is no ISP programming and no chip erase.
- AVR109 has no signature command, so on Caterina boards the signature shown is the datasheet value.
- Only the presets above. No compiling: bring a .hex or .bin. A .bin is written from address 0. UF2 and ELF files are refused.
- The browser does not tell the page the port's name, so check the entry you pick.
- Stopping an upload can leave a partly written sketch. Upload again before using it.

## Troubleshooting

- **"The board did not answer the STK500v1 sync."** Check power and cable, try the other Nano preset (115200 or 57600), and close other programs using the port.
- **"The board reports signature ..."** The preset does not match the chip. Nothing was written.
- **"The port answered ... instead of CATERIN."** Step 2 was given the normal port. Start again from step 1.
- **No new port at step 2.** Press RESET (twice quickly on a Pro Micro) to start the bootloader by hand, then pick it at step 2 (press step 1 first if the button still says Step 1).
- **"Verify failed at 0x..."** Upload again. If it repeats, check the cable, USB port and driver.
- **"Line N of the .hex file ..."** The file is damaged or cut short. Export it again.
- **"... is using this device."** Another tool in this app holds the port. Disconnect it there, or accept the take-over.

## Related tools

- **AVR ISP** programs through the ISP header and can burn bootloaders and set fuses.
- **Terminal** shows the sketch's serial output. This tool closes its port when a run ends.
`,
};
