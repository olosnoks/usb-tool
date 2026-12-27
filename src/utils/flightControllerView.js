/**
 * flightControllerView.js: pure helpers behind the Flight Controller tool.
 *
 * Turns MSP frames into the view state, explains CLI commands that need a confirmation,
 * and reads saved `diff` / `dump` text (serial ports, comparison of two files).
 * Nothing here talks to hardware.
 */
import {
  MSP,
  decodeStatusEx,
  decodeAttitude,
  decodeRawImu,
  decodeChannels,
  decodeAnalog,
} from './mspProtocol';

export const IMU_HISTORY = 240;

export const EMPTY_DATA = Object.freeze({
  identify: {},
  identifyErr: {},
  status: null,
  attitude: null,
  imu: null,
  imuHistory: [],
  rc: null,
  rcRange: [],
  analog: null,
  motors: null,
  cmdErrors: {},
});

/** Lowest and highest value seen per channel. Zero means "no signal" and is ignored. */
export function trackRange(range, values) {
  return values.map((v, i) => {
    const prev = range[i];
    if (!v) return prev || null;
    return prev ? { min: Math.min(prev.min, v), max: Math.max(prev.max, v) } : { min: v, max: v };
  });
}

const DECODERS = {
  [MSP.STATUS_EX]: (payload, data) => decodeStatusEx(payload, data.identify.variant?.identifier),
  [MSP.ATTITUDE]: decodeAttitude,
  [MSP.RAW_IMU]: decodeRawImu,
  [MSP.RC]: decodeChannels,
  [MSP.ANALOG]: decodeAnalog,
  [MSP.MOTOR]: decodeChannels,
};

const KEYS = {
  [MSP.STATUS_EX]: 'status',
  [MSP.ATTITUDE]: 'attitude',
  [MSP.RAW_IMU]: 'imu',
  [MSP.RC]: 'rc',
  [MSP.ANALOG]: 'analog',
  [MSP.MOTOR]: 'motors',
};

/** New view state after one reply to a polled command. A short payload keeps the old value. */
export function applyFrame(data, cmd, payload) {
  const key = KEYS[cmd];
  if (!key) return data;
  const value = DECODERS[cmd](payload, data);
  if (!value) return { ...data, cmdErrors: { ...data.cmdErrors, [cmd]: `short payload (${payload.length} bytes)` } };
  const next = { ...data, [key]: value };
  if (data.cmdErrors[cmd]) next.cmdErrors = { ...data.cmdErrors, [cmd]: undefined };
  if (key === 'imu') next.imuHistory = [...data.imuHistory.slice(-(IMU_HISTORY - 1)), value];
  if (key === 'rc') next.rcRange = trackRange(data.rcRange, value);
  return next;
}

const SENSOR_NAMES = {
  BTFL: ['ACC', 'BARO', 'MAG', 'GPS', 'RANGEFINDER', 'GYRO'],
  INAV: ['ACC', 'BARO', 'MAG', 'GPS', 'RANGEFINDER', 'OPFLOW', 'PITOT'],
};

/** Sensor presence list, named for the firmware variant when it is known. */
export function sensorList(status, variantId) {
  if (!status) return [];
  const names = SENSOR_NAMES[variantId];
  if (!names) return status.sensors;
  return names.map((name, bit) => ({ name, present: Boolean(status.sensorMask & (1 << bit)) }));
}

const hexWord = (n, width) => `0x${n.toString(16).padStart(width, '0')}`;

/**
 * What the status strip says about arming. Bit numbers are shown, not names: names move between
 * firmware versions, and the CLI `status` command prints the board's own names.
 */
export function armingSummary(status) {
  if (status && status.armingDisableFlags !== undefined) {
    const bits = [];
    for (let i = 0; i < 32; i++) if ((status.armingDisableFlags >>> i) & 1) bits.push(i);
    return {
      tone: bits.length ? 'warn' : 'ok',
      text: bits.length ? `${bits.length} disable flag${bits.length === 1 ? '' : 's'}` : 'No disable flags',
      detail: bits.length ? `bits ${bits.join(', ')} of ${hexWord(status.armingDisableFlags, 8)}` : hexWord(0, 8),
    };
  }
  if (status && status.inavArmingFlags !== undefined) {
    return { tone: 'info', text: hexWord(status.inavArmingFlags, 4), detail: 'INAV arming flag word (raw)' };
  }
  return { tone: 'none', text: '--', detail: status ? 'read identity to decode' : 'no status yet' };
}

const CHANNELS = ['Roll', 'Pitch', 'Yaw', 'Throttle'];

/** MSP_RC order: roll, pitch, yaw, throttle, then the auxiliary channels. */
export function channelName(index) {
  return CHANNELS[index] || `AUX ${index - 3}`;
}

/**
 * CLI lines that reboot the board, move hardware or erase something. Returns null for every
 * other line, else what the confirmation says. `reboots` means the tool leaves CLI mode.
 */
