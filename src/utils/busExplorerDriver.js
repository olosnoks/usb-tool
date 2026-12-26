/**
 * I2C & SPI Bus Explorer driver.
 *
 * Real hardware: a Bus Pirate v3/v4 in binary (BBIO) mode over Web Serial.
 * I2C address scan, register read/write, and SPI full-duplex transfers.
 * There is no simulation; everything talks to real hardware. Also includes the
 * I2C device table and ID-register probes used to identify scanned addresses.
 */

import { SerialLink } from './serialLink';


export const I2C_CHIP_DATABASE = {
  0x18: { name: 'MCP9808', type: 'Temperature Sensor', mfr: 'Microchip', desc: 'High accuracy (+/-0.25C) digital temperature sensor' },
  0x19: { name: 'LSM303D / LIS3DH', type: 'Accelerometer / Magnetometer', mfr: 'STMicroelectronics', desc: '3-axis linear accelerometer & 3D compass' },
  0x1C: { name: 'MMA8452Q', type: 'Accelerometer', mfr: 'NXP / Freescale', desc: '14-bit digital accelerometer' },
  0x1D: { name: 'ADXL345 (Alt)', type: 'Accelerometer', mfr: 'Analog Devices', desc: 'Ultra-low power 3-axis accelerometer' },
  0x1E: { name: 'HMC5883L', type: 'Compass / Magnetometer', mfr: 'Honeywell', desc: '3-axis digital compass IC' },
  0x20: { name: 'PCF8574', type: 'GPIO Expander', mfr: 'NXP / TI', desc: '8-bit I2C parallel I/O port expander' },
  0x21: { name: 'PCF8574 (A0=1)', type: 'GPIO Expander', mfr: 'NXP / TI', desc: '8-bit I2C parallel I/O port expander' },
  0x23: { name: 'BH1750', type: 'Ambient Light Sensor', mfr: 'ROHM', desc: '16-bit digital ambient light sensor (Lux)' },
  0x27: { name: 'PCF8574T (LCD Backing)', type: 'I2C 1602 LCD Adapter', mfr: 'Generic', desc: 'Standard backpack for 16x2 and 20x4 character LCDs' },
  0x29: { name: 'VL53L0X / TSL2561', type: 'Time-of-Flight / Light', mfr: 'ST / AMS', desc: 'Laser ranging distance sensor (up to 2m)' },
  0x38: { name: 'AHT10 / AHT20', type: 'Temp & Humidity', mfr: 'Aosong', desc: 'Calibrated digital temperature & humidity sensor' },
  0x39: { name: 'APDS-9960', type: 'Gesture & Color', mfr: 'Broadcom', desc: 'RGB, ambient light, proximity and gesture sensor' },
  0x3C: { name: 'SSD1306 / SH1106', type: 'OLED Display (0.96")', mfr: 'Solomon Systech', desc: '128x64 or 128x32 monochrome dot-matrix OLED' },
  0x3D: { name: 'SSD1306 (Alt Address)', type: 'OLED Display', mfr: 'Solomon Systech', desc: '128x64 OLED display controller (SA0 high)' },
  0x40: { name: 'INA219 / SI7021', type: 'Current/Power Monitor', mfr: 'Texas Instruments', desc: 'Bidirectional high-side zero-drift I2C current/voltage monitor' },
  0x44: { name: 'SHT30 / SHT31', type: 'Temp & Humidity', mfr: 'Sensirion', desc: 'High accuracy +/-1.5% RH digital sensor' },
  0x48: { name: 'ADS1115 / LM75', type: '16-Bit ADC / Temp', mfr: 'Texas Instruments', desc: 'Ultra-compact 16-bit precision analog-to-digital converter' },
  0x49: { name: 'ADS1115 (Addr=VDD)', type: '16-Bit ADC', mfr: 'Texas Instruments', desc: '4-channel differential ADC' },
  0x50: { name: 'AT24C32 / 24C256', type: 'I2C Serial EEPROM', mfr: 'Atmel / Microchip', desc: '32Kb to 256Kb non-volatile memory (on RTC boards)' },
  0x51: { name: 'PCF8563 / 24C32 (A0=1)', type: 'Real-Time Clock / EEPROM', mfr: 'NXP', desc: 'Real-time clock / calendar' },
  0x53: { name: 'ADXL345', type: 'Accelerometer', mfr: 'Analog Devices', desc: '3-axis accelerometer with SPI/I2C' },
  0x57: { name: 'MAX30102 / 24C32 (A2=1)', type: 'Pulse Oximeter / Heart Rate', mfr: 'Maxim Integrated', desc: 'Optical heart-rate and SpO2 biometric sensor' },
  0x68: { name: 'MPU-6050 / DS3231', type: '6-DoF IMU / Precision RTC', mfr: 'InvenSense / Maxim', desc: '3-axis Gyroscope + 3-axis Accelerometer or TCXO RTC' },
  0x69: { name: 'MPU-6050 (AD0=1)', type: '6-DoF IMU', mfr: 'InvenSense', desc: '6-axis motion tracking sensor with motion processor' },
  0x76: { name: 'BMP280 / BME280', type: 'Barometric Pressure', mfr: 'Bosch Sensortec', desc: 'Digital pressure, temperature & humidity sensor' },
  0x77: { name: 'BME680 / BMP180', type: 'Gas & Environmental Sensor', mfr: 'Bosch Sensortec', desc: 'Air quality (VOC), pressure, humidity and temperature' },
  0x0C: { name: 'AK8963 / AK09916', type: 'Magnetometer', mfr: 'AKM', desc: 'Compass die inside several 9-axis IMU modules' },
  0x0D: { name: 'QMC5883L', type: 'Magnetometer', mfr: 'QST', desc: '3-axis compass, common on GY-271 boards' },
  0x0E: { name: 'MAG3110', type: 'Magnetometer', mfr: 'NXP', desc: '3-axis digital magnetometer' },
  0x28: { name: 'BNO055 / STUSB4500', type: 'Orientation / USB-PD', mfr: 'Bosch / ST', desc: 'Absolute orientation sensor or USB Power Delivery sink controller' },
  0x36: { name: 'MAX17048 / AS5600', type: 'Fuel Gauge / Angle Sensor', mfr: 'Maxim / ams', desc: 'Battery fuel gauge or magnetic rotary position sensor' },
  0x41: { name: 'INA219 (A0=VS)', type: 'Current/Power Monitor', mfr: 'Texas Instruments', desc: 'High-side current and power monitor' },
  0x45: { name: 'INA219 / SHT31', type: 'Power Monitor / Humidity', mfr: 'TI / Sensirion', desc: 'Alternate address of either part' },
  0x4A: { name: 'ADS1115 (Addr=SDA)', type: '16-Bit ADC', mfr: 'Texas Instruments', desc: '4-channel differential ADC' },
  0x4B: { name: 'ADS1115 (Addr=SCL)', type: '16-Bit ADC', mfr: 'Texas Instruments', desc: '4-channel differential ADC' },
  0x52: { name: '24Cxx EEPROM / Nunchuk', type: 'I2C Serial EEPROM', mfr: 'Various', desc: 'EEPROM with A1 high, or a game-controller extension' },
  0x54: { name: '24Cxx EEPROM', type: 'I2C Serial EEPROM', mfr: 'Various', desc: 'EEPROM with A2 strapped high' },
  0x55: { name: '24Cxx EEPROM / BQ27441', type: 'EEPROM / Fuel Gauge', mfr: 'Various / TI', desc: 'EEPROM or battery fuel gauge' },
  0x56: { name: '24Cxx EEPROM', type: 'I2C Serial EEPROM', mfr: 'Various', desc: 'EEPROM with A1 and A2 strapped high' },
  0x58: { name: 'SGP30', type: 'Gas Sensor', mfr: 'Sensirion', desc: 'TVOC and eCO2 air quality sensor' },
  0x5A: { name: 'MPR121 / MLX90614 / CCS811', type: 'Touch / IR Temperature / Gas', mfr: 'Various', desc: 'Shared default address of three common modules' },
  0x5B: { name: 'CCS811 (Alt)', type: 'Gas Sensor', mfr: 'ScioSense', desc: 'eCO2 and TVOC sensor, ADDR high' },
  0x5C: { name: 'AM2320 / BH1750 (Alt)', type: 'Humidity / Light', mfr: 'Aosong / ROHM', desc: 'Temperature and humidity or ambient light' },
  0x60: { name: 'MCP4725 / Si5351', type: 'DAC / Clock Generator', mfr: 'Microchip / Skyworks', desc: '12-bit DAC or programmable clock generator' },
  0x61: { name: 'SCD30 / MCP4725', type: 'CO2 Sensor / DAC', mfr: 'Sensirion / Microchip', desc: 'NDIR CO2 module or DAC with A0 high' },
  0x62: { name: 'SCD40 / SCD41', type: 'CO2 Sensor', mfr: 'Sensirion', desc: 'Photoacoustic CO2 sensor' },
  0x6A: { name: 'LSM6DS3 / LSM6DSOX', type: '6-DoF IMU', mfr: 'STMicroelectronics', desc: 'Accelerometer and gyroscope' },
  0x6B: { name: 'LSM6DS3 (SA0=1)', type: '6-DoF IMU', mfr: 'STMicroelectronics', desc: 'Accelerometer and gyroscope, alternate address' },
  0x70: { name: 'TCA9548A / HT16K33', type: 'Bus Mux / LED Driver', mfr: 'TI / Holtek', desc: '8-channel I2C multiplexer or LED matrix driver' }
};

