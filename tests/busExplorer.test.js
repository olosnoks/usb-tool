import { describe, it, expect, vi } from 'vitest';
import { SerialLink } from '../src/utils/serialLink';
import { BusExplorerClient, identifyI2cDevice, I2C_CHIP_DATABASE } from '../src/utils/busExplorerDriver';
import { parseBusScript, parseHexBytes, scriptWriteRisk, spiOpcode } from '../src/utils/busExplorerScript';
import { SpiFlash, I2cEeprom } from '../src/utils/ch341aDriver';
import { SENSOR_DRIVERS, detectSensor } from '../src/utils/sensorDrivers';
import { SAMPLE_ADDRESSES, createSampleBus, sampleImage } from '../src/data/samples/bus-explorerSample';
import { fakeBusPirate } from './helpers/fakeBusPirate';

async function connected(opts) {
  const fake = fakeBusPirate(opts);
  const link = new SerialLink(fake.port);
  await link.open({ baudRate: 115200 });
  const client = new BusExplorerClient(() => {});
  await client.connectHardware({ link });
  const log = [];
  client.onTransaction = (e) => log.push(e);
  return { client, log, ...fake };
}

describe('Bus Pirate command syntax', () => {
  it('parses start, write, repeated start, read and stop', () => {
    expect(parseBusScript('[0xD0 0x75 [0xD1 r]')).toEqual([
      { t: 'start' }, { t: 'write', bytes: [0xd0, 0x75] }, { t: 'start' }, { t: 'write', bytes: [0xd1] }, { t: 'read', n: 1 }, { t: 'stop' }
    ]);
  });
  it('merges reads so only the last byte is NACKed, and repeats bytes', () => {
    expect(parseBusScript('[ 0x9F r r:2 ] %:5 0xFF:3')).toEqual([
      { t: 'start' }, { t: 'write', bytes: [0x9f] }, { t: 'read', n: 3 }, { t: 'stop' }, { t: 'delay', ms: 5 }, { t: 'write', bytes: [255, 255, 255] }
    ]);
  });
  it('names the position of bad input', () => {
    expect(() => parseBusScript('[0xD0 zz]')).toThrow(/Position 7/);
    expect(() => parseBusScript('[0x100]')).toThrow(/does not fit/);
    expect(() => parseBusScript('r:999999')).toThrow(/4096/);
    expect(() => parseBusScript('  ')).toThrow(/Type a command/);
    expect(() => parseHexBytes('9F 0G')).toThrow(/Position 4/);
    expect(parseHexBytes('0x9F,000000')).toEqual([0x9f, 0, 0, 0]);
  });
  it('flags commands that write, not register reads', () => {
    const risk = (t, bus) => scriptWriteRisk(parseBusScript(t), bus);
    expect(risk('[0xD0 0x75 [0xD1 r]', 'i2c')).toBe('');
    expect(risk('[0xA0 0x00 0x10 [0xA1 r:4]', 'i2c')).toBe('');
    expect(risk('[0xD0 0x6B 0x00]', 'i2c')).toMatch(/write to 0x68/);
    expect(risk('[0x9F r:3]', 'spi')).toBe('');
    expect(risk('[0x06][0xC7]', 'spi')).toMatch(/Chip erase/);
    expect(spiOpcode(0x20).destructive).toBe(true);
    expect(spiOpcode(0x03).destructive).toBe(false);
  });
  it('runs on the Bus Pirate and logs each step', async () => {
    const { client, log, st } = await connected();
    await client.runScript(parseBusScript('[0xD0 0x75 [0xD1 r]'));
    expect(log.map((e) => e.op)).toEqual(['START', 'WRITE', 'START', 'WRITE', 'READ', 'STOP']);
    expect(log[4].rx).toEqual([0x68]);
    expect(st.i2c.started).toBe(false);
    await client.setBus('spi');
    log.length = 0;
    await client.runScript(parseBusScript('[0x9F r:3]'));
    expect(log.find((e) => e.op === 'READ').rx).toEqual([0xef, 0x40, 0x17]);
    expect(st.spiCs).toBe(false);
  });
});

