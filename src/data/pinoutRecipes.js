// Wiring recipes for the Pinouts Reference: two parts and the wires between them.
// Wire kinds are PIN_FUNCTIONS ids (they pick the colour). `series` draws a resistor
// in the wire, `shunt` a resistor from the far end of that wire to the right-hand
// GND terminal, and `jumpers` tie two terminals on one side together.

const t = (id, label) => ({ id, label });
const w = (from, to, kind, extra) => ({ from, to, kind, ...extra });

export const PINOUT_RECIPES = [
  {
    id: 'r-uart-esp32',
    label: 'USB-UART to ESP32',
    title: 'USB-UART adapter to an ESP32 board (TX and RX cross over)',
    level: '3.3 V',
    left: { title: 'USB-UART (3.3 V)', pins: [t('TXD', 'TXD'), t('RXD', 'RXD'), t('GND', 'GND'), t('VCC', '3V3 out')] },
    right: { title: 'ESP32', pins: [t('TX0', 'GPIO1 TX0'), t('RX0', 'GPIO3 RX0'), t('GND', 'GND'), t('3V3', '3V3')] },
    wires: [w('TXD', 'RX0', 'uart'), w('RXD', 'TX0', 'uart'), w('GND', 'GND', 'ground'), w('VCC', '3V3', 'power', { optional: true })],
    steps: [
      'Set the adapter to 3.3 V logic before connecting anything.',
      'Adapter TXD goes to the ESP32 RX0 (GPIO3); adapter RXD goes to TX0 (GPIO1). Join the grounds.',
      'Power the board from its own USB port. Use the dashed 3V3 wire only if the board has no other supply and the adapter can deliver the Wi-Fi current peaks.',
      'No auto-reset: hold BOOT (GPIO0 to GND), tap EN, then release BOOT to enter download mode.',
    ],
    warnings: ['Do not feed 5 V into GPIO1 or GPIO3: ESP32 pins are not 5 V tolerant.'],
    tools: [{ id: 'flasher', label: 'Flasher' }, { id: 'terminal', label: 'Terminal' }],
  },
  {
    id: 'r-uart-esp32cam',
    label: 'USB-UART to ESP32-CAM',
    title: 'Flashing an ESP32-CAM (AI-Thinker) with a USB-UART adapter',
    level: '3.3 V',
    left: { title: 'USB-UART (3.3 V)', pins: [t('5V', '5V'), t('GND', 'GND'), t('TXD', 'TXD'), t('RXD', 'RXD')] },
    right: { title: 'ESP32-CAM', pins: [t('5V', '5V'), t('GND', 'GND'), t('U0T', 'U0T (GPIO1)'), t('U0R', 'U0R (GPIO3)'), t('IO0', 'IO0'), t('GND2', 'GND')] },
    wires: [w('5V', '5V', 'power'), w('GND', 'GND', 'ground'), w('TXD', 'U0R', 'uart'), w('RXD', 'U0T', 'uart')],
    jumpers: [{ side: 'right', from: 'IO0', to: 'GND2', label: 'jumper to flash' }],
    steps: [
      'Set the adapter to 3.3 V logic. The 5V wire is power only.',
      'Wire 5V to 5V, GND to GND, TXD to U0R and RXD to U0T.',
      'Fit the IO0 to GND jumper, press RESET, then flash.',
      'Remove the jumper and press RESET again to run.',
    ],
    warnings: ['The signal level must be 3.3 V even though the board is powered from 5 V.'],
    tools: [{ id: 'flasher', label: 'Flasher' }, { id: 'terminal', label: 'Terminal' }],
  },
  {
    id: 'r-uart-rpi',
    label: 'USB-UART to Raspberry Pi',
    title: 'Raspberry Pi serial console on the 40-pin header',
    level: '3.3 V',
    left: { title: 'USB-UART (3.3 V)', pins: [t('TXD', 'TXD'), t('RXD', 'RXD'), t('GND', 'GND')] },
    right: { title: 'Raspberry Pi', pins: [t('8', 'pin 8 GPIO14 TXD'), t('10', 'pin 10 GPIO15 RXD'), t('6', 'pin 6 GND')] },
    wires: [w('TXD', '10', 'uart'), w('RXD', '8', 'uart'), w('GND', '6', 'ground')],
    steps: [
      'Enable the serial port and login console in raspi-config.',
      'Adapter TXD goes to pin 10, adapter RXD to pin 8, GND to pin 6.',
      'Leave the adapter supply pin unconnected and power the Pi from its own supply.',
      'Open the terminal at 115200 baud, 8N1.',
    ],
    warnings: ['A 5 V adapter signal will damage the Pi. Check the adapter is set to 3.3 V.'],
    tools: [{ id: 'terminal', label: 'Terminal' }],
  },
  {
    id: 'r-swd',
    label: 'SWD probe to STM32',
    title: 'SWD debug probe to an STM32 Blue Pill',
    level: '3.3 V',
    left: { title: 'Debug probe', pins: [t('VTref', 'VTref'), t('SWDIO', 'SWDIO'), t('SWCLK', 'SWCLK'), t('GND', 'GND'), t('nRESET', 'nRESET')] },
    right: { title: 'Blue Pill', pins: [t('3V3', '3V3'), t('PA13', 'PA13 SWDIO'), t('PA14', 'PA14 SWCLK'), t('GND', 'GND'), t('R', 'R (NRST)')] },
    wires: [w('VTref', '3V3', 'power'), w('SWDIO', 'PA13', 'debug'), w('SWCLK', 'PA14', 'debug'), w('GND', 'GND', 'ground'), w('nRESET', 'R', 'ctrl', { optional: true })],
    steps: [
      'Power the target. VTref tells the probe what signal level to use.',
      'Connect SWDIO, SWCLK and GND. SWD is not crossed: same names join.',
      'Add nRESET when the firmware disables SWD and you need connect-under-reset.',
    ],
    warnings: ['If the probe 3V3 pin is a supply output rather than a VTref input, do not join it to an already powered target.'],
    tools: [{ id: 'cmsis-dap', label: 'CMSIS-DAP' }, { id: 'jtag-programmer', label: 'JTAG programmer' }],
  },
  {
    id: 'r-spi-flash',
    label: 'Flash clip to programmer',
    title: 'SPI programmer to a 25-series SOIC-8 flash chip',
    level: '1.8/3.3 V',
    left: { title: 'SPI programmer', pins: [t('CS', 'CS'), t('MISO', 'MISO'), t('MOSI', 'MOSI'), t('CLK', 'CLK'), t('GND', 'GND'), t('VCC', 'VCC')] },
    right: { title: 'SOIC-8 flash', pins: [t('1', '1 /CS'), t('2', '2 DO'), t('5', '5 DI'), t('6', '6 CLK'), t('4', '4 GND'), t('8', '8 VCC'), t('3', '3 /WP'), t('7', '7 /HOLD')] },
    wires: [w('CS', '1', 'spi'), w('MISO', '2', 'spi'), w('MOSI', '5', 'spi'), w('CLK', '6', 'spi'), w('GND', '4', 'ground'), w('VCC', '8', 'power')],
    jumpers: [{ side: 'right', from: '8', to: '7', label: '/WP and /HOLD high' }],
    steps: [
      'Read the chip marking and confirm its supply voltage.',
      'Power the target board off before clipping on.',
      'Line the clip up with pin 1 at the dot. The data pins are not crossed: MISO reads DO, MOSI drives DI.',
      '/WP and /HOLD must be high; most programmer adapters do this for you.',
    ],
    warnings: ['Many low-cost CH341A boards drive the data lines at 5 V even when VCC is 3.3 V. Measure before connecting, and use a level adapter for 1.8 V chips.'],
    tools: [{ id: 'ch341a', label: 'CH341A programmer' }],
  },
  {
    id: 'r-i2c-qwiic',
    label: 'ESP32 to Qwiic sensor',
    title: 'ESP32 to a Qwiic / STEMMA QT I2C sensor',
    level: '3.3 V',
    left: { title: 'ESP32', pins: [t('3V3', '3V3'), t('GND', 'GND'), t('21', 'GPIO21 SDA'), t('22', 'GPIO22 SCL')] },
    right: { title: 'Qwiic sensor', pins: [t('3V3', 'red 3V3'), t('GND', 'black GND'), t('SDA', 'blue SDA'), t('SCL', 'yellow SCL')] },
    wires: [w('3V3', '3V3', 'power'), w('GND', 'GND', 'ground'), w('21', 'SDA', 'i2c'), w('22', 'SCL', 'i2c')],
    steps: [
      'Join 3V3 and GND first.',
      'SDA joins SDA and SCL joins SCL: I2C is never crossed.',
      'Most sensor boards include the pull-up resistors. Add about 4.7 kOhm to 3.3 V if yours does not.',
    ],
    warnings: ['For a 5 V I2C device use a bidirectional (MOSFET) level shifter, not a resistor divider.'],
    tools: [{ id: 'bus-explorer', label: 'Bus Explorer' }],
  },
  {
    id: 'r-divider',
    label: '5 V TX to 3.3 V RX',
    title: 'One-way 5 V to 3.3 V divider',
    level: '5 V',
    left: { title: '5 V device', pins: [t('TX', 'TX (5 V out)'), t('GND', 'GND')] },
    right: { title: '3.3 V device', pins: [t('RX', 'RX (3.3 V in)'), t('GND', 'GND')] },
    wires: [w('TX', 'RX', 'uart', { series: 'R1 1k', shunt: 'R2 2k' }), w('GND', 'GND', 'ground')],
    steps: [
      'Put R1 (1 kOhm) in series with the 5 V output.',
      'Put R2 (2 kOhm) from the 3.3 V input to GND.',
      'Join the grounds. The 3.3 V TX can usually drive a 5 V RX directly: check the 5 V part accepts 3.3 V as high.',
    ],
    warnings: ['Only for one-way 5 V to 3.3 V signals. Do not use it on bidirectional lines such as I2C, and it limits speed at high baud rates.'],
    tools: [{ id: 'terminal', label: 'Terminal' }],
  },
];

export function getRecipe(id) {
  return PINOUT_RECIPES.find((r) => r.id === id);
}

/** Divider output in volts, or null when an input is not a positive number. */
export function dividerOutput(vin, r1, r2) {
  const [v, a, b] = [vin, r1, r2].map(Number);
  if (![v, a, b].every((x) => Number.isFinite(x) && x > 0)) return null;
  return (v * b) / (a + b);
}
