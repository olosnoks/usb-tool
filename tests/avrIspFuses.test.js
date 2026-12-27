import { describe, it, expect } from 'vitest';
import { AVR_CHIP_DATABASE, AvrIspClient, toIntelHex } from '../src/utils/avrIspDriver';
import { avrdudeCommands, avrdudePart, checkIntelHex, clockSource, clockWarning, fuseBits, fuseSummary, withClock } from '../src/utils/avrIspFuses';
import { SAMPLE_CHIP, SAMPLE_FLASH_FILE, SAMPLE_FUSES } from '../src/data/samples/avr-ispSample';

const m328 = AVR_CHIP_DATABASE[0x1e950f];
const named = (chip, fuse, value) => fuseBits(chip, fuse).filter((b) => b.used && !(value & b.mask)).map((b) => b.name);

describe('AVR fuse tables', () => {
  it('names the programmed bits of the Arduino defaults', () => {
    expect(named(m328, 'hfuse', 0xde)).toEqual(['SPIEN', 'BOOTRST']);
    expect(fuseSummary(m328, 'efuse', 0xfd)).toEqual(['Brown-out: 2.7 V']);
    expect(fuseSummary(m328, 'hfuse', 0xde)).toEqual(['Boot section: 256 words']);
    expect(named(AVR_CHIP_DATABASE[0x1e9007], 'lfuse', 0x6a)).toEqual(['SPIEN', 'CKDIV8', 'SUT0', 'CKSEL0']);
  });

  it('agrees with the guard and EESAVE bits in the chip list', () => {
    for (const chip of Object.values(AVR_CHIP_DATABASE)) {
      const expectAt = (entry, name) => {
        if (entry) expect(fuseBits(chip, entry[0]).find((b) => b.mask === entry[1]).name, `${chip.name} ${name}`).toBe(name);
      };
      expectAt(chip.guard?.spien, 'SPIEN');
      expectAt(chip.guard?.rstdisbl, 'RSTDISBL');
      expectAt(chip.guard?.dwen, 'DWEN');
      expectAt(chip.eesave, 'EESAVE');
    }
  });

  it('warns about a clock change that can stop the chip', () => {
    const current = { lfuse: 0x62 };
    expect(clockSource(m328, current).label).toBe('Internal 8 MHz RC');
    expect(clockWarning(m328, current, { lfuse: 0xe2 })).toBeNull(); // only CKDIV8 changes
    expect(clockWarning(m328, current, { lfuse: withClock(m328, 0x62, 0x0f) })).toMatchObject({ level: 'danger' });
    expect(clockWarning(m328, current, { lfuse: 0x63 }).text).toMatch(/128 kHz/);
    expect(clockWarning(m328, { lfuse: 0xff }, { lfuse: 0xe2 })).toMatchObject({ level: 'info' });
    expect(clockWarning(AVR_CHIP_DATABASE[0x1e9307], current, { lfuse: 0x61 })).toMatchObject({ level: 'danger' });
  });

  it('points at the bad line of a HEX file', () => {
    const good = toIntelHex(SAMPLE_FLASH_FILE.data, 0);
    expect(() => checkIntelHex(good)).not.toThrow();
    const lines = good.trim().split('\n');
    expect(() => checkIntelHex([lines[0], ':10ZZ', ...lines.slice(2)].join('\n'))).toThrow(/line 2, column 4/);
    expect(() => checkIntelHex([lines[0], lines[1].slice(0, -2) + '00', ':00000001FF'].join('\n'))).toThrow(/line 2: checksum/);
    expect(() => checkIntelHex(lines.slice(0, -1).join('\n'))).toThrow(/cut short/);
    expect(() => checkIntelHex('hello')).toThrow(/line 1/);
  });

  it('builds the equivalent avrdude commands', () => {
    expect(avrdudePart('ATmega328P')).toBe('m328p');
    expect(avrdudePart('AT90USB1286/1287')).toBe('usb1286');
    const cmds = avrdudeCommands({ mode: 'isp', chip: SAMPLE_CHIP, flashName: 'my app.hex', fuses: SAMPLE_FUSES });
    expect(cmds.find((c) => c.label === 'Write flash').command).toBe('avrdude -c stk500v1 -p m328p -P <port> -b 19200 -U "flash:w:my app.hex:i"');
    expect(cmds.find((c) => c.label === 'Write fuses').command).toMatch(/lfuse:w:0xFF:m -U hfuse:w:0xDE:m -U efuse:w:0xFD:m/);
    expect(avrdudeCommands({ mode: 'bootloader', chip: m328, baud: 57600, flashName: 'a.bin' })[0].command).toMatch(/-c arduino .* -b 57600 -D -U flash:w:a.bin:r/);
  });
});

describe('lock bit writes', () => {
  it('refuses to set a programmed lock bit back to 1', async () => {
    const client = new AvrIspClient(() => {});
    client.isConnected = true;
    client.chip = m328;
    let lock = 0xcf;
    client.readFuses = async () => ({ lock });
    const writes = [];
    client._prog = async (fn) => fn({ writeFuse: async (w, v) => { writes.push([w, v]); lock = v; } });
    await expect(client.writeLock(0x3f)).rejects.toThrow(/chip erase/);
    expect(writes).toEqual([]);
    await client.writeLock(0x0c);
    expect(writes).toEqual([['lock', 0xcc]]);
  });
});
