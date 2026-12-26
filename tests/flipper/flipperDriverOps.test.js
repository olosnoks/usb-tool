import { describe, it, expect, vi } from 'vitest';
import { FlipperZeroDriver, readVarint } from '../../src/utils/flipperDriver';

/** [field, value] pairs of a protobuf message. */
function fields(bytes) {
  const out = [];
  let i = 0;
  while (i < bytes.length) {
    const tag = readVarint(bytes, i); i += tag.bytesRead;
    const field = Number(tag.value >> 3n);
    const v = readVarint(bytes, i); i += v.bytesRead;
    if (Number(tag.value & 7n) === 2) { out.push([field, bytes.subarray(i, i + Number(v.value))]); i += Number(v.value); }
    else out.push([field, Number(v.value)]);
  }
  return out;
}

/** A connected driver that records the request field and body of every packet. */
function recording() {
  const sent = [];
  const d = new FlipperZeroDriver();
  d.log = () => {};
  d.isConnected = true;
  d.isRpcMode = true;
  d.writer = {
    write: async (packet) => {
      const len = readVarint(packet, 0);
      const [, [field, body]] = fields(packet.subarray(len.bytesRead));
      sent.push({ field, body: fields(body) });
    },
  };
  return { d, sent };
}

describe('Flipper system and input requests', () => {
  it('reboot and DFU use RebootRequest (31), never FactoryResetRequest (34)', async () => {
    const { d, sent } = recording();
    await d.reboot();
    await d.dfu();
    expect(sent.map((s) => s.field)).toEqual([31, 31]);
    expect(sent[1].body).toEqual([[1, 1]]);
    expect(sent.some((s) => s.field === 34)).toBe(false);
  });

  it('a button press is sent as press, short, release', async () => {
    const { d, sent } = recording();
    await d.sendInput('ok', 'short');
    expect(sent.map((s) => s.field)).toEqual([23, 23, 23]);
    expect(sent.map((s) => s.body[1][1])).toEqual([0, 2, 1]);
    expect(sent.every((s) => s.body[0][1] === 4)).toBe(true);
  });

  it('rename sends old and new path with tag 30', async () => {
    const d = new FlipperZeroDriver();
    d.log = () => {};
    d.isConnected = true;
    d.ensureRpcSession = async () => {};
    d.sendRpcRequest = vi.fn(async () => true);
    await d.renameRealFile('/ext/a', '/ext/b');
    const [tag, body] = d.sendRpcRequest.mock.calls[0];
    const text = fields(Uint8Array.from(body)).map(([f, v]) => [f, new TextDecoder().decode(v)]);
    expect(tag).toBe(30);
    expect(text).toEqual([[1, '/ext/a'], [2, '/ext/b']]);
  });
});

describe('Flipper power info', () => {
  it('takes the charge level, not the capacity or a voltage limit', () => {
    const d = new FlipperZeroDriver();
    d.log = () => {};
    d.parseDeviceInfoRpc([
      { key: 'charge_level', value: '64' },
      { key: 'charge_voltage_limit', value: '4208' },
      { key: 'battery_voltage', value: '3970' },
      { key: 'battery_current', value: '-88' },
      { key: 'capacity_design', value: '2100' },
      { key: 'hardware_model', value: 'Flipper Zero' },
      { key: 'hardware_target', value: '7' },
    ]);
    expect(d.state.batteryPercent).toBe(64);
    expect(d.state.batteryVoltageMv).toBe(3970);
    expect(d.state.batteryCurrentMa).toBe(-88);
    expect(d.state.hardwareModel).toBe('Flipper Zero');
    expect(d.state.properties.capacity_design).toBe('2100');
  });

  it('reads dotted power keys', () => {
    const d = new FlipperZeroDriver();
    d.log = () => {};
    d.parseDeviceInfoRpc([{ key: 'power.charge.level', value: '12' }]);
    expect(d.state.batteryPercent).toBe(12);
  });
});

describe('Flipper unplug', () => {
  it('fails requests in flight and reports disconnected', async () => {
    const { d } = recording();
    const seen = [];
    d.onStateChangeCallback = (s) => seen.push(s.isConnected);
    const pending = d.sendRpcRequest(9, [], false, 5000);
    d.disconnect();
    await expect(pending).rejects.toThrow(/disconnected/i);
    expect(seen.at(-1)).toBe(false);
  });

  it('drops the session when the read stream ends by itself', async () => {
    const d = new FlipperZeroDriver();
    d.log = () => {};
    d.isConnected = true;
    d.port = {
      readable: new ReadableStream({ start(c) { c.close(); } }),
      close: async () => {},
    };
    await d.startSerialReader();
    expect(d.isConnected).toBe(false);
  });

  it('keeps a long multi-part read alive while parts arrive', async () => {
    vi.useFakeTimers();
    try {
      const { d } = recording();
      const promise = d.sendRpcRequest(9, [], false, 1000);
      const id = d.rpcCommandId;
      const part = (more, byte) => Uint8Array.from([0x08, id, ...(more ? [0x18, 1] : []), 0x52, 5, 0x0a, 3, 0x22, 1, byte]);
      for (const byte of [1, 2, 3]) {
        await vi.advanceTimersByTimeAsync(900);
        d.parseRpcMessage(part(true, byte));
      }
      await vi.advanceTimersByTimeAsync(900);
      d.parseRpcMessage(part(false, 4));
      expect(Array.from(await promise)).toEqual([1, 2, 3, 4]);
    } finally {
      vi.useRealTimers();
    }
  });
});
