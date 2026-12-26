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
    title: '24MHz Logic Analyzer: Capture, Triggers and Protocol Decoders',
    summary: 'Step-by-step how-tos for the LA-8 logic analyzer: fx2lafw and SUMP capture, channel triggers, edge and glitch search, several protocol decoders at once, cursors and measurements, and VCD / PulseView .sr / session files. Includes a sample capture.',
    tags: ['Logic Analyzer', '24MHz', 'Waveforms', 'Protocol Decoder', 'Sigrok', 'VCD', 'SPI', 'I2C', 'UART', 'Trigger', 'Saleae', 'PulseView'],
    readTime: '9 min read',
    content: `
# 24MHz Logic Analyzer

The **LA-8** logic analyzer records up to 8 digital lines (16 or 32 on wider hardware), shows them on a zoomable timeline and turns the edges into bytes. It stands in for desktop logic analyzer software such as PulseView or Saleae Logic, for the cheap boards those programs support. It captures from SUMP-protocol devices over Web Serial and from Cypress FX2 boards running sigrok's fx2lafw firmware over WebUSB, and it opens \`.vcd\`, PulseView \`.sr\` and saved session files.

![Start screen with no device](/wiki/shots/logic-analyzer-start.png)

---

## What you need

- **To capture:** a "24MHz 8CH" FX2 board (Saleae Logic clones, USBee AX, a blank CY7C68013A) or a SUMP device (Open Bench Logic Sniffer, or an Arduino / Raspberry Pi Pico SUMP sketch).
- **Browser:** Chrome or Edge on a desktop (Web Serial and WebUSB). Opening files and the sample capture work without either.
- **FX2 firmware:** a board without fx2lafw needs the \`.fw\` file from the sigrok-firmware-fx2lafw package. It is loaded into RAM, so load it again after each power cycle.
- **Drivers:** on Windows an FX2 board needs WinUSB (install it with Zadig).
- **Wiring:** always connect the analyzer's **GND** to the target's ground. Inputs are logic level only; check your board's voltage limit before probing 5 V, and never probe RS-232, CANH/CANL or mains.

---

## How to: explore with the sample capture

1. Press **Load sample capture**. It holds invented traffic: I2C on D0/D1, UART text on D2, pulses and one glitch on D3, a PWM signal on D4. The status lamp reads **SAMPLE**, a banner stays up, and Run and Connect are off.

![Sample capture loaded](/wiki/shots/logic-analyzer-sample.png)

2. Press **Zoom in** twice (or hold Ctrl and scroll) to read the decoded bytes. Drag the waveforms to pan. Hover a trace to read that pulse's width, period, frequency and duty under the timeline.

![Zoomed in on the first I2C bytes](/wiki/shots/logic-analyzer-zoom.png)

3. Press **Fit whole capture** to see all 8 ms. Click a trace to place cursor **A**, shift-click for cursor **B**, and read **ΔT** and **1/ΔT** above the timeline. **Zoom A-B** frames the two cursors.

![Whole capture](/wiki/shots/logic-analyzer-fit.png)

4. Press **Exit sample** to clear it.

---

## How to: capture from a board

1. Wire GND, then the probes. Press **Connect FX2** or **Connect SUMP** and choose the device in the browser's list. The lamp changes to **FX2 READY** or **SUMP READY**. If a blank FX2 board reports **NEEDS FIRMWARE**, press **Load firmware file**, then connect again.
2. Pick **Rate** and **Samples**. Sample at least 4 times faster than the fastest signal: 4 MS/s for 400 kHz I2C, 8 MS/s or more for WS2812.

![Rate set to 8 MHz before a capture](/wiki/shots/logic-analyzer-rate.png)

3. Optional: set a trigger with the **Trig** button beside each channel. It cycles through none, rising, falling, **H** (high) and **L** (low). Levels on several channels combine; only one channel can hold an edge. Set **Pre-trigger** to the share of the capture to keep from before it.

![Trigger set on D0 high and D1 falling: an I2C START](/wiki/shots/logic-analyzer-trigger.png)

4. Press **Run**. With no trigger set, the capture starts at once. The trigger point is marked **T**.

How the trigger works depends on the hardware:

- **SUMP:** the condition is programmed into the device. An edge uses two trigger stages, so the firmware must support stages.
- **FX2:** fx2lafw has no trigger, so the tool reads up to 4 times the chosen depth (at most 4M samples) and cuts the window out in the browser. If the condition never occurs, a notice says so and you get the first stretch.

**Find in capture** jumps to the first place the condition is met in the capture on screen, including a file or the sample.

---

## How to: find an edge or a glitch

1. Choose what to find: rising edge, falling edge, any edge, **glitch (short pulse)** or a mask/value **pattern**.
2. Choose the channel. For a glitch, set the longest width that still counts, in samples.
3. Press **Next** or **Prev**. The search starts at cursor A and moves it to the hit.

![The one-sample glitch on D3 found](/wiki/shots/logic-analyzer-search.png)

---

## How to: decode a protocol

1. Pick a decoder in **Add decoder**: I2C, UART, SPI, 1-Wire, CAN, WS2812, IR (NEC / RC-5) or SWD. Each one adds a row of labels under the channels, so several can run at once.
2. Select it in the list and map its signals (SCL/SDA, RX, CLK/MOSI/MISO/CS and so on) and options. For UART, **Auto-baud** estimates the baud rate.
3. Optional: choose a **Stack**: SPI flash commands, I2C EEPROM / register names, NMEA 0183 or UDS / OBD / J1939 names.
4. Read the **Decoded data** table. Type in the filter box to narrow it, and click a row to jump to it. **Table layer** switches between the stacked and raw items. **CSV** exports every row of the chosen layer (the filter does not apply to the file).

![I2C register reads filtered in the table](/wiki/shots/logic-analyzer-decode.png)

5. Open **Stream** for the bytes as text (UART), a list of transactions (I2C) or LED colours (WS2812).

![UART text stream](/wiki/shots/logic-analyzer-uart.png)

6. The bin button removes a decoder. A newly added one starts on its default channels, so set its mapping: here a new UART decoder has **RX** moved to D2 and **Auto-baud** pressed.

![A new UART decoder mapped to D2](/wiki/shots/logic-analyzer-add-decoder.png)

---

## How to: measure channels

1. Open **Measurements** to see edges, frequency, duty cycle and shortest and longest pulse per channel.
2. Choose **Whole capture** or **Cursor A to B**.

![Channel measurements](/wiki/shots/logic-analyzer-measure.png)

---

## How to: open, save and export

1. Press **Open .VCD / .SR** and pick a file from PulseView, GTKWave or this tool. Channel names come with it. Add the decoder you need and map it.

![A VCD file decoded as UART](/wiki/shots/logic-analyzer-import.png)

2. **Save session** writes a \`.json\` file with the samples, names, decoders, triggers and cursors. **Open session** restores them. A session saved from the sample stays labelled as sample data.
3. **VCD** and **PulseView .sr** export the capture. Files made from the sample have \`sample-\` in their names.

---

## Panels and controls

| Control | What it does |
| :--- | :--- |
| **Status lamp** | NO DEVICE, SUMP READY, FX2 READY, NEEDS FIRMWARE, CAPTURING, SAMPLE, FILE, UNPLUGGED or ERROR |
| **Run** | Captures one buffer from the connected device |
| **Rate / Samples** | 20 kHz to 24 MHz; 1,024 to 1M samples (limited to what a SUMP device reports) |
| **16-bit wide mode** | FX2 only, for boards with 16 inputs |
| **Channel list** | Rename a channel, set its trigger |
| **Hide idle** | Hides channels that never change in the capture |
| **Zoom, Fit, Zoom A-B** | Also Ctrl+wheel to zoom, wheel or drag to pan, and the slider below |
| **Decoded data / Stream / Measurements** | The three views of the lower right pane |

A narrow window stacks the decoder settings above the table.

![Narrow window](/wiki/shots/logic-analyzer-narrow.png)

---

## Limits

- Digital only. No analog channels, and no voltage or rise-time measurement.
- One buffer per Run. There is no continuous streaming or repeat capture.
- At 12 MS/s and above the browser may not keep up with USB, which leaves gaps in FX2 captures.
- The FX2 trigger is applied after capture, so it only finds events inside the stretch that was read.
- fx2lafw cannot report how many inputs a board has. Tick 16-bit wide mode only on 16-input boards.
- Saleae Logic Pro, DSLogic and other closed-protocol analyzers are not supported.
- There is no SUMP run-length encoding and no sigrok-pico protocol.

---

## Troubleshooting

| Symptom | What to do |
| :--- | :--- |
| Access denied or cannot claim interface (Windows) | Install WinUSB for the board with Zadig, and close PulseView |
| Device answered something other than the SUMP ID "1ALS" | Wrong serial port, or the board is FX2: use Connect FX2 |
| Every channel is flat | Check the ground lead, the probes and that the target is powered |
| Capture times out with a trigger set | The condition never happened. Clear the trigger and Run |
| Nothing decoded | Check the channel mapping and options for the selected decoder |
| UART text is garbage or "Sample rate too low" | Raise the rate to at least 4 times the baud rate and press Auto-baud |
| Gaps in an FX2 capture | Lower the rate to 8 MHz or less |
| Status reads UNPLUGGED | Reconnect the cable and connect again. The last capture stays on screen |

---

## Source and attribution

- [\`LogicAnalyzerWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/LogicAnalyzerWorkbench.jsx), drivers in [\`logicAnalyzerDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicAnalyzerDriver.js), decoders in [\`logicDecoders.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicDecoders.js) and [\`logicStacks.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/logicStacks.js).

| Project / Component | Author(s) | Reference | License |
| :--- | :--- | :--- | :--- |
| sigrok (libsigrok, PulseView) | Uwe Hermann, Bert Vermeulen and contributors | [sigrok.org](https://sigrok.org) | GPL-3.0 |
| fx2lafw firmware | The sigrok Project | [sigrok.org/wiki/Fx2lafw](https://sigrok.org/wiki/Fx2lafw) | GPL-2.0 |
| Value Change Dump format | IEEE 1364 | [IEEE](https://standards.ieee.org) | Open standard |
`
  },
  {
    id: 'can-bus',
    toolId: 'can-bus',
    category: 'analysis',
    title: 'CAN Scanner: CAN Bus & OBD-II Analyzer How-To',
    summary: 'SLCAN CAN analyzer and scan tool: trace and by-ID views, DBC signals and plots, transmit list, candump record and replay, OBD-II codes and gauges, UDS, J1939, and a sample capture to explore without hardware.',
    tags: ['CAN Bus', 'CAN FD', 'OBD-II', 'UDS', 'J1939', 'DBC', 'candump', 'Automotive', 'SLCAN', 'ECU', 'DTC', 'PID'],
    readTime: '12 min read',
    content: `
# CAN Scanner (CAN Bus & OBD-II)

**CAN Scanner** is a CAN bus analyzer and a diagnostic scan tool in one window. It stands in for a PC CAN analyzer (the SavvyCAN or PCAN-View class of program) plus a handheld OBD-II / UDS scanner, using a USB-CAN adapter that speaks the SLCAN serial protocol.

It has a trace view, a by-ID view that lights changed bytes, DBC signal decoding with small plots, a transmit list, candump record and replay, OBD-II, UDS and J1939 pages.

> Sending frames into a vehicle can move actuators, unlock doors or set fault codes. Only transmit on a bus you own, never while the vehicle is moving. To just watch, tick **listen-only** before you start.

---

## What you need

| Item | Detail |
| --- | --- |
| Adapter | Any SLCAN (Lawicel ASCII) USB-CAN adapter: CANable or candleLight boards flashed with slcan firmware, CANable 2.0 with canable2 firmware (CAN FD), Lawicel CANUSB / CAN232 |
| Browser | One with Web Serial: desktop Chrome, Edge or another Chromium browser |
| Drivers | Usually none: these adapters appear as a serial port. On Linux your user must be allowed to open it (often the \`dialout\` group) |
| Wiring | CAN_H, CAN_L and ground. On most cars the OBD-II port carries high-speed CAN on pin 6 (CAN_H) and pin 14 (CAN_L); pins 4 and 5 are ground |
| Termination | A bus needs 120 ohm at both ends. A car's OBD-II port is already terminated, so leave the adapter's resistor off there; on a bench with two nodes, fit both |

No hardware? Use **Sample capture**: a made-up vehicle with a small DBC. The screenshots below use it.

---

## How to: explore with the sample capture

1. Open the tool. With no adapter the lamp reads **No adapter** and the middle of the window says what to plug in.

![The empty state before an adapter or a file is loaded](/wiki/shots/can-bus-start.png)

2. Press **Sample capture**. A banner marks the data as simulated, the lamp reads **SAMPLE**, and the trace fills with decoded frames. Everything that would talk to a bus is disabled until you press **Exit sample**.

![The sample capture in the trace view](/wiki/shots/can-bus-sample.png)

## How to: capture from a real bus

1. Wire the adapter to the bus, plug it into USB, then press **Connect** in the top bar (or **Connect adapter** in the empty state) and pick its serial port. The lamp changes to **Channel closed**.

![The adapter strip and the empty state](/wiki/shots/can-bus-start.png)

2. On the adapter strip pick the firmware type and the **Bitrate** (500 kbps for most car powertrain buses, 125 kbps for many body buses, 250 kbps for trucks and boats). If you do not know it, press **Auto-detect**: it listens at each rate without sending.
3. Optionally tick **listen-only**, then press **Start capture**. The lamp reads **Bus on** or **Listen-only**. Frames appear as below (the picture shows sample data). **Bus load** and frames per second are worked out from the last second of traffic.

![A running trace with bus load and frame rate](/wiki/shots/can-bus-sample.png)

## How to: find which ID carries a control

1. Open **By ID**: one row per identifier, updated in place, with period, rate and count. Bytes that changed in the last 0.6 s are lit pink. Press the button or move the control you are looking for and watch which byte lights up.

![The by-ID view with changed bytes lit and the bit inspector](/wiki/shots/can-bus-by-id.png)

2. Narrow the list with the ID box: \`0C0\`, a range such as \`0C0-1A0\`, or \`!7DF\` to hide one. Tick **changing only** to hide IDs that have not changed for two seconds. Click a row to see its bits on the right.

![The by-ID view filtered to a range of identifiers](/wiki/shots/can-bus-filter.png)

## How to: decode signals with a DBC

1. Press **Load DBC** and choose a \`.dbc\` file for your vehicle or device (the opendbc project publishes many). Message names appear in the trace and by-ID views, and the inspector lists the signals.

![A candump log decoded with a loaded DBC](/wiki/shots/can-bus-log-dbc.png)

2. Open **Signals** for every signal with its live value, minimum, maximum and a history line. Click a row to plot it large. The history covers the frames held in the trace (the newest 5000).

![The signal panel with live values and plots](/wiki/shots/can-bus-signals.png)

## How to: send frames

1. Start the capture with **listen-only** off and open **Transmit**. Press **Add frame** and fill in the ID and data bytes in hex. Tick **29-bit**, **RTR**, **FD** or **BRS** as needed. A typo is reported with the byte position and nothing is sent.

![The transmit list with two frames](/wiki/shots/can-bus-transmit.png)

2. Press **Send** for one frame, or **Cyclic** to repeat it every *Every ms* (5 ms minimum; the browser's timers are not exact). **Stop all**, **Stop capture** or unplugging the adapter ends cyclic sending. In the picture the buttons are off because the sample is loaded.

## How to: record, export, open and replay

1. Open **Log & replay**. With a channel open, **Start recording**; press **Stop** when done. **candump .log** saves received frames in the Linux can-utils format; **CSV** saves received and sent frames, with decoded signals if a DBC is loaded.

![Record and export controls](/wiki/shots/can-bus-export.png)

2. **Open candump log** reads a file from can-utils, SavvyCAN or this tool. This works without an adapter.

![A candump file loaded](/wiki/shots/can-bus-log-open.png)

3. Press **View in trace** to inspect it in the trace and by-ID views.

![The loaded log shown in the trace view](/wiki/shots/can-bus-log-trace.png)

4. To replay, connect, pick **Speed** and **loop**, and press **Replay onto bus**. You are asked to confirm the number of frames first.

![The replay controls below the recorder](/wiki/shots/can-bus-export.png)

## How to: read OBD-II data and trouble codes

1. Connect to the car's OBD-II port, turn the ignition on and open **OBD-II**. Press **Start live gauges**: engine speed, vehicle speed, coolant, load, throttle and module voltage are polled one after another. A PID the car does not support shows **n/a**.

![Live PID gauges, trouble codes and vehicle information](/wiki/shots/can-bus-obd.png)

2. Press **Read codes** to query stored (mode 03), pending (mode 07) and permanent (mode 0A) trouble codes. Common codes get a description; manufacturer codes are marked as such.
3. Press **Read VIN & ECU info** for the VIN, calibration IDs and ECU names (mode 09), and **Scan PIDs** for every mode 01 PID the car reports.
4. **Clear codes (04)** asks for confirmation. It also erases freeze-frame data and readiness results. Permanent codes stay until the car clears them itself.

## How to: talk UDS to one ECU

1. Open **UDS** and set the request and response IDs (the engine ECU is usually 7E0 / 7E8). Use **Identification**, **Read DID**, **DTCs (19 02)** or a **Raw request**. Answers and negative response codes appear in the console.

![The UDS page with its console](/wiki/shots/can-bus-uds.png)

2. If a service is refused as not supported in the active session, choose **Extended** and tick **TesterPresent keep-alive**.
3. The services that change the ECU (clear, reset, routine control, write DID, security key, communication control, DTC setting) each ask for confirmation. For **Security (27)** you request a seed and type the key yourself: the tool never computes or guesses one. There is no reflashing.

## How to: read a J1939 network

1. Capture at the network's rate (250 kbps on most trucks, tractors and NMEA 2000 boats) and open **J1939**. 29-bit IDs are split into priority, PGN, source and destination, and common PGNs are decoded. Multi-packet messages (BAM, and RTS/CTS between other nodes) are reassembled and shown above the table.

![J1939 PGNs with a reassembled two-code DM1 message](/wiki/shots/can-bus-j1939.png)

2. To ask for a parameter group, enter the PGN, destination (\`FF\` = all) and your source address (\`F9\` = diagnostic tool) and press **Request**.

---

## Panels and controls

| Control | What it does |
| --- | --- |
| Status lamp | No adapter, Adapter lost, Channel closed, Detecting rate, Bus on, Listen-only, Transmitting, Bus errors, SAMPLE |
| Adapter | SLCAN (Lawicel / CANable 1.x) or CANable 2.0 (FD firmware); the two dialects differ |
| Bitrate / FD rate | 100, 125, 250, 500, 1000 kbps; with CANable 2.0 also a 2 or 5 Mbps FD data phase |
| Auto-detect | Listens at 500, 250, 1000, 125 and 100 kbps and keeps the first with clean frames |
| listen-only | The adapter never transmits or acknowledges (\`L\`, or \`M1\` silent mode on CANable 2.0) |
| HW timestamps | Lawicel only: the adapter stamps each frame (\`Z1\`) and those times are used |
| status flags | Lawicel only: asks \`F\` once a second and lights Error warning, Data overrun, Error passive, Bus error |
| Rejected / Bad lines | Commands the adapter refused (BELL) and frame lines that could not be parsed |
| Trace | Time, direction, ID, DLC, data, decoded. **follow** keeps the newest in view. Shows the last 300 matching frames of 5000 held |
| By ID | One row per ID with changed-byte highlight, period, Hz, count; bit inspector |
| Clear capture | Empties the trace and tables (not a recording) |

The window narrows to a single column; wide tables scroll sideways.

![The tool in a narrow window](/wiki/shots/can-bus-narrow.png)

---

## Limits

- **SLCAN only.** Native gs_usb / candleLight USB, PCAN, Vector, Kvaser and ELM327 dongles are not supported.
- **No true error counters.** SLCAN does not report the transmit and receive error counters; only status flags, and only from firmware that answers \`F\`. Firmware that does not leaves the lamps hollow.
- **Bus load is an estimate.** It ignores stuff bits, so real load is higher.
- **Timing** of received frames (without HW timestamps) and of cyclic or replayed frames depends on the browser and USB. Do not use it for timing measurements, and expect dropped frames on a very busy 1 Mbps bus.
- **J1939** reassembly only listens; it never sends CTS or acknowledgements. NMEA 2000 fast-packet and CANopen are not decoded.
- **No ECU reflashing** (RequestDownload / TransferData) and no fuzzing.
- A candump file stores no FD or bit-rate-switch flags.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| No frames after Start capture | Wrong bitrate (try Auto-detect), CAN_H and CAN_L swapped, no common ground, or nothing is talking: turn the ignition on |
| Frames stop, adapter lights red | Missing or doubled termination, or the wrong bitrate with listen-only off. Stop, fix, restart |
| Nothing on a newer car's OBD-II port | A gateway may keep broadcast traffic off the port. OBD-II requests still work; raw traffic needs a tap behind the gateway |
| Gauges show n/a | Ignition off, or the car does not support that PID: run **Scan PIDs** |
| UDS times out | Wrong request or response ID, or 29-bit addressing is needed |
| Rejected count climbs | The adapter type is set to the wrong firmware dialect, or it does not know a command (for example HW timestamps or status flags) |
| Send buttons are grey | The channel is closed, listen-only is ticked, or the sample is loaded; the reason is written above the list |

---

## Reference

### SLCAN commands used

| Command | Meaning |
| --- | --- |
| \`C\` / \`O\` / \`L\` | Close, open, open listen-only |
| \`S3\` \`S4\` \`S5\` \`S6\` \`S8\` | 100k, 125k, 250k, 500k, 1M |
| \`Y2\` / \`Y5\`, \`M1\` | CANable 2.0 FD data rate and silent mode |
| \`t\` \`T\` \`r\` \`R\` | 11 and 29-bit data and remote frames |
| \`d\` \`D\` \`b\` \`B\` | CAN FD without and with bit-rate switch |
| \`Z1\`, \`F\` | Lawicel timestamps and status flags |

### Common mode 01 PIDs

| PID | Parameter | Formula |
| --- | --- | --- |
| \`04\` | Engine load | A * 100 / 255 % |
| \`05\` | Coolant temperature | A - 40 °C |
| \`0C\` | Engine speed | (256A + B) / 4 rpm |
| \`0D\` | Vehicle speed | A km/h |
| \`11\` | Throttle position | A * 100 / 255 % |
| \`42\` | Control module voltage | (256A + B) / 1000 V |

`
  },
  {
    id: 'bus-explorer',
    toolId: 'bus-explorer',
    category: 'analysis',
    title: 'I2C & SPI Bus Explorer: Scan, Registers, Sensors, EEPROM and SPI Flash',
    summary: 'Use a Bus Pirate v3/v4 from the browser: I2C address grid with chip identification, register map with change highlighting, live sensor readouts, EEPROM and SPI flash tools, raw commands and a transaction log.',
    tags: ['I2C', 'SPI', 'Bus Pirate', 'Bus Explorer', 'Chip Identification', 'Sensors', 'Registers', 'EEPROM', 'SPI Flash', 'OLED'],
    readTime: '12 min read',
    content: `
# I2C & SPI Bus Explorer (Bus Probe)

A browser bus probe and protocol exerciser. It stands in for a Bus Pirate terminal plus \`i2cdetect\`, \`i2cget\`/\`i2cdump\` and a small flashrom front end: scan an I2C bus, identify what answers, read and write registers, watch sensors, dump and program 24Cxx EEPROMs and 25-series SPI flash, and keep a log of every transaction.

## What you need
- A **Bus Pirate v3 or v4** with binary (BBIO) mode in its firmware, on USB. Bus Pirate 5 and 6 use a different protocol and do **not** work.
- **Chrome or Edge on desktop** (Web Serial). The port runs at 115200 baud. Install the adapter's USB serial driver if your system does not create a port; on Linux your user needs access to the serial device (usually the \`dialout\` group).
- Jumper wires or a test clip, and the target's datasheet.
- No hardware? **Sample device** fills the tool with invented registers so you can follow most of the steps below. While it is on, a "Simulated data" banner shows, the lamp reads SAMPLE, and power, writes, transfers and dumps are off.

## Voltage warnings (read first)
- **Power** switches the Bus Pirate's **3V3 and 5V pins on together**. Wire only the one the target is rated for; 5 V destroys most 3.3 V parts.
- **Pull-ups** on a v3 pull to whatever is on the **VPU pin**. Wire VPU to the target's supply voltage, or the pull-ups do nothing.
- Never power a board from the Bus Pirate while it has its own supply.

## How to wire and connect
1. Wire I2C: MOSI to SDA, CLK to SCL, GND to GND. Add 3V3 and VPU as the warnings above describe. The table beside the empty state lists the pins.
![The tool before an adapter is connected, with the I2C wiring table](/wiki/shots/bus-explorer-start.png)
2. For SPI, select **SPI** in the Mode strip; the table changes to MOSI, MISO, CLK, CS and GND.
![SPI wiring table](/wiki/shots/bus-explorer-start-spi.png)
3. Press **Connect Bus Pirate** and pick its serial port. The lamp turns to **Adapter ready**. Set the clock, then **Pull-ups** and **Power** if you need them (Power asks before it switches on).
![Before connecting: the Connect Bus Pirate button and the adapter settings strip](/wiki/shots/bus-explorer-start.png)

## How to find and identify devices
1. Leave **Probe ID registers** ticked and press **Scan bus**. Every address from 0x08 to 0x77 gets a START, its write address and a STOP. Addresses that ACK light up in the grid.
![Address grid with found devices lit](/wiki/shots/bus-explorer-grid.png)
2. Read the **Found** table. *ID reg* means a chip ID register confirmed the part. *address* means the name is only the usual owner of that address, and several parts may share it.
![Found devices and how each was matched](/wiki/shots/bus-explorer-grid.png)
3. Click a lit address (or its row). The right pane shows the device, what it is, and the ID value that matched.
![Selected device with its register map](/wiki/shots/bus-explorer-registers.png)

The ID probes only **read**, and only at addresses of parts that have registers. Untick the box for a bus with unknown hardware: sending a register number to a plain port expander sets its pins.

## How to read, watch and write registers
1. Set **Start** (hex) and **Length**, then press **Read registers**. The map is 16 columns wide, with ASCII beside it in a wide window.
![Register map of the selected device](/wiki/shots/bus-explorer-registers.png)
2. Read again, or press **Watch** to re-read every second. Bytes that differ from the previous read are boxed in amber and counted.
![Changed bytes highlighted after a second read](/wiki/shots/bus-explorer-changed.png)
3. Click a byte to see it in hex, decimal and binary. Enter a new **Value** and press **Write register**. You are asked to confirm, and the register is read back.
![Register 0x75 picked in the editor](/wiki/shots/bus-explorer-registers.png)

Reading some registers has side effects (FIFOs and interrupt flags clear). Use a short range when that matters. Parts with 16-bit registers, such as INA219 and ADS1115, do not step through registers byte by byte; use **Readout** for those.

## How to get live sensor readings
1. Select the device and open the **Readout** tab.
![Readout tab for a BME280 with values](/wiki/shots/bus-explorer-readout.png)
2. Press **Identify driver**, then **Read**, or **Live (1 s)** for continuous values. In the sample this happens on its own.
![Temperature, pressure, humidity and altitude tiles](/wiki/shots/bus-explorer-readout.png)

Built-in drivers: BME280/BMP280, MPU-6050/6500/9250, DS3231, ADS1115, INA219 (0.1 ohm shunt assumed) and SSD1306, which gets **checker**, **full** and **clear** test patterns instead of readings. Reading writes the mode registers some sensors need.

## How to dump or program an I2C EEPROM
1. Select an address from 0x50 to 0x57, open **EEPROM** and pick the exact part (24C01 to 24CM02).
![EEPROM tab with the type selector](/wiki/shots/bus-explorer-eeprom.png)
2. Press **Read EEPROM**, check the hex view, then **Save .bin**.
![EEPROM contents in the hex view](/wiki/shots/bus-explorer-eeprom.png)
3. To restore, press **Write file** and confirm. The file is written from address 0 and read back to verify. Keep a dump of the original first.
![Write file button beside Read and Save](/wiki/shots/bus-explorer-eeprom.png)

## How to send an SPI transaction
1. Switch to **SPI**, then choose the clock and the SPI mode (0 to 3).
![SPI mode with the transaction builder](/wiki/shots/bus-explorer-spi-transfer.png)
2. Type the **MOSI** bytes in hex and set **+ read** to the number of extra bytes to clock in, or use a preset.
![The Read 16 @ 0 preset loaded into the MOSI and read-count fields](/wiki/shots/bus-explorer-spi-preset.png)
3. Press **Transfer**. CS stays low for the whole exchange, and MOSI and MISO line up byte by byte with the opcode named underneath. Write and erase opcodes ask first.
![MOSI and MISO lanes of a JEDEC ID read](/wiki/shots/bus-explorer-spi-transfer.png)

## How to dump and write SPI flash
1. Wire the chip (hold WP# and HOLD# high), then press **Read JEDEC ID**. Maker, part and capacity fill in.
![Chip, JEDEC ID and capacity readouts](/wiki/shots/bus-explorer-spi-flash.png)
2. Press **Read status** to check for block protection. **Unprotect** clears the protect bits after a confirmation.
![SPI flash station and status register](/wiki/shots/bus-explorer-spi-flash.png)
3. Press **Dump**. A progress bar with **Cancel** runs; page through the result and **Save .bin**. Dump twice and compare the files before trusting one.
![Second page of a dump in the hex viewer](/wiki/shots/bus-explorer-spi-dump.png)
4. **Write file** programs from address 0: each 4 KB sector that already matches is skipped, others are erased only if needed, programmed and verified. **Erase chip** clears everything. Both ask first and cannot be cancelled once running.
![Write file and Erase chip controls](/wiki/shots/bus-explorer-spi-flash.png)

## How to use the command line and the log
1. Type Bus Pirate syntax after the \`I2C>\` or \`SPI>\` prompt, then press Enter or **Run**.
![A raw command typed at the prompt](/wiki/shots/bus-explorer-command.png)
2. Read the result in the log, newest first. **Export** saves it as text, **Clear** empties it, **Hide log** gives the workspace more room.
![Transaction log under the command line](/wiki/shots/bus-explorer-command.png)

| Token | Meaning |
| --- | --- |
| \`[\` | START or repeated START (SPI: CS low) |
| \`]\` | STOP (SPI: CS high) |
| \`0x1F\`, \`31\`, \`0b11111\` | write one byte; add \`:4\` to repeat it |
| \`r\`, \`r:8\` | read bytes |
| \`%\`, \`%:50\` | wait 1 ms, or 50 ms |

In I2C mode you type the 8-bit address bytes: device 0x68 is \`0xD0\` to write and \`0xD1\` to read. \`[0xD0 0x75 [0xD1 r]\` reads register 0x75. A command that ends an I2C write of two or more bytes after the address, or sends an SPI flash write or erase opcode, asks for confirmation. An I2C write followed directly by a repeated START is treated as setting the read position and does not ask, so check such commands yourself. Disconnecting or losing the adapter leaves Power and Pull-ups off for the next connection.

## Narrow windows
In a narrow tool window the panes stack and the grid stays whole.
![The sample bus in a narrow window](/wiki/shots/bus-explorer-narrow.png)

## Panels and controls
| Control | What it does |
| --- | --- |
| Status lamp | No adapter, Adapter ready, the running job, Bus error, Adapter lost or SAMPLE |
| Mode, Clock, SPI | Raw I2C (5, 50, 100, 400 kHz) or raw SPI (30 kHz to 8 MHz, modes 0 to 3) |
| Power, Pull-ups | The adapter's supplies and pull-up resistors |
| Address grid, Found | 7-bit scan results and how each was named |
| Register map, Readout, EEPROM | Views of the selected I2C device |
| Transaction builder, Status register, SPI flash | The SPI workspace |
| Command line and log | Raw bus syntax and every transaction |
| Disconnect | Turns the supplies off and returns the Bus Pirate to its text console |

## Limits
- Bus Pirate v3/v4 only. No Bus Pirate 5/6, FT232H, MCP2221A or CH341A here (the CH341A has its own programmer tool).
- No bus sniffing, no UART, 1-Wire or raw-wire modes, no voltage measurement. Check voltages with a meter.
- A browser serial link is slow: each I2C byte is a round trip, and flash dumps run at roughly 10 to 20 KB/s.
- Dumping above 16 MB uses 4-byte read commands, which not every chip supports.
- The device table is a guide, not proof. Trust an ID register match or the chip's markings over an address.

## Troubleshooting
| Symptom | What to check |
| --- | --- |
| "No BBIO1 reply" | Wrong port, another program holds it, or the device is not a v3/v4. Replug and retry. |
| Nothing ACKs | SDA/SCL swapped, no common ground, target not powered, or no pull-ups (VPU not wired). |
| Every address ACKs | SDA is stuck low or shorted. Check wiring and that both lines idle high. |
| JEDEC ID is FF FF FF | MISO/MOSI swapped, CS not wired, chip not powered, or the host board is holding the bus. |
| Verify failed on write | Block protection, WP# held low, or a poor clip contact. Lower the SPI clock. |
| "Connection lost" | The adapter was unplugged or another tool took the port. Plug in and connect again. |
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
    title: 'USBTMC Instrument Control: SCPI over WebUSB',
    summary: 'A bench control app for scopes, multimeters, power supplies and generators over USB: SCPI console and command tree, waveform capture, meter logging with limits, supply control and scripts, with step-by-step how-tos.',
    tags: ['USBTMC', 'SCPI', 'Oscilloscope', 'DMM', 'Power Supply', 'Instrument', 'WebUSB', 'USB488', 'IEEE 488.2'],
    readTime: '9 min read',
    content: `
# USBTMC Instrument Control

**USBTMC Instrument** (model plate BENCH-TMC) is a bench control app in the browser. It does the job of the vendor "connectivity" and remote front panel programs: it shows what is connected, gives you a SCPI console with a command palette, a scope screen with channel and timebase readouts, a meter and supply page with logging, scripts and a transfer log. It talks **SCPI** text commands over the **USB Test & Measurement Class** (USBTMC, class FE, subclass 03).

---

## What you need

- An oscilloscope, multimeter, power supply or signal generator with a **USB device port** that speaks USBTMC.
- A Chromium browser (Chrome or Edge) over HTTPS or localhost. Firefox and Safari have no WebUSB.
- **Windows:** the instrument must use the **WinUSB** driver. A USBTMC device bound to the NI-VISA or Keysight driver cannot be opened by a browser; swap the driver with a tool such as Zadig (swap it back to use VISA software again).
- **Linux:** your user needs permission on the USB device (a udev rule), and the kernel \`usbtmc\` driver may need to be unbound.
- No instrument? Press **Sample device**. You get an invented oscilloscope, multimeter or power supply with canned replies, computed traces and a yellow "Simulated data" notice. Controls that would talk to hardware are disabled.

---

## How to connect

1. Plug the instrument in, switch it on and open the tool. The lamp reads NO INSTRUMENT.

![Before connecting: the empty state says what to plug in](/wiki/shots/usbtmc-start.png)

2. Press **Connect instrument** and pick the device in the browser's list. The tool reads \`*IDN?\`, fills the identity card (maker, model, serial, firmware) and opens the Scope page for a scope or the DMM / PSU page for a meter or supply. The lamp reads CONNECTED. (This step needs real hardware, so it has no screenshot.)

3. To look around without hardware, press **Sample device** instead. Pick Oscilloscope, Multimeter or Power supply in the title strip.

![Sample oscilloscope: identity card, status-byte lamps, command tree, console and error queue](/wiki/shots/usbtmc-sample.png)

---

## How to send SCPI commands

1. Find a command in the tree on the left. It lists the common commands for the detected class and brand. Type in **Filter commands** to narrow it.

![Filtering the command tree for trigger commands](/wiki/shots/usbtmc-filter.png)

2. Click a **query** (it has a \`?\`) to run it at once. A command that changes something is only placed on the **SCPI>** line: edit the value, then press **Send** or Enter. **Tab** completes what you typed (press it again for the next match) and Up / Down recall earlier commands.

![Queries and replies in the console transcript](/wiki/shots/usbtmc-query.png)

3. Settings have no reply. On a sample instrument the console says they were not sent.

![A setting on the sample instrument is logged but not sent](/wiki/shots/usbtmc-set.png)

4. Tick **drain SYST:ERR? after each command**, or press **Read errors**, to move the instrument's error queue into the Error queue list. The ERR lamp counts them. **STB?** reads the status byte and lights EAV, MAV, ESB and RQS.

The console also asks for confirmation before it sends a command that switches a source output on.

---

## How to capture a scope waveform

1. Open **Scope**. Tick the channels you want in the panel on the right.

![Scope page: channel and timebase readouts, graticule, measurements](/wiki/shots/usbtmc-scope.png)

2. Press **Fetch waveform**. The tool reads each ticked channel, draws it and lists Vpp, min, max, mean, RMS, frequency and sample rate. It then reads each channel's V/div and offset and the timebase. The graticule picks its own V/div so all traces fit; the readout strip shows the instrument's settings.

![One channel fetched](/wiki/shots/usbtmc-scope-fetch.png)

3. **Screenshot** copies the instrument's own screen; **Screen** / **Trace** switches between that image and the graticule. **CSV** saves one file per channel and **Image** saves the screen.

![The screen view, here with the sample screen image](/wiki/shots/usbtmc-scope-screen.png)

**Run**, **Stop**, **Single** and **Auto** send the matching command for the detected brand.

---

## How to log a multimeter

1. Open **DMM / PSU** and pick a function key (DCV, ACV, DCI, ACI, two or four wire ohms, FREQ, CAP, TEMP), or type your own query such as \`READ?\`.

![Large reading, statistics, trend and reading table](/wiki/shots/usbtmc-meter.png)

2. Set the interval (50 ms or more; the instrument's own measurement time may be longer) and press **Start logging**. **Stop** ends it.

3. Type a **Low** and **High** limit to get PASS / FAIL, a count of readings outside the limits, limit lines on the trend and red rows in the table.

![Limits set: the reading is judged and the trend shows the limit lines](/wiki/shots/usbtmc-limits.png)

4. Press **CSV** to save \`time_iso,elapsed_s,value\`. The last 10000 readings are kept.

---

## How to set a power supply

1. Connect a supply. The DMM / PSU page gains a supply strip and the logger query is preset to read its voltage.

![Supply strip: channel, setpoints, output keys and read-back](/wiki/shots/usbtmc-supply.png)

Steps 2 to 4 need a real supply: with the sample supply the keys in the strip above are disabled.

2. Enter **Channel**, **Set V** and **Limit A**, then press **Apply** and confirm. If the output is already on, the change takes effect immediately.
3. Press **Output on** and confirm. The supply puts out whatever setpoint it has stored, so apply first. **Output off** needs no confirmation.
4. Press **Read back** to show the measured output voltage and current.

---

## How to run a script

1. Open **Script**. Write one command per line; \`wait 500\` pauses 500 ms and lines starting with \`#\` are comments.

![The script editor with the starting script](/wiki/shots/usbtmc-script-open.png)

2. Press **Run script**. Replies appear beside the editor. It stops at the first command that fails (a timeout, for example).

![A script and its replies](/wiki/shots/usbtmc-script.png)

---

## How to review the transfer log

1. Open **Transfer log** for every command, reply and error with its time, length and reply time in milliseconds.
2. Press **Save .txt** to keep it. The newest 500 entries are held; replies longer than 2000 characters are shortened.

![Transfer log table](/wiki/shots/usbtmc-log.png)

On a narrow window the panes stack.

![The tool at phone width](/wiki/shots/usbtmc-narrow.png)

---

## Panels and controls

| Control | Purpose |
| :--- | :--- |
| **Connect instrument / Disconnect** | Open or release the device. Disconnecting hands control back to the front panel when the instrument supports it. |
| **Sample device** | Load an invented instrument. **Exit sample** leaves it. |
| **STB lamps and STB?** | USB488 READ_STATUS_BYTE: EAV (error queued), MAV (reply waiting), ESB, RQS. |
| **ERR lamp** | Number of errors read from the queue. |
| **Abort / clear** | Abort a stuck bulk transfer and clear the instrument's USBTMC buffers. |
| **Trigger, Blink, Local** | USB488 trigger, indicator pulse and return to front panel. Shown only when the instrument reports the capability. |
| **Timeout** | Per operation, default 5000 ms, minimum 100. Raise it for slow measurements. Waveforms and screenshots get at least 30 s. |

---

## Limits

- USB only. A browser has no raw network sockets, so LAN SCPI, VXI-11, HiSLIP, GPIB adapters and VISA resource strings are not possible.
- Waveform and screenshot commands are written for Rigol, Keysight / Agilent, Siglent and Tektronix, with a generic Keysight-style fallback. Other models may not answer. Tektronix screenshots are not fetched.
- Waveforms are the displayed record, not deep memory.
- Service requests on the interrupt endpoint are not watched; read the status byte with **STB?**.
- No function generator panel, FFT or arbitrary waveform upload. Use the console for generator settings.
- Serial (CDC) instruments are not handled here; use the serial terminal.

---

## Troubleshooting

| Symptom | Try |
| :--- | :--- |
| The instrument is not in the browser's list | Check the cable and that the USB port is set to USBTMC in the instrument's menu. On Windows install WinUSB. |
| "Access denied" or "unable to claim interface" | Close VISA software, or fix the Linux udev rule. |
| A query times out | The command may be wrong for this model. The tool aborts the transfer by itself; if the next command still fails, press **Abort / clear**, then reconnect. |
| The lamp reads UNPLUGGED | The cable came out or the instrument turned off. Connect again. |
| Empty error queue but the command did nothing | Read \`*ESR?\` and check the channel number in the command. |

---

## How it works

Each message has a 12-byte header: DEV_DEP_MSG_OUT carries a command, REQUEST_DEV_DEP_MSG_IN asks for a reply, and long replies arrive in fragments until the end-of-message flag. Source: [\`usbtmcDriver.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/usbtmcDriver.js), [\`scpiTools.js\`](https://github.com/olosnoks/usb-tool/blob/main/src/utils/scpiTools.js), [\`UsbTmcWorkbench.jsx\`](https://github.com/olosnoks/usb-tool/blob/main/src/components/tools/UsbTmcWorkbench.jsx). References: USBTMC 1.0, USBTMC-USB488 1.0, SCPI 1999 and IEEE 488.2.
`
  }
];