// ---- ID-register probes -----------------------------------------------------
// Reading one register (never writing data) tells apart parts that share an
// address. A probe only runs on the addresses it lists: parts without registers
// (port expanders and the like) would take the register number as data.
const id = (name, addresses, reg, values, n = 1) => ({ name, addresses, reg, values, n });

export const I2C_ID_PROBES = [
  id('MPU-6050', [0x68, 0x69], 0x75, [0x68]),
  id('MPU-6500', [0x68, 0x69], 0x75, [0x70]),
  id('MPU-9250', [0x68, 0x69], 0x75, [0x71]),
  id('MPU-9255', [0x68, 0x69], 0x75, [0x73]),
  id('BME280', [0x76, 0x77], 0xd0, [0x60]),
  id('BMP280', [0x76, 0x77], 0xd0, [0x56, 0x57, 0x58]),
  id('BME680', [0x76, 0x77], 0xd0, [0x61]),
  id('BMP180', [0x77], 0xd0, [0x55]),
  id('BMP390', [0x76, 0x77], 0x00, [0x60]),
  id('ADXL345', [0x1d, 0x53], 0x00, [0xe5]),
  id('LIS3DH', [0x18, 0x19], 0x0f, [0x33]),
  id('LSM6DS3', [0x6a, 0x6b], 0x0f, [0x69]),
  id('LSM6DSOX', [0x6a, 0x6b], 0x0f, [0x6c]),
  id('MMA8452Q', [0x1c, 0x1d], 0x0d, [0x2a]),
  id('MCP9808', [0x18, 0x19, 0x1a], 0x07, [0x0400], 2),
  id('APDS-9960', [0x39], 0x92, [0xab]),
  id('VL53L0X', [0x29], 0xc0, [0xee]),
  id('CCS811', [0x5a, 0x5b], 0x20, [0x81]),
  id('INA226', [0x40, 0x41, 0x44, 0x45], 0xff, [0x2260], 2),
  id('INA219 (reset config)', [0x40, 0x41, 0x44, 0x45], 0x00, [0x399f], 2),
  id('MAX30102', [0x57], 0xff, [0x15])
];

