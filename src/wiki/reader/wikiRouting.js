import { WIKI_ARTICLES } from '../wikiArticles';

/** Sidebar / window tool id → article id, where the article's own toolId is not enough. */
export const TOOL_TO_ARTICLE_MAP = {
  // Core
  workspace: 'workspace',
  terminal: 'terminal',
  flasher: 'flasher',
  hardware: 'hardware',
  'bruce-suite': 'bruce-suite',
  marauder: 'marauder',

  // Analysis & Protocols
  'packet-analyzer': 'packet-analyzer',
  hex: 'packet-analyzer',
  packets: 'packet-analyzer',
  kismet: 'packet-analyzer',
  'logic-analyzer': 'logic-analyzer',
  'can-bus': 'can-bus',
  'bus-explorer': 'bus-explorer',
  'modbus-rtu': 'modbus-rtu',
  plotter: 'plotter',
  bridge: 'bridge',
  usbtmc: 'usbtmc',
  cyberchef: 'cyberchef-workbench',

  // RF & Wireless
  'alfa-wifi': 'alfa-wifi',
  'wifi-scanner': 'alfa-wifi',
  flipper: 'flipper',
  proxmark: 'proxmark',
  'rfid-nfc': 'proxmark',
  mayhem: 'mayhem',
  wardrive: 'wardrive',
  ubx: 'wardrive',
  'warhog-piglet': 'piglet-suite',
  'warhog-sd': 'piglet-suite',
  'warhog-config': 'piglet-suite',
  'warhog-console': 'piglet-suite',
  'warhog-flasher': 'piglet-suite',
  'warhog-pinouts': 'piglet-suite',
  'wardrive-generator': 'wardrive-generator',
  ble: 'ble',

  // Hardware & Programmers
  ducky: 'ducky',
  'payload-studio': 'ducky',
  programmers: 'programmers',
  ch341a: 'ch341a',
  'cmsis-dap': 'cmsis-dap',
  'jtag-programmer': 'jtag-programmer',
  'avr-isp': 'avr-isp',
  'usb-pd': 'usb-pd',
  dfu: 'dfu',
  fastboot: 'fastboot',
  adb: 'adb',
  'rocketgod-suite': 'rocketgod-suite',

  // Utilities
  micropython: 'micropython',
  improv: 'improv',
  telemetry: 'telemetry',
  alerts: 'alerts',
  automation: 'automation',
  autopsy: 'autopsy',
  'esp-dump': 'esp-dump',
  'usb-descriptors': 'usb-descriptors',
  hid: 'hid',
  'usb-rea': 'usb-rea',
  'mass-storage': 'mass-storage',
  ptp: 'ptp',
  fido2: 'fido2',

  // Sidebar tools that share another tool's article
  'http-workbench': 'web-request-toolkit',
  'web-analyzer': 'web-security-scanner',
  'url-inspector': 'web-security-scanner',
  'owasp-zap': 'web-security-scanner',
  'crtsh-finder': 'crtsh-finder',
  'ip-calculator': 'ip-calculator',
  'osint-clients': 'osint-clients',
  android: 'adb',
  'usb-inspector': 'usb-descriptors',

  // Crypto & data tools
  'hash-calculator': 'hash-calculator',
  'jwt-inspector': 'jwt-inspector',
  'regex-tester': 'regex-tester',
  'db-browser': 'db-browser',

  // Reference & Setup
  setup: 'setup',
  troubleshooting: 'troubleshooting',
  'session-log': 'session-log',
  pinouts: 'pinouts-reference',
  'pinouts-reference': 'pinouts-reference',
  'pinouts-modal': 'pinouts-reference',
  intel: 'chip-intelligence',
  'chip-intelligence': 'chip-intelligence',
  'intel-modal': 'chip-intelligence',
  // 30 added tools: each has its own article
  'arduino-uploader': 'arduino-uploader',
  'at-modem': 'at-modem',
  'binary-decoder': 'binary-decoder',
  'bit-converter': 'bit-converter',
  'bt-hci-log': 'bt-hci-log',
  'crc-reverse': 'crc-reverse',
  'electronics-calc': 'electronics-calc',
  'elf-size': 'elf-size',
  'elrs-crsf': 'elrs-crsf',
  'esp-backtrace': 'esp-backtrace',
  'esp-partition-editor': 'esp-partition-editor',
  'fc-configurator': 'fc-configurator',
  'firmware-analyzer': 'firmware-analyzer',
  'firmware-converter': 'firmware-converter',
  'fpga-programmer': 'fpga-programmer',
  'gcode-sender': 'gcode-sender',
  'i2c-address-ref': 'i2c-address-ref',
  'input-tester': 'input-tester',
  'ism-decoder': 'ism-decoder',
  'keyboard-tester': 'keyboard-tester',
  'meshtastic': 'meshtastic',
  'midi-monitor': 'midi-monitor',
  'mqtt-client': 'mqtt-client',
  'picoboot': 'picoboot',
  'power-profiler': 'power-profiler',
  'rnode-lora': 'rnode-lora',
  'rtl-sdr': 'rtl-sdr',
  'smartcard': 'smartcard',
  'usb-power-meter': 'usb-power-meter',
  'web-nfc': 'web-nfc',
};

const byId = (id) => WIKI_ARTICLES.find((a) => a.id === id);
const home = () => byId('workspace') || WIKI_ARTICLES[0];

export function resolveArticleForTool(target) {
  if (!target || target === 'workspace') return home();
  const q = String(target).trim().toLowerCase();

  // 1. Explicit tool map
  const mapped = byId(TOOL_TO_ARTICLE_MAP[q]);
  if (mapped) return mapped;

  // 2. Direct ID or toolId match
  const direct = WIKI_ARTICLES.find((a) => a.id.toLowerCase() === q || (a.toolId && a.toolId.toLowerCase() === q));
  if (direct) return direct;

  // 3. Fallback without instance suffix (e.g. "ducky#2" -> "ducky")
  return byId(TOOL_TO_ARTICLE_MAP[q.split('#')[0]]) || home();
}

/**
 * What the address bar asks for. `?article=` wins over `?tool=`; with either of
 * them the hash names a heading. A hash on its own is the old `#tool=x` / `#x` form.
 */
export function parseWikiLocation(search, hash) {
  const params = new URLSearchParams(search || '');
  let anchor = String(hash || '').replace(/^#/, '');
  try { anchor = decodeURIComponent(anchor); } catch { /* keep the raw text */ }
  let target = params.get('article') || params.get('tool');
  if (anchor.startsWith('tool=')) {
    target = target || anchor.slice(5);
    anchor = '';
  } else if (!target && anchor) {
    target = anchor;
    anchor = '';
  }
  return { target: target || null, slug: anchor || null };
}

export function readWikiLocation() {
  if (typeof window === 'undefined') return { target: null, slug: null };
  return parseWikiLocation(window.location.search, window.location.hash);
}

/** Canonical deep link. Always by article id: several articles share a toolId. */
export const articleHref = (articleId, slug) =>
  `?article=${encodeURIComponent(articleId)}${slug ? `#${encodeURIComponent(slug)}` : ''}`;
