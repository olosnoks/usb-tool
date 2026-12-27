export default {
  id: 'gcode-sender',
  toolId: 'gcode-sender',
  category: 'utilities',
  title: 'G-code Sender — Marlin 3D printers and GRBL 1.1 CNC',
  summary: 'Preview a G-code file, then jog, zero and run it on a Marlin 3D printer or GRBL 1.1 CNC over the shared serial port, with a position readout, temperatures, console and a Stop button.',
  tags: ['G-code', 'Marlin', 'GRBL', '3D printer', 'CNC', 'Serial', 'Streaming', 'Jog', 'Temperature', 'Gcode sender'],
  readTime: '8 min read',
  content: `
# G-code Sender

The **G-code Sender** stands in for a desktop CNC or 3D-printer host: a big X/Y/Z readout, a jog pad, a toolpath preview, a job panel, a console and a red **Stop**. It drives a **Marlin** 3D printer or a **GRBL 1.1** CNC controller (router, mill, laser) over the app's shared serial port. Klipper is not supported; it has its own host protocol.

## What you need

- A **Chromium-based browser** (Chrome, Edge, Opera) for Web Serial.
- The controller on **USB serial**. CH340-based boards on Windows may need the vendor's VCP driver.
- The **baud rate** your firmware uses, set in the taskbar before connecting. 115200 is typical; some Marlin boards use 250000.
- A **hardware emergency stop** or the power switch within reach. Nothing on screen replaces it.

![The tool before anything is connected or loaded](/wiki/shots/gcode-sender-start.png)

## Try it without a machine

1. Press **Sample CNC (GRBL)** or **Sample printer (Marlin)** in the toolbar. The lamp reads SAMPLE and a yellow notice says the data is invented. Every control that would send is off.

![The sample CNC with a job half done](/wiki/shots/gcode-sender-sample.png)

2. Press the same sample button again to leave. Connecting a real machine also leaves sample mode, and the sample file is never carried over to it.

![Back at the empty tool](/wiki/shots/gcode-sender-start.png)

## Check a file before cutting or printing

This works with nothing connected.

1. Press **Load file** and choose a \`.gcode\`, \`.gc\`, \`.nc\`, \`.ngc\`, \`.tap\` or \`.txt\` file. Comments, blank lines and \`%\` delimiters are removed.
2. Look at the **Toolpath** (top view). Solid lines are feed moves, dashed lines are rapids, and the red and green ticks mark X and Y from the origin. Under it are the job size, the X, Y and Z ranges, and the least time the feed moves can take (rapids and acceleration are not counted). Check that the size fits your stock and that the lowest Z is what you expect.

![A loaded file drawn with its size and Z range](/wiki/shots/gcode-sender-file.png)

## Set up the machine

1. Press **Connect serial** and pick the port. The tool sends \`$I\` and \`M115\` to ask the firmware who it is; neither moves anything. If nothing is detected, press **Detect** or choose the firmware by hand.

![The header with Connect serial and Stop](/wiki/shots/gcode-sender-start.png)

2. Choose a **Step** (0.1, 1, 10 or 100 mm) and a **Feed**, then use the jog pad. Start with a small step. **Home** sends \`$H\` on GRBL or \`G28\` on Marlin.

![The jog pad with a 10 mm step selected](/wiki/shots/gcode-sender-jog.png)

3. At your work origin, press **Zero X**, **Zero Y**, **Zero Z** or **Zero all axes**. GRBL stores a work offset (\`G10 L20 P1\`); Marlin uses \`G92\`, which lasts until the next home.

![The readout showing work position with machine position under it](/wiki/shots/gcode-sender-sample.png)

The GRBL pictures on this page use the sample, so their machine controls are greyed out. With a controller connected they are live.

## Run a job

1. Load the file and check the preview.

![The file ready to run](/wiki/shots/gcode-sender-file.png)

2. Press **Start job**. A line under the job buttons says why if it cannot start: no firmware, GRBL not Idle, an Alarm, or lines still held from a stopped job. It also refuses while a command you typed or clicked has not been answered.
3. Follow progress: acknowledged lines are bright in the toolpath, the next line is highlighted in **Program**, and the job panel shows lines, percent, elapsed time, time left, resends and errors.

![The program list with the next line highlighted beside the console](/wiki/shots/gcode-sender-program.png)

4. **Pause** holds back new lines (on GRBL it also sends a feed hold) and **Resume** carries on. On GRBL, **Feed hold** and **Cycle start** do the same to a running job.
5. On GRBL, adjust **Feed override** while it runs: -10, -1, 100%, +1, +10. On Marlin, set a percentage and press **Apply** (\`M220\`) before starting; it is off while a file streams.

![Jog, feed override and job progress on a GRBL machine](/wiki/shots/gcode-sender-jog.png)

## Stopping

The red **Stop** in the header stays put when you scroll and is enabled whenever a machine is connected.

- **GRBL:** sends a feed hold (\`!\`) and sends no more of the file. The controller still holds buffered lines: **Cycle start** runs them out, **Soft reset** (Ctrl-X) discards them. A soft reset can leave GRBL in Alarm; use **Unlock ($X)** or **Home** once it is safe.
- **Marlin:** sends \`M410\` (quickstop) and sends no more of the file. Firmware built with \`EMERGENCY_PARSER\` acts on it at once; otherwise it waits its turn behind queued commands. The position may be lost, so home again. **Heaters stay on**: press **Heaters off**.

**Stop job** in the job panel is gentler on a printer: it only stops sending, and lines already sent still finish.

![The Stop button in the header](/wiki/shots/gcode-sender-sample.png)

## Printer temperatures, fan and extruder

1. Connect a Marlin printer (or open the sample). The **Temperature** and **Fan and extruder** panes appear above the toolpath.

![The sample printer with temperature and fan panes](/wiki/shots/gcode-sender-printer.png)

2. Press **Read** (\`M105\`), or set the seconds and press **Auto** (\`M155\`). The chart plots up to five minutes of reports.
3. Type a target and press **Set** for the hotend (\`M104\`, up to 400 C) or bed (\`M140\`, up to 150 C). An emptied box is refused, not read as zero. **Heaters off** sends both targets as 0 and stops the fan.

![Actual and target temperatures with the chart](/wiki/shots/gcode-sender-temperature.png)

4. **Read position** (\`M114\`) fills the X, Y, Z readout. Marlin does not report position by itself, so the readout is cleared after a move until you read it again.
5. For the fan use the slider and **Set** or **Off**. **Extrude** and **Retract** switch to relative E (\`M83\`), move, then restore absolute E (\`M82\`).

![Fan and extruder controls in the printer layout](/wiki/shots/gcode-sender-printer.png)

## Console and GRBL settings

1. Type a line and press Enter or **Send**. Up and down arrows recall what you sent. Manual lines are off while a file streams, because their replies would be counted as the file's acknowledgements.

![The console showing sent and received lines](/wiki/shots/gcode-sender-program.png)

2. On GRBL, press **Read ($$)** to list every setting with its value and description.

![The controller settings table](/wiki/shots/gcode-sender-settings.png)

On a narrow window the panes stack in one column and Stop stays in the header.

![The tool in a narrow window](/wiki/shots/gcode-sender-narrow.png)

## Controls

| Control | Sends |
| --- | --- |
| Stop (header) | GRBL \`!\`; Marlin \`M410\` |
| Feed hold / Cycle start / Soft reset / Jog cancel | \`!\` / \`~\` / Ctrl-X / byte 0x85 |
| Unlock | \`$X\` |
| Home | \`$H\` or \`G28\` |
| Zero | \`G10 L20 P1\` or \`G92\` |
| Jog | \`$J=G21G91...\` or \`G91\`, \`G1\`, \`G90\` |
| Poll status checkbox | \`?\` every 250 ms (GRBL) |

## How files are streamed

- **Marlin:** opens with \`M110 N0\`, then one numbered, checksummed line at a time. \`Resend: N\` rewinds to line N. Other \`Error:\` replies halt the job.
- **GRBL:** keeps up to 127 bytes of unacknowledged lines in the controller's buffer. A longer line is refused at start. \`error:N\` or \`ALARM:N\` halts the job; lines already buffered still run unless you hold or reset.

A job is abandoned if the controller restarts, the port closes, or you switch the active serial board. In the last two cases nothing can be sent to stop the machine, so check it.

## Limits

- "Done" means **acknowledged**, not finished moving. GRBL acknowledges lines when it queues them.
- The preview is a top view only. Arcs in the XZ or YZ planes are drawn straight, work offsets and tool lengths are not applied, and \`G28\`/\`G53\` moves are not drawn.
- The browser tab must stay open and the computer awake for the whole job.
- No SD card printing, probing, bed levelling, press-and-hold or keyboard jogging, or spindle/laser panel. Send those from the console or put them in the file.

## Troubleshooting

- **Nothing is detected.** Check the baud rate and that no other program has the port, then press **Detect**.
- **Start job is greyed out.** Read the amber line under the job buttons.
- **"The machine has not answered the last command yet."** Wait for its \`ok\`, then press Start again.
- **Many resends on Marlin.** Try a shorter or better USB cable.
- **GRBL shows ALARM.** Fix the cause, then **Unlock** or **Home**.
- **The temperature chart is empty.** Press **Read**; not every build supports \`M155\`.

## Related tools

**Terminal & Console** for the raw serial stream, and **Telemetry Gauges** for plotting numbers a device prints.
`,
};
