// Read-only eFuse summary for the Silicon Memory Dump tool (a subset of what
// `espefuse.py summary` prints). Register maps exist for the ESP32, ESP32-S3
// and ESP32-C3 only. Key blocks are never read, and nothing here can burn a fuse.

const range = (prefix, base, count) =>
  Array.from({ length: count }, (_, i) => [`${prefix}${i}`, base + 4 * i]);

const s3c3Registers = (base) => [
  ['WR_DIS', base + 0x2c],
  ...range('DATA', base + 0x30, 5),
  ...range('BLK1_W', base + 0x44, 6),
  ...range('BLK3_W', base + 0x7c, 8)
];

const REGISTERS = {
  'ESP32': [...range('W', 0x3ff5a000, 7), ...range('BLK3_W', 0x3ff5a078, 8)],
  'ESP32-S3': s3c3Registers(0x60007000),
  'ESP32-C3': s3c3Registers(0x60008800)
};

/** [name, address] pairs to read for a chip family, or null if there is no map. */
export function efuseRegisters(family) {
  return REGISTERS[family] || null;
}

/** Read every mapped register through an esptool-js style `readReg(address)`. */
export async function readEfuseWords(family, readReg) {
  const regs = efuseRegisters(family);
  if (!regs) return null;
  const words = {};
  for (const [name, address] of regs) words[name] = (await readReg(address)) >>> 0;
  return words;
}

const bits = (word, lo, len = 1) => (word >>> lo) % (2 ** len);
export const popcount = (n) => (n >>> 0).toString(2).split('1').length - 1;
const hexWord = (w) => w.toString(16).toUpperCase().padStart(8, '0');

export const KEY_PURPOSES = [
  'USER', 'RESERVED', 'XTS_AES_256_KEY_1', 'XTS_AES_256_KEY_2', 'XTS_AES_128_KEY', 'HMAC_DOWN_ALL',
  'HMAC_DOWN_JTAG', 'HMAC_DOWN_DIGITAL_SIGNATURE', 'HMAC_UP', 'SECURE_BOOT_DIGEST0',
  'SECURE_BOOT_DIGEST1', 'SECURE_BOOT_DIGEST2'
];

function row(block, word, name, lo, len, words, meaning) {
  const raw = bits(words[word], lo, len);
  const at = `${word}[${len > 1 ? `${lo + len - 1}:${lo}` : lo}]`;
  const [value, text, tone = 'info'] = meaning(raw);
  return { block, name, at, raw, value, meaning: text, tone };
}

const flag = (set, unset) => (raw) => (raw ? ['1', set[0], set[1] || 'warn'] : ['0', unset[0], unset[1] || 'info']);
const cryptCount = (raw) => [
  `0b${raw.toString(2)}`,
  popcount(raw) % 2 ? 'Odd number of bits set: flash encryption is ON' : 'Even number of bits set: flash encryption is off',
  popcount(raw) % 2 ? 'ok' : 'warn'
];
const readProtect = (label) => (raw) => (raw
  ? ['1', `${label} cannot be read by software`, 'ok']
  : ['0', `${label} is readable by software`]);

function userData(words, block, rows) {
  for (let i = 0; i < 8; i++) {
    const w = words[`BLK3_W${i}`];
    rows.push({ block, name: `USER_DATA_${i}`, at: `BLK3_W${i}`, raw: w, value: hexWord(w), meaning: w ? 'Programmed' : 'Blank', tone: 'info' });
  }
}

