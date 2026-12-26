import React, { useState, useEffect } from 'react';
import { 
  HelpCircle, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Lightbulb, 
  CheckCircle2, 
  AlertTriangle,
  Zap,
  Info,
  BookOpen
} from 'lucide-react';

export const TOOL_GUIDES = {
  'usb-rea': {
    title: 'USB Protocol RE: Capture Analyser',
    shortDesc: 'Decode a usbmon or USBPcap capture and infer the vendor protocol from the actions you noted.',
    steps: [
      'No capture yet? Press "Load example" to explore a made-up fan controller (labelled SAMPLE).',
      'Record the vendor app with Wireshark (USBPcap or usbmon), noting each action in the Marker view just before you click it.',
      'Press "Open capture", then in the Session view load the actions JSON (or switch to Labels only) and press "Infer protocol".',
      'In Packets, pick a row to see its decoded tree and bytes; Commands shows what every byte of each command does.',
      'Take the results from Report, Driver, Dissector or JSON with Copy or Download.'
    ],
    tips: [
      'Record at least 3 values of each setting, or a number cannot be fitted.',
      'If no action matches, the marker clock and the capture clock differ: set "Timestamp offset (s)".',
      'Descriptors and the VID:PID are only in the capture if recording started before the device was plugged in.',
      'The capture is analysed in the page. Only the optional OpenDeviceDB lookup goes online, with the VID:PID.'
    ],
    shortcuts: 'Arrow keys and Page Up/Down move through the packet list'
  },
  fido2: {
    title: 'FIDO2 Security Key',
    shortDesc: 'Read a security key (model, options, limits, PIN attempts) and test it in a WebAuthn lab.',
    steps: [
      'To read the key itself, start Chrome or Edge with --disable-hid-blocklist for this session only, then click "Read security key (WebHID)".',
      'Read the key card on the left and the options, algorithms and limits tables on the right; "Export report" saves them as JSON.',
      'Use Ping, Wink or Identify to check which key you are talking to.',
      'Open the "WebAuthn lab" tab (no flag needed), register a test credential, then authenticate with it.',
      'No key to hand? Click "Sample device" to fill every panel with labelled sample data.'
    ],
    tips: [
      'The tool is read-only on the key: it never changes the PIN, resets the key or lists stored credentials.',
      'Leave "Discoverable" unticked unless you mean to use one of the key\'s limited passkey slots.'
    ]
  },
  'intel-modal': {
    title: 'Chip Intelligence',
    shortDesc: 'Look up a USB VID:PID, hardware ID, chip, vendor or class code and read its spec sheet.',
    steps: [
      'Type or paste a VID:PID, a Windows hardware ID or a chip name into the search box.',
      'Press "Look up" or click a row to open the spec sheet.',
      'Copy the VID:PID, hardware ID, udev rule or spec sheet.',
      'Use "Paste device list" to decode lsusb or usbipd output in one go.'
    ],
    tips: [
      'Category buttons filter the curated parts only.',
      'Voltage and auto-reset are shown only for curated parts; check the datasheet before wiring.'
    ]
  },
  hid: {
    title: 'HID Inspector',
    shortDesc: 'Monitor a HID device: named buttons and axes, report rate, record and playback, output and feature reports, descriptor decoder.',
    steps: [
      'Press "Open HID device" and pick a gamepad, macro pad or vendor gadget, or press "Load sample device" to explore without hardware.',
      'Move sticks and press buttons; watch the bytes, lamps, sticks, value bars and report rate. The tree on the left shows each usage live.',
      'Press "Record", use the device, "Stop recording", then "Play" or "Save".',
      'Use the right-hand column to send output reports or get and set feature reports.',
      'Open the "Decoder" tab to paste a report descriptor as hex, or "Descriptor" to see the open device\'s reports.'
    ],
    tips: [
      'Chrome hides keyboard, mouse and security-key collections from web pages.',
      'Many devices report only when something changes, so keep a stick moving while measuring rate.',
      'The item listing on the Descriptor tab is reconstructed; WebHID does not expose raw descriptor bytes.'
    ],
    shortcuts: 'WebHID (Chrome / Edge)'
  },
  'mass-storage': {
    title: 'Mass Storage Inspector',
    shortDesc: 'Read-only forensic imager: evidence tree, deleted files, hex viewer and search, MD5 / SHA-1 / SHA-256, file carving.',
    steps: [
      'Press "Open image" and pick a raw disk image (.img, .dd, .raw, .bin), or "Load example image" to explore with a made-up disk.',
      'Pick a partition or folder in the evidence tree. Deleted files are marked; "SAVE" or "RECOVER" downloads one.',
      'Press "Hash ..." for MD5, SHA-1 and SHA-256, then paste an expected value in the bottom strip to compare.',
      'Select "Unallocated space" and press "Carve free space" to find files by their signatures.',
      'Use the viewer to read any sector or search the whole disk for text or hex; "Export listing" saves a CSV.'
    ],
    tips: [
      'Chrome blocks WebUSB from the mass-storage class on most systems, so "Live drive" is experimental; make an image instead.',
      'Recovered deleted files are assumed contiguous: open each one before relying on it.',
      'No WRITE command exists: neither the drive nor the image file is changed.'
    ],
    shortcuts: 'Enter in the LBA box reads; Enter in the search box finds the next match'
  },
  flasher: {
    title: 'Firmware Flasher & Partition Engine',
    shortDesc: 'Program binary images (.bin, .hex, .uf2) into microcontroller flash at hexadecimal offsets.',
    steps: [
      'Click "CONNECT" in the top bar to select your USB-UART serial port.',
      'Select a memory layout preset (e.g. ESP32 Classic, ESP32-S3/C3, or ESP8266).',
      'Drag and drop your firmware files (.bin, .hex, or .uf2) into the partition slots.',
      'Verify the hex offset for each partition (e.g. Bootloader @ 0x1000, App @ 0x10000).',
      'Click "FLASH PARTITIONS" and monitor the progress bar and checksum verification.'
    ],
    tips: [
      'If you see "Timed out waiting for packet header", hold the physical BOOT/IO0 button on your board while clicking Flash, then release it once flashing starts.',
      'Intel HEX and UF2 files automatically detect their starting address.',
      'Adjust the Reset & Boot timing sliders in the flasher settings if your dev board uses slow capacitors.'
    ],
    shortcuts: 'Use Alt+1 for Flasher workspace'
  },
  terminal: {
    title: 'Terminal & Console',
    shortDesc: 'Serial terminal with line, hex and timing views, macros, capture to file, baud scan and a checksummed frame sender.',
    steps: [
      'Set baud and framing in the settings strip, then press "Connect port". With no hardware, press "Replay sample log".',
      'Read the log as STREAM, LINES, HEX or a timing table; filter RX/TX and search with plain text or a regex.',
      'Type in the send bar and press Enter. "TX end" picks CRLF, LF, CR, none or hex bytes.',
      'Press "Capture to file" to write every received byte to disk.',
      'Garbled text? Open "Baud Hunter", run a scan and press "Apply" on the readable rate.'
    ],
    tips: [
      'Press "TOOLS" for macros, highlight rules, paced file sending and local echo.',
      'Switch to "Interactive" for shells and REPLs: keys go straight to the device.',
      'Ctrl+L clears the log while the console has focus.'
    ],
    shortcuts: 'Use Alt+2 for Terminal workspace'
  },
  hardware: {
    title: 'Hardware & Bootloader Strapping Controls',
    shortDesc: 'DTR/RTS front panel: line switches and lamps, reset and bootloader push buttons with a timing diagram, and an autoboot prompt catcher.',
    steps: [
      'Plug in a USB-UART adapter and press "Connect port". Profiles and timing diagrams can be explored without one.',
      'Pick a platform key (ESP32, ESP8266, ESP32-S/C, Arduino, STM32, RP2040), check the diagram, then press "Enter bootloader" or "Reset board".',
      'Flip the DTR and RTS rockers, send a UART break, and watch the CTS, DSR, DCD and RI lamps.',
      'Open "Prompt catcher", press "Start catcher", then power-cycle the target to halt U-Boot autoboot.',
      'Build your own pulse train in "Sequence editor"; "Line log" keeps a timed record.'
    ],
    tips: [
      'The catcher stops by itself at a prompt such as "=>" or "u-boot>", or after the "Give up after" time.',
      'Asserted lines usually pull the pin LOW. Use "Invert DTR/RTS polarity" if your circuit is the other way round.',
      'Bluetooth serial links have no DTR, RTS or break lines.'
    ],
    shortcuts: 'Use Alt+3 for Hardware workspace'
  },
  plotter: {
    title: 'Oscilloscope & Multi-Channel Serial Plotter',
    shortDesc: 'A scope front end for numeric serial data with trigger, cursors, measurements and export.',
    steps: [
      'Print one line per sample from your board ("24.5,60.1" or "temp:25 hum:60"), or press Load sample or Open CSV to explore without hardware.',
      'Press CONNECT in the top bar at your firmware\'s baud rate. Stop freezes the display while samples keep recording.',
      'Name, colour and scale each channel in the Channels strip; give a channel its own /div to overlay very different signals.',
      'Set an edge trigger or press Autoset, then use Cursors and the Measurements tab; export CSV or PNG.'
    ],
    tips: [
      'Trigger level is in the raw units your board sends.',
      'Set Rate Hz when you know the real sample rate: timestamps are taken as data reaches the browser.',
      'Wheel zooms, drag pans, double-click resets the view.'
    ],
    shortcuts: 'Use Alt+4 for Telemetry workspace'
  },
  hex: {
    title: 'Hex Stream Inspector',
    shortDesc: 'Live 8-byte and 16-byte hexdump inspector with byte breakdown, ASCII decode, and search.',
    steps: [
      'Connect your device to begin streaming raw UART packets.',
      'Incoming RX bytes appear in cyan; outgoing TX bytes appear in amber.',
      'Hover over any byte to see its offset, hexadecimal, decimal, binary, and ASCII values.',
      'Use the search bar to locate specific hex byte sequences (e.g. 55 AA 01).',
      'Click "HEX" or "C[]" to copy displayed data directly to your clipboard.'
    ],
    tips: [
      'Toggle between 8-byte and 16-byte grid views depending on your screen size.',
      'Click the auto-scroll arrow to follow new incoming bytes automatically.'
    ],
    shortcuts: 'Inspect raw UART byte telemetry'
  },
  packets: {
    title: 'Binary Packet Framer & Protocol Decoder',
    shortDesc: 'Slice raw serial streams into discrete packets using SLIP, COBS, or custom start/end delimiters.',
    steps: [
      'Select your framing protocol (SLIP 0xC0, COBS 0x00, or Custom Delimiters).',
      'Incoming stream is automatically segmented into numbered packet frames.',
      'Inspect frame headers, payload bytes, and CRC integrity.',
      'Export parsed packet buffers for protocol reverse engineering.'
    ],
    tips: [
      'SLIP framing (0xC0 delimiters) is the protocol used by ESP32 ROM bootloader.',
      'COBS eliminates delimiter bytes from the payload with zero overhead.'
    ],
    shortcuts: 'Protocol analysis & packet carving'
  },
  bridge: {
    title: 'MitM Serial Bridge (Serial Tap)',
    shortDesc: 'Sit between two serial devices: forward their traffic and read it on one timestamped, colour-coded timeline.',
    steps: [
      'Plug in two USB-serial adapters, one wired to each device (TX to RX, RX to TX, common ground).',
      'Press Connect on port A, then "+ Add serial port" for port B, and set both line settings to match the devices.',
      'Press "START MitM BRIDGE". A to B traffic is sky blue, B to A amber.',
      'Select a row for its hex dump; filter, search, pause or change the frame gap as needed.',
      'Optionally inject bytes, or add delay, replace and drop rules in the Rules tab.',
      'Export the capture as JSON, CSV or PCAP. "Open" reloads a JSON capture.'
    ],
    tips: [
      'No hardware? "Sample device" replays a made-up AT-command exchange.',
      'Pause freezes the view only; the bridge keeps forwarding.'
    ],
    shortcuts: 'Man-in-the-Middle serial sniffer'
  },
  ubx: {
    title: 'u-blox GPS Configurator (UBX)',
    shortDesc: 'Query and configure u-blox GPS/GNSS modules (NEO-6M, NEO-7M, NEO-8M) using binary UBX protocol.',
    steps: [
      'Connect GPS module UART lines (TX to RX, RX to TX) at 9600 bps.',
      'Click "Query Receiver Info" to fetch hardware model and ROM version.',
      'Select a navigation update rate (1Hz, 5Hz, or 10Hz) and click Apply.',
      'Configure UART port baud rate or toggle specific NMEA output sentences.',
      'Click "Save to BBR/Flash" (UBX-CFG-CFG) to make settings permanent across reboots.'
    ],
    tips: [
      'Default factory baud rate for u-blox modules is 9600 bps.',
      'Increase baud rate to 115200 before configuring 5Hz or 10Hz update rates.'
    ],
    shortcuts: 'u-blox GNSS hardware tuning'
  },
  micropython: {
    title: 'MicroPython Files',
    shortDesc: 'Browse, edit and run the files on a MicroPython or CircuitPython board, with a REPL console.',
    steps: [
      'Connect the board with CONNECT in the header (usually 115200 baud), or press Load sample board to look around.',
      'Press Scan files to list the flash and free space. This interrupts a running program.',
      'Click a file to open it in a tab, edit it, and press Save (Ctrl-S).',
      'Press Run (F5) to run the open tab; Stop sends Ctrl-C.',
      'Use Upload, Download (a folder downloads as a zip), New folder, Rename and Delete on the tree.',
      'Open Packages (mip) to install libraries into /lib.'
    ],
    tips: [
      'The >>> prompt under the editor is the board\'s REPL: Up/Down for history, Ctrl-D to soft reset.',
      'Files that are not UTF-8 text open read-only as hex.'
    ],
    shortcuts: 'F5 or Ctrl-Enter: Run. Ctrl-S: Save.'
  },
  improv: {
    title: 'Improv Wi-Fi Serial Provisioner',
    shortDesc: 'Give a board your Wi-Fi network over USB serial: Improv protocol, with MicroPython and ESP-AT fallbacks.',
    steps: [
      'Plug the board in and press "Connect port". In Improv mode the device card fills in by itself.',
      'Press "Scan networks", then click your network (or type a hidden one).',
      'Enter the password and press "Provision".',
      'Watch the stepper reach Done, then copy or open the device address.',
      'No board? "Sample device" walks the whole wizard with invented data.'
    ],
    tips: [
      'Most ESP chips join 2.4 GHz networks only.',
      'The protocol log shows each packet and its checksum status; the password is masked.'
    ],
    shortcuts: 'Enter in the password field provisions'
  },
  telemetry: {
    title: 'Telemetry Gauges',
    shortDesc: 'Instrument cluster for numbers printed over serial: dials, bars, digits, alarm limits and log review.',
    steps: [
      'Have your firmware print lines such as "speed=45 volts=12.4 rpm=3200", a JSON object, or comma-separated numbers.',
      'Set the baud rate and connect in the header. Each key gets its own gauge.',
      'Click a gauge and set its name, unit, range and warn / alarm limits under Channel mapping.',
      'Use Open log to review a saved capture, or Load sample to explore without hardware.'
    ],
    tips: [
      'Gauges show dashes until a value arrives.',
      'Save layout keeps your channel mapping in a JSON file.'
    ],
    shortcuts: 'Layout presets: Cluster, Dials, Bars, Digits'
  },
  wardrive: {
    title: 'GPS Wardriver & NMEA Sentence Tracker',
    shortDesc: 'Parse NMEA 0183 GPS sentences ($GPRMC, $GPGGA, $GPGSV), monitor fixes, and log tracks.',
    steps: [
      'Connect your GPS receiver at 9600 bps.',
      'Incoming NMEA sentences are automatically decoded into Latitude, Longitude, Altitude, and Speed.',
      'Monitor satellite constellation lock and Dilution of Precision (DOP).',
      'Click "Export GPX / CSV" to save waypoints for mapping in Google Earth or QGIS.'
    ],
    tips: [
      'GPS receivers require an outdoor view of the open sky to acquire a satellite lock.',
      'A 3D fix requires signals from at least 4 satellites.'
    ],
    shortcuts: 'Geospatial GPS logging'
  },
  alerts: {
    title: 'Crash & Panic Alerts',
    shortDesc: 'Serial alarm annunciator: latching tiles for panics, faults, watchdog resets and brownouts, with decoded backtraces.',
    steps: [
      'Connect the port in the header, or use "Open log" for a saved capture, or "Replay sample crash log".',
      'A tile flashes on a match. Click the incident to read the captured lines, then open "Decoded".',
      'Press "Load ELF" to turn backtrace addresses into function names.',
      'Acknowledge the alarm, then "Export report" to keep it. Add your own triggers under "Signature rules".'
    ],
    tips: [
      'Press "Lamp test" once so the browser is allowed to play the alarm sound.',
      'Raise "After" if a register dump is cut off.'
    ],
    shortcuts: 'Automatic firmware crash analysis'
  },
  automation: {
    title: 'Test Runner & Automated Scripting',
    shortDesc: 'Run automated JavaScript test routines with send/expect assertions over UART.',
    steps: [
      'Write or load a test sequence with `send("command")` and `expect("expected response")`.',
      'Click "RUN TEST SUITE" to execute the test script automatically.',
      'Watch live assertion status and timing benchmarks.',
      'Export automated PASS/FAIL test validation reports.'
    ],
    tips: [
      'Ideal for automated factory testing, production flashing validation, and regression suites.',
      'Set custom timeouts for slow bootup operations.'
    ],
    shortcuts: 'Automated QA testing'
  },
  'usb-inspector': {
    title: 'USB Explorer & Autopsy',
    shortDesc: 'Descriptor tree viewer with field decode and hex, plus a raw-transfer console.',
    steps: [
      'Choose "Device tree", then press "Inspect a USB device" (or "Load sample device" to explore without hardware).',
      'Click a row in the tree to decode that descriptor; click a field to highlight its bytes.',
      'Use "Pin", load a second device or descriptors file, then "Compare".',
      'Press "To console" to claim an interface and send or listen on its endpoints.'
    ],
    tips: [
      '"Open file" reads a Linux sysfs descriptors file, a hex dump or a JSON export.',
      'The Device tree view never writes to the device.'
    ],
    shortcuts: 'USB-SCOPE device tree'
  },
  autopsy: {
    title: 'USB Recon & Device Autopsy',
    shortDesc: 'Raw-transfer console and bootloader knocks for unknown USB hardware.',
    steps: [
      'Choose "Raw console" and press "INTERROGATE ANY USB DEVICE".',
      'Pick an endpoint, then claim its interface.',
      'Press "SEND BYTES" (OUT) or "LISTEN" (IN); save the log as CSV.',
      'For bootloader entry, open "Boot knocks", pick a sequence and run it.'
    ],
    tips: [
      'IN endpoints have addresses from 0x80 up; OUT endpoints below that.',
      'Serial knocks need the app serial connection.'
    ],
    shortcuts: 'Hardware reverse-engineering'
  },
  'esp-dump': {
    title: 'Silicon Memory Dump & eFuse Inspector',
    shortDesc: 'Low-level inspector for reading ESP32 eFuse security registers, MAC address, and raw SPI flash.',
    steps: [
      'Connect your ESP32 and enter ROM bootloader mode.',
      'Click "Read eFuse Table" to inspect Secure Boot, Flash Encryption, and Chip Revision.',
      'Specify a start memory address and length (e.g. 0x1000, 4KB) to dump raw flash bytes to file.'
    ],
    tips: [
      'eFuse values are burned irreversibly into silicon. This tool only reads their state safely.',
      'Use flash hexdump to inspect partition tables and NVS encryption keys.'
    ],
    shortcuts: 'Silicon hardware introspection'
  },
  setup: {
    title: 'Linux Permissions & Bridge Drivers Setup',
    shortDesc: 'Troubleshooting guide for Linux dialout groups, udev rules, and USB-to-UART bridge drivers.',
    steps: [
      'If you encounter "Permission Denied" on Linux, copy the `sudo usermod -a -G dialout $USER` command.',
      'Alternatively, apply the universal `udev` rule to grant read/write access without logging out.',
      'On Windows, download the matching driver for your bridge chip (CH340, CP2102, FTDI, PL2303).',
      'Review the troubleshooting checklist for capacitor issues and port locks.'
    ],
    tips: [
      'Only one application can open a COM port at a time. Close Arduino IDE or Cura if the port is busy.',
      'Use Chrome, Edge, or Opera for native Web Serial API support.'
    ],
    shortcuts: 'Use Alt+6 for Setup workspace'
  },
  ch341a: {
    title: 'CH341A USB SPI/I2C BIOS & Flash Programmer',
    shortDesc: 'Directly unbrick motherboards, GPUs, and routers by reading and writing 24/25 series SPI NOR Flash.',
    steps: [
      'Set the physical jumper on your CH341A programmer to pins 2-3 (Parallel / SPI mode).',
      'Click "CONNECT CH341A (WEBUSB)" or select "DEMO SIMULATION" to test.',
      'Click "READ JEDEC ID" to auto-detect your Winbond, Macronix, or GigaDevice flash chip.',
      'Click "DUMP FLASH" to read memory directly into the interactive browser Hex Viewer.',
      'Load a replacement BIOS image (.bin) and click "WRITE BUFFER TO FLASH" to program and verify.'
    ],
    tips: [
      'Ensure the chip pin 1 (marked with a small circle dot) matches pin 1 on the ZIF socket or SOIC8 test clip.',
      'Always save a backup dump of the original chip before erasing or writing.',
      '3.3V vs 5V: Standard CH341A black boards output 5V on data lines unless modified with a 3.3V LDO fix.'
    ],
    shortcuts: 'BIOS & SPI Flash unbricker'
  },
  'cmsis-dap': {
    title: 'CMSIS-DAP / ARM Cortex-M SWD Debugger',
    shortDesc: 'Debug and program ARM Cortex-M microcontrollers (STM32, RP2040, nRF52, micro:bit) through a CMSIS-DAP probe.',
    steps: [
      'Wire the probe (Raspberry Pi Debug Probe, DAPLink, LPC-Link2, EDBG) to SWDIO, SWCLK and GND of the target, then click "CONNECT PROBE".',
      'HALT, STEP and RESET the core; click a register to change it, or write words in the memory table.',
      'RTT CONSOLE: start it while the firmware runs to see its SEGGER RTT output and type into its input channel.',
      'FLASH: open the chip's CMSIS-Pack (.pack) or a .FLM, pick the device, choose a .bin/.hex/.elf and PROGRAM FLASH.',
      'BREAK / WATCH: set hardware breakpoints and data watchpoints; DUMP saves any memory range to a file.'
    ],
    tips: [
      'RTT needs no extra pins and works on every Cortex-M; SWO needs the SWO pin and an M3/M4/M7/M33 core.',
      'For SWO, enter the real core clock: the baud rate divider is computed from it.',
      'Flash algorithms run from target RAM: the pack supplies the RAM address, or use the start of SRAM (often 0x20000000).',
      'Flash begins at 0x08000000 on STM32, 0x10000000 on RP2040 and 0x00000000 on nRF52.'
    ],
    shortcuts: 'ARM CoreSight SWD debugging'
  },
  'can-bus': {
    title: 'Automotive CAN Bus & OBD-II Diagnostic Deck',
    shortDesc: 'Sniff and decode CAN with DBC files, transmit and replay frames, read OBD-II data and run UDS diagnostics.',
    steps: [
      'Connect a USB-CAN adapter that speaks SLCAN (CANable, Candlelight with slcan firmware) over serial.',
      'Select the bus bit rate (500 kbps for most car powertrain buses, 125 kbps for many body buses) and START SNIFFER.',
      'LOAD DBC to see named messages and signal values under each row; filter with "1DC, 200-2FF, !7DF".',
      'OBD-II: live gauges, VIN, a scan of every supported PID and trouble codes. UDS: sessions, identification DIDs, DTCs, raw requests.',
      'Record & Replay: record traffic, export candump .log or CSV, open candump logs from Linux, and replay with the original timing.'
    ],
    tips: [
      'CAN needs 120-ohm termination at both ends of CAN_H / CAN_L; the OBD-II port of a car is already terminated.',
      'Bytes that change flash amber; tick "changing only" to hide static frames while you press a button in the car.',
      'Open DBC files for many cars are in the opendbc project (github.com/commaai/opendbc).',
      'TEST SIMULATION runs a simulated ECU, so OBD, UDS and DBC decoding can be tried without a car.'
    ],
    shortcuts: 'CAN sniffer, DBC, OBD-II & UDS'
  },
  'logic-analyzer': {
    title: '24MHz 8-Channel USB Logic Analyzer',
    shortDesc: 'Capture 8 digital channels from a SUMP device or an fx2lafw board, decode eight protocols, and swap captures with PulseView.',
    steps: [
      'Connect a SUMP device over serial, or an FX2 "24MHz 8CH" board over USB (load fx2lafw firmware if asked). Or open a .vcd / .sr file.',
      'Pick the sample rate and depth, then click "CAPTURE SIGNAL".',
      'Choose a decoder tab (I2C, UART, SPI, 1-Wire, CAN, WS2812, IR, SWD) and map it to your channels. Decoded bytes appear under the waveforms and in the table.',
      'Click a decoded row to jump to it. Click the waveform to set cursor A, shift-click for cursor B.',
      'Use FIND to step through edges, glitches or channel patterns; export VCD, PulseView .sr or the decoded table as CSV.'
    ],
    tips: [
      'Sample at least 4x the fastest signal: 4 MS/s for 400 kHz I2C or 500 kbit/s CAN, 8 MS/s or more for WS2812.',
      'For CAN, probe the RX pin of the transceiver (logic level), not CANH/CANL.',
      'UART AUTO-BAUD guesses the rate from the shortest pulses; it needs a few bytes with alternating bits.',
      'Ctrl + mouse wheel zooms, plain wheel pans.'
    ],
    shortcuts: 'Digital waveform analysis & decoding'
  },
  'usb-pd': {
    title: 'PD Trigger (STUSB4500 through a Bus Pirate)',
    shortDesc: 'Request 5-20 V from a USB-C charger, read the contract, log an optional INA219/INA226 meter, decode PD messages and edit the power-up PDOs.',
    steps: [
      'Wire Bus Pirate MOSI to SDA, CLK to SCL, GND to GND and Vpu to 3.3 V, then plug the charger into the board (see the Wiring tab).',
      'Press "Connect" and choose the Bus Pirate port, or press "Sample device" to explore without hardware.',
      'Set the output limit, then press a voltage key or type volts and amps and press "Request".',
      'Meter log tab: add an INA219 or INA226 to see measured volts, amps, mAh and mWh, and export CSV.',
      'NVM memory tab: read, back up, then change and write the PDOs the board asks for at power-up.'
    ],
    tips: [
      'Without a meter the displays show the negotiated contract, not a measurement. Check the output with a multimeter.',
      'Source capabilities tab decodes messages you paste; the STUSB4500 cannot report the charger\'s list.',
      'Fixed voltages only: no PPS or EPR.'
    ],
    shortcuts: 'USB-C PD trigger, meter log and PD message decoder'
  },
  android: {
    title: 'Android Device Manager (ADB & Fastboot)',
    shortDesc: 'Manage a phone over WebUSB: shell, files, apps, logcat, screen, sideload, and fastboot flashing and slots.',
    steps: [
      'Turn on USB debugging (for ADB) or boot to the bootloader (for Fastboot), then plug in.',
      'Pick ADB or Fastboot in the device strip and press Connect, or "Load sample device" to explore.',
      'ADB sections: Info, Shell, Files, Apps, Logcat, Screen, Wireless, Sideload.',
      'Fastboot sections: Info, Flash, Factory, Slots, Unlock, Reboot.'
    ],
    tips: [
      'Run "adb kill-server" first: only one program can own the phone.',
      'Unlocking the bootloader erases all user data.'
    ],
    shortcuts: 'Android device manager'
  },
  'bus-explorer': {
    title: 'I2C & SPI Multi-Protocol Bus Explorer & Sensor Identifier',
    shortDesc: '1-click I2C bus scanner (0x08 - 0x77), automatic chip identification, and interactive live register read/write.',
    steps: [
      'Connect your I2C/SPI adapter (Bus Pirate, FT232H, or microcontroller bridge) to the target sensor.',
      'Click "CONNECT BUS EXPLORER" or start in demo simulation mode.',
      'Click "SCAN I2C BUS (7-BIT SWEEP)" to scan addresses from 0x08 to 0x77.',
      'Click any green detected address in the hex matrix to view its chip name and specs.',
      'Inspect the live 32-byte register table or enter a register address to write values.'
    ],
    tips: [
      'I2C requires 4.7kΩ pull-up resistors on both SDA and SCL lines to 3.3V.',
      'Address 0x68 is commonly shared between MPU-6050 and DS3231 RTCs.',
      'Click "REFRESH REGISTERS" to re-read volatile accelerometer and sensor registers.'
    ],
    shortcuts: 'I2C/SPI bus scanner & register inspector'
  },
  'jtag-programmer': {
    title: 'JTAG Boundary Scanner & SVF / CPLD Bitstream Player',
    shortDesc: 'Scan JTAG TAP chains, identify FPGA/CPLD IDCODEs, sample pin boundary states, and execute .svf bitstreams.',
    steps: [
      'Connect your JTAG programmer (FT2232H, ESP32-S3 JTAG, or Pico) to TMS, TCK, TDI, and TDO.',
      'Click "CONNECT JTAG" or choose "FT2232H DEMO".',
      'Click "SCAN JTAG CHAIN" to shift 32 bits into the DR register and read the hardware IDCODE.',
      'Load or paste a .svf bitstream script and click "EXECUTE SVF SEQUENCE" to program your FPGA or CPLD.',
      'Review the boundary scan matrix to inspect physical I/O pin levels across the chip.'
    ],
    tips: [
      'Keep JTAG wire leads under 15cm (6 inches) to prevent signal ringing at 10MHz+ TCK.',
      'If chain scan returns 0x00000000 or 0xFFFFFFFF, check TDO and TDI continuity.',
      'SVF player verifies expected TDO responses against the mask after each SDR shift.'
    ],
    shortcuts: 'JTAG chain scan & SVF player'
  },
  'modbus-rtu': {
    title: 'Modbus RTU & RS-485 Master',
    shortDesc: 'Poll coils, discrete inputs, holding and input registers over a USB-RS485 adapter, decode them and watch the frames.',
    steps: [
      'Wire A, B and ground to the device and click "Open serial port" (or "Sample device" to explore without hardware).',
      'Set Slave ID, baud, parity, stop bits and RTU or ASCII framing to match the device.',
      'Pick the read function (01-04), address and quantity, then click "Connect".',
      'Click "Start polling" or "Poll once"; choose type and byte order per row and name the registers.',
      'Use the Traffic tab to check CRC results and exception codes.',
      'Write with 05, 06, 15 or 16, or double-click a value; the dialog shows the exact frame before sending.',
      'Save the register map on the Maps tab; use Bus tools to scan slave IDs or detect line settings.'
    ],
    tips: [
      'If nothing answers, swap A and B, then check slave ID, baud and parity.',
      'Exception 02 often means the manual numbers registers from 1 or 40001 while the protocol starts at 0.',
      'RS-485 needs a 120 ohm terminator at both ends of long runs.'
    ],
    shortcuts: 'Modbus master and register poller'
  },
  'avr-isp': {
    title: 'AVR & Microchip UPDI / ISP Bootloader & Fuse Programmer',
    shortDesc: 'Recover bricked Arduino Uno/Mega/Nano boards, burn Optiboot bootloader, and configure clock/BOD fuses.',
    steps: [
      'Connect your ISP programmer (USBasp or Arduino as ISP) to the 6-pin ICSP header.',
      'Click "CONNECT AVR ISP" to read the 3-byte chip signature (e.g. 0x1E950F for ATmega328P).',
      'Inspect the active LFUSE, HFUSE, EFUSE, and Lock bits.',
      'Edit fuse hex values to change clock source (16MHz crystal vs internal 8MHz RC) or BOD level.',
      'Click "BURN OPTIBOOT BOOTLOADER" to restore an unprogrammed or corrupted chip in 2 seconds.'
    ],
    tips: [
      'WARNING: Never disable the RSTDISBL fuse (Reset Pin Disable) unless using a High-Voltage programmer.',
      'Optiboot bootloader operates at 115200 bps and takes only 512 bytes of flash memory.',
      'Ensure the target board is powered with 5V or 3.3V during ISP programming.'
    ],
    shortcuts: 'AVR ISP bootloader & fuse editor'
  },
  'rfid-nfc': {
    title: 'RFID / NFC Badge Deck & Proxmark3 Companion',
    shortDesc: 'Read, decode, and clone 125kHz LF badges (EM4100, HID Prox) and 13.56MHz NFC smart cards (Mifare Classic 1K, NTAG215).',
    steps: [
      'Connect your Proxmark3 or USB CCID contactless smart card reader.',
      'Select carrier band: "125 kHz (LF)" for access keyfobs or "13.56 MHz (HF)" for NFC cards.',
      'Click "SCAN PROXIMITY CARD" to interrogate the RF field.',
      'View decoded UID, chip technology, and HID Wiegand Facility Code / Card Number.',
      'For 125kHz badges, click "CLONE BADGE TO T5577" to write into a rewritable transponder.',
      'For 13.56MHz cards, inspect all 16 memory sectors with Key A/B and access bits.'
    ],
    tips: [
      'T5577 chips can emulate EM4100, HID Prox, and Indala badges on the same hardware.',
      'Standard factory Mifare Classic 1K keys are typically 0xFFFFFFFFFFFF or 0xA0A1A2A3A4A5.',
      'Keep cards parallel to the antenna at a distance of 1–3cm for clean resonance.'
    ],
    shortcuts: 'RFID & NFC badge cloner'
  },
  'mayhem': {
    title: 'PortaPack Mayhem & HackRF One Suite',
    shortDesc: 'Live HackRF One receiver over WebUSB (libhackrf): averaged FFT spectrum + waterfall you can zoom and pan, click-to-tune channel audio (WFM/NFM/AM/USB/LSB) with squelch, AGC, 2–20 MHz spans, a wideband sweep drawn into the same display, ADS-B, and a raw IQ recorder. A PortaPack can also connect over serial to mirror its 320x240 screen. Hardware only — there is no demo mode.',
    steps: [
      'Put the device in HackRF mode (PortaPack: pick "HackRF" on its screen; a bare HackRF One is ready as-is) and click "Connect WebUSB". The log shows the firmware, board and the RX bring-up.',
      'On "Receiver": type a frequency and press Enter (or use the quick buttons / ± steps), pick SPAN (the HackRF sample rate, 2–20 MHz), and set LNA / VGA / AMP — or turn AGC on to let the tool hold the ADC level.',
      'Mouse wheel on the display zooms at the cursor, drag pans, the Fit button returns to the whole span. Click a signal to pick it as the channel (the purple band), then LISTEN; double-click to move the LO there instead. The dropdown next to the zoom buttons changes the waterfall colour theme (Inferno, Viridis, Turbo, classic SDR, GQRX, phosphor…).',
      'Choose the demod (WFM for broadcast, NFM for ham/PMR/ISM, AM for air band, USB/LSB for HF voice), set volume, and raise SQL until the noise mutes between transmissions; the bar shows the channel power.',
      'Switch to SWEEP (Looking Glass) to scan a preset band or a custom start/end: the sweep is stitched into the spectrum and waterfall, peaks above the threshold are listed, and clicking one (or the display) tunes there and goes back to LIVE.',
      'REC (in the audio row, with a size limit up to 512 MB) records the raw IQ stream; the strip that appears under it saves a .c8 file or a Mayhem .C16 + .TXT pair for Replay. FREQMAN manages presets; the Tactical Map shows ADS-B aircraft (tune 1090 MHz with the 2 MHz span).',
      'For the PortaPack screen mirror and the ChibiOS shell: leave the PortaPack in normal mode and click "COM Port".',
      '"Flash & First-Time Setup" tab: pick a Mayhem or stock HackRF release (or local files), connect the board (a HackRF, a PortaPack in HackRF mode, or a board held in DFU for rescue), then ERASE, WRITE & VERIFY writes the SPI flash like hackrf_spiflash; for Mayhem, copy the SD-card files onto a FAT32 card from the same tab. Disconnect the receiver first.'
    ],
    tips: [
      'Flat waterfall / no audio? The device is not in HackRF mode, or you used the serial COM path (serial has no IQ). The log warns if no IQ or only zeros arrive; try Disconnect and connect again.',
      'Turn off the +14 dB amp on strong local signals to avoid front-end overload and ghost spikes. A HackRF Pro needs roughly 28 dB more VGA than a HackRF One.',
      'Wider spans make the sweep faster (each hop covers 60% of the span) but cost CPU; 8 MHz is a good compromise on a laptop.',
      'Transmit, the HAM digital decoders and the rtl_433 sensor hub are hidden until they work over USB.',
      'To enter DFU for firmware flashing, use the DFU control in the Virtual LCD drawer (serial) or hold DFU while plugging in USB.'
    ],
    shortcuts: 'PortaPack Mayhem & HackRF Suite'
  },
  ducky: {
    title: 'BadUSB & Payload Studio',
    shortDesc: 'A DuckyScript editor with a checker, an on-screen keyboard simulator and Flipper, Arduino and CircuitPython export. Only use scripts on computers you own or have permission to test.',
    steps: [
      'Type in the editor, press "Open .txt", or pick one of the four "Examples".',
      'Read the "Problems" panel; click a row to jump to the line. The status lamp shows the error count.',
      'Press "Run simulation", or "Step" through one action at a time. Nothing is sent to any computer.',
      'Open the "Arduino" or "CircuitPython" tab, check that every command was translated, then Download or Copy.',
      'For a Flipper Zero, open "Flipper .txt", name the file and press "Send to Flipper" (connect it in Flipper Zero Suite first).'
    ],
    tips: [
      'DELAY times in the simulator are exact; typing time is an estimate of 10 ms per key.',
      'All exports assume the target computer uses a US keyboard layout.',
      'The script is saved in this browser and comes back after a reload.'
    ],
    shortcuts: 'Click a command in the reference rail to insert it'
  },
  flipper: {
    title: 'Flipper Zero Workbench & qFlipper Companion',
    shortDesc: 'Manage Flipper Zero over USB CDC Serial, navigate virtual 128x64 orange LCD, browse MicroSD tree, replay Sub-GHz signals, analyze NFC/RFID cards, and test BadUSB DuckyScripts.',
    steps: [
      'Connect Flipper Zero to USB (ensure official qFlipper desktop app is closed to release the COM port).',
      'Click "CONNECT WEB SERIAL" and select your Flipper Zero (or use the built-in simulator with Demo Mode).',
      'Click "Virtual 128x64 LCD" in the top bar to toggle the orange backlight screen and 5-way D-Pad controls.',
      'In the "MicroSD File Manager" tab, explore /ext/subghz, /ext/nfc, /ext/rfid, /ext/badusb, and download files directly.',
      'In the "Sub-GHz Signal Lab" tab, inspect raw pulse oscillograms (Tesla Charge Port, CAME Gate, Byron Doorbell) and click Transmit Replay.',
      'In the "BadUSB DuckyScript" tab, edit keystroke injection payloads and test execution.'
    ],
    tips: [
      'Flipper Zero communicates using standard CDC serial at 115,200 baud over VID: 0483, PID: 5740.',
      'Close any open serial consoles or qFlipper on your PC before connecting in the browser.',
      'Use the D-Pad OK button to launch apps and the BACK button to return to the Dolphin home screen.',
      'Files ending in .sub, .nfc, and .rfid are plain text key formats that can be edited and uploaded.'
    ],
    shortcuts: 'Flipper Zero & qFlipper Suite'
  },
  ptp: {
    title: 'PTP / MTP Camera Tether',
    shortDesc: 'Browse, import and tether a camera or phone in PTP mode: folders, thumbnails, settings, shutter and downloads.',
    steps: [
      'Plug the camera or phone in, unlock it, and on a phone choose "Transfer photos / PTP".',
      'Click "Connect camera" and pick the device, or "Sample device" to explore with invented data.',
      'Pick a folder on the left, then filter (All, JPEG, RAW, Video, Other) and sort from the toolbar.',
      'Click a picture to view it; "Full view" fetches the whole JPEG and the "File info" tab shows its EXIF.',
      'Tick pictures and press "Download selected", or use "Download all" for the whole open folder.',
      'To shoot tethered, set ISO, shutter and aperture on the "Camera" tab, tick "Auto-save new shots" and press the shutter button.'
    ],
    tips: [
      'Only the settings and actions your camera reports are offered.',
      'Large folders load 48 files at a time; use "Load all" before sorting the whole card.',
      'On Windows the camera needs the WinUSB driver; on macOS ptpcamerad may be holding it.'
    ],
    shortcuts: 'Camera tethering and photo import over WebUSB'
  }
};

