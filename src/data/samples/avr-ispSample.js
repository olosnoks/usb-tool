// Sample MCU for the AVR ISP tool: invented, static values for exploring the
// panels without hardware. Nothing here was read from a chip. The fuses are the
// Arduino defaults from the tool's own chip list.
import { AVR_CHIP_DATABASE } from '../../utils/avrChipDatabase';

export const SAMPLE_SIGNATURE = 0x1e950f;

export const SAMPLE_CHIP = { signature: SAMPLE_SIGNATURE, ...AVR_CHIP_DATABASE[SAMPLE_SIGNATURE] };

// The two unused lock bits read back as 1 on a real chip.
export const SAMPLE_FUSES = { ...SAMPLE_CHIP.defaultFuses, lock: SAMPLE_CHIP.defaultFuses.lock | 0xc0 };

function sampleFlash() {
  const data = new Uint8Array(1536);
  // 26 interrupt vectors, each a JMP to 0x0068, then repeating filler and a label.
  for (let i = 0; i < 26; i++) data.set([0x0c, 0x94, 0x34, 0x00], i * 4);
  for (let i = 104; i < data.length; i++) data[i] = (i * 7 + (i >> 5)) & 0xff;
  data.set(new TextEncoder().encode('SAMPLE FIRMWARE - NOT FOR FLASHING'), 0x100);
  return data;
}

function sampleEeprom() {
  const data = new Uint8Array(64).fill(0xff);
  data.set(new TextEncoder().encode('SAMPLE EEPROM'), 0);
  data.set([0x01, 0x00, 0x2c, 0x01, 0x64, 0x00], 0x10);
  return data;
}

export const SAMPLE_FLASH_FILE = { name: 'sample-firmware.hex', data: sampleFlash(), startAddress: 0, sample: true };
export const SAMPLE_EEPROM_FILE = { name: 'sample-settings.eep', data: sampleEeprom(), startAddress: 0, sample: true };
