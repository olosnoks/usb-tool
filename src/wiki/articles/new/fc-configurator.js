export default {
  id: 'fc-configurator',
  toolId: 'fc-configurator',
  category: 'utilities',
  title: 'Flight Controller Configurator — MSP identify, live telemetry and CLI',
  summary: 'A Betaflight / INAV configurator view over the flight controller USB serial port: attitude, receiver, sensor graphs, read-only motors, serial ports, CLI with diff and dump backups, and a comparison of two backups. It never arms, tests motors or writes settings on its own.',
  tags: ['Flight Controller', 'Betaflight', 'INAV', 'MSP', 'MultiWii', 'FC', 'Drone', 'CLI', 'diff all', 'backup compare', 'IMU', 'Telemetry', 'Flight Controller Configurator'],
  readTime: '8 min read',
  content: `
# Flight Controller Configurator

This tool stands in for the desktop configurator that ships with a flight controller firmware. It reads a **Betaflight** or **INAV** board over USB with the **MultiWii Serial Protocol (MSP)** and gives you the board's text **CLI** on the same port. Everything runs in your browser; nothing is uploaded.

## What you need

- A flight controller running Betaflight or INAV, and a USB **data** cable.
- Chrome, Edge or Opera. Web Serial is not available in Firefox or Safari.
- The app opened over HTTPS or on localhost.
- Windows 10 and 11 normally need no driver. Older Windows may need the board maker's virtual COM port driver.
- **Take the propellers off** before you work on a craft with a battery connected.

No board? Press **Sample device**. Every panel fills with made-up data, the lamp reads SAMPLE and nothing is sent anywhere. The screenshots below use it.

## Connect and read the board

1. Plug the board in. Before connecting, the lamp reads DISCONNECTED and the panels are empty.

![The tool before a board is connected](/wiki/shots/fc-configurator-start.png)

2. Press **Connect serial port** and choose the board's port. It opens at 115200 bps. If the port is set to another speed, press **Set 115200** first.
3. Press **Read identity**. Five read-only requests fill the Identity table: API version, firmware variant, firmware version, board and build.
4. Read the **Setup** tab: attitude, roll, pitch and heading, battery, identity and status. The strip above it shows arming flags, voltage, CPU load, cycle time, protocol mode and which sensors report present.

![Setup tab with the attitude indicator, identity and status strip](/wiki/shots/fc-configurator-setup.png)

### About the arming flags

The strip counts the arming-disable bits and Status lists their bit numbers. The **names** of the bits change between firmware versions, so the tool does not translate them. Enter the CLI and type \`status\`: the board prints its own names. Arming flags need **Read identity** first. INAV shows its raw arming flag word.

## Check the receiver

1. Switch the transmitter on and open **Receiver**. Channels are listed as Roll, Pitch, Yaw, Throttle, then AUX 1 upward.
2. Press **Reset min/max**, then move every stick and switch to both ends. The shaded band and the Min and Max columns show the range seen.

![Receiver channels with the range seen for each](/wiki/shots/fc-configurator-receiver.png)

3. Centre the sticks. Roll, pitch and yaw should sit near 1500 and throttle at the bottom near 1000. Change endpoints in the transmitter, or with CLI \`set\` commands, if they do not.

## Watch the sensors

1. Open **Sensors**. Gyroscope, accelerometer and magnetometer each have a graph of the newest 240 samples.
2. Move the board by hand and check that each axis responds. Values are raw signed counts, and each graph scales to its own peak (shown at the right).

![Gyroscope, accelerometer and magnetometer graphs](/wiki/shots/fc-configurator-sensors.png)

3. Press **Pause polling** to freeze the view.

## Read the motor outputs

1. Open **Motors**. Each bar is what the board is sending to one output; an unused slot reads 0.

![Read-only motor output bars](/wiki/shots/fc-configurator-motors.png)

This view is **read-only**. There is no motor test and no slider, and the tool never spins a motor.

## Back up the settings

1. Open **CLI** and press **Enter CLI (#)**. MSP polling pauses and the strip reads CLI MODE.
2. Press **Capture diff all** (changed settings) or **Capture dump** (everything). The capture ends when the \`#\` prompt returns.
3. Press **Save diff all** to download the text file.

![CLI terminal with a captured diff all](/wiki/shots/fc-configurator-cli.png)

4. To leave, press **Exit CLI** and confirm. The board reboots.

## Compare two backups

1. Open **CLI**, then **Compare**.
2. **Load A** with an older backup. B is the capture you just took, or press **Load B** to choose a second file.
3. Read the differences, listed by profile section and setting. **only in A** or **only in B** means the line is absent from the other file.

![Differences between a saved backup and the current capture](/wiki/shots/fc-configurator-compare.png)

Comparing needs no board, so you can do it at home with two saved files.

![Two saved files compared while disconnected](/wiki/shots/fc-configurator-offline-compare.png)

Compare like with like. A diff leaves out default values, so a diff against a dump reports every default as missing.

## See the serial port setup

1. Capture \`diff all\` or \`dump\` on the CLI tab, or open **Ports** and press **Load diff or dump**.
2. Read the table: port, function, mask and baud rates.

![Serial port table built from a diff](/wiki/shots/fc-configurator-ports.png)

The table is read-only. A diff lists only ports changed from the default, and a dump lists all of them. Function names are Betaflight's; for INAV files only MSP, GPS, Serial RX and Blackbox are named and other functions show as bit numbers. When both a capture and a loaded file exist, the capture is shown.

## Type CLI commands safely

- Press Enter to send. **Up** and **Down** recall earlier commands.
- These ask for confirmation first: \`exit\`, \`save\`, \`defaults\`, \`bl\` / \`dfu\`, \`motor <n> <value>\`, \`escprog\`, \`dshotprog\`, \`serialpassthrough\` and \`flash_erase\`.
- The list is a safety net, not a guarantee. Read what you type: other commands are sent as soon as you press Enter.
- The input is locked while a capture is running.

## Narrow windows

In a narrow window the tab rail becomes a row and the panels stack.

![The receiver view in a narrow window](/wiki/shots/fc-configurator-narrow.png)

## Panels and controls

| Control | What it does |
|---|---|
| Connect serial port / Disconnect | Opens or closes the shared serial port |
| Sample device / Exit sample | Made-up data, no hardware used |
| Read identity | MSP_API_VERSION, FC_VARIANT, FC_VERSION, BOARD_INFO, BUILD_INFO |
| Pause / Resume polling | Stops or restarts the live requests |
| Setup | ATTITUDE (108), STATUS_EX (150), ANALOG (110) |
| Receiver / Sensors / Motors | RC (105), RAW_IMU (102), MOTOR (104) |
| Footer | Requests, replies, timeouts, unsupported replies and bad frames |

## Limits

- No arming, motor test, firmware flashing, blackbox download or settings upload. Use the official configurator for those.
- Settings change only through CLI commands you type.
- MSP v1 jumbo frames (payloads over 255 bytes) are not decoded.
- Ports and Compare read text files; they do not write to the board.
- Sensor values are raw counts, so they differ from graphs that convert units.
- The horizon is an orientation indicator, not a calibrated instrument.

## Troubleshooting

- **NO MSP REPLY.** Check that this is the board's own port, at 115200 bps, and that the board is powered. A board left in the CLI does not answer MSP: unplug it, plug it back in and connect again.
- **A panel says not supported.** The firmware rejected that request.
- **Bad frames in the footer.** Try another cable or a direct USB port.
- **Capture stopped before the prompt returned.** The board did not finish within 90 seconds or the port closed. Treat the file as incomplete.
- **The port dropped after save or exit.** The board rebooted. Connect again.
`,
};