/** Read the ID registers that apply to `addr`. read(addr, reg, n) -> bytes. */
export async function identifyI2cDevice(read, addr) {
  const cache = new Map();
  for (const p of I2C_ID_PROBES) {
    if (!p.addresses.includes(addr)) continue;
    const key = `${p.reg}:${p.n}`;
    try {
      if (!cache.has(key)) {
        const bytes = await read(addr, p.reg, p.n);
        cache.set(key, Array.from(bytes).reduce((v, b) => v * 256 + b, 0));
      }
    } catch (e) {
      cache.set(key, null);
    }
    const value = cache.get(key);
    if (value !== null && p.values.includes(value)) return { name: p.name, reg: p.reg, value, n: p.n };
  }
  return null;
}

// ---- Bus Pirate binary mode (BBIO) ------------------------------------------
// Bus Pirate v3 / v4 firmware: 0x00 x20 enters binary mode ("BBIO1"),
// 0x02 selects raw I2C ("I2C1"), 0x01 raw SPI ("SPI1").

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const td = new TextDecoder();
const endsWith = (arr, text) => td.decode(Uint8Array.from(arr)).endsWith(text);

export const I2C_SPEEDS = [
  { value: 0, label: '5 kHz' }, { value: 1, label: '50 kHz' },
  { value: 2, label: '100 kHz' }, { value: 3, label: '400 kHz' }
];
export const SPI_SPEEDS = [
  { value: 0, label: '30 kHz' }, { value: 1, label: '125 kHz' }, { value: 2, label: '250 kHz' },
  { value: 3, label: '1 MHz' }, { value: 4, label: '2 MHz' }, { value: 5, label: '2.6 MHz' },
  { value: 6, label: '4 MHz' }, { value: 7, label: '8 MHz' }
];

