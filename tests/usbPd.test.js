import { describe, it, expect } from 'vitest';
import { SerialLink } from '../src/utils/serialLink';
import { UsbPdClient, STUSB4500, decodeSinkPdo, encodeSinkPdo, decodeRdo } from '../src/utils/usbPdDriver';
import { probeMeter, decodeInaReading } from '../src/utils/usbPdMeter';
import { fakeBusPirate } from './helpers/fakeBusPirate';

const le = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const fixedPdo = (v, a, flags = 0) => (flags | (Math.round(v / 0.05) << 10) | Math.round(a / 0.01)) >>> 0;

// STUSB4500 register file as shipped on the SparkFun board: 5 V, 15 V, 20 V sink PDOs.
function stusbRegs({ id = 0x25, attached = true, rdo = (2 << 28) | (150 << 10) | 150 } = {}) {
  const regs = {};
  regs[STUSB4500.DEVICE_ID] = id;
  regs[STUSB4500.PORT_STATUS_1] = attached ? 0x01 : 0x00;
  regs[STUSB4500.DPM_PDO_NUMB] = 3;
  [fixedPdo(5, 1.5, 1 << 29), fixedPdo(15, 1.5), fixedPdo(20, 1)].forEach((p, i) => {
    le(p).forEach((b, k) => { regs[STUSB4500.DPM_SNK_PDO1 + i * 4 + k] = b; });
  });
  le(rdo).forEach((b, k) => { regs[STUSB4500.RDO_STATUS + k] = b; });
  return regs;
}

async function connected(regs = stusbRegs()) {
  const fake = fakeBusPirate({ devices: { 0x28: regs } });
  const link = new SerialLink(fake.port);
  await link.open({ baudRate: 115200 });
  const client = new UsbPdClient(() => {});
  await client.connectHardware({ link });
  return { client, regs, ...fake };
}

describe('STUSB4500 through a Bus Pirate', () => {
  it('encodes and decodes fixed PDOs and RDOs', () => {
    expect(decodeSinkPdo(fixedPdo(9, 3))).toEqual({ voltageV: 9, currentA: 3 });
    const kept = encodeSinkPdo(fixedPdo(5, 1.5, 1 << 29), 12, 2);
    expect(kept >>> 29 & 1).toBe(1); // flag bits preserved
    expect(decodeSinkPdo(kept)).toEqual({ voltageV: 12, currentA: 2 });
    expect(decodeRdo((3 << 28) | (200 << 10) | 250)).toMatchObject({ position: 3, operatingCurrentA: 2, maxCurrentA: 2.5 });
  });

  it('identifies the chip and reads the contract and sink PDOs', async () => {
    const { client } = await connected();
    expect(client.chipId).toBe(0x25);
    const st = await client.readHardwareStatus();
    expect(st.attached).toBe(true);
    expect(st.rdo).toMatchObject({ position: 2, operatingCurrentA: 1.5 });
    expect(st.sink.count).toBe(3);
    expect(st.sink.pdos.map((p) => p.voltageV)).toEqual([5, 15, 20]);
  });

  it('requests a voltage by rewriting PDO2 and sending a soft reset', async () => {
    const { client, regs } = await connected();
    await client.requestHardwareVoltage(9, 2);
    const st = await client.readHardwareStatus();
    expect(st.sink.count).toBe(2);
    expect(st.sink.pdos[1]).toEqual({ voltageV: 9, currentA: 2 });
    expect(regs[STUSB4500.TX_HEADER_LOW]).toBe(0x0d);
    expect(regs[STUSB4500.PD_COMMAND_CTRL]).toBe(0x26);
  });

  it('drops to a single 5 V PDO for 5 V', async () => {
    const { client } = await connected();
    await client.requestHardwareVoltage(5, 1);
    expect((await client.readHardwareStatus()).sink.count).toBe(1);
  });

  it('refuses out-of-range requests', async () => {
    const { client } = await connected();
    await expect(client.requestHardwareVoltage(24, 1)).rejects.toThrow(/5 V to 20 V/);
  });

  it('rejects a different chip at 0x28', async () => {
    await expect(connected(stusbRegs({ id: 0x99 }))).rejects.toThrow(/not an STUSB4500/);
  });

  it('reports no contract when nothing is attached', async () => {
    const { client } = await connected(stusbRegs({ attached: false, rdo: 0 }));
    const st = await client.readHardwareStatus();
    expect(st.attached).toBe(false);
    expect(st.rdo).toBe(null);
  });
});

