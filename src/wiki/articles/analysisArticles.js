/**
 * Analysis & Protocol Lab Wiki Articles — Comprehensive Technical Manual
 * Covering Packet Lab, Logic Analyzer, CAN Bus, I2C/SPI Explorer, Modbus RTU, Plotter, and MitM Bridge
 */

export const ANALYSIS_ARTICLES = [
  {
    id: 'packet-analyzer',
    toolId: 'packet-analyzer',
    category: 'analysis',
    title: 'Packet & Protocol Lab — 802.11 Dissector, PCAP & Packet Framer',
    summary: 'Master raw 802.11 Wi-Fi promiscuous frame capture, EAPOL 4-way handshakes, PCAP export for Wireshark, hex stream slicing, and custom serial protocol framing.',
    tags: ['Wi-Fi', '802.11', 'PCAP', 'Packet Framer', 'Hex Stream', 'Dissector', 'EAPOL', 'Handshake', 'Wireshark'],
    readTime: '24 min read',
    content: `
# Packet & Protocol Lab — 802.11 Dissector & PCAP Studio

The **Packet & Protocol Lab** groups four packet-inspection views: a capture viewer that opens radiotap \`.pcap\` files (or follows a serial stream) and exports CSV / \`.pcap\`, a Kismet Studio client for Alfa-style Wi-Fi monitor setups, a live hex stream viewer and a custom serial packet framer (start/end bytes, fixed length or SLIP).

---

### 1. What Is This Tool & Why Do You Need It?

Normally, network cards filter out Wi-Fi frames that aren't addressed to your specific computer. In cybersecurity auditing and wireless protocol development, you need to see **everything** in the air: beacon frames announcing access points, probe requests from smartphones searching for known home Wi-Fi networks, deauthentication packets, and cryptographic key exchanges.

The **Packet & Protocol Lab** has four sub-tabs: a **Wi-Fi & PCAP Analyzer** that opens captures, a live **Kismet Studio** client for a real Kismet server, a **Hex Stream Viewer** for the shared serial stream, and a **Packet Framer** that slices that stream into packets. The analyzer starts empty: it does not capture raw 802.11 itself. You capture with a sniffer (Kismet, Wireshark, an ESP32 sniffer that writes a pcap) and **Open capture** the radiotap \`.pcap\` / \`.cap\` file, or tick **Follow serial stream** to turn serial lines into rows. The 802.11 background below explains the formats you will meet when using sniffers and Kismet.

---

### 2. How 802.11 Promiscuous Sniffing Works Under the Hood

When an ESP32 Wi-Fi radio enters promiscuous mode (\`esp_wifi_set_promiscuous(true)\`), the baseband MAC filter is bypassed. Every valid RF packet on the tuned 2.4GHz channel is captured and delivered to the software callback with an \`esp_wifi_promiscuous_pkt_t\` header containing:
- **RSSI (Received Signal Strength Indicator)**: Received power in dBm (e.g. \`-45 dBm\` is strong, \`-88 dBm\` is faint).
- **Secondary Channel / Channel Frequency**: Which 20MHz/40MHz channel the frame arrived on.
- **Timestamp & Noise Floor**: Internal microsecond hardware clock.

#### The IEEE 802.11 MAC Frame Structure
Every raw Wi-Fi frame conforms to this binary format:
\`\`\`
+--------------------+--------------+--------------+--------------+--------------+-------------+---------------+----------+
| Frame Control (2B) | Duration(2B) | Address 1(6B)| Address 2(6B)| Address 3(6B)| Seq Ctrl(2B)| Payload (N B) | FCS (4B) |
+--------------------+--------------+--------------+--------------+--------------+-------------+---------------+----------+
\`\`\`

<details>
<summary>Deep Dive: 802.11 Frame Control Bitmask & EAPOL 4-Way Handshake Cryptographic Math</summary>

#### 16-Bit Frame Control Field Bitmask
The first 2 bytes of every 802.11 packet dictate how the rest of the MAC header must be parsed:

| Bit Range | Field Name | Meaning & Common Values |
| :--- | :--- | :--- |
| **B0 - B1** | Protocol Version | Always \`00\` in modern 802.11 networks. |
| **B2 - B3** | Type | \`00\` = Management, \`01\` = Control, \`10\` = Data, \`11\` = Reserved. |
| **B4 - B7** | Subtype | Detailed frame action (e.g. \`1000\` = Beacon, \`0100\` = Probe Req, \`1100\` = Deauth). |
| **B8** | To DS | \`1\` if destination is the Distribution System (wired AP backbone). |
| **B9** | From DS | \`1\` if frame originated from the Distribution System. |
| **B10** | More Fragments | \`1\` if higher-layer packet was fragmented into multiple frames. |
| **B11** | Retry | \`1\` if frame is a retransmission due to missing 802.11 ACK. |
| **B12** | Power Mgmt | \`1\` if transmitter station is entering 802.11 Power Save mode. |
| **B13** | More Data | \`1\` if AP has buffered frames ready for power-saving station. |
| **B14** | Protected Frame | \`1\` if payload is encrypted (WEP, TKIP, CCMP AES, GCMP). |
| **B15** | Order | \`1\` if StrictlyOrdered transmission service is requested. |

#### EAPOL 4-Way Handshake Mathematical Key Derivation
To authenticate and generate the session encryption keys without transmitting passwords over the air, WPA/WPA2 utilizes the 4-way handshake:

1. **PMK (Pairwise Master Key)**: Derived from the WPA passphrase and SSID using PBKDF2:
   \`\`\`text
   PMK = PBKDF2(HMAC-SHA1, Passphrase, SSID, 4096 iterations, 256 bits)
   \`\`\`
2. **Message 1 (AP -> Station)**: The AP generates a 256-bit random number called the **ANonce** and transmits it with a Key Replay Counter.
3. **Message 2 (Station -> AP)**: The station generates its own 256-bit random number called the **SNonce**. The station now has all 5 inputs to derive the **PTK (Pairwise Transient Key)**:
   \`\`\`text
   PTK = PRF-512(PMK, "Pairwise key expansion", Min(AA,SPA) || Max(AA,SPA) || Min(ANonce,SNonce) || Max(ANonce,SNonce))
   \`\`\`
   - \`AA\`: Access Point MAC Address (6 bytes).
   - \`SPA\`: Station Supplicant MAC Address (6 bytes).
   - The station calculates a **MIC (Message Integrity Code)** using the KCK (Key Confirmation Key, bits 0-127 of PTK) and attaches it to Message 2.
4. **Message 3 (AP -> Station)**: The AP verifies the MIC, increments the replay counter, and transmits the **GTK (Group Temporal Key)** encrypted with the KEK (Key Encryption Key).
5. **Message 4 (Station -> AP)**: Final confirmation MIC from the station. Both sides now activate AES-CCMP encryption.

</details>

<details>
<summary>Custom Protocol Framer: SLIP & Byte Stuffing Background</summary>

The **Packet Framer** supports three framing modes: **Start / End Byte** (custom hex delimiters, default \`0xAA\` / \`0x55\`), **Fixed Length** (default 16 bytes) and **SLIP (0xC0)**. COBS is background only: it appears in the tab's name but the framer has no COBS mode.

#### SLIP (Serial Line Internet Protocol — RFC 1055)
- **Frame End**: \`0xC0\` (Octal \`0300\`).
- **Frame Escape**: \`0xDB\` (Octal \`0333\`).
- If data byte is \`0xC0\`, the sender replaces it with \`0xDB 0xDC\`.
- If data byte is \`0xDB\`, the sender replaces it with \`0xDB 0xDD\`.
- The tool's SLIP mode cuts the stream at \`0xC0\` boundaries. It does not un-escape the payload.

#### COBS (Consistent Overhead Byte Stuffing) — background
- Encodes a packet of *N* bytes with at most $\lfloor N/254 \rfloor + 1$ bytes of overhead.
- Removes all zero (\`0x00\`) bytes from the payload so \`0x00\` can serve as the packet delimiter.

</details>

---

### 3. Complete UI Control Mapping

**Lab sub-tabs**

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **Wi-Fi & PCAP Analyzer** | Tab | Sample-frame viewer (802.11, EAPOL, NMEA, Modbus examples). |
| **Kismet Studio (Alfa / 802.11)** | Tab | Live client for a Kismet server. |
| **Hex Stream Viewer** | Tab | Live hex/ASCII view of the shared serial byte stream. |
| **Packet Framer (SLIP / COBS)** | Tab | Frames the byte stream by start/end bytes, fixed length or SLIP. |

**Wi-Fi & PCAP Analyzer**

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **Open capture** | File button | Opens a radiotap \`.pcap\` / \`.cap\` file and dissects every packet (802.11 type/subtype, addresses, SSID, channel, RSSI). An unreadable file shows "Could not open ...". |
| **Clear** | Button | Empties the packet table. |
| **Load demo frames** | Button | Loads five built-in example frames (beacon, probe request, EAPOL message 1, NMEA sentence, Modbus response). They are not captured from anything: a **DEMO DATA** badge is shown while they are in the table. |
| **Export CSV** | Button | Downloads the table as \`skons_packet_capture.csv\`. |
| **Export .pcap** | Button | Writes the frames that came from an opened capture as a real radiotap \`skons_packet_capture.pcap\` for Wireshark. Disabled when no pcap-origin frames are loaded (serial and demo rows are not packets). |
| **Filter by MAC, SSID, protocol...** | Text Input | Live filter on protocol, source, destination or SSID. |
| **ALL / Management / Data / Serial** | Buttons | Filter by frame type. |
| **Follow serial stream** | Checkbox | Turns newly received serial lines (split at LF, or every 512 bytes) into "Serial" rows; NMEA sentences are labelled as such. It ignores data received before you ticked it, and removes demo frames. **Status** shows LIVE while data arrived in the last 5 seconds, otherwise IDLE. |
| **Frames** | Counter | Number of rows matching the filter. Only the first 1,000 are listed; narrow the filter to see the rest. |
| **Packet Capture Stream** | Table | Time, Protocol, Source, Destination / SSID and RSSI per frame. |
| **Frame Details & Hex Inspector** | Panel | Frame type, channel, addresses (Addr1-3 for 802.11), BSSID, payload length and raw hex of the selected row. |

**Hex Stream Viewer**

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **8-Byte / 16-Byte** | Toggle | Bytes per row. |
| **Search hex (e.g. 55 AA)...** | Text Input | Highlights matching byte sequences. |
| **Auto-scroll** | Icon button | Follows incoming bytes. |
| **HEX / C[]** | Buttons | Copy the visible bytes as a hex string or a C array. |
| **Clear Hex Stream Buffer** | Icon button | Clears the hex stream buffer. |

**Packet Framer**

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **Start / End Byte, Fixed Length, SLIP (0xC0)** | Buttons | Framing mode. |
| **START / END / LENGTH** | Inputs | Frame delimiter bytes (hex) or fixed frame length. |
| **Pause / Resume** | Button | Pauses frame extraction. |
| **Search hex bytes or ASCII payload...** | Text Input | Filters the framed packets. |
| **Export JSON** | Button | Downloads the framed packets. |
| **Clear Packets** | Button | Empties the packet list. |

---

#### Walkthrough A: Framing a Binary Serial Stream
1. Connect your device from the header so bytes flow into the shared stream.
2. Open the **Packet Framer (SLIP / COBS)** sub-tab.
3. Pick **Start / End Byte** and enter the **START** / **END** bytes (e.g. \`0xAA\` and \`0x55\`), or choose **Fixed Length** (set **LENGTH**) or **SLIP (0xC0)**.
4. Each complete frame appears in the table with Time, Bytes, Opcode (the second byte), Hex Payload and ASCII. Use the search box to filter by hex or ASCII.
5. Click a row to open the **Packet Inspector**, which also shows its CRC-16/Modbus.
6. Click **Export JSON** to save the framed packets. Use the pause button to freeze capture.

#### Walkthrough C: Inspecting a Capture File
1. Open the **Wi-Fi & PCAP Analyzer** sub-tab. It starts empty.
2. Click **Open capture** and pick a radiotap \`.pcap\` / \`.cap\` file (for example one saved by Kismet or Wireshark).
3. Filter with the search box or the **ALL / Management / Data / Serial** buttons.
4. Click a row to see its addresses, BSSID, SSID, channel, length and raw hex in the details pane.
5. **Export CSV** saves the table; **Export .pcap** writes the opened packets back out as a radiotap \`.pcap\`.
6. No capture handy? **Load demo frames** shows five labelled example rows (a **DEMO DATA** badge is displayed) so you can try the filters.

<details>
<summary>Deep Dive: Alfa Network Wi-Fi Adapters & Kismet REST / WebSocket Architecture</summary>

#### 1. Alfa Wi-Fi Adapter Chipset Matrix
Alfa Network USB adapters are the global gold standard for 802.11 monitor mode, raw frame capture, and penetration auditing:

| Model | Silicon Chipset | Frequency Bands | Max Radiated Power | Linux Kernel Driver | Special Characteristics |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AWUS036ACH** | Realtek RTL8812AU | 2.4 GHz & 5 GHz (802.11ac) | Up to 1000 mW (30 dBm) | \`rtl8812au-dkms\` | 2x2 MIMO dual-dipole. The most widely deployed dual-band 802.11ac audit card. |
| **AWUS1900** | Realtek RTL8814AU | 2.4 GHz & 5 GHz (802.11ac) | High Power (Quad Amp) | \`rtl8814au-dkms\` | 4T4R quad-antenna array for high-density enterprise 5GHz spectrum audits. |
| **AWUS036NHA** | Qualcomm Atheros AR9271 | 2.4 GHz (802.11b/g/n) | 28 dBm | \`ath9k_htc\` (In-Tree) | 100% open-source firmware. Legendary frame injection and low-level MAC stability. |
| **AWUS036AXM** | MediaTek MT7921AUN | 2.4, 5 & 6 GHz (Wi-Fi 6E) | Standard High Efficiency | \`mt7921u\` (Linux 5.18+) | Next-gen Wi-Fi 6E (802.11ax) capture supporting pristine 6GHz UNII-5 to UNII-8 channels. |
| **AWUS036NH** | Ralink RT3070 | 2.4 GHz (802.11b/g/n) | 2000 mW (Ultra-High) | \`rt2800usb\` (In-Tree) | Exceptional receiver sensitivity for long-range rural or perimeter auditing. |
| **Panda PAU09** | Ralink RT5572 | 2.4 GHz & 5 GHz (802.11a/b/g/n N600) | High Gain Dual-Band | \`rt2800usb\` (In-Tree) | Dual-band 2x2:2 MIMO (300Mbps + 300Mbps) with out-of-the-box monitor mode & frame injection. |

#### 2. Kismet Daemon REST & WebSocket API Specification
Kismet functions as a headless multi-threaded C++ RF capture engine serving real-time JSON and WebSockets on port \`2501\`:
- \`GET /system/status.json\`: Server health, memory, thread pool, and total packets per second.
- \`GET /devices/views/all/devices.json\`: Master device catalog containing BSSID, SSID, channel frequency, signal RSSI (min/max/current), cryptography types, associated clients, and OUI vendors.
- \`GET /alerts/all_alerts.json\`: Wireless Intrusion Detection System (WIDS) alerts (Deauth floods, Rogue APs, Channel hop violations).
- \`GET /channels/channels.json\`: Channel utilization and RF congestion across 2.4GHz and 5GHz bands.
- \`GET /pcap/all.pcapng\`: Real-time streaming PCAP-NG capture file directly from monitor interfaces.
- \`ws://localhost:2501/devices/views/all/devices.ws\`: High-throughput binary WebSocket stream pushing delta device updates without polling overhead.

#### 3. WIDS Alerts
The **WIDS Intrusion Alerts** tab lists the alerts Kismet itself raises (the tool polls the server's alert list and colors them by severity). Typical Kismet alerts cover deauthentication floods, suspected rogue / evil-twin access points and malformed probe responses. The detection thresholds belong to Kismet, not to this tool.

</details>

#### Walkthrough B: Dual-Band Auditing with Alfa AWUS036ACH & Kismet Studio
1. Plug your Alfa AWUS036ACH or AWUS1900 adapter into your workstation USB 3.0 port.
2. Open a terminal and put the Alfa adapter into monitor mode:
   \`\`\`bash
   sudo airmon-ng check kill && sudo airmon-ng start wlan1
   kismet -c wlan1mon
   \`\`\`
3. In Skon's USB Tool, switch to the **Kismet Studio (Alfa / 802.11)** tab.
4. Set the server URL (default \`http://localhost:2501\`) and, if Kismet needs a login, its API key or \`user:password\`, then click **Connect Kismet**.
5. If this page is served over https (or Kismet doesn't send CORS headers), the browser will block the direct call. Click **Docker backend** in the proxy bar, bring up the \`cors-proxy\` service, set it as the proxy, and connect again — requests then route through \`localhost:47101\` to Kismet. Kismet still does all the radio capture itself.
6. The device catalog populates with dual-band 2.4 GHz and 5 GHz Access Points and client stations from the live server.
7. Switch to **Channels & Congestion** to identify clear 5 GHz DFS channels or examine 2.4 GHz channel overlap on 1, 6, and 11.
8. Check the **WIDS Intrusion Alerts** tab to monitor for deauth floods, rogue APs, or beacon injection attacks in real time!
9. Click **WiGLE CSV** to export geolocated access points for wireless mapping submission.

---

### 5. Complete Troubleshooting & Diagnostic Matrix

| Error Message / Symptom | Root Cause | Engineering Solution |
| :--- | :--- | :--- |
| **Packets table is empty** | The Wi-Fi & PCAP Analyzer starts empty and after **Clear**. | Click **Open capture** to load a \`.pcap\`, tick **Follow serial stream**, or click **Load demo frames** for labelled examples. |
| **"Could not open ..." after Open capture** | The file is not a classic pcap in the radiotap (802.11) link type. | Re-save the capture as pcap with the IEEE 802.11 radiotap link type (pcapng files must be converted). |
| **Export .pcap is greyed out** | Only frames from an opened capture can be written back as a pcap. | Open a capture first; serial and demo rows are not packets. |
| **Hex Stream Viewer / Packet Framer show nothing** | No serial device is connected, or nothing is arriving. | Connect a board from the header, then check that the Terminal shows traffic. |
| **Packet Framer finds no packets** | Start/End bytes or length do not match the stream. | Check the **START** / **END** hex values (e.g. \`0xAA\`, \`0x55\`), the **LENGTH**, or switch to **SLIP (0xC0)**. Framing is paused if the pause button is active. |
| **Cannot Connect to Kismet (Port 2501)** | Kismet daemon is not running or blocked by local firewall. | Run \`kismet -c wlan1mon\` in terminal. Verify \`http://localhost:2501\` responds in browser. |
| **Connect fails only from the hosted (https) site** | Browser blocks a plain-http / non-CORS Kismet from an https page. | Run the \`cors-proxy\` Docker backend and set it as the proxy in Kismet Studio's proxy bar; requests then reach Kismet via \`localhost:47101\`. |
| **Kismet refused the login** | Kismet needs an API key or user:password. | Enter the API key (sent as the \`KISMET\` URL parameter) or \`user:password\` (sent as Basic auth) and connect again. |
| **Alfa Adapter Not Entering Monitor Mode** | NetworkManager or wpa_supplicant reclaiming USB interface. | Run \`sudo airmon-ng check kill\` prior to starting monitor mode. Ensure correct DKMS driver is installed. |

---

### Implementation & Architecture

- **Component:** [\`src/components/tools/ProtocolPacketLab.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/ProtocolPacketLab.jsx) is a thin tab router. The sub-tabs are **Wi-Fi & PCAP Analyzer** (\`PacketAnalyzerWorkbench\`), **Kismet Studio (Alfa / 802.11)** (\`KismetStudioWorkbench\`), **Hex Stream Viewer** (\`HexViewer\`) and **Packet Framer (SLIP / COBS)** (\`PacketFramer\`). The tool IDs \`packet-analyzer\`, \`hex\`, \`packets\` and \`kismet\` all open this same lab on the matching sub-tab.
- **Wi-Fi & PCAP Analyzer:** \`PacketAnalyzerWorkbench\` starts empty. **Open capture** reads a radiotap pcap with \`src/utils/pcapReader.js\` and turns each record into a row with \`src/utils/packetFrames.js\` (802.11 type/subtype, addresses, SSID, channel, RSSI); **Follow serial stream** adds LF-split serial lines from the shared \`hexByteStream\` (only bytes received after it is ticked). It ships five clearly labelled demo frames (**Load demo frames**, shown with a **DEMO DATA** badge). It does not detect handshakes. **Export CSV** writes the table and **Export .pcap** writes only the frames that came from an opened capture.
- **Hex stream:** \`HexViewer\` renders \`hexByteStream\` straight from the shared \`SerialContext\` (every RX/TX byte, color-coded by direction, newest 4096 bytes shown in the lab), so it reflects whatever the Terminal is connected to.
- **Framing:** \`PacketFramer\` slices that same byte stream into packets using Start / End byte, Fixed Length or SLIP (0xC0) framing, and shows a CRC-16/Modbus value for the selected packet.
- **Kismet:** \`KismetStudioWorkbench\` talks to a Kismet server's REST API through \`src/utils/kismetClient.js\` (optionally via the local \`cors-proxy\` Docker backend). Kismet does all the radio capture.

---

### 6. Upstream Standards & Engineering Attribution

| Standard / Component | Authoring Organization / Maintainers | Reference & Specification |
| :--- | :--- | :--- |
| **Kismet Wireless Network Detector & IDS** | Mike Kershaw (dragorn) & Kismet Wireless | [kismetwireless.net](https://www.kismetwireless.net) (GPL-2.0) |
| **Alfa Network High-Gain Wireless Hardware** | Alfa Network Inc. (Taiwan) | [alfa.com.tw](https://www.alfa.com.tw) (Hardware Specs) |
| **IEEE 802.11 Wireless LAN MAC Standard** | IEEE Computer Society LAN/MAN Standards Committee | [IEEE 802.11-2020](https://standards.ieee.org) |
| **Libpcap / PCAP File Format Specification** | The Tcpdump & Libpcap Project (Van Jacobson, Craig Leres, Steven McCanne) | [tcpdump.org](https://www.tcpdump.org) (BSD 3-Clause) |
| **Wireshark Packet Dissector Architecture** | The Wireshark Foundation & Gerald Combs | [wireshark.org](https://www.wireshark.org) (GPL-2.0) |
`
  },
  {
    id: 'logic-analyzer',
    toolId: 'logic-analyzer',
    category: 'analysis',
    title: '24MHz Logic Analyzer — Multi-Channel Waveforms & Protocol Decoders',
    summary: 'Hardware digital signal analysis up to 24 MSps, SUMP (channel count from the device, level and edge triggers, pre-trigger) and fx2lafw (8 or 16 channels) capture, protocol decoders (I2C, UART, SPI, 1-Wire, CAN, WS2812, IR, SWD) with stacked decoders, edge/pattern search, sessions, and VCD / PulseView .sr export and import.',
    tags: ['Logic Analyzer', '24MHz', 'Waveforms', 'Protocol Decoder', 'Sigrok', 'VCD', 'SPI', 'I2C', 'UART'],
    readTime: '22 min read',
    content: `
# 24MHz Logic Analyzer — Digital Signal Workbench

The **Logic Analyzer** workbench is a multi-channel digital logic analyzer (8 channels on most hardware; the count comes from the device) and protocol decoder in your browser. It captures from low-cost logic hardware (SUMP-protocol devices over Web Serial, such as Arduino / Raspberry Pi Pico sketches and the Open Bench Logic Sniffer, or Cypress FX2LP boards running sigrok's fx2lafw firmware over WebUSB), or opens existing \`.vcd\` / PulseView \`.sr\` files. It decodes I2C, UART, SPI, 1-Wire, CAN, WS2812, IR (NEC / RC-5) and SWD directly over the waveform.

---

### 1. What Is This Tool & Why Do You Need It?

When debugging communication between two chips (for example, an ESP32 talking to an OLED display or EEPROM), software serial print statements can't tell you if the clock line is glitching, if an acknowledgment bit was missed, or if timing setup/hold requirements were violated.

An oscilloscope displays analog voltages, but a **Logic Analyzer** records the digital states (\`0\` and \`1\`) across multiple parallel channels simultaneously. It allows you to:
- Verify exact clock frequencies.
- Measure microsecond pulse widths.
- Decode serial bytes right on top of the physical signal traces.
- Catch intermittent bus lockups with edge triggers.

---

### 2. Hardware Specifications & Pinout

| Channel | Function / Color | Voltage Tolerance | Recommended Use |
| :--- | :--- | :--- | :--- |
| **D0** | Brown | 0V to 5.5V TTL | Decoder defaults: I2C SCL |
| **D1** | Red | 0V to 5.5V TTL | I2C SDA |
| **D2** | Orange | 0V to 5.5V TTL | UART RX (default) |
| **D3** | Yellow | 0V to 5.5V TTL | Free; any role can be remapped |
| **D4 - D7**| Green/Blue/Violet/Grey | 0V to 5.5V TTL | SPI defaults: CS = D4, MOSI = D5, MISO = D6, CLK = D7 |
| **GND** | Black | **0V Reference** | **MANDATORY**: Must connect to target board ground! |

Wire colors vary by board (the colors shown are the usual 24 MHz 8-channel clone leads). The decoder defaults above can be changed with the role dropdowns in the Protocol Decoder bar.

<details>
<summary>Hardware Architecture: Cypress FX2LP GPIF Engine & 24 MSps Nyquist Limits</summary>

#### Cypress FX2LP (CY7C68013A) Streaming Architecture
Low-cost $8 USB logic analyzers utilize the Cypress FX2LP microcontroller running custom open-source Sigrok firmware:
- **General Programmable Interface (GPIF)**: Bypasses the 8051 CPU core entirely. It latches Port B/D pins directly into internal FIFO buffers at 24 MHz driven by a 48 MHz crystal oscillator.
- **USB 2.0 High-Speed Bulk Streaming**: Pours uncompressed 8-bit samples across USB Bulk Endpoint 2 (512-byte packets) at up to **192 Mbps** ($24 \text{ MSps} \times 8 \text{ bits}$).
- **Host-Side Buffer**: Skon's USB Tool reads the bulk byte stream over WebUSB into the packed sample buffer, which is then drawn on the waveform canvas.

#### Nyquist-Shannon Sampling Constraints
To faithfully reconstruct digital square pulses without aliasing:
$$\text{Sample Rate} \ge 4 \times f_{\text{signal}}$$
- **115,200 baud UART**: Bit duration is $8.68\,\mu\text{s}$. At 2 MSps, each bit has 17 samples, providing excellent timing margin.
- **400 kHz Fast-Mode I2C**: Clock half-period is $1.25\,\mu\text{s}$. Requires at least 8 MSps (10 samples per half-period) to verify clock stretching and setup/hold times.
- **SPI at 4 MHz**: Requires the maximum 24 MSps rate (6 samples per clock cycle).

</details>

<details>
<summary>Sigrok / PulseView VCD File Format Specification</summary>

When clicking **VCD**, the analyzer generates standard IEEE 1364 **Value Change Dump** files compatible with Sigrok, PulseView, and GTKWave:

\`\`\`text
$date 2026-10-24T00:00:00.000Z $end
$version Skon's USB Tool logic analyzer $end
$comment samplerate 24000000 $end
$timescale 1 ns $end
$scope module logic $end
$var wire 1 ! D0 $end
$var wire 1 " D1 $end
$var wire 1 # D2 $end
$var wire 1 $ D3 $end
...(eight signals, D0 to D7)
$upscope $end
$enddefinitions $end
#0
0!
0"
1#
1$
#42
1!
#83
0!
\`\`\`
Every value change records a timestamp (\`#41\`, in the file's timescale unit) followed by the logic state and channel token (\`1!\`), minimizing file sizes compared to raw CSV dumps. Signals are named after the channel names (default \`D0\`..\`D7\`). The \`.sr\` export is a PulseView/sigrok session file for the same data, and both formats can be re-opened with **OPEN .VCD / .SR**.

</details>

---

### 3. Complete UI Control Mapping

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **CONNECT SUMP (SERIAL)** | Button | Opens a SUMP device over Web Serial (115200 baud), checks its \`1ALS\` ID and reads its metadata. |
| **CONNECT FX2 (USB)** | Button | Opens an FX2 board over WebUSB (fx2lafw \`1D50:608C\`, Saleae-clone / USBee IDs or a blank Cypress FX2). A board without fx2lafw shows **LOAD FIRMWARE FILE** (\`.fw\`, \`.bin\`, \`.hex\`, \`.ihx\`), uploads it to RAM, and re-enumerates; on Windows it needs the WinUSB driver (Zadig). Needs Chrome or Edge. |
| **DISCONNECT** | Button | Closes the connected device. |
| **OPEN .VCD / .SR** | Button | Loads a VCD or PulseView \`.sr\` file into the buffer for decoding. |
| **CAPTURE SIGNAL** | Button | Acquires one buffer from the connected device (shows progress for FX2). Disabled without a device. |
| **RATE** | Dropdown | 20 kHz up to 24 MHz (the device may use a nearby achievable rate, shown as "capture is ..."). |
| **SAMPLES** | Dropdown | 1,024 up to 1M samples. For a SUMP device the list only offers depths up to the sample memory the device reports; a larger request is refused instead of returning a short or wrapped buffer. |
| **HW TRIGGER MASK / VALUE** | Hex inputs | SUMP only, level trigger: channels in the mask must match the value to start capture; mask \`00\` starts immediately. |
| **EDGE** | Dropdown | SUMP only: **none**, **rising** or **falling** on the masked channel. SUMP has no native edge trigger, so it is programmed as two trigger stages (old level, then new level); the device must support multi-stage triggers. |
| **PRE-TRIGGER** | Slider | SUMP only, 0–90 %: how much of the buffer is kept from before the trigger. The trigger point is drawn as a red dashed marker and cursor A is placed on it. |
| **16-bit wide mode** | Checkbox | FX2 (fx2lafw) only: captures 16 channels instead of 8. fx2lafw cannot report how many inputs a board has, so only tick it on 16-channel boards; on an 8-input board the upper channels are meaningless. |
| **Zoom out / Zoom in / Fit whole capture** | Buttons | Zoom the waveform; also mouse wheel pans and Ctrl+wheel zooms. |
| **Waveform canvas** | Viewport | Timing diagram with one row per channel: the channel count comes from the device (SUMP metadata reports up to 32 channels; FX2 gives 8, or 16 in wide mode), labelled **CHANNELS (D0 - Dn)**. Click sets cursor A, Shift-click cursor B; ΔT and 1/ΔT are shown. **TIMELINE PAN** slider scrolls. |
| **FIND** | Dropdown + PREV / NEXT | Searches from cursor A for a rising edge, falling edge, any edge, glitch (short pulse) or pattern (mask/value) on a channel. |
| **VCD / PULSEVIEW .SR** | Buttons | Export the capture as a Value Change Dump or a PulseView/sigrok session file. |
| **Protocol Decoder buttons** | Buttons | Pick I2C, UART, SPI, 1-Wire, CAN, WS2812, IR or SWD; role dropdowns map decoder signals to D0-D7 and parameter fields (baud, parity, SPI mode...) appear. |
| **AUTO-BAUD** | Button | UART only: estimates the baud rate from the shortest pulses. |
| **STACK** | Dropdown | Adds a second decoder on top of the protocol decoder's output, drawn in its own annotation lane and listed in the table: **SPI flash commands** (names JEDEC commands and identifies the chip from a JEDEC ID read, e.g. Winbond W25Q128), **EEPROM / register names** for I2C (with an address-bytes field), **NMEA 0183 (GPS)** for UART (with checksum check) and **UDS / OBD / J1939 names** for CAN. Commands cut off by the end of the capture are marked "cut short". |
| **CSV** | Button | Exports the decoded items. |
| **OPEN SESSION / SAVE SESSION** | Buttons | Save the capture, channel names, decoder and stack settings to a JSON session file and open it again later (wide captures included). |
| **Channel Measurements** | Table | Per channel name (editable), edges, frequency, duty and min/max pulse. |

---

### 4. Step-by-Step Engineering Walkthroughs

#### Walkthrough A: Decoding an I2C Sensor Bus
1. Connect **GND** to target board ground. Connect **D0** to SCL (Clock) and **D1** to SDA (Data).
2. Click **CONNECT SUMP (SERIAL)** or **CONNECT FX2 (USB)** and pick your device.
3. Set **RATE** to **8 MHz** and **SAMPLES** to a depth your device supports (e.g. **100k Samples**).
4. For a SUMP device, optionally set **HW TRIGGER MASK** / **VALUE** (hex, e.g. mask \`02\` value \`00\` to start when D1 is low). Mask \`00\` starts at once. FX2 captures start immediately.
5. Click **CAPTURE SIGNAL**.
6. In the **Protocol Decoder** bar choose **I2C** and make sure **SCL** is D0 and **SDA** is D1.
7. The canvas shows START/STOP flags, address badges (e.g. \`W 0x68 ACK\`), data bytes and NACKs, and a transaction summary lists each READ/WRITE with its bytes. Click a row in the table to jump to it.
8. Use **FIND** (rising edge, falling edge, any edge, glitch or pattern) with **PREV** / **NEXT** to hunt for events, and click the canvas for cursor A or Shift-click for cursor B to read ΔT and 1/ΔT.

---

### 5. Complete Troubleshooting & Diagnostic Matrix

| Error Message / Symptom | Root Cause | Engineering Solution |
| :--- | :--- | :--- |
| **\`USB transfer\` error / gaps in the capture** | Host computer USB bus cannot sustain the bulk transfer at 12 MS/s and above. | Lower sample rate to 8 MHz or less, or unplug other high-bandwidth USB devices. |
| **Access denied / cannot claim interface (Windows)** | The FX2 board is not using the WinUSB driver. | Install WinUSB for the board with Zadig. |
| **Device answered "...", not the SUMP ID "1ALS"** | The selected serial port is not a SUMP analyzer. | Pick the right port, or use **CONNECT FX2 (USB)** for FX2 boards. |
| **Signals Always Read High (3.3V / 5V)** | Ground reference is not connected between analyzer and target. | Connect the black GND pin directly to the microcontroller or sensor ground plane. |
| **Nothing decoded on these channels** | Wrong channel mapping or options in the Protocol Decoder bar. | Choose the right channel per role (SCL/SDA, RX, CLK/MOSI...) and check the parameters. |
| **Decoded UART Characters are Gibberish / "Sample rate too low"** | Sample rate is too low or baud rate parameter in decoder is incorrect. | Use at least 4x the baud rate as sample rate (the decoder refuses below 2 samples per bit), or press **AUTO-BAUD**. |

---

### Implementation & Architecture

> **Capture hardware.** SUMP devices over Web Serial (115200 baud): the tool reads the
> device metadata (channel count, sample memory), enables only the channel groups the device
> has, programs the divider, sample count, pre-trigger and trigger stages, then reads the
> buffer (newest sample first, reversed for display). FX2 boards over WebUSB with
> fx2lafw: samples stream from bulk endpoint 2 at up to 24 MS/s (USB gaps are
> possible above ~12 MS/s), 8 channels or 16 in wide mode. There is no demo / simulated capture mode in the tool; without hardware you can open a \`.vcd\` or PulseView \`.sr\` file instead.

- **Component:** [\`src/components/tools/LogicAnalyzerWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/LogicAnalyzerWorkbench.jsx) holds the sample rate (up to 24 MHz), the named channels (renameable in the Channel Measurements table), and a **packed digital sample buffer** with one bit per channel: a \`Uint8Array\` for up to 8 channels, \`Uint16Array\` for 16 and \`Uint32Array\` for up to 32.
- **Stacked decoders:** [\`src/utils/logicStacks.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicStacks.js) runs the second-level decoders (SPI flash, I2C EEPROM, UART NMEA, CAN UDS/OBD/J1939) on the protocol decoder's items; each entry in \`DECODERS\` declares which stacks it supports.
- **Decoders:** [\`src/utils/logicDecoders.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicDecoders.js) holds the edge-walking decoders (I2C, UART, SPI, 1-Wire, CAN, WS2812, IR NEC / RC-5, SWD), the trigger/pattern search, per-channel measurements and the VCD / \`.sr\` import and export. Decoded items are drawn as annotations under the waveforms and listed in a table (click a row to jump to it).
- **Capture:** [\`src/utils/logicAnalyzerDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicAnalyzerDriver.js) provides \`SumpAnalyzer\` (serial) and \`Fx2LogicAnalyzer\` (WebUSB, including firmware upload through the FX2's 0xA0 vendor request). Both fill the packed buffer; imported files fill it too.

---

### 6. Upstream Project & Engineering Attribution

| Project / Component | Author(s) / Organization | Repository & Reference | License |
| :--- | :--- | :--- | :--- |
| **The sigrok Project (libsigrok, PulseView)** | Uwe Hermann, Bert Vermeulen, and sigrok contributors | [sigrok.org](https://sigrok.org) | GPL-3.0 |
| **fx2lafw Open-Source Logic Analyzer Firmware** | The sigrok Project (Cypress FX2LP GPIF streaming engine) | [sigrok.org/wiki/Fx2lafw](https://sigrok.org/wiki/Fx2lafw) | GPL-2.0 |
| **Value Change Dump (VCD) Standard** | IEEE 1364-1995 / IEEE 1800 SystemVerilog specification | [IEEE Verilog Spec](https://standards.ieee.org) | Open IEEE Standard |
| **EZ-USB FX2LP Microcontroller Silicon** | Cypress Semiconductor / Infineon Technologies | [CY7C68013A Datasheet](https://www.infineon.com) | Hardware Silicon |
`
  },
  {
    id: 'can-bus',
    toolId: 'can-bus',
    category: 'analysis',
    title: 'CAN Bus & OBD-II Scanner — Automotive Diagnostics & Reverse Engineering',
    summary: 'SLCAN packet monitor for classic CAN and CAN FD (11-/29-bit IDs, RTR, hardware timestamps, listen-only, bit-rate auto-detect), OBD-II PIDs and DTCs, UDS diagnostics with confirmation-gated services, J1939 decoding, and candump record/replay.',
    tags: ['CAN Bus', 'CAN FD', 'OBD-II', 'UDS', 'J1939', 'Automotive', 'SLCAN', 'Vehicle Diagnostics', 'ECU', 'DTC', 'PID'],
    readTime: '24 min read',
    content: `
# CAN Bus & OBD-II Scanner — Automotive Workbench

The **CAN Bus & OBD-II Scanner** interfaces with CAN-to-USB adapters running SLCAN firmware (such as Lawicel SLCAN adapters or CANable / Candlelight) over Web Serial to sniff automotive networks, reverse engineer CAN IDs, query vehicle engine telemetries and talk UDS to an ECU.

---

### 1. What Is This Tool & Why Do You Need It?

Modern passenger vehicles contain between 30 and 100 electronic control units (ECUs) controlling the engine, transmission, anti-lock brakes (ABS), airbags, power steering, and infotainment. These computers communicate over a robust differential two-wire network called **CAN (Controller Area Network)**.

The **CAN Bus & OBD-II Scanner** allows you to:
- Connect directly to a vehicle's standard 16-pin OBD-II diagnostic port under the dashboard.
- Sniff raw packet traffic on high-speed powertrain and comfort CAN buses.
- Reverse engineer proprietary vehicle controls (steering wheel buttons, door locks, accelerator position).
- Send standard SAE J1979 OBD-II diagnostic requests to read live engine metrics (RPM, speed, coolant temp) and clear **Check Engine** trouble codes.

---

### 2. The Physical Layer & Termination Resistors

CAN communicates over a twisted pair of copper wires:
- **CAN_H (CAN High)**: Driven up to ~3.5V during dominant bits (\`0\`); relaxes to 2.5V during recessive bits (\`1\`).
- **CAN_L (CAN Low)**: Driven down to ~1.5V during dominant bits (\`0\`); relaxes to 2.5V during recessive bits (\`1\`).
- **Differential Voltage**: The receiver subtracts CAN_L from CAN_H:
  - Recessive (\`1\`): \`Vdiff = 2.5V - 2.5V = 0.0V\`.
  - Dominant (\`0\`): \`Vdiff = 3.5V - 1.5V = 2.0V\`.
  - This differential noise immunity is what allows CAN to operate in electrically noisy engine bays.

<details>
<summary>CAN 2.0A & 2.0B Frame Bitfield Specification (SOF, Arbitration, Control, CRC, ACK)</summary>

Every physical CAN frame transmitted across the wire contains strict synchronization and error checking fields:

#### Standard 11-Bit Frame (CAN 2.0A)
\`\`\`
+-----+----------------+-----+-----+----+---------+-------------+--------+-----+-----+------+
| SOF | Identifier(11) | RTR | IDE | r0 | DLC (4) | Data (0-8B) | CRC(15)| CDel| ACK | EOF  |
+-----+----------------+-----+-----+----+---------+-------------+--------+-----+-----+------+
\`\`\`

1. **SOF (Start of Frame)**: 1 dominant bit (\`0\`) that synchronizes all node oscillator PLLs.
2. **Arbitration Field**:
   - **Identifier (11 bits)**: Sets packet priority. Lower numerical values have higher priority! Because \`0\` is dominant, a transmitter outputting a \`0\` will override a transmitter outputting a \`1\` during simultaneous transmission (lossless non-destructive bitwise arbitration).
   - **RTR (Remote Transmission Request)**: \`0\` for data frames, \`1\` to request data from another ECU.
3. **Control Field**:
   - **IDE (Identifier Extension Bit)**: \`0\` specifies standard 11-bit ID; \`1\` specifies extended 29-bit ID (CAN 2.0B).
   - **r0 (Reserved Bit)**: Transmitted as dominant \`0\`.
   - **DLC (Data Length Code, 4 bits)**: Binary count of payload bytes ($0$ to $8$).
4. **Data Field**: 0 to 8 bytes of application payload.
5. **CRC Field**: 15-bit CRC calculation followed by a 1-bit recessive CRC Delimiter.
6. **ACK Field**:
   - **ACK Slot**: The transmitter outputs a recessive \`1\`. Any ECU on the bus that received the frame without a CRC error pulls this line down to dominant \`0\` to acknowledge!
   - **ACK Delimiter**: 1 recessive bit.
7. **EOF (End of Frame)**: 7 consecutive recessive bits (\`1111111\`).
8. **Bit Stuffing Rule**: To guarantee edge transitions for clock recovery, the hardware CAN controller automatically inserts 1 stuffed bit of opposite polarity after every 5 consecutive identical bits.

</details>

<details>
<summary>Complete SLCAN ASCII Command Protocol Reference</summary>

The Lawicel SLCAN protocol is the universal ASCII standard for serial CAN adapters:

| Command | Syntax | Meaning & Example |
| :--- | :--- | :--- |
| **Open Bus** | \`O\\r\` | Puts CAN controller in active operational mode. |
| **Close Bus** | \`C\\r\` | Puts CAN controller in standby/sleep mode. |
| **Set Baud** | \`S<0-8>\\r\` | \`S4\`=125k, \`S5\`=250k, \`S6\`=500k (Standard Car), \`S8\`=1000k. |
| **Tx Standard** | \`t<id><len><data>\\r\` | \`t123411223344\\r\` transmits 11-bit ID 0x123 with 4 bytes. |
| **Tx Extended** | \`T<id><len><data>\\r\` | \`T0000123481122334455667788\\r\` transmits 29-bit extended ID. |
| **Rx Frame** | \`t<id><len><data>\\r\` | Incoming frames formatted identically for client parsing. |
| **Read Flags** | \`F\\r\` | Returns error status flags (bit 0=RX FIFO full, bit 2=Error passive, bit 7=Bus-off). |
| **Version** | \`V\\r\` | Queries hardware and firmware build version. |

</details>

<details>
<summary>Standard SAE J1979 OBD-II Diagnostic PIDs Master Table</summary>

When communicating with vehicles on Mode 01 (Live Current Data), broadcast requests are addressed to ECU \`0x7DF\`. The engine computer answers from \`0x7E8\`:

| PID (Hex) | Parameter Name | Formula / Scaling | Units | Typical Normal Range |
| :--- | :--- | :--- | :--- | :--- |
| **\`0x04\`** | Calculated Engine Load | \`A * 100 / 255\` | % | 15% - 35% (Idle) |
| **\`0x05\`** | Engine Coolant Temp | \`A - 40\` | °C | 85°C - 105°C |
| **\`0x0C\`** | Engine RPM | \`((A * 256) + B) / 4\` | RPM | 650 - 850 (Idle) |
| **\`0x0D\`** | Vehicle Speed | \`A\` | km/h | 0 - 250 km/h |
| **\`0x0F\`** | Intake Air Temp (IAT) | \`A - 40\` | °C | Ambient + 5°C to 15°C |
| **\`0x11\`** | Absolute Throttle Position | \`A * 100 / 255\` | % | 10% - 15% (Closed) |
| **\`0x1F\`** | Run Time Since Engine Start | \`(A * 256) + B\` | Seconds | 0 - 65,535 s |
| **\`0x2F\`** | Fuel Tank Level Input | \`A * 100 / 255\` | % | 0% - 100% |
| **\`0x33\`** | Absolute Barometric Pressure | \`A\` | kPa | 90 - 105 kPa |
| **\`0x42\`** | Control Module Voltage | \`((A * 256) + B) / 1000\`| Volts | 13.8V - 14.6V (Alternator running) |

</details>

---

### 3. Complete UI Control Mapping

The CAN workbench rides on the app's **shared serial connection**: connect your
SLCAN adapter once from the top bar (**Connect**), then this deck frames and
transmits SLCAN ASCII over that port. All data is live; there is no simulation or demo mode.

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **(Top-bar Connect)** | Button | Attaches the SLCAN adapter via the shared Web Serial transport; the deck reads/writes through it. |
| **CAN Bus Sniffer / OBD-II Scanner & Gauges / UDS Diagnostics / J1939 / Record & Replay** | Mode buttons | Switch between the five views. |
| **CAN BAUD** | Dropdown | 100 kbps, 125 kbps (low-speed / body), 250 kbps, 500 kbps (standard automotive high-speed, default) or 1000 kbps. |
| **AUTO-DETECT** | Button | Tries each bit rate in listen-only mode and keeps the first one that receives valid frames without errors. |
| **Adapter** | Dropdown | **SLCAN (Lawicel / CANable 1.x)** or **CANable 2.0 (FD firmware)**. The two firmwares speak different dialects, so the options below change with it. |
| **listen-only** | Checkbox | The adapter receives but never transmits or ACKs, so it cannot disturb the bus. Lawicel adapters open with \`L\`; CANable 2.0 uses silent mode (\`M1\`, then \`O\`). AUTO-DETECT uses the same silent open. |
| **FD data rate** | Dropdown | CANable 2.0 only: **Classic CAN**, or a CAN FD data-phase rate. The canable2 firmware accepts only the \`Y2\` (2 Mbps) and \`Y5\` (5 Mbps) presets. |
| **HW timestamps** | Checkbox | Lawicel adapters only: asks the adapter to append its own receive timestamp to each frame (\`Z1\`); the sniffer shows it in the **HW time** column, unwrapped across the 60 s rollover. CANable 2.0 firmware does not send timestamps, so the option is hidden for it. |
| **START SNIFFER / PAUSE** | Button | Opens the SLCAN channel (\`C\`, \`S<n>\`, optional \`Y<n>\` / \`Z1\`, then \`O\` or \`L\`) and starts listening; PAUSE sends \`C\` to close it. |
| **Clear captured packets** | Icon button | Empties the sniffer table. |
| **LOAD DBC** | Button | Loads a \`.dbc\` file so known frames show their name and decoded signals (**×** unloads it). |
| **IDs: 1DC, 200-2FF, !7DF** | Input | Comma-separated IDs or ranges to show; prefix \`!\` to hide. |
| **changing only** | Checkbox | Hides frames whose data has not changed. |
| **CAN Sniffer Table** | Table | CAN ID (hex), Type (STD 11b / EXT 29b, plus an **FD** or **RTR** tag), DLC, data bytes (changed bytes highlighted), Delta (ms), **HW time** and Count. Malformed adapter lines are dropped instead of showing invented bytes. |
| **TRANSMIT CAN FRAME** | Inputs + Button | Hex ID, **29-bit**, **RTR**, **FD** and **BRS** checkboxes, data bytes and **SEND FRAME**; **PERIODIC** repeats it every N ms. A payload the frame type cannot carry (more than 8 bytes on classic CAN, or an FD length that is not a valid DLC size up to 64) is rejected before sending. |
| **START LIVE GAUGES (MODE 01)** | Button | Polls Mode 01 PIDs for RPM, speed, coolant, load, throttle and module voltage. |
| **READ VIN (09)** / **SCAN SUPPORTED PIDS** | Buttons | Read the VIN and list the PIDs the vehicle answers. |
| **READ CODES (03)** | Button | Sends a live Mode 03 request and lists stored DTCs with descriptions where known. |
| **CLEAR CODES (04)** | Button | Appears when codes are listed; asks for confirmation, then sends Mode 04 (clears codes and freeze-frame data). |
| **UDS Diagnostics** | Panel | REQUEST ID / RESPONSE ID, **29-bit IDs**, **TesterPresent keep-alive**, DEFAULT / EXTENDED SESSION, READ IDENTIFICATION, READ DTCs (19 02), CLEAR DTCs (14), ECU RESET (11 01), READ DID and a RAW REQUEST box. Negative responses are shown with their NRC name (e.g. \`0x31 requestOutOfRange\`). |
| **SERVICES THAT ACT ON THE ECU** | Panel | **ROUTINE (31)** start / stop / results, **WRITE DID (2E)**, **SECURITY ACCESS (27)** with **REQUEST SEED** and **SEND KEY**, **READ MEMORY (23)**, **COMM CONTROL (28)** **ENABLE (00)** / **DISABLE (03)** and **DTC SETTING (85)**. Every service that changes the ECU asks for confirmation first. The key for Security Access is one you supply (from the vehicle documentation); the tool only performs the standard seed/key exchange and never computes or guesses a key. |
| **J1939** | Tab | Decodes 29-bit J1939 IDs into priority, PGN, source and destination, names ~56 common PGNs and decodes signals for the common ones (engine speed from EEC1, vehicle speed from CCVS, DM1/DM2 diagnostic messages, Address Claimed, VIN). Values the sender marks "not available" or "error" are shown as text, not numbers. **REQUEST PGN** sends a PGN request to a destination address from a chosen source address. Multi-packet transport (BAM / RTS-CTS) is not reassembled. |
| **START RECORDING / STOP** | Button | Records frames; export as **CANDUMP .LOG** or **CSV**, or open a candump log with **OPEN CANDUMP LOG**. The candump format carries the RTR marker; FD flags are kept in recorded sessions but not in candump files. |
| **REPLAY ONTO BUS** | Button | Replays recorded frames with original timing (**REPLAY SPEED** 0.25x to 10x, optional **loop**), keeping RTR, FD and BRS flags; **VIEW IN SNIFFER TABLE** shows a loaded log. |

---

### 3b. Implementation & Architecture

- **Component:** [\`src/components/tools/CanBusWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/CanBusWorkbench.jsx) uses \`useSerial()\` for \`isConnected\`/\`sendString\`, keeps a \`messages\` map keyed by CAN ID (for the de-duplicated sniffer table with delta/count and per-byte change highlighting), and five modes: \`sniffer\`, \`obd2\`, \`uds\`, \`j1939\` and \`log\`.
- **Framing:** \`buildSlcanFrame\` and \`parseSlcanFrame\` in [\`src/utils/canBusDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/canBusDriver.js) handle the Lawicel ASCII forms: \`t\` / \`T\` (data, 11-/29-bit), \`r\` / \`R\` (remote / RTR), and the CAN FD letters \`d\` / \`D\` (FD) and \`b\` / \`B\` (FD with bit-rate switch), with an optional trailing 4-hex-digit timestamp. The parser validates every character and the DLC and returns nothing for a malformed line. \`buildSlcanOpenSequence\` produces the open sequence (\`C\`, \`S<n>\`, optional \`Y<n>\` and \`Z1\`, then \`O\` or \`L\`).
- **Diagnostics and tools:** \`src/utils/canTools.js\` provides the DBC parser, ID filter, candump/CSV logging, replay, the ISO-TP channel, the UDS client (including the confirmation-gated services above) and the J1939 decoder (\`decodeJ1939Id\`, \`decodeJ1939Frame\`, the PGN table). All traffic is real: there is no simulation mode, so a connected adapter and bus are required.
- **Adapter dialects:** checked against the canable2-fw source (\`src/slcan.c\`): CANable 2.0 accepts FD frames (\`d\` / \`D\` / \`b\` / \`B\`), the \`Y2\` / \`Y5\` data-rate presets and \`M1\` silent mode, and rejects \`L\`, \`l\` and \`Z\`. Lawicel-style adapters use \`L\` and \`Z1\` and have no FD. Classic CAN frames work on both.
- **Transport reuse:** because it shares \`SerialContext\`, the CAN deck inherits the same connection, RX loop, and byte-stats as the Terminal and other serial tools rather than opening its own port.

---

### 4. Step-by-Step Engineering Walkthroughs

#### Walkthrough A: Reverse Engineering Steering Wheel Controls
1. Connect your CANable (SLCAN firmware) adapter to the vehicle's OBD-II port (Pins 6 and 14), and connect it to the app from the top bar.
2. Open the **CAN Bus Sniffer** mode and set **CAN BAUD** to **500 kbps (Standard Automotive High-Speed)**.
3. Click **START SNIFFER**. Frames begin to fill the table (CAN ID, Type, DLC, Data Bytes, Delta, Count).
4. Keep the vehicle idling and do not touch any controls. Tick **changing only** to hide IDs whose bytes do not change.
5. Repeatedly press the **Volume Up** button on the steering wheel while watching the screen.
6. Bytes that just changed are highlighted in amber in the Data Bytes column, showing the exact CAN ID and byte offset carrying the button press.
7. Record the CAN ID (e.g. \`0x2C4\`) and payload byte pattern. Use the **IDs** filter (e.g. \`2C4\` or \`!7DF\`) to isolate or hide IDs, and optionally **LOAD DBC** to decode known signals.
8. In **Record & Replay**, **START RECORDING** to save a candump log or CSV and later **REPLAY ONTO BUS** (only on buses you own).

---

### 5. Complete Troubleshooting & Diagnostic Matrix

| Error Message / Symptom | Root Cause | Engineering Solution |
| :--- | :--- | :--- |
| **No frames / nothing after START SNIFFER** | No adapter connected, wrong CAN BAUD, or missing termination. | Connect the SLCAN adapter from the top bar first. Match **CAN BAUD** to the bus (500 kbps for most cars, 250 kbps for heavy trucks) and make sure the bus has two 120 Ω terminators. |
| **No Packets on 2008+ Vehicle OBD-II Port**| Vehicle gateway ECU isolating OBD-II port from powertrain CAN. | Some modern vehicles require an active wakeup frame or direct tapping behind the gateway module. |
| **OBD-II PIDs Return No Response / "--" or "n/a" gauges** | Ignition is off, or the ECU does not support that PID. | Turn ignition to **ON / RUN** position (engine can be off). Use **SCAN SUPPORTED PIDS** to see what the vehicle answers. |
| **UDS requests time out** | Wrong REQUEST ID / RESPONSE ID or the ECU needs a non-default session. | Use the ECU's physical IDs (engine ECU is usually 7E0 / 7E8), tick **29-bit IDs** if needed, and try **EXTENDED SESSION** with **TesterPresent keep-alive**. |

---

### 6. Upstream Standards & Engineering Attribution

| Standard / Protocol | Authoring Organization / Creator | Specification & Reference |
| :--- | :--- | :--- |
| **CAN Specification 2.0A / 2.0B & ISO 11898** | Robert Bosch GmbH & ISO Technical Committee | [Bosch CAN Specification](https://www.bosch-semiconductors.com) |
| **Lawicel SLCAN Serial Protocol** | Lars Wictorsson (Lawicel AB, Sweden) | [CAN232 / Lawicel ASCII Commands](https://www.can232.com) |
| **SAE J1979 / ISO 15031-5 OBD-II Standard** | SAE International (Society of Automotive Engineers) | [SAE J1979 Diagnostic Test Modes](https://www.sae.org) |
`
  },
  {
    id: 'bus-explorer',
    toolId: 'bus-explorer',
    category: 'analysis',
    title: 'I2C & SPI Bus Explorer — 1-Click Chip Identification & Registers',
    summary: 'Hardware bus interrogation, 7-bit I2C address scanner 0x08-0x77, known chip dictionary lookup, SPI mode 0-3 register watch, and memory dump.',
    tags: ['I2C', 'SPI', 'Bus Explorer', 'Chip Identification', 'Sensors', 'Registers', 'EEPROM', 'OLED'],
    readTime: '22 min read',
    content: `
# I2C & SPI Bus Explorer — Hardware Reverse Engineering

The **I2C & SPI Bus Explorer** is an interactive workbench for learning and
reverse-engineering I2C/SPI peripherals — sensors, EEPROMs, displays — through
address scanning, chip identification, and register read/write.

> **Hardware: Bus Pirate v3/v4.** "Connect Bus Pirate" opens it over Web
> Serial (115200 baud), switches it to binary (BBIO) mode and raw I2C, and every
> scan, read and write goes to the real bus. Power, pull-ups and I2C bus speed are
> set from the toolbar once connected; SPI transfers use the Bus Pirate's raw SPI mode. There is
> no demo or simulated bus: the tool needs a Bus Pirate.

---

### 1. I2C Bus Architecture & Protocol Basics

I2C (Inter-Integrated Circuit) is a synchronous, multi-master, multi-slave, packet-switched single-ended serial bus invented by Philips. It uses just two bidirectional lines:
- **SDA (Serial Data)**
- **SCL (Serial Clock)**

#### The Mandatory Pull-Up Resistors
Both SDA and SCL are **open-drain** lines. A connected chip can only pull a line LOW (0V); it can never drive a line HIGH.
- You **MUST** have pull-up resistors (typically **4.7kΩ** for 100kHz standard mode, or **2.2kΩ** for 400kHz fast mode) tied from SDA and SCL to +3.3V.
- Without pull-ups, the lines float near 0V and the bus locks permanently in a NACK state.

<details>
<summary>Complete 7-Bit I2C Address Register Map & Silicon Identifiers</summary>

When performing a bus sweep, cross-reference responding addresses against this silicon dictionary:

| Address Range | Common Silicon Identified | Description & Default WHO_AM_I Registers |
| :--- | :--- | :--- |
| **\`0x00\` - \`0x07\`** | **Reserved** | General Call (\`0x00\`), START byte (\`0x01\`), CBUS, High-speed master codes. |
| **\`0x18\` - \`0x1E\`** | LIS3DH / HMC5883L | 3-axis accelerometer (\`0x18\`/\`0x19\`) or 3-axis compass (\`0x1E\`). |
| **\`0x20\` - \`0x27\`** | PCF8574 / MCP23008 | 8-bit GPIO port expanders (often found driving 1602 LCD backboards). |
| **\`0x38\` - \`0x39\`** | AHT10 / AHT20 | High-precision digital temperature and humidity sensor. |
| **\`0x3C\` / \`0x3D\`** | SSD1306 / SH1106 | 128x64 or 128x32 Monochrome OLED Display controller. |
| **\`0x40\` - \`0x45\`** | INA219 / INA226 | High-side DC current and power sensor shunt monitor. |
| **\`0x48\` - \`0x4B\`** | ADS1115 / TMP102 | 16-Bit High Precision 4-Channel ADC or digital temperature sensor. |
| **\`0x50\` - \`0x57\`** | 24C02 - 24C512 | I2C Serial EEPROMs (Address set by A0, A1, A2 strapping pins). |
| **\`0x5C\`** | DHT12 / AM2320 | Digital temperature and humidity sensor. |
| **\`0x68\`** | MPU-6050 / DS3231 | 6-Axis Gyro/Accelerometer (\`WHO_AM_I\` reg \`0x75\` = \`0x68\`) or Precision RTC. |
| **\`0x76\` / \`0x77\`** | Bosch BMP280 / BME280 | Barometric pressure & humidity sensor (\`ID\` reg \`0xD0\` = \`0x58\` or \`0x60\`). |
| **\`0x78\` - \`0x7F\`** | **Reserved** | 10-bit slave addressing prefix bytes. |

</details>

<details>
<summary>SPI Protocol Timing & Mode Selection (Modes 0 to 3)</summary>

Serial Peripheral Interface (SPI) is a 4-wire full-duplex synchronous bus. Communication requires setting the matching **CPOL (Clock Polarity)** and **CPHA (Clock Phase)** mode. (The Bus Explorer's SPI transfer and flash dump use mode 0 only.)

| SPI Mode | CPOL (Idle State) | CPHA (Sample Edge) | Description & Typical Silicon |
| :--- | :--- | :--- | :--- |
| **Mode 0** | \`0\` (Idle Low) | \`0\` (Leading / Rising) | Standard for SD cards, Winbond NOR flash, ST7789 displays. |
| **Mode 1** | \`0\` (Idle Low) | \`1\` (Trailing / Falling) | Used by specialized ADCs and motor drivers. |
| **Mode 2** | \`1\` (Idle High) | \`0\` (Leading / Falling) | Inverted clock baseline. |
| **Mode 3** | \`1\` (Idle High) | \`1\` (Trailing / Rising) | Alternative mode supported by most SPI NOR flash memories. |

#### SPI Flash Memory Basic Opcode Commands
- **\`0x9F\`**: Read JEDEC Identification (Returns Manufacturer ID, Memory Type, Capacity).
- **\`0x06\`**: Write Enable (WREN - Must precede every write/erase operation).
- **\`0x05\`**: Read Status Register 1 (Bit 0 = \`WIP\` Write-In-Progress).
- **\`0x03\`**: Read Data Bytes at 24-bit address.
- **\`0x02\`**: Page Program (Writes up to 256 bytes to flash).

</details>

---

### 2. Complete UI Control Mapping

| UI Element | Type | Purpose & Behavior |
| :--- | :--- | :--- |
| **CONNECT BUS PIRATE (SERIAL)** | Button | Opens a Bus Pirate v3/v4 over Web Serial (115200 baud), enters binary mode and raw I2C. |
| **SCAN I2C BUS (7-BIT SWEEP)** | Button | Sends START + address for every address \`0x08\`–\`0x77\` and lists those that ACK. |
| **3.3V/5V power, pull-ups, speed** | Checkboxes + Dropdown | Shown once connected: switch the Bus Pirate's supply and pull-ups, and set the I2C speed (5 / 50 / 100 / 400 kHz). |
| **Address Grid** | Hex Matrix | Responding addresses with chip-identification badges from the built-in dictionary; click one to select it. |
| **Chip Intelligence** | Panel | Device name, category and description of the selected address. |
| **Quick Register Write (Hex)** | Inputs + **WRITE** | Writes one byte to a register, then reads the dump again. |
| **Register Dump (32 from start)** | Input + **READ REGISTERS** | Reads 32 registers from the start register you enter (write pointer, repeated START, read). |
| **SPI Transfer** | Input + **TRANSFER** | Sends hex bytes with CS held low (SPI mode 0) and shows the bytes clocked back as MISO (\`9F 00 00 00\` reads a flash JEDEC ID). |
| **Sensor Readout** | Panel | **IDENTIFY** matches the selected address to a built-in driver (BME280/BMP280, MPU-6050 family, DS3231, ADS1115, INA219, SSD1306); **READ** and **LIVE (1 s)** show values, and SSD1306 OLEDs get **CHECKER / FULL / CLEAR** test patterns. |
| **SPI Flash Dump** | Panel | **READ JEDEC ID** identifies the chip, then **DUMP** reads the entered number of bytes and **SAVE .BIN** downloads them. |
| **DISCONNECT** | Button | Turns the supplies off and returns the Bus Pirate to its text console. |

---

### 2b. Implementation & Architecture

- **Component:** [\`src/components/tools/BusExplorerWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/BusExplorerWorkbench.jsx) renders the header, scan bar, address grid, and register panel, and holds \`isConnected\`, \`detectedDevices\`, and scan state.
- **Driver:** [\`src/utils/busExplorerDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/busExplorerDriver.js) drives a real Bus Pirate through its binary protocol (\`BusPirate\` class: BBIO entry, I2C START/STOP/bulk write/read with ACK checking, SPI transfers). \`scanI2cBus()\` walks \`0x08\`–\`0x77\` and reports which addresses ACK; \`readRegisters(start, count)\` / \`writeRegister(reg, val)\` operate on the device at \`activeAddress\` (set from the address you select); \`spiTransfer()\` / \`spiFlashId()\` cover SPI. A device must be connected — there is no simulated bus.
- **Errors:** a missing ACK is reported as an error ("No ACK from 0x50") rather than read as zeros.

---

### 3. Step-by-Step Engineering Walkthroughs

#### Walkthrough A: Interrogating an Unknown I2C Sensor
1. Connect SDA, SCL, 3.3V, and GND from your Bus Pirate to the sensor breakout.
2. Ensure pull-up resistors are installed (or enable the Bus Pirate's **pull-ups** checkbox once connected).
3. In Skon's USB Tool, click **CONNECT BUS PIRATE (SERIAL)** and pick its port; tick **3.3V/5V power** and **pull-ups** if the breakout needs them, and pick the I2C speed.
4. Click **SCAN I2C BUS (7-BIT SWEEP)**.
5. Address \`0x68\` responds with an ACK and turns green. Click it: **Chip Intelligence** shows the dictionary match, *MPU-6050 / DS3231* (6-DoF IMU / precision RTC).
6. In the **Register Dump** panel set the start register to \`0x75\` and click **READ REGISTERS**. The first cell (\`R_0x75\`) is the WHO_AM_I register.
7. The sensor returns \`0x68\`. This confirms beyond doubt that the chip is an **InvenSense MPU-6050**! (**IDENTIFY** in the Sensor Readout panel can also match a built-in driver.)
8. In **Quick Register Write**, enter register \`0x6B\` (Power Management 1) and value \`0x00\`, then click **WRITE** to wake the accelerometer from sleep mode. The dump refreshes afterwards.

---

### 4. Complete Troubleshooting & Diagnostic Matrix

| Error Message / Symptom | Root Cause | Engineering Solution |
| :--- | :--- | :--- |
| **All Addresses Report ACK (Ghost Devices)** | SDA or SCL line shorted to GND or missing pull-up resistors. | Inspect wiring with a multimeter. Verify both lines sit at 3.3V when idle. |
| **No Addresses Respond to Scan** | Inverted SDA/SCL lines or chip powered by wrong voltage rail. | Swap SDA and SCL connections. Check VCC voltage with a voltmeter. |
| **Bus Hangs After Register Read** | Slave device performing clock stretching or master failed to issue STOP. | Send 9 manual clock pulses on SCL to clear slave shift register, then issue a clean STOP condition. |

---

### 5. Upstream Standards & Engineering Attribution

| Bus Architecture | Originator / Creator | Specification & Reference |
| :--- | :--- | :--- |
| **I2C (Inter-Integrated Circuit) Bus Specification** | Philips Semiconductors (now NXP Semiconductors) | [NXP UM10204 I2C Manual](https://www.nxp.com) |
| **SPI (Serial Peripheral Interface) Bus** | Motorola Semiconductor Products Sector (now NXP / Freescale) | [Motorola SPI Block Guide](https://www.nxp.com) |
| **i2c-tools / Bus Pirate Interrogation Architecture** | Linux i2c-tools maintainers & Dangerous Prototypes | [kernel.org i2c-tools](https://git.kernel.org/pub/scm/utils/i2c-tools/i2c-tools.git) |
`
  },
  {
    id: 'modbus-rtu',
    toolId: 'modbus-rtu',
    category: 'analysis',
    title: 'Modbus RTU & RS-485 — Master and Register Poller',
    summary: 'Poll coils and registers over RS-485, decode 16 and 32-bit values with any byte order, read the traffic log and exceptions, write with a frame preview, and keep register maps.',
    tags: ['Modbus', 'RS-485', 'RTU', 'ASCII', 'Holding Registers', 'PLC', 'CRC-16', 'Register Map'],
    readTime: '10 min read',
    content: `
# Modbus Master (MB-MASTER)

The **Modbus RTU & RS-485** tool is a Modbus master: a poll station in the spirit of the desktop poll programs used to commission PLCs, energy meters, inverters, drives and sensors. You pick a slave, a function and an address range, and it shows the registers live with the frames that went over the wire.

## What you need

- A browser with Web Serial (desktop Chrome or Edge).
- A USB-to-RS485 adapter (or USB-to-RS232 for point-to-point devices) with its driver installed. An adapter with automatic direction control is needed: this tool does not toggle RTS to switch the transceiver.
- The device's Modbus manual: slave ID, baud rate, parity, stop bits and register table.
- Wiring: A to A, B to B, ground to ground, and a 120 ohm terminator at both ends of long runs. Vendors disagree on which line is called A, so swap them if nothing answers.

No hardware is needed to explore: the built-in **Sample device** is a software slave.

## Try it with the sample slave

1. Open the tool. The lamp reads **No port** and the grid says what to plug in.

![The tool before anything is connected](/wiki/shots/modbus-rtu-start.png)

2. Click **Sample device**. The lamp reads **SAMPLE**, a banner says the data is simulated, and a sample meter is polled once. Line settings and writes are off.

![Sample slave with decoded registers and the first request in the traffic log](/wiki/shots/modbus-rtu-sample.png)

## Read a real device

1. Plug in the adapter and click **Open serial port**, then pick the adapter in the browser's dialog.

![Open serial port is the main action while no port is open](/wiki/shots/modbus-rtu-start.png)

2. Set **Slave ID**, **Baud**, **Parity**, **Stop** and **Framing** to match the device (RTU 9600 8-N-1 and 8-E-1 are both common). Choose the read function (**01** coils, **02** discrete inputs, **03** holding, **04** input registers), **Addr** (0-based) and **Qty**, then click **Connect**. The port reopens with those settings and reads once. The lamp reads **Linked**, or **No valid reply** with the reason above the grid.

![The connection strip and function bar, shown here with the sample slave](/wiki/shots/modbus-rtu-sample.png)

3. Click **Poll once**, or **Start polling** to repeat. **Every ms** is the pause after each reply, so requests never overlap. Values that changed since the previous reply are highlighted.

![After several polls, changed values are highlighted](/wiki/shots/modbus-rtu-poll.png)

## Decode 32-bit values and name registers

1. In each grid row choose **Type**: u16, s16, u32, s32, float32, float64 or ascii. A 32-bit type takes that register and the next one.

![Each row has its own type and byte order](/wiki/shots/modbus-rtu-sample.png)

2. Choose **Order**: ABCD (big-endian), CDAB (word swapped), BADC (byte swapped) or DCBA (reversed). A nonsense number usually means the wrong order. Here **Active power** has been switched from CDAB to ABCD.

![The wrong byte order turns a power reading into a tiny nonsense number](/wiki/shots/modbus-rtu-format.png)

3. Type a name in the **Name** column. Names, types and orders all become part of the register map. Scale, offset and unit are edited on the **Maps** tab.

![The Maps tab lists every range with scale, offset and unit](/wiki/shots/modbus-rtu-maps.png)

## Watch one value

1. Click a row, then open **Trend & bits**: a trend line with min, max and sample count (up to 120 samples since the address or table last changed), and the 16 bits of the row's first register.

![Trend and bit view of the selected register](/wiki/shots/modbus-rtu-trend.png)

2. To record values, tick **Log CSV**, keep polling, then use the download button beside it. The log keeps the newest 5000 rows.

![The Log CSV control sits in the grid header](/wiki/shots/modbus-rtu-poll.png)

## Read and switch coils

1. Click **01 Coils** (or **02 Inputs**), set **Qty** and poll. Each bit is a lamp with its address and Modicon number.

![32 coils shown as a lamp board](/wiki/shots/modbus-rtu-coils.png)

2. On a real device, double-click a coil to open the write dialog with the opposite state filled in, then click **Send write**. Discrete inputs are read-only.

![The write dialog shows the frame before anything is sent](/wiki/shots/modbus-rtu-write.png)

## Write registers

1. Click **05**, **06**, **15** or **16** in the function bar, or double-click a holding value (also the pencil button). From a row, the dialog is filled with what the device stores, before scale and offset.

![Holding registers with a write button on each row](/wiki/shots/modbus-rtu-sample.png)

2. Enter the address and value. For FC16 pick a type and order and list several values separated by spaces. The dialog shows the exact frame, including CRC. Click **Send write**. Success is reported only when the slave echoes the request; the grid is then read again. The sample slave accepts no writes.

![FC16 write of two float32 values, previewed byte for byte](/wiki/shots/modbus-rtu-write.png)

## Diagnose a bad link

1. Look at the **Traffic** tab. Every attempt shows the request, the reply, **CRC OK**, **CRC BAD** or **NO REPLY**, and the reply time. **Errors only** filters, **Save log** writes a text file. The footer counts Tx, OK and each error kind.

2. An **exception** is a valid reply that refuses the request. Code 02 (Illegal Data Address) usually means an address the device does not have, or a manual that counts from 1 or 40001. In the sample, address 200 does this.

![An exception reply, decoded](/wiki/shots/modbus-rtu-exception.png)

3. A bad CRC or no reply points at wiring, baud, parity or slave ID. In the sample, holding address 900 returns a damaged CRC and slave 5 never answers.

![A damaged reply and a timeout](/wiki/shots/modbus-rtu-crc.png)

| Code | Exception | Meaning |
| :--- | :--- | :--- |
| 01 | Illegal Function | The device does not support that function code |
| 02 | Illegal Data Address | No such register or coil |
| 03 | Illegal Data Value | Quantity or value out of range |
| 04 | Slave Device Failure | The device failed while doing it |
| 05 / 06 | Acknowledge / Busy | Try again later |
| 0A / 0B | Gateway errors | The gateway cannot reach the target |

## Find a device

1. Open **Bus tools** and click **Scan slave IDs**. Each ID gets a one-item read of the selected table and address; an exception reply also counts. **Use** selects that ID. Silent IDs wait up to 300 ms, so 1-247 can take over a minute.

![Scan results and device identification](/wiki/shots/modbus-rtu-scan.png)

2. If you know the ID but not the line settings, connect on any setting and click **Detect baud and parity**. It tries 9 baud rates with 8-N-1, 8-E-1, 8-O-1 and 8-N-2 framing, stops at the first answer and otherwise restores your settings. It needs real hardware.

![Detection sits under the scan and is off for the sample](/wiki/shots/modbus-rtu-scan.png)

3. **Report server ID (17)**, **Device ID (43/14)** and **Loopback (08)** query the selected slave. Many devices support none of them and answer with exception 01.

![Identification and link test buttons](/wiki/shots/modbus-rtu-scan.png)

## Keep a register map

1. On the **Maps** tab name the map and click **Save map**. Saved maps stay in this browser and can be loaded or deleted.
2. **Export JSON** fills the text box, **File** downloads it, **Open file** or **Import JSON** brings a map back. **Load example: solar inverter** is a template, not a description of your device.

![Saved maps and the JSON form](/wiki/shots/modbus-rtu-maps.png)

## Controls

| Control | What it does |
| :--- | :--- |
| Slave ID | Target node, 1-247 |
| Baud, Parity, Stop | 1200-230400 bps; none, even or odd; 1 or 2. Locked while linked |
| Framing | RTU (8 data bits, CRC-16) or ASCII (7 or 8 data bits, LRC) |
| Timeout ms, Retries | Per request; only timeouts, short and CRC-failed replies are retried |
| Read 01-04 / Write 05, 06, 15, 16 | Select what is polled / open the write dialog |
| Addr, Qty | 0-based start; up to 125 registers or 2000 bits |
| Start polling / Stop polling, Poll once | Continuous or single read |
| Disconnect | Stops polling and clears the grid |
| Reset counters | Zeroes the footer statistics |

In a narrow window the panes stack and the raw hex and byte order columns are hidden.

![The layout in a narrow window](/wiki/shots/modbus-rtu-narrow.png)

## Limits

- Modbus RTU and ASCII over a serial port only. Modbus TCP is not possible: a web page cannot open raw sockets.
- Master only; it cannot act as a slave.
- No RTS direction control, so half-duplex adapters must switch by themselves.
- Frame gaps are handled by length, not by timing the 3.5-character silence, and the browser and USB adapter add some milliseconds to every reply time.
- Adapters that echo what they send (local echo) will cause mismatched replies.

## Troubleshooting

| Symptom | Likely cause and fix |
| :--- | :--- |
| NO REPLY | Swap A and B; check slave ID, baud, parity and power; raise the timeout |
| CRC BAD | Wrong baud or parity, noise, or missing termination |
| Exception 02 | Wrong address base: try the manual's number minus 1, or minus 40001 |
| A float looks like nonsense | Try the other byte orders, or move the start address by one |
| A row falls back to u16 | The type needs more registers than were read: raise Qty |
| Adapter lost | The port closed or another board became active: reopen it and connect again |
| Writes do nothing | The device may be write-protected, or the register is read-only |

## Standards

The Modbus Application Protocol and Modbus over Serial Line specifications are published by the [Modbus Organization](https://modbus.org). RS-485 is TIA/EIA-485.
`
  },
  {
    id: 'plotter',
    toolId: 'plotter',
    category: 'analysis',
    title: 'Oscilloscope Plotter — Multi-Channel Serial Scope',
    summary: 'A scope front end for numeric serial data: per-channel scales, edge trigger, A/B cursors, measurements, FFT and XY views, CSV and PNG export.',
    tags: ['Plotter', 'Oscilloscope', 'Waveforms', 'Trigger', 'Cursors', 'FFT', 'CSV', 'Telemetry'],
    readTime: '7 min read',
    content: `
# Oscilloscope Plotter

A bench-oscilloscope front end for numbers your board prints over serial. It stands in for a small four-channel scope or a desktop serial plotter: a graticule with coloured traces, a channel strip, a trigger, cursors, measurements and export. The model plate reads **SCOPE-4**. It takes up to eight trace colours, and more channels reuse them.

![The plotter before any data arrives](/wiki/shots/plotter-start.png)

## What you need

- For live data: Chrome or Edge on desktop (WebSerial), a board with a serial port, and its USB driver if your operating system needs one (CP210x, CH340, FTDI).
- Firmware that prints **one line per sample**.
- No hardware? Use **Load sample** (invented data, clearly labelled) or **Open CSV**.

### Line formats

| Format | Example | Channel names |
| :--- | :--- | :--- |
| Comma, semicolon, space or tab separated | \`124.5,88.2,312\` | CH 0, CH 1, ... |
| Key:value or key=value | \`temp:24.5 vcc:3.31\` | taken from the keys |
| JSON object | \`{"temp":24.5,"vcc":3.31}\` | taken from the keys |
| Tagged row | \`$ADC,124,88\` | CH 0, CH 1, ... |

Scientific notation and 0x hex are accepted. Other text, including common boot-log lines, is ignored. The **Delimiter** and **Columns** boxes under *Input* handle other layouts (for example columns \`0,2\`).

## How to plot your board

1. Press **Sketches**, choose Arduino, MicroPython or Named Channels, press **Copy code** and flash it.

![Firmware sketches dialog](/wiki/shots/plotter-sketches.png)

2. Set the baud rate in the top bar (the sketches use 115200) and press **CONNECT**. The lamp changes from *No port* to *Waiting for data*, then to *Run* when the first number arrives.

![The empty screen says what to connect](/wiki/shots/plotter-start.png)

3. Watch the traces. **Stop** freezes the display while samples keep recording, and **Run** catches up. The trash button empties the buffer. The screenshot shows the sample signal, which looks the way a live stream does.

![Four traces on the graticule](/wiki/shots/plotter-sample.png)

## How to try it without hardware

1. Press **Load sample**. A 2 second, 1 kHz recording opens with a sine, a square wave, an RC-filtered square and a noisy slow sine. The lamp reads *SAMPLE* and a notice stays up until you press **Exit sample**.

![Sample signal loaded](/wiki/shots/plotter-sample.png)

## How to set up the channels

1. In the **Channels** strip type a name, and click the colour bar to step through colours.
2. To overlay signals of very different size, give a channel its own **/div** and move it with **Pos** (in divisions). Channels with /div left blank share one auto-scaled axis.

![Square and RC on their own scale, moved down three divisions](/wiki/shots/plotter-channels.png)

3. **Scale** and **Offset** convert raw readings (for example ADC counts to volts) and **Unit** labels them.
4. Click the eye, or a channel name under the screen, to hide a trace.

![The noisy channel hidden](/wiki/shots/plotter-hide.png)

5. **Filter** applies a moving average of 2 to 64 samples to the trace and its measurements.

![A 16-sample average on the noisy channel](/wiki/shots/plotter-filter.png)

## How to measure

1. Open the **Measurements** tab for min, max, peak-to-peak, mean, RMS, frequency and period of every channel over the samples on screen.

![Measurements table](/wiki/shots/plotter-measure.png)

2. Press **Cursors**. Two vertical cursors, A and B, appear with a readout of dt, 1/dt and each channel's value at A, at B and the difference.

![Cursors and readout](/wiki/shots/plotter-cursors.png)

3. Drag a cursor on the screen, or use the sliders under *Cursors*. Here they are one sine period apart: 50 ms, 20 Hz.

![Cursors one period apart](/wiki/shots/plotter-cursors-moved.png)

## How to trigger

1. Tick **Edge trigger**, choose **Source**, **Slope** and **Level**. The level is in the raw units your board sends, before Scale and Offset. **T** marks the trigger point and level.

![Triggered on the rising edge of the square wave](/wiki/shots/plotter-trigger.png)

2. **Autoset** picks a repeating channel as the source, puts the level at its middle and chooses a window holding at least three periods.

![After Autoset](/wiki/shots/plotter-autoset.png)

3. On a live port, **Arm** waits for the next edge. **Single** (toolbar) captures one sweep and stops re-arming. **Pre** and **Post** set how many samples are kept on each side; keep the window at least as large as their sum. On a sample or file recording the trigger searches the recording: the last edge, or the first with *single* ticked.

![Trigger settings](/wiki/shots/plotter-trigger.png)

## How to use FFT and XY

1. Press **fft** and pick **FFT channel**. The peak is labelled. Set **Rate Hz** if you know your real sample rate.

![Spectrum of the sine channel](/wiki/shots/plotter-fft.png)

2. Press **xy** and pick the **X** and **Y** channels to plot one against the other.

![Sine against the RC signal](/wiki/shots/plotter-xy.png)

## How to export and reload

1. **CSV** downloads the whole buffer (up to 50,000 samples) with a timestamp per sample. Values are raw: Scale, Offset and Filter are not applied. **PNG** saves the traces with a legend and the time per division.

![Export buttons on the toolbar](/wiki/shots/plotter-sample.png)

2. **Open CSV** reads an export, or any numeric CSV with or without a header. The lamp reads *FILE*; **Back to live** returns to the port. A file without a time column needs **Rate Hz** before frequencies and time/div appear.

![A logged CSV reopened](/wiki/shots/plotter-csv-open.png)

3. A bad cell is reported with its line and column, and nothing is loaded.

![CSV error message in the status bar](/wiki/shots/plotter-csv-error.png)

4. The disk button saves the setup (window, scales, channel names and colours, trigger, parser) as plotter-config.json. The folder button loads it.

![Setup saved](/wiki/shots/plotter-setup-saved.png)

## Panels and controls

| Control | What it does |
| :--- | :--- |
| Status lamp | No port, Waiting for data, Run, Stopped, Armed, Trig'd, Captured, SAMPLE or FILE |
| Screen header | Time per division, shared-axis units per division and trigger state |
| Screen | Wheel zooms the time axis, drag pans back, double-click resets, hover reads values |
| Horizontal | Window of 50 to 5000 samples, sample rate override |
| Trigger | Edge trigger with level, slope, pre/post and single shot |
| Vertical | Auto-scale the shared axis, or set Y min and max |
| Input | Custom delimiter and column mapping (applies to new lines) |

On a narrow window the panels stack and the tool scrolls.

![The plotter in a narrow window](/wiki/shots/plotter-narrow.png)

## Limits

- This is not a real oscilloscope. It draws what the board prints, so the bandwidth is set by your firmware and the baud rate, typically hundreds to a few thousand samples per second.
- Timestamps are taken when data reaches the browser, in bursts. Frequency, time/div and cursor times use the average rate; set **Rate Hz** for accurate figures.
- Frequency is estimated from repeated swings across the middle of the signal. Noisy or irregular signals show -- or a misleading number.
- The buffer keeps the newest 50,000 samples in memory. Closing the tool discards them.
- Binary frame formats are not decoded.

## Troubleshooting

| Problem | Try |
| :--- | :--- |
| Lamp stays on *Waiting for data* | Check the baud rate, and that each sample ends with a newline. Text mixed into a number row makes the row ignored. |
| Garbled or jumping channels | Wrong baud rate, or the number of columns changes between lines. |
| Time or frequency looks wrong | Enter the real sample rate in **Rate Hz**. |
| Trigger never fires | The level is in raw units; try **Autoset**. |
| One trace looks flat | It shares an axis with a much larger one; give it its own **/div**. |

## Under the hood

The component is src/components/SerialPlotter.jsx; parsing, decimation, trigger, measurements and CSV live in src/utils/plotterCore.js. It only listens to the shared serial stream and never writes to the port. Live data uses the [W3C WebSerial API](https://wicg.github.io/serial/).
`
  },
  {
    id: 'bridge',
    toolId: 'bridge',
    category: 'analysis',
    title: 'MitM Serial Bridge — Two-Port Tap, Timeline & Injector',
    summary: 'Sit between two serial devices: relay their traffic, read it on a timestamped two-way timeline, inject or rewrite bytes and export the capture.',
    tags: ['Serial Bridge', 'MitM', 'Sniffer', 'Serial Tap', 'Dual Port', 'Pass-Through', 'PCAP', 'Reverse Engineering'],
    readTime: '7 min read',
    content: `
# MitM Serial Bridge (Serial Tap)

The tool puts your computer **between two serial devices**. Everything port A receives is written to port B and the other way round, and both directions appear on one timeline. Its real-world counterparts are an inline serial line tap or sniffer, and programs such as Portmon-style serial monitors or a \`socat\` relay with logging.

Use it on equipment you own or are allowed to test: a host board and its modem, a display and a mainboard, a controller and a sensor module.

![The tap with nothing connected: two port panels, the wire between them and an empty timeline.](/wiki/shots/bridge-start.png)

---

## What you need

- **Two USB-serial adapters** (or boards with their own USB serial port).
- **Desktop Chrome or Edge** (Web Serial). Browsers without it fall back to WebUSB where the adapter allows. A Bluetooth serial device already connected from the header also appears in the port lists.
- The usual OS driver for your adapter, and permission to open it (on Linux, the \`dialout\` group or a udev rule).
- The logic level and baud rate of the devices. A USB adapter must match the device's voltage (3.3 V, 5 V or RS-232 through a proper converter).

## Wiring

Cut or unplug the link between the two devices, then:

1. **Adapter A** to device 1: adapter TX to device RX, adapter RX to device TX, GND to GND.
2. **Adapter B** to device 2 in the same way.
3. Keep the grounds common. Do not connect the two devices' TX/RX directly to each other any more: the tool now carries the traffic.

---

## Try it without hardware

1. Press **Sample device** (or **Load sample exchange** in the empty timeline). A made-up AT-command conversation between a host MCU and a modem plays into the timeline. The status lamp reads **SAMPLE**, a simulated-data banner stays visible, and nothing is sent anywhere.

![The sample exchange: sky rows go A to B, amber rows B to A.](/wiki/shots/bridge-sample.png)

2. **Replay** plays it again; **Exit sample** returns to your ports.

![Replay and Exit sample sit at the top right.](/wiki/shots/bridge-sample.png)

---

## How to tap a link

1. Press **Connect** on port A and choose the first adapter in the browser's prompt. Then press **+ Add serial port** and choose the second one.

![Before connecting: port A offers Connect, port B waits for a second port.](/wiki/shots/bridge-start.png)

2. Check each side's baud rate, data bits, parity and stop bits. These are locked while a port is connected, so set them first (disconnect from the header to change them). The two sides may differ; a warning appears on the wire between them.

![Line settings sit under each port name.](/wiki/shots/bridge-start.png)
3. Press **START MitM BRIDGE**. It is enabled once two different ports are connected. The lamp reads **TAPPING**. Each row shows the time of the first byte, the idle gap before it in milliseconds, the direction, the length and the data.

![A tapped exchange on the timeline (shown here with the sample).](/wiki/shots/bridge-sample.png)

4. Press **Stop bridge** to stop forwarding. The capture stays on screen.

![The timeline keeps its rows after forwarding stops (sample shown).](/wiki/shots/bridge-sample.png)

## How to read the traffic

1. Click a row. The **Frame** tab shows its direction, timing, chunk count and an offset / hex / ASCII dump.

![A selected frame with its hex dump.](/wiki/shots/bridge-frame.png)

2. Switch the data view between **Both**, **ASCII** and **Hex**. Control characters show as \`\\r\`, \`\\n\` or \`\\xNN\` in ASCII.

![Hex-only view.](/wiki/shots/bridge-hex.png)

3. Limit the direction with **A▶B** or **A◀B**, and type in the search box to match text (\`OK\`, \`\\r\\n\`) or hex bytes (\`0D 0A\`).

![Only B to A frames containing OK.](/wiki/shots/bridge-filter.png)

4. Set **Frame gap**. Serial data reaches the browser in arbitrary chunks, so chunks of one direction that arrive within the gap (default 20 ms) are joined into one frame. Choose **per chunk** to see them as they arrived.

![Per-chunk view: replies that were one frame are now split.](/wiki/shots/bridge-per-chunk.png)

5. Open **Stats** for bytes, chunks and frames per direction, and the **turnaround** time: how long each side took to start answering the other.

![Traffic totals and turnaround times.](/wiki/shots/bridge-stats.png)

**Pause** freezes the view while the bridge keeps forwarding; **Resume** catches up. Exports made while paused contain what is on screen.

## How to inject bytes

1. Start the bridge. Injecting is disabled otherwise, so that the reply is always captured.
2. Type into the **Inject** bar, or select a frame and press **Copy to inject field**.

![A frame copied into the inject field as hex (Send stays off in sample mode).](/wiki/shots/bridge-inject.png)

3. Pick the target (**to B (as A)** or **to A (as B)**), **Text** or **Hex**, and for text a line ending. Text accepts \`\\r \\n \\t \\0 \\\\ \\xNN\`. A mistake is reported with its position.

![Target, format and payload in the inject bar.](/wiki/shots/bridge-inject.png)
4. Press **Send** (or Enter). The row is marked **injected**.

![An injected row carries its own badge (from a saved capture).](/wiki/shots/bridge-open-file.png)

## How to delay, rewrite or drop traffic

1. Open the **Rules** tab. Set a forwarding delay per direction (0 to 10000 ms). Order within a direction is kept.

![Delay fields and rule form in the Rules tab.](/wiki/shots/bridge-rules.png)
2. Add a rule: direction, **Replace** or **Drop chunk**, text or hex match, and the replacement. Each rule has a checkbox and a remove button. Nothing is altered until you add one.

![One replace rule and a 250 ms delay from B to A.](/wiki/shots/bridge-rules.png)

3. With the bridge running, affected rows are marked **modified** or **dropped**. The timeline shows what was received; the Frame tab also shows what was forwarded instead.

![Modified and dropped badges (from a saved capture).](/wiki/shots/bridge-open-file.png)

## How to save and reopen a capture

1. Press **JSON**, **CSV** or **PCAP** in the toolbar. Sample exports have \`SAMPLE\` in the file name.

![The export buttons at the right of the toolbar.](/wiki/shots/bridge-sample.png)
    - **JSON**: every chunk with time, direction, hex, text and any flag.
    - **CSV**: one row per chunk with a \`direction\` column, for a spreadsheet.
    - **PCAP**: link type \`USER0\` (147). The first byte of each packet is the direction (\`00\` = A to B, \`01\` = B to A), followed by the received data. In Wireshark, map DLT 147 under *Preferences, Protocols, DLT_USER* to decode the payload.
2. Press **Open** and choose a JSON capture to review it offline. **Close file** returns to the live view.

![A reopened capture with modified, dropped and injected rows.](/wiki/shots/bridge-open-file.png)

---

## Narrow windows

The port panels, the timeline and the inspector stack vertically.

![The tool at 420 px wide.](/wiki/shots/bridge-narrow.png)

## Controls

| Control | What it does |
| :--- | :--- |
| **+ Add serial port** | Opens the browser's port prompt and adds another port. |
| Port panels **A** / **B** | Port choice, line settings, Connect, link state, bytes / frames / B per second. |
| **START MitM BRIDGE** / **Stop bridge** | Starts or stops forwarding. |
| **Sample device** | Loads the made-up exchange. Unavailable while the bridge runs. |
| **Pause**, follow arrow, bin | Freeze the view, keep scrolled to the newest row, clear the capture. |
| Status lamp | NOT ARMED, CONNECTING, ARMED, TAPPING, FORWARD FAILED, PORT LOST, FILE REVIEW or SAMPLE. |

## Limits

- **Not a passive tap.** A browser cannot watch a port another program holds, and serial ports are exclusive. The computer must sit in the line and relay it.
- **Adds latency.** Forwarding happens in the page, per received chunk, typically a few milliseconds and not constant. Protocols with tight turnaround deadlines may fail.
- **Timestamps are arrival times in the browser**, not bit-level line timing. Frame gaps and turnaround figures are approximate.
- **Data only.** DTR, RTS, CTS, DSR and break are not mirrored from one side to the other. No parity or framing error reports, and no 9-bit, mark or space parity.
- **Rules match inside one chunk.** A pattern split across two chunks is not replaced or dropped.
- The capture keeps the last **2000 chunks**. It is held in memory: export before closing the tool or the tab. Closing the tool stops the bridge. A background tab may be throttled by the browser.

## Troubleshooting

| Symptom | Check |
| :--- | :--- |
| **START MitM BRIDGE** is greyed out | Two different ports must both show *connected*. |
| Garbage characters | Baud rate or framing does not match that device. |
| Traffic in one direction only | That adapter's RX goes to the device's TX; common ground. |
| Rows marked **failed** | The other port was not connected or the write was rejected. |
| Lamp reads **PORT LOST** | An adapter was unplugged. Plug it in, press **Connect**, then start again. |
| The browser lists no port | Driver, cable (charge-only cables carry no data), permissions, or another program holding the port. |
`
  },
  {
    id: 'cyberchef-workbench',
    toolId: 'cyberchef',
    category: 'analysis',
    title: 'CyberChef Workbench — Modular Engine, Web Worker Pipeline & Magic Detection',
    summary: 'Master enterprise-grade data transformations, asynchronous Web Worker offload, dynamic Operation Registry, Shannon entropy calculations, and automated heuristic magic decoding.',
    tags: ['CyberChef', 'Web Worker', 'Magic Engine', 'Shannon Entropy', 'AES', 'Gzip', 'Cryptography', 'Deobfuscation'],
    readTime: '20 min read',
    content: `
# CyberChef Workbench — Multi-Threaded Data Engine & Magic Analysis

The **CyberChef Workbench** in Skon's USB Tool is an independent implementation modeled on GCHQ's CyberChef (Operation / Dish / Recipe architecture), running in a high-performance, asynchronous Web Worker pipeline. It enables reverse engineers, firmware auditors, and penetration testers to manipulate binary, hex, encrypted, and obfuscated payloads in real-time without stuttering the browser DOM.

---

### 1. What Is This Tool & Why Do You Need It?

During hardware security testing and firmware extraction, binary data rarely arrives in human-readable plain text:
- EEPROM memory dumps often contain **Gzip-compressed** or **Zlib-compressed** configuration tables.
- Web API tokens and IoT telemetry are frequently encoded as **JWTs (JSON Web Tokens)** or obfuscated through Base64 and custom XOR masks.
- Malicious USB keystroke payloads (BadUSB / DuckyScript) employ string-slicing and random delay jitter to evade heuristic endpoint detection.

The **CyberChef Workbench** provides a modular pipeline to compose sequences of operations ("Recipes"), analyze data entropy, inspect unknown file headers, and automatically discover decoding routines using the built-in **"Magic" Heuristic Engine**.

---

### 2. Under the Hood: The Modular Core Architecture

The transformation engine is built upon decoupled foundational classes in \`src/utils/cyberchef/core/\`:

\`\`\`
+------------------------------------------------------------------------+
|                                 CHEF                                   |
|                (Main Controller & Pipeline Executor)                   |
+-----------------------------------+------------------------------------+
                                    |
                                    v
+-----------------------------------+------------------------------------+
|                                RECIPE                                  |
|         (Step Execution, Fork/Merge, Registers & Breakpoints)          |
+-----------------------------------+------------------------------------+
                                    |
            +-----------------------+-----------------------+
            |                                               |
            v                                               v
+-----------+-----------+                       +-----------+-----------+
|      OPERATION        | <-------------------> |         DISH          |
| (AES, DES, Zip, ...)  |                       | (String / ArrayBuffer)|
+-----------------------+                       +-----------------------+
\`\`\`

#### 1. The Dish Container (\`Dish.js\`)
The \`Dish\` encapsulates raw data flowing between operations. Rather than forcing all data into strings (which corrupts binary null bytes and high-order UTF-8 characters), \`Dish\` maintains internal typing:
- **\`Dish.type\`**: Returns \`'string'\` or \`'ArrayBuffer'\`.
- **\`Dish.toString()\`**: Safely decodes buffers via \`TextDecoder('utf-8', { fatal: false })\`.
- **\`Dish.toArrayBuffer()\`**: Returns zero-copy typed byte views.
- **\`Dish.toHex(delimiter)\`**: Generates space-, comma-, or prefix-separated hexadecimal representations.
- **\`Dish.toBase64()\`**: Encodes binary streams using 8KB chunking to prevent browser call-stack overflow on large payloads.
- **\`Dish.toHexdump(bytesPerLine = 16)\`**: Produces standard Wireshark/xxd 16-bytes-per-line formatted dumps with byte offsets and an ASCII printable gutter.

#### 2. Abstract Operations (\`Operation.js\`) & Dynamic Registry (\`OperationRegistry.js\`)
Every transformation step is an isolated class inheriting from \`Operation\`, declaring:
- Metadata: \`name\`, \`module\`, \`description\`.
- Input & Output typing: \`'string'\`, \`'ArrayBuffer'\`, or \`'Dish'\`.
- Dynamic arguments schema: \`args\` with labels, types, and defaults.
- \`run(input, args, context)\`: Pure asynchronous or synchronous execution method with access to the execution context.

All 169 operations (the Operation Library search box shows the live count) auto-register into \`registry\`, allowing case-insensitive lookup by canonical name or normalized snake_case ID. The Operation Library's search box ("Search 169 operations...") matches an operation's name, id, description, keywords and module, so searching for \`windows\` finds NTLM Hash even though its name does not contain it; the category chips narrow the list further.

---

### 3. Flow Control Engine (\`flowControl.js\`)

Complex decoding routines often require multi-stream branch processing, conditional execution, or dynamic memory registers. The CyberChef Flow Control Engine provides five native control-flow primitives:

\`\`\`
                       Raw Stream
                           |
                           v
                    +--------------+
                    | Fork (\\n, ,) |
                    +------+-------+
                           |
           +---------------+---------------+
           |               |               |
           v               v               v
       Sub-Dish 1      Sub-Dish 2      Sub-Dish 3
       [From Hex]      [From Hex]      [From Hex]
           |               |               |
           +---------------+---------------+
                           |
                           v
                    +--------------+
                    | Merge (\\n, ,)|
                    +--------------+
                           |
                           v
                     Unified Stream
\`\`\`

1. **Fork (\`Fork\`)**:
   - Splits incoming data into sub-streams based on a delimiter (e.g., newline \`\\n\`, comma, or custom character).
   - Pushes an isolated fork frame onto the Recipe's \`forkStack\`.
   - All subsequent operations execute independently on each sub-branch until a \`Merge\` operation is encountered.
2. **Merge (\`Merge\`)**:
   - Closes the active fork frame and reconciles all branched sub-dishes back into a single unified \`Dish\` stream joined by the specified delimiter.
3. **Registers (\`Register\`)**:
   - Memory storage and variable persistence across recipe steps.
   - **Set**: Extracts a value (optionally via regular expression capture groups) and stores it under a key in the recipe's \`registers\` map.
   - **Get**: Retrieves the stored register value and replaces the active stream.
   - **Inject / Replace**: Replaces patterns or appends stored register values into the active stream.
4. **Subsection (\`Subsection\`)**:
   - Selectively applies subsequent transformations only to lines or tokens matching a specified regular expression, leaving non-matching segments unaltered.
5. **Label & Jump (\`Label\`, \`Jump\`)**:
   - Enables looping over payload transformations with deterministic loop counters to prevent infinite execution cycles.

---

### 4. Interactive Breakpoints & Step-Through Debugging

Auditing layered obfuscation (e.g. Base64 -> XOR -> Gzip -> Hex) requires inspecting intermediate states to verify that keys, offsets, or headers match expectations.

- **Breakpoint Toggles**: Every step in the Recipe editor features a Breakpoint indicator. Clicking the breakpoint icon arms a pause trigger on that step.
- **Worker Execution Pausing**: When the Web Worker encounters a step with an active breakpoint, execution pauses *immediately before* applying that operation.
- **Intermediate Inspection**: The engine returns the intermediate \`Dish\` state, allowing the analyst to inspect the payload in Raw Text, Hex, Base64, or Hexdump format.
- **Step & Continue**:
  - **Step**: Executes exactly one operation in the recipe, capturing the immediate output and advancing the pause cursor.
  - **Continue**: Resumes execution until the next breakpoint or recipe termination.

---

### 5. Auto-Bake Pipeline & Multi-Tab Workspace

- **Auto-Bake with 300ms Debounce**:
  - When enabled, editing any input character or modifying operation arguments automatically queues a background worker bake after 300ms of inactivity.
  - Stale worker requests are automatically cancelled via monotonic request correlation IDs, preventing race conditions.
  - Analysts can toggle Auto-Bake off when working with massive multi-megabyte payloads or CPU-intensive algorithms, switching to manual baking with <kbd>Ctrl</kbd>+<kbd>Enter</kbd> or the Command Palette's **Bake** action. The Auto-Bake on/off toggle also lives in the Command Palette.
- **Multi-Tab Architecture**:
  - Open multiple concurrent analysis sessions across independent tabs.
  - Each tab preserves its own isolated Input payload, Recipe configuration, Output format, and debugging breakpoint state.
- **Chunked File Ingestion & Drag-and-Drop**:
  - Drop binary firmwares, PCAP slices, or memory dumps directly onto the input drop zone, or use the **Upload** button.
  - Files are read as zero-copy \`ArrayBuffer\` streams and piped cleanly into the Dish without UI freezing.
- **Output Views**:
  - Instant one-click toggling between the **Text**, **Hex**, **Base64**, **Hexdump** (16-byte aligned with ASCII gutter), **Hex Editor**, **Charts**, **JSON Tree**, **Table** and **JWT** views.
  - Includes a **Use Output as Input** button for iterative multi-stage deobfuscation.

---

### 6. The "Magic" Heuristic Engine v2 (\`magic.js\`)

When inspecting unfamiliar firmware chunks or network payloads, reverse engineers often don't know what encoding was applied. The **Magic Engine v2** solves this using multi-step chaining and a 3-stage heuristic diagnostic:

#### 1. Multi-Step Chaining (Depth ≤ 3)
Rather than testing single encodings in isolation, Magic v2 runs a breadth-first search (BFS) over chains of four candidate steps (\`From Base64\`, \`From Hex\`, \`URL Decode\`, \`Gunzip\`), and checks for Gzip magic bytes and JWT structure directly. Example chains it can find:
- \`From Base64\` -> \`Gunzip\`
- \`From Hex\` -> \`From Base64\` -> \`Gunzip\`
- \`URL Decode\` -> \`From Base64\`

#### 2. Shannon Entropy Calculation ($H$)
Information entropy measures the unpredictability of byte distributions:
\`\`\`text
H = - \\sum_{i=0}^{255} p_i \\log_2(p_i)
\`\`\`
- Plain English ASCII text: $H \\approx 3.5 - 4.8$ bits/byte.
- Source code / JSON / Base64 text: $H \\approx 4.5 - 5.5$ bits/byte.
- Encrypted or compressed ciphertext: $H > 7.2$ bits/byte (maximum theoretical limit: $8.0$).

#### 3. File Signature (Magic Bytes) Detection
The engine matches leading byte headers against standard forensic databases:
- **Gzip**: \`1F 8B\`
- **ZIP**: \`50 4B 03 04\`
- **PDF**: \`25 50 44 46\` (\`%PDF\`)
- **PNG**: \`89 50 4E 47\`
- **ELF**: \`7F 45 4C 46\`
- **Windows PE**: \`4D 5A\` (\`MZ\`)

#### 4. Printable ASCII Ratio Scoring
Calculates the proportion of bytes falling within printable ranges ($[32..126, 9, 10, 13]$). If a trial transformation raises printable density above $70\\%$, or exposes recognized magic bytes (such as a Gzip header), it generates a recommendation with one-click recipe application.

---

### 7. Live Hardware Piping Pipeline

Analyzing hardware telemetry (such as serial debugging logs, GPS NMEA streams, sensor frames, and 802.11 monitor packets) typically requires tedious manual copy-pasting. The **Hardware Piping** engine bridges browser WebSerial and WebUSB streams directly into the CyberChef transformation pipeline:

\`\`\`
+-----------------------+      +-----------------------+      +-----------------------+
| WebSerial (COM Ports) |  or  | Alfa Wi-Fi (WebUSB)   |  or  | Hardware Telemetry    |
+-----------+-----------+      +-----------+-----------+      +-----------+-----------+
            |                              |                              |
            +------------------------------+------------------------------+
                                           | (Uint8Array Stream)
                                           v
                        +-------------------------------------+
                        | Rolling Capture Buffer (2KB - 50KB) |
                        +------------------+------------------+
                                           |
                                           v
                        +-------------------------------------+
                        | CyberChef Input Dish                |
                        +------------------+------------------+
                                           | (Debounced Auto-Bake)
                                           v
                        +-------------------------------------+
                        | Real-Time Decoded Output            |
                        +-------------------------------------+
\`\`\`

1. **Hardware Stream Ingestion**:
   - Analysts click **"Pipe Hardware"** in the Input Deck to open the source selection deck.
   - Sources include connected **WebSerial COM devices**, **Alfa Wi-Fi 802.11 monitor streams**, or realistic mock streams (**GPS NMEA 0183**, **ESP32 Firmware Telemetry**, **16-byte Binary Sensor Frames**).
2. **Rolling Buffer Memory Management**:
   - Configurable rolling buffer window (2KB, 5KB, 10KB (default), 50KB or Unlimited) prevents memory exhaustion and DOM freezing during high-baud transmissions.
   - Slices incoming byte buffers to continuously retain only the most recent $N$ bytes.
3. **Continuous Auto-Bake Pipeline**:
   - In combination with Auto-Bake, the Web Worker decodes the streaming telemetry buffer in the background at 300ms intervals, giving immediate live deciphering of checksums, decodings, or ciphers.

---

### 8. Interactive Hex Editor & Two-Way Synchronization

The Baked Output pane includes a native 16-bytes-per-line **Interactive Hex Editor**:

- **Paged Dual-Pane Grid** (512 bytes, 32 lines per page):
  - **Offset Address**: 8-digit hexadecimal memory offsets (\`00000000\`, \`00000010\`, ...).
  - **16 Hex Byte Cells**: Split into two 8-byte columns with subtle gutter separators.
  - **ASCII Column**: Simultaneous representation of printable characters and control points.
- **In-Place Two-Way Editing**:
  - Click any byte cell to edit its value in hexadecimal (\`00\` - \`FF\`) or click ASCII glyphs to edit characters.
  - Modified bytes are highlighted with a distinct rose accent and tracked in a modifications set.
- **Real-Time Search Highlighting**:
  - Integrated search box supporting both Hex byte sequences (e.g. \`1F 8B\` or \`AA 55\`) and ASCII strings (e.g. \`HTTP\`, \`flag{\`, \`MZ\`).
  - Matching cells are highlighted in vibrant amber with match count and step-through navigation.
- **Pipeline Synchronization**:
  - Click **"Pipe to Input"** to feed the edited binary payload straight back into the recipe input, enabling rapid iterative reverse-engineering.

---

### 9. Visual Analytics: Rolling Entropy & Byte Frequency

Clicking the **"Charts"** tab in the Output Deck exposes deep structural telemetry:

1. **Rolling Shannon Entropy Curve**:
   - Calculates the entropy profile across rolling blocks (default 256 bytes) to visualize boundary transitions between plaintext ($H < 4.5$), structured/code ($4.5 \\le H \\le 7.0$), and ciphertext/compression ($H > 7.2$).
   - Features an interactive SVG line chart with threshold guide lines, min/max metrics, and hover tooltips detailing block offsets.
2. **256-Bin Byte Frequency Histogram**:
   - Bins every byte from \`0x00\` to \`0xFF\` into an interactive bar histogram.
   - Color-coded by byte category:
     - **Null Bytes** (\`0x00\`): Blue
     - **Control Characters** (\`0x01\` - \`0x1F\`, \`0x7F\`): Amber
     - **Printable ASCII** (\`0x20\` - \`0x7E\`): Emerald
     - **High / Binary Bytes** (\`0x80\` - \`0xFF\`): Purple
   - Displays top 5 most frequent byte occurrences and relative payload percentages.

---

### 10. Comprehensive Operation Suites Reference (169 Operations)

| Module | Key Operations | Description & Underlying Engines |
| :--- | :--- | :--- |
| **Cryptography** | AES (CBC, CTR, GCM), DES, Triple DES, RC4, Blowfish, ChaCha20, ChaCha20-Poly1305, PBKDF2, HKDF, XOR Brute Force, RSA, Bcrypt, Scrypt, Frequency Analysis | Symmetric ciphers (CBC, ECB, CTR, CFB, OFB) via \`crypto-js\`, key derivation, and automated single-byte XOR key brute-forcing. |
| **Compression** | Gzip, Gunzip, Raw Deflate, Raw Inflate, Zip, Unzip | RFC 1952 / 1951 Deflate via \`pako\` and full ZIP archive creation/extraction via \`JSZip\`. |
| **Parsing** | Parse JWT, Parse X.509, Parse ASN.1, Parse IPv6, Parse URI, Parse User Agent, JSON Beautify/Minify, XML Beautify | Token verification via \`jwt-decode\`, RFC 5952 IPv6 formatting, ASN.1 DER parser, and structural formatters. |
| **Extractors** | Extract IPs, Domains, URLs, Emails, MACs, Hashes, Base64 | High-performance regex scanners isolating indicators of compromise (IOCs) and encoded strings. |
| **Networking** | Change IP Format, Generate UUID, Parse MAC address | Hex, decimal, octal, dotted-quad IP conversions and RFC 4122 v4 UUID generators. |
| **Forensics** | Detect File Type, Extract EXIF, Identify Hash | Magic bytes file signature analyzer, EXIF metadata extractor, and hash format identifier. |
| **Flow Control** | Fork, Merge, Register, Subsection, Label, Jump | Multi-branch splitting, register persistence, regex sub-scoping, and controlled execution loops. |
| **Arithmetic / Logic** | Sum, Mean, Median, Bit-shift, Bitwise AND/OR/XOR | Multi-radix numeric computations, statistical aggregations, and bit-level logic operations. |
| **Date / Time** | From UNIX Timestamp, To UNIX Timestamp, Parse DateTime | Epoch seconds/milliseconds bidirectional conversions and ISO 8601 UTC timestamp parsing. |
| **Data Format** | To/From Base32, Base45, Base58, Base62, Base85, Hexdump, Decimal, Binary, Base64, Hex, URL, CSV / JSON, PEM | Radix converters, Bitcoin Base58, RFC 1924 Base85, and Wireshark-compatible hexdump formats. |
| **Hashing** | MD4, MD5, SHA-1, SHA-2 (224/256/384/512/512-256), SHA-3, RIPEMD-160, NTLM Hash, HMAC, BLAKE2b, BLAKE2s, CRC-8/16/32/64, custom CRC, Fletcher-16/32, Adler-32 | Cryptographic digests including Keccak and RFC 7693 BigInt BLAKE2b-512, keyed HMAC, and checksums. |
| **Text** | Find / Replace, Regular expression, To Upper / Lower case, Sort, Unique, Head, Tail, Remove whitespace, Remove null bytes, Count occurrences, Strings, Swap endianness, Reverse, Add line numbers, Diff | Line- and string-level text processing. |
| **Encoding** | To / From HTML Entity, Punycode, Quoted Printable, Encode text / Decode text | Entity, IDN and character-set conversions (the character-set operations use CyberChef's code-page names). |
| **Obfuscation** | CharCode Array, Hex Escape, Unicode Escape, PowerShell Slicing, Ducky Jitter | Payload evasion, format scrambling, and keystroke rate-limiter evasion. |
| **User / Scripting** | Custom Script | Sandboxed user-defined JavaScript execution in strict mode for custom algorithms and ad-hoc transformations. |

---

### 11. Interactive Structured Data Visualizers

Raw text or hexdump outputs are often insufficient for deeply nested configurations, security tokens, or tabular reports. CyberChef Workbench features three dedicated structured viewers:

1. **Collapsible JSON Tree View**:
   - Automatically activates when output parses as valid JSON (or toggled via **"JSON Tree"**).
   - Renders a recursive tree showing keys, data types (string, number, boolean, object, array, null), and item counts.
   - Expand/collapse buttons for the whole tree or individual branches.
   - Built-in real-time filter search bar highlighting matching keys and values across the JSON hierarchy.

2. **JWT (JSON Web Token) Decoder View**:
   - Specialized inspector for RFC 7519 JSON Web Tokens (e.g. from the *Parse JWT* operation or pasted directly).
   - Deconstructs token into three distinct color-coded semantic blocks:
     - **Header** (Cyan): Algorithm (\`alg\`), token type (\`typ\`), key ID (\`kid\`).
     - **Payload / Claims** (Emerald): Subject (\`sub\`), issuer (\`iss\`), audience (\`aud\`), and human-readable expiration timestamp status (\`exp\` calculated with live validity checks).
     - **Signature** (Purple): Base64URL cryptographic verification block.

3. **HTML Table View**:
   - For tabular outputs (such as delimiter-separated text or regex extractor lists of IOCs).
   - Automatically parses delimiter-separated lines into structured columns with styled header rows.
   - Includes real-time row filtering and row-count telemetry.

---

### 12. User-Defined Custom Scripting Operation

For advanced analysts requiring custom string manipulation, binary transformations, or proprietary encoding schemes not covered by standard operations, the **Custom Script** operation (located under the **User** category) provides in-recipe JavaScript execution:

- **Strict Sandboxing**:
  - Code executes inside an isolated \`new Function('input', ...)\` wrapper running under ECMAScript \`"use strict"\` mode.
  - Global scope contamination is prevented, receiving only the current recipe pipeline \`input\` (as a string or binary ArrayBuffer).
- **Integrated Code Editor**:
  - Embedded monospace editor directly within the recipe step card.
  - Includes quick snippet insertion buttons:
    - **Reverse**: \`return input.split('').reverse().join('');\`
    - **Upper**: \`return input.toUpperCase();\`
    - **Filter**: \`return input.split('\\n').filter(l => l.trim()).join('\\n');\`
- **Error Handling**:
  - Runtime exceptions or syntax faults are trapped and surfaced as clear \`Custom Script Execution Error\` alerts without crashing the worker or browser.

---

### 13. Recipe Portability & Standalone HTML Session Export

Sharing and archiving multi-stage analysis workflows is supported through comprehensive portability features:

1. **Recipe Sharing (Import/Export)**:
   - **Save**: Serializes the current operation pipeline and parameter dictionary into a downloadable \`.cyberchef\` (or \`.json\`) file.
   - **Load**: Uploads an existing \`.cyberchef\` configuration file, automatically reconstructing the pipeline UI and triggering an immediate re-bake.
   - **Copy**: One-click clipboard export of clean JSON recipe arrays for sharing in team documentation, incident tickets, or chat channels.
   - **CyberChef**: copies the recipe in real CyberChef's recipe-string format, e.g. \`To_Base64('A-Za-z0-9+/=')\`. Only operations that exist in both tools can round-trip; the others are left out and a note under the recipe lists them ("Not included (no CyberChef equivalent): ...").
   - **Import CC**: opens a dialog to paste a CyberChef recipe string, a full CyberChef link, or a \`#recipe=\` fragment, then **Import** replaces the recipe (Undo restores the previous one). Operations or options this tool does not support are listed in the dialog instead of being dropped silently.
   - **\`#recipe=\` links**: the address bar is kept in sync (after a short pause) with a \`#recipe=...\` fragment holding the recipe in CyberChef string form and, unless a file is loaded or it is too long, the input. Opening such a link restores the recipe and input; anything that could not be restored is reported in the Import CC dialog.
2. **Standalone HTML Session Exporter**:
   - Clicking **"HTML"** in the Baked Output deck generates a completely self-contained, offline-compatible HTML5 document.
   - Embeds the full audit record: session metadata, generation timestamp, input data, each configured recipe step with arguments, and raw/hex/JSON output formats.
   - Includes embedded CSS and lightweight client-side JavaScript for copying and format switching—allowing external stakeholders to inspect forensic results without requiring any server, node environment, or internet connection.

---

### 14. Network Payload Parsers (Hardware Synergy)

When piping hardware streams from USB serial interfaces or 802.11 monitor feeds, analysts frequently need to decode raw Layer 3/4 datagrams and Layer 7 protocol messages directly. CyberChef provides four dedicated wire-format parsers:

1. **Parse DNS Query**:
   - Decodes DNS wire-format payloads into structured JSON.
   - Extracts Transaction ID (\`0x1234\`), Message Type (Query vs Response), standard flags (Opcode, Authoritative Answer, Truncated, Recursion Desired/Available, RCODE), record counts, and full domain queries (e.g. \`example.com\`, Type \`A\`, Class \`IN\`).
2. **Parse TCP Header**:
   - Extracts Source/Destination ports with service mapping (HTTP, HTTPS, SSH, DNS, etc.), 32-bit Sequence and Acknowledgment numbers, and Header Length.
   - Decodes control flags: \`SYN\`, \`ACK\`, \`RST\`, \`FIN\`, \`PSH\`, \`URG\`, \`ECE\`, \`CWR\`, \`NS\`.
   - Computes payload offset and remaining payload length for subsequent pipeline chaining.
3. **Parse UDP Header**:
   - Extracts 16-bit Source/Destination ports (with mDNS, DNS, DHCP, SNMP mappings), Length field, and Checksum.
   - Determines payload byte offset (\`offset + 8\`) and truncation state.
4. **Parse HTTP Request/Response**:
   - Decodes unencrypted Layer 7 HTTP/1.x traffic.
   - For Requests: extracts HTTP method (GET, POST, etc.), URI/Path, HTTP version, normalized header dictionary, and payload body.
   - For Responses: extracts status code (200, 404, etc.), status text, headers, and response body.
5. **Byte Offset Control**:
   - All network operations accept a \`Byte Offset\` parameter, allowing users to skip physical Ethernet frames or IP headers when dissecting encapsulated streams.

---

### 15. Archive & File System Forensics

Inspecting firmware packages, update drops, or memory dumps requires deep archive traversal and signature recognition:

1. **Unzip & Untar Operations**:
   - **Unzip**: Decompresses PKZip archives from binary, Hex, or Base64 streams. When given an empty filename, returns a structured JSON directory table of all contained files with paths, sizes, compressed sizes, and timestamps. When given a specific path, extracts that file's content directly into the pipeline.
   - **Untar**: Implements a zero-dependency POSIX USTAR / GNU TAR parser. Traverses 512-byte blocks, reading filenames, file modes, user/group IDs, octal file sizes, and file type flags (\`'0'\` normal file, \`'5'\` directory). Supports single-file extraction or JSON archive cataloging.
2. **50+ File Type Magic Signatures**:
   - The upgraded **Detect File Type** engine inspects binary headers across 50+ industry formats:
     - **Images**: PNG, JPEG, GIF87a/89a, WebP, BMP, TIFF (LE/BE), ICO, PSD.
     - **Documents**: PDF, PostScript, RTF, MS Office OLE2 (DOC/XLS/PPT).
     - **Executables**: ELF (Linux 32/64), Windows PE/MZ, Mach-O (32/64/Fat), WebAssembly (WASM), Java Class, Android DEX.
     - **Archives**: ZIP, Gzip, Bzip2, 7-Zip, TAR, XZ, RAR v4/v5, Zstandard, CPIO, ISO 9660.
     - **Databases & Telemetry**: SQLite 3, PCAP (LE/BE/Nanosecond), PCAPNG, Redis RDB, Git Packfile.
     - **Audio/Video**: MP3 (ID3/Sync), FLAC, Ogg, WAV, AVI, MIDI, MP4/MOV, WebM/MKV, FLV.
     - **Firmware & Security**: DER X.509, OpenPGP Keyrings, ESP32 ROM images, Device Tree Blobs (DTB).
   - Outputs rich JSON telemetry containing MIME type, extension, category, detected magic bytes, and formatted description.

---

### 16. Global Command Palette & Keyboard Navigation

For high-velocity operations, the CyberChef Workbench incorporates an overlay Command Palette:

- **Shortcut**: Press \`Ctrl+K\` (or \`Cmd+K\`) anywhere within the workbench.
- **Fuzzy Search**: Filter across all 169 operations, saved recipes, and UI actions.
- **Immediate Execution**:
  - \`Ctrl+Enter\`: Force Bake current recipe.
  - \`Ctrl+S\`: Save the recipe file.
  - \`Ctrl+Z\`: Revert the last recipe change with full undo history stack (ignored while typing in a text field).
  - \`Esc\`: Dismiss palette.
- **UI Shortcuts**:
  - Switch output formats (Text, Hex, Tree, Table, JWT, Hex Editor, Charts).
  - Toggle Auto-Bake, Clear Input, or Clear Recipe.
  - Pipe Hardware Data directly from the palette.

---

### 17. Time Machine (Session History Timeline)

Iterative reverse engineering requires tracking how data evolves across multiple transformations. The **Time Machine** provides an automated audit trail:

1. **Automated Bake Snapshots**:
   - Every manual or auto-bake execution captures an in-memory snapshot containing the input payload, full recipe configuration, output, duration, and timestamp.
   - Automatically avoids duplicate entries when consecutive debounced bakes produce identical states.
2. **Memory-Conscious Capping**:
   - History is strictly capped at 20 snapshots using a rolling FIFO eviction strategy, guaranteeing lightweight browser memory consumption.
3. **One-Click State Restoration**:
   - The left pane features a **History** tab alongside the Operations library.
   - Analysts can browse the chronological snapshot feed and click any entry to immediately restore the exact Input, Recipe, and Output state.
   - A **Clear** button above the list purges all snapshots at any time.

---

### 18. Deep Cryptanalysis Tools

Enterprise cryptanalysis often begins with unknown ciphertext or raw cryptographic material that requires algorithmic extraction and frequency profiling:

1. **XOR Brute Force**:
   - Iterates through all single-byte keys from \`0x00\` to \`0xFF\` (0 to 255).
   - Evaluates each candidate output against English unigram frequency distributions (weighting common vowels, consonants, and standard whitespace).
   - Ranks candidates by score and outputs the top 10 most likely plaintext strings alongside their hex keys, ASCII character representations, and printable ratios.
2. **Frequency Analysis**:
   - Computes statistical character distributions across the entire input buffer.
   - Outputs total character counts, unique symbol counts, individual frequencies, and percentages.
   - Generates a visual Unicode bar chart histogram for rapid inspection of plaintext language models or ciphertext entropy.
3. **X.509 Certificate Parser**:
   - Native browser-side ASN.1 DER and PEM parser for public-key certificates.
   - Extracts Subject, Issuer, Common Name (CN), Validity Dates (NotBefore / NotAfter), active validity status, detected Public Key Algorithm (RSA, ECDSA/Ed25519), and SHA-256 fingerprint.
4. **RSA Key Parser**:
   - Extracts Modulus ($N$), Public Exponent ($E$), and bit length (e.g. 512, 1024, 2048, 4096-bit) from standard PKCS#1 and PKCS#8 PEM or DER public keys.

---

### 19. Recipe Test Suites & Regression Validation

As recipes grow into complex multi-stage pipelines with custom scripts and flow controls, modifications can inadvertently break edge cases. The **Recipe Test Suite** introduces enterprise test-driven engineering to CyberChef:

1. **Test Case Modal**:
   - Click the **Test** button on the Recipe header bar or on any saved recipe in the Presets manager.
   - Define custom test cases with distinct **Input Strings** and **Expected Output Strings**.
   - Choose between an exact match and a **Contains Substring** assertion.
2. **Execution & Feedback**:
   - Click **Run All Tests** to execute the pipeline through the Chef engine in isolated dishes.
   - Passing tests display a green checkmark with execution latency in milliseconds.
   - Failing tests display a red X with a diff comparing Expected vs. Actual output.
3. **Persistence**:
   - Test suites are persisted to browser \`localStorage\` keyed by recipe signature, ensuring regression suites are retained across sessions.

---

### 20. Dynamic Theming

Three interface themes are available from the **Cyber / Matrix / Light** buttons at the top right of the workbench:

- **Cyberpunk Dark** (Cyber): Sleek deep-slate and cyan interface designed for extended analytical sessions.
- **Matrix Green** (Matrix): High-contrast pure black background (\`#000000\`) with phosphor neon green accents (\`#00ff66\`) and monospace terminal aesthetics.
- **Classic Light** (Light): Clean light-gray and slate styling tailored for standard office environments, documentation, and high-visibility displays.

The theme selection persists across browser sessions via \`localStorage\`.

### 21. Presentation Mode

The **Presentation mode** button in the toolbar (next to the theme buttons), or **Toggle Presentation Mode** in the Command Palette, hides the Operations/History sidebar and widens the input and output panes for focused analysis and clean screenshots. Click **Exit Presentation** in the purple banner (or the toolbar button again) to restore the layout.
`
  },
  {
    id: 'usbtmc',
    toolId: 'usbtmc',
    category: 'analysis',
    title: 'USBTMC Instrument Control — SCPI over WebUSB',
    summary: 'Drive oscilloscopes, DMMs, power supplies and signal generators from the browser with SCPI commands over the USB Test & Measurement Class — query values, change settings, and read waveform data.',
    tags: ['USBTMC', 'SCPI', 'Oscilloscope', 'DMM', 'Power Supply', 'Instrument', 'WebUSB', 'USB488', 'IEEE 488.2'],
    readTime: '12 min read',
    content: `
# USBTMC Instrument Control

The **USBTMC** workbench talks to bench test equipment the standard way: the **USB Test & Measurement Class** carrying **SCPI** text commands. Most modern oscilloscopes, digital multimeters, programmable power supplies and signal/function generators present a USBTMC interface, and they all answer \`*IDN?\`.

---

### 1. USBTMC framing

USBTMC wraps your SCPI text in small bulk-transfer messages with a 12-byte header:

- **DEV_DEP_MSG_OUT** — the host sends a command. Header: MsgID=1, a rolling \`bTag\` (1–255) and its complement, a 4-byte TransferSize, and a \`bmTransferAttributes\` byte whose bit 0 (**EOM**) marks the last fragment. The payload is padded to a 4-byte boundary.
- **REQUEST_DEV_DEP_MSG_IN** then **DEV_DEP_MSG_IN** — to read a response, the host first asks (MsgID=2, the max size it will accept), then reads back a DEV_DEP_MSG_IN with the data and an EOM flag; long responses arrive as several fragments reassembled until EOM.

Every transfer has a timeout, and the driver can recover a stuck instrument with the class control requests **INITIATE_ABORT_BULK_IN / OUT** (then the matching status check) and **INITIATE_CLEAR**. The **USB488** subclass adds **READ_STATUS_BYTE**, which the tool exposes as **STB?**.

SCPI itself is the familiar hierarchical text: \`*IDN?\`, \`MEAS:VOLT:DC?\`, \`SOUR:VOLT 5.0\`, \`SYST:ERR?\`.

---

### 2. UI control mapping

| UI Element | Purpose |
| :--- | :--- |
| **CONNECT INSTRUMENT (WEBUSB)** | Opens a USBTMC device (class FE / subclass 03) from the browser's device picker and reads \`*IDN?\`. Needs a Chromium browser (Chrome / Edge) over HTTPS or localhost. After connecting, the tool picks a starting tab by instrument type. **DISCONNECT** closes it. |
| **TIMEOUT (ms)** | Per-operation timeout (default 5000, minimum 100). Raise it for slow measurements such as long sweeps or averaged readings. Shown once connected. |
| **ABORT / CLEAR** | Aborts a stuck bulk transfer and clears the instrument's USBTMC buffers without waiting for its busy queue; the log says whether the instrument confirmed. If it was not confirmed and the instrument still does not answer, reconnect. |
| **STB?** | USB488 READ_STATUS_BYTE: shows the status byte and which of MAV, EAV, ESB and RQS/MSS are set (an error message if the instrument does not support it). |
| **CONSOLE tab** | A **SCPI** line (Enter or **SEND**, <kbd>Up</kbd>/<kbd>Down</kbd> for history); commands containing \`?\` are queries and the reply is shown. |
| **Preset buttons** | Common commands (\`*IDN?\`, \`*RST\`, \`*CLS\`, \`*OPC?\`, \`SYST:ERR?\`, \`*TST?\`) plus presets for the detected scope, DMM, power supply or signal generator and its brand's dialect. |
| **check SYST:ERR? after each command** | Checkbox: queries the error queue after every command and logs a non-zero result as an instrument error. |
| **SCOPE tab** | **CH1-CH4** checkboxes, **POINTS** (not shown for Rigol / Siglent), **FETCH WAVEFORM** (chart, Vpp / min / max / mean / RMS / frequency / sample rate per channel, CSV per channel), **SCREENSHOT** and **SAVE IMAGE**. Waveform and screenshot support depends on the instrument family. |
| **DMM / PSU LOGGER tab** | **MEASURE** function (DC/AC voltage, DC/AC current, 2- and 4-wire resistance, frequency, capacitance, temperature) or a custom query, an interval in ms (min 50), **START / STOP**, **CLEAR**, **CSV**, with Now / Min / Max / Mean / Std Dev and a live chart. |
| **SCRIPT tab** | One command per line, \`wait <ms>\` to pause, \`#\` comments. **RUN SCRIPT** stops at the first failing command. |
| **Exchanges log** | Every command (») and response («), errors (✗), with a button to save the log as a text file. |

---

### 3. Implementation & Architecture

- **Driver:** [\`src/utils/usbtmcDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/usbtmcDriver.js) — \`buildMsgOut\`/\`buildRequestIn\`/\`parseMsgIn\` for the framing, \`UsbTmcDevice\` with a rolling bTag, \`write\`/\`read\`/\`query\`/\`queryBinary\`, and fragment reassembly until EOM.
- **Workbench:** [\`src/components/tools/UsbTmcWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/UsbTmcWorkbench.jsx).
- **Instrument profiles:** [\`src/utils/scpiTools.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/scpiTools.js) detects the maker and family (Rigol, Keysight / Agilent, Siglent, Tektronix or generic) from the \`*IDN?\` reply and supplies the preset commands, IEEE 488.2 binary-block parsing, waveform scaling, screenshot capture and DMM function list.
- **Tests:** [\`tests/usbtmc.test.js\`](https://github.com/olosnoks/usb-tool/blob/main/tests/usbtmc.test.js) checks the header building/parsing and runs \`*IDN?\` and measurement queries against a simulated instrument. The tool itself has no demo mode: it needs a real USBTMC device.

---

### 4. References

| Resource | Source |
| :--- | :--- |
| USBTMC | USB-IF USBTMC 1.0 and USBTMC-USB488 1.0 |
| Command syntax | SCPI 1999 / IEEE 488.2 |
| WebUSB | W3C WebUSB specification |
`
  }
];
