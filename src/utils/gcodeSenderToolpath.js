/**
 * gcodeSenderToolpath.js — turn prepared G-code commands into line segments for the
 * 2D (XY) preview, plus the job envelope. Pure; nothing here talks to a machine.
 *
 * Handles G0/G1/G2/G3 (modal), G90/G91, G20/G21, G92 and G17 arcs given by I/J or R.
 * Arcs in other planes are drawn as straight chords. G28/G30/G53 moves are machine
 * positions the file does not know, so they are not drawn.
 */

export const MAX_SEGMENTS = 200000;
const ARC_STEP = Math.PI / 36; // 5 degrees

const WORD_RE = /([A-Z])\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+))/g;

function arcPoints(x0, y0, x1, y1, w, cw, scale) {
  let cx;
  let cy;
  if (w.I !== undefined || w.J !== undefined) {
    cx = x0 + (w.I ?? 0) * scale;
    cy = y0 + (w.J ?? 0) * scale;
  } else if (w.R !== undefined) {
    const r = w.R * scale;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.hypot(dx, dy);
    if (!d || !r) return [[x1, y1]];
    const h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2));
    // Positive R is the short way round; which side the centre lies on follows from the direction.
    const side = (cw ? -1 : 1) * (r > 0 ? 1 : -1);
    cx = x0 + dx / 2 - side * h * (dy / d);
    cy = y0 + dy / 2 + side * h * (dx / d);
  } else {
    return [[x1, y1]];
  }
  const a0 = Math.atan2(y0 - cy, x0 - cx);
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  let sweep = a1 - a0;
  if (cw && sweep >= -1e-9) sweep -= Math.PI * 2;
  if (!cw && sweep <= 1e-9) sweep += Math.PI * 2;
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const radius = Math.hypot(x0 - cx, y0 - cy);
  const pts = [];
  for (let i = 1; i < n; i++) {
    const a = a0 + (sweep * i) / n;
    pts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  pts.push([x1, y1]);
  return pts;
}

const grow = (box, x, y) => {
  if (!box) return { minX: x, minY: y, maxX: x, maxY: y };
  box.minX = Math.min(box.minX, x);
  box.minY = Math.min(box.minY, y);
  box.maxX = Math.max(box.maxX, x);
  box.maxY = Math.max(box.maxY, y);
  return box;
};

/**
 * @param {string[]} commands  output of prepareGcodeLines
 * @returns {{ segments: {x0,y0,x1,y1,rapid,line}[], bounds, zRange, cutLength, minutes, truncated }}
 *   Lengths are mm. `minutes` is feed moves only (no rapids, no acceleration); null without F words.
 */
export function parseToolpath(commands) {
  const segments = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let scale = 1;
  let absolute = true;
  let motion = null;
  let feed = 0;
  let plane = 17;
  let cutBox = null;
  let allBox = null;
  let zRange = null;
  let cutLength = 0;
  let minutes = 0;
  let truncated = false;

  for (let line = 0; line < commands.length; line++) {
    const text = String(commands[line]).toUpperCase();
    if (text.startsWith('$')) continue;
    const w = {};
    const gs = [];
    let hasM = false;
    for (const [, letter, num] of text.matchAll(WORD_RE)) {
      if (letter === 'G') gs.push(Number(num));
      else if (letter === 'M') hasM = true;
      else w[letter] = Number(num);
    }
    let skip = false;
    let setPos = false;
    for (const g of gs) {
      if (g === 20) scale = 25.4;
      else if (g === 21) scale = 1;
      else if (g === 90) absolute = true;
      else if (g === 91) absolute = false;
      else if (g === 17 || g === 18 || g === 19) plane = g;
      else if (g === 0 || g === 1 || g === 2 || g === 3) motion = g;
      else if (g === 92) setPos = true;
      else if (g === 4 || g === 10 || g === 28 || g === 30 || g === 53) skip = true;
    }
    if (setPos) {
      if (w.X !== undefined) x = w.X * scale;
      if (w.Y !== undefined) y = w.Y * scale;
      if (w.Z !== undefined) z = w.Z * scale;
      continue;
    }
    // M-codes reuse X/Y/Z for settings (M92, M201...), so they never move the preview.
    if (skip || hasM) continue;
    if (w.F !== undefined) feed = w.F * scale;
    const arc = motion === 2 || motion === 3;
    const moves = w.X !== undefined || w.Y !== undefined || w.Z !== undefined
      || (arc && (w.I !== undefined || w.J !== undefined));
    if (motion === null || !moves) continue;

    const next = (cur, v) => (v === undefined ? cur : absolute ? v * scale : cur + v * scale);
    const nx = next(x, w.X);
    const ny = next(y, w.Y);
    const nz = next(z, w.Z);
    const rapid = motion === 0;
    if (w.Z !== undefined) zRange = zRange ? [Math.min(zRange[0], nz), Math.max(zRange[1], nz)] : [nz, nz];

    const pts = arc && plane === 17 ? arcPoints(x, y, nx, ny, w, motion === 2, scale) : [[nx, ny]];
    let px = x;
    let py = y;
    let length = 0;
    for (const [qx, qy] of pts) {
      const d = Math.hypot(qx - px, qy - py);
      if (d > 0) {
        if (segments.length >= MAX_SEGMENTS) { truncated = true; break; }
        segments.push({ x0: px, y0: py, x1: qx, y1: qy, rapid, line });
        length += d;
        allBox = grow(grow(allBox, px, py), qx, qy);
        if (!rapid) cutBox = grow(grow(cutBox, px, py), qx, qy);
      }
      px = qx;
      py = qy;
    }
    if (!rapid) {
      const travel = Math.hypot(length, nz - z);
      cutLength += travel;
      if (feed > 0) minutes += travel / feed;
    }
    x = nx;
    y = ny;
    z = nz;
    if (truncated) break;
  }

  return {
    segments,
    bounds: cutBox ?? allBox,
    viewBounds: allBox,
    zRange,
    cutLength,
    minutes: minutes > 0 ? minutes : null,
    truncated,
  };
}

/** SVG path data for segments (contiguous moves share one subpath). */
export function pathData(segments, keep) {
  let d = '';
  let lx = null;
  let ly = null;
  for (const s of segments) {
    if (!keep(s)) continue;
    if (s.x0 !== lx || s.y0 !== ly) d += `M${+s.x0.toFixed(3)} ${+s.y0.toFixed(3)}`;
    d += `L${+s.x1.toFixed(3)} ${+s.y1.toFixed(3)}`;
    lx = s.x1;
    ly = s.y1;
  }
  return d;
}
