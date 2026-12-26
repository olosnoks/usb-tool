// Made-up data for the Proxmark tool's sample mode. No real card, device or key:
// UIDs are counting filler and every key byte is zero.

const enc = (s) => Array.from(new TextEncoder().encode(s));
const pad16 = (bytes) => [...bytes, ...new Array(16).fill(0)].slice(0, 16);

export const SAMPLE_CARD = { uid: [0x00, 0x11, 0x22, 0x33], atqa: [0x04, 0x00], sak: 0x08 };

export const SAMPLE_IDENTITY = {
  hardwareTarget: 'PM3GENERIC',
  gitHash: '0000000000',
  isClean: true,
  buildDate: '2000-01-01 00:00:00',
  rawVersionString: 'SAMPLE firmware banner (made up)\ntarget: GENERIC\ncommit: 0000000000'
};

export const SAMPLE_LOG = [
  '[=] SAMPLE client output (made up)',
  '[+] LF antenna: 32.00 V - 125.00 kHz',
  '[+] HF antenna: 24.00 V - 13.56 MHz',
  '[+]  UID: 00 11 22 33',
  '[+] ATQA: 00 04',
  '[+]  SAK: 08'
].join('\n');

// Default-format layout: 16 sectors, transport access bytes FF 07 80, keys all zero.
const TRAILER = [0, 0, 0, 0, 0, 0, 0xff, 0x07, 0x80, 0x69, 0, 0, 0, 0, 0, 0];
// Sector 2 shows a different rule: blocks readable with either key, writable never.
const READ_ONLY_TRAILER = [0, 0, 0, 0, 0, 0, 0x8f, 0x07, 0x87, 0x69, 0, 0, 0, 0, 0, 0];

function classic1k(changes = {}) {
  const blocks = Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? TRAILER : new Array(16).fill(0)));
  blocks[0] = pad16([...SAMPLE_CARD.uid, 0x00, 0x08, 0x04, 0x00, ...enc('SAMPLE')]);
  blocks[4] = pad16(enc('SAMPLE DUMP'));
  blocks[5] = pad16(enc('NOT A REAL CARD'));
  blocks[8] = pad16(enc('READ ONLY AREA'));
  blocks[11] = READ_ONLY_TRAILER;
  Object.entries(changes).forEach(([i, v]) => { blocks[i] = v; });
  return Uint8Array.from(blocks.flat());
}

export const sampleDumpA = () => classic1k();
export const sampleDumpB = () => classic1k({
  5: pad16(enc('NOT A REAL CARD!')),
  6: pad16([0x01, 0x02, 0x03, 0x04]),
  9: pad16(enc('COUNTER 0002'))
});

// NDEF message: a text record and a link record, stored as an NTAG213-sized page dump.
const TEXT = [0x91, 0x01, 0x0f, 0x54, 0x02, ...enc('en'), ...enc('Sample text!')];
const LINK = [0x51, 0x01, 0x0c, 0x55, 0x04, ...enc('example.com')];
export function sampleTagDump() {
  const bytes = new Uint8Array(180);
  bytes.set([0x04, 0x11, 0x22, 0xbf, 0x33, 0x44, 0x55, 0x66], 0);
  bytes.set([0xe1, 0x10, 0x12, 0x00], 12);
  bytes.set([0x03, TEXT.length + LINK.length, ...TEXT, ...LINK, 0xfe], 16);
  return bytes;
}

export const SAMPLE_RESPONSE = {
  name: '14A Reader (sample)',
  cmd: 0x00ff,
  status: 0,
  args: [2, 0, 0],
  payload: Uint8Array.from([...SAMPLE_CARD.uid, 0, 0, 0, 0, 0, 0, 4, ...SAMPLE_CARD.atqa, SAMPLE_CARD.sak, 0])
};
