/**
 * Sample device for the MIDI Monitor: an invented keyboard and synth with a fixed message
 * list, two SysEx dumps and a set of latency figures. Nothing here came from hardware.
 */

export const SAMPLE_IN = { id: 'sample-in', name: 'Sample Keys 49', manufacturer: 'Example Audio', state: 'connected' };
export const SAMPLE_OUT = { id: 'sample-out', name: 'Sample Synth', manufacturer: 'Example Audio', state: 'connected' };

const hex = (s) => s.split(' ').map((x) => parseInt(x, 16));
const at = (t, text, dir = 'in') => ({ t, dir, bytes: hex(text) });
const clocks = (from, n) => Array.from({ length: n }, (_, i) => at(from + i * (60000 / 120 / 24), 'F8'));

/** Messages in time order (ms). Ends with a chord still held so the piano strip has something to light. */
export const SAMPLE_EVENTS = [
  at(1002.4, 'F0 7E 7F 06 01 F7', 'out'),
  at(1009.1, 'F0 7E 00 06 02 7D 01 00 02 00 01 04 00 00 F7'),
  at(1500.0, 'FA'),
  ...clocks(1501.0, 8),
  at(1702.3, 'C0 05'),
  at(1710.8, 'C9 00'),
  at(1820.5, 'B0 07 64'),
  at(1821.9, 'B0 0A 40'),
  at(1900.0, 'B0 65 00'),
  at(1901.1, 'B0 64 00'),
  at(1902.2, 'B0 06 0C'),
  at(2100.6, '99 24 70'),
  at(2180.2, '89 24 00'),
  at(2350.0, '99 2A 52'),
  at(2420.7, '99 2A 00'),
  at(2600.3, '90 3E 5A'),
  at(2890.8, '80 3E 40'),
  at(3010.2, '90 30 68'),
  at(3200.4, 'B0 01 12'),
  at(3240.9, 'B0 01 38'),
  at(3281.3, 'B0 01 57'),
  at(3400.0, 'E0 00 48'),
  at(3450.5, 'E0 00 52'),
  at(3600.1, 'B0 40 7F'),
  at(3702.6, '90 3C 64'),
  at(3703.4, '90 40 5E'),
  at(3704.9, '90 43 6B'),
  at(3900.2, 'D0 2C'),
  at(4010.0, 'B0 4A 61'),
  at(4200.5, '91 48 47', 'out'),
  at(4400.0, 'B1 0B 70', 'out'),
  at(4500.0, 'FE'),
];

export const SAMPLE_DUMPS = [
  { name: 'Sample patch "Glass Pad"', hex: 'F07D0100' + '476C61737320506164' + '40127F00336455204810' + 'F7', source: 'captured' },
  { name: 'Sample patch "Sub Bass"', hex: 'F07D0101' + '5375622042617373' + '7F000C1A2040644C0800' + 'F7', source: 'captured' },
  { name: 'sample-global.syx [1/1]', hex: 'F07D0200' + '000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F' + 'F7', source: 'file' },
].map((d, i) => ({ ...d, id: `sample-dump-${i + 1}`, length: d.hex.length / 2, complete: true, created: '2026-01-01T12:00:00.000Z' }));

export const SAMPLE_LATENCY = [3.1, 2.8, 3.4, 2.9, 3.0, 4.7, 3.2, 2.7, 3.1, 3.3, 2.9, 3.0, 5.6, 3.1, 2.8, 3.2, 3.0, 2.9, 3.5, 3.1];
