import { describe, it, expect } from 'vitest';
import { WebUsbSerialPort } from '../src/utils/webUsbSerial.js';

function portWithLog() {
  const sent = [];
  const device = { vendorId: 0x2341, productId: 0x8036, controlTransferOut: async (setup) => { sent.push(setup.value); } };
  const port = new WebUsbSerialPort(device);
  port.interfaceNumber = 0;
  return { port, sent };
}

describe('WebUsbSerialPort.setSignals', () => {
  it('keeps a line that the call leaves out at its last state', async () => {
    const { port, sent } = portWithLog();
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    await port.setSignals({ requestToSend: true });   // DTR not mentioned: stays low
    await port.setSignals({ dataTerminalReady: true }); // RTS not mentioned: stays high
    expect(sent).toEqual([0x00, 0x02, 0x03]);
  });

  it('asserts both lines when nothing has been set yet', async () => {
    const { port, sent } = portWithLog();
    await port.setSignals({});
    expect(sent).toEqual([0x03]);
  });
});
