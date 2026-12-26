// Pure logic for the Setup tool: symptom checklists, adapter identification and
// the browser capability check.
import { extractVidPid, formatVidPid, parseVidPid } from './usbIds.js';
import { identifyUsbChip } from './usbDatabase.js';
import { ADAPTERS, DISTROS, DRIVERS } from '../data/setupDrivers.js';
import { UDEV_RELOAD_COMMAND, UDEV_VENDORS } from '../data/udevRules.js';

export const SYMPTOMS = [
  { id: 'not-listed', label: 'Device not listed', hint: 'Plugged in, but no port in the browser list' },
  { id: 'permission', label: 'Permission denied', hint: 'The port is there but will not open' },
  { id: 'busy', label: 'Port busy', hint: '"Failed to open serial port"' },
  { id: 'driver', label: 'Wrong driver', hint: 'Another driver owns it, or a yellow triangle' },
  { id: 'sync', label: 'Flasher cannot sync', hint: '"Timed out waiting for packet header"' },
  { id: 'garbage', label: 'Garbage characters', hint: 'The terminal shows unreadable text' },
];

export const DEFAULT_PORT = { linux: '/dev/ttyUSB0', macos: '/dev/cu.usbserial-0001', windows: 'COM3', chromeos: '' };

/** A port name safe to paste into a shell command, else the OS default. */
export function safePort(os, port) {
  const p = String(port || '').trim();
  return /^[A-Za-z0-9/._:-]{1,120}$/.test(p) && !p.startsWith('-') ? p : DEFAULT_PORT[os];
}

export function detectOs(ua = '') {
  if (/CrOS/.test(ua)) return 'chromeos';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua)) return 'macos';
  return 'linux';
}

const step = (title, body, commands = [], goto) => ({ title, body, commands, goto });

const CABLE = step('Check the cable and the port',
  'Many USB cables only charge. Use a cable you know carries data, plug straight into the computer rather than a keyboard or unpowered hub, and check the board lights up.');

const MODULES = 'ch341|cp210x|ftdi_sio|pl2303|cdc_acm';

function linuxSteps(symptom, port, distro) {
  const { group, remove } = distro;
  switch (symptom) {
    case 'not-listed': return [
      CABLE,
      step('See whether USB sees it', 'Run before and after plugging in. No new line means a cable, power or hardware fault, not a driver.', ['lsusb', 'sudo dmesg | tail -n 20']),
      step('Look for the port', 'A serial adapter creates ttyUSB or ttyACM. by-id names stay the same across replugs.', ['ls -l /dev/ttyUSB* /dev/ttyACM*', 'ls -l /dev/serial/by-id/']),
      step('Check the driver is loaded', 'If nothing is listed, load the module for your chip (see the driver matrix).', [`lsmod | grep -E '${MODULES}'`, 'sudo modprobe ch341']),
      step('Stop brltty taking CH340 ports', 'The Braille display daemon can claim a CH340 just after plug-in ("disconnected" follows "attached" in dmesg). Only remove it if you do not use a Braille display.', [remove]),
    ];
    case 'permission': return [
      step('Find which group owns the port', `On this distribution family it is normally ${group}. Use what the command prints.`, [`stat -c '%U %G %a' ${port}`, 'id -nG']),
      step(`Add yourself to ${group}`, 'Log out and back in (or reboot) afterwards: group changes do not reach a running session.', [`sudo usermod -a -G ${group} $USER`]),
      step('Or install a udev rule', 'A per-vendor rule with uaccess gives the person at the machine access without a group change. Build one in the udev rules tab.', [UDEV_RELOAD_COMMAND], 'rules'),
      step('Check the access list', 'With a uaccess rule you should see a user:yourname:rw- line.', [`getfacl ${port}`]),
      step('Sandboxed browser', 'A browser installed as a Snap or Flatpak may not reach devices even when the permissions are right. Try the distribution or vendor package.'),
    ];
    case 'busy': return [
      step('Close other serial programs', 'One program at a time: Arduino Serial Monitor, PlatformIO, Cura, minicom, screen, and other browser tabs using Web Serial.'),
      step('Find who holds the port', 'Both list the process id; quit that program.', [`sudo fuser -v ${port}`, `sudo lsof ${port}`]),
      step('Check ModemManager', 'It probes new serial ports with AT commands. Stop it for a test; the udev rule tells it to ignore listed adapters.', ['systemctl status ModemManager', 'sudo systemctl stop ModemManager'], 'rules'),
      step('Unplug and plug in again', 'This clears a port left claimed by a crashed program.'),
    ];
    case 'driver': return [
      step('See which driver is bound', 'Each interface line ends in Driver=.', ['lsusb -t']),
      step('Show the ids udev matches on', 'Useful when a rule does not apply.', [`udevadm info -a -n ${port}`]),
      step('Serial tools need the kernel driver', 'Web Serial uses /dev/tty*. If the chip has no driver bound, load it.', ['sudo modprobe cp210x']),
      step('WebUSB tools need the interface free', 'WebUSB cannot claim an interface a kernel driver holds. Unload the driver only while you need raw access (example: FTDI), then load it again.', ['sudo modprobe -r ftdi_sio', 'sudo modprobe ftdi_sio']),
    ];
    default: return [];
  }
}

