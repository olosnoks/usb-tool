// Sample device for the FPGA Programmer: a made-up iCEstick-style board and a
// synthetic HX1K-sized bitstream. Nothing here was read from hardware.

/** An icepack-shaped .bin for a die with `width` x `height` configuration RAM per bank. */
export function buildSampleBitstream({ width = 332, height = 144, bramHeight = 256, comment = ['Sample bitstream (made-up)', 'blinky'] } = {}) {
  const out = [0xff, 0x00];
  for (const line of comment) out.push(...Array.from(line, (c) => c.charCodeAt(0)), 0x00);
  out.push(0x00, 0xff, 0x7e, 0xaa, 0x99, 0x7e);
  out.push(0x51, 0x00, 0x01, 0x05, 0x92, 0x00, 0x20); // oscillator low, reset CRC, warm boot
  let x = 0x1234;
  const next = () => {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    return (x >> 16) % 7 === 0 ? (x >> 8) & 0xff : 0; // mostly empty, like a small design
  };
  const word = (cmd, v) => out.push(cmd, (v >> 8) & 0xff, v & 0xff);
  const chunk = (kind, bank, w, h) => {
    out.push(0x11, bank);
    word(0x62, w - 1);
    word(0x72, h);
    word(0x82, 0);
    out.push(0x01, kind);
    for (let i = 0; i < Math.ceil((w * h) / 8); i++) out.push(next());
    out.push(0x00, 0x00);
  };
  for (let bank = 0; bank < 4; bank++) chunk(0x01, bank, width, height);
  if (bramHeight) for (let bank = 0; bank < 4; bank++) chunk(0x03, bank, 64, bramHeight);
  out.push(0x22, 0x5a, 0x5a, 0x01, 0x06, 0x00);
  return Uint8Array.from(out);
}

export const SAMPLE_FILE_NAME = 'sample-blinky-hx1k.bin';
export const SAMPLE_FLASH = { id: 'EF4016', manufacturer: 'Winbond', capacityBytes: 4 * 1024 * 1024, answered: true };
export const SAMPLE_CABLE = 'Sample FT2232H (interface A)';

/** A recorded-looking finished "program flash" job, shown until the user changes something. */
export const samplePhases = () => ({
  erase: { fraction: 1, ms: 180 },
  program: { fraction: 1, ms: 910 },
  verify: { fraction: 1, ms: 240 }
});

export const sampleLog = (size) => [
  'MPSSE ready. SCK 15.00 MHz.',
  'Flash JEDEC EF4016: Winbond, 4096 KB.',
  `Loaded ${SAMPLE_FILE_NAME}: ${size} bytes.`,
  'Erasing 8 block(s).',
  `Programmed ${size} bytes at 0x0.`,
  `Verify OK: ${size} bytes match.`,
  'Verified. FPGA reset released; it should boot from flash.'
].map((text) => ({ ts: 'sample', text, level: 'info' }));
