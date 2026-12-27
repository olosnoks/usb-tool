# Skon's USB Tool

A browser-based toolkit for working with USB, serial and other hardware devices, plus a set of network, crypto and data utilities. It is a static single-page app: serial I/O, firmware flashing, packet parsing and cryptography run in the browser tab using WebSerial, WebUSB, WebHID, Web Bluetooth, Web Workers and WASM. Nothing needs to be installed.

Live site: https://usb-tool.olosnoks.com

## Contents

- [Using the app](#using-the-app)
- [Tools](#tools)
- [Browser requirements](#browser-requirements)
- [Privacy and network access](#privacy-and-network-access)
- [Optional local backend](#optional-local-backend)
- [Development](#development)
- [Project layout](#project-layout)
- [Releases](#releases)
- [Contributing](#contributing)
- [Acknowledgments](#acknowledgments)
- [License](#license)

## Using the app

The interface is a windowed desktop (`src/components/layout/Desktop.jsx`).

- Tools open in their own windows. Windows can be moved, resized, minimized, maximized, tiled and cascaded. A taskbar at the bottom has a Start button, one button per open window, and tile / cascade / close-all controls.
- The Start menu (`src/components/layout/StartMenu.jsx`) is a cascading category menu. Typing in its search field replaces the cascade with a ranked flat list of matching tools. The category tree is defined in `src/components/layout/toolCategories.js`; tool names and descriptions come from `SIDEBAR_SECTIONS` in `src/components/layout/Sidebar.jsx`.
- A tool can also be opened from a `?tool=` or `#tool=` URL parameter.
- A header holds the global serial connection controls, themes and a dockable terminal drawer. Serial connections are owned by one shared provider (`src/context/SerialContext.jsx`), so the Terminal and other tools use the same port.
- A standalone documentation site is served at `/wiki/` (`wiki/index.html`, `src/wiki/`).

## Tools

Grouped as in the Start menu. Descriptions are taken from the app's tool registry.

### Serial & Console

| Tool | Description |
|---|---|
| Terminal & Console | Real-time serial log and baud rate hunter |
| Hardware Controls | Strapping timers, DTR/RTS, U-Boot |
| MitM Serial Bridge | Dual-port pass-through sniffer |
| Test Runner & Scripts | Send/expect test suites over serial, with dry run and reports |
| Crash & Panic Alerts | Serial crash annunciator with decoded backtraces and reboot-loop detection |
| Oscilloscope Plotter | Serial oscilloscope with trigger, cursors, measurements, FFT/XY and CSV/PNG export |
| Telemetry Gauges | Serial instrument cluster: dials, bars, alarm limits and log review |
| Modbus RTU & RS-485 | Modbus master: poll, decode and write coils and registers over RS-485 |
| MicroPython Files | MicroPython IDE: device files, editor, run and REPL, mip packages |
| Improv Wi-Fi | Standard serial Wi-Fi provisioner |
| AT Modem | AT console for SIMCom, Quectel and u-blox cellular modules: identify, signal, registration, APN, SMS, GNSS, raw console. |
| G-code Sender | Preview, jog and stream G-code to Marlin printers and GRBL CNC, with readout, temperatures, console and Stop. |
| Flight Controller | Betaflight/INAV over MSP: attitude, receiver, sensors, read-only motors, ports, CLI backups and compare. |
| ELRS / CRSF | Decode ExpressLRS/Crossfire telemetry, link stats and RC channels; ping devices and read or write parameters. |

### Flash & Program

| Tool | Description |
|---|---|
| Firmware Flasher | Multi-binary partition flashing (ESP32 / ESP8266 ROM bootloader) |
| WebUSB DFU Flasher | USB DFU 1.1 and ST DfuSe firmware download: STM32, nRF and others |
| Hardware Programmers | CH341A SPI flash, CMSIS-DAP debugger (RTT, SWO, flash), JTAG / SVF and AVR ISP |
| Silicon Memory Dump | ESP chip identity, eFuses, flash map and read-only dumps |
| Arduino Bootloader Uploader | Upload, verify or read back flash through an Arduino's serial bootloader (Uno, Nano, Pro Mini, Leonardo, Micro, Pro Micro) |
| Picoboot (RP2040/RP2350) | Load, verify, save and erase RP2040/RP2350 flash in BOOTSEL mode (WebUSB); program info and pins; inspects UF2/BIN offline. |
| FPGA Programmer (iCE40) | Program, verify, back up and erase Lattice iCE40 boards over FTDI MPSSE via WebUSB |
| Firmware Converter | Hex-file utility: memory map, hex view, convert, relocate, fill, crop, split, merge and compare BIN, HEX, S-record, UF2 and ELF images. Offline. |
| Firmware Analyzer | Binwalk-style offline firmware scan: signatures, header checks, entropy, strings, hex, carving, decompress |
| ESP Partition & NVS Editor | Offline ESP32 partition table (CSV, flash map, MD5 binary) and NVS value editor for dumps and .bin files |
| ELF / Map Size | Offline firmware size profiler: FLASH/RAM budget bars, treemap, symbol and object tables and build-to-build diff from ELF and GNU ld maps. |
| ESP Backtrace | Decode ESP32/ESP8266 crash text against the firmware ELF: function names and file:line, offline |

### USB Devices

| Tool | Description |
|---|---|
| USB Explorer & Autopsy | USB device-tree viewer (decoded descriptors and hex, file import, compare) with a raw-transfer console and bootloader knocks |
| USB Protocol RE | Turns a labeled usbmon/USBPcap capture into a protocol report, Python driver scaffold and Wireshark dissector (port of [usb-rea](https://github.com/emirmrkaljevic/usb-rea)) |
| HID Inspector | Input monitor: live buttons and axes, report rate, record/playback, output and feature reports, descriptor decoder (WebHID) |
| USB-PD Trigger (STUSB4500) | STUSB4500 sink: voltage requests, contract, INA219/226 meter log, PD message decoder and NVM |
| Chip Intelligence | VID/PID lookup and device-list decoder |
| Mass Storage Inspector | Read-only forensic imager: partitions, deleted-file recovery, hex search, MD5/SHA-1/SHA-256, carving, CSV export |
| Android (ADB & Fastboot) | ADB (device info, shell, files, apps, logcat, screen, wireless) and Fastboot (unlock, sparse flashing, A/B slots, factory zips, reboot) over WebUSB |
| PTP / MTP Camera | Camera tether and photo import over PTP: folders, thumbnails, EXIF, settings, shutter, bulk download |
| FIDO2 Security Key | Security key manager: model, options, PIN attempts and a WebAuthn lab (read-only on the key) |
| BadUSB & Payload Studio | DuckyScript keystroke compiler, syntax validator and live simulator |
| Smart Card Toolkit | Offline ATR, APDU, trace and TLV analysis for smart card data captured elsewhere. Cannot drive a reader. |
| Keyboard Tester & VIA | Key test with rollover, chatter and timed event log, plus VIA keymap view/edit and switch-matrix test (WebHID) |
| Gamepad & Mouse Tester | Test gamepad sticks, drift, circularity, triggers, rumble; mouse rate, clicks, chatter, wheel and DPI. |
| MIDI Monitor | Web MIDI monitor and decoder, note/CC/SysEx sender, .syx dump library and loopback latency test |

### Buses & Instruments

| Tool | Description |
|---|---|
| 24MHz Logic Analyzer | 8-channel capture (SUMP, fx2lafw, VCD/.sr) with I2C, UART, SPI, 1-Wire, CAN, WS2812, IR and SWD decoders |
| I2C & SPI Bus Explorer | I2C scan, registers, sensor readouts, EEPROM and SPI flash read/write via Bus Pirate |
| CAN Bus & OBD-II Scanner | Sniffer with DBC decoding, replay, OBD-II and UDS diagnostics |
| USBTMC Instrument | Bench control for USB scopes, meters and supplies: SCPI console, waveform capture, logging with limits |
| Power Profiler (PPK2) | Nordic PPK2 power profiler: source/ampere meter, live current chart, D0-D7 lanes, charge and energy stats, CSV export. |
| USB Power Meter | Live V/A/W, temperature, mAh/mWh and CSV from RuiDeng UM24C/UM25C/UM34C and FNIRSI FNB48/FNB58/C1 meters |

### Radio & Wireless

| Tool | Description |
|---|---|
| Wi-Fi Monitor (Alfa / Panda PAU09) | Passive Wi-Fi survey (Alfa RTL8812AU / Panda PAU09): network table, channel and signal charts, beacon decode, CSV/JSON/WiGLE export |
| WPA PMKID Cracker | Offline WPA/WPA2 PMKID dictionary attack |
| GPS & Wardrive Suite | GNSS receiver console and wardrive logger: fix, sky plot, map, NMEA/UBX, WiGLE, GPX and KML |
| Warhog CYD & Piglet Suite | Companion app for Warhog CYD (Freenove ESP32-S3) and Piglet boards: flash, configure, browse the SD card, map and merge WiGLE logs |
| Demo Wardrive Generator | Synthetic wardrive datasets and map art (SVG, CSV, KML, GeoJSON), clearly labelled as generated |
| PortaPack Mayhem SDR | HackRF SDR receiver and scanner with FREQMAN, IQ capture, ADS-B, PortaPack mirror and flasher |
| Proxmark3 / PM5 Suite | RFID and NFC card reader bench: identify cards, inspect and compare dumps, decode NDEF, raw NG framing |
| Flipper Zero Suite | Screen remote, SD card manager and backup, file preview, CLI, device info |
| Bluetooth LE Explorer | Web Bluetooth GATT client: services, notify, typed writes, Nordic DFU updates |
| RTL-SDR Receiver | RTL-SDR receiver: spectrum/waterfall, WFM/NFM/AM audio, bookmarks, ADS-B and IQ recording. |
| ISM Signal Decoder | Offline 433/868/915 MHz decoder for IQ files (.cu8/.cs8/.cs16/.cf32): pulse analyzer and sensor decodes. |
| Web NFC Reader / Writer | Phone NFC (NDEF) read, write and lock via Web NFC, plus an offline NDEF parser and builder |
| Meshtastic | Meshtastic client over serial: sync node DB, nodes map, channels, text messages, telemetry, read-only config |
| RNode & LoRa | RNode (Reticulum) serial control: detect, EEPROM, radio settings, RSSI/SNR, and a LoRa airtime calculator. |

### Network & Web

| Tool | Description |
|---|---|
| HTTP Workbench | Repeater, Intruder, Comparer and Decoder, plus an OpenAPI/Swagger API client with schema fuzzing |
| Web Analyzer | Site audit report: security-header grade, cookies, resources, technologies, redirects; crawler and path probe on demand |
| HTTP Basic Auth Tester | Try credential lists against HTTP Basic auth |
| Port Scanner | Single-host port check by browser connect timing or local nmap; save, compare, import and export results |
| DNS Toolkit | dig-style lookups with SPF/DKIM/DMARC, DNSSEC/CAA, reverse DNS and resolver comparison |
| crt.sh Subdomain Finder | Certificate Transparency search: subdomains, certificates, issuers and timeline from crt.sh |
| OSINT API Clients | IP, domain and URL lookup desk over Shodan, urlscan.io and HackerTarget, with your own keys |
| IP / CIDR Calculator | IPv4/IPv6 subnet planner: results sheet, split, VLSM, summarise, overlap, range to CIDR (offline) |
| Packet & Protocol Lab | Protocol dissector for pasted bytes, pcap/pcapng or serial, with hex stream, framer and Kismet client |
| PCAP Viewer | Read pcap/pcapng captures: packet list, layer tree, hex, statistics and export |
| MQTT Client | MQTT 3.1.1 client over WebSocket (ws/wss): subscribe, topic tree, payload views, publish at QoS 0-2. |
| BT HCI Log | Offline Bluetooth HCI log viewer: btsnoop_hci.log, pcap/pcapng; decodes HCI, L2CAP, ATT, SMP and GATT. |

### Crypto & Data

| Tool | Description |
|---|---|
| Hash & HMAC Calculator | File checksum verifier: MD5, SHA-1/2/3, CRC-32 and more, HMAC, SHA256SUMS check and export (fully offline) |
| Hash Cracker | Dictionary, rule-based and mask attacks; MD5/SHA/NTLM/MySQL/salted modes; multi-hash potfile; optional WebGPU for MD5 masks |
| Pwned Passwords | Check passwords (k-anonymity) and emails for known breaches; search the breach catalog |
| JWT Inspector | Decode JWTs, check claims and risky settings, verify HS/RS/PS/ES/EdDSA signatures with your own key (offline) |
| Certificate Inspector | X.509 viewer: chain from PEM/DER/P7B/CSR or crt.sh, signature and hostname checks, findings, PEM/DER/report export |
| CyberChef Workbench | Recipe-based data transformer: 160+ encoding, crypto, compression and parsing operations |
| Regex Tester | Live match highlighting, capture groups and replace preview, offline |
| DB Browser (SQLite) | SQLite studio: browse, edit, query, import/export, combine, replay -wal files and find deleted rows, plus DB/REST endpoints |
| Binary Payload Decoder | Offline schema-less decoder: protobuf, CBOR, MessagePack, BSON, COBS/COBS-R/SLIP/HDLC framing, JSON encode |
| Bits & Numbers | Programmer's calculator: hex/dec/oct/bin, bit grid, register fields and C macros, IEEE float, Q format, data inspector, ALU flags. |
| CRC Reverse | Calculate every RevEng CRC and common sum, recover a CRC model from sample frames, or locate a checksum's range. |

### Reference & Setup

| Tool | Description |
|---|---|
| Setup & Drivers | Troubleshooter, udev rule builder, driver matrix and browser check |
| Pinouts Reference | Pin diagrams, connectors and wiring recipes |
| Knowledge Base Wiki | Standalone documentation and firmware manual |
| Session Log & Report | Timeline of devices, actions and errors, with notes and a Markdown / HTML / JSON report |
| Electronics Calc | Bench calculators with schematics: UART baud, I2C pull-ups, resistors and E-series, RC/RLC, 555 timer, battery life, Ohm's law, PCB trace width, ADC. |
| I2C Address Reference | Offline I2C address map, ~190 common parts with ID registers, scan-output decoder, 7/8-bit converter, conflict checker |

## Browser requirements

Use a Chromium-based desktop browser (Chrome, Edge, Opera). Firefox and Safari do not implement WebSerial, WebUSB, WebHID or Web Bluetooth, so the hardware tools will not connect there; the offline utilities (hash, regex, JWT, CyberChef, IP calculator and similar) do not depend on those APIs. The serial connection layer has a WebUSB fallback for Android/Chrome where WebSerial is unavailable. WebUSB, WebHID, WebSerial and Web Bluetooth require a secure context (HTTPS or `localhost`).

API used by tool, as described in the tool registry:

| API | Tools |
|---|---|
| WebSerial | Terminal, Flasher, Hardware Controls, Plotter, Bridge, Modbus RTU, CAN (SLCAN), MicroPython, Improv, Flipper, Proxmark3, PortaPack console, Bus Pirate based tools, SUMP logic analyzers |
| WebUSB | DFU Flasher, Wi-Fi Monitor, Android (ADB/Fastboot), PTP/MTP Camera, USBTMC, HackRF (PortaPack), FX2 logic analyzers, CMSIS-DAP v2, USB Explorer |
| WebHID | HID Inspector, FIDO2 Security Key, CMSIS-DAP v1 |
| Web Bluetooth | Bluetooth LE Explorer, BLE serial in the header |
| File System Access API | Streaming serial logs and PCAP to disk (Chromium only) |
| WebGPU (optional) | Hash Cracker, MD5 masks |

## Privacy and network access

- Device I/O, parsing, flashing, hashing, cracking and decoding run locally in the browser. Capture snapshots go to IndexedDB, UI preferences to localStorage, and logs to files you choose through the File System Access API.
- Tools that query a third party (crt.sh, DoH resolvers, Shodan, HIBP, urlscan.io, HackerTarget, jsDelivr for SecLists wordlists) send requests to those services.
- The only server-side code is the Cloudflare Worker in `worker/index.js`. It runs only for `/api/*`; all other paths are served directly from the static asset store. It is read-only (GET, HEAD, OPTIONS), forwards no cookies, sends `cache-control: no-store`, refuses `sec-fetch-site: cross-site` and `same-site` requests, and has no storage bindings (see `wrangler.jsonc`). Routes:

| Route | Upstream |
|---|---|
| `/api/shodan/*` | `https://api.shodan.io` |
| `/api/shodan-exploits/*` | `https://exploits.shodan.io/api` |
| `/api/hibp/breachedaccount/:email` | `https://haveibeenpwned.com/api/v3/breachedaccount/:email` |
| `/api/hibp/pasteaccount/:email` | `https://haveibeenpwned.com/api/v3/pasteaccount/:email` |
| `/api/health` | Answered by the Worker; lists the relay prefixes |

- Shodan: the caller's own API key is sent in the query string, as the client built it. The Worker holds no keys.
- HIBP: only the two paths above, a fixed query-parameter allowlist and a validated email are accepted; the caller's `hibp-api-key` header is forwarded and nothing else. Passwords are checked with the k-anonymity range API, not through the Worker.
- Other cross-origin tools use a configurable proxy; the local `cors-proxy` service below can serve that role.

## Optional local backend

`backend/` contains Docker services that run on your own machine for things a browser cannot do (raw sockets, `nmap`, live TLS, arbitrary DNS, cross-origin fetch). See `backend/README.md`.

| Service | Port | Purpose |
|---|---|---|
| `cors-proxy` | 47101 | HTTP(S) forwarder with permissive CORS |
| `nmap` | 47102 | Real `nmap` scans |
| `tls-inspector` | 47103 | Live TLS handshake and certificate chain |
| `dns` | 47104 | DNS queries against any nameserver |
| `zap` | 47105 | OWASP ZAP daemon |
| `hydra` | 47106 | THC-Hydra; only under the `offensive` Compose profile and requires `I_HAVE_AUTHORIZATION=yes` |

```bash
cd backend
docker compose up -d                       # default services
docker compose --profile offensive up -d   # also Hydra
```

Use these only against systems you own or are authorized to assess.

## Development

Requirements: Node.js 20 (the version the CI workflows use; `package.json` has no `engines` field and there is no `.nvmrc`).

```bash
npm install
npm run dev        # Vite dev server on http://localhost:3000
```

The dev server proxies `/api/hibp`, `/api/shodan-exploits` and `/api/shodan` to the same upstreams as the Worker (`vite.config.js`).

| Script | Command |
|---|---|
| `npm run dev` | `vite` |
| `npm run build` | `vite build` (output in `dist/`) |
| `npm run preview` | `vite preview` |
| `npm run test` | `vitest run` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build:mayhem` | esbuild bundles of `src/mayhem-mobile/src/main.ts` and `dsp.worker.ts` into `public/mayhem/build/` |

Stack: Vite, React 18, Tailwind CSS 3, Vitest, with `sql.js`, `@openipc-rs/web` (WASM), CodeMirror, Leaflet and others (see `package.json`).

Conventions: run `npm run test` and `npm run build` before opening a PR; do not push to `main` directly.

## Project layout

| Path | Contents |
|---|---|
| `index.html`, `wiki/index.html` | The two Vite entry points (app and standalone wiki) |
| `src/main.jsx`, `src/App.jsx` | App entry and shell (header, desktop, terminal drawer, modals) |
| `src/components/` | Tool workbenches, `ToolRegistry.jsx` (lazy-loaded tool map), and `layout/` (Header, Desktop, StartMenu, Sidebar registry, `toolCategories.js`) |
| `src/context/` | Shared providers, including `SerialContext.jsx` |
| `src/utils/` | Drivers, parsers and helpers (framing, CRCs, decoders) with no UI |
| `src/devices/`, `src/protocols/`, `src/services/`, `src/flasher/` | Device-specific and protocol code |
| `src/workers/` | Web Workers (802.11 parser, CyberChef, HackRF DSP) |
| `src/mayhem-mobile/` | PortaPack Mayhem receiver bundle (GPL-3.0) |
| `src/wiki/` | Wiki app and articles |
| `public/` | Static assets: manifest, icons, service worker, `sql/` and `wasm/` engines, `mayhem/` |
| `worker/index.js` | Cloudflare Worker for `/api/*` |
| `backend/` | Optional local Docker services |
| `tests/` | Vitest suites |
| `scripts/release-local.py` | Local test, build and deploy script |
| `docs/` | Contributing, acknowledgments, security, code of conduct, WASM engine notes, tool handoff blueprint |
| `wrangler.jsonc` | Cloudflare Worker and static assets configuration |
| `.github/workflows/` | `ci.yml` and `deploy.yml` (disabled by default) |

Each tool is a pure driver or parser module in `src/utils/` (unit-tested) plus a React workbench in `src/components/` that wires it to the shared transport. Workbenches are loaded with `React.lazy` and unmounted when their window closes. See `docs/FEATURE_TOOL_HANDOFF.md`.

## Releases

Builds do not run on GitHub by default. `.github/workflows/ci.yml` and `deploy.yml` run only when the repository variable `CI_BUILDS_ENABLED` is `true`; otherwise they show as skipped. To enable them:

```bash
gh variable set CI_BUILDS_ENABLED --body true --repo olosnoks/usb-tool
```

The normal path is `scripts/release-local.py` (Python 3, no dependencies), run from a PC:

```bash
python scripts/release-local.py                     # npm ci (if stale), tests, build into dist/
python scripts/release-local.py --assemble          # also assemble _site/ without deploying
python scripts/release-local.py --deploy            # also publish to Cloudflare
python scripts/release-local.py --deploy --skip-build --skip-tests
python scripts/release-local.py --install           # force npm ci
```

| Flag | Effect |
|---|---|
| `--skip-build` | Reuse the existing `dist/` |
| `--skip-tests` | Do not run the Vitest suite |
| `--install` | Force `npm ci` even if `node_modules` looks current |
| `--assemble` | Assemble the site into `_site/` but do not deploy |
| `--deploy` | Publish with `npx --yes wrangler deploy` |

On Windows, run it as `python -X utf8 scripts/release-local.py ...` to avoid cp1252 decoding errors on npm/wrangler output.

With `--deploy`, `_site/` is assembled from `dist/` with the `__VERSION__` placeholder in both HTML files stamped as `<branch>+<sha7>`, and `wrangler.jsonc` publishes it as the static assets of the Worker `usb-tool`, together with `worker/index.js` (run first only for `/api/*`). The deployed version is the `build-version` meta tag in the page source. Credentials come from `npx wrangler login` or from `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in a git-ignored `.env` (template: `.env.example`). `dist/` and `_site/` are git-ignored.

## Contributing

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for setup, conventions and the pull request process. Related documents: [docs/CODE_OF_CONDUCT.md](docs/CODE_OF_CONDUCT.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/FEATURE_TOOL_HANDOFF.md](docs/FEATURE_TOOL_HANDOFF.md).

Several tools can perform security testing or send keystrokes and credentials to real targets. Use them only on devices and systems you own or are authorized to test.

## Acknowledgments

Third-party dependencies, projects ported or modeled on (usb-rea, Mayhem Mobile, CyberChef, the WarHog web flasher) and the firmware and hardware the app integrates with are listed in [docs/ACKNOWLEDGMENTS.md](docs/ACKNOWLEDGMENTS.md).

## License

MIT; see [LICENSE](LICENSE). Exceptions:

- `src/mayhem-mobile/` and the bundle built from it (`public/mayhem/`) are GPL-3.0, built from PortaPack Mayhem. The site serves its source at `/mayhem/mayhem-mobile-source.zip` and the license at `/mayhem/LICENSE.txt`; see [src/mayhem-mobile/LICENSE](src/mayhem-mobile/LICENSE).
- `src/utils/usbrea/` is a port of [usb-rea](https://github.com/emirmrkaljevic/usb-rea) (MIT, Emir Mrkaljević); see [src/utils/usbrea/LICENSE](src/utils/usbrea/LICENSE).
- Bundled third-party packages keep their own licenses. `npm run build` writes their notices to `dist/THIRD_PARTY_NOTICES.txt`, served at `/THIRD_PARTY_NOTICES.txt`.
