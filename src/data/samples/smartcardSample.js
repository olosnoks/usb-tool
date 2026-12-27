/**
 * Sample card for the Smart Card tool: invented, generic data so every panel can
 * be explored without a reader. No real card, serial number or account data.
 */
import { parseHex, toHex } from '../../utils/smartcardTools.js';

const h = (t) => toHex(parseHex(t));
const ascii = (s) => toHex(Array.from(s, (c) => c.charCodeAt(0)));
const tlv = (tag, ...values) => {
  const body = parseHex(values.join(' '));
  return `${tag} ${toHex([body.length])} ${toHex(body)}`;
};

// T=1 card with compact-TLV historical bytes "SAMPLE"; TCK is computed.
const ATR_BODY = parseHex(`3B 9D 96 81 31 FE 45 80 31 80 66 ${ascii('SAMPLE')} 82 90 00`);
export const SAMPLE_ATR = toHex([...ATR_BODY, ATR_BODY.slice(1).reduce((x, b) => x ^ b, 0)]);

const PIV_AID = 'A0 00 00 03 08 00 00 10 00 01 00';
const PIV_FCI = tlv('61', tlv('4F', '00 00 10 00 01 00'), tlv('79', tlv('4F', 'A0 00 00 03 08')), tlv('50', ascii('SAMPLE PIV')));
const CHUID = tlv('53',
  tlv('30', '00 '.repeat(25)), tlv('34', '00 '.repeat(16)), tlv('35', ascii('20300101')), 'FE 00');
const PGP_FCI = tlv('6F', tlv('84', 'D2 76 00 01 24 01'), tlv('A5', tlv('50', ascii('SAMPLE OPENPGP'))));
const NDEF_FCI = tlv('6F', tlv('84', 'D2 76 00 00 85 01 01'));

const select = (aid) => h(`00 A4 04 00 ${toHex([parseHex(aid).length])} ${aid} 00`);
const sw = (data, status = '90 00') => h(`${data} ${status}`);

/** Command hex (spaced) to reply hex. */
export const SAMPLE_REPLIES = {
  [select(PIV_AID)]: `61 ${toHex([parseHex(PIV_FCI).length])}`,
  [h(`00 C0 00 00 ${toHex([parseHex(PIV_FCI).length])}`)]: sw(PIV_FCI),
  [h('00 20 00 80')]: '63 C3',
  [h('00 CB 3F FF 05 5C 03 5F C1 02 00')]: sw(CHUID),
  [select('D2 76 00 01 24 01')]: sw(PGP_FCI),
  [h('00 CA 00 4F 00')]: sw('D2 76 00 01 24 01 03 04 00 00 00 00 00 00 00 00'),
  [select('D2 76 00 00 85 01 01')]: sw(NDEF_FCI),
};

/** The reply of the sample card. It checks no PIN and stores nothing. */
export function sampleReply(command) {
  const c = parseHex(toHex(command instanceof Uint8Array ? command : parseHex(command)));
  const key = toHex(c);
  if (SAMPLE_REPLIES[key]) return SAMPLE_REPLIES[key];
  if (c[1] === 0x20 && c.length > 5) return '90 00'; // any PIN is "accepted": nothing is compared
  if (c[1] === 0xa4) return '6A 82';
  return '6D 00';
}

/** The exchanges already in the history when the sample is loaded. */
export const SAMPLE_SCRIPT = [
  select('A0 00 00 00 03 10 10'),
  select(PIV_AID),
  h(`00 C0 00 00 ${toHex([parseHex(PIV_FCI).length])}`),
  h('00 20 00 80'),
  h('00 CB 3F FF 05 5C 03 5F C1 02 00'),
];
