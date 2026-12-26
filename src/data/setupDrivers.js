// Driver matrix for the Setup tool: one source for the table, the udev rule
// picker and the "identify" panel. Every VID:PID here is also in
// utils/usbDatabase.js (CH341A programmer mode: utils/ch341aDriver.js).

export const OS_LIST = [
  { id: 'linux', label: 'Linux' },
  { id: 'windows', label: 'Windows' },
  { id: 'macos', label: 'macOS' },
  { id: 'chromeos', label: 'ChromeOS' },
];

// group: the group that usually owns /dev/ttyUSB* on that family.
export const DISTROS = [
  { id: 'debian', label: 'Debian / Ubuntu / Mint / Raspberry Pi OS', group: 'dialout', remove: 'sudo apt remove brltty' },
  { id: 'fedora', label: 'Fedora / RHEL family', group: 'dialout', remove: 'sudo dnf remove brltty' },
  { id: 'arch', label: 'Arch / Manjaro', group: 'uucp', remove: 'sudo pacman -R brltty' },
  { id: 'suse', label: 'openSUSE', group: 'dialout', remove: 'sudo zypper remove brltty' },
];

// status: 'builtin' (nothing to install) | 'install' (vendor or Zadig driver) | 'varies'
export const STATUS_LABELS = { builtin: 'Built in', install: 'Install', varies: 'Varies' };

const builtin = (note) => ({ status: 'builtin', note });
const install = (note) => ({ status: 'install', note });
const varies = (note) => ({ status: 'varies', note });

const CROS_SERIAL = varies('Nothing can be installed. If the port never appears, ChromeOS has no driver for this chip.');
const CROS_CDC = builtin('Standard USB CDC serial.');
const CROS_USB = varies('Used through WebUSB; no driver to install.');
const ZADIG = 'https://zadig.akeo.ie/';

