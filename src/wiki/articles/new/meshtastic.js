export default {
  id: 'meshtastic',
  toolId: 'meshtastic',
  category: 'rf',
  title: 'Meshtastic Client — nodes, messages, map, channels and packets over USB serial',
  summary: 'A mesh radio client for a Meshtastic device on USB: node list with SNR, hops, battery and distance, message threads per channel and per node, a tile-free node map, channel and config summary, packet log, and a sample mesh to explore without a radio. Configuration is read-only.',
  tags: ['Meshtastic', 'LoRa', 'Mesh', 'Protobuf', 'Serial API', 'Node Map', 'Mesh Chat', 'Telemetry', 'Packet Log', 'Channel PSK'],
  readTime: '8 min read',
  content: `
# Meshtastic Client

The **Meshtastic Client** (plate MESH-NODE) stands in for a mesh radio client app. It talks to a Meshtastic radio over USB serial using the same binary API the official apps use: it reads the node database, channels and configuration, then keeps showing live nodes, messages, telemetry and packets. It can send text messages. It does not change the radio's configuration.

Everything runs in the browser. The one network request the tool makes is for map tiles, and only if you choose the **Map** mode of the map view.

## What you need

- A desktop **Chromium browser** (Chrome, Edge or Opera). Firefox and Safari have no Web Serial.
- A radio already running **Meshtastic firmware**, connected by a USB data cable. This tool does not flash firmware.
- The USB-serial driver your board needs (CP210x or CH34x boards on some systems).
- The shared serial port at **115200 baud**. If the port is set to another speed, the tool warns you.

## Look around without a radio

1. Open the tool. The lamp reads NOT CONNECTED.

![The empty client with Connect and Sample device](/wiki/shots/meshtastic-start.png)

2. Press **Sample device**. A sample mesh loads, a banner says the data is simulated and the lamp reads SAMPLE. Names, messages and readings are invented and the positions are in the open ocean. Connect and Send are disabled. **Exit sample** removes it all.

![The sample mesh in the node list](/wiki/shots/meshtastic-sample.png)

## Connect and read a radio

1. Close any other Meshtastic app that holds the port, then plug the radio in.

![The client before connecting](/wiki/shots/meshtastic-start.png)

2. Press **Connect & sync** and pick the port. The lamp turns to SYNCING and then READY. The pictures below use the sample mesh; a real radio fills the same panes. If nothing answers for 15 seconds, the tool says so.

![The strip under the title shows your node, firmware, region and preset](/wiki/shots/meshtastic-sample.png)

3. **Re-sync config** repeats the read. Messages, packets and the device log are kept when the same radio answers, and messages and packets are dropped if a different radio answers. **Disconnect** closes the port and leaves the data on screen.

## Find a node

1. On **Nodes**, click a row. The details pane shows hardware, role, last heard, hops, SNR, battery, position, altitude and the distance and bearing from your node.

![Node details for the selected node](/wiki/shots/meshtastic-node.png)

2. Type in the filter to match name, ID, hardware or role. Click a column heading (Name, Heard, SNR, Hops, Battery, Distance) to sort. Nodes with no value sort last. **Export nodes (JSON)** saves the whole list.

![The list filtered to one hardware type and sorted by SNR](/wiki/shots/meshtastic-filter.png)

## Read and send messages

1. Open **Messages**. There is one thread per enabled channel (#) and one per node you have exchanged direct messages with (@). Badges count unread messages.

![Threads and the primary channel](/wiki/shots/meshtastic-messages.png)

2. Click a thread, or press **Message** in a node's details, or pick a recipient under **Send to**. Type and press Enter (Shift+Enter makes a new line). Send is enabled only when a real radio is synced. Each thread keeps its own unsent draft.

![A direct message thread](/wiki/shots/meshtastic-direct.png)

A sent message shows **sent**, then **acked** when the mesh returns a routing acknowledgement, or **failed** with the reason. For a direct message, an acknowledgement that came only from your own radio is marked as relayed, not confirmed by the recipient. A broadcast may stay **sent** even though it went out. The counter shows bytes against the 233-byte limit of one mesh packet; very long text is likely to be rejected by the radio.

## See where nodes are

1. Click a node, then press **Show on map** or open **Map**.

![Show on map in the node details](/wiki/shots/meshtastic-node.png)

2. Your node is marked "you", each other node shows its distance, and a dashed line joins you to the selected node. North is up and the scale bar gives the grid size. This is the **Plot** mode, the default: it is drawn only from positions the radio reported, with no coastlines or streets and no network requests.

![Node positions with distance and bearing to the selected node](/wiki/shots/meshtastic-map.png)

3. For streets and coastlines, press **Map** above the plot. It shows the same positions as dots on an OpenStreetMap map that you can pan and zoom; hover a dot for the node's name. It loads map tiles from OpenStreetMap, so the area you view is sent to that server. Press **Plot** to go back. With the sample mesh, Map is disabled. The picture shows the two mode buttons on the plot, not the tile map.

![The Plot and Map mode buttons above the node plot](/wiki/shots/meshtastic-map.png)

## Check channels, telemetry and settings

1. **Channels** lists each slot's name, role, uplink and downlink flags, position precision and a **masked** key. Only the key length is read. A 1-byte key is one of the preset keys and is not private.

![Channel list with masked keys](/wiki/shots/meshtastic-channels.png)

2. **Telemetry** lists battery, voltage, channel utilisation, transmit air time and uptime for nodes that reported them.

![Device telemetry](/wiki/shots/meshtastic-telemetry.png)

3. **Config** summarises the device, position, power, network, display, LoRa, Bluetooth, MQTT and telemetry sections the radio sends. **Raw JSON** shows the same data as text. Wi-Fi and MQTT passwords and the Bluetooth PIN read [redacted]. Security and key sections are not decoded.

![Read-only config summary](/wiki/shots/meshtastic-config.png)

## Troubleshoot traffic

1. Open **Packets** to see each mesh packet the radio passed to USB: time, sender, recipient, port, channel, SNR, RSSI, hops and size. Filter by port. **Export CSV** saves the log without message text or keys; it does include positions.

![Packet log](/wiki/shots/meshtastic-packets.png)

2. Open **Device log** for the firmware's console text and log records. It is shown as the radio prints it, so check it before sharing a picture of it.

![Device log](/wiki/shots/meshtastic-log.png)

In a narrow window the views move above the content and panes stack.

![The messages view in a narrow window](/wiki/shots/meshtastic-narrow.png)

## How it talks to the radio

Frames are the bytes 0x94 0xC3, a 16-bit big-endian length and a protobuf payload; other bytes are treated as console text. The tool sends a random want_config_id and marks the session ready when the radio echoes it. While ready it sends a heartbeat about once a minute. Field numbers come from the meshtastic/protobufs definitions, and fields this tool does not describe are skipped.

## Limits

- **Configuration is read-only.** No changes to settings, channels, owner, position or keys.
- **Text is the only thing you can send.** No position, telemetry, traceroute or admin requests.
- **Encrypted packets stay encrypted** unless the radio decrypts them itself.
- **USB only.** No Bluetooth or Wi-Fi connection.
- **Map mode needs internet** and tells OpenStreetMap which area you are viewing, which is normally where your nodes are. Plot mode needs neither.
- History lasts for this session: up to 500 messages and 1000 packets, lost when the tool is closed. There is no store-and-forward retrieval.
- The app's shared serial console sees the same bytes as this tool, including data this tool masks. Be careful when sharing a raw serial capture.
- Parsing is covered by unit tests with known bytes and the sample mesh. Check behaviour on your own radio.

## Troubleshooting

- **Stuck on SYNCING.** Check the baud rate is 115200, the serial API is enabled on the radio, and no other app holds the port. Look at the Device log.
- **"Undecodable frame" entries.** The firmware sent something newer than this tool's field list.
- **No map points.** A node needs a reported position; a 0,0 position counts as none.
- **Map mode is grey or blank.** The tiles could not be downloaded. Use Plot.
- **Distances are blank.** Your own node has no position.
- **Send is greyed out.** The line under the message box says why.
- **"Another board became active".** The synced radio belongs to a different serial board tab. Sync again on the board you want.
`,
};
