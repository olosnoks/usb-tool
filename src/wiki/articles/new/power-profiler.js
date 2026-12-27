export default {
  id: 'power-profiler',
  toolId: 'power-profiler',
  category: 'programmers',
  title: 'Power Profiler (PPK2): measure sleep current, radio bursts and battery life',
  summary: 'Step by step: power a board from a Nordic PPK2 or measure it in series, read the current trace on a log or linear axis, select a range for average, peak and charge, estimate battery life and export CSV.',
  tags: ['PPK2', 'Power Profiler Kit II', 'Nordic', 'nRF', 'current measurement', 'power analysis', 'source meter', 'ampere meter', 'sleep current', 'energy', 'battery life', 'Web Serial'],
  readTime: '8 min read',
  content: `
# Power Profiler (PPK2)

The **Power Profiler** tool drives a **Nordic Semiconductor Power Profiler Kit II (PPK2)** from the browser. It does the job of a power profiler desktop app: it powers or meters a board, draws current against time at 100 000 samples per second, shows eight logic inputs under the trace and totals the charge for any range.

The protocol follows the open-source [ppk2-api-python](https://github.com/IRNAS/ppk2-api-python) library. The only invented data in the tool is the **sample device**, which is labelled the whole time it is loaded.

![The Power Profiler before a PPK2 is connected](/wiki/shots/power-profiler-start.png)

## What you need

- A **Nordic PPK2** (USB vendor ID 0x1915, product ID 0xC00A) and a data-capable USB cable. The PPK1 and other boards are not supported.
- **Chrome or Edge on desktop**, over https or localhost. Firefox and Safari have no Web Serial.
- No other program holding the PPK2's port (close the vendor's profiler app first).
- The board under test, wired to **VOUT** and **GND**. For ampere meter mode your own supply also goes to **VIN**.

## Try it without hardware

1. Press **Sample device**. The lamp reads **SAMPLE**, a yellow banner says the data is simulated, and an 8 second capture of an invented sensor node appears. Controls that would talk to a PPK2 are disabled.

![The sample device loaded, with the trace, digital strips and statistics](/wiki/shots/power-profiler-sample.png)

2. Press **Exit sample** to discard it and go back to hardware.

## Power a board and measure it (source meter)

1. Leave **Mode** on **Source meter** and press **Connect PPK2**. Pick the PPK2 in the browser's port chooser. The tool reads the factory calibration, switches the output **off** and takes the supply voltage from the device. The lamp reads **CONNECTED**.

![Before connecting: Connect PPK2 is the main button](/wiki/shots/power-profiler-start.png)

2. Type the voltage in millivolts (800 to 5000), or click a preset such as **3.3**, then press **Set**. Raising the voltage asks you to confirm and names both the old and new values. Lowering it does not. The large figure shows the voltage that is actually set. (The screenshot shows the sample, where these controls are read-only.)

![The supply voltage panel with the set value in large figures](/wiki/shots/power-profiler-sample.png)

3. Click the **Output OFF** switch. A confirmation names the voltage. Accept it to power the board. Switching the output off again is a single click with no question.
4. Press **Start**. The trace follows the newest samples. Each Start begins a new capture.
5. Press **Stop** when you have what you need. The capture stays on screen. Stop does not switch the output off; use the switch, or **Disconnect**, which switches it off for you.

## Measure a board with its own supply (ampere meter)

1. Choose **Ampere meter**. Changing mode switches the output off. Wire your supply to **VIN**, the board to **VOUT**, and join the grounds.

![Ampere meter mode with the external supply field](/wiki/shots/power-profiler-ampere.png)

2. In **Your supply, mV**, enter the voltage of your supply. It is used for energy and in the calibration formula. It does not change your supply.
3. Connect the PPK2, then switch the **Output** on and confirm. In this mode the switch passes your supply through to the board. While it is off, no current reaches the board and the reading stays near zero.

![The output switch sits under the supply field](/wiki/shots/power-profiler-ampere.png)

4. Press **Start**, and **Stop** when done.

## Read the trace

1. Pick a **Window** from 10 ms to 60 s. The toolbar buttons zoom in and out and move earlier or later, and the mouse wheel zooms around the pointer. The **buffer** strip shows everything held; click it to move the view there.

![A 5 second window with the buffer strip below](/wiki/shots/power-profiler-sample.png)

2. **Drag across the chart** to select a range. The **Selection** column shows its average, maximum, minimum, time, charge and energy, next to the same figures for the visible **Window** and the **Whole capture**. A single click on the chart, or the **Selection (clear)** heading, removes it.

![One wake-up selected, with its figures in the Selection column](/wiki/shots/power-profiler-select.png)

3. Press **To selection** to fill the chart with it. The D0 to D7 strips line up with the current, so you can see which part of your firmware drew each step.

![Zoomed in on one wake-up: sensor read and three radio bursts](/wiki/shots/power-profiler-zoom.png)

4. Switch between **Log** and **Linear**. Log shows microamp sleep and milliamp bursts together. Linear shows the true height of the peaks.

![The same range on a linear axis](/wiki/shots/power-profiler-linear.png)

5. While capturing, **Pause view** (or moving back in time) holds the picture still; capture continues. **Latest** follows the newest samples again.

## Estimate battery life

1. Enter the cell's capacity in mAh and the share of it you expect to use (80 % is the starting value).
2. Read the result. It divides the usable capacity by the average current of the **selection** if there is one, otherwise of the **whole capture**. The line underneath says which.

![A 1000 mAh cell against the whole-capture average](/wiki/shots/power-profiler-battery.png)

For an honest estimate, average a whole number of your device's cycles. Averaging only a wake-up gives a far shorter life than the device will have. Self-discharge, temperature, ageing and regulator losses are not modelled.

## Export CSV

1. Select a range if you only want part of the capture, and hide digital strips you do not need with the **D0 to D7** buttons (hiding a strip does not remove its column from the file).
2. Press **Export CSV**. The footer shows how many rows it will write. Each row is time in seconds since Start, current in µA and D0 to D7 as 0 or 1.

![A selection ready to export; the footer counts the rows](/wiki/shots/power-profiler-export.png)

A full 60 s buffer is 6 million rows and a very large file, so prefer a selection.

## Panels

| Part | What it does |
| --- | --- |
| Status lamp | DISCONNECTED, CONNECTING, CONNECTED, MEASURING, DEVICE LOST or SAMPLE |
| Mode | Source meter or ampere meter; locked while measuring |
| Supply | The set voltage, presets and the output switch |
| Reading above the chart | Mean of the 2 ms before the right edge of the view |
| Statistics table | Window, selection and whole capture |
| Device | Hardware revision, voltage at connect and calibration state |

Charge is the sum of the samples in µA times 10 µs, giving µC (1 mAh is 3.6 million µC). Energy is charge times the supply voltage.

The window also narrows to a single column:

![The tool in a narrow window](/wiki/shots/power-profiler-narrow.png)

## Limits

- The buffer holds the last **60 seconds**. Whole-capture figures still include older samples, but they can no longer be viewed, selected or exported.
- Energy uses one voltage for the whole capture. If you change the voltage while measuring, energy figures mix the two.
- The spike filter and rolling average of ppk2-api-python are not applied; currents are the raw calibrated values.
- The counter bits in each sample are not decoded, so a lost sample cannot be detected from the data itself.
- There is no trigger mode and no saving or reloading of a capture, only CSV export.
- A browser cannot guarantee that the output is switched off if the tab or computer crashes. Unplug the PPK2 to be sure.

## Troubleshooting

- **No calibration metadata.** The PPK2 did not answer within 3 seconds. Replug it and close any other program using it.
- **Calibration incomplete.** Some calibration keys are missing on the device, so measuring is disabled.
- **Samples were lost, capture stopped.** The computer could not keep up. Close heavy tabs, connect the PPK2 directly to the computer and press Start again.
- **DEVICE LOST.** The cable came out or the port failed. The capture is kept. Plug in and connect again.
- **Reading near zero.** Check that the output switch is on and that the board is wired to VOUT and GND.
- **Port does not appear.** Use a data cable, not a charge-only one, and check the PPK2's power LED.

## Verification status

The protocol comes from the ppk2-api-python source, and decoding, calibration and port handling are covered by unit tests with fixed bytes and a stand-in serial port. This build has **not been checked against a physical PPK2**. Cross-check your first measurements with the vendor's own app, and check the output voltage with a meter before connecting anything sensitive.
`,
};
