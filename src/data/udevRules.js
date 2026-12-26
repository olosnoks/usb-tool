// Linux udev rule for USB serial adapters and dev boards.
//
// Safe by design: one rule per USB vendor (not every tty), no world-writable
// device nodes. TAG+="uaccess" gives the user who is logged in at the machine
// access through a systemd ACL; GROUP + MODE="0660" is the fallback for ssh /
// headless sessions (add yourself to that group). ID_MM_DEVICE_IGNORE keeps
// ModemManager from probing the port.
//
// The file name must sort before 73-seat-late.rules: that file is what turns
// TAG+="uaccess" into an ACL, so a tag added by a later file does nothing.
//
// UDEV_SETUP_COMMAND is the single source of truth: the Setup tab displays this
// exact string and the copy button copies this exact string.

export const UDEV_RULES_FILE = '70-usb-serial-tools.rules';
export const UDEV_RULES_PATH = `/etc/udev/rules.d/${UDEV_RULES_FILE}`;
export const UDEV_RELOAD_COMMAND = 'sudo udevadm control --reload-rules && sudo udevadm trigger';

export const UDEV_VENDORS = [
  { vid: '1a86', name: 'WCH CH340 / CH341 / CH9102' },
  { vid: '10c4', name: 'Silicon Labs CP210x' },
  { vid: '0403', name: 'FTDI' },
  { vid: '067b', name: 'Prolific PL2303' },
  { vid: '303a', name: 'Espressif native USB' },
  { vid: '2e8a', name: 'Raspberry Pi (Pico, RP2040 / RP2350)' },
  { vid: '0483', name: 'STMicroelectronics (Flipper Zero, Blue Pill USB CDC)' },
];

// Which device node a rule grants: a serial port, the raw USB device (WebUSB,
// libusb, DFU) or a HID node (WebHID).
export const RULE_KINDS = ['tty', 'usb', 'hidraw'];
export const UDEV_GROUPS = ['dialout', 'uucp', 'plugdev'];
export const UDEV_MODES = ['0660', '0600'];

const HEX4 = /^[0-9a-f]{4}$/;

/** One rule line. `pid` null/absent means every product of the vendor. */
export function udevRule({ vid, pid, kind = 'tty' }, { group = 'dialout', mode = '0660', uaccess = true, mmIgnore = true } = {}) {
  if (!HEX4.test(vid) || (pid != null && !HEX4.test(pid))) throw new Error(`Not a 4-digit hex USB id: ${vid}:${pid ?? ''}`);
  if (!UDEV_GROUPS.includes(group)) throw new Error(`Unknown group: ${group}`);
  if (!UDEV_MODES.includes(mode)) throw new Error(`Unsupported mode: ${mode}`);
  // ATTR matches the USB device itself; ATTRS also searches the parents of a tty or hidraw node.
  const attr = kind === 'usb' ? 'ATTR' : 'ATTRS';
  const parts = {
    tty: ['SUBSYSTEM=="tty"'],
    usb: ['SUBSYSTEM=="usb"', 'ENV{DEVTYPE}=="usb_device"'],
    hidraw: ['SUBSYSTEM=="hidraw"'],
  }[kind];
  if (!parts) throw new Error(`Unknown rule kind: ${kind}`);
  const out = [...parts, `${attr}{idVendor}=="${vid}"`];
  if (pid != null) out.push(`${attr}{idProduct}=="${pid}"`);
  if (uaccess) out.push('TAG+="uaccess"');
  out.push(`GROUP="${group}"`, `MODE="${mode}"`);
  if (mmIgnore && kind === 'tty') out.push('ENV{ID_MM_DEVICE_IGNORE}="1"');
  return out.join(', ');
}

/** A rules file for a list of { vid, pid?, kind?, name? }. */
export function buildRulesFile(entries, options = {}) {
  const uaccess = options.uaccess !== false;
  const lines = [
    '# USB serial adapters and dev boards: per-vendor, no world-writable ports.',
    uaccess
      ? '# uaccess: the user logged in at the machine gets access. GROUP/MODE: fallback for ssh sessions.'
      : '# Access by GROUP/MODE only: add your user to the group, then log out and back in.',
  ];
  for (const e of entries) {
    if (e.name) lines.push(`# ${String(e.name).replace(/[^\x20-\x7e]/g, ' ')}`);
    lines.push(udevRule(e, options));
  }
  return lines.join('\n');
}

export function buildUdevRules(vendors = UDEV_VENDORS, group = 'dialout') {
  return buildRulesFile(vendors, { group });
}

/** One paste that writes the file and reloads udev. */
export function installCommand(rulesText) {
  return [`sudo tee ${UDEV_RULES_PATH} >/dev/null <<'EOF'`, rulesText, 'EOF', UDEV_RELOAD_COMMAND].join('\n');
}

export const UDEV_RULES_TEXT = buildUdevRules();

export const UDEV_SETUP_COMMAND = installCommand(UDEV_RULES_TEXT);

export const DIALOUT_COMMAND = 'sudo usermod -a -G dialout $USER';