export function riskOfCliCommand(line) {
  const words = String(line).trim().toLowerCase().split(/\s+/);
  const [cmd, ...args] = words;
  if (cmd === 'exit' && args.length === 0) {
    return { title: 'Exiting the CLI reboots the flight controller.', body: 'Anything not saved with save is lost on reboot. The USB serial port may drop and need reconnecting.', button: 'Send exit and reboot', reboots: true };
  }
  if (cmd === 'save') {
    return { title: 'save writes the settings and reboots the flight controller.', body: 'The changes you typed become permanent. Capture diff all first if you want a way back.', button: 'Send save and reboot', reboots: !args.includes('noreboot') };
  }
  if (cmd === 'defaults') {
    const nosave = args.includes('nosave');
    return { title: 'defaults resets the flight controller settings.', body: 'Tune, ports, modes and receiver setup go back to factory values. Capture diff all first if you have not.', button: `Send ${words.join(' ')}`, reboots: !nosave };
  }
  if (cmd === 'bl' || cmd === 'dfu') {
    return { title: 'This reboots the flight controller into its bootloader.', body: 'The serial port disappears until the board is power cycled or flashed.', button: `Send ${words.join(' ')}`, reboots: true };
  }
  if (cmd === 'motor' && args.length >= 2) {
    return { title: 'This command can spin a motor.', body: 'Remove all propellers and keep clear of the craft before you send it.', button: 'Props are off, send it', reboots: false };
  }
  if (cmd === 'dshotprog' || cmd === 'escprog' || cmd === 'serialpassthrough') {
    return { title: 'This command talks to the ESCs or another device directly.', body: 'It can move motors or change ESC settings, and may need a power cycle to leave. Remove all propellers first.', button: 'Props are off, send it', reboots: false };
  }
  if (cmd === 'flash_erase') {
    return { title: 'flash_erase wipes the onboard blackbox log.', body: 'Download any log you want to keep before erasing.', button: 'Erase the log', reboots: false };
  }
  return null;
}

const SECTION_LINE = /^(profile|rateprofile|control_profile|battery_profile|mixer_profile)\s+(\d+)$/i;
const PER_PROFILE = /^(set)\s/i;

/**
 * Settings of a saved `diff` or `dump`: a Map from key to { section, name, value }.
 * `set a = b` is keyed by profile section and name; every other command line is kept whole.
 */
export function parseCliConfig(text) {
  const out = new Map();
  let section = '';
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const head = line.match(SECTION_LINE);
    if (head) {
      section = `${head[1].toLowerCase()} ${head[2]}`;
      continue;
    }
    const set = PER_PROFILE.test(line) && line.match(/^set\s+([A-Za-z0-9_]+)\s*=\s*(.*)$/i);
    if (set) {
      const name = set[1].toLowerCase();
      out.set(`${section}|${name}`, { section, name, value: set[2].trim() });
    } else if (/^(feature|beeper|beacon|serial|aux|adjrange|rxrange|rxfail|vtx|led|color|mode_color|resource|timer|dma|map|mixer|smix|mmix|servo|safehome|osd_layout)\b/i.test(line)) {
      // The command and its first argument identify the entry; feature and beeper are on/off lists.
      const words = line.split(/\s+/);
      const toggle = /^(feature|beeper|beacon)$/i.test(words[0]) && words[1];
      const name = toggle ? `${words[0]} ${words[1].replace(/^-/, '')}` : words.slice(0, 2).join(' ');
      const value = toggle ? (words[1].startsWith('-') ? 'off' : 'on') : words.slice(2).join(' ');
      out.set(`|${name.toLowerCase()}`, { section: '', name: name.toLowerCase(), value });
    }
  }
  return out;
}

/** Differences between two saved configs. `a` / `b` are undefined when the line is missing there. */
export function compareConfigs(textA, textB) {
  const a = parseCliConfig(textA);
  const b = parseCliConfig(textB);
  const rows = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(key);
    const y = b.get(key);
    if (x && y && x.value === y.value) continue;
    const { section, name } = x || y;
    rows.push({ key, section, name, a: x?.value, b: y?.value, change: !x ? 'only in B' : !y ? 'only in A' : 'changed' });
  }
  return rows.sort((p, q) => p.section.localeCompare(q.section) || p.name.localeCompare(q.name));
}

const PORT_FUNCTIONS = {
  1: 'MSP', 2: 'GPS', 4: 'FrSky telemetry', 8: 'HoTT telemetry', 16: 'LTM telemetry', 32: 'SmartPort telemetry',
  64: 'Serial RX', 128: 'Blackbox', 512: 'MAVLink', 1024: 'ESC sensor', 2048: 'VTX SmartAudio', 4096: 'IBUS telemetry', 8192: 'VTX Tramp',
};
// Bits whose meaning is shared by Betaflight and INAV; the rest are named for Betaflight only.
const SHARED_BITS = new Set([1, 2, 64, 128]);

export function portName(id) {
  if (!/^\d+$/.test(id)) return id.toUpperCase();
  const n = Number(id);
  if (n === 20) return 'USB VCP';
  if (n === 30 || n === 31) return `SOFTSERIAL${n - 29}`;
  return n < 10 ? `UART${n + 1}` : `PORT ${n}`;
}

export function portFunctions(mask, variantId) {
  const names = [];
  for (let bit = 0; bit < 31; bit++) {
    const value = 2 ** bit;
    if (Math.floor(mask / value) % 2 === 0) continue;
    const known = variantId === 'INAV' && !SHARED_BITS.has(value) ? undefined : PORT_FUNCTIONS[value];
    names.push(known || `bit ${bit}`);
  }
  return names;
}

/** The `serial <port> <mask> <msp baud> <gps baud> <telemetry baud> <blackbox baud>` lines. */
export function parseSerialPorts(text, variantId) {
  const ports = new Map();
  for (const raw of String(text).split('\n')) {
    const m = raw.trim().match(/^serial\s+(\w+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/i);
    if (!m) continue;
    const [, id, mask, msp, gps, telemetry, blackbox] = m;
    ports.set(id, { id, name: portName(id), mask: Number(mask), functions: portFunctions(Number(mask), variantId), msp, gps, telemetry, blackbox });
  }
  return [...ports.values()];
}

/** Which firmware wrote a saved diff, from its version comment. */
export function variantOfConfig(text) {
  if (/betaflight/i.test(text)) return 'BTFL';
  if (/\binav\b/i.test(text)) return 'INAV';
  return undefined;
}
