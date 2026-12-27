/**
 * Render the scope's SVG graticule and traces to a PNG blob, with a legend strip. The SVG
 * gets its colours from themed classes, so each element's computed stroke is copied onto the
 * clone before it is rasterised.
 */
const PROPS = ['stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'stroke-linejoin'];

export async function scopePng(svg, { legend = [], title = '', width = 1600, height = 900 } = {}) {
  const clone = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')];
  const to = [clone, ...clone.querySelectorAll('*')];
  from.forEach((el, i) => {
    const style = getComputedStyle(el);
    to[i].setAttribute('style', PROPS.map((p) => `${p}:${style.getPropertyValue(p)}`).join(';'));
  });
  const strip = 80;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height - strip));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const screen = svg.closest('[data-scope-screen]');
    ctx.fillStyle = getComputedStyle(screen).backgroundColor;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height - strip);
    ctx.font = '22px monospace';
    ctx.fillStyle = getComputedStyle(screen).color;
    ctx.fillText(title, 16, height - 48);
    let x = 16;
    for (const item of legend) {
      const probe = svg.querySelector(`[data-trace="${item.key}"]`);
      ctx.fillStyle = probe ? getComputedStyle(probe).color : getComputedStyle(screen).color;
      ctx.fillText(item.text, x, height - 16);
      x += ctx.measureText(item.text).width + 32;
    }
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