export default function ToolGuide({ toolId }) {
  // Always default to collapsed (false) so instructions are hidden in a dropdown until the user explicitly clicks it
  const [isOpen, setIsOpen] = useState(false);

  // Automatically collapse when navigating between tools so the workspace remains clean
  useEffect(() => {
    setIsOpen(false);
  }, [toolId]);

  const guide = TOOL_GUIDES[toolId] || TOOL_GUIDES.flasher;

  const handleToggle = () => {
    setIsOpen(prev => !prev);
  };

  return (
    <div className="mb-3 font-mono text-xs select-none">
      <div
        className={`border rounded-xl transition-all duration-200 overflow-hidden shadow-lg ${
          isOpen 
            ? 'bg-[#040818] border-cyan-500/40 shadow-cyan-glow' 
            : 'bg-[#030712]/90 border-slate-800 hover:border-slate-700'
        }`}
      >
        {/* Dropdown Header Bar */}
        <div
          onClick={handleToggle}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleToggle(); }}
          className="px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors hover:bg-slate-900/50"
        >
          <div className="flex items-center gap-2.5 truncate flex-1">
            <div className={`p-1 rounded-lg border shrink-0 ${
              isOpen ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' : 'bg-slate-900 text-amber-400 border-slate-800'
            }`}>
              <Lightbulb className="w-4 h-4" />
            </div>

            <div className="flex flex-wrap items-center gap-2 truncate">
              <span className="font-bold text-slate-200 tracking-wider text-xs flex items-center gap-1.5">
                <span>HOW TO USE:</span>
                <span className="text-cyan-400 font-bold">{guide.title.toUpperCase()}</span>
              </span>
              <span className="text-slate-600 hidden @sm:inline">•</span>
              <span className="text-[11px] text-slate-400 truncate hidden @md:inline">
                {guide.shortDesc}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1.5 ${
              isOpen 
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' 
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/40 hover:text-cyan-300'
            }`}>
              <span>{isOpen ? 'HIDE GUIDE' : 'HOW TO USE (CLICK TO EXPAND)'}</span>
              {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </div>
        </div>

        {/* Expanded Guide Content */}
        {isOpen && (
          <div className="p-3.5 @sm:p-4 border-t border-slate-900 bg-[#020510] grid grid-cols-1 @md:grid-cols-2 @lg:grid-cols-3 gap-3.5">
            {/* Column 1: Step-by-Step Instructions */}
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-850 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-xs pb-1 border-b border-slate-850">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>STEP-BY-STEP WORKFLOW</span>
              </div>
              <ol className="space-y-1.5 text-[11px] text-slate-300 list-decimal list-inside leading-relaxed">
                {guide.steps.map((step, idx) => (
                  <li key={idx} className="pl-1">
                    <span className="text-slate-300">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Column 2: Pro Tips & Gotchas */}
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-850 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-amber-400 font-bold text-xs pb-1 border-b border-slate-850">
                <Sparkles className="w-3.5 h-3.5" />
                <span>PRO TIPS & TROUBLESHOOTING</span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-300 list-disc list-inside leading-relaxed">
                {guide.tips.map((tip, idx) => (
                  <li key={idx} className="pl-1 text-slate-300">
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 3: Quick Summary & Keybinds */}
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-850 flex flex-col justify-between gap-2.5 @md:col-span-2 @lg:col-span-1">
              <div>
                <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs pb-1 border-b border-slate-850">
                  <Info className="w-3.5 h-3.5" />
                  <span>OVERVIEW & SHORTCUTS</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                  {guide.shortDesc}
                </p>
              </div>

              {guide.shortcuts && (
                <div className="bg-slate-900/90 p-2 rounded-lg border border-slate-800 text-[10px] text-slate-400 flex items-center justify-between">
                  <span className="font-bold text-slate-300">Shortcut:</span>
                  <span className="text-cyan-400 font-bold">{guide.shortcuts}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
