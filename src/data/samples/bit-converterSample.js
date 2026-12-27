/**
 * Example input for Bits & Numbers ("Load example"). A made-up UART control register and a
 * made-up sensor frame; nothing here was read from a device.
 */
export const SAMPLE = {
  name: 'Example: UART control register',
  width: 32,
  value: 0x001a0b17n,
  fields: 'UEN[0] TXEN[1] RXEN[2] PARITY[4:3] STOP[5] WLEN[7:6] BAUDDIV[19:8] IRQEN[23:20]',
  prefix: 'UART',
  // float32 23.5 (LE), int16 -40 (LE), "OK", NUL, Unix time 1700000000 (LE)
  bytes: '00 00 BC 41 D8 FF 4F 4B 00 00 F1 53 65',
  decimal: '23.45',
  floatBytes: '9A 99 BB 41',
  q: 'Q1.15',
  real: '-0.375',
  operandA: '0x7FFFFFF0',
  operandB: '0x20',
  op: 'add',
};