function windowsSteps(symptom, port) {
  switch (symptom) {
    case 'not-listed': return [
      CABLE,
      step('List the ports Windows has', 'Run in PowerShell. Compare before and after plugging in.', ['Get-PnpDevice -Class Ports -PresentOnly', 'Get-CimInstance Win32_SerialPort | Select-Object DeviceID, Name']),
      step('Look for an unrecognised device', 'In Device Manager, a yellow triangle under "Other devices" means the driver is missing. Properties > Details > Hardware Ids shows VID and PID; paste it into Identify.', ['devmgmt.msc'], 'identify'),
      step('Install the chip driver, then rescan', 'Get the driver from the chip maker (driver matrix tab).', ['pnputil /scan-devices'], 'matrix'),
    ];
    case 'permission':
    case 'busy': return [
      step('Close other serial programs', '"Access denied" on a COM port almost always means another program has it: Arduino Serial Monitor, PuTTY, Tera Term, Cura, PlatformIO, or another browser tab.'),
      step('Find likely holders', 'Windows has no built-in command that names the owner of a COM port; this lists the usual suspects.', ["Get-Process | Where-Object ProcessName -match 'arduino|putty|ttermpro|cura|Code|python'"]),
      step('Unplug and plug in again', 'This releases a port left open by a crashed program.'),
    ];
    case 'driver': return [
      step('See what is bound', 'Lists present ports and their instance ids.', ['pnputil /enum-devices /connected /class Ports']),
      step('Install a serial driver from the chip maker', 'Right-click the device in Device Manager > Update driver > Browse my computer, or add the .inf from an elevated prompt.', ['pnputil /add-driver .\\driver.inf /install']),
      step('WebUSB devices need WinUSB (Zadig)', 'In Zadig choose Options > List All Devices, pick only the device you mean (DFU bootloader, programmer, SDR), and select WinUSB. Never do this to a serial adapter you want to keep as a COM port.', [], 'matrix'),
      step('Undo a Zadig change', 'Device Manager > the device > Uninstall device, tick "delete the driver software", then replug.'),
    ];
    default: return [];
  }
}

function macSteps(symptom, port) {
  switch (symptom) {
    case 'not-listed': return [
      CABLE,
      step('Allow the accessory', 'Apple silicon laptops ask before a new USB accessory may connect. Check System Settings > Privacy & Security.'),
      step('See whether USB sees it', 'Either command; look for your VID and PID.', ['system_profiler SPUSBDataType', 'ioreg -p IOUSB -l -w 0']),
      step('Look for the port', 'Use the cu.* node. The tty.* node waits for carrier detect and can hang.', ['ls /dev/cu.*']),
      step('Install the chip maker\'s driver', 'Only if USB sees the chip but no cu.* node appears. Approve it in System Settings if macOS asks.', [], 'matrix'),
    ];
    case 'permission':
    case 'busy': return [
      step('Close other serial programs', 'screen sessions often stay open in a background Terminal window.'),
      step('Find who holds the port', 'Quit the listed process.', [`lsof ${port}`]),
      step('Unplug and plug in again', 'This releases a port left open by a crashed program.'),
    ];
    case 'driver': return [
      step('Check which nodes exist', 'Two nodes for one adapter usually means both a vendor driver and the built-in one are installed.', ['ls /dev/cu.*']),
      step('Keep one driver', 'If you installed a vendor driver you no longer need, remove it with the maker\'s uninstaller and restart.', [], 'matrix'),
    ];
    default: return [];
  }
}