export class BusPirate {
  constructor(link) {
    this.link = link;
    this.mode = null; // 'bbio' | 'i2c' | 'spi'
  }

  async _ok(cmd, what) {
    await this.link.write([cmd]);
    const r = (await this.link.read(1, 500, what))[0];
    if (r !== 0x01) throw new Error(`Bus Pirate refused ${what} (0x${r.toString(16)})`);
  }

  /** Leave the text console and enter binary mode. */
  async enterBinary() {
    await this.link.write([0x0d, 0x0a]); // finish any half-typed console command
    await this.link.drain(100);
    for (let i = 0; i < 25; i++) {
      await this.link.write([0x00]);
      try {
        await this.link.readUntil((b) => endsWith(b, 'BBIO1'), 60, 'BBIO1');
        await this.link.drain(20);
        this.mode = 'bbio';
        return true;
      } catch (e) { /* keep sending 0x00 */ }
    }
    throw new Error('No "BBIO1" reply: this does not look like a Bus Pirate in binary-capable firmware (v3/v4, 115200 baud).');
  }

  async _enterMode(cmd, tag, mode) {
    if (this.mode !== 'bbio') {
      await this.link.write([0x00]);
      await this.link.readUntil((b) => endsWith(b, 'BBIO1'), 300, 'BBIO1');
    }
    await this.link.write([cmd]);
    await this.link.readUntil((b) => endsWith(b, tag), 500, tag);
    this.mode = mode;
  }

  enterI2c() { return this._enterMode(0x02, 'I2C1', 'i2c'); }
  enterSpi() { return this._enterMode(0x01, 'SPI1', 'spi'); }

  /** Power supplies, pull-ups, AUX and CS pins (bit flags). */
  configurePeripherals({ power = false, pullups = false, aux = false, cs = false } = {}) {
    return this._ok(0x40 | (power ? 8 : 0) | (pullups ? 4 : 0) | (aux ? 2 : 0) | (cs ? 1 : 0), 'the peripheral setting');
  }

  setSpeed(code) { return this._ok(0x60 | (code & 0x07), 'the bus speed'); }

  // -- I2C primitives
  i2cStart() { return this._ok(0x02, 'START'); }
  i2cStop() { return this._ok(0x03, 'STOP'); }

  /** Write up to 16 bytes; returns an array of booleans, true = ACK. */
  async i2cWrite(bytes) {
    const acks = [];
    for (let i = 0; i < bytes.length; i += 16) {
      const chunk = bytes.slice(i, i + 16);
      await this.link.write([0x10 | (chunk.length - 1), ...chunk]);
      const r = await this.link.read(1 + chunk.length, 500, 'the I2C write');
      if (r[0] !== 0x01) throw new Error('Bus Pirate refused the I2C write');
      for (let j = 1; j < r.length; j++) acks.push(r[j] === 0x00);
    }
    return acks;
  }