export const DRIVERS = [
  {
    id: 'ch340', name: 'WCH CH340 / CH341', vendor: 'WCH (Nanjing Qinheng Microelectronics)', kind: 'tty',
    ids: ['1a86:7523', '1a86:7522', '1a86:5523'], module: 'ch341',
    description: 'The most common USB-to-UART bridge on budget ESP32, ESP8266, NodeMCU and Arduino clone boards.',
    linux: builtin('Kernel module ch341.'),
    windows: install('WCH CH341SER driver (Windows Update may supply it).'),
    macos: builtin('Recent macOS includes a CH34x driver; install the WCH driver only if no port appears.'),
    chromeos: CROS_SERIAL,
    url: 'https://www.wch-ic.com/downloads/CH341SER_EXE.html',
  },
  {
    id: 'ch9102', name: 'WCH CH9102', vendor: 'WCH (Nanjing Qinheng Microelectronics)', kind: 'tty',
    ids: ['1a86:55d4'], module: 'cdc_acm',
    description: 'Newer WCH bridge on some LilyGO and NodeMCU boards; a CP2104 replacement.',
    linux: builtin('Appears as /dev/ttyACM* through cdc_acm.'),
    windows: varies('May appear as a generic USB serial device; WCH publishes its own CH343/CH9102 driver.'),
    macos: varies('Usually appears as /dev/cu.usbmodem*; WCH publishes its own driver.'),
    chromeos: CROS_SERIAL,
  },
  {
    id: 'cp210x', name: 'Silicon Labs CP210x', vendor: 'Silicon Laboratories', kind: 'tty',
    ids: ['10c4:ea60', '10c4:ea70', '10c4:ea71'], module: 'cp210x',
    description: 'CP2102 / CP2104 / CP2105 / CP2108, on NodeMCU v2, LilyGO, Heltec and many official dev boards.',
    linux: builtin('Kernel module cp210x.'),
    windows: varies('Windows Update usually installs it; otherwise the Silicon Labs VCP driver.'),
    macos: varies('Recent macOS includes a driver; otherwise the Silicon Labs VCP driver.'),
    chromeos: CROS_SERIAL,
    url: 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers',
  },
  {
    id: 'ftdi', name: 'FTDI FT232R / FT2232 / FT232H / FT-X', vendor: 'Future Technology Devices International', kind: 'tty',
    ids: ['0403:6001', '0403:6010', '0403:6011', '0403:6014', '0403:6015'], module: 'ftdi_sio',
    description: 'Serial and JTAG bridges with high baud rates and hardware break.',
    linux: builtin('Kernel module ftdi_sio.'),
    windows: varies('Windows Update usually installs it; otherwise the FTDI VCP / D2XX package.'),
    macos: builtin('macOS includes an FTDI driver.'),
    chromeos: CROS_SERIAL,
    url: 'https://ftdichip.com/drivers/vcp-drivers/',
  },
  {
    id: 'pl2303', name: 'Prolific PL2303', vendor: 'Prolific Technology Inc.', kind: 'tty',
    ids: ['067b:2303'], module: 'pl2303',
    description: 'Serial adapter cables, GPS modules and older industrial hardware.',
    linux: builtin('Kernel module pl2303.'),
    windows: install('Official Prolific PL2303 driver; counterfeit or old chips may be refused.'),
    macos: varies('May need the Prolific driver.'),
    chromeos: CROS_SERIAL,
    url: 'https://www.prolific.com.tw/US/ShowProduct.aspx?p_id=225&pcid=41',
  },
  {
    id: 'esp-usb', name: 'Espressif native USB-JTAG / Serial', vendor: 'Espressif Systems', kind: 'tty',
    ids: ['303a:1001'], module: 'cdc_acm',
    description: 'The USB peripheral built into newer ESP32 chips (S3, C3, C6, H2), wired straight to D+/D-.',
    linux: builtin('USB CDC-ACM through cdc_acm.'),
    windows: builtin('Windows 10 and 11 use usbser.sys.'),
    macos: builtin('USB CDC-ACM.'),
    chromeos: CROS_CDC,
    url: 'https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-guides/usb-serial-jtag-console.html',
  },
  {
    id: 'pico', name: 'Raspberry Pi Pico serial (RP2040)', vendor: 'Raspberry Pi', kind: 'tty',
    ids: ['2e8a:0005', '2e8a:000a', '2e8a:000c'], module: 'cdc_acm',
    description: 'USB serial from MicroPython, CircuitPython or C/C++ firmware, and the Debug Probe UART.',
    linux: builtin('USB CDC-ACM through cdc_acm.'),
    windows: builtin('Windows 10 and 11 use usbser.sys.'),
    macos: builtin('USB CDC-ACM.'),
    chromeos: CROS_CDC,
    url: 'https://www.raspberrypi.com/documentation/microcontrollers/raspberry-pi-pico.html',
  },
  {
    id: 'arduino', name: 'Arduino Uno / Mega (USB serial)', vendor: 'Arduino', kind: 'tty',
    ids: ['2341:0043', '2341:0042'], module: 'cdc_acm',
    description: 'Official Uno R3 and Mega 2560 R3 boards.',
    linux: builtin('USB CDC-ACM through cdc_acm.'),
    windows: builtin('Windows 10 and 11 use usbser.sys.'),
    macos: builtin('USB CDC-ACM.'),
    chromeos: CROS_CDC,
  },
  {
    id: 'stm32-cdc', name: 'STM32 virtual COM / Flipper Zero', vendor: 'STMicroelectronics', kind: 'tty',
    ids: ['0483:5740', '0483:374b'], module: 'cdc_acm',
    description: 'STM32 firmware CDC ports, the Flipper Zero CLI and the ST-LINK virtual COM port.',
    linux: builtin('USB CDC-ACM through cdc_acm.'),
    windows: varies('CDC ports use usbser.sys; ST-LINK needs the ST driver for its debug interface.'),
    macos: builtin('USB CDC-ACM.'),
    chromeos: CROS_CDC,
  },
  {
    id: 'stm32-dfu', name: 'STM32 DFU bootloader', vendor: 'STMicroelectronics', kind: 'usb',
    ids: ['0483:df11'], module: null,
    description: 'ROM bootloader (BOOT0 held). Not a serial port: flashed over WebUSB.',
    linux: varies('No kernel driver; needs a udev rule for the raw USB device.'),
    windows: install('WinUSB, installed with Zadig.'),
    macos: builtin('No driver needed.'),
    chromeos: CROS_USB,
    url: ZADIG,
  },
  {
    id: 'esp-dfu', name: 'ESP32-S2 / S3 DFU bootloader', vendor: 'Espressif Systems', kind: 'usb',
    ids: ['303a:0002'], module: null,
    description: 'ROM download mode over native USB DFU. Not a serial port.',
    linux: varies('No kernel driver; needs a udev rule for the raw USB device.'),
    windows: install('WinUSB, installed with Zadig.'),
    macos: builtin('No driver needed.'),
    chromeos: CROS_USB,
    url: ZADIG,
  },
  {
    id: 'ch341a', name: 'CH341A programmer (SPI / I2C mode)', vendor: 'WCH', kind: 'usb',
    ids: ['1a86:5512'], module: null,
    description: 'The black or green programmer with the jumper on SPI/I2C. Not a serial port.',
    linux: varies('Needs a udev rule for the raw USB device.'),
    windows: install('WinUSB, installed with Zadig.'),
    macos: builtin('No driver needed.'),
    chromeos: CROS_USB,
    url: ZADIG,
  },
  {
    id: 'hackrf', name: 'HackRF One', vendor: 'Great Scott Gadgets', kind: 'usb',
    ids: ['1d50:6089'], module: null,
    description: 'Software defined radio, used over WebUSB. Not a serial port.',
    linux: varies('Needs a udev rule for the raw USB device.'),
    windows: install('WinUSB, installed with Zadig if not bound already.'),
    macos: builtin('No driver needed.'),
    chromeos: CROS_USB,
    url: ZADIG,
  },
];

/** Flat list of adapters for the rule picker: one per VID:PID. */
export const ADAPTERS = DRIVERS.flatMap((d) => d.ids.map((id) => {
  const [vid, pid] = id.split(':');
  return { key: id, vid, pid, kind: d.kind, name: d.name, driverId: d.id };
}));

export const EXAMPLE_LSUSB = `Bus 001 Device 004: ID 10c4:ea60 Silicon Labs CP210x UART Bridge
Bus 001 Device 005: ID 1a86:7523 QinHeng Electronics CH340 serial converter
Bus 001 Device 007: ID 0483:df11 STMicroelectronics STM Device in DFU Mode
Bus 001 Device 009: ID 303a:1001 Espressif USB JTAG/serial debug unit`;
