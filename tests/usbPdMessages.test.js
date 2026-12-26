import { describe, it, expect } from 'vitest';
import { decodePdo, decodeRequest, decodePdText } from '../src/utils/usbPdMessages';
import { EXAMPLE_MESSAGES } from '../src/data/samples/usb-pdSample';

describe('PD message decoder', () => {
  it('decodes fixed, battery, variable and PPS objects', () => {
    expect(decodePdo(0x0801912c)).toMatchObject({ type: 'Fixed', voltageV: 5, currentA: 3, flags: ['unconstrained power'] });
    const battery = ((1 << 30) | (420 << 20) | (180 << 10) | 240) >>> 0;
    expect(decodePdo(battery)).toMatchObject({ type: 'Battery', minV: 9, maxV: 21, powerW: 60 });
    const variable = ((2 << 30) | (240 << 20) | (100 << 10) | 200) >>> 0;
    expect(decodePdo(variable)).toMatchObject({ type: 'Variable', minV: 5, maxV: 12, currentA: 2 });
    expect(decodePdo(0xc9a42141)).toMatchObject({ type: 'PPS', minV: 3.3, maxV: 21, currentA: 3.25 });
  });

  it('reads a request according to the PDO type it points at', () => {
    const pps = (((6 << 28) | (450 << 9) | 40) >>> 0);
    expect(Object.fromEntries(decodeRequest(pps, 'PPS').fields)).toMatchObject({ 'Output voltage': '9 V', 'Operating current': '2 A' });
  });

  it('decodes every example the tool offers', () => {
    const [caps, exchange, cable] = EXAMPLE_MESSAGES.map((e) => decodePdText(e.text, e.kind));
    expect(caps[0].pdos.map((p) => p.range)).toEqual(['5 V', '9 V', '12 V', '15 V', '20 V', '3.3-21 V']);
    expect(exchange.map((m) => m.name)).toEqual(['Source_Capabilities', 'Request', 'Accept', 'PS_RDY']);
    expect(Object.fromEntries(exchange[1].fields)).toMatchObject({ 'Object position': '#4', 'Maximum current': '3 A' });
    expect(Object.fromEntries(cable[0].fields)).toMatchObject({ 'Product type': 'passive cable', 'Cable VBUS current': '5 A', 'Cable maximum voltage': '20 V' });
  });

  it('says where malformed input is wrong', () => {
    expect(() => decodePdText('0801912C 0002D1ZC')).toThrow(/Line 1, column 10/);
    expect(() => decodePdText('\nA1 21 2C')).toThrow(/Line 2: 3 bytes/);
    expect(() => decodePdText('A1 61 2C 91 01 08')).toThrow(/announces 6 data objects but 1/);
    expect(() => decodePdText('A1 6 2C')).toThrow(/column 4.*odd number/);
    expect(() => decodePdText('  # nothing')).toThrow(/Nothing to decode/);
    expect(() => decodePdText('00000000', 'identity')).toThrow(/Discover Identity/);
  });
});
