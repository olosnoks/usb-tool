/**
 * The "Load example" tag for the Web NFC tool: made-up records, encoded and then
 * decoded by the same code that handles real tags. Nothing here came from hardware.
 */

export const SAMPLE_SERIAL = '00:11:22:33:44:55:66';
export const SAMPLE_WIFI_KEY = 'example-passphrase';
export const SAMPLE_TAG_TYPE = 'ntag215';
export const SAMPLE_AT = '2026-01-15T10:30:00.000Z';

/** Composer specs for the example tag, in writing order. */
export const SAMPLE_SPECS = [
  { kind: 'url', uri: 'https://www.example.com/welcome' },
  { kind: 'text', text: 'Workshop bench 3: tap to join the guest Wi-Fi', lang: 'en' },
  { kind: 'wifi', ssid: 'Example-Guest', key: SAMPLE_WIFI_KEY, auth: 'wpa2', encryption: 'aes' },
  { kind: 'vcard', name: 'Alex Example', org: 'Example Makerspace', title: 'Technician', phone: '+1 555 0100', email: 'alex@example.com', vurl: 'https://example.com' },
  { kind: 'android', pkg: 'com.example.app' },
];

/** What the example puts in the decoder: a Type 2 TLV with a link and a note, no password. */
export const SAMPLE_DECODE_HEX = '03 2a 91 01 0c 55 02 65 78 61 6d 70 6c 65 2e 63 6f 6d 51 01 16 54 02 65 6e 45 78 61 6d 70 6c 65 20 73 68 65 6c 66 20 6c 61 62 65 6c fe';
