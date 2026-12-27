export default {
  id: 'usb-power-meter',
  toolId: 'usb-power-meter',
  category: 'programmers',
  title: 'USB Power Meter: live volts, amps, watts, charge and alarms from an inline tester',
  summary: 'PC companion for RuiDeng UM24C/UM25C/UM34C and FNIRSI FNB48/FNB58/C1 USB testers: large live readings, D+/D- and charging protocol, a pausable multi-trace chart, statistics, threshold alarms and CSV export. Includes a labelled sample meter.',
  tags: ['USB power meter', 'USB tester', 'RuiDeng', 'UM25C', 'UM34C', 'FNIRSI', 'FNB58', 'C1', 'WebHID', 'Web Serial', 'mAh', 'mWh', 'charging protocol', 'USB-C charger'],
  readTime: '8 min read',
  content: `
# USB Power Meter

This tool is the computer side of an **inline USB power meter**: the small stick you plug between a charger and a device to see what flows. It stands in for the maker's PC app, showing the meter's readings in large digits, charting them, keeping totals, raising alarms and saving CSV. Readings come from your meter, or from a sample meter that is clearly labelled. Nothing is uploaded.

![The tool before anything is connected](/wiki/shots/usb-power-meter-start.png)

## What you need

| Meter family | Models | Connection | Browser API |
|---|---|---|---|
| RuiDeng | UM24C, UM25C, UM34C | Bluetooth serial (SPP) port | Web Serial, 9600 baud |
| FNIRSI | FNB48, FNB58, C1, FNB48S | USB HID, from the meter's PC port | WebHID |

- Chrome or Edge on a computer, over HTTPS or localhost. Firefox and Safari have neither API.
- For RuiDeng: a computer with Bluetooth, and the meter already paired in the operating system.
- No driver is needed for the FNIRSI HID link.

## Try it without a meter

1. Press **Sample device**. The lamp reads **SAMPLE**, a "Simulated data" banner appears and **Connect** is disabled. The data is an invented ten-minute phone charge.

![The sample meter loaded](/wiki/shots/usb-power-meter-sample.png)

Press **Exit sample** to return to real hardware. If you have a recording of your own, the tool asks before replacing it with the sample.

## Connect a meter

1. Choose the family in the toolbar.

![Choosing the FNIRSI family](/wiki/shots/usb-power-meter-family.png)

2. Put the meter inline and, for FNIRSI, plug its PC port into the computer. Then press **Connect** and pick the device in the browser's chooser. For RuiDeng pick the Bluetooth serial port. The lamp goes to **Waiting** and then **Receiving**. (The connected state needs real hardware, so it is not pictured. The screen fills the same way as the sample above.)

![The toolbar and Connect button before connecting](/wiki/shots/usb-power-meter-family.png)

3. Press **Disconnect** when you are done. The recording stays on screen. If the meter is unplugged, the lamp reads **Meter lost**; reconnect and the recording continues, with no charge counted for the time away.

## Read the values at a point in time

1. Move the pointer over the chart. Each lane shows the value under the pointer.
2. Click to pin the cursor, and click again to release it.

![A pinned cursor showing volts, amps and watts](/wiki/shots/usb-power-meter-cursor.png)

## Pause and zoom

1. Pick a **Window** length (5 s to 15 min, or All), or use the two zoom buttons.
2. Press **Pause**. The chart freezes and recording carries on.
3. Drag the **Paused** slider to scroll through the recording. The "Visible window" statistics follow what you see. Press **Resume** to go back to live.

![Paused with a five minute window](/wiki/shots/usb-power-meter-zoom.png)

## Choose the traces

1. Use **Voltage**, **Current**, **Power** and **Temperature** to show or hide lanes. Each lane has its own scale, printed at its top and bottom right.

![Current, power and temperature lanes](/wiki/shots/usb-power-meter-traces.png)

## Set alarms

1. Open the **Alarms** tab.
2. Type a limit: over-voltage, under-voltage, over-current, over-power or over-temperature. Leave a box empty to turn it off.
3. Each excursion is listed with its start, length and worst value. Readings already recorded are checked too, and limits are drawn as dashed lines on the chart. While a live reading is past a limit, a red banner appears, the digit is marked and the alarm is written to the Session Log.

![Over-current and over-temperature alarms on the sample](/wiki/shots/usb-power-meter-alarms.png)

The alarms are only on screen. They do not switch anything off, so do not rely on them to protect hardware.

## Record and export

1. Every reading is recorded from the moment you connect. The **Data** tab lists the latest 100.

![The data rows](/wiki/shots/usb-power-meter-data.png)

2. Press **Export CSV**. The file has one row per reading: ISO time, elapsed seconds, source, volts, amps, watts, temperature, D+, D-, the meter's own mAh/mWh and the computed mAh/mWh.

![Export CSV is the main button once there is data](/wiki/shots/usb-power-meter-sample.png)

The recording holds 200,000 rows. A FNIRSI meter sends about 100 a second, so that is roughly half an hour; after that the oldest rows are dropped and the status bar says so. Export before then if you need the whole run.

## Meter information and data groups

1. Open the **Meter** tab for the model, packet and CRC counters, and, for RuiDeng, the ten stored data groups with their mAh and mWh.

![The Meter tab](/wiki/shots/usb-power-meter-meter.png)

## Start a new measurement

1. Press **Reset session** and confirm. Session mAh and mWh, elapsed time, statistics, alarms and the recording go to zero. The meter's own counters are not touched. In sample mode no confirmation is needed, and **Reload sample readings** brings the data back.

![After a reset in sample mode](/wiki/shots/usb-power-meter-reset.png)

## Panels and controls

| Item | Meaning |
|---|---|
| VOLT, AMP, WATT | Latest reading |
| D+ and D- | Data line voltages |
| Charging mode / Protocol | RuiDeng: the mode the meter reports. Otherwise a guess from D+/D- |
| Load | RuiDeng: the meter's resistance value. Otherwise volts divided by amps |
| Session mAh / mWh | Integrated by the tool with the trapezoid rule. Gaps over 5 s are not counted |
| Meter mAh / mWh | The meter's selected data group (RuiDeng only) |
| Elapsed | Time from the first recorded reading to the latest, including any time disconnected |
| Statistics | Min, average and max over the visible window and the whole session |

The window also fits narrow screens:

![The tool at phone width](/wiki/shots/usb-power-meter-narrow.png)

## About the protocol guess

The guess compares D+ and D- with well-known charger signatures: Apple and Samsung dividers, and Quick Charge levels. **USB Power Delivery negotiates on the CC pins**, which these readings do not include, so a PD charger at 9 V with idle data lines is only reported as "often USB PD". Treat the line as a hint.

## Protocols

**RuiDeng.** The host sends **0xF0** and the meter answers with a **130-byte dump**, big-endian. The first two bytes are the model: **0x0963** UM24C, **0x09c9** UM25C, **0x0d4c** UM34C. The UM25C uses mV and 0.1 mA units, the others centivolts and mA. The tool polls once a second and skips any stray byte in front of a dump.

**FNIRSI.** 64-byte HID reports starting **0xAA**, with a CRC-8 (polynomial 0x39, initial 0x42) in the last byte. After an init sequence the tool sends a keepalive once a second. Sample packets (type 0x04) each carry four samples. Packets with a bad CRC are dropped and counted.

## Limits

- **None of this has been run against real hardware yet.** The decoders are tested with byte vectors built from documented offsets. Compare the first readings with the meter's own screen.
- The tool does not write to the meter: no screen, brightness, threshold or group-clear commands.
- Recording stops if the tab or tool window is closed. Background tabs may be slowed by the browser.
- FNB48, C1 and FNB48S use the same keepalive rate as the FNB58, which is not confirmed for them.
- The RuiDeng temperature is read as unsigned, so a sub-zero value would show as a large number.
- Unsupported models are refused rather than guessed at.

## Troubleshooting

- **No serial port for a RuiDeng meter:** pair it in the operating system's Bluetooth settings, then try again.
- **"Timed out waiting for a RuiDeng 130-byte dump":** the meter is off, out of range, connected to a phone app, or the wrong port was chosen.
- **"Unknown RuiDeng model id":** the reply was not from a supported meter.
- **FNIRSI connected but Waiting:** check the meter is powered and on its PC port. A rising CRC rejected count means packets arrive but fail the check.
- **"Connect" is greyed out:** you are in sample mode, or the browser lacks the API for that family.

## Sources

- RuiDeng command and layout: [smandon/rdumtool](https://github.com/smandon/rdumtool), [Black-FX/rdserialtool](https://github.com/Black-FX/rdserialtool) and the [sigrok UM24C page](https://sigrok.org/wiki/RDTech_UM24C).
- FNIRSI framing and samples: [yeckel/OpenFNB58](https://github.com/yeckel/OpenFNB58) and [baryluk/fnirsi-usb-power-data-logger](https://github.com/baryluk/fnirsi-usb-power-data-logger).

## Related tools

- **USB PD** for Power Delivery negotiation.
- **Power Profiler (PPK2)** for microamp-level current measurement.
`,
};
