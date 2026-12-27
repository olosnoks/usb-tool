/**
 * Made-up example inputs for the CRC Reverse tool's "Load example" button. The frames look like
 * Modbus RTU traffic but were written by hand for this file; nothing was captured from a device.
 */
export const CALC_EXAMPLE = Object.freeze({
  text: '01 03 00 00 00 02',
  mode: 'hex',
  expected: 'C4 0B',
});

export const REVERSE_EXAMPLE = Object.freeze({
  layout: 'tail',
  tailBytes: 2,
  text: [
    '# request and reply frames, CRC in the last two bytes',
    '01 03 00 00 00 02 C4 0B',
    '01 06 00 01 00 7B 98 29',
    '01 03 04 00 E6 01 90 1A 38',
    '11 04 00 08 00 01 B2 98',
    '01 03 04 00 E9 01 8B 6A 30',
  ].join('\n'),
});

/** AA 55 is a start marker the checksum skips; CRC-16/XMODEM covers the next six bytes. */
export const LOCATE_EXAMPLE = Object.freeze({
  frame: 'AA 55 10 20 30 40 50 60 41 6D',
  checksumBytes: 2,
});