function crosSteps(symptom) {
  switch (symptom) {
    case 'not-listed': return [
      CABLE,
      step('Read the Chrome device log', 'Type this in the address bar, then plug the device in.', ['chrome://device-log']),
      step('Release it from Linux or Android', 'If the USB device is shared with the Linux development environment or an Android app, turn that sharing off in Settings.'),
      step('Know the limit', 'ChromeOS does not let you install drivers. If the chip has no built-in driver, use a board with a different bridge.', [], 'matrix'),
    ];
    case 'permission':
    case 'busy': return [
      step('Close other tabs and apps', 'Another tab, a Chrome app or the Linux environment may hold the port.'),
      step('Check managed-device policy', 'School and work Chromebooks can block serial and USB access.', ['chrome://policy']),
      step('Unplug and plug in again', 'Then press CONNECT and pick the port again.'),
    ];
    case 'driver': return [
      step('There is no driver to change', 'ChromeOS chooses the driver. WebUSB works only for interfaces no system driver has claimed.', ['chrome://device-log']),
    ];
    default: return [];
  }
}

const SYNC_STEPS = [
  CABLE,
  step('Enter download mode by hand', 'Hold BOOT (IO0), press and release RESET (EN), release BOOT. Or hold BOOT while you press "Flash Partitions" and release it once flashing begins.'),
  step('Mind the reset capacitor', 'Many cheap ESP32 boards lack the 10uF capacitor between EN and GND, so the automatic DTR/RTS reset pulse misses. Holding BOOT works around it.'),
  step('Lengthen the reset pulse', 'In the Flasher (ESP ROM mode) raise "Reset Pulse Duration" towards 250 ms, and lower the baud rate.'),
];

const GARBAGE_STEPS = [
  step('Match the baud rate', 'ESP8266 ROM boot messages use 74880 baud; ESP32 usually uses 115200.'),
  step('Let the app find it', 'Open the Baud Hunter panel in the Terminal tool and start a scan.'),
  step('Check the wiring', 'TX goes to RX, grounds are joined, and both sides use the same logic voltage (3.3 V or 5 V).'),
];

export function checklist(symptom, os, { distro = 'debian', port } = {}) {
  if (symptom === 'sync') return SYNC_STEPS;
  if (symptom === 'garbage') return GARBAGE_STEPS;
  const p = safePort(os, port);
  const d = DISTROS.find((x) => x.id === distro) || DISTROS[0];
  if (os === 'windows') return windowsSteps(symptom, p);
  if (os === 'macos') return macSteps(symptom, p);
  if (os === 'chromeos') return crosSteps(symptom);
  return linuxSteps(symptom, p, d);
}

/** The checklist as plain text, for a ticket or a forum post. */
export function checklistText(title, steps, done = new Set()) {
  return [title, ...steps.map((s, i) => [
    `${done.has(i) ? '[x]' : '[ ]'} ${i + 1}. ${s.title}`,
    `    ${s.body}`,
    ...s.commands.map((c) => `    $ ${c}`),
  ].join('\n'))].join('\n');
}

/** The rule list for the picker: vendor-wide presets, ticked adapters not already covered, custom ids. */
export function ruleEntries(picked, allVendors, custom) {
  const covered = (a) => allVendors && a.kind === 'tty' && UDEV_VENDORS.some((v) => v.vid === a.vid);
  return [...(allVendors ? UDEV_VENDORS : []), ...ADAPTERS.filter((a) => picked.has(a.key) && !covered(a)), ...custom];
}

/** A typed "10c4" or "10c4:ea60" as a rule entry, or null. */
export function parseCustomId(text, kind) {
  const id = parseVidPid(text);
  if (!id) return null;
  const [vid, pid = null] = formatVidPid(id.vid, id.pid).split(':');
  return { vid, pid, kind };
}

