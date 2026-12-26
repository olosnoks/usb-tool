// Save or print a drawing from the Pinouts Reference. The drawing is coloured by
// theme classes, so the computed style is written onto a copy before it leaves the page.

const PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'letter-spacing'];

/** Style declarations for one element; `print` swaps the dark screen look for ink on white. */
export function exportStyle(role, computed, print = false) {
  const style = {};
  for (const prop of PROPS) {
    const value = computed.getPropertyValue(prop);
    if (value) style[prop] = value;
  }
  if (print) {
    if (role === 'bg') style.fill = 'white';
    else if (role === 'box') { style.fill = 'white'; style['fill-opacity'] = '1'; }
    else if (role === 'ink') style.fill = 'black';
  }
  return style;
}

export function serializeSvg(svg, { print = false, getStyle = (el) => window.getComputedStyle(el) } = {}) {
  const copy = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((el, i) => {
    const style = exportStyle(el.getAttribute('data-role'), getStyle(el), print);
    to[i].setAttribute('style', Object.entries(style).map(([k, v]) => `${k}:${v}`).join(';'));
    to[i].removeAttribute('class');
    to[i].removeAttribute('tabindex');
  });
  const [, , width, height] = svg.getAttribute('viewBox').split(/\s+/);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', width);
  copy.setAttribute('height', height);
  return new XMLSerializer().serializeToString(copy);
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function saveSvg(svg, name) {
  download(new Blob([serializeSvg(svg)], { type: 'image/svg+xml' }), `${name}.svg`);
}

export function savePng(svg, name, scale = 2) {
  const text = serializeSvg(svg);
  const [, , width, height] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) { reject(new Error('The browser could not encode the PNG.')); return; }
        download(blob, `${name}.png`);
        resolve();
      }, 'image/png');
    };
    image.onerror = () => reject(new Error('The browser could not draw the diagram.'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A self-contained page: the drawing, then an optional pin table and the warnings. */
export function printDocument({ title, svg, rows = [], warnings = [] }) {
  const table = rows.length
    ? `<table><tr><th>Pin</th><th>Name</th><th>Functions</th><th>Voltage</th><th>Description</th></tr>${rows.map((r) => `<tr>${[r.pin, r.name, r.tags.join(', '), r.volt || '', r.fn].map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`
    : '';
  return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:11px monospace;margin:12mm}svg{width:100%;height:auto;max-height:250mm}table{border-collapse:collapse;width:100%;margin-top:8px}td,th{border:1px solid;padding:2px 4px;text-align:left}</style><h1>${esc(title)}</h1>${svg}${warnings.map((w) => `<p><b>Warning:</b> ${esc(w)}</p>`).join('')}${table}`;
}

export function printDiagram(svg, details) {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  };
  frame.srcdoc = printDocument({ ...details, svg: serializeSvg(svg, { print: true }) });
  document.body.appendChild(frame);
}
