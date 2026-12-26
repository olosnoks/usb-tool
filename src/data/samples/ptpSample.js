/**
 * Sample camera for the PTP workbench: invented, static data so every panel can be
 * explored without hardware. The thumbnails are generated gradients, not photos.
 * The tool shows DemoNotice the whole time this is loaded.
 */
import { PTP_OP, PTP_PROP, formatPropValue, propName } from '../../utils/ptpDriver';

/** A generated placeholder "scene": sky gradient, sun and two ridges, as an SVG data URL. */
export function sampleThumb(seed) {
  const hue = (seed * 47) % 360;
  const sun = 30 + ((seed * 29) % 100);
  const a = 52 + ((seed * 13) % 26);
  const b = 74 + ((seed * 7) % 20);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="107" viewBox="0 0 160 107">`
    + `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,32%)"/>`
    + `<stop offset="1" stop-color="hsl(${(hue + 50) % 360},75%,70%)"/></linearGradient></defs>`
    + `<rect width="160" height="107" fill="url(#s)"/><circle cx="${sun}" cy="${24 + (seed % 5) * 6}" r="10" fill="hsl(45,95%,80%)"/>`
    + `<path d="M0 ${b} L${a} ${a} L${a + 42} ${b} L${a + 76} ${a + 10} L160 ${b - 4} V107 H0Z" fill="hsl(${(hue + 160) % 360},30%,28%)"/>`
    + `<path d="M0 ${b + 8} Q40 ${b - 6} 80 ${b + 8} T160 ${b + 4} V107 H0Z" fill="hsl(${(hue + 180) % 360},35%,16%)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const STORAGE = 0x00010001;
const folders = [
  { handle: 1, name: 'DCIM', parent: 0, storageId: STORAGE },
  { handle: 2, name: '100SAMPL', parent: 1, storageId: STORAGE },
  { handle: 3, name: '101SAMPL', parent: 1, storageId: STORAGE },
  { handle: 4, name: 'MISC', parent: 0, storageId: STORAGE }
];

const files = [];
const thumbs = {};
const exif = {};
let handle = 100;
function add(filename, parent, format, size, minute, scene, shot) {
  const video = format === 0x300d;
  const text = format === 0x3004;
  const h = handle++;
  const stamp = `20250614T18${String(minute).padStart(2, '0')}00`;
  files.push({
    handle: h,
    info: {
      storageId: STORAGE, objectFormat: format, protectionStatus: 0, compressedSize: size,
      thumbFormat: text ? 0 : 0x3801, thumbCompressedSize: text ? 0 : 6200,
      imagePixWidth: text ? 0 : video ? 3840 : 6000, imagePixHeight: text ? 0 : video ? 2160 : 4000,
      parentObject: parent, filename, captureDate: stamp
    }
  });
  if (!text) thumbs[h] = sampleThumb(scene);
  if (shot) {
    exif[h] = {
      fields: {
        make: 'Sample', model: 'Camera One', lens: 'Sample 24-70mm', taken: `2025:06:14 18:${String(minute).padStart(2, '0')}:00`,
        exposureTime: 1 / shot[0], fNumber: shot[1], iso: shot[2], exposureBias: 0, focalLength: shot[3]
      }
    };
  }
}

const SHOTS = [[250, 4, 400, 35], [500, 2.8, 200, 50], [125, 5.6, 100, 24], [1000, 4, 800, 70], [60, 2.8, 1600, 28], [320, 8, 200, 35], [200, 4, 400, 45], [400, 5.6, 400, 55]];
SHOTS.forEach((shot, i) => {
  const n = String(i + 1).padStart(4, '0');
  add(`SMPL${n}.JPG`, 2, 0x3801, 7_340_032 + i * 215_040, 2 + i * 3, i + 1, shot);
  if (i % 3 === 0) add(`SMPL${n}.RAW`, 2, 0x3000, 25_165_824 + i * 104_857, 2 + i * 3, i + 1);
});
SHOTS.slice(0, 6).forEach((shot, i) => {
  const n = String(i + 9).padStart(4, '0');
  add(`SMPL${n}.JPG`, 3, 0x3801, 6_815_744 + i * 331_776, 30 + i * 3, i + 11, shot);
});
add('SMPL0015.MOV', 3, 0x300d, 186_646_528, 50, 21);
add('NOTES.TXT', 4, 0x3004, 1_204, 55, 0);

const prop = (code, value, values, writable = true) => ({
  code, name: propName(code), dataType: 4, writable, value, factoryDefault: value,
  form: values ? { type: 'enum', values } : null,
  display: formatPropValue(code, value),
  options: values ? values.map((v) => ({ value: v, label: formatPropValue(code, v) })) : null
});

export const PTP_SAMPLE = {
  info: {
    manufacturer: 'Sample', model: 'Camera One', deviceVersion: '1.0', serialNumber: 'SAMPLE',
    operationsSupported: Object.values(PTP_OP), devicePropertiesSupported: Object.values(PTP_PROP)
  },
  storages: [{ id: STORAGE, storageType: 'removable RAM', description: 'SD card', volumeLabel: 'SAMPLE', readOnly: false, maxCapacity: 64e9, freeSpace: 41.6e9, freeImages: 5120 }],
  battery: 76,
  props: [
    prop(PTP_PROP.BatteryLevel, 76, null, false),
    prop(PTP_PROP.ExposureIndex, 400, [100, 200, 400, 800, 1600, 3200]),
    prop(PTP_PROP.ExposureTime, 40, [10, 20, 40, 80, 160, 333]),
    prop(PTP_PROP.FNumber, 400, [280, 400, 560, 800, 1100]),
    prop(PTP_PROP.ExposureProgramMode, 3, [1, 2, 3, 4]),
    prop(PTP_PROP.ExposureBiasCompensation, 0, [-1000, 0, 1000]),
    prop(PTP_PROP.WhiteBalance, 4, [2, 4, 5, 6]),
    prop(PTP_PROP.FocusMode, 2, [1, 2, 3]),
    prop(PTP_PROP.FocalLength, 3500, null, false),
    prop(PTP_PROP.FlashMode, 2, [1, 2, 3]),
    prop(PTP_PROP.ExposureMeteringMode, 5, [2, 4, 5])
  ],
  folders,
  files,
  thumbs,
  exif,
  events: [
    { code: 0x400d, name: 'CaptureComplete', params: [], at: '18:55:02' },
    { code: 0x4002, name: 'ObjectAdded', params: [files[files.length - 1].handle], at: '18:55:01' },
    { code: 0x4006, name: 'DevicePropChanged', params: [0x500f], at: '18:44:37' }
  ]
};