/** Match a chip in the matrix. */
export function driverFor(key) {
  return DRIVERS.find((d) => d.ids.includes(key)) || null;
}

/**
 * Find every VID:PID in pasted text (lsusb, Device Manager hardware ids, dmesg,
 * udev). Returns [{ key, vid, pid, line, chip, known, driver, adapter }].
 */
export function identifyAdapters(text) {
  const seen = new Map();
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    // dmesg prints the two ids as separate words.
    const dmesg = /idVendor=([0-9a-f]{4}), idProduct=([0-9a-f]{4})/i.exec(line);
    const id = dmesg ? { vid: parseInt(dmesg[1], 16), pid: parseInt(dmesg[2], 16) } : extractVidPid(line);
    if (!id) return;
    const key = formatVidPid(id.vid, id.pid);
    if (seen.has(key)) return;
    const info = identifyUsbChip(id.vid, id.pid);
    const driver = driverFor(key);
    const [vid, pid] = key.split(':');
    seen.set(key, {
      key, vid, pid, line: i + 1,
      chip: info.known ? info.chip : driver?.name || 'Not in the curated list',
      known: info.known || !!driver,
      driver,
      adapter: ADAPTERS.find((a) => a.key === key) || null,
    });
  });
  return [...seen.values()];
}

/**
 * Which device APIs this page can use, and why not.
 * env: { nav, secure } (defaults to the real browser).
 */
export function browserCapabilities(env = {}) {
  const nav = env.nav || (typeof navigator !== 'undefined' ? navigator : {});
  const secure = env.secure ?? (typeof window !== 'undefined' ? window.isSecureContext !== false : true);
  const ua = nav.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua);
  const android = /Android/.test(ua);
  return [
    { id: 'serial', label: 'Web Serial', prop: 'serial', use: 'Terminal, flashers and every COM-port tool' },
    { id: 'usb', label: 'WebUSB', prop: 'usb', use: 'DFU, ADB, programmers, raw USB' },
    { id: 'hid', label: 'WebHID', prop: 'hid', use: 'HID inspector, security keys, CMSIS-DAP v1' },
    { id: 'bluetooth', label: 'Web Bluetooth', prop: 'bluetooth', use: 'BLE explorer' },
  ].map((api) => {
    const ok = secure && !!nav[api.prop];
    let reason = 'Available. The browser asks which device each time you grant a new one.';
    if (!secure) reason = 'This page is not a secure context. Open it over https or from localhost.';
    else if (!ok && ios) reason = 'Browsers on iPhone and iPad do not offer this.';
    else if (!ok && android && api.prop !== 'usb') reason = 'Not offered by this browser on Android. WebUSB with an OTG cable is the usual route.';
    else if (!ok) reason = `This browser does not expose navigator.${api.prop}. Desktop Chrome, Edge and Opera do.`;
    else if (api.prop === 'bluetooth' && /Linux/.test(ua) && !android && !/CrOS/.test(ua)) {
      reason = 'Present. On Linux, Chrome may also need chrome://flags/#enable-experimental-web-platform-features.';
    }
    return { ...api, ok, reason };
  });
}

/** Devices this site was already allowed to use. Never opens a chooser. */
export async function grantedDevices(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const out = [];
  const add = (api, vid, pid, name) => {
    if (vid == null) return;
    const key = formatVidPid(vid, pid ?? 0);
    out.push({ api, key, name: name || identifyUsbChip(vid, pid).chip, driver: driverFor(key) });
  };
  try {
    for (const port of (await nav.serial?.getPorts?.()) || []) {
      const i = port.getInfo?.() || {};
      add('Serial', i.usbVendorId, i.usbProductId);
    }
  } catch { /* blocked by policy: report nothing for this API */ }
  for (const [api, list] of [['USB', nav.usb], ['HID', nav.hid]]) {
    try {
      for (const d of (await list?.getDevices?.()) || []) add(api, d.vendorId, d.productId, d.productName);
    } catch { /* same */ }
  }
  return out;
}
