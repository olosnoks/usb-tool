import { describe, it, expect } from 'vitest';
import { FlipperZeroDriver, readVarint } from '../../src/utils/flipperDriver';

// PB_Main content tags from the Flipper protobuf definition (flipper.proto):
// 31 = system_reboot_request, 34 = system_factory_reset_request.
const REBOOT = 31;
const FACTORY_RESET = 34;

/** Field numbers of the length-delimited submessages in one RPC frame. */
function contentFields(packet) {
  let i = readVarint(packet, 0).bytesRead; // frame length prefix
  const fields = [];
  while (i < packet.length) {
    const tag = readVarint(packet, i); i += tag.bytesRead;
    const field = Number(tag.value >> 3n), wire = Number(tag.value & 7n);
    if (wire === 0) { i += readVarint(packet, i).bytesRead; }
    else { const l = readVarint(packet, i); i += l.bytesRead; fields.push({ field, body: Array.from(packet.subarray(i, i + Number(l.value))) }); i += Number(l.value); }
  }
  return fields;
}

function rpcDriver() {
  const sent = [];
  const driver = new FlipperZeroDriver();
  driver.isConnected = true;
  driver.isRpcMode = true;
  driver.writeBinary = async (bytes) => { sent.push(bytes); };
  return { driver, sent };
}

describe('Flipper reboot and DFU requests', () => {
  it('reboot sends system_reboot_request (31) in OS mode, never factory reset (34)', async () => {
    const { driver, sent } = rpcDriver();
    await driver.reboot();
    const fields = contentFields(sent[0]);
    expect(fields.map(f => f.field)).toEqual([REBOOT]);
    expect(fields[0].body).toEqual([0x08, 0x00]);
    expect(fields.some(f => f.field === FACTORY_RESET)).toBe(false);
  });

  it('dfu sends system_reboot_request (31) in DFU mode, never factory reset (34)', async () => {
    const { driver, sent } = rpcDriver();
    await driver.dfu();
    const fields = contentFields(sent[0]);
    expect(fields.map(f => f.field)).toEqual([REBOOT]);
    expect(fields[0].body).toEqual([0x08, 0x01]);
  });
});
