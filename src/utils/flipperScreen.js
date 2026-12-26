// The Flipper's 128x64 one-bit screen: framebuffer to pixels to canvas.
// The two colours are those of the physical backlit LCD, not app theme colours.

export const SCREEN_W = 128;
export const SCREEN_H = 64;
const LIT = [254, 138, 44];
const INK = [18, 12, 4];

/** RGBA pixels of a 1024-byte framebuffer (8 pages of 128 column bytes). */
export function screenPixels(buffer, orientation = 0, scale = 1) {
  const w = SCREEN_W * scale, h = SCREEN_H * scale;
  const out = new Uint8ClampedArray(w * h * 4);
  const flipped = orientation === 1 || orientation === 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let px = Math.floor(x / scale), py = Math.floor(y / scale);
      if (flipped) { px = SCREEN_W - 1 - px; py = SCREEN_H - 1 - py; }
      const on = (buffer[px + (py >> 3) * SCREEN_W] >> (py % 8)) & 1;
      const [r, g, b] = on ? INK : LIT;
      const i = (y * w + x) * 4;
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
  }
  return out;
}

/** Paint a frame on a canvas at `scale`. Returns false when nothing was drawn. */
export function drawScreen(canvas, buffer, orientation = 0, scale = 1) {
  if (!canvas || !buffer || buffer.length !== 1024) return false;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return false;
  const image = ctx.createImageData(SCREEN_W * scale, SCREEN_H * scale);
  image.data.set(screenPixels(buffer, orientation, scale));
  ctx.putImageData(image, 0, 0);
  return true;
}

/** Largest whole-number zoom that fits `width` CSS pixels (1 to 6). */
export function integerScale(width) {
  return Math.min(6, Math.max(1, Math.floor(width / SCREEN_W) || 1));
}

/** Save a frame as a PNG, enlarged by a whole number so pixels stay square. */
export function downloadScreenshot(buffer, orientation, scale, filename) {
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN_W * scale;
  canvas.height = SCREEN_H * scale;
  if (!drawScreen(canvas, buffer, orientation, scale)) return false;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = filename;
  a.click();
  return true;
}
