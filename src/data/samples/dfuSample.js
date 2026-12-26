// Sample device and image for the DFU flasher: invented, generic, and built in
// code. Nothing here was read from real hardware.
import { dfuCrc32, parseDfuseRegion } from '../../utils/dfuDriver';

export const SAMPLE_FILE_NAME = 'sample-blink.dfu';

const LAYOUTS = [
  '@Internal Flash  /0x08000000/04*016Kg,01*064Kg,03*128Kg',
  '@Option Bytes  /0x1FFFC000/01*016 e',
  '@OTP Memory  /0x1FFF7800/01*512 e,01*016 e'
];

export const SAMPLE_DEVICE = {
  vendorId: 0x0000,
  productId: 0x0000,
  productName: 'Sample DfuSe bootloader',
  manufacturerName: 'Sample data',
  info: {
    interfaceNumber: 0,
    bcdDFU: 0x011a,
    transferSize: 2048,
    runtimeOnly: false,
    attributes: { canDownload: true, canUpload: true, manifestationTolerant: false, willDetach: true },
    alternates: LAYOUTS.map((name, i) => ({
      interfaceNumber: 0,
      alternate: i,
      mode: 'dfu',
      name,
      region: parseDfuseRegion(name),
      layoutError: null
    }))
  }
};

/** A 36 KB made-up image: a vector table, a banner string and a repeating pattern. */
export function buildSampleImage() {
  const data = new Uint8Array(36 * 1024);
  for (let i = 0; i < data.length; i++) data[i] = (i * 31 + (i >> 8)) & 0xff;
  const dv = new DataView(data.buffer);
  dv.setUint32(0, 0x20020000, true); // initial stack pointer
  for (let v = 1; v < 16; v++) dv.setUint32(v * 4, 0x08000201 + (v - 1) * 8, true);
  data.set(new TextEncoder().encode('SAMPLE IMAGE - not real firmware\0'), 0x100);
  data.fill(0xff, 0x7000, 0x8000);
  return data;
}

/** The sample image wrapped as a DfuSe .dfu file (container plus DFU suffix). */
export function buildSampleDfu() {
  const image = buildSampleImage();
  const body = 11 + 274 + 8 + image.length;
  const file = new Uint8Array(body + 16);
  const dv = new DataView(file.buffer);
  const text = (at, s) => file.set(new TextEncoder().encode(s), at);
  text(0, 'DfuSe');
  file[5] = 1;
  dv.setUint32(6, body, true);
  file[10] = 1; // one target
  text(11, 'Target');
  dv.setUint32(11 + 7, 1, true); // named
  text(11 + 11, 'Sample app');
  dv.setUint32(11 + 266, 8 + image.length, true);
  dv.setUint32(11 + 270, 1, true); // one element
  dv.setUint32(285, 0x08000000, true);
  dv.setUint32(289, image.length, true);
  file.set(image, 293);
  dv.setUint16(body, 0x0000, true); // bcdDevice
  dv.setUint16(body + 2, SAMPLE_DEVICE.productId, true);
  dv.setUint16(body + 4, SAMPLE_DEVICE.vendorId, true);
  dv.setUint16(body + 6, 0x011a, true);
  text(body + 8, 'UFD'); // the suffix signature reads "UFD" on disk
  file[body + 11] = 16;
  dv.setUint32(body + 12, dfuCrc32(file.subarray(0, body + 12)), true);
  return file;
}