  /** Read n bytes, ACKing all but the last. */
  async i2cRead(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      await this.link.write([0x04]);
      out.push((await this.link.read(1, 500, 'an I2C byte'))[0]);
      await this._ok(i === n - 1 ? 0x07 : 0x06, i === n - 1 ? 'NACK' : 'ACK');
    }
    return out;
  }

  /** True when a device ACKs its 7-bit write address. */
  async i2cProbe(addr) {
    await this.i2cStart();
    try {
      const [ack] = await this.i2cWrite([(addr << 1) & 0xfe]);
      return ack;
    } finally {
      await this.i2cStop();
    }
  }

  /** Register read: START addr+W reg, repeated START addr+R, n bytes, STOP. */
  async i2cReadRegisters(addr, reg, n) {
    await this.i2cStart();
    try {
      const acks = await this.i2cWrite([(addr << 1) & 0xfe, reg & 0xff]);
      if (!acks[0]) throw new Error(`No ACK from 0x${addr.toString(16)}`);
      if (!acks[1]) throw new Error(`0x${addr.toString(16)} did not ACK register 0x${reg.toString(16)}`);
      await this.i2cStart();
      const [ackR] = await this.i2cWrite([((addr << 1) | 1) & 0xff]);
      if (!ackR) throw new Error(`No ACK from 0x${addr.toString(16)} for the read`);
      return await this.i2cRead(n);
    } finally {
      await this.i2cStop();
    }
  }

  async i2cWriteRegister(addr, reg, values) {
    await this.i2cStart();
    try {
      const acks = await this.i2cWrite([(addr << 1) & 0xfe, reg & 0xff, ...values]);
      const nack = acks.findIndex((a) => !a);
      if (nack === 0) throw new Error(`No ACK from 0x${addr.toString(16)}`);
      if (nack > 0) throw new Error(`Byte ${nack} of the write was not acknowledged`);
    } finally {
      await this.i2cStop();
    }
  }

  // -- SPI primitives
  /** Output level (3.3 V push-pull vs open drain), clock polarity/phase, sample point. */
  spiConfigure({ push = true, idleHigh = false, edge = true, sampleEnd = false } = {}) {
    return this._ok(0x80 | (push ? 8 : 0) | (idleHigh ? 4 : 0) | (edge ? 2 : 0) | (sampleEnd ? 1 : 0), 'the SPI configuration');
  }

  spiCs(low) { return this._ok(low ? 0x02 : 0x03, low ? 'CS low' : 'CS high'); }

  /** Clock bytes out and in without touching CS. */
  async spiExchange(bytes) {
    const out = [];
    for (let i = 0; i < bytes.length; i += 16) {
      const chunk = bytes.slice(i, i + 16);
      await this.link.write([0x10 | (chunk.length - 1), ...chunk]);
      const r = await this.link.read(1 + chunk.length, 500, 'the SPI transfer');
      if (r[0] !== 0x01) throw new Error('Bus Pirate refused the SPI transfer');
      out.push(...r.slice(1));
    }
    return out;
  }

  /** Full-duplex transfer with CS held low for the whole exchange. */
  async spiTransfer(bytes) {
    await this.spiCs(true);
    try {
      return await this.spiExchange(bytes);
    } finally {
      await this.spiCs(false);
    }
  }

  /** Leave binary mode: the Bus Pirate returns to its text console. */
  async reset() {
    try {
      await this.link.write([0x00]);
      await sleep(20);
      await this.link.write([0x0f]);
      await this.link.drain(50);
    } catch (e) { /* port may be gone */ }
    this.mode = null;
  }
}

/** Clock polarity / edge per SPI mode (the BBIO "CKE" bit is the inverse of CPHA). */
export const SPI_MODES = [
  { value: 0, label: 'Mode 0 (CPOL 0, CPHA 0)', idleHigh: false, edge: true },
  { value: 1, label: 'Mode 1 (CPOL 0, CPHA 1)', idleHigh: false, edge: false },
  { value: 2, label: 'Mode 2 (CPOL 1, CPHA 0)', idleHigh: true, edge: true },
  { value: 3, label: 'Mode 3 (CPOL 1, CPHA 1)', idleHigh: true, edge: false }
];