describe('adapter loss and bus sharing', () => {
  it('reports an unplugged adapter once and then refuses reads', async () => {
    const fake = fakeBusPirate({ devices: { 0x28: stusbRegs() } });
    let unplug;
    fake.port.addEventListener = (type, fn) => { if (type === 'disconnect') unplug = fn; };
    fake.port.removeEventListener = () => {};
    const link = new SerialLink(fake.port);
    await link.open({ baudRate: 115200 });
    const client = new UsbPdClient(() => {});
    const lost = [];
    client.onLost = (reason) => lost.push(reason);
    await client.connectHardware({ link });
    unplug();
    unplug();
    await new Promise((r) => setTimeout(r, 100));
    expect(lost).toEqual(['adapter unplugged']);
    expect(client.isConnected).toBe(false);
    await expect(client.readHardwareStatus()).rejects.toThrow(/No STUSB4500/);
  });

  it('does not interleave overlapping transactions', async () => {
    const { client } = await connected();
    const [a, , b] = await Promise.all([client.readHardwareStatus(), client.requestHardwareVoltage(9, 2), client.readHardwareStatus()]);
    expect(a.sink.count).toBe(3);
    expect(b.sink.count).toBe(2);
  });
});

describe('INA219 / INA226 power monitor', () => {
  // A bus with 16-bit big-endian registers.
  const bus = (regs) => ({ i2cReadRegisters: async (addr, reg) => [(regs[reg] ?? 0) >> 8, (regs[reg] ?? 0) & 0xff] });

  it('identifies both parts and rejects anything else', async () => {
    expect(await probeMeter(bus({ 0x00: 0x399f }), 0x40)).toBe('INA219');
    expect(await probeMeter(bus({ 0xfe: 0x5449, 0xff: 0x2260 }), 0x40)).toBe('INA226');
    await expect(probeMeter(bus({ 0x00: 0x1234 }), 0x40)).rejects.toThrow(/not recognised/);
    expect(await probeMeter(bus({ 0x00: 0x1234 }), 0x40, 'INA219')).toBe('INA219');
    await expect(probeMeter(bus({}), 0x20)).rejects.toThrow(/0x40 to 0x4F/);
  });

  it('converts bus and shunt registers, including reverse current', () => {
    const a = decodeInaReading('INA219', (3000 << 3) | 2, 15000, 0.1);
    expect(a.voltageV).toBeCloseTo(12);
    expect(a.currentA).toBeCloseTo(1.5);
    expect(a.powerW).toBeCloseTo(18);
    const b = decodeInaReading('INA226', 9600, 0xffd8, 0.01);
    expect(b.voltageV).toBeCloseTo(12);
    expect(b.currentA).toBeCloseTo(-0.01);
    expect(() => decodeInaReading('INA219', 0, 0, 0)).toThrow(/shunt/);
  });

  it('is read through the client on the same Bus Pirate', async () => {
    // The fake bus is byte-addressed: registers 0x00-0x03 hold CONFIG and SHUNT bytes in order.
    const ina = { 0x00: 0x39, 0x01: 0x9f, 0x02: 0x5d, 0x03: 0xc0 };
    const fake = fakeBusPirate({ devices: { 0x28: stusbRegs(), 0x40: ina } });
    const link = new SerialLink(fake.port);
    await link.open({ baudRate: 115200 });
    const client = new UsbPdClient(() => {});
    await client.connectHardware({ link });
    await expect(client.readMeter()).rejects.toThrow(/No power monitor/);
    expect((await client.attachMeter({ addr: 0x40, shuntOhms: 0.1 })).type).toBe('INA219');
    expect((await client.readMeter()).voltageV).toBeCloseTo((0x5dc0 >> 3) * 0.004);
    await client.disconnect();
    expect(client.meter).toBe(null);
  });
});
