export default {
  id: 'elrs-crsf',
  toolId: 'elrs-crsf',
  category: 'rf',
  title: 'ExpressLRS / CRSF Tool: link telemetry and device configurator',
  summary: 'Step by step: watch CRSF link quality, RSSI, channels, battery, GPS and attitude from an ExpressLRS or Crossfire serial link, set warnings, save a CSV, browse device parameters and inspect raw frames.',
  tags: ['ExpressLRS', 'ELRS', 'CRSF', 'Crossfire', 'TBS', 'RC link', 'LQ', 'RSSI', 'TX module', 'telemetry', 'parameters', 'CSV', 'UART'],
  readTime: '8 min read',
  content: `
# ExpressLRS / CRSF Tool

This tool stands in for a radio handset's telemetry screen and its device configuration menu. It speaks CRSF, the serial protocol used by ExpressLRS (ELRS) and Crossfire TX modules, receivers and many flight controllers. Everything runs in your browser, and nothing is sent unless you press a button.

## What you need

- A device with a CRSF serial line: a TX module, a receiver or a flight controller's CRSF UART.
- A 3.3 V USB-UART adapter. Wire adapter RX to device TX, adapter TX to device RX, and share GND. A 5 V adapter can damage a 3.3 V line.
- Desktop Chrome, Edge or Opera (Web Serial). Firefox and Safari do not provide it.
- No hardware? Press **Sample device**. It loads made-up data, shows a "Simulated data" notice, sets the lamp to SAMPLE and disables everything that would transmit. The screenshots below use it.

## Connect

1. Open the tool. The lamp reads NOT CONNECTED.

![The empty tool before a port is opened](/wiki/shots/elrs-crsf-start.png)

2. Pick the **Baud** rate (420000 is the ELRS default) and press **Connect port**, then choose the adapter in the browser's list. The port is shared with the rest of the app. The lamp reads "Listening" until the first valid frame, then "Connected". Press **Sample device** instead to try the screen without hardware.

![Telemetry screen filled by the sample device](/wiki/shots/elrs-crsf-telemetry.png)

## Watch the link

1. Read the dials: uplink LQ, uplink RSSI of the antenna in use, and downlink LQ. The amber dot marks your warning level. Below them are SNR, TX power and the lowest or highest values seen.
2. The **Channel monitor** shows 16 channels around the 1500 us centre. **Link trend** plots the last 120 link frames.
3. **Aircraft** shows the artificial horizon, flight mode, battery, GPS position, altitude and speed. A dash means that frame type has not arrived.

## Set warnings

1. In the **Alarms** row, set the LQ, RSSI and per-cell voltage limits. A crossed limit shows a red banner, turns the value red and sets the lamp to "Link alarm".

![A cell voltage warning after raising the limit to 3.9 V](/wiki/shots/elrs-crsf-alarms.png)

2. **Cells** is estimated from the highest pack voltage seen. Set it yourself if you connect a partly discharged pack, which can be counted one cell short.
3. On a live port, if link statistics stop for more than 2 seconds the banner and lamp say "Telemetry lost". Warnings are on screen only; there is no sound.

## Record a session

1. Press **Reset min/max** before the run you care about.

![Minimum and maximum values cleared to dashes](/wiki/shots/elrs-crsf-record.png)

2. Press **Telemetry CSV** to save the history: at most one row every half second, taken when link statistics arrive, up to the last 7200 rows. Each row holds the link values plus the latest battery, GPS and flight mode. Reconnecting the port starts a new history, so save first.

## Browse device parameters

1. Choose the **Host sync** byte: 0xEE for a TX module (default), 0xC8 for a flight controller, 0xEC for a receiver.
2. Press **Ping devices** (or **Ping** above the device list). Each device that answers is listed with its name, address and parameter count.

![Device list and the TX module's parameter tree](/wiki/shots/elrs-crsf-devices.png)

3. Select a device and press **Read all parameters**. Each request times out after about 800 ms and is retried twice. **Stop** ends after the current parameter.

![The receiver selected, with its own parameters](/wiki/shots/elrs-crsf-receiver.png)

4. Click a folder name to open or close it. Tick **show hidden** to include hidden entries. Press **Save JSON** to keep a record of the values before you change anything.

![Hidden parameters shown inside their folder](/wiki/shots/elrs-crsf-hidden.png)

### Change a value

1. Edit the value, then press **WRITE** (or **RUN** for a command).
2. Read the confirmation. It names the value, the parameter and the device address.
3. After you accept, the tool sends the write and reads the parameter back. The field shows what the device reports.

Writes change the device's configuration and can change how the link behaves. Note the old value first. These buttons are disabled in sample mode and when the port is closed.

## Inspect raw frames

1. Open **Raw frames**. Every frame that passed the CRC check is listed, newest first. TX rows are frames this tool sent.

![The frame list](/wiki/shots/elrs-crsf-frames.png)

2. Select a frame to see its sync, length, type, addresses, payload, CRC and decoded values.

![Fields of a selected flight mode frame](/wiki/shots/elrs-crsf-frame-detail.png)

3. Filter by **Type**, or untick **hide RC channel frames**. **Download .txt** saves every kept frame (not only the filtered ones) and **Clear** empties the list.

![The list filtered to link statistics](/wiki/shots/elrs-crsf-filter.png)

In a narrow window the panes stack.

![The telemetry screen at phone width](/wiki/shots/elrs-crsf-narrow.png)

## Reference

| Frame | Type | Shown as |
| --- | --- | --- |
| GPS | 0x02 | position, speed, heading, altitude, satellites |
| Battery | 0x08 | voltage, current, used mAh, percent left |
| Link statistics | 0x14 | RSSI, LQ, SNR, antenna, RF mode, TX power |
| RC channels | 0x16 | 16 channels in microseconds |
| Attitude | 0x1E | pitch, roll, yaw |
| Flight mode | 0x21 | text |
| Device info, parameter entry | 0x29, 0x2B | configurator |

Parameter types decoded: UINT8 to INT32, FLOAT, TEXT SELECT, STRING, FOLDER, INFO and COMMAND. 64-bit integers show raw bytes. Frames are sync, length, type, payload and CRC-8 (polynomial 0xD5 over type and payload).

## Limits

- No firmware flashing, binding wizard or Lua scripts. The tool does not generate RC channel data.
- A plain USB-UART cannot transmit on a single-wire half-duplex line, so on those you only receive.
- Not every adapter supports 400000 or 420000 baud.
- RF mode is shown as the index the device sends, not as a packet rate.
- The frame list keeps the last 300 non-RC frames and the newest 60 RC frames.
- Commands are started only; a command that asks for a second confirmation step is not followed through.

## Troubleshooting

- **No frames:** check baud rate, shared GND, RX/TX not swapped and the logic level.
- **Bad CRC count climbing, nothing decoded:** the baud rate is almost always wrong. Try 420000 and 400000.
- **No answer to a ping:** try each Host sync option, and check the adapter's TX is wired.
- **A parameter times out:** wait for the device to finish booting, then press **Re-read**.
- **Write rejected:** the value is empty, outside the device's range, or the parameter is read-only.
`,
};
