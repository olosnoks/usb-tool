export default {
  id: 'bt-hci-log',
  toolId: 'bt-hci-log',
  category: 'analysis',
  title: 'Bluetooth HCI Log Viewer — analyse btsnoop and pcap captures',
  summary: 'An offline protocol analyser for your own Android btsnoop_hci.log, pcap and pcapng files: packet list, layer tree, hex pane, display filter, connection and device summary and a GATT view. Link keys and pairing secrets stay masked.',
  tags: ['Bluetooth', 'HCI', 'btsnoop', 'btsnoop_hci.log', 'BLE', 'GATT', 'ATT', 'L2CAP', 'SMP', 'pcap', 'pcapng', 'display filter', 'HCI snoop', 'Android bug report'],
  readTime: '9 min read',
  content: `
# Bluetooth HCI Log Viewer

The **Bluetooth HCI Log Viewer** opens a log of the traffic between a computer or phone and its Bluetooth controller, and lays it out the way a Bluetooth protocol analyser's capture view does. It is a viewer for files you already have. It uses no Bluetooth hardware, captures nothing over the air, and uploads nothing.

## What you need

- A browser. No driver, adapter or permission is needed.
- A capture of your own device, in one of these formats:

| Format | Notes |
|---|---|
| **btsnoop v1** (Android \`btsnoop_hci.log\`) | Datalink 1002 (H4) or 1001 (H1). H1 has no packet indicator, so data records without the command/event flag are assumed to be ACL. |
| **pcap** | Link type 201 only (H4 with pseudo-header). |
| **pcapng** | Interfaces with link type 201. Packets from other interfaces are skipped and counted in the warnings. |

To get a log from Android, enable Developer options, turn on **Bluetooth HCI snoop log**, reproduce the problem, then collect \`btsnoop_hci.log\`. Depending on the Android version it is included in a bug report or needs root to read.

Without a file, **Load example** opens an invented session (documentation addresses, made-up keys). The lamp then reads **SAMPLE** and a banner says the data is simulated.

## How to open a capture

1. Open the tool. The lamp reads **No capture**.

![Empty viewer with Open capture file and Load example](/wiki/shots/bt-hci-log-start.png)

2. Press **Open capture file**, or drop the file onto the window. To try it first, press **Load example**. The packet list fills, the left rail summarises connections and devices, and the status bar counts packets by kind.

![Example capture loaded](/wiki/shots/bt-hci-log-loaded.png)

3. If the file cannot be read, the lamp turns red and the message says why.

![A text file is refused with an explanation](/wiki/shots/bt-hci-log-bad-file.png)

## How to inspect a packet

1. Click a row, or move with the up and down arrow keys. **TX** with a right arrow is host to controller; **RX** with a left arrow is controller to host. The row colour is the highest protocol layer.
2. Below the list, the layer tree shows the decoded packet. Lower layers start folded; use the arrows to open them. Click a layer name to highlight its bytes in the hex pane.

![A Read Response with its ATT bytes highlighted](/wiki/shots/bt-hci-log-packet.png)

3. When an L2CAP message was split over several ACL packets, it is decoded on the packet that completes it. Use **Packet** and **Reassembled** above the hex pane to switch between the raw bytes and the whole payload.

![Reassembled payload of a two-fragment discovery response](/wiki/shots/bt-hci-log-reassembled.png)

## How to use the display filter

1. Type an expression in **Filter**. The box turns green when it applies. The quick buttons (ATT, SMP, Advertising, Notifications, ATT errors) fill in common ones, and the type buttons (Commands, Events, ACL, SCO, ISO) combine with the expression.

![Filter for ATT packets received from the controller](/wiki/shots/bt-hci-log-filter.png)

2. A mistake turns the box red and says what and where. The list is left unfiltered until it is fixed.

![A single equals sign is reported with its position](/wiki/shots/bt-hci-log-filter-error.png)

| Write | Matches |
|---|---|
| \`cmd\`, \`evt\`, \`acl\`, \`sco\`, \`iso\` | HCI packet type |
| \`l2cap\`, \`att\`, \`smp\`, \`sig\`, \`adv\` | Protocol layer or advertising report |
| \`tx\`, \`rx\`, \`dir == rx\` | Direction |
| \`secret\` | Packets that carry masked key material |
| \`handle == 0x40\`, \`conn == 0\` | Connection handle, or connection number (handles get reused) |
| \`cid == 4\`, \`att.opcode == 0x1b\`, \`att.handle == 12\` | L2CAP channel, ATT opcode, ATT handle (these are read as hex) |
| \`hci.opcode == 0x200d\`, \`hci.event == 0x3e\` | HCI command opcode, event code |
| \`no > 100\`, \`time < 2.5\`, \`len >= 27\` | Packet number, seconds from the start, length in bytes |
| \`addr == 00:00:5E:00:53:01\`, \`addr contains 53:01\` | A device address |
| \`"pairing failed"\` or a bare word | Text in the summary or decoded fields |

Join terms with \`&&\`, \`||\`, \`!\` (or \`and\`, \`or\`, \`not\`) and parentheses. Two terms side by side mean "and".

## How to find devices and follow a connection

1. Open **Devices**. Each address seen in an advertising report or connection has its name, address type, advert count, RSSI range, manufacturer and advertised services. Click a row to list only the packets that mention it.

![Device summary table](/wiki/shots/bt-hci-log-devices.png)

2. Press **Advertising** and select a report to see its AD structures, including extended advertising reports.

![An extended advertising report decoded](/wiki/shots/bt-hci-log-advert.png)

3. Open **Connections** for transport, handle, role, peer, packet range, latest connection interval, whether encryption was enabled and why the link ended. **Follow packets** filters to one connection; clicking the row opens its GATT view.

![Connections table](/wiki/shots/bt-hci-log-connections.png)

4. The left rail does the same in one click: press a connection or device to filter, press it again to clear. The rail is hidden in a narrow window; the tabs still work.

![Packet list following the first connection](/wiki/shots/bt-hci-log-follow.png)

## How to read the GATT database

1. Open **GATT** and choose the connection. Services, characteristics and their properties are rebuilt from the discovery responses in the log, with a table of reads, writes, notifications, indications and errors per handle.

![GATT services and per-handle access](/wiki/shots/bt-hci-log-gatt.png)

2. Click a handle to list every value with its direction. Click a packet number to jump to that packet.

![Every heart rate notification for one handle](/wiki/shots/bt-hci-log-gatt-values.png)

## Link keys and pairing secrets

A snoop log can contain the keys that protect your devices. The viewer masks them: BR/EDR link keys, PIN codes and passkeys, long term keys, identity resolving keys, signing keys, pairing confirm, random and DHKey values, out-of-band data and controller random numbers.

1. A lock in the Info column marks a packet with masked bytes. In the tree they read "masked"; in the hex pane they read as dots.

![A long term key shown masked](/wiki/shots/bt-hci-log-keys.png)

2. **Reveal keys** shows the bytes of the selected packet only. It switches off when you select another packet. (The key in this picture is the invented one from the example.)

![The same packet after Reveal keys](/wiki/shots/bt-hci-log-keys-revealed.png)

Masked bytes are never written to the Session Log, the CSV or the btsnoop export, and the filter cannot search them. Your original file still contains them, so treat it as a secret and do not post it publicly.

## How to export

1. Filter to the packets you want. **CSV** writes number, time, UTC, direction, type, handle, connection, channel, ATT opcode and summary for every matching packet. **btsnoop** writes the same packets as a capture file with key bytes replaced by zeros.

![Export buttons with a filter applied](/wiki/shots/bt-hci-log-export.png)

Keep whole connections in a btsnoop export. If you drop fragments or discovery packets, the next viewer cannot reassemble or name what is left.

## Panels and controls

| Area | What it holds |
|---|---|
| Status lamp | No capture, Capture loaded, SAMPLE, or Cannot read file |
| Filter bar | Display filter, type and quick buttons, CSV and btsnoop export |
| Left rail | Connections and devices; click to filter |
| Packets | List, layer tree and hex pane, with draggable dividers. The list shows 400 matches at a time; **Show more** adds the next 400 |
| GATT, Connections, Devices, Warnings | Summaries of the whole file, unaffected by the filter |
| Status bar | Format, link type, packet counts and the source file |

## Limits

- **Encryption**: an HCI log normally shows data after the controller has decrypted it. If payloads look random, the application encrypted them itself or the capture came from a tool that records over the air.
- **Headers only**: periodic advertising, ISO payloads, SCO audio and L2CAP channels other than ATT, SMP and signalling. BR/EDR profiles such as SDP, RFCOMM and AVDTP are not decoded.
- **Names**: the lists of opcodes, companies and UUIDs are short. Unknown values are shown as numbers.
- **GATT**: only what was discovered during the log is known. If both ends act as GATT servers on one link, their handles share one table. Attribute values, including anything an app sends as a password, are shown as sent.
- **Secrets**: vendor-specific commands are not understood and are not masked.
- **Time**: relative times are exact; wall-clock time depends on the logger's clock and the btsnoop epoch.
- **Size**: the whole file is parsed in memory, so very large logs take a while.
- **No live capture**: the tool only reads files you open.

## Troubleshooting

- **"Unsupported btsnoop datalink"**: the log uses something other than H4 or H1, for example the Linux Monitor format. Export it as H4.
- **Few or no services**: the log started after discovery finished. Forget the device, reconnect while logging, and look for Read By Group Type requests.
- **Fragment warnings**: the file is probably cut short, for example a partial bug-report copy. Check the **Warnings** tab.
- **No peer name or address on a connection**: the log started after the connection was made.
- **Nothing listed after filtering**: clear the filter with the cross, and set the type buttons back to **All**.
`,
};
