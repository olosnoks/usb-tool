export default {
  id: 'input-tester',
  toolId: 'input-tester',
  category: 'utilities',
  title: 'Gamepad & Mouse Tester — stick drift, circularity, polling rate, clicks and DPI',
  summary: 'Reads a connected gamepad through the Gamepad API and measures stick drift, circularity, trigger response and report rate. Tests the mouse for event rate, double-click and chatter, scroll reversals, pointer path and DPI. Saves a JSON report, and has a labelled sample device. Optional WebHID view of raw DualSense and DualShock 4 USB reports. All in the browser.',
  tags: ['Gamepad', 'Controller', 'Joystick', 'Stick drift', 'Circularity', 'Gamepad API', 'Polling rate', 'Mouse', 'DPI', 'Chatter', 'Double click', 'DualSense', 'DualShock 4', 'WebHID', 'Rumble', 'Input Tester'],
  readTime: '9 min read',
  content: `
# Gamepad & Mouse Tester

A controller and mouse test bench in the browser, standing in for a hardware gamepad tester and a mouse test utility. It shows which buttons work, how your sticks and triggers behave, how often the device reports, and whether a mouse switch or scroll wheel is wearing out. Nothing is uploaded.

## What you need

- A Chromium-based browser (Chrome, Edge, Opera) on HTTPS or \`localhost\`. Firefox and Safari lack some of what the tool uses.
- A gamepad (USB or Bluetooth, installed as your operating system normally does it) or a mouse. No extra driver.
- For the raw HID view only: a DualShock 4 or DualSense and a browser with WebHID.
- No hardware at all? Press **Sample device**. The data is invented and labelled, the lamp reads SAMPLE, and anything that would touch hardware is off.

## How to test a controller

### 1. Open the tool and wake the pad

Plug in or pair the controller, then press any button on it. The browser hides a pad until you do. The status lamp changes to **Pad live**. With several pads, choose one under **Pad**.

![The idle bench, waiting for a button press](/wiki/shots/input-tester-start.png)

To look around without a controller, press **Load sample device**. The following pictures use it.

![The sample controller on the bench](/wiki/shots/input-tester-sample.png)

### 2. Check every button

Press each button in turn. A key on the drawing fills while you hold it and keeps a green outline once it has been pressed, and the counter shows how many are tested. The numbers are Gamepad API button indexes. The **Buttons & axes** pane lists each button's name, travel and value, plus the raw axes.

![Button table with travel, value and tested columns](/wiki/shots/input-tester-buttons.png)

### 3. Check for stick drift

Put the controller down, take your hands off both sticks and press **Measure drift (3 s)**. Both sticks are sampled at once. **Drift avg/max** is the distance from centre as a percentage of full travel. Then move the **Dead zone** slider until the dashed amber ring is just larger than the drift: **After dead zone** reads "inside ring" for a resting stick. This changes only what the tool displays, not your controller or your games.

![Dead zone raised to 0.25 on the stick plots](/wiki/shots/input-tester-sticks.png)

### 4. Measure circularity

Press **Start stick test**, turn both sticks slowly around their full range a few times, then press **Stop stick test**. For each stick you get:

- **Coverage**: the share of 360 one-degree angle bins reached. Get it close to 100% before trusting the error.
- **Circ. error**: the average of |r - mean radius| / mean radius over the bins reached. A perfect circle scores 0%; a square gate scores roughly 11%.
- **Radius**: the shortest and longest reach. 1.00 is full travel.

![Circularity outlines and figures for both sticks](/wiki/shots/input-tester-sample.png)

### 5. Test the triggers

Open **Triggers** and squeeze each one slowly. The trace shows buttons 6 and 7 over time. A smooth ramp is healthy; steps or spikes are not. **Low** and **High** remap the raw value so you can see where a dead zone at either end would sit. Raw readings are unchanged.

![Trigger trace and response curve](/wiki/shots/input-tester-triggers.png)

### 6. Read the report rate

Open **Report rate** and keep a stick circling. The average, minimum, maximum, jitter and a histogram of the gaps update live. Pauses over 100 ms are left out.

![Report rate pane with histogram](/wiki/shots/input-tester-rate.png)

### 7. Try vibration

Open **Vibration** and choose both motors, the strong motor or the weak one. Each plays for 600 ms. A pad or browser without a vibration actuator says so.

![Vibration pane (off in sample mode)](/wiki/shots/input-tester-vibration.png)

### 8. Optional: raw Sony reports

Open **Raw HID**, press **Connect Sony controller (WebHID)** and pick the controller in the browser dialog. You see the last input report as hex and, for USB report 0x01, the decoded sticks, triggers, buttons, gyroscope and accelerometer. The button is also shown before any pad is detected.

![Raw HID report and decoded fields](/wiki/shots/input-tester-hid.png)

## How to test a mouse

### 1. Open the Mouse tab

Press **Mouse**. The lamp reads **Surface ready**. Only input over the dashed test surface is read.

![Empty mouse bench](/wiki/shots/input-tester-mouse-start.png)

### 2. Move, for polling rate and path

Move in wide circles for a few seconds. The line on the surface is the pointer path, so dropouts and jumps are easy to see. **Now, Min, Avg, Max** count events per second, and only over a full second of continuous movement. The graph and histogram show how even the timing is.

![Pointer path, button lamps and polling rate graph](/wiki/shots/input-tester-mouse-sample.png)

### 3. Click, for double-click and chatter

Click each button on the surface; its key on the mouse drawing lights. Each press after the first of the same button is classed as **chatter** (faster than the chatter limit, 50 ms by default: usually a worn switch), **double** (within the double-click window, 500 ms) or **separate**. To hunt a flaky switch, click once at a time, deliberately: any chatter is suspect. You can change both limits in the toolbar.

![Chatter limit raised to 200 ms reclassifies presses](/wiki/shots/input-tester-mouse-thresholds.png)

### 4. Scroll, for wheel faults

Scroll steadily in one direction, then the other. **Sudden reversals** counts direction flips within 80 ms. When you were scrolling one way only, that points to a worn encoder.

![Click and scroll tables](/wiki/shots/input-tester-mouse-tables.png)

### 5. Estimate DPI

1. In your operating system, turn off pointer acceleration (**Enhance pointer precision** on Windows).
2. Enter the distance you will move, its unit and the axis.
3. Press **Measure DPI**. The pointer locks and disappears.
4. Push the mouse exactly that distance along a ruler, then click (or press Esc).

Counts per inch is the total movement divided by the distance. Repeat over a longer distance to check it.

![DPI estimator with a finished measurement](/wiki/shots/input-tester-mouse-tables.png)

## Saving a report

**Save report** downloads a JSON file with what has been measured: tested buttons, drift, circularity, report rate, and the mouse figures. A report made in sample mode contains \`"sampleData": true\`.

## Controls

| Control | What it does |
| --- | --- |
| Gamepad / Mouse | Switches bench. Results stay until cleared |
| Pad | Chooses a controller; a different pad starts afresh |
| Dead zone | Radial ring from 0 to 0.5, display only |
| Reset (Sticks) | Clears drift, circularity, tested marks and rate history |
| Clear results (Mouse) | Clears path, rate, clicks, wheel and DPI result |
| Sample device / Exit sample | Turns the invented data on and off |

## Limits

- The report rate and mouse polling rate are what the browser delivers, not the USB poll rate. They can be lower than the specification, above all for mice over 1000 Hz.
- Button names exist only for pads with the "standard" mapping; others show numbers.
- The tool does not calibrate or repair sticks, and writes nothing to a controller except the vibration effect.
- The Sony decode is best effort from community driver notes and has not been checked against hardware in this build. Gyro and accelerometer scales are approximate.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Lamp stays on "Press a button" | The browser has not exposed the pad | Press a button with the tool visible; reconnect the pad |
| "No Gamepad API" | Unsupported browser or insecure page | Use Chrome or Edge over HTTPS or localhost |
| Drift reads very high | A stick was held during the capture | Put the pad down and measure again |
| Low circularity coverage | The sticks did not reach the edge everywhere | Turn them slowly, several times |
| Polling rate shows "--" | Less than a second of continuous movement | Keep the mouse moving |
| Report 0x01 is "too short" | Bluetooth sends a short report | Connect the controller by cable |
| "No pointer counts were recorded" | The mouse did not move while locked | Press Measure DPI, move, then click |
| Back or Forward leaves the page | The browser took the button first | Press those buttons only over the surface |

## Related tools

**HID Inspector** shows HID report descriptors; **USB Descriptor Explorer** reads USB descriptors.
`,
};
