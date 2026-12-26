/**
 * Optional INA219 / INA226 power monitor on the same I2C bus as the STUSB4500.
 * The STUSB4500 cannot measure VBUS; one of these breakout boards, wired in
 * series with the output, can. Registers are 16-bit, big-endian.
 */

export const INA = {
  CONFIG: 0x00, SHUNT: 0x01, BUS: 0x02, MANUFACTURER: 0xfe, DIE: 0xff,
  INA219_CONFIG_RESET: 0x399f, TI_ID: 0x5449, INA226_DIE: 0x2260
};

const u16 = (b) => ((b[0] << 8) | b[1]) & 0xffff;
const s16 = (v) => (v & 0x8000 ? v - 0x10000 : v);

/** Raw bus and shunt registers -> volts and amps for the given part and shunt resistor. */
export function decodeInaReading(type, busRaw, shuntRaw, shuntOhms) {
  if (!(shuntOhms > 0)) throw new Error('The shunt resistance must be more than 0.');
  const voltageV = type === 'INA226' ? busRaw * 0.00125 : (busRaw >>> 3) * 0.004;
  const shuntV = s16(shuntRaw) * (type === 'INA226' ? 2.5e-6 : 10e-6);
  const currentA = shuntV / shuntOhms;
  return { voltageV, currentA, powerW: voltageV * currentA };
}

/**
 * Identify the monitor at `addr`. INA226 has ID registers; INA219 has none, so
 * auto-detection relies on its power-up CONFIG value. `type` skips detection.
 */
export async function probeMeter(bus, addr, type = 'auto') {
  if (!(Number.isInteger(addr) && addr >= 0x40 && addr <= 0x4f)) throw new Error('INA219/INA226 addresses are 0x40 to 0x4F.');
  const reg = async (r) => u16(await bus.i2cReadRegisters(addr, r, 2));
  if (type === 'INA219' || type === 'INA226') { await reg(INA.CONFIG); return type; }
  if (await reg(INA.MANUFACTURER) === INA.TI_ID && await reg(INA.DIE) === INA.INA226_DIE) return 'INA226';
  if (await reg(INA.CONFIG) === INA.INA219_CONFIG_RESET) return 'INA219';
  throw new Error(`The chip at 0x${addr.toString(16)} is not recognised as an INA219 or INA226. If you know which it is, choose the type and add it again.`);
}

export async function readInaMeter(bus, { type, addr, shuntOhms }) {
  const bv = u16(await bus.i2cReadRegisters(addr, INA.BUS, 2));
  const sv = u16(await bus.i2cReadRegisters(addr, INA.SHUNT, 2));
  return decodeInaReading(type, bv, sv, shuntOhms);
}