const hx = (v) => v.toString(16).padStart(2, '0').toUpperCase();

export class BusExplorerClient {
  constructor(logger = console.log) {
    this.logger = logger;
    this.isConnected = false;
    this.busType = 'i2c'; // 'i2c' | 'spi'
    this.detectedDevices = [];
    this.activeAddress = 0x68;
    this.link = null;
    this.bp = null;
    this.settings = { power: false, pullups: false, i2cSpeed: 2, spiSpeed: 3, spiMode: 0 };
    this.onTransaction = null; // (entry) => void, for the transaction log
    this.onLost = null;        // (reason) => void, adapter unplugged or port handed over
    this._quiet = 0;
    this._owner = { name: 'I2C / SPI Bus Explorer', release: () => this._lose('the port was taken by another tool') };
  }

  log(msg) { this.logger(`[BUS EXPLORER] ${msg}`); }

  /** One line of the transaction log. `tx` / `rx` are byte arrays. */
  emit(entry) {
    if (!this._quiet && this.onTransaction) this.onTransaction({ at: Date.now(), ok: true, tx: [], rx: [], ...entry });
  }

  /** Run fn without logging each transaction (dumps, live readouts). */
  async quietly(fn) {
    this._quiet += 1;
    try { return await fn(); } finally { this._quiet -= 1; }
  }

  async _logged(entry, fn) {
    try {
      const rx = await fn();
      this.emit({ ...entry, rx: rx ? Array.from(rx) : [] });
      return rx;
    } catch (e) {
      this.emit({ ...entry, ok: false, note: e.message });
      throw e;
    }
  }

  async _lose(reason) {
    if (!this.bp && !this.link) return;
    this.bp = null; // nothing to say to a port that is gone or handed over
    await this.disconnect();
    this.onLost?.(reason);
  }

  /** Open a Bus Pirate (v3/v4) and put it in raw I2C mode. `link` is for tests. */
  async connectHardware({ link = null } = {}) {
    this.link = link || await SerialLink.request(this._owner, { baudRate: 115200 });
    this.bp = new BusPirate(this.link);
    try {
      await this.bp.enterBinary();
      await this.setBus('i2c');
      this.isConnected = true;
      this.detectedDevices = [];
      const port = this.link.port;
      if (port?.addEventListener) {
        const gone = () => { this._lose('the adapter was unplugged'); };
        port.addEventListener('disconnect', gone);
        this._unwatch = () => port.removeEventListener?.('disconnect', gone);
      }
      this.log('Bus Pirate in binary mode, raw I2C selected.');
      return true;
    } catch (e) {
      await this.link.close();
      this.link = null;
      this.bp = null;
      throw e;
    }
  }

  /** Switch between I2C and SPI, re-applying power / pull-up / speed settings. */
  async setBus(type) {
    this.busType = type;
    if (!this.bp) return;
    if (type === 'i2c') {
      await this.bp.enterI2c();
      await this.bp.setSpeed(this.settings.i2cSpeed);
    } else {
      await this.bp.enterSpi();
      await this._applySpiMode();
      await this.bp.setSpeed(this.settings.spiSpeed);
    }
    await this.bp.configurePeripherals({ power: this.settings.power, pullups: this.settings.pullups, cs: type === 'spi' });
  }

  _applySpiMode() {
    const m = SPI_MODES[this.settings.spiMode] || SPI_MODES[0];
    return this.bp.spiConfigure({ push: true, idleHigh: m.idleHigh, edge: m.edge, sampleEnd: false });
  }

  /** Change power / pull-ups / speeds / SPI mode; applied to the live adapter. */
  async configure(changes) {
    this.settings = { ...this.settings, ...changes };
    if (!this.bp) return this.settings;
    if (this.busType === 'i2c' && 'i2cSpeed' in changes) await this.bp.setSpeed(this.settings.i2cSpeed);
    if (this.busType === 'spi' && 'spiSpeed' in changes) await this.bp.setSpeed(this.settings.spiSpeed);
    if (this.busType === 'spi' && 'spiMode' in changes) await this._applySpiMode();
    await this.bp.configurePeripherals({ power: this.settings.power, pullups: this.settings.pullups, cs: this.busType === 'spi' });
    return this.settings;
  }


