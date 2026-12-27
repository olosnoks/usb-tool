export default {
  id: 'electronics-calc',
  toolId: 'electronics-calc',
  category: 'reference',
  title: 'Electronics Calculators — UART baud, I2C pull-ups, resistors, RC/RLC, battery, PCB traces, ADC',
  summary: 'Offline engineering calculators: UART baud-rate error for AVR, STM32, ESP32 and generic dividers, I2C pull-up sizing per NXP UM10204, resistor divider/LED/colour-code/E-series tools, RC and RLC, 555 timer, battery runtime, IPC-2221 trace width, Ohm’s law and ADC maths, with schematics and charts. Nothing is sent anywhere and no hardware is needed.',
  tags: ['Calculator', 'UART', 'Baud rate', 'I2C', 'Pull-up', 'Resistor', 'Colour code', 'E-series', 'RC', 'RLC', 'Battery life', 'IPC-2221', 'Trace width', 'ADC', 'LSB', 'Ohm', '555 timer', 'Tolerance'],
  readTime: '9 min read',
  content: `
# Electronics Calculators

The **Electronics Calculators** tool is a bench calculator suite, the browser equivalent of the calculator pack an electronics engineer keeps next to a CAD program. It covers UART baud error, I2C pull-ups, dividers, LED resistors, the colour code, E-series values, series and parallel combinations, RC and LC circuits, the 555 timer, battery runtime, Ohm's law, PCB trace width and ADC maths. Every result is computed in your browser from the numbers you type. Nothing is read from hardware and nothing is sent anywhere.

## What you need

A current browser. No serial port, USB permission, driver or internet connection is used. The copy buttons need a secure page (HTTPS or localhost).

## The layout

![The tool with the UART calculator open](/wiki/shots/electronics-calc-start.png)

| Part | What it does |
| --- | --- |
| Calculator list (left) | Picks the calculator. In a narrow window it becomes a drop-down. |
| Examples | Fills the inputs with labelled textbook values. They are not measurements. |
| Series | The standard series (E6 to E192) used for every "nearest value". |
| Reset all | Puts every calculator back to its first example. |
| Status lamp | Example values, Computed (your own numbers) or Check inputs. |
| Copy result | Copies the inputs and results as plain text. When an input is wrong the button becomes Load example. |
| Inputs | Boxes with unit pickers. Each calculator keeps its values while you move between them. |
| Readouts, drawing, chart, tables | The answer. Point at a chart or bar to read a value. |

## Typing values

Pick a unit beside the box, or type a prefix with the number: \`4.7k\`, \`4k7\`, \`2M2\`, \`R47\`, \`100n\`, \`10u\`, \`1meg\`. A typed prefix wins and the unit picker greys out. A lone \`m\` means milli and \`M\` means mega.

## How to check a UART baud rate

1. Open **UART baud** and set the MCU clock and target baud. Here it is 8 MHz and 57600.

![UART inputs changed to 8 MHz and 57600](/wiki/shots/electronics-calc-uart-inputs.png)

2. Read the four error readouts, then the **Register settings** and **Standard bauds** tables. The highlighted row is your rate. Use **Copy table as CSV** or **CSV file** to keep it.

![Register settings and standard baud table](/wiki/shots/electronics-calc-uart-table.png)

The registers are: AVR UBRR = fosc / (16 x baud) - 1 (divide by 8 with U2X); STM32 USARTDIV = fck / (oversample x baud), split into mantissa and fraction; ESP32 APB clock / baud as CLKDIV + FRAG/16. Green is within 2 %, amber within 3.5 %, red is worse.

## How to size I2C pull-ups

1. Open **I2C pull-up**, set Vdd, bus capacitance and mode. Read Rp min, Rp max and the recommended value.

![I2C pull-up window for a 3.3 V fast-mode bus](/wiki/shots/electronics-calc-i2c.png)

2. Heed the warning strip. The **Too much capacitance** example is over the bus limit.

![I2C warning for a bus with 600 pF](/wiki/shots/electronics-calc-i2c-fail.png)

Rp min = (Vdd - VOL) / IOL and Rp max = tr / (0.8473 x Cb), from NXP UM10204.

## How to design a voltage divider

1. Open **Voltage divider** and leave exactly one of Vin, R1, R2 or Vout blank. It is solved, and the worst-case output for your resistor tolerance is listed.

![Divider solving Vout with worst-case range](/wiki/shots/electronics-calc-divider.png)

2. To choose resistors, leave R1 and R2 both blank and enter Vin and Vout. Pairs are listed best first; among equal ratios the total nearest 10 kΩ comes first.

![E-series divider pairs for 5 V to 3.3 V](/wiki/shots/electronics-calc-divider-pairs.png)

## How to pick an LED resistor

Open **LED resistor**, enter supply, LED forward voltage and current. The resistor is rounded up to a standard value, so the current never exceeds your target.

![LED resistor result and circuit](/wiki/shots/electronics-calc-led.png)

## How to read or write the colour code

Open **Colour code**. Choose 4, 5 or 6 bands and each band's colour to decode. The lower inputs encode a resistance into bands.

![Decoded and encoded 4.7 k resistor](/wiki/shots/electronics-calc-colour.png)

## How to find a standard value

Open **E-series**, type any value (ohms, farads, henries) and choose its multiplier. You get the values below, nearest and above, and the nearest in every series.

![Nearest standard values for a 130 nF capacitor](/wiki/shots/electronics-calc-eseries.png)

## How to combine resistors

Open **Series / parallel**. The first box totals your own values. The target box searches one or two standard values that come closest.

![Series and parallel search for 1.23 k](/wiki/shots/electronics-calc-combos.png)

## How to work out an RC filter or delay

Open **RC filter & charge**, enter R, C and a charge percentage. You get the time constant, cutoff frequency and the time to that level on the curve.

![RC low-pass with its charge curve](/wiki/shots/electronics-calc-rc.png)

## How to check an LC or RLC circuit

Open **LC / RLC**. You get resonance, impedance, damping and the gain across the capacitor against frequency.

![Underdamped RLC with its resonance peak](/wiki/shots/electronics-calc-rlc.png)

## How to set up a 555 timer

1. Open **555 timer** in astable mode and enter R1, R2 and C for frequency and duty cycle.

![555 astable wiring and waveform](/wiki/shots/electronics-calc-timer.png)

2. Switch **Mode** to monostable for a one-shot pulse width.

![555 monostable wiring and pulse width](/wiki/shots/electronics-calc-timer-mono.png)

## How to estimate battery life

Open **Battery life**, enter capacity, active and sleep current, the share of time active and a derating. The chart shows how runtime changes with the duty cycle.

![Battery runtime for a sensor node](/wiki/shots/electronics-calc-battery.png)

## How to use Ohm's law

1. Open **Ohm's law** and fill exactly two of voltage, current, resistance and power.

![Ohm's law solving resistance and power](/wiki/shots/electronics-calc-ohm.png)

2. With one or three boxes filled the lamp reads Check inputs and says why. Clear a box, or press **Load example**.

![Ohm's law with three boxes filled](/wiki/shots/electronics-calc-ohm-error.png)

## How to size a PCB trace

Open **Trace width** and choose what to solve for: width, current or temperature rise.

![Trace width for 1 A on an outer layer](/wiki/shots/electronics-calc-trace.png)

The formula is IPC-2221: I = k x dT^0.44 x A^0.725, with A in square mils, k 0.048 outer and 0.024 inner.

## How to convert ADC readings

Open **ADC**. Set resolution and Vref, then read the LSB, voltage to code, code to voltage, and what a divider in front of the pin does.

![12-bit ADC with a divider on a 12 V rail](/wiki/shots/electronics-calc-adc.png)

## Limits

- Ideal maths only. Crystal tolerance, ADC offset and noise, and parasitics are not modelled.
- The divider tolerance range covers the two resistors, not Vin or the load on the output.
- E48, E96 and E192 are generated from the IEC 60063 rule (with 9.20 in E192). Check a catalogue before ordering.
- Combination and divider-pair searches use resistors from 1 Ω to 1 MΩ (dividers from 10 Ω); the combination search stops at E48.
- Trace width is IPC-2221, not the newer IPC-2152, and ignores planes and trace length.
- Battery runtime ignores self-discharge and discharge-rate effects; use the derating box.
- Inputs are not saved when the tool is closed.

## Troubleshooting

- **Check inputs.** The red line under the formula names the box to fix.
- **A value is a thousand times off.** A typed prefix overrides the unit picker.
- **n/a in a UART table.** The divider does not fit the register at that clock.
- **I2C window not feasible.** Lower the capacitance or use a slower mode.
- **A copy button does nothing useful.** The page is not secure, or the browser blocked the clipboard.
`,
};
