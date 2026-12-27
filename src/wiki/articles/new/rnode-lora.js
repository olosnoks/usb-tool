export default {
  id: 'rnode-lora',
  toolId: 'rnode-lora',
  category: 'rf',
  title: 'RNode & LoRa: configure a LoRa modem, watch what it receives, and work out a link',
  summary: 'Step-by-step guide to the RNODE-CTL panel: connect an RNode over serial, read its identity and EEPROM, set frequency, bandwidth, SF, CR and TX power, read the packet log with hex, export a Reticulum config block, and use the offline LoRa time-on-air and link-budget calculator.',
  tags: ['RNode', 'Reticulum', 'LoRa', 'KISS', 'SX1276', 'time on air', 'Semtech AN1200.13', 'duty cycle', 'EU868', 'RSSI', 'SNR', 'link budget', 'packet log', 'hex'],
  readTime: '9 min read',
  content: `
# RNode & LoRa

**RNode & LoRa** (plate **RNODE-CTL**) stands in for a LoRa modem configuration utility such as the command-line tools that ship with Reticulum: a device card, radio settings with computed link figures, live signal readouts and a received-packet log. A second view is an offline LoRa calculator.

## What you need

- A Chromium-based browser (Chrome, Edge, Opera) with Web Serial. Firefox and Safari do not have it.
- An RNode running RNode firmware (for example a LilyGO T-Beam, Heltec or RAK4631 flashed with it).
- A USB data cable, plus the board's USB-serial driver if your system needs one (CP210x or CH34x).
- RNode firmware runs at **115200 baud**.
- No Reticulum install is needed. The calculator needs no hardware at all.

**Radio law:** legal limits on frequency, TX power and duty cycle depend on your region. Check yours before switching a radio on.

## How to look around without hardware

1. Open the tool. The lamp reads **No port** and the packet list is empty.

![The tool before anything is connected](/wiki/shots/rnode-lora-start.png)

2. Press **Load sample**. The lamp reads **SAMPLE**, a simulated-data banner appears and every panel fills with invented values. Hardware commands are disabled. Press **Exit sample** to leave.

![The sample device filling the panels](/wiki/shots/rnode-lora-sample.png)

## How to connect and configure a modem

The screenshots use the sample device. With a real modem the lamp and buttons differ as described.

1. Plug in the RNode and press **Connect serial port**, then pick the port. If the lamp reads **Wrong baud**, press **Set 115200 baud**, disconnect and reconnect.

![The Connect serial port button in the idle state](/wiki/shots/rnode-lora-start.png)

2. Press **Identify modem**. The device card fills in and the lamp reads **RNode linked**. Press **Read EEPROM** to add the model and hardware revision. The sample card shows the finished result.

![Device card with model, firmware, revision and EEPROM state](/wiki/shots/rnode-lora-sample.png)

3. In **Radio settings** choose frequency, bandwidth, spreading factor, coding rate and TX power. **Computed link** updates as you type: bit rate, time on air for the payload size you enter, estimated sensitivity, path loss, free-space range and messages per hour.

![Radio settings changed to SF10 and 10 dBm](/wiki/shots/rnode-lora-settings.png)

4. Press **Apply to device** (in the title strip once the modem is linked). Out-of-range or blank values are refused before anything is sent. **Last applied by this tool** records what was sent; **Echoed by device** shows what the modem sent back. A **Not applied** tag means the form differs from the last thing sent.

![A blank TX power is refused](/wiki/shots/rnode-lora-invalid.png)

5. Press **Radio on**. The card shows the radio state when the modem reports it. **Radio off** switches it off again.

![Device card showing the radio state](/wiki/shots/rnode-lora-sample.png)

## How to watch received packets

1. With the radio on and the settings matching the network you are listening to, packets appear under **Packets**, newest first, with time, length, RSSI and SNR. Press **Poll channel stats** for channel load, airtime and noise floor.

![Live readouts, trends and the packet list](/wiki/shots/rnode-lora-sample.png)

2. Click a row to see its bytes as offset, hex and ASCII. **Export CSV** saves every held packet; **Clear** empties the list. The last 500 packets are held.

![Hex view of a selected packet](/wiki/shots/rnode-lora-packet.png)

3. Open **Protocol log** to see every frame the tool sent, as hex, and each decoded reply. Use it when the modem does not respond. Packet payloads are not written to the app's Session Log, only their length.

![The protocol log](/wiki/shots/rnode-lora-log.png)

## How to check the EEPROM

1. Press **Read EEPROM** and open the **EEPROM** tab. It decodes product, model, hardware revision, serial and made fields, the MD5 checksum, and the stored radio configuration. **Copy stored config to form** fills the form only; nothing is sent.

![Decoded EEPROM with checksum and stored radio config](/wiki/shots/rnode-lora-eeprom.png)

## How to make a Reticulum config block

1. Set the radio fields the way you want the interface to run.

![Radio settings ready to export](/wiki/shots/rnode-lora-settings.png)

2. Open **Reticulum config** and press **Copy block**. Paste it under \`[interfaces]\` in your Reticulum config file and change the \`port\` line to your serial port.

![Generated RNodeInterface block](/wiki/shots/rnode-lora-config.png)

## How to plan a link with the calculator

1. Open **LoRa calculator**. **Use modem settings** copies the modem form and payload size across.

![The LoRa calculator](/wiki/shots/rnode-lora-calc.png)

2. Set payload, spreading factor and antenna, cable, fade-margin and duty-cycle values. Compare spreading factors in **Time on air by spreading factor**.

![SF12 with a 51 byte payload](/wiki/shots/rnode-lora-calc-long-range.png)

The panels stack in a narrow window:

![Narrow layout](/wiki/shots/rnode-lora-narrow.png)

## Reference

| Setting | Allowed |
|---|---|
| Frequency | 137 to 1020 MHz (what the form accepts, not what is legal) |
| Bandwidth | 7.8, 10.4, 15.6, 20.8, 31.25, 41.7, 62.5, 125, 250 or 500 kHz |
| Spreading factor | SF5 to SF12 |
| Coding rate | 4/5 to 4/8 |
| TX power | 0 to 22 dBm |

| Lamp | Meaning |
|---|---|
| No port | No serial port is open |
| Port open | Port open, modem not identified yet |
| RNode linked | The modem answered the detect request |
| Wrong baud / Not an RNode / Device error | See Troubleshooting |
| SAMPLE | Sample device, nothing is hardware |

### Formulas

- Symbol time = 2^SF / bandwidth
- Preamble time = (preamble symbols + 4.25) x symbol time
- Payload symbols = 8 + max(ceil((8*PL - 4*SF + 28 + 16*CRC - 20*IH) / (4*(SF - 2*DE))) x (CR + 4), 0), where CR is 1 to 4
- Bit rate = SF x 4/(4+CR) x bandwidth / 2^SF
- Sensitivity (estimate) = -174 + 10 log10(bandwidth) + noise figure + SNR limit for the SF

Check value: SF7, 125 kHz, CR 4/5, 20 bytes, preamble 8, explicit header, CRC on gives **56.6 ms**. Low data rate optimisation is automatic when the symbol time exceeds 16 ms.

## Limits

- It does not send data or beacons, provision or sign EEPROM, or flash firmware. Use the **Firmware Flasher** to flash.
- The EEPROM signature is shown as present or blank; it is **not verified**.
- Reticulum packets are not decoded or decrypted. You see the raw bytes the modem delivers.
- The modem only hears packets that match its frequency, bandwidth and spreading factor.
- Counter and channel-statistics replies follow the RNode and Reticulum sources and are **not yet verified on hardware**.
- Time on air follows Semtech AN1200.13. Treat SF5 and SF6 figures as approximate, since newer chips time them differently.
- Free-space range is an upper bound. Terrain and buildings reduce it a lot.

## Troubleshooting

- **No reply to Identify modem.** Check the baud rate (115200), that the board runs RNode firmware, and that no other program holds the port.
- **Not an RNode.** The board answered with something else. It probably runs other firmware.
- **ROM read returned N bytes.** The EEPROM image was incomplete. Read it again.
- **CHECKSUM MISMATCH.** The stored identity bytes do not match their checksum. Do not rely on this device on a real network.
- **No packets.** Check that the radio is on and that frequency, bandwidth and SF match the sender.
- **The device card emptied.** The port closed or another board was selected. The packet list and log are kept.
`,
};
