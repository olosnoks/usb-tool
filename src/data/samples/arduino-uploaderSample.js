// Sample board for the Arduino Bootloader Uploader: an invented sketch, an
// invented flash read-back and an invented console, for exploring the panels
// without hardware. Nothing here was read from or written to a board.
import { compareImage } from '../../utils/arduinoUploader';

export const SAMPLE_BOARD_ID = 'uno';

function sampleSketch() {
  const data = new Uint8Array(3672);
  // 26 interrupt vectors, each a JMP to 0x0068, then repeating filler and a label.
  for (let i = 0; i < 26; i++) data.set([0x0c, 0x94, 0x34, 0x00], i * 4);
  for (let i = 104; i < data.length; i++) data[i] = (i * 11 + (i >> 4)) & 0xff;
  data.set(new TextEncoder().encode('SAMPLE SKETCH - NOT REAL FIRMWARE'), 0x80);
  return data;
}

export const SAMPLE_SKETCH = { name: 'sample-blink.hex', type: 'Intel HEX', data: sampleSketch(), startAddress: 0 };

function sampleFlash() {
  const flash = new Uint8Array(32768).fill(0xff);
  flash.set(SAMPLE_SKETCH.data, 0);
  // Stand-in for the 512-byte bootloader region at the top.
  for (let i = 0x7e00; i < 0x8000; i++) flash[i] = (i * 5) & 0xff;
  return flash;
}

export const SAMPLE_READBACK = { name: 'sample-uno-flash', data: sampleFlash() };

// The "verify only" sample: a board holding a slightly older build.
function sampleBoardCopy() {
  const data = new Uint8Array(29 * 128).fill(0xff);
  data.set(SAMPLE_SKETCH.data, 0);
  [0x93, 0x94, 0x95, 0x96, 0x2a4, 0x2a5].forEach((a) => { data[a] ^= 0x21; });
  return data;
}

const boardCopy = sampleBoardCopy();
export const SAMPLE_VERIFY = { ...compareImage(SAMPLE_SKETCH, boardCopy), start: 0, data: boardCopy };

export const SAMPLE_RUNS = {
  program: {
    status: { kind: 'ok', text: 'Sample result: 3712 bytes written in 29 pages and read back identical.' },
    bars: { write: [29, 29], verify: [29, 29] },
    lines: [
      'SAMPLE  Loaded sample-blink.hex: 3672 bytes (Intel HEX).',
      'SAMPLE  Resetting the board (DTR/RTS pulse).',
      'SAMPLE  Bootloader in sync.',
      'SAMPLE  Signature 0x1E950F matches Arduino Uno (ATmega328P, Optiboot).',
      'SAMPLE  Wrote 3712 bytes in 29 pages. Verifying.',
      'SAMPLE  Verified. Bootloader released the board to run the sketch.'
    ]
  },
  verify: {
    status: { kind: 'err', text: `Sample result: not a match. ${SAMPLE_VERIFY.mismatches} of 3672 bytes differ, first at 0x0093.` },
    bars: { verify: [29, 29] },
    lines: [
      'SAMPLE  Resetting the board (DTR/RTS pulse).',
      'SAMPLE  Bootloader in sync.',
      `SAMPLE  Verify only: ${SAMPLE_VERIFY.mismatches} bytes differ, first at 0x0093. Nothing was written.`
    ]
  },
  read: {
    status: { kind: 'ok', text: 'Sample result: 32768 bytes of made-up flash, ready to save.' },
    bars: { read: [256, 256] },
    lines: [
      'SAMPLE  Resetting the board (DTR/RTS pulse).',
      'SAMPLE  Bootloader in sync.',
      'SAMPLE  Read 32768 bytes.'
    ]
  }
};
