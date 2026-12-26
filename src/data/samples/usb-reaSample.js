// Built-in example for USB Protocol RE: a synthetic capture of a made-up fan controller (1234:abcd) with
// its action markers. Nothing here was recorded from hardware.
import { make_capture, UsbmonWriter } from '../../utils/usbrea/synth.js';
import { concat, concatAll } from '../../utils/usbrea/bytes.js';

const text = (s) => Uint8Array.from([2 + s.length * 2, 3, ...[...s].flatMap((c) => [c.charCodeAt(0), 0])]);

// configuration (32 bytes): one vendor interface, bulk OUT 0x01 and interrupt IN 0x81
const CONFIG = Uint8Array.of(
  9, 2, 32, 0, 1, 1, 0, 0x80, 50,
  9, 4, 0, 0, 2, 0xff, 0, 0, 0,
  7, 5, 0x01, 2, 64, 0, 0,
  7, 5, 0x81, 3, 64, 0, 10,
);

/** @returns {{name: string, bytes: Uint8Array, markers: object[], markersText: string}} */
export function loadUsbReaSample() {
  const { capture, markers } = make_capture({ device: 'fan', poll: 0.5, observe: true, handshake: true });
  // the synthetic fan only answers GET_DESCRIPTOR(DEVICE): add the configuration and name strings right after it
  const t0 = new DataView(capture.buffer, capture.byteOffset).getUint32(24, true);
  const w = new UsbmonWriter();
  [[2, 0, CONFIG], [3, 1, text('Example Devices')], [3, 2, text('Example Fan Controller')]].forEach(([type, index, data], i) => {
    w.control_in(t0 + 0.002 + i * 0.002, Uint8Array.of(0x80, 6, index, type, 0, 0, data.length, 0), data);
  });
  // splice the new records in after the first two (the device descriptor request and reply)
  const view = new DataView(capture.buffer, capture.byteOffset, capture.byteLength);
  let cut = 24;
  for (let i = 0; i < 2; i++) cut += 16 + view.getUint32(cut + 8, true);
  const bytes = concatAll([concat(capture.subarray(0, cut)), w.to_bytes().subarray(24), capture.subarray(cut)]);
  return { name: 'example-fan.pcap', bytes, markers, markersText: JSON.stringify(markers, null, 1) };
}