describe('device identification', () => {
  const reader = (regs) => async (a, reg, n) => Array.from({ length: n }, (_, i) => regs[reg + i] ?? 0);
  it('tells parts apart by their ID register', async () => {
    expect(await identifyI2cDevice(reader({ 0x75: 0x71 }), 0x68)).toMatchObject({ name: 'MPU-9250', reg: 0x75, value: 0x71 });
    expect(await identifyI2cDevice(reader({ 0xd0: 0x58 }), 0x76)).toMatchObject({ name: 'BMP280' });
    expect(await identifyI2cDevice(reader({}), 0x68)).toBeNull();
  });
  it('never touches parts without registers', async () => {
    const read = vi.fn();
    expect(await identifyI2cDevice(read, 0x20)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(Object.keys(I2C_CHIP_DATABASE).length).toBeGreaterThan(45);
  });
});

describe('flash and EEPROM over the Bus Pirate', () => {
  it('drives SpiFlash through spiBus', async () => {
    const { client } = await connected();
    const chip = await new SpiFlash(client.spiBus()).identify();
    expect(chip.model).toBe('W25Q64');
  });
  it('reads a 24Cxx through eepromBus', async () => {
    const mem = {};
    for (let i = 0; i < 128; i++) mem[i] = i;
    const { client } = await connected({ devices: { 0x50: mem } });
    const data = await new I2cEeprom(client.eepromBus(), '24C01', 0x50).read();
    expect(data).toHaveLength(128);
    expect(data[100]).toBe(100);
  });
  it('stops a dump when the progress callback throws', async () => {
    const { client, st, log } = await connected();
    await expect(client.spiFlashRead(0, 8192, () => { throw new Error('cancelled'); })).rejects.toThrow('cancelled');
    expect(st.spiCs).toBe(false);
    await client.spiTransfer([0x9f]);
    expect(log.at(-1).op).toBe('XFER'); // logging resumes after the bulk read
  });
  it('applies the chosen SPI mode', async () => {
    const { client, st } = await connected();
    await client.setBus('spi');
    st.log.length = 0;
    await client.configure({ spiMode: 3 });
    expect(st.log).toContain(0x80 | 8 | 4); // push-pull, idle high, CKE 0
  });
});

describe('adapter loss', () => {
  it('reports an unplugged adapter once and goes offline', async () => {
    const fake = fakeBusPirate();
    const listeners = {};
    fake.port.addEventListener = (n, f) => { listeners[n] = f; };
    fake.port.removeEventListener = () => {};
    const link = new SerialLink(fake.port);
    await link.open({ baudRate: 115200 });
    const client = new BusExplorerClient(() => {});
    const lost = new Promise((r) => { client.onLost = r; });
    await client.connectHardware({ link });
    await client.configure({ power: true, pullups: true });
    listeners.disconnect();
    expect(await lost).toMatch(/unplugged/);
    expect(client.isConnected).toBe(false);
    // A reconnect must not switch the supplies back on by itself.
    expect(client.settings).toMatchObject({ power: false, pullups: false });
  });
});

describe('sample bus', () => {
  it('is readable by the real sensor drivers and probes', async () => {
    const bus = createSampleBus();
    for (const a of SAMPLE_ADDRESSES) expect(await bus.read(a, 0, 1)).toHaveLength(1);
    await expect(bus.read(0x20, 0, 1)).rejects.toThrow(/No ACK/);
    expect(await detectSensor(bus, 0x76)).toBe('bme280');
    expect((await SENSOR_DRIVERS.bme280.read(bus, 0x76))[0].value).toBeCloseTo(25.08, 2);
    expect(await detectSensor(bus, 0x40)).toBe('ina219');
    expect((await SENSOR_DRIVERS.ads1115.read(bus, 0x48)).map((r) => Number(r.value.toFixed(2)))).toEqual([1.65, 3.3, 0.5, 2.5]);
    expect((await identifyI2cDevice(bus.read, 0x68)).name).toBe('MPU-6050');
  });
  it('has a second snapshot with some registers changed', () => {
    expect(sampleImage(0x68, 0)).not.toEqual(sampleImage(0x68, 1));
    expect(sampleImage(0x68, 1)[0x75]).toBe(0x68);
  });
});
