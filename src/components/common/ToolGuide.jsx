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
    title: 'Firmware Flasher',
    shortDesc: 'ESP flash download tool: image table with offsets and MD5, flash map with overlap checks, flash options, verify and console.',
    steps: [
      'Press CONNECT in the top bar to open the board\'s serial port. "Read chip" then shows the chip and flash size.',
      'Pick a layout preset, then "Add files" (bootloader, partitions and app are placed by file name) or load a build from "Cloud catalog".',
      'Check each offset and the flash map; fix anything listed in red.',
      'Set SPI mode, speed, size, erase-all and baud under Flash options if you need them.',
      'Press START and watch the per-image status for "MD5 OK".'
    ],
    tips: [
      'No board? "Load sample" fills the tool with a sample chip and filler images; flashing stays off.',
      'If the chip does not answer SYNC, hold BOOT (IO0) while pressing START.',
      '"Merge .bin" saves all ticked images as one file to flash at 0x0.'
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
  'packet-analyzer': {
    title: 'Packet & Protocol Lab: Dissector',
    shortDesc: 'Layered protocol dissection of bytes you paste, open or receive.',
    steps: [
      'Paste hex, a hex dump, Base64 or a C array and press "Decode bytes", or press "Open capture" for a .pcap or .pcapng file.',
      'No data yet? Press "Load sample capture" (labelled SAMPLE).',
      'Pick a row, then click a field in the layer tree to highlight its bytes, or click a byte to find its field.',
      'Use "Checksum / CRC" to verify the frame, "Struct template" to lay your own fields over it, and the display filter to narrow the list.',
      'Export the listed frames as CSV or .pcap.'
    ],
    tips: [
      'Set "Decode as" when auto detection guesses wrong.',
      'Filters such as eapol, tcp.port == 80 or wlan.ssid == "Lab" work.'
    ],
    shortcuts: 'Shift-click in the hex pane extends the selection'
  },
  hex: {
    title: 'Packet Lab: Byte Stream',
    shortDesc: 'Hex and ASCII view of every byte on the shared serial port.',
    steps: [
      'Connect your device from the header, or press "Load sample bytes".',
      'Received bytes are white and sent bytes amber; hover one for offset, decimal and binary.',
      'Search for a byte sequence, copy as HEX, C[] or ASCII, or press "Dissect RX".'
    ],
    tips: ['Switch between 8 and 16 bytes per row.'],
    shortcuts: 'Inspect raw UART bytes'
  },
  packets: {
    title: 'Packet Lab: Framer',
    shortDesc: 'Cut a byte stream into frames by start and end byte, fixed length, SLIP, COBS or lines.',
    steps: [
      'Pick the frame boundary.',
      'Frames come from received serial bytes, or paste bytes and press "Frame these bytes".',
      'Click a row for its hex, CRC and un-stuffed payload, then "Open in dissector" or "Export JSON".'
    ],
    tips: [
      'SLIP (0xC0) is used by the ESP32 ROM bootloader.',
      'COBS uses a zero byte as the delimiter.'
    ],
    shortcuts: 'Protocol analysis and framing'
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
  'tcpdump-viewer': {
    title: 'PCAP Viewer',
    shortDesc: 'Read a pcap or pcapng capture: packet list, layer tree, hex dump and statistics.',
    steps: [
      'Press "Open capture" (or drop a file on the window). No capture? "Load example capture" opens a made-up one, labelled SAMPLE.',
      'Click a packet, then a field in the detail tree to see its bytes; clicking a byte picks its field.',
      'Narrow the list with the display filter or the chips, for example "tcp port 443" or "not arp".',
      'Open Statistics for the time chart, protocol hierarchy and conversations; click a row to filter to it.',
      'Export the listed packets as CSV, JSON or PCAP.'
    ],
    tips: [
      'Capture with "tcpdump -s 0" so packets are not cut short.',
      'The file is decoded in the page and never uploaded.'
    ],
    shortcuts: 'Arrow keys and Page Up/Down move through the packet list'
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
  'wardrive-generator': {
    title: 'Demo Wardrive Generator',
    shortDesc: 'Synthetic data studio: draw words, routes or SVG outlines as clearly labelled fictional wardrive data.',
    steps: [
      'Pick Text, Road route or SVG art, or start from a preset in the rail.',
      'Set the network mix, density, drive and seed; the canvas redraws as you go.',
      'Toggle the Route, Networks, Heat and Labels layers and check the statistics strip.',
      'Export art (SVG, PNG) or data (WiGLE CSV, Kepler CSV, KML, GeoJSON), or save a recipe.'
    ],
    tips: [
      'Every file is marked SYNTHETIC. Never upload it to WiGLE.net or a shared database.',
      'The Canvas basemap requests no map tiles.'
    ],
    shortcuts: 'Synthetic wardrive map art'
  },
  wardrive: {
    title: 'GPS & Wardrive Suite',
    shortDesc: 'GNSS receiver console and wardrive logger: fix, sky plot, map, NMEA and UBX, WiGLE/GPX/KML export.',
    steps: [
      'Pick a source. For a plain receiver set the baud rate and press the header CONNECT button; rigs and Wi-Fi adapters connect from the title strip.',
      'Watch the lamp reach 2D or 3D FIX and check HDOP and the signal bars.',
      'Set Max HDOP / Min sats to keep poor positions out of the log.',
      'Export WiGLE CSV for networks, GPX or KML for the track.'
    ],
    tips: [
      'No hardware: press "Sample receiver", or open a saved .nmea log or WiGLE CSV.',
      'Map tiles are off until you turn on "Online tiles".'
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
    shortDesc: 'Read-only ESP chip inspector: identity, security lamps, eFuses, flash map, dumps and a hex viewer.',
    steps: [
      'Plug the board in and press "Read chip" (hold BOOT and tap RESET if it does not answer). Or press "Sample device".',
      'Check the Secure boot, Flash encryption, JTAG and Download lamps and the eFuses tab.',
      'Press "Dump" on a flash map row, or set a start offset and size and press "Dump to .bin".',
      'Read the bytes in the Hex tab; the Decoded tab lists NVS entries and app image details.'
    ],
    tips: [
      'Nothing is written to the chip and no eFuse is burned.',
      '"Open .bin" shows a saved dump; "Verify on chip" compares it with the flash by MD5.'
    ],
    shortcuts: 'Silicon hardware introspection'
  },
  setup: {
    title: 'Linux Setup & Drivers',
    shortDesc: 'Symptom-first troubleshooter, udev rule builder, driver matrix, adapter identification and browser check.',
    steps: [
      'Pick your system at the top (Linux, Windows, macOS, ChromeOS); on Linux pick the distribution family too.',
      'Under "Troubleshoot", choose the symptom and work down the checklist, copying commands as you go.',
      'Under "udev rules", choose adapters or type a VID:PID, then "Download rules file" and run the reload command.',
      'Under "Driver matrix", check whether your chip needs a driver on your system.',
      'Under "Identify", paste lsusb output or a Windows Hardware Id (or "Load example"); "Browser check" shows which device APIs work.'
    ],
    tips: [
      'Only one program can open a serial port at a time.',
      'Keep the udev file name starting with 70-: a later file cannot grant uaccess.',
      'The serial group is usually dialout, or uucp on Arch.'
    ],
    shortcuts: 'Use Alt+6 for Setup workspace'
  },
  ch341a: {
    title: 'CH341A Programmer (SPI flash and I2C EEPROM)',
    shortDesc: 'Identify, back up, erase, write, verify and patch 25-series SPI flash and 24Cxx EEPROMs.',
    steps: [
      'Put the CH341A jumper on SPI/I2C, seat the chip with pin 1 matched, and press "Connect CH341A" (or "Load sample" to explore).',
      'Check the identification strip: part, size, JEDEC ID and supply voltage.',
      'Press "Read", then "Save .bin" to keep a backup of the original contents.',
      'Press "Open file" for a .bin or Intel .hex image; patch it in the hex editor if needed.',
      'Press "Write" and confirm, then "Verify".'
    ],
    tips: [
      'Many black CH341A boards drive 5 V data lines; measure before connecting a 3.3 V chip.',
      'If writes do nothing, look at the Status register tab and press "Unprotect".',
      'Two reads that differ mean a bad contact: fix it before writing.'
    ],
    shortcuts: 'Hex editor: arrows move, two hex digits overwrite, PageUp/PageDown change page'
  },
  'cmsis-dap': {
    title: 'CMSIS-DAP / ARM Cortex-M SWD Debugger',
    shortDesc: 'Debug and program ARM Cortex-M microcontrollers (STM32, RP2040, nRF52, micro:bit) through a CMSIS-DAP probe.',
    steps: [
      'Wire the probe (Raspberry Pi Debug Probe, DAPLink, MCU-Link, EDBG) to SWDIO, SWCLK and GND of the powered target, then "Connect probe" (or "HID probe"). "Load sample target" shows every panel without hardware.',
      'Toolbar: Halt, Resume, Step, Reset. Click a register value to change it; "Load ELF symbols" names addresses.',
      'Data tabs: Memory (hex / ASCII, write a word), Peripherals (open a .svd), Watch (variables, live while running), Fault analyzer (HardFault cause).',
      'Console tabs: RTT, SWO / ITM, Break / Watch, Dump.',
      'Flash tab: open the chip\'s CMSIS-Pack or .FLM, then a .bin/.hex/.elf, and "Program flash" (or "Verify only" to compare without writing).'
    ],
    tips: [
      'RTT needs no extra pins and works on every Cortex-M; SWO needs the SWO pin and an M3/M4/M7/M33 core.',
      'For SWO, enter the real core clock: the baud rate divider is computed from it.',
      'Flash algorithms run from target RAM: the pack supplies the RAM address, or use the start of SRAM (often 0x20000000).',
      'Flash begins at 0x08000000 on STM32, 0x10000000 on RP2040 and 0x00000000 on nRF52.'
    ],
    shortcuts: 'Enter commits a register edit, Escape cancels'
  },
  ble: {
    title: 'Bluetooth LE Explorer',
    shortDesc: 'GATT client: service tree, decoded values, typed writes, notification history and plot, GATT export.',
    steps: [
      'Press "Scan & Connect" and pick the peripheral in the browser chooser. Add custom service UUIDs first.',
      'Pick a characteristic in the GATT tree to see its value as typed decode, hex and UTF-8.',
      'Press "Subscribe" to log notifications, plot numeric values and download the history as CSV.',
      'For writable characteristics choose a format, type the value and press WRITE.',
      'Use "Export JSON" or "Export Markdown" to save the tree; "Open JSON" views a saved one later.',
      'No peripheral to hand? Click "Sample device" to fill every panel with labelled sample data.'
    ],
    tips: [
      'The browser can only talk to a device you pick; it cannot list or sniff nearby advertisers.',
      'If values are refused, pair the device in the operating system and press "Reconnect".'
    ]
  },
  'can-bus': {
    title: 'CAN Scanner (CAN Bus & OBD-II)',
    shortDesc: 'Trace and by-ID CAN analyzer with DBC signals, transmit list, candump logs, OBD-II, UDS and J1939.',
    steps: [
      'Connect an SLCAN USB-CAN adapter (CANable, candleLight with slcan firmware) with the top-bar Connect button. No hardware: press Sample capture.',
      'Pick the bitrate (or Auto-detect), tick listen-only to stay silent, then Start capture.',
      'Watch Trace or By ID; Load DBC to decode and open Signals for values and plots.',
      'Transmit sends single or cyclic frames. Log & replay records, exports and opens candump logs.',
      'OBD-II: live gauges, stored / pending / permanent codes, VIN and ECU info. UDS: sessions, DIDs, DTCs, raw requests. J1939: PGN decode.'
    ],
    tips: [
      'CAN needs 120 ohm termination at both ends; a car OBD-II port is already terminated.',
      'Changed bytes light pink in By ID; tick "changing only" to hide static IDs.',
      'Sending frames on a vehicle can trigger real actions. Only transmit on a bus you own.',
      'The status flag lamps need Lawicel-style firmware that answers the F command.'
    ],
    shortcuts: 'CAN trace, DBC, OBD-II & UDS'
  },
  'logic-analyzer': {
    title: '24MHz Logic Analyzer',
    shortDesc: 'Capture digital lines from an fx2lafw or SUMP board (or open VCD / .sr), trigger per channel, and decode several protocols on one timeline.',
    steps: [
      'Press "Connect FX2" or "Connect SUMP", or "Load sample capture" to explore without hardware. Files open with "Open .VCD / .SR".',
      'Pick Rate and Samples, set a trigger with the Trig button beside a channel if you want one, then press "Run".',
      'Add decoders (I2C, UART, SPI, 1-Wire, CAN, WS2812, IR, SWD) and map their channels. Each gets a row under the waveforms.',
      'Click to place cursor A, shift-click for B, drag to pan, Ctrl + wheel to zoom. Hover a trace to measure a pulse.',
      'Filter the decoded table and click a row to jump. Export VCD, .sr or CSV, or save a session.'
    ],
    tips: [
      'Sample at least 4x the fastest signal: 4 MS/s for 400 kHz I2C, 8 MS/s or more for WS2812.',
      'For CAN, probe the RX pin of the transceiver (logic level), not CANH/CANL.',
      'FX2 boards have no hardware trigger: the tool reads a longer stretch and cuts it in the browser.'
    ],
    shortcuts: 'Digital capture, triggers, cursors and protocol decode'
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
    title: 'I2C & SPI Bus Explorer (Bus Probe)',
    shortDesc: 'Bus Pirate v3/v4 workbench: I2C scan and identification, register map, sensor readouts, EEPROM and SPI flash, raw commands and a transaction log.',
    steps: [
      'Wire the target to a Bus Pirate v3/v4 (I2C: MOSI = SDA, CLK = SCL, GND), then click "Connect Bus Pirate". No hardware: click "Sample device".',
      'In I2C mode click "Scan bus" and pick a lit address in the grid.',
      'Use the Register map, Readout or EEPROM tabs for that device.',
      'Switch Mode to SPI to build transactions, or to read the JEDEC ID and dump or write a flash chip.',
      'Type Bus Pirate syntax such as [0xD0 0x75 [0xD1 r] at the prompt and read the result in the log.'
    ],
    tips: [
      'POWER turns the 3V3 and 5V pins on together: check which one the target is wired to.',
      'Pull-ups on a v3 need the VPU pin wired to the target voltage.',
      'A name marked "address" is a guess: several chips share addresses.'
    ],
    shortcuts: 'Enter runs the command line'
  },
  'jtag-programmer': {
    title: 'JTAG Programmer',
    shortDesc: 'Read a JTAG scan chain, check and play SVF files, run boundary scan and shift registers through a CMSIS-DAP probe.',
    steps: [
      'Wire TCK, TMS, TDI, TDO and GND from a CMSIS-DAP probe with JTAG to the powered target, or press "Sample device" to look around.',
      'Press "Connect probe" (or "HID probe"), then "Scan chain" to read every IDCODE.',
      'In "SVF player" press "Open .svf"; the file is checked at once. Press "Run SVF" to play it with TDO checking.',
      'In "Boundary scan" load the BSDL file and press "Sample boundary"; Drive 0/1 uses EXTEST.',
      'In "Shift register" shift raw IR or DR values through the chain.'
    ],
    tips: [
      'If the scan reads all ones or all zeros, check TDO, ground and target power.',
      'Lower TCK and shorten the wires if IDCODEs change between scans.',
      'FTDI, USB-Blaster and J-Link adapters are not supported.'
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
    title: 'AVR ISP Programmer',
    shortDesc: 'Read, write and verify flash and EEPROM, and edit fuses and lock bits of 8-bit AVRs through ArduinoISP; or upload a sketch through an Arduino bootloader.',
    steps: [
      'Run the ArduinoISP sketch on an Arduino and wire pins 10/11/12/13 to the target RESET/MOSI/MISO/SCK, plus VCC and GND.',
      'Click "Connect programmer" and pick the serial port. The signature is read and the match lamp shows the chip.',
      'Open a .hex or .bin in the Flash or EEPROM row, then Write, Verify or Read. "Program!" erases, writes and verifies the flash.',
      'Tick fuse bits (ticked = programmed, the bit is 0), read the warnings, then "Write fuses".',
      'No hardware: "Sample MCU" fills the panels with a made-up ATmega328P; nothing is sent.'
    ],
    tips: [
      'A red warning means the write can lock you out: SPIEN, RSTDISBL, DWEN or a clock source that is not connected.',
      'A chip erase wipes the EEPROM unless EESAVE is programmed; tick "Keep EEPROM across an erase".',
      'If nothing answers, put a 10 uF capacitor between RESET and GND on the programmer Arduino.'
    ],
    shortcuts: 'AVR programmer, fuse editor and bootloader upload'
  },
  'rfid-nfc': {
    title: 'Proxmark3 / PM5 Suite',
    shortDesc: 'Identify ISO 14443A cards with a Proxmark3 and inspect dumps, access bits and NDEF records from files.',
    steps: [
      'Press "Connect Proxmark" and pick the device, or "Sample device" to explore with made-up data.',
      'Lay your own card on the HF antenna and press "Identify card" to see UID, ATQA, SAK and a type guess.',
      'On "Memory", load a .bin, .mfd, .eml or .json dump and press a sector heading to read its access conditions.',
      'On "Compare", load two dumps to see which bytes changed; "NDEF" decodes text and link records.',
      'Load a saved client log to fill the antenna gauges, and use the "Console" tab to save what was read.'
    ],
    tips: [
      'The card type is a guess from SAK; clones and emulators can answer the same way.',
      'Antenna voltages are taken from hw tune text, not measured by this tool.',
      'Only read cards you own or have written permission to examine.'
    ],
    shortcuts: 'RFID & NFC card inspection'
  },
  'mayhem': {
    title: 'PortaPack Mayhem & HackRF One Suite',
    shortDesc: 'A desktop-SDR style HackRF One receiver over WebUSB: digit-by-digit tuning, spectrum and waterfall, WFM/NFM/AM/USB/LSB audio, a band scanner, FREQMAN bookmarks, IQ recording and ADS-B. A PortaPack can also connect over serial to mirror its screen. The Sample receiver button shows made-up data without a radio.',
    steps: [
      'Put the device in HackRF mode (PortaPack: pick "HackRF" on its screen) and click "Connect WebUSB", or click "Sample receiver" to try the controls without a radio.',
      'Tune on the big frequency display (wheel, click or type on a digit) or type MHz and press TUNE. Set SPAN, LNA, VGA, AMP or AGC.',
      'Pick WFM, NFM, AM, USB or LSB (and BW for NFM/AM), click LISTEN and set SQL. Click a signal to listen to it, double-click to move the LO.',
      '"Scanner": pick a band or type start and end, set the threshold, then "Tune & Listen" on a peak or "Export peaks CSV".',
      '"Bookmark this channel" saves to FREQMAN; the FREQMAN page imports and exports FREQMAN.TXT.',
      'Under "IQ record", REC and STOP, then save .c8 or Mayhem .C16 + .TXT.',
      'For the screen mirror and shell, leave the PortaPack in normal mode, click "COM Port" and open "Screen & Console".'
    ],
    tips: [
      'Flat waterfall? The device is not in HackRF mode, or you used the serial COM path (serial has no IQ).',
      'Turn AMP off on strong local signals. A HackRF Pro needs roughly 28 dB more VGA than a HackRF One.',
      'ADS-B needs 1090 MHz with a 2 MHz span.',
      'The Mayhem Mobile and SPI Flasher pages use the radio themselves, so opening them disconnects the built-in receiver.'
    ],
    shortcuts: 'PortaPack Mayhem & HackRF Suite'
  },
  dfu: {
    title: 'DFU Programmer (USB DFU / DfuSe)',
    shortDesc: 'Download, verify, upload and erase firmware over USB DFU 1.1 and STM32 DfuSe, with a flash map and file inspector.',
    steps: [
      'Put the board in DFU mode (STM32: BOOT0 high, then reset) and press "Select DFU Device".',
      'Pick the memory in the alt-setting list and check the sector map.',
      'Press "Open file" (.dfu, .bin, .hex or .elf); highlighted sectors are the ones that will be erased.',
      'Press "Download" and confirm. "Verify" compares only; "Upload" saves device memory to a .bin.',
      'To erase by hand, click sectors in the map, then press "Erase".'
    ],
    tips: [
      '"Load sample" shows every panel with an invented device; nothing is transferred.',
      'Windows needs the WinUSB driver (Zadig) for the STM32 bootloader.'
    ],
    shortcuts: 'Click map sectors to pick them for erase'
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
    title: 'Flipper Zero Suite',
    shortDesc: 'Screen remote, SD card file manager, CLI console and device information for a Flipper Zero over USB.',
    steps: [
      'Plug the Flipper in, unlock it and close qFlipper.',
      'Press "Connect Flipper" and pick its serial port, or "Sample device" to explore with invented data.',
      'On "Device", watch the screen and press the pad buttons; click the screen to use your arrow keys.',
      'On "Files", pick a folder, click a file to see it decoded, as text or as hex, then Download, Upload, Rename or Delete.',
      'Press "Back up folder" to save the open folder as a zip.',
      'Use "CLI" for text commands and "Firmware & info" to read, filter and export device properties.'
    ],
    tips: [
      'Downloads and uploads are byte for byte, so binary files are safe.',
      'Hold Shift with a key, or switch "Long press" on, for a long press.',
      'The tool does not install firmware.'
    ],
    shortcuts: 'Arrows, Enter and Escape drive the Flipper while the screen has focus'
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
  },
  'osint-clients': {
    title: 'OSINT API Clients',
    shortDesc: 'Lookup desk for an IP, domain or URL over Shodan, urlscan.io and HackerTarget with your own keys.',
    steps: [
      'Type or paste an IP address, domain or URL in the query bar (defanged hxxp and [.] are understood), or press "Load example".',
      'Save any API keys in the source rail and untick the sources you do not want to ask.',
      'Press "Look up", then read the summary and pick a source for its ports, scans or records.',
      'In urlscan.io select a scan for its verdict; in Shodan press "Save snapshot" to compare next time.',
      'Export with "JSON" or "Report". The full query builder is under Shodan, "Shodan console".'
    ],
    tips: [
      'Look up only hosts and domains you are allowed to assess. The services see what you ask them.',
      'Without a Shodan key, an IPv4 address goes to the free InternetDB (ports and CVEs, no banners).',
      'Most of these services block browser calls; set a proxy if a source fails.'
    ],
    shortcuts: 'Enter in the query bar looks up'
  },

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
