// Sample device for the PD Trigger: static, invented values for exploring the
// panels without hardware. Nothing here was read from a real board or charger.

/** Board asking for 15 V (PDO2), contract taken from source PDO #4. */
export const SAMPLE_STATUS = {
  attached: true,
  rdoRaw: 0x4304b12c,
  rdo: { position: 4, operatingCurrentA: 3, maxCurrentA: 3, capabilityMismatch: false },
  sink: {
    count: 2,
    pdos: [{ voltageV: 5, currentA: 1.5 }, { voltageV: 15, currentA: 3 }, { voltageV: 20, currentA: 1.5 }]
  }
};

export const SAMPLE_CHIP_ID = 0x25;

export const SAMPLE_METER = { type: 'INA219', addr: 0x40, shuntOhms: 0.1 };

/** Two minutes of a load on 15 V: deterministic, one point every 1.5 s. */
export const SAMPLE_READINGS = Array.from({ length: 80 }, (_, i) => {
  const voltageV = 15.02 - (i > 24 && i < 58 ? 0.09 : 0) + 0.004 * Math.sin(i);
  const currentA = (i > 24 && i < 58 ? 1.84 : 0.62) + 0.03 * Math.sin(i / 3);
  return { t: i * 1500, voltageV, currentA, powerW: voltageV * currentA };
});

/** Five NVM sectors holding PDOs 5 V / 1.5 A, 15 V / 3 A, 20 V / 1.5 A with 2 PDOs enabled. */
export const SAMPLE_NVM_TEXT = [
  '00 00 b0 aa 00 45 00 00',
  '10 40 9c 1c ff 01 3c df',
  '02 40 0f 00 32 00 fc f1',
  '00 19 54 af fb 55 5f 00',
  '00 4b 90 21 43 00 40 fb'
].join('\n');

/** A 65 W charger's capabilities, the board's Request, and the replies that follow. */
export const SAMPLE_SOURCE_CAPS = [
  '# Source_Capabilities: 5, 9, 12, 15, 20 V fixed and one PPS range',
  '0801912C 0002D12C 0003C12C 0004B12C 00064145 C9A42141',
  ''
].join('\n');

export const EXAMPLE_MESSAGES = [
  {
    id: 'caps', label: 'Charger capabilities', kind: 'source', text: SAMPLE_SOURCE_CAPS
  },
  {
    id: 'exchange', label: 'Request exchange', kind: 'source',
    text: [
      '# bytes with headers, one message per line',
      'A1 61 2C 91 01 08 2C D1 02 00 2C C1 03 00 2C B1 04 00 45 41 06 00 41 21 A4 C9',
      '82 10 2C B1 04 43',
      'A3 03',
      'A6 05'
    ].join('\n')
  },
  {
    id: 'cable', label: 'Cable e-marker', kind: 'identity',
    text: '# Discover Identity ACK from a cable plug (generic IDs)\nFF008041 18001234 00000000 00010100 00082042\n'
  }
];