  async disconnect() {
    const link = this.link;
    this.link = null;
    this._unwatch?.();
    this._unwatch = null;
    if (this.bp) {
      // Turn the supplies off before handing the Bus Pirate back to its console.
      try { await this.bp.configurePeripherals({}); } catch (e) { /* ignore */ }
      await this.bp.reset();
    }
    this.bp = null;
    // The next connect must never re-energise a target without asking again.
    this.settings = { ...this.settings, power: false, pullups: false };
    if (link) await link.close();
    this.isConnected = false;
    this.detectedDevices = [];
    this.log('Disconnected.');
  }

  /** Probe every 7-bit address from 0x08 to 0x77. */
  async scanI2cBus(onProgress) {
    if (!this.isConnected) return [];
    if (this.busType !== 'i2c') await this.setBus('i2c');
    const found = [];
    for (let a = 0x08; a <= 0x77; a++) {
      if (await this.bp.i2cProbe(a)) found.push(a);
      onProgress?.(a);
    }
    this.detectedDevices = found;
    if (!found.length) this.log('No device ACKed. Check SDA/SCL wiring, a shared ground, and pull-ups (turn them on here if the board has none).');
    this.log(`Scan complete: ${this.detectedDevices.length} device(s) ACKed.`);
    this.emit({ bus: 'I2C', op: 'SCAN', target: '08-77', note: found.length ? `ACK: ${found.map((a) => `0x${hx(a)}`).join(' ')}` : 'no device ACKed', ok: found.length > 0 });
    return this.detectedDevices;
  }

  /** Read `count` consecutive registers from the active device. */
  async readRegisters(start, count) {
    return this.sensorBus().read(this.activeAddress, start, count);
  }

  async writeRegister(reg, val) {
    await this.sensorBus().write(this.activeAddress, reg, [val & 0xff]);
    this.log(`Wrote 0x${hx(val & 0xff)} to reg 0x${hx(reg)} of 0x${this.activeAddress.toString(16)}`);
    return true;
  }

  async _i2c() {
    if (this.busType !== 'i2c') await this.setBus('i2c');
    if (!this.bp) throw new Error('No adapter connected.');
    return this.bp;
  }

  async _spi() {
    if (this.busType !== 'spi') await this.setBus('spi');
    if (!this.bp) throw new Error('No adapter connected.');
    return this.bp;
  }

  /** SPI full-duplex exchange (CS held low). Returns the bytes clocked in. */
  async spiTransfer(bytes) {
    const bp = await this._spi();
    return this._logged({ bus: 'SPI', op: 'XFER', target: 'CS', tx: Array.from(bytes) }, () => bp.spiTransfer(bytes));
  }

  /** Register-level access for the sensor drivers: { read(addr, reg, n), write(addr, reg, bytes) }. */
  sensorBus() {
    return {
      read: async (addr, reg, n) => {
        const bp = await this._i2c();
        return this._logged({ bus: 'I2C', op: 'READ', target: `0x${hx(addr)} @${hx(reg)}`, tx: [reg] }, () => bp.i2cReadRegisters(addr, reg, n));
      },
      write: async (addr, reg, values) => {
        const bp = await this._i2c();
        await this._logged({ bus: 'I2C', op: 'WRITE', target: `0x${hx(addr)} @${hx(reg)}`, tx: [reg, ...values] }, async () => { await bp.i2cWriteRegister(addr, reg, values); });
      }
    };
  }

  /** The `.spi(write, readCount)` shape that SpiFlash (ch341aDriver) drives. */
  spiBus() {
    return {
      spi: async (write, readCount = 0) => {
        const out = await this.spiTransfer([...write, ...new Array(readCount).fill(0xff)]);
        return Uint8Array.from(out.slice(write.length));
      }
    };
  }