function esp32Rows(w) {
  const b0 = 'BLOCK0 system';
  const rows = [
    row(b0, 'W0', 'WR_DIS', 0, 16, w, (r) => [`0x${r.toString(16)}`, r ? 'Some fuses are write-protected' : 'No fuses are write-protected']),
    row(b0, 'W0', 'BLK1 read protect', 16, 1, w, readProtect('BLOCK1')),
    row(b0, 'W0', 'BLK2 read protect', 17, 1, w, readProtect('BLOCK2')),
    row(b0, 'W0', 'BLK3 read protect', 18, 1, w, readProtect('BLOCK3')),
    row(b0, 'W0', 'FLASH_CRYPT_CNT', 20, 7, w, cryptCount),
    row(b0, 'W0', 'UART_DOWNLOAD_DIS', 27, 1, w, flag(['ROM UART download disabled (rev 3+)', 'ok'], ['ROM UART download allowed'])),
    row(b0, 'W3', 'DIS_APP_CPU', 0, 1, w, flag(['Second core disabled', 'info'], ['Both cores available'])),
    row(b0, 'W3', 'DIS_BT', 1, 1, w, flag(['Bluetooth disabled', 'info'], ['Bluetooth available'])),
    row(b0, 'W3', 'CHIP_PACKAGE', 9, 3, w, (r) => [String(r), 'Package code (low 3 bits)']),
    row(b0, 'W3', 'CHIP_REV1', 15, 1, w, (r) => [String(r), 'Silicon revision bit']),
    row(b0, 'W4', 'ADC_VREF', 8, 5, w, (r) => [String(r), r ? 'Factory ADC reference stored' : 'No ADC reference stored']),
    row(b0, 'W4', 'XPD_SDIO_FORCE', 16, 1, w, flag(['Flash voltage forced by eFuse', 'info'], ['Flash voltage set by the MTDI strap'])),
    row(b0, 'W4', 'XPD_SDIO_TIEH', 15, 1, w, (r) => [String(r), r ? 'VDD_SDIO 3.3 V when forced' : 'VDD_SDIO 1.8 V when forced']),
    row(b0, 'W5', 'CHIP_REV2', 20, 1, w, (r) => [String(r), 'Silicon revision bit']),
    row(b0, 'W6', 'CODING_SCHEME', 0, 2, w, (r) => [String(r), ['None', '3/4', 'Repeat', 'Invalid'][r]]),
    row(b0, 'W6', 'CONSOLE_DEBUG_DISABLE', 2, 1, w, flag(['ROM BASIC console disabled', 'ok'], ['ROM BASIC console enabled'])),
    row(b0, 'W6', 'ABS_DONE_0', 4, 1, w, flag(['Secure boot V1 ON', 'ok'], ['Secure boot V1 off', 'warn'])),
    row(b0, 'W6', 'ABS_DONE_1', 5, 1, w, flag(['Secure boot V2 ON', 'ok'], ['Secure boot V2 off', 'warn'])),
    row(b0, 'W6', 'JTAG_DISABLE', 6, 1, w, flag(['JTAG disabled', 'ok'], ['JTAG enabled', 'warn'])),
    row(b0, 'W6', 'DISABLE_DL_ENCRYPT', 7, 1, w, flag(['Encrypt in download mode disabled', 'ok'], ['Encrypt allowed in download mode'])),
    row(b0, 'W6', 'DISABLE_DL_DECRYPT', 8, 1, w, flag(['Decrypt in download mode disabled', 'ok'], ['Decrypt allowed in download mode'])),
    row(b0, 'W6', 'DISABLE_DL_CACHE', 9, 1, w, flag(['Cache disabled in download mode', 'ok'], ['Cache allowed in download mode']))
  ];
  userData(w, 'BLOCK3 user data', rows);
  return rows;
}

function s3c3Rows(w, family) {
  const b0 = 'BLOCK0 system';
  const sec = 'BLOCK0 security';
  const keys = 'BLOCK0 key slots';
  const rows = [
    row(b0, 'WR_DIS', 'WR_DIS', 0, 32, w, (r) => [`0x${r.toString(16)}`, r ? 'Some fuses are write-protected' : 'No fuses are write-protected']),
    row(b0, 'DATA0', 'RD_DIS', 0, 7, w, (r) => [`0x${r.toString(16)}`, r ? 'Some blocks are read-protected' : 'No blocks are read-protected']),
    row(b0, 'DATA0', 'DIS_ICACHE', 8, 1, w, flag(['Instruction cache disabled'], ['Instruction cache enabled'])),
    row(b0, 'DATA0', 'DIS_FORCE_DOWNLOAD', 12, 1, w, flag(['Forced download boot disabled', 'ok'], ['Software can force download boot'])),
    row(b0, 'DATA0', 'DIS_TWAI', 14, 1, w, flag(['TWAI (CAN) disabled'], ['TWAI (CAN) available'])),
    row(sec, 'DATA0', 'SOFT_DIS_JTAG', 16, 3, w, (r) => (popcount(r) % 2
      ? [`0b${r.toString(2)}`, 'JTAG soft-disabled (HMAC can re-enable it)', 'ok']
      : [`0b${r.toString(2)}`, 'JTAG not soft-disabled'])),
    row(sec, 'DATA0', 'DIS_PAD_JTAG', 19, 1, w, flag(['Pad JTAG disabled permanently', 'ok'], ['Pad JTAG not disabled', 'warn'])),
    row(sec, 'DATA0', 'DIS_DOWNLOAD_MANUAL_ENCRYPT', 20, 1, w, flag(['Manual encrypt in download mode disabled', 'ok'], ['Manual encrypt allowed in download mode'])),
    row(sec, 'DATA1', 'SPI_BOOT_CRYPT_CNT', 18, 3, w, cryptCount),
    ...[0, 1, 2].map((i) => row(sec, 'DATA1', `SECURE_BOOT_KEY_REVOKE${i}`, 21 + i, 1, w,
      flag([`Secure boot key digest ${i} revoked`], [`Digest ${i} not revoked`]))),
    row(sec, 'DATA2', 'SECURE_BOOT_EN', 20, 1, w, flag(['Secure boot ON', 'ok'], ['Secure boot off', 'warn'])),
    row(sec, 'DATA2', 'SECURE_BOOT_AGGRESSIVE_REVOKE', 21, 1, w, flag(['Aggressive key revocation', 'ok'], ['Conservative key revocation'])),
    row(sec, 'DATA3', 'DIS_DOWNLOAD_MODE', 0, 1, w, flag(['ROM download mode disabled', 'ok'], ['ROM download mode available'])),
    row(sec, 'DATA3', 'DIS_DIRECT_BOOT', 1, 1, w, flag(['Direct boot disabled', 'ok'], ['Direct boot allowed'])),
    row(sec, 'DATA3', 'ENABLE_SECURITY_DOWNLOAD', 5, 1, w, flag(['Secure download mode ON', 'ok'], ['Full download mode']))
  ];
  if (family === 'ESP32-S3') {
    rows.splice(3, 0, row(b0, 'DATA0', 'DIS_DCACHE', 9, 1, w, flag(['Data cache disabled'], ['Data cache enabled'])));
  }
  const slots = [['DATA1', 24], ['DATA1', 28], ['DATA2', 0], ['DATA2', 4], ['DATA2', 8], ['DATA2', 12]];
  slots.forEach(([word, lo], i) => {
    const purpose = row(keys, word, `KEY_PURPOSE_${i}`, lo, 4, w, (r) => [String(r), KEY_PURPOSES[r] || 'Unknown purpose']);
    const protectedSlot = bits(w.DATA0, i, 1);
    purpose.meaning += protectedSlot ? ' (key read-protected)' : '';
    rows.push(purpose);
  });
  userData(w, 'BLOCK3 user data', rows);
  return rows;
}

