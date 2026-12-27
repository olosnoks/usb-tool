/**
 * ptpExif.js — the few EXIF fields a tether app shows, read from the start of a JPEG.
 * The first 64 KiB of a file is enough, so GetPartialObject can fetch it.
 * Malformed input never throws: it returns { fields, warning } with the byte position.
 */

const TAGS = {
  0x010f: 'make', 0x0110: 'model', 0x0112: 'orientation', 0x829a: 'exposureTime', 0x829d: 'fNumber',
  0x8827: 'iso', 0x9003: 'taken', 0x9204: 'exposureBias', 0x920a: 'focalLength', 0xa434: 'lens'
};
const EXIF_IFD_POINTER = 0x8769;
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function findExif(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return { warning: 'Not a JPEG (no SOI marker at byte 0).' };
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) return { warning: `Broken JPEG segment at byte ${o}.` };
    const marker = b[o + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = (b[o + 2] << 8) | b[o + 3];
    if (marker === 0xe1 && String.fromCharCode(...b.subarray(o + 4, o + 8)) === 'Exif') return { tiff: o + 10 };
    o += 2 + len;
  }
  return { warning: 'No EXIF block in this JPEG.' };
}

export function parseExif(bytes) {
  const fields = {};
  if (!bytes) return { fields, warning: 'No data.' };
  const { tiff, warning } = findExif(bytes);
  if (tiff === undefined) return { fields, warning };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = tiff;
  try {
    const le = dv.getUint16(tiff) === 0x4949;
    const u16 = (o) => { at = o; return dv.getUint16(o, le); };
    const u32 = (o) => { at = o; return dv.getUint32(o, le); };
    const i32 = (o) => { at = o; return dv.getInt32(o, le); };
    const value = (entry) => {
      const type = u16(entry + 2);
      const count = u32(entry + 4);
      const size = (SIZE[type] || 0) * count;
      if (!size) return undefined;
      const o = size <= 4 ? entry + 8 : tiff + u32(entry + 8);
      if (type === 2) {
        let s = '';
        for (let i = 0; i < count && i < 128; i++) { at = o + i; const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); }
        return s.trim();
      }
      if (type === 5 || type === 10) {
        const read = type === 5 ? u32 : i32;
        const num = read(o); const den = read(o + 4);
        return den ? num / den : undefined;
      }
      if (type === 3) return u16(o);
      if (type === 4) return u32(o);
      return undefined;
    };
    const walk = (ifd, depth) => {
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const entry = ifd + 2 + i * 12;
        const tag = u16(entry);
        if (tag === EXIF_IFD_POINTER && depth === 0) walk(tiff + u32(entry + 8), 1);
        else if (TAGS[tag]) {
          const v = value(entry);
          if (v !== undefined && v !== '') fields[TAGS[tag]] = v;
        }
      }
    };
    walk(tiff + u32(tiff + 4), 0);
  } catch (e) {
    return { fields, warning: `EXIF data is cut off or damaged at byte ${at}.` };
  }
  return { fields };
}

/** [label, text] rows for display, in a fixed order; absent fields are left out. */
export function exifRows(fields = {}) {
  const f = fields;
  const shutter = f.exposureTime ? (f.exposureTime >= 1 ? `${+f.exposureTime.toFixed(1)} s` : `1/${Math.round(1 / f.exposureTime)} s`) : null;
  return [
    ['Camera', [f.make, f.model].filter(Boolean).join(' ')],
    ['Lens', f.lens],
    ['Taken', f.taken],
    ['Shutter', shutter],
    ['Aperture', f.fNumber ? `f/${f.fNumber.toFixed(1)}` : null],
    ['ISO', f.iso],
    ['Bias', f.exposureBias !== undefined ? `${f.exposureBias > 0 ? '+' : ''}${f.exposureBias.toFixed(1)} EV` : null],
    ['Focal length', f.focalLength ? `${+f.focalLength.toFixed(1)} mm` : null]
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');
}