  /** The `.i2c(write, readCount)` shape that I2cEeprom (ch341aDriver) drives; write[0] is the address byte. */
  eepromBus() {
    return {
      i2c: async (write, readCount = 0) => {
        const bp = await this._i2c();
        const where = `0x${hx(write[0] >> 1)}`;
        const data = Array.from(write.slice(1));
        const out = await this._logged({ bus: 'I2C', op: readCount ? 'READ' : 'WRITE', target: where, tx: data }, async () => {
          await bp.i2cStart();
          try {
            const acks = await bp.i2cWrite(Array.from(write));
            if (acks.some((a) => !a)) throw new Error(`${where} did not ACK`);
            if (!readCount) return [];
            await bp.i2cStart();
            const [ack] = await bp.i2cWrite([(write[0] | 1) & 0xff]);
            if (!ack) throw new Error(`${where} did not ACK the read`);
            return await bp.i2cRead(readCount);
          } finally {
            await bp.i2cStop();
          }
        });
        return Uint8Array.from(out);
      }
    };
  }

  /** JEDEC ID of an SPI flash on the bus (0x9F), as a 24-bit number. */
  async spiFlashId() {
    const r = await this.spiTransfer([0x9f, 0, 0, 0]);
    return (r[1] << 16) | (r[2] << 8) | r[3];
  }

  /**
   * Read an SPI flash with READ (0x03, or 0x13 with 4-byte addresses above
   * 16 MB). CS stays low for each 4 KB chunk. onProgress may throw to stop.
   */
  async spiFlashRead(addr, length, onProgress) {
    const out = new Uint8Array(length);
    const chunk = 4096;
    const wide = addr + length > 0x1000000;
    await this.quietly(async () => {
      for (let off = 0; off < length; off += chunk) {
        const n = Math.min(chunk, length - off);
        const a = addr + off;
        const low = [(a >> 16) & 0xff, (a >> 8) & 0xff, a & 0xff];
        const cmd = wide ? [0x13, (a >>> 24) & 0xff, ...low] : [0x03, ...low];
        const r = await this.spiTransfer([...cmd, ...new Array(n).fill(0xff)]);
        out.set(r.slice(cmd.length), off);
        onProgress?.((off + n) / length);
      }
    });
    this.emit({ bus: 'SPI', op: 'DUMP', target: `@${addr.toString(16).padStart(6, '0').toUpperCase()}`, note: `${length.toLocaleString('en-US')} bytes read` });
    return out;
  }

  /** Run parsed Bus Pirate syntax (busExplorerScript.js) on the current bus. */
  async runScript(ops) {
    const spi = this.busType === 'spi';
    const bp = spi ? await this._spi() : await this._i2c();
    const bus = spi ? 'SPI' : 'I2C';
    let open = false;
    try {
      for (const op of ops) {
        if (op.t === 'start') {
          if (spi) await bp.spiCs(true); else await bp.i2cStart();
          open = true;
          this.emit({ bus, op: spi ? 'CS LOW' : 'START' });
        } else if (op.t === 'stop') {
          if (spi) await bp.spiCs(false); else await bp.i2cStop();
          open = false;
          this.emit({ bus, op: spi ? 'CS HIGH' : 'STOP' });
        } else if (op.t === 'write') {
          if (spi) {
            const rx = await bp.spiExchange(op.bytes);
            this.emit({ bus, op: 'XFER', tx: op.bytes, rx });
          } else {
            const acks = await bp.i2cWrite(op.bytes);
            const nacks = acks.filter((a) => !a).length;
            this.emit({ bus, op: 'WRITE', tx: op.bytes, ok: !nacks, note: acks.map((a) => (a ? 'ACK' : 'NACK')).join(' ') });
          }
        } else if (op.t === 'read') {
          const rx = spi ? await bp.spiExchange(new Array(op.n).fill(0xff)) : await bp.i2cRead(op.n);
          this.emit({ bus, op: 'READ', rx });
        } else if (op.t === 'delay') {
          await sleep(op.ms);
        }
      }
    } finally {
      if (open) {
        if (spi) await bp.spiCs(false); else await bp.i2cStop();
      }
    }
  }
}