/** Decoded rows for the eFuse table: { block, name, at, raw, value, meaning, tone }. */
export function decodeEfuses(family, words) {
  if (!words || !efuseRegisters(family)) return [];
  return family === 'ESP32' ? esp32Rows(words) : s3c3Rows(words, family);
}

/**
 * The four security lamps. Each is { state: 'on' | 'off' | 'unknown', detail }.
 * `securityInfo` is esptool-js's ROM security-info answer (newer chips only);
 * eFuse words win when both exist. Nothing known means 'unknown', never 'off'.
 */
export function securityState(family, words, securityInfo) {
  const flags = securityInfo?.parsedFlags;
  const unknown = { state: 'unknown', detail: 'Not readable on this chip' };
  const lamp = (on, onText, offText) => ({ state: on ? 'on' : 'off', detail: on ? onText : offText });
  const out = { secureBoot: unknown, flashEncryption: unknown, jtagLock: unknown, downloadLock: unknown };
  if (words && family === 'ESP32') {
    const v1 = bits(words.W6, 4), v2 = bits(words.W6, 5);
    out.secureBoot = lamp(v1 || v2, v2 ? 'Secure boot V2' : 'Secure boot V1', 'Unsigned images boot');
    out.flashEncryption = lamp(popcount(bits(words.W0, 20, 7)) % 2, 'Flash contents are ciphertext', 'Flash is stored in the clear');
    out.jtagLock = lamp(bits(words.W6, 6), 'JTAG disabled', 'JTAG open');
    out.downloadLock = lamp(bits(words.W0, 27), 'UART download disabled', 'UART download open');
  } else if (words && efuseRegisters(family)) {
    const soft = popcount(bits(words.DATA0, 16, 3)) % 2;
    const hard = bits(words.DATA0, 19);
    out.secureBoot = lamp(bits(words.DATA2, 20), 'Signed images only', 'Unsigned images boot');
    out.flashEncryption = lamp(popcount(bits(words.DATA1, 18, 3)) % 2, 'Flash contents are ciphertext', 'Flash is stored in the clear');
    out.jtagLock = lamp(hard || soft, hard ? 'Pad JTAG disabled' : 'JTAG soft-disabled', 'JTAG open');
    const secure = bits(words.DATA3, 5);
    out.downloadLock = lamp(bits(words.DATA3, 0) || secure, secure ? 'Secure download mode' : 'ROM download disabled', 'ROM download open');
  } else if (flags) {
    out.secureBoot = lamp(flags.SECURE_BOOT_EN, 'Signed images only', 'Unsigned images boot');
    out.flashEncryption = lamp(popcount(securityInfo.flashCryptCnt) % 2, 'Flash contents are ciphertext', 'Flash is stored in the clear');
    out.jtagLock = lamp(flags.HARD_DIS_JTAG || flags.SOFT_DIS_JTAG, 'JTAG disabled', 'JTAG open');
    out.downloadLock = lamp(flags.SECURE_DOWNLOAD_ENABLE, 'Secure download mode', 'ROM download open');
  }
  return out;
}
